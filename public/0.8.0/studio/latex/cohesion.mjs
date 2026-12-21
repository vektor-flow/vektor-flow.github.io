import {count,plan,sample} from './transport.mjs';

// Allocate monotone families along a line of type. A family may split or
// coalesce, but never do both. Spread binary events across the contact phase.
export function schedule(n,m){
  const small=Math.min(n,m),large=Math.max(n,m),changes=large-small;
  const groups=Array.from({length:small},()=>[]);
  for(let i=0;i<large;i++)groups[Math.floor((i+.5)*small/large)].push(i);
  const events=Array.from({length:changes},(_,i)=>.29+.42*(i+1)/(changes+1));
  return {groups,events};
}

// Classify native ink by containment. Counter boundaries travel with the
// exterior. No text, glyph index or formula participates in ownership.
export function components(shape,height){
  const area=p=>Math.abs(p.reduce((a,[x,y],j)=>{
    const [u,v]=p[(j+1)%p.length];return a+x*v-y*u;
  },0)/2);
  function inside(p,[x,y]){
    let hit=false,a=p.at(-1);
    for(const b of p){
      if((a[1]>y)!==(b[1]>y)&&x<a[0]+(b[0]-a[0])*(y-a[1])/(b[1]-a[1]))hit=!hit;
      a=b;
    }
    return hit;
  }
  const sets=[];
  for(const p of shape.rings.slice().sort((a,b)=>area(b)-area(a))){
    const owner=sets.find(s=>inside(s.rings[0],p[0]));
    if(owner){owner.rings.push(p);owner.mass-=area(p);continue}
    const xs=p.map(q=>q[0]),ys=p.map(q=>q[1]);
    const l=Math.min(...xs),r=Math.max(...xs),b=Math.min(...ys),t=Math.max(...ys);
    sets.push({rings:[p],mass:area(p),x:(l+r)/2,y:(b+t)/2,w:r-l,h:t-b});
  }
  const l=Math.min(...sets.map(p=>p.x-p.w/2)),r=Math.max(...sets.map(p=>p.x+p.w/2));
  const b=Math.min(...sets.map(p=>p.y-p.h/2)),t=Math.max(...sets.map(p=>p.y+p.h/2));
  const scale=Math.min(height/(t-b),980/(r-l));
  for(const p of sets){
    // Detect actual tangent jumps on the native ink boundary. Dense
    // samples on a smooth arc have a small turn even at a tight bend.
    p.corners=[];
    for(const ring of p.rings){
      for(let i=0;i<ring.length;i++){
        const [x,y]=ring[i],a=ring[(i+ring.length-1)%ring.length],c=ring[(i+1)%ring.length];
        const ax=x-a[0],ay=y-a[1],bx=c[0]-x,by=c[1]-y;
        const norm=Math.hypot(ax,ay)*Math.hypot(bx,by);
        if(norm>0&&ax*bx+ay*by<.56*norm)p.corners.push([(x-(l+r)/2)*scale,(y-(b+t)/2)*scale]);
      }
    }
    p.x=(p.x-(l+r)/2)*scale;p.y=(p.y-(b+t)/2)*scale;
    p.w*=scale;p.h*=scale;p.mass*=scale*scale;
  }
  return sets.sort((a,b)=>a.x-b.x);
}


// Compare equal-mass images in a common bounding box. Ignore position and
// optical size, but reject different counters and large aspect changes.
function signature(p){
  const {points}=sample(p,48,4096),bins=new Uint16Array(1024);
  for(let i=0;i<points.length;i+=2){
    const x=Math.floor(16+points[i]*p.h/p.w*32/48),y=Math.floor(16+points[i+1]*32/48);
    bins[32*y+x]++;
  }
  return bins;
}
function similarity(a,b){
  if(a.rings.length!==b.rings.length||Math.abs(Math.log(a.w*b.h/(b.w*a.h)))>.2)return 0;
  a.signature??=signature(a);b.signature??=signature(b);
  let same=0;
  for(let i=0;i<1024;i++)same+=Math.min(a.signature[i],b.signature[i]);
  return same/4096;
}

// Order-preserving partitions cannot send one body through another.
// Maximise intact matches first, then minimise travel and uneven splitting.
function partition(small,large){
  const n=small.length,m=large.length;
  const dp=Array.from({length:n+1},()=>Array(m+1));
  dp[0][0]={cost:0,groups:[]};
  for(let i=0;i<n;i++)for(let j=i;j<=m-n+i;j++){
    const prev=dp[i][j];
    if(!prev)continue;
    for(let k=j+1;k<=m-n+i+1;k++){
      const same=k===j+1?similarity(small[i],large[j]):0;
      const travel=((i+.5)/n-(k+j)/2/m)**2;
      const cost=prev.cost+travel+.03*(k-j-m/n)**2-(same>.74?10+same:0);
      if(!dp[i+1][k]||cost<dp[i+1][k].cost)
        dp[i+1][k]={cost,groups:[...prev.groups,Array.from({length:k-j},(_,h)=>j+h)]};
    }
  }
  return dp[n][m].groups;
}

// Two pieces can share one native pose only when scale, relative
// placement and coverage agree in both views.
function sharedFrame(a,b,u,v){
  const scale=u.h/a.h;
  const close=(x,y)=>Math.abs(scale*x-y)<.25;
  return close(a.w,u.w)&&close(b.w,v.w)&&close(b.h,v.h)&&
    close(b.x-a.x,v.x-u.x)&&close(b.y-a.y,v.y-u.y)&&
    similarity(b,v)>.74;
}
function bounds(parts){
  const l=Math.min(...parts.map(p=>p.x-p.w/2)),r=Math.max(...parts.map(p=>p.x+p.w/2));
  const b=Math.min(...parts.map(p=>p.y-p.h/2)),t=Math.max(...parts.map(p=>p.y+p.h/2));
  return [(l+r)/2,(b+t)/2,r-l,t-b];
}

// A raised or lowered component has a free lane outside the main row.
function assign(small,large){
  const median=list=>list.slice().sort((a,b)=>a-b)[list.length>>1];
  const lane=parts=>{
    const mid=median(parts.map(p=>p.y)),height=median(parts.map(p=>p.h));
    return parts.map(p=>Math.abs(p.y-mid)>.45*height?Math.sign(p.y-mid):0);
  };
  const a=lane(small),b=lane(large),groups=[],lift=[],used=new Set();
  for(let i=0;i<small.length&&used.size<small.length-1;i++){
    let best=.74,index;
    for(let j=0;j<large.length;j++){
      if(used.has(j)||(!a[i]&&!b[j]))continue;
      const score=similarity(small[i],large[j])-.0001*Math.abs(small[i].x-large[j].x);
      if(score>best){best=score;index=j}
    }
    if(index!==undefined){
      groups[i]=[index];used.add(index);
      // Bound the entire parabolic detour inside the 450-unit view.
      // The minimum clearance divided by 4t(1-t) has a closed form.
      const sign=a[i]||b[index];
      const room=p=>Math.sqrt(Math.max(0,218-sign*p.y-p.h/2));
      const limit=(room(small[i])+room(large[index]))**2/4;
      lift[i]=sign*Math.min(limit,Math.max(small[i].h,large[index].h));
    }
  }
  const rest=large.map((_,j)=>j).filter(j=>!used.has(j));
  const free=partition(small.filter((_,i)=>!groups[i]),rest.map(j=>large[j]));
  let k=0;
  small.forEach((_,i)=>{if(!groups[i])groups[i]=free[k++].map(j=>rest[j])});
  return {groups,lift};
}

// Freeze neighbouring components in a single native mask when a script
// keeps its attachment. Count masks, not components, against the GPU limit.
function nativePoses(small,large,groups,lift,split){
  const matches=[],intact=new Set();
  for(let i=0;i<small.length&&matches.length<16;){
    const j=groups[i][0];
    if(groups[i].length!==1||similarity(small[i],large[j])<=.74){i++;continue}
    let end=i+1;
    while(end<small.length&&lift[end]&&groups[end].length===1){
      const target=groups[end][0];
      if(target!==j+end-i||!sharedFrame(small[i],small[end],large[j],large[target]))break;
      end++;
    }
    const a=bounds(small.slice(i,end)),b=bounds(large.slice(j,j+end-i));
    if(end>i+1)lift.fill(0,i,end);
    matches.push([...(split?a:b),...(split?b:a),lift[i]??0]);
    for(;i<end;i++)intact.add(i);
  }
  return {matches,intact};
}

// Local deformation can finish before translation. Limit the relative
// horizontal travel on the side facing an intact neighbour to the gap
// available at both stops. Keep the opposite side free to deform.
function childTravel(small,large,groups,intact,k,dx,split){
  const sign=split?1:-1,origin=small[k],children=groups[k];
  const gap=(a,b)=>Math.abs(a.x-b.x)-(a.w+b.w)/2;
  return children.map(j=>{
    const delta=large[j].x-origin.x-sign*dx;
    const side=Math.sign(delta),next=k+side;
    if(!side||!intact.has(next))return dx;
    const neighbour=groups[next][0];
    if(side*(neighbour-j)<0)return dx;
    const room=Math.min(gap(origin,small[next]),gap(large[j],large[neighbour]));
    if(room<0)return dx;
    return dx+sign*side*Math.max(0,Math.abs(delta)-room);
  });
}

function cloud(parts,size){
  const mass=parts.reduce((s,p)=>s+p.mass,0);
  const points=new Float32Array(size*2),owners=new Uint16Array(size);
  let k=0,sum=0;
  parts.forEach((p,index)=>{
    sum+=p.mass;
    const end=Math.round(size*sum/mass);
    const local=sample(p,p.h,end-k);
    for(let j=0;k<end;k++,j++){
      points[2*k]=local.points[2*j]+p.x;
      points[2*k+1]=local.points[2*j+1]+p.y;
      owners[k]=index;
    }
  });
  return {points,area:mass,owners};
}

// Remove only the unoccupied intervals along each axis and recenter
// by mass. This is the distance daughters can travel as separate bodies.
export function separation(parts){
  const offsets=parts.map(()=>[0,0]);
  const total=parts.reduce((sum,p)=>sum+p.mass,0);
  for(const [axis,key,width] of [[0,'x','w'],[1,'y','h']]){
    const intervals=parts.map((p,i)=>({i,l:p[key]-p[width]/2,r:p[key]+p[width]/2}));
    intervals.sort((a,b)=>a.l-b.l);
    let far=intervals[0].r,gap=0,center=0;
    for(const {i,l,r} of intervals){
      gap+=Math.max(0,l-far);far=Math.max(far,r);
      offsets[i][axis]=gap;center+=gap*parts[i].mass/total;
    }
    for(const v of offsets)v[axis]-=center;
  }
  return offsets;
}

// Every pair gets its own material budget. Changing glyph area changes
// mass per sample locally without trading particles with unrelated glyphs.
export function families(left,right){
  const n=left.parts.length,m=right.parts.length,split=n<m;
  const {events}=schedule(n,m);
  const [small,large]=split?[left.parts,right.parts]:[right.parts,left.parts];
  const {groups,lift}=assign(small,large);
  const {matches,intact}=nativePoses(small,large,groups,lift,split);
  const routes=new Float32Array(4*count),material=new Float32Array(4*count);
  const bend=new Float32Array(2*count),start=bend.slice(),end=bend.slice();
  const travel=new Float32Array(3*count);
  // Rules and glyphs can use opposite contour winding. Use positive
  // component area on both sides of the allocation, including fractions.
  const mass=parts=>parts.reduce((sum,p)=>sum+p.mass,0);
  const totalA=mass(left.parts),totalB=mass(right.parts);
  let first=0,budget=0,event=0;
  groups.forEach((children,k)=>{
    const a=split?[left.parts[k]]:children.map(i=>left.parts[i]);
    const b=split?children.map(i=>right.parts[i]):[right.parts[k]];
    const wa=mass(a)/totalA,wb=mass(b)/totalB;
    budget+=(wa+wb)*.5;
    const next=k===groups.length-1?count:
      Math.max(first+1,Math.min(count-(groups.length-k-1),Math.round(budget*count)));
    const size=next-first;
    const A=cloud(a,size),B=cloud(b,size);
    const reuse=intact.has(k);
    // Register the residual in local coordinates so a long translation
    // or a size change never trades material with an adjacent structure.
    if(reuse)for(let i=0;i<size*2;i++){
      const key=i%2?'y':'x',extent=i%2?'h':'w';
      B.points[i]=(B.points[i]-b[0][key])*a[0][extent]/b[0][extent]+a[0][key];
    }
    const sub=plan(A,B,left.live);
    if(reuse)for(let i=0;i<size*2;i++){
      const key=i%2?'y':'x',extent=i%2?'h':'w',j=i*2-i%2+2;
      sub.routes[j]=(sub.routes[j]-a[0][key])*b[0][extent]/a[0][extent]+b[0][key];
      const detour=i%2&&lift[k]?4*lift[k]:0;
      sub.bend[i]=sub.start[i]=detour;sub.end[i]=-detour;
    }
    routes.set(sub.routes,4*first);
    for(const [out,field] of [[bend,sub.bend],[start,sub.start],[end,sub.end]])out.set(field,2*first);
    const center=(parts,k)=>parts.reduce((sum,p)=>sum+p.mass*p[k],0)/mass(parts);
    const loops=g=>g.reduce((n,p)=>n+p.rings.length-1,0);
    const clock=loops(a)!==loops(b)?1:.48;
    const dx=center(b,'x')-center(a,'x'),dy=center(b,'y')-center(a,'y');
    const ca=a.flatMap(p=>p.corners),cb=b.flatMap(p=>p.corners);
    const near=(j,points)=>points.some(([x,y])=>(routes[j]-x)**2+(routes[j+1]-y)**2<16);
    const many=split?B:A;
    const shifts=children.length>1?childTravel(small,large,groups,intact,k,dx,split):null;
    const gaps=children.length>1?separation(split?b:a):null;
    const keys=new BigUint64Array(many.points.buffer),map=new Map();
    if(children.length>1)for(let i=0;i<size;i++)map.set(keys[i],many.owners[i]);
    const pairs=new BigUint64Array(sub.routes.buffer);
    for(let i=0;i<size;i++){
      const j=4*(i+first);
      const offset=3*(i+first);
      travel[offset]=dx;travel[offset+1]=dy;
      travel[offset+2]=reuse?0:clock;
      material[j]=wa*count/size;material[j+1]=wb*count/size;
      if(children.length<2){
        // A protected tip stays crisp until the explicit loss threshold.
        material[j+3]=reuse?-2:near(j,ca)&&near(j+2,cb)?-1:0;
        continue;
      }
      const owner=map.get(pairs[2*i+Number(split)]);
      travel[offset]=shifts[owner];
      // Share motion while touching. The quartic bend delays free travel
      // until the lobes part and vanishes with zero endpoint derivative.
      bend[j/2]-=1.6*gaps[owner][0];
      bend[j/2+1]-=1.6*gaps[owner][1];
      const index=Math.max(0,owner-1);
      const time=events[event+index];
      material[j+2]=time;
      material[j+3]=owner===0?.55:1;
    }
    event+=children.length-1;
    first=next;
  });
  return {routes,material,bend,start,end,areas:[totalA,totalB],initialSpread:0,events,groups,matches,travel};
}
