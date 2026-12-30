import {compileSource} from './browser-compiler.mjs';
import {viewport} from './viewport.mjs';

self.onmessage = async ({data:source}) => {
  try {
    const response = await fetch('./compiler.wasm');
    if (!response.ok) throw Error('Preview compiler unavailable');
    const binary = await response.arrayBuffer();
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', binary));
    if (Array.from(hash, b => b.toString(16).padStart(2, '0')).join('') !==
        '8b344bb6cffc71ca7901047153d56c306571a28330c1e7bd641280b75d93e207')
      throw Error('Preview compiler changed. Refresh this page.');
    const compiler = await WebAssembly.compile(binary);
    const bytes = compileSource(compiler, source);
    postMessage(run(bytes));
  } catch (error) {
    postMessage({error: String(error)});
  }
};

function run(bytes) {
  const guest = new WebAssembly.Module(bytes);
  const decoder = new TextDecoder('utf-8', {fatal:true});
  let stdout = '', remaining = 1048576;
  function denied() { throw Error('File access is unavailable in the self-hosted compiler'); }
  function diagnostic(ptr) {
      const view = new DataView(memory.buffer);
      const size = view.getUint32(ptr, true);
      if (size > remaining) throw RangeError('VKF output exceeds 1 MiB');
      throw new WebAssembly.RuntimeError(new TextDecoder().decode(new Uint8Array(memory.buffer, ptr + 4, size)));
  }
  const events = [];
  let budget = 4 * 1024 * 1024;
  const ui = viewport(() => memory, event => {
      budget -= new TextEncoder().encode(JSON.stringify(event)).length;
      if (budget < 0) throw RangeError('VKF visual output exceeds 4 MiB');
      events.push(event);
  });
  const {memory, _start} = new WebAssembly.Instance(guest, {
      'vkf.io': {read_text:denied, write_bytes:denied, eprint:diagnostic},
      'vkf.ui': ui,
      wasi_snapshot_preview1: {fd_write(fd, iov, count, written) {
          if (fd !== 1 && fd !== 2) denied();
          let diagnostic = '';
          const view = new DataView(memory.buffer);
          let total = 0;
          for (let n = 0; n < count; n++) {
              const p = view.getUint32(iov + 8*n, true);
              const size = view.getUint32(iov + 8*n + 4, true);
              if (size > remaining) throw RangeError('VKF output exceeds 1 MiB');
              remaining -= size;
              total += size;
              const bytes = new Uint8Array(memory.buffer, p, size);
              if (fd === 2) diagnostic += new TextDecoder().decode(bytes);
              else stdout += decoder.decode(bytes, {stream:true});
          }
          if (diagnostic) throw Error(diagnostic);
          view.setUint32(written, total, true);
          return 0;
      }}
  }).exports;
  _start();
  const output = {kind:'console', stdout:stdout + decoder.decode(), stderr:''};
  if (events.length) output.viewportEvents = events;
  return output;
}
