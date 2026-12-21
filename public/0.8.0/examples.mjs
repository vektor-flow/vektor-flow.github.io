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

async function show(figure, signal) {
  const viewport = figure.querySelector('.readme-example-viewport');
  const image = figure.querySelector('img');
  const timed = figure.hasAttribute('data-playback');
  let close, runner;
  if (timed) figure.setAttribute('aria-busy', 'true');
  signal.addEventListener('abort', () => {
    close?.();
    runner?.dispose();
    viewport.hidden = true;
    image.hidden = false;
    figure.removeAttribute('aria-busy');
    figure.removeAttribute('data-pause-on-load');
  }, {once:true});

  const [{ensureInlineRenderer, createInlineRunner}, {mountRetainedSceneResult}] = await Promise.all([
    import('./runtime/inline-runner.mjs'), import('./runtime/inline-retained-scene-view.mjs')
  ]);
  if (signal.aborted) return;
  const options = {previewGeometry:true};
  let packets;
  if (timed) {
    const release = await (await fetch('./runtime/current-compiler-release.json', {signal})).json();
    if (signal.aborted) return;
    runner = createInlineRunner({
      moduleURL:release.package.module, wasmUrl:release.package.wasm, dataURL:release.package.data,
      expectedSourceBinding:release.browser_binding, timeoutMs:120000
    });
    const source = figure.parentElement.querySelector('pre code').textContent;
    const result = await runner.run(source, {signal});
    packets = result.packets;
    const generation = result.temporal?.generation;
    if (generation) {
      options.temporalGeneration = generation;
      options.sampleTemporal = time => runner.sample(time, generation);
    }
  } else {
    packets = await (await fetch(`output/scenes/${figure.parentElement.id}.json`, {signal})).json();
    for (const packet of packets) packet.arena = Uint8Array.from(packet.arena);
  }
  if (signal.aborted) return;
  await ensureInlineRenderer();
  if (signal.aborted) return;
  const world = packets.some(p => p.metadata.scene.world_time != null);
  if (!timed || world) for (const packet of packets) packet.metadata.scene.toolbar = false;
  close = mountRetainedSceneResult(viewport, packets, options);
  if (world) await worldControls(viewport.querySelector('.vf-frame'), signal);
  if (await close.presented === null || signal.aborted) return;
  image.hidden = true;
  figure.removeAttribute('aria-busy');
  if (figure.hasAttribute('data-pause-on-load'))
    viewport.querySelector('button[aria-keyshortcuts="Space"]:not([hidden])')?.click();
}

if (navigator.gpu) {
  if (!crossOriginIsolated && navigator.serviceWorker) {
    const {ensureBrowserIsolation} = await import('./runtime/vkf-browser-isolation.mjs');
    await ensureBrowserIsolation().catch(console.warn);
  }
  const visible = new Set();
  const active = new Map();
  function update(figure) {
    if (document.hidden || !visible.has(figure)) {
      active.get(figure)?.abort();
      active.delete(figure);
    } else if (!active.has(figure)) {
      const owner = new AbortController();
      active.set(figure, owner);
      show(figure, owner.signal).catch(error => {
        if (!owner.signal.aborted) console.warn(error);
        owner.abort();
      });
    }
  }
  const observer = new IntersectionObserver(entries => {
    for (const {target, isIntersecting} of entries) {
      if (isIntersecting) visible.add(target);
      else visible.delete(target);
      update(target);
    }
  });
  document.addEventListener('visibilitychange', () => visible.forEach(update));
  window.addEventListener('pagehide', () => {
    for (const owner of active.values()) owner.abort();
    active.clear();
  });
  window.addEventListener('pageshow', () => visible.forEach(update));
  for (const viewport of document.querySelectorAll('.program .readme-example-viewport'))
    observer.observe(viewport.parentElement);
}
