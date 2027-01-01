// Filled shapes as quadratic curves for the GPU. Letters, rules, lines and
// areas all become shapes, so one shader draws everything.
const mid=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
const lerp=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
// Cubic to quadratics, within tol of the curve.
function cubic(out,p,a,b,q,tol){
  const d=Math.hypot(q[0]-3*b[0]+3*a[0]-p[0],q[1]-3*b[1]+3*a[1]-p[1])*Math.sqrt(3)/36;
  const n=Math.max(1,Math.min(32,Math.ceil(Math.cbrt(d/tol))));
  let from=p,rest=[p,a,b,q];
  for(let i=0;i<n;i++){
    const t=1/(n-i),[s0,s1,s2,s3]=rest,u=lerp(s0,s1,t),v=lerp(s1,s2,t),w=lerp(s2,s3,t),x=lerp(u,v,t),y=lerp(v,w,t),e=i===n-1?q:lerp(x,y,t);
    out.push([from,[(3*u[0]-s0[0]+3*x[0]-e[0])/4,(3*u[1]-s0[1]+3*x[1]-e[1])/4],e]);from=e;rest=[e,y,w,s3];
  }
}
// Path ops [M|L|C|Z, ...numbers] to contours of [start, control, end].
export function contours(path,tol){
  const out=[];let c=null,p=null,first=null;
  const close=shut=>{if(c?.length||c&&shut){if(shut&&(p[0]!==first[0]||p[1]!==first[1]))c.push([p,mid(p,first),first]);c.shut=shut;out.push(c)}c=null};
  for(const [op,...n] of path){
    if(op==='M'){close(false);c=[];p=first=[n[0],n[1]]}
    else if(op==='Z'){if(c)close(true);p=first}
    else{
      if(!c){c=[];first=p}
      if(op==='L'){const q=[n[0],n[1]];c.push([p,mid(p,q),q]);p=q}
      else{const q=[n[4],n[5]];cubic(c,p,[n[0],n[1]],[n[2],n[3]],q,tol);p=q}
    }
  }
  close(false);return out;
}
const cut=(q,t)=>{const a=lerp(q[0],q[1],t),b=lerp(q[1],q[2],t),m=lerp(a,b,t);return [[q[0],a,m],[m,b,q[2]]]};
const area=c=>c.reduce((s,[p,m,q])=>s+(p[0]*m[1]-m[0]*p[1]+m[0]*q[1]-q[0]*m[1])*2+(p[0]*q[1]-q[0]*p[1]),0);
const reverse=c=>c.map(([p,m,q])=>[q,m,p]).reverse();
const poly=pts=>pts.map((p,i)=>{const q=pts[(i+1)%pts.length];return [p,mid(p,q),q]});
const unit=(a,b)=>{const x=b[0]-a[0],y=b[1]-a[1],l=Math.hypot(x,y);return l>1e-9?[x/l,y/l]:null};
const ends=([p,m,q])=>[unit(p,m)??unit(p,q)??[1,0],unit(m,q)??unit(p,q)??[1,0]];
function dashed(c,{pattern,phase}){
  const total=pattern.reduce((a,b)=>a+b,0);if(!(total>0))return [c];
  let k=0,left=pattern[0],on=true,t=phase%(total*(pattern.length%2+1));
  const next=()=>{k=(k+1)%pattern.length;left+=pattern[k];on=!on};
  while(t>=left){t-=left;left=0;next()}left-=t;
  const out=[];let now=on?[]:null;
  for(let q of c){
    for(;;){
      let len=0,prev=q[0];const at=[0];for(let i=1;i<=16;i++){const [a,b]=[lerp(q[0],q[1],i/16),lerp(q[1],q[2],i/16)],p=lerp(a,b,i/16);len+=Math.hypot(p[0]-prev[0],p[1]-prev[1]);at.push(len);prev=p}
      if(len<=left){left-=len;now?.push(q);break}
      let i=1;while(at[i]<left)i++;const d=at[i]-at[i-1],s=(i-1+(d?(left-at[i-1])/d:0))/16;
      const [a,b]=cut(q,Math.min(1,s));if(now){now.push(a);now.shut=false;out.push(now)}
      left=0;next();while(left<=0&&pattern.some(v=>v>0)&&!pattern[k])next();now=on?[]:null;q=b;
    }
  }
  if(now?.length){now.shut=false;out.push(now)}return out;
}
// A stroke is a union of simple pieces that all turn the same way.
export function stroke(lines,{width,cap=0,join=0,miter=10,dash}){
  const r=width/2,out=[],add=c=>out.push(area(c)<0?reverse(c):c),off=(p,d,s)=>[p[0]-d[1]*r*s,p[1]+d[0]*r*s];
  const disc=p=>{const k=Math.SQRT2-1,c=[];for(let i=0;i<8;i++){const a=i*Math.PI/4,b=a+Math.PI/4,m=a+Math.PI/8,h=r*Math.hypot(1,k);c.push([[p[0]+r*Math.cos(a),p[1]+r*Math.sin(a)],[p[0]+h*Math.cos(m),p[1]+h*Math.sin(m)],[p[0]+r*Math.cos(b),p[1]+r*Math.sin(b)]])}add(c)};
  for(const whole of lines)for(let c of dash?.pattern.length?dashed(whole,dash):[whole]){
    if(!c.length)continue;
    // Halve sharp curves until an offset curve is close enough.
    const fine=[],split=(q,n)=>{const [a,b]=ends(q);if(n&&a[0]*b[0]+a[1]*b[1]<.94)for(const h of cut(q,.5))split(h,n-1);else fine.push(q)};
    for(const q of c)split(q,5);
    const n=fine.length;
    fine.forEach((q,i)=>{
      const [a,b]=ends(q),m=unit([0,0],[a[0]+b[0],a[1]+b[1]])??a,g=1/Math.max(.5,m[0]*a[0]+m[1]*a[1]),side=s=>[off(q[0],a,s),[q[1][0]-m[1]*r*s*g,q[1][1]+m[0]*r*s*g],off(q[2],b,s)];
      const u=side(1),v=side(-1),line=(x,y)=>[x,mid(x,y),y];
      add([u,line(u[2],v[2]),[v[2],v[1],v[0]],line(v[0],u[0])]);
      const t=i+1<n?fine[i+1]:c.shut?fine[0]:null;if(!t)return;
      const d=ends(t)[0],p=q[2],turn=b[0]*d[1]-b[1]*d[0],dot=b[0]*d[0]+b[1]*d[1];
      if(Math.abs(turn)<1e-6&&dot>0)return;
      if(join===1)return disc(p);
      const s=turn>0?-1:1,e=off(p,b,s),f=off(p,d,s),pts=[p,e];
      const long=Math.sqrt(2/Math.max(1e-9,1+dot));
      if(join===0&&long<=miter){const w=unit([0,0],[b[0]+d[0],b[1]+d[1]]);if(w)pts.push([p[0]-w[1]*r*s*long,p[1]+w[0]*r*s*long])}
      pts.push(f);add(poly(pts));
    });
    if(!c.shut&&cap){
      const p=fine[0][0],q=fine[n-1][2],a=ends(fine[0])[0],b=ends(fine[n-1])[1];
      if(cap===1){disc(p);disc(q)}
      else for(const [o,d] of [[p,[-a[0],-a[1]]],[q,b]])add(poly([off(o,d,1),off(o,d,-1),off([o[0]+d[0]*r,o[1]+d[1]*r],d,-1),off([o[0]+d[0]*r,o[1]+d[1]*r],d,1)]));
    }
  }
  return out;
}

// GPU memory: shape = 8 words [x0,y0,x1,y1, first band, bands, even-odd, 0],
// band = [first word, curves], curve = 6 numbers sorted by left edge.
export class Shapes{
  constructor(){this.f=new Float32Array(1<<18);this.u=new Uint32Array(this.f.buffer);this.used=0;this.sent=0;this.keys=new Map()}
  room(n){
    const at=this.used;this.used+=n;
    if(this.used>this.f.length){const f=new Float32Array(Math.max(this.used,this.f.length*2));f.set(this.f);this.f=f;this.u=new Uint32Array(f.buffer)}
    return at;
  }
  // make() returns contours. The word offset of a shape is its id.
  get(key,make,evenodd=false){let id=this.keys.get(key);if(id===undefined)this.keys.set(key,id=this.add(make(),evenodd));return id}
  add(list,evenodd){
    const one=[];
    for(const c of list)for(const q of c){
      // Only pieces that rise or fall in both directions have one crossing.
      const ts=[];for(const k of [0,1]){const a=q[0][k]-2*q[1][k]+q[2][k],t=a?(q[0][k]-q[1][k])/a:0;if(t>1e-5&&t<1-1e-5)ts.push(t)}
      let rest=q,done=0;for(const t of ts.sort((a,b)=>a-b)){const s=(t-done)/(1-done);if(s>1e-6&&s<1){const [a,b]=cut(rest,s);one.push(a);rest=b;done=t}}one.push(rest);
    }
    // Rounding may leave a control point just outside its piece.
    const clamp=(v,a,b)=>Math.min(Math.max(v,Math.min(a,b)),Math.max(a,b));
    for(const q of one)q[1]=[clamp(q[1][0],q[0][0],q[2][0]),clamp(q[1][1],q[0][1],q[2][1])];
    const use=one.filter(q=>q[0][1]!==q[2][1]);
    let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
    for(const q of use)for(const p of q){x0=Math.min(x0,p[0]);x1=Math.max(x1,p[0]);y0=Math.min(y0,p[1]);y1=Math.max(y1,p[1])}
    if(!use.length)return -1;
    const n=Math.max(1,Math.min(64,use.length>>2)),h=(y1-y0)/n,id=this.room(8+2*n);
    this.f.set([x0,y0,x1,y1],id);this.u.set([id+8,n,+evenodd,0],id+4);
    use.sort((a,b)=>Math.min(a[0][0],a[2][0])-Math.min(b[0][0],b[2][0]));
    for(let b=0;b<n;b++){
      // A little overlap covers rounding. The shader clips to the band.
      const lo=y0+b*h-h*1e-3,hi=y0+(b+1)*h+h*1e-3,l=use.filter(q=>Math.min(q[0][1],q[2][1])<hi&&Math.max(q[0][1],q[2][1])>lo),at=this.room(6*l.length);
      l.forEach((q,i)=>this.f.set([...q[0],...q[1],...q[2]],at+6*i));this.u.set([at,l.length],id+8+2*b);
    }
    return id;
  }
  // The same clip, dy points higher on the page.
  moved(id,dy){
    if(!id)return 0;const key='m'+id+' '+dy;let to=this.keys.get(key);if(to!==undefined)return to;
    const next=this.moved(this.u[id+7],dy);to=this.room(8);this.f.copyWithin(to,id,id+8);
    this.f[to+4]-=this.f[id+2]*dy;this.f[to+5]-=this.f[id+3]*dy;this.u[to+7]=next;this.keys.set(key,to);return to;
  }
  // A clip is another shape in page space: [inverse matrix, shape, next clip].
  clip(key,shape,[a,b,c,d,e,f],next){
    let id=this.keys.get(key);if(id!==undefined)return id;
    const k=1/(a*d-b*c);id=this.room(8);
    this.f.set([d*k,-b*k,-c*k,a*k,(c*f-d*e)*k,(b*e-a*f)*k],id);this.u.set([shape>>>0,next],id+6);
    this.keys.set(key,id);return id;
  }
}
