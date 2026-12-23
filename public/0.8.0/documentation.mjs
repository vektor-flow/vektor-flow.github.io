import {bindInlineSource, promoteVkfPrograms} from '/preview/0.7.5/editor/inline-source.mjs';
import {ensureBrowserIsolation, restoreBrowserDrafts} from './runtime/vkf-browser-isolation.mjs';
import {createInlineRunner, ensureInlineRenderer} from './runtime/inline-runner.mjs';

promoteVkfPrograms();
if (crossOriginIsolated) restoreBrowserDrafts();

// Use the worker scoped to this release. A preview worker cannot control these pages.
async function openCompiler() {
  if (!crossOriginIsolated && window === window.top) await ensureBrowserIsolation();
  const response = await fetch('./runtime/current-compiler-release.json');
  if (!response.ok) throw Error('Browser compiler unavailable. Reload to retry.');
  const {package: assets, browser_binding} = await response.json();
  return createInlineRunner({
    moduleURL: assets.module, wasmUrl: assets.wasm, dataURL: assets.data,
    expectedSourceBinding: browser_binding, timeoutMs: 120000
  });
}

const compiler = openCompiler();
let prepared = false;
for (const example of document.querySelectorAll('.readme-example')) {
  const button = example.querySelector('.readme-example-play');
  const source = example.querySelector('.readme-example-source');
  const highlight = example.querySelector('.readme-example-highlight');
  const output = example.querySelector('.readme-example-output');
  if (!button || !source || !highlight || !output) continue;
  const editor = bindInlineSource(source, highlight, highlight.querySelector('code'));
  const layout = example.querySelector('.readme-example-layout');
  const explanation = layout.querySelector('.readme-example-result');
  if (explanation) {
    explanation.className = 'readme-example-explanation';
    explanation.removeAttribute('data-example-result');
    layout.prepend(explanation);
  }
  const viewport = document.createElement('section');
  viewport.className = 'readme-example-viewport';
  viewport.dataset.exampleResult = '';
  viewport.hidden = true;
  layout.append(viewport, output.closest('.readme-example-terminal'));
  let revision = 0, close;
  function clear() {
    close?.();
    close = undefined;
    viewport.hidden = true;
    output.textContent = '';
    delete output.dataset.outputOrigin;
  }
  function fail(message) {
    output.dataset.outputKind = 'error';
    output.textContent = message;
  }
  source.addEventListener('input', () => {
    revision++;
    clear();
    editor.refresh();
  });
  viewport.addEventListener('vf-example-render-error', event => fail(event.detail.message));
  compiler.then(runner => {
    button.disabled = false;
    button.setAttribute('aria-disabled', 'false');
    button.title = 'Run with the browser compiler';
    example.dataset.compilerStatus = 'ready';
    button.addEventListener('click', async () => {
      const current = revision;
      clear();
      button.disabled = true;
      button.textContent = 'Running…';
      example.setAttribute('aria-busy', 'true');
      output.dataset.outputOrigin = 'run';
      output.dataset.outputKind = 'stdout';
      output.textContent = prepared ? 'Compiling…' : 'Loading browser compiler…';
      try {
        // Run owns the download deadline. Observe the shared preparation for progress.
        if (!prepared) runner.prewarm().then(() => {
          prepared = true;
          if (revision === current && button.disabled) output.textContent = 'Compiling…';
        }, () => {});
        const result = await runner.run(source.value, {retained:{mountTarget:viewport}});
        if (revision !== current) { await result.liveRetained?.close(); return; }
        const text = (result.output.stdout ?? '') + (result.output.stderr ?? '');
        output.textContent = text;
        if (result.liveRetained) {
          viewport.hidden = false;
          close = () => result.liveRetained.close().catch(error => fail(error.message));
        } else if (result.packets?.length) {
          output.textContent = text || 'Drawing…';
          const [{mountRetainedSceneResult}] = await Promise.all([
            import('./runtime/inline-retained-scene-view.mjs'), ensureInlineRenderer()
          ]);
          if (revision !== current) return;
          viewport.hidden = false;
          const generation = result.temporal?.generation;
          const presentation = close = mountRetainedSceneResult(viewport, result.packets, {
            temporalGeneration:generation,
            sampleTemporal:generation ? time => runner.sample(time, generation) : undefined,
            disposeTemporal:generation ? () => runner.disposeTemporal(generation) : undefined
          });
          await presentation.presented;
          if (revision !== current) return;
          output.textContent = text;
        } else if (!text) output.textContent = 'Program finished without output.';
        example.dispatchEvent(new CustomEvent('vf-example-compiled', {detail:{source:source.value,result}}));
      } catch (error) {
        if (revision === current) fail(error.message);
      } finally {
        button.disabled = false;
        button.textContent = 'Run';
        example.removeAttribute('aria-busy');
      }
    });
  }, error => fail(error.message));
  window.addEventListener('pagehide', event => {
    if (!event.persisted) { editor.dispose(); close?.(); }
  });
}
window.addEventListener('pagehide', event => {
  if (!event.persisted) compiler.then(runner => runner.dispose(), () => {});
});
