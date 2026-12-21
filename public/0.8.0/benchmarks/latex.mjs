import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const url = new URL(process.argv[2] ?? 'https://vektorflow.org/0.8.0/');
const browser = await chromium.launch({channel:'chrome',headless:false,
  args:['--disable-gpu-watchdog','--enable-unsafe-webgpu','--use-angle=vulkan',
    '--enable-features=Vulkan','--disable-vulkan-surface','--ignore-gpu-blocklist',
    '--renderer-process-limit=1','--disable-dev-shm-usage']});
try {
  const page = await browser.newPage({viewport:{width:1360,height:800}});
  await page.goto(url.href);
  await page.waitForFunction(()=>crossOriginIsolated,undefined,{timeout:60000});
  await page.goto(new URL('lab.html',url).href);
  await page.waitForFunction(()=>document.querySelector('#status')?.textContent==='Live',undefined,{timeout:120000});
  const files = await page.evaluate(async ()=>
    (await import('./lab.mjs')).examples.filter(e=>e.kind==='LaTeX').map(e=>e.file));
  for(let round=0; round<5; round++){
    for(const file of files){
      const data=await page.evaluate(async file=>(await import('./lab.mjs')).show(file),file);
      assert.ok(data?.frames>0 && data.draw>0, data?.error ?? file);
      console.log(JSON.stringify({file,round,...data}));
    }
  }
} finally {
  await browser.close();
}
