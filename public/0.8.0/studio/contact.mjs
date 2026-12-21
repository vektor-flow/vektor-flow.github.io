import {shares} from './topology.mjs';
import {radialField} from './radial.mjs';

// Cut the parent at its median occupied area along the axis separating
// the two destinations. Each portion has exactly one owner in both directions.
export function contact(whole,parts){
  const boxes=parts.map(edges=>[0,1].map(k=>{
    const v=edges.map(([p])=>p[k]);
    return [Math.min(...v),Math.max(...v)];
  }));
  function separation(k){
    const [[a,b],[c,d]]=boxes.map(box=>box[k]);
    return Math.max(c-b,a-d);
  }
  const axis=separation(0)>=separation(1)?0:1;
  if(separation(axis)<=0)return;
  const left=Number(boxes[0][axis][0]>boxes[1][axis][0]);
  const cells=shares([whole.map(([p])=>Array.from(p))],2,axis);
  if(left)cells.reverse();
  const plans=cells.map(([r],i)=>radialField(r.map((p,j)=>[p,r[(j+1)%r.length]]),parts[i]));
  if(!plans.every(Boolean))return;
  const key=axis?'y':'x';
  const normal=Float64Array.from({length:2048},(_,i)=>Math.cos((i-axis*512)*Math.PI/1024));
  function support(f,sign){
    let h=0;
    for(let i=0;i<normal.length;i++)h=Math.max(h,sign*normal[i]*f.radius[i]);
    return h;
  }
  const parent=radialField(whole,whole);
  if(!parent)return;
  return t=>{
    if(t===0)return [parent(0)];
    const fields=plans.map(plan=>plan(t)),a=fields[left],b=fields[1-left];
    const gap=b[key]-support(b,-1)-a[key]-support(a,1);
    // Project the two occupied supports onto disjoint half planes.
    const correction=(t*separation(axis)-gap)/2;
    a[key]-=correction;b[key]+=correction;
    return fields;
  };
}
