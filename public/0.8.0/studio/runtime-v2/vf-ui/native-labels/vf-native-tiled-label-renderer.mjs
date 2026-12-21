import {motionEdges,motionShader} from '../../../motion-ink.mjs';
import {prepareNativeAccuracyScene, sameNativeSourceValue} from './vf-native-accuracy-scene.mjs?sha256=9abd69a0017e8e4ca874f3b4e0f7ec1682d48eba3dc01788e62fea45b864a2f9';
import {createCertifiedOutlineCache, snapshotOutline} from './vf-native-outline-cache.mjs?sha256=158fb00103c9f1b8621bf556d07362b7da4be3ec3462b451bd838076061e8e39';

const TILE = 960;
const SAMPLES = 4;
const AREA_SCALE = SAMPLES * SAMPLES;
const MAX_BYTES = 512 * 1024 ** 2;
const MAX_VERTEX_BYTES = 32 * 1024 ** 2;
const BLEND = {srcFactor: 'one', dstFactor: 'one-minus-src-alpha'};

const paintShader = `
struct Tile { origin: vec2f, size: vec2f, color: vec4f, recolor: vec4f }
@group(0) @binding(0) var<uniform> tile: Tile;
struct Vertex { @builtin(position) position: vec4f, @location(0) color: vec4f }
@vertex fn vertex(@builtin(vertex_index) index: u32, @location(0) bounds: vec4f,
  @location(1) color: vec4f) -> Vertex {
  let corners = array<vec2f, 6>(vec2f(0, 0), vec2f(1, 0), vec2f(1, 1),
    vec2f(0, 0), vec2f(1, 1), vec2f(0, 1));
  let position = mix(bounds.xy, bounds.zw, corners[index]) + tile.recolor.yz;
  let uv = (position - tile.origin) / tile.size;
  return Vertex(vec4f(2 * uv.x - 1, 1 - 2 * uv.y, 0, 1), select(color, tile.color, tile.recolor.x == 1));
}
@fragment fn fragment(value: Vertex) -> @location(0) vec4f {
  let premultiplied = vec4f(value.color.rgb * value.color.a, value.color.a);
  return floor(premultiplied * 255 + 0.5) / 255;
}`;

const maskShader = `
struct View { color:vec4f, grid:vec4u }
struct Placement { origin:vec2i, width:u32, height:u32, base:u32, a:u32, b:u32, c:u32 }
@group(0) @binding(0) var<uniform> view:View;
@group(0) @binding(1) var<storage,read> glyphs:array<Placement>;
@group(0) @binding(2) var<storage,read> masks:array<u32>;
@group(0) @binding(3) var<storage,read> bins:array<u32>;
@vertex fn vertex(@builtin(vertex_index) i:u32) -> @builtin(position) vec4f {
  let p=vec2f(f32((i<<1u)&2u),f32(i&2u));return vec4f(p*2-1,0,1);
}
${motionShader}
fn maskAt(g:Placement,col:i32,row:i32)->u32 {
  if(col<0||row<0||u32(col)>=g.width||u32(row)>=g.height){return 0u;}
  if(g.a!=0u){return movingInk(g,(g.origin>>vec2u(2))+vec2i(col,row));}
  return masks[g.base+u32(row)*g.width+u32(col)];
}
@fragment fn fragment(@builtin(position) pos:vec4f)->@location(0) vec4f {
  let pixel=vec2i(pos.xy);let cell=(u32(pixel.y)>>4u)*view.grid.x+(u32(pixel.x)>>4u);
  var bits=0u;
  for(var i=bins[cell];i<bins[cell+1u];i++){
    let g=glyphs[bins[i]];let u=pixel*4-g.origin;let col=u.x>>2u;
    if((u.x&3)==0&&(u.y&3)==0){bits|=maskAt(g,col,u.y>>2u);}
    else {
      for(var r=0;r<4;r++){
        let sy=u.y+r;let row=sy>>2u;let shift=u32(sy&3)*4u;
        let lo=(maskAt(g,col,row)>>shift)&15u;
        let hi=(maskAt(g,col+1,row)>>shift)&15u;
        bits|=(((lo|(hi<<4u))>>u32(u.x&3))&15u)<<u32(4*r);
      }
    }
    if(bits==65535u){break;}
  }
  let color=vec4u(floor(view.color*255+0.5));
  return vec4f((color*countOneBits(bits)+8u)/16u)/255;
}`;

const resolveShader = `
struct Tile { origin: vec2f, size: vec2f }
@group(0) @binding(0) var<uniform> tile: Tile;
@group(0) @binding(1) var area: texture_2d<f32>;
@vertex fn vertex(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  let point = vec2f(f32((index << 1u) & 2u), f32(index & 2u));
  return vec4f(point * 2 - 1, 0, 1);
}
@fragment fn fragment(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let origin = vec2i(position.xy - tile.origin) * 4;
  var sum = vec4u(0);
  for (var y = 0; y < 4; y++) {
    for (var x = 0; x < 4; x++) {
      sum += vec4u(floor(textureLoad(area, origin + vec2i(x, y), 0) * 255 + 0.5));
    }
  }
  return vec4f((sum + vec4u(8)) / 16u) / 255;
}`;

const need = (condition, code) => {
  if (!condition) throw Object.assign(new Error(code), {code});
};

function target(view, loadOp) {
  return {colorAttachments: [{view, loadOp, storeOp: 'store', clearValue: [0, 0, 0, 0]}]};
}

export function createTiledNativeLabelRenderer(canvas, options = {}) {
  const ratio = options.pixelRatio ?? (() => globalThis.devicePixelRatio || 1);
  const cache = createCertifiedOutlineCache(options.nativeAccuracyLimits);
  let device, context, format, paint, resolve, area, resolved, validation, spareResolved;
  let resolvedGeneration = 0;
  function acquireResolved(w, h) {
    const spare = spareResolved;
    spareResolved = null;
    if (spare?.width === w && spare.height === h) return spare;
    spare?.destroy();
    return device.createTexture({size: [w, h], format,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST});
  }
  let ownsDevice=false;
  let retainMailbox=false,labelMailbox=null,mailboxGeneration=0;
  function publishResolved(texture) {
    if (resolved?.width === texture.width && resolved.height === texture.height) {
      spareResolved = resolved;
    } else {
      resolved?.destroy();
      spareResolved = null;
    }
    resolved = texture;
    resolvedGeneration++;
    options.submitLabelFront?.(resolved,device,canvas);
    labelMailbox?.close();labelMailbox=null;
    if(retainMailbox && typeof VideoFrame==='function'){
      try {labelMailbox=new VideoFrame(canvas,{timestamp:resolvedGeneration,alpha:'keep'});mailboxGeneration=resolvedGeneration;}
      catch {labelMailbox=null;}
    }
  }
  let width = 1, height = 1, scene, camera, style, accepted, residentVertices;
  let closed = false, lost = false, readbackBuffer, readbackBusy = false;
  let captureCopyValidation;
  let acceptedValidated = false, stagingValid = false, vertexShift = [0, 0];
  let stagingVertices = new Float32Array();

  function live() {
    need(!closed, 'NATIVE_LABEL_TILES_CLOSED');
    need(!lost, 'NATIVE_LABEL_WEBGPU_DEVICE_LOST');
  }

  async function initialize() {
    live();
    const gpu = globalThis.navigator?.gpu;
    let owned=options.borrowDevice?.();
    if(!owned){
      const adapter=await gpu?.requestAdapter();
      live();need(adapter?.info.isFallbackAdapter===false,'NATIVE_LABEL_HARDWARE_WEBGPU_UNAVAILABLE');
      owned=await adapter.requestDevice();ownsDevice=true;
    }
    globalThis.VfInteractivePresent?.(owned);
    if (closed) {
      if(ownsDevice)owned.destroy();
      return 'disposed';
    }
    device = owned;
    void device.lost.then(() => { lost = true; });
    context = canvas.getContext('webgpu');
    need(context, 'NATIVE_LABEL_WEBGPU_CONTEXT');
    format = gpu.getPreferredCanvasFormat();
    need(['rgba8unorm', 'bgra8unorm'].includes(format), 'NATIVE_LABEL_WEBGPU_FORMAT');
    paint = await makePipeline(paintShader, {
      format: 'rgba8unorm', blend: {color: BLEND, alpha: BLEND},
    }, [{arrayStride: 32, stepMode: 'instance', attributes: [
      {shaderLocation: 0, format: 'float32x4', offset: 0},
      {shaderLocation: 1, format: 'float32x4', offset: 16},
    ]}]);
    [resolve,maskPipeline] = await Promise.all([makePipeline(resolveShader,{format}),makePipeline(maskShader,{format})]);
    if (closed) return 'disposed';
    context.configure({device, format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_DST,
      alphaMode: 'premultiplied'});
    return 'webgpu-native-area-tiles';
  }

  function makePipeline(code, colorTarget, buffers = []) {
    const module = device.createShaderModule({code});
    return device.createRenderPipelineAsync({
      layout: 'auto',
      vertex: {module, entryPoint: 'vertex', buffers},
      fragment: {module, entryPoint: 'fragment', targets: [colorTarget]},
    });
  }

  function upload(data, usage) {
    const buffer = device.createBuffer({size: data.byteLength, usage, mappedAtCreation: true});
    new Float32Array(buffer.getMappedRange()).set(data);
    buffer.unmap();
    return buffer;
  }

  function resize(w, h) {
    live();
    need(Number.isSafeInteger(w) && w > 0 && Number.isSafeInteger(h) && h > 0,
      'NATIVE_LABEL_TILES_VIEWPORT');
    width = w;
    height = h;
  }

  const maskInputs=[];
  let maskBind;
  let maskPipeline, atlasBuffer, maskKeys=new WeakMap(), atlasCursor=0;
  const atlasWords=262144;
  let preparedMaskFrame;
  function prepareOpaqueMasks(nextStyle,outlines,w,h,dpr,preview=false) {
    const color=nextStyle ?? outlines[0]?.color ?? [0,0,0,1];
    if (color[3]!==1 || outlines.length>4096 ||
        (!nextStyle && outlines.some(o=>o.color && !o.color.every((v,i)=>v===color[i])))) return false;
    const gridWidth=Math.ceil(w/16),gridHeight=Math.ceil(h/16);
    if(gridWidth*gridHeight>65536 || w*h*12+atlasWords*4>(options.maxCoverageBytes??MAX_BYTES))return false;
    const groups=Array.from({length:gridWidth*gridHeight},()=>[]);
    const placements=new Int32Array(Math.max(1,outlines.length)*8);
    const coverage=[w,h,0,0],shapeKeys=[],writes=[];
    let count=0,pixels=0,ok=true,refs=0;
    // Reset before preparing placements. Earlier submissions precede every
    // subsequent write on this device's FIFO queue.
    if(atlasCursor>atlasWords/2){
      if(preview)return false;
      maskKeys=new WeakMap();atlasCursor=0;
    }
    const atlasStart=atlasCursor;
    let atlasEnd=atlasStart;
    const start=performance.now();
    
  const moving=[],fixed=[];
  for(const outline of outlines){
    if(outline.physicalIdentity?.kind!=='interpolated-outline'){fixed.push(outline);continue;}
    const template=motionEdges(outline,dpr);
    if(!template)return false;
    moving.push(template);
  }
  const optionsForMasks={...options.nativeAccuracyLimits,width,height,pixelRatio:dpr,cache,resident:true,shapeKeys,requireContour:false,lazySources:true,
      submit({template,translation}){
        if(!ok || (!template.edges && !template.triangleCount))return;
        const [x0,y0,x1,y1]=template.bounds;
        const sx=translation[0]*dpr*4+x0*4,sy=translation[1]*dpr*4+y0*4;
        if(!Number.isSafeInteger(sx)||!Number.isSafeInteger(sy)||Math.abs(sx)>1e7||Math.abs(sy)>1e7){ok=false;return;}
        const gw=x1-x0,gh=y1-y0;
        let entry=maskKeys.get(template);
        if(template.edges){
        if(template.edges.length>atlasWords-atlasEnd){ok=false;return;}
        entry=atlasEnd;atlasEnd+=template.edges.length;
        writes.push({template,entry,values:template.edges});pixels+=template.edges.length;
      }else if(entry===undefined){
        if(gw*gh>atlasWords-atlasEnd){ok=false;return;}
          const values=new Uint32Array(gw*gh),cells=template.cells;
          for(let k=0;k<cells.length;){
            const y=cells[k++]-4*y0,runs=cells[k++];
            const row=(y>>2)*gw,rowShift=4*(y&3);
            for(let j=0;j<runs;j++){
              const a=cells[k++]-4*x0,b=cells[k++]-4*x0;
              for(let col=a>>2;col<=((b-1)>>2);col++){
                const left=Math.max(0,a-col*4),right=Math.min(4,b-col*4);
                values[row+col]|=((1<<right)-(1<<left))<<rowShift;
              }
            }
          }
          entry=atlasEnd;atlasEnd+=values.length;
          writes.push({template,entry,values});pixels+=values.length;
        }
        const bounds=[Math.floor(sx/4),Math.floor(sy/4),Math.ceil(sx/4)+gw,Math.ceil(sy/4)+gh];
        includeBounds(coverage,bounds);
        const left=Math.max(0,Math.floor(bounds[0]/16)),right=Math.min(gridWidth,Math.ceil(bounds[2]/16));
        const top=Math.max(0,Math.floor(bounds[1]/16)),bottom=Math.min(gridHeight,Math.ceil(bounds[3]/16));
        if(right<=left||bottom<=top)return;
        refs+=(right-left)*(bottom-top);if(refs>262144){ok=false;return;}
        for(let y=top;y<bottom;y++)for(let x=left;x<right;x++)groups[y*gridWidth+x].push(count);
        placements.set([sx,sy,gw,gh,entry,template.edges?.length??0,0,0],8*count++);
      }};
  const plan=prepareNativeAccuracyScene(fixed,optionsForMasks);
  for(const template of moving)optionsForMasks.submit({template,translation:[0,0]});
  if(!ok)return false;
    const prepareMs=performance.now()-start;
    const bins=new Uint32Array(groups.length+1+refs);
    let offset=groups.length+1;
    for(let i=0;i<groups.length;i++){bins[i]=offset;bins.set(groups[i],offset);offset+=groups[i].length;}
    bins[groups.length]=offset;
    const uniform=new ArrayBuffer(32);
    new Float32Array(uniform).set(color);new Uint32Array(uniform)[4]=gridWidth;
    const payloads=[new Uint8Array(uniform),
      new Uint8Array(placements.buffer,0,Math.max(1,count)*32),new Uint8Array(bins.buffer)];
    return {motion:moving.length?outlines:null,atlas:maskKeys,atlasStart,atlasEnd,plan,shapeKeys,coverage,writes,pixels,prepareMs,payloads};
  }

  function drawOpaqueMasks(nextScene,nextCamera,nextStyle,prepared,w,h,dpr) {
    const {plan,shapeKeys,coverage,writes,pixels,prepareMs,payloads}=prepared;
    let out;
    device.pushErrorScope('validation');
    try {
      atlasBuffer??=device.createBuffer({size:atlasWords*4,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});
      if(writes.length){
        const first=writes[0];
        const data=writes.length===1?first.values:new Uint32Array(pixels);
        if(writes.length>1){
          for(const {entry,values} of writes)data.set(values,entry-first.entry);
        }
        device.queue.writeBuffer(atlasBuffer,first.entry*4,data);
        for(const {template,entry} of writes)maskKeys.set(template,entry);
        atlasCursor=prepared.atlasEnd;
      }
      for(const [i,bytes] of payloads.entries()){
        if(!maskInputs[i] || maskInputs[i].size<bytes.byteLength){
          const usage=(i===0?GPUBufferUsage.UNIFORM:GPUBufferUsage.STORAGE)|GPUBufferUsage.COPY_DST;
          const size=i===0?bytes.byteLength:2**Math.ceil(Math.log2(bytes.byteLength));
          const replacement=device.createBuffer({size,usage});
          maskInputs[i]?.destroy();maskInputs[i]=replacement;maskBind=null;
        }
        device.queue.writeBuffer(maskInputs[i],0,bytes);
      }
      const bind=maskBind??=device.createBindGroup({layout:maskPipeline.getBindGroupLayout(0),entries:[maskInputs[0],maskInputs[1],atlasBuffer,maskInputs[2]].map((buffer,binding)=>({binding,resource:{buffer}}))});
      out=acquireResolved(w,h);const encoder=device.createCommandEncoder();
      const pass=encoder.beginRenderPass(target(out.createView(),'clear'));
      const x0=Math.max(0,coverage[0]),y0=Math.max(0,coverage[1]),x1=Math.min(w,coverage[2]),y1=Math.min(h,coverage[3]);
      if(x1>x0&&y1>y0){pass.setScissorRect(x0,y0,x1-x0,y1-y0);pass.setPipeline(maskPipeline);pass.setBindGroup(0,bind);pass.draw(3);}
      pass.end();
      if(canvas.width!==w)canvas.width=w;if(canvas.height!==h)canvas.height=h;
      const binding=geometryBinding;
      const publication=binding && encodeComposition(binding.source,binding.host,out,encoder,binding.overlays);
      if(!publication)encoder.copyTextureToTexture({texture:out},{texture:context.getCurrentTexture()},[w,h]);
      try {device.queue.submit([encoder.finish()]);} finally {publication?.frame?.close();}
      publishResolved(out);out=null;
      submittedFront=publication && {binding,generation:resolvedGeneration,validationDone:publication.validationDone,front:publication.front,wait:publication.wait};
      stagingValid=false;acceptedValidated=false;vertexShift=[0,0];
      accepted={get sources(){return prepared.motion??plan.sources;},shapeKeys,coverage,glyphRuns:[],receipt:{...plan.receipt,prepareMs,sampleRuns:plan.receipt.triangles/2,maskPixelsUploaded:pixels,presentation:prepared.motion?'MOTION_WINDING_4X4':'EXACT_OPAQUE_RESIDENT_MASK'},backend:'webgpu-native-area-tiles',width:w,height:h,pixelRatio:dpr};
      residentVertices?.destroy();residentVertices=null;scene=nextScene;camera=[...nextCamera];style=nextStyle;
      return true;
    }finally{
      validation=device.popErrorScope();out?.destroy();
    }
  }

  function draw(nextScene, nextCamera, nextStyle, recolor = false, content = false) {
    live();
    need(device && nextScene && nextCamera?.length === 6 && nextCamera.every(Number.isFinite),
      'NATIVE_LABEL_TILES_INPUT');
    need(!nextStyle || nextStyle.length === 4 && nextStyle.every(Number.isFinite), 'NATIVE_LABEL_TILES_STYLE');
    const dpr = ratio();
    const w = Math.round(width * dpr), h = Math.round(height * dpr);
    if (spareResolved && (spareResolved.width !== w || spareResolved.height !== h)) {
      spareResolved.destroy();
      spareResolved = null;
    }
    const tileWidth = Math.min(w, TILE), tileHeight = Math.min(h, TILE);
    const limit = device.limits.maxTextureDimension2D;
    const priorBytes = resolved ? resolved.width * resolved.height * 4 : 0;
    const bytes = priorBytes + w * h * 8 + tileWidth * tileHeight * AREA_SCALE * 4 + (readbackBuffer?.size ?? 0);
    need(Number.isFinite(dpr) && dpr > 0 && w > 0 && h > 0 &&
      w <= limit && h <= limit && tileWidth * SAMPLES <= limit && tileHeight * SAMPLES <= limit &&
      bytes <= (options.maxCoverageBytes ?? MAX_BYTES), 'NATIVE_LABEL_TILES_BUDGET');

    const prior=preparedMaskFrame;
    preparedMaskFrame=undefined;
    if(prior?.scene===nextScene && prior.style===nextStyle && prior.w===w && prior.h===h &&
       prior.dpr===dpr && prior.mask.atlas===maskKeys && prior.mask.atlasStart===atlasCursor &&
       prior.camera.every((value,i)=>Object.is(value,nextCamera[i]))){
      drawOpaqueMasks(nextScene,nextCamera,nextStyle,prior.mask,w,h,dpr);
      return;
    }
    const validatedOutlines=nextScene.nativeSourceOutlines(nextCamera,options.nativeAccuracyLimits);
    const mask=prepareOpaqueMasks(nextStyle,validatedOutlines,w,h,dpr);
    if(mask && drawOpaqueMasks(nextScene,nextCamera,nextStyle,mask,w,h,dpr))return;
    const reuse = !['MOTION_WINDING_4X4','EXACT_OPAQUE_RESIDENT_MASK'].includes(accepted?.receipt.presentation) && recolor && accepted?.width === w && accepted?.height === h && accepted?.pixelRatio === dpr;
    const outlines = reuse ? [] : validatedOutlines;
    const retained = content && stagingValid && acceptedValidated ? unchangedPrefix(outlines, w, h, dpr) : null;
    let floats = reuse ? accepted.receipt.sampleRuns * 8 : (retained?.floats ?? 0);
    const coverage = reuse ? accepted.coverage : (retained?.coverage ?? [w, h, 0, 0]);
    const shapeKeys = [];
    const glyphRuns = retained ? [...retained.glyphRuns] : [];
    if (!reuse) stagingValid = false;
    const prepareStart = performance.now();
    const plan = reuse ? null : prepareNativeAccuracyScene(outlines.slice(retained?.sources.length ?? 0), {
      ...options.nativeAccuracyLimits, width, height, pixelRatio: dpr, cache, resident: true, shapeKeys,
      maxInstanceBytes: (options.nativeAccuracyLimits?.maxInstanceBytes ?? 134217728) - (retained?.instanceBytes ?? 0),
      submit({template, translation, color}) {
        // A certified sample run yields two triangles with the same color.
        // Upload its rectangle once and expand both triangles in the shader.
        const count = template.triangleCount * 4;
        need((floats + count) * 4 <= MAX_VERTEX_BYTES, 'NATIVE_LABEL_TILES_VERTEX_BUDGET');
        if (floats + count > stagingVertices.length) {
          const next = new Float32Array(Math.max(floats + count, Math.min(MAX_VERTEX_BYTES / 4, stagingVertices.length * 2)));
          next.set(stagingVertices.subarray(0, floats));
          stagingVertices = next;
        }
        const dx = translation[0] * dpr, dy = translation[1] * dpr;
        let bounds = null;
        if (count) {
          const [x0, y0, x1, y1] = template.bounds;
          bounds = [Math.floor(x0 + dx), Math.floor(y0 + dy), Math.ceil(x1 + dx), Math.ceil(y1 + dy)];
          includeBounds(coverage, bounds);
        }
        let cursor = floats;
        const cells = template.cells;
        for (let cell = 0; cell < cells.length;) {
          const iy = cells[cell++];
          const end = cell + 1 + cells[cell] * 2;
          cell++;
          const y0 = iy / SAMPLES + dy;
          const y1 = (iy + 1) / SAMPLES + dy;
          while (cell < end) {
            stagingVertices[cursor++] = cells[cell++] / SAMPLES + dx;
            stagingVertices[cursor++] = y0;
            stagingVertices[cursor++] = cells[cell++] / SAMPLES + dx;
            stagingVertices[cursor++] = y1;
            stagingVertices[cursor++] = color[0];
            stagingVertices[cursor++] = color[1];
            stagingVertices[cursor++] = color[2];
            stagingVertices[cursor++] = color[3];
          }
        }
        need(cursor === floats + count, 'NATIVE_LABEL_TILES_SAMPLE_RUN_COUNT');
        floats = cursor;
        glyphRuns.push({floats, bounds});
      },
    });
    const prepareMs = performance.now() - prepareStart;
    const oldCoverage = accepted?.coverage;
    const damage = retained && oldCoverage[0] >= 0 && oldCoverage[1] >= 0
      && oldCoverage[2] <= w && oldCoverage[3] <= h;
    const repaint = damage ? [w, h, 0, 0] : coverage;
    if (damage) {
      const count = retained.sources.length;
      const before = accepted.glyphRuns[count]?.bounds;
      const after = glyphRuns[count]?.bounds;
      if (before) includeBounds(repaint, before);
      if (after) includeBounds(repaint, after);
    }
    const x0 = Math.max(0, repaint[0]), y0 = Math.max(0, repaint[1]);
    const x1 = Math.min(w, repaint[2]), y1 = Math.min(h, repaint[3]);
    const hasCoverage = x1 > x0 && y1 > y0;
    const areaWidth = Math.min(tileWidth, x1 - x0) * SAMPLES;
    const areaHeight = Math.min(tileHeight, y1 - y0) * SAMPLES;
    let vertices, nextResolved;
    const uniforms = [];
    device.pushErrorScope('validation');
    try {
      if (reuse) vertices = residentVertices;
      else if (floats) {
        vertices = device.createBuffer({size: floats * 4, usage: GPUBufferUsage.VERTEX, mappedAtCreation: true});
        new Float32Array(vertices.getMappedRange()).set(stagingVertices.subarray(0, floats));
        vertices.unmap();
      }
      // Queue order protects the shared area texture across draws. Every tile
      // clears it before use, and the resolved frame remains separately owned.
      if (area && (area.width > tileWidth * SAMPLES || area.height > tileHeight * SAMPLES)) {
        area.destroy();
        area = null;
      }
      if (hasCoverage && (!area || area.width < areaWidth || area.height < areaHeight)) {
        const nextArea = device.createTexture({
          size: [Math.max(area?.width ?? 0, areaWidth), Math.max(area?.height ?? 0, areaHeight)], format: 'rgba8unorm',
          usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
        });
        area?.destroy();
        area = nextArea;
      }
      nextResolved = acquireResolved(w, h);
      const encoder = device.createCommandEncoder();
      const areaView = hasCoverage ? area.createView() : null;
      const outputView = nextResolved.createView();
      if (damage || !hasCoverage) encoder.beginRenderPass(target(outputView, 'clear')).end();
      if (damage) {
        // Verified prefix pixels can be copied back from the old camera.
        // Redraw the changed glyph's old/new extent to restore true overlap.
        const [left, top, right, bottom] = oldCoverage;
        const [dx, dy] = vertexShift;
        const x = Math.max(left, dx), y = Math.max(top, dy);
        const copyWidth = Math.min(right, w + dx) - x, copyHeight = Math.min(bottom, h + dy) - y;
        if (copyWidth > 0 && copyHeight > 0) {
          encoder.copyTextureToTexture({texture: resolved, origin: [x, y]},
            {texture: nextResolved, origin: [x - dx, y - dy]}, [copyWidth, copyHeight]);
        }
      }
      for (let y = y0; hasCoverage && y < y1; y += TILE) {
        for (let x = x0; x < x1; x += TILE) {
          const tw = Math.min(TILE, x1 - x), th = Math.min(TILE, y1 - y);
          const uniform = upload(new Float32Array([
            x, y, tw, th, ...(nextStyle ?? [0, 0, 0, 0]), nextStyle ? 1 : 0, ...(reuse ? vertexShift : [0, 0]), 0
          ]), GPUBufferUsage.UNIFORM);
          uniforms.push(uniform);
          const tileEntry = {binding: 0, resource: {buffer: uniform}};
          const areaPass = encoder.beginRenderPass(target(areaView, 'clear'));
          areaPass.setViewport(0, 0, tw * SAMPLES, th * SAMPLES, 0, 1);
          areaPass.setPipeline(paint);
          areaPass.setBindGroup(0, device.createBindGroup({layout: paint.getBindGroupLayout(0), entries: [tileEntry]}));
          if (vertices) {
            areaPass.setVertexBuffer(0, vertices);
            areaPass.draw(6, floats / 8);
          }
          areaPass.end();

          const resolvePass = encoder.beginRenderPass(target(outputView, !damage && x === x0 && y === y0 ? 'clear' : 'load'));
          resolvePass.setViewport(x, y, tw, th, 0, 1);
          resolvePass.setPipeline(resolve);
          resolvePass.setBindGroup(0, device.createBindGroup({layout: resolve.getBindGroupLayout(0),
            entries: [tileEntry, {binding: 1, resource: areaView}]}));
          resolvePass.draw(3);
          resolvePass.end();
        }
      }
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      const binding=geometryBinding;
      const submission=binding && encodeComposition(binding.source,binding.host,nextResolved,encoder,binding.overlays);
      if(!submission)encoder.copyTextureToTexture({texture: nextResolved}, {texture: context.getCurrentTexture()}, [w, h]);
      try {device.queue.submit([encoder.finish()]);} finally {submission?.frame?.close();}
      submission?.markSubmitted();
      publishResolved(nextResolved);
      submittedFront=submission && {binding,generation:resolvedGeneration,validationDone:submission.validationDone,front:submission.front,wait:submission.wait};
      nextResolved = null;
      acceptedValidated = false;
      if (plan) accepted = {
        sources: retained ? [...retained.sources, ...plan.sources] : plan.sources,
        shapeKeys: retained ? [...retained.shapeKeys, ...shapeKeys] : shapeKeys,
        coverage, glyphRuns, receipt: {...plan.receipt,
          instances: outlines.length, outlines: outlines.length, triangles: floats / 4,
          instanceBytes: plan.receipt.instanceBytes + (retained?.instanceBytes ?? 0),
          prepareMs,
          reusedOutlinePrefix: retained?.sources.length ?? 0, presentation: 'TILED', resampling: false,
          sampleRuns: floats / 8, uploadedVertexBytes: floats * 4,
          sourceCaptureAuthority: 'physical source commands; display sample cells excluded'},
        backend: 'webgpu-native-area-tiles', width: w, height: h, pixelRatio: dpr};
      if (!reuse) {
        stagingValid = true;
        vertexShift = [0, 0];
        residentVertices?.destroy();
        residentVertices = vertices;
        vertices = null;
      }
      scene = nextScene;
      camera = [...nextCamera];
      style = nextStyle;
    } finally {
      validation = device.popErrorScope();
      if (!reuse) vertices?.destroy();
      nextResolved?.destroy();
      for (const buffer of uniforms) buffer.destroy();
    }
  }

  function includeBounds(total, bounds) {
    total[0] = Math.min(total[0], bounds[0]);
    total[1] = Math.min(total[1], bounds[1]);
    total[2] = Math.max(total[2], bounds[2]);
    total[3] = Math.max(total[3], bounds[3]);
  }

  function unchangedPrefix(outlines, w, h, dpr) {
    if (accepted?.width !== w || accepted?.height !== h || accepted?.pixelRatio !== dpr
      || !Array.isArray(outlines) || outlines.length > (options.nativeAccuracyLimits?.maxInstances ?? 100000)) return null;
    const {sources, shapeKeys, glyphRuns} = accepted;
    const count = Math.min(sources.length, outlines.length);
    if (!count || Math.abs(sources.length - outlines.length) !== 1) return null;
    // Preserve the full scene bound. The previous charge plus a conservative
    // allowance for the one new source covers shared provenance and placement.
    const instanceBytes = accepted.receipt.instanceBytes;
    const max = options.nativeAccuracyLimits?.maxInstanceBytes ?? 134217728;
    if (!Number.isFinite(instanceBytes) || instanceBytes > max / 2) return null;
    if (outlines.length > count) {
      const {provenance} = snapshotOutline(outlines[count]);
      const {elementId, ...rest} = provenance;
      const extra = 3072 + JSON.stringify(rest).length * 6 + Object.keys(rest).length * 32
        + JSON.stringify(elementId ?? null).length * 4;
      if (instanceBytes + extra > max) return null;
    }
    const current = [];
    const coverage = [w, h, 0, 0];
    for (let i = 0; i < count; i++) {
      const old = sources[i], next = snapshotOutline(outlines[i]);
      if (next.shapeKey !== shapeKeys[i]
        || !sameNativeSourceValue(old.provenance, next.provenance)
        || !sameNativeSourceValue(old.color, next.color)
        || !old.matrix.slice(0, 4).every((value, j) => Object.is(value, next.matrix[j]))
        || !next.matrix.slice(4).every((value, j) =>
          Number.isSafeInteger(value) && Number.isSafeInteger(old.matrix[j + 4])
          && (old.matrix[j + 4] - value) * dpr === vertexShift[j])) return null;
      current.push({...old, matrix: Object.freeze(next.matrix)});
      if (glyphRuns[i].bounds) includeBounds(coverage, glyphRuns[i].bounds);
    }
    return {sources: current, shapeKeys: shapeKeys.slice(0, count), coverage,
      glyphRuns: glyphRuns.slice(0, count), floats: glyphRuns[count - 1].floats, instanceBytes};
  }

  function translate(nextCamera) {
    live();
    if (accepted?.receipt.presentation==='MOTION_WINDING_4X4' || !acceptedValidated || !accepted || !Number.isInteger(accepted.pixelRatio) || !Array.isArray(nextCamera) || !nextCamera.every(Number.isFinite)
      || nextCamera.length !== 6 || !camera.slice(0, 4).every((value, i) => Object.is(value, nextCamera[i]))) {
      return false;
    }
    const {width: w, height: h, pixelRatio: dpr, sources, shapeKeys, coverage} = accepted;
    if (ratio() !== dpr || width * dpr !== w || height * dpr !== h) return false;
    const shift = nextCamera.slice(4).map((value, i) => value - camera[i + 4]);
    if (!shift.every(value => Number.isSafeInteger(value) && Math.abs(value) <= Math.max(w, h))) return false;
    const [dx, dy] = shift.map(value => value * dpr);
    const [left, top, right, bottom] = coverage;
    // A resolved image cannot recover ink that was outside its old viewport.
    if (left < 0 || top < 0 || right > w || bottom > h || right <= left || bottom <= top
      || left + dx < 0 || top + dy < 0 || right + dx > w || bottom + dy > h) return false;
    const bytes = w * h * 12 + (area?.width ?? 0) * (area?.height ?? 0) * 4 + (readbackBuffer?.size ?? 0);
    if (bytes > (options.maxCoverageBytes ?? MAX_BYTES)) return false;
    const outlines = scene.nativeSourceOutlines(nextCamera, options.nativeAccuracyLimits);
    if (outlines.length !== sources.length) return false;
    const translated = [];
    for (let i = 0; i < sources.length; i++) {
      const old = sources[i], next = snapshotOutline(outlines[i]);
      if (next.shapeKey !== shapeKeys[i]
        || !sameNativeSourceValue(old.color, next.color)
        || !sameNativeSourceValue(old.provenance, next.provenance)
        || !old.matrix.slice(0, 4).every((value, j) => Object.is(value, next.matrix[j]))
        || !shift.every((delta, j) => Number.isSafeInteger(old.matrix[j + 4])
          && Number.isSafeInteger(next.matrix[j + 4]) && next.matrix[j + 4] - old.matrix[j + 4] === delta)) {
        return false;
      }
      translated.push({...old, matrix: Object.freeze(next.matrix)});
    }
    let candidate;
    device.pushErrorScope('validation');
    try {
      candidate = acquireResolved(w, h);
      const encoder = device.createCommandEncoder();
      encoder.beginRenderPass(target(candidate.createView(), 'clear')).end();
      const x = Math.max(left, -dx), y = Math.max(top, -dy);
      const copyWidth = Math.min(right, w - dx) - x, copyHeight = Math.min(bottom, h - dy) - y;
      if (copyWidth > 0 && copyHeight > 0) {
        encoder.copyTextureToTexture({texture: resolved, origin: [x, y]},
          {texture: candidate, origin: [x + dx, y + dy]}, [copyWidth, copyHeight]);
      }
      encoder.copyTextureToTexture({texture: candidate}, {texture: context.getCurrentTexture()}, [w, h]);
      device.queue.submit([encoder.finish()]);
      publishResolved(candidate);
      candidate = null;
      camera = [...nextCamera];
      vertexShift = [vertexShift[0] + dx, vertexShift[1] + dy];
      accepted = {...accepted, sources: translated, coverage: [left + dx, top + dy, right + dx, bottom + dy]};
      acceptedValidated = false;
      return true;
    } finally {
      validation = device.popErrorScope();
      candidate?.destroy();
    }
  }

  async function completeNativeDraw() {
    live();
    need(resolved, 'NATIVE_LABEL_TILES_NO_ACCEPTED_SOURCE');
    const generation = resolvedGeneration;
    const binding=geometryBinding;
    const submitted=binding && (submittedFront?.binding===binding && submittedFront.generation===generation ? submittedFront : encodeComposition(binding.source,binding.host,resolved,null,binding.overlays));
    const began=performance.now();
    const observe=(promise,kind)=>Promise.resolve(promise).then(value=>{
      if(globalThis.panTrace && !globalThis.panTrace.stopped)(globalThis.panTrace.fencePhases??=[]).push({
        kind,serial:binding?.serial,ms:performance.now()-began});
      return value;
    });
    const [error,frontError]=await Promise.all([observe(validation,'native-validation'),
      observe(submitted?.validationDone,'front-validation'),submitted ? submitted.wait() : device.queue.onSubmittedWorkDone()]);
    if(frontError)throw new Error(frontError.message);
    if(submitted && generation===resolvedGeneration && binding===geometryBinding){
      acceptedFront=binding.serial; acceptedSurface=submitted.front;
      acceptedOverlays=binding.overlays??[];
    }
    if (error) throw new Error(error.message);
    live();
    if (generation === resolvedGeneration) acceptedValidated = true;
    return {status: 'GPU_COMPLETED', endpoint: submitted ? 'webgpu-composited-pixel-mapped' : 'webgpu-queue-completed',
      backend: {api: 'webgpu', renderer: 'native-area-tiles'}};
  }

  async function readPixels({premultiplied = false} = {}) {
    live();
    const current = resolved;
    const generation = resolvedGeneration;
    need(current && accepted, 'NATIVE_LABEL_TILES_NO_ACCEPTED_SOURCE');
    const {width: w, height: h, coverage} = accepted;
    const left = Math.max(0, coverage[0]), top = Math.max(0, coverage[1]);
    const copyWidth = Math.min(w, coverage[2]) - left;
    const copyHeight = Math.min(h, coverage[3]) - top;
    const rgba = new Uint8ClampedArray(w * h * 4);
    if (copyWidth <= 0 || copyHeight <= 0) {
      const error = await validation;
      if (error) throw new Error(error.message);
      live();
      need(generation === resolvedGeneration, 'NATIVE_LABEL_READBACK_SUPERSEDED');
      return {width: w, height: h, rgba};
    }
    const rowLength = copyWidth * 4;
    const bytesPerRow = Math.ceil(rowLength / 256) * 256;
    const size = bytesPerRow * copyHeight;
    const temporary = readbackBusy;
    if (!temporary && (!readbackBuffer || readbackBuffer.size < size)) {
      const next = device.createBuffer({size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ});
      readbackBuffer?.destroy();
      readbackBuffer = next;
    }
    const buffer = temporary
      ? device.createBuffer({size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ})
      : readbackBuffer;
    if (!temporary) readbackBusy = true;
    try {
      const encoder = device.createCommandEncoder();
      encoder.copyTextureToBuffer({texture: current, origin: [left, top]}, {buffer, bytesPerRow}, [copyWidth, copyHeight]);
      device.queue.submit([encoder.finish()]);
      await buffer.mapAsync(GPUMapMode.READ, 0, size);
      live();
      need(generation === resolvedGeneration, 'NATIVE_LABEL_READBACK_SUPERSEDED');
      const source = new Uint8Array(buffer.getMappedRange(0, size));
      const blueFirst = format === 'bgra8unorm';
      for (let y = 0; y < copyHeight; y++) {
        const src = y * bytesPerRow;
        const dst = ((top + y) * w + left) * 4;
        if (!blueFirst && premultiplied) {
          rgba.set(source.subarray(src, src + rowLength), dst);
          continue;
        }
        for (let x = 0; x < rowLength; x += 4) {
          const i = src + x, o = dst + x;
          const alpha = source[i + 3];
          const red = source[i + (blueFirst ? 2 : 0)];
          const green = source[i + 1];
          const blue = source[i + (blueFirst ? 0 : 2)];
          if (!premultiplied && alpha > 0 && alpha < 255) {
            rgba[o] = red * 255 / alpha;
            rgba[o + 1] = green * 255 / alpha;
            rgba[o + 2] = blue * 255 / alpha;
          } else {
            rgba[o] = red;
            rgba[o + 1] = green;
            rgba[o + 2] = blue;
          }
          rgba[o + 3] = alpha;
        }
      }
      return {width: w, height: h, rgba};
    } finally {
      if (temporary) buffer.destroy();
      else {
        if (buffer.mapState === 'mapped') buffer.unmap();
        readbackBusy = false;
      }
    }
  }

  let geometryBinding, acceptedFront, submittedFront, acceptedOverlays=[];
  let front, frontContext, spareFront, acceptedSurface;
  const frontPipelines=new Map();
  let graphPipeline,curvePipeline,graphBuffer,graphCapacity=0,graphTexture,clipBuffer,clipCapacity=0;
  const residentCurveBuffers=new Map();
  function encodePlotGeometry(encoder,source,w,h) {
    const began=performance.now();
    const data=source.__vfPlotPrimitives;
    const batches=source.__vfResidentPlotCurves??[];
    const clips=source.__vfPlotDataClips??[];
    const liveCurves=new Set(batches.map(batch=>batch.data));
    for(const [key,buffers] of residentCurveBuffers)if(!liveCurves.has(key)){
      buffers.data.destroy();buffers.uniform.destroy();buffers.endpoints.destroy();buffers.joins.destroy();residentCurveBuffers.delete(key);
    }
    let residentUploads=0,endpointUploads=0;
    if(!data||data.length%20 || data.length>8388608)throw Error('Invalid GPU plot primitives');
    if(!graphPipeline){
      function createGraphPipeline(resident){
      const shader=device.createShaderModule({code:`
        struct Line { endpoints:vec4f, color:vec4f, style:vec4f, clip:vec4f, end:vec4f }
        ${resident?`struct ColorPair {start:vec4f,end:vec4f};
        @group(0) @binding(0) var<storage,read> colors:array<ColorPair>;
        @group(0) @binding(1) var<uniform> styleAndClip:array<vec4f,3>;
        @group(0) @binding(2) var<storage,read> endpoints:array<vec4f>;
        @group(0) @binding(3) var<storage,read> joins:array<u32>;
        fn plotted(id:u32)->Line {
          let ink=colors[id];
          let transform=styleAndClip[2];
          let points=endpoints[id]*transform.xyxy+transform.zwzw;
          return Line(points,ink.start,styleAndClip[0],styleAndClip[1],ink.end);
        }`:`@group(0) @binding(0) var<storage,read> lines:array<Line>;
        fn plotted(id:u32)->Line {return lines[id];}`}
        struct DataClip {domain:vec4f,ink:vec4f,inverseX:vec4f,inverseY:vec4f};
        @group(1) @binding(0) var<storage,read> dataClips:array<DataClip>;
        fn modeIndex(mode:f32)->u32{return (u32(mode)-3u)/2u;}
        fn localDataPoint(p:vec2f,clip:DataClip)->vec2f{
          let q=vec3f(p,1.);
          return vec2f(dot(clip.inverseX.xyz,q),dot(clip.inverseY.xyz,q));
        }
        // Spatially clip the segment center, without moving in-domain samples.
        fn clipCenterline(a:vec2f,b:vec2f,box:vec4f)->vec3f{
          var start=0.; var stop=1.;
          let d=b-a;
          for(var i=0u;i<2u;i++){
            if(d[i]==0.){
              if(a[i]<box[i] || a[i]>box[i+2u]){return vec3f(0.,0.,0.);}
            }else{
              let edgeA=(box[i]-a[i])/d[i];let edgeB=(box[i+2u]-a[i])/d[i];
              start=max(start,min(edgeA,edgeB)); stop=min(stop,max(edgeA,edgeB));
            }
          }
          return vec3f(start,stop,select(0.,1.,start<stop));
        }
        struct V { @builtin(position) pos:vec4f, @location(0) @interpolate(flat) id:u32,
          @location(1) @interpolate(flat) clipped:vec4f };
        @vertex fn vertex(@builtin(vertex_index) v:u32,@builtin(instance_index) id:u32)->V {
          let line=plotted(id); let a=line.endpoints.xy; let b=line.endpoints.zw;
          var boundsMin=min(a,b); var boundsMax=max(a,b); var pad=line.style.x+1.;
          if(line.style.y==2.){
            let c=vec2f(line.style.x,line.end.x);
            boundsMin=min(boundsMin,c); boundsMax=max(boundsMax,c);pad=1.;
          }
          var clipped=line.endpoints; var allowed=true;
          if(line.style.y>=3.){
            let mode=u32(line.style.y)-3u;
            let clip=dataClips[modeIndex(line.style.y)];
            let da=localDataPoint(a,clip);let db=localDataPoint(b,clip);
            if(mode%2u==0u){
              if(any(min(da,db)<clip.domain.xy) || any(max(da,db)>clip.domain.zw)){
                let interval=clipCenterline(da,db,clip.domain);
                allowed=interval.z!=0.;
                if(allowed){
                  let start=mix(a,b,interval.x);let stop=mix(a,b,interval.y);
                  clipped=vec4f(start,stop);boundsMin=min(start,stop);boundsMax=max(start,stop);
                }
              }
            } else {allowed=all(da>=clip.domain.xy) && all(da<=clip.domain.zw);}
          }
          var lo=boundsMin-vec2f(pad); var hi=boundsMax+vec2f(pad);
          lo=max(lo,line.clip.xy);hi=min(hi,line.clip.zw);
          if(!allowed){hi=lo;}
          let corners=array<vec2f,6>(vec2f(0,0),vec2f(1,0),vec2f(0,1),vec2f(0,1),vec2f(1,0),vec2f(1,1));
          let p=mix(lo,max(lo,hi),corners[v]); var o:V;
          o.pos=vec4f(p/line.style.zw*vec2f(2,-2)+vec2f(-1,1),0,1); o.id=id;o.clipped=clipped;return o;
        }
        fn wedge(a:vec2f,b:vec2f)->f32{return a.x*b.y-a.y*b.x;}
        fn edgeDistance(a:vec2f,b:vec2f,p:vec2f)->f32{
          let edge=b-a;
          return wedge(edge,p-a)/max(length(edge),1.e-8);
        }
        fn strokeDistance(ends:vec4f,q:vec2f,radius:f32,joints:u32)->f32{
          let d=ends.zw-ends.xy;
          let len=length(d);
          if(len<1.e-8){return 1.e20;}
          let direction=d/len;
          let p=q-ends.xy;
          let along=dot(p,direction);
          let across=abs(dot(p,vec2f(-direction.y,direction.x)));
          if(along<0. && (joints&1u)!=0u){return length(p)-radius;}
          if(along>len && (joints&2u)!=0u){return length(q-ends.zw)-radius;}
          var distance=across-radius;
          if((joints&1u)==0u){distance=max(distance,-along);}
          if((joints&2u)==0u){distance=max(distance,along-len);}
          return distance;
        }
        ${resident?`fn neighboringDistance(id:u32,q:vec2f,mode:f32)->f32{
          let neighbor=plotted(id);
          let a=neighbor.endpoints.xy;
          let b=neighbor.endpoints.zw;
          var ends=neighbor.endpoints;
          var joints=joins[id];
          if(mode>=3.){
            let clip=dataClips[modeIndex(mode)];
            let interval=clipCenterline(localDataPoint(a,clip),localDataPoint(b,clip),clip.domain);
            if(interval.z==0.){return 1.e20;}
            ends=vec4f(mix(a,b,interval.x),mix(a,b,interval.y));
            if(interval.x>0.){joints=joints&2u;}
            if(interval.y<1.){joints=joints&1u;}
          }
          return strokeDistance(ends,q,neighbor.style.x,joints);
        }`:''}
        @fragment fn fragment(i:V)->@location(0) vec4f {
          let line=plotted(i.id);let a=line.endpoints.xy;let d=line.endpoints.zw-a;let p=i.pos.xy-a;
          if(line.style.y==2.){
            let b=line.endpoints.zw;
            let c=vec2f(line.style.x,line.end.x);
            let winding=sign(wedge(b-a,c-a));
            let q=i.pos.xy;
            let distance=min(winding*edgeDistance(a,b,q),min(winding*edgeDistance(b,c,q),winding*edgeDistance(c,a,q)));
            let alpha=line.color.a*clamp(.5+distance,0.,1.);
            return vec4f(line.color.rgb*alpha,alpha);
          }
          if(line.style.y>=3.){
            let clip=dataClips[modeIndex(line.style.y)];
            let q=localDataPoint(i.pos.xy,clip);
            if(any(q<clip.ink.xy) || any(q>clip.ink.zw)){discard;}
          }
          let clippedD=i.clipped.zw-i.clipped.xy;let clippedLength=length(clippedD);
          let strokeDirection=clippedD/max(clippedLength,1.e-8);
          let strokePoint=i.pos.xy-i.clipped.xy;
          let strokeAlong=dot(strokePoint,strokeDirection);
          let across=abs(dot(strokePoint,vec2f(-strokeDirection.y,strokeDirection.x)));
          let isCircle=line.style.y==1. || (line.style.y>=3. && u32(line.style.y)%2u==0u);
          let straight=max(across-line.style.x,max(-strokeAlong,strokeAlong-clippedLength));
          var dist=select(straight,length(p)-line.style.x,isCircle);
          ${resident?`if(!isCircle){
            let neighbors=joins[i.id];
            let q=i.pos.xy;
            dist=neighboringDistance(i.id,q,line.style.y);
            // Adjacent segments share one coverage sample, including the round
            // join. Ties belong to the earlier segment to avoid double alpha.
            if((neighbors&1u)!=0u && neighboringDistance(i.id-1u,q,line.style.y)<=dist){discard;}
            if((neighbors&2u)!=0u && neighboringDistance(i.id+1u,q,line.style.y)<dist){discard;}
          }`:''}
          var color=line.color;
          if(any(line.color!=line.end)){
            let len=length(d);let along=dot(p,d/max(len,1.e-8));
            color=mix(line.color,line.end,clamp(along/max(len,1.e-8),0.,1.));
          }
          let alpha=color.a*clamp(.5-dist,0.,1.);return vec4f(color.rgb*alpha,alpha);
        }`});
      return device.createRenderPipeline({layout:'auto',vertex:{module:shader,entryPoint:'vertex'},fragment:{module:shader,entryPoint:'fragment',targets:[{format,blend:{color:BLEND,alpha:BLEND}}]}});
      }
      graphPipeline=createGraphPipeline(false);
      curvePipeline=createGraphPipeline(true);
    }
    if(!graphTexture||graphTexture.width!==w||graphTexture.height!==h){
      graphTexture?.destroy();graphTexture=device.createTexture({size:[w,h],format,usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING});
    }
    if(!graphBuffer||graphCapacity<data.length*4){
      graphBuffer?.destroy();graphCapacity=Math.max(64,2**Math.ceil(Math.log2(Math.max(1,data.length*4))));
      graphBuffer=device.createBuffer({size:graphCapacity,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});
    }
    if(data.length)device.queue.writeBuffer(graphBuffer,0,new Float32Array(data));
    if(!clipBuffer || clipCapacity<clips.length*4){
      clipBuffer?.destroy();clipCapacity=Math.max(64,2**Math.ceil(Math.log2(Math.max(1,clips.length*4))));
      clipBuffer=device.createBuffer({size:clipCapacity,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});
    }
    if(clips.length)device.queue.writeBuffer(clipBuffer,0,new Float32Array(clips));
    const clipBind=pipeline=>device.createBindGroup({layout:pipeline.getBindGroupLayout(1),
      entries:[{binding:0,resource:{buffer:clipBuffer}}]});
    const dynamicClips=clipBind(graphPipeline),residentClips=clipBind(curvePipeline);
    const graph=graphTexture.createView();
    const pass=encoder.beginRenderPass({colorAttachments:[{view:graph,loadOp:'clear',clearValue:[0,0,0,0],storeOp:'store'}]});
    const dynamicBind=device.createBindGroup({layout:graphPipeline.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:graphBuffer}}]});
    let cursor=0;
    const dynamicThrough=end=>{
      if(end>cursor){pass.setPipeline(graphPipeline);pass.setBindGroup(0,dynamicBind);pass.setBindGroup(1,dynamicClips);pass.draw(6,end-cursor,0,cursor);}
      cursor=end;
    };
    for(const batch of batches){
      dynamicThrough(batch.at);
      if(!batch.data.length)continue;
      let cached=residentCurveBuffers.get(batch.data);
      if(!cached){
        const data=device.createBuffer({size:batch.data.byteLength,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});
        const uniform=device.createBuffer({size:batch.uniform.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
        const endpoints=device.createBuffer({size:batch.endpoints.byteLength,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});
        const joins=device.createBuffer({size:Math.max(4,batch.joins?.byteLength??0),
          usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});
        if(batch.joins?.length)device.queue.writeBuffer(joins,0,batch.joins);
        device.queue.writeBuffer(data,0,batch.data);residentUploads+=batch.data.byteLength;
        const bind=device.createBindGroup({layout:curvePipeline.getBindGroupLayout(0),
          entries:[{binding:0,resource:{buffer:data}},{binding:1,resource:{buffer:uniform}},{binding:2,resource:{buffer:endpoints}},{binding:3,resource:{buffer:joins}}]});
        device.queue.writeBuffer(endpoints,0,batch.endpoints);endpointUploads+=batch.endpoints.byteLength;
        cached={data,uniform,endpoints,joins,bind};residentCurveBuffers.set(batch.data,cached);
      }
      device.queue.writeBuffer(cached.uniform,0,batch.uniform);
      pass.setPipeline(curvePipeline);pass.setBindGroup(0,cached.bind);pass.setBindGroup(1,residentClips);pass.draw(6,batch.endpoints.length/4);
    }
    dynamicThrough(data.length/20);
    pass.end();
    if(globalThis.panTrace && !globalThis.panTrace.stopped)
      (globalThis.panTrace.graphEncode??=[]).push({serial:geometryBinding?.serial,start:began,end:performance.now(),
        dynamicBytes:data.length*4,residentUploads,endpointUploads,curveBatches:batches.length});
    return graph;
  }
  function encodeComposition(source,host,texture=resolved,drawEncoder=null,overlays=[],explicitSerial) {
    live();
    if(!texture || source.width!==texture.width || source.height!==texture.height)return null;
    if(front?.style.visibility==='visible'){
      const previous=front;
      front=spareFront;
      spareFront=previous;
      if(front)frontContext=front.getContext('webgpu');
    }
    if(!front) {
      front=canvas.ownerDocument.createElement('canvas');
      front.setAttribute('aria-hidden','true');
      const captureOwner=front;
      front.captureComposed=async()=>{
        const texture=captureOwner.captureTexture;
        if(!texture)return null;
        const w=texture.width,h=texture.height;
        const capture=new OffscreenCanvas(w,h),gpu=capture.getContext('webgpu');
        gpu.configure({device,format,alphaMode:'premultiplied',usage:GPUTextureUsage.COPY_DST|GPUTextureUsage.RENDER_ATTACHMENT});
        try {
          const encoder=device.createCommandEncoder();
          encoder.copyTextureToTexture({texture},{texture:gpu.getCurrentTexture()},[w,h]);
          device.queue.submit([encoder.finish()]);
          await device.queue.onSubmittedWorkDone();
          const image=capture.transferToImageBitmap();
          const output=captureOwner.ownerDocument.createElement('canvas');
          output.width=w;output.height=h;
          try {output.getContext('bitmaprenderer').transferFromImageBitmap(image);}
          finally {image.close();}
          return output;
        } finally {gpu.unconfigure();}
      };
      front.readComposed=async()=>{
        const texture=captureOwner.captureTexture;
        const w=texture.width,h=texture.height,stride=Math.ceil(w*4/256)*256;
        const buffer=device.createBuffer({size:stride*h,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
        try{
          const encoder=device.createCommandEncoder();
          encoder.copyTextureToBuffer({texture},{buffer,bytesPerRow:stride},[w,h]);
          device.queue.submit([encoder.finish()]);
          await buffer.mapAsync(GPUMapMode.READ);
          const bytes=new Uint8Array(buffer.getMappedRange()),rgba=new Uint8Array(w*h*4);
          for(let y=0;y<h;y++)for(let x=0;x<w;x++){
            const i=y*stride+x*4,o=(y*w+x)*4;
            for(let k=0;k<4;k++)rgba[o+k]=bytes[i+(format==='bgra8unorm'&&k<3?2-k:k)];
          }
          return rgba;
        }finally{buffer.destroy();}
      };
      front.style.cssText='position:absolute;pointer-events:none;z-index:3;visibility:hidden';
      host.appendChild(front);
      frontContext=front.getContext('webgpu');
      frontContext.configure({device,format,alphaMode:'premultiplied',
        usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC|GPUTextureUsage.COPY_DST});
    }
    let pipeline=frontPipelines.get(overlays.length);
    if(!pipeline){
      const bindings=overlays.map((_,i)=>'@group(0) @binding('+(2+i)+') var layer'+i+':texture_2d<f32>;').join('\n');
      const blends=overlays.map((_,i)=>'let over'+i+'=textureLoad(layer'+i+',coord,0);result=over'+i+'+(1.0-over'+i+'.a)*result;').join('\n');
      const shader=device.createShaderModule({code:`
        @vertex fn vertex(@builtin(vertex_index) i:u32)->@builtin(position) vec4f {
          let p=array<vec2f,3>(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3));return vec4f(p[i],0,1);
        }
        @group(0) @binding(0) var ink:texture_2d<f32>;
        @group(0) @binding(1) var graph:texture_2d<f32>;
        ${bindings}
        @fragment fn fragment(@builtin(position) p:vec4f)->@location(0) vec4f {
          let coord=vec2i(p.xy);
          let label=textureLoad(ink,coord,0);
          let geometry=textureLoad(graph,coord,0);
          var result=label+(1.0-label.a)*geometry;
          ${blends}
          return result;
        }`});
      const blend={srcFactor:'one',dstFactor:'one-minus-src-alpha'};
      pipeline=device.createRenderPipeline({layout:'auto',vertex:{module:shader,entryPoint:'vertex'},
        fragment:{module:shader,entryPoint:'fragment',targets:[{format,blend:{color:blend,alpha:blend}}]}});
      frontPipelines.set(overlays.length,pipeline);
    }
    const w=source.width,h=source.height;
    if(front.width!==w)front.width=w;
    if(front.height!==h)front.height=h;
    const dst=source.getBoundingClientRect(),bounds=host.getBoundingClientRect();
    Object.assign(front.style,{left:(dst.left-bounds.left)+'px',top:(dst.top-bounds.top)+'px',width:dst.width+'px',height:dst.height+'px'});
    // Shared-encoder commands are all validated by draw's outer mandatory scope.
    if(!drawEncoder)device.pushErrorScope('validation');
    let validationDone;
    const serial=explicitSerial ?? geometryBinding?.serial;
    function markSubmitted(){
      const trace=globalThis.panTrace;
      if(trace && !trace.stopped)(trace.graphSubmitted??=[]).push({serial,at:performance.now()});
    }
    const wait = () => device.queue.onSubmittedWorkDone();
    try {
      const output=frontContext.getCurrentTexture();
      const encoder=drawEncoder??device.createCommandEncoder();
      const graph=encodePlotGeometry(encoder,source,w,h);
      if(globalThis.panTrace&&!globalThis.panTrace.stopped)(globalThis.panTrace.gpuGraphSerials??=[]).push(geometryBinding?.serial);
      const bindings=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
        {binding:0,resource:texture.createView()},{binding:1,resource:graph},
        ...overlays.map((overlay,i)=>({binding:i+2,resource:overlay.createView()}))
      ]});

      const pass=encoder.beginRenderPass({colorAttachments:[{view:output.createView(),loadOp:'clear',clearValue:[0,0,0,0],storeOp:'store'}]});
      pass.setPipeline(pipeline);pass.setBindGroup(0,bindings);pass.draw(3);pass.end();
      if(!front.captureTexture || front.captureTexture.width!==w || front.captureTexture.height!==h){
        front.captureTexture?.destroy();
        front.captureTexture=device.createTexture({size:[w,h],format,usage:GPUTextureUsage.COPY_SRC|GPUTextureUsage.COPY_DST});
      }
      encoder.copyTextureToTexture({texture:output},{texture:front.captureTexture},[w,h]);
      if(!drawEncoder){device.queue.submit([encoder.finish()]);markSubmitted();}
    } finally {validationDone=drawEncoder ? undefined : device.popErrorScope();}
    return {front,validationDone,wait,markSubmitted,frame:null};
  }
  async function composeGeometry(source,host,serial,overlays=[]) {
    if(acceptedFront===serial && acceptedSurface &&
       overlays.length===acceptedOverlays.length && overlays.every((texture,i)=>texture===acceptedOverlays[i]))return acceptedSurface;
    const submitted=encodeComposition(source,host,resolved,null,overlays,serial);
    if(!submitted)return null;
    const [error]=await Promise.all([submitted.validationDone,submitted.wait()]);
    if(error)throw new Error(error.message);
    return submitted.front;
  }
  return Object.freeze({
    initialize, resize, readPixels, completeNativeDraw, composeGeometry,
    warmScene(scene, camera, width, height, pixelRatio) {
      if (closed || lost || !device) return;
      preparedMaskFrame=undefined;
      if(ratio()!==pixelRatio)return;
      const w=Math.round(width*pixelRatio), h=Math.round(height*pixelRatio);
      const mask=prepareOpaqueMasks(style,scene.nativeSourceOutlines(camera,options.nativeAccuracyLimits),
        w,h,pixelRatio,true);
      if(mask)preparedMaskFrame={scene,camera:[...camera],style,w,h,dpr:pixelRatio,mask};
      const trace=globalThis.panTrace;
      if(trace && !trace.stopped)(trace.warmedMasks??=[]).push({at:performance.now(),stats:cache.statistics()});
    },
    async composeQueuedGeometry(binding, base, overlays) {
      const submitted = encodeComposition(binding.source, binding.host, base, null, overlays, binding.serial);
      if (!submitted) return null;
      const [error] = await Promise.all([submitted.validationDone, submitted.wait()]);
      if (error) throw new Error(error.message);
      return submitted.front;
    },
    completedLabelTexture(owner){return owner===device && acceptedValidated && !lost && !closed ? resolved : null;},
    completedLabelMailbox(){
      retainMailbox=true;
      return acceptedValidated && !lost && !closed && mailboxGeneration===resolvedGeneration ? labelMailbox : null;
    },
    captureCopyReady(){return captureCopyValidation;},
    restoreCompletedInk(){
      captureCopyValidation=null;
      if(!acceptedValidated || !resolved || lost || closed)return false;
      device.pushErrorScope('validation');
      try{
        const encoder=device.createCommandEncoder();
        encoder.copyTextureToTexture({texture:resolved},{texture:context.getCurrentTexture()},[resolved.width,resolved.height]);
        device.queue.submit([encoder.finish()]);
      }finally{captureCopyValidation=device.popErrorScope();}
      return true;
    },
    bindComposition(binding){geometryBinding=binding;},
    setNativeScene(next, nextCamera) { draw(next, nextCamera, style, false, true); },
    setNativeCamera(nextCamera) { if (!translate(nextCamera)) draw(scene, nextCamera, style); },
    setNativeColor(nextStyle) { draw(scene, camera, [...nextStyle], true); },
    nativeSourceSnapshot() {
      live();
      need(accepted, 'NATIVE_LABEL_TILES_NO_ACCEPTED_SOURCE');
      return {sources: structuredClone(accepted.sources).map(source =>
        style ? {...source, color:[...style]} : source),
        receipt: structuredClone(accepted.receipt)};
    },
    nativeStatistics() {
      if (!accepted) return {backend: 'webgpu-native-area-tiles', status: 'PENDING'};
      // Never read `sources` here: it is built on demand for exports only.
      const {receipt} = accepted, stats = {};
      for (const key of Object.keys(accepted)) if (!['sources','receipt','coverage','shapeKeys','glyphRuns'].includes(key)) stats[key] = accepted[key];
      return {...stats, nativeAccuracy: structuredClone(receipt), camera: [...camera],
        styleColor: style && [...style]};
    },
    destroy() {
      if (closed) return;
      closed = true;
      labelMailbox?.close();labelMailbox=null;
      cache.close();
      for(const input of maskInputs)input?.destroy();
      preparedMaskFrame=undefined;maskBind=null;graphBuffer?.destroy();graphTexture?.destroy();clipBuffer?.destroy();
      for(const entry of residentCurveBuffers.values()){entry.data.destroy();entry.uniform.destroy();entry.endpoints.destroy();entry.joins.destroy();}
      residentCurveBuffers.clear();
      atlasBuffer?.destroy();
      stagingVertices = new Float32Array();
      readbackBuffer?.destroy();
      area?.destroy();
      residentVertices?.destroy();
      resolved?.destroy();
      spareResolved?.destroy();
      front?.captureTexture?.destroy();spareFront?.captureTexture?.destroy(); front?.pixelFence?.destroy();spareFront?.pixelFence?.destroy();frontContext?.unconfigure();front?.remove();spareFront?.getContext('webgpu')?.unconfigure();spareFront?.remove();
      context?.unconfigure();
      if(ownsDevice)device?.destroy();
      scene = null;
      accepted = null;
    },
  });
}
