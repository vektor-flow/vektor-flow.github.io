import createCompiler from './compiler-base.mjs?sha256=28186c561033ebdfe55b630ffbc0ae12141fead3be5f9df26d286cf98361cde7';
import createFormatter from './formatter.mjs?sha256=c6dd598e02914a52be44f14a31c4a6fa6a34e714357267d1d6b3bf555a6997ad';
// Realm-level host lifecycle; ordinary CPU compilation never initializes it.
export {getDefaultCoreGPUContext as getCoreGPUContext,
  configureDefaultCoreGPUHost as configureCoreGPUHost,
  closeDefaultCoreGPUContext as closeCoreGPUContext} from '../../../runtime/playground/canonical/core/vkf-resident-compute.mjs';
export default async function createCanonicalPackage(options){
 const url=new URL('./formatter.wasm?sha256=68f70a21fd881ef4ab44f35f2bd82ed68664c48e5f6272d24433ddf11225e50f',import.meta.url);
 const binary=url.protocol==='file:' ? import('node:fs/promises').then(fs=>fs.readFile(url)) :
   fetch(url).then(response=>{
     if(!response.ok)throw new Error('Compiler formatter package unavailable');
     return response.arrayBuffer();
   });
 const [owner,wasmBinary]=await Promise.all([createCompiler(options),binary]);
 owner.formatterOwner=await createFormatter({wasmBinary});
 return owner;
}
