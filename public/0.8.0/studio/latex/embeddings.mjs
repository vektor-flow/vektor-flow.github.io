let stack,loading,flow=false;
const drafts=new Map();
let flowSource;
import {mix,bounds,fit,match,divide,field,interpolate} from './embedding.mjs';
const $=id=>document.getElementById(id);
const canvas=document.querySelector('canvas'),ctx=canvas.getContext('2d');
const mint='#70efd2',gold='#ffbb74',n=320,pad=12;
const raster=document.createElement('canvas');
raster.width=raster.height=n;
const pen=raster.getContext('2d',{willReadFrequently:true});
const modes={
  scenes:'Run VKF compiles the source in WebAssembly. Each view retains its own point and line layers. At intermediate times the renderer follows the sample correspondence from show(interpolation:"embedding"). New curves split from an existing curve or unfold from a marker. Markers merge into the nearest graph sample. Each marker is one indexed point. A plain curve has line samples and no point layer.',
  cells:'Two triangular fans start as half discs. The arc angle grows from 180° to 360°. Their common chord shrinks to a point at the chosen time, then the two closed boundaries separate. The seam is paired explicitly. An injective continuous deformation alone cannot change connectivity.',
  corners:'The VKF polygon samples define the corners. A cyclic minimum-cost path matches them in boundary order. Repeated matches create coincident vertices at one endpoint. Each pair moves linearly, then the entire fan is fitted to the moving box. The centre and every edge use the same positions. These examples are star-shaped.',
  glyphs:'The VKF outlines are registered to a common box. For each pixel we blend signed Euclidean distances, D = (1 − t)D₀ + tD₁. Raw blend cuts at zero. The constrained view mixes in a smoothed copy with weight 4t(1 − t), so the endpoints stay exact on the grid. The adjusted level selects the interpolated ink count on this grid before fitting the box. Contours show equal values of D. The blend need not be a true distance or preserve individual holes.'
};
let mode,polygons,shapes,pairs,a,b,frame,direction=1,last;
const cache=new Map();
function glyph(key){
  if(cache.has(key))return cache.get(key);
  const rings=shapes[key].rings, [l,y,r,h]=bounds(rings.flat());
  const w=(r-l)/(h-y);
  pen.clearRect(0,0,n,n);pen.beginPath();
  for(const ring of rings){
    ring.forEach(([x,v],i)=>pen[i?'lineTo':'moveTo'](
      pad+(x-l)/(r-l)*(n-2*pad),pad+(h-v)/(h-y)*(n-2*pad)));
    pen.closePath();
  }
  pen.fillStyle='white';pen.fill();
  return capture(key,w);
}
function capture(key,w){
  const data=pen.getImageData(0,0,n,n).data;
  const mask=Uint8Array.from({length:n*n},(_,i)=>Number(data[4*i+3]>=128));
  const result={...field(mask,n),box:[-w,-1,w,1]};
  cache.set(key,result);
  return result;
}
function drawField(t,[x,y,r,bottom],source=a,target=b){
  const raw=mode==='glyphs'&&$('raw').checked,iso=mode==='glyphs'&&$('iso').checked;
  const {d,level}=interpolate(source,target,t,!raw);
  const img=pen.createImageData(n,n);
  let l=n,u=n,h=-1,v=-1,count=0;
  for(let i=0;i<d.length;i++){
    const s=d[i]-level,px=i%n,py=Math.floor(i/n);
    if(s<=0){
      count++;l=Math.min(l,px);h=Math.max(h,px);u=Math.min(u,py);v=Math.max(v,py);
    }
    const j=i*4;
    img.data[j]=112;img.data[j+1]=239;img.data[j+2]=210;
    img.data[j+3]=255*(.5-s);
    if(iso&&Math.abs(s)>2&&Math.abs(s%10)<1.2)img.data[j+3]=s<0?140:70;
  }
  if(raw){l=u=pad;h=v=n-pad-1}
  pen.putImageData(img,0,0);
  if(h>=l){
    const dx=(r-x)/(h-l+1),dy=(bottom-y)/(v-u+1);
    ctx.drawImage(raster,x-l*dx,y-u*dy,n*dx,n*dy);
  }
  if(mode==='glyphs')$('info').textContent='Grid ink '+(100*count/(n-2*pad)**2).toFixed(1)+'%   ·   Level '+level.toFixed(2)+' px';
}
function drawMesh(t,box){
  const cell=mode==='cells',pinch=$('pinch').value/100;
  const rings=cell?divide(t,pinch):[pairs.map(([p,q])=>p.map((x,i)=>mix(x,q[i],t)))];
  const points=fit(rings.flat(),box);
  let start=0;
  for(const ring of rings){
    const loop=points.slice(start,start+=ring.length);
    const center=cell?loop.reduce(([x,y],[u,v])=>[x+u/loop.length,y+v/loop.length],[0,0]):fit([...rings[0],[0,0]],box).at(-1);
    ctx.beginPath();loop.forEach(p=>ctx.lineTo(...p));
    ctx.fillStyle='#49d9b540';ctx.fill();
    if(!cell)ctx.closePath();
    ctx.strokeStyle=mint;ctx.lineWidth=2;ctx.stroke();
    if(!$('mesh').checked)continue;
    ctx.beginPath();
    for(const p of loop){ctx.moveTo(...center);ctx.lineTo(...p)}
    if(cell){ctx.moveTo(...loop[0]);ctx.lineTo(...loop.at(-1))}
    ctx.strokeStyle='#7edacf55';ctx.lineWidth=.8;ctx.stroke();
    loop.forEach((p,i)=>{
      ctx.beginPath();ctx.arc(...p,cell?(i%64===0?4:1.55):4.5,0,Math.PI*2);
      ctx.fillStyle=(!cell||i%64===0)?gold:mint;ctx.fill();
    });
  }
  const state=cell?(t<pinch?'Joined':t===pinch?'Pinch':'Separated'):
    new Set(points.map(p=>p.map(v=>v.toFixed(5)).join())).size+' corners';
  $('info').textContent=state+'   ·   '+(points.length+rings.length)+' vertices   ·   '+points.length+' faces';
}
async function run(usePreset=false){
  pause();
  loading=true;
  for(const id of ['run','reset','flow','scenes','play'])$(id).disabled=true;
  $('info').textContent=usePreset?'Loading VKF views…':'Compiling VKF…';
  try{
    const api=await import(flow?'./flow.mjs?v=1':'./scenes.mjs?v=branch1');
    const preset=flow&&usePreset?await api.preset():null;
    if(preset){
      flowSource=$('source').value=preset.source;
      // The first browser compile can reload for cross-origin isolation.
      const {restoreBrowserDrafts}=await import('../runtime-v2/vkf-browser-isolation.mjs');
      restoreBrowserDrafts();
    }
    const next=await api.open($('source').value,$('plot'),stack,
      $('source').value===flowSource?preset?.packet:undefined);
    stack=next;loading=false;
    $('jump').replaceChildren(...stack.views.slice(1).map((v,i)=>
      new Option((i+1)+' · '+stack.views[i].view_name+' → '+v.view_name,i)));
    if(mode==='scenes'){
      $('time').max=1000*(stack.views.length-1);
      seek(0);
    }
  }catch(error){$('info').textContent=error.message}
  finally{
    for(const id of ['run','reset','flow','scenes','play'])$(id).disabled=false;
    loading=false;
  }
}
function seek(index){
  pause();direction=1;$('time').value=index*1000;draw();
}
function drawScene(time){
  if(!stack||loading)return;
  const jumps=stack.views.length-1,i=Math.min(Math.floor(time),jumps-1),t=time-i;
  $('jump').selectedIndex=i;
  $('prev').disabled=time===0;$('next').disabled=time===jumps;
  $('progress').value=Math.round(t*100)+'%';
  stack.draw(i,t).catch(error=>{pause();$('info').textContent=error.message});
  const count=v=>v.meshes.filter(m=>m.topology==='point-list').reduce((n,m)=>n+m.indices.length,0);
  const a=count(stack.views[i]),b=count(stack.views[i+1]);
  const detail=stack.flow?stack.views[i].title+' → '+stack.views[i+1].title:
    a+' → '+b+' markers';
  $('info').textContent='Jump '+(i+1)+' / '+jumps+'   ·   '+detail;
}
function draw(){
  const t=$('time').value/1000;
  $('progress').value=(100*t).toFixed(1).replace(/\.0$/,'')+'%';
  $('event').value=$('pinch').value+'%';
  if(mode==='scenes')return drawScene(t);
  const w=canvas.clientWidth,h=canvas.clientHeight,k=Math.min(devicePixelRatio,3);
  if(canvas.width!==Math.round(w*k)||canvas.height!==Math.round(h*k)){
    canvas.width=Math.round(w*k);canvas.height=Math.round(h*k);
  }
  ctx.setTransform(k,0,0,k,w*k/2,h*k/2);ctx.clearRect(-w,-h,2*w,2*h);

  const scale=Math.min((w-48)/Math.max(a.box[2]-a.box[0],b.box[2]-b.box[0]),
    (h-48)/Math.max(a.box[3]-a.box[1],b.box[3]-b.box[1]));
  const box=a.box.map((v,i)=>mix(v,b.box[i],t)*scale);
  if($('box').checked){
    ctx.strokeStyle='#9fb7cd99';ctx.lineWidth=1;ctx.setLineDash([4,5]);
    ctx.strokeRect(box[0],box[1],box[2]-box[0],box[3]-box[1]);ctx.setLineDash([]);
  }
  if(mode==='glyphs')drawField(t,box);else drawMesh(t,box);
}
function prepare(){
  const x=$('from').value,y=$('to').value;
  if(mode==='glyphs'){a=glyph(x);b=glyph(y)}
  if(mode==='corners'){
    pairs=x<y?match(polygons[x],polygons[y]):match(polygons[y],polygons[x]).map(([p,q])=>[q,p]);
    a={box:bounds(polygons[x])};b={box:bounds(polygons[y])};
  }
  if(mode==='cells'){a={box:[-1,-1,1,1]};b={box:[-1.6,-.714,1.6,.714]}}
  draw();
}
function pause(){
  cancelAnimationFrame(frame);frame=null;$('play').textContent='Play';
}
function tick(now){
  const value=Number($('time').value)+direction*(now-last)/(mode==='scenes'?stack.duration:4);
  last=now;$('time').value=Math.round(value);draw();
  if(value<=0||value>=Number($('time').max))pause();else frame=requestAnimationFrame(tick);
}
function select(key){
  pause();direction=1;
  const sequence=key==='scenes'||key==='flow';
  if(sequence&&flow!==(key==='flow')){
    drafts.set(flow,$('source').value);
    flow=key==='flow';
    stack?.dispose();stack=null;
    $('source').value=drafts.get(flow)??'';
    delete $('plot').dataset.time;
  }
  if(sequence)key='scenes';
  if(sequence||mode==='scenes'){
    $('time').max=sequence&&stack?1000*(stack.views.length-1):1000;
    $('time').value=sequence?0:500;
  }
  mode=key;
  $('sequence').hidden=!sequence;$('boxHelp').hidden=sequence;
  for(const id in modes)$(id).setAttribute('aria-pressed',id===mode);
  $('flow').setAttribute('aria-pressed',sequence&&flow);
  if(sequence&&flow)$('scenes').setAttribute('aria-pressed',false);
  $('method').textContent=sequence&&flow?
    'VKF supplies the animated vertices, face grids, edge loops and two text fields. Scrub the first jump to inspect the neck, then jumps 7 and 8 to follow the same particles into the next writing front.':modes[key];
  $('division').hidden=mode!=='cells';$('pair').hidden=sequence||mode==='cells';
  $('meshLabel').hidden=sequence||mode==='glyphs';
  $('box').parentElement.hidden=sequence;
  $('plot').hidden=$('editor').hidden=!sequence;
  canvas.hidden=sequence;
  if(sequence&&!stack&&!loading){loading=true;run(flow&&(!drafts.has(true)||$('source').value===flowSource))}
  $('rawLabel').hidden=$('isoLabel').hidden=mode!=='glyphs';
  const names=mode==='glyphs'?Array.from('0123456789'):Object.keys(polygons);
  for(const id of ['from','to'])$(id).replaceChildren(...names.map(x=>new Option(x,x)));
  $('to').value=mode==='glyphs'?'8':'Square';
  prepare();
}
async function load(){
  const [ink,source]=await Promise.all([fetch('ink.json').then(r=>r.json()),fetch('polygons.vkf').then(r=>r.text())]);
  shapes=ink.shapes;
  const data=Object.fromEntries(Array.from(source.matchAll(/^(\w+[XY]): (\[.*\])$/gm),m=>[m[1],JSON.parse(m[2])]));
  polygons={};
  for(const [name,key] of Object.entries({Triangle:'tri',Square:'box',Hexagon:'hex',Star:'star',Dodecagon:'disc'})){
    const loop=data[key+'X'].map((x,i)=>[x,-data[key+'Y'][i]]);
    polygons[name]=loop.filter(([x,y],i)=>{
      const [a,b]=loop.at(i-1),[c,d]=loop[(i+1)%loop.length];
      return Math.abs((x-a)*(d-y)-(y-b)*(c-x))>.0001;
    });
  }
  for(const id in modes)$(id).onclick=()=>{
    history.replaceState(null,'',id==='scenes'?'#scenes':'#'+id);
    select(id);
  };
  $('from').onchange=$('to').onchange=prepare;
  $('swap').onclick=()=>{
    [$('from').value,$('to').value]=[$('to').value,$('from').value];
    $('time').value=1000-$('time').value;prepare();
  };
  $('time').oninput=()=>{pause();draw()};
  for(const id of ['pinch','mesh','box','raw','iso'])$(id).oninput=draw;
  $('play').onclick=()=>{
    if(mode==='scenes'&&!stack)return;
    if(frame)return pause();
    const max=Number($('time').max);
    if(Number($('time').value)===(direction>0?max:0))$('time').value=direction>0?0:max;
    last=performance.now();frame=requestAnimationFrame(tick);$('play').textContent='Pause';
  };
  $('reverse').onclick=()=>{direction*=-1;if(!frame)$('play').click()};
  $('flow').onclick=()=>{history.replaceState(null,'','#flow');select('flow')};
  $('run').onclick=()=>run();
  $('reset').onclick=()=>{if(!flow)$('source').value=$('source').defaultValue;run(flow)};
  $('jump').onchange=()=>seek($('jump').selectedIndex);
  $('prev').onclick=()=>seek(Math.ceil($('time').value/1000)-1);
  $('next').onclick=()=>seek(Math.floor($('time').value/1000)+1);
  select(location.hash==='#flow'?'flow':location.hash==='#scenes'?'scenes':'cells');new ResizeObserver(draw).observe(canvas);
}
load().catch(error=>{$('info').textContent=error.message});
