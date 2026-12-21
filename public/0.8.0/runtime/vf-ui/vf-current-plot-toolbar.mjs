import {mountPlotToolbar} from './vf-plot-toolbar.mjs?sha256=8b5aece26c37f5e16fcd5e3708580efab0840d1ed724331914324b5ca754f343';
import {createPlotDocking, bindPlotToolbarDrag} from './vf-plot-docking.mjs?sha256=6c45f79379923095fa03fec2cb58de8b509b90c8cc31a3a68209b5e7331181e3';
import {paintCaptureBackground,createSceneMediaCapture,createLayeredCanvasCaptureStream} from './vf-media-capture.mjs?sha256=4708f29f615cc838c48bb9ba82dfa620a9068390c1b26159266141c9bfc73cdc';

// Save a captured frame as a single-page image PDF.
async function capturedFramePdf(canvas) {
  const blob = await new Promise((resolve,reject)=>canvas.toBlob(value=>value ? resolve(value) :
    reject(new Error('The browser could not encode the PDF frame.')), 'image/jpeg', 0.96));
  const image = new Uint8Array(await blob.arrayBuffer());
  const encoder = new TextEncoder();
  const parts = [];
  let size = 0;
  const append = value => {
    const bytes = typeof value === 'string' ? encoder.encode(value) : value;
    parts.push(bytes);
    size += bytes.length;
  };
  const offsets = [0];
  const object = (number, ...content) => {
    offsets.push(size);
    append(number+' 0 obj\n');
    content.forEach(append);
    append('\nendobj\n');
  };
  const {width,height} = canvas;
  const content = 'q '+width+' 0 0 '+height+' 0 0 cm /Frame Do Q\n';
  append('%PDF-1.4\n');
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, '<< /Type /Pages /Count 1 /Kids [3 0 R] >>');
  object(3, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+width+' '+height+'] /Resources << /XObject << /Frame 4 0 R >> >> /Contents 5 0 R >>');
  object(4, '<< /Type /XObject /Subtype /Image /Width '+width+' /Height '+height+
    ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+image.length+' >>\nstream\n', image, '\nendstream');
  object(5, '<< /Length '+content.length+' >>\nstream\n', content, 'endstream');
  const xref=size;
  append('xref\n0 6\n0000000000 65535 f \n');
  for(const offset of offsets.slice(1)) append(String(offset).padStart(10,'0')+' 00000 n \n');
  append('trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

// Uses the renderer's own bounded history and physical canvas capture.
// Callers supply playback only when their runtime can actually control time.
export function mountCurrentPlotToolbar(frame, scene, {
  document=globalThis.document, VfDisplay=globalThis.VfDisplay,
  host=frame?.root, animation={timed:false}, grid=null,
}={}) {
  const root=frame?.root,body=frame?.body;
  if (!root || !body || !host || scene.toolbar === false) return ()=>{};
  const toolbarCleanup=[];
    const targets = grid || [frame];
    const eventRoot = grid ? host.parentElement : root;
    const dispatch = command => targets.forEach(({body}) => body.dispatchEvent(
      new CustomEvent("vf-view-command",{bubbles:true,cancelable:true,detail:{command}})));
    const subscriptions=new Set();
    const historyState=()=>({
      canBack:targets.some(({body}) => body.__vfViewHistory?.canBack?.() === true),
      canForward:targets.some(({body}) => body.__vfViewHistory?.canForward?.() === true),
    });
    // Reuse the existing bounded renderer history, including its restore path.
    // First/last never reset the data domain or create a second history.
    const move=command=>{dispatch(command);return body.__vfViewHistory?.current?.() ?? null;};
    const edge=command=>{let count=0,value=null;while(historyState()[command === 'back' ? 'canBack' : 'canForward']) {
      if (++count>100) throw new Error('PLOT_RENDERER_HISTORY_BOUND');value=move(command);
    }return value;};
    const history={state:historyState,current:()=>body.__vfViewHistory?.current?.() ?? null,
      back:()=>historyState().canBack ? move('back') : null,forward:()=>historyState().canForward ? move('forward') : null,
      first:()=>edge('back'),last:()=>edge('forward'),subscribe(fn){subscriptions.add(fn);return()=>subscriptions.delete(fn);}};
    const historyChanged=()=>{for (const fn of subscriptions) fn(historyState());};
    eventRoot.addEventListener('vf-view-history-state',historyChanged);
    toolbarCleanup.push(()=>eventRoot.removeEventListener('vf-view-history-state',historyChanged));
    const fid=scene.frame;
    async function saveCapture(blob, filename) {
      const event = new CustomEvent('vf-save-capture',{bubbles:true,cancelable:true,detail:blob});
      if (!host.dispatchEvent(event)) return;
      const file = new File([blob], filename, {type:blob.type.split(';')[0]});
      const nav = document.defaultView.navigator;
      if (document.defaultView.matchMedia?.('(hover: none) and (pointer: coarse)').matches &&
          nav.share && nav.canShare?.({files:[file]})) {
        try {
          await nav.share({files:[file]});
          return;
        } catch (error) {
          if (error.name === 'AbortError') return;
          if (error.name !== 'NotAllowedError') throw error;
        }
      }
      const url = URL.createObjectURL(file);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.append(anchor);
      try { anchor.click(); } finally {
        anchor.remove();
        setTimeout(()=>URL.revokeObjectURL(url), 60000);
      }
    }
    let pointer = null;
    const trackPointer = event => {
      pointer = event.pointerType !== 'touch' && !event.target.closest?.('[data-vf-frame-chrome]')
        ? [event.clientX, event.clientY] : null;
    };
    const clearPointer = () => { pointer = null; };
    body.addEventListener('pointermove', trackPointer, true);
    body.addEventListener('pointerleave', clearPointer);
    toolbarCleanup.push(()=>{
      body.removeEventListener('pointermove', trackPointer, true);
      body.removeEventListener('pointerleave', clearPointer);
    });
    function drawCursor(context) {
      if (!pointer) return;
      const rect = body.getBoundingClientRect();
      const x = pointer[0] - rect.left, y = pointer[1] - rect.top;
      if (x < 0 || y < 0 || x >= rect.width || y >= rect.height) return;
      context.save();
      context.scale(context.canvas.width / rect.width, context.canvas.height / rect.height);
      context.translate(x,y);
      context.beginPath();
      context.moveTo(0,0); context.lineTo(0,16); context.lineTo(4,12);
      context.lineTo(7,18); context.lineTo(10,16); context.lineTo(7,10);
      context.lineTo(13,10); context.closePath();
      context.lineWidth = 1.5;
      context.lineJoin = 'round';
      context.fillStyle = '#fff';
      context.strokeStyle = '#151515';
      context.fill();
      context.stroke();
      context.restore();
    }
    const captureCanvas = async options => {
      if (!grid) return VfDisplay.captureGeomFrameCanvasAsync(fid, options);
      const bounds = host.getBoundingClientRect();
      const cells = await Promise.all(targets.map(async ({root}) => ({
        rect: root.getBoundingClientRect(),
        canvas: await VfDisplay.captureGeomFrameCanvasAsync(root.dataset.vfFrameId, options),
      })));
      if (cells.some(({canvas}) => !canvas)) return null;
      const scale = Math.max(...cells.map(({rect,canvas}) => canvas.width / rect.width));
      const output = document.createElement('canvas');
      output.width = Math.round(bounds.width * scale);
      output.height = Math.round(bounds.height * scale);
      const context = output.getContext('2d',{alpha:false});
      paintCaptureBackground(context,host);
      for (const {rect,canvas} of cells) {
        context.drawImage(canvas, (rect.left-bounds.left)*scale, (rect.top-bounds.top)*scale,
          rect.width*scale, rect.height*scale);
      }
      return output;
    };
    const media=createSceneMediaCapture({requestStream:({signal,includeCursor})=>
      createLayeredCanvasCaptureStream({document,signal,backgroundElement:grid ? host : body,
        drawOverlay:includeCursor && !grid ? drawCursor : undefined,
        frameProvider:({signal})=>captureCanvas({signal,presentedOnly:true,includeCoordinates:includeCursor})})});
    const video={supportsCursor:!grid,get recording(){return media.recording;},
      start:settings=>media.startMovie(settings),async stop(){
      const blob=await media.stopMovie();
      if (!blob?.size) throw new Error('The recording contained no video frames.');
      await saveCapture(blob, 'vektor-flow-view.' + (blob.type.includes('mp4') ? 'mp4' : 'webm'));
      return blob;
    }};
    const canvasCapture=()=>targets.every(({root}) =>
      VfDisplay.canCaptureGeomFrame?.(root.dataset.vfFrameId) === true);
    const capture={get formats(){return canvasCapture() ? ['pdf','png'] : [];},
      get video(){return (media.recording || canvasCapture()) && typeof document.defaultView?.MediaRecorder === 'function' ? video : null;},
      async frame(){
        const canvas=await captureCanvas();
        if (!canvas) throw new Error('The plot frame is unavailable for capture.');
        const output=document.createElement('canvas');
        output.width=canvas.width; output.height=canvas.height;
        const context=output.getContext('2d',{alpha:false});
        paintCaptureBackground(context,body);
        context.drawImage(canvas,0,0);
        return {formats:['pdf','png'],async save(format){
          if (format==='pdf') return capturedFramePdf(output);
          if (format!=='png') throw new Error('PLOT_CAPTURE_FORMAT_UNAVAILABLE');
          const blob=await new Promise((resolve,reject)=>output.toBlob(value=>value ? resolve(value) :
            reject(new Error('The browser could not encode the plot as PNG.')), 'image/png'));
          return new Uint8Array(await blob.arrayBuffer());
        }};
      },save({bytes,format}){
        return saveCapture(new Blob([bytes],{type:format==='pdf'?'application/pdf':'image/png'}),'vektor-flow-view.'+format);
      }};
    const originalClass=host.classList.contains('vf-plot-host');
    host.classList.add('vf-plot-host');body.classList.add('vf-plot-frame');
    const phone=document.defaultView?.matchMedia?.('(max-width:480px)');
    const axis = scene.meshes?.find(mesh => mesh.axis_ticks?.enabled !== false && mesh.axis_ticks);
    const fixed = !grid && (axis?.axis_box === true ||
      ['box','open'].includes(axis?.axis_ticks.axis_style?.type ?? scene.axis3d_runtime?.mode));
    host.classList.toggle('vf-plot-fixed-chrome', fixed);
    const bars = [];
    function raiseBar(bar) {
      bars.splice(bars.indexOf(bar), 1);
      bars.push(bar);
      bars.forEach((element, index) => { element.style.zIndex = 47 + index; });
    }
    for (const {root: targetRoot, body: targetBody} of targets) {
      const colorMesh = scene.meshes?.find(mesh => mesh.show_colorbar !== false && mesh.scalar_color);
      const dock = targetBody.__vfExternalColorDock ?? (!fixed && colorMesh
        ? {floating:true, side:colorMesh.colorbar_position ?? 'right'} : null);
      if (!dock?.floating) continue;
      const colorHost = document.createElement('div');
      colorHost.className = 'vf-plot-host vf-plot-colorbar-host';
      colorHost.dataset.toolbarInset = 'true';
      colorHost.dataset.colorbarAlignment = colorMesh?.colorbar_alignment ?? 'center';
      const element = document.createElement('button');
      element.type = 'button';
      element.setAttribute('data-vf-frame-chrome', '1');
      element.addEventListener('pointerdown', event => event.stopPropagation());
      element.className = 'vf-plot-toolbar vf-plot-toolbar--draggable vf-plot-colorbar-grip';
      element.setAttribute('aria-label', 'Move colorbar');
      element.setAttribute('aria-keyshortcuts', 'ArrowUp ArrowDown ArrowLeft ArrowRight Home');
      const redraw = () => VfDisplay.requestGeomFramePresentation?.(targetRoot.dataset.vfFrameId);
      const sync = state => { colorHost.dataset.toolbarDock = state.dock; redraw(); };
      const colorDock = createPlotDocking({position:dock.side, onChange:sync});
      const scale = document.createElement('div');
      scale.className = 'vf-plot-colorbar-scale';
      scale.setAttribute('aria-hidden', 'true');
      colorHost.append(element, scale);
      targetBody.append(colorHost);
      bars.push(colorHost);
      targetBody.__vfFloatingColorbar = {host:colorHost, element, scale};
      sync(colorDock.snapshot());
      const drag = bindPlotToolbarDrag({toolbar:element, frame:colorHost, docking:colorDock,
        onPreview:redraw, onGrab:grabbed => {
          if (grabbed) raiseBar(colorHost);
          redraw();
        }, snapToEdge:true});
      toolbarCleanup.push(() => {
        drag.close();
        colorHost.remove();
        delete targetBody.__vfFloatingColorbar;
      });
    }
    let toolbarHidden=false;
    const docking=createPlotDocking({position:scene.toolbarPosition ?? (typeof scene.toolbar === 'string' ? scene.toolbar : 'top'),
      inset:!fixed && scene.inset !== false,phone:phone?.matches === true,onChange:applyDock});
    function applyDock(state) {
      const inset=(!fixed && toolbarHidden) || state.inset;
      host.dataset.toolbarDock=state.dock;host.dataset.toolbarInset=String(inset);
      // Inset chrome overlays the existing complete plot viewport. Only the
      // explicit non-inset option may consume a layout row/column.
      if (!grid && host !== body) {
        body.style.position=inset ? 'absolute' : 'relative';
        body.style.inset=inset ? '0' : 'auto';
      }
      targets.forEach(({root}) => VfDisplay.requestGeomFramePresentation?.(root.dataset.vfFrameId));
    }
    applyDock(docking.snapshot());
    const toolbar=mountPlotToolbar(host,{history,docking:fixed ? undefined : docking,capture,
      zoom:factor=>dispatch(factor<1 ? 'zoom-in' : 'zoom-out'),
      onDockGrab:grabbed=>{if(grabbed)raiseBar(toolbar.element);},
      onDockPreview:edge=>{if(edge)host.dataset.dockPreview=edge;else delete host.dataset.dockPreview;},
      onError:error=>{root.dispatchEvent(new CustomEvent('vf-plot-toolbar-error',{bubbles:true,detail:{message:error.message}}));}
    });
    bars.push(toolbar.element);
    if (grid) toolbar.element.style.pointerEvents = "auto";
    let playbackToolbar, playbackDock;
    if (animation.timed === true) {
      const playbackHost = document.createElement('div');
      playbackHost.className = 'vf-plot-host vf-plot-playback-host';
      playbackHost.dataset.toolbarInset = String(!fixed);
      // Each bar owns its drag state. Start playback at the opposite edge.
      const placePlayback = state => { playbackHost.dataset.toolbarDock = state.dock; };
      playbackDock = createPlotDocking({
        position:docking.snapshot().dock === 'top' ? 'bottom' : 'top',
        onChange:placePlayback,
      });
      placePlayback(playbackDock.snapshot());
      host.append(playbackHost);
      playbackToolbar = mountPlotToolbar(playbackHost,{playbackOnly:true, animation, docking:fixed ? undefined : playbackDock,
        onDockGrab:grabbed=>{if(grabbed)raiseBar(playbackHost);},
        createMathLabel: element => VfDisplay.mountPlotMathLabel?.(element),
      });
      toolbarCleanup.push(()=>{void playbackToolbar.close();playbackHost.remove();});
    }
    if (playbackToolbar) bars.push(playbackToolbar.element.parentElement);
    const toggleToolbar=event=>{
      const control=event.ctrlKey && !event.altKey;
      const fallback=event.altKey && !event.ctrlKey;
      if ((!control && !fallback) || event.metaKey || event.shiftKey ||
          event.code !== 'KeyT' || event.repeat || event.defaultPrevented || event.isComposing) return;
      if (event.target.closest?.('input, textarea, select, [contenteditable], [role="textbox"]')) return;
      const hovered=document.querySelector('.vf-plot-host:hover');
      if (hovered ? hovered !== host : !(grid ? host.parentElement : root).contains(document.activeElement)) return;
      event.preventDefault();
      toolbarHidden=!toolbarHidden;
      if (toolbarHidden && toolbar.element.contains(document.activeElement)) {
        body.querySelector('canvas[tabindex]')?.focus({preventScroll:true});
      }
      toolbar.element.style.display=toolbarHidden ? 'none' : '';
      applyDock(docking.snapshot());
    };
    document.addEventListener('keydown',toggleToolbar);
    toolbarCleanup.push(()=>document.removeEventListener('keydown',toggleToolbar));
    const refresh=()=>{toolbar.refresh();playbackToolbar?.refresh();};root.addEventListener('vf-view-animation-state',refresh);
    for (const {root} of targets)
      toolbarCleanup.push(VfDisplay.watchGeomFramePresentation?.(root.dataset.vfFrameId,refresh) || (()=>{}));
    const appearance=document.defaultView?.matchMedia?.('(prefers-color-scheme:dark)');
    const theme=()=>{const selected=document.documentElement.dataset.theme;const tone=['light','dark'].includes(selected) ? selected : appearance?.matches ? 'dark' : 'light';
      toolbar.element.dataset.theme=tone;
      if(playbackToolbar && playbackToolbar.element.dataset.theme!==tone){
        playbackToolbar.element.dataset.theme=tone;
        playbackToolbar.refresh();
      }};
    theme();appearance?.addEventListener?.('change',theme);const themeObserver=typeof MutationObserver === 'function' ? new MutationObserver(theme) : null;
    themeObserver?.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
    const phoneChanged=()=>docking.setPhone(phone.matches);phone?.addEventListener?.('change',phoneChanged);
    toolbarCleanup.push(()=>{root.removeEventListener('vf-view-animation-state',refresh);themeObserver?.disconnect();appearance?.removeEventListener?.('change',theme);phone?.removeEventListener?.('change',phoneChanged);
      media.cancel();void toolbar.close();body.classList.remove('vf-plot-frame');host.classList.remove('vf-plot-fixed-chrome');if(!originalClass)host.classList.remove('vf-plot-host');});
  let closed=false;
  return ()=>{if(closed)return;closed=true;for(const cleanup of toolbarCleanup)cleanup();};
}
