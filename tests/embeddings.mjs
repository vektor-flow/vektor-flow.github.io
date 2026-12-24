import assert from 'node:assert/strict';
import {divide,field,interpolate,match} from '../public/0.8.0/studio/latex/embedding.mjs';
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
import {sceneAt,jumps} from '../public/0.8.0/studio/latex/scenes.mjs';
assert.equal(jumps,10);
for(let step=0;step<=100;step++){
  const {nodes,path}=sceneAt(step/10);
  if(step%10===0){
    const count=new Set(nodes.map(p=>p.join())).size;
    assert.equal(count,[1,2,4,8,8,8,8,8,4,2,1][step/10]);
  }
  nodes.forEach(([x,y],i)=>assert.ok(Math.hypot(path[i*16][0]-x,path[i*16][1]-y)<1e-8));
}
const {chromium}=await import(process.env.VKF_PLAYWRIGHT_MODULE??'playwright');
const base=process.env.VKF_SITE_URL??'http://127.0.0.1:8857';
const browser=await chromium.launch();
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
  assert.equal(await page.locator('#jump option').count(),10);
  for(let i=0;i<10;i++){
    await page.selectOption('#jump',String(i));
    assert.equal(await page.inputValue('#time'),String(i*1000));
    const start=await snapshot();
    await scrub(i*1000+500);
    assert.notEqual(start,await snapshot());
    await page.click('#next');
    assert.equal(await page.inputValue('#time'),String((i+1)*1000));
  }
  assert.ok(await page.isDisabled('#next'));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.click('#reverse');
  await page.waitForFunction(()=>Number(document.querySelector('#time').value)<9950);
  await page.click('#prev');
  assert.equal(await page.inputValue('#time'),'9000');
  await page.click('#cells');
  assert.equal(await page.inputValue('#time'),'500');
  assert.deepEqual(errors,[]);
}finally{await browser.close()}
