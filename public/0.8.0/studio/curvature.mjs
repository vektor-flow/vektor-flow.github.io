// Measure signed turning per world length at a finite arc scale. The
// boundary is extracted independently for each frame. No point IDs persist.
export function curvature({radius:r,span}){
  let total=0,square=0,peak=0,fourth=0,width=Infinity,neck=Infinity;
  const n=span?r.length/2:r.length;
  function loop(points){
    const l=points.length;
    if(l<4)return;
    const s=new Float64Array(l+1);
    for(let i=0;i<l;i++){
      const a=points[i],b=points[(i+1)%l];
      s[i+1]=s[i]+Math.hypot(a[0]-b[0],a[1]-b[1]);
    }
    const length=s[l];
    if(length<1e-6)return;
    const samples=256,step=length/samples;
    let j=0;
    const p=Array.from({length:samples},(_,i)=>{
      const x=step*i;
      while(j+1<l&&s[j+1]<=x)j++;
      const a=points[j],b=points[(j+1)%l],t=(x-s[j])/(s[j+1]-s[j]||1);
      return [a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])];
    });
    // Feret width is translation invariant. Rotating the supporting lines
    // through half a turn also works for a concave outer boundary.
    for(let j=0;j<90;j++){
      const u=Math.cos(j*Math.PI/90),v=Math.sin(j*Math.PI/90);
      let lo=Infinity,hi=-Infinity;
      for(let i=0;i<samples;i++){
        const z=p[i][0]*u+p[i][1]*v;
        lo=Math.min(lo,z);hi=Math.max(hi,z);
      }
      width=Math.min(width,hi-lo);
    }
    for(let i=0;i<samples;i++){
      const a=p[(i+samples-4)%samples],b=p[i],c=p[(i+4)%samples];
      const u=b[0]-a[0],v=b[1]-a[1],x=c[0]-b[0],y=c[1]-b[1];
      const k=Math.atan2(u*y-v*x,u*x+v*y)/(4*step);
      total+=step;square+=k*k*step;fourth+=k**4*step;
      peak=Math.max(peak,Math.abs(k));
    }
  }
  if(span){
    const dx=2*span/(n-1);
    for(let i=0;i<n;){
      if(r[2*i+1]<=0){i++;continue}
      const top=[],bottom=[];
      for(;i<n&&r[2*i+1]>0;i++){
        const c=r[2*i],h=Math.sqrt(r[2*i+1]);
        top.push([dx*i,c+h]);bottom.push([dx*i,c-h]);
      }
      // Interior local minima only. The tip of a disk narrows to zero
      // but does not separate lobes. A body with no neck has no reading.
      for(let j=1;j<top.length-1;j++){
        const h=top[j][1]-bottom[j][1];
        if(h<top[j-1][1]-bottom[j-1][1]&&h<=top[j+1][1]-bottom[j+1][1])
          neck=Math.min(neck,h);
      }
      loop(top.concat(bottom.reverse()));
    }
  }else{
    loop(Array.from(r,(h,i)=>[h*Math.cos(i*2*Math.PI/n),h*Math.sin(i*2*Math.PI/n)]));
  }
  return {total,square,fourth,peak,width,neck};
}
export function curvatureStats(fields){
  let length=0,sum=0,peak=0,width=Infinity,neck=Infinity;
  for(const field of fields){
    const k=field.curve??curvature(field);
    width=Math.min(width,k.width);neck=Math.min(neck,k.neck);
    length+=k.total;sum+=k.square;peak=Math.max(peak,k.peak);
  }
  return {...(Number.isFinite(width)?{'Min width u':width}:{}),...(Number.isFinite(neck)?{'Neck width u':neck}:{}),'Curvature RMS':Math.sqrt(sum/(length||1)),'Peak curvature':peak};
}
