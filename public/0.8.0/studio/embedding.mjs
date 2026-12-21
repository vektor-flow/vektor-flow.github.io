// Each group reduces one retained VKF mesh. Layout is XYZ, normal, RGBA.
import { ready } from "./appearance.mjs";
const source = `
@group(0) @binding(0) var<storage,read> v:array<f32>;
@group(0) @binding(1) var<storage,read_write> out:array<vec4f>;
@group(0) @binding(2) var<storage,read> spans:array<vec4u>;
@group(0) @binding(3) var<storage,read_write> history:array<vec4f>;
fn xy(i:u32)->vec2f{return vec2f(v[i],v[i+1]);}
fn cross2(a:vec2f,b:vec2f)->f32{return a.x*b.y-a.y*b.x;}
// Discrete bending energy per vertex. Omit degenerate edges and the
// internal cut of a strip. Corners are retained, never blurred.
fn bend(a:vec2f,b:vec2f,c:vec2f)->f32{
 let u=b-a;let v=c-b;let l=length(u);let r=length(v);
 if(min(l,r)<1e-6){return 0.;}
 let angle=atan2(abs(cross2(u,v)),dot(u,v));
 return 2.*angle*angle/(l+r);
}
var<workgroup> bending:array<f32,64>;
var<workgroup> sums:array<array<vec4f,64>,7>;
@compute @workgroup_size(64)
fn reduce(@builtin(local_invocation_index) k:u32,@builtin(workgroup_id) g:vec3u){
 let span=spans[g.x];
 sums[0][k]=vec4f(1e30);sums[1][k]=vec4f(-1e30);
 let repeated=span.z==1u && span.y>=4u && distance(xy(span.x),xy(span.x+10u*(span.y-1u)))<1e-5;
 let closed=span.z==3u||repeated;
 let count=span.y-select(0u,1u,repeated);
 for(var j=k;j<count;j+=64u){
  let i=span.x+10u*j;
  let p=vec3f(v[i],v[i+1],v[i+2]);
  let q=vec4f(p,length(p));
  if(closed||(span.z==1u && j+1u<span.y)){
   let a=p.xy;let b=xy(span.x+10u*((j+1u)%count));
   if(j>0u||closed){
    let prev=select(j-1u,count-1u,j==0u);
    bending[k]+=bend(xy(span.x+10u*prev),a,b);
   }
   let det=cross2(a,b);
   sums[6][k]+=vec4f(det,distance(a,b),det*(a+b));
  }
  if(span.z==2u && j%4u==0u && j+3u<span.y){
   let a=p.xy;let b=xy(i+10);let c=xy(i+20);let d=xy(i+30);
   let ab=abs(cross2(b-a,d-a));let cd=abs(cross2(c-a,d-a));
   if(j>0u){bending[k]+=bend(xy(i-40u),a,c)+bend(xy(i-30u),b,d);}
   var boundary=distance(a,c)+distance(b,d);
   if(j==0u){boundary+=distance(a,b);}
   if(j+4u==span.y){boundary+=distance(c,d);}
   sums[6][k]+=vec4f(ab+cd,boundary,ab*(a+b+d)+cd*(a+c+d));
  }
  sums[0][k]=min(sums[0][k],q);sums[1][k]=max(sums[1][k],q);
  sums[2][k]+=q;
  sums[3][k]+=q*q;
  sums[4][k]+=vec4f(v[i+6],v[i+7],v[i+8],v[i+9]);
  sums[5][k]+=vec4f(p*p.yzx,1.);
 }
 for(var step=32u;step>0u;step/=2u){
  workgroupBarrier();
  if(k<step){
   bending[k]+=bending[k+step];
   sums[0][k]=min(sums[0][k],sums[0][k+step]);
   sums[1][k]=max(sums[1][k],sums[1][k+step]);
   for(var n=2;n<7;n++){sums[n][k]+=sums[n][k+step];}
  }
 }
 if(k==0u){
  let mean=sums[2][0]/f32(count);
  let base=g.x*9u;
  out[base]=sums[0][0];out[base+1]=sums[1][0];out[base+2]=mean;
  out[base+3]=max(vec4f(0.),sums[3][0]/f32(count)-mean*mean);
  out[base+4]=sums[4][0]/f32(count);
  out[base+5]=vec4f(sums[5][0].xyz/f32(count)-mean.xyz*mean.yzx,f32(count));
  out[base+5].y=select(-1.,bending[0],span.z!=0u);
  let geo=sums[6][0];
  let filled=(closed||span.z==2u)&&abs(geo.x)>1e-6;
  let center=select(mean.xy,geo.zw/(3.*geo.x),filled);
  out[base+6]=vec4f(select(-1.,abs(geo.x)*.5,filled),geo.y,center);
  let variance=out[base+3];let axes=vec2f(variance.x-variance.y,2.*out[base+5].x);
  let oriented=length(axes)>max(.00001,.005*(variance.x+variance.y));
  let angle=select(10.,.5*atan2(axes.y,axes.x),oriented);
  let t=bitcast<f32>(span.w);let h=g.x*2u;
  let old=history[h];let last=history[h+1];let dt=t-old.z;
  let valid=last.w>0. && abs(dt)>.0001 && abs(dt)<.8 && last.z*dt>=0.;
  let vel=select(vec2f(0.),(center-old.xy)/dt,valid);
  let da=2.*(angle-old.w);
  let angular=select(1e30,atan2(sin(da),cos(da))*.5/dt,valid&&oriented&&old.w<5.);
  let acc=select(vec2f(1e30),2.*(vel-last.xy)/(dt+last.z),valid&&abs(last.z)>.0001);
  out[base+7]=vec4f(select(vec2f(1e30),vel,valid),angular,select(1e30,angle,oriented));
  out[base+8]=vec4f(acc,select(1e30,length(vel),valid),select(1e30,length(acc),abs(acc.x)<1e29));
  history[h]=vec4f(center,t,angle);
  history[h+1]=vec4f(vel,select(0.,dt,valid),1.);
 }
}`;
const keys = ["min", "max", "mean", "variance"]
  .flatMap((k) => ["x", "y", "z", "radius"].map((a) => k + " " + a))
  .concat([
    "red",
    "green",
    "blue",
    "alpha",
    "cov xy",
    "boundary bending",
    "cov zx",
    "samples",
    "area",
    "path length",
    "position x",
    "position y",
    "velocity x",
    "velocity y",
    "angular velocity rad/s",
    "axis angle rad",
    "acceleration x",
    "acceleration y",
    "speed",
    "acceleration",
  ]);
export async function embedding(signal) {
  const {device}=await ready();
  const pipeline=await device.createComputePipelineAsync({
      layout: "auto",
      compute: {
        module: device.createShaderModule({ code: source }),
        entryPoint: "reduce",
      },
    });
  let cache;
  function clear() {
    if (cache) for (const b of cache.buffers) b.destroy();
    cache = null;
  }
  signal.addEventListener("abort", clear);
  return async (frame, time, epoch) => {
    // Queue the upload synchronously. A late tick may reuse the arena
    // immediately after record() returns, before the next microtask.
    if (signal.aborted) return {};
    const spans = frame.scene.meshes
      .map((m) => ({
        ...m.vertices,
        // _U closes through the index buffer, with no duplicate vertex.
        kind: m.topology === "line-list" ? (m.indices?.length===m.vertices.length/5?3:1) : (frame.division || (frame.scene.mixed && m.quad_indices)) ? 2 : 0,
      }))
      .filter((v) => v.length >= 10);
    if (!spans.length) return {};
    const size = spans.length * 144,
      U = GPUBufferUsage;
    const length = spans.reduce((n, v) => n + v.length * 4, 0);
    if (
      !cache ||
      cache.epoch !== epoch ||
      cache.length < length ||
      cache.size < size
    ) {
      clear();
      const buffers = [length, size, spans.length * 16, spans.length * 32].map(
        (size, i) =>
          device.createBuffer({
            size,
            usage: U.STORAGE | (i === 1 ? U.COPY_SRC : U.COPY_DST),
          }),
      );
      const group = device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: buffers.map((buffer, binding) => ({
          binding,
          resource: { buffer },
        })),
      });
      cache = { buffers, group, length, size, epoch };
    }
    const { buffers, group } = cache,
      layout = [];
    const packed = spans.every((v,i)=>!i||v.byte_offset===spans[i-1].byte_offset+spans[i-1].length*4);
    if(packed)device.queue.writeBuffer(buffers[0],0,frame.arena.buffer,frame.arena.byteOffset+spans[0].byte_offset,length);
    let offset = 0;
    for (const v of spans) {
      layout.push(
        offset / 4,
        v.length / 10,
        v.kind,
        new Uint32Array(new Float32Array([time]).buffer)[0],
      );
      if(!packed)device.queue.writeBuffer(
        buffers[0],
        offset,
        frame.arena.buffer,
        frame.arena.byteOffset + v.byte_offset,
        v.length * 4,
      );
      offset += v.length * 4;
    }
    device.queue.writeBuffer(buffers[2], 0, new Uint32Array(layout));
    const read = device.createBuffer({ size, usage: U.COPY_DST | U.MAP_READ });
    try {
      const enc = device.createCommandEncoder(),
        pass = enc.beginComputePass();
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, group);
      pass.dispatchWorkgroups(spans.length);
      pass.end();
      enc.copyBufferToBuffer(buffers[1], 0, read, 0, size);
      device.queue.submit([enc.finish()]);
      await read.mapAsync(GPUMapMode.READ);
      const numbers = new Float32Array(read.getMappedRange()),
        result = {};
      spans.forEach((v, i) =>
        keys.forEach((name, k) => {
          const value = numbers[i * 36 + k];
          if (
            Math.abs(value) >= 1e29 ||
            !Number.isFinite(value) ||
            ((name === "area" || name === "boundary bending") && value < 0) ||
            (name === "path length" && !v.kind) ||
            / z$|cov yz|cov zx/.test(name)
          )
            return;
          result["Embedding " + (i + 1) + "." + name] = value;
        }),
      );
      return result;
    } finally {
      read.destroy();
    }
  };
}
