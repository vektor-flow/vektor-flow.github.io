// Device transport for compiler-issued graphics-precision World fields.
// A compute-only caller can keep output resident for the next GPU consumer.
// A renderer may instead lend its existing packed position/size + color buffer.
export function createResidentTracers(device, plan, output) {
  if(plan.kind==='vkf-orbits-f32-v1')return createGridWorld(device,plan,output);
  if(plan.kind==='vkf-spheres-f32-v1')return createSphereWorld(device,plan,output);
  const {count,seeds,parameters,wgsl}=plan;
  if(plan.kind!=='vkf-tracers-f32-v1'||!Number.isSafeInteger(count)||count<1||
      count>device.limits.maxComputeWorkgroupsPerDimension*128||
      count*32>device.limits.maxStorageBufferBindingSize||
      seeds.length!==count*8||parameters.length!==12||typeof wgsl!=='string')
    throw new TypeError('Invalid World tracer plan');
  const U=globalThis.GPUBufferUsage;
  const bytes=count*32;
  if(output && (output.size!==bytes||!(output.usage&U.STORAGE)))
    throw new TypeError('Incompatible World output buffer');
  const pipeline=device.createComputePipeline({label:'VKF World tracers',layout:'auto',
    compute:{module:device.createShaderModule({code:wgsl}),entryPoint:'main',
      ...(plan.movable ? {constants:{movable:1}} : {})}});
  const owned=[];
  function allocate(size,usage) {
    const buffer=device.createBuffer({size,usage,label:'VKF World tracers'});
    owned.push(buffer);
    return buffer;
  }
  let closed=false;
  function destroy() {
    if(closed)return;
    closed=true;
    for(const buffer of owned)buffer.destroy();
  }
  try {
    const launch=allocate(bytes,U.STORAGE|U.COPY_DST);
    output??=allocate(bytes,U.STORAGE|U.COPY_SRC|U.VERTEX);
    const field=allocate(64,U.UNIFORM|U.COPY_DST);
    const clock=new Float32Array(plan.movable ? 4 : 1);
    device.queue.writeBuffer(launch,0,new Float32Array(seeds));
    device.queue.writeBuffer(field,0,new Float32Array(parameters));
    const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
      entries:[launch,output,field].map((buffer,binding)=>({binding,resource:{buffer}}))});
    let lastTime=0;
    return {output,destroy,advanceTo(time){
      if(closed||!Number.isFinite(time)||time<0||time>1e9)throw new RangeError('Invalid World time or closed World');
      if(plan.movable){
        const rewind=time<lastTime;
        if(rewind)device.queue.writeBuffer(launch,0,new Float32Array(seeds));
        const source=plan.readEmitter(rewind);
        if(source?.length!==3 || !source.every(Number.isFinite))throw new TypeError('Invalid emitter position');
        clock.set(source,1);
        lastTime=time;
      }
      clock[0]=time;
      device.queue.writeBuffer(field,48,clock);
      const encoder=device.createCommandEncoder();
      const pass=encoder.beginComputePass({label:'VKF World tracers'});
      pass.setPipeline(pipeline);
      pass.setBindGroup(0,group);
      pass.dispatchWorkgroups(Math.ceil(count/128));
      pass.end();
      device.queue.submit([encoder.finish()]);
    }};
  }catch(error){destroy();throw error;}
}

// The compiler supplies the contact kernels. Only time and optional pointer input cross
// the host boundary during playback. Both state buffers stay on the device.
function createSphereWorld(device,plan,output) {
  const {count,parameters:p,velocity,wgsl}=plan;
  const U=GPUBufferUsage, size=count*48, groups=Math.ceil(count/128);
  const dims=[0,1,2].map(k=>Math.floor((p[k+4]-p[k])/(3*p[3]))+3);
  const gridBytes=4*dims[0]*dims[1]*dims[2];
  if(!Number.isSafeInteger(count)||count<=0||velocity.length!==3*count||p.length!==12||
      !(p[3]>0)||!dims.every(n=>n>=3)||!Number.isSafeInteger(gridBytes)||
      Math.max(size,gridBytes)>device.limits.maxStorageBufferBindingSize||
      groups>device.limits.maxComputeWorkgroupsPerDimension||output?.size!==count*32||
      !(output.usage&U.STORAGE))throw new RangeError('Invalid or oversized sphere World');
  const owned=[];
  function buffer(size,usage=U.STORAGE) {
    const b=device.createBuffer({label:'VKF sphere World',size,usage});
    owned.push(b);
    return b;
  }
  function destroy(){for(const b of owned)b.destroy()}
  try {
    const module=device.createShaderModule({code:wgsl,label:'VKF sphere contacts'});
    const [initialize,index,advance]=['initialize','index_spheres','advance'].map(entryPoint=>
      device.createComputePipeline({layout:'auto',compute:{module,entryPoint},label:'VKF '+entryPoint}));
    const states=[0,1].map(()=>buffer(size,U.STORAGE|U.COPY_SRC|U.COPY_DST));
    const reset=buffer(size,U.COPY_DST|U.COPY_SRC);
    const heads=buffer(gridBytes,U.STORAGE|U.COPY_DST), links=buffer(count*4);
    const uniform=buffer(96,U.UNIFORM|U.COPY_DST), seed=buffer(count*12,U.STORAGE|U.COPY_DST);
    device.queue.writeBuffer(seed,0,new Float32Array(velocity));
    device.queue.writeBuffer(uniform,0,new Float32Array(p));
    device.queue.writeBuffer(uniform,48,new Uint32Array([...dims,0]));
    // Each entry point gets only the bindings it needs. Grid buffers
    // change from writable to read-only at the compute pass boundary.
    const sets=new Map();
    for(const [pipeline,slots] of [[initialize,[0,4,6]],[index,[0,2,3,5]],[advance,[1,4,5,7,8,9]]]){
      const layout=pipeline.getBindGroupLayout(0);
      sets.set(pipeline,states.map((src,i)=>{
        const resources=[src,states[1-i],heads,links,output,uniform,seed,heads,links,src];
        return device.createBindGroup({layout,entries:slots.map(binding=>({binding,resource:{buffer:resources[binding]}}))});
      }));
    }
    let side=0, last=0;
    function dispatch(enc,pipeline) {
      const pass=enc.beginComputePass();
      pass.setPipeline(pipeline);
      pass.setBindGroup(0,sets.get(pipeline)[side]);
      pass.dispatchWorkgroups(groups);
      pass.end();
    }
    const init=device.createCommandEncoder();
    dispatch(init,initialize);
    init.copyBufferToBuffer(states[0],0,reset,0,size);
    device.queue.submit([init.finish()]);
    const dt=new Float32Array(1), grab=new Float32Array(8);
    let handle=plan.grab_radius ? plan.readEmitter?.(false) : null;
    let dragging=false;
    return {output,destroy,get state(){return states[side]},advanceTo(time){
      if(!Number.isFinite(time)||time<0)throw new RangeError('Invalid World time');
      const enc=device.createCommandEncoder();
      const rewind=time<last;
      if(rewind){
        side=0;
        enc.copyBufferToBuffer(reset,0,states[0],0,size);
        last=0;
      }
      const elapsed=time-last;
      // Tolerate timestamp jitter around a 60 Hz refresh.
      const steps=Math.max(1,Math.ceil(elapsed/(1/60+0.00025)));
      if(steps>720)throw new RangeError('World seek exceeds device step budget');
      dt[0]=elapsed/steps;
      device.queue.writeBuffer(uniform,44,dt);
      if(handle){
        const point=plan.readEmitter(rewind);
        const moved=!rewind && point.some((value,k)=>value!==handle[k]);
        if(moved || dragging){
          grab.set(handle); grab[3]=plan.grab_radius;
          grab.set(point,4); grab[7]=moved ? elapsed : 0;
          device.queue.writeBuffer(uniform,64,grab);
        }
        dragging=moved;
        handle=point;
      }
      for(let i=0;i<steps;i++){
        enc.clearBuffer(heads);
        dispatch(enc,index);
        dispatch(enc,advance);
        side=1-side;
      }
      device.queue.submit([enc.finish()]);
      last=time;
    }};
  }catch(error){destroy();throw error}
}

// The largest per-particle buffer is the packed position and color output.
// Check before allocating any device or host storage for generated particles.
export function checkParticleStorage(device,count){
  const limit=Math.min(device.limits.maxStorageBufferBindingSize,device.limits.maxBufferSize);
  if(count*32>limit)
    throw new RangeError(`Not enough GPU memory for the particle buffer. Need ${Math.ceil(count*32/2**20)} MiB, device limit ${Math.floor(limit/2**20)} MiB per buffer.`);
  if(!Number.isSafeInteger(count)||count<=0)throw new RangeError('Particle count must be a positive integer');
  return limit;
}

// The renderer submits the compiler's ordered passes. Particle buffers stay
// resident. Only the optional diagnostic reduction comes back to the CPU.
function createGridWorld(device,plan,output){
  const {count,grid_cells:cells,parameters,passes,wgsl}=plan;
  const U=GPUBufferUsage, owned=[];
  const storage=U.STORAGE|U.COPY_SRC|U.COPY_DST;
  const limit=checkParticleStorage(device,count);
  if(output?.size!==count*32||
     !(output.usage&U.STORAGE)||!Number.isSafeInteger(cells)||cells<1||
     cells*16>device.limits.maxStorageBufferBindingSize||parameters.length!==12||
     !passes.length||passes.length>128)throw new RangeError('Invalid grid World');
  const buffer=(size,usage=storage)=>{
    const b=device.createBuffer({size,usage,label:'World field'});
    owned.push(b);
    return b;
  };
  const destroy=()=>{for(const b of owned)b.destroy()};
  try{
    const state=buffer(count*16), density=buffer(cells*4), extent=buffer(4);
    const groups=Math.ceil(count/128),scratch=buffer(Math.max(count,1+groups)*16);
    // A shorter power-of-two table only increases collision chains. New
    // plans store each link in the unused component of its midpoint.
    const extra=plan.inline_links ? 0 : count;
    const heads=2**Math.min(Math.ceil(Math.log2(8*count)),Math.floor(Math.log2(limit/4-extra)));
    const links=buffer(plan.pair_range ? 4*(extra+heads) : 4);
    const resources=[state,output,buffer(96,U.UNIFORM|U.COPY_DST),density,
      buffer(cells*4),buffer(cells*16),extent,links,scratch];
    const layout=device.createBindGroupLayout({entries:resources.map((_,binding)=>({
      binding,visibility:GPUShaderStage.COMPUTE,buffer:{type:binding===2?'uniform':'storage'}
    }))});
    const group=device.createBindGroup({layout,entries:resources.map((buffer,binding)=>({binding,resource:{buffer}}))});
    const pipelineLayout=device.createPipelineLayout({bindGroupLayouts:[layout]});
    const module=device.createShaderModule({code:wgsl,label:'World field solver'});
    const kernels=new Map();
    const kernel=([entryPoint,N,groups])=>{
      if(!Number.isSafeInteger(groups)||groups<1||groups>device.limits.maxComputeWorkgroupsPerDimension**2)
        throw new RangeError('Invalid field dispatch');
      const key=entryPoint+':'+N;
      if(!kernels.has(key))kernels.set(key,device.createComputePipeline({layout:pipelineLayout,
        compute:{module,entryPoint,constants:{N}},label:key}));
      return [kernels.get(key),groups];
    };
    const commands=passes.map(kernel);
    const diagnostics=[kernel(['measure',plan.grid,groups]),kernel(['combine',plan.grid,1])];
    const dispatch=(enc,list)=>{
      const pass=enc.beginComputePass();
      pass.setBindGroup(0,group);
      for(const [pipeline,groups] of list){
        pass.setPipeline(pipeline);
        const rows=Math.ceil(groups/device.limits.maxComputeWorkgroupsPerDimension);
        pass.dispatchWorkgroups(Math.ceil(groups/rows),rows);
      }
      pass.end();
    };
    // Two device reductions leave just one vec4 for asynchronous readback.
    async function measure(){
      const read=device.createBuffer({size:16,usage:U.COPY_DST|U.MAP_READ});
      try{
        const enc=device.createCommandEncoder();
        dispatch(enc,diagnostics);
        enc.copyBufferToBuffer(scratch,0,read,0,16);
        device.queue.submit([enc.finish()]);
        await read.mapAsync(GPUMapMode.READ);
        return Array.from(new Float32Array(read.getMappedRange()));
      } finally {read.destroy()}
    }
    let last=null,reported=-Infinity,pending=false,epoch=0;
    const field=new Float32Array(24);
    const massUnits=Math.min(4096,Math.floor(0xffffffff/count));
    field.set(parameters);
    field.set([plan.halo_mu,plan.halo_scale,plan.pair_range,plan.pair_softening,
      plan.refine_above,plan.grid,massUnits],16);
    return {output,state,massUnits,deposits:density,density:resources[4],acceleration:resources[5],measure,destroy,advanceTo(time){
      if(!Number.isFinite(time)||time<0)throw new RangeError('Invalid field time');
      const reset=last===null||time<last;
      const source=plan.movable ? plan.readEmitter(reset) : parameters.slice(5,8);
      if(source?.length!==3 || !source.every(Number.isFinite))throw new TypeError('Invalid field position');
      const elapsed=time-(reset?0:last);
      const steps=Math.max(1,Math.ceil(elapsed/(1/30+.0005)));
      if(steps>180)throw new RangeError('Field seek exceeds device step budget');
      field[9]=elapsed/steps;
      field.set(source,13);
      for(let j=0;j<steps;j++){
        field[10]=reset && j===0 ? 1 : 0;
        device.queue.writeBuffer(resources[2],0,field);
        const enc=device.createCommandEncoder();
        enc.clearBuffer(density);
        enc.clearBuffer(extent);
        if(plan.pair_range)enc.clearBuffer(links);
        dispatch(enc,commands);
        device.queue.submit([enc.finish()]);
      }
      if(reset){reported=-Infinity;epoch++}
      last=time;
      const report=plan.reportWorld;
      if(report && !pending && performance.now()-reported>=1000){
        const generation=epoch;
        pending=true;
        reported=performance.now();
        measure().then(values=>{
          if(generation===epoch)report({time,values,source,epoch});
        }).catch(error=>console.warn('World diagnostics unavailable',error))
          .finally(()=>{pending=false});
      }
    }};
  }catch(error){destroy();throw error}
}
