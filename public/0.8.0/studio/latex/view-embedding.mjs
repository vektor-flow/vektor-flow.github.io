// The compiler assigns layers and sample parameters after show(views:...).
// Endpoints always use the author's original buffers, including empty layers.
const mix=(x,y,t)=>x+(y-x)*t;
function expand(mesh){
  const u=mesh.embedding_samples,values=mesh.vertices;
  const out=new Float32Array(10*u.length);
  for(let i=0;i<u.length;i++){
    const lo=Math.floor(u[i]),hi=Math.ceil(u[i]);
    for(let k=0;k<10;k++)out[i*10+k]=mix(values[10*lo+k],values[10*hi+k],u[i]-lo);
  }
  return out;
}
function layerPlan(left,right){
  const mesh=left??right,points=mesh.topology==='point-list';
  const a=left&&expand(left),b=right&&expand(right);
  const count=(a??b).length/10;
  // A missing layer contracts in screen width, never to an invented origin.
  const key=points?'vertex_size':'edge_width';
  const indices=points?Uint32Array.from({length:count},(_,i)=>i):
    Uint32Array.from({length:2*(count-1)},(_,i)=>(i+1)>>1);
  return t=>{
    const vertices=a&&b?a.map((x,i)=>mix(x,b[i],t)):a??b;
    const size=mix(left?.[key]??0,right?.[key]??0,t);
    const color=left?.color&&right?.color?left.color.map((v,i)=>mix(v,right.color[i],t)):mesh.color;
    return {...mesh,vertices,indices,color,[key]:size,
      embedding_samples:Array.from({length:count},(_,i)=>i)};
  };
}
export function embeddingPlan(from,to){
  const layers=view=>new Map(view.meshes.map(m=>[m.embedding_key,m]));
  const a=layers(from),b=layers(to);
  const keys=new Set([...a.keys(),...b.keys()]);
  const plans=Array.from(keys,key=>layerPlan(a.get(key),b.get(key)));
  return t=>t<=0?from:t>=1?to:{...(t<.5?from:to),meshes:plans.map(plan=>plan(t))};
}
