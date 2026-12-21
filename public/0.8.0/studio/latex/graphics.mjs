import {setSymbolPlanner} from '../glyphs.mjs';
import {symbolPlanner} from './symbol-motion.mjs';
import {initialize,unpack,mount,prepare} from '../plot.mjs';

export async function graphics(plot,offset,fail){
  const query=new URLSearchParams(location.search);
  const links=document.querySelectorAll('#studies a');
  const current=[...links].find(a=>new URL(a.href).searchParams.get('study')===query.get('study'))??links[0];
  const name=new URL(current.href).searchParams.get('study');
  current.setAttribute('aria-current','page');
  document.getElementById('studies').hidden=false;
  const [program,[metadata],buffer]=await Promise.all([
    fetch(name+'.vkf').then(r=>r.text()),
    fetch(name+'.json').then(r=>r.json()),
    fetch(name+'.bin').then(r=>r.arrayBuffer()),initialize()
  ]);
  const packet={schema:metadata.schema,version:metadata.version,metadata,arena:new Uint8Array(buffer)};
  const scene=metadata.scene;
  const size=Math.max(13,Math.min(26,Math.floor(Math.min(plot.clientWidth/32,plot.clientHeight/18))));
  const views=unpack(packet).map(v=>({...v,mixed:true,background:[10/255,14/255,20/255,1],
    texts:v.texts.map(label=>({...label,x:label.x+0.48,anchor:[0,.5],font_size:size}))}));
  if(views.some(v=>v.texts.length))setSymbolPlanner(plot,symbolPlanner());
  const player=mount(plot,packet,views[offset]??views[0]);
  await player.ready;
  async function route(from,to){
    return {from,to,sample:await prepare(packet,views[from],views[to],plot)};
  }
  // Each plan reuses its vertex buffer. Wait for presentation before
  // sampling again, keeping only the latest requested scrub position.
  let rendering=false,pending;
  async function draw(path,t){
    pending={path,t};
    if(rendering)return;
    rendering=true;
    try{
      while(pending){
        const {path:{from,to,sample},t}=pending;
        pending=null;
        if(t===0||t===1)await player.render(views[t===0?from:to]);
        else{
          const {scene,arena}=sample(t);
          await player.render(scene,arena);
        }
        plot.dataset.frame=from+'/'+t;
      }
    }catch(error){fail(error)}
    finally{rendering=false}
  }
  const section={name:'2D Graphics',program,scene,states:views.map(v=>v.view_name)};
  return {section,route,draw};
}
