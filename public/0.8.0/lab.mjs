import {preparePlot,prepareMesh} from './symbolic.mjs';
import {registerVektorFlowPrism} from './editor/prism-vektorflow.mjs';
import {ensureInlineRenderer, prepareInlineLabelRuntime, createInlineRunner} from './runtime/inline-runner.mjs';
import {mountRetainedSceneResult,createDiscSampler} from './runtime/inline-retained-scene-view.mjs';

registerVektorFlowPrism(window.Prism);
const el=id=>document.getElementById(id);
const plot=el('plot'),editor=el('code'),picker=el('picker'),group=el('group');
const examples=await (await fetch('examples.json')).json();
const drafts=new Map();
let active,runner,scene,current,original,list;
const release=await (await fetch('runtime/current-compiler-release.json')).json();
for(const node of document.querySelectorAll('header,.bar'))node.addEventListener('click',e=>e.stopPropagation());
function compiler(){
  return runner??=createInlineRunner({moduleURL:release.package.module,wasmUrl:release.package.wasm,
    dataURL:release.package.data,expectedSourceBinding:release.browser_binding,timeoutMs:120000});
}
function status(text,error=false){
  el('status').textContent=text;
  el('status').toggleAttribute('data-error',error);
}
function highlight(){
  el('source').textContent=editor.value+'\n';
  Prism.highlightElement(el('source'));
  editor.onscroll();
  el('restore').disabled=editor.value===original;
}
editor.onscroll=()=>{el('source').parentNode.scrollTop=editor.scrollTop};
editor.oninput=()=>{highlight();drafts.set(current,editor.value)};
function worldInputs(packets,signal,owner){
  const values={}, displays=new Map();
  const meshes=packets=>packets.flatMap(({metadata:{scene}})=>
    (scene.views??[scene]).flatMap(view=>view.meshes??[]));
  // The rendered vertices already follow the interpolated collision surface.
  // Compute a screen hull only for a candidate hit or the selected body.
  const grabs=packets=>packets.flatMap(({metadata:{scene},arena})=>
    (scene.views??[scene]).flatMap(view=>(view.meshes??[]).flatMap(mesh=>{
      const c=mesh.world_control;
      if(c?.kind!=='grab')return [];
      if(c.plane || mesh.topology!=='triangle-list' || mesh.texture?.kind==='water' ||
        (c.handles.length>1 && !mesh.body_vertex_ends))return [c];
      return [{...c,outline(index,project){
        const v=mesh.vertices;
        const data=new Float32Array(arena.buffer??arena,(arena.byteOffset??0)+v.byte_offset,v.length);
        const points=[];
        const ends=mesh.body_vertex_ends;
        const start=index ? ends[index-1]*10 : 0;
        const end=ends ? ends[index]*10 : data.length;
        for(let i=start;i<end;i+=10){
          points.push(project([data[i],data[i+1],data[i+2],0]));
        }
        if(points.length<3)return;
        points.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
        const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
        const half=points=>{
          const edge=[];
          for(const pt of points){
            while(edge.length>1 && cross(edge.at(-2),edge.at(-1),pt)<=0)edge.pop();
            edge.push(pt);
          }
          edge.pop();
          return edge;
        };
        const hull=half(points).concat(half(points.reverse()));
        return {path:hull.map(([x,y])=>x+','+y).join(' '),
          contains:(x,y)=>hull.every((a,i)=>cross(a,hull[(i+1)%hull.length],[x,y])>=0)};
      }}];
    })));
  const discs=packets.length===1 && meshes(packets).find(mesh=>mesh.disc_plan);
  const player=discs && createDiscSampler(packets[0],discs,signal).catch(error=>{
    console.warn('Disc compute unavailable, using native World',error);
  });
  let controls=grabs(packets),drag;
  // One World body may be represented by several meshes. Each control
  // writes one target in World coordinates, regardless of its layer count.
  const bodies=()=>new Map(controls.map(c=>[c.key,c]));
  const normal=plane=>({xy:2,xz:1,yz:0})[plane];
  const sendTarget=()=>{
    const target=drag.target(drag.x,drag.y);
    if(!target)return;
    if(!drag.plane){values[drag.key]=target;return;}
    for(const [key,origin] of drag.parts){
      const offset=origin.map((v,k)=>v+target[k+1]-drag.origin[k]);
      values[key]=[0,...offset];
    }
  };
  for(const {key,slider,plane,handles} of bodies().values()){
    if(!slider || !plane)continue;
    const axis=normal(plane);
    const label=document.createElement('label');
    const range=document.createElement('input');
    const value=document.createElement('span');
    range.type='range';
    range.setAttribute('aria-label',slider.label);
    range.min=slider.min;range.max=slider.max;range.step=slider.step??'any';
    range.value=slider.value;
    const show=()=>value.textContent=Number(range.value).toFixed(2);
    range.oninput=()=>{
      const pose=bodies().get(key).handles[0].slice(0,3);
      pose[axis]=handles[0][axis]+Number(range.value)-slider.value;
      values[key]=[0,...pose];
      show();
    };
    show();
    label.append(slider.label+' ',range,' ',value);
    el('reset').before(label);
    signal.addEventListener('abort',()=>label.remove(),{once:true});
  }
  let outline;
  if(controls.length){
    const capture={capture:true,signal};
    const ns='http://www.w3.org/2000/svg';
    const ring=document.createElementNS(ns,'svg');
    ring.style.cssText='position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:2000;fill:none;stroke-width:2';
    const edge=document.createElementNS(ns,'polygon'),circle=document.createElementNS(ns,'circle');
    ring.append(edge,circle);
    outline=()=>{
      if(!drag || drag.plane)return;
      const control=controls.find(c=>c.key===drag.key);
      const body=control?.handles[drag.index];
      if(!body)return ring.remove();
      const shape=control.outline?.(drag.index,drag.projector());
      ring.style.stroke=drag.color;
      edge.style.display=shape?'':'none';
      circle.style.display=shape?'none':'';
      if(shape)edge.setAttribute('points',shape.path);
      else {
        const [x,y,r]=drag.project(body);
        circle.setAttribute('cx',x);
        circle.setAttribute('cy',y);
        circle.setAttribute('r',r);
      }
    };
    const move=e=>{
      if(!drag||drag.pointer!==e.pointerId)return;
      drag.x=e.clientX;drag.y=e.clientY;
      sendTarget();

      e.stopPropagation();
      e.preventDefault();
    };
    plot.addEventListener('pointerdown',e=>{
      if(drag||e.button!==0||e.ctrlKey||e.shiftKey||e.metaKey||e.target.closest('button,input,.vf-plot-toolbar'))return;
      const frame=plot.querySelector('.vf-frame');
      const hit=frame&&VfDisplay.pickWorldBody(frame.dataset.vfFrameId,controls,e.clientX,e.clientY);
      if(!hit)return;
      drag={...hit,pointer:e.pointerId};
      plot.setPointerCapture(e.pointerId);
      if(hit.plane){
        drag.parts=new Map();
        for(const [key,c] of bodies()){
          if(key===hit.key || (hit.group && c.group===hit.group && c.plane===hit.plane))
            drag.parts.set(key,c.handles[0].slice(0,3));
        }
      }else document.body.append(ring);
      outline();
      move(e);
    },capture);
    plot.addEventListener('pointermove',move,capture);
    const release=e=>{
      if(!drag||drag.pointer!==e.pointerId)return;
      if(drag.parts){
        for(const key of drag.parts.keys())delete values[key];
      }else delete values[drag.key];
      ring.remove();
      drag=null;
    };
    for(const type of ['pointerup','pointercancel','lostpointercapture'])plot.addEventListener(type,release,capture);
    signal.addEventListener('abort',()=>ring.remove(),{once:true});
  }
  for(const {world_control:control,world_fields:fields} of meshes(packets)){
    if(!control || control.kind!=='toggle' || Object.hasOwn(values,control.key))continue;
    const {key,label,kind,value}=control;
    values[key]=value;
    const node=document.createElement(kind==='toggle'?'button':'label');
    node.setAttribute('aria-label',label);
    if(kind==='toggle'){
      const paint=()=>{
        node.setAttribute('aria-pressed',String(Boolean(values[key])));
        node.textContent=label+(values[key]?' · On':' · Off');
      };
      node.onclick=()=>{values[key]=values[key]?0:1;paint()};
      paint();
    }
    el('reset').before(node);
    signal.addEventListener('abort',()=>node.remove(),{once:true});
    if(fields){
      const readout=document.createElement('output');
      node.after(readout);
      displays.set(key,readout);
      signal.addEventListener('abort',()=>readout.remove(),{once:true});
    }
  }
  const source=meshes(packets).find(mesh=>mesh.tracer_plan?.movable || mesh.sphere_plan?.grab_radius);
  const emitter=source?.world_control;
  const bounds=source?.sphere_plan?.parameters;
  const origin=emitter?.handles[0].slice(0,3);
  const readEmitter=emitter && (rewind=>{
    const handle=emitter.handles[0];
    if(drag)sendTarget();
    const request=values[emitter.key];
    if(rewind)handle.splice(0,3,...origin);
    if(request?.[0]===0)handle.splice(0,3,...request.slice(1));
    // The device plan bounds particle centers. Restore the wall position
    // and inset it by the grab radius, keeping a planar axis fixed.
    if(bounds)for(let k=0;k<3;k++){
      const lo=bounds[k]+handle[3]-bounds[3], hi=bounds[k+4]-handle[3]+bounds[3];
      handle[k]=lo>hi ? (lo+hi)/2 : Math.max(lo,Math.min(hi,handle[k]));
    }
    if(drag)outline();
    return handle.slice(0,3);
  });
  const sampleWorld=async(t,generation)=>{
    if(drag)sendTarget();
    const gpu=player && await player;
    const sample=await (gpu?gpu(t,generation,values):owner.sample(t,generation,values));
    if(controls.length)sample.afterPresented=()=>{
      controls=grabs(sample.packets);
      if(drag)outline();
    };
    if(displays.size)for(const {world_control:c,world_fields:fields} of meshes(sample.packets)){
      const out=displays.get(c?.key);
      if(out && fields)out.value=Object.entries(fields).filter(([k])=>k!=='emission').map(([k,v])=>v.toFixed(2)+' '+k).join(' · ');
    }
    return sample;
  };
  return {sampleWorld,readEmitter};
}
async function show(file,edit=false){
  active?.abort();
  const controller=active=new AbortController(),{signal}=controller;
  scene?.();scene=null;
  plot.replaceChildren();
  const preview=el('preview');
  preview.hidden=true;
  if(!edit&&!drafts.has(file)){
    preview.onload=()=>{if(!signal.aborted&&el('status').textContent!=='Live')preview.hidden=false};
    preview.src='output/'+file+'.jpg';
  }
  current=file;
  const index=list.findIndex(e=>e.file===file);
  picker.value=file;
  el('count').textContent=(index+1)+' / '+list.length;
  el('prev').disabled=index===0;el('next').disabled=index===list.length-1;
  el('file').textContent=file;el('file').href='examples/'+file;
  const started=performance.now();
  status('Loading source…');
  try{
    if(!edit){
      editor.disabled=el('execute').disabled=true;
      const response=await fetch(el('file').href,{signal});
      if(!response.ok)throw Error('Missing program');
      const text=await response.text();
      if(signal.aborted)return;
      original=text;editor.value=drafts.get(file)??text;
      editor.disabled=el('execute').disabled=false;
      highlight();
    }
    const source=editor.value;
    if(!navigator.gpu)throw Error('Saved output · Enable WebGPU for live rendering.');
    status('Compiling…');
    const renderer=ensureInlineRenderer();
    prepareInlineLabelRuntime().catch(()=>{});
    const prepared=preparePlot(source);
    const owner=compiler();
    const result=await owner.run(prepared.source,{signal});
    if(signal.aborted)return;
    if(result.output?.kind==='console'){
      preview.hidden=true;preview.onload=null;
      const output=document.createElement('pre');
      output.textContent=result.output.stdout;
      plot.replaceChildren(output);status('Finished');return;
    }
    for(const packet of result.packets)for(const mesh of packet.metadata.scene.meshes??[])prepareMesh(mesh,prepared);
    await renderer;
    if(signal.aborted)return;
    const plotSource=source.replace(/#[^\n]*/g,'').trim().match(/\.plot\(([\s\S]*)\)$/)?.[1];
    // Cached and newly compiled scenes share the same validated shader path.
    const relation=source.replace(/#[^\n]*/g,'').trim().match(/\.plot\(([^:]+)\)$/);
    if (relation && result.packets.length===1) {
      const meshes=result.packets[0].metadata.scene.meshes;
      if (meshes?.length===1 && meshes[0].relation_field)
        meshes[0].relation_field.expression=relation[1];
    }
    if(plotSource && result.packets.length===1 && result.packets[0].metadata.scene.meshes?.length===1 &&
       !result.packets[0].metadata.scene.meshes[0].plot_equation)
      result.packets[0].metadata.scene.meshes[0].symbolicPlot=plotSource;
    const generation=result.temporal?.generation;
    const meshes=result.packets.flatMap(p=>p.metadata.scene.meshes??[]);
    const autonomous=meshes.length===1 && meshes[0].tracer_plan && !meshes[0].tracer_plan.movable;
    const inputs=autonomous ? null : worldInputs(result.packets,signal,owner);
    // A device-only contact plan owns its state, reset and input buffers.
    // Once transferred, release the compiler's high-water Wasm heap before
    // rendering or compiling another large World. CPU samplers stay alive.
    const deviceOnly=generation && meshes.length===1 && meshes[0].sphere_plan;
    // A WebAssembly memory cannot shrink after materialising a particle scene.
    // Retire that heap at scene teardown, even when a static mesh shares the view.
    const releaseHeap=meshes.some(m=>m.sphere_plan||m.tracer_plan);
    function closeGeneration(){
      if(!releaseHeap)return owner.disposeTemporal(generation);
      if(runner===owner)runner=undefined;
      return owner.dispose();
    }
    if(deviceOnly){
      runner=undefined;
      await owner.dispose();
      if(signal.aborted)return;
    }
    const options=generation ? {
      sampleTemporal:t=>inputs ? inputs.sampleWorld(t,generation) : owner.sample(t,generation),
      temporalGeneration:generation,readEmitter:inputs?.readEmitter,
      disposeTemporal:deviceOnly ? undefined : closeGeneration
    } : {};
    status('Drawing…');
    const beforeDraw=performance.now();
    const mounted=scene=mountRetainedSceneResult(plot,result.packets,{...options,previewGeometry:true});
    const retry=setTimeout(()=>{if(!signal.aborted)globalThis.VfDisplay?.redrawVisibleGeomFrames?.()},12000);
    try{
      if(await mounted.presented===null||signal.aborted)return;
      const end=performance.now();
      preview.hidden=true;preview.onload=null;status('Live');
      return {ms:end-started,compile:result.timing?.compileMs,draw:end-beforeDraw,frames:plot.querySelectorAll('.vf-frame').length};
    }finally{clearTimeout(retry)}
  }catch(error){if(!signal.aborted){status(error.message,true);console.error(error);return {error:error.message}}}
}
function select(kind,file){
  group.value=kind;
  list=examples.filter(e=>kind==='All examples'||kind===e.kind);
  picker.replaceChildren(...list.map(({file,title})=>new Option(title,file)));
  return show(file??list[0].file);
}
for(const kind of new Set(['All examples',...examples.map(e=>e.kind)]))group.add(new Option(kind));
group.onchange=()=>select(group.value);
picker.onchange=()=>show(picker.value);
el('prev').onclick=()=>show(list[picker.selectedIndex-1].file);
el('next').onclick=()=>show(list[picker.selectedIndex+1].file);
el('reset').onclick=el('execute').onclick=()=>show(current,true);
el('restore').onclick=()=>{drafts.delete(current);show(current)};
el('expand').onclick=e=>{
  const hidden=document.querySelector('main').classList.toggle('expanded');
  e.currentTarget.textContent=hidden?'Show code':'Hide code';
  e.currentTarget.setAttribute('aria-pressed',String(hidden));
};
editor.onkeydown=e=>{
  if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();show(current,true)}
};
const query=new URLSearchParams(location.search);
const initial=examples.find(e=>e.file===query.get('example'))??examples.find(e=>e.file==='plotting/twist.vkf');
select(query.has('group')&&initial.kind===query.get('group')?initial.kind:'All examples',initial.file);
export {show,select,examples,compiler};
