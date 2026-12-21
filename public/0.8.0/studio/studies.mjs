import {curvature} from './curvature.mjs';
// Occupancy on parallel scan lines. A positive sample is one interval of
// material. Negative samples store clearance through a gap. Interpolating
// the signed square lets a neck close continuously at zero thickness.
import {labelAppearance} from './glyphs.mjs';

const N=1024,step=2/(N-1);
const gold=[1,.64,.24,1],mint=[.22,.86,.68,1],blue=[.21,.73,1,1];
function disks(n){
  const r=1.05/Math.sqrt(n),pitch=2*r+.43,span=r+(n-1)*pitch/2;
  return {span,color:n===1?gold:n===2?mint:blue,at:u=>{
    const x=u*span;
    let h=-Infinity;
    for(let i=0;i<n;i++)h=Math.max(h,r*r-(x-(i-(n-1)/2)*pitch)**2);
    return [0,h];
  }};
}
function graph(fn,color){
  return {span:2.45,color,at:u=>[fn(u),.055**2]};
}
// Native VKF LaTeX supplies an endpoint mask. Only occupied spans survive
// this adapter. No font identity or glyph correspondence enters the plan.
async function notation(text,vertical){
  const {paths}=await labelAppearance({text,font_size:52});
  const a=vertical?1:0,b=1-a;
  const extent=k=>{const values=paths.flat().map(p=>p[k]);return [Math.min(...values),Math.max(...values)]};
  const [lo,hi]=extent(a),[bottom,top]=extent(b),scale=3.1/Math.max(hi-lo,top-bottom);
  const spans=paths.map(path=>{
    const x=path.map(p=>p[a]),y=path.map(p=>p[b]);
    return [Math.min(...x),Math.max(...x),Math.min(...y),Math.max(...y)];
  });
  return {span:(hi-lo)*scale/2,color:gold,at:u=>{
    const x=(lo+hi+u*(hi-lo))/2;
    let low=Infinity,high=-Infinity,gap=Infinity;
    for(const [l,r,d,h] of spans){
      gap=Math.min(gap,Math.max(l-x,x-r));
      if(x>=l&&x<=r){low=Math.min(low,d);high=Math.max(high,h)}
    }
    if(low>high)return [0,-((gap*scale)**2)];
    return [(low+high-bottom-top)*scale/2,((high-low)*scale/2)**2];
  }};
}
export async function studies(base){
  const eq=await notation('$$=$$',true);
  const one=disks(1),two=disks(2),three=disks(3);
  const states=[
    ['Two disks',two],['One disk',one],['Three disks',three],['One disk',one],
    ['Vertical pair',{...two,vertical:true}],['LaTeX =',{...eq,vertical:true}],
    ['Two disks',{...two,vertical:true}],['One disk',one],
    ['Sine',graph(x=>.84*Math.sin(Math.PI*1.5*x),blue)],
    ['Parabola',graph(x=>1.9*x*x-.85,mint)],
    ['One disk',one],['Four disks',disks(4)],['Two disks',two],['Four disks',disks(4)],
  ];
  return states.map(([view_name,profile])=>({...base,view_name,view_title:'',texts:[],profile}));
}

function sample(profile){
  return Array.from({length:N},(_,i)=>profile.at(i*step-1));
}
// If each component survives, align its occupied interval before
// deforming it. Otherwise a wide bar can reappear as a ledge on a disk.
function runs(p){
  const out=[];
  for(let i=0;i<N;i++){
    if(p[2*i+1]<=0)continue;
    if(!i||p[2*i-1]<=0)out.push([i,i]);
    else out.at(-1)[1]=i;
  }
  return out;
}
function aligned(left,right){
  const l=runs(left),r=runs(right),count=Math.min(l.length,r.length);
  if(count<2)return;
  // Match persistent gaps first. Additional divisions happen inside an
  // existing region. Never close a gap just to reopen it farther along.
  const groups=list=>Array.from({length:count},(_,i)=>[
    list[Math.round(i*list.length/count)][0],
    list[Math.round((i+1)*list.length/count)-1][1]
  ]);
  const a=groups(l),b=groups(r);
  function read(p,[l,r],u,k){
    const x=l+u*(r-l),j=Math.floor(x);
    return p[2*j+k]+(x-j)*(p[2*Math.min(r,j+1)+k]-p[2*j+k]);
  }
  return (t,mix)=>{
    const row=new Float32Array(2*N);
    for(let i=1;i<row.length;i+=2)row[i]=-1;
    for(let j=0;j<a.length;j++){
      const lo=mix(a[j][0],b[j][0]),hi=mix(a[j][1],b[j][1]);
      for(let i=Math.ceil(lo);i<=hi;i++){
        const u=(i-lo)/(hi-lo||1);
        for(let k=0;k<2;k++)row[2*i+k]=mix(read(left,a[j],u,k),read(right,b[j],u,k));
      }
    }
    return row;
  };
}
function moments(p,span){
  let area=0,x=0,y=0,length=0,previous=0;
  const dx=span*step;
  for(let i=0;i<N;i++){
    const c=p[2*i],h=Math.sqrt(Math.max(0,p[2*i+1]));
    const mass=h*dx*(i===0||i===N-1?1:2);
    area+=mass;x+=mass*(i*step-1)*span;y+=mass*c;
    if(i&&(h||previous)){
      const dc=c-p[2*i-2],dh=h-previous;
      length+=Math.hypot(dx,dc+dh)+Math.hypot(dx,dc-dh);
    }
    if(!i||i===N-1)length+=2*h;
    previous=h;
  }
  return [area,length,x/area,y/area];
}
// Implicit surface tension on the two free boundaries c(x) ± h(x).
// Minimize perimeter plus squared displacement from the transported ink.
// A pressure multiplier enforces the area of each connected liquid region.
// The signed support fixes contact events, so no mass jumps across dry gaps.
export function relax(p,span,t,gain=1){
  if(t<=0||t>=1)return;
  const dx=span*step,original=new Float64Array(N),height=new Float64Array(N);
  const upper=new Float64Array(N),sol=new Float64Array(N),response=new Float64Array(N);
  for(let i=0;i<N;i++)height[i]=original[i]=Math.sqrt(Math.max(0,p[2*i+1]));
  for(const [lo,hi] of runs(p)){
    if(hi-lo<3)continue;
    let sum=0,length=0;
    for(let i=lo;i<=hi;i++){
      sum+=height[i];
      if(i===lo)continue;
      const dc=p[2*i]-p[2*i-2],dh=height[i]-height[i-1];
      length+=(Math.hypot(dx,dc+dh)+Math.hypot(dx,dc-dh))/2;
    }
    // A/P supplies the intrinsic length scale. Endpoint constraints turn
    // off relaxation continuously. Both playback directions solve identically.
    const scale=sum*dx/(length+height[lo]+height[hi]);
    // The local capillary length is limited by the narrowest throat.
    // Its diffusion time falls to zero continuously at first contact.
    let throat=Infinity;
    for(let i=lo+1;i<hi;i++)
      if(height[i]<=height[i-1]&&height[i]<=height[i+1]&&
         (height[i]<height[i-1]||height[i]<height[i+1]))throat=Math.min(throat,height[i]);
    const tau=gain*4*t*(1-t)*(scale/dx)**2/(1+(scale/throat)**4);
    const flux=z=>z/Math.sqrt(1+z*z);
    const weight=i=>{
      const dc=(p[2*i+2]-p[2*i])/dx,dh=(height[i+1]-height[i])/dx;
      return tau*(Math.abs(dh)<1e-8?(1+dc*dc)**-1.5:(flux(dc+dh)-flux(dc-dh))/(2*dh));
    };
    for(let pass=0;pass<6;pass++){
      // Lag the nonlinear curvature weights, then solve the tridiagonal
      // systems for free motion and unit pressure in one sweep.
      let l=weight(lo);
      upper[lo]=0;sol[lo]=height[lo];response[lo]=0;
      for(let i=lo+1;i<hi;i++){
        // Narrow passages have high hydraulic resistance. Keep a new
        // contact from instantly equilibrating an entire component.
        const resistance=1+(scale/original[i])**4;
        const r=weight(i),inv=1/(resistance+l+r-l*upper[i-1]);
        upper[i]=r*inv;sol[i]=(resistance*original[i]+l*sol[i-1])*inv;
        response[i]=(1+l*response[i-1])*inv;l=r;
      }
      sol[hi]=height[hi];response[hi]=0;
      let deficit=0,capacity=0;
      for(let i=hi-1;i>lo;i--){
        sol[i]+=upper[i]*sol[i+1];response[i]+=upper[i]*response[i+1];
        deficit+=original[i]-sol[i];capacity+=response[i];
      }
      const pressure=deficit/capacity;
      for(let i=lo+1;i<hi;i++)height[i]=Math.max(1e-9,sol[i]+pressure*response[i]);
    }
    for(let i=lo+1;i<hi;i++)p[2*i+1]=height[i]*height[i];
  }
}
// A heat step on the signed field reduces cusps before the zero set
// changes connectivity. A box cascade approximates Gaussian diffusion.
// Preserve the two exterior tips and the sign of persistent dry gaps.
function diffuse(row,strength,left,right){
  if(strength<=0)return;
  const n=Math.floor(strength),f=strength-n;
  let input=new Float64Array(N),out=new Float64Array(N);
  for(let i=0;i<N;i++)input[i]=row[2*i+1];
  for(let pass=0;pass<3;pass++){
    let sum=0;
    for(let j=-n;j<=n;j++)sum+=input[Math.abs(j)];
    for(let i=0;i<N;i++){
      const a=Math.abs(i-n-1),b=N-1-Math.abs(N-1-i-n-1);
      out[i]=(sum+f*(input[a]+input[b]))/(2*n+1+2*f);
      sum+=input[b]-input[Math.abs(i-n)];
    }
    [input,out]=[out,input];
  }
  for(let i=0;i<N;i++){
    const k=2*i+1;
    if(left[k]<=0&&right[k]<=0)continue;
    const u=Math.min(1,Math.min(i,N-1-i)/(3*strength));
    row[k]+=u*u*(3-2*u)*(input[i]-row[k]);
  }
}
export function studyPlan(a,b,arena){
  const p=a.profile,q=b.profile,vertical=!!(p.vertical||q.vertical);
  const left=sample(p).flat(),right=sample(q).flat();
  const transport=aligned(left,right);
  const count=Math.max(runs(left).length,runs(right).length);
  const start=moments(left,p.span),end=moments(right,q.span);
  const evaluate=(t,gain)=>{
    const mix=(x,y)=>x+t*(y-x),span=mix(p.span,q.span);
    const radius=transport?transport(t,mix):Float32Array.from(left,(v,i)=>mix(v,right[i]));
    if(!transport)diffuse(radius,gain*4*t*(1-t)*N/count,left,right);
    const [area]=moments(radius,span);
    const factor=mix(start[0],end[0])/area;
    for(let i=1;i<radius.length;i+=2)radius[i]*=factor*factor;
    relax(radius,span,t);
    const [mass,length,x,y]=moments(radius,span);
    const field={radius,span,vertical,x:vertical?y:x,y:vertical?x:y,
      metrics:[mass,length],color:p.color.map((v,k)=>mix(v,q.color[k]))};
    field.curve=curvature(field);
    return field;
  };
  // Choose one relaxation strength for the whole reversible trajectory.
  // Switching strength per frame would itself cause curvature discontinuities.
  const signature=field=>{
    const {square,total,peak,fourth}=field.curve;
    return [Math.sqrt(square/total),peak,(fourth/total)**.25,field.curve.width];
  };
  const initial=signature(evaluate(0,1)),final=signature(evaluate(1,1));
  const scale=initial.map((v,k)=>Math.max(v,final[k],1e-6));
  function loss(gain){
    let prev=initial,score=0;
    for(let i=1;i<=24;i++){
      const t=i/24,f=evaluate(t,gain),now=signature(f);
      for(let k=0;k<now.length;k++){
        const residual=(now[k]-initial[k]-t*(final[k]-initial[k]))/scale[k];
        const change=(now[k]-prev[k])/scale[k];
        score+=residual**2+residual**4+24*change**2+24*change**4;
      }
      prev=now;
    }
    return score;
  }
  let gain=0,best=Infinity;
  if(!transport&&runs(left).length!==runs(right).length){
    for(const trial of [0,.025,.05,.08,.12,.16]){
      const cost=loss(trial);
      if(cost<best){best=cost;gain=trial}
    }
  }
  const sampleAt=t=>({scene:a,arena,fields:[evaluate(t,gain)],objects:[],targets:[]});
  return Object.assign(sampleAt,{events:[],gain});
}
