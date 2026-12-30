// Rebuild the preview HTML from its own sources. No release package is mounted.
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';

const output = process.argv[2];
if (!output) throw Error('Supply an output directory');
mkdirSync(output, {recursive:true});
const programs = JSON.parse(readFileSync(new URL('../public/preview/0.9.0/programs.json', import.meta.url)));
const escape = text => text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const primary = {index:'Overview', syntax:'Syntax', stdlib:'Library', examples:'Examples', studio:'Studio'};
const more = {compiler:'Compiler', performance:'Verification', background:'Background'};
const quaternion = 'i:1\nj:2\nk:3\nq:num(4,i,j,k)\n:: q';
const pages = {
  index: ['Scientific programming in Vektor Flow',
    'Write equations, analyze data and plot the results in your browser. This preview runs a compiler written in Vektor Flow.',
    'Build a quaternion', 'Use num(w,x,y,z) for the real part and three imaginary components. Try changing i, j or k, then run the program.', quaternion],
  syntax: ['Syntax', 'Bind a value with a colon. Use :: to print an expression.',
    'Define a function', 'A number next to a variable multiplies it. Here 2x means 2 times x. Change the argument to see how the result changes.', programs['syntax.html#syntax-function-calculation']],
  stdlib: ['Standard library', 'Import a module by giving it a local name. Use that name to call a function.',
    'Solve a linear system', 'The rows of the calibration matrix describe two measurements. The solver recovers the two unknown values from the readings.', programs['stdlib.html#stdlib-linalg-solve']],
  examples: ['Examples', 'Explore the program sources. Some features are still in development. Unsupported programs show a diagnostic when you run them.',
    'Explore a program', 'Choose a source, edit it and run it locally.', programs['examples/stress/06.vkf']],
  studio: ['Studio', 'Edit a program and run it on this device. Choose a starting point or write your own.',
    'Working copy', 'Choose a program and change its parameters to explore the result.', programs['studio/curves.vkf']],
  compiler: ['The compiler', 'The 0.9.0 preview compiler can compile its own source on Linux and WebAssembly.',
    'How it rebuilds itself', 'A working compiler builds the next compiler from VKF source. That compiler reads the same source and repeats the build.'],
  performance: ['Verification', 'We check native and WebAssembly builds against the same 1,339 language tests.',
    'What the tests cover', 'The baseline includes 1,271 output checks and 68 diagnostics. Library coverage and browser examples are checked separately.'],
  background: ['Background', 'Vektor Flow brings mathematical notation and executable programs together.',
    'From a formula to a result', 'A single program can describe a measurement, compute a transformation and plot the result. Explore the syntax guide or try a program in Studio.']
};
for (const [page, [title, intro, heading, body, source]] of Object.entries(pages)) {
  const links = items => Object.entries(items).map(([id,label]) =>
    `<a href="${id}.html"${id === page ? ' aria-current="page"' : ''}>${label}</a>`).join('');
  const picker = page === 'examples' || page === 'studio';
  const details = {
    index: '<p>Expected output <samp>4 + i + 2j + 3k</samp></p>',
    compiler: '<h3>WebAssembly</h3><p>A C++ seed starts the first build. The VKF compiler then emits a WebAssembly module for its own source. Running that module on the same input produces identical bytes.</p><h3>Linux x86-64</h3><p>The compiler emits WebAssembly as an intermediate step. A code generator written in VKF turns it into native executables. Two successive native rebuilds produced identical executables for both tools.</p>',
    performance: '<h3>Browser checks</h3><p>The preview uses one self-hosted compiler. An unsupported program stops with a diagnostic. Check the result of your own program before relying on it.</p>',
    background: '<p><a href="syntax.html">Read the syntax guide</a> or <a href="studio.html">open Studio</a>.</p>'
  };
  const editor = source ? `<section class="editor" aria-label="Run Vektor Flow">
${picker ? '<label for="program">Program</label><select id="program"></select>' : ''}
<label for="source">VKF source</label>
<textarea spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" id="source" rows="${Math.min(18,Math.max(5,source.split('\n').length))}">${escape(source)}</textarea>
<div class="actions"><button id="run">Run</button><button id="reset">Reset</button></div>
<pre id="result" aria-live="polite">Ready</pre>
<canvas hidden width="960" height="480" aria-label="Program plot"></canvas>
</section><script type="module" src="app.mjs"></script>` : '';
  writeFileSync(join(output, page+'.html'), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escape(title)} · Vektor Flow</title><link rel="stylesheet" href="preview.css"><link rel="icon" href="data:,"></head>
<body><a class="skip" href="#content">Skip to content</a>
<header><a class="brand" href="index.html">Vektor Flow <span class="release-version">0.9.0 preview</span></a>
<details class="site-menu"><summary>Menu</summary><nav aria-label="Main">${links(primary)}</nav></details></header>
<main id="content" tabindex="-1"><h1>${escape(title)}</h1><p class="lead">${escape(intro)}</p>
<h2>${escape(heading)}</h2><p>${escape(body)}</p>${editor}${details[page] ?? ''}</main>
<footer><nav aria-label="More">${links(more)}</nav></footer>
<script type="module" src="menu.mjs"></script></body></html>\n`);
}
