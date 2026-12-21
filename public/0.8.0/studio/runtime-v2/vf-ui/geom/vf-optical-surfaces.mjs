import {gpuSurfaces} from './vf-optical-gl.mjs?sha256=5f824b320a5291196981244e82dacc73c8491414cc9b7e334468be03eac0683c';
// Optical plot backend for a draggable point source and planar reflectors.
// All dimensions, material data and vertices come from the retained Layers.
const plus=(a,b,k=1)=>a.map((v,i)=>v+k*b[i]);
const sub=(a,b)=>plus(a,b,-1);
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
const Z=[0,0,1];
const rgb=c=>'rgb('+c.slice(0,3).map(v=>Math.round(v*255)).join(',')+')';
const canvas2d=(w,h,alpha=false)=>{
  const c=document.createElement('canvas');
  c.width=w;c.height=h;
  return c.getContext('2d',{alpha,willReadFrequently:alpha});
};
const solid=m=>m.visible!==false&&!m.axis3d_helper_lines&&m.transparency!==1;
const emitter=m=>m.topology==='point-list'&&m.emissivity>0&&m.vertices.length===10;
// A bonded run is one indexed layer. The compiler stores the original
// eight corners per instance first, then duplicates vertices for normals.
function brickRun(m){
  return m.texture?.kind==='brick'&&m.volume_shape?.join()==='2,2,2'&&
    m.indices.length%36===0&&m.vertices.length===240*(m.indices.length/36);
}
function masonryLayout(meshes){
  const runs=new Map(),pieces=[];
  for(const m of meshes.filter(brickRun)){
    const bounds=[[Infinity,-Infinity],[Infinity,-Infinity],[Infinity,-Infinity]];
    for(let i=0;i<m.indices.length/36;i++){
      const a=point(m,8*i),b=point(m,8*i+7);
      const lo=a.map((v,k)=>Math.min(v,b[k])),hi=a.map((v,k)=>Math.max(v,b[k]));
      for(let k=0;k<3;k++){
        bounds[k][0]=Math.min(bounds[k][0],lo[k]);
        bounds[k][1]=Math.max(bounds[k][1],hi[k]);
      }
      const mortar=hi.some((v,k)=>v-lo[k]<=m.texture.joint+1e-5);
      pieces.push({lo,hi,mortar,color:rgb(m.vertices.slice(80*i+6,80*i+9))});
    }
    runs.set(m,bounds);
  }
  // Alternate courses interlock. Partition their common solid envelope
  // once at the inside corner so a shadow ray never sees thousands of seams.
  const alongX=b=>b[0][1]-b[0][0]>b[1][1]-b[1][0];
  for(const b of runs.values())if(!alongX(b)){
    for(const a of runs.values()){
      if(!alongX(a)||a[0][0]>b[0][0]||a[0][1]<b[0][1])continue;
      if(a[1][0]===b[1][0])b[1][0]=a[1][1];
      if(a[1][1]===b[1][1])b[1][1]=a[1][0];
    }
  }
  return {runs,pieces};
}
// Retained closed boxes have four vertices per face after normal splitting.
function boxBounds(m){
  if(m.vertices?.length!==240||m.indices?.length!==36||m.reflectivity||m.transparency||m.texture)return;
  const points=Array.from({length:24},(_,i)=>point(m,i));
  const bounds=[0,1,2].map(i=>[...new Set(points.map(p=>p[i]))].sort((a,b)=>a-b));
  if(bounds.some(b=>b.length!==2))return;
  const seen=new Set();
  for(let i=0;i<36;i+=6){
    const quad=Array.from(m.indices.slice(i,i+6),j=>points[j]);
    const axis=bounds.findIndex((_,k)=>quad.every(p=>p[k]===quad[0][k]));
    if(axis<0||new Set(quad.map(p=>p.join())).size!==4)return;
    seen.add([axis,quad[0][axis]].join());
  }
  if(seen.size===6)return bounds;
}
export function supports(scene){
  if(!scene?.meshes||scene.texts?.length||!['orthographic','perspective'].includes(scene.camera?.projection)||scene.axis_visible!==false||scene.coordinates_visible!==false)return false;
  const layers=scene.meshes.filter(solid);
  if(layers.filter(m=>m.reflectivity>0&&m.draggable).length!==1)return false;
  let panels=0;
  for(const m of layers){
    if(emitter(m))continue;
    if(brickRun(m)||boxBounds(m)){panels+=4;continue}
    if(m.vertices?.length!==40||m.indices?.length!==6)return false;
    const f=surface(m);
    if(f.vertical)panels++;
    if(!(f.w>0&&f.h>0)||Math.abs(f.u[2])>.0001||
        Math.hypot(...sub(rectangle(f)[2],point(m,3)))>.0001)return false;
    if(f.vertical ? f.v[2]<.99999||(m.texture && m.texture.kind!=="wood") : f.u[0]<.99999||f.v[1]<.99999||
        !['checker','grass'].includes(m.texture?.kind)||m.reflectivity>0)return false;
  }
  return panels+3<=64&&layers.length<=32&&layers.filter(emitter).length===1&&
    layers.some(m=>m.reflectivity>0&&m.draggable)&&layers.some(m=>m.texture?.kind==='checker')&&
    layers.every(m=>m.mode3d&&(emitter(m)||m.topology==='triangle-list'));
}
// Map unit surface coordinates to homogeneous screen pixels. The three
// inverse rows are also used to clip the virtual camera to the glass.
function homography(a,b,c){
  const weighted=p=>[p[0]*p.weight,p[1]*p.weight,p.weight];
  const origin=weighted(a),i=sub(weighted(b),origin),j=sub(weighted(c),origin);
  return matrix(origin,i,j);
}
function matrix(origin,i,j){
  const cross=(p,q)=>[p[1]*q[2]-p[2]*q[1],p[2]*q[0]-p[0]*q[2],p[0]*q[1]-p[1]*q[0]];
  return {origin,i,j,inverse:[cross(j,origin),cross(origin,i),cross(i,j)]};
}
const point=(m,i)=>Array.from(m.vertices.slice(10*i,10*i+3));
function surface(m){
  const origin=point(m,0),a=sub(point(m,1),origin),b=sub(point(m,2),origin);
  const w=Math.hypot(...a),h=Math.hypot(...b);
  const u=a.map(v=>v/w),v=b.map(v=>v/h);
  const center=plus(plus(origin,a,.5),b,.5);
  return {m,w,h,u,v,center,normal:[u[1],-u[0],0],vertical:Math.abs(v[2])>.99,
    color:Array.from(m.vertices.slice(6,9)),glass:m.transparency>0,index:-1};
}
function surfaces(m,run){
  const bounds=run||boxBounds(m);
  if(!bounds)return [surface(m)];
  const size=bounds.map(([lo,hi])=>hi-lo),mid=bounds.map(([lo,hi])=>(lo+hi)/2);
  const color=Array.from(m.vertices.slice(6,9));
  const faces=[];
  for(const axis of [0,1,2])for(const sign of [-1,1]){
    const normal=[0,0,0];normal[axis]=sign;
    const cap=axis===2;
    const u=cap?[1,0,0]:[-normal[1],normal[0],0];
    const v=cap?[0,1,0]:Z;
    faces.push({m,bounds,normal,u,v,center:plus(mid,normal,size[axis]/2),
      w:size[axis===0?1:0],h:size[cap?1:2],vertical:!cap,cap,color,index:-1});
  }
  return faces;
}
function corner(f){return plus(plus(f.center,f.u,-f.w/2),f.v,-f.h/2)}
function rectangle(f){
  const a=corner(f),b=plus(a,f.u,f.w);
  return [a,b,plus(b,f.v,f.h),plus(a,f.v,f.h)];
}
// Bake the grass material's two seeded, tapered fiber layers once in world space.
// The two density and length factors follow grassStrandField in vf-geom-wgpu.
function grass(ctx,texture,w,h){
  const {blade_length:length=1,clump_density:density=1,micro_shadow:shadow=.7}=texture;
  // Whole wave cycles keep the blade direction continuous across repeats.
  const wave=2*Math.PI,kx=wave*Math.round(5*w/wave)/w,ky=wave*Math.round(3*h/wave)/h;
  function blade(x,y,bend,height){
    ctx.moveTo(x-.009,y);ctx.lineTo(x+bend,y+height);ctx.lineTo(x+.009,y);
  }
  let seed=101;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(const [scale,len,clump] of [[2.35,.72,2.30],[2.9,.55,2.85]]){
    const freq=3.45*density*clump*scale;
    for(let i=0;i<8;i++){
      ctx.fillStyle=['#365832','#587837','#96ac4c','#648936','#46662c','#86a842','#b7bf62','#365126'][i];
      ctx.globalAlpha=.48+shadow*.43;
      ctx.beginPath();
      for(let j=0;j<w*h*freq*freq/8;j++){
        const x=rand()*w,y=rand()*h;
        const height=(.15+.24*rand())*length*len*.34;
        const bend=height*(rand()-.3+Math.sin(x*kx+y*ky)*.55);
        blade(x,y,bend,height);
        // Carry clipped blades into the opposite edge, including the corners.
        const dx=x+Math.min(-.009,bend)<0?w:x+Math.max(.009,bend)>w?-w:0;
        if(dx)blade(x+dx,y,bend,height);
        if(y+height>h){
          blade(x,y-h,bend,height);
          if(dx)blade(x+dx,y-h,bend,height);
        }
      }
      ctx.fill();
    }
  }
  ctx.globalAlpha=1;
}
// Bake mortar, worn arrises and mineral inclusions at material resolution.
// The illumination field is independent, so a moving lamp never rebakes stone.
// Bake the actual flush faces of the brick and mortar volumes, including
// the exposed ends on returns and the horizontal faces on sills and caps.
function bondTexture(ctx,f,pieces){
  const axis=f.normal.findIndex(Boolean),origin=corner(f);
  const plane=origin[axis]-f.normal[axis]*1e-5;
  const {width,height}=ctx.canvas;
  const joints=new Uint8Array(width*height);
  ctx.fillStyle='#9c8c78';ctx.fillRect(0,0,f.w,f.h);
  for(const {lo,hi,color,mortar} of pieces){
    if(plane<lo[axis]||plane>hi[axis])continue;
    const a=sub(lo,origin),b=sub(hi,origin);
    const x0=dot(a,f.u),x1=dot(b,f.u),y=dot(a,f.v),top=dot(b,f.v);
    const x=Math.min(x0,x1),w=Math.abs(x1-x0),h=top-y;
    if(x>=f.w||x+w<=0||y>=f.h||top<=0)continue;
    ctx.fillStyle=color;ctx.fillRect(x,y,w,h);
    if(mortar){
      const x0=Math.max(0,Math.round(x*width/f.w)),x1=Math.min(width,Math.round((x+w)*width/f.w));
      const y0=Math.max(0,Math.round(y*height/f.h)),y1=Math.min(height,Math.round(top*height/f.h));
      for(let row=y0;row<y1;row++)joints.fill(1,row*width+x0,row*width+x1);
    }else{
      ctx.fillStyle='#42160655';ctx.fillRect(x,y,w,.004);
      ctx.fillStyle='#ffcb8855';ctx.fillRect(x,top-.004,w,.004);
    }
  }
  const image=ctx.getImageData(0,0,ctx.canvas.width,ctx.canvas.height);
  const data=image.data;
  let seed=139;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let i=0;i<data.length;i+=4){
    // Mortar has much less relief and fewer mineral pits than fired clay.
    const mortar=joints[i/4];
    const grain=(rand()-rand())*(mortar?10:36);
    const pit=rand()<(mortar ? .003 : .035) ? -42 : !mortar&&rand()<.025 ? 36 : 0;
    for(let c=0;c<3;c++)data[i+c]+=grain+pit;
  }
  ctx.putImageData(image,0,0);
}
function masonry(ctx,w,h,color){
  let seed=139;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const channel=(v,k)=>Math.min(255,Math.round(v*255*k));
  ctx.fillStyle='#ab9280';ctx.fillRect(0,0,w,h);
  for(let j=0;j<h/.18;j++)for(let i=0;i<w/.42+1;i++){
    const x=(i-(j%2)*.5)*.42,y=j*.18;
    const k=.74+.31*rand();
    ctx.fillStyle='rgb('+color.map(v=>channel(v,k)).join(',')+')';
    ctx.beginPath();
    for(let n=0;n<=20;n++)ctx.lineTo(x+n*.0204,y+.006*rand());
    for(let n=0;n<=8;n++)ctx.lineTo(x+.408-.006*rand(),y+n*.021);
    for(let n=20;n>=0;n--)ctx.lineTo(x+n*.0204,y+.168-.007*rand());
    for(let n=8;n>=0;n--)ctx.lineTo(x+.006*rand(),y+n*.021);
    ctx.closePath();ctx.fill();
    ctx.fillStyle='#461b1577';ctx.fillRect(x,y,.408,.009);
    ctx.fillStyle='#ffcc9455';ctx.fillRect(x+.005,y+.157,.398,.008);
  }
  const image=ctx.getImageData(0,0,ctx.canvas.width,ctx.canvas.height);
  const {data,width,height}=image;
  const grit=new Float32Array(width+1);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const p=(y*width+x)*4;
    const relief=rand()-.5;
    const pit=rand()<.035;
    const change=(relief-grit[x])*36+(pit?-44:rand()<.03?45:0);
    grit[x]=pit?-1:relief;
    for(let c=0;c<3;c++)data[p+c]+=change;
  }
  ctx.putImageData(image,0,0);
}
function texture(f,faces,pieces){
  const {w,h,color,m}=f,tex=m.texture;
  const density=brickRun(m)?240:f.vertical?180:115;
  const c=canvas2d(Math.ceil(w*density),Math.ceil(h*density));
  c.scale(c.canvas.width/w,c.canvas.height/h);
  c.fillStyle=rgb(color);c.fillRect(0,0,w,h);
  if(brickRun(m))bondTexture(c,f,pieces);
  else if(tex?.kind==='grass')grass(c,tex,w,h);
  else if(tex?.kind==='checker'){
    const palette=[tex.a_color??tex.colors?.a??tex.color_a,tex.b_color??tex.colors?.b??tex.color_b].map(rgb);
    const rows=tex.pattern??[[1,0],[0,1]];
    if(!Array.isArray(rows)||!rows.length||!rows.every(row=>Array.isArray(row)&&row.length&&row.every(i=>i===0||i===1)))
      throw Error('Checker pattern requires nonempty rows of zeros and ones');
    const [nx,ny]=tex.scale;
    if(![nx,ny].every(n=>Number.isFinite(n)&&n>0)||Math.ceil(w*nx/h)*Math.ceil(ny)>1e6)
      throw Error('Invalid tile scale');
    const dx=h/nx,dy=h/ny,joint=clamp(tex.joint??.008,0,Math.min(dx,dy));
    for(let j=0;j<ny;j++){
      const row=rows[j%rows.length];
      for(let i=0;i<w/dx;i++){
        c.fillStyle=palette[row[i%row.length]];
        c.fillRect(i*dx,j*dy,dx-joint,dy-joint);
      }
    }
  }else if(tex?.kind==='wood'){
    const width=tex.board_width??.15;
    if(!(Number.isFinite(width)&&width>0))throw Error('Invalid board width');
    const W=c.canvas.width,H=c.canvas.height,pixels=c.createImageData(W,H);
    for(let x=0;x<W;x++){
      const board=x*w/W/width, phase=Math.floor(board)*17.37;
      for(let y=0;y<H;y++){
        const t=y*h/H, u=board%1;
        const grain=92*u+phase+2*Math.sin(6*t+phase+u)+.55*Math.cos(21*t+phase+4*u);
        const tone=(u<.025?.43:1)*(.99+.13*Math.cos(phase)+.12*Math.sin(grain)+.07*Math.sin(2.7*grain));
        const i=(y*W+x)*4;
        for(let k=0;k<3;k++)pixels.data[i+k]=255*color[k]*tone;
        pixels.data[i+3]=255;
      }
    }
    c.putImageData(pixels,0,0);
  }else if(f.bounds && (f.vertical||f.cap)){
    // Continue the brick courses from the bottom block across each joint.
    const below=f.vertical&&f.bounds&&faces.find(g=>g.bounds&&g.vertical&&
      g.center[2]<f.center[2]&&dot(g.normal,f.normal)>.9999&&
      Math.abs(dot(sub(g.center,f.center),f.normal))<.0001&&
      Math.abs(dot(sub(g.center,f.center),f.u))+w/2<=g.w/2+.0001);
    if(below){
      const offset=sub(corner(f),corner(below));
      c.translate(-dot(offset,f.u),-offset[2]);
      masonry(c,below.w,h+offset[2],color);
    }else masonry(c,w,h,color);
  }
  f.base=c.canvas;

}
let engine;
export async function prepare(){
  if(engine)return;
  const response=await fetch(new URL('./vf-surface-light.wasm?sha256=8a73d99e0d71c70b2a8e6bde1107fbb9c8f54a0c8bfd1d770a4ca84aa5a71d28',import.meta.url));
  if(!response.ok)throw Error('Surface lighting module unavailable');
  engine=(await WebAssembly.instantiate(await response.arrayBuffer())).instance.exports;
}
export function mount(canvas,scene){
  const ctx=canvas.getContext('2d',{alpha:false});
  let sky;
  let gpu;
  try {if(!new URLSearchParams(location.search).has("software"))gpu=gpuSurfaces()} catch(error){console.warn('Optical GPU renderer unavailable',error)}
  const meshes=scene.meshes.filter(solid),lamp=meshes.find(emitter);
  const {runs,pieces}=masonryLayout(meshes);
  const groups=meshes.filter(m=>m!==lamp).map(m=>surfaces(m,runs.get(m)));
  const faces=groups.flat();
  const walls=faces.filter(f=>f.vertical),grounds=faces.filter(f=>!f.vertical&&!f.cap).sort((a,b)=>a.center[2]-b.center[2]);
  const floor=grounds.find(f=>f.m.texture?.kind==='checker'),mirror=walls.find(f=>f.m.draggable&&f.m.reflectivity);
  const base=mirror.center.slice(),initial=mirror.u.slice(),light=point(lamp,0),radius=lamp.vertex_size;
  // The reflective layer defines the front of a solid framed mirror.
  mirror.rail=Math.min(.115,mirror.w/4,mirror.h/4);
  const thickness=.075;
  const mirrorGroup=groups.find(group=>group[0]===mirror);
  function trim(w,h,vertical){
    const f={m:{draggable:true},trim:true,w,h,vertical,v:Z,index:-1};
    mirrorGroup.push(f);faces.push(f);
    if(vertical)walls.push(f);
    return f;
  }
  const backing=trim(mirror.w,mirror.h,true);
  const edges=[trim(thickness,mirror.h,true),trim(thickness,mirror.h,true)];
  const crown=trim(mirror.w,thickness,false);
  function placeFrame(){
    const {center,normal,u,w,h}=mirror;
    const mid=plus(center,normal,-thickness/2);
    backing.center=plus(center,normal,-thickness);
    backing.normal=normal.map(x=>-x);backing.u=u.map(x=>-x);
    crown.center=plus(mid,Z,h/2);crown.u=u;crown.v=normal;crown.normal=Z;
    for(const [i,f] of edges.entries()){
      const sign=i?1:-1;
      f.center=plus(mid,u,sign*w/2);
      f.normal=u.map(x=>x*sign);f.u=normal.map(x=>-x*sign);
    }
  }
  placeFrame();
  // Bake grain in board coordinates so it follows the frame in reflections.
  for(const f of mirrorGroup){
    const c=canvas2d(Math.ceil(300*f.w),Math.ceil(300*f.h),true);
    const {width,height}=c.canvas;
    const image=c.createImageData(width,height);
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const horizontal=f===crown||f===mirror&&Math.min(y,height-y)<300*f.rail;
      const a=horizontal?x:y,b=horizontal?y:x;
      const grain=b+2.7*Math.sin(.024*b+.016*a)+.7*Math.sin(.047*a+.032*b);
      const tone=(f===backing ? .63 : f===crown ? 1.12 : 1)*(.92+.09*Math.sin(.32*grain)+.06*Math.sin(1.7*grain)+.035*Math.sin(3.41*grain+.2*a));
      const i=4*(y*width+x);
      image.data[i]=178*tone;image.data[i+1]=106*tone;image.data[i+2]=53*tone;image.data[i+3]=255;
    }
    c.putImageData(image,0,0);
    f.wood=c.canvas;f.woodImage=image;
  }
  const height=Math.max(...walls.map(f=>f.center[2]+f.h/2));
  // Frame the house with a lawn margin, independently of field size.
  const framing=runs.size?[{...floor,w:floor.w+floor.h,h:2.25*floor.h,center:grounds[0].center}]:grounds;
  const extent=framing.flatMap(rectangle).concat(walls.flatMap(rectangle));
  const textures=faces.filter(f=>!f.m.reflectivity&&!f.trim);
  for(const f of textures)texture(f,textures,pieces);
  walls.forEach((f,i)=>{
    f.index=i;
    const points=rectangle(f);
    f.joins=f.bounds||f.trim||f===mirror ? 16 : 0; // closed volume
    if(f===mirror||f.trim)return;
    for(const [bit,a,b] of [[1,0,3],[2,1,2],[4,0,1],[8,2,3]]){
      const midpoint=plus(points[a],sub(points[b],points[a]),.5);
      if(walls.some(g=>{
        const q=sub(midpoint,g.center);
        return f!==g&&g!==mirror&&!g.trim&&Math.abs(dot(f.normal,g.normal))>.9999&&Math.abs(dot(q,g.normal))<.001&&Math.abs(dot(q,g.u))<=g.w/2+.001&&Math.abs(q[2])<=g.h/2+.001;
      }))f.joins|=bit;
    }
  });
  const perspective=scene.camera.projection==='perspective';
  // Vertical span per unit of eye depth. A physical focal length (CSS px)
  // overrides the authored vertical field of view for a calibrated viewport.
  let focal=0,aperture=0;
  const getAperture=()=>!perspective?0:focal?canvas.clientHeight/focal:
    2*Math.tan((scene.camera.fov||40)*Math.PI/360);
  let power=lamp.emissivity,dirty=true,center,span,az,alt,u,v,eye,scale,w,h;
  // A full-height opaque wall seals its side of the floor. Exterior
  // receivers can only get light beyond an open side or a glazed one.
  const sealed=(axis,sign)=>walls.some(f=>{
    const span=axis?floor.w:floor.h,depth=axis?floor.h:floor.w;
    return !f.glass&&!f.m.draggable&&Math.abs(f.normal[axis])>.999999&&
      Math.abs(f.center[axis]-floor.center[axis]-sign*depth/2)<.00001&&
      f.w>=span+2*Math.abs(f.center[1-axis]-floor.center[1-axis])&&
      f.center[2]-f.h/2<=0&&f.center[2]+f.h/2>=light[2];
  });
  const sealedEnds=sealed(0,-1)&&sealed(0,1);
  const sealedBack=sealedEnds&&sealed(1,1);
  const sealedFront=sealedEnds&&sealed(1,-1);
  let revision=0,frame=0;
  for(const f of textures)f.maps=new Map();
  function prepareLighting(){
    const ptr=engine.setup(walls.length,...light,power);
    const panels=new Float32Array(engine.memory.buffer,ptr,walls.length*10);
    for(const f of walls)panels.set([...corner(f),f.u[0],f.u[1],f.w,f.h,f.m.reflectivity||0,f.m.transparency||0,f.rail?-f.rail:f.joins],10*f.index);
    if(gpu)return;
    engine.prepareLights();
    engine.covered(floor.center[0]-floor.w/2,floor.center[1]-floor.h/2,floor.w,floor.h);
    dirty=false;
  }
  // Project the same quads on browsers without hardware WebGL. Rasterize
  // only the visible rectangle, using bounded scratch storage at high zoom.
  const scratch=canvas2d(512,512,true);
  function paintTexture(image,basis,clip,lawn=false){
    const {origin,i,j,inverse}=basis;
    const determinant=dot(origin,inverse[2]);
    if(Math.abs(determinant)<1e-8)return;
    const corners=[origin,plus(origin,i),plus(origin,j),plus(plus(origin,i),j)];
    if(!lawn&&corners.every(p=>p[2]<=0))return;
    const inverseRows=inverse.flat().map(n=>n/determinant);
    let [x0,y0,x1,y1]=clip;
    if(!lawn&&corners.every(p=>p[2]>0)){
      const xs=corners.map(p=>p[0]/p[2]),ys=corners.map(p=>p[1]/p[2]);
      x0=Math.max(x0,Math.min(...xs));y0=Math.max(y0,Math.min(...ys));
      x1=Math.min(x1,Math.max(...xs));y1=Math.min(y1,Math.max(...ys));
    }
    if(x1<=x0||y1<=y0)return;
    const ptr=engine.reserveTexture(image.data.length);
    if(!ptr)throw Error('Insufficient memory for the projected surface');
    new Uint8Array(engine.memory.buffer,ptr,image.data.length).set(image.data);
    for(let y=Math.floor(y0);y<y1;y+=512)for(let x=Math.floor(x0);x<x1;x+=512){
      const width=Math.min(512,Math.ceil(x1)-x),height=Math.min(512,Math.ceil(y1)-y);
      const addr=engine.warp(width,height,x,y,image.width,image.height,...inverseRows,lawn);
      const data=new Uint8ClampedArray(engine.memory.buffer,addr,width*height*4);
      scratch.putImageData(new ImageData(data,width,height),0,0);
      ctx.drawImage(scratch.canvas,0,0,width,height,x,y,width,height);
    }
  }
  function patch(f,basis,x,y,width,height){
    const origin=plus(plus(basis.origin,basis.i,x/f.w),basis.j,y/f.h);
    return matrix(origin,basis.i.map(t=>t*width/f.w),basis.j.map(t=>t*height/f.h));
  }
  function path({origin,i,j}){
    const points=[origin,plus(origin,i),plus(plus(origin,i),j),plus(origin,j)];
    ctx.beginPath();
    for(let k=0;k<4;k++){
      const a=points[k],b=points[(k+1)%4];
      if(a[2]>.001)ctx.lineTo(a[0]/a[2],a[1]/a[2]);
      if((a[2]>.001)!==(b[2]>.001)){
        const q=plus(a,sub(b,a),(.001-a[2])/(b[2]-a[2]));
        ctx.lineTo(q[0]/q[2],q[1]/q[2]);
      }
    }
    ctx.closePath();
  }
  function shade(f,basis,clip){
    const cols=Math.ceil(f.w*scale),rows=Math.ceil(f.h*scale);
    const dx=f.w/cols,dy=f.h/rows;
    let begin=0,limit=rows;
    if(!f.vertical&&f!==floor&&(sealedBack||sealedFront)){
      const low=f.center[1]-f.h/2;
      if(sealedBack)limit=clamp(Math.ceil((floor.center[1]-floor.h/2-low)/dy),0,rows);
      if(sealedFront)begin=clamp(Math.floor((floor.center[1]+floor.h/2-low)/dy),0,rows);
      ctx.fillStyle='rgba(12,18,27,0.737255)';
      if(sealedBack)path(patch(f,basis,0,limit*dy,f.w,f.h-limit*dy));
      else path(patch(f,basis,0,0,f.w,begin*dy));
      ctx.fill();
      if(begin>=limit)return;
    }
    const chunk=cols*rows<=1048576&&Math.max(cols,rows)<=2048?2048:512;
    for(let y=begin;y<limit;y+=chunk)for(let x=0;x<cols;x+=chunk){
      const width=Math.min(chunk,cols-x),height=Math.min(chunk,limit-y);
      const tile=patch(f,basis,x*dx,y*dy,width*dx,height*dy);
      const {origin,i,j}=tile;
      const corners=[origin,plus(origin,i),plus(origin,j),plus(plus(origin,i),j)];
      if(corners.every(p=>p[2]<=0)||clip.some((bound,k)=>
        corners.every(p=>(p[k%2]-bound*p[2])*(k<2?1:-1)<0)))continue;
      const key=y*cols+x;
      let entry=f.maps.get(key);
      if(!entry||entry.cols!==cols||entry.rows!==rows||entry.revision!==revision){
        const point=plus(plus(corner(f),f.u,x*dx),f.v,y*dy);
        const addr=engine.illuminate(width,height,...point,f.u[0]*width*dx,f.u[1]*width*dx,
          f.v[0]*height*dy,f.v[1]*height*dy,f.v[2]*height*dy,f===floor||f.vertical?f.index:-2);
        const data=new Uint8ClampedArray(engine.memory.buffer,addr,width*height*4).slice();
        entry={cols,rows,revision,image:new ImageData(data,width,height)};
        f.maps.set(key,entry);
      }
      entry.frame=frame;
      paintTexture(entry.image,tile,clip);
    }
  }
  function axes(){
    u=[Math.cos(az),Math.sin(az),0];
    v=[-Math.sin(az)*Math.sin(alt),Math.cos(az)*Math.sin(alt),Math.cos(alt)];
    eye=[Math.sin(az)*Math.cos(alt),-Math.cos(az)*Math.cos(alt),Math.sin(alt)];
  }
  function fit(){
    axes();
    center=scene.camera.target.slice();
    const bounds=axis=>{const values=extent.map(p=>dot(p,axis));return [Math.min(...values),Math.max(...values)]};
    const [l,r]=bounds(u),[b,t]=bounds(v);
    center=plus(plus(center,u,(r+l)/2-dot(center,u)),v,(t+b)/2-dot(center,v));
    const aspect=canvas.clientWidth/canvas.clientHeight;
    aperture=getAperture();
    span=Math.max(scene.camera.ortho_scale||0,...extent.map(p=>{
      const q=sub(p,center);
      return aperture*dot(q,eye)+Math.max(2.18*Math.abs(dot(q,u))/aspect,2.30*Math.abs(dot(q,v)));
    }));
  }
  function turn(degrees){
    const a=degrees*Math.PI/180;
    mirror.u=[Math.cos(a),Math.sin(a),0];mirror.normal=[mirror.u[1],-mirror.u[0],0];dirty=true;
  }
  function reset(){
    const [x,y,z]=sub(scene.camera.pos,scene.camera.target);
    az=Math.atan2(x,-y);alt=Math.atan2(z,Math.hypot(x,y));
    light.splice(0,3,...point(lamp,0));mirror.center=base.slice();power=lamp.emissivity;
    turn(Math.atan2(initial[1],initial[0])*180/Math.PI);fit();
  }
  const depth=p=>span-aperture*dot(sub(p,center),eye);
  function project(p){
    const q=sub(p,center),z=depth(p)/span||1e-9;
    const xy=[w/2+scale*dot(q,u)/z,h/2-scale*dot(q,v)/z];
    xy.weight=z;
    return xy;
  }
  const viewer=()=>plus(center,eye,span/aperture);
  const towards=p=>perspective?sub(viewer(),p):eye;

  function globe(projector,pane=null,clip=[0,0,w,h]){
    const at=projector(light);
    if(at.weight<=0)return;
    const [x,y]=at,unit=at.weight/scale,r=3*radius/unit+2;
    const cap=projector([light[0],light[1],height]);
    const x0=Math.floor(Math.max(clip[0],Math.min(x-r,cap[0]-r/8)));
    const y0=Math.floor(Math.max(clip[1],Math.min(y-r,cap[1]-r/8)));
    const x1=Math.ceil(Math.min(clip[2],Math.max(x+r,cap[0]+r/8)));
    const y1=Math.ceil(Math.min(clip[3],Math.max(y+r,cap[1]+r/8)));
    if(x1<=x0||y1<=y0)return;
    const flip=q=>pane?plus(q,pane.normal,-2*dot(q,pane.normal)):q;
    const camera=perspective?sub(pane?plus(pane.center,flip(sub(viewer(),pane.center))):viewer(),light):flip(eye);
    const right=flip(u),up=flip(v);
    for(let j=y0;j<y1;j+=512)for(let i=x0;i<x1;i+=512){
      const width=Math.min(512,x1-i),rows=Math.min(512,y1-j);
      const ptr=engine.globeTile(width,rows,i+.5-x,y-j-.5,unit,radius,height,
        ...right,...up,...camera,+perspective,pane?.index??-1);
      const data=new Uint8ClampedArray(engine.memory.buffer,ptr,width*rows*4);
      if(gpu)gpu.globe(light,i,j,width,rows,data);
      else{
        scratch.putImageData(new ImageData(data,width,rows),0,0);
        ctx.drawImage(scratch.canvas,0,0,width,rows,i,j,width,rows);
      }
    }
  }
  function paint(f,projector,reflection=false,clip=[0,0,w,h]){
    const lawn=f.m.texture?.kind==='grass';
    const points=rectangle(f).map(projector);
    const [a,b,,c]=points;
    if(!lawn&&points.every(p=>p.weight<=0))return;
    const i=sub2(b,a),j=sub2(c,a);
    const det=i[0]*j[1]-j[0]*i[1];
    const bounds=lawn||points.some(p=>p.weight<=0)?[0,0,w,h]:[
      Math.min(...points.map(p=>p[0])),Math.min(...points.map(p=>p[1])),
      Math.max(...points.map(p=>p[0])),Math.max(...points.map(p=>p[1]))];
    if(Math.abs(det)<.01||bounds[2]<clip[0]||bounds[3]<clip[1]||bounds[0]>clip[2]||bounds[1]>clip[3])return;
    const camera=towards(f.center);
    const basis=homography(a,b,c);
    // A solid face never receives illumination through the stone.
    const back=f.cap||f.vertical&&!f.glass&&dot(f.normal,sub(light,f.center))*
      (f.bounds?1:dot(f.normal,camera))<0;
    if(f.trim){
      const tone=f===backing?5:f===crown?6:7;
      if(gpu)gpu.surface(f,corner(f),basis,false,false,tone);
      else paintTexture(f.woodImage,basis,clip);
      return;
    }
    if(gpu)gpu.surface(f,corner(f),basis,back);
    else ctx.save();
    function fill(x,y,width,height){
      path(patch(f,basis,x,y,width,height));
      ctx.fill();
    }
    if(f.base){
      if(gpu)return;
      f.image??=f.base.getContext('2d').getImageData(0,0,f.base.width,f.base.height);
      paintTexture(f.image,basis,clip,lawn);
      if(back){
        ctx.fillStyle=f.cap?'rgba(26,22,22,.24)':'rgba(18,23,31,.64)';
        fill(0,0,f.w,f.h);
      }else shade(f,basis,clip);
    }else{
      // Approximate the viewing angle at the pane center for compositing.
      const cosine=Math.min(1,Math.abs(dot(f.normal,camera))/Math.max(1e-8,Math.hypot(...camera)));
      const k=f.m.reflectivity+(1-f.m.reflectivity)*(1-cosine)**5;
      if(!gpu){
        ctx.fillStyle=sky;
        const alpha=ctx.globalAlpha;
        if(f.glass)ctx.globalAlpha*=1-f.m.transparency;
        fill(0,0,f.w,f.h);
        ctx.globalAlpha=alpha;
      }
      if(!reflection){
        if(!gpu){
          ctx.save();path(basis);ctx.clip();
          ctx.globalAlpha=k;
        }
        const n=f.normal;
        const flip=p=>plus(p,n,-2*dot(sub(p,f.center),n));
        const side=Math.sign(dot(n,camera));
        const reflected=p=>project(flip(p));
        const distance=p=>side*dot(sub(p,f.center),n);
        // Limit the virtual camera to the observing side of the pane.
        const pane=[Math.max(0,bounds[0]),Math.max(0,bounds[1]),Math.min(w,bounds[2]),Math.min(h,bounds[3])];
        gpu?.reflect(f,basis,side,pane,k);
        for(const g of grounds)paint(g,reflected,true,pane);
        const reflectedEye=plus(eye,n,-2*dot(eye,n));
        for(const g of ordered(reflectedEye,perspective?flip(viewer()):null)){
          if(g===f||f===mirror&&g.trim)continue;
          // Clip a crossing wall at the pane instead of dropping the whole
          // reflection when its centre goes behind the mirror.
          const d=distance(g.center),half=side*dot(g.u,n)*g.w/2;
          if(d+Math.abs(half)<=0)continue;
          if(gpu||d>=Math.abs(half))paint(g,reflected,true,pane);
          else{
            const length=g.w*(d+Math.abs(half))/(2*Math.abs(half));
            const center=plus(g.center,g.u,Math.sign(half)*(g.w-length)/2);
            const [a,b,c,e]=rectangle({...g,center,w:length}).map(reflected);
            ctx.save();ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);
            ctx.lineTo(...c);ctx.lineTo(...e);ctx.clip();
            paint(g,reflected,true,pane);ctx.restore();
          }
        }
        if(distance(light)>0)globe(reflected,f,pane);
        if(gpu)gpu.reflect(null);else ctx.restore();
      }
      if(gpu){gpu.surface(f,corner(f),basis,false,true);return}
      ctx.fillStyle='#f4f2e9';
      const rail=f.rail||.055;
      if(f===mirror){
        ctx.save();ctx.beginPath();
        path(basis);
        ctx.clip();
        // Clip the grain to the rails while leaving the reflective aperture clear.
        const inset=patch(f,basis,rail,rail,f.w-2*rail,f.h-2*rail);
        path(inset);ctx.rect(0,0,w,h);ctx.clip('evenodd');
        paintTexture(f.woodImage,basis,clip);
        ctx.restore();ctx.restore();return;
      }
      fill(0,0,f.w,rail);fill(0,f.h-rail,f.w,rail);
      fill(0,0,rail,f.h);fill(f.w-rail,0,rail,f.h);
      fill(f.w/2-.026,0,.052,f.h);fill(0,f.h/2-.026,f.w,.052);
    }
    ctx.restore();
  }
  function sub2(p,q){return [p[0]-q[0],p[1]-q[1]]}
  // Partition entire blocks at separating planes. Reversing the camera
  // reverses traversal, including for the virtual eye behind each pane.
  const objects=groups.filter(g=>g[0].vertical).map(group=>({group}));
  let tree;
  function partition(items){
    if(items.length===1)return items[0];
    for(const axis of [0,1,2]){
      items.sort((a,b)=>a.bounds[axis][0]-b.bounds[axis][0]);
      let high=items[0].bounds[axis][1];
      for(let i=1;i<items.length;i++){
        const [lo,hi]=items[i].bounds[axis];
        if(high<=lo+1e-6)return {axis,cut:(high+lo)/2,
          lower:partition(items.slice(0,i)),upper:partition(items.slice(i))};
        high=Math.max(high,hi);
      }
    }
    // A draggable object may intersect the masonry.
    return {overlap:items};
  }
  function updateTree(){
    placeFrame();
    for(const item of objects){
      const f=item.group[0];
      if(f.bounds){item.bounds=f.bounds;continue}
      const points=item.group.flatMap(rectangle);
      item.bounds=[0,1,2].map(i=>{
        const values=points.map(p=>p[i]);
        return [Math.min(...values),Math.max(...values)];
      });
    }
    tree=partition(objects.slice());
  }
  function ordered(dir,origin){
    const result=[];
    function visit(node){
      if(node.group){
        for(const f of node.group){
          if(node.group.length===1||dot(f.normal,origin?sub(origin,f.center):dir)>1e-8)result.push(f);
        }
      }else if(node.overlap){
        const depth=item=>dot(dir,item.group[0].center);
        node.overlap.slice().sort((a,b)=>depth(a)-depth(b)).forEach(visit);
      }else{
        const {axis,cut,lower,upper}=node;
        const above=origin?origin[axis]>cut:dir[axis]>0;
        visit(above?lower:upper);visit(above?upper:lower);
      }
    }
    visit(tree);
    return result;
  }

  function draw(){
    const ratio=window.devicePixelRatio||1;
    w=Math.round(canvas.clientWidth*ratio);h=Math.round(canvas.clientHeight*ratio);
    if(!w||!h)return;
    if(canvas.width!==w||canvas.height!==h){
      canvas.width=w;canvas.height=h;
    }
    const next=getAperture();
    if(aperture&&next!==aperture)span*=next/aperture;
    aperture=next;
    scale=h/span;
    frame++;
    if(dirty){revision++;updateTree()}
    if(gpu?.lost()){gpu=null;dirty=true}
    const backend=gpu?'webgl2':'wasm';
    if(canvas.dataset.lighting!==backend)canvas.dataset.lighting=backend;
    prepareLighting();
    if(gpu)gpu.begin(w,h,walls,light,power,floor,dirty);
    else{
      sky=ctx.createLinearGradient(0,0,0,h);
      sky.addColorStop(0,'#7096b5');sky.addColorStop(1,'#d7e4ea');
      ctx.fillStyle=sky;ctx.fillRect(0,0,w,h);
    }
    for(const f of grounds)paint(f,project);
    for(const f of ordered(eye,perspective?viewer():null))paint(f,project);
    globe(project);
    if(gpu){ctx.drawImage(gpu.canvas,0,0);dirty=false;return}
    for(const f of textures)for(const [key,entry] of f.maps){
      if(entry.frame!==frame)f.maps.delete(key);
    }
  }
  function screen(x,y){
    const rect=canvas.getBoundingClientRect();
    return [(x-rect.left-rect.width/2)/rect.height,(rect.top+rect.height/2-y)/rect.height];
  }
  const offset=(p,size)=>plus(u.map(x=>p[0]*size*x),v,p[1]*size);
  function ray(p){
    return {o:plus(center,offset(p,span)),d:sub(eye,offset(p,aperture))};
  }
  function plane(p,z){
    const {o,d}=ray(p);
    if(Math.abs(d[2])<1e-8)return o;
    return plus(o,d,(z-o[2])/d[2]);
  }
  function pick(p){
    const {o,d}=ray(p);
    let nearest=-Infinity,object,point=plane(p,0);
    if(depth(point)<=0)point=o;
    for(const f of faces){
      const normal=f.vertical?f.normal:Z;
      const t=dot(sub(f.center,o),normal)/dot(d,normal);
      if(!Number.isFinite(t)||t<=nearest||t*aperture>=span)continue;
      const q=plus(o,d,t),r=sub(q,f.center);
      if(Math.abs(dot(r,f.u))>f.w/2||Math.abs(dot(r,f.v))>f.h/2)continue;
      point=q;nearest=t;object=f.m.draggable?mirror:null;
    }
    const delta=sub(light,o),along=dot(delta,d)/dot(d,d);
    const dist2=dot(delta,delta)-along*along*dot(d,d);
    if(lamp.draggable&&depth(light)>0&&dist2<=radius*radius&&along+Math.sqrt((radius*radius-dist2)/dot(d,d))>nearest)return {object:lamp,point:light.slice()};
    return {object,point};
  }
  function pin(anchor,p,size){
    axes();
    span=size;
    center=sub(anchor,offset(p,span));
    draw();
  }
  function begin(action,x,y){
    const p=screen(x,y),{object,point}=pick(p);
    const target=action==='rotate'?null:object;
    return {action,p,point,az,alt,target,size:depth(point),start:target===lamp?light.slice():mirror.center.slice()};
  }
  // Keep the emitter out of the solid masonry and the mirror backing.
  // Substeps also catch a thin partition between two pointer events.
  function intersectsLamp(){
    for(const {group:[f]} of objects){
      if(!f.bounds)continue;
      let distance2=0;
      for(let i=0;i<3;i++){
        const [lo,hi]=f.bounds[i];
        distance2+=(light[i]-clamp(light[i],lo,hi))**2;
      }
      if(distance2<radius*radius)return true;
    }
    const offset=sub(light,mirror.center);
    const across=Math.max(0,Math.abs(dot(offset,mirror.u))-mirror.w/2);
    const above=Math.max(0,Math.abs(offset[2])-mirror.h/2);
    const normal=dot(offset,mirror.normal);
    return across**2+above**2+(normal-clamp(normal,-thickness,0))**2<radius*radius;
  }
  function move(d,x,y){
    const p=screen(x,y);
    if(d.target){
      const z=d.point[2],q=plus(d.start,sub(plane(p,z),plane(d.p,z)));
      const dest=d.target===lamp?light:mirror.center;
      for(let i=0;i<2;i++){
        const pad=d.target===lamp?radius:Math.abs(mirror.u[i])*mirror.w/2+.03;
        const margin=(i?floor.h:floor.w)/2-pad;
        q[i]=clamp(q[i],floor.center[i]-margin,floor.center[i]+margin);
      }
      const dx=q[0]-dest[0],dy=q[1]-dest[1];
      const steps=Math.max(1,Math.ceil(Math.hypot(dx,dy)/radius));
      for(let i=0;i<steps;i++){
        const x=dest[0],y=dest[1];
        dest[0]+=dx/steps;dest[1]+=dy/steps;
        if(intersectsLamp()){dest[0]=x;dest[1]=y;break}
      }
      dirty=true;draw();
    }else if(d.action==='rotate'||d.action==='touch'){
      az=d.az-(p[0]-d.p[0])*4;
      alt=clamp(d.alt-(p[1]-d.p[1])*3,.09,Math.PI/2);
      pin(d.point,d.p,d.size);
    }else pin(d.point,p,d.size);
  }
  function transform(from,to,factor){
    const anchor=pick(screen(...from)).point;
    pin(anchor,screen(...to),clamp(depth(anchor)*factor,.7,80));
  }
  function change({detail}){
    if(detail.focalPixels>0&&Number.isFinite(detail.focalPixels)){
      focal=detail.focalPixels;
      fit();
    }
    if(detail.reset)reset();
    if(detail.top){az=0;alt=Math.PI/2;fit()}
    if(Number.isFinite(detail.angle))turn(detail.angle);
    if(Number.isFinite(detail.power)){power=detail.power;dirty=true}
    draw();
  }
  canvas.addEventListener('vf-optical-change',change);
  const resize=new ResizeObserver(draw);
  resize.observe(canvas);
  reset();
  return {draw,begin,move,transform,stop(){
    gpu?.stop();
    canvas.removeEventListener('vf-optical-change',change);resize.disconnect();
  }};
}
