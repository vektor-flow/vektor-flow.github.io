import {key,strand} from './strand.mjs';
import {components} from './cohesion.mjs';
import {sample,heights,plan,count} from './transport.mjs';
import {thermalPlan} from './thermal.mjs';
const fit=fetch('strand-fit.json').then(r=>r.json()).catch(()=>({}));
const packet=fetch('spines.json').then(r=>r.json());
let states,shapes;
const cache=new Map();
function prepare(tex,shape,section,spines){
  const group=section===4?2:section,height=heights[group];
  const parts=components(shape,height);
  const known=states.findIndex(s=>s.tex===tex&&s.section===group);
  const bodies=spines[known]??parts.map(()=>null);
  return {...sample(shape,height),parts,bodies,holes:shape.rings.length-bodies.length};
}
function material(index,spines){
  if(!cache.has(index)){
    const {tex,section}=states[index];
    cache.set(index,prepare(tex,shapes[tex],section,spines));
  }
  return cache.get(index);
}
// Keep particle IDs in the source sample order when a future destination
// arrives. Only the target assignment changes while the cloud is airborne.
function smokePath(left,right,phase){
  const path=plan(left,right,true),out=new Float32Array(count*4);
  const keys=new BigUint64Array(path.routes.buffer);
  const source=new BigUint64Array(left.points.buffer),byPosition=new Map();
  for(let i=0;i<count;i++)byPosition.set(keys[i*2],i);
  for(let i=0;i<count;i++){
    const j=byPosition.get(source[i])*4;
    out.set(path.routes.subarray(j,j+4),i*4);
  }
  path.routes=out;path.heat=new Float32Array(2*count);
  path.start.fill(0);path.end.fill(0);path.bend.fill(0);
  return {...path,gas:true,mode:phase};
}
self.onmessage=async({data})=>{
  if(data.shapes){({states,shapes}=data);return}
  const {id,from,to}=data;
  try{
    const spines=await packet;
    const [left,right]=data.custom
      ?data.custom.map(({tex,shape,section})=>prepare(tex,shape,section,spines))
      :[material(from,spines),material(to,spines)];
    const compact=left.parts.length*right.parts.length<=2;
    if(data.custom&&!compact)left.live=true;
    const phase=data.smoke||(!data.custom&&states[from].section===4?'Smoke':null);
    const path=phase?smokePath(left,right,phase):thermalPlan(left,right);
    if(!phase&&!path.similarity&&compact){
      const params=(await fit)[key(path)]??[];
      path.strand=strand(path,...params);
    }
    const transfer=path.strand?[path.strand.data.buffer]:[];
    if(path.travel)transfer.push(path.travel.buffer);
    self.postMessage({id,path},[path.routes.buffer,path.bend.buffer,path.start.buffer,path.end.buffer,path.heat.buffer,...transfer]);
  }catch(error){self.postMessage({id,error:error.message})}
};
