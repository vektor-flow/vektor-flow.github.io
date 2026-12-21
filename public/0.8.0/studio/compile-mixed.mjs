// Compile consecutive groups with the same VKF definitions and show.
// This bounds peak WASM emission memory. Preserve every arena verbatim,
// rebasing only byte offsets and the compiler's local layer namespace.
export async function compileMixed(source,compile){
  const first=source.indexOf('\n# '),end=source.lastIndexOf('\nback:');
  if(first<0||end<=first)return compile(source);
  const views=source.slice(first,end).split(/(?=\n# )/);
  if(views.length<=5)return compile(source);
  let packet,total=0,base=0;
  const buffers=[];
  for(let i=0;i<views.length;i+=5){
    const [part]=await compile(source.slice(0,first)+views.slice(i,i+5).join('')+source.slice(end));
    const {scene}=part.metadata;
    if(scene.views.length!==Math.min(5,views.length-i))throw Error('Missing compiled Views');
    if(!packet)packet={...part,metadata:{...part.metadata,scene:{...scene,views:[]}}};
    for(const view of scene.views){
      for(const mesh of view.meshes){
        for(const entry of Object.values(mesh))if(Number.isInteger(entry?.byte_offset))entry.byte_offset+=total;
        mesh.layer_id+=base;
        mesh.id='layer_'+mesh.layer_id;
      }
      for(const label of view.texts)label.layer_id+=base;
      packet.metadata.scene.views.push(view);
    }
    base+=scene.views.reduce((n,v)=>n+v.meshes.length,0);
    buffers.push(part.arena);total+=part.arena.byteLength;
  }
  packet.arena=new Uint8Array(total);
  let offset=0;
  for(const a of buffers){packet.arena.set(a,offset);offset+=a.byteLength}
  return [packet];
}
