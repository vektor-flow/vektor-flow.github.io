import {createResidentTracers,checkParticleStorage} from './playground/vkf-resident-tracers.mjs?sha256=832405e7339cd77149bd5bc8c90e50c0f74e42af2c2c07e366d4c268c36f5f3f';
import {symbolicSurface} from './vf-ui/geom/vf-symbolic-surface.mjs?sha256=d304f398ffe90d95848c57caf1002027d32afda316ba96eb9d22b6826845908c';
import {parametricCurve,parametricPoint} from './vf-ui/geom/vf-parametric-curve.mjs?sha256=c463348308a2ca2f0277f101e0b4d53895b989df72fe83a2e78ac22abbb0ee34';
import {implicitField} from './vf-ui/geom/vf-implicit-field.mjs?sha256=7ecb642de746b8ce010896536d3b4c361d48e77f867ff0cab633e678586711ec';
import {mountCurrentPlotToolbar} from './vf-ui/vf-current-plot-toolbar.mjs?sha256=69a2f9c90c297c427b09f292e684c2c662921ba91ed41226210ed2b6c3d551e8';

function retainedPacket(packet) {
  return packet
    && packet.schema === "vektor-flow/retained-scene-arena"
    && packet.version === 1
    && packet.metadata?.schema === "vektor-flow/retained-scene-arena"
    && packet.metadata?.version === 1
    && typeof packet.metadata?.scene?.frame === "string"
    && packet.arena instanceof Uint8Array;
}

let nextRetainedSceneScope = 0;

function scopeFrameReferences(value, frameIds, property = "") {
  if (Array.isArray(value)) {
    return value.map((entry) => scopeFrameReferences(entry, frameIds));
  }
  if (!value || typeof value !== "object") {
    const isFrameReference = property === "frame"
      || property === "frame_id"
      || property.endsWith("_frame_id")
      || property === "frame_ref"
      || property.endsWith("_frame_ref");
    return isFrameReference && typeof value === "string" && frameIds.has(value)
      ? frameIds.get(value)
      : value;
  }
  return Object.fromEntries(Object.entries(value).map(([key, entry]) =>
    [key, scopeFrameReferences(entry, frameIds, key)]));
}

function ownRetainedScenePackets(packets, plotLayers) {
  const scope = `vf-inline-result-${++nextRetainedSceneScope}--`;
  const frameIds = new Map(packets.map((packet) => [
    packet.metadata.scene.frame,
    `${scope}${packet.metadata.scene.frame}`,
  ]));
  return packets.map(packet => {
    const metadata = scopeFrameReferences(packet.metadata, frameIds);
    Object.assign(metadata.scene, plotLayers, {native_plot_text:true});
    return {...packet, metadata};
  });
}

function temporalPlotRanges(mesh) {
  const ticks = mesh.axis_ticks;
  if (!ticks || mesh.axis_polar || !mesh._layer_time) return null;
  const ranges = {};
  const axes = mesh.mode3d ? "xyz" : "xy";
  for (const [component, axis] of [...axes].entries()) {
    const channel = mesh._layer_time.channels?.find(({name}) => name === axis || name === "p");
    if (!channel) continue;
    let min = Infinity, max = -Infinity;
    for (const sample of channel.value) {
      const values = channel.name === "p" ? [sample[component]] : Array.isArray(sample) ? sample : [sample];
      for (const value of values) {
        if (!Number.isFinite(value)) continue;
        min = Math.min(min, value);
        max = Math.max(max, value);
      }
    }
    if (!(min < max)) continue;
    const lower = axis + "_min", upper = axis + "_max";
    if(mesh.symbolicPlot && (mesh.topology==="point-list" && mesh.indices.length===1 || mesh.curve_path && axis==="y")){
      const margin=(max-min)*0.07;
      min-=margin;max+=margin;
    }
    if (ticks[lower + "_explicit"] !== true) ranges[lower] = Math.min(ticks[lower] ?? Infinity, min);
    if (ticks[upper + "_explicit"] !== true) ranges[upper] = Math.max(ticks[upper] ?? -Infinity, max);
  }
  return ranges;
}

// Exact browser options (or scene metadata) axis_visible:false and
// coordinates_visible:false omit optional decorations, preserving domains,
// inverse projection, native navigation and the selected data clip policy.
export function mountRetainedSceneResult(container, packets, {
  sampleTemporal,
  temporalGeneration,
  readEmitter, reportWorld,
  historicalPlayback = false,
  disposeTemporal,
  axis_visible,
  coordinates_visible,
  orbitLight,
  previewGeometry = false,
  document = globalThis.document,
  VfFrame = globalThis.VfFrame,
  VfDisplay = globalThis.VfDisplay,
  requestAnimationFrame = globalThis.requestAnimationFrame ?? ((callback) => { callback(0); return 0; }),
  cancelAnimationFrame = globalThis.cancelAnimationFrame ?? (() => {}),
} = {}) {
  if (!Array.isArray(packets) || packets.length === 0 ||
      !packets.every(retainedPacket)) {
    throw new TypeError("retained scene arena schema is missing or unsupported");
  }
  if (!container || typeof container.append !== "function" ||
      !document || typeof document.createElement !== "function" ||
      !VfFrame || typeof VfFrame.mount !== "function" ||
      !VfDisplay || typeof VfDisplay.renderRetainedSceneArena !== "function") {
    throw new Error("native VfFrame/VfDisplay retained renderer is unavailable");
  }
  const plotLayers=Object.fromEntries(Object.entries({axis_visible,coordinates_visible}).filter(([,value])=>value !== undefined));
  for (const key of Object.keys(plotLayers)) if (typeof plotLayers[key] !== 'boolean') throw new TypeError(key+' requires boolean');
  // An implicit viewport can own explicit windows without drawing anything
  // itself. It is still present in compiler samples, but needs no plot frame.
  const sourceFrameIds = new Set(packets.map(packet => packet.metadata.scene.frame));
  const hasWindows = packets.some(packet => ["window", "panel"].includes(packet.metadata.scene.container_kind));
  const layoutOnly = new Set(packets.filter(({metadata: {scene}}) =>
    hasWindows && scene.frame === "window_0" && scene.container_kind === "viewport" &&
    !scene.meshes?.length && !scene.texts?.length && !scene.views?.length &&
    !scene.title && !scene.view_title && !scene.background && !scene.camera && !scene.lights?.length
  ).map(packet => packet.metadata.scene.frame));
  packets = packets.filter(packet => !layoutOnly.has(packet.metadata.scene.frame));
  let ownedPackets = ownRetainedScenePackets(packets,plotLayers);
  let presentedPackets = ownedPackets;
  const sampleDenseGeometry = typeof sampleTemporal === "function" && denseTemporalGeometrySampler(packets);
  // Validated dense samples update coordinates, scalar colours and discard visibility.
  // Keep the scoped time tensors once. Each frame owns its mutable mesh and bounds.
  const denseTemplate = sampleDenseGeometry && !layoutOnly.size ? ownedPackets[0].metadata : null;
  const frameIds = new Map(packets.map((packet,index) => [packet.metadata.scene.frame,ownedPackets[index].metadata.scene.frame]));
  container.hidden = false;
  const separateViewports = ownedPackets.length > 1 && ownedPackets.every(packet => {
    const scene=packet.metadata.scene;
    return (scene.container_kind ?? "viewport") === "viewport"
      && (!scene.pos || (scene.pos[0] === 0 && scene.pos[1] === 0))
      && (!scene.size || (scene.size[0] === 1 && scene.size[1] === 1));
  });
  const layer = document.createElement("div");
  layer.className = "readme-example-retained-layer";
  layer.dataset.vfRenderState = "pending";
  layer.style.opacity = "0";
  if (separateViewports) {
    layer.style.display = "grid";
    layer.style.gridTemplateColumns = "minmax(0,1fr)";
    layer.style.gap = "12px";
  }
  const frames = [];
  const hasTemporalLayers = ownedPackets.some(packet=>packet.metadata.scene.meshes?.some(mesh=>mesh._layer_time));
  const temporalRanges = new Map(ownedPackets.map(({metadata: {scene}}) => {
    const collections = [scene, ...(scene.views ?? [])];
    return [scene.frame, collections.map(({meshes}) => new Map(
      (meshes ?? []).map(mesh => [mesh.id, temporalPlotRanges(mesh)])))];
  }));
  function applyTemporalPlotRanges(scene) {
    const ranges = temporalRanges.get(scene.frame);
    for (const [index, collection] of [scene, ...(scene.views ?? [])].entries()) {
      for (const mesh of collection.meshes ?? []) {
        const bounds = ranges?.[index]?.get(mesh.id);
        if (bounds && mesh.axis_ticks) Object.assign(mesh.axis_ticks, bounds);
      }
    }
  }
  for (const packet of ownedPackets) applyTemporalPlotRanges(packet.metadata.scene);
  const orbitOnly = Boolean(orbitLight) && !hasTemporalLayers && typeof sampleTemporal !== "function";
  const temporalLayers = ownedPackets.flatMap(packet => retainedSceneTemporalLayers(packet.metadata.scene));
  // A compiled clock can evolve state without authored position samples.
  const animated = hasTemporalLayers || orbitOnly ||
    (typeof sampleTemporal === "function" && Boolean(temporalGeneration));
  const singleScene = ownedPackets.length === 1 ? ownedPackets[0].metadata.scene : null;
  const hasWorld = ownedPackets.some(packet => packet.metadata.scene.world_time != null);
  if (!animated && singleScene && (singleScene.container_kind ?? "viewport") === "viewport" &&
      !singleScene.views?.length && singleScene.meshes?.some(mesh => mesh.mode3d && mesh.axis_ticks)) {
    layer.style.transform = "translateZ(0)";
  }
  const tracer = singleScene?.meshes?.find(m => m.tracer_plan || m.sphere_plan);
  const devicePlan = tracer?.sphere_plan ?? tracer?.tracer_plan;
  const planarDisks = tracer?.sphere_plan && tracer.mode3d === false && tracer.marker_space === 'world';
  const resident = (planarDisks || tracer?.mode3d) && (!devicePlan.movable || readEmitter) && tracer.topology === 'point-list' && (singleScene.views?.length ?? 0) <= 1 &&
    !tracer.selectable && !tracer.draggable && !tracer.editable && !singleScene.meshes.some(m=>m._layer_time) &&
    (planarDisks || singleScene.camera?.projection === 'orthographic' ||
      (singleScene.camera?.projection === 'perspective' && (tracer.marker_space === 'world' || devicePlan.kind==='vkf-orbits-f32-v1'))) &&
    (devicePlan.kind==='vkf-orbits-f32-v1' ? tracer.indices.length===1 :
      devicePlan.count === tracer.indices.length && devicePlan.count === tracer.vertices.length/10) ? {...devicePlan,layerId:tracer.id,readEmitter,reportWorld} : null;
  const fieldMesh = singleScene?.meshes?.length === 1 && singleScene.meshes[0];
  const field = fieldMesh && !fieldMesh.mode3d && (fieldMesh.plot_equation || fieldMesh.relation_field) && implicitField(fieldMesh);
  if (field) fieldMesh.drawRelation = field;
  const point = parametricPoint(fieldMesh);
  const curve = fieldMesh?.curve_path && !fieldMesh.mode3d && (!fieldMesh.plot_endpoints || fieldMesh.plot_endpoints === "00" || !/^y\s*:/.test(fieldMesh.symbolicPlot)) && parametricCurve(fieldMesh.symbolicPlot);
  if (curve) fieldMesh.drawCurve=()=>curve;
  const surface = fieldMesh && symbolicSurface(fieldMesh,ownedPackets[0].arena);
  if (surface) {
    fieldMesh.drawSurface=()=>surface;
    if(surface.equation) {
      fieldMesh.no_lighting=false;
      fieldMesh.visible=true;
      fieldMesh.transparent=(surface.face?.[3]??1)<1;
      fieldMesh.transparency=0;
      fieldMesh.alpha=1;
      fieldMesh.depth_write=true;
    }
    delete fieldMesh.face_overlays;
  }
  if (hasTemporalLayers && !field && !curve && !surface && typeof sampleTemporal !== "function" && historicalPlayback !== true)
    throw new Error("temporal Layers require their current compiled source sampler");
  const loopPeriod = temporalLoopPeriod(ownedPackets);
  // clamp stops the clock at the end; extend and discard keep it running.
  const stopAt = orbitLight ? Infinity : temporalTerminal(ownedPackets, "clamp");
  // A reset Layer jumps to the far end and holds when playback reaches either end.
  const resetEnd = temporalTerminal(ownedPackets, "reset");
  const resetAt = Number.isFinite(resetEnd) ? resetEnd : 0;
  let resetHeld = 0;
  let animationLast=null, animationElapsed=0, animationPlaying=true, playbackRate=1;
  let lastSampledElapsed, lastPresentedElapsed = 0, submittedElapsed = 0;
  const showFrame = (frame, visible) => {
    if (!frame?.root) return;
    frame.root.hidden = !visible;
    frame.root.setAttribute?.("aria-hidden", visible ? "false" : "true");
    if (frame.root.style) frame.root.style.display = visible ? "" : "none";
  };
  for (const [index, packet] of ownedPackets.entries()) {
    const scene = packet.metadata.scene;
    const containerKind = scene.container_kind ?? "viewport";
    const isWindow = containerKind === "window";
    const frame = VfFrame.mount(layer, {
      id: scene.frame,
      containerKind,
      title: scene.title ?? "",
      frameless: !isWindow,
      draggable: isWindow,
      dockable: isWindow,
      resizable: isWindow,
      closable: isWindow,
      alpha: 1,
      toolbar: false,
    });
    frame?.body?.classList?.add("vf-frame__body--transparent");
    if (frame?.root?.style && Array.isArray(scene.pos) && scene.pos.length === 2 &&
        Array.isArray(scene.size) && scene.size.length === 2 &&
        [...scene.pos, ...scene.size].every(Number.isFinite)) {
      frame.root.style.position = "absolute";
      frame.root.style.left = `${scene.pos[0] * 100}%`;
      const toolbarBand = scene.grid_cell === true && scene.toolbar !== false ? 44 : 0;
      frame.root.style.top = toolbarBand
        ? `calc(${scene.pos[1] * 100}% + ${toolbarBand * (1 - scene.pos[1])}px)`
        : `${scene.pos[1] * 100}%`;
      frame.root.style.right = "auto";
      frame.root.style.bottom = "auto";
      frame.root.style.width = `${scene.size[0] * 100}%`;
      frame.root.style.height = toolbarBand
        ? `calc(${scene.size[1] * 100}% - ${toolbarBand * scene.size[1]}px)`
        : `${scene.size[1] * 100}%`;
    }
    if (separateViewports && frame?.root?.style) {
      Object.assign(frame.root.style, {position:"relative", inset:"auto", width:"100%", height:"328px"});
    }
    showFrame(frame,true);
    frames.push(frame);
  }
  const viewport = layer;
  container.append(viewport);
  let disposed = false, lastFrameCompletion = null, sampleSequence = 0, sampleSourceGeneration = temporalGeneration;
  const presentationInputAt = performance.now();
  const presentationAbort = new AbortController();
  let resolvePresented, rejectPresented;
  const presented = new Promise((resolve,reject) => { resolvePresented = resolve; rejectPresented = reject; });
  presented.catch(() => {});
  const renderError = event => {
    if (disposed) return;
    layer.dataset.vfRenderState = 'failed';
    const error = event.detail?.error ?? new Error(String(event.detail?.message ?? 'Current VKF plot rendering failed'));
    const message = String(error?.message ?? error);
    rejectPresented(error);
    container.dispatchEvent(new CustomEvent('vf-example-render-error',{bubbles:true,detail:{message,error}}));
    dispose(error);
  };
  layer.addEventListener('vf-inline-render-error',renderError);
  const firstPaints = new Set();
  const firstGeometryPainted = frameId => {
    if (disposed || firstPaints.has(frameId)) return;
    firstPaints.add(frameId);
    if (firstPaints.size === ownedPackets.length) {
      layer.style.opacity = "";
      layer.dispatchEvent(new Event("vf-inline-result-preview-visible", {bubbles:true}));
    }
  };
  const firstPresentations = new Map();
  const firstPresented = (frameId, record) => {
    if (disposed || firstPresentations.has(frameId)) return;
    // VfDisplay now joins this view's production labels and geometry itself.
    // Waiting on an unrelated later label-ready here would detach the record
    // from the geometry serial whose completion invoked this callback.
    firstPresentations.set(frameId, record);
    firstGeometryPainted(frameId);
    if (firstPresentations.size !== ownedPackets.length) return;
    layer.style.opacity = "";
    layer.dataset.vfRenderState = "visible";
    layer.dispatchEvent?.(new Event("vf-inline-result-visible"));
    const output = ownedPackets.map(packet => ({
      frameId:packet.metadata.scene.frame,...firstPresentations.get(packet.metadata.scene.frame),
    }));
    lastFrameCompletion = Object.freeze({phase:'initial-presentation',
      status:output.every(record=>record.composedCompletion?.status === 'GPU_COMPLETED') ? 'GPU_COMPLETED' : 'COMPLETION_UNMEASURED',
      // Source execution/compile happened before mount; this is setup/output,
      // never a steady authoritative-update frame measurement.
      completeFrameMs:null,presentationMs:performance.now()-presentationInputAt,frames:output,display:'UNMEASURED'});
    resolvePresented(output);
    if (animated) presentFrame = requestAnimationFrame(animate);
  };
  let presentFrame = 0;
  const animationStateEvent = () => {
    if (typeof globalThis.CustomEvent === "function") {
      return new globalThis.CustomEvent("vf-view-animation-state", {
        bubbles: true, detail: { animated, playing: animationPlaying },
      });
    }
    const event = new Event("vf-view-animation-state", { bubbles: true });
    Object.defineProperty(event, "detail", {
      value: { animated, playing: animationPlaying }, enumerable: true,
    });
    return event;
  };
  const publishAnimationState = () => frames.forEach((frame) =>
    frame?.root?.dispatchEvent?.(animationStateEvent()));
  const scrubEnd = temporalLayers.reduce((end, layer) => {
    const times = layer.playback_limits ?? layer.coordinates;
    return times?.length > 1 ? Math.max(end, (layer.start_delay ?? 0) + times.at(-1) - times[0]) : end;
  }, 0);
  // Mirror the displayed clock only when every layer shares a phase.
  const mirrorClock = scrubEnd > 0 && temporalLayers.every(layer => {
    const times = layer.playback_limits ?? layer.coordinates;
    return layer.mode === "mirror" && !layer.start_delay && times.at(-1) - times[0] === scrubEnd;
  });
  const repeatClock = scrubEnd > 0 && temporalLayers.every(layer => {
    const times = layer.playback_limits ?? layer.coordinates;
    return layer.mode === "repeat" && !layer.start_delay && times.at(-1)-times[0]===scrubEnd;
  });
  const displayTime = elapsed => repeatClock ? elapsed % scrubEnd : mirrorClock
    ? scrubEnd - Math.abs(elapsed % (2 * scrubEnd) - scrubEnd) : elapsed;
  let queuedSeek;
  const queuedSteps = [];
  let heldStep = 0;
  let stepTimes;
  const animationCommand = (event) => {
    const command = String(event?.detail?.command ?? "");
    if (command === "play-pause" || command === "animation-reset") {
      queuedSeek = undefined;
      queuedSteps.length = 0;
      heldStep = 0;
      animationPlaying = command === "play-pause" && !animationPlaying;
      animationLast = null;
      if (!animationPlaying) {
        ++animationRevision;
        if (ownedPackets !== presentedPackets) {
          const submittedIsVisible = ownedPackets.every(({metadata: {scene}}) =>
            VfDisplay.getGeomFramePresentedView(scene.frame)?.snapshot?.sampleGeneration === scene.sample_accepted_generation);
          if (submittedIsVisible) {
            presentedPackets = ownedPackets;
            lastPresentedElapsed = submittedElapsed;
          } else {
            ownedPackets = presentedPackets;
            for (const packet of presentedPackets) VfDisplay.renderRetainedSceneArena(packet);
          }
        }
        // A stateful sampler may already have advanced beyond the displayed
        // frame. Keep its clock on resume to avoid replaying from time zero.
        animationElapsed = lastSampledElapsed = hasWorld && !resident
          ? lastSampledElapsed ?? lastPresentedElapsed : lastPresentedElapsed;
      }
    } else return;
    if (command === "animation-reset") {
      animationElapsed = resetHeld = 0;
      animationLast = null;
      lastSampledElapsed = 0;
      // serialize after any in-flight sample; an older completion cannot
      // overwrite the reset or resurrect a disposed source.
      const reset = ++animationRevision;
      animationPending = animationPending.then(() => sampleAndPresent(0,reset)).catch(error => renderError({detail:{error}}));
    }
    publishAnimationState();
  };
  const seek = elapsed => {
    if (!Number.isFinite(elapsed) || !scrubEnd) return;
    if (animationPlaying) animationCommand({detail:{command:"play-pause"}});
    queuedSteps.length = 0;
    heldStep = 0;
    resetHeld = 0;
    queuedSeek = Math.max(0, Math.min(scrubEnd, elapsed));
  };
  const playbackRateChanged = (event) => {
    const next = Number(event?.detail?.rate);
    if (Number.isFinite(next) && next >= -4 && next <= 4) playbackRate = next;
  };
  const toolbarCleanup=[];
  const gridFrames = new Map();
  ownedPackets.forEach(({metadata:{scene}}, index) => {
    if (scene.grid_cell !== true || !frames[index]?.body) return;
    if (!gridFrames.has(scene.parent_window)) gridFrames.set(scene.parent_window, []);
    gridFrames.get(scene.parent_window).push(frames[index]);
  });
  frames.forEach((frame,index)=>{
    const root=frame?.root,body=frame?.body,packet=ownedPackets[index],scene=packet.metadata.scene;
    if (!root || !body) return;
    root.addEventListener("vf-view-command",animationCommand);
    root.addEventListener("vf-view-playback-rate",playbackRateChanged);
    toolbarCleanup.push(()=>{root.removeEventListener("vf-view-command",animationCommand);root.removeEventListener("vf-view-playback-rate",playbackRateChanged);});
    const grid = scene.grid_cell === true ? gridFrames.get(scene.parent_window) : null;
    const timed = scene.world_time != null || orbitOnly || retainedSceneTemporalLayers(scene).length > 0 ||
      (grid && grid.some(member => retainedSceneTemporalLayers(
        ownedPackets[frames.indexOf(member)].metadata.scene).length > 0));
    if (timed || animated) {
      let lastSpace = -Infinity;
      const run = command => animationCommand({detail:{command}});
      const direction = key => key === "ArrowLeft" ? -1 : key === "ArrowRight" ? 1 : 0;
      const keyDown = event => {
        if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey ||
            event.metaKey || event.shiftKey || !event.target.matches?.("canvas.vf-geom-canvas:focus") ||
            event.target.closest(".vf-frame") !== root) return;
        const step = direction(event.key);
        if (event.code === "Space" || event.key === " ") {
          event.preventDefault();
          event.stopPropagation();
          if (event.repeat) return;
          const reset = event.timeStamp - lastSpace <= 300;
          lastSpace = reset ? -Infinity : event.timeStamp;
          run(reset ? "animation-reset" : "play-pause");
        } else if (step && hasTemporalLayers) {
          event.preventDefault();
          event.stopPropagation();
          lastSpace = -Infinity;
          if (animationPlaying) run("play-pause");
          if (event.repeat) heldStep = step;
          else queuedSteps.push(step);
        }
      };
      const keyUp = event => { if (direction(event.key) === heldStep) heldStep = 0; };
      const clearKeys = () => { heldStep = 0; lastSpace = -Infinity; };
      root.addEventListener("keydown",keyDown,true);
      root.addEventListener("keyup",keyUp);
      root.addEventListener("focusout",clearKeys);
      document.defaultView.addEventListener("blur",clearKeys);
      toolbarCleanup.push(()=>{
        root.removeEventListener("keydown",keyDown,true);
        root.removeEventListener("keyup",keyUp);
        root.removeEventListener("focusout",clearKeys);
        document.defaultView.removeEventListener("blur",clearKeys);
      });
    }
    if (scene.toolbar === false) return;
    if (grid && grid[0] !== frame) return;
    // Keep window toolbars inside their chrome and grid toolbars over the grid.
    let host = root;
    if (grid) {
      host = document.createElement("div");
      Object.assign(host.style, {position:"absolute",inset:"0",zIndex:"1100",pointerEvents:"none"});
      layer.append(host);
      toolbarCleanup.push(() => host.remove());
    }
    if (scene.container_kind === "window") {
      host = document.createElement("div");
      Object.assign(host.style, {flex:"1 1 0%", minHeight:"0"});
      body.before(host);
      host.append(body);
    }
    toolbarCleanup.push(mountCurrentPlotToolbar(frame,scene,{document,VfDisplay,host,grid,
      animation:{timed,seek, get duration(){return scrubEnd;},
        get elapsed(){return queuedSeek ?? displayTime(animationPlaying ? lastPresentedElapsed : animationElapsed);},reset(){animationCommand({detail:{command:"animation-reset"}});},
        get playing(){return animationPlaying;},get rate(){return playbackRate;},toggle(){body.dispatchEvent(new CustomEvent('vf-view-command',{bubbles:true,detail:{command:'play-pause'}}));},
        setRate(rate){root.dispatchEvent(new CustomEvent('vf-view-playback-rate',{bubbles:true,detail:{rate}}));}},
    }));
  });
  publishAnimationState();
  let animationRevision=0, animationPending=Promise.resolve();
  // A single World owner may advance in the worker while its previous
  // frame finishes drawing. Never queue more than one sample ahead.
  let worldJobs=0;
  const streamWorld=singleScene?.world_time!=null && !resident && !denseTemplate &&
    !orbitOnly && !field && !curve && !point && !surface && typeof sampleTemporal==="function";
  const sampleAndPresent = async (elapsed,revision,previous) => {
    if (disposed || revision !== animationRevision) return;
    if (curve || surface || field || point) {
      const sample = temporalSample(fieldMesh._layer_time, elapsed);
      const times=fieldMesh._layer_time.coordinates;
      const t=times[sample.lower]+sample.alpha*(times[sample.upper]-times[sample.lower]);
      if (curve) curve.time=t;
      if (surface) surface.value=t;
      VfDisplay.drawRelationSample(singleScene.frame, sample.lower + sample.alpha, t, !!surface, point?.(t));
      lastPresentedElapsed = elapsed;
      publishAnimationState();
      return;
    }
    if (!orbitOnly && historicalPlayback === true && typeof sampleTemporal !== 'function') {
      for (const packet of ownedPackets) updateRetainedSceneTime(packet,elapsed);
      for (const packet of ownedPackets) VfDisplay.renderRetainedSceneArena(packet);
      lastPresentedElapsed = elapsed;
      publishAnimationState();
      return;
    }
    // A slow frame must not discard a seek or postpone new input by a
    // whole refresh interval. Reuse the renderer's existing queue fence.
    const pending = resident && VfDisplay.pendingTracerFrame?.(singleScene.frame);
    // GPU commands are ordered. Once the previous draw is submitted we
    // can start the next autonomous solve while its image is published.
    const queued=pending && animationPlaying && !resident.movable && !resident.readEmitter &&
      VfDisplay.queueTracerStep?.(singleScene.frame,resident,elapsed);
    if (pending) {
      await pending;
      if (disposed || revision !== animationRevision) return;
    }
    if (resident && VfDisplay.advanceTracerFrame?.(singleScene.frame,resident,elapsed,createResidentTracers,queued)) {
      submittedElapsed = lastPresentedElapsed = elapsed;
      publishAnimationState();
      return;
    }
    if (devicePlan?.kind === 'vkf-spheres-f32-v1' || devicePlan?.kind === 'vkf-orbits-f32-v1')
      throw new Error('Particle World requires a compatible WebGPU marker embedding');
    const inputAt = performance.now();
    const localSample = denseTemplate && sampleSourceGeneration;
    const result = localSample
      ? {generation:sampleSourceGeneration, packets:sampleDenseGeometry(elapsed,denseTemplate.scene.meshes)}
      : orbitOnly ? {generation:'view-orbit',packets} : await sampleTemporal(elapsed);
    if (disposed || revision !== animationRevision) return;
    if (previous) {
      await previous;
      if (disposed || revision !== animationRevision) return;
    }
    if (typeof result?.generation !== 'string' || !result.generation)
      throw new TypeError("compiled temporal output has no source generation");
    sampleSourceGeneration ??= result.generation;
    if (result.generation !== sampleSourceGeneration)
      throw new TypeError("compiled temporal output belongs to a different source generation");
    const sampleGeneration = `${result.generation}:${++sampleSequence}`;
    if (!Array.isArray(result?.packets) || result.packets.length !== sourceFrameIds.size ||
        !result.packets.every(retainedPacket) ||
        new Set(result.packets.map(packet => packet.metadata.scene.frame)).size !== sourceFrameIds.size ||
        result.packets.some(packet => !sourceFrameIds.has(packet.metadata.scene.frame)))
      throw new TypeError("compiled temporal output changed its owned Frame inventory");
    const next = result.packets.filter(packet => !layoutOnly.has(packet.metadata.scene.frame)).map(packet => {
      if (!frameIds.has(packet.metadata.scene.frame)) throw new TypeError("compiled temporal output references a foreign Frame");
      const metadata = localSample ? denseTemplate : scopeFrameReferences(packet.metadata,frameIds);
      const scene = localSample ? {...metadata.scene,meshes:packet.metadata.scene.meshes} : metadata.scene;
      return {...packet,metadata:{...metadata,
        scene:{...scene,...plotLayers,native_plot_text:true,
          playback_elapsed:displayTime(elapsed), sample_accepted_generation:sampleGeneration}}};
    });
    if (new Set(next.map(packet=>packet.metadata.scene.frame)).size !== ownedPackets.length)
      throw new TypeError("compiled temporal output duplicated a Frame");
    // t_mode discard: a Layer is not drawn outside its time range.
    for (const packet of next) for (const mesh of retainedTimedMeshes(packet.metadata.scene)) {
      const descriptor = mesh._layer_time;
      if (descriptor?.mode !== "discard") continue;
      const sample = temporalSample(descriptor, Math.max(0, elapsed - (descriptor.start_delay ?? 0)));
      setTimedMeshHidden(mesh, Boolean(sample?.hidden));
    }
    if (orbitLight) {
      const phase = elapsed * Math.PI / 6;
      const rotate = (position, center, angle, scale = 1) => {
        const x = (position[0] - center[0]) * scale;
        const y = (position[1] - center[1]) * scale;
        return [center[0] + x * Math.cos(angle) - y * Math.sin(angle),
          center[1] + x * Math.sin(angle) + y * Math.cos(angle),
          center[2] + (position[2] - center[2]) * scale];
      };
      for (const packet of next) {
        const scene = packet.metadata.scene;
        const camera = scene.camera;
        const light = scene.lights?.find(entry => entry.id === orbitLight);
        if (!Array.isArray(camera?.pos) || !Array.isArray(camera?.target) ||
            !Array.isArray(light?.pos ?? light?.position)) continue;
        const position = rotate(camera.pos, camera.target, phase, 0.82);
        const lightPosition = rotate(light.pos ?? light.position, camera.target, -phase * 1.4);
        scene.camera = {...camera, pos:position, position};
        scene.lights = scene.lights.map(entry => entry === light
          ? {...entry, pos:lightPosition, position:lightPosition} : entry);
      }
    }
    for (const packet of next) applyTemporalPlotRanges(packet.metadata.scene);
    ownedPackets = next;
    submittedElapsed = elapsed;
    const output = await Promise.all(next.map(packet => new Promise((resolve,reject) => {
      VfDisplay.renderRetainedSceneArena(packet, {
        signal:presentationAbort.signal,
        allowStaticViewChange: true,
        synchronizeViewTransition: true,
        shouldPresent:()=>!disposed && revision === animationRevision,
        afterPresented:record=>resolve({frameId:packet.metadata.scene.frame,...record}),
        onPresentationError(error) {
          if (revision !== animationRevision) resolve(null);
          else reject(error);
        },
      });
    })));
    if (disposed || revision !== animationRevision) return;
    if (output.some(record=>record.snapshot?.sampleGeneration !== sampleGeneration))
      throw new TypeError("compiled temporal presentation completed a different sample generation");
    presentedPackets = next;
    result.afterPresented?.();
    lastPresentedElapsed = elapsed;
    const wallMs = performance.now()-inputAt;
    const completeGPU = output.every(record=>record.composedCompletion?.status === 'GPU_COMPLETED');
    lastFrameCompletion = Object.freeze({phase:orbitOnly ? 'view-orbit' : 'compiled-source-sample',generation:result.generation,
      sampleGeneration,elapsed,inputAt,status:completeGPU ? 'GPU_COMPLETED' : 'COMPLETION_UNMEASURED',
      completeFrameMs:completeGPU ? wallMs : null,wallThroughAvailableEndpointsMs:wallMs,frames:output,display:'UNMEASURED'});
    publishAnimationState();
  };
  const animate = async (timestamp) => {
    if (disposed) return;
    if (animationLast == null) animationLast = timestamp;
    if (animationPlaying) {
      // Avoid accumulating simulation debt when a field solve exceeds a refresh.
      // Sphere contacts step at 60 Hz. A missed refresh may catch up by
      // one extra step. Longer stalls must not trigger unbounded catch-up.
      const maxFrameDt=resident?.max_frame_dt ?? (resident && tracer.sphere_plan ? 2/60 : Infinity);
      const deltaSeconds=Math.min(maxFrameDt,Math.max(0,timestamp-animationLast)/1000);
      // Resuming a suspended tab is not a seek. Bound unsampled World time
      // even when both worker slots stay busy for several frames.
      let next = animationElapsed + deltaSeconds * playbackRate;
      if (hasWorld && !resident && playbackRate > 0) {
        next = Math.min(next, (lastSampledElapsed ?? 0) + 0.25);
      }
      // The clock stays inside the source time range; each t_mode decides what either end does.
      if (resetAt && playbackRate) {
        if (resetHeld !== Math.sign(playbackRate)) {
          resetHeld = next >= resetAt ? 1 : next < 0 ? -1 : 0;
          animationElapsed = resetHeld > 0 ? 0 : resetHeld < 0 ? resetAt * (1 - 2 ** -40) : next;
        }
      } else animationElapsed = Math.min(stopAt, next < 0 && loopPeriod ? next % loopPeriod + loopPeriod : Math.max(0, next));
    }
    animationLast = timestamp;
    try {
      const revisionBeforeStep = animationRevision;
      if (queuedSeek !== undefined || queuedSteps.length || heldStep) await animationPending;
      if (disposed) return;
      const step = revisionBeforeStep === animationRevision ? queuedSteps.shift() ?? heldStep : 0;
      const seekTo = revisionBeforeStep === animationRevision ? queuedSeek : undefined;
      if (seekTo !== undefined) {
        animationElapsed = seekTo;
        queuedSeek = undefined;
      } else if (step && !animationPlaying) {
        stepTimes ??= animationStepTimes(temporalLayers);
        const epsilon = 8 * Number.EPSILON * Math.max(Math.abs(lastPresentedElapsed), Number.MIN_VALUE);
        const next = step > 0
          ? stepTimes.find(time => time > lastPresentedElapsed + epsilon)
          : stepTimes.findLast(time => time < lastPresentedElapsed - epsilon);
        if (next !== undefined) animationElapsed = next;
      }
      const elapsed = animationElapsed;
      if ((animationPlaying || step || seekTo !== undefined) && elapsed !== lastSampledElapsed) {
        const revision = animationRevision;
        if (streamWorld && animationPlaying && seekTo===undefined && !step) {
          if (worldJobs<2) {
            lastSampledElapsed=elapsed;
            worldJobs++;
            animationPending=sampleAndPresent(elapsed,revision,animationPending)
              .catch(error=>renderError({detail:{error}})).finally(()=>{worldJobs--});
          }
        } else {
          lastSampledElapsed = elapsed;
          animationPending=animationPending.then(() => sampleAndPresent(elapsed,revision));
          await animationPending;
        }
      }
      if (!disposed) presentFrame = requestAnimationFrame(animate);
    } catch(error) {renderError({detail:{error}});}
  };
  presentFrame = requestAnimationFrame(async () => {
    presentFrame = 0;
    if (disposed) return;
    layer.dataset.vfRenderState = "presenting";
    try {
      if (resident?.kind === 'vkf-orbits-f32-v1') {
        const gpu=await globalThis.VfGeomWgpuUtil.getSharedWgpu();
        if (disposed) return;
        if (!gpu) throw new Error('Particle World requires WebGPU');
        checkParticleStorage(gpu.device,resident.count);
        gpu.device.addEventListener('uncapturederror',event=>{
          if (event.error instanceof GPUOutOfMemoryError)
            renderError({detail:{message:'Not enough GPU memory for this particle World.'}});
        },{signal:presentationAbort.signal});
      }
      if (!animated && !globalThis.VfOpticalSurfaces && ownedPackets.some(({metadata:{scene}}) =>
          scene.axis_visible === false && scene.meshes?.some(m => m.draggable && m.reflectivity > 0) &&
          scene.meshes.some(m => m.texture?.kind === "checker"))) {
        const optics = await import("./vf-ui/geom/vf-optical-surfaces.mjs?sha256=9429263aa9432bbdb9ec402619aab8eec4c4c595b3e9752f0f05d0b067c32732");
        await optics.prepare();
        if (disposed) return;
        globalThis.VfOpticalSurfaces = optics;
      }
      for (const packet of ownedPackets) {
        if (disposed) break;
        if (packet.metadata.scene.meshes?.some(mesh=>mesh.texture?.kind === "latex")) {
          await VfDisplay.prepareSurfaceText(packet.metadata.scene,presentationAbort.signal);
          if (disposed) break;
        }
        if (animated) packet.metadata.scene.playback_elapsed = 0;
        VfDisplay.renderRetainedSceneArena(packet, {
          signal: presentationAbort.signal,
          // Await the first rendered camera of this scene, including live gestures.
          allowStaticViewChange: true,
          tracersPlaying: resident ? () => animationPlaying && !disposed && playbackRate !== 0 : undefined,
          samplesDuringViewTransition: sampleDenseGeometry || orbitOnly || (animated && typeof sampleTemporal === "function" && !resident && !point && !field && !curve && !surface)
            ? ()=>animationPlaying && ((playbackRate > 0 && animationElapsed < stopAt) || (playbackRate < 0 && (loopPeriod > 0 || animationElapsed > 0)))
            : undefined,
          afterGeometryPainted: previewGeometry
            ? () => firstGeometryPainted(packet.metadata.scene.frame) : undefined,
          afterPresented: record => firstPresented(packet.metadata.scene.frame, record),
          onPresentationError: error => renderError({detail:{error}}),
        });
      }
    } catch (error) { renderError({detail:{error}}); }
  });
  function dispose(reason) {
    if (disposed) return;
    disposed = true;
    layer.removeEventListener("vf-inline-render-error",renderError);
    presentationAbort.abort(reason);
    resolvePresented(null);
    if (presentFrame) cancelAnimationFrame(presentFrame);
    for (const cleanup of toolbarCleanup) cleanup();
    for (const [index, frame] of frames.entries()) {
      VfDisplay.disposeGeomFrame?.(ownedPackets[index].metadata.scene.frame);
      frame?.root?.remove?.();
    }
    viewport.remove?.();
    if (typeof disposeTemporal === 'function') {
      dispose.closed=Promise.resolve().then(disposeTemporal);
      // The runner also owns this queued release and serializes the next Run.
      // Preserve an observable failed cleanup without an unhandled rejection.
      dispose.closed.catch(error=>container.dispatchEvent?.(new CustomEvent('vf-example-render-error',{bubbles:true,detail:{message:error.message,error}})));
    }
  }
  // Scoped actual Frame identities and a real renderer completion endpoint.
  // Null means disposed before first presentation; never a successful draw.
  dispose.presented = presented;
  Object.defineProperty(dispose,'frameCompletion',{get:()=>disposed ? null : lastFrameCompletion});
  dispose.closed = Promise.resolve();
  dispose.frameIds = Object.freeze(ownedPackets.map(packet => packet.metadata.scene.frame));
  dispose.element = frames.length === 1 ? frames[0]?.root ?? viewport : viewport;
  return dispose;
}

// Directly interpolate compiler-supplied coordinates for unlit geometry
// whose topology and other vertex channels stay fixed throughout playback.
function denseTemporalGeometrySampler(packets) {
  if (packets.length !== 1) return null;
  const [packet] = packets;
  const {scene} = packet.metadata;
  const meshes = scene.meshes ?? [];
  if (scene.views?.length || !meshes.length) return null;
  const [first] = meshes;
  const fixedXY = mesh => ["x", "y"].every(axis => ["min", "max"].every(bound =>
    mesh.axis_ticks?.[axis + "_" + bound + "_explicit"] === true));
  const curve = meshes.length === 1 && first.mode3d === false &&
    first.topology === "line-list" && first.curve_path === "open-continuous" && fixedXY(first);
  // A single cloud has the same coordinate contract as multiple clouds.
  // Auto-ranging 2D plots still need freshly computed bounds on each sample.
  const points = !scene.lights?.length && meshes.every(mesh =>
    mesh.type === "field_mesh" && mesh.topology === "point-list" &&
    (mesh.mode3d === true || (mesh.mode3d === false && fixedXY(mesh))) &&
    !mesh.instances && !mesh.physics && !mesh.material && mesh.casts_shadow !== true);
  if (!curve && !points) return null;

  const samplers = meshes.map(mesh => temporalCoordinateWriter(mesh, packet.arena.byteLength));
  if (samplers.some(write => !write)) return null;
  const refs = meshes.map(mesh => mesh.vertices).sort((a,b) => a.byte_offset - b.byte_offset);
  if (refs.some((ref,index) => index > 0 &&
      refs[index-1].byte_offset + refs[index-1].length * 4 > ref.byte_offset)) return null;
  return (elapsed,scopedMeshes) => {
    const arena = packet.arena.slice();
    const meshes = scopedMeshes.map((mesh,i) => {
      const current = {...mesh, ...(mesh.axis_ticks ? {axis_ticks:{...mesh.axis_ticks}} : {})};
      samplers[i](arena, elapsed, current);
      return current;
    });
    // Validate the source Frame before applying the mounted Frame id.
    return [{...packet, arena, metadata:{...packet.metadata,scene:{...scene,meshes}}}];
  };
}

function temporalCoordinateWriter(mesh, arenaBytes) {
  if (mesh.no_lighting !== true) return null;
  const dep = mesh._dependency_contract;
  const descriptor = mesh._layer_time;
  const ref = mesh.vertices;
  const count = dep?.vertex_domain_shape?.[0];
  const stride = 10;
  if (dep?.producer !== "coordinate-tensor-v1" || dep.version !== 1 ||
      dep.vertex_domain_shape?.length !== 1 || dep.vertex_stride_components !== stride ||
      !Number.isSafeInteger(count) || count <= 0 ||
      !ref || ref.length !== count * stride || !Number.isSafeInteger(ref.byte_offset) ||
      ref.byte_offset < 0 || ref.byte_offset % 4 !== 0 ||
      ref.byte_offset + ref.length * 4 > arenaBytes ||
      !descriptor || !["mirror", "repeat", "clamp", "extend", "discard"].includes(descriptor.mode) || !Array.isArray(descriptor.channels) || !descriptor.channels.length ||
      !temporalSample(descriptor, 0)) return null;

  const channels = [];
  let scalar;
  for (const {name, value, sample_shape} of descriptor.channels) {
    if (!Array.isArray(value) || value.length !== descriptor.coordinates.length ||
        !value.every(row => Array.isArray(row) && row.length === count && row.every(Number.isFinite))) return null;
    if (name === "c_value") {
      const color = mesh.scalar_color;
      const axis = globalThis.VfAxis2DTicks;
      if (!axis || scalar || sample_shape?.length !== 1 || sample_shape[0] !== count ||
          !color?.limits || !color.stops?.length || color.scale !== "linear") return null;
      const domain = axis.createAxisDomain(color.limits,axis.namedAxisScale(color.scale));
      scalar = {value,rgba:v=>axis.sampleAxisColor(color.stops,domain.toUnit(v,color.mode))};
      continue;
    }
    const component = ["x", "y", "z"].indexOf(name);
    const binding = dep.coordinates?.[name];
    if (component < 0 || binding?.vertex_component !== component ||
        binding.shape?.length !== 1 || binding.shape[0] !== count ||
        binding.sample_strides_components?.[0] !== 1 ||
        binding.axes?.[0] !== dep.vertex_domain_axes?.[0]) return null;
    channels.push({component, value});
  }
  return (arena, elapsed, current) => {
    const time = Math.max(0, elapsed - (descriptor.start_delay ?? 0));
    const {lower, upper, alpha} = temporalSample(descriptor, time);
    const vertices = new Float32Array(arena.buffer, arena.byteOffset + ref.byte_offset, ref.length);
    if (scalar) {
      // Interpolate data before mapping it. Keep the samples for color-axis gestures.
      const first=scalar.value[lower], last=scalar.value[upper];
      const samples=first.map((v,i)=>v+(last[i]-v)*alpha);
      current.scalar_color={...mesh.scalar_color,samples};
      for (let i=0;i<count;i++) vertices.set(scalar.rgba(samples[i]),i*stride+6);
    }
    for (const {component, value} of channels) {
      const first = value[lower], last = value[upper];
      for (let vertex = 0; vertex < count; vertex++) {
        vertices[vertex * stride + component] = first[vertex] + (last[vertex] - first[vertex]) * alpha;
      }
    }
  };
}

// Reverse playback wraps around a period shared by every looping Layer.
function temporalLoopPeriod(packets) {
  const periods = packets.flatMap(({metadata: {scene}}) =>
    [scene.meshes, ...(scene.views ?? []).map(view => view.meshes)].flatMap(meshes => meshes ?? []))
    .flatMap(mesh => mesh._layer_time ? [mesh._layer_time] : [])
    .map(({mode, coordinates: times, start_delay}) => {
      const span = Array.isArray(times) && times.length >= 2 ? times.at(-1) - times[0] : 0;
      return !(start_delay > 0) && span > 0 ? span * ({repeat: 1, mirror: 2}[mode] ?? 0) : 0;
    });
  const longest = Math.max(0, ...periods);
  if (!(longest > 0) || periods.some(period => !(period > 0))) return 0;
  for (let period = longest; period <= longest * 64; period += longest) {
    if (periods.every(part => Math.abs(period / part - Math.round(period / part)) < 1e-9)) return period;
  }
  return 0;
}

// Clock time at which every Layer of a scene with one holding t_mode has reached its end.
function temporalTerminal(packets, held) {
  const ends = packets.flatMap(({metadata: {scene}}) =>
    [scene.meshes, ...(scene.views ?? []).map(view => view.meshes)].flatMap(meshes => meshes ?? []))
    .flatMap(mesh => mesh._layer_time ? [mesh._layer_time] : [])
    .map(({mode, coordinates: times, start_delay}) =>
      mode === held && Array.isArray(times) && times.length >= 2 && times.at(-1) > times[0]
        ? (start_delay ?? 0) + times.at(-1) - times[0] : Infinity);
  return ends.length ? Math.max(...ends) : Infinity;
}

// Hidden Layers keep their geometry but draw no primitives. 3D scenes honour
// the visibility flag; the 2D path draws from an empty index range instead.
function setTimedMeshHidden(mesh, hidden) {
  if (hidden) {
    mesh.visible = false;
    if (mesh.mode3d !== true && mesh.indices && !mesh._discarded_indices) {
      mesh._discarded_indices = mesh.indices;
      mesh.indices = {...mesh.indices, length: 0};
    }
  } else {
    if (mesh.visible === false) delete mesh.visible;
    if (mesh._discarded_indices) {
      mesh.indices = mesh._discarded_indices;
      delete mesh._discarded_indices;
    }
  }
}

function animationStepTimes(layers) {
  const times = new Set([0]);
  for (const {coordinates, playback_limits: limits, playback_scale: scale, start_delay: delay = 0} of layers) {
    if (!Array.isArray(coordinates) || coordinates.length < 2) continue;
    const [start, end] = limits ?? [coordinates[0], coordinates.at(-1)];
    if (!(end > start)) continue;
    const axis = globalThis.VfAxis2DTicks;
    const domain = limits && scale && scale !== "linear" ? axis.createAxisDomain(limits,
      scale.kind === "numeric-axis-scale-v1" ? {fwd:axis.compileAxisScaleExpression(scale.expression)}
        : axis.namedAxisScale(scale)) : null;
    for (const time of [start, ...coordinates, end]) {
      if (time >= start && time <= end) times.add(delay + (domain
        ? domain.toUnit(time) * (end - start) : time - start));
    }
  }
  return [...times].sort((a,b) => a - b);
}

function retainedSceneTemporalLayers(scene) { return retainedTimedMeshes(scene).map(mesh => mesh._layer_time); }

function retainedTimedMeshes(scene) {
  return [scene?.meshes, ...(scene?.views ?? []).map(view => view.meshes)]
    .flatMap(meshes => meshes ?? []).filter(mesh => mesh?._layer_time);
}

// Historical saved engine packets retain their pre-existing playback adapter.
// Current Run output always supplies the compiled source sampler above.
function temporalSample(descriptor, elapsed) {
  const coordinates = descriptor?.coordinates;
  if (!Array.isArray(coordinates) || coordinates.length < 2) return null;
  const start = Number(coordinates[0]);
  const end = Number(coordinates.at(-1));
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
  let time = start + elapsed;
  const duration = end - start;
  if (descriptor.mode === "repeat") time = start + (((time - start) % duration + duration) % duration);
  else if (descriptor.mode === "mirror") {
    const phase = (((time - start) % (duration * 2) + duration * 2) % (duration * 2)) / duration;
    time = phase <= 1 ? start + phase * duration : end - (phase - 1) * duration;
  }
  const hidden = descriptor.mode === "discard" && (time < start || time > end);
  if (descriptor.mode !== "repeat" && descriptor.mode !== "mirror") time = Math.max(start, Math.min(time, end));
  let upper = coordinates.findIndex((coordinate) => Number(coordinate) >= time);
  if (upper <= 0) upper = 1;
  const lower = upper - 1;
  const span = Number(coordinates[upper]) - Number(coordinates[lower]);
  return { lower, upper, alpha: span > 0 ? (time - Number(coordinates[lower])) / span : 0, hidden };
}

export function updateRetainedSceneTime(packet, elapsedSeconds) {
  let changed = false;
  for (const mesh of packet?.metadata?.scene?.meshes ?? []) {
    const descriptor = mesh?._layer_time;
    const sample = temporalSample(descriptor, elapsedSeconds);
    if (!sample || !mesh.vertices || !(packet.arena instanceof Uint8Array)) continue;
    if (Boolean(sample.hidden) !== (mesh.visible === false)) {
      setTimedMeshHidden(mesh, Boolean(sample.hidden));
      changed = true;
    }
    const view = new DataView(packet.arena.buffer,
      packet.arena.byteOffset + mesh.vertices.byte_offset,
      mesh.vertices.length * Float32Array.BYTES_PER_ELEMENT);
    for (const channel of descriptor.channels ?? []) {
      const lower = channel.value?.[sample.lower];
      const upper = channel.value?.[sample.upper];
      if (lower == null || upper == null) continue;
      const values = Array.isArray(lower) ? lower.map((value, index) =>
        Number(value) + (Number(upper[index]) - Number(value)) * sample.alpha) :
        [Number(lower) + (Number(upper) - Number(lower)) * sample.alpha];
      const offset = channel.name === "p" ? 0 : channel.name === "c" ? 6 : -1;
      if (offset >= 0) values.forEach((value, index) =>
        view.setFloat32((offset + index) * 4, value, true));
      if (channel.name === "s") mesh.vertex_size = values[0];
      changed = true;
    }
  }
  return changed;
}

export async function createDiscSampler(packet,mesh,signal){
  const plan=mesh.disc_plan;
  const count=plan.state.length/8, v=mesh.vertices;
  if(!navigator.gpu || v.length!==count*10 || !plan.wgsl)return;
  if(!Number.isInteger(plan.hz)||plan.hz<1||plan.hz>960)throw Error('Invalid disk timestep');
  const [x,y,X,Y]=plan.bounds;
  const cells=(Math.floor((X-x)/(2*plan.radius))+2)*(Math.floor((Y-y)/(2*plan.radius))+2);
  if(!Number.isSafeInteger(cells)||cells>1e6)return;
  const adapter=await navigator.gpu.requestAdapter();
  if(!adapter||signal.aborted)return;
  const device=await adapter.requestDevice();
  signal.addEventListener('abort',()=>device.destroy(),{once:true});
  const U=GPUBufferUsage;
  const buffer=(size,usage)=>device.createBuffer({size,usage});
  const seed=new Float32Array(plan.state);
  const a=buffer(seed.byteLength,U.STORAGE|U.COPY_SRC|U.COPY_DST);
  const b=buffer(a.size,U.STORAGE);
  const params=buffer(64,U.UNIFORM|U.COPY_DST);
  const heads=buffer(4*(cells+count),U.STORAGE|U.COPY_DST);
  // Keep the next dispatch independent of the previous mapping.
  const readbacks=Array.from({length:2},()=>buffer(a.size,U.MAP_READ|U.COPY_DST));
  let slot=0;
  const module=device.createShaderModule({code:plan.wgsl});
  const pipelines=await Promise.all(['predict','contacts','resolve'].map(async(entryPoint,index)=>{
    const pipeline=await device.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint}});
    const buffers=index?[params,b,a,heads]:[params,a,b,heads];
    const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
      entries:buffers.flatMap((buffer,binding)=>entryPoint==="contacts" && binding===2 ? [] : [{binding,resource:{buffer}}])});
    return {pipeline,group};
  }));
  let tick=-1;
  const hz=plan.hz;
  const {world_control:control}=mesh;
  delete mesh.disc_plan;
  return async(time,generation,values)=>{
    const end=Math.floor(time*hz);
    if(tick<0||end<tick){device.queue.writeBuffer(a,0,seed);tick=0;}
    const [selected=-1,gx=0,gy=0]=values[control.key]??[];
    device.queue.writeBuffer(params,0,new Float32Array([...plan.bounds,...plan.gravity,plan.radius,
      plan.bounce,plan.friction,plan.static,plan.rolling,plan.threshold,gx,gy,selected,1/hz]));
    const encoder=device.createCommandEncoder();
    for(tick=Math.max(tick,end-hz);tick<end;tick++){
      encoder.clearBuffer(heads);
      const pass=encoder.beginComputePass();
      for(const {pipeline,group} of pipelines){
        pass.setPipeline(pipeline);pass.setBindGroup(0,group);
        pass.dispatchWorkgroups(Math.ceil(count/64));
      }
      pass.end();
    }
    const out=readbacks[slot];
    slot=1-slot;
    encoder.copyBufferToBuffer(a,0,out,0,a.size);
    device.queue.submit([encoder.finish()]);
    await out.mapAsync(GPUMapMode.READ);
    const data=new Float32Array(out.getMappedRange());
    const arena=packet.arena.slice();
    const positions=new Float32Array(arena.buffer,arena.byteOffset+v.byte_offset,v.length);
    for(let i=0;i<count;i++){
      positions[10*i]=control.handles[i][0]=data[8*i];
      positions[10*i+1]=control.handles[i][1]=data[8*i+1];
    }
    out.unmap();
    return {generation,packets:[{...packet,arena}]};
  };
}
