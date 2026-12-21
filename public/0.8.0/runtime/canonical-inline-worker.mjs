import {createCanonicalExecution} from './playground/vkf-canonical-execution.mjs?sha256=6e6f3e29cb915b6daceaff9acc146a059be08ef4af8d0153d6bc7329b2540468';
let compilerPromise;
self.onmessage=async({data})=>{
  if(data?.type==='vkf-retained-result')return;
  try{
    if(data?.type==='dispose-temporal'){
      if(!compilerPromise)throw new TypeError('No current temporal source owner');
      const compiler=await compilerPromise;
      const result=await compiler.disposeTemporal(data.generation);
      self.postMessage({id:data.id,status:'ok',...result});return;
    }
    if(data?.type==='sample-canonical'){
      if(!compilerPromise)throw new TypeError('No current temporal source owner');
      const compiler=await compilerPromise;
      self.vkfWorldInputs=data.inputs;
      let result;
      try { result=await compiler.sample(data.elapsed,data.generation); }
      finally { delete self.vkfWorldInputs; }
      self.postMessage({id:data.id,status:'ok',...result});return;
    }
    if(data?.type!=='run-canonical'||typeof data.source!=='string')throw new TypeError('Invalid compiler run request');
    compilerPromise??=createCanonicalExecution(data.packageDescriptor,data.packageAssets);
    const compiler=await compilerPromise;
    const result=await compiler.run(data.source,data.filename,{guestArenaBytes:data.guestArenaBytes,sourceFiles:data.sourceFiles});
    self.postMessage({id:data.id,status:'ok',...result,sourceBinding:compiler.sourceBinding});
  }catch(error){self.postMessage({id:data?.id,status:'error',message:error.message});}
};
