// Native label resources are restricted to this immutable, digest-verified closure.
const root = new URL('../../runtime/vf-ui/artifacts/current-labels/', import.meta.url);
const cacheName = 'vkf-native-label-resources-v1';
const pins = Object.freeze({
  "producer.json": "8d552bc3ac3ff6e9f8b50f6c0f07f5a1d72fc03ad5f12e3e5a4ee898d1aeeb02",
  "labels.json": "7dd783d4693f552a49533d86f8a8b09a9d569c55a56a7d915abbf163b7fd440e",
  "labels.wasm": "096a0260496a573e05588361a99b99741bca16b0e6b5240d87bd2bd4eb97309f",
  "catalog.vkfont": "eeddf061d04e34b23fea33cc6ac1fe971ac657497b1164ea8ff864d3c5923f4a",
  "native-mapping/bundle.json": "df1bd8458f480b66a8be2ceb9cebc519c917bccc4f3b956d90167a6fd46102e8",
  "native-mapping/vectors.json": "f0a57d37af01a67177566cb23a9164ee8f0fae50bc72ccbb71a16d8c0f9b2b5b",
  "native-mapping/binding.json": "e0e4dc267bc0e790035a626ebaeb12761624b9d22f41f679ae61a0094b830ad5"
});
const paths = new Map(Object.entries(pins).map(([name, pin]) => [
  new URL(name, root).href, new URL(name+'?sha256='+pin, root).href,
]));
const digest = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),
  b=>b.toString(16).padStart(2,'0')).join('');

export async function installInlineLabelResources() {
  const cache = await caches.open(cacheName);
  const sessionAssets = new Map();
  const compressed = new Set(['labels.wasm','catalog.vkfont','native-mapping/vectors.json','native-mapping/binding.json']);
  async function fetchVerified(key, name, expected, signal) {
    if (globalThis.DecompressionStream && compressed.has(name)) {
      try {
        const packed = new URL(name+'.gz.data',root);
        packed.searchParams.set('raw-sha256',expected);
        const response = await fetch(packed,{cache:'no-cache',signal});
        if (response.ok && response.body) {
          const proxy = new Response(response.body.pipeThrough(new DecompressionStream('gzip')));
          const bytes = await proxy.arrayBuffer();
          if (await digest(bytes) === expected) return bytes;
        }
      } catch {
        signal?.throwIfAborted();
      }
    }
    const response = await fetch(key,{cache:'no-cache',signal});
    if (!response.ok) throw new Error('Native label resource unavailable: '+name);
    const bytes = await response.arrayBuffer();
    if (await digest(bytes) !== expected) throw new Error('Native label resource failed verification: '+name);
    return bytes;
  }
  const settled = await Promise.allSettled(Object.entries(pins).map(async ([name, expected]) => {
    const key = paths.get(new URL(name, root).href);
    const saved = await cache.match(key);
    if (saved && await digest(await saved.arrayBuffer()) === expected) return;
    if (saved) await cache.delete(key);
    const bytes = await fetchVerified(key, name, expected);
    try {
      await cache.put(key,new Response(bytes));
    } catch (error) {
      if (error?.name !== 'QuotaExceededError') throw error;
      sessionAssets.set(key,bytes);
    }
  }));
  const failed = settled.find(result=>result.status==='rejected');
  if (failed) throw failed.reason;
  return async (input, options={}) => {
    options.signal?.throwIfAborted();
    const url = new URL(input, root);
    url.search = '';
    const key = paths.get(url.href);
    if (!key) throw new Error('Native label resource is outside the installed closure');
    const bytes = sessionAssets.get(key);
    const response = bytes ? new Response(bytes) : await cache.match(key);
    options.signal?.throwIfAborted();
    if (response) return response;
    const name = url.href.slice(root.href.length);
    // Browser storage can evict a verified entry after installation or on reload.
    const recovered = await fetchVerified(key, name, pins[name], options.signal);
    options.signal?.throwIfAborted();
    sessionAssets.set(key, recovered);
    return new Response(recovered);
  };
}
