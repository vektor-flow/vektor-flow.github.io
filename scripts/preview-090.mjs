// Rebuild the preview HTML from its own sources. No release package is mounted.
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {addLibrary} from './library-090.mjs';
import {join} from 'node:path';

const output = process.argv[2];
if (!output) throw Error('Supply an output directory');
mkdirSync(output, {recursive:true});
const programs = JSON.parse(readFileSync(new URL('../public/preview/0.9.0/programs.json', import.meta.url)));
const escape = text => text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const primary = {syntax:'Learn', stdlib:'Standard Library', examples:'Examples', studio:'Studio', compiler:'Compiler', background:'Design'};
const sections = {sound:'examples',bootstrap:'compiler', optimization:'compiler', performance:'compiler', notation:'background', numbers:'background'};
const pages = {
  sound: ['Sound embedding', 'Turn a series of numbers into audio. The player reads 24,000 samples per second and adjusts the volume for listening.',
    'Listen to a vibrating steel bar', 'Press Run, then Play. Change the length in the last line from 2 metres to 4 and run again. The pitch drops by an octave. The simulation prints velocity and the player converts it to sound.',
    `v:.physics.vibration
simulate(length:num):
    bar:v.bar(7850,200000000000.0,length,0.0001,0.001,1)
    matrix:v.transition(bar,1/24000)
    motion:[0.0,1.0]
    i:0
    i<24000?>
        :: motion.1
        .motion:v.step(matrix,motion,0)
        .i+:1
    0
simulate(2)`],
  index: ['Vektor Flow', 'A scientific programming language for equations, data and plots. Try a calculation in your browser.',
    'How high does the ball go?', 'A ball leaves the ground at 20 metres per second. With gravity rounded to 10 metres per second squared, this program gives its height after one second. Change 1 to 2 and run it again.',
    'height(t): 20t - 5t^2\n:: height(1)'],
  syntax: ['Learn Vektor Flow', 'Start with a function, run it and change the input.',
    'Read a formula', 'The colon gives the function its definition. In the expression, 2x means 2 times x and ^ means “raised to the power of”. The last line prints the result.',
    programs['syntax.html#syntax-function-calculation']],
  'lib-linalg': ['Linear algebra', 'Work with matrices and vectors. Solve equations, factor a matrix or inspect a residual.',
    'Solve two equations', 'The first line names the linear algebra library la. Each row of the matrix gives the coefficients of one equation. The readings give the two right-hand sides.',
    programs['stdlib.html#stdlib-linalg-solve']],
  examples: ['Examples', 'Choose a program, edit the source and run it here.',
    'Two waves', 'The starting program draws sine in red and cosine in blue. Try changing the frequency of one wave. Sources marked “In development” still need preview support.', programs['examples/stress/06.vkf']],
  studio: ['Studio', 'Write and run VKF on this device.',
    'Working copy', 'Choose a starting point or replace the text. Reset restores the selected program.', programs['studio/curves.vkf']],
  compiler: ['The compiler', 'The compiler is a VKF program. It can compile its own source for WebAssembly and Linux.',
    'What happens when you press Run?', 'The browser compiles your program to WebAssembly on this device. It runs the result and displays the numbers or plot. If compilation fails, you see the diagnostic.'],
  background: ['Language design', 'Why put equations, data and plots in the same language?',
    'Keep the model in view', 'A scientist might write a formula on paper, translate it into loops and then copy the results into a plotting tool. In VKF, a formula can name a function, act on a set of measurements and supply points to a plot.'],
  numbers: ['Four numbers, one rotation', 'A quaternion stores a real part and three imaginary components. Unit quaternions can describe rotations in three dimensions.',
    'Build a quaternion', 'Here i, j and k are ordinary variable names. The four arguments to num give the real part followed by the coefficients of the three imaginary axes.',
    'i:1\nj:2\nk:3\nq:num(4,i,j,k)\n:: q'],
  notation: ['Reading indexed expressions', 'An index tells you which part of a calculation changes and which part stays fixed.',
    'Where did the transfers go?', 'Each row represents a sender and each column a receiver. The first expression sums over receivers. The second selects entries where sender and receiver coincide.',
    programs['syntax.html#more-example-1']],
  bootstrap: ['How the compiler builds itself', 'Self-hosting means the compiler can translate the VKF source that defines the compiler itself.',
    'Start with a seed', 'The first build needs an existing compiler. A C++ seed produces the first working compiler from the VKF source. That compiler can now build its successor.'],
  optimization: ['Choosing an optimization', 'A smaller program and a faster program can require different decisions. The best choice can also depend on where the code runs.',
    'A loop is a useful example', 'Repeating a loop body several times in the compiled program can reduce the number of branches. It also adds instructions. The saved work may justify those extra bytes on one target and cost time on another.'],
  performance: ['How we verify VKF', 'We check language behavior, repeatability and browser support separately.',
    'Language behavior', 'The baseline has 1,339 cases. For 1,271 programs we compare printed output. For 68 invalid inputs we check the diagnostic. The same cases run on Linux and WebAssembly.']
};
// Each topic has one short introduction. Longer explanations have their own URLs.
const topics = {
  index: [['syntax','Learn the syntax','Read your first function.'],['examples','Explore examples','Edit a plot and run it.'],['background','Language design','See why VKF uses mathematical notation.'],['compiler','Inside the compiler','Follow a program from source to execution.']],
  syntax: [['lib-linalg','Use a library','Solve two equations together.'],['notation','Work with arrays','Sum rows and select a diagonal.']],
  'lib-linalg': [['notation','Read indexed data','See how indices select and combine values.'],['studio','Open Studio','Try your own system of equations.']],
  background: [['notation','Indices instead of nested loops','Follow a small table of transfers.'],['numbers','Numbers for rotations','Build a quaternion from four components.'],['lib-linalg','Why modules have local names','See where a solver comes from.'],['examples','From formulas to plots','Compare two waves in one view.'],['compiler','A compiler written in VKF','See how the language builds its own tools.']],
  compiler: [['bootstrap','Self-hosting and native code','Trace the seed, WebAssembly and Linux builds.'],['optimization','Optimization research','Explore a shared model with separate target predictions.'],['performance','Verification','See what we test and what remains open.']],
  bootstrap: [['performance','Reproducibility checks','Learn what matching bytes establish.']],
  optimization: [['performance','What counts as evidence?','Compare program results before comparing speed.']],
  performance: [['examples','Try the preview','Find programs that run today.']],
  notation: [['examples','Plot a formula','See indexed values become a curve.']]
};
const notes = {
  examples: '<p><a href="sound.html">Listen to a simulation</a></p>',
  sound: '<p>See <a href="lib-physics.vibration.html">Vibration</a> for the mechanical model. Playback uses a velocity pickup and does not model sound propagation through the air.</p>',
  index: '<p>The initial result is <samp>15</samp> metres. At two seconds the ball reaches its peak of <samp>20</samp> metres.</p>',
  syntax: '<p>For <code>f(3)</code>, the two terms are 6 and 36. You should see <samp>42</samp>. Try <code>f(2)</code> for <samp>20</samp>.</p><h2>Name a value</h2><p>Replace the last line with the two lines below. A single colon binds the name. A double colon prints the result.</p><pre><code>input: 3\n:: f(input)</code></pre>',
  'lib-linalg': '<p>The solution is <samp>[2, 3]</samp>. Check the first row by adding 2 and twice 3 to get 8. The prefix in <code>la.solve</code> tells you which module provides the solver.</p>',
  numbers: '<p>The result is <samp>4 + i + 2j + 3k</samp>. Change the value of j to see which coefficient changes. This example constructs a general quaternion. It has not been normalized to represent a rotation.</p>',
  notation: '<h2>Read the two results</h2><p>In <code>sum_j(transfers_ij)</code>, the index <code>j</code> disappears when you add across columns. The three row totals are <samp>[15, 23, 20]</samp>.</p><p>In <code>transfers_ii</code>, both positions use the same index. The diagonal is <samp>[12, 18, 15]</samp>. Change the 2 in the first row to 7. Only the first total should change.</p>',
  bootstrap: '<h2>Rebuild in WebAssembly</h2><p>Run the new compiler on the same VKF source. It emits another WebAssembly module. Repeat the build and compare the modules byte for byte. Once the first module exists, these builds no longer call the seed.</p><h2>Build native tools on Linux</h2><p>A second program written in VKF translates WebAssembly into Linux x86-64 executables. Build the compiler and the translator, then use those native tools to rebuild both. These later stages run without a WebAssembly engine.</p>',
  optimization: '<h2>An experiment with shared neurons</h2><p>A small network written in VKF uses the frequency of loops and indexed accesses to describe code. One shared neuron feeds two predictions. One estimates which setting will run faster on Linux, the other does the same for WebAssembly.</p><h2>How to test the idea</h2><p>The shared model and two independent models pass synthetic training checks. We still need to time the same workloads on both targets and compare predictions on programs the models have never seen. A speed advantage remains unproven. The experiment leaves compiler defaults unchanged.</p>',
  performance: '<h2>Repeatable builds</h2><p>Successive rebuilds must produce identical bytes for each target. That tells us the build repeats. The language tests check whether the programs it produces behave correctly.</p><h2>Browser support</h2><p>The gallery groups programs by whether they ran in Chromium. A run alone cannot establish that every number or image is correct. The preview currently draws 2D line plots.</p>'
};
addLibrary({pages, sections, notes, topics, programs, escape});
// The live LaTeX example. Its engine and files come from scripts/latex-090.mjs.
sections['lib-latex'] = 'stdlib';
pages['lib-latex'] = ['Live LaTeX', 'Type in the code and the page follows almost at once. The TeX engine is written in VKF and runs in your browser.'];
notes['lib-latex'] = `<link rel="stylesheet" href="latex/page.css"><section class="live-tex" aria-label="Live LaTeX">
<div class="bar"><label>Paper <select><option value="sample2e.tex">Lamport · LaTeX example</option><option value="pendulum.tex">TikZ drawing test</option><option value="long">Speed test · 150 sections</option></select></label><span class="count"></span><span class="time"></span></div>
<div class="split"><div class="code"><pre aria-hidden="true"></pre><textarea aria-label="LaTeX code" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off"></textarea></div><div class="pages"><div class="tools" role="group" aria-label="PDF viewer">
<button class="prev" title="Previous page" aria-label="Previous page" disabled>‹</button>
<label class="number"><input aria-label="Page number" inputmode="numeric" value="1" disabled><span>/</span><span class="total">–</span></label>
<button class="next" title="Next page" aria-label="Next page" disabled>›</button>
<button class="minus" title="Zoom out" aria-label="Zoom out" disabled>−</button>
<button class="plus" title="Zoom in" aria-label="Zoom in" disabled>+</button>
<button class="fit" title="Reset rotation and fit width" aria-label="Reset rotation and fit width" disabled><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3 4v16M21 4v16M6 12h12m-9-3-3 3 3 3m6-6 3 3-3 3"/></svg></button>
<button class="pdf" title="Save full PDF" aria-label="Save full PDF" disabled><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></svg>PDF</button>
</div>
<canvas aria-label="Typeset pages"></canvas><p class="note" hidden></p></div></div>
</section>
<h2>Read along</h2><p>Start with Leslie Lamport’s <a href="latex/sample2e.tex">standard LaTeX example</a>. Tap the code to edit it. Drag with one finger to move the paper. Pinch to zoom or twist to rotate. The view snaps at each quarter turn. Enter a page number to jump there, or choose PDF to save the whole document.</p>
<h2>The time shown</h2><p>The clock starts when your browser reports the change and stops when the graphics card has drawn it. Changes inside a drawing take longer, because the whole drawing is typeset again.</p>
<h2>What works today</h2><p>The pages show text, mathematics, tables and TikZ line drawings. Images and colour gradients are not shown yet. You can load common packages such as <code>booktabs</code>, <code>geometry</code>, <code>hyperref</code> and <code>pgfplots</code>. The pages need a browser with WebGPU.</p>
<p><a href="latex/NOTICE.txt">Licences of the included TeX files and fonts</a></p>
<script>window.Prism={manual:true}</script><script src="latex/prism-core.js"></script><script type="module" src="latex/page.mjs"></script>`;
notes.stdlib = notes.stdlib.replace('<h2>Graphics and interaction</h2><ul>', '$&<li><a href="lib-latex.html"><span>Live LaTeX</span><code>LaTeX</code></a></li>');
if (!notes.stdlib.includes('lib-latex.html')) throw Error('Live LaTeX is not linked');
for (const [page, [title, intro, heading, body, source]] of Object.entries(pages)) {
  const links = Object.entries(primary).map(([id,label]) =>
    `<a href="${id}.html"${id === page ? ' aria-current="page"' : id === sections[page] ? ' aria-current="location"' : ''}>${label}</a>`).join('');
  const parent = sections[page];
  const crumb = parent ? `<a class="parent" href="${parent}.html">${primary[parent]}</a>` : '';
  const related = topics[page] ? `<ul class="topics">${topics[page].map(([id,label,description]) =>
    `<li><a href="${id}.html">${label}</a><span>${description}</span></li>`).join('')}</ul>` : '';
  const picker = page === 'examples' || page === 'studio';
  const editor = source ? `<section class="editor" aria-label="Run Vektor Flow">
${picker ? '<label for="program">Program</label><select id="program"></select>' : ''}
<label for="source">VKF source</label>
<textarea spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" id="source" rows="${Math.min(18,Math.max(5,source.split('\n').length))}">${escape(source)}</textarea>
<div class="actions"><button id="run">Run</button><button id="reset">Reset</button></div>
<pre id="result" aria-live="polite">Ready</pre>${page === 'sound' ? '<button hidden id="play-sound">Play</button>' : ''}
<canvas hidden width="960" height="480" aria-label="Program plot"></canvas>
</section><script type="module" src="app.mjs"></script>` : '';
  writeFileSync(join(output, page+'.html'), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${page === 'index' ? 'Vektor Flow · Scientific programming' : escape(title)+' · Vektor Flow'}</title>
<meta name="description" content="${escape(intro).replaceAll('"','&quot;')}"><link rel="stylesheet" href="preview.css"><link rel="icon" href="data:,"></head>
<body><a class="skip" href="#content">Skip to content</a>
<header><a class="brand" href="index.html"${page === 'index' ? ' aria-current="page"' : ''}>Vektor Flow <span class="release-version">0.9.0 preview</span></a>
<details class="site-menu"><summary>Menu</summary><nav aria-label="Main">${links}</nav></details></header>
<main id="content" tabindex="-1">${crumb}<h1>${escape(title)}</h1><p class="lead">${escape(intro)}</p>
${heading ? `<h2>${escape(heading)}</h2><p>${escape(body)}</p>` : ''}${editor}${notes[page] ?? ''}${related}</main>
<footer><nav aria-label="More"><a href="index.html">Overview</a><a href="performance.html">Verification</a></nav></footer>
<script type="module" src="menu.mjs"></script></body></html>\n`);
}
