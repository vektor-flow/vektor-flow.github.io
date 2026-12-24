import {compile} from '../compile.mjs';
import {initialize,mount,unpack} from '../plot.mjs';
import {plume} from './mist.mjs';
import {fieldInk,planHeading} from '../glyphs.mjs';

export async function preset(){
  const response=await fetch(new URL('flow.bin?v=2',import.meta.url));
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

export async function open(source,plot,old,packet){
  if(!packet)[packet]=await compile(source,new URL('./embedding-compiler/',import.meta.url));
  await initialize();
  const views=unpack(packet),arena=packet.arena.slice(),headings=[];
  const {duration}=packet.metadata.scene;
  if(views.length<2)throw Error('Push two or more VKF views');
  const rows=await Promise.all(views.map(v=>Promise.all(v.texts.map(fieldInk))));
  const smoke=plume(plot);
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
  old?.dispose();
  const player=mount(plot,{...packet,arena},sample(0,0,views[0].view_title));
  await player.ready;
  let busy=false,pending,closed=false;
  async function draw(i,t){
    pending={i,t};
    if(busy)return;
    busy=true;
    try{
      while(pending&&!closed){
        let {i,t}=pending;pending=null;
        if(t===1){i++;t=0}
        const u=t<.5?2*t*t:1-2*(1-t)**2;
        let title=views[i].view_title;
        if(t){
          const morph=await (headings[i]??=planHeading(title,views[i+1].view_title));
          if(closed||pending)continue;
          title=morph(u);
        }
        await player.render(sample(i,u,title),arena);
        smoke.paint(field);
        if(t)plot.querySelector('.vf-plot-title')?.setAttribute('aria-label',
          views[i].view_title+' → '+views[i+1].view_title);
        plot.dataset.time=String(i+t);
      }
    }finally{busy=false}
  }
  return {views,duration,draw,flow:true,dispose(){closed=true;smoke.dispose();player.dispose()}};
}
