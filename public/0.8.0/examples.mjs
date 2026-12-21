import {bindInlineSource} from '/preview/0.7.5/editor/inline-source.mjs';
import './playback.mjs';

function show(figure, source, signal, fail) {
  const viewport = figure.querySelector('.readme-example-viewport');
  const image = figure.querySelector('img');
  const caption = figure.querySelector('figcaption');
  image.hidden = true;
  viewport.hidden = false;
  caption.textContent = 'Compiling…';

  figure.setAttribute('aria-busy', 'true');
  signal.addEventListener('abort', () => {
    frame.remove();
    viewport.hidden = true;
    caption.textContent = 'Preview';
    image.hidden = false;
    figure.removeAttribute('aria-busy');
    figure.removeAttribute('data-pause-on-load');
    figure.removeAttribute('data-playback');
  }, {once:true});

  const frame = document.createElement('iframe');
  frame.title = figure.closest('.program').querySelector('h3').textContent;
  frame.src = 'example-output.html';
  frame.onload = async () => {
    if (signal.aborted) return;
    try {
      await frame.contentWindow.runExample(source);
      if (signal.aborted) return;
      caption.textContent = 'Output';
      figure.removeAttribute('aria-busy');
      if (figure.hasAttribute('data-pause-on-load'))
        frame.contentDocument.querySelector('button[aria-keyshortcuts="Space"]:not([hidden])')?.click();
    } catch (error) { fail(error); }
  };
  figure.setAttribute('data-playback','');
  viewport.replaceChildren(frame);
}

let active;
function edit(program) {
  const pre = program.querySelector('pre');
  const code = pre.querySelector('code');
  const figure = program.querySelector('figure');
  const box = document.createElement('div');
  box.className = 'readme-example';
  box.innerHTML = `<div class="readme-example-bar">
    <button class="readme-example-play" type="button"><span aria-hidden="true">▶</span> Run</button></div>
    <div class="source-grid"><div class="numbers" aria-hidden="true"></div>
    <div class="readme-example-editor"><textarea class="readme-example-source"></textarea></div></div>`;
  const input = box.querySelector('textarea');
  const title = program.querySelector('h3');
  box.querySelector('.readme-example-bar').prepend(title);
  input.setAttribute('aria-label', title.textContent + ' source');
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
    if (active?.button === button) return active.abort();
    active?.abort();
    const owner = active = new AbortController();
    owner.button = button;
    button.firstChild.textContent = '■';
    button.lastChild.textContent = ' Stop';
    owner.signal.addEventListener('abort', () => {
      active = null;
      button.firstChild.textContent = '▶';
      button.lastChild.textContent = ' Run';
    }, {once:true});
    figure.tabIndex = -1;
    figure.focus({preventScroll:true});
    function fail(error) {
      if (owner.signal.aborted) return;
      owner.abort();
      figure.querySelector('img').hidden = true;
      figure.querySelector('figcaption').textContent = 'Run failed — ' + error.message;
    }
    show(figure, input.value, owner.signal, fail);
    figure.scrollIntoView({block:'center', behavior:'instant'});
  });
  input.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      button.click();
    }
  });
  figure.querySelector('figcaption').setAttribute('role','status');
}

if (window === window.top && !crossOriginIsolated && navigator.serviceWorker) {
  const {ensureBrowserIsolation} = await import('./runtime/vkf-browser-isolation.mjs');
  await ensureBrowserIsolation().catch(console.warn);
}
for (const program of document.querySelectorAll('.program')) edit(program);
window.addEventListener('pagehide', () => active?.abort());
