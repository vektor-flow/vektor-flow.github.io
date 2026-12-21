import {mount,unpack} from './plot.mjs';

// VKF owns the plot, viewport, line widths, colours and drawing. The
// tracker updates only the sample buffers of the compiled curves.vkf.
export async function curvePlot(element,signal){
  const [[metadata],bytes]=await Promise.all([
    fetch('curves.json').then(r=>r.json()),fetch('curves.bin').then(r=>r.arrayBuffer())]);
  const packet={metadata,arena:new Uint8Array(bytes),schema:metadata.schema,version:metadata.version};
  const [scene]=unpack(packet);
  scene.background=[.055,.093,.132,1];
  const buffers=scene.meshes.map(m=>new Float32Array(bytes,m.vertices.byte_offset,m.vertices.length));
  const cursor=buffers.pop();
  buffers.pop(); // The reference curve is entirely authored in curves.vkf.
  function write(buffer,points){
    let j=0,x=-2,y=-2;
    for(const p of points){
      if(j>=buffer.length)break;
      x=p[0];y=Math.max(0,Math.min(1,p[1]));
      buffer[j]=x;buffer[j+1]=y;j+=10;
    }
    for(;j<buffer.length;j+=10){buffer[j]=x;buffer[j+1]=y}
  }
  for(const buffer of buffers)write(buffer,[]);
  write(cursor,[[0,0],[0,1]]);
  const player=mount(element,packet,scene);
  signal.addEventListener('abort',()=>player.dispose(),{once:true});
  await player.ready;
  let queued,previous,running;
  async function flush(){
    try{
      while(queued&&!signal.aborted){
        const {lines,q}=queued;queued=null;
        if(previous!==lines)buffers.forEach((v,i)=>write(v,lines[i]??[]));
        previous=lines;
        write(cursor,[[q,0],[q,1]]);
        await player.render(scene,packet.arena);
      }
    }finally{running=null}
  }
  const draw=(lines,q)=>{
    queued={lines,q};
    return running??=flush().catch(error=>{if(!signal.aborted)console.error(error)});
  };
  draw.timeAt=clientX=>{
    const rect=element.querySelector('.vf-geom-canvas').getBoundingClientRect();
    const {x_min,x_max,y_min,y_max}=scene.meshes[0].axis_ticks;
    const units=Math.max((x_max-x_min)/rect.width,(y_max-y_min)/rect.height);
    return Math.max(0,Math.min(1,(x_min+x_max)/2+(clientX-rect.left-rect.width/2)*units));
  };
  return draw;
}
