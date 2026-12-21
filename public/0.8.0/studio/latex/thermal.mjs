import {families} from './cohesion.mjs';
import {count,plan} from './transport.mjs';

const clamp=x=>Math.max(0,Math.min(1,x));
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const thresholds={Rigid:0,Bend:.16,Stretch:.32,Weld:.6,Open:.64,Merge:.72,Split:.76,Flow:.84};

// The October spanning tree cuts a cycle. Join its two coincident tips
// to recover the material path from the junction around the loop.
function ribbon([main,...branches]){
  let path=main.slice(),joins=[];
  for(const branch of branches){
    const tip=branch.at(-1),length=path.length;
    if(distance(tip,path[0])<2)path=[...branch.slice(0,-1),...path];
    else if(distance(tip,path.at(-1))<2)path=[...path,...branch.slice(0,-1).reverse()];
    if(path.length>length)joins.push(branch[0]);
  }
  if(distance(path[0],path.at(-1))<2)joins.push(path[0]);
  let total=0;
  const s=path.map((p,i)=>i?total+=distance(p,path[i-1]):0);
  const pts=[];
  for(let j=0,k=1;j<=128;j++){
    const u=j/128*total;
    while(k<s.length-1&&s[k]<u)k++;
    const t=(u-s[k-1])/Math.max(1e-6,s[k]-s[k-1]);
    pts.push(path[k-1].map((p,l)=>p+t*(path[k][l]-p)));
  }
  return {pts,joins};
}

function coordinates(points,curve){
  const u=new Float32Array(count),v=new Float32Array(count);
  const order=Uint32Array.from({length:count},(_,i)=>i);
  for(let i=0;i<count;i++){
    let best=Infinity;
    const x=points[i*2],y=points[i*2+1];
    for(let k=1;k<curve.length;k++){
      const a=curve[k-1],b=curve[k],dx=b[0]-a[0],dy=b[1]-a[1];
      const px=x-a[0],py=y-a[1],len2=dx*dx+dy*dy;
      const t=clamp((px*dx+py*dy)/Math.max(.00001,len2));
      const d=(px-t*dx)**2+(py-t*dy)**2;
      if(d<best){
        best=d;u[i]=k-1+t;v[i]=(py*dx-px*dy)/Math.sqrt(len2+.00001);
      }
    }
  }
  order.sort((i,j)=>u[i]-u[j]||v[i]-v[j]);
  // Pair equal masses across the normal of each narrow material strip.
  for(let j=0;j<count;j+=256)order.subarray(j,j+256).sort((a,b)=>v[a]-v[b]);
  return order;
}

function materialPath(left,right,a,b){
  const fit=q=>a.pts.reduce((s,p,i)=>s+distance(p,q[i])**2,0);
  if(fit(b.pts.slice().reverse())<fit(b.pts))b.pts.reverse();
  const A=coordinates(left.points,a.pts),B=coordinates(right.points,b.pts);
  const routes=new Float32Array(count*4),bend=new Float32Array(count*2);
  for(let j=0;j<count;j++){
    const i=A[j],k=B[j];
    routes[4*j]=left.points[2*i];routes[4*j+1]=left.points[2*i+1];
    routes[4*j+2]=right.points[2*k];routes[4*j+3]=right.points[2*k+1];
  }
  return {routes,bend,start:bend.slice(),end:bend.slice(),areas:[left.area,right.area],initialSpread:0,ribbon:true};
}

function touch(path,a,b){
  const heat=new Float32Array(count*2);
  const {routes:r}=path;
  const branches=a.bodies.length!==b.bodies.length;
  const opening=branches?a.bodies.length<b.bodies.length:a.holes>b.holes;
  const event=branches?(a.bodies.length>b.bodies.length?'Merge':'Split'):
    a.holes!==b.holes?(opening?'Open':'Weld'):'Bend';
  const joins=(opening?a:b).bodies.flatMap(body=>body?ribbon(body).joins:[]);
  // Compare local translation with the displacement of adjacent ink.
  // Large relative motion activates a change of neighbourhood locally.
  const grid=new Map();
  for(let pass=0;pass<2;pass++){
    for(let i=0;i<count;i++){
      const j=4*i,k=j+(opening?0:2);
      const x=r[k],y=r[k+1],dx=r[j+2]-r[j],dy=r[j+3]-r[j+1];
      const key=Math.floor(x/12)*256+Math.floor(y/12);
      if(!pass){
        if(!grid.has(key))grid.set(key,[0,0,0]);
        const cell=grid.get(key);
        cell[0]+=dx;cell[1]+=dy;cell[2]++;continue;
      }
      const [u,v,n]=grid.get(key);
      const strain=Math.hypot(dx-u/n,dy-v/n);
      const near=joins.some(p=>Math.hypot(p[0]-x,p[1]-y)<Math.max(22,1.8*p[2]));
      const local=branches?strain>9:near||(!joins.length&&strain>16);
      const kind=local&&event!=='Bend'?event:
        !path.ribbon&&event==='Bend'&&strain>18?'Flow':strain>4?'Stretch':strain>.25?'Bend':'Rigid';
      heat[2*i]=thresholds[kind]+Math.min(.11,strain*.008);
      // Neighbours moving farther relative to one another come into
      // contact later in a weld, and separate earlier in reverse.
      const contact=.5+.4*strain/(strain+10);
      heat[2*i+1]=local&&event!=='Bend'?(opening?1-contact:contact):.5;
    }
  }
  path.heat=heat;path.mode=event;
  return path;
}

export function thermalPlan(left,right){
  const scale=Math.sqrt(right.area/left.area);
  const offset=[right.points[0]-scale*left.points[0],right.points[1]-scale*left.points[1]];
  if(left.points.every((p,i)=>Math.abs(scale*p+offset[i%2]-right.points[i])<.001)){
    const routes=new Float32Array(count*4),bend=new Float32Array(count*2),heat=bend.slice();
    const rigid=Math.abs(scale-1)<.00001;
    for(let i=0;i<2*count;i++){
      const index=2*i-i%2;
      routes[index]=left.points[i];routes[index+2]=right.points[i];
      heat[i]=i%2?.5:rigid?0:thresholds.Bend;
    }
    return {routes,bend,start:bend.slice(),end:bend.slice(),areas:[left.area,right.area],
      initialSpread:0,heat,mode:rigid?'Rigid':'Scale',similarity:true};
  }
  const one=left.bodies.length===1&&right.bodies.length===1;
  if(one&&left.bodies[0]&&right.bodies[0]){
    const lower=materialPath(left,right,ribbon(left.bodies[0]),ribbon(right.bodies[0]));
    if(!breaks(lower,left,right))return touch(lower,left,right);
  }
  if(!one&&left.parts&&right.parts){
    const path=families(left,right);
    touch(path,left,right);
    if(left.parts.length===right.parts.length)path.mode='Reshape';
    for(let i=0;i<count;i++){
      const when=path.material[4*i+2];
      if(path.material[4*i+3]===-2){
        path.heat[2*i]=.06;path.heat[2*i+1]=.5;
      }else if(when>0){
        path.heat[2*i+1]=when;
        path.heat[2*i]=Math.max(path.heat[2*i],thresholds[path.mode]*path.material[4*i+3]);
      }
    }
    return path;
  }
  return touch(plan(left,right),left,right);
}
// Test the same displaced particles on a coarse grid before accepting a
// low-temperature path. A disconnected stroke needs a hotter operation.
function breaks(path,left,right){
  const w=384,h=144,field=new Float32Array(w*h),queue=new Int32Array(w*h);
  const {routes:r,start,end,bend}=path;
  const bound=Math.max(left.bodies.length,right.bodies.length);
  for(const t of [.22,.39,.5,.61,.78]){
    const s=t*(1-t);
    field.fill(0);
    for(let i=0;i<count;i++){
      const j=2*i,k=4*i;
      const x=w/2+(r[k]+t*(r[k+2]-r[k])+s*((1-4*s)*((1-t)*start[j]-t*end[j])+4*s*bend[j]))/3;
      const y=h/2+(r[k+1]+t*(r[k+3]-r[k+1])+s*((1-4*s)*((1-t)*start[j+1]-t*end[j+1])+4*s*bend[j+1]))/3;
      const u=x|0,v=y|0,n=u+w*v,dx=x-u,dy=y-v;
      field[n]+=(1-dx)*(1-dy);field[n+1]+=dx*(1-dy);
      field[n+w]+=(1-dx)*dy;field[n+w+1]+=dx*dy;
    }
    const cut=.23*count*9/((1-t)*left.area+t*right.area);
    // Estimate visible area independently of the conserved sample count.
    // Reject a fold that stacks material in a small patch of the field.
    let covered=0;
    for(const density of field)covered+=density>2*cut;
    const target=(1-t)*left.area+t*right.area;
    if(covered*9<target*.83||covered*9>target*1.35)return true;
    let regions=0;
    for(let k=0;k<field.length;k++){
      if(field[k]<cut)continue;
      let p=0,q=1;queue[0]=k;field[k]=0;
      while(p<q){
        const n=queue[p++];
        for(const m of [n-1,n+1,n-w,n+w])if(field[m]>=cut){field[m]=0;queue[q++]=m}
      }
      if(q>6&&++regions>bound)return true;
    }
  }
  return false;
}
