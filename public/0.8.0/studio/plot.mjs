import {planarMotion} from './temperature.mjs';
import {contact} from './contact.mjs';
import {radialField} from './radial.mjs';
import {splitOutline,outlineBuffers} from './outline-split.mjs';
import {division,transportHalf,splitTiming,gridStride,expandGrid} from './division.mjs';
import {matchPixels} from './appearance.mjs';
export {smokeLayer} from './glyphs.mjs';
import {bounds,route} from './clearance.mjs';
import {planLabel,labelAppearance} from "./glyphs.mjs";
import {planPath,rigidXY,channels} from "./local.mjs";
import {ensureInlineRenderer,prepareInlineLabelRuntime} from './runtime-v2/inline-runner.mjs';
import {mountRetainedSceneResult} from './runtime-v2/inline-retained-scene-view.mjs';
export async function initialize(){
  await ensureInlineRenderer();
  await prepareInlineLabelRuntime();
}

const data=(arena,m)=>new Float32Array(arena.buffer,arena.byteOffset+m.vertices.byte_offset,m.vertices.length);
// One shared depth buffer for simultaneous solids. Separate renderers would
// complete the same view once per lobe and cannot depth-test across lobes.
const sharedDepth=meshes=>meshes.filter(m=>m.mode3d&&m.quad_indices).length>1;

export function unpack(packet){
  const {views,active_view,...base}=packet.metadata.scene;
  return views.map(view=>{
    const meshes=view.meshes.map(m=>{
      const points=data(packet.arena,m);
      if(points.some((v,i)=>i%10===2 && v!==0))return m;
      return {...m,mode3d:false,...(m.quad_indices?{no_lighting:true,receives_lighting:false}:{}),spatial_axes:['x','y'],...(m.axis_ticks?.x_min_explicit && m.axis_ticks?.y_min_explicit?{aspect:'equal'}:{})};
    });
    const displayMath=view.axis_visible===false && view.texts.length===1 && view.texts[0].text.startsWith("$$");
    const texts=view.texts.map(label=>({ha:"left",va:"bottom",
      anchor:displayMath?[.5,1]:[0,1],font_size:displayMath?52:label.text.includes("$$")?27:20,
      ...label}));
    return {...base,...view,unified_renderer:sharedDepth(meshes),background:view.background??base.background??[23/255,24/255,25/255,1],meshes,texts,view_title:view.title,toolbar:false,
      native_plot_text:true,coordinates_visible:false};
  });
}

const limits = ['x_min','x_max','y_min','y_max'];
function sameAxes(a,b){
  return a?.axis_ticks && b?.axis_ticks && a.aspect===b.aspect &&
    limits.every(k=>a.axis_ticks[k]===b.axis_ticks[k]);
}
export function mount(container,packet,scene,initialView){
  const applyView=s=>initialView&&!s.camera?{...s,meshes:s.meshes.map(m=>m.mode3d||!m.axis_ticks?m:
    {...m,axis_ticks:{...m.axis_ticks,...initialView}})}:s;
  const frame=(scene,arena)=>({...packet,metadata:{...packet.metadata,scene},arena});
  const dispose=mountRetainedSceneResult(container,[frame(applyView(scene),packet.arena)],{coordinates_visible:false});
  return {dispose,ready:dispose.presented,liveView(){
    const rec=VfDisplay.__test.frameViewRecord(dispose.frameIds[0]);
    const geom=rec.simple2DGeomSpec??rec.latestGeomSpec;
    const cfg=geom?.meshes?.find(m=>!m.mode3d&&m.axis_ticks?.__vf_live_mutated)?.axis_ticks;
    if(!cfg||geom.camera)return;
    return Object.fromEntries([...limits,'rotation_deg','__raw_rotation_deg'].filter(k=>k in cfg).map(k=>[k,cfg[k]]));
  },restoreInk(labels=true){
    // Native label swap chains can be discarded after presentation.
    const rec=VfDisplay.__test.frameViewRecord(dispose.frameIds[0]);
    if(labels)for(const layer of [rec.nativePlotTextLayer,rec.authoredPlotLayer,rec.plotHeadingLayer])
      layer?.captureCanvases(false,false);
    return rec.entries[0]?.renderer;
  },render(next,arena=packet.arena){
    return new Promise((afterPresented,onPresentationError)=>{
      VfDisplay.renderRetainedSceneArena(frame({...applyView(next),frame:dispose.frameIds[0]},arena),
        {afterPresented,onPresentationError});
    });
  }};
}

// Construct a common sampled domain for the demo's open curves, closed
// polygons and rectangular quad grids. Keep original packet buffers immutable.
function coordinates(arena,mesh,layout){
  const points=data(arena,mesh), count=layout.vertices.length/10;
  if(points.length===count*10)return points;
  if(layout.quad_indices&&mesh.quad_indices)return expandGrid(points,data(arena,layout));
  const expanded=new Float32Array(count*10);
  const last=points.length/10-1;
  // Each retained quad contains two consecutive samples of each row.
  const columns=layout.quad_indices?gridStride(data(arena,layout))/40:1;
  for(let i=0;i<count;i++){
    const u=layout.quad_indices ? (Math.floor(i/4/columns)+(i%4>=2?1:0))/Math.ceil(count/4/columns) : i/(count-1);
    const pos=u*last, left=Math.floor(pos), right=Math.min(last,left+1);
    for(let k=0;k<10;k++)expanded[10*i+k]=points[10*left+k]*(1-pos+left)+points[10*right+k]*(pos-left);
  }
  return expanded;
}

function closed(points){
  return points.length>=40 && [0,1,2].every(k=>Math.abs(points[k]-points[points.length-10+k])<1e-6);
}
function polygon(points){
  return Array.from({length:points.length/10-1},(_,i)=>Array.from(points.subarray(10*i,10*i+10)));
}

function meshBox(arena,mesh,dimensions,width,height){
  const vertices=data(arena,mesh),cfg=mesh.axis_ticks;
  const unit=Math.max((cfg?.x_max-cfg?.x_min)/width||0,(cfg?.y_max-cfg?.y_min)/height||0);
  const corners=[];
  for(let i=0;i<vertices.length;i+=10)corners.push(Array.from(vertices.subarray(i,i+dimensions)));
  return bounds(corners,Math.max(1e-7,unit*(1+(mesh.edge_width??1)/2)));
}
function delta(track,position,t,k){
  const x=track.a.center[k],y=track.b.center[k];
  return position.center[k]-(x+(y-x)*t);
}

// Lay out both complete Views before sampling. The scratch arena is used
// only for presentation. Authored world coordinates stay in the packet.
export async function viewPlan(packet,a,b,container){
  const canvases=[...container.querySelectorAll('.vf-frame canvas')];
  const canvas=canvases.sort((p,q)=>q.clientWidth*q.clientHeight-p.clientWidth*p.clientHeight)[0];
  const w=canvas?.clientWidth||container.clientWidth,h=canvas?.clientHeight||container.clientHeight;
  function capture(scene){
    const {snapshot,axes}=VfDisplay.captureMorphView({...packet,arena:packet.arena.slice(),
      metadata:{...packet.metadata,scene}},w,h);
    return {snapshot,axes:new Map(scene.meshes.map((m,i)=>[m,axes[i]??m.axis_ticks]))};
  }
  const left=capture(a),right=capture(b);
  const spatial=!!(left.snapshot.camera||right.snapshot.camera);
  const flatStart=!left.snapshot.camera,flatEnd=!right.snapshot.camera;
  for(const endpoint of [left,right]){
    const s=endpoint.snapshot;
    if(!spatial||s.camera)continue;
    const cfg=endpoint.axes.values().next().value;
    if(!cfg)continue;
    const {x_min:l,x_max:r,y_min:d,y_max:u}=cfg;
    const target=[(l+r)/2,(d+u)/2,0];
    const pos=[target[0],target[1],2*Math.hypot(r-l,u-d)];
    s.camera={pos,position:pos,target,up:[0,1,0],projection:'orthographic',
      ortho_scale:(u-d)/2,ortho_x_factor:(r-l)*h/((u-d)*w),fov:42};
    s.steps=[...(cfg.motionSteps||[1,1]),(left.snapshot.steps??right.snapshot.steps)?.[2]??1];
  }
  // Pair the tick at each signed multiple of the endpoint steps. Move its
  // native ink with the guide instead of typesetting a new decimal per frame.
  const steps=endpoint=>endpoint.snapshot.steps??endpoint.axes.values().next().value?.motionSteps;
  const from=steps(left),to=steps(right);
  const plans=new Map();
  const requests=a.axis_visible===false&&b.axis_visible===false?[]:(from??[]).map((step,i)=>{
    const end=to?.[i];
    if(!step||!end||step===end)return null;
    const entries=[];
    const count=Math.ceil(Math.hypot(w,h)/120)+1;
    for(let k=-count;k<=count;k++){
      if(!k)continue;
      const label=value=>'$'+Number((k*value).toPrecision(10))+'$';
      const x=label(step),y=label(end),key=x+'>'+y;
      if(!plans.has(key))plans.set(key,[x,y]);
      entries.push([k,key]);
    }
    return entries;
  });
  // Bound WASM worker and WebGPU pressure when every axis changes.
  const queue=[...plans];
  async function prepareTicks(){
    while(queue.length){
      const [key,[x,y]]=queue.pop();
      plans.set(key,await planLabel(x,y,[],()=>[0,0,1]));
    }
  }
  await Promise.all([prepareTicks(),prepareTicks()]);
  const ticks=requests.map(row=>row?.map(([k,key])=>[k,plans.get(key)]));
  function tickLabels(t){
    const cache=new Map();
    return ticks.map(row=>row&&Object.fromEntries(row.map(([k,plan])=>{
      if(!cache.has(plan))cache.set(plan,plan(t));
      return [k,cache.get(plan)];
    })));
  }
  return {left,right,spatial,w,h,sample(t){
    const labels=tickLabels(t);
    if(!spatial)return {labels};
    const {camera}=VfDisplay.interpolateMorphView(left.snapshot,right.snapshot,t,a);
    return {camera,labels,depth:flatStart?t:flatEnd?1-t:undefined,steps:channels(left.snapshot.steps,right.snapshot.steps,t)};
  }};
}

export async function prepare(packet,a,b,container,studio){
  const events=[];
  function shape(m){
    const pts=data(packet.arena,m);
    const indices=new Uint32Array(packet.arena.buffer,packet.arena.byteOffset+m.indices.byte_offset,m.indices.length);
    const stride=m.topology==='triangle-list'?3:m.topology==='line-list'?2:1,paths=[];
    for(let i=0;i<indices.length;i+=stride){
      const path=[];
      for(let j=i;j<Math.min(i+stride,indices.length);j++){
        const k=10*indices[j];
        path.push([pts[k],pts[k+1],pts[k+2]]);
      }
      paths.push(path);
    }
    return {paths,fill:stride===3,kind:stride,width:m.edge_width??1,
      color:m.color??Array.from(pts.subarray(6,10))};
  }
  // A unique paint and primitive family identify the same plotted
  // series across views, independently of mesh IDs and submission order.
  function series(){
    if(!a.mixed||!b.mixed)return;
    const key=m=>[m.topology,m.vertices.length===20,...data(packet.arena,m).subarray(6,10)].join('/');
    const destinations=new Map(b.meshes.map(m=>[key(m),m]));
    if(destinations.size!==b.meshes.length||a.meshes.length!==b.meshes.length)return;
    const pairs=a.meshes.map(p=>[p,destinations.get(key(p))]);
    if(pairs.every(([,q])=>q)&&new Set(pairs.map(([,q])=>q)).size===pairs.length)return pairs;
  }
  const [view,heading,pairs,ink]=await Promise.all([
    viewPlan(packet,a,b,container),
    planLabel(a.view_title,b.view_title,events,w=>[w/2,48,1.8],null,container),
    series()??matchPixels(a.meshes,b.meshes,shape,true),
    Promise.all([...a.texts,...b.texts].map(async label=>[label,await labelAppearance(label)])).then(entries=>new Map(entries))
  ]);
  // Mirror-symmetric halves can tie in mask space. Resolve the seam
  // geometrically so a left half never travels through its right neighbor.
  const cuts=new Map();
  if(pairs.length===2 && pairs.flat().every(m=>m?.quad_indices)){
    for(const order of [pairs,pairs.map(([p],i)=>[p,pairs[1-i][1]])]){
      const plans=order.map(([p,q])=>division(data(packet.arena,p),data(packet.arena,q),p.mode3d,studio&&!p.mode3d?splitTiming:false));
      if(plans.every(Boolean)){
        if(studio && order.every(([p])=>!p.mode3d)){
          const paths=await studio.materialPaths(packet.arena,order,transportHalf);
          if(paths)plans.splice(0,2,...paths);
        }
        pairs.splice(0,2,...order);
        pairs.forEach(([p],i)=>cuts.set(p,plans[i]));
        break;
      }
    }
  }
  const width=Math.max(1,container.clientWidth-64),height=Math.max(1,container.clientHeight-120);
  const dimensions=pairs.some(pair=>pair.some(m=>m?.mode3d))?3:2;
  // Work in the displayed plane. Changes of axis units must not change
  // which pieces of the silhouette correspond.
  function project(p,axes,inverse=false){
    for(const [k,axis,size] of [[0,'x',view.w],[1,'y',view.h]]){
      const lo=axes[axis+'_min'],span=axes[axis+'_max']-lo;
      p[k]=inverse?lo+span*p[k]/size:size*(p[k]-lo)/span;
    }
    return p;
  }
  const merging=a.meshes.length===2;
  function branchPlan(){
    if(view.spatial||pairs.length!==2||a.meshes.length+b.meshes.length!==3)return;
    const rings=[];
    for(const [side,endpoint] of [view.left,view.right].entries()){
      const list=[];
      for(const pair of pairs){
        const m=pair[side],axes=endpoint.axes.get(m);
        if(!axes||m.topology!=='line-list')return;
        const points=data(packet.arena,m);
        if(!closed(points))return;
        list.push(polygon(points).map(p=>project(p,axes)));
      }
      rings.push(list);
    }
    const [whole,parts]=merging?rings.reverse():rings;
    return splitOutline(whole[0],parts);
  }
  // The compiler closes _U with an index to the first sample, never a
  // duplicate endpoint. Rasterize the independent segments once per plan.
  const loop=m=>m?.topology==='line-list'&&m.indices.length===m.vertices.length/5;
  const masks=studio&&!view.spatial&&pairs.every(pair=>pair.every(loop))?
    pairs.map(([p,q])=>radialField(shape(p).paths,shape(q).paths)):null;
  const branching=masks&&pairs.length===2&&a.meshes.length+b.meshes.length===3;
  const partition=branching&&contact(shape((merging?b:a).meshes[0]).paths,
    pairs.map(pair=>shape(pair[merging?0:1]).paths));
  const pixelMode=branching?!!partition:masks?.every(Boolean);
  const branch=pixelMode?null:branchPlan();
  const {arena,layouts}=branch?outlineBuffers(packet,branch.counts):{arena:packet.arena.slice()};
  const meshTracks=pairs.map(([start,end])=>({
    a:meshBox(packet.arena,start??end,dimensions,width,height),
    b:meshBox(packet.arena,end??start,dimensions,width,height)
  }));
  const moveMeshes=branch||partition?null:route(meshTracks);
  const labels=[];
  const rows=list=>list.slice().sort((x,y)=>y.y-x.y);
  const aRows=rows(a.texts),bRows=rows(b.texts);
  const anchored=aRows.length===bRows.length&&aRows.every((p,i)=>p.x===bRows[i].x&&p.y===bRows[i].y);
  const textPairs=anchored?aRows.map((p,i)=>[p,bRows[i]]):await matchPixels(a.texts,b.texts,label=>ink.get(label),true);
  function labelBox(label,view){
    const axes=view.meshes.find(m=>m.layer_id===label.layer_id)?.axis_ticks;
    const units=label.pixel||!axes?[1,1]:[(axes.x_max-axes.x_min)/width,(axes.y_max-axes.y_min)/height];
    const box=ink.get(label).box;
    const half=[box.width,box.height+box.depth].map((v,k)=>(v*label.font_size/20+1)*units[k]);
    const [hx,hy]=label.anchor;
    return {center:[label.x+half[0]*(1-2*hx),label.y+half[1]*(2*hy-1)*(label.pixel?-1:1)],half};
  }
  const textTracks=textPairs.map(([left,right])=>({
    a:labelBox(left??right,left?a:b),b:labelBox(right??left,right?b:a)
  }));
  const glyphRuns=[heading];
  const moveText=route(textTracks,{text:true});
  for(const [left,right] of textPairs){
    const start=left??right,end=right??left;
    const axes=(left?a:b).meshes.find(m=>m.layer_id===start.layer_id)?.axis_ticks;
    const line=labels.length;
    const label=await planLabel(left?.text,right?.text,events,(w,h)=>{
      if(start.pixel)return [start.x,start.y,start.font_size/10];
      if(!axes)return [w/2,h/2,start.font_size/10];
      return [32+(w-64)*(start.x-axes.x_min)/(axes.x_max-axes.x_min),
        55+(h-85)*(axes.y_max-start.y)/(axes.y_max-axes.y_min),start.font_size/10];
    },anchored&&!studio?[line,textPairs.length]:undefined,container);
    glyphRuns.push(label);
    // Resolve the original plot controller only after visual assignment.
    // The output ID routes screen projection and has no matching cost.
    const slot=pairs.findIndex(pair=>pair[left?0:1]?.layer_id===start.layer_id);
    const pair=pairs[slot];
    const source=view.left.axes.get(pair?.[0]),target=view.right.axes.get(pair?.[1]);
    labels.push((t,mix,meshes)=>{
      const mesh=meshes[slot];
      const item={...channels(start,end,t),layer_id:mesh?.layer_id,text:label(t),
        z:mix(start.z??0,end.z??0),font_size:mix(start.font_size,end.font_size)};
      for(const axis of ['x','y']){
        item[axis]=mix(start[axis],end[axis]);
        if(view.spatial||sameAxes(pair?.[0],pair?.[1])||start.pixel||end.pixel||!source||!target||!mesh?.axis_ticks)continue;
        const lo=axis+'_min',hi=axis+'_max',bounds=mesh.axis_ticks;
        const u=(start[axis]-source[lo])/(source[hi]-source[lo]);
        const v=(end[axis]-target[lo])/(target[hi]-target[lo]);
        item[axis]=bounds[lo]+mix(u,v)*(bounds[hi]-bounds[lo]);
      }
      return item;
    });
  }
  const axes={};
  for(const key of ['x_label','y_label','z_label']){
    const x=a.meshes[0]?.axis_ticks?.[key],y=b.meshes[0]?.axis_ticks?.[key];
    if(x!==y)axes[key]=await planLabel(x??'',y??'',events,
      (w,h)=>key==='x_label'?[w-42,h/2,1.6]:[64,48,1.6],null,container);
  }
  const used=new Set(),strokes=[],targets=[],temperatures=[];
  const layers=pairs.map(([start,end],slot)=>{
    if(!start||!end){
      const shape=start??end,points=data(packet.arena,shape),output=data(arena,shape);
      const center=[0,0,0];
      for(let j=0;j<points.length;j+=10)for(let k=0;k<3;k++)center[k]+=points[j+k]*10/points.length;
      const axes=shape.axis_ticks;
      events.push({out:!!start,point:(w,h)=>axes?
        [w*(center[0]-axes.x_min)/(axes.x_max-axes.x_min),h*(axes.y_max-center[1])/(axes.y_max-axes.y_min)]:
        [w/2,h/2]});
      return t=>{
        const size=start?1-t:t;
        for(let j=0;j<points.length;j+=10)for(let k=0;k<3;k++)
          output[j+k]=center[k]+size*(points[j+k]-center[k]);
        return shape;
      };
    }
    // A dense stroke may have more samples than a filled patch. Retain the
    // triangles so the interior can grow continuously from the stroke.
    const choices=[start,end].sort((p,q)=>Number(!!q.quad_indices)-Number(!!p.quad_indices)||
      q.vertices.length-p.vertices.length);
    const layout=branch?{...(merging?start:end),...layouts[slot]}:choices.find(m=>!used.has(m.vertices.byte_offset));
    if(!layout)throw Error('No independent vertex buffer for this layer');
    used.add(layout.vertices.byte_offset);
    const left=data(packet.arena,start),right=data(packet.arena,end);
    const output=data(arena,layout);
    const mode3d=view.spatial;
    // For fixed domains keep authored limits, letting the active frame
    // resolve aspect once at its actual size, including after a resize.
    const fixed=!mode3d&&sameAxes(start,end);
    const first=fixed?start.axis_ticks:view.left.axes.get(start);
    const last=fixed?end.axis_ticks:view.right.axes.get(end);
    const split=cuts.get(start);
    if(pixelMode)return (t,mix,titles)=>({...layout,axis_ticks:{...channels(first,last,t),...titles}});
    const local=a.mixed&&b.mixed&&!mode3d&&!branch&&start.topology===end.topology
      ?planarMotion(left,right):null;
    if(local)temperatures.push(local.kelvin);
    const pose=local?(local.sample?local:null):!branch&&rigidXY(left,right);
    const path=!branch && !pose && !mode3d && start.topology==='line-list' && end.topology==='line-list' &&
      closed(left)&&closed(right)&&output.length===Math.max(left.length,right.length)
      ?studio?.symmetricEdge(polygon(left),polygon(right))??planPath(polygon(left),polygon(right),Math.min(left.length,right.length)<=650):null;
    targets[slot]=path?.target;
    const x=!branch&&coordinates(packet.arena,start,layout),y=!branch&&coordinates(packet.arena,end,layout);
    // Keep the full stroke while its zero-width sheet opens. Pull its samples
    // onto the first column of the moving sheet as the stroke narrows.
    const curve=start===layout?end:start;
    let opening;
    if(layout.quad_indices && curve.curve_path==='open-continuous' && curve.vertices.length>10 && !used.has(curve.vertices.byte_offset)){
      used.add(curve.vertices.byte_offset);
      const points=data(packet.arena,curve),stroke=data(arena,curve);
      const grid=data(packet.arena,layout);
      const stride=gridStride(grid);
      const rows=grid.length/stride;
      const edge=i=>i===rows?grid.length-stride+20:i*stride;
      // Resolve the fine stroke onto the grid before separating the sheet's
      // two sides. Otherwise the coarser chords show through the closing line.
      const join=.08;
      opening=t=>{
        const u=curve===start?t:1-t;
        const s=Math.min(1,u/join);
        return {travel:s*s*(3-2*s),width:Math.max(0,(u-join)/(1-join))};
      };
      strokes.push((t,meshes)=>{
        const {travel,width}=opening(t);
        const weight=Math.min(1,width*6);
        if(weight>=1)return;
        for(let i=0;i<points.length;i+=10){
          const u=i/(points.length-10)*rows,j=Math.floor(u);
          const lo=edge(j),hi=edge(Math.min(rows,j+1));
          for(let k=0;k<10;k++){
            const v=output[lo+k]+(u-j)*(output[hi+k]-output[lo+k]);
            stroke[i+k]=points[i+k]+travel*(v-points[i+k]);
          }
        }
        const owner=meshes[slot];
        meshes.push({...curve,mode3d,spatial_axes:owner.spatial_axes,axis_ticks:mode3d?undefined:owner.axis_ticks,
          edge_width:(curve.edge_width??1)*(1-weight),pickable:false,plot_topology_overlay:true});
      });
    }
    return (t,mix,titles,arc)=>{
      if(path){
        const points=path(t);
        points.forEach((v,j)=>output.set(v,10*j));
        output.set(points[0],output.length-10);
      }else if(!arc){
        const width=opening?.(t).width;
        const fraction=opening?(curve===start?width:1-width):t;
        for(let j=0;j<output.length;j++)output[j]=x[j]+fraction*(y[j]-x[j]);
      }
      if(pose)pose.sample(t,output);
      const axis_ticks={...channels(first,last,t),...titles};
      if(!mode3d && !fixed && first && last){
        // Interpolate the two projected origins and scales. This also
        // interpolates a changed aspect ratio without a switch at t=1.
        for(const axis of ['x','y']){
          const lo=axis+'_min',hi=axis+'_max';
          const u=first[hi]-first[lo],v=last[hi]-last[lo];
          const span=1/mix(1/u,1/v);
          axis_ticks[lo]=span*mix(first[lo]/u,last[lo]/v);
          axis_ticks[hi]=axis_ticks[lo]+span;
          if(!arc&&!pose&&!path&&!opening){
            for(let k=axis==='x'?0:1;k<output.length;k+=10)
              output[k]=axis_ticks[lo]+span*mix((x[k]-first[lo])/u,(y[k]-last[lo])/v);
          }
        }
      }
      if(arc)arc.forEach((v,j)=>output.set(project(v,axis_ticks,true),10*j));
      if(split)split(t,output);
      const mesh={...layout,...channels(start,end,t),vertices:layout.vertices,indices:layout.indices,axis_ticks,mode3d,spatial_axes:mode3d?['x','y','z']:['x','y']};
      const unlit=m=>!m.mode3d||m.no_lighting===true||m.receives_lighting===false;
      if(unlit(start)!==unlit(end)){
        mesh.no_lighting=false;
        mesh.receives_lighting=true;
        mesh.motionUnlit=mix(+unlit(start),+unlit(end));
      }
      if(!mode3d&&!fixed)delete mesh.aspect;
      // Topology and storage always describe the actual submitted buffer.
      for(const key of ['topology','quad_indices','curve_path','render_mode','id','layer_id']){
        if(key in layout)mesh[key]=layout[key];else delete mesh[key];
      }
      if(start.edge_width&&end.edge_width)mesh.edge_width=mix(start.edge_width,end.edge_width);
      return mesh;
    };
  });
  const guidesA=a.axis_visible!==false,guidesB=b.axis_visible!==false;
  const sample=t=>{
    const mix=(x,y)=>(1-t)*x+t*y;
    const titles=Object.fromEntries(Object.entries(axes).map(([k,fn])=>[k,fn(t)]));
    const arcs=branch?.(merging?1-t:t);
    const meshes=layers.map((layer,i)=>layer(t,mix,titles,arcs?.[i]));
    const guideFraction=guidesA===guidesB?undefined:mix(+guidesA,+guidesB);
    if(guideFraction!=null)for(const mesh of meshes){
      mesh.axis_visible=true;
      mesh.axis_ticks.guideFraction=guideFraction;
    }
    const positions=moveMeshes?.(t);
    const fields=pixelMode?(partition?partition(merging?1-t:t):masks.map(fn=>fn(t))).map((f,i)=>{
      const [p,q]=pairs[i];
      if(positions){
        f.x+=delta(meshTracks[i],positions[i],t,0);
        f.y+=delta(meshTracks[i],positions[i],t,1);
      }
      const c=data(packet.arena,p),d=data(packet.arena,q);
      return {...f,axes:meshes[i].axis_ticks,width:mix(p.edge_width,q.edge_width),
        color:[6,7,8,9].map(k=>mix(c[k],d[k]))};
    }):null;
    if(positions&&!fields)meshes.forEach((mesh,i)=>{
      const vertices=data(arena,mesh);
      for(let k=0;k<dimensions;k++){
        const d=delta(meshTracks[i],positions[i],t,k);
        if(d)for(let j=k;j<vertices.length;j+=10)vertices[j]+=d;
      }
    });
    for(const stroke of strokes)stroke(t,meshes);
    const textPositions=moveText(t);
    const texts=labels.map((label,i)=>{
      const item=label(t,mix,meshes);
      item.x+=delta(textTracks[i],textPositions[i],t,0);
      item.y+=delta(textTracks[i],textPositions[i],t,1);
      return item;
    });
    const {camera,steps,depth,labels:tickInk}=view.sample(t);
    if(!camera)for(const mesh of meshes)if(mesh.axis_ticks)mesh.axis_ticks.motionLabels=tickInk;
    const scene={...a,view_title:heading(t),meshes,texts,unified_renderer:sharedDepth(meshes),axis_visible:guidesA||guidesB,motionView:{steps,depth,guideFraction,labels:tickInk}};
    if(camera)scene.camera=camera;
    for(const key of ['background','lights','coordinates','axis_range_links']){
      if(a[key]||b[key])scene[key]=channels(a[key],b[key],t);
    }
    const objects=glyphRuns.flatMap(run=>run.objects??[]);
    return {scene,arena,objects,fields,outlineSplit:!!branch,division:cuts.size>0,targets:targets.map(fn=>fn?.(t))};
  };
  return Object.assign(sample,{events,temperatures});
}
