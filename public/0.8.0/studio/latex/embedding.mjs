export const mix=(a,b,t)=>a+(b-a)*t;
export function bounds(points){
  const x=points.map(p=>p[0]),y=points.map(p=>p[1]);
  return [Math.min(...x),Math.min(...y),Math.max(...x),Math.max(...y)];
}
export function fit(points,box){
  const from=bounds(points);
  return points.map(p=>p.map((x,i)=>mix(box[i],box[i+2],(x-from[i])/(from[i+2]-from[i]))));
}

// Cyclic dynamic time warping. A horizontal or vertical step duplicates a
// corner in one endpoint. Its incident edge then has zero length there.
export function match(a,b){
  let best=Infinity, pairs;
  for(let offset=0;offset<b.length;offset++){
    const rows=[];
    for(const [i,p] of a.entries()){
      const row=[];
      for(let j=0;j<b.length;j++){
        const q=b[(j+offset)%b.length];
        const prev=[rows[i-1]?.[j-1],rows[i-1]?.[j],row[j-1]]
          .filter(Boolean).sort((x,y)=>x.cost-y.cost)[0];
        row.push({p,q,prev,cost:(prev?.cost??0)+(p[0]-q[0])**2+(p[1]-q[1])**2});
      }
      rows.push(row);
    }
    let node=rows.at(-1).at(-1);
    if(node.cost>=best)continue;
    best=node.cost;pairs=[];
    for(;node;node=node.prev)pairs.unshift([node.p,node.q]);
  }
  return pairs;
}

// Both patches use the same fixed fan throughout. The closing chords
// coincide until the pinch, then each becomes a zero-length edge.
export function divide(t,pinch){
  const angle=Math.PI/2*(1+Math.min(1,t/pinch));
  const gap=.24*Math.max(0,(t-pinch)/(1-pinch));
  return [-1,1].map(side=>Array.from({length:65},(_,i)=>{
    const a=angle*(i/32-1);
    return [side*(gap+Math.cos(a)-Math.cos(angle)),side*Math.sin(a)];
  }));
}

// Squared Euclidean distance via lower envelopes of parabolas on each axis.
export function distance(mask,n,seed){
  const d=Float32Array.from(mask,v=>v===seed?0:4*n*n);
  const v=new Int32Array(n),z=new Float64Array(n+1),f=new Float64Array(n);
  for(const stride of [1,n])for(let i=0;i<n;i++){
    const start=stride===1?i*n:i;
    for(let j=0;j<n;j++)f[j]=d[start+j*stride];
    let k=0;
    v[0]=0;z[0]=-Infinity;z[1]=Infinity;
    for(let q=1;q<n;q++){
      let s;
      while(true){
        const p=v[k];
        s=(f[q]-f[p]+q*q-p*p)/(2*(q-p));
        if(s>z[k])break;
        k--;
      }
      v[++k]=q;z[k]=s;z[k+1]=Infinity;
    }
    k=0;
    for(let q=0;q<n;q++){
      while(z[k+1]<q)k++;
      d[start+q*stride]=f[v[k]]+(q-v[k])**2;
    }
  }
  return d;
}

// Cache a separable low-pass version. Smoothing commutes with the blend.
function smooth(d,n){
  const radius=Math.round(n/24);
  for(const stride of [1,n]){
    const out=new Float32Array(d.length);
    for(let i=0;i<n;i++){
      const start=stride===1?i*n:i;
      const at=q=>d[start+stride*Math.max(0,Math.min(n-1,q))];
      let sum=0;
      for(let j=-radius;j<=radius;j++)sum+=at(j);
      for(let j=0;j<n;j++){
        out[start+j*stride]=sum/(2*radius+1);
        sum+=at(j+radius+1)-at(j-radius);
      }
    }
    d=out;
  }
  return d;
}

export function field(mask,n){
  const outside=distance(mask,n,1),inside=distance(mask,n,0);
  let area=0;
  for(let i=0;i<mask.length;i++){
    area+=mask[i];
    outside[i]=mask[i] ? .5-Math.sqrt(inside[i]):Math.sqrt(outside[i])-.5;
  }
  return {d:outside,area,soft:smooth(outside,n)};
}

// Choose the level whose sublevel set contains the requested ink mass.
// Interpolate within the crossing bin for smoothly varying pixel coverage.
export function interpolate(a,b,t,correct){
  const d=new Float32Array(a.d.length), bins=new Uint32Array(8193);
  for(let i=0;i<d.length;i++){
    const value=mix(a.d[i],b.d[i],t);
    d[i]=correct?mix(value,mix(a.soft[i],b.soft[i],t),4*t*(1-t)):value;
    bins[Math.max(0,Math.min(8192,4096+Math.round(d[i]*16)))]++;
  }
  let level=0;
  if(correct&&t>0&&t<1){
    let target=mix(a.area,b.area,t),i=0;
    while(target>bins[i])target-=bins[i++];
    level=(i-4096+target/bins[i]-.5)/16;
  }
  return {d,level};
}
