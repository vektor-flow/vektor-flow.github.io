export function scalar(n){
 let x=1;
 for(let i=0;i<n;i++){x=x*1.00000011920929+i*1e-7;if(x>1000)x-=999.5}
 return x;
}
export function vector(n){
 let x=1,y=2,z=3,w=4;
 for(let i=0;i<n;i++)[x,y,z,w]=[x*1.0000001+y*1e-6,y*.9999999-z*1e-6,z*1.0000002+w*1e-6,w*.9999998-x*1e-6];
 return x+y+z+w;
}
export function record(n){
 let x=1,y=2,vx=.01,vy=.02;
 for(let i=0;i<n;i++)[x,y,vx,vy]=[x+vx,y+vy,vx*.999999+y*1e-6,vy*.999998-x*1e-6];
 return x+y+vx+vy;
}
export function spectral(n){
 function mul(v,transpose){
  const out=new Float64Array(n);
  for(let i=0;i<n;i++){
   let total=0;
   for(let j=0;j<n;j++){const d=i+j;total+=(1/(d*(d+1)/2+(transpose?j:i)+1))*v[j]}
   out[i]=total;
  }
  return out;
 }
 let u=new Float64Array(n).fill(1),v;
 for(let k=0;k<10;k++){v=mul(mul(u,false),true);u=mul(mul(v,false),true)}
 let a=0,b=0;
 for(let i=0;i<n;i++){a+=u[i]*v[i];b+=v[i]*v[i]}
 return Math.sqrt(a/b);
}
