// Build just the documentation pages. Keep the published compiler and archives untouched.
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';

const main = [
  ['index.html', 'Overview'], ['syntax.html', 'Syntax'], ['stdlib.html', 'Library'],
  ['examples.html', 'Examples'], ['studio/index.html', 'Studio'], ['install.html', 'Get started']
];
const more = [
  ['background.html', 'Background'], ['performance.html', 'Performance'],
  ['compiler.html', 'Compiler'], ['install.html#downloads', 'Downloads']
];

const output = process.argv[2];
if (!output) throw Error('Supply a new, empty preview directory');
mkdirSync(output);
for (const [page] of [...main, ...more]) {
  if (page.includes('/') || page.includes('#')) continue;
  const links = items => items.map(([href, label]) =>
    `<a href="${href}"${href === page ? ' aria-current="page"' : ''}>${label}</a>`).join('');
  let html = readFileSync(new URL('../public/0.8.0/' + page, import.meta.url), 'utf8');
  for (const [label, items] of [['Main navigation', main], ['More', more]]) {
    const start = `<nav aria-label="${label}">`;
    const i = html.indexOf(start), end = html.indexOf('</nav>', i);
    if (i < 0 || end < 0) throw Error(`Missing ${label} on ${page}`);
    html = html.slice(0, i + start.length) + links(items) + html.slice(end);
  }
  html = html.replace('class="release-version">0.8.0', 'class="release-version">0.9.0 preview')
    .replace('<main id="content">', '<main id="content" tabindex="-1">')
    .replace(/<link href="https:\/\/vektorflow\.org\/0\.8\.0\/[^"]*" rel="canonical"\/>/, '<meta name="robots" content="noindex">');
  if (page === 'index.html') {
    html = html.replace('<section class="next-step">', `<section class="chapter" id="quaternions">
<h2>Build a quaternion</h2>
<p>Use <code>num(w,x,y,z)</code> for the real part and the three imaginary components, in that order. This works even when <code>i</code>, <code>j</code> and <code>k</code> are variable names.</p>
<pre><code class="language-vkf">i:1
j:2
k:3
q:num(4,i,j,k)
:: q</code></pre>
<p>Output <samp>4 + i + 2j + 3k</samp></p>
</section>
<section class="next-step">`)
      .replace(/<p>For example, you can start with a measured spectrum,.*?<\/p>/,
        '<p><a href="syntax.html">Write your first program</a>, <a href="examples.html">explore the examples</a> or <a href="studio/index.html">open Studio</a> to inspect a plot.</p>');
  }
  if (page === 'compiler.html') {
    const start = html.indexOf('<div class="page-intro">');
    const end = html.indexOf('</article>', start);
    if (start < 0 || end < 0) throw Error('Missing compiler article');
    html = html.slice(0, start).replace(/<meta content="[^"]*" name="description"\/>/,
      '<meta content="How the VKF compiler rebuilds itself on Linux and WebAssembly." name="description"/>') + `<div class="page-intro">
<h1>The compiler</h1>
<p class="page-lead">The 0.9.0 preview compiler is written in Vektor Flow. It can compile its own source on Linux and WebAssembly.</p>
</div>
<section class="chapter" id="compiler">
<h2>How the compiler rebuilds itself</h2>
<p>A bootstrap starts with a working compiler, called the seed. It builds the next compiler from VKF source. That compiler then builds itself again from the same source.</p>
<h3>WebAssembly</h3>
<p>The first build uses a C++ seed. Once the VKF compiler is running, it emits a WebAssembly module for its own source. Running that module on the same source produces identical bytes.</p>
<h3>Linux x86-64</h3>
<p>The VKF compiler and a Linux code generator rebuild both tools from VKF source. The compiler emits WebAssembly as an intermediate step. The code generator turns it into native executables. Two successive native rebuilds produced byte-for-byte identical executables for both tools.</p>
</section>
<section class="chapter" id="verification">
<h2>What has been checked?</h2>
<p>Both builds passed the same 1,339 language tests, including 1,271 output checks and 68 diagnostics. The library and example gallery are still being checked separately.</p>
<p>The <a href="install.html#downloads">downloads</a> are for version 0.8.0. The earlier compiler grew from a Python parser into a C++ implementation.</p>
</section>` + html.slice(end);
  }
  if (page === 'performance.html') html = html.replace('The downloadable Linux, Windows and WebAssembly compilers',
    'The 0.8.0 Linux, Windows and WebAssembly compilers');
  if (page === 'examples.html') html = html.replace('VKF draws curves, surfaces and physical models from equations and data.',
    'These examples run with the 0.8.0 browser compiler. Testing with the 0.9.0 compiler is in progress.');
  if (page === 'install.html') html = html.replace('<h2>Downloads</h2>', '<h2>Downloads for 0.8.0</h2>');
  writeFileSync(join(output, page), html, {flag: 'wx'});
}
