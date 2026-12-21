// Node-only lazy host backend. Imported by the core only on a GPU request in
// Node with no actual navigator.gpu or explicit embedding provider/pair.
// API/version evidence: recipes/wasm-automatic-gpu/NODE-WEBGPU-DEPENDENCY.json.
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {GPUBufferUsage, GPUMapMode, GPUShaderStage} from './vkf-webgpu-constants.mjs';

export async function loadNodeWebGPUProvider({backend, onBoundary} = {}) {
  const selected = backend ?? ({linux:'vulkan', darwin:'metal', win32:'d3d12'})[process.platform];
  if (!['vulkan','metal','d3d12','d3d11','opengl','opengles'].includes(selected))
    throw new Error('GPU_UNAVAILABLE: unsupported Node WebGPU backend configuration');
  // Resolve the exact declared dependency; never search alternate packages,
  // install on import, use null/software flags, or overwrite navigator.
  onBoundary?.('node-provider-resolve');
  const entry = import.meta.resolve('webgpu');
  onBoundary?.('node-provider-version');
  const metadata = JSON.parse(await readFile(new URL('./package.json', entry), 'utf8'));
  if (metadata.name !== 'webgpu' || metadata.version !== '0.6.1' || metadata.type !== 'module' || metadata.main !== 'index.js')
    throw new Error('GPU_UNAVAILABLE: Node WebGPU dependency must match webgpu@0.6.1');
  onBoundary?.('node-provider-addon-pin');
  const arch = process.platform === 'darwin' ? 'universal' : process.arch;
  const nativeURL = new URL('dist/'+process.platform+'-'+arch+'/dawn.node', entry);
  const bytes = await readFile(nativeURL);
  const nativeAddon = Object.freeze({url:nativeURL.href, bytes:bytes.byteLength,
    sha256:createHash('sha256').update(bytes).digest('hex')});
  onBoundary?.('node-provider-native-import', {nativeAddon, nodeVersion:process.version});
  const module = await import(entry);
  if (typeof module.create !== 'function' || !module.globals)
    throw new Error('GPU_UNAVAILABLE: incompatible Node WebGPU provider exports');
  // Validate the constants used by our standard API calls without installing
  // constructors or navigator on globalThis. These are API flags, not shaders.
  for (const [name, flags] of Object.entries({GPUBufferUsage, GPUMapMode, GPUShaderStage}))
    for (const [flag, value] of Object.entries(flags))
      if (module.globals[name]?.[flag] !== value)
        throw new Error('GPU_UNAVAILABLE: incompatible WebGPU flags: '+name+'.'+flag);
  onBoundary?.('node-provider-create');
  let gpu = module.create(['backend='+selected]);
  if (typeof gpu?.requestAdapter !== 'function') {
    gpu = undefined;
    throw new Error('GPU_UNAVAILABLE: Node provider did not return a WebGPU GPU');
  }
  const facts = Object.freeze({host:'node', implementation:'dawn.node', dependency:'webgpu',
    version:metadata.version, moduleURL:entry, api:'WebGPU', configuredBackend:selected,
    nodeVersion:process.version, nativeAddon,
    observedNativeBackend:null, software:null,
    shutdown:'release-owned-references; upstream has no explicit provider destroy/join API'});
  return Object.freeze({facts,
    get gpu() {
      if (!gpu) throw new Error('GPU provider closed');
      return gpu;
    },
    close() {gpu = undefined;},
  });
}
