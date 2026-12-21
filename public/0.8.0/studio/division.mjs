// A pair of complementary half profiles shares a seam on the YZ plane.
// Integrate the actual triangles, including their polygonal approximation
// to the circular sections. The shared cap at x=0 contributes zero volume.
export function content(p,solid){
  let total=0;
  function face(i,j,k){
    const x=p[i],y=p[i+1],z=p[i+2];
    const a=p[j]-x,b=p[j+1]-y,c=p[j+2]-z;
    const d=p[k]-x,e=p[k+1]-y,f=p[k+2]-z;
    return solid?x*(b*f-c*e)+y*(c*d-a*f)+z*(a*e-b*d):a*e-b*d;
  }
  for(let i=0;i<p.length;i+=40)total+=face(i,i+10,i+30)+face(i,i+30,i+20);
  return Math.abs(total)/(solid?6:2);
}
const ease=u=>u<=0?0:u>=1?1:u*u*(3-2*u);
// Contact fraction, two travel coefficients and neck timing bias.
export const splitTiming=[.23875,-.15,.0875,.6375];
const separation=(s,a,b)=>s**3*(6-8*s+3*s*s+(1-s)*(a+b*(1-s)));
export function division(a,b,solid,smooth2D=false){
  if(a.length!==b.length||a.length%40)return;
  const reverse=b[0]===0;
  const [whole,part]=reverse?[b,a]:[a,b];
  const gap=part[0];
  if(whole[0]!==0||Math.abs(whole[1])<1e-6||!gap||part[1]!==0||part[2]!==0)return;
  for(let i=0;i<a.length;i+=10){
    if(whole[i]*gap<0||(part[i]-gap)*gap<0)return;
  }
  const start=content(whole,solid),end=content(part,solid);
  if(!start||!end)return;
  // Distance travelled by the boundary relative to the final translation
  // determines contact. A longer free path leaves more time for travel.
  let travel=0;
  for(let i=0;i<a.length;i+=10)
    travel=Math.max(travel,Math.hypot(part[i]-gap-whole[i],part[i+1]-whole[i+1],part[i+2]-whole[i+2]));
  const [when,alpha,beta,bias]=Array.isArray(smooth2D)?smooth2D:[.32,0,0,0];
  const contact=smooth2D ? when : travel/(travel+Math.abs(gap));
  const first=solid?0:perimeter(whole)/Math.sqrt(start);
  const last=solid?0:perimeter(part)/Math.sqrt(end);
  function sample(t,out){
    if(t===0||t===1){
      const src=t===0?a:b;
      for(let i=0;i<out.length;i+=10)out.set(src.subarray(i,i+3),i);
      return;
    }
    const u=reverse?1-t:t;
    const s=Math.max(0,(u-contact)/(1-contact));
    const r=Math.min(1,u/contact);
    const phase=ease(r)+bias*r*r*(1-r)**2;
    const offset=gap*(smooth2D?separation(s,alpha,beta):ease(s));
    const target=start+(end-start)*u;
    function profile(s){
      for(let i=0;i<out.length;i+=10){
        out[i]=whole[i]+s*(part[i]-gap-whole[i]);
        for(let k=i+1;k<=i+2;k++){
          // Blend squared transverse distances. Their slopes vanish at a
          // smooth tip, giving the joined boundary a common tangent.
          const x=whole[k],y=part[k];
          out[k]=x*y<0?x+s*(y-x):Math.sign(x||y)*Math.sqrt((1-s)*x*x+s*y*y);
        }
      }
      const scale=(target/content(out,solid))**(solid?1/3:1/2);
      for(let i=0;i<out.length;i+=10){
        out[i]=offset+out[i]*scale;out[i+1]*=scale;out[i+2]*=scale;
      }
    }
    if(solid||phase===0||phase===1){profile(phase);return}
    // At fixed area only the exposed boundary counts, never the seam.
    // Invert its measured length instead of prescribing a neck radius.
    const wanted=(first+(last-first)*phase)*Math.sqrt(target);
    let lo=0,hi=1;
    for(let i=0;i<22;i++){
      const s=(lo+hi)/2;
      profile(s);
      if((perimeter(out)-wanted)*(last-first)<0)lo=s;else hi=s;
    }
  }
  return Object.assign(sample,{contact});
}

export function perimeter(p){
  let length=0;
  for(let i=0;i<p.length;i+=40)for(const j of [i,i+10])
    length+=Math.hypot(p[j+20]-p[j],p[j+21]-p[j+1]);
  return length;
}

export function gridStride(grid){
  let stride=40;
  while(stride<grid.length && [0,1,2].every(k=>grid[stride+k]===grid[stride-30+k]))stride+=40;
  return stride;
}

// Keep every existing cell intact when a denser surface needs additional
// rows or columns. Insert zero-width cells along the shared edges. A flat
// array resample would turn the entire saddle into one line at the seam.
export function expandGrid(source,layout){
  const cols=gridStride(source)/40,rows=source.length/(40*cols);
  const width=gridStride(layout)/40,height=layout.length/(40*width);
  const out=new Float32Array(layout.length);
  for(let v=0;v<height;v++)for(let u=0;u<width;u++){
    const x=Math.floor(u*cols/width),y=Math.floor(v*rows/height);
    const dx=Math.floor((u+1)*cols/width)-x,dy=Math.floor((v+1)*rows/height)-y;
    const dest=40*(v*width+u);
    for(let i=0;i<4;i++){
      const right=(i&1)&&dx?1:0,top=(i&2)&&dy?1:0;
      const col=x+right*(dx-1),row=y+top*(dy-1);
      const index=40*(row*cols+col)+10*(right+2*top);
      out.set(source.subarray(index,index+10),dest+i*10);
    }
  }
  return out;
}

// A material half has one centroid trajectory, even while the seam is
// closed. Project each profile onto its area and first moment. The two
// scales have a fixed product, leaving no independent shrink animation.
export function transportHalf(a,b,left,right,power=1.5,span=.15){
  const reverse=b[0]===0;
  const [whole,part]=reverse?[b,a]:[a,b];
  const [start,end]=reverse?[right,left]:[left,right];
  const gap=part[0],travel=end.x-start.x;
  const pivot=1-gap/travel;
  if(!(pivot>0&&pivot<1&&start.area>0&&end.area>0))return;
  // Integrate a smoothstep across the contact neighborhood. Offset,
  // velocity and acceleration match the free translation at release.
  const width=Math.min(pivot,1-pivot)*span,contact=pivot-width;
  function sample(t,out){
    const u=reverse?1-t:t;
    if(u<=0||u>=1){
      const src=u<=0?whole:part;
      for(let i=0;i<out.length;i+=10)out.set(src.subarray(i,i+3),i);
      return;
    }
    const r=Math.min(1,u/contact),z=(u-contact)/(2*width);
    const offset=z<=0?0:z>=1?travel*(u-pivot):travel*width*z**3*(2-z);
    const neck=(1-r)**3*(1+2*r);
    const s=1-neck*neck,weight=neck**power;
    for(let i=0;i<out.length;i+=10){
      out[i]=whole[i]+s*(part[i]-gap-whole[i]);
      const y=whole[i+1],v=part[i+1];
      out[i+1]=y*v<0?y+s*(v-y):Math.sign(y||v)*(weight*Math.abs(y)**power+(1-weight)*Math.abs(v)**power)**(1/power);
      out[i+2]=0;
    }
    let area2=0,moment=0;
    function triangle(i,j,k){
      const x=out[i],y=out[i+1];
      const d=Math.abs((out[j]-x)*(out[k+1]-y)-(out[k]-x)*(out[j+1]-y));
      area2+=d;moment+=d*(x+out[j]+out[k]);
    }
    for(let i=0;i<out.length;i+=40){
      triangle(i,i+10,i+30);triangle(i,i+30,i+20);
    }
    const sx=(start.x+u*travel-offset)*3*area2/moment;
    const sy=2*(start.area+u*(end.area-start.area))/(area2*sx);
    for(let i=0;i<out.length;i+=10){
      out[i]=offset+out[i]*sx;out[i+1]*=sy;
    }
  }
  return Object.assign(sample,{contact});
}
