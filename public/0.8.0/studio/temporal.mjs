import { ready } from "./appearance.mjs";

// Each work item fits a local quadratic to a single scalar in physical
// seconds. Refit the neighborhood after a seek instead of differentiating
// the arrival order. Discrete quantities never enter the fit.
const channels = [
  "Position x",
  "Position y",
  "Position x px",
  "Position y px",
  "Angle rad",
  "Ink angle rad",
  "Ink area px²",
  "Perimeter px",
  "Red",
  "Green",
  "Blue",
  "Mirror x",
  "Mirror y",
  "Half turn",
];
const shader = `
struct Params {count:u32, width:u32, duration:f32, first:u32}
@group(0) @binding(0) var<uniform> cfg:Params;
@group(0) @binding(1) var<storage,read> data:array<f32>;
@group(0) @binding(2) var<storage,read_write> output:array<vec4f>;
@compute @workgroup_size(64)
fn fit(@builtin(global_invocation_id) id:vec3u){
 let i=id.x+cfg.first;let k=id.y;
 if(i>=cfg.count){return;}
 let stride=cfg.width+1u;
 let center=data[i*stride];let originValue=data[i*stride+1+k];
 let at=id.x*cfg.width+k;
 output[at]=vec4f(originValue,1e30,1e30,0.);
 if(abs(originValue)>1e29){return;}
 let width=select(.14,.105,k<2u);
 var s=vec4f(0.);var s4=0.;var rhs=vec3f(0.);
 var count=0u;
 for(var j=0u;j<cfg.count;j++){
  let u=data[j*stride];
  for(var mirror=0;mirror<2;mirror++){
  if(mirror==1 && (u==0.||u==1.)){continue;}
  let x=(select(u,select(-u,2.-u,center>.5),mirror==1)-center)/width;
  if(abs(x)>=1.){continue;}
  var y=data[j*stride+1+k];
  if(abs(y)>1e29){continue;}
  y-=originValue;
  if(k==4u||k==5u){y=.5*atan2(sin(2.*y),cos(2.*y));}
  let w=(1.-x*x)*(1.-x*x);
  s+=w*vec4f(1.,x,x*x,x*x*x);s4+=w*x*x*x*x;
  rhs+=w*y*vec3f(1.,x,x*x);count++;
  }
 }
 let a=s.xyz;let b=s.yzw;let c=vec3f(s.zw,s4);
 let det=dot(a,cross(b,c));
 if(count<4u||det<.000001){return;}
 let sol=vec3f(dot(rhs,cross(b,c)),dot(rhs,cross(c,a)),dot(rhs,cross(a,b)))/det;
 let seconds=width*cfg.duration;
 // The reflected neighborhood is even at the boundary. Its linear
 // coefficient is exactly zero. Do not amplify f32 cancellation in A*v.
 let velocity=select(sol.y/seconds,0.,center==0.||center==1.);
 output[at]=vec4f(originValue+sol.x,velocity,2.*sol.z/(seconds*seconds),1.);
}`;
export async function temporal(signal, duration) {
  const { device } = await ready(),
    U = GPUBufferUsage;
  const pipeline = await device.createComputePipelineAsync({
    layout: "auto",
    compute: {
      module: device.createShaderModule({ code: shader }),
      entryPoint: "fit",
    },
  });
  const width = channels.length,
    bytes = 101 * width * 16;
  const params = device.createBuffer({
    size: 16,
    usage: U.UNIFORM | U.COPY_DST,
  });
  const data = device.createBuffer({
    size: 101 * (width + 1) * 4,
    usage: U.STORAGE | U.COPY_DST,
  });
  const out = device.createBuffer({
    size: bytes,
    usage: U.STORAGE | U.COPY_SRC,
  });
  const group = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [params, data, out].map((buffer, binding) => ({
      binding,
      resource: { buffer },
    })),
  });
  signal.addEventListener("abort", () => {
    for (const b of [params, data, out]) b.destroy();
  });
  const upload=new Float32Array(101*(width+1));
  return async (points,first=0,end=points.length) => {
    const count = points.length;
    const header = new Uint32Array([count, width, 0, first]);
    new Float32Array(header.buffer)[2] = duration;
    device.queue.writeBuffer(params, 0, header);
    let cursor=0;
    for(const p of points){
      upload[cursor++]=p.q;
      for(const key of channels)upload[cursor++]=p.raw[key]??1e30;
    }
    device.queue.writeBuffer(data,0,upload,0,cursor);
    const size = (end-first) * width * 16,
      read = device.createBuffer({ size, usage: U.MAP_READ | U.COPY_DST });
    try {
      const encoder = device.createCommandEncoder(),
        pass = encoder.beginComputePass();
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, group);
      pass.dispatchWorkgroups(Math.ceil((end-first) / 64), width);
      pass.end();
      encoder.copyBufferToBuffer(out, 0, read, 0, size);
      device.queue.submit([encoder.finish()]);
      await read.mapAsync(GPUMapMode.READ);
      const v = new Float32Array(read.getMappedRange());
      return points.slice(first,end).map(({ raw, q }, i) => {
        const row = { ...raw },
          get = (k, j) => v[(i * width + k) * 4 + j];
        for (const key of Object.keys(row))
          if (key.startsWith("A ×") || key === "Vx px/s" || key === "Vy px/s")
            delete row[key];
        for (let k = 2; k < width; k++) {
          if (get(k, 3) && q > 0 && q < 1) row[channels[k]] = get(k, 0);
        }
        for (const k of [0, 2]) {
          const pixel = k === 2,
            unit = pixel ? "px" : "u",
            area = row[pixel ? "Ink area px²" : "Area u²"];
          const speed = "Speed " + unit + "/s",
            accel = "Accel " + unit + "/s²";
          for (const name of [
            speed,
            accel,
            pixel ? "Angular rad/s" : "Rotation rad/s",
          ])
            delete row[name];
          if (!pixel) {
            delete row["Velocity x"];
            delete row["Velocity y"];
          }
          if (!get(k, 3)) continue;
          const vx = get(k, 1),
            vy = get(k + 1, 1);
          row[speed] = Math.hypot(vx, vy);
          row[accel] = Math.hypot(get(k, 2), get(k + 1, 2));
          if (!pixel) {
            row["Velocity x"] = vx;
            row["Velocity y"] = vy;
          }
          const angular = pixel ? 5 : 4;
          if (get(angular, 3))
            row[pixel ? "Angular rad/s" : "Rotation rad/s"] = get(angular, 1);
          if (area > 0) {
            row["A × speed " + unit + "³/s"] = area * row[speed];
            row["A × vx " + unit + "³/s"] = area * vx;
            row["A × vy " + unit + "³/s"] = area * vy;
          }
        }
        return row;
      });
    } finally {
      read.destroy();
    }
  };
}
