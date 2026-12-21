import {rigidXY} from './local.mjs';

// Test the least flexible model first. Distances are local to the body,
// so moving a long way never raises its temperature. Samples are the
// existing matched VKF domains. Reject a fit on its worst residual.
export function planarMotion(a,b,ceiling=500){
  const accept=(kelvin,sample)=>kelvin<=ceiling?{kelvin,sample}:null;
  if(!a.length||a.length!==b.length)return null;
  let x=0,y=0,u=0,v=0;
  const n=a.length/10;
  for(let i=0;i<a.length;i+=10){
    if(a[i+2]!==b[i+2])return null;
    x+=a[i]; y+=a[i+1]; u+=b[i]; v+=b[i+1];
  }
  x/=n;y/=n;u/=n;v/=n;
  const dx=u-x,dy=v-y;
  function fits(A,B,C,D){
    for(let i=0;i<a.length;i+=10){
      const p=a[i]-x,q=a[i+1]-y;
      if(Math.hypot(u+A*p+B*q-b[i],v+C*p+D*q-b[i+1])>1e-6*(1+Math.hypot(p,q)))return false;
    }
    return true;
  }
  function transform(matrix){
    return (t,out)=>{
      const [A,B,C,D]=matrix(t);
      for(let i=0;i<a.length;i+=10){
        const p=a[i]-x,q=a[i+1]-y;
        out[i]=x+t*dx+A*p+B*q;
        out[i+1]=y+t*dy+C*p+D*q;
      }
    };
  }
  if(fits(1,0,0,1))return accept(Math.hypot(dx,dy)<1e-7?0:100,transform(()=>[1,0,0,1]));
  if(ceiling<200)return null;
  const rigid=rigidXY(a,b);
  if(rigid)return accept(200,rigid.sample);
  if(ceiling<300)return null;
  let xx=0,xy=0,yy=0,xu=0,yu=0,xv=0,yv=0;
  for(let i=0;i<a.length;i+=10){
    const p=a[i]-x,q=a[i+1]-y,r=b[i]-u,s=b[i+1]-v;
    xx+=p*p;xy+=p*q;yy+=q*q;xu+=p*r;yu+=q*r;xv+=p*s;yv+=q*s;
  }
  const divisor=xx*yy-xy*xy;
  if(divisor>1e-10*(xx+yy)**2){
    const A=(xu*yy-yu*xy)/divisor,B=(yu*xx-xu*xy)/divisor;
    const C=(xv*yy-yv*xy)/divisor,D=(yv*xx-xv*xy)/divisor;
    const det=A*D-B*C;
    if(det>1e-8&&fits(A,B,C,D)){
      if(Math.abs(det-1)<2e-6&&Math.abs(A+D-2)<2e-6)
        return accept(300,transform(t=>[1+t*(A-1),t*B,t*C,1+t*(D-1)]));
      // Polar decomposition separates rotation from positive stretch.
      // Keep determinant on the same eased clock as area, even at 180°.
      const angle=Math.atan2(C-B,A+D),c=Math.cos(angle),s=Math.sin(angle);
      const p=c*A+s*C,q=c*B+s*D,r=c*D-s*B;
      return accept(Math.abs(det-1)<2e-6?300:400,transform(t=>{
        const l=1+t*(p-1),m=t*q,h=1+t*(r-1);
        const scale=Math.sqrt((1+t*(det-1))/(l*h-m*m));
        const co=scale*Math.cos(t*angle),si=scale*Math.sin(t*angle);
        return [co*l-si*m,co*m-si*h,si*l+co*m,si*m+co*h];
      }));
    }
  }
  // Existing non-affine morph owns the residual. Never silently enable
  // a deformation when a caller has set a lower ceiling.
  return accept(500,null);
}
