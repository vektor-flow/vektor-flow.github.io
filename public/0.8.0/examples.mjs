import {bindInlineSource} from '/preview/0.7.5/editor/inline-source.mjs';
import './playback.mjs';

// A World has a running simulation clock but no finite timeline to scrub.
async function worldControls(frame, signal) {
  const {mountPlotToolbar} = await import('./runtime/vf-ui/vf-plot-toolbar.mjs');
  if (signal.aborted) return;
  const host = document.createElement('div');
  host.className = 'vf-plot-host vf-plot-playback-host world-playback';
  frame.append(host);
  const send = command => frame.dispatchEvent(new CustomEvent('vf-view-command', {detail:{command}}));
  const animation = {
    timed:true, playing:true, rate:1,
    toggle: () => send('play-pause'), reset: () => send('animation-reset'),
    setRate(rate) {
      this.rate = rate;
      frame.dispatchEvent(new CustomEvent('vf-view-playback-rate', {detail:{rate}}));
    }
  };
  const bar = mountPlotToolbar(host, {playbackOnly:true, animation});
  frame.addEventListener('vf-view-animation-state', e => {
    animation.playing = e.detail.playing;
    bar.refresh();
  }, {signal});
  signal.addEventListener('abort', () => bar.close(), {once:true});
}

async function show(figure, source, signal) {
  const viewport = figure.querySelector('.readme-example-viewport');
  const image = figure.querySelector('img');
  const caption = figure.querySelector('figcaption');
  caption.textContent = 'Running…';
  let close, runner;
  figure.setAttribute('aria-busy', 'true');
  signal.addEventListener('abort', () => {
    close?.();
    runner?.dispose();
    viewport.replaceChildren();
    viewport.hidden = true;
    caption.textContent = 'Preview';
    image.hidden = false;
    figure.removeAttribute('aria-busy');
    figure.removeAttribute('data-pause-on-load');
    figure.removeAttribute('data-playback');
  }, {once:true});

  const [{ensureInlineRenderer, createInlineRunner}, {mountRetainedSceneResult}] = await Promise.all([
    import('./runtime/inline-runner.mjs'), import('./runtime/inline-retained-scene-view.mjs')
  ]);
  if (signal.aborted) return;
  const options = {previewGeometry:true};
  const release = await (await fetch('./runtime/current-compiler-release.json', {signal})).json();
  if (signal.aborted) return;
  runner = createInlineRunner({
    moduleURL:release.package.module, wasmUrl:release.package.wasm, dataURL:release.package.data,
    expectedSourceBinding:release.browser_binding, releaseStaticOwner:true, timeoutMs:120000
  });
  const result = await runner.run(source, {signal});
  if (signal.aborted) return;
  if (result.output?.kind === 'console') {
    const text = document.createElement('pre');
    text.textContent = result.output.stdout || "Program finished without output.";
    viewport.replaceChildren(text);
    viewport.hidden = false;
    image.hidden = true;
    caption.textContent = 'Output';
    figure.removeAttribute('aria-busy');
    return;
  }
  const packets = result.packets;
  const generation = result.temporal?.generation;
  const timed = Boolean(generation);
  figure.toggleAttribute('data-playback', timed);
  if (generation) {
    options.temporalGeneration = generation;
    options.sampleTemporal = time => runner.sample(time, generation);
  }
  await ensureInlineRenderer();
  if (signal.aborted) return;
  const world = packets.some(p => p.metadata.scene.world_time != null);
  if (!timed || world) for (const packet of packets) packet.metadata.scene.toolbar = false;
  close = mountRetainedSceneResult(viewport, packets, options);
  if (world) await worldControls(viewport.querySelector('.vf-frame'), signal);
  if (await close.presented === null || signal.aborted) return;
  image.hidden = true;
  caption.textContent = 'Output';
  figure.removeAttribute('aria-busy');
  if (figure.hasAttribute('data-pause-on-load'))
    viewport.querySelector('button[aria-keyshortcuts="Space"]:not([hidden])')?.click();
}

let active;
function edit(program) {
  const pre = program.querySelector('pre');
  const code = pre.querySelector('code');
  const figure = program.querySelector('figure');
  const box = document.createElement('div');
  box.className = 'readme-example';
  box.innerHTML = `<div class="readme-example-bar"><span>VKF</span>
    <button class="readme-example-play" type="button"><span aria-hidden="true">▶</span> Run</button></div>
    <div class="source-grid"><div class="numbers" aria-hidden="true"></div>
    <div class="readme-example-editor"><textarea class="readme-example-source"></textarea></div></div>`;
  const input = box.querySelector('textarea');
  input.setAttribute('aria-label', program.querySelector('h3').textContent + ' source');
  input.defaultValue = code.textContent.replace(/\n$/, '');
  pre.replaceWith(box);
  pre.className = 'readme-example-highlight';
  pre.removeAttribute('tabindex');
  pre.setAttribute('aria-hidden', 'true');
  input.before(pre);
  const editor = bindInlineSource(input, pre, code);
  const gutter = box.querySelector('.numbers');
  function numberLines() {
    gutter.textContent = input.value.split('\n').map((_, i) => i + 1).join('\n');
    gutter.scrollTop = input.scrollTop;
  }
  numberLines();
  input.addEventListener('input', () => { editor.refresh(); numberLines(); });
  input.addEventListener('scroll', () => { gutter.scrollTop = input.scrollTop; });
  const button = box.querySelector('.readme-example-play');
  button.addEventListener('click', () => {
    active?.abort();
    const owner = active = new AbortController();
    figure.tabIndex = -1;
    figure.focus({preventScroll:true});
    figure.scrollIntoView({block:'center', behavior:'instant'});
    show(figure, input.value, owner.signal).catch(error => {
      if (owner.signal.aborted) return;
      owner.abort();
      figure.querySelector('figcaption').textContent = 'Run failed — ' + error.message;
    });
  });
  input.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      button.click();
    }
  });
  figure.querySelector('figcaption').setAttribute('role','status');
}

if (!crossOriginIsolated && navigator.serviceWorker) {
  const {ensureBrowserIsolation} = await import('./runtime/vkf-browser-isolation.mjs');
  await ensureBrowserIsolation().catch(console.warn);
}
for (const program of document.querySelectorAll('.program')) edit(program);
window.addEventListener('pagehide', () => active?.abort());
