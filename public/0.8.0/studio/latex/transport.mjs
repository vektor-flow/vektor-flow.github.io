// Every sample carries the same fraction of the formula's total ink.
// Integrate the nonzero winding mask in horizontal strips. Stratifying
// cumulative ink area keeps counters empty and gives thin details a share.
export const count=65536;
export function spread(path,t){
  return 4*t*(1-t)+path.initialSpread*Math.max(0,1-2*t)**2;
}
export const heights=[275,148,136,208];
export function sample({rings},maxHeight,count=65536){
  let l=Infinity,r=-Infinity,b=-Infinity,t=Infinity;
  for(const ring of rings)for(const [x,y] of ring){
    l=Math.min(l,x);r=Math.max(r,x);b=Math.max(b,y);t=Math.min(t,y);
  }
  const scale=Math.min(maxHeight/(b-t),980/(r-l));
  // Keep the sample lattice roughly isotropic. Fixed scanline counts
  // alias differently with each component's mass and create periodic voids.
  let signed=0;
  for(const ring of rings){
    let prev=ring.at(-1);
    for(const q of ring){signed+=prev[0]*q[1]-prev[1]*q[0];prev=q}
  }
  const pitch=Math.sqrt(Math.abs(signed)*.5/count);
  const rows=Math.min(2048,Math.max(32,Math.round((b-t)/pitch))),dy=(b-t)/rows;
  const scan=Array.from({length:rows},()=>[]);
  for(const ring of rings){
    let a=ring.at(-1);
    for(const q of ring){
      const sign=a[1]<q[1]?1:-1;
      const [x,y]=sign>0?a:q,[u,v]=sign>0?q:a;
      const first=Math.ceil((y-t)/dy-.5),end=Math.ceil((v-t)/dy-.5);
      for(let j=first;j<end;j++)
        scan[j].push({x:x+(u-x)*(t+(j+.5)*dy-y)/(v-y),sign});
      a=q;
    }
  }
  const spans=[];
  let mass=0;
  for(const [j,row] of scan.entries()){
    row.sort((a,b)=>a.x-b.x);
    let winding=0,left;
    for(const p of row){
      if(!winding)left=p.x;
      winding+=p.sign;
      if(!winding&&p.x>left){
        mass+=p.x-left;
        spans.push({j,left,right:p.x,mass});
      }
    }
    if(winding)throw Error('Open VKF outline');
  }
  if(!(mass>0))throw Error('Empty VKF ink');
  const points=new Float32Array(count*2);
  let k=0;
  for(let i=0;i<count;i++){
    const u=(i+.5)*mass/count;
    while(spans[k].mass<u)k++;
    const s=spans[k],start=k?spans[k-1].mass:0;
    const first=Math.round(start*count/mass),last=Math.round(s.mass*count/mass);
    const f=(i-first+.5)/Math.max(1,last-first);
    points[i*2]=(s.left+(s.right-s.left)*f-(l+r)*.5)*scale;
    points[i*2+1]=(t+(s.j+.5)*dy-(t+b)*.5)*scale;
  }
  return {points,scale,center:[(l+r)*.5,(t+b)*.5],area:(Math.abs(signed)*.5||mass*dy)*scale*scale};
}

// Divide both ink distributions along the same direction into equal
// mass halves. No component count or glyph identity enters the assignment.
function partition(p,lo,hi,axis){
  const mid=(lo+hi)>>1;
  let left=lo,right=hi-1;
  while(left<right){
    const value=p[2*((left+right)>>1)+axis];
    let i=left,j=right;
    while(i<=j){
      while(p[2*i+axis]<value)i++;
      while(p[2*j+axis]>value)j--;
      if(i<=j){swap(p,i,j);i++;j--}
    }
    if(mid<=j)right=j;
    else if(mid>=i)left=i;
    else break;
  }
}
function swap(p,i,j){
  const a=i*2,b=j*2,x=p[a],y=p[a+1];
  p[a]=p[b];p[a+1]=p[b+1];p[b]=x;p[b+1]=y;
}
function divide(a,b,lo,hi){
  if(hi-lo<2)return;
  let xx=0,yy=0;
  for(const p of [a,b]){
    let l=Infinity,r=-Infinity,t=Infinity,d=-Infinity;
    for(let i=lo*2;i<hi*2;i+=2){
      l=Math.min(l,p[i]);r=Math.max(r,p[i]);t=Math.min(t,p[i+1]);d=Math.max(d,p[i+1]);
    }
    xx+=r-l;yy+=d-t;
  }
  const axis=xx>=yy?0:1,mid=(lo+hi)>>1;
  partition(a,lo,hi,axis);partition(b,lo,hi,axis);
  divide(a,b,lo,mid);divide(a,b,mid,hi);
}

// Two crossing trajectories can be uncrossed by swapping their endpoints
// whenever their displacements have negative dot product. Search nearby
// trajectories at several times and spatial scales. Each accepted exchange
// strictly reduces total squared travel and preserves the bijection.
function relax(a,b,live){
  const count=a.length/2;
  const head=new Int32Array(1<<18),next=new Int32Array(count);
  for(const cell of live?[32,12,5,2]:[42,24,16,12,9,7,5,4,3,2,1.5]){
    const f=cell>10?.5:cell===7||cell===3?.28:cell===5||cell===2?.72:.5;
    head.fill(-1);
    for(let i=0;i<count;i++){
      const k=2*i,x=a[k]+f*(b[k]-a[k]),y=a[k+1]+f*(b[k+1]-a[k+1]);
      const id=((Math.floor(x/cell+cell*.37)*701+Math.floor(y/cell+cell*.63))&262143);
      let best=-1,loss=-1e-8,steps=0;
      for(let j=head[id];j!==-1&&steps++<24;j=next[j]){
        const v=2*j;
        const delta=(a[k]-a[v])*(b[k]-b[v])+(a[k+1]-a[v+1])*(b[k+1]-b[v+1]);
        if(delta<loss){loss=delta;best=j}
      }
      if(best!==-1)swap(b,i,best);
      next[i]=head[id];head[id]=i;
    }
  }
}
// Reconstruct local momentum at each end with a continuous bilinear
// kernel. Adjacent particles initially share motion even at a cut in
// the discrete transport map. The target neighbourhood guides arrival.
function momentum(p,other,out,sign,prior,cell){
  const count=p.length/2;
  const grid=new Float32Array(128*64*3);
  for(let pass=0;pass<2;pass++){
    for(let i=0;i<2*count;i+=2){
      const x=Math.max(0,Math.min(126,p[i]/cell+64));
      const y=Math.max(0,Math.min(62,p[i+1]/cell+32));
      const u=x|0,v=y|0;
      let dx=0,dy=0,m=0;
      for(let j=0;j<=1;j++)for(let k=0;k<=1;k++){
        const w=(k?x-u:1-x+u)*(j?y-v:1-y+v);
        const b=3*((v+j)*128+u+k);
        if(!pass){
          grid[b]+=w*(other[i]-p[i]+prior[i]);
          grid[b+1]+=w*(other[i+1]-p[i+1]+prior[i+1]);
          grid[b+2]+=w;
        }else{
          dx+=w*grid[b];dy+=w*grid[b+1];m+=w*grid[b+2];
        }
      }
      if(pass){out[i]+=sign*dx/m;out[i+1]+=sign*dy/m}
    }
  }
}
export function plan(left,right,live=left.live){
  const count=left.points.length/2;
  const a=left.points.slice(),b=right.points.slice();
  divide(a,b,0,count);
  relax(a,b,live);
  const routes=new Float32Array(count*4);
  for(let i=0;i<count;i++){
    const k=2*i,j=4*i;
    routes[j]=a[k];routes[j+1]=a[k+1];routes[j+2]=b[k];routes[j+3]=b[k+1];
  }
  // Solve the symmetric neighbourhood constraint from broad to fine.
  // A small fidelity term keeps paths close to straight transport.
  let bend=new Float32Array(count*2),prior=bend.slice();
  for(const cell of live?[32,20,12,9]:[32,30,26,22,20,18,16,14,12,11,10,9]){
    bend.fill(0);
    momentum(a,b,bend,.48,prior,cell);
    momentum(b,a,bend,.48,prior,cell);
    [bend,prior]=[prior,bend];
  }
  bend=prior;
  // Use locally averaged endpoint velocities for the first and last
  // part of the move. Match the regularized midpoint and its derivative.
  const start=new Float32Array(count*2),end=start.slice(),zero=start.slice();
  momentum(a,b,start,1,zero,22);
  momentum(b,a,end,-1,zero,22);
  for(let i=0;i<2*count;i++){
    start[i]-=b[i]-a[i];end[i]-=b[i]-a[i];
    bend[i]*=2.85;
  }
  return {routes,bend,start,end,initialSpread:left.spread??0,areas:[left.area,right.area]};
}
