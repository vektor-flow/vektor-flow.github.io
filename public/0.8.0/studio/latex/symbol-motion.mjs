import {heights} from './transport.mjs';
import {trace} from '../topology.mjs';

// Plot labels are drawn by VKF's native outline pass. Extract its zero
// crossing from the very same space-time field used by the TeX player.
function sample({w,h,data,steps,time,pitch},t,p,q){
  let k=0;
  while(k<steps-1&&time[k+1]<t)k++;
  const u=(t-time[k])/Math.max(1e-8,time[k+1]-time[k]);
  const size=w*h,field=new Float32Array(size);
  for(let i=0;i<size;i++){
    const j=k*size+i;
    field[i]=127.5-data[j]-(data[j+size]-data[j])*u;
  }
  const scale=2*(p.h+(q.h-p.h)*t)*pitch/heights[0];
  const rings=trace(field,[(1-w/2)*scale,(h/2-1)*scale,(w-3)*scale,(3-h)*scale],w,h);
  const commands=[];
  for(const ring of rings){
    ring.forEach(([x,y],j)=>commands.push([j?'L':'M',x,y]));
    commands.push(['Z']);
  }
  return commands;
}

export function symbolPlanner(){
  const cache=new Map(),jobs=new Map();
  let worker,serial=0;
  async function load(){
    const [{sections,shapes},labels]=await Promise.all(
      ['ink','native'].map(name=>fetch(name+'.json').then(r=>r.json())));
    const states=sections.flatMap((s,section)=>s.states.map(tex=>({tex,section})));
    const single=new Map();
    for(const [index,{tex,section}] of states.entries()){
      const items=labels[tex].box.items;
      if(section===0&&items.length===1)single.set(items[0].key,index);
    }
    worker=new Worker(new URL('./planner.mjs',import.meta.url),{type:'module'});
    worker.onmessage=({data:{id,error,path}})=>{
      const job=jobs.get(id);jobs.delete(id);
      if(error)job.reject(Error(error));else job.resolve(path.strand);
    };
    worker.onerror=e=>{
      for(const job of jobs.values())job.reject(Error(e.message));
      jobs.clear();
    };
    worker.postMessage({states,shapes});
    return single;
  }
  let ready;
  return async(p,q)=>{
    const single=await (ready??=load());
    const a=single.get(p.key),b=single.get(q.key);
    if(a===undefined||b===undefined||a===b)return;
    const from=Math.min(a,b),to=Math.max(a,b),key=from+'/'+to;
    if(!cache.has(key))cache.set(key,new Promise((resolve,reject)=>{
      const id=++serial;
      jobs.set(id,{resolve,reject});worker.postMessage({id,from,to});
    }));
    const field=await cache.get(key);
    if(!field?.time)return;
    return (t,id,x,y)=>({...p.item,x,y,sx:1,sy:1,motionId:id,
      motionCommands:a<b?sample(field,t,p,q):sample(field,1-t,q,p)});
  };
}
