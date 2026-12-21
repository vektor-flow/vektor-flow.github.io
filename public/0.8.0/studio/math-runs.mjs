// Adapt the October 16 group reservation (site e8e31c6 and libraries
// 6e9735c) to the current native layout. Math075 exposes native glyph
// instances but no syntax groups. Recover translated runs from their
// relative placements. Only the matching pass needs a spatial ordering.
import {waveSize} from './local.mjs';

export function mathRuns(left,right,envelope,substitute){
  function placed(box){
    return box.items.map(item=>{
      const {center:[x,y],half:[w,h]}=envelope(item);
      return {item,x,y,w,h,key:item.kind==='rule'?'rule':item.key};
    }).sort((a,b)=>a.x-b.x||a.y-b.y);
  }
  const a=placed(left),b=placed(right);
  if(!a.length||!b.length||a.length*b.length>16384)return;
  const runs=[];
  for(let i=0;i<a.length;i++)for(let j=0;j<b.length;j++){
    const dx=b[j].x-a[i].x,dy=b[j].y-a[i].y;
    let n=0;
    while(a[i+n]&&b[j+n]){
      const p=a[i+n],q=b[j+n];
      if(p.key!==q.key||Math.abs(q.x-p.x-dx)>.02||Math.abs(q.y-p.y-dy)>.02||
        Math.abs(p.w-q.w)+Math.abs(p.h-q.h)>.02)break;
      n++;
    }
    if(n)runs.push({i,j,n,cost:dx*dx+dy*dy});
  }
  // Prefer entire terms. Repeated terms compete by whole-run travel.
  // Reserve only mutually ordered runs so two terms cannot trade places.
  const reserved=[];
  for(const run of runs.sort((p,q)=>q.n-p.n||p.cost-q.cost)){
    const {i,j,n}=run;
    if(reserved.every(r=>(i+n<=r.i&&j+n<=r.j)||(r.i+r.n<=i&&r.j+r.n<=j)))
      reserved.push(run);
  }
  if(!reserved.some(r=>r.n>1))return;
  const parts=[];
  let i=0,j=0;
  for(const r of reserved.sort((a,b)=>a.i-b.i).concat({i:a.length,j:b.length,n:0})){
    const out=a.slice(i,r.i),into=b.slice(j,r.j);
    // Pair substitutions before treating any excess as a birth or loss.
    // Matched ink has one position and one visible surface for all t.
    if(substitute&&out.length===into.length){
      for(let k=0;k<out.length;k++){
        const p=out[k],q=into[k];
        parts.push({p,q,morph:substitute(p,q)});
      }
      out.length=into.length=0;
    }
    // The free interval between surviving terms opens and closes with
    // the same clock as its neighbors. Fractions keep both rows and bar.
    const before=(list,at)=>at?list[at-1].x+list[at-1].w:0;
    const after=(list,at,box)=>at<list.length?list[at].x-list[at].w:box.width;
    const source=out.length?after(a,r.i,left):(before(a,i)+after(a,r.i,left))/2;
    const target=into.length?before(b,j):(before(b,j)+after(b,r.j,right))/2;
    const middle=group=>(Math.min(...group.map(p=>p.y-p.h))+Math.max(...group.map(p=>p.y+p.h)))/2;
    if(out.length){
      const q={x:target,y:middle(out)};
      for(const p of out)parts.push({p,q,out:true});
    }
    if(into.length){
      const p={x:source,y:middle(into)};
      for(const q of into)parts.push({p,q,into:true});
    }
    for(let k=0;k<r.n;k++)parts.push({p:a[r.i+k],q:b[r.j+k]});
    i=r.i+r.n;j=r.j+r.n;
  }
  return t=>{
    const mix=(x,y)=>x+(y-x)*t;
    const items=[],objects=[];
    for(const {p,q,out,into,morph} of parts){
      const x=mix(p.x,q.x),y=mix(p.y,q.y);
      objects.push([x-mix(left.width,right.width)/2,y]);
      if(morph){
        items.push(morph(t,x,y));
        continue;
      }
      const origin=into?q:p,item=origin.item;
      const phase=into?t:out?1-t:1;
      // Use the October unfolding kernel inside the available space.
      // One shared phase per group keeps stacked marks together.
      const size=phase===1?1:Math.min(phase,waveSize(phase,0,1,0));
      if(size<1e-5)continue;
      items.push({...item,x:x+size*(item.x-origin.x),y:y+size*(item.y-origin.y),
        sx:size*(item.sx??1),sy:size*(item.sy??1)});
    }
    return {items,objects};
  };
}
