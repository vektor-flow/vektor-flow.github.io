import createCompiler from './compiler-base.mjs?sha256=b041478eee805160eacab1fe9f9b6f48c69c4580d2478145f07830fc11fb6986';
import createFormatter from './formatter.mjs?sha256=57ec965320d2447968a6a837e7bb6ef024e89243c8b3a6de6cbc73094837f63e';
// Realm-level host lifecycle; ordinary CPU compilation never initializes it.
export {getDefaultCoreGPUContext as getCoreGPUContext,
  configureDefaultCoreGPUHost as configureCoreGPUHost,
  closeDefaultCoreGPUContext as closeCoreGPUContext} from '../core/vkf-resident-compute.mjs';
export default async function createCanonicalPackage(options){
 const url=new URL('./formatter.wasm?sha256=ffc6245b3ec7a0fa47d379f16330417ab79f632bbad12fa2971515b32a5ae29d',import.meta.url);
 const binary=url.protocol==='file:' ? import('node:fs/promises').then(fs=>fs.readFile(url)) :
   fetch(url).then(response=>{
     if(!response.ok)throw new Error('Compiler formatter package unavailable');
     return response.arrayBuffer();
   });
 const [owner,wasmBinary]=await Promise.all([createCompiler(options),binary]);
 owner.formatterOwner=await createFormatter({wasmBinary});
 return owner;
}
