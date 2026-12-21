import {measures} from './local.mjs';

function inside([x,y],ring){
  let hit=false,a=ring.at(-1);
  for(const b of ring){
    if((a[1]>y)!==(b[1]>y)&&x<a[0]+(b[0]-a[0])*(y-a[1])/(b[1]-a[1]))hit=!hit;
    a=b;
  }
  return hit;
}

// Classify by containment. A detached dot is a component even if its area
// is smaller than every counter in the glyph.
export function components(paths){
  const groups=[],owners=new Map();
  for(const ring of paths.slice().sort((a,b)=>Math.abs(measures(b)[0])-Math.abs(measures(a)[0]))){
    const parent=Array.from(owners.keys()).reverse().find(p=>inside(ring[0],p));
    const owner=owners.get(parent);
    if(owner){owner.paths.push(ring);owners.set(ring,null);continue}
    const xs=ring.map(p=>p[0]),ys=ring.map(p=>p[1]);
    const x=Math.min(...xs),y=Math.min(...ys);
    const group={paths:[ring],box:[x,y,Math.max(...xs)-x,Math.max(...ys)-y]};
    groups.push(group);owners.set(ring,group);
  }
  return groups;
}

// Sample the signed distance to the entire boundary in the component's
// moving box. Both sides of a thin bridge participate in the same level set.
const N=72,W=N+3;
function field({box:[x,y,w,h],paths}){
  const values=new Float32Array(W*W).fill(Infinity);
  for(const ring of paths){
    let a=ring.at(-1);
    for(const b of ring){
      const u=(a[0]-x)*N/w+1,v=(a[1]-y)*N/h+1;
      const dx=(b[0]-a[0])*N/w,dy=(b[1]-a[1])*N/h;
      const d=dx*dx+dy*dy;
      a=b;
      if(!d)continue;
      for(let j=0,k=0;j<W;j++){
        const py=j-v;
        for(let i=0;i<W;i++,k++){
          const px=i-u,t=Math.max(0,Math.min(1,(px*dx+py*dy)/d));
          values[k]=Math.min(values[k],(px-t*dx)**2+(py-t*dy)**2);
        }
      }
    }
  }
  return values.map((d,k)=>{
    const point=[x+(k%W-1)*w/N,y+(Math.floor(k/W)-1)*h/N];
    return (paths.reduce((odd,r)=>odd!==inside(point,r),false)?-1:1)*Math.sqrt(d);
  });
}

// Marching squares emits a vertex in every crossed cell. Restrict chord
// error to 1/1000 of the glyph extent, well below outline sampling error.
// Keep original samples at sharp turns and never collapse a small hole.
function compact(ring,tolerance){
  if(ring.length<12)return ring;
  const keep=[ring[0]];
  function span(i,j){
    const a=ring[i],b=ring[j%ring.length],x=b[0]-a[0],y=b[1]-a[1];
    const length=x*x+y*y;
    let worst=tolerance*tolerance,k=-1;
    for(let n=i+1;n<j;n++){
      const u=ring[n][0]-a[0],v=ring[n][1]-a[1];
      const t=length?Math.min(1,Math.max(0,(u*x+v*y)/length)):0;
      const d=(u-t*x)**2+(v-t*y)**2;
      if(d>worst){worst=d;k=n}
    }
    if(k<0)return;
    span(i,k);keep.push(ring[k]);span(k,j);
  }
  span(0,ring.length);
  return keep.length>=4?keep:ring;
}

// Directed marching squares. Resolve saddle cells by the sign at the
// bilinear saddle, so two approaching boundaries join without crossing.
export function trace(values,[x,y,w,h],stride=W,height=stride){
  const next=new Map(),points=new Map();
  for(let j=0;j<height-1;j++)for(let i=0;i<stride-1;i++){
    const k=j*stride+i,a=values[k],b=values[k+1],c=values[k+stride+1],d=values[k+stride];
    if((a<0)===(b<0)&&(b<0)===(c<0)&&(c<0)===(d<0))continue;
    const ids=[2*k,2*k+3,2*(k+stride),2*k+1],z=[a,b,c,d];
    for(let s=0;s<4;s++){
      if(z[s]>=0||z[(s+1)%4]<0)continue;
      let end=(s+1)%4;
      if(z[(s+2)%4]<0&&z[(s+3)%4]>=0){
        if(a*c>b*d?s%2===1:s%2===0)end=(s+3)%4;
      }else while(z[(end+1)%4]>=0)end=(end+1)%4;
      const id=ids[s],m=id>>1,u=values[m],v=values[m+(id%2?stride:1)],t=u/(u-v);
      next.set(id,ids[end]);
      points.set(id,[x+(m%stride-1+(id%2?0:t))*w/(stride-3),y+(Math.floor(m/stride)-1+(id%2?t:0))*h/(height-3)]);
    }
  }
  const rings=[];
  for(const first of next.keys()){
    let id=first;
    const ring=[];
    do{ring.push(points.get(id));const to=next.get(id);next.delete(id);id=to}while(id!==first);
    rings.push(compact(ring,Math.max(w,h)*.001));
  }
  return rings;
}

// One transport branch represents one persistent piece. Interpolating two
// distance fields can pinch it in half even when both endpoints are solid.
// Restore the shortest missing neck in field space, retaining both lobes.
// Never discard a detached island simply to make the count look right.
function connected(values,box,fallback){
  const unit=[0,0,N,N];
  let rings=trace(values,unit);
  if(!rings.length)return fallback();
  let groups=rings.length>1?components(rings):null;
  while(groups?.length>1){
    let best=Infinity,a,b;
    for(let i=1;i<groups.length;i++){
      for(const p of groups[0].paths[0])for(const q of groups[i].paths[0]){
        const d=(p[0]-q[0])**2+(p[1]-q[1])**2;
        if(d<best){best=d;a=p;b=q}
      }
    }
    const dx=b[0]-a[0],dy=b[1]-a[1];
    // Two cells of radius keep the bridge resolved on the sampling grid.
    for(let j=1;j<W-1;j++)for(let i=1;i<W-1;i++){
      const x=i-1-a[0],y=j-1-a[1],k=j*W+i;
      const t=Math.min(1,Math.max(0,(x*dx+y*dy)/(best||1)));
      values[k]=Math.min(values[k],Math.hypot(x-t*dx,y-t*dy)-2)||-1e-7;
    }
    rings=trace(values,unit);
    const joined=components(rings);
    if(!joined.length||joined.length>=groups.length)return fallback();
    groups=joined;
  }
  return rings.map(r=>r.map(([x,y])=>[box[0]+x*box[2]/N,box[1]+y*box[3]/N]));
}

function pair(a,b){
  const mass=paths=>paths.reduce((sum,r,i)=>sum+(i?-1:1)*Math.abs(measures(r)[0]),0);
  const m=mass(a.paths),n=mass(b.paths);
  const boxAt=t=>a.box.map((v,k)=>v+t*(b.box[k]-v));
  const rect=([x,y,w,h])=>[[[x,y],[x+w,y],[x+w,y+h],[x,y+h]]];
  if([a,b].every(g=>Math.abs(mass(g.paths)-g.box[2]*g.box[3])<1e-8))
    return t=>rect(boxAt(t));
  // One signed field for the solid. A counter has no independent motion
  // and cannot pass through an exterior edge as a separate painted ring.
  const shell=g=>field({...g,paths:[g.paths[0]]});
  const voids=g=>g.paths.length>1?field({...g,paths:g.paths.slice(1)}):null;
  const left=shell(a),right=shell(b),u=voids(a),v=voids(b);
  const depth=u||v?-Math.min(...(u??v)):0,values=new Float32Array(W*W);
  return t=>{
    if(t<=0)return a.paths;
    if(t>=1)return b.paths;
    for(let i=0;i<values.length;i++){
      const exterior=left[i]+t*(right[i]-left[i]);
      if(!u&&!v){values[i]=exterior||1e-7;continue}
      const cavity=u&&v?u[i]+t*(v[i]-u[i]):(u??v)[i]+depth*(u?t:1-t);
      // Carve only inside the solid, keeping a resolvable skin through
      // the blend. The constraint releases at both exact endpoints.
      const cut=Math.max(cavity,exterior+8*t*(1-t));
      values[i]=Math.max(exterior,-cut)||1e-7;
    }
    const box=boxAt(t);
    const paths=connected(values,box,()=>rect(box));
    const scale=Math.sqrt((m+t*(n-m))/Math.max(1e-12,mass(paths)));
    return paths.map(r=>r.map(p=>p.map((x,k)=>{
      const center=box[k]+box[k+2]/2;
      return center+(x-center)*scale;
    })));
  };
}

// Allocate detached features first, then divide the remaining ink by area.
export function shares(paths,n,cutAxis){
  const groups=components(paths);
  if(n===1)return [paths];
  if(groups.length===n)return groups.map(g=>g.paths);
  // Partition the actual ink, including concavities and counters. Each
  // contributor owns one side of a cut. No branch receives a full copy.
  const points=paths.flat(),loXY=[0,1].map(k=>Math.min(...points.map(p=>p[k])));
  const span=loXY.map((x,k)=>Math.max(...points.map(p=>p[k]))-x);
  const axis=cutAxis??(span[0]>=span[1]?0:1);
  const rings=groups.flatMap(g=>g.paths.map((ring,i)=>({ring,sign:i?-1:1})));
  const mass=items=>items.reduce((sum,{ring,sign})=>sum+sign*Math.abs(measures(ring)[0]),0);
  function clip(poly,value,dir){
    const out=[];
    let a=poly.at(-1);
    for(const b of poly){
      const l=(a[axis]-value)*dir,r=(b[axis]-value)*dir;
      if(l*r<0)out.push(a.map((v,k)=>v+(b[k]-v)*l/(l-r)));
      if(r>=0)out.push(b);
      a=b;
    }
    return out;
  }
  const cut=(items,v,d)=>items.map(({ring,sign})=>({ring:clip(ring,v,d),sign}))
    .filter(({ring})=>ring.length>=3&&Math.abs(measures(ring)[0])>1e-12);
  let rest=rings,lo=loXY[axis];
  const end=lo+span[axis],area=mass(rings)/n,parts=[];
  for(let i=1;i<n;i++){
    let hi=end;
    for(let k=0;k<32;k++){
      const m=(lo+hi)/2;
      if(mass(cut(rest,m,-1))<area)lo=m;else hi=m;
    }
    parts.push(cut(rest,hi,-1).map(p=>p.ring));
    rest=cut(rest,hi,1);lo=hi;
  }
  return [...parts,rest.map(p=>p.ring)];
}

// Use spatial order, independent of the order of paths in a font.
export function spatialOrder(boxes){
  const span=k=>Math.max(...boxes.map(p=>p[k]))-Math.min(...boxes.map(p=>p[k]));
  const k=span(0)>=span(1)?0:1;
  return boxes.map((_,i)=>i).sort((a,b)=>boxes[a][k]-boxes[b][k]||boxes[a][1-k]-boxes[b][1-k]);
}
export function planGlyph(left,right){
  const a=components(left),b=components(right);
  if(!a.length||!b.length)return ()=>left.length?left:right;
  const n=Math.max(a.length,b.length);
  function expand(groups){
    const pieces=groups.flatMap((g,i)=>shares(g.paths,Math.floor(n/groups.length)+Number(i<n%groups.length)).map(p=>components(p)[0]));
    return spatialOrder(pieces.map(({box:[x,y,w,h]})=>[x+w/2,y+h/2])).map(i=>pieces[i]);
  }
  const l=expand(a),r=expand(b);
  const plans=l.map((g,i)=>pair(g,r[i]));
  return t=>plans.flatMap(sample=>sample(t));
}

// Move the boundary of the solid inward to release a prescribed area into
// the density field. Reverse the same operation to condense it again.
export function erode(paths){
  const groups=components(paths).map(g=>{
    const f=field(g),depth=f.filter(v=>v<0).sort(),values=f.slice();
    return remaining=>{
      if(!depth.length)return [];
      const u=remaining*depth.length,i=Math.min(depth.length-1,Math.floor(u));
      const level=depth[i]+((depth[i+1]??0)-depth[i])*(u-i);
      for(let j=0;j<f.length;j++)values[j]=f[j]-level||1e-7;
      return connected(values,g.box,()=>[]);
    };
  });
  return remaining=>remaining>=1?paths:remaining<=0?[]:groups.flatMap(sample=>sample(remaining));
}
