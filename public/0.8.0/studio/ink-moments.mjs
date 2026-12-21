// Four-connected foreground. Its Euler characteristic is pixels minus
// adjacent pairs plus full 2x2 squares. All topological work stays on GPU.
import { ready } from "./appearance.mjs";
const shader = `
@group(0) @binding(0) var tex:texture_2d<f32>;
@group(0) @binding(1) var<storage,read_write> parent:array<atomic<u32>>;
@group(0) @binding(2) var<storage,read_write> sum:array<atomic<u32>>;
@group(0) @binding(3) var<uniform> bg:vec4f;
@group(0) @binding(4) var<storage,read_write> result:array<vec4f>;
@group(0) @binding(5) var<storage,read_write> history:array<vec4f>;
fn inside(p:vec2i)->bool{
 if(any(p<vec2i(0))||any(p>=vec2i(textureDimensions(tex)))){return false;}
 let c=textureLoad(tex,p,0);
 return length(c.rgb-bg.xyz*c.a)>.14;
}
fn root(start:u32)->u32{
 var a=start;
 loop{
  let b=atomicLoad(&parent[a]);
  if(b==a){break;}
  let c=atomicLoad(&parent[b]);atomicMin(&parent[a],c);a=c;
 }
 return a;
}
fn join(a:u32,b:u32){
 var i=a;var j=b;
 loop{
  i=root(i);j=root(j);
  if(i==j){break;}
  let hi=max(i,j);let lo=min(i,j);
  let old=atomicMin(&parent[hi],lo);
  if(old==hi){break;}
  i=old;j=lo;
 }
}
@compute @workgroup_size(8,8)
fn mark(@builtin(global_invocation_id) id:vec3u){
 let d=textureDimensions(tex);let p=vec2i(id.xy);
 if(any(id.xy>=d)||!inside(p)){return;}
 let i=id.y*d.x+id.x;

 let u=(vec2f(p)+.5)/vec2f(d);
 let rgb=textureLoad(tex,p,0).rgb;
 let l=inside(p-vec2i(1,0));let t=inside(p-vec2i(0,1));
 // Each pixel starts in a run. Only junctions between two runs
 // require atomic unions in the second pass.
 var link=i;
 if(l){link=i-1u;}else if(t){link=i-d.x;}
 atomicStore(&parent[i],link);
 atomicAdd(&sum[0],1u);
 atomicAdd(&sum[1],u32(l)+u32(t));
 if(l&&t&&inside(p-vec2i(1,1))){atomicAdd(&sum[2],1u);}
 let values=array<f32,8>(u.x,u.y,u.x*u.x,u.y*u.y,u.x*u.y,rgb.r,rgb.g,rgb.b);
 let scale=f32(max(1u,4000000000u/(d.x*d.y)));
 for(var k=0u;k<8u;k++){atomicAdd(&sum[4+k],u32(round(values[k]*scale)));}
}
@compute @workgroup_size(8,8)
fn connect(@builtin(global_invocation_id) id:vec3u){
 let d=textureDimensions(tex);let p=vec2i(id.xy);
 if(any(id.xy>=d)||!inside(p)){return;}
 let i=id.y*d.x+id.x;
 // The filled 2x2 square already has a path through its top-left.
 if(inside(p-vec2i(1,0))&&inside(p-vec2i(0,1))&&!inside(p-vec2i(1,1))){
  join(i-1u,i-d.x);
 }
}
fn mean(k:u32)->f32{
 let d=textureDimensions(tex);
 return f32(atomicLoad(&sum[k]))/f32(max(1u,atomicLoad(&sum[0])))/f32(max(1u,4000000000u/(d.x*d.y)));
}
@compute @workgroup_size(8,8)
fn inspect(@builtin(global_invocation_id) id:vec3u){
 let d=textureDimensions(tex);let p=vec2i(id.xy);
 if(any(id.xy>=d)||!inside(p)){return;}
 let i=id.y*d.x+id.x;
 if(atomicLoad(&parent[i])==i){atomicAdd(&sum[3],1u);}
 let c=vec2i(round(2.*vec2f(mean(4),mean(5))*vec2f(d)-1.))-p;
 if(inside(vec2i(c.x,p.y))){atomicAdd(&sum[12],1u);}
 if(inside(vec2i(p.x,c.y))){atomicAdd(&sum[13],1u);}
 if(inside(c)){atomicAdd(&sum[14],1u);}
}
@compute @workgroup_size(1)
fn finish(){
 let n=f32(atomicLoad(&sum[0]));let pairs=f32(atomicLoad(&sum[1]));
 let squares=f32(atomicLoad(&sum[2]));let count=f32(atomicLoad(&sum[3]));
 let dim=vec2f(textureDimensions(tex));
 let c=vec2f(mean(4),mean(5));let pos=c*dim;
 let variance=(vec2f(mean(6),mean(7))-c*c)*dim*dim;
 let axes=vec2f(variance.x-variance.y,2.*(mean(8)-c.x*c.y)*dim.x*dim.y);
 let valid=length(axes)>.025*max(1.,variance.x+variance.y);
 let angle=select(10.,.5*atan2(axes.y,axes.x),valid);
 let old=history[0];let last=history[1];let dt=bg.w-old.z;
 let ok=last.w>0. && abs(dt)>.0001 && abs(dt)<.8 && last.z*dt>=0. && n>0.;
 let velocity=select(vec2f(0.),(pos-old.xy)/dt,ok);
 let da=2.*(angle-old.w);
 let angular=select(1e30,.5*atan2(sin(da),cos(da))/dt,ok&&valid&&old.w<5.);
 let acceleration=select(1e30,2.*length(velocity-last.xy)/abs(dt+last.z),ok&&abs(last.z)>.0001);
 history[0]=vec4f(pos,bg.w,angle);history[1]=vec4f(velocity,select(0.,dt,ok),min(1.,n));
 result[0]=vec4f(n,4.*n-2.*pairs,count,count-n+pairs-squares);
 result[1]=vec4f(pos,mean(9),mean(10));
 result[2]=vec4f(mean(11),f32(atomicLoad(&sum[12]))/max(n,1.),f32(atomicLoad(&sum[13]))/max(n,1.),f32(atomicLoad(&sum[14]))/max(n,1.));
 result[4]=vec4f(select(1e30,angle,valid),select(vec2f(1e30),velocity,ok),0.);
 result[3]=vec4f(select(1e30,length(velocity),ok),angular,acceleration,count-(count-n+pairs-squares));
}`;
const keys = [
  "Ink area px²",
  "Perimeter px",
  "Objects",
  "Holes",
  "Position x px",
  "Position y px",
  "Red",
  "Green",
  "Blue",
  "Mirror x",
  "Mirror y",
  "Half turn",
  "Speed px/s",
  "Angular rad/s",
  "Accel px/s²",
  "Euler χ",
  "Ink angle rad",
  "Vx px/s",
  "Vy px/s",
];
export async function inkMoments(signal, renderer) {
  const device = renderer?._device ?? (await ready()).device,
    U = GPUBufferUsage,
    S = GPUShaderStage.COMPUTE;
  const module = device.createShaderModule({ code: shader });
  const layout = device.createBindGroupLayout({
    entries: [
      { texture: {} },
      { buffer: { type: "storage" } },
      { buffer: { type: "storage" } },
      { buffer: { type: "uniform" } },
      { buffer: { type: "storage" } },
      { buffer: { type: "storage" } },
    ].map((e, binding) => ({ ...e, binding, visibility: S })),
  });
  const pl = device.createPipelineLayout({ bindGroupLayouts: [layout] });
  const pipelines = await Promise.all(
    ["mark", "connect", "inspect", "finish"].map((entryPoint) =>
      device.createComputePipelineAsync({
        layout: pl,
        compute: { module, entryPoint },
      }),
    ),
  );
  let cache;
  const clear = () => {
    if (cache) for (const item of cache.resources) item.destroy();
    cache = null;
  };
  signal.addEventListener("abort", clear);
  return async (canvas, bg, t, epoch) => {
    if (signal.aborted || !canvas) return {};
    const { width: w, height: h } = canvas;
    if (!w || !h) return {};
    const key = [w, h, epoch, canvas.format].join("/");
    if (cache?.key !== key) {
      clear();
      const tex = device.createTexture({
        size: [w, h],
        format: canvas.format ?? "rgba8unorm",
        usage:
          GPUTextureUsage.COPY_DST |
          GPUTextureUsage.TEXTURE_BINDING |
          GPUTextureUsage.RENDER_ATTACHMENT,
      });
      const resources = [
        tex,
        ...[w * h * 4, 64, 16, 80, 32].map((size, i) =>
          device.createBuffer({
            size,
            usage:
              i === 2
                ? U.UNIFORM | U.COPY_DST
                : U.STORAGE | U.COPY_DST | U.COPY_SRC,
          }),
        ),
      ];
      const group = device.createBindGroup({
        layout,
        entries: resources.map((item, binding) => ({
          binding,
          resource: binding ? { buffer: item } : tex.createView(),
        })),
      });
      cache = { resources, group, key };
    }
    const {
      resources: [tex, , sum, params, out],
      group,
    } = cache;
    const enc = device.createCommandEncoder();
    if (canvas.texture) {
      enc.copyTextureToTexture({ texture: canvas.texture }, { texture: tex }, [
        w,
        h,
      ]);

    } else
      device.queue.copyExternalImageToTexture(
        { source: canvas },
        { texture: tex, premultipliedAlpha: true },
        [w, h],
      );
    device.queue.writeBuffer(
      params,
      0,
      new Float32Array([...bg.slice(0, 3), t]),
    );
    const read = device.createBuffer({
      size: 80,
      usage: U.COPY_DST | U.MAP_READ,
    });
    try {
      enc.clearBuffer(sum);
      for (const [i, pipeline] of pipelines.entries()) {
        const pass = enc.beginComputePass();
        pass.setPipeline(pipeline);
        pass.setBindGroup(0, group);
        if (i === 3) pass.dispatchWorkgroups(1);
        else pass.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8));
        pass.end();
      }
      enc.copyBufferToBuffer(out, 0, read, 0, 80);
      device.queue.submit([enc.finish()]);
      await read.mapAsync(GPUMapMode.READ);
      const v = new Float32Array(read.getMappedRange());
      return Object.fromEntries(
        keys.flatMap((k, i) => (Math.abs(v[i]) < 1e29 ? [[k, v[i]]] : [])),
      );
    } finally {
      read.destroy();
    }
  };
}
