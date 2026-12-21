import createCompiler from './compiler-base.mjs?sha256=9ac382cc4ee000beecbfd9541ca0d2f1df7b4b2b9383061de205e7934c999937';
import createFormatter from './formatter.mjs?sha256=109fb857bafc81c35ec1377e6640dfa8027389ea3a2c5ff8605eca2dbd2c82bc';
// Realm-level host lifecycle; ordinary CPU compilation never initializes it.
export {getDefaultCoreGPUContext as getCoreGPUContext,
  configureDefaultCoreGPUHost as configureCoreGPUHost,
  closeDefaultCoreGPUContext as closeCoreGPUContext} from './core/vkf-resident-compute.mjs';
export default async function createCanonicalPackage(options){
 const url=new URL('./formatter.wasm?sha256=747a8dc406406fc2bb27b2a164ddab4d56baa112709df183d6a736d636059b13',import.meta.url);
 const binary=url.protocol==='file:' ? import('node:fs/promises').then(fs=>fs.readFile(url)) :
   fetch(url).then(response=>{
     if(!response.ok)throw new Error('Compiler formatter package unavailable');
     return response.arrayBuffer();
   });
 const [owner,wasmBinary]=await Promise.all([createCompiler(options),binary]);
 owner.formatterOwner=await createFormatter({wasmBinary});
 return owner;
}
