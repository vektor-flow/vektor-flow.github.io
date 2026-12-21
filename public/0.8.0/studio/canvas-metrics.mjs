// Reduce the visible projection on the GPU. Only four scalar sums leave
// the device. Geometry and native ink canvases use the same fragment pass.
const shader=`
@group(0) @binding(0) var pixels:texture_2d<f32>;
@group(0) @binding(1) var<storage,read_write> sums:array<atomic<u32>,4>;
@group(0) @binding(2) var<uniform> bg:vec4f;
@vertex fn vertex(@builtin(vertex_index) i:u32)->@builtin(position) vec4f {
  return vec4f(f32((i<<1u)&2u)*2.-1.,f32(i&2u)*2.-1.,0.,1.);
}
fn coverage(p:vec2i)->f32{
  let c=textureLoad(pixels,p,0);
  return clamp(length(c.rgb-c.a*bg.rgb)/max(.001,bg.w),0.,1.);
}
@fragment fn fragment(@builtin(position) at:vec4f)->@location(0) f32{
  let p=vec2i(at.xy);
  let u=at.xy/vec2f(textureDimensions(pixels));
  let a=coverage(p);
  let edge=length(vec2f(a-coverage(p+vec2i(1,0)),a-coverage(p+vec2i(0,1))));
  if(a>0.001){
    atomicAdd(&sums[0],u32(round(a*128.)));
    atomicAdd(&sums[1],u32(round(a*u.x*128.)));
    atomicAdd(&sums[2],u32(round(a*u.y*128.)));
  }
  if(edge>0.001){atomicAdd(&sums[3],u32(round(edge*128.)));}
  return a;
}`;

export function canvasMetrics(container,signal,restoreInk){
  let device,pipeline,failed=false;
  const layers=new Map();
  function fail(e){if(!failed&&!signal.aborted)console.error(e);failed=true}
  async function init(){
    const adapter=await navigator.gpu.requestAdapter();
    device=await adapter.requestDevice();
    if(signal.aborted){device.destroy();return}
    const module=device.createShaderModule({code:shader});
    pipeline=await device.createRenderPipelineAsync({layout:'auto',
      vertex:{module,entryPoint:'vertex'},fragment:{module,entryPoint:'fragment',targets:[{format:'r8unorm'}]}});
  }
  init().catch(fail);
  signal.addEventListener('abort',()=>device?.destroy());
  function read(canvas,background){
    const {width,height}=canvas;
    let layer=layers.get(canvas);
    if(!layer||layer.width!==width||layer.height!==height){
      if(layer)for(const resource of [layer.source,layer.output,layer.bg,layer.sums])resource.destroy();
      const size=[width,height];
      const source=device.createTexture({size,format:'rgba8unorm',usage:GPUTextureUsage.COPY_DST|GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT});
      const output=device.createTexture({size,format:'r8unorm',usage:GPUTextureUsage.RENDER_ATTACHMENT});
      const sums=device.createBuffer({size:16,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST});
      const bg=device.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
      const bind=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
        {binding:0,resource:source.createView()},{binding:1,resource:{buffer:sums}},{binding:2,resource:{buffer:bg}}]});
      layer={width,height,source,output,sums,bg,bind};layers.set(canvas,layer);
    }
    const {source,output,sums,bg,bind}=layer;
    device.queue.copyExternalImageToTexture({source:canvas},{texture:source,premultipliedAlpha:true},[width,height]);
    device.queue.writeBuffer(bg,0,new Float32Array([...background.slice(0,3),.4]));
    const out=device.createBuffer({size:16,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST});
    const encoder=device.createCommandEncoder();
    encoder.clearBuffer(sums);
    const pass=encoder.beginRenderPass({colorAttachments:[{view:output.createView(),loadOp:'clear',storeOp:'discard'}]});
    pass.setPipeline(pipeline);pass.setBindGroup(0,bind);pass.draw(3);pass.end();
    encoder.copyBufferToBuffer(sums,0,out,0,16);device.queue.submit([encoder.finish()]);
    return out.mapAsync(GPUMapMode.READ).then(()=>{
      const [mass,x,y,edge]=new Uint32Array(out.getMappedRange());
      return {coverage:mass/(128*width*height),'center x':x/(mass||1),'center y':y/(mass||1),'edge length px':edge/128};
    }).finally(()=>out.destroy());
  }
  return async background=>{
    if(!pipeline||failed||signal.aborted)return {};
    try{
      restoreInk();
      const names=new Map();
      for(const canvas of container.querySelectorAll('canvas')){
        if(!canvas.width||!canvas.height||!canvas.clientWidth||!canvas.clientHeight)continue;
        const key=canvas.dataset.material==='gas'?'Gas':canvas.closest('.vf-plot-title')?'Heading pixels':
          canvas.dataset.vfNativeLabelState?'Label pixels':'Canvas';
        names.set(key,canvas);
      }
      return Object.fromEntries(await Promise.all([...names].map(async ([name,canvas])=>[name,await read(canvas,background)])));
    }catch(error){fail(error);return {}}
  };
}
