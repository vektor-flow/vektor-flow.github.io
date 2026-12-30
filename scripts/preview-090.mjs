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
  if (page === 'install.html') html = html.replace('<h2>Downloads</h2>', '<h2>Downloads for 0.8.0</h2>');
  writeFileSync(join(output, page), html, {flag: 'wx'});
}
