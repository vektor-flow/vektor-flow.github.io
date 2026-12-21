import './playback.mjs';

window.runExample = async source => {
  const viewport = document.body;
  const controller = new AbortController();
  const {signal} = controller;
  let runner, close;
  window.addEventListener('pagehide', () => {
    controller.abort();
    close?.();
    runner?.dispose();
  }, {once:true});
  const [{ensureInlineRenderer, createInlineRunner}, {mountRetainedSceneResult}] = await Promise.all([
    import('./runtime/inline-runner.mjs'), import('./runtime/inline-retained-scene-view.mjs')
  ]);
  if (signal.aborted) return;
  const options = {previewGeometry:true};
  const release = await (await fetch('./runtime/gallery-compiler.json', {signal})).json();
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
    return;
  }
  const packets = result.packets;
  const generation = result.temporal?.generation;
  if (generation) {
    options.temporalGeneration = generation;
    options.sampleTemporal = time => runner.sample(time, generation);
  }
  await ensureInlineRenderer();
  if (signal.aborted) return;
  close = mountRetainedSceneResult(viewport, packets, options);
  if (await close.presented === null) throw new Error('The plot closed before drawing its first frame.');
};
