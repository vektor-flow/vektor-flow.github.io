// A radial occupancy field for single-valued silhouettes. Edges are independent
// samples of the boundary. Their order, winding and multiplicity do not pair
// material between frames. Angular order is used only to integrate and draw.
function origin(edges){
  let x=0,y=0,m=0;
  for(const [a,b] of edges){
    const d=a[0]*b[1]-a[1]*b[0];
    x+=d*(a[0]+b[0]);y+=d*(a[1]+b[1]);m+=3*d;
  }
  if(Math.abs(m)>1e-10)return [x/m,y/m];
}

function radii(edges,[x,y],dirs){
  const out=[];
  for(const [u,v] of dirs){
    let r=0;
    for(const [a,b] of edges){
      const dx=b[0]-a[0],dy=b[1]-a[1],den=u*dy-v*dx;
      if(Math.abs(den)<1e-12)continue;
      const s=((a[0]-x)*v-(a[1]-y)*u)/den;
      if(s < -1e-7||s>1+1e-7)continue;
      const d=((a[0]-x)*dy-(a[1]-y)*dx)/den;
      if(d<1e-5)continue;
      // A folded graph is not a single-valued radial field.
      if(r&&Math.abs(r-d)>1e-4)return;
      r=Math.max(r,d);
    }
    out.push(r);
  }
  return out;
}

export function radialField(left,right){
  const a=origin(left),b=origin(right);
  if(!a||!b)return;
  // Uniform polar pixels, independent of the number and order of input samples.
  const dirs=Array.from({length:2048},(_,i)=>[Math.cos(i*Math.PI/1024),Math.sin(i*Math.PI/1024)]);
  const l=radii(left,a,dirs),r=radii(right,b,dirs);
  if(!l||!r)return;
  const n=l.length,cross=[],chord=[];
  for(let i=0;i<n;i++){
    const [x,y]=dirs[i],[u,v]=dirs[(i+1)%n];
    cross.push((x*v-y*u)/2);chord.push((x-u)**2+(y-v)**2);
  }
  function metrics(f){
    let area=0,length=0;
    for(let i=0;i<n;i++){
      const p=f[i],q=f[(i+1)%n];
      area+=cross[i]*p*q;
      length+=Math.sqrt((p-q)**2+chord[i]*p*q);
    }
    return [area,length];
  }
  const start=metrics(l),end=metrics(r);
  const target=t=>start.map((v,k)=>v+t*(end[k]-v));
  const f=new Float64Array(n),base=new Float64Array(n);
  function sample(t){
    const [area,length]=target(t);
    let mean=0;
    for(let i=0;i<n;i++)mean+=(base[i]=l[i]+t*(r[i]-l[i]))/n;
    // Uniform scaling fixes area. Vary radial contrast to fit perimeter
    // without introducing extra oscillations or changing the angular phase.
    let lo=0,hi=Math.min(64,mean/(mean-Math.min(...base)||1e-12)),gain=1,scale;
    for(let step=0;step<20;step++){
      for(let i=0;i<n;i++)f[i]=Math.max(0,mean+gain*(base[i]-mean));
      const [m,p]=metrics(f);
      scale=Math.sqrt(area/m);
      if(Math.abs(scale*p-length)<1e-7*length||t===0||t===1)break;
      if(scale*p<length)lo=gain;else hi=gain;
      gain=(lo+hi)/2;
    }
    const x=a[0]+t*(b[0]-a[0]),y=a[1]+t*(b[1]-a[1]);
    const radius=Float32Array.from(f,d=>d*scale);
    return {x,y,radius,metrics:metrics(radius)};
  }
  return Object.assign(sample,{target,count:n+1});
}

// A fullscreen pass looks up the occupied radius at each display pixel.
// No shape vertices, line strips or contour reconstruction in the draw pass.
const shader=`
struct Layer { position:vec4f, color:vec4f, basis:vec4f }
@group(0) @binding(0) var<storage,read> layers:array<Layer>;
@group(0) @binding(1) var<storage,read> masks:array<f32>;
@vertex fn vs(@builtin(vertex_index) i:u32)->@builtin(position) vec4f {
  return vec4f(f32((i<<1u)&2u)*2.-1.,f32(i&2u)*2.-1.,0.,1.);
}
@fragment fn fs(@builtin(position) p:vec4f)->@location(0) vec4f {
  // Union occupied pixels before extracting the stroke. Overlapping
  // contributors have one exterior, never two lines crossing inside it.
  var color=vec4f(0.);
  var nearest=1e10;
  var thickness=0.;
  for(var i=0u;i<arrayLength(&layers);i++){
    let layer=layers[i];let pos=layer.position;
    let delta=p.xy-pos.xy;
    let d=vec2f(dot(delta,layer.basis.xy),dot(delta,layer.basis.zw));
    if(pos.w<0.){
      let local=d;
      let point=select(local,local.yx,pos.w< -10.)/pos.z;
      let u=clamp(.5+point.x/(2.*(abs(pos.w)-select(0.,10.,pos.w< -10.))),0.,1.)*1023.;
      let k=i*2048u+min(1022u,u32(u))*2u;
      let off=u-f32(k-i*2048u)*.5;
      let c=mix(masks[k],masks[k+2u],off);
      let h=mix(masks[k+1u],masks[k+3u],off);
      let heightValue=sign(h)*sqrt(abs(h));
      let distance=max(abs(point.y-c)-heightValue,abs(point.x)-(abs(pos.w)-select(0.,10.,pos.w< -10.)));
      let alpha=clamp(.5-distance*pos.z,0.,1.);
      color=mix(color,layer.color,alpha);
      continue;
    }
    let u=fract(atan2(d.y,d.x)/6.28318530718+1.)*2048.;
    let start=i*2048u;
    let dist=length(d);
    // Evaluate the ink footprint across the pixel. A steep change of
    // radius must never extrapolate the stroke along a whole ray.
    var sdf=1e10;
    var interior=false;
    var prev=0.;
    for(var k=-6;k<=6;k++){
      let offset=f32(k)*(pos.w*.5+.7)/6.;
      let angle=u+offset*325.9493/max(1.,dist)+2048.;
      let j=u32(angle);
      let a=masks[start+(j&2047u)];let b=masks[start+((j+1u)&2047u)];
      let gap=dist-mix(a,b,fract(angle))*pos.z;
      if(k==0){interior=gap<0.;}
      if(k> -6){
        let step=(pos.w*.5+.7)/6.;
        let delta=vec2f(step,gap-prev);
        let point=vec2f(offset,gap);
        sdf=min(sdf,length(point-delta*clamp(dot(point,delta)/dot(delta,delta),0.,1.)));
      }
      prev=gap;
    }
    if(interior){sdf=-sdf;}
    if(sdf<nearest){nearest=sdf;thickness=pos.w;color=layer.color;}
  }
  if(layers[0].position.w<0.){return color;}
  return color*clamp(.5+thickness*.5-abs(nearest),0.,1.);
}`;
export async function pixelDisplay(container,device,signal){
  const canvas=document.createElement('canvas');
  canvas.dataset.field='polar';
  canvas.style.cssText='position:absolute;pointer-events:none;z-index:10000';
  canvas.hidden=true;container.append(canvas);
  const ctx=canvas.getContext('webgpu'),format=navigator.gpu.getPreferredCanvasFormat();
  ctx.configure({device,format,alphaMode:'premultiplied',usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC});
  const module=device.createShaderModule({code:shader});
  const pipeline=await device.createRenderPipelineAsync({layout:'auto',vertex:{module,entryPoint:'vs'},
    fragment:{module,entryPoint:'fs',targets:[{format}]}});
  let previous,storage=[],group,count=0;
  function clear(){canvas.style.display='none';canvas.hidden=true;if(previous)previous.style.visibility='';previous=null}
  signal.addEventListener('abort',()=>{clear();canvas.remove();storage.forEach(b=>b.destroy());ctx.unconfigure()});
  // A camera gesture must redraw the field even when playback is paused.
  let current,request;
  function refresh(){
    if(!current||request||signal.aborted)return;
    request=requestAnimationFrame(()=>{request=0;if(current&&!signal.aborted)draw(current)});
  }
  for(const type of ['pointermove','pointerup','wheel','dblclick'])
    container.addEventListener(type,e=>{if(type!=='pointermove'||e.buttons)refresh()},{signal,passive:true});
  const observer=new ResizeObserver(refresh);
  observer.observe(container);
  signal.addEventListener('abort',()=>{observer.disconnect();cancelAnimationFrame(request)});
  return draw;
  function draw(frame){
    if(!frame?.calibration)current=frame?.fields?frame:null;
    if(!frame?.fields){clear();return}
    const base=container.querySelector('.vf-geom-canvas');
    if(!base)return;
    if(!canvas.isConnected)container.append(canvas);
    previous=base;base.style.visibility='hidden';
    const box=base.getBoundingClientRect(),outer=container.getBoundingClientRect();
    canvas.hidden=false;canvas.style.display='block';
    Object.assign(canvas.style,{left:box.left-outer.left+'px',top:box.top-outer.top+'px',width:box.width+'px',height:box.height+'px'});
    if(canvas.width!==base.width||canvas.height!==base.height){canvas.width=base.width;canvas.height=base.height}
    if(count!==frame.fields.length){
      count=frame.fields.length;
      storage.forEach(b=>b.destroy());
      storage=[12,2048].map(n=>device.createBuffer({size:count*n*4,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}));
      group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:storage.map((buffer,binding)=>({binding,resource:{buffer}}))});
    }
    const params=[];
    const id=base.closest('.vf-frame')?.dataset.vfFrameId;
    const rec=VfDisplay.__test.frameViewRecord(id);
    const owner=(rec.simple2DGeomSpec??rec.latestGeomSpec)?.meshes?.[0];
    const live=owner?.axis_ticks?.__vf_live_mutated&&owner.axis_ticks;
    const ratio=canvas.width/box.width;
    frame.fields.forEach(({x,y,radius,color,width,axes,span,vertical,origin},i)=>{
      device.queue.writeBuffer(storage[1],8192*i,radius);
      const cfg=live||axes||owner.axis_ticks;
      const view=VfDisplay.__test.computeAxisCrosshairRenderState(owner,cfg,box.width,box.height).view;
      const [cx,cy]=view.dataToPoint(...(span?origin??[0,0]:[x,y]));
      const o=view.dataToPoint(0,0),u=view.dataToPoint(1,0),v=view.dataToPoint(0,1);
      const sx=Math.hypot(u[0]-o[0],u[1]-o[1]),sy=Math.hypot(v[0]-o[0],v[1]-o[1]);
      const scale=Math.min(sx,sy);
      params.push(cx*ratio,cy*ratio,scale*ratio,span?-span-(vertical?10:0):width*ratio,...color,
        ...u.map((p,j)=>(p-o[j])*scale/(sx*sx)),...v.map((p,j)=>(p-o[j])*scale/(sy*sy)));
    });
    device.queue.writeBuffer(storage[0],0,new Float32Array(params));
    const encoder=device.createCommandEncoder(),texture=frame.calibration?
      device.createTexture({size:[canvas.width,canvas.height],format,usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC}):
      ctx.getCurrentTexture();
    const pass=encoder.beginRenderPass({colorAttachments:[{view:texture.createView(),loadOp:'clear',storeOp:'store',clearValue:[0,0,0,0]}]});
    pass.setPipeline(pipeline);pass.setBindGroup(0,group);pass.draw(3);pass.end();
    device.queue.submit([encoder.finish()]);frame.pixelTexture={texture,format,width:canvas.width,height:canvas.height};
  };
}
