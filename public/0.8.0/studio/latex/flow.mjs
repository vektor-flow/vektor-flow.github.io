import {initialize,mount,unpack,viewPlan} from '../plot.mjs?v=views2';
import {lesson} from './lesson.mjs';
import {plume} from './mist.mjs';
import {fieldInk,planHeading} from '../glyphs.mjs';

export async function preset(){
  const response=await fetch(new URL('flow.bin?v=4',import.meta.url));
  if(!response.ok)throw Error('Could not load the compiled VKF sequence');
  const stream=response.body.pipeThrough(new DecompressionStream('gzip'));
  const {metadata,arena,source}=await new Response(stream).json();
  return {source,packet:{metadata,schema:metadata.schema,version:metadata.version,
    arena:Uint8Array.from(atob(arena),x=>x.charCodeAt(0))}};
}

// Use the compiler's indexed vertices directly. The same sampler covers
// points, closed edges and uv faces without remeshing the perimeter.
export function sampleLayer(mesh,arena,t){
  const {_layer_time:clock,alpha,...layer}=mesh;
  if(!clock)return layer;
  const {coordinates,channels}=clock;
  const time=coordinates[0]+t*(coordinates.at(-1)-coordinates[0]);
  let hi=1;
  while(hi<coordinates.length-1&&coordinates[hi]<time)hi++;
  const lo=hi-1,f=(time-coordinates[lo])/(coordinates[hi]-coordinates[lo]);
  const v=new Float32Array(arena.buffer,arena.byteOffset+mesh.vertices.byte_offset,
    mesh.vertices.length);
  for(const {name,value} of channels){
    const k=['x','y','z'].indexOf(name);
    if(k<0||value[lo].length*10!==v.length)throw Error('Unexpected VKF channel '+name);
    for(let i=0;i<value[lo].length;i++)
      v[10*i+k]=value[lo][i]*(1-f)+value[hi][i]*f;
  }
  if(Array.isArray(alpha)){
    layer.transparent=true;
    if(!Array.isArray(alpha[lo])){
      layer.alpha=alpha[lo]*(1-f)+alpha[hi]*f;
      // Preserve the single closed stroke. Per-vertex paint strokes each
      // index pair separately and leaves butt-cap gaps at corners.
      if(mesh.curve_path){
        layer.color=[...mesh.color.slice(0,3),layer.alpha];
        layer.use_vertex_color=false;
        return layer;
      }
      for(let j=9;j<v.length;j+=10)v[j]=layer.alpha;
      if(layer.alpha<=0)layer.visible=false;
      return layer;
    }
    layer.use_vertex_color=true;
    layer.depth_write=false;
    for(let i=0;i<v.length/10;i++)
      v[10*i+9]=(alpha[lo][i]??alpha[lo])*(1-f)+(alpha[hi][i]??alpha[hi])*f;
  }
  return layer;
}

// The compiler stores four vertices per UV cell. Keep those indices, and
// sample the planar trace at each column before opening its depth.
function transition(packet,arena,a,b){
  const read=(m,bytes=packet.arena)=>new Float32Array(bytes.buffer,
    bytes.byteOffset+m.vertices.byte_offset,m.vertices.length);
  const target=b.meshes[0],end=read(target);
  const layers=a.meshes.map(m=>{
    const start=read(m),opening=!m.quad_indices&&target.quad_indices;
    const inflate=!a.camera&&b.camera&&m.quad_indices;
    const mesh=opening||inflate?target:m,out=read(mesh,arena);
    let from=start,to=end;
    if(opening){
      from=end.slice();
      for(let j=0;j<end.length;j+=10){
        const p=(end[j]-start[0])/(start.at(-10)-start[0])*(start.length/10-1);
        const k=Math.max(0,Math.min(start.length/10-2,Math.floor(p)));
        from[j+1]=start[k*10+1]+(p-k)*(start[k*10+11]-start[k*10+1]);
        from[j+2]=0;
      }
    }else if(inflate){
      // The front and back of the shell share a silhouette at zero depth.
      from=end.slice();
      for(let j=2;j<from.length;j+=10)from[j]=0;
    }else if(start.length!==end.length){
      // A single disc hands off to two touching half discs.
      const radius=meshes=>Math.max(...meshes.map(layer=>{
        const v=read(layer);
        let r=0;
        for(let j=0;j<v.length;j+=10)r=Math.max(r,Math.hypot(v[j],v[j+1]));
        return r;
      }));
      const scale=radius(b.meshes)/radius(a.meshes);
      to=start.slice();
      for(let j=0;j<to.length;j+=10){to[j]*=scale;to[j+1]*=scale}
    }
    return t=>{
      for(let j=0;j<out.length;j++)out[j]=from[j]+t*(to[j]-from[j]);
      const layer={...mesh};
      if(mesh.color&&target.color)layer.color=mesh.color.map((v,j)=>v+t*(target.color[j]-v));
      if(mesh.edge_width)layer.edge_width=mesh.edge_width+t*(target.edge_width-mesh.edge_width);
      if(a.camera||b.camera){
        layer.mode3d=true;
        layer.spatial_axes=['x','y','z'];
        layer.no_lighting=false;
        layer.motionUnlit=a.camera?(b.camera?0:t):1-t;
      }
      if(!b.axis_visible)layer.axis_ticks={...mesh.axis_ticks,guideFraction:1-t};
      return layer;
    };
  });
  return t=>{
    const meshes=layers.map(layer=>layer(t));
    const trace=a.meshes[0];
    if(!trace.quad_indices&&target.quad_indices&&t<.25){
      meshes.push({...trace,mode3d:true,spatial_axes:['x','y','z'],
        edge_width:trace.edge_width*(1-4*t),plot_topology_overlay:true});
    }
    return meshes;
  };
}

// Both VKF clocks sample the same phase, independently of the view blend.
function signals(views,packet,arena,i,u,phase){
  const read=(m,bytes=arena)=>new Float32Array(bytes.buffer,
    bytes.byteOffset+m.vertices.byte_offset,m.vertices.length);
  const a=views[i],b=views[i+1];
  const clock=phase-Math.floor(phase);
  const layers=a.meshes.map(m=>sampleLayer(m,arena,clock));
  const next=b.meshes.map(m=>sampleLayer(m,arena,clock));
  if(i===2)return layers;
  if(i===0){
    // Slide both origins and the two traces in the same world coordinates.
    for(const m of layers.slice(0,4)){
      const v=read(m),src=read(m,packet.arena);
      const center=(src[1]+src[11])/2;
      for(const j of [1,11])v[j]=src[j]-center*u;
      m.color=[...m.color.slice(0,3),1-u];
      m.transparent=true;
      m.alpha=1-u;
      v[9]=v[19]=1-u;
    }
  }
  const waves=layers.slice(-2);
  for(const [k,m] of waves.entries()){
    const v=read(m),to=read(next[k]);
    for(let j=1;j<v.length;j+=10)v[j]+=u*(to[j]-v[j]);
    m.color=m.color.map((c,j)=>c+u*(next[k].color[j]-c));
    m.edge_width+=u*(next[k].edge_width-m.edge_width);
  }
  if(i===1){
    // Split the sum from the fundamental by adding the second signal.
    const sum=next[2],v=read(sum),from=read(waves[0]);
    for(let j=1;j<v.length;j+=10)v[j]=from[j]+u*(v[j]-from[j]);
    sum.edge_width*=u;
    sum.transparent=true;
    sum.alpha=u;
    sum.color=[...sum.color.slice(0,3),u];
    if(u>0)layers.push(sum);
  }else if(u>0){
    for(const m of layers){
      m.axis_visible=true;
      m.axis_ticks={...next[0].axis_ticks,guideFraction:u};
    }
  }
  return layers;
}

export async function open(plot){
  const [{packet}]=await Promise.all([preset(),initialize()]);
  const views=unpack(packet),arena=packet.arena.slice(),headings=[];
  const {duration}=packet.metadata.scene;
  if(views.length<2)throw Error('Push two or more VKF views');
  const rows=await Promise.all(views.map(v=>Promise.all(v.texts.map(fieldInk))));

  let field;
  function sample(i,t,view_title){
    field=null;
    const view=views[i];
    const meshes=view.meshes.map(m=>{
      const layer=sampleLayer(m,arena,t);
      if(view.texts[0]?.text_field?.alpha_tj?.length&&m.topology==='point-list'&&Array.isArray(m.alpha?.[0])){
        const vertices=new Float32Array(arena.buffer,arena.byteOffset+m.vertices.byte_offset,
          m.vertices.length);
        const coverage=view.texts[0].text_field.alpha_tj;
        field={mesh:m,vertices,phase:coverage[0][0]>coverage.at(-1)[0]?t:1-t};
        return null;
      }
      if(view.texts.some(row=>row.layer_id===m.layer_id)){
        layer.use_vertex_color=true;
        const data=new Float32Array(arena.buffer,arena.byteOffset+m.vertices.byte_offset,
          m.vertices.length);
        for(let j=9;j<data.length;j+=10)data[j]=0;
        delete layer.theme_default_cmap;
      }
      return layer;
    }).filter(Boolean);
    const texts=view.texts.map(({text_field,...row},j)=>{
      const run=rows[i][j];
      const canvas=plot.querySelector('.vf-geom-canvas')??plot;
      const width=Math.min(canvas.clientWidth,canvas.clientHeight);
      const axes=meshes.find(m=>m.layer_id===row.layer_id)?.axis_ticks;
      // The writing front spans 5.2 world units. Native boxes use 10 units per em.
      const scale=axes?width/(axes.x_max-axes.x_min):1;
      return {...row,anchor:[.5,.5],font_size:52*scale/run.width,text:run.sample(t)};
    }).filter(row=>row.text);
    return {...view,meshes,texts,view_title,background:[9/255,15/255,22/255,1]};
  }
  // A renderer can clear its canvases while replacing a pipeline or laying
  // out new glyphs. Only exchange the two native frames after presentation.
  const explain=lesson(document.getElementById('lesson'));
  explain(0,0);
  const slots=[];
  async function createSlot(){
    const host=document.createElement('div');
    host.className='stage';
    host.inert=true;
    plot.append(host);
    const player=mount(host,{...packet,arena},sample(0,0,views[0].view_title));
    await player.ready;
    slots.push({host,player,smoke:plume(host)});
  }
  await createSlot();
  let front=0;
  slots[front].host.inert=false;
  await createSlot();
  // Animated VKF layers already carry their own path to the next view.
  const staticGeometry=views.map(v=>!v.texts.length&&!v.meshes.some(m=>m._layer_time));
  const plans=[];
  const resize=new ResizeObserver(()=>{plans.length=0});
  resize.observe(plot);
  let rendering,pending,closed=false;
  function draw(i,t,phase=0){
    pending={i,t,phase};
    return rendering??=present().finally(()=>{rendering=null});
  }
  async function present(){
    while(pending&&!closed){
      let {i,t,phase}=pending;pending=null;
      if(t===1){i++;t=0}
      const u=t<.5?2*t*t:1-2*(1-t)**2;
      let title=views[i].view_title;
      if(t){
        const morph=await (headings[i]??=planHeading(title,views[i+1].view_title));
        if(closed||pending)continue;
        title=morph(u);
      }
      const scene=sample(i,u,title);
      if(i<3){
        scene.meshes=signals(views,packet,arena,i,u,phase);
        if(i===0&&t)scene.axis_visible=true;
      }
      if(staticGeometry[i]&&(t||scene.camera)){
        const a=views[i],b=views[i+1];
        const plan=await (plans[i]??=viewPlan(packet,a,b,plot).then(view=>({
          view,layers:transition(packet,arena,a,b)
        })));
        if(closed||pending)continue;
        const {camera,steps,depth,labels}=plan.view.sample(u);
        if(camera)scene.camera=camera;
        scene.motionView={steps,depth,labels};
        if(t)scene.meshes=plan.layers(u);
        if(camera){
          // Carry the actual visible planar limits into the volume grid.
          const left=plan.view.left.axes.get(a.meshes[0]);
          const right=plan.view.right.axes.get(b.meshes[0]);
          const ticks={...scene.meshes[0].axis_ticks};
          for(const k of ['x_min','x_max','y_min','y_max','z_min','z_max']){
            const x=k[0]==='z'&&!a.camera?0:left[k];
            const y=k[0]==='z'&&!b.camera?0:right[k];
            ticks[k]=x+u*(y-x);
          }
          for(const layer of scene.meshes)layer.axis_ticks=ticks;
        }
      }
      // Endpoints always use the immutable compiled geometry, even after
      // scrubbing backwards through a layer that shares its buffer.
      const buffer=!t&&staticGeometry[i]?packet.arena:arena;
      const {host,player,smoke}=slots[1-front];
      try{await player.render(scene,buffer)}
      catch(error){
        if(closed||error.message!=='Frame presentation was superseded')throw error;
        if(pending)continue;
        await player.render(scene,buffer);
      }
      smoke.paint(field);
      if(t)host.querySelector('.vf-plot-title')?.setAttribute('aria-label',
        views[i].view_title+' → '+views[i+1].view_title);
      host.classList.toggle('ink',views[i].texts.length>0);
      explain(i,u);
      slots[front].host.inert=true;
      host.inert=false;
      front=1-front;
      if(plot.dataset.time!==String(i+t))plot.dataset.time=String(i+t);
    }
  }
  return {views,duration,draw,flow:true,dispose(){closed=true;resize.disconnect();for(const s of slots){s.smoke.dispose();s.player.dispose();s.host.remove()}}};
}
