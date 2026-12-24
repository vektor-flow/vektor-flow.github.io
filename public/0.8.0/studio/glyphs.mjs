import {mathRuns} from './math-runs.mjs';
import {matchPixels,materialFlow} from './appearance.mjs';
import {bounds,route} from './clearance.mjs';
import {createSmoke} from './smoke.mjs';
export const smokeLayer=createSmoke;
import {nativeOutlineCommands} from './runtime-v2/vf-ui/native-labels/vf-plot-pdf-commands.mjs';
import {nativeOutlineRings} from './runtime-v2/vf-ui/native-labels/vf-native-plot-labels.mjs';
import {nativePlotTextSource} from './runtime-v2/vf-ui/native-labels/vf-native-plot-text.mjs';
import {planGlyph,components,shares,spatialOrder,erode} from './topology.mjs';
import {measures,waveSize} from './local.mjs';

let engine,serial=0;
const frames=new Map(),layouts=new Map(),planners=new WeakMap();
export function setSymbolPlanner(viewport,planner){planners.set(viewport,planner)}
export function motionTypography(native){
  engine=native;layouts.clear();
  return Object.freeze({...native,async prepare(run){
    const frame=frames.get(run.source);
    if(!frame)return native.prepare(run);
    return Object.freeze({...frame,run,release(){}});
  }});
}

// Match native ink across the whole expression, even after reordering.
// Rules and glyphs are independent supplies of material.
function inkPaths(item){
  if(item.patch)return item.patch;
  if(item.kind==='glyph')return contours(item);
  const w=item.width*(item.sx??1),h=item.height*(item.sy??1);
  return [[[0,0],[w,0],[w,h],[0,h]]];
}
async function align(a,b){
  // Price transport in the same relative frame for unequal typeset widths.
  const positions=new Map();
  const width=items=>Math.max(1,...items.map(p=>p.x));
  const span=Math.max(width(a),width(b));
  for(const items of [a,b]){
    const scale=span/width(items);
    for(const item of items)positions.set(item,item.x*scale);
  }
  const describe=item=>({paths:inkPaths(item),color:item.color??[1,1,1,1],
    local:[positions.get(item),item.y],width:Math.abs(item.sx??1),kind:item.kind==='glyph'?1:2,fill:true});
  const pairs=[];
  for(const kind of ['glyph','rule'])pairs.push(...await matchPixels(
    a.filter(p=>p.kind===kind),b.filter(p=>p.kind===kind),describe,true,true));
  return pairs;
}

const outlines=new WeakMap();
function contours(item,tolerance=.065){
  if(tolerance===.065&&outlines.has(item))return outlines.get(item);
  const {paths,keys}=engine.vectors;
  const commands=nativeOutlineCommands(paths[keys[item.key]].operators);
  const sx=item.sx??1,sy=item.sy??1;
  const rings=nativeOutlineRings(commands,[sx,0,0,sy,0,0],{tolerance})
    .sort((a,b)=>Math.abs(measures(b)[0])-Math.abs(measures(a)[0]));
  if(tolerance===.065)outlines.set(item,rings);
  return rings;
}
function envelope(item){
  const vertices=item.patch?item.patch.flat():item.kind==='rule'?[[0,0],[item.width*(item.sx??1),item.height*(item.sy??1)]]:
    contours(item).flat();
  const rect=bounds(vertices.length?vertices:[[0,0]],.04);
  rect.center[0]+=item.x;rect.center[1]+=item.y;
  return rect;
}
function glyphPlan([a,b],index){
  const p=a??b,q=b??a;
  const dissolve=!a||!b?erode(inkPaths(p)):null;
  const rings=dissolve?t=>dissolve(a?1-t:t):(a.patch||b.patch||a.key!==b.key||a.kind!==b.kind)?planGlyph(inkPaths(a),inkPaths(b)):null;
  return (t,id)=>{
    const mix=(x,y)=>x+(y-x)*t;
    const item={...p,x:mix(p.x,q.x),y:mix(p.y,q.y)};
    if(rings){
      item.sx=item.sy=1;
      item.motionId=id+'-'+index;
      item.motionCommands=[];
      for(const points of rings(t)){
        points.forEach(([x,y],j)=>item.motionCommands.push([j?'L':'M',x,y]));
        item.motionCommands.push(['Z']);
      }
      if(!item.motionCommands.length)return null;
    }else{
      item.sx=mix(p.sx??1,q.sx??1);
      item.sy=mix(p.sy??1,q.sy??1);
      if(p.kind==='rule'){
        item.width=mix(p.width,q.width);item.height=mix(p.height,q.height);
      }
    }
    return item;
  };
}

function layout(text){
  if(layouts.has(text))return layouts.get(text);
  const task=loadLayout(text);
  layouts.set(text,task);
  if(layouts.size>96)layouts.delete(layouts.keys().next().value);
  task.catch(()=>{if(layouts.get(text)===task)layouts.delete(text)});
  return task;
}
async function loadLayout(text){
  const lease=await engine.prepare({kind:'math',source:nativePlotTextSource(text)});
  try{return {box:lease.box,prepared:lease.prepared}}finally{lease.release()}
}

// The first moment of a closed ring integrates all its interior samples.
// Recenter the contour, not just its layout origin. Keep the reconstructed
// ink inside the certified moving envelope, including between time knots.
function fitInk(item,box,offset){
  const commands=item.motionCommands;
  const center=box.center.map((v,k)=>v+offset[k]);
  if(!commands){
    const rect=envelope(item);
    item.x+=box.center[0]-rect.center[0];item.y+=box.center[1]-rect.center[1];
    return center;
  }
  let x=0,y=0,area=0,first,prev;
  let loX=Infinity,hiX=-Infinity,loY=Infinity,hiY=-Infinity;
  for(const cmd of commands){
    const p=cmd[0]==='Z'?first:cmd;
    if(cmd[0]==='M')first=prev=p;
    const d=prev[1]*p[2]-prev[2]*p[1];
    area+=d;x+=d*(prev[1]+p[1]);y+=d*(prev[2]+p[2]);prev=p;
    loX=Math.min(loX,p[1]);hiX=Math.max(hiX,p[1]);loY=Math.min(loY,p[2]);hiY=Math.max(hiY,p[2]);
  }
  x=area?x/(3*area):NaN;y=area?y/(3*area):NaN;
  if(!(x>=loX&&x<=hiX&&y>=loY&&y<=hiY)){x=(loX+hiX)/2;y=(loY+hiY)/2}
  const sx=Math.min(1,2*box.half[0]/(hiX-loX)),sy=Math.min(1,2*box.half[1]/(hiY-loY));
  const place=(k,l,h,s,c)=>Math.max(box.center[k]-box.half[k]-s*l,
    Math.min(box.center[k]+box.half[k]-s*h,center[k]-s*c));
  item.x=place(0,loX,hiX,sx,x);item.y=place(1,loY,hiY,sy,y);
  item.sx=sx;item.sy=sy;
  return [item.x+x*sx,item.y+y*sy];
}

export async function planLabel(from,to,events,origin,row,viewport){
  if(from===to)return ()=>from;
  const left=from?await layout(from):null,right=to?await layout(to):null;
  const empty={width:0,height:0,depth:0,items:[]};
  const a=left?.box??empty,b=right?.box??empty;
  if(from?.startsWith('$$')&&to?.startsWith('$$')){
    const prepare=planners.get(viewport),pending=[];
    const runs=mathRuns(a,b,envelope,prepare&&((p,q)=>{
      let draw;
      const index=pending.length;
      pending.push(prepare(p,q).then(fn=>{
        draw=fn??glyphPlan([p.item,q.item],index);
      }));
      return (t,x,y)=>draw(t,'vfMotion'+(++serial),x,y);
    }));
    await Promise.all(pending);
    if(runs){
      const sample=t=>{
        const {items,objects}=runs(t);
        sample.objects=objects;
        if(t<=0)return from;
        if(t>=1)return to;
        return publish(left,a,b,items,t);
      };
      return sample;
    }
  }
  const reverse=a.items.length>b.items.length;
  const [short,long]=reverse?[b,a]:[a,b];
  // Every extra mark starts on complete ink, including dots and rules.
  const wave=short.items.length===1&&long.items.length>1&&row;
  const pairs=await align(a.items,b.items);
  for(const pair of pairs)for(const side of [0,1]){
    if(pair[side])continue;
    const src=side?b:a,dst=side?a:b,item=pair[1-side];
    const distance=p=>Math.hypot(p.x-item.x*src.width/(dst.width||1),p.y-item.y);
    for(const p of src.items)if(!pair[side]||distance(p)<distance(pair[side]))pair[side]=p;
  }
  // Every branch participates. Allocate destination strokes in spatial
  // order, with the same rule for a split played in either direction.
  const side=reverse?1:0;
  for(const item of short.items){
    const matches=pairs.filter(pair=>pair[side]===item);
    if(matches.length<2)continue;
    const paths=inkPaths(item);
    const parts=shares(paths,matches.length).map(patch=>patch===paths?item:{...item,patch});
    const src=spatialOrder(matches.map(pair=>envelope(pair[1-side]).center));
    const dst=spatialOrder(parts.map(p=>envelope(p).center));
    src.forEach((j,i)=>{matches[j][side]=parts[dst[i]]});
  }
  const tracks=[];
  function plan(p,q,i){
    tracks.push({a:envelope(p??q),b:envelope(q??p)});
    return glyphPlan([p,q],i);
  }
  const plans=pairs.map(([p,q],i)=>{
    if(!p||!q){
      const item=p??q,src=p?a:b;
      events.push({out:!!p,point:(w,h)=>{
        const [x,y,scale]=origin(w,h);
        return [x+(item.x-src.width/2)*scale,y+item.y*scale];
      }});
    }
    return plan(p,q,i);
  });
  const endpoint=(item,width)=>{
    const paths=inkPaths(item).map(r=>r.map(([x,y])=>[x+item.x-width/2,y+item.y]));
    return {paths,...bounds(paths.flat(),.04)};
  };
  const flow=await materialFlow(pairs.map(([p,q])=>[endpoint(p??q,a.width),endpoint(q??p,b.width)]));
  for(const [i,track] of tracks.entries()){
    const f=flow[i];
    track.drift=[(a.width-b.width)/2,0];
    track.mass=f.mass;
    track.travel=f.travel;
    track.shift=[f.a,f.b].map((p,j)=>p.map((x,k)=>x+(k?0:(j?b:a).width/2)-(j?track.b:track.a).center[k]));
  }
  const positions=wave?null:route(tracks,{text:true});
  const sample=t=>{
    sample.objects=flow.map(f=>t<=0?f.a:f.b);
    if(t<=0)return from;
    if(t>=1)return to;
    const id='vfMotion'+(++serial);
    const positionsAt=positions?.(t);
    const items=plans.map((fn,i)=>{
      if(wave){
        const p=pairs[i][reverse?0:1];
        const phase=Math.min(1,Math.max(0,waveSize(reverse?1-t:t,...row,p.x/long.width)));
        return fn(reverse?1-phase:phase,id);
      }
      const item=fn(t,id);
      if(!item)return null;
      const [u,v]=tracks[i].shift;
      const center=fitInk(item,positionsAt[i],u.map((x,k)=>x+t*(v[k]-x)));
      sample.objects[i]=[center[0]-(a.width+t*(b.width-a.width))/2,center[1]];
      return item;
    }).filter(Boolean);
    return publish(left??right,a,b,items,t,id);
  };
  return sample;
}
function publish(layout,a,b,items,t,id='vfMotion'+(++serial)){
  const box={...layout.box,items};
  for(const k of ['width','height','depth'])box[k]=a[k]+(b[k]-a[k])*t;
  frames.set(id,{box,prepared:layout.prepared});
  if(frames.size>192)frames.delete(frames.keys().next().value);
  return '$'+id+'$';
}

// Compare the native layout, so different TeX spellings that produce the
// same ink can correspond. Use projected ink samples instead of source IDs.
// Use the same physical programs for live labels and prebuilt views.
export async function nativeInk(tex){
  const {box,prepared}=await layout('$$'+tex+'$$');
  const glyphRings=box.items.map(item=>{
    const rings=item.kind==='glyph'?contours(item,.0015):inkPaths(item);
    return rings.map(r=>r.map(([x,y])=>[Math.round((item.x+x)*10000),Math.round(-(item.y+y)*10000)]));
  });
  const paths=glyphRings.flat();
  if(!paths.length)throw Error('The label has no visible ink');
  return {glyphRings,shape:{glyphs:box.items.length,rings:paths},
    label:{box,provenance:prepared.provenance,vectors:engine.vectors}};
}

export async function labelAppearance(label){
  const {box}=await layout(label.text);
  const paths=box.items.flatMap(item=>inkPaths(item).map(ring=>
    ring.map(([x,y])=>[item.x+x,item.y+y])));
  return {box,paths:paths.length?paths:[[[0,0]]],fill:true,width:label.font_size,
    color:label.color??[1,1,1,1],kind:3};
}

// Inspect the same transient commands that the native mask pass receives.
export async function inspectLabel(text){
  if(!text)return {};
  const frame=frames.get(text.slice(1,-1))??await layout(text);
  const {width,height,depth,items}=frame.box;
  const result={width,height,depth,items:items.length,ink:0,counters:0,components:0,holeArea:0,perimeter:0};
  items.forEach((item,i)=>{
    const paths=[];
    if(item.motionCommands){
      for(const [op,x,y] of item.motionCommands){
        if(op==='M')paths.push([]);
        if(op!=='Z')paths.at(-1).push([x,y]);
      }
    }else paths.push(...inkPaths(item));
    const groups=components(paths);
    const stats={x:item.x,y:item.y,components:groups.length,counters:paths.length-groups.length,
      ink:0,holeArea:0,perimeter:0};
    for(const group of groups)group.paths.forEach((ring,j)=>{
      const [area,length]=measures(ring);
      stats.ink+=(j?-1:1)*Math.abs(area);
      if(j)stats.holeArea+=Math.abs(area);
      stats.perimeter+=length;
    });
    for(const key of ['components','counters','ink','holeArea','perimeter'])result[key]+=stats[key];
    result['item '+(i+1)]=stats;
  });
  return result;
}

// Sample the compiled VKF text_along field at each native glyph's centre.
export async function fieldInk(label){
  const source=await layout(label.text),box=source.box;
  const {along_j:along,alpha_tj:alpha}=label.text_field??{};
  if(!alpha)return {width:box.width,sample:()=>label.text};
  const runs=box.items.map((item,index)=>{
    const {center}=envelope(item);
    const x=center[0]/box.width;
    let j=0;
    while(j+1<along.length&&along[j+1]<x)j++;
    const k=Math.min(j+1,along.length-1);
    const u=j===k?0:Math.min(1,Math.max(0,(x-along[j])/(along[k]-along[j])));
    return (lo,hi,t,id)=>{
      const value=row=>row[j]+u*(row[k]-row[j]);
      const ink=value(alpha[lo])*(1-t)+value(alpha[hi])*t;
      if(ink<1e-6)return null;
      if(ink>1-1e-6)return item;
      const scale=Math.sqrt(ink);
      return roundedInk(item,inkPaths(item),scale,id+'-'+index,
        center[0]+scale*(item.x-center[0]),center[1]+scale*(item.y-center[1]));
    };
  });
  return {width:box.width,sample(t){
    const q=t*(alpha.length-1),lo=Math.floor(q),hi=Math.ceil(q);
    const id='vfMotion'+(++serial);
    const items=runs.map(fn=>fn(lo,hi,q-lo,id)).filter(Boolean);
    return items.length?publish(source,box,box,items,t,id):'';
  }};
}

// Match connected ink in reading order. Surplus pieces grow from a point
// on a neighbour's boundary. Reversing the same plan only merges pieces.
export async function planHeading(from,to){
  if(!from||!to||from===to)return planLabel(from,to,[],w=>[w/2,48,1.8]);
  const [a,b]=await Promise.all([layout(from),layout(to)]);
  function parts(box){
    return box.items.flatMap(item=>components(inkPaths(item)).map(({paths,box})=>({
      ...item,patch:paths,center:item.x+box[0]+box[2]/2
    }))).sort((p,q)=>p.center-q.center);
  }
  const left=parts(a.box),right=parts(b.box),reverse=left.length>right.length;
  const [small,large]=reverse?[right,left]:[left,right];
  if(!small.length)return planLabel(from,to,[],w=>[w/2,48,1.8]);
  const tracks=[];
  for(const [i,parent] of small.entries()){
    const start=Math.round(i*large.length/small.length);
    const end=Math.round((i+1)*large.length/small.length);
    const keep=Math.floor((start+end-1)/2);
    const draw=glyphPlan([parent,large[keep]],keep);
    tracks.push((u,id)=>draw(u,id));
    for(let j=start;j<end;j++){
      if(j===keep)continue;
      const child=large[j],dir=Math.sign(j-keep);
      const tip=parent.patch[0].reduce((p,q)=>dir*(q[0]-p[0])>0?q:p);
      const x=parent.x+tip[0],y=parent.y+tip[1];
      tracks.push((u,id)=>{
        const size=u;
        if(!size)return null;
        return roundedInk(child,child.patch,size,id+'-'+j,
          x+(child.x-x)*size,y+(child.y-y)*size);
      });
    }
  }
  return t=>{
    if(t<=0)return from;
    if(t>=1)return to;
    const id='vfMotion'+(++serial);
    const items=tracks.map(fn=>fn(reverse?1-t:t,id)).filter(Boolean);
    return publish(a,a.box,b.box,items,t,id);
  };
}

// Corner cutting is confined to growing ink. At full size the original
// outline, including counters and intentional sharp serifs, is exact.
function roundedInk(item,paths,size,motionId,x,y){
  const commands=[],cut=.25*(1-size);
  for(const ring of paths){
    let prev=ring.at(-1);
    for(const [i,p] of ring.entries()){
      for(const f of [cut,1-cut])commands.push([i||f!==cut?'L':'M',
        size*(prev[0]+f*(p[0]-prev[0])),size*(prev[1]+f*(p[1]-prev[1]))]);
      prev=p;
    }
    commands.push(['Z']);
  }
  return {...item,x,y,sx:1,sy:1,motionId,motionCommands:commands};
}
