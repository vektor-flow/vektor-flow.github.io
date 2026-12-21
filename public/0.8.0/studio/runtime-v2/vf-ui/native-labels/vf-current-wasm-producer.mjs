const need = (ok, message) => { if (!ok) throw new Error(message); };
const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const identityKeys = ['compilerSha256', 'programSha256', 'catalogSha256',
  'resourceClosureSha256', 'sourceClosureSha256', 'wasmSha256', 'manifestSha256',
  'compilerSourceBinding', 'entrySourceSha256'];
const sameIdentity = (a, b) => a && b &&
  JSON.stringify(Object.keys(a).sort()) === JSON.stringify(Object.keys(b).sort()) &&
  Object.keys(a).every(key => a[key] === b[key]);
const digest = async bytes => Array.from(new Uint8Array(
  await crypto.subtle.digest('SHA-256', bytes)), n => n.toString(16).padStart(2, '0')).join('');

// Keep one verified module per page for subsequent worker lifetimes.
let verifiedModule;

/** Load an actual current-compiler emitted math_layout_kernel, never a native
 * recording. Its identity is NEW; do not reuse the native executable's bundle
 * identity. The current provider still validates boxes and physical font keys.
 * Abort, timeout and close permanently retire this owned worker and all calls.
 */
export async function loadCurrentWasmLabelProducer({files, identity,
  fetch: fetcher = globalThis.fetch, WorkerClass = globalThis.Worker,
  signal, timeoutMs = 12000, downloadTimeoutMs = 180000} = {}) {
  for (const key of identityKeys) need(hash(identity?.[key]), 'WASM_LABEL_IDENTITY_' + key);
  need(identity.target === 'wasm', 'WASM_LABEL_TARGET');
  need(identity.programSha256 === identity.wasmSha256, 'WASM_LABEL_PROGRAM_ARTIFACT');
  need(Number.isSafeInteger(timeoutMs) && timeoutMs > 0, 'WASM_LABEL_TIMEOUT');
  need(Number.isSafeInteger(downloadTimeoutMs) && downloadTimeoutMs > 0, 'WASM_LABEL_DOWNLOAD_TIMEOUT');
  const pins = Object.freeze(structuredClone(identity));
  const abort = new AbortController();
  let worker, loading = [], closed = false, nextId = 0;
  // Layout runs about a third of a second per formula inside the guest. Further
  // workers, each with the same verified module and catalog, typeset in parallel.
  const pool = [], poolLimit = Math.max(1, Math.min(4, (globalThis.navigator?.hardwareConcurrency ?? 2) - 1));
  const pending = new Map();
  const close = (reason = new Error('WASM_LABEL_CLOSED')) => {
    if (closed) return;
    closed = true; abort.abort(reason);
    signal?.removeEventListener('abort', onAbort);
    // Browser Worker.terminate stops execution immediately; this guest cannot
    // start children or external host work because all imports were refused.
    worker?.terminate();
    for (const member of pool) member.worker.terminate();
    for (const row of [...pending.values()]) row.reject(reason);
  };
  const onAbort = () => close(signal.reason ?? new DOMException('Aborted', 'AbortError'));
  signal?.addEventListener('abort', onAbort, {once: true});
  const unverifiedAssets = new Set(['wasm', 'manifest', 'catalog']);
  const loadTimeout = (loadPhase, idleAsset) => Object.assign(new Error('WASM_LABEL_LOAD_TIMEOUT'), {
    loadPhase, idleAsset, unverifiedAssets: Object.freeze([...unverifiedAssets]),
  });
  const downloadTimer = setTimeout(() => close(loadTimeout('asset-deadline')), downloadTimeoutMs);
  try {
    if (signal?.aborted) onAbort();
    need(!closed, 'WASM_LABEL_CLOSED');
    async function read(name, expected) {
      const file = files?.[name];
      need(file?.url && file.sha256 === expected, 'WASM_LABEL_FILE_PIN_' + name);
      // Each transfer may take longer than a worker request as long as it keeps advancing.
      let idleTimer;
      const noteProgress = () => {
        clearTimeout(idleTimer);
        idleTimer = setTimeout(() => close(loadTimeout('asset-idle', name)), timeoutMs);
      };
      noteProgress();
      try {
        const response = await fetcher(file.url, {signal: abort.signal});
        need(response.ok, 'WASM_LABEL_FETCH_' + name);
        noteProgress();
        const body = response.body?.pipeThrough(new TransformStream({
          transform(chunk, controller) {
            if (chunk.byteLength) noteProgress();
            controller.enqueue(chunk);
          },
        }));
        const bytes = await (body ? new Response(body).arrayBuffer() : response.arrayBuffer());
        need(await digest(bytes) === expected, 'WASM_LABEL_FILE_CHANGED_' + name);
        unverifiedAssets.delete(name);
        return bytes;
      } finally { clearTimeout(idleTimer); }
    }
    loading = [
      read('wasm', pins.wasmSha256), read('manifest', pins.manifestSha256),
      read('catalog', pins.catalogSha256),
    ];
    const [wasm, manifestBytes, catalogBytes] = await Promise.all(loading);
    clearTimeout(downloadTimer);
    need(!closed, 'WASM_LABEL_CLOSED');
    const decoder = new TextDecoder('utf-8', {fatal: true});
    const manifest = JSON.parse(decoder.decode(manifestBytes));
    const catalogCopy = catalogBytes.slice(0);
    const attach = target => {
    target.onmessage = ({data}) => {
      const row = pending.get(data?.id);
      if (!row) return;
      if (data.error) { row.reject(new Error(data.error)); return; }
      if (!sameIdentity(data.identity, pins)) {
        close(new Error('WASM_LABEL_CHANGED_IDENTITY')); return;
      }
      row.resolve(data);
    };
    target.onerror = event => close(new Error(event.message || 'WASM_LABEL_WORKER_FAILED'));
    target.onmessageerror = () => close(new Error('WASM_LABEL_MESSAGE_FAILED'));
    return target;
    };
    worker = attach(new WorkerClass(new URL('./vf-current-wasm-label-worker.mjs', import.meta.url), {type: 'module'}));
    function request(message, requestSignal, transfer = [], target = worker) {
      return new Promise((resolve, reject) => {
        if (closed) { reject(new Error('WASM_LABEL_CLOSED')); return; }
        const id = ++nextId;
        const onRequestAbort = () => close(requestSignal.reason ?? new DOMException('Aborted', 'AbortError'));
        const timer = setTimeout(() => close(message.type === 'initialize'
          ? loadTimeout('worker-initialize') : new Error('WASM_LABEL_TIMEOUT')), timeoutMs);
        const settle = callback => value => {
          clearTimeout(timer); requestSignal?.removeEventListener('abort', onRequestAbort);
          pending.delete(id); callback(value);
        };
        pending.set(id, {resolve: settle(resolve), reject: settle(reject)});
        requestSignal?.addEventListener('abort', onRequestAbort, {once: true});
        if (requestSignal?.aborted) { onRequestAbort(); return; }
        try { target.postMessage({id, ...message}, transfer); }
        catch (error) { close(error); }
      });
    }
    const compiled = verifiedModule?.sha256 === pins.wasmSha256 ? verifiedModule.module : undefined;
    const initialized = await request({
      type: 'initialize', wasm: compiled ? undefined : wasm, module: compiled,
      manifest, catalogBytes, identity: pins,
    }, undefined, compiled ? [catalogBytes] : [wasm, catalogBytes]);
    if (globalThis.WebAssembly && initialized.module instanceof WebAssembly.Module) {
      verifiedModule = {sha256: pins.wasmSha256, module: initialized.module};
    }
    pool.push({worker, busy: 0, ready: Promise.resolve()});
    // An idle worker takes the request; otherwise a new one is started up to
    // the limit, and beyond that the least loaded worker queues it.
    function member() {
      let best = pool[0];
      for (const candidate of pool) if (candidate.busy < best.busy) best = candidate;
      if (best.busy > 0 && pool.length < poolLimit && verifiedModule?.sha256 === pins.wasmSha256) {
        const extra = attach(new WorkerClass(new URL('./vf-current-wasm-label-worker.mjs', import.meta.url), {type: 'module'}));
        best = {worker: extra, busy: 0, ready: request({type: 'initialize', module: verifiedModule.module,
          manifest, catalogBytes: catalogCopy, identity: pins}, undefined, [], extra)};
        pool.push(best);
      }
      return best;
    }
    return Object.freeze({identity: pins,
      async typeset(run, expectedIdentity, {signal: requestSignal} = {}) {
        need(sameIdentity(expectedIdentity, pins), 'WASM_LABEL_CHANGED_IDENTITY');
        const requestedIdentity = {...expectedIdentity};
        need(run?.kind === 'math' && typeof run.source === 'string' &&
          run.display !== true && run.font_size === undefined, 'WASM_LABEL_PROFILE_UNSUPPORTED');
        const source = run.source;
        const chosen = member();
        chosen.busy++;
        // A request owns the worker timeout only while it is actually running.
        const task = chosen.ready.then(() =>
          request({type: 'typeset', source}, requestSignal, [], chosen.worker));
        chosen.ready = task.then(() => {}, () => {});
        let result;
        try { result = await task; } finally { chosen.busy--; }
        need(!closed, 'WASM_LABEL_CLOSED');
        need(result.source === source, 'WASM_LABEL_CHANGED_SOURCE');
        return {source, identity: requestedIdentity, box: result.box, timing: result.timing};
      },
      close: () => close(),
    });
  } catch (error) {
    const reason = abort.signal.aborted ? abort.signal.reason : error;
    close(reason);
    await Promise.allSettled(loading); // Join all aborted asset reads too.
    throw reason;
  } finally { clearTimeout(downloadTimer); }
}
