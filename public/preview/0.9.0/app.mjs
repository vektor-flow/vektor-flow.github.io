const editor = document.querySelector('#source');
const run = document.querySelector('#run');
const result = document.querySelector('#result');
const canvas = document.querySelector('canvas');
const picker = document.querySelector('#program');
const player = document.querySelector('#play-sound');
const sound = player ? (await import('./sound.mjs')).soundPlayer(player,result) : null;
let original = editor.value;
let worker, timer;
function stop() {
  clearTimeout(timer);
  worker?.terminate();
  worker = null;
  run.textContent = 'Run';
}
function reset() {
  stop();
  sound?.clear();
  canvas.hidden = true;
  result.textContent = 'Ready';
  editor.value = original;
}
document.querySelector('#reset').onclick = reset;
if (picker) {
  const [programs, manifest] = await Promise.all(['programs.json','preview-manifest.json'].map(
    path => fetch(path).then(response => response.json())));
  const ran = new Set(manifest.ran_in_chromium);
  const ready = document.createElement('optgroup');
  const pending = document.createElement('optgroup');
  ready.label = 'Runs in this preview';
  pending.label = 'In development';
  const studio = location.pathname.endsWith('/studio.html');
  for (const [id, source] of Object.entries(programs)) {
    if (studio !== id.startsWith('studio/')) continue;
    const label = id.replace(/^(examples|studio)\//, '').replace('.vkf','').replace('.html#', ' / ');
    const tested = ran.has(id);
    const option = new Option(tested ? label : label+' (in development)', id, false, source.trim() === original.trim());
    (tested ? ready : pending).append(option);
  }
  picker.append(ready, pending);
  picker.onchange = () => {
    original = programs[picker.value];
    reset();
  };
}
function draw(events) {
  const lines = events.filter(e => e.kind === 'add').map(e => e.properties.__renderer_line_packet_v2);
  if (!lines.length || lines.some(line => !line || line[8] !== 2))
    throw Error('This preview displays 2D line plots only.');
  const ctx = canvas.getContext('2d');
  let xmin = Infinity, xmax = -Infinity, ymin = Infinity, ymax = -Infinity;
  for (const [,,points] of lines) for (let i=0; i<points.length; i+=10) {
    xmin = Math.min(xmin, points[i]); xmax = Math.max(xmax, points[i]);
    ymin = Math.min(ymin, points[i+1]); ymax = Math.max(ymax, points[i+1]);
  }
  const x = n => xmin === xmax ? 480 : 42 + (n-xmin)*876/(xmax-xmin);
  const y = n => ymin === ymax ? 240 : 438 - (n-ymin)*396/(ymax-ymin);
  ctx.clearRect(0,0,960,480);
  ctx.strokeStyle = '#b7c9c4';
  ctx.lineWidth = 2;
  ctx.strokeRect(42,42,876,396);
  ctx.beginPath();
  if (xmin <= 0 && xmax >= 0) { ctx.moveTo(x(0),42); ctx.lineTo(x(0),438); }
  if (ymin <= 0 && ymax >= 0) { ctx.moveTo(42,y(0)); ctx.lineTo(918,y(0)); }
  ctx.stroke();
  for (const [,,points,indices,,width] of lines) {
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(' + points.slice(6,9).map(v => Math.round(v*255)).join(',') + ',' + points[9] + ')';
    ctx.lineWidth = width;
    for (let i=0; i<indices.length; i+=2) {
      const a = indices[i]*10, b = indices[i+1]*10;
      ctx.moveTo(x(points[a]),y(points[a+1]));
      ctx.lineTo(x(points[b]),y(points[b+1]));
    }
    ctx.stroke();
  }
  canvas.hidden = false;
}
run.onclick = () => {
  if (worker) { stop(); result.textContent = 'Stopped'; return; }
  sound?.clear();
  canvas.hidden = true;
  result.textContent = 'Running…';
  run.textContent = 'Stop';
  worker = new Worker('worker.mjs', {type:'module'});
  timer = setTimeout(() => { stop(); result.textContent = 'Execution timed out'; }, 15000);
  worker.onerror = event => { stop(); result.textContent = event.message || 'Compiler unavailable'; };
  worker.onmessage = ({data}) => {
    stop();
    result.textContent = data.error || data.stdout || 'Done';
    if (player && !data.error) {
      try { result.textContent = sound.prepare(data.stdout); }
      catch (error) { result.textContent = error.message; }
    }
    if (data.viewportEvents) {
      try { draw(data.viewportEvents); }
      catch (error) { result.textContent = error.message; }
    }
  };
  worker.postMessage(editor.value);
};
