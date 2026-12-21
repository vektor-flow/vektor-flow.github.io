import {measures} from './local.mjs';

const mix=(a,b,t)=>a+(b-a)*t;
const blend=(a,b,t)=>a.map((v,k)=>mix(v,b[k],t));
const center=p=>[0,1].map(k=>{
  const v=p.map(q=>q[k]);
  return (Math.min(...v)+Math.max(...v))/2;
});

// Sweep a convex boundary along the separation axis. The two sides share
// one arc-length parameter, so a nearly vertical edge retains its length.
function profile(points,cut){
  const xs=points.map(p=>p[0]),lo=cut??Math.min(...xs),hi=Math.max(...xs);
  if(!(hi>lo&&Math.min(...xs)<=lo))return;
  const n=points.length,tip=xs.indexOf(hi),eps=(hi-lo)*1e-7;
  function side(step){
    let start=tip;
    while(hi-xs[(start+step+n)%n]<=eps)start=(start+step+n)%n;
    const chain=[points[start]];
    for(let i=1;i<=n;i++){
      const p=points[(start+i*step+n)%n],q=chain.at(-1);
      if(p[0]>q[0])return;
      if(p[0]<=lo+eps){
        const edge=blend(q,p,(lo-q[0])/(p[0]-q[0]));
        edge[0]=lo;chain.push(edge);
        return chain.reverse();
      }
      chain.push(p);
    }
  }
  const a=side(1),b=side(-1);
  if(!a||!b)return;
  a.at(-1)[0]=b.at(-1)[0]=hi;
  const xsSorted=[...new Set([...a,...b].map(p=>p[0]))].sort((x,y)=>x-y);
  function trace(chain){
    let i=1;
    return xsSorted.map(x=>{
      while(i<chain.length-1&&chain[i][0]<x)i++;
      const l=chain[i-1],r=chain[i];
      if(r[0]===l[0])return r;
      return blend(l,r,(x-l[0])/(r[0]-l[0]));
    });
  }
  const sides=[trace(a),trace(b)];
  if(sides[0].reduce((d,p,i)=>d+p[1]-sides[1][i][1],0)<0)sides.reverse();
  if(sides[0].some((p,i)=>p[1]<sides[1][i][1]-eps))return;
  const far=blend(sides[0].at(-1),sides[1].at(-1),.5);
  for(const s of sides)s.push(far);
  if(cut==null){
    const mid=blend(sides[0][0],sides[1][0],.5);
    for(const s of sides)s.unshift(mid);
  }
  const knots=[0];
  for(let i=1;i<sides[0].length;i++){
    let length=0;
    for(const s of sides)length+=Math.hypot(s[i][0]-s[i-1][0],s[i][1]-s[i-1][1]);
    knots.push(knots.at(-1)+length);
  }
  return {hi,sides:sides.map(s=>s.map((p,i)=>({u:knots[i]/knots.at(-1),p}))
    .filter((v,i)=>!i||knots[i]>knots[i-1]))};
}

function match(a,b,radius,sign){
  const knots=[...new Set([0,1,...a.slice(1,-1).map(v=>v.u),...b.slice(1,-1).map(v=>v.u)])].sort((x,y)=>x-y);
  function at(side){
    let i=1;
    return knots.map(u=>{
      while(i<side.length-1&&side[i].u<u)i++;
      const l=side[i-1],r=side[i];
      return blend(l.p,r.p,(u-l.u)/(r.u-l.u));
    });
  }
  const start=at(a),end=at(b);
  // The perimeter minimizer at fixed enclosed area is a disk. Its
  // boundary uses the same ordered coordinates as the two profiles.
  return start.map((p,i)=>{
    const angle=Math.PI*knots[i];
    return [p,end[i],radius*(1-Math.cos(angle)),sign*radius*(knots[i]===1?0:Math.sin(angle))];
  });
}

// Interpolate the embedded boundary in a frame aligned with the separation.
// Ordered longitudinal knots and nonnegative half widths forbid folds.
// The two exposed arcs have a common neck until their inner tips separate.
export function splitOutline(whole,parts){
  const origin=center(whole),[a,b]=parts.map(center);
  const angle=Math.atan2(b[1]-a[1],b[0]-a[0]);
  const c=Math.cos(angle),s=Math.sin(angle);
  const local=(p,sign)=>p.map(([x,y,...rest])=>[
    sign*((x-origin[0])*c+(y-origin[1])*s),(y-origin[1])*c-(x-origin[0])*s,...rest]);
  const branches=[];
  for(const [i,sign] of [-1,1].entries()){
    const src=profile(local(whole,sign),0),dst=profile(local(parts[i],sign));
    if(!src||!dst)return;
    const radius=Math.sqrt(Math.abs(measures(parts[i])[0])/Math.PI);
    const [upper,lower]=src.sides.map((side,j)=>match(side,dst.sides[j],radius,j?-1:1));
    const knots=upper.concat(lower.reverse().slice(1));
    const tip=knots[0][1];
    branches.push({sign,knots,tip,span:src.hi});
  }
  const [left,right]=branches;
  const gap=left.tip[0]+right.tip[0];
  if(gap<=0)return;
  const contact=(left.span+right.span)/(left.span+right.span+gap);
  const join=[(right.tip[0]-left.tip[0])/2,(right.tip[1]+left.tip[1])/2];
  const length0=measures(whole)[1],length1=parts.reduce((sum,p)=>sum+measures(p)[1],0);
  function sample(t){
    const u=Math.min(1,t/contact),v=Math.max(0,(t-contact)/(1-contact));
    const shape=u*u*(3-2*u),travel=v*v*(3-2*v);
    const arcs=branches.map(({knots,tip})=>knots.map(([p,q,x,y])=>{
      const r=blend(p,q,t);
      r[0]=mix(p[0],mix(x,q[0]-tip[0],t),shape);
      r[1]=mix(p[1],mix(y,q[1]-tip[1],t),shape);
      return r;
    }));
    // Only the exposed edges count. The chord across the neck is internal.
    let length=0;
    for(const arc of arcs)for(let i=1;i<arc.length;i++)
      length+=Math.hypot(arc[i][0]-arc[i-1][0],arc[i][1]-arc[i-1][1]);
    const scale=mix(length0,length1,t)/length;
    return arcs.map((arc,i)=>{
      const {sign,tip}=branches[i];
      const dx=t*join[0]+travel*(sign*tip[0]-join[0]),dy=t*join[1]+travel*(tip[1]-join[1]);
      return arc.map(([x,y,...rest])=>{
        const X=dx+sign*x*scale,Y=dy+y*scale;
        return [origin[0]+X*c-Y*s,origin[1]+X*s+Y*c,...rest];
      });
    });
  }
  return Object.assign(sample,{contact,counts:branches.map(b=>b.knots.length)});
}

// Allocate the boundary tessellation independently of either data table.
export function outlineBuffers(packet,counts){
  let bytes=packet.arena.byteLength;
  const layouts=counts.map(n=>{
    const vertices={byte_offset:bytes,length:n*10,storage:'float32'};
    bytes+=4*vertices.length;
    const indices={byte_offset:bytes,length:2*(n-1),storage:'uint32'};
    bytes+=4*indices.length;
    return {vertices,indices};
  });
  const arena=new Uint8Array(bytes);
  arena.set(packet.arena);
  for(const {indices} of layouts){
    const out=new Uint32Array(arena.buffer,indices.byte_offset,indices.length);
    for(let i=0;i<out.length;i++)out[i]=(i+1)>>1;
  }
  return {arena,layouts};
}
