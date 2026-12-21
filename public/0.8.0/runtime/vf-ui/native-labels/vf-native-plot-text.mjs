// Presentation adapter only. Every source enters the installed current VKF
// LaTeX SCENE producer; the existing required-accuracy native renderer owns ink.
// Rotation uses its affine camera, never CSS scaling or a replacement shader.
// Only the tick layer samples scene depth. Preserve the reusable native ink
// texture and composite premultiplied glyph coverage at the display resolution.
function tickCompositor(group,device) {
  const source=group.layer.canvas;
  const canvas=source.ownerDocument.createElement("canvas");
  canvas.style.cssText="position:absolute;inset:0;width:100%;height:100%;pointer-events:none";
  group.host.append(canvas);
  const context=canvas.getContext("webgpu");
  const format=navigator.gpu.getPreferredCanvasFormat();
  context.configure({device,format,alphaMode:"premultiplied"});
  let tickPipeline,tickBuffer,copy;
  function draw(depth,tickBoxes) {
    const w=source.width,h=source.height;
    if(canvas.width!==w)canvas.width=w;
    if(canvas.height!==h)canvas.height=h;
    let ink=group.layer.renderer?.completedLabelTexture?.(device);
    if (!ink) {
      // The WebGL label backend has no shareable GPUTexture.
      if (!copy || copy.width!==w || copy.height!==h) {
        copy?.destroy();
        copy=device.createTexture({size:[w,h],format:"rgba8unorm",
          usage:GPUTextureUsage.COPY_DST|GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT});
      }
      device.queue.copyExternalImageToTexture({source},{texture:copy,premultipliedAlpha:true},[w,h]);
      ink=copy;
    }
    const encoder=device.createCommandEncoder();
    const output=context.getCurrentTexture();
    if (!tickPipeline) {
      const module=device.createShaderModule({code:`
        struct Tick { bounds:vec4f, depth:vec4f }
        @group(0) @binding(0) var ink:texture_2d<f32>;
        @group(0) @binding(1) var scene:texture_depth_multisampled_2d;
        @group(0) @binding(2) var<storage,read> ticks:array<Tick>;
        @vertex fn vertex(@builtin(vertex_index) i:u32)->@builtin(position) vec4f {
          return vec4f(vec2f(f32((i<<1u)&2u),f32(i&2u))*2-1,0,1);
        }
        @fragment fn fragment(@builtin(position) p:vec4f)->@location(0) vec4f {
          let color=textureLoad(ink,vec2i(p.xy),0);
          if(color.a==0){return color;}
          let uv=p.xy/vec2f(textureDimensions(ink));
          var z=2.0;
          for(var i=0u;i<arrayLength(&ticks);i++){
            let b=ticks[i].bounds;
            if(all(uv>=b.xy)&&all(uv<=b.zw)){z=min(z,ticks[i].depth.x);}
          }
          if(z>1){return color;}
          let pixel=vec2i(uv*vec2f(textureDimensions(scene)));
          let count=textureNumSamples(scene);
          var opacity=0.0;
          for(var i=0u;i<count;i++){
            opacity+=select(1.0,0.25,z>textureLoad(scene,pixel,i));
          }
          return color*(opacity/f32(count));
        }`});
      tickPipeline=device.createRenderPipeline({layout:'auto',vertex:{module,entryPoint:'vertex'},
        fragment:{module,entryPoint:'fragment',targets:[{format}]}});
    }
    const size=tickBoxes.byteLength;
    if (!tickBuffer || tickBuffer.size<size) {
      tickBuffer?.destroy();
      tickBuffer=device.createBuffer({size:Math.max(size,2048),usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});
    }
    device.queue.writeBuffer(tickBuffer,0,tickBoxes);
    const pass=encoder.beginRenderPass({colorAttachments:[{view:output.createView(),loadOp:'clear',storeOp:'store',clearValue:[0,0,0,0]}]});
    pass.setPipeline(tickPipeline);
    pass.setBindGroup(0,device.createBindGroup({layout:tickPipeline.getBindGroupLayout(0),entries:[
      {binding:0,resource:ink.createView()},{binding:1,resource:depth.createView()},
      {binding:2,resource:{buffer:tickBuffer,size}}]}));
    pass.draw(3);
    pass.end();
    device.queue.submit([encoder.finish()]);
    source.style.visibility='hidden';
  }
  return {canvas,draw,destroy(){
    tickBuffer?.destroy();
    copy?.destroy();
    context.unconfigure();
    canvas.remove();
    source.style.visibility='';
  }};
}

createNativePlotTextLayer.tickCompositor=tickCompositor;
createNativePlotTextLayer.arrayRows=nativeArrayRows;

// Independent rows share one scene anchor. Keep nested environments and
// multi-column tables on the full math layout path.
export async function nativeArrayRows(row, input, measure, current = () => true) {
  const match = /^\s*\$\$\s*\\begin\{array\}\{([lcr])\}([\s\S]+?)\\end\{array\}\s*\$\$\s*$/.exec(row.text);
  if (!match || /\\begin\{|&/.test(match[2])) return [row];
  const parts = match[2].split(/\\\\(?:\[(\d+(?:\.\d+)?)pt\])?/);
  if (parts.length === 1) return [row];
  const rows = [];
  for (let i=0; i<parts.length; i+=2) {
    const source = parts[i].trim();
    if (!source) return [row];
    rows.push({source, gap:Number(parts[i+1] || 0)*7200/7227});
  }
  // A full page of simultaneous requests can exhaust a worker's time
  // budget on a busy machine. Stop measuring when the scene is replaced.
  const boxes = [];
  for (const {source} of rows) {
    if (!current()) return [];
    boxes.push(await measure(source,true));
  }
  const width = Math.max(...boxes.map(box=>box.width));
  const height = boxes.reduce((sum,box,i)=>sum+box.height+box.depth+rows[i].gap,0)+4*(rows.length-1);
  const em = 10*7200/7227;
  const scale = (row.zoom ?? 1)*Math.min((row.fontSize ?? 12)/em, input.width*0.92/width, Math.max(input.height*0.7,input.height-112)/height);
  const [ax,ay] = row.anchor ?? [0.5,0.5];
  const align = {l:0,c:0.5,r:1}[match[1]];
  const angle = (row.rotation || 0)*Math.PI/180, cos = Math.cos(angle), sin = Math.sin(angle);
  let top = -ay*height;
  return rows.map(({source,gap},i)=>{
    const box = boxes[i], h = box.height+box.depth;
    const x = (align*(width-box.width)+box.width/2-ax*width)*scale, y = (top+h/2)*scale;
    top += h+gap+4;
    return {...row,box,id:row.id+'-row-'+i,text:'$'+source+'$',fontSize:scale*em,anchor:[0.5,0.5],
      point:[row.point[0]+x*cos-y*sin,row.point[1]+x*sin+y*cos]};
  });
}

const need = (value, code) => { if (!value) throw new Error(code); };
const plainMathSource = value => '\\text{' + String(value).replace(/[\\{}$%&#_^~]/g, c => ({
  '\\':'\\textbackslash{}', '{':'\\{', '}':'\\}', '$':'\\$', '%':'\\%',
  '&':'\\&', '#':'\\#', '_':'\\_', '^':'\\textasciicircum{}', '~':'\\textasciitilde{}'
}[c])) + '}';
export function nativePlotTextSource(text) {
  const source = String(text ?? '');
  const openings = /\$\$?|\\[([]|\\begin\{([A-Za-z]+\*?)\}/g;
  const closing = {'\\(': '\\)', '\\[': '\\]'};
  function escaped(position) {
    let slashes = 0;
    while (source[--position] === '\\') slashes++;
    return slashes % 2 !== 0;
  }
  let result = '', offset = 0;
  while (offset < source.length) {
    openings.lastIndex = offset;
    let opening;
    do { opening = openings.exec(source); } while (opening && escaped(opening.index));
    if (!opening) { result += plainMathSource(source.slice(offset)); break; }
    const start = opening.index;
    const body = start + opening[0].length;
    const environment = opening[1];
    const marker = environment ? '\\end{' + environment + '}' : closing[opening[0]] ?? opening[0];
    let end = source.indexOf(marker,body);
    while (end >= 0 && escaped(end)) end = source.indexOf(marker,end+marker.length);
    if (end < 0) { result += plainMathSource(source.slice(offset)); break; }
    if (start > offset) result += plainMathSource(source.slice(offset,start));
    if (environment && environment !== 'displaymath') {
      result += source.slice(start,end+marker.length);
    } else {
      const content = source.slice(body,end);
      const display = opening[0] === '$$' || opening[0] === '\\[' || environment === 'displaymath';
      result += display ? '{\\displaystyle '+content+'}' : content;
    }
    offset = end + marker.length;
  }
  return result;
}

function createNativePlotTextBatch({container, getColorbarContainer, getTickDepth, createLayer, measure, onError, borrowDevice, acquireDevice, submitLabelFront}) {
  need(container?.ownerDocument && typeof createLayer === 'function', 'NATIVE_PLOT_TEXT_FACTORY');
  const groups = new Map();
  let closed = false, failure = null, next = null, running = null, generation = 0, accepted = 0;
  let state = {status:'PENDING', route:'current-vkf-latex-scene'};
  const waiters = [];
  let lastInputKey, lastReady, geometryBinding, frameDevice, ownedDevice, deviceLoss;
  const labelDevice = () => frameDevice;
  const settle = (through, result, error) => {
    for (let i = waiters.length - 1; i >= 0; --i) {
      if (waiters[i].generation > through) continue;
      const waiter = waiters.splice(i, 1)[0];
      if (error) waiter.reject(error);
      else waiter.resolve({...result, superseded:waiter.generation !== through});
    }
  };
  const fail = error => {
    if (closed || failure) return;
    failure=error;next=null;
    state={status:'FAILED',route:'current-vkf-latex-scene',error:String(error.stack ?? error)};
    for (const group of groups.values()) group.layer.canvas.style.visibility='hidden';
    settle(generation,null,error);
    onError?.(error);
  };
  async function bindFrameDevice(current) {
    if (frameDevice) return true;
    const meshDevice = borrowDevice?.();
    const borrowed = typeof meshDevice?.then === 'function' ? await meshDevice : meshDevice;
    if (!current()) return false;
    const device = borrowed ?? await acquireDevice();
    if (!current()) {
      if (!borrowed) device.destroy();
      return false;
    }
    frameDevice = device;
    if (!borrowed) ownedDevice = device;
    const subscription = {notify(info) {
      const reason = String(info?.message || info?.reason || "unknown reason").replace(/[. ]+$/, "");
      fail(new Error("WebGPU device lost: " + reason + ". Run again to recover."));
    }};
    deviceLoss = subscription;
    void device.lost.then(info => subscription.notify?.(info));
    return true;
  }
  async function prepareBatches(input,current) {
    const batches = new Map(), titlePlacements = [], labelBounds = [];
    const rows = input.rows.some(row=>row.text?.includes?.("\\begin{array}"))
      ? (await Promise.all(input.rows.map(row=>nativeArrayRows(row,input,measure,current)))).flat()
      : input.rows;
    for (const row of rows) {
      if (!current()) return;
      need(row.point?.length === 2 && row.point.every(Number.isFinite), 'NATIVE_PLOT_TEXT_POSITION');
      const rotation = Number(row.rotation) || 0;
      const color = row.color ?? input.foreground;
      need(Array.isArray(color) && color.length === 4 &&
        color.every(v => Number.isFinite(v) && v >= 0 && v <= 1), 'NATIVE_PLOT_TEXT_COLOR');
      const role = row.role ?? 'plot';
      // Box titles can flip independently to stay upright. Keep each on its
      // own canvas so a new angle updates its camera without discarding ink.
      const key = JSON.stringify([row.rotationBatch ?? rotation, color, role]);
      let batch = batches.get(key);
      if (!batch) {
        const theta = rotation * Math.PI / 180, c = Math.cos(theta), s = Math.sin(theta);
        batch = {role, color: [color[0], color[1], color[2], 1], opacity: color[3], camera:[c,s,s,-c,0,0], specs:[]};
        batches.set(key, batch);
      }
      const source = nativePlotTextSource(row.text);
      let scale=(row.fontSize ?? 12)/(10*7200/7227);
      if (row.maxWidth>0) {
        const box=await measure(source);
        if (!current()) return;
        if (box.width*scale>row.maxWidth) scale=row.maxWidth/box.width;
      }
      const [a,b,c,d] = batch.camera;
      let [x,y] = row.point;
      let bounds = null;
      if (row.keepInViewport || row.hideUnlessFullyVisible) {
        need(typeof measure === 'function','NATIVE_PLOT_TEXT_NATIVE_METRICS_REQUIRED');
        if(!input.preview)state={...state,phase:'native-metrics',pendingSource:source};
        const box=await measure(source);if (!current()) return;
        const width=box.width*scale,height=(box.height+box.depth)*scale;
        if(!input.preview)state={...state,phase:'native-metrics-complete',pendingSource:source};
        const [ax,ay]=row.anchor ?? [0.5,0.5],theta=rotation*Math.PI/180,cos=Math.cos(theta),sin=Math.sin(theta);
        const offsets=[[-ax*width,-ay*height],[(1-ax)*width,-ay*height],[-ax*width,(1-ay)*height],[(1-ax)*width,(1-ay)*height]]
          .map(([u,v])=>[cos*u-sin*v,sin*u+cos*v]);
        const inset=row.axisTitle ? Math.max(4,row.titleInset || 0) : 4,minX=Math.min(...offsets.map(p=>p[0])),maxX=Math.max(...offsets.map(p=>p[0]));
        const minY=Math.min(...offsets.map(p=>p[1])),maxY=Math.max(...offsets.map(p=>p[1]));
        if (row.hideUnlessFullyVisible) {
          const samples=input.pixelRatio;
          const snappedX=Math.round(x*samples)/samples,snappedY=Math.round(y*samples)/samples;
          if (snappedX+minX < 0 || snappedX+maxX > input.width ||
              snappedY+minY < 0 || snappedY+maxY > input.height) continue;
        } else {
          x=Math.max(inset-minX,Math.min(input.width-inset-maxX,x));
          y=Math.max(inset-minY,Math.min(input.height-28-inset-maxY,y));
        }
        bounds={minX,maxX,minY,maxY,inset};
      }
      // Every label anchor sits on a whole device pixel. Glyphs keep their
      // subpixel offsets inside a label, so each glyph has one coverage phase
      // for as long as the label exists: the text does not shimmer while it
      // moves, and the exact-coverage cache hits on every pan and zoom frame
      // (quarter-pixel anchors gave 16 x 16 phases per glyph, a miss most frames).
      {
        const samples=input.pixelRatio;
        x=Math.round(x*samples)/samples;
        y=Math.round(y*samples)/samples;
      }
      const spec={id:row.id, kind:'math', source,
        anchor:[a*x+b*y,c*x+d*y], scale,
        sizeSpace:'world', anchorFraction:row.anchor ?? [0.5,0.5]};
      batch.specs.push(spec);
      if (bounds && Number.isFinite(row.depth)) {
        (batch.ticks ??= []).push((x+bounds.minX-1)/input.width,(y+bounds.minY-1)/input.height,
          (x+bounds.maxX+1)/input.width,(y+bounds.maxY+1)/input.height,row.depth,0,0,0);
      }
      if (bounds) {
        if (row.axisTitle && !rotation) titlePlacements.push({spec,camera:batch.camera,x,y,...bounds});
        else labelBounds.push({left:x+bounds.minX,right:x+bounds.maxX,top:y+bounds.minY,bottom:y+bounds.maxY});
      }
    }
    // Only the generated, horizontal crosshair titles move. Their native ink
    // boxes must clear the already placed ticks, coordinates and inset toolbar.
    // Keep each title at its axis-end x position and choose the nearest clear
    // y interval; do not change glyphs, font size, ticks or the data viewport.
    if (titlePlacements.length && input.stableBoundsReady) {
      const waitStarted = performance.now();
      const stable = await input.stableBoundsReady;
      if (globalThis.panTrace) {
        const ticks = globalThis.vkfAxisWait ??= [];
        if (ticks.length < 256) ticks.push({generation:input.generation,
          beganMs:waitStarted-globalThis.panTrace.start,
          waitMs:performance.now()-waitStarted, superseded:!current()});
      }
      if (!current()) return;
      labelBounds.push(...(stable.bounds ?? []));
    }
    if (input.titleAvoidRect) labelBounds.push(input.titleAvoidRect);
    for (const title of titlePlacements) {
      const {x,y,minX,maxX,minY,maxY,inset,spec,camera}=title;
      const gap=4, low=inset-minY, high=input.height-28-inset-maxY;
      const obstacles=labelBounds.filter(box=>x+maxX+gap>box.left && x+minX-gap<box.right);
      const candidates=[y,low,high];
      for (const box of obstacles) candidates.push(box.top-gap-maxY,box.bottom+gap-minY);
      let placedY=y, distance=Infinity;
      for (const candidate of candidates) {
        if (candidate<low || candidate>high || obstacles.some(box=>candidate+maxY+gap>box.top+1e-6 && candidate+minY-gap<box.bottom-1e-6)) continue;
        if (Math.abs(candidate-y)<distance) {placedY=candidate;distance=Math.abs(candidate-y);}
      }
      const [a,b,c,d]=camera;
      spec.anchor=[a*x+b*placedY,c*x+d*placedY];
      labelBounds.push({left:x+minX,right:x+maxX,top:placedY+minY,bottom:placedY+maxY});
    }
    return {batches,labelBounds};
  }
  let queuedComposition, warmedLayout;
  const layoutKey=input=>JSON.stringify([input.rows,input.width,input.height,input.pixelRatio,
    input.foreground,input.titleAvoidRect,input.alignToSampleGrid]);
  const labelSubmissions = new Map();
  async function draw(input) {
    queuedComposition = undefined;
    const current = () => !closed && input.generation === generation;
    if (geometryBinding && !frameDevice && !await bindFrameDevice(current)) return;
    const key=input.alignToSampleGrid && !input.stableBoundsReady ? layoutKey(input) : null;
    const reused=key && warmedLayout?.key===key ? warmedLayout.layout : null;
    warmedLayout=undefined;
    const trace=globalThis.panTrace;
    if(trace && !trace.stopped)(trace.warmedLayouts??=[]).push({at:performance.now(),reused:!!reused});
    const layout = reused || await prepareBatches(input,current);
    if (!layout || !current())return;
    const {batches,labelBounds}=layout;
    input.resolveBounds({bounds:labelBounds});
    for (const [key, group] of groups) if (!batches.has(key)) {
      group.shade?.destroy();
      group.layer.canvas.removeEventListener('webglcontextlost',group.contextLost);
      await group.layer.destroy(); group.host.remove(); groups.delete(key);
    }
    const batchSignature = batch => JSON.stringify([batch.specs,batch.camera,input.width,input.height,input.pixelRatio,batch.ticks,batch.ticks && input.depthSerial]);
    // A dirty base can compose against the unchanged groups on its own command
    // encoder. Bind only when every overlay is already valid on this device.
    const colorbarContainer = getColorbarContainer?.();
    const binding = [...batches.values()].every(batch => batch.opacity === 1 &&
      !(colorbarContainer && batch.role.startsWith("colorbar-"))) ? geometryBinding : null;
    let residentComposition;
    if (binding && batches.size > 1 && groups.size === batches.size) {
      const [[baseKey, baseGroup], ...otherGroups] = [...groups];
      const baseBatch = batches.get(baseKey);
      if (baseBatch && baseGroup.signature !== batchSignature(baseBatch)) {
        const device = labelDevice();
        const overlays = otherGroups.map(([key, group]) => {
          const batch = batches.get(key);
          return batch && group.signature === batchSignature(batch) && group.layer.renderer.completedLabelTexture(device);
        });
        if (device && overlays.length <= device.limits.maxSampledTexturesPerShaderStage-2 && overlays.every(Boolean)) residentComposition = {baseGroup, binding:{...geometryBinding, overlays}};
      }
    }
    const device = labelDevice();
    const canQueue = binding && device && batches.size > 1 &&
      batches.size <= device.limits.maxSampledTexturesPerShaderStage - 1 &&
      groups.size === batches.size && [...batches.keys()].every(key => groups.get(key)?.signature);
    const textures = new Map();
    const keys = [...batches.keys()];
    function submitWhenReady() {
      if (!current() || binding !== geometryBinding || textures.size !== keys.length || queuedComposition) return;
      const [base, ...overlays] = keys.map(key => textures.get(key));
      const promise = groups.get(keys[0]).layer.renderer.composeQueuedGeometry(binding, base, overlays);
      queuedComposition = {binding, promise};
      promise.catch(() => {});
    }
    if (canQueue) {
      for (const [key, batch] of batches) {
        const group = groups.get(key);
        if (group.signature === batchSignature(batch)) {
          const texture = group.layer.renderer.completedLabelTexture(device);
          if (texture) textures.set(key, texture);
        } else {
          labelSubmissions.set(key, (texture, owner) => {
            if (owner !== device) return;
            textures.set(key, texture);
            submitWhenReady();
          });
        }
      }
    }
    const pending=[];
    for (const [key, batch] of batches) {
      if (!current()) return;
      const target = batch.role.startsWith("colorbar-") && colorbarContainer || container;
      let group = groups.get(key);
      if (!group) {
        if (!frameDevice && !await bindFrameDevice(current)) return;
        if (!current()) return;
        const host = container.ownerDocument.createElement('div');
        host.dataset.vfPlotTextRole = batch.role;
        host.style.cssText = 'position:absolute;inset:0;pointer-events:none';
        host.style.opacity = String(batch.opacity);
        target.append(host);
        group = {host, layer:createLayer({container:host,borrowDevice:labelDevice,submitLabelFront:(...args)=>{labelSubmissions.get(key)?.(...args);if(groups.size===1)submitLabelFront?.(...args);}}), signature:null,
          contextLost:()=>fail(new Error('Native plot text graphics context was lost. Run again.'))};
        group.layer.canvas.addEventListener('webglcontextlost',group.contextLost);
        groups.set(key, group);
      }
      if (group.host.parentElement !== target) target.append(group.host);
      group.layer.renderer.bindComposition(batches.size===1 ? binding
        : !canQueue && residentComposition?.baseGroup===group ? residentComposition.binding : null);
      const signature = batchSignature(batch);
      if (signature === group.signature) continue;
      pending.push((async () => {
      const before = performance.now();
      await group.layer.update({specs:batch.specs,camera:batch.camera,width:input.width,height:input.height,isCurrent:current});
      if (globalThis.panTrace && !globalThis.panTrace.stopped) {
        const stats = group.layer.statistics();
        (globalThis.panTrace.inkGroups ??= []).push({key, count:batch.specs.length,
          start:before-globalThis.panTrace.start, elapsed:performance.now()-before,
          generation:input.generation, current:current(), prep:stats.renderer?.nativeAccuracy?.prepareMs,
          presentation:stats.renderer?.nativeAccuracy?.presentation,maskPixels:stats.renderer?.nativeAccuracy?.maskPixelsUploaded,submit:stats.cpuThroughSubmitMs, gpu:stats.completeThroughGpuMs});
      }
      if (!current()) return;
      // Every batch keeps one ink color across scene updates.
      if (group.signature === null) {
        await group.layer.updateColor(batch.color,{isCurrent:current});
        if (!current()) return;
      }
      if (batch.role==="axis3d-tick") {
        const scene=getTickDepth?.();
        if (scene && batch.ticks?.length) {
          group.shade ??= tickCompositor(group,scene._device);
          group.shade.draw(scene._depthTex,new Float32Array(batch.ticks));
        } else if (group.shade) {
          group.shade.destroy();
          group.shade=null;
        }
      }
      group.signature = signature;
      })());
    }
    try {
      if (canQueue) submitWhenReady();
      const results = await Promise.allSettled(pending);
      const failure = results.find(result => result.status === 'rejected');
      if (failure) throw failure.reason;
    } finally {
      labelSubmissions.clear();
    }
    return labelBounds;
  }
  async function drain() {
    try {
      while (next && !closed && !failure) {
        const input = next; next = null;
        let bounds;
        try {bounds = await draw(input);} catch(error) {if(input.generation===generation)throw error;else continue;}
        if (closed || failure) break;
        accepted = input.generation;
        if (next) continue; // Never report a superseded coordinate/view as current.
        const completedGroups = [...groups.values()].map(g => g.layer.statistics());
        const endpoints = new Set(completedGroups.map(group => group.completion?.endpoint));
        state = {status:completedGroups.length === 0 ? 'NOT_REQUIRED' :
            completedGroups.every(group => group.status === 'GPU_COMPLETED') ? 'GPU_COMPLETED' : 'UNSUPPORTED_COMPLETION_UNMEASURED',
          route:'current-vkf-latex-scene',generation:accepted,rows:input.rows.length,pixelRatio:input.pixelRatio,
          completion:{endpoint:endpoints.size === 1 ? endpoints.values().next().value ?? null : null},
          groups:completedGroups,bounds};
        settle(accepted,state);
      }
    } catch (error) {
      fail(error);
      throw error;
    }
  }
  function launch() {
    running=Promise.resolve().then(drain).finally(()=>{
      running=null;
      // A consumer may request its next view when the preceding ready promise
      // settles, before this drain's final microtask. Do not strand that input.
      if (next && !closed && !failure) launch();
    });
    running.catch(()=>{});
  }
  return {
    update(input) {
      need(!closed, 'NATIVE_PLOT_TEXT_CLOSED');
      if (failure) return Promise.reject(failure);
      // Geometry and pointer events can independently request the same frame.
      const inputKey = JSON.stringify(input);
      if (inputKey === lastInputKey && lastReady) return lastReady;
      let resolveBounds;
      const bounds = new Promise(resolve => { resolveBounds = resolve; });
      next = {...input, rows:structuredClone(input.rows), generation:++generation, resolveBounds};
      lastInputKey = inputKey;
      for (const group of groups.values()) group.layer.invalidate?.();
      state = {...state,status:'PENDING',generation};
      lastReady = new Promise((resolve,reject) => waiters.push({generation,resolve,reject}));
      lastReady.boundsReady = Promise.race([bounds,lastReady]);
      lastReady.boundsReady.catch(()=>{});
      if (!running) launch();
      return lastReady;
    },
    statistics:() => ({...state,groups:[...groups.values()].map(g=>g.layer.statistics())}),
    async warm(input,isCurrent) {
      const current=()=>!closed && isCurrent();
      const layout=await prepareBatches({...input,preview:true},current);
      if (!layout || !current())return;
      warmedLayout={key:layoutKey(input),layout};
      for(const [key,batch] of layout.batches){
        if(!current())return;
        await groups.get(key)?.layer.warm?.({...batch,width:input.width,height:input.height,pixelRatio:input.pixelRatio,isCurrent:current});
      }
    },
    setGeometry(binding){geometryBinding=binding;},
    composeGeometry(source,host,serial) {
      if (queuedComposition?.binding.serial === serial &&
          queuedComposition.binding.source === source && queuedComposition.binding.host === host) {
        return queuedComposition.promise;
      }
      if(!groups.size)return null;
      const [base,...additional]=[...groups.values()].map(group=>group.layer.renderer);
      if(!additional.length)return base.composeGeometry(source,host,serial);
      const device=labelDevice();
      need(device && additional.length<=device.limits.maxSampledTexturesPerShaderStage-2,'NATIVE_PLOT_LABEL_BATCH_LIMIT');
      const overlays=additional.map(renderer=>renderer.completedLabelTexture?.(device));
      need(overlays.every(Boolean),'NATIVE_PLOT_LABEL_BATCH_INCOMPLETE');
      return base.composeGeometry(source,host,serial,overlays);
    },
    completedLabelTexture(device){return groups.size===1 ? [...groups.values()][0].layer.renderer.completedLabelTexture?.(device) : null;},
    completedLabelTextures(device){
      if(!groups.size || groups.size>device.limits.maxSampledTexturesPerShaderStage-2)return null;
      const textures=[...groups.values()].map(group=>group.layer.renderer.completedLabelTexture?.(device));
      return textures.every(Boolean) ? textures : null;
    },
    completedLabelMailbox(){
      if(groups.size!==1)return null;
      return [...groups.values()][0].layer.renderer.completedLabelMailbox?.()??null;
    },
    async completeCaptureCopies(){const errors=await Promise.all([...groups.values()].map(g=>g.layer.renderer.captureCopyReady?.()));const error=errors.find(Boolean);if(error)throw Error(error.message);},
    canvases:() => [...groups.values()].map(g=>g.layer.canvas),
    captureCanvases:(oracle, includeCoordinates) => [...groups.values()].filter(g=>
      includeCoordinates !== false || g.host.dataset.vfPlotTextRole !== 'coordinate'
    ).map(g=>{
      // The visible depth-composited ticks replace the hidden source ink.
      if (g.shade && !oracle) return g.shade.canvas;
      // WebGL's default buffer may be cleared after compositor presentation.
      // Redraw the same accepted native scene synchronously before drawImage.
      const color=g.layer.statistics().renderer.styleColor;
      need(color && typeof g.layer.renderer.setNativeColor==='function','NATIVE_CAPTURE_REDRAW_UNAVAILABLE');
      if(oracle || !g.layer.renderer.restoreCompletedInk?.())g.layer.renderer.setNativeColor(color);
      return g.layer.canvas;
    }),
    sourceSnapshots:() => [...groups.values()].map(g=>g.layer.renderer.nativeSourceSnapshot()),
    async destroy() {
      if (closed) return running;
      closed = true; next = null; lastInputKey = undefined; lastReady = undefined;
      if (deviceLoss) deviceLoss.notify = null;
      settle(generation,{status:'DISPOSED'});
      await running?.catch(() => {});
      try {
        await Promise.allSettled([...groups.values()].map(async group => {
          group.shade?.destroy();
          group.layer.canvas.removeEventListener('webglcontextlost',group.contextLost);
          try { await group.layer.destroy(); } finally { group.host.remove(); }
        })).then(results => {
          const failure = results.find(result => result.status === 'rejected');
          if (failure) throw failure.reason;
        });
      } finally {
        groups.clear();
        ownedDevice?.destroy();
        ownedDevice = frameDevice = null;
      }
    }
  };
}

// Crosshair titles depend on measured coordinate bounds and keep one layout.
// Other axes have fixed title placement and can paint while a new readout typesets.
export function createNativePlotTextLayer(options) {
  const plot = createNativePlotTextBatch(options);
  let ready;
  return {...plot, update(input) { ready = plot.update(input); return ready; },
    captureReady: () => ready,
    statistics() { const stats = plot.statistics(); return {...stats, coordinate:stats}; }
  };
}
