// Execution adapter for compiler-owned numeric field artifacts. All numerical
// transformations reside in generated VKF shaders, never in this transport layer.
import {GPUBufferUsage, GPUShaderStage} from './vkf-webgpu-constants.mjs';
// Pure admission shared by whole-program preflight and kernel construction.
// No device/context/resource access occurs in this function.
export function validateCompiledFieldManifest(manifest) {
  if (manifest.backend !== 'compiler-owned-canonical-typed-ir-wgsl-real-f32' ||
      manifest.workgroup_size !== 64 ||
      manifest.schema !== 'vektor-flow/compiled-wgsl-field-candidate/1' ||
      manifest.error_summary_clear_before_dispatch !== true) throw new Error('Unsupported compiled field ABI');
  const outputStorage=manifest.output_storage||'f32';
  if(!['f32','u32'].includes(outputStorage)||!Array.isArray(manifest.bindings)||manifest.bindings.length!==4||
    manifest.bindings[0]!=='params:read-f32'||manifest.bindings[1]!=='values:read-f32'||
    manifest.bindings[2]!==`results:write-${outputStorage}`||manifest.bindings[3]!=='errors:read-write-u32-atomic')throw Error('Unsupported compiled output storage');
  const outputWidth=manifest.output_width;
  if(!Number.isInteger(outputWidth)||outputWidth<1||outputWidth>256)throw new Error('Invalid compiled field output packet');
  const dynamic = manifest.dispatch_count_mode === 'result-buffer-length';
  const fixed = manifest.dispatch_count_mode === 'fixed';
  if ((!dynamic && !fixed) || (dynamic && (manifest.dispatch_count !== 0 ||
      manifest.errors_required_elements !== 'invocation-count+1' ||
      manifest.error_summary_offset !== 'invocation-count*4')) ||
      (fixed && (!Number.isInteger(manifest.dispatch_count) || manifest.dispatch_count < 1 ||
      manifest.errors_required_elements !== manifest.dispatch_count+1 ||
      manifest.error_summary_offset !== manifest.dispatch_count*4))) {
    throw new Error('Compiled field error ABI mismatch');
  }
  return {outputStorage,outputWidth,dynamic,fixed};
}

export async function createCompiledFieldKernel(device, code, manifest, {label = 'compiled-field', onOperation} = {}) {
  let operation = 'validate-ABI', callbackFailed = false, callbackReason;
  const current = name => {
    operation = name;
    try {onOperation?.(name);} catch (reason) {callbackFailed = true; callbackReason = reason; throw reason;}
  };
  try {
  const {outputWidth} = validateCompiledFieldManifest(manifest);
  current('GPUDevice.createShaderModule');
  const module = device.createShaderModule({code, label});
  current('GPUShaderModule.getCompilationInfo');
  const info = await module.getCompilationInfo();
  const failures = info.messages.filter(message => message.type === 'error');
  if (failures.length) throw new Error(failures.map(x => `${x.lineNum}:${x.linePos} ${x.message}`).join('\n'));
  current('GPUDevice.createBindGroupLayout');
  const groupLayout = device.createBindGroupLayout({entries:[0,1,2,3].map(binding => ({
    binding, visibility:GPUShaderStage.COMPUTE,
    buffer:{type:binding < 2 ? 'read-only-storage' : 'storage'}
  }))});
  current('GPUDevice.createPipelineLayout');
  const layout = device.createPipelineLayout({bindGroupLayouts:[groupLayout]});
  current('GPUDevice.createComputePipelineAsync');
  const pipeline = await device.createComputePipelineAsync({
    label, layout,
    compute:{module,entryPoint:'vkf_field'}
  });
  current('ready');
  return Object.freeze({
    bind({params,values,result,errors,count}) {
      if (!Number.isInteger(count) || count < 1 || result.size !== count*outputWidth*4 ||
          errors.size < (count+1)*4 || params.size < 4 || values.size < 4) {
        throw new RangeError('Invalid compiled field buffers');
      }
      if (manifest.dispatch_count !== 0 && manifest.dispatch_count !== count) {
        throw new RangeError('Compiled field dispatch size mismatch');
      }
      if (params===result || values===result || params===errors || values===errors || result===errors) {
        throw new Error('Compiled field outputs must not alias inputs');
      }
      const groups = Math.ceil(count/64);
      if (groups > device.limits.maxComputeWorkgroupsPerDimension) {
        throw new RangeError('Compiled field exceeds device dispatch limit');
      }
      const group = device.createBindGroup({layout:groupLayout,entries:
        [params,values,result,errors].map((buffer,binding)=>({binding,resource:{buffer}}))});
      const dispatch=(pass,invocations=count)=>{
        if(!Number.isInteger(invocations)||invocations<0||invocations>count)throw new RangeError('Invalid active invocation count');
        pass.setPipeline(pipeline);pass.setBindGroup(0,group);
        pass.dispatchWorkgroups(Math.ceil(invocations/64));
      };
      const dispatchIndirect=(pass,buffer,offset=0)=>{
        if(!buffer||!(buffer.usage&GPUBufferUsage.INDIRECT)||!Number.isSafeInteger(offset)||offset<0||offset%4||buffer.size<offset+12)throw new RangeError('Invalid indirect dispatch buffer');
        pass.setPipeline(pipeline);pass.setBindGroup(0,group);pass.dispatchWorkgroupsIndirect(buffer,offset);
      };
      return Object.freeze({count,summaryOffset:count*4,dispatch,dispatchIndirect,encode(encoder, timestampWrites) {
        const pass = encoder.beginComputePass(timestampWrites ? {timestampWrites} : {});
        dispatch(pass);pass.end();
      }});
    }
  });
  } catch (cause) {
    if (callbackFailed) throw callbackReason; // Cancellation and callback reasons can be arbitrary/falsy.
    throw new Error(`${label}: ${operation}: ${cause.message ?? String(cause)}`, {cause});
  }
}

export function createFieldBuffer(device, dataOrCount, extraUsage=0) {
  const data = ArrayBuffer.isView(dataOrCount) ? dataOrCount : null;
  const size = data ? data.byteLength : dataOrCount*4;
  if (!Number.isSafeInteger(size) || size < 4 || size%4) throw new RangeError('Invalid field buffer size');
  const buffer=device.createBuffer({size,usage:GPUBufferUsage.STORAGE|
    GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST|extraUsage});
  if(data)device.queue.writeBuffer(buffer,0,data);
  return buffer;
}
