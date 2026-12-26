import assert from 'node:assert/strict';
import {divide,field,interpolate,match} from '../public/0.8.0/studio/latex/embedding.mjs';
import {scenePlan} from '../public/0.8.0/studio/latex/scene-plan.mjs';
function layer(key,ys){
  return {embedding_key:key,topology:key.split('/')[0],edge_width:3,vertex_size:9,
    embedding_samples:ys.map((_,i)=>i),
    vertices:Float32Array.from(ys.flatMap((y,x)=>[x,y,0,0,0,0,1,1,1,1]))};
}
const single={meshes:[layer('line-list/0',[1,2,3])]};
const pair={meshes:[...single.meshes,layer('line-list/1',[5,6,7])]};
const split=scenePlan(single,pair,[]),merge=scenePlan(pair,single,[]);
assert.equal(split(0),single);
assert.equal(split(1),pair);
assert.equal(split(.25).meshes[1].vertices[11],3);
assert.deepEqual(split(.25).meshes[1].vertices,merge(.75).meshes[1].vertices);
const dots={meshes:[layer('point-list/0',[1,2,3])]};
const connect=scenePlan(dots,{meshes:[...dots.meshes,...single.meshes]},[]);
assert.equal(connect(.5).meshes[1].vertices[20],1);
const sink=scenePlan(dots,single,[]);
assert.equal(sink(.5).meshes[0].vertex_size,6);
const smoke=[];
scenePlan({meshes:[]},single,smoke);
assert.equal(smoke.length,3);
const a=field(Uint8Array.from({length:25},(_,i)=>Number(i===12)),5);
assert.ok(Math.abs(a.d[0]-(Math.sqrt(8)-.5))<1e-6);
assert.equal(a.d[12],-.5);
for(const t of [0,1])assert.deepEqual(interpolate(a,a,t,true).d,a.d);
const pairs=match([[0,-1],[1,1],[-1,1]],[[-1,-1],[1,-1],[1,1],[-1,1]]);
assert.equal(pairs.length,4);
assert.equal(new Set(pairs.map(([p])=>p)).size,3);
for(const t of [0,.5,.65,.8,1]){
  const [left,right]=divide(t,.65);
  assert.equal(left.length+right.length,130);
  assert.equal(left[0][0]<right[0][0],t>.65);
  assert.ok(Math.abs(left[0][1]+right[0][1])<1e-10);
  assert.equal(Math.abs(left[0][1])<1e-10,t>=.65);
}
const {chromium}=await import(process.env.VKF_PLAYWRIGHT_MODULE??'playwright');
const base=process.env.VKF_SITE_URL??'http://127.0.0.1:8857';
const browser=await chromium.launch({args:['--enable-unsafe-webgpu','--use-angle=vulkan','--enable-features=Vulkan','--enable-unsafe-swiftshader']});
try{
  const page=await browser.newPage({viewport:{width:370,height:750}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/0.8.0/studio/latex/embeddings.html');
  const presented=time=>page.waitForFunction(t=>document.querySelector('#plot').dataset.time===String(t),time,{timeout:60000});
  await presented(0);
  assert.equal(await page.locator('#jump option').count(),25);
  assert.equal(await page.locator('body>canvas,#editor,#cells,#glyphs,#scenes').count(),0);
  assert.ok(!await page.evaluate(()=>performance.getEntriesByType('resource').some(e=>/\/(ink.json|polygons.vkf|compile.mjs)$/.test(e.name))));
  // Observe presented frames rather than the slider, which can run ahead
  // while titles, grids and cameras are being prepared.
  await page.evaluate(()=>{
    const plot=document.querySelector('#plot');
    window.samples=[0];
    new MutationObserver(()=>samples.push(Math.round(1000*Number(plot.dataset.time))))
      .observe(plot,{attributes:true,attributeFilter:['data-time']});
  });
  assert.equal(await page.locator('#lesson article').count(),25);
  const wave=await page.locator('#plot').screenshot();
  await page.waitForTimeout(300);
  assert.ok(!wave.equals(await page.locator('#plot').screenshot()),'Frozen signal');
  await page.click('#next');
  await presented(1);
  await page.selectOption('#jump','3');
  await presented(3);
  await page.selectOption('#jump','0');
  await presented(0);
  const frames=await page.evaluate(()=>window.samples);
  assert.deepEqual(frames.filter(t=>t%1000===0),[0,1000,2000,3000,2000,1000,0]);
  for(let i=1;i<frames.length;i++){
    const step=Math.abs(frames[i]-frames[i-1]);
    assert.ok(step<=(frames[i-1]%1000===0?5:15),'Skipped frames at '+frames[i-1]);
  }
  await page.locator('#time').evaluate(el=>{el.value=el.max;el.dispatchEvent(new Event('input'))});
  await presented(24);
  assert.ok(await page.isDisabled('#next'));
  await page.click('#prev');
  await presented(23);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);
  console.log('PASS single view player, animated navigation and mobile layout');
}finally{await browser.close()}
