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
  await page.waitForSelector('#cells[aria-pressed=true]');
  const scrub=value=>page.locator('#time').evaluate((el,v)=>{
    el.value=v;el.dispatchEvent(new Event('input'));
  },value);
  for(const [t,label] of [[0,'Joined'],[650,'Pinch'],[900,'Separated']]){
    await scrub(t);
    assert.match(await page.innerText('#info'),new RegExp(label+' .*132 vertices .*130 faces'));
  }
  await page.click('#corners');
  await scrub(0);assert.match(await page.innerText('#info'),/^3 corners/);
  await scrub(500);assert.match(await page.innerText('#info'),/^4 corners/);
  await page.click('#glyphs');
  const snapshot=()=>page.locator('canvas').evaluate(el=>el.toDataURL());
  const mid=await snapshot();
  await page.click('#raw');assert.notEqual(mid,await snapshot());
  await scrub(1000);const end=await snapshot();
  await page.click('#raw');assert.equal(end,await snapshot());
  await page.click('#swap');assert.equal(end,await snapshot());
  await page.click('#iso');assert.notEqual(end,await snapshot());
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.click('#play');await page.waitForFunction(()=>Number(document.querySelector('#time').value)>0);
  await page.click('#scenes');
  const presented=time=>page.waitForFunction(t=>document.querySelector('#plot').dataset.time===String(t),time,{timeout:60000});
  await presented(0);
  assert.match(await page.innerText('#info'),/1 → 2 markers/);
  const output=page.locator('#plot canvas.vf-geom-canvas').first();
  assert.ok(await output.isVisible());
  assert.equal(await page.locator('#jump option').count(),10);
  const title=page.locator('#plot .vf-plot-title');
  for(let i=0;i<10;i++){
    await page.selectOption('#jump',String(i));
    assert.equal(await page.inputValue('#time'),String(i*1000));
    await presented(i);
    if(i===3)assert.match(await page.innerText('#info'),/4 → 0 markers/);
    if(i>=4&&i<9)assert.match(await page.innerText('#info'),/0 → 0 markers/);
    const startTitle=await title.screenshot();
    const start=await output.screenshot();
    await scrub(i*1000+500);
    await presented(i+.5);
    assert.ok(!start.equals(await output.screenshot()));
    const midTitle=await title.screenshot();
    assert.ok(!midTitle.equals(startTitle));
    assert.match(await title.getAttribute('aria-label'),/ → /);
    await page.click('#next');
    await presented(i+1);
    assert.ok(!midTitle.equals(await title.screenshot()));
    assert.equal(await page.inputValue('#time'),String((i+1)*1000));
  }
  assert.ok(await page.isDisabled('#next'));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.click('#reverse');
  await page.waitForFunction(()=>Number(document.querySelector('#time').value)<9950);
  await page.click('#prev');
  assert.equal(await page.inputValue('#time'),'9000');
  await page.click('#editor summary');
  const source=await page.inputValue('#source');
  await page.fill('#source',source.replace('Seed','Recompiled').replace('x:[0]_i,y:[0]_i','x:[-1,1]_i,y:[0,0]_i'));
  await page.click('#run');
  await page.waitForFunction(()=>document.querySelector('#jump').options[0]?.text.includes('Recompiled'));
  await presented(0);
  assert.match(await page.innerText('#info'),/2 → 2 markers/);
  await page.click('#cells');
  assert.equal(await page.inputValue('#time'),'500');
  assert.deepEqual(errors,[]);
}finally{await browser.close()}
