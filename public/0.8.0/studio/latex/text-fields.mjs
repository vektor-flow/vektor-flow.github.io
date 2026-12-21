// Store just the varying dimensions of each channel. Broadcast dimensions
// occupy one texel. Equal fields on different labels share one texture.
export function packFields({views,duration,navigation}){
  if(!views?.length||!(duration>0)||views.some(v=>!v.texts?.length||v.texts.some(t=>!t.text_field)))
    throw Error('Each View needs text with text_along or text_normal, and show needs a positive duration.');
  const textures=[],bytes=[],known=new Map();
  function texture(field,channel){
    const key=Object.keys(field).find(k=>k===channel||k.startsWith(channel+'_'));
    const channels=channel==='color'?4:1;
    const axes=key?.slice(channel.length+1)??'';
    const axis=name=>Object.keys(field).find(k=>k.startsWith(name+'_'))?.at(-1);
    const order=[axis('along'),axis('normal'),'t'];
    const size=order.map((a,i)=>a&&axes.includes(a)?
      field[i===2?'time':(i?'normal_':'along_')+a].length:1);
    const signature=JSON.stringify([channel,axes,size,order,field[key]]);
    if(known.has(signature))return known.get(signature);
    const id=textures.length;
    known.set(signature,id);
    textures.push({size,channels,offset:bytes.length});
    for(let z=0;z<size[2];z++)for(let y=0;y<size[1];y++)for(let x=0;x<size[0];x++)
      for(let c=0;c<channels;c++){
        let value=key?field[key]:1;
        for(const a of axes)value=value[a==='c'?c:[x,y,z][order.indexOf(a)]];
        if(!Number.isFinite(value))throw Error('Missing sample in '+key);
        bytes.push(Math.round(255*Math.max(0,Math.min(1,value))));
      }
    return id;
  }
  const scene={duration,navigation,views:views.map(({view_name,texts})=>({view_name,
    texts:texts.map(({text,x,y,text_field:f})=>{
      const axis=name=>f[Object.keys(f).find(k=>k.startsWith(name+'_'))];
      return {text,x,y,along:axis('along'),normal:axis('normal'),time:f.time,
        color:texture(f,'color'),alpha:texture(f,'alpha')};
    })}))};
  return {scene,textures,bytes:Uint8Array.from(bytes)};
}
