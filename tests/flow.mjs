import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {gunzipSync,gzipSync} from 'node:zlib';
const dir=new URL('../public/0.8.0/studio/latex/',import.meta.url);
const file=new URL('flow.bin',dir);
const source=await readFile(new URL('flow.vkf',dir),'utf8');
const {chromium}=await import(process.env.VKF_PLAYWRIGHT_MODULE??'playwright');
const base=process.env.VKF_SITE_URL??'http://127.0.0.1:8857';
const browser=await chromium.launch({args:['--enable-unsafe-webgpu','--use-angle=vulkan',
  '--enable-features=Vulkan','--enable-unsafe-swiftshader']});
try{
  const page=await browser.newPage({viewport:{width:807,height:850}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/0.8.0/studio/latex/embeddings.html#flow');
  const presented=t=>page.waitForFunction(t=>document.querySelector('#plot').dataset.time===String(t),t,{timeout:60000});
  await presented(0);
  if(process.argv.includes('--build')){
    if(!await page.evaluate(()=>crossOriginIsolated)){
      await Promise.all([page.waitForNavigation(),page.evaluate(()=>import('../compile.mjs').then(m=>m.compile(':: 1'))).catch(()=>{})]);
      await presented(0);
    }
    const compiled=await page.evaluate(async source=>{
      const {compile}=await import('../compile.mjs');
      const [p]=await compile(source,new URL('./embedding-compiler/',location.href));
      return {metadata:p.metadata,arena:btoa(Array.from(p.arena,c=>String.fromCharCode(c)).join('')),source};
    },source);
    await writeFile(file,gzipSync(JSON.stringify(compiled),{level:9}));
    await page.reload();await presented(0);
  }
  assert.equal(JSON.parse(gunzipSync(await readFile(file))).source,source);
  assert.equal(await page.evaluate(async()=> (await (await import('./flow.mjs?v=6')).preset()).source),source);
  assert.equal(await page.locator('#jump option').count(),25);
  const check=await page.evaluate(async()=>{
    const {sampleLayer,preset}=await import('./flow.mjs?v=6');
    const {packet:{arena,metadata:{scene:{views}}}}=await preset();
    for(const v of views.slice(0,3)){
      const waves=v.meshes.filter(m=>m._layer_time);
      if(waves.length<2||waves.some(m=>m._layer_time.coordinates.length<32))
        throw Error('Missing moving traces');
    }
    const drop=views.findIndex(v=>v.title==='Surface tension');
    if(drop!==14||views.slice(1,drop).some(v=>!v.axis_visible||!v.meshes[0].axis_ticks.grid))
      throw Error('Missing native grid');
    for(const i of [5,6,7,9,10,11,12]){
      const {camera,meshes:[m]}=views[i];
      const v=new Float32Array(arena.buffer,arena.byteOffset+m.vertices.byte_offset,m.vertices.length);
      if(!camera||!m.quad_indices||!v.some((x,j)=>j%10===2&&Math.abs(x)>.5))
        throw Error('Missing 3D surface '+i);
    }
    const points=(i,k,t)=>{
      const mesh=views[drop+i].meshes[k];
      sampleLayer(mesh,arena,t);
      return new Float32Array(arena.buffer,arena.byteOffset+mesh.vertices.byte_offset,
        mesh.vertices.length).slice();
    };
    let error=0;
    for(const i of [2,3])for(const k of [0,1])for(const t of [0,.17,.5,.89,1]){
      const face=points(i,k,t),edge=points(i,k+2,t);
      const ref=views[drop+i].meshes[k+2].quad_indices;
      const quads=new Uint32Array(arena.buffer,arena.byteOffset+ref.byte_offset,ref.length);
      const n=edge.length/10;
      if(!quads.slice(-4).includes(0)||!quads.slice(-4).includes(n-1))
        throw Error('Open boundary');
      for(let j=0;j<edge.length;j+=20)for(const d of [0,1])
        error=Math.max(error,Math.abs(face[j+10+d]-edge[j+d]));
    }
    const waist=points(0,0,.33);
    const slope=Math.abs((waist[31]-waist[11])/(waist[30]-waist[10]));
    const shared=[6,8].every(i=>{
      const a=points(i,1,1),b=points(i+1,1,0);
      return a.every((v,j)=>Math.abs(v-b[j])<1e-5);
    });
    for(const k of [0,1]){
      const a=points(4,k,1),b=points(5,k+1,0);
      if(!a.every((v,j)=>j%10>1||Math.abs(v-b[j])<1e-5))throw Error('Seed jump');
    }
    const {planHeading,inspectLabel}=await import('../glyphs.mjs');
    for(let i=0;i<views.length-1;i++){
      const morph=await planHeading(views[i].title,views[i+1].title);
      const counts=[];
      for(let j=0;j<=10;j++)counts.push((await inspectLabel(morph(j/10))).components);
      const inc=counts.at(-1)>=counts[0];
      if(counts.some((v,j)=>j&&(inc?v<counts[j-1]:v>counts[j-1])))
        throw Error('Non-monotone heading '+i+' '+counts);
    }
    return {error,slope,shared};
  });
  assert.equal(check.error,0);assert.ok(check.slope<.05);assert.ok(check.shared);
  const scrub=async t=>{
    await page.locator('#time').evaluate((el,t)=>{
      el.value=t*1000;el.dispatchEvent(new Event('input'));
    },t);
    await presented(t);
  };
  const canvas=page.locator('#plot .stage:not([inert]) .vf-frame__body').first();
  await scrub(5);
  const surface=await canvas.screenshot();
  await scrub(4.5);
  await scrub(5);
  assert.ok(surface.equals(await canvas.screenshot()),'Surface changed on replay');
  await scrub(0);
  for(let i=0;i<24;i++){
    const start=await canvas.screenshot();
    await scrub(i+.5);
    assert.ok(!start.equals(await canvas.screenshot()),'Frozen jump '+(i+1));
    await scrub(i+1);
  }
  await scrub(21);
  const smoke=page.locator('#plot .stage:not([inert]) canvas[data-material=gas]');
  assert.ok(await smoke.isVisible());
  const cloud=await smoke.screenshot();
  await smoke.evaluate(c=>c.style.opacity="0");
  assert.ok(!cloud.equals(await smoke.screenshot()),"Smoke obscured by plot");
  await smoke.evaluate(c=>c.style.removeProperty("opacity"));
  await scrub(21.5);assert.ok(!cloud.equals(await smoke.screenshot()));
  await scrub(21);assert.ok(cloud.equals(await smoke.screenshot()));
  await page.setViewportSize({width:370,height:780});
  await scrub(21.5);await scrub(21);await scrub(20.5);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.click('#reverse');
  await page.waitForFunction(()=>Number(document.querySelector('#plot').dataset.time)<20.4);
  await page.click('#play');
  assert.deepEqual(errors,[]);
  console.log('PASS 24 VKF jumps, native grids, 3D surfaces, shared edges, smooth seam, smoke continuity and reverse');
}finally{await browser.close()}
