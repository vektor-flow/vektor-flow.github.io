import {makeWheel} from './solver.mjs';
import {mountPlotToolbar} from '../runtime/vf-ui/vf-plot-toolbar.mjs';

// The editor supplies the motor speed. The archived VKF World owns the
// integration clock, contact, liquid pressure, advection and foam.
export async function runWheel(viewport, speed, signal, fail) {
  if (!Number.isFinite(speed) || Math.abs(speed)>8) throw new Error('Use a wheel speed between −8 and 8 rad/s.');
  const adapter = await navigator.gpu?.requestAdapter();
  if (!adapter) throw new Error('The liquid solver requires WebGPU.');
  const load = async name => {
    const res = await fetch(new URL(name,import.meta.url),{signal});
    if (!res.ok) throw new Error('Could not load '+name);
    return res;
  };
  const manifest = await (await load('manifest.json')).json();
  const bytes = new Uint8Array(await (await load('world.wasm')).arrayBuffer());
  const device = await adapter.requestDevice();
  if (signal.aborted) return device.destroy();
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-label','Drag to rotate the water wheel');
  const controls = document.createElement('div');
  controls.className='vf-plot-host vf-plot-playback-host world-playback';
  viewport.replaceChildren(canvas,controls);
  viewport.classList.add('liquid-wheel');
  let app,bar,raf;
  signal.addEventListener('abort',()=>{
    cancelAnimationFrame(raf);
    viewport.classList.remove('liquid-wheel');
    bar?.close();
    app?.destroy();
    device.destroy();
  },{once:true});
  device.addEventListener('uncapturederror',e=>fail(e.error),{signal});
  device.lost.then(info=>{if(!signal.aborted)fail(new Error(info.message));});
  app = await makeWheel(device,canvas,bytes,manifest);
  if (signal.aborted) return;
  let target=app.angle, pointer=null;
  const animation={timed:true,playing:true,
    toggle(){this.playing=!this.playing;app.clock.invalidate();},
    reset(){app.reset();target=app.angle;delete canvas.dataset.frames;app.clock.invalidate();}
  };
  bar=mountPlotToolbar(controls,{playbackOnly:true,animation});
  function angle(e){
    const rect=canvas.getBoundingClientRect();
    return Math.atan2(rect.top+rect.height/2-e.clientY,e.clientX-rect.left-rect.width/2);
  }
  canvas.onpointerdown=e=>{
    canvas.setPointerCapture(e.pointerId);
    pointer=angle(e);
  };
  canvas.onpointermove=e=>{
    if(!canvas.hasPointerCapture(e.pointerId)||pointer===null)return;
    const next=angle(e), delta=next-pointer;
    target+=Math.atan2(Math.sin(delta),Math.cos(delta));
    pointer=next;
  };
  canvas.onlostpointercapture=()=>{pointer=null;};
  async function draw(timestamp){
    if(signal.aborted)return;
    if(animation.playing || !canvas.dataset.frames){
      const clock=app.clock.advance(timestamp);
      if(pointer===null)target+=speed*clock.advanced;
      const motion=app.rotation.plan(target,clock);
      const encoder=device.createCommandEncoder();
      app.advance(encoder,0,target,0,clock,motion);
      app.embedding.render(encoder,{time:app.time,wheelAngle:app.angle,mode:'fluid'});
      const texture=canvas.getContext('webgpu').getCurrentTexture().createView();
      app.boundary.render(encoder,texture,app.physics.policy,app.physics.wheel,app.angle);
      device.queue.submit([encoder.finish()]);
      await device.queue.onSubmittedWorkDone();
      if(signal.aborted)return;
      canvas.dataset.frames=String(Number(canvas.dataset.frames||0)+1);
    }
    raf=requestAnimationFrame(time=>draw(time).catch(fail));
  }
  await draw(performance.now());
}
