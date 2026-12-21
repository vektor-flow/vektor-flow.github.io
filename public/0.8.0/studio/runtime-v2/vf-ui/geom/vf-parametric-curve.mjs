import {relationExpression} from './vf-relation-expression.mjs?sha256=037c834c4beca7b8fd22d0d762b986698bb22abaeae18b462aa7757482879cfc';

// Each bound carries the range and upper bounds on |f'| and |f''|.
// The interpolation error on an interval of length h is at most h² max|f''|/8.
const scalar=x=>[x,x,0,0];
const magnitude=a=>Math.max(Math.abs(a[0]),Math.abs(a[1]));
function combine(op,a,b){
  if(op==='+' || op==='-')return op==='+'
    ? [a[0]+b[0],a[1]+b[1],a[2]+b[2],a[3]+b[3]]
    : [a[0]-b[1],a[1]-b[0],a[2]+b[2],a[3]+b[3]];
  if(op==='/')b=scalar(1/b[0]);
  const p=a[0]*b[0],q=a[0]*b[1],r=a[1]*b[0],s=a[1]*b[1];
  const x=magnitude(a),y=magnitude(b);
  return [Math.min(p,q,r,s),Math.max(p,q,r,s),x*b[2]+y*a[2],x*b[3]+2*a[2]*b[2]+y*a[3]];
}
function interval(node,lo,hi,t){
  if(node==='x')return [lo,hi,1,0];
  if(!Array.isArray(node))return scalar(node==='t'?t:node);
  const [op,u,v]=node,a=interval(u,lo,hi,t);
  if(v!==undefined)return combine(op,a,interval(v,lo,hi,t));
  if(op==='exp'){
    const high=Math.exp(a[1]);
    return [Math.exp(a[0]),high,high*a[2],high*(a[2]**2+a[3])];
  }
  const mid=Math[op]((a[0]+a[1])/2),half=(a[1]-a[0])/2;
  return [Math.max(-1,mid-half),Math.min(1,mid+half),a[2],a[2]**2+a[3]];
}

// Enclose f(u) in a polynomial with interval coefficients. A nonzero
// leading coefficient bounds BOTH tails, even after many exits and returns.
function envelope(node,t){
  if(node==='x')return [scalar(0),scalar(1)];
  if(!Array.isArray(node))return [scalar(node==='t'?t:node)];
  const [op,u,v]=node;
  if(op==='exp')return;
  if(v===undefined)return [[-1,1,0,0]];
  const a=envelope(u,t),b=envelope(v,t);
  if(!a||!b)return;
  if(op==='/'){
    if(b.length!==1 || b[0][0]!==b[0][1] || !b[0][0])return;
    return a.map(x=>combine('/',x,b[0]));
  }
  if(op==='*'){
    if(a.length+b.length>34)return;
    const c=Array.from({length:a.length+b.length-1},()=>scalar(0));
    a.forEach((p,i)=>b.forEach((q,j)=>{c[i+j]=combine('+',c[i+j],combine('*',p,q))}));
    return c;
  }
  return Array.from({length:Math.max(a.length,b.length)},(_,i)=>combine(op,a[i]??scalar(0),b[i]??scalar(0)));
}
function tail(poly,extent){
  if(!poly)return Infinity;
  let n=poly.length-1;
  while(n>0 && !magnitude(poly[n]))n--;
  const lead=Math.max(poly[n][0],-poly[n][1]);
  if(!n || !(lead>0))return Infinity;
  // Fujiwara's root bound applied to both viewport edges.
  let limit=1;
  for(let i=0;i<n;i++)limit=Math.max(limit,2*((magnitude(poly[i])+(i?0:extent))/lead)**(1/(n-i)));
  return limit;
}
function periodic(node,frequencies){
  if(!Array.isArray(node))return node!=='x';
  const [,u,v]=node;
  if(v!==undefined)return periodic(u,frequencies)&&periodic(v,frequencies);
  if(node[0]==='exp')return periodic(u,frequencies);
  const p=envelope(u,0);
  if(!p||p.length!==2||p[1][0]!==p[1][1]||!p[1][0]||JSON.stringify(u).includes('"t"'))return periodic(u,frequencies);
  frequencies.push(Math.abs(p[1][0]));
  return true;
}
function commonPeriod(nodes){
  const frequencies=[];
  if(!nodes.every(node=>periodic(node,frequencies))||!frequencies.length)return;
  const base=Math.min(...frequencies);
  for(let n=1;n<=64;n++)if(frequencies.every(f=>Number.isSafeInteger(f*n/base)))return 2*Math.PI*n/base;
}

// Evaluate a single moving vertex continuously only when each expression
// agrees with every compiled sample, including the marker size.
export function parametricPoint(mesh){
  if(mesh?.topology!=='point-list'||mesh.indices?.length!==1||mesh.mode3d)return;
  const m=mesh.symbolicPlot?.match(/^\s*p\s*:\s*\[([^,]+),([^\]]+)\]\s*,\s*s\s*:\s*([^,]+)$/);
  const clock=mesh._layer_time;
  if(!m||clock?.channels?.length!==3)return;
  const functions=m.slice(1).map(s=>relationExpression(s+' = 0'));
  for(const [i,name] of ['x','y','s'].entries()){
    const data=clock.channels.find(c=>c.name===name)?.value;
    if(!functions[i]||!data||!clock.coordinates.every((t,k)=>
      Math.abs(data[k]?.[0]-functions[i].evaluate(0,0,t))<1e-6))return;
  }
  return t=>functions.map(f=>f.evaluate(0,0,t));
}

export function parametricCurve(args){
  if(typeof args!=='string')return;
  const graph=args.match(/^y\s*:\s*([^,]+)(.*)$/s);
  const match=graph ? [args,'x',graph[1],graph[2]] : args.match(/^p\s*:\s*\[([^,\]]+),([^,\]]+)\](.*)$/s);
  if(!match)return;
  let lower=-Infinity,upper=Infinity,width='2',variable=graph?'x':'u',worldWidth=false;
  const options=match[3].split(',').slice(1).map(s=>s.trim());
  for(const opt of options){
    const map=opt.match(/^x\s*:\s*(\w+)$/);
    if(map)variable=map[1];
  }
  for(const opt of options){
    if(/^(x|selectable)\s*:/.test(opt))continue;
    if(/^w_unit\s*:\s*"world"$/.test(opt)){worldWidth=true;continue}
    if(/^w\s*:/.test(opt)){width=opt.slice(opt.indexOf(':')+1);continue}
    const parts=opt.split(/(<=|>=|<|>)/).map(v=>v.trim());
    if(parts.length<3)return;
    for(let i=1;i<parts.length;i+=2){
      let a=parts[i-1],b=parts[i+1];
      if(parts[i][0]==='>')[a,b]=[b,a];
      if(a===variable && Number.isFinite(+b))upper=Math.min(upper,+b);
      else if(b===variable && Number.isFinite(+a))lower=Math.max(lower,+a);
      else return;
    }
  }
  const sources=[match[1],match[2],width];
  if(!sources.slice(0,2).some(s=>s.match(/\b\w+\b/g)?.includes(variable)))return;
  const f=sources.map(s=>relationExpression(s.replace(/\b\w+\b/g,n=>n===variable?'x':n)+' = 0'));
  if(f.some(x=>!x))return;
  const [x,y,w]=f.map(k=>k.tree);
  const period=commonPeriod([x,y,w]);
  const spiral=Array.isArray(x)&&Array.isArray(y)&&x[0]==='*'&&y[0]==='*'&&
    JSON.stringify(x[1])===JSON.stringify(y[1])&&[x[2]?.[0],y[2]?.[0]].sort().join()==='cos,sin'&&
    JSON.stringify(x[2][1])===JSON.stringify(y[2][1]);
  function paths(view,t=0,dpr=1){
    const {vx0,vx1,vy0,vy1,dataToX,dataToY}=view;
    const sx=Math.abs((dataToX(vx1)-dataToX(vx0))/(vx1-vx0));
    const sy=Math.abs((dataToY(vy1)-dataToY(vy0))/(vy1-vy0));
    let lo=lower,hi=upper;
    const size=envelope(w,t);
    if(!size||size.length!==1)return;
    const widthScale=worldWidth ? Math.min(sx,sy) : 1;
    const pad=1+widthScale*magnitude(size[0])/2,dx=pad/sx,dy=pad/sy;
    if(period && hi-lo>period){
      if(Number.isFinite(lo))hi=lo+period;
      else if(Number.isFinite(hi))lo=hi-period;
      else {lo=-period/2;hi=period/2}
    }else if(!Number.isFinite(hi-lo)){
      const mx=Math.max(Math.abs(vx0),Math.abs(vx1))+dx,my=Math.max(Math.abs(vy0),Math.abs(vy1))+dy;
      const limit=Math.min(tail(envelope(x,t),mx),tail(envelope(y,t),my),
        spiral?tail(envelope(x[1],t),Math.hypot(mx,my)):Infinity);
      // Nonperiodic bounded oscillations can have infinitely many returns.
      // Search finite shells on both sides without claiming tail exclusion.
      const reach=Number.isFinite(limit)?limit:256;
      lo=Math.max(lo,-reach);hi=Math.min(hi,reach);
    }
    if(x==='x'){lo=Math.max(lo,vx0-dx);hi=Math.min(hi,vx1+dx)}
    if(y==='x'){lo=Math.max(lo,vy0-dy);hi=Math.min(hi,vy1+dy)}
    if(!(hi>lo) || !Number.isFinite(hi-lo))return [];
    // Visit mirror intervals together. Prune with interval bounds before
    // evaluating any vertices. Split by levels, so both sides get a coarse
    // cover before either side consumes the budget on subpixel refinement.
    const queue=[],leaves=[];
    const cutoff=performance.now()+4;
    const enqueue=(a,b)=>{
      if(a<b)queue.push(a,b);
    };
    const extent=Math.max(Math.abs(lo),Math.abs(hi));
    for(let start=0,stop=1;start<extent;start=stop,stop*=2){
      enqueue(Math.max(lo,start),Math.min(hi,stop));
      enqueue(Math.max(lo,-stop),Math.min(hi,-start));
    }
    let head=0,overBudget=false;
    while(head<queue.length){
      if((head&255)===0 && head>=2048 && performance.now()>cutoff)overBudget=true;
      const a=queue[head++],b=queue[head++];
      const xx=interval(x,a,b,t);
      if(xx[1]<vx0-dx || xx[0]>vx1+dx)continue;
      const yy=interval(y,a,b,t);
      if(yy[1]<vy0-dy || yy[0]>vy1+dy)continue;
      const ww=interval(w,a,b,t);
      const error=(b-a)**2*(Math.hypot(xx[3]*sx,yy[3]*sy)+widthScale*ww[3]/2)*dpr/8;
      if(!(error>=0))return;
      if(error>0.08 && queue.length<16384 && !overBudget){
        const m=a+(b-a)/2;
        if(a<m && m<b){
          if(b<=0){enqueue(m,b);enqueue(a,m)}
          else {enqueue(a,m);enqueue(m,b)}
          continue;
        }
      }
      // Never bridge an unresolved return, pole or off-screen excursion.
      if(error<=1 || (Number.isFinite(error) && (x==='x' || y==='x') && overBudget && Number.isFinite(xx[0]+xx[1]+yy[0]+yy[1])))leaves.push([a,b]);
    }
    leaves.sort((a,b)=>a[0]-b[0]);
    const result=[];
    const point=u=>[dataToX(f[0].evaluate(u,0,t)),dataToY(f[1].evaluate(u,0,t)),widthScale*f[2].evaluate(u,0,t)];
    let path,end;
    for(const [a,b] of leaves){
      if(a!==end){path=[point(a)];result.push(path)}
      path.push(point(b));end=b;
    }
    return result;
  }
  return {paths,period,time:0};
}
