// The VKF compiler supplies the scene, including which objects can move.
async function show(figure, signal) {
  const [{ensureInlineRenderer}, {mountRetainedSceneResult}, packets] = await Promise.all([
    import('./runtime/inline-renderer-loader.mjs'),
    import('./runtime/inline-retained-scene-view.mjs'),
    fetch(`output/scenes/${figure.parentElement.id}.json`, {signal}).then(r => r.json())
  ]);
  await ensureInlineRenderer();
  if (signal.aborted) return;
  for (const packet of packets) {
    packet.arena = Uint8Array.from(packet.arena);
    packet.metadata.scene.toolbar = false;
  }
  const viewport = figure.querySelector('.readme-example-viewport');
  const image = figure.querySelector('img');
  const close = mountRetainedSceneResult(viewport, packets, {previewGeometry: true});
  signal.addEventListener('abort', () => {
    close();
    viewport.hidden = true;
    image.hidden = false;
  }, {once: true});
  if (await close.presented !== null && !signal.aborted) image.hidden = true;
}

if (navigator.gpu) {
  const observer = new IntersectionObserver(entries => {
    for (const {target, isIntersecting} of entries) {
      target.sceneController?.abort();
      if (!isIntersecting) continue;
      const owner = target.sceneController = new AbortController();
      show(target, owner.signal).catch(error => {
        if (!owner.signal.aborted) console.warn(error);
        owner.abort();
      });
    }
  });
  for (const viewport of document.querySelectorAll('.program .readme-example-viewport'))
    observer.observe(viewport.parentElement);
}
