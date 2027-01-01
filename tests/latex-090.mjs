// node tests/latex-090.mjs PLAYWRIGHT_MODULE OUTPUT_FOLDER [live]
import {existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const {chromium}=await import(process.argv[2]);
const args=['--enable-unsafe-webgpu','--no-sandbox','--use-angle=vulkan','--enable-features=Vulkan','--disable-vulkan-surface','--enable-unsafe-swiftshader','--disable-gpu-sandbox','--ignore-gpu-blocklist','--headless=new'];
const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',args});
try{
const base='https://vektorflow.org/preview/0.9.0/';
const page=await browser.newPage({viewport:{width:370,height:760},isMobile:true,hasTouch:true,deviceScaleFactor:2,acceptDownloads:true});
if(!process.argv.includes('live'))await page.route('https://vektorflow.org/**',r=>{
 const p='public'+decodeURIComponent(new URL(r.request().url()).pathname);
 if(!existsSync(p))console.log('missing',p);
 return existsSync(p)?r.fulfill({path:p}):r.fulfill({status:404,body:''});
});
page.on('pageerror',e=>console.log('error',e.message));
page.on('console',m=>{if(['error','warning'].includes(m.type()))console.log(m.text().slice(-110))});
page.setDefaultTimeout(28000);
await page.goto(base+'lib-latex.html');
const $=s=>page.locator('.live-tex '+s);
await $('.split').evaluate(e=>e.scrollIntoView({block:'center'}));
await page.waitForFunction(()=>document.documentElement.dataset.settled||document.querySelector('.note').innerText.match(/stopped|need WebGPU|did not start/));
console.log(await page.evaluate(()=>[document.querySelector('.note').innerText,document.querySelector('.count').innerText,document.body.scrollWidth,document.documentElement.clientWidth,window.liveLatex?.info?.vendor]));
await page.waitForTimeout(300);
const ink=await page.evaluate(async()=>{const {data}=await liveLatex.pixels(true);return data.filter((v,i)=>i%4===0&&v<128).length});
assert.ok(ink>1000);console.log('ink',ink);
assert.equal(await $('.total').innerText(),'3');
assert.ok(await $('.tools').evaluate(e=>e.scrollWidth<=e.clientWidth));

await $('.next').tap();assert.equal(await $('.number input').inputValue(),'2');
await $('.prev').tap();assert.equal(await $('.number input').inputValue(),'1');
await $('.number input').fill('3');await $('.number input').press('Enter');
assert.equal(await $('.number input').inputValue(),'3');
await $('.number input').fill('1');await $('.number input').press('Enter');
await $('.plus').tap();await $('.fit').tap();
const v=()=>page.evaluate(()=>{const {x,y,angle,zoom}=liveLatex;return {x,y,angle,zoom}});
// Exercise native touch dispatch before synthetic interruption cases.
const cdp=await page.context().newCDPSession(page);
await $('.split').evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));
const rect=await $('canvas').boundingBox();
const touch=(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y],id)=>({id:id+1,x:rect.x+x,y:rect.y+y}))});
const initial=await v();
await touch('touchStart',[[100,110],[200,110]]);
await touch('touchMove',[[70,111],[230,109]]);
await touch('touchEnd',[]);
const pinched=await v();
console.log("Touch zoom ratio",pinched.zoom/initial.zoom);
assert.ok(Math.abs(pinched.zoom/initial.zoom-1.6)<.02);assert.ok(pinched.angle===0);
await $('.fit').tap();
const fire=async events=>page.evaluate(events=>{
 const c=document.querySelector('.live-tex canvas'),r=c.getBoundingClientRect();
 for(const [type,id,x,y] of events)if(type==='hide')window.dispatchEvent(new Event('pagehide'));
 else c.dispatchEvent(new PointerEvent(type,{pointerId:id,pointerType:'touch',clientX:r.left+x,clientY:r.top+y}));
},events);
let a=await v();
await fire([['pointerdown',1,80,100],['pointerdown',2,180,100],['pointermove',1,120,30],['pointermove',2,123,230]]);
let b=await v();console.log('pinch',a,b);
assert.ok(Math.abs(b.zoom/a.zoom-2)<.002);assert.equal(b.angle,Math.PI/2);
await fire([['hide'],['pointerdown',3,130,130],['pointermove',3,130,100],['pointerup',3,130,100]]);
const c=await v();assert.equal(c.zoom,b.zoom);assert.equal(c.angle,b.angle);assert.ok(Math.abs(c.x-b.x-30/b.zoom)<.01);
await $('.fit').tap();await page.waitForTimeout(140);
const point=async (line,col)=>page.evaluate(([line,col])=>{
 const t=document.querySelector('.live-tex textarea'),pre=document.querySelector('.live-tex pre'),row=pre.children[line];
 t.scrollTop=row.offsetTop-20;pre.scrollTop=t.scrollTop;
 const walker=document.createTreeWalker(row,NodeFilter.SHOW_TEXT);let left=col,n;
 while((n=walker.nextNode())&&left>=n.length)left-=n.length;
 const r=new Range();r.setStart(n,left);r.setEnd(n,left+1);const b=r.getBoundingClientRect();
 return [b.x+2,b.y+b.height/2,t.value.split('\n').slice(0,line).reduce((a,s)=>a+s.length+1,0)+col];
},[line,col]);
for(const [line,col] of [[0,12],[0,38],[8,9],[25,18]]){
 const [x,y,expected]=await point(line,col);
 await page.touchscreen.tap(x,y);
 const actual=await $('textarea').evaluate(t=>t.selectionStart);
 console.log('tap',line,col,x,y,expected,actual);assert.equal(actual,expected);
 await page.waitForTimeout(350);
}
const before=await page.evaluate(()=>document.documentElement.dataset.settled);
await $('textarea').evaluate(t=>{const a=t.value.indexOf('An Example Document');t.setRangeText('Verified Touch Example',a,a+19,'end');t.dispatchEvent(new Event('input'))});
await page.waitForFunction(id=>Number(document.documentElement.dataset.settled)>Number(id),before);
const down=page.waitForEvent('download');await $('.pdf').tap();
await (await down).saveAs(process.argv[3]+'/export.pdf');
const output=process.argv[3]+'/export.pdf';
execFileSync('qpdf',['--check',output]);
assert.match(execFileSync('pdftotext',[output,'-'],{encoding:'utf8'}),/Verified Touch Example/);
assert.match(execFileSync('pdfinfo',[output],{encoding:'utf8'}),/Pages:\s+3\b/);
console.log('edited PDF verified');
await $('select').selectOption('pendulum.tex');
for(const [file,count] of [['pendulum.tex',2],['long',76],['sample2e.tex',3]]){
 if(file!=='pendulum.tex')await $('select').selectOption(file);
 await page.waitForFunction(n=>document.querySelector('.count').textContent===n+' pages'||document.documentElement.dataset.error,count);
 assert.equal(await $('.total').innerText(),String(count));
 assert.equal(await $('.note').innerText(),'');
 console.log(file,count);
}
} finally {await browser.close()}
