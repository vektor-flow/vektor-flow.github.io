import {regions} from '../topology.mjs';

// The same network scores every direction. Rotate the angular context,
// never the source pixels. The two masks are always ordered closed, open.
export function score(model,closed,open,cx,cy){
  if(model.version!==1||model.bins!==32)throw Error('Unsupported contact network');
  const features=new Float32Array(32*30);
  for(let i=0;i<32;i++){
    const u=Math.cos(i*Math.PI/16),v=Math.sin(i*Math.PI/16);
    for(let j=0;j<15;j++){
      const x=Math.floor(cx+u*(2+j*4)+.5),y=Math.floor(cy+v*(2+j*4)+.5);
      if(x<0||x>=64||y<0||y>=64)continue;
      features[30*i+j]=closed[x+64*y];
      features[30*i+15+j]=open[x+64*y];
    }
  }
  const [w,a,u,b,v,c]=model.weights;
  const h=new Float32Array(24),logits=new Float64Array(32);
  for(let i=0;i<32;i++){
    h.set(a);
    for(let j=0;j<150;j++){
      const ix=((i+2-Math.floor(j/30))&31)*30+j%30;
      if(!features[ix])continue;
      for(let m=0;m<24;m++)h[m]+=w[j][m];
    }
    let z=c[0];
    for(let j=0;j<12;j++){
      let activation=b[j];
      for(let k=0;k<24;k++)activation+=Math.max(h[k],0)*u[k][j];
      z+=Math.max(activation,0)*v[j][0];
    }
    logits[i]=z;
  }
  const peak=Math.max(...logits);
  const exp=logits.map(x=>Math.exp(x-peak)),sum=exp.reduce((a,b)=>a+b);
  return exp.map(x=>x/sum);
}

function raster(body){
  const p=body.parts[0],hist=new Uint16Array(4096);
  for(let i=0;i<body.points.length;i+=2){
    const x=2+Math.floor(60*((body.points[i]-p.x)/p.w+.5));
    const y=2+Math.floor(60*((body.points[i+1]-p.y)/p.h+.5));
    hist[64*y+x]++;
  }
  const level=.35*body.points.length/2/3600*p.w*p.h/body.area;
  return Uint8Array.from(hist,n=>n>=level?1:0);
}

// A single counter changing in one body is the training domain. Retain
// the geometric search for ambiguous ownership and low confidence.
export function suggest(model,left,right){
  if(!model||left.parts?.length!==1||right.parts?.length!==1||left.holes+right.holes!==1)return;
  const [closed,open]=left.holes?[left,right]:[right,left];
  const a=raster(closed),b=raster(open);
  const data=new Uint8Array(4*4096);
  for(let i=0;i<a.length;i++)data[4*i+3]=255*a[i];
  const {holes}=regions(data,64,64);
  if(!holes.length)return;
  const hole=holes.reduce((p,q)=>p.area>q.area?p:q);
  let cx=0,cy=0;
  for(const s of hole.runs){
    const mass=(s.r-s.l+1)/hole.area;
    cx+=mass*(s.l+s.r)/2;cy+=mass*s.y;
  }
  const probability=score(model,a,b,cx,cy);
  const k=probability.indexOf(Math.max(...probability)),theta=k*Math.PI/16;
  const confidence=probability[k]+probability[(k+31)%32]+probability[(k+1)%32];
  if(confidence<.60)return;
  const u=Math.cos(theta),v=Math.sin(theta);
  let first=0,last=0;
  for(let r=1;r<90;r++){
    const x=Math.round(cx+r*u),y=Math.round(cy+r*v);
    if(x<0||x>=64||y<0||y>=64)break;
    if(a[x+64*y]){if(!first)first=r;last=r}
    else if(first)break;
  }
  if(!first)return;
  const p=closed.parts[0],r=(first+last)/2;
  return {x:p.x+p.w*(cx+r*u-31.5)/60,y:p.y+p.h*(cy+r*v-31.5)/60,confidence};
}
