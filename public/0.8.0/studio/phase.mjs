// Plan in eased progress s. In physical time q, ds/dq is the triangular
// speed law. The residual is measured relative to the endpoint chord.
// Translating all occupied samples by d gives sum(w * |d|²) = mass * |d|².
// Reduce that term once instead of looping over pixels at every iteration.
const time = s => s < .5 ? Math.sqrt(s/2) : 1-Math.sqrt((1-s)/2);

function rows(n){
  const q=Array.from({length:n+1},(_,i)=>time(i/n));
  const terms=[];
  function add(i,weights,scale){
    terms.push({i,c:weights.map(w=>w*scale)});
  }
  for(let i=1;i<=n;i++){
    const dt=q[i]-q[i-1];
    if(i<n)add(i,[1],1);
    add(i-1,[-1,1],.17/dt);
    if(i<n){
      const next=q[i+1]-q[i];
      add(i-1,[1/dt,-1/dt-1/next,1/next],.012*2/(dt+next));
    }
  }
  return terms;
}

export function phaseFit(seed,tracks,overlap){
  if(seed.length<=2)return seed;
  const count=seed[0].length;
  const stride=Math.ceil(24/(seed.length-1)),n=(seed.length-1)*stride;
  const frames=Array.from({length:n+1},(_,i)=>{
    const k=Math.min(seed.length-2,Math.floor(i/stride)),s=i/stride-k;
    return seed[k].map((p,j)=>{
      const b=seed[k+1][j];
      const blend=(v,w)=>v.map((x,d)=>x+(w[d]-x)*s);
      return {center:blend(p.center,b.center),half:blend(p.half,b.half)};
    });
  });
  const terms=rows(n);
  const meanMass=tracks.reduce((s,t)=>s+(t.mass||1),0)/count;
  const states=tracks.map(({a,b,mass,travel},j)=>{
    const size=Math.max(1e-6,travel??Math.hypot(...a.center.map((x,d)=>x-b.center[d])),...a.half,...b.half);
    const weight=.5+.5*(mass||1)/meanMass;
    const goal=frames.map((_,i)=>a.center.map((x,d)=>x+(b.center[d]-x)*i/n));
    const residual=frames.map((f,i)=>f[j].center.map((x,d)=>(x-goal[i][d])/size));
    return {weight,goal,residual,size};
  });
  // Each scalar row contributes r² + 2r⁴. Use a damped diagonal Newton
  // step. Alternating the sweep order lets both sides of a conflict move.
  const incident=Array.from({length:n+1},()=>[]);
  for(const term of terms)term.c.forEach((v,k)=>incident[term.i+k].push({...term,v}));
  function allowed(i,j){
    for(let k=0;k<count;k++){
      if(k===j)continue;
      for(let leg=i-1;leg<=i;leg++){
        if(exempt[leg][j*count+k])continue;
        const a=frames[leg],b=frames[leg+1];
        if(overlap(a[j],b[j],a[k],b[k]))return false;
      }
    }
    return true;
  }
  // Existing contact at a split or join may persist. Never introduce
  // contact on a previously separated interval, even between knots.
  const exempt=frames.slice(1).map((b,i)=>{
    const a=frames[i],flags=new Uint8Array(count*count);
    for(let j=0;j<count;j++)for(let k=0;k<j;k++)
      if(overlap(a[j],b[j],a[k],b[k]))flags[j*count+k]=flags[k*count+j]=1;
    return flags;
  });
  for(let pass=0;pass<40;pass++){
    for(let l=1;l<n;l++){
      const i=pass%2?n-l:l;
      for(let z=0;z<count;z++){
        const j=pass%2?count-z-1:z;
        const {residual:r,size,goal,weight}=states[j];
        const point=frames[i][j].center;
        for(let d=0;d<point.length;d++){
          let gradient=0,curvature=0;
          for(const {i:start,c,v} of incident[i]){
            let e=0;
            for(let k=0;k<c.length;k++)e+=c[k]*r[start+k][d];
            gradient+=v*e*(weight+4*e*e);
            curvature+=v*v*(weight+12*e*e);
          }
          if(Math.abs(gradient)<1e-8)continue;
          const old=point[d],step=-gradient/curvature;
          for(let factor=1;factor>=1/32;factor*=.5){
            const next=r[i][d]+factor*step;
            point[d]=goal[i][d]+size*next;
            if(allowed(i,j)){r[i][d]=next;break}
            point[d]=old;
          }
        }
      }
    }
  }
  return frames;
}

// Compare complete routes in presentation time. Normalizing arc length
// separately for every body prevents a fast outlier from hiding behind
// lots of stationary ink. Include turns even at constant speed.
export function phaseLoss(sample,tracks){
  const n=64;
  const target=Array.from({length:n+1},(_,i)=>i<n/2?2*(i/n)**2:1-2*(1-i/n)**2);
  const frames=target.map(sample);
  const penalty=r=>r*r+2*r**4;
  let total=0,worst=0;
  tracks.forEach(({a,b,shift,drift},j)=>{
    const motion=a.center.map((_,k)=>(drift?.[k]??0)+(shift?shift[1][k]-shift[0][k]:0));
    const pos=frames.map((f,i)=>f[j].center.map((x,k)=>x+target[i]*motion[k]));
    const delta=pos.at(-1).map((x,k)=>x-pos[0][k]);
    const unit=Math.max(1e-6,Math.hypot(...delta),...a.half,...b.half);
    const v=pos.slice(1).map((p,i)=>p.map((x,k)=>x-pos[i][k]));
    const lengths=v.map(u=>Math.hypot(...u));
    const length=lengths.reduce((x,y)=>x+y,0);
    if(length<unit*1e-6)return;
    let sum=0,arc=0;
    for(let i=0;i<n;i++){
      const dt=target[i+1]-target[i];
      arc+=lengths[i]/length;
      const confidence=Math.min(1,length/unit);
      sum+=penalty(confidence*(arc-target[i+1]))+penalty(confidence*.4*n*(lengths[i]/length-dt));
      for(let k=0;k<delta.length;k++){
        sum+=penalty((pos[i][k]-pos[0][k]-target[i]*delta[k])/unit);
        const dv=v[i][k]-dt*delta[k];
        sum+=penalty(.12*n*dv/unit);
        if(i)sum+=penalty(.004*n*n*(dv-v[i-1][k]+(target[i]-target[i-1])*delta[k])/unit);
      }
    }
    total+=sum;worst=Math.max(worst,sum);
  });
  return (total+worst)/n;
}
