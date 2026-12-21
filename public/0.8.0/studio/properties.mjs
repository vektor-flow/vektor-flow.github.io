import {canvasMetrics} from './canvas-metrics.mjs';
import {createSymbolicPlotRenderer} from './runtime-v2/vf-ui/geom/vf-symbolic-plot-renderer.mjs';
import {outlineMetrics} from './outline-metrics.mjs';
import {content,perimeter} from './division.mjs';
import {inspectLabel} from './glyphs.mjs';

async function measure({scene,division,targets,outlineSplit},buffers){
  const values={},lines=[];
  function add(name,value){
    if(typeof value==='boolean')values[name]=+value;
    else if(Number.isFinite(value))values[name]=value;
    else if(value&&typeof value==='object'&&!value.storage){
      for(const [key,v] of Object.entries(value)){
        if(/^(id|layer_id|frame|indices|vertices|byte_offset|motionLabels|labels|quad_indices)$/.test(key))continue;
        add(name+'.'+key,v);
      }
    }
  }
  add('Heading',await inspectLabel(scene.view_title));
  for(const [i,label] of scene.texts.entries()){
    add('Label '+(i+1),{...label,geometry:await inspectLabel(label.text)});
  }
  let total=0,boundary=0;
  for(const [i,mesh] of scene.meshes.entries()){
    const name='Mesh '+(i+1);
    add(name,mesh);
    for(const axis of ['x_label','y_label','z_label']){
      if(mesh.axis_ticks?.[axis])add(name+'.'+axis,await inspectLabel(mesh.axis_ticks[axis]));
    }
    const v=buffers[i];
    if(mesh.topology==='line-list'&&!mesh.mode3d&&v.length>=20){
      lines.push([name,Array.from({length:v.length/10},(_,k)=>[v[10*k],v[10*k+1]])]);
      if(targets[i]){
        add(name+'.area target',Math.abs(targets[i][0]));
        add(name+'.perimeter target',targets[i][1]);
      }
    }
    if(division){
      const solid=!!mesh.mode3d,quantity=solid?'volume':'area';
      const size=content(v,solid);
      total+=size;
      add(name+'.'+quantity,size);
      add('Division.'+quantity,total);
      if(!solid){
        boundary+=perimeter(v);
        add('Division.perimeter',boundary);
        add('Division.neck width',Math.abs(v[1]-v[11]));
        add('Division.gap',Math.abs(v[0])*2);
        add('Division.components',v[0]===0?1:2);
      }
    }

  }
  for(const [key,stats] of Object.entries(outlineMetrics(lines,outlineSplit)))add(key,stats);
  if(outlineSplit){
    add('Branches.neck width',values['Mesh 1.closure gap']);
    add('Branches.gap',Math.hypot(...lines[0][1][0].map((x,k)=>x-lines[1][1][0][k])));
  }
  if(lines.length>1){
    for(const key of ['area','perimeter']){
      const sizes=lines.map(([name])=>values[name+'.'+key]);
      if(sizes.every(Number.isFinite))add('Branches.total '+key,sizes.reduce((a,b)=>a+b));
    }
  }
  for(const [i,ticks] of (scene.motionView.labels??[]).entries()){
    for(const [k,text] of Object.entries(ticks??{}))add('Ticks '+(i+1)+'.'+k,await inspectLabel(text));
  }
  for(const key of ['motionView','background','camera','lights','coordinates','axis_range_links'])add(key,scene[key]);
  return values;
}

const count=40;
const fmt=v=>String(Number(v.toPrecision(4)));
const byName=new Intl.Collator(undefined,{numeric:true});
const priority=key=>{
  if(key==='Progress t²')return -4;
  if(key.startsWith('Canvas.'))return -3;
  if(key.startsWith('Gas.')||key.includes(' pixels.'))return -2;
  if(key.startsWith('Division.'))return 0;
  if(key.endsWith('crossings'))return 1;
  if(/^Mesh \d+\.(area|perimeter|length)$/.test(key))return 2;
  if(key.startsWith('Branches.')||key.includes('sharpest turn')||key.includes('center distance'))return 3;
  if(/^(Heading|Label \d+.geometry)\.(components|counters|ink|perimeter|holeArea)$/.test(key))return 4;
  if(key.includes('item ')||key.startsWith('Ticks'))return 8;
  return 5;
};
function chart(key,seek){
  const row=document.createElement('article');
  row.title=key;
  row.innerHTML='<h3><span></span><output hidden></output></h3><div class="curve"></div>';
  const label=row.querySelector('span'),value=row.querySelector('output'),curve=row.querySelector('.curve');
  label.textContent=key.replaceAll('.',' · ').replaceAll('_',' ').replace('holeArea','hole area');
  curve.onclick=e=>{
    const rect=curve.getBoundingClientRect();
    seek(Math.max(0,Math.min(1,(e.clientX-rect.left)/rect.width)));
  };
  row.paint=(samples,current,hasTarget)=>{
    const easing=key==='Progress t²';
    if(easing)row.times=Array.from({length:101},(_,i)=>i/100);
    const raster=/^(Canvas|Heading pixels|Label pixels|Gas)\./.test(key);
    if(raster){
      samples=samples.filter(s=>key in s.values);
      row.times=samples.map(s=>s.q);
    }
    const values=easing?row.times.map(t=>t*t):samples.map(s=>s.values[key]??0);
    const targets=hasTarget?samples.map(s=>s.values[key+' target']??0):[];
    const lo=Math.min(0,...values,...targets),hi=Math.max(0,...values,...targets);
    row.lines=[values,targets].map(line=>line.map(v=>(v-lo)/(hi-lo||1)));
    value.textContent=raster&&!(key in current.values)?'—':fmt(current.values[key]??0)+(hasTarget?' / '+fmt(current.values[key+' target']??0):'');
    curve.title=value.textContent+'  ['+fmt(lo)+', '+fmt(hi)+']';
  };
  row.curve=curve;
  return row;
}

// One VKF symbolic plot arena for all visible rows. Samples stay in the
// live frame history. Only the screen transform changes when scrolling.
function plotLayer(list,visible,signal){
  const canvas=document.createElement('canvas');
  canvas.id='traces';list.after(canvas);
  const renderer=createSymbolicPlotRenderer(canvas);
  renderer.updateAppearance({edgeWidth:1});
  let ready=false,frame=0;
  function paint(){
    frame=0;
    if(!ready||!canvas.clientWidth)return;
    const rect=canvas.getBoundingClientRect(),data=[],ranges=[];
    for(const row of visible){
      const box=row.curve.getBoundingClientRect();
      if(box.bottom<rect.top||box.top>rect.bottom)continue;
      for(const [j,values] of row.lines.entries()){
        if(!values.length)continue;
        const first=data.length/6,color=j?[1,.75,.47,1]:[.4,.88,.81,1];
        const point=(x,y)=>data.push(box.left-rect.left+x*(box.width-2)+1,box.bottom-rect.top-2-y*(box.height-4),...color);
        values.forEach((v,i)=>point(row.times[i],v));
        if(values.length===1)point(row.times[0]+2/box.width,values[0]);
        ranges.push({mode:'time-curve',first,count:data.length/6-first});
      }
    }
    renderer.setArena({data:new Float32Array(data),ranges});
    renderer.render();
  }
  function schedule(){if(!frame&&ready)frame=requestAnimationFrame(paint)}
  const observer=new ResizeObserver(()=>{if(ready){renderer.resize();schedule()}});
  observer.observe(canvas);
  list.addEventListener('scroll',schedule,{signal});
  renderer.initialize().then(()=>{
    if(signal.aborted){renderer.destroy();return}
    ready=true;renderer.resize();schedule();
  }).catch(error=>{if(!signal.aborted)document.querySelector('#count').textContent=error.message});
  signal.addEventListener('abort',()=>{
    observer.disconnect();cancelAnimationFrame(frame);canvas.remove();
    if(ready)renderer.destroy();
  });
  return schedule;
}

export function properties(seek,signal,restoreInk){
  const list=document.querySelector('#charts'),status=document.querySelector('#count');
  const group=document.querySelector('#group'),filter=document.querySelector('#properties input[type=search]');
  const pixels=canvasMetrics(document.querySelector('#plot'),signal,restoreInk);
  const visible=new Set(),keys=new Set(),groups=new Set();
  const frames=new Map(),rows=new Map();
  let current,samples=[],version=0,sequence=0;
  const redraw=plotLayer(list,visible,signal);
  const paint=row=>{
    row.times=samples.map(s=>s.q);
    row.paint(samples,current,keys.has(row.title+' target'));
    redraw();
  };
  const observer=new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries){
      if(isIntersecting&&target.isConnected){visible.add(target);paint(target)}
      else visible.delete(target);
    }
  },{root:list,rootMargin:'150px'});
  function clear(){
    observer.disconnect();visible.clear();rows.clear();list.replaceChildren();redraw();
  }
  function reset(){
    current=undefined;version++;clear();frames.clear();keys.clear();groups.clear();samples=[];
    group.replaceChildren(new Option('All parameters',''));
    filter.value='';status.textContent='Live';
  }
  signal.addEventListener('abort',reset);
  function position(q){list.style.setProperty('--cursor',100*q+'%')}
  function refresh(){
    samples=[...frames.values()].sort((a,b)=>a.q-b.q);
    for(const row of visible)paint(row);
    status.textContent=rows.size+' plots · '+samples.length+' live sample'+(samples.length===1?'':'s');
  }
  function show(rebuild=true){
    if(rebuild)clear();
    const query=filter.value.toLowerCase().trim();
    const batch=document.createDocumentFragment();
    const names=[...keys].filter(k=>!k.endsWith(' target')).sort((a,b)=>priority(a)-priority(b)||byName.compare(a,b));
    for(const key of names){
      if(group.value&&key.split('.')[0]!==group.value)continue;
      if(query&&!key.toLowerCase().replaceAll('_',' ').replaceAll('.',' ').replace('holearea','hole area').includes(query))continue;
      const row=rows.get(key)??chart(key,seek);
      rows.set(key,row);observer.observe(row);batch.append(row);
    }
    if(!list.children.length)list.textContent='';
    list.append(batch);
    if(!rows.size)list.textContent='No matching parameters';
    if(frames.size)refresh();
  }
  filter.oninput=show;
  group.onchange=()=>{filter.value='';show()};
  async function record(q,t,frame){
    const ticket=version,id=++sequence;
    const buffers=frame.scene.meshes.map(({vertices:v})=>
      new Float32Array(frame.arena.buffer,frame.arena.byteOffset+v.byte_offset,v.length).slice());
    const [values,layers]=await Promise.all([measure(frame,buffers),pixels(frame.scene.background)]);
    for(const [layer,metrics] of Object.entries(layers))
      for(const [name,value] of Object.entries(metrics))values[layer+'.'+name]=value;
    if(ticket!==version)return;
    values['Progress t²']=t;
    for(const key of Object.keys(values))if(key.endsWith(' target')){
      const name=key.slice(0,-7);
      if(name in values)values[name+' error']=values[name]-values[key];
    }
    const bucket=q===0||q===1?q*count:Math.max(1,Math.min(count-1,Math.round(q*count)));
    if(frames.get(bucket)?.id>id)return;
    const point={q,id,values};
    frames.set(bucket,point);
    if(!current||id>current.id)current=point;
    const size=keys.size;
    for(const key of Object.keys(values)){
      keys.add(key);
      const name=key.split('.')[0];
      if(!groups.has(name)){groups.add(name);group.add(new Option(name,name))}
    }
    if(keys.size!==size)show(false);else refresh();
  }
  return {position,reset,record};
}
