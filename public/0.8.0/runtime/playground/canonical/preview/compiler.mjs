import createCompiler from './compiler-base.mjs?sha256=b70071dda0621a6cbd7acfb9f4b7ebbfe39418630c07a10071639d23e24e822d';
import createFormatter from './formatter.mjs?sha256=f4d91fad516ce60927fbee394273106a2597cc60c79c24439ddd8b17e8f3560d';
// Realm-level host lifecycle; ordinary CPU compilation never initializes it.
export {getDefaultCoreGPUContext as getCoreGPUContext,
  configureDefaultCoreGPUHost as configureCoreGPUHost,
  closeDefaultCoreGPUContext as closeCoreGPUContext} from '../core/vkf-resident-compute.mjs';
export default async function createCanonicalPackage(options){
 const url=new URL('./formatter.wasm?sha256=dce41f16a59a11f298b6cf6388ef95bfea3de33f93799b043cf2e528b08334db',import.meta.url);
 const binary=url.protocol==='file:' ? import('node:fs/promises').then(fs=>fs.readFile(url)) :
   fetch(url).then(response=>{
     if(!response.ok)throw new Error('Compiler formatter package unavailable');
     return response.arrayBuffer();
   });
 const [owner,wasmBinary]=await Promise.all([createCompiler(options),binary]);
 owner.formatterOwner=await createFormatter({wasmBinary});
 return owner;
}
