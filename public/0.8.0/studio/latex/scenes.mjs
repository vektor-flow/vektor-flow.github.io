import {compile} from '../compile.mjs';
import {initialize,mount,unpack} from '../plot.mjs';
import {planLabel,smokeLayer} from '../glyphs.mjs';
import {scenePlan} from './scene-plan.mjs';

// Pack the interpolated attributes for the same retained renderer as endpoints.
function pack(view){
  const arena=new Uint8Array(view.meshes.reduce((n,m)=>n+m.vertices.byteLength+m.indices.byteLength,0));
  let offset=0;
  function put(buffer,storage){
    const ref={byte_offset:offset,storage,length:buffer.length};
    arena.set(new Uint8Array(buffer.buffer,buffer.byteOffset,buffer.byteLength),offset);
    offset+=buffer.byteLength;
    return ref;
  }
  const meshes=view.meshes.map(m=>({...m,vertices:put(m.vertices,'float32'),indices:put(m.indices,'uint32')}));
  return [{...view,meshes},arena];
}
export async function open(source,plot,old){
  const [packet]=await compile(source,new URL('./embedding-compiler/',import.meta.url));
  const {interpolation,duration,views:stack}=packet.metadata.scene;
  if(interpolation!=='embedding'||!(stack?.length>1))
    throw Error('Push at least two views and use show(interpolation:"embedding").');
  const views=unpack(packet).map(v=>({...v,background:[.046,.078,.115,1],coordinates_visible:false}));
  function read(ref,C){return new C(packet.arena.buffer,packet.arena.byteOffset+ref.byte_offset,ref.length)}
  const data=views.map(v=>({...v,meshes:v.meshes.map(m=>({...m,
    vertices:read(m.vertices,Float32Array),indices:read(m.indices,Uint32Array)}))}));
  const events=data.slice(1).map(()=>[]);
  const plans=data.slice(1).map((v,i)=>scenePlan(data[i],v,events[i]));
  await initialize();
  old?.dispose();
  const player=mount(plot,packet,views[0]);
  await player.ready;
  const headings=[],smoke=smokeLayer(plot);
  let active=-1;
  let busy=false,pending,closed=false;
  async function draw(i,t){
    pending={i,t};
    if(busy)return;
    busy=true;
    try{
      while(pending&&!closed){
        const {i,t}=pending;pending=null;
        if(t===0||t===1){
          if(active!==-1)smoke.end(false);
          active=-1;
          await player.render(views[i+t]);
        }
        else {
          const u=t*t*(3-2*t);
          const heading=await (headings[i]??=planLabel(views[i].view_title,
            views[i+1].view_title,events[i],w=>[w/2,48,1.8],null,plot));
          if(closed||pending)continue;
          if(active!==i){
            if(active!==-1)smoke.end(false);
            if(events[i].length)smoke.begin(events[i]);
            active=i;
          }
          smoke.sample(u);
          await player.render(...pack({...plans[i](u),view_title:heading(u)}));
          const title=plot.querySelector('.vf-plot-title');
          if(title)title.setAttribute('aria-label',
            views[i].view_title+' → '+views[i+1].view_title);
        }
        plot.dataset.time=String(i+t);
      }
    }finally{busy=false}
  }
  return {views,duration,draw,dispose(){closed=true;smoke.dispose();player.dispose()}};
}
