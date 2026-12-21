import {regions} from './topology.mjs';

// Signed ink on a space-time lattice. All knots share material IDs.
// A change of pressure at a contact must also move the adjacent surfaces
// in space AND time. The display never edits the resulting topology.
const steps=36, pitch=2;
function blur(a,w,h,scratch,sigma){
  const n=Math.ceil(sigma*2.7),kernel=new Float32Array(n+1);
  let sum=0;
  for(let i=0;i<=n;i++)sum+=(kernel[i]=Math.exp(-.5*(i/sigma)**2))*(i?2:1);
  for(let k=0;k<=n;k++)kernel[k]/=sum;
  for(let i=n;i<a.length-n;i++){
    let v=a[i]*kernel[0];
    for(let k=1;k<=n;k++)v+=(a[i-k]+a[i+k])*kernel[k];
    scratch[i]=v;
  }
  for(let i=n*w;i<a.length-n*w;i++){
    let v=scratch[i]*kernel[0];
    for(let k=1;k<=n;k++)v+=(scratch[i-k*w]+scratch[i+k*w])*kernel[k];
    a[i]=v;
  }
}

// Chamfer distance to the opposite phase, preserving subcell crossings.
function distance(a,w,out){
  for(let i=0;i<a.length;i++){
    const positive=a[i]>0;
    let d=40;
    if(i>w){
      d=Math.min(positive===(a[i-1]>0)?out[i-1]+1:.5,positive===(a[i-w]>0)?out[i-w]+1:.5,
        positive===(a[i-w-1]>0)?out[i-w-1]+1.414:.707,positive===(a[i-w+1]>0)?out[i-w+1]+1.414:.707);
    }
    out[i]=d;
  }
  for(let i=a.length-w-2;i>=0;i--){
    const positive=a[i]>0;
    out[i]=Math.min(out[i],positive===(a[i+1]>0)?out[i+1]+1:.5,positive===(a[i+w]>0)?out[i+w]+1:.5,
      positive===(a[i+w+1]>0)?out[i+w+1]+1.414:.707,positive===(a[i+w-1]>0)?out[i+w-1]+1.414:.707);
  }
  for(let i=0;i<a.length;i++){
    if(out[i]<1){
      const dx=a[i+1]-a[i-1],dy=a[i+w]-a[i-w];
      out[i]=Math.max(.02,Math.min(1,Math.abs(a[i])/Math.max(.3,.5*Math.sqrt(dx*dx+dy*dy))));
    }
    if(a[i]<=0)out[i]*=-1;
  }
}

function threshold(a,wanted){
  const bins=new Uint32Array(512);
  for(let i=0;i<a.length;i++)bins[Math.min(511,a[i]*32|0)]++;
  let k=bins.length;
  while(k>1&&wanted>0)wanted-=bins[--k];
  const level=(k-wanted/bins[k])/32;
  for(let i=0;i<a.length;i++)a[i]=(a[i]/level-1)*4;
}
function pressure(a,area){
  let total=0,slope=0;
  for(let i=0;i<a.length;i++){
    if(a[i]>1.5)total++;
    else if(a[i]>-1.5){total+=.5+a[i]/3;slope++}
  }
  const shift=Math.min(.8,Math.max(-.8,3*(area-total)/Math.max(slope,1)));
  for(let i=0;i<a.length;i++)a[i]+=shift;
}

function deposit(plan,t,w,h,field){
  const {routes,start,end,bend}=plan;
  const s=t*(1-t),u=(1-4*s)*s*plan.velocity,v=4*s*s*plan.velocity;
  for(let i=0,j=0;i<routes.length;i+=4,j+=2){
    const x=(routes[i]*(1-t)+routes[i+2]*t+u*((1-t)*start[j]-t*end[j])+v*bend[j])/pitch+w/2;
    const y=(routes[i+1]*(1-t)+routes[i+3]*t+u*((1-t)*start[j+1]-t*end[j+1])+v*bend[j+1])/pitch+h/2;
    const k=(x|0)+w*(y|0),dx=x-(x|0),dy=y-(y|0);
    field[k]+=(1-dx)*(1-dy);field[k+1]+=dx*(1-dy);
    field[k+w]+=(1-dx)*dy;field[k+w+1]+=dx*dy;
  }
}
function raster(a,w,h,pixels,level=0){
  for(let i=0;i<a.length;i++)pixels[4*i+3]=a[i]>level?255:0;
  return regions(pixels,w,h);
}

function impulse(f,w,x,y,r,strength){
  for(let j=Math.max(0,Math.ceil(y-r));j<=Math.min(f.length/w-1,y+r);j++)
    for(let i=Math.max(0,Math.ceil(x-r));i<=Math.min(w-1,x+r);i++){
      const d=1-((x-i)**2+(y-j)**2)/(r*r);
      if(d>0)f[j*w+i]+=strength*d*d;
    }
}

function nearest(a,others){
  let x,y,best=Infinity;
  for(const other of others)for(const p of a.runs)for(const q of other.runs){
    const dy=(p.y-q.y)**2;
    if(dy>=best)continue;
    const l=Math.max(p.l,q.l),r=Math.min(p.r,q.r);
    const d=dy+Math.max(0,l-r)**2;
    if(d<best){x=(l+r)/2;y=(p.y+q.y)/2;best=d}
  }
  return [x,y,Math.sqrt(best)];
}
function control(f,regions,w,n,m,compression){
  const {ink,holes,rows}=regions;
  if(ink.length>n){
    ink.sort((a,b)=>b.area-a.area);
    for(let i=n;i<ink.length;i++){
      const a=ink[i];
      if(a.area<28){impulse(f,w,(a.l+a.r)/2,(a.b+a.t)/2,7,-4);continue}
      const [x,y,gap]=nearest(a,ink.slice(0,i));
      impulse(f,w,x,y,Math.max(8,gap*1.6),Math.min(11,3.8+gap*.6));
    }
  }
  if(holes.length>m){
    holes.sort((a,b)=>b.area-a.area);
    for(const a of holes.slice(m)){
      const [x,y,gap]=nearest(a,[rows[0][0].region]);
      if(a.area<Math.max(compression,gap*gap*1.75))impulse(f,w,(a.l+a.r)/2,(a.b+a.t)/2,Math.max(7,Math.sqrt(a.area)*1.5),5);
      else impulse(f,w,x,y,Math.max(8,gap*1.5),-Math.min(12,3+gap*.5));
    }
  }
}

function counter(a,w,size){
  const field=new Float32Array(size).fill(-1);
  for(const s of a.runs)field.fill(1,s.y*w+s.l,s.y*w+s.r+1);
  const d=new Float32Array(size);
  distance(field,w,d);
  return (x,y)=>{
    const u=a.l+x*(a.r-a.l),v=a.b+y*(a.t-a.b);
    const i=Math.floor(u),j=Math.floor(v),k=i+j*w;
    if(i<0||i>=w-1||k<0||k+w+1>=size)return -40;
    const dx=u-i,dy=v-j;
    return (1-dy)*((1-dx)*d[k]+dx*d[k+1])+dy*((1-dx)*d[k+w]+dx*d[k+w+1]);
  };
}

// A retained void is material too. Move the air and its enclosing layer
// together so a different gap cannot silently take ownership of the hole.
function retain(a,b,w,h){
  const A=counter(a,w,w*h),B=counter(b,w,w*h);
  return (field,t)=>{
    const u=1-t,l=u*a.l+t*b.l,r=u*a.r+t*b.r,y=u*a.b+t*b.b,z=u*a.t+t*b.t;
    const thickness=2.9+6.4*t*u;
    for(let j=Math.max(0,Math.floor(y)-14);j<=Math.min(h-1,z+14);j++)
      for(let i=Math.max(0,Math.floor(l)-14);i<=Math.min(w-1,r+14);i++){
        const s=(i-l)/Math.max(1,r-l),v=(j-y)/Math.max(1,z-y),k=j*w+i;
        const d=u*A(s,v)+t*B(s,v);
        field[k]=Math.min(-d,Math.max(field[k],d+thickness));
      }
  };
}
function fit(states,key){
  const first=states[0][key].length,last=states.at(-1)[key].length;
  const goal=new Int16Array(states.length).fill(Math.min(first,last));
  for(let n=Math.min(first,last)+1;n<=Math.max(first,last);n++){
    let cut=0,cost=0,best=Infinity;
    for(let i=0;i<states.length-1;i++){
      cost+=(states[i][key].length>=n)===(first>=n)?-1:1;
      if(cost<best){best=cost;cut=i}
    }
    for(let i=0;i<states.length;i++)if((i<=cut)===(first>=n))goal[i]++;
  }
  return goal;
}
function budget(states,key){
  const start=states[0][key].length,end=states.at(-1)[key].length;
  const goal=new Int16Array(states.length).fill(Math.min(start,end));
  for(let n=Math.min(start,end)+1;n<=Math.max(start,end);n++){
    const step=start>end?1:-1;
    for(let k=step>0?0:steps;states[k]?.[key].length>=n;k+=step)goal[k]++;
  }
  return goal;
}
// If every cross section already consists of a shell or a single
// interval, compress in the transverse direction. This keeps both sides
// of a collapsing loop attached, with no need to cut either side.
function compress(states,slices,area,w,h,scratch){
  const first=states[0],last=states[steps];
  if(first.ink.length!==1||last.ink.length!==1||first.holes.length+last.holes.length!==1)return;
  const [shell,solid]=first.holes.length?[first,last]:[last,first];
  const hole=shell.holes[0],a=shell.ink[0],b=solid.ink[0];
  if(hole.t-hole.b<.8*(a.t-a.b)||a.t!==b.t||a.b!==b.b)return;
  const span=state=>state.rows.map(row=>row.filter(r=>r.on));
  const A=span(shell),B=span(solid);
  if(B.filter(row=>row.length>1).length>(b.t-b.b)*.05||A.some(row=>row.length>2))return;
  const goal=first===shell?slices[steps]:slices[0];
  const core=B[Math.round((b.b+b.t)/2)][0],stem=(core.l+core.r)/2;
  const air=counter(hole,w,w*h),cx=(hole.l+hole.r)/2,cy=(hole.b+hole.t)/2;
  for(let k=1;k<steps;k++){
    const t=(first===shell?k:steps-k)/steps,u=1-t,f=slices[k];
    const sx=u,sy=1-t**3;
    f.fill(-20);
    for(let j=a.b;j<=a.t;j++){
      const left=u*A[j][0].l+t*core.l-.5;
      const right=u*A[j].at(-1).r+t*core.r+.5;
      const x=u*cx+t*stem;
      for(let i=0;i<w;i++){
        const d=air(.5+(i-x)/(sx*(hole.r-hole.l)),.5+(j-cy)/(sy*(hole.t-hole.b)));
        const stretch=t*t,p=stem+(i-x)/stretch,idx=j*w+Math.floor(p),v=p-Math.floor(p);
        const end=p<0||p>=w-1?-20:(1-v)*goal[idx]+v*goal[idx+1];
        f[j*w+i]=Math.min(Math.max(Math.min(i-left,right-i,j-a.b+.5,a.t-j+.5),end),-sx*d);
      }
    }
    distance(f,w,scratch);f.set(scratch);
    blur(f,w,h,scratch,.68+4*t*u);
    for(let i=0;i<6;i++)pressure(f,area[k]);
  }
  return true;
}

export function key(plan){
  // Bind fitted coefficients to the actual pixel assignment, including
  // its scale. An edited label or different transport gets its own solve.
  let id=2166136261;
  for(const word of new Uint32Array(plan.routes.buffer))id=Math.imul(id^word,16777619);
  return (id>>>0).toString(16);
}

export function strand(plan,weight=.35,sigmaScale=2.4,compression=115,velocity=1.2){
  plan={...plan,velocity};
  let radius=0;
  for(let i=0;i<plan.routes.length;i+=2)radius=Math.max(radius,Math.abs(plan.routes[i]));
  if(radius>212)return;
  const w=4*Math.ceil(radius/(2*pitch))+32,h=164;
  const size=w*h,pixels=new Uint8Array(4*size),scratch=new Float32Array(size);
  const slices=[],area=[],states=[],force=[];
  for(let k=0;k<=steps;k++){
    const t=k/steps,raw=new Float32Array(size),f=new Float32Array(size);
    deposit(plan,t,w,h,raw);
    const sigma=.7+sigmaScale*(4*t*(1-t))**.45;
    blur(raw,w,h,scratch,sigma);
    for(let i=0;i<size;i++)raw[i]=Math.min(35,raw[i])**.78;
    blur(raw,w,h,scratch,sigma*.85);
    area[k]=((1-t)*plan.areas[0]+t*plan.areas[1])/(pitch*pitch);
    threshold(raw,area[k]);distance(raw,w,f);
    slices.push(f);states.push(raster(f,w,h,pixels));force.push(new Float32Array(size));
  }
  if(compress(states,slices,area,w,h,scratch))return encode(slices,w,h,velocity);
  // Preserve surface that is already supported at both stops.
  for(let k=1;k<steps;k++){
    const t=k/steps,f=slices[k],u=4*t*(1-t)*weight;
    for(let i=0;i<size;i++){
      const a=slices[0][i],b=slices[steps][i];
      const prior=(1-t)*Math.max(-18,a)+t*Math.max(-18,b);
      f[i]+=u*(prior-f[i]);
    }
    for(let j=0;j<8;j++)pressure(f,area[k]);
    distance(f,w,scratch);
    f.set(scratch);
    states[k]=raster(f,w,h,pixels);
  }
  const holesA=states[0].holes,holesB=states[steps].holes;
  const pairs=holesA.flatMap(a=>holesB.map(b=>({a,b,d:(a.l+a.r-b.l-b.r)**2+(a.t+a.b-b.t-b.b)**2})));
  const pair=pairs.sort((a,b)=>a.d-b.d)[0];
  const move=pair&&retain(pair.a,pair.b,w,h);
  if(move)for(let k=1;k<steps;k++){
    move(slices[k],k/steps);states[k]=raster(slices[k],w,h,pixels);
  }
  const n=budget(states,'ink'),m=budget(states,'holes');
  const split=n[0]!==n[steps];
  if(split)for(let k=1;k<steps;k++)n[k]=(n[0]>1?steps-k:k)<29?1:2;
  for(let pass=0;pass<15;pass++){
    for(let k=1;k<steps;k++){
      force[k].fill(0);
      control(force[k],raster(slices[k],w,h,pixels),w,n[k],m[k],compression);
    }
    let prev=slices[0],temp=new Float32Array(size);
    for(let k=1;k<steps;k++){
      const f=slices[k],next=slices[k+1],a=force[k-1],b=force[k],c=force[k+1];
      for(let j=0;j<size;j++)
        temp[j]=.77*f[j]+.115*(prev[j]+next[j])+.2275*(a[j]+2*b[j]+c[j]);
      blur(temp,w,h,scratch,pass>7?.48:.62);
      pressure(temp,area[k]);
      if(pass%4===0){
        distance(temp,w,scratch);
        for(let j=0;j<size;j++)temp[j]=.5*(temp[j]+scratch[j]);
      }
      if(move)move(temp,k/steps);
      const old=prev;prev=f;slices[k]=temp;temp=k===1?new Float32Array(size):old;
    }
  }
  // Measure the continuous intervals, including between planned poses.
  // Choose monotone contact times closest to the relaxed geometry.
  const scan=new Float32Array(size),pump=new Float32Array(size);
  const samples=4;
  for(let pass=0;pass<8;pass++){
    const frames=[];
    for(let j=0;j<=steps*samples;j++){
      const k=Math.floor(j/samples),u=j/samples-k;
      if(u)for(let i=0;i<size;i++)scan[i]=(1-u)*slices[k][i]+u*slices[k+1][i];
      frames.push(raster(u?scan:slices[k],w,h,pixels));
    }
    const ink=fit(frames,'ink'),holes=fit(frames,'holes');
    for(const f of force)f.fill(0);
    let ok=true;
    for(let j=1;j<frames.length-1;j++){
      const r=frames[j];
      if(r.ink.length<=ink[j]&&r.holes.length<=holes[j])continue;
      ok=false;
      const k=Math.floor(j/samples),u=j/samples-k;
      pump.fill(0);
      control(pump,r,w,ink[j],holes[j],compression);
      blur(pump,w,h,scratch,1.1);
      const f=force[k],g=force[k+1];
      for(let i=0;i<size;i++){
        f[i]+=(1-u)*pump[i];g[i]+=u*pump[i];
      }
    }
    if(ok)break;
    for(let k=1;k<steps;k++){
      const f=slices[k],a=force[k-1],b=force[k],c=force[k+1];
      for(let i=0;i<size;i++)f[i]+=Math.max(-2,Math.min(2,.13*(a[i]+2*b[i]+c[i])));
      pressure(f,area[k]);
    }
  }
  // Once separated, resolve pressure on each child independently.
  // Reserve a subpixel area margin during travel. Return to the exact
  // native cross section as the endpoint comes to rest.
  let child;
  if(split){
    const from=n[0]>1?0:steps;
    const small=states[from].ink.slice().sort((a,b)=>a.area-b.area)[0];
    const floor=small.area;
    child=[(small.l+small.r-w)*pitch/2,(small.b+small.t-h)*pitch/2,
      (small.r-small.l+1)*pitch/2,(small.t-small.b+1)*pitch/2];
    for(let k=from===0?1:steps-1;k>0&&k<steps;k+=from===0?1:-1){
      const f=slices[k],parts=raster(f,w,h,pixels).ink.sort((a,b)=>a.area-b.area);
      if(parts.length!==2)break;
      const reserve=1.105;
      if(parts[0].area>=floor*reserve)continue;
      const mask=force[k].fill(-1);
      for(const row of parts[0].runs)mask.fill(1,row.y*w+row.l,row.y*w+row.r+1);
      distance(mask,w,scratch);
      const fraction=parts[0].area/area[k];
      for(let j=0;j<size;j++)mask[j]=Math.max(0,Math.min(1,(scratch[j]+4)/3))-fraction;
      for(let iter=0;iter<3;iter++){
        let mass=0,slope=0;
        for(let j=0;j<size;j++)if(mask[j]>0){
          mass+=Math.min(1,Math.max(0,.5+f[j]/2));
          if(Math.abs(f[j])<1)slope+=mask[j]/2;
        }
        const amount=Math.max(0,Math.min(.4,(floor*reserve-mass)/Math.max(1,slope)));
        for(let j=0;j<size;j++)f[j]+=amount*mask[j];
        pressure(f,area[k]);
      }
    }
  }
  return {...encode(slices,w,h,velocity),child};
}
function encode(slices,w,h,velocity){
  const size=w*h;
  const data=new Uint8Array(size*slices.length);
  for(let k=0;k<=steps;k++){
    const f=slices[k];
    for(let i=0;i<size;i++)data[k*size+i]=Math.min(255,Math.max(0,Math.round(127.5+f[i]*15)));
  }
  // Bound surface speed through a pinch. Allocate more of the eased
  // clock to intervals that sweep unusually large amounts of coverage.
  const swept=new Float32Array(steps),time=new Float32Array(steps+1);
  let total=0;
  for(let k=0;k<steps;k++){
    let d=0;
    for(let i=0;i<size;i++)d+=Math.abs(Math.max(-1,Math.min(1,slices[k][i]))-
                                        Math.max(-1,Math.min(1,slices[k+1][i])));
    swept[k]=d;total+=d;
  }
  for(let k=0;k<steps;k++){
    const average=(swept[Math.max(0,k-1)]+2*swept[k]+swept[Math.min(k+1,steps-1)])/4;
    time[k+1]=time[k]+.55/steps+.45*average/Math.max(1,total);
  }
  time[steps]=1;
  return {w,h,pitch,steps,data,velocity,time};
}
