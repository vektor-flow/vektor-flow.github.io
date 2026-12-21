// Plan correspondences once. Apply the same mapping to every vertex channel.
const dist=(a,b)=>(a[0]-b[0])**2+(a[1]-b[1])**2;
const mix=(x,y,t)=>x===y?x:x+(y-x)*t;
const blend=(p,q,t)=>p.map((x,k)=>mix(x,q[k],t));
export function measures(p){
  let twice=0,length=0,prev=p.at(-1);
  for(const v of p){
    twice+=prev[0]*v[1]-prev[1]*v[0];
    length+=Math.sqrt(dist(prev,v));prev=v;
  }
  return [twice/2,length];
}
const rotate=(p,i)=>p.slice(i).concat(p.slice(0,i));

// Order-preserving injection. Exact anchors outrank total squared travel.
function assign(a,b){
  const n=a.length,m=b.length;
  if(n===m)return a.map((_,i)=>i);
  const penalty=1+n*Math.max(...a.concat(b).map(p=>8*(p[0]**2+p[1]**2)));
  const take=new Uint8Array(n*m);
  let cost=new Float64Array(m+1);
  for(let i=0;i<n;i++){
    const next=new Float64Array(m+1).fill(Infinity);
    for(let j=i;j<=m-n+i;j++){
      const d=dist(a[i],b[j]),candidate=cost[j]+(d===0?0:penalty+d);
      if(candidate<next[j]){next[j+1]=candidate;take[i*m+j]=1}
      else next[j+1]=next[j];
    }
    cost=next;
  }
  const ids=[];
  for(let i=n-1,j=m-1;i>=0;j--){
    if(take[i*m+j])ids[i--]=j;
  }
  return ids;
}

function pair(a,b){
  if(measures(a)[0]*measures(b)[0]<0)b=b.slice().reverse();
  let best,score=Infinity,anchors=-1;
  for(let shift=0;shift<b.length;shift++){
    const q=rotate(b,shift);
    if(a.length!==b.length && b.length>64 && shift && dist(a[0],q[0])>1e-12)continue;
    const ids=assign(a,q);
    let common=0,travel=0;
    for(let i=0;i<a.length;i++){
      const d=dist(a[i],q[ids[i]]);
      common+=d===0;travel+=d;
    }
    if(common>anchors || (common===anchors && travel<score)){
      anchors=common;score=travel;best={q,ids};
    }
  }
  const {q,ids}=best,x=[];
  for(let i=0;i<a.length;i++){
    const p=a[i],r=a[(i+1)%a.length],from=ids[i],to=ids[i+1]??ids[0]+q.length;
    x[from]=p;
    // Insert new corners on their source edge without moving either endpoint.
    for(let j=from+1;j<to;j++)x[j%q.length]=blend(p,r,(j-from)/(to-from));
  }
  return [x,q];
}

// Damped two-row least squares, solved in constraint space. Pinned coordinates
// have zero mobility. The cost of each iteration is linear in contour length.
function fit(p,mobile,target,bounds){
  const n=p.length;
  for(let step=0;step<3;step++){
    const [area,length]=measures(p);
    let aa=.14,al=0,ll=.24;
    const gradients=p.map(([x,y],i)=>{
      if(!mobile[i])return null;
      const left=p[(i+n-1)%n],right=p[(i+1)%n];
      const u=Math.max(1e-10,Math.hypot(x-left[0],y-left[1])),v=Math.max(1e-10,Math.hypot(x-right[0],y-right[1]));
      const ax=(right[1]-left[1])/2,ay=(left[0]-right[0])/2;
      const lx=(x-left[0])/u+(x-right[0])/v,ly=(y-left[1])/u+(y-right[1])/v;
      const freeX=x>bounds[0] && x<bounds[1],freeY=y>bounds[2] && y<bounds[3];
      if(!freeX||!freeY){
        const g=[freeX?ax:0,freeY?ay:0,freeX?lx:0,freeY?ly:0];
        aa+=g[0]**2+g[1]**2;al+=g[0]*g[2]+g[1]*g[3];ll+=g[2]**2+g[3]**2;
        return g;
      }
      aa+=ax*ax+ay*ay;al+=ax*lx+ay*ly;ll+=lx*lx+ly*ly;
      return [ax,ay,lx,ly];
    });
    const det=aa*ll-al*al,da=target[0]-area,dl=target[1]-length;
    const u=(ll*da-al*dl)/det,v=(aa*dl-al*da)/det;
    const cap=length/(n*4);
    gradients.forEach((g,i)=>{
      if(!g)return;
      const dx=u*g[0]+v*g[2],dy=u*g[1]+v*g[3],s=Math.min(1,cap/(Math.hypot(dx,dy)||1));
      p[i][0]=Math.max(bounds[0],Math.min(bounds[1],p[i][0]+s*dx));
      p[i][1]=Math.max(bounds[2],Math.min(bounds[3],p[i][1]+s*dy));
    });
  }
}

// Restrict correspondence to the local dihedral orbits when a cyclic
// polygon gains rotational symmetry. Project each arc onto its own chord.
// Tangential coordinates therefore stay fixed at equal circumradius.
function cyclicDomain(poly,ring){
  if(poly.length<3||poly.length>=ring.length||ring.length<8)return null;
  function local(points){
    const c=[0,1].map(k=>points.reduce((sum,p)=>sum+p[k],0)/points.length);
    const radii=points.map(p=>Math.hypot(p[0]-c[0],p[1]-c[1]));
    const r=radii[0];
    if(!r||radii.some(x=>Math.abs(x-r)>1e-5*r))return null;
    return {c,r};
  }
  const a=local(poly),b=local(ring);
  if(!a||!b)return null;
  const step=2*Math.PI/ring.length;
  const chord=2*b.r*Math.sin(step/2);
  if(ring.some((v,i)=>Math.abs(Math.sqrt(dist(v,ring[(i+1)%ring.length]))-chord)>1e-4*b.r))return null;
  const angle=(v,c)=>Math.atan2(v[1]-c[1],v[0]-c[0]);
  const sign=Math.sign(measures(ring)[0]);
  const start=angle(poly[0],a.c);
  const corners=poly.map(p=>{
    const f=sign*(angle(p,a.c)-start)/step;
    return {p,index:(Math.round(f)+ring.length)%ring.length,error:Math.abs(f-Math.round(f))};
  }).sort((p,q)=>p.index-q.index);
  if(corners.some((v,i)=>v.error>.001||v.index===corners[i-1]?.index))return null;
  const phase=Math.round(sign*(start-angle(ring[0],b.c))/step);
  const x=[],y=[];
  for(let i=0;i<corners.length;i++){
    const {index,p}=corners[i],q=corners[(i+1)%corners.length].p;
    const stop=corners[i+1]?.index??ring.length;
    if(stop-index>ring.length/2)return null;
    for(let j=index;j<stop;j++){
      const target=ring[(j+phase+ring.length)%ring.length];
      const theta=start+sign*j*step;
      const dx=Math.cos(theta),dy=Math.sin(theta);
      const s=((a.c[0]+a.r*dx-p[0])*(q[0]-p[0])+(a.c[1]+a.r*dy-p[1])*(q[1]-p[1]))/dist(p,q);
      x.push(j===index?p:blend(p,q,s));
      const v=target.slice();
      v[0]=b.c[0]+b.r*dx;v[1]=b.c[1]+b.r*dy;
      if(j===index&&dist(v,p)<1e-10*b.r*b.r){v[0]=p[0];v[1]=p[1]}
      y.push(v);
    }
  }
  return [x,y];
}

export function planPath(a,b,constrain=false){
  const domain=a.length<b.length?cyclicDomain(a,b):cyclicDomain(b,a)?.reverse();
  if(domain){
    // For a group operation G, the defect P-G(P) is affine in these
    // coordinates. Shared zeros stay zero and new symmetries close smoothly.
    const [x,y]=domain;
    return t=>x.map((v,i)=>blend(v,y[i],t));
  }
  const [x,y]=a.length<=b.length?pair(a,b):pair(b,a).reverse();
  const mobile=x.map((p,i)=>dist(p,y[i])!==0);
  const start=measures(x),end=measures(y);
  const bounds=[0,1].flatMap(k=>{
    const values=x.concat(y).map(point=>point[k]);
    return [Math.min(...values),Math.max(...values)];
  });
  const sample=t=>{
    const p=x.map((v,i)=>blend(v,y[i],t));
    if(constrain && t>0 && t<1 && mobile.some(Boolean))fit(p,mobile,blend(start,end,t),bounds);
    return p;
  };
  if(constrain)sample.target=t=>blend(start,end,t);
  return sample;
}

// Retained arena offsets, IDs and topology are structural, never coordinates.
// This sampler is only used on value records, including nested camera/light data.
export function channels(a,b,t){
  if(a===b)return a;
  if(a==null&&Number.isFinite(b))return t*b;
  if(b==null&&Number.isFinite(a))return (1-t)*a;
  if(a==null&&Array.isArray(b))return b.map(v=>channels(undefined,v,t));
  if(b==null&&Array.isArray(a))return a.map(v=>channels(v,undefined,t));
  if(Number.isFinite(a)&&Number.isFinite(b))return mix(a,b,t);
  if(Array.isArray(a)&&Array.isArray(b))
    return Array.from({length:Math.max(a.length,b.length)},(_,i)=>channels(a[i],b[i],t));
  if(a==null&&b&&typeof b==='object'&&!b.storage)a={};
  if(b==null&&a&&typeof a==='object'&&!a.storage)b={};
  if(a&&b&&typeof a==='object'&&typeof b==='object'&&!Array.isArray(a)&&!Array.isArray(b)){
    if(a.storage||b.storage)return a;
    const out={...a};
    for(const k of new Set([...Object.keys(a),...Object.keys(b)])){
      if(/^(id|layer_id|frame|indices|vertices|length|byte_offset)$/.test(k))continue;
      out[k]=channels(a[k],b[k],t);
    }
    return out;
  }
  return t===1?b:a;
}

// A rigid path must not collapse at a half turn. Confirm the fitted pose
// against every sample before using it, including coincident points.
export function rigidXY(a,b){
  if(a.length!==b.length||!a.length)return null;
  let x=0,y=0,u=0,v=0;
  for(let i=0;i<a.length;i+=10){
    x+=a[i];y+=a[i+1];u+=b[i];v+=b[i+1];
    if(a[i+2]!==b[i+2])return null;
  }
  const n=a.length/10;
  x/=n;y/=n;u/=n;v/=n;
  let dot=0,cross=0;
  for(let i=0;i<a.length;i+=10){
    dot+=(a[i]-x)*(b[i]-u)+(a[i+1]-y)*(b[i+1]-v);
    cross+=(a[i]-x)*(b[i+1]-v)-(a[i+1]-y)*(b[i]-u);
  }
  const angle=Math.atan2(cross,dot),c=Math.cos(angle),s=Math.sin(angle);
  for(let i=0;i<a.length;i+=10){
    const dx=a[i]-x,dy=a[i+1]-y;
    if(Math.hypot(u+c*dx-s*dy-b[i],v+s*dx+c*dy-b[i+1])>1e-6*(1+Math.hypot(dx,dy)))return null;
  }
  return {angle,x,y,u,v,sample(t,out){
    const c=Math.cos(t*angle),s=Math.sin(t*angle);
    for(let i=0;i<a.length;i+=10){
      const dx=a[i]-x,dy=a[i+1]-y;
      out[i]=mix(x,u,t)+c*dx-s*dy;
      out[i+1]=mix(y,v,t)+s*dx+c*dy;
    }
  }};
}
// A font can start a closed outline anywhere. Match its seam once in
// arc length, keeping the knots of both outlines to preserve sharp corners.
export function planInk(a,b){
  if(measures(a)[0]*measures(b)[0]<0)b=b.slice().reverse();
  function arc(points){
    const lengths=[0];
    points.forEach((p,i)=>lengths.push(lengths[i]+Math.sqrt(dist(p,points[(i+1)%points.length]))));
    const length=lengths.pop();
    const knots=lengths.map(s=>length?s/length:0);
    function at(u){
      if(!length)return points[0];
      u-=Math.floor(u);
      let i=0,j=points.length;
      while(j-i>1){
        const mid=(i+j)>>1;
        if(knots[mid]<=u)i=mid;else j=mid;
      }
      return blend(points[i],points[j%points.length],(u-knots[i])/((knots[j]??1)-knots[i]));
    }
    return {knots,at};
  }
  const x=arc(a),y=arc(b),n=64;
  const samples=p=>Array.from({length:n},(_,i)=>p.at(i/n));
  const l=samples(x),r=samples(y);
  let cost=Infinity,offset=0;
  for(let k=0;k<n;k++){
    const d=l.reduce((s,p,i)=>s+dist(p,r[(i+k)%n]),0);
    if(d<cost){cost=d;offset=k/n}
  }
  const knots=[...new Set([...x.knots,...y.knots.map(u=>(u-offset+1)%1)])].sort((a,b)=>a-b);
  const pairs=knots.map(u=>[x.at(u),y.at(u+offset)]);
  return t=>pairs.map(([p,q])=>blend(p,q,t));
}

// A disappearing counter follows the moving outer contour, including a
// change of origin or font size. Its relative area reaches zero continuously.
function centerOf(ring){
  const lo=[Infinity,Infinity],hi=[-Infinity,-Infinity];
  for(const p of ring)for(let k=0;k<2;k++){
    lo[k]=Math.min(lo[k],p[k]);hi[k]=Math.max(hi[k],p[k]);
  }
  return lo.map((v,k)=>(v+hi[k])/2);
}
export function counterPlan(ring,outer){
  const center=centerOf(outer),origin=centerOf(ring),area=Math.abs(measures(outer)[0]);
  return (remaining,current)=>{
    const anchor=centerOf(current);
    const scale=Math.sqrt(Math.abs(measures(current)[0])/Math.max(area,1e-12));
    const radius=Math.sqrt(remaining);
    return ring.map(p=>p.map((v,k)=>anchor[k]+scale*(origin[k]-center[k]+radius*(v-origin[k]))));
  };
}

// TextWave's sine-squared front and cubic growth from unfold.vkf.
// Only glyph geometry changes, never opacity.
export function waveSize(t,line,lines,u){
  const ramp=Math.PI/8;
  const phase=Math.min(Math.PI/2,Math.max(0,4*(t*lines*(1+ramp)-line*(1+ramp)-u)));
  const z=Math.sin(phase)**2-1;
  return 1+1.32*z*z*z+.32*z*z;
}
