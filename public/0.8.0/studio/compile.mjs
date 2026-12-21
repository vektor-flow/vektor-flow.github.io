import {createInlineRunner,ensureInlineRenderer} from './runtime-v2/inline-runner.mjs';

export async function compile(source,base=new URL('../runtime/playground/canonical/',import.meta.url)){
  const binding = (await (await fetch(new URL('binding.txt',base))).text()).trim();
  await ensureInlineRenderer();
  const runner = createInlineRunner({moduleURL:new URL('compiler.mjs',base).href,
    wasmUrl:new URL('compiler.wasm',base).href,dataURL:new URL('compiler.data',base).href,
    expectedSourceBinding:binding,timeoutMs:120000});
  try{
    const result = await runner.run(source);
    if (!result.packets?.length) throw Error(result.output?.stderr || 'No Views returned.');
    return result.packets;
  }finally{
    // Retained packets own their buffers. Release the compiler heap before
    // the native label workers start laying out the next set of views.
    await runner.dispose();
  }
}
