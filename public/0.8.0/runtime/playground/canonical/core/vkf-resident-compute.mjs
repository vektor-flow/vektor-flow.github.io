// Shared numerical engine. No UI imports, numerical model or shader source.
// Normal compilation owns code/shape/proofs; this module owns real allocations,
// dispatch, dependencies, invalidation, observation and GPU consumer lifetimes.
import {GPUBufferUsage, GPUMapMode} from './vkf-webgpu-constants.mjs';
import {actualAdapterFacts, capabilityFacts} from './vkf-webgpu-facts.mjs';
import {prepareFormatterIr} from '../prepare-formatter-ir.mjs';
import {createCompiledFieldKernel, createFieldBuffer, validateCompiledFieldManifest} from './vkf-compiled-field-runtime.mjs';

const schema = 'vektor-flow/automatic-resident-program/2';
// Query-pinned UI imports and installed compiler packages can resolve this
// module through different URLs. They must still share ONE real engine owner
// within a realm. No source IR, compiled numerical result or shader is reused
// across compilers by this registry; only device/resource ownership is shared.
const ownerKey = Symbol.for('vektor-flow/shared-core-webgpu/1');
if (!globalThis[ownerKey]) Object.defineProperty(globalThis, ownerKey, {value:{
  schema:'vektor-flow/shared-core-webgpu/1', residentStates:new WeakMap(), contextStates:new WeakMap(),
  deviceTransactions:new WeakMap(), defaultContext:undefined, nextContextIdentity:0, nextInvocationIdentity:0,
}});
const engineOwner = globalThis[ownerKey];
if (engineOwner.schema !== 'vektor-flow/shared-core-webgpu/1') throw new Error('GPU core owner ABI mismatch');
const {residentStates, contextStates, deviceTransactions} = engineOwner;
engineOwner.nextInvocationIdentity ??= 0;
const resultFinalizer = typeof FinalizationRegistry === 'function' ? new FinalizationRegistry(owner => owner.unreachable()) : null;
const unsupported = message => new Error(`GPU_UNSUPPORTED: ${message}`);
const need = (condition, message) => {if (!condition) throw unsupported(message);};
// Preserve -0 during copying so admission can refuse it; JSON roundtripping
// would erase the original sign before the exact-representation guard.
const snapshot = value => {
  if (!value || typeof value !== 'object') return value;
  return Object.freeze(Array.isArray(value) ? value.map(snapshot) :
    Object.fromEntries(Object.entries(value).map(([key,child]) => [key,snapshot(child)])));
};
const same = (left,right) => JSON.stringify(left) === JSON.stringify(right);
const integer = n => Number.isSafeInteger(n) && Math.abs(n) <= 16777216;
const dyadicSemantics = Object.freeze({
  schema:'vektor-flow/exact-dyadic-semantics/1',
  domain:'proven-real-dyadic-subset; logical num remains complex-capable',
  required_accuracy:'zero absolute and relative arithmetic error for admitted values',
  range:'per-node integer coefficients <=2^24 times 2^q; -126<=q<=0',
  special_values:'nonfinite, negative zero, subnormal and possible negative-zero product refused',
  rounding:'every source-ordered +,-,* result exact; no rounding-mode dependency for nonzero results; cancellation zero positive',
  reductions:'unsupported; no reassociation, fusion across source operations or relaxed math',
  division:'unsupported; original zero/domain errors remain on original backend',
  language_num_layout_promised:false,
});
const hasDyadicSemantics = value => value && Object.keys(value).length === Object.keys(dyadicSemantics).length &&
  Object.entries(dyadicSemantics).every(([key,field]) => value[key] === field);
const dyadicValue = (n,q) => Number.isInteger(q) && q >= -126 && q <= 0 &&
  Number.isFinite(n) && !Object.is(n,-0) && integer(n * 2 ** -q);
function precisionProof(node) {
  const p = node.precision_proof, q = p?.quantum_exponent;
  need(p?.schema === 'vektor-flow/exact-dyadic-proof/1' && p.coefficient_limit === 16777216 &&
    same(p.bounds,node.exact_bounds) && Array.isArray(p.bounds) && p.bounds.length === 2 &&
    p.bounds.every(n => dyadicValue(n,q)) && p.bounds[0] <= p.bounds[1], 'invalid exact dyadic proof');
  return q;
}
const proofContains = (source,target) =>
  !target.precision_proof || precisionProof(source) >= precisionProof(target);
function validateDyadicOperation(node, nodes) {
  const [left,right] = node.inputs.map(id => nodes.get(id));
  const lq = precisionProof(left), rq = precisionProof(right), q = precisionProof(node);
  const [ll,lh] = left.exact_bounds, [rl,rh] = right.exact_bounds;
  let low,high,expected;
  if (node.source_operator === 'PLUS' || node.source_operator === 'MINUS') {
    expected = Math.min(lq,rq);
    need([ll,lh,rl,rh].every(n => dyadicValue(n,expected)), 'inexact dyadic operand alignment');
    [low,high] = node.source_operator === 'PLUS' ? [ll+rl,lh+rh] : [ll-rh,lh-rl];
  } else {
    need(node.source_operator === 'STAR' && !((ll<0 && rl<=0 && rh>=0) || (rl<0 && ll<=0 && lh>=0)),
      'unsupported dyadic operator or possible signed-zero product');
    expected = lq + rq;
    need(expected >= -126, 'dyadic product could require subnormal arithmetic');
    const corners = [ll*rl,ll*rh,lh*rl,lh*rh];
    low = Math.min(...corners); high = Math.max(...corners);
  }
  need(q === expected && same(node.exact_bounds,[low,high]), 'dyadic arithmetic proof differs from producer contracts');
}

function shapeElements(shape) {
  need(Array.isArray(shape) && shape.length <= 32, 'invalid resident shape');
  let elements = 1;
  for (const extent of shape) {
    need(Number.isSafeInteger(extent) && extent > 0 && extent <= 16777216 / elements,
      'resident shape exceeds checked nonempty storage bound');
    elements *= extent;
  }
  return elements;
}

// Explicit providers/pairs are borrowed. Only a provider returned by the host
// factory and devices requested by this core are owned here. Normal CPU work
// never enters this function or imports the Node backend.
export async function createCoreGPUContext(options = {}) {
  let {gpu, adapter, device, providerFactory, nodeBackend, signal, onBoundary, onCleanupError} = options;
  const explicitGPU = gpu !== undefined, ownsDevice = !device;
  options = undefined;
  need(!device || adapter, 'a borrowed device requires its actual retained adapter owner');
  need(!adapter || typeof adapter.requestDevice === 'function', 'invalid retained WebGPU adapter');
  let provider;
  const cleanupErrors = [];
  const cleanupError = error => {
    cleanupErrors.push(error);
    try {onCleanupError?.(error);} catch (callbackError) {cleanupErrors.push(callbackError);}
  };
  const boundary = (name, facts) => {signal?.throwIfAborted(); onBoundary?.(Object.freeze({stage:name, ...facts})); signal?.throwIfAborted();};
  const release = async () => {
    // Drop every core-owned provider/adapter/device reference, including the
    // closed context's closure. Borrowed resources are never destroyed.
    const ownedProvider = provider;
    provider = undefined; gpu = undefined; adapter = undefined; device = undefined;
    try {await ownedProvider?.close();} catch (error) {cleanupError(error);}
  };
  let state;
  try {
    boundary('host-provider-resolve');
    let providerFacts;
    if (!adapter) {
      if (explicitGPU) providerFacts = Object.freeze({host:'embedding', api:'WebGPU', ownership:'borrowed-provider'});
      else if (providerFactory) {
        boundary('configured-provider-initialize');
        provider = await providerFactory();
        gpu = provider.gpu; providerFacts = provider.facts;
      } else if (globalThis.navigator?.gpu) {
        gpu = globalThis.navigator.gpu;
        providerFacts = Object.freeze({host:'navigator', api:'WebGPU', ownership:'borrowed-browser-provider'});
      } else if (globalThis.process?.versions?.node) {
        boundary('node-provider-import');
        const {loadNodeWebGPUProvider} = await import('./vkf-node-webgpu-provider.mjs');
        signal?.throwIfAborted();
        provider = await loadNodeWebGPUProvider({backend:nodeBackend, onBoundary:boundary});
        gpu = provider.gpu; providerFacts = provider.facts;
      }
      boundary('adapter-request', {provider:providerFacts});
      if (typeof gpu?.requestAdapter !== 'function')
        throw new Error('GPU_UNAVAILABLE: normal host has no configured WebGPU provider');
      adapter = await gpu.requestAdapter({powerPreference:'high-performance', forceFallbackAdapter:false});
    } else providerFacts = Object.freeze({host:'embedding', api:'WebGPU', ownership:ownsDevice ? 'borrowed-adapter' : 'borrowed-pair'});
    boundary('adapter-identity');
    if (!adapter) throw new Error('GPU_UNAVAILABLE: no WebGPU adapter from normal host provider');
    const identity = await actualAdapterFacts(adapter, providerFacts);
    boundary('device-request', {adapter:identity});
    if (!device) device = await adapter.requestDevice();
    signal?.throwIfAborted();
    need(device && typeof device.destroy === 'function' && typeof device.queue?.onSubmittedWorkDone === 'function' &&
      typeof device.lost?.then === 'function', 'incompatible WebGPU device');
    const deviceFacts = capabilityFacts(device);
    state = {device, adapter, identity, deviceFacts, lost:null, closed:false, pipelines:new Map(), owners:new Set(), pending:new Set(), consumers:new Set(), cleanupErrors,
      retainedInvocationABI:'vektor-flow/browser-retained-invocation/1', graphicsLifetimeABI:'vektor-flow/resident-graphics-lifetime/1',
      contextIdentity:++engineOwner.nextContextIdentity, nextAllocation:0, allocationIdentities:new WeakMap(), invocations:new Set(), ownsDevice};
    device.lost.then(info => {
      if (!state.closed) state.lost = new Error(`GPU_DEVICE_LOST: ${info.reason}: ${info.message}`);
    }, reason => {if (!state.closed) {state.lost = reason; state.deviceLossRejected = true;}});
    const context = Object.freeze({
      get device() {check(state); return state.device;},
      get adapter() {check(state); return state.adapter;},
      backend:identity, provider:providerFacts, capabilities:deviceFacts,
      get closed() {return state.closed;},
      get cleanupErrors() {return Object.freeze([...state.cleanupErrors]);},
      recordCleanupError(error) {cleanupError(error);},
      withConsumerScope(action) {
        check(state); need(typeof action === 'function', 'consumer setup required');
        const transaction = scoped(state, action); state.pending.add(transaction);
        return transaction.finally(() => state.pending.delete(transaction));
      },
      registerConsumer(close) {
        check(state); need(typeof close === 'function', 'consumer close required');
        state.consumers.add(close); return () => state.consumers.delete(close);
      },
      execute(program, options) {return executeResidentProgram(program, {...options, context});},
      consume(result, options) {return consumeResidentResult(result, {...options, context});},
      describeGraphics(result) {return describeResidentGraphics(result, {context});},
      retainGraphics(result, options) {return retainResidentGraphics(result, {...options, context});},
      close() {
        if (state.closePromise) return state.closePromise;
        state.closed = true;
        state.closePromise = (async () => {
          try {
            const consumers = await Promise.allSettled([...state.consumers].map(close => Promise.resolve().then(close)));
            for (const result of consumers) if (result.status === 'rejected') cleanupError(result.reason);
            await Promise.allSettled([...state.pending]);
            const retired = await Promise.allSettled([...state.invocations].map(invocation => invocation.close()));
            for (const result of retired) if (result.status === 'rejected') cleanupError(result.reason);
            for (const owner of [...state.owners]) {try {owner.dispose();} catch (error) {cleanupError(error);}}
            state.pipelines.clear(); state.invocations.clear();
            if (state.ownsDevice) {try {state.device.destroy();} catch (error) {cleanupError(error);}}
          } finally {
            state.device = undefined; state.adapter = undefined;
            await release();
          }
        })();
        return state.closePromise;
      },
    });
    contextStates.set(context, state);
    boundary('context-ready');
    return context;
  } catch (reason) {
    // A request can settle after close/cancel. Retire its late owned device,
    // never replace an arbitrary/falsy original reason with a cleanup failure.
    if (state) state.closed = true;
    if (ownsDevice && device) {try {device.destroy();} catch (error) {cleanupError(error);}}
    if (state) {state.device = undefined; state.adapter = undefined;}
    await release();
    throw reason;
  }
}

function waitForContext(pending, signal) {
  if (!signal) return pending;
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const aborted = () => {signal.removeEventListener('abort', aborted); reject(signal.reason);};
    signal.addEventListener('abort', aborted, {once:true});
    pending.then(value => {
      signal.removeEventListener('abort', aborted);
      if (signal.aborted) reject(signal.reason); else resolve(value);
    }, reason => {signal.removeEventListener('abort', aborted); reject(reason);});
  });
}

// One normal host owns one initialization and one context. A caller's abort
// cancels its wait; it cannot kill a concurrently shared initialization. Host
// close cancels the initialization itself and joins retirement of late results.
export function createCoreGPUHost(options = {}) {
  let pending, context, closed = false, closeReason, closePromise;
  const cancellation = new AbortController(), cleanupErrors = [];
  const initialization = {...options, signal:cancellation.signal};
  const hostSignal = options.signal;
  delete initialization.onCleanupError;
  initialization.onCleanupError = error => {
    cleanupErrors.push(error);
    try {options.onCleanupError?.(error);} catch (callbackError) {cleanupErrors.push(callbackError);}
  };
  const watch = value => {
    pending = value;
    const current = pending;
    current.catch(() => {if (!closed && pending === current) pending = undefined;});
  };
  const host = Object.freeze({
    get closed() {return closed;},
    get cleanupErrors() {return Object.freeze([...cleanupErrors]);},
    getContext({signal} = {}) {
      signal?.throwIfAborted();
      if (closed) return Promise.reject(closeReason);
      if (context) {
        const state = contextStates.get(context);
        try {check(state);} catch (reason) {
          const previous = context; context = undefined;
          // Report this original loss/closed reason once, retire the owned
          // provider, then permit a later explicit request to initialize anew.
          // No automatic adapter retry occurs in the failing call.
          watch(previous.close().then(() => {throw reason;}));
        }
      }
      if (!pending) {
        watch(createCoreGPUContext(initialization).then(async value => {
          if (closed) {await value.close(); throw closeReason;}
          context = value; return value;
        }));
      }
      return waitForContext(pending, signal);
    },
    close(reason = new Error('GPU host closed')) {
      if (closePromise) return closePromise;
      closed = true; closeReason = reason; cancellation.abort(reason);
      hostSignal?.removeEventListener('abort', hostAborted);
      closePromise = (async () => {
        await Promise.allSettled(pending ? [pending] : []);
        try {await context?.close();} finally {context = undefined; pending = undefined;}
      })();
      return closePromise;
    },
  });
  function hostAborted() {host.close(hostSignal.reason);}
  if (hostSignal?.aborted) hostAborted();
  else hostSignal?.addEventListener('abort', hostAborted, {once:true});
  return host;
}

export function getDefaultCoreGPUHost() {
  return engineOwner.defaultHost ??= createCoreGPUHost();
}

export function configureDefaultCoreGPUHost(options = {}) {
  need(!engineOwner.defaultHost, 'normal core GPU host already initialized or closed');
  return engineOwner.defaultHost = createCoreGPUHost(options);
}

export function getDefaultCoreGPUContext(options) {
  return getDefaultCoreGPUHost().getContext(options);
}

// Closing the realm engine is a host/application lifecycle operation. Closing
// a retained caller or graphics lease continues to leave this device alive.
export function closeDefaultCoreGPUContext(reason) {
  return getDefaultCoreGPUHost().close(reason);
}

// This is the common normal compiled-program entry, used by browser run,
// browser runSource and Node runProject. No application-visible kernel/buffer
// choice is involved. Compilation can be hosted natively or in WASM.
export async function executeCompiledProgram(manifest, {wasm, typedIRText, formatter, signal, inputs} = {}) {
  signal?.throwIfAborted();
  need(inputs === undefined, 'normal CPU VM runtime-input transport is not implemented; retained GPU qualification is separate');
  const policy = manifest?.compute_policy;
  need(policy?.schema === 'vektor-flow/browser-compute-policy/1' && policy.selected_backend === 'CPU' &&
    policy.reason === 'browser-comparative-cost-unqualified' && policy.comparative_cost_known === false &&
    /^[a-f0-9]{64}$/.test(policy.compiler_source_binding) &&
    policy.compiler_source_binding === manifest.automatic_gpu_program?.compiler_source_binding,
    'missing or incompatible normal browser placement policy');
  need(wasm instanceof Uint8Array && formatter && typeof typedIRText === 'string',
    'normal CPU execution needs this compilation transaction and its formatter');
  // Invoke the existing compiler-emitted VM; no host numerical evaluator.
  // Imported World/Frame/physics/concurrent capabilities remain explicit until
  // connected to their maintained host. Never substitute GPU for this CPU plan.
  const module = await WebAssembly.compile(wasm);
  need(WebAssembly.Module.imports(module).length === 0,
    'normal CPU imported capabilities require their maintained host runtime');
  signal?.throwIfAborted();
  const api = new WebAssembly.Instance(module).exports;
  const entry = manifest.functions?.$vkf_main;
  need(entry && entry.parameters === 0, 'current CPU program entry unavailable');
  const status = api.vkf_vm_invoke(entry.index, 0);
  if (status !== 0) throw new Error('VKF program failed with status ' + status);
  signal?.throwIfAborted();
  if (prepareFormatterIr(formatter, typedIRText) !== 0)
    throw new Error(formatter.ccall('vkf_browser_error', 'string', [], []));
  const outputPointer = api.vkf_vm_results_ptr();
  const used = Math.max(api.vkf_vm_heap_ptr(), outputPointer + api.vkf_vm_value_slot_size());
  need(Number.isSafeInteger(used) && used > 0 && used <= api.memory.buffer.byteLength,
    'invalid CPU VM output extent');
  const pointer = formatter._malloc(used);
  if (!pointer) throw new RangeError('CPU output transport allocation failed');
  try {
    formatter.HEAPU8.set(new Uint8Array(api.memory.buffer, 0, used), pointer);
    const formatted = formatter.ccall('vkf_browser_format_stdout', 'number',
      ['number','number','number'], [pointer, used, outputPointer]);
    if (formatted !== 0) throw new Error(formatter.ccall('vkf_browser_error','string',[],[]));
    return Object.freeze({backend:'CPU', stdout:formatter.ccall('vkf_browser_stdout','string',[],[]),
      gpuExecuted:false, policyReason:policy.reason});
  } finally {formatter._free(pointer);}
}

function check(state) {
  if (state.lost || state.deviceLossRejected) throw state.lost;
  if (state.closed) throw new Error('GPU context closed');
}

async function scoped(state, action) {
  check(state);
  // Error scopes are a device stack. Serialize scope ownership even when
  // callers share this context, rather than popping another transaction's scope.
  const preceding = deviceTransactions.get(state.device) ?? Promise.resolve();
  let release;
  deviceTransactions.set(state.device, new Promise(resolve => {release = resolve;}));
  await preceding;
  try {
    check(state);
    state.device.pushErrorScope('out-of-memory');
    state.device.pushErrorScope('validation');
    let value, failure, failed = false;
    try {value = await action();} catch (error) {failed = true; failure = error;}
    let validation, memory;
    const scopeFailures = [];
    try {validation = await state.device.popErrorScope();} catch (error) {scopeFailures.push(error);}
    try {memory = await state.device.popErrorScope();} catch (error) {scopeFailures.push(error);}
    if (failed) {state.cleanupErrors.push(...scopeFailures); throw failure;}
    if (scopeFailures.length) throw new AggregateError(scopeFailures, 'GPU error-scope completion failed');
    if (validation || memory) throw new Error(`GPU execution failed: ${(validation ?? memory).message}`);
    check(state); return value;
  } finally {release();}
}

async function readBytes(state, buffer, offset, size) {
  check(state);
  const staging = state.device.createBuffer({size, usage:GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST});
  try {
    const encoder = state.device.createCommandEncoder();
    encoder.copyBufferToBuffer(buffer, offset, staging, 0, size);
    state.device.queue.submit([encoder.finish()]);
    await staging.mapAsync(GPUMapMode.READ);
    const bytes = staging.getMappedRange().slice(0); staging.unmap(); return bytes;
  } finally {staging.destroy();}
}

function formatValues(values, shape) {
  let offset = 0;
  const numberText = value => Object.is(value, -0) ? '-0' : String(value);
  const descend = axis => axis === shape.length ? numberText(values[offset++]) :
    '[' + Array.from({length:shape[axis]}, () => descend(axis + 1)).join(', ') + ']';
  return descend(0);
}

// Kept outside executeResidentProgram: finalizer holdings must never retain
// the execution object or one of its result handles through a shared closure.
function createResourceOwner(state, buffers, references, recycle, onRelease) {
  let disposed = false, leases = 0, released = false;
  const owner = {
    get disposed() {return disposed;},
    dispose() {
      disposed = true;
      if (!leases && !released) {
        released = true;
        for (const buffer of buffers) {try {if (recycle) recycle(buffer); else buffer.destroy();} catch (error) {state.cleanupErrors.push(error);}}
        buffers.clear(); state.owners.delete(owner); onRelease?.();
      }
    },
    retain() {if (disposed) throw new Error('Resident result disposed'); ++leases;},
    release() {if (--leases === 0 && disposed) owner.dispose();},
    unreachable() {if (--references === 0) owner.dispose();},
  };
  return owner;
}

export function validateResidentProgram(program) {
  // A compiler precision assessment carries no executable plan, storage ABI or
  // accuracy permission. Refuse before context/provider/allocation effects,
  // retaining an immutable causal diagnostic for the normal caller/optimizer.
  if (program?.automatic_placement === false && program.precision_assessment) {
    const assessment = program.precision_assessment;
    need(assessment.schema === 'vektor-flow/real-precision-assessment/1' &&
      assessment.analysis_only === true && assessment.executable === false &&
      assessment.automatic_placement === false, 'invalid nonexecutable precision assessment');
    const error = unsupported(program.unsupported ?? 'original numerical contract is not proved');
    error.precisionAssessment = snapshot(assessment);
    error.compilerSourceBinding = program.compiler_source_binding;
    throw error;
  }
  need(!program?.analysis_only && !program?.precision_assessment?.executable,
    'precision analysis cannot authorize resident execution');
  need(program?.schema === schema && program.automatic_placement === true,
    program?.unsupported ?? 'normal compiler did not produce an automatic GPU program; rebuild the current compiler');
  const representation = program.representation_abi;
  const dyadic = representation?.schema === 'vektor-flow/browser-exact-representation/2';
  const legacy = representation?.schema === 'vektor-flow/browser-exact-representation/1' &&
    representation.semantic_domain === 'proven-real-exact-integral-subset' &&
    representation.range === 'all literals and intermediate bounds within [-2^24,2^24]' &&
    representation.special_values === 'nonfinite and real negative zero refused; integer zero positive' &&
    representation.error_contract === 'exact integer arithmetic; source-ordered per-operator errors';
  need((legacy || (dyadic && representation.semantic_domain === 'proven-real-exact-dyadic-subset' &&
    hasDyadicSemantics(representation.semantic_contract) && hasDyadicSemantics(program.numeric_contract))) &&
    representation.storage === 'ieee754-binary32' && representation.compute === 'ieee754-binary32' &&
    representation.components === 1 && representation.component_bytes === 4 &&
    representation.layout === 'row-major-real-components' && representation.reassociation === false &&
    representation.accumulation === 'none; reductions unsupported' &&
    representation.language_num_layout_promised === false,
    'browser representation/precision ABI mismatch');
  need(/^[a-f0-9]{64}$/.test(program.compiler_source_binding) &&
    Array.isArray(program.semantic_contract?.typed_body) &&
    Array.isArray(program.semantic_contract?.semantic_graph?.nodes) &&
    Array.isArray(program.canonical_source_contract?.typed_body) &&
    Array.isArray(program.canonical_source_contract?.semantic_graph?.nodes),
    'missing current compiler/scoped semantic contract');
  const original = new Map(program.semantic_contract.semantic_graph.nodes.map(node => [node.id,node]));
  need(Array.isArray(program.nodes) && Array.isArray(program.events) && Array.isArray(program.observations),
    'malformed normal compiler program');
  const nodes = new Map();
  for (const node of program.nodes) {
    need(Number.isSafeInteger(node.id) && node.id >= 0 && !nodes.has(node.id), 'duplicate/invalid allocation identity');
    need(node.storage === (dyadic ? 'f32-exact-dyadic' : 'f32-exact-integral') && node.elements === shapeElements(node.shape), 'dtype/shape contract mismatch');
    need(dyadic || node.precision_proof === undefined, 'legacy integral ABI cannot carry a dyadic precision proof');
    need(JSON.stringify(node.representation_abi) === JSON.stringify(representation), 'node precision ABI differs');
    const layout = node.target_layout;
    need(layout?.format === 'row-major' && JSON.stringify(layout.logical_shape) === JSON.stringify(node.shape) &&
      Array.isArray(layout.element_strides) && layout.element_strides.length === node.shape.length,
      'missing checked target layout');
    let stride = 1;
    for (let axis = node.shape.length - 1; axis >= 0; --axis) {
      need(layout.element_strides[axis] === stride, 'target stride differs'); stride *= node.shape[axis];
    }
    need(Number.isSafeInteger(node.source_semantic_id) && original.has(node.source_semantic_id) &&
      JSON.stringify(node.source_semantics) === JSON.stringify(original.get(node.source_semantic_id)),
      'node lost original scoped semantic facts');
    const quantum = dyadic ? precisionProof(node) : 0;
    need(Array.isArray(node.exact_bounds) && node.exact_bounds.length === 2 &&
      node.exact_bounds.every(n => dyadic ? dyadicValue(n,quantum) : integer(n)) &&
      node.exact_bounds[0] <= node.exact_bounds[1], 'missing exact dtype bounds');
    if (node.kind === 'literal') {
      need(Array.isArray(node.data) && node.data.length === node.elements && [...node.data].every(n =>
        (dyadic ? dyadicValue(n,quantum) : integer(n)) && !Object.is(n, -0) &&
        n >= node.exact_bounds[0] && n <= node.exact_bounds[1]), 'literal storage violates compiler proof');
    } else if (node.kind === 'runtime_input') {
      const declaration = node.declaration;
      need(declaration?.schema === 'vektor-flow/browser-retained-input/1' && declaration.readonly === true &&
        declaration.call_semantic_id === node.source_semantic_id && declaration.formal_type === node.source_type &&
        declaration.typed_parameter?.type === node.source_type &&
        declaration.typed_parameter?.name === declaration.parameter &&
        Number.isSafeInteger(declaration.parameter_index) && declaration.parameter_index >= 0 &&
        typeof declaration.function === 'string' && typeof declaration.parameter === 'string' &&
        Number.isSafeInteger(node.input), 'invalid retained formal declaration');
      const functionDeclaration = program.semantic_contract.typed_body.find(statement =>
        statement.kind === 'function' && statement.name === declaration.function);
      need(functionDeclaration && same(functionDeclaration.params?.[declaration.parameter_index],declaration.typed_parameter) &&
        Array.isArray(node.call_semantic_path) && node.call_semantic_path.at(-1) === declaration.call_semantic_id &&
        node.call_semantic_path.every(id => original.has(id)),
        'retained formal lost canonical declaration/call scope');
    } else {
      need(node.kind === 'compute' && typeof node.code === 'string' &&
        Array.isArray(node.inputs) && node.inputs.length === 2, 'unsupported region');
      const manifest = node.manifest;
      try {validateCompiledFieldManifest(manifest);}
      catch (error) {throw unsupported('compiled field ABI preflight: ' + error.message);}
      need(manifest?.dispatch_count === node.elements && manifest.output_width === 1 &&
        manifest.output_storage === 'f32' && !manifest.scratch_abi &&
        manifest.errors_required_elements === node.elements + 1 && manifest.error_summary_offset === node.elements * 4,
        'region allocation/error ABI mismatch');
    }
    nodes.set(node.id, node);
  }
  const evaluated = new Set(), observed = [];
  for (const event of program.events) {
    const node = nodes.get(event.node); need(node, 'event references missing resource');
    if (event.kind === 'evaluate') {
      need(!evaluated.has(node.id), 'resource evaluated twice');
      if (node.kind === 'runtime_input') {
        const producer = nodes.get(node.input);
        need(evaluated.has(node.input) && producer && same(producer.shape,node.shape) &&
          producer.exact_bounds[0] >= node.exact_bounds[0] && producer.exact_bounds[1] <= node.exact_bounds[1] &&
          proofContains(producer,node),
          'retained formal default dependency/type/shape/range order mismatch');
      }
      if (node.kind === 'compute') for (const input of node.inputs) {
        const producer = nodes.get(input);
        need(evaluated.has(input) && producer && (producer.shape.length === 0 ||
          JSON.stringify(producer.shape) === JSON.stringify(node.shape)), 'dependency/shape order mismatch');
      }
      if (dyadic && node.kind === 'compute') validateDyadicOperation(node,nodes);
      evaluated.add(node.id);
    } else {
      need(event.kind === 'observe' && evaluated.has(node.id), 'observation precedes producer');
      observed.push(node.id);
    }
  }
  need(evaluated.size === nodes.size && JSON.stringify(observed) === JSON.stringify(program.observations),
    'incomplete source-order program');
  return nodes;
}

// Checked binding is pure: no adapter/context creation, resource lease,
// allocation, callback or dispatch. A resident reference is a realm-local
// capability; serializing its public metadata never recreates that capability.
export function validateResidentInputs(program, inputs, {context} = {}) {
  const descriptions = validateResidentProgram(program), bindings = new Map();
  need(inputs === undefined || Array.isArray(inputs), 'retained inputs must be an array of checked formal bindings');
  for (const binding of inputs ?? []) {
    const node = descriptions.get(binding?.node);
    need(node?.kind === 'runtime_input' && !bindings.has(node.id), 'unknown or duplicate retained input slot');
    if (binding.kind === 'literal') {
      const data = Array.isArray(binding.data) ? [...binding.data] : null;
      need(same(binding.shape,node.shape) && binding.sourceType === node.source_type &&
        data && data.length === node.elements && data.every(value =>
          (node.precision_proof ? dyadicValue(value,precisionProof(node)) : integer(value)) &&
          !Object.is(value,-0) && value >= node.exact_bounds[0] && value <= node.exact_bounds[1]),
        'retained literal type/shape/range violates compiler proof');
      bindings.set(node.id, {kind:'literal', data:Object.freeze(data)});
    } else {
      need(binding.kind === 'resident', 'unsupported retained input value');
      const resident = residentStates.get(binding.result), state = contextStates.get(context);
      need(resident && state && resident.state === state && !resident.owner.disposed,
        'retained input requires a live owner on the SAME actual core device/context');
      check(state);
      const origin = resident.origin, source = resident.resource.description;
      need(origin && !origin.closed && binding.sourceGeneration === origin.sourceGeneration &&
        binding.sourceGeneration === resident.sourceGeneration &&
        binding.acceptedRevision === resident.acceptedRevision &&
        binding.acceptedRevision === origin.acceptedRevision,
        'retained input source generation or accepted revision is stale');
      need(resident.compilerSourceBinding === program.compiler_source_binding &&
        source.source_type === node.source_type && same(source.shape,node.shape) &&
        same(source.representation_abi,node.representation_abi) && same(source.target_layout,node.target_layout) &&
        source.exact_bounds[0] >= node.exact_bounds[0] && source.exact_bounds[1] <= node.exact_bounds[1] &&
        proofContains(source,node),
        'retained input compiler/type/shape/range/layout/precision/version ABI mismatch');
      bindings.set(node.id, {kind:'resident', resident});
    }
  }
  return bindings;
}

// The normal compiler returns this retained caller capability. run() preserves
// conservative CPU placement and rejects external bindings explicitly;
// executeResident() is genuine GPU qualification, never an optimizer win claim.
export function createCompiledInvocation(manifest, {wasm, typedIRText, formatter, context} = {}) {
  need(wasm instanceof Uint8Array, 'compiled invocation requires its Uint8Array WASM bytes');
  // Buffer.slice() aliases Node project bytes. Typed-array construction always
  // copies the byte values, independently of a Uint8Array subclass's slice().
  const frozen = snapshot(manifest), bytes = new Uint8Array(wasm);
  let resident = frozen.automatic_gpu_program?.automatic_placement === true
    ? createResidentInvocation(frozen.automatic_gpu_program,{context}) : undefined;
  let closed = false, busy = false, pending;
  return Object.freeze({
    get inputSlots() {return Object.freeze((frozen.automatic_gpu_program?.nodes ?? []).filter(n => n.kind === 'runtime_input'));},
    get sourceGeneration() {return resident?.sourceGeneration;},
    get acceptedRevision() {return resident?.acceptedRevision ?? 0;},
    get lastAccepted() {return resident?.lastAccepted;},
    async run({inputs,signal} = {}) {
      signal?.throwIfAborted(); need(!closed && !busy, 'compiled invocation is closed or reentrant');
      need(inputs === undefined, 'normal CPU VM runtime-input transport is not implemented');
      busy = true;
      const guard = {throwIfAborted() {signal?.throwIfAborted(); need(!closed, 'compiled invocation closed');}};
      pending = executeCompiledProgram(frozen,{wasm:bytes,typedIRText,formatter,signal:guard});
      try {return await pending;} finally {busy = false; pending = undefined;}
    },
    async executeResident(options = {}) {
      options.signal?.throwIfAborted(); need(!closed && !busy, 'compiled invocation is closed or reentrant');
      // Pure validation precedes constructing the retained invocation too.
      if (!resident) validateResidentInputs(frozen.automatic_gpu_program,options.inputs,{context});
      resident ??= createResidentInvocation(frozen.automatic_gpu_program,{context});
      busy = true;
      try {pending = resident.run(options); return await pending;} finally {busy = false; pending = undefined;}
    },
    async close() {closed = true; await resident?.close(); await Promise.allSettled(pending ? [pending] : []);},
  });
}

export function createResidentInvocation(program, {context} = {}) {
  const frozen = snapshot(program); validateResidentProgram(frozen);
  if (context !== undefined) {
    const state = contextStates.get(context);
    need(state?.retainedInvocationABI === 'vektor-flow/browser-retained-invocation/1',
      'unowned or incompatible retained context lifetime ABI');
    check(state);
  }
  const invocation = {program:frozen,context,closed:false,busy:false,pending:null,acceptedRevision:0,lastAccepted:undefined,
    sourceGeneration:`${frozen.compiler_source_binding}:${++engineOwner.nextInvocationIdentity}`,
    literals:new Map(),errors:new Map(),free:new Map(),bufferKeys:new Map(),owners:new Set(),cachedBuffers:new Set(),cacheOwner:undefined};
  let closePromise;
  const capability = Object.freeze({
    sourceGeneration:invocation.sourceGeneration,
    get acceptedRevision() {return invocation.acceptedRevision;},
    get lastAccepted() {return invocation.lastAccepted;},
    run(options = {}) {
      options.signal?.throwIfAborted();
      need(!invocation.closed && !invocation.busy, 'retained invocation is closed or reentrant');
      need(options.expectedRevision === undefined || options.expectedRevision === invocation.acceptedRevision,
        'retained invocation accepted revision is stale');
      need(options.sourceGeneration === undefined || options.sourceGeneration === invocation.sourceGeneration,
        'retained invocation source generation differs');
      // Snapshot literal input payloads synchronously, before the first await.
      const bindings = validateResidentInputs(frozen,options.inputs,{context:invocation.context});
      invocation.busy = true;
      const pending = executeProgram(frozen,{...options,context:invocation.context},invocation,bindings);
      invocation.pending = pending;
      return pending.finally(() => {invocation.busy = false; invocation.pending = null;});
    },
    close() {
      if (closePromise) return closePromise;
      invocation.closed = true;
      closePromise = (async () => {
        await Promise.allSettled(invocation.pending ? [invocation.pending] : []);
        for (const owner of invocation.owners) owner.dispose();
        invocation.cacheOwner?.dispose(); // Escaped literal backing retires behind transitive leases.
        // Error scratch never escapes as output and own pending work is joined.
        for (const buffer of invocation.errors.values()) buffer.destroy();
        for (const pool of invocation.free.values()) for (const buffer of pool) buffer.destroy();
        invocation.literals.clear(); invocation.errors.clear(); invocation.free.clear(); invocation.bufferKeys.clear();
        invocation.lastAccepted = undefined;
        contextStates.get(invocation.context)?.invocations?.delete(invocation);
      })();
      return closePromise;
    },
  });
  invocation.close = capability.close;
  return capability;
}

export async function executeResidentProgram(program, options = {}) {
  // One-shot compatibility route keeps its previous ownership and allocation
  // lifetime. Repeated callers use the compiler's createInvocation() capability.
  const frozen = snapshot(program);
  const bindings = validateResidentInputs(frozen,options.inputs,{context:options.context});
  return executeProgram(frozen,options,undefined,bindings);
}

async function executeProgram(program, {context, observe = true, onOperation, signal}, invocation, bindings) {
  signal?.throwIfAborted();
  const descriptions = validateResidentProgram(program);
  // Resident bindings required an existing context during pure admission.
  context ??= await getDefaultCoreGPUContext({signal});
  signal?.throwIfAborted();
  const state = contextStates.get(context); need(state, 'unowned core GPU context');
  check(state);
  if (invocation) {
    need(!invocation.closed, 'retained invocation closed');
    need(state.retainedInvocationABI === 'vektor-flow/browser-retained-invocation/1',
      'incompatible retained context lifetime ABI; create the updated core context');
    invocation.context = context; state.invocations.add(invocation);
  }
  // Preflight ALL device limits before resources or onOperation callbacks.
  for (const node of descriptions.values()) {
    const count = node.elements + (node.kind === 'compute' ? 1 : 0);
    need(count * 4 <= state.device.limits.maxBufferSize && count * 4 <= state.device.limits.maxStorageBufferBindingSize &&
      (node.kind !== 'compute' || Math.ceil(node.elements/64) <= state.device.limits.maxComputeWorkgroupsPerDimension),
      'resident program exceeds actual device limits');
  }
  const origin = invocation ?? {sourceGeneration:`${program.compiler_source_binding}:${++engineOwner.nextInvocationIdentity}`,
    acceptedRevision:0,closed:false};
  const borrowed = [...bindings.values()].filter(value => value.kind === 'resident').map(value => value.resident);
  const alive = () => {
    check(state); signal?.throwIfAborted();
    need(!origin.closed, 'retained invocation closed');
    // Admission acquired immutable snapshot leases before effects. A producer
    // may close or accept a newer revision afterwards; that retires its own
    // handles, while this already-admitted lease keeps the exact backing alive.
    // New uses still refuse the closed/stale capability in pure preflight.
  };
  alive();
  const leased = [];
  try {for (const resident of borrowed) {resident.owner.retain(); leased.push(resident);}}
  catch (error) {for (const resident of leased) resident.owner.release(); throw error;}
  const resources = new Map(), buffers = new Set();
  let stdout = '';
  const dependencyEdges = [], inputBindings = [];
  const activity = {buffersCreated:0,buffersReused:0,staticLiteralUploads:0,staticLiteralCacheHits:0,
    runtimeInputPayloadUploadBytes:0,pipelineCreates:0,pipelineCacheHits:0,errorBufferReuses:0};
  const neededLiterals = new Set(program.observations);
  for (const node of descriptions.values()) {
    if (node.kind === 'compute') for (const input of node.inputs) neededLiterals.add(input);
    if (node.kind === 'runtime_input' && !bindings.has(node.id)) neededLiterals.add(node.input);
  }
  const recycle = invocation ? buffer => {
    const key = invocation.bufferKeys.get(buffer); invocation.bufferKeys.delete(buffer);
    if (!invocation.closed && !state.closed && !state.lost && key !== undefined) {
      const pool = invocation.free.get(key) ?? [];
      // At most one free backing per node; live result leases are never reused.
      if (pool.length === 0) {pool.push(buffer); invocation.free.set(key,pool); return;}
    }
    buffer.destroy();
  } : undefined;
  if (invocation && !invocation.cacheOwner) {
    invocation.cacheOwner = createResourceOwner(state,invocation.cachedBuffers,1);
    state.owners.add(invocation.cacheOwner);
  }
  invocation?.cacheOwner.retain();
  const owner = createResourceOwner(state,buffers,program.observations.length+1,recycle,() => {
    invocation?.owners.delete(owner);
    invocation?.cacheOwner.release();
    for (const resident of leased) resident.owner.release();
  });
  state.owners.add(owner); invocation?.owners.add(owner);
  const allocate = (count,key) => {
    const pool = invocation?.free.get(key);
    let buffer = pool?.pop();
    if (buffer) ++activity.buffersReused;
    else {buffer = createFieldBuffer(state.device,count,GPUBufferUsage.VERTEX); ++activity.buffersCreated;}
    if (invocation) invocation.bufferKeys.set(buffer,key);
    buffers.add(buffer); return buffer;
  };
  const identity = buffer => {
    state.allocationIdentities ??= new WeakMap();
    if (!state.allocationIdentities.has(buffer))
      state.allocationIdentities.set(buffer,`${state.contextIdentity}:${++state.nextAllocation}`);
    return state.allocationIdentities.get(buffer);
  };
  const read = async resource => {
    // External reads acquired owner.retain() before their first await; close
    // must not invalidate an already-admitted read's backing mid-completion.
    return new Float32Array(await readBytes(state, resource.buffer, 0, resource.description.elements * 4));
  };
  const perform = async () => {
  try {
  await scoped(state, async () => {
    for (const event of program.events) {
      alive();
      const node = descriptions.get(event.node);
      if (event.kind === 'observe') {
        if (observe) {
          const values = await read(resources.get(node.id));
          signal?.throwIfAborted();
          stdout += formatValues(values, node.shape) + '\n';
        }
        continue;
      }
      if (node.kind === 'runtime_input') {
        const binding = bindings.get(node.id);
        if (!binding || binding.kind === 'resident') {
          const prior = binding ? binding.resident.resource : resources.get(node.input);
          resources.set(node.id,{...prior,description:node}); // Actual SAME backing; never read/reupload.
          inputBindings.push(Object.freeze({node:node.id,kind:binding ? 'resident' : 'default',
            allocationIdentity:prior.identity,sourceGeneration:binding?.resident.sourceGeneration,
            acceptedRevision:binding?.resident.acceptedRevision,payloadReadbackBytes:0,payloadUploadBytes:0}));
        } else {
          const buffer = allocate(node.elements,node.id);
          state.device.queue.writeBuffer(buffer,0,new Float32Array(binding.data));
          activity.runtimeInputPayloadUploadBytes += node.elements*4;
          resources.set(node.id,{buffer,description:node,identity:identity(buffer)});
        }
        continue;
      }
      // An overridden immutable literal operand has no evaluation effects.
      // Keep numerical default producers source ordered; elide only unused
      // literal storage, so a resident payload is never uploaded as its seed.
      if (node.kind === 'literal' && !neededLiterals.has(node.id)) continue;
      if (node.kind === 'literal' && invocation?.literals.has(node.id)) {
        ++activity.staticLiteralCacheHits;
        resources.set(node.id,invocation.literals.get(node.id)); continue;
      }
      const buffer = allocate(node.elements,node.id), resource = {buffer, description:node,
        identity:identity(buffer)};
      resources.set(node.id, resource);
      if (node.kind === 'literal') {
        state.device.queue.writeBuffer(buffer, 0, new Float32Array(node.data)); ++activity.staticLiteralUploads;
        if (invocation) {invocation.literals.set(node.id,resource); invocation.cachedBuffers.add(buffer); buffers.delete(buffer); invocation.bufferKeys.delete(buffer);}
        continue;
      }
      onOperation?.({node:node.id, operation:'prepare-compiler-owned-region'});
      alive();
      // Code plus complete ABI keys the context-local pipeline. No cache may
      // substitute resident inputs or a previously computed numerical result.
      const key = JSON.stringify([program.compiler_source_binding, program.representation_abi,
        node.precision_proof, node.inputs.map(id => descriptions.get(id).precision_proof),
        node.target_layout, node.code, node.manifest]);
      let kernel = state.pipelines.get(key);
      if (!kernel) {
        ++activity.pipelineCreates;
        kernel = await createCompiledFieldKernel(state.device, node.code, node.manifest,
          {label:`core-region-${node.id}`, onOperation:operation => {onOperation?.({node:node.id,operation}); alive();}});
        state.pipelines.set(key, kernel);
      } else ++activity.pipelineCacheHits;
      alive(); // Pipeline preparation may have awaited for a long time.
      let errors = invocation?.errors.get(node.id);
      if (errors) ++activity.errorBufferReuses;
      if (!errors) {
        errors = allocate(node.elements+1,`errors:${node.id}`);
        if (invocation) {invocation.errors.set(node.id,errors); buffers.delete(errors); invocation.bufferKeys.delete(errors);}
      }
      try {
        const binding = kernel.bind({params:resources.get(node.inputs[0]).buffer,
          values:resources.get(node.inputs[1]).buffer, result:buffer, errors, count:node.elements});
        const encoder = state.device.createCommandEncoder(); encoder.clearBuffer(errors); binding.encode(encoder);
        onOperation?.({node:node.id, operation:'submit-real-compute'});
        alive();
        state.device.queue.submit([encoder.finish()]);
        // Four bytes only: the canonical shader invalidates the WHOLE packet.
        // Preserve this synchronization boundary before any dependent dispatch
        // or graphics. Payloads never traverse the host on dependency edges.
        const bits = new Uint32Array(await readBytes(state, errors, binding.summaryOffset, 4))[0];
        if (bits) throw new Error(`GPU_NUMERICAL_ERROR: region ${node.id}, canonical error bits ${bits}`);
        dependencyEdges.push(Object.freeze({region:node.id,
          inputs:Object.freeze(node.inputs.map(id => resources.get(id).identity)), result:resource.identity}));
      } finally {if (!invocation) {errors.destroy(); buffers.delete(errors);}}
    }
    await state.device.queue.onSubmittedWorkDone();
    alive();
  });
  alive();
  const acceptedRevision = origin.acceptedRevision + 1;
  const output = id => {
    const resource = resources.get(id), node = resource.description;
    const result = Object.freeze({
      kind:'resident-array', allocationIdentity:resource.identity, shape:Object.freeze([...node.shape]),
      sourceType:node.source_type, storage:node.storage, byteLength:node.elements * 4,
      sourceGeneration:origin.sourceGeneration, acceptedRevision,
      async read() {
        check(state); owner.retain();
        const transaction = (async () => {
          try {return await scoped(state, () => read(resource));} finally {owner.release();}
        })();
        state.pending.add(transaction);
        try {return await transaction;} finally {state.pending.delete(transaction);}
      },
    });
    residentStates.set(result, {state,owner,resource,origin,sourceGeneration:origin.sourceGeneration,
      acceptedRevision,compilerSourceBinding:program.compiler_source_binding}); return result;
  };
  // Only explicitly observed values are exported. Intermediates are private
  // device resources and keep their actual allocation/dependency identities.
  const execution = Object.freeze({stdout, backend:state.identity, context,
    outputs:Object.freeze(program.observations.map(output)),
    dispose:() => owner.dispose(),
    residency:Object.freeze({dependencyPayloadReadbacks:0, errorSummaryBytesPerDispatch:4,
      observationReadback:observe, backend:'WebGPU', sameDeviceConsumerRequired:true,
      dependencyEdges:Object.freeze(dependencyEdges),inputBindings:Object.freeze(inputBindings),
      resourceActivity:Object.freeze(activity)}),
  });
  if (resultFinalizer) {
    resultFinalizer.register(execution, owner);
    for (const result of execution.outputs) resultFinalizer.register(result, owner);
  }
  // Publish only after complete numerical/error/scope completion and the last
  // cancellation/generation guard. Failure preserves the prior accepted value.
  origin.acceptedRevision = acceptedRevision;
  if (invocation) invocation.lastAccepted = execution;
  return execution;
  } catch (reason) {
    // Join failure drain and owner cleanup as part of the SAME transaction.
    // Cancellation reasons can be arbitrary/falsy/frozen and remain untouched.
    try {await state.device.queue.onSubmittedWorkDone();} catch (error) {state.cleanupErrors.push(error);}
    finally {owner.dispose();}
    throw reason;
  }
  };
  const transaction = perform();
  state.pending.add(transaction);
  try {return await transaction;} finally {
    state.pending.delete(transaction);
  }
}

// Explicit versioned physical consumer ABI, separate from the public num type.
// This supported format has no index buffer; row identities/semantic axes remain
// attached to the resource instead of being inferred from byte counts.
export const packedGeometryABI = Object.freeze({
  schema:'vektor-flow/resident-geometry/1', format:'position3-normal3-color4-f32',
  access:'read-only-vertex', topology:'triangle-list', indexFormat:null,
  componentType:'ieee754-binary32', componentCount:10, arrayStride:40,
  attributes:Object.freeze([
    Object.freeze({semantic:'position', format:'float32x3', offset:0, shaderLocation:0}),
    Object.freeze({semantic:'normal', format:'float32x3', offset:12, shaderLocation:1}),
    Object.freeze({semantic:'color', format:'float32x4', offset:24, shaderLocation:2}),
  ]),
});

function graphicsResident(result, context) {
  const resident = residentStates.get(result), state = contextStates.get(context);
  need(resident && state && resident.state === state && !resident.owner.disposed,
    'graphics requires a live result on the SAME actual core device/context');
  check(state);
  need(state.graphicsLifetimeABI === 'vektor-flow/resident-graphics-lifetime/1' &&
    typeof context.registerConsumer === 'function', 'incompatible graphics lifetime ABI; use the current core context');
  const node = resident.resource.description;
  need(!resident.origin.closed && resident.sourceGeneration === resident.origin.sourceGeneration &&
    resident.acceptedRevision === resident.origin.acceptedRevision,
    'graphics source generation or accepted revision is stale');
  need(node.storage === 'f32-exact-integral' && node.shape.length === 2 &&
    node.shape[1] === packedGeometryABI.componentCount && node.shape[0] % 3 === 0 &&
    node.representation_abi?.storage === 'ieee754-binary32' && node.representation_abi?.components === 1 &&
    node.representation_abi?.component_bytes === 4 &&
    node.representation_abi?.layout === 'row-major-real-components' &&
    node.target_layout?.format === 'row-major' && same(node.target_layout.logical_shape,node.shape) &&
    same(node.target_layout.element_strides,[10,1]),
    'graphics requires exact compatible typed packed triangle vertices; no precision conversion');
  need(resident.resource.buffer.usage & GPUBufferUsage.VERTEX, 'result was not allocated for vertex access');
  return resident;
}

export function describeResidentGraphics(result, {context} = {}) {
  const resident = graphicsResident(result, context), node = resident.resource.description;
  return snapshot({...packedGeometryABI, compilerSourceBinding:resident.compilerSourceBinding,
    sourceType:node.source_type, shape:node.shape, count:node.shape[0], byteOffset:0,
    byteLength:node.elements * 4, elementStrides:node.target_layout.element_strides,
    representationABI:node.representation_abi, sourceSemantics:node.source_semantics,
    sourceGeneration:resident.sourceGeneration, acceptedRevision:resident.acceptedRevision,
    contextIdentity:resident.state.contextIdentity, graphicsLifetimeABI:resident.state.graphicsLifetimeABI,
    allocationIdentity:result.allocationIdentity,
    backend:'WebGPU', immutable:true});
}

// Acquire synchronously before a renderer queues work or the producer closes.
// The lease is a realm-local capability; metadata/foreign handles cannot mint it.
export function retainResidentGraphics(result, {context, contract, signal} = {}) {
  signal?.throwIfAborted();
  const resident = graphicsResident(result, context), state = resident.state;
  const description = describeResidentGraphics(result, {context});
  need(contract !== undefined && same(contract,description),
    'graphics typed resource contract differs (generation/revision/type/layout/precision/binding)');
  check(state); resident.owner.retain();
  let closed = false, busy = false, pending, closePromise;
  const lease = Object.freeze({
    description,
    consume({encode, observeCompletion, signal:drawSignal} = {}) {
      need(!closed && !busy && typeof encode === 'function', 'graphics lease closed, busy or missing encoder');
      check(state); signal?.throwIfAborted(); drawSignal?.throwIfAborted();
      busy = true;
      const alive = () => {check(state); signal?.throwIfAborted(); drawSignal?.throwIfAborted();};
      pending = scoped(state, async () => {
        try {
          alive();
          const encoder = state.device.createCommandEncoder();
          const resource = Object.freeze({...description, buffer:resident.resource.buffer,
            device:state.device, vertexCount:description.count});
          const encoded = encode(encoder, resource);
          // Always join an accidental asynchronous encoder before releasing the
          // resource, but refuse it; it must never become a submission route.
          if (encoded && typeof encoded.then === 'function') {
            await encoded;
            throw unsupported('graphics encoding must be synchronous within its lease');
          }
          alive(); state.device.queue.submit([encoder.finish()]);
          await state.device.queue.onSubmittedWorkDone(); alive();
          const observation = await observeCompletion?.(); alive();
          return Object.freeze({backend:state.identity, allocationIdentity:description.allocationIdentity,
            sourceGeneration:description.sourceGeneration, acceptedRevision:description.acceptedRevision,
            contract:description, sameDevice:true, payloadReadbackBytes:0, payloadUploadBytes:0,
            completed:true, observation});
        } catch (reason) {
          try {await state.device.queue.onSubmittedWorkDone();} catch (error) {state.cleanupErrors.push(error);}
          throw reason;
        }
      });
      const transaction = pending;
      state.pending.add(transaction);
      return transaction.finally(() => {state.pending.delete(transaction); busy = false; pending = undefined;});
    },
    close() {
      if (closePromise) return closePromise;
      closed = true;
      closePromise = (async () => {
        await Promise.allSettled(pending ? [pending] : []);
        resident.owner.release(); unregister();
      })();
      return closePromise;
    },
  });
  let unregister;
  try {unregister = context.registerConsumer(lease.close);}
  catch (reason) {resident.owner.release(); throw reason;}
  return lease;
}

export async function consumeResidentResult(result, {context, format, contract, ...options} = {}) {
  need(format === packedGeometryABI.format, 'unsupported graphics format');
  const lease = retainResidentGraphics(result, {context,
    contract:contract ?? describeResidentGraphics(result,{context}), signal:options.signal});
  try {return await lease.consume(options);} finally {await lease.close();}
}
