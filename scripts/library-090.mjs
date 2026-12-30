import {readFileSync} from 'node:fs';

const catalog = JSON.parse(readFileSync(new URL('./library-090.json', import.meta.url)));
const groups = {
  'Math and data analysis': {
    math: ['Mathematics', 'Evaluate functions such as sine, the natural logarithm and the square root.'],
    linalg: ['Linear algebra', 'Work with matrices and vectors. Solve equations, factor a matrix or inspect a residual.'],
    stat: ['Statistics', 'Summarize a sample with a median, a percentile or a measure of spread.'],
    random: ['Random numbers', 'Choose a seed to repeat a sequence or draw samples from a uniform or normal distribution.'],
    symbolic: ['Symbolic mathematics', 'Keep variables in a formula while you differentiate it, then substitute values to evaluate the result.'],
    synapse: ['Neural networks', 'Combine activation functions, losses and gradient updates to train a model.']
  },
  Interpolation: {
    interpolation: ['Interpolation', 'Estimate values between known points using a line, a curve or a surface.'],
    'interpolation.polynomial': ['Polynomial curves', 'Prepare controls for a Bézier or Hermite curve and sample the result.'],
    'interpolation.tensor': ['Tensor product surfaces', 'Arrange control points along two axes to evaluate a surface patch.']
  },
  Physics: {
    physics: ['Physical models', 'Describe bodies, forces, moments of inertia and motion over time.'],
    'physics.flow': ['Fluid flow', 'Calculate the velocity and acceleration of a fluid moving around a cylinder.'],
    'physics.optics': ['Optics', 'Follow the polarization of light through filters and across material boundaries.'],
    'physics.rigid': ['Rigid bodies', 'Prepare a body and its environment, then advance the simulation by a time step.'],
    'physics.supported_contact': ['Supported contact', 'Model how friction affects sliding and rolling on a supporting surface.'],
    'physics.preparation': ['Tetrahedra', 'Prepare a tetrahedral body from its vertices and physical properties.'],
    'physics.convex_preparation': ['Convex bodies', 'Check the vertices, edges and supporting planes of a closed convex mesh.'],
    'physics.runtime': ['Physics runtime', 'The native host manages the state of a running physics session. The browser preview does not provide that host.']
  },
  Units: {
    'physics.units': ['Physical units', 'The default physical unit catalog uses the International System of Units (SI).'],
    'physics.units.si': ['SI units', 'The SI catalog includes metres, seconds, kilograms and derived units such as newtons and joules.'],
    units: ['Unit compatibility name', 'An alternative name for the default catalog in .physics.units.'],
    'units.si': ['SI compatibility name', 'An alternative name for the SI catalog in .physics.units.si.']
  },
  'Text and data': {
    collections: ['Collections', 'Group named fields in a map or pass values through a queue.'],
    data: ['Data', 'The compiler reserves this namespace for data operations. Its public interface is still under review.'],
    regex: ['Regular expressions', 'Match text against a fixed pattern and retrieve captures by name or position.'],
    utf8: ['UTF-8 text', 'Measure byte length, find the next character boundary or extract a slice.']
  },
  'Graphics and interaction': {
    ui: ['User interface', 'Set the display mode for a visual program. The available modes depend on the host.'],
    'ui.viewport': ['Viewports', 'Add data to a view, configure a frame and display it. This browser preview draws 2D lines.'],
    'ui.colormaps': ['Colour maps', 'Choose how a range of data values maps to colours when adding a layer to a view.'],
    events: ['Events', 'An interactive host delivers events such as input changes. Event support depends on the target.'],
    screen: ['Screen', 'Screen information comes from the display host. Availability depends on the target.']
  },
  'System and execution': {
    io: ['Input and output', 'Read or write text and bytes. Browser programs cannot access files on your device.'],
    system: ['System information', 'Inspect the operating system, processor count and environment supplied by the host.'],
    time: ['Time', 'Read a clock, measure elapsed time or format a timestamp. Clock access depends on the host.'],
    command: ['Commands', 'A native host can start an executable or a shell command. The browser preview cannot run system commands.'],
    concurrent: ['Concurrency', 'Coordinate workers using queues, broadcasts and shared state on a supported host.'],
    errors: ['Errors', 'Distinguish failures such as invalid values, type errors and missing files using compiler-defined error types.']
  }
};

export function addLibrary({pages, sections, notes, topics, programs, escape}) {
  const remaining = new Set(Object.keys(catalog));
  const links = Object.entries(groups).map(([group, entries]) => {
    const items = Object.entries(entries).map(([name, [title, description]]) => {
      if (!remaining.delete(name)) throw Error('Missing or duplicate namespace: '+name);
      const id = 'lib-'+name;
      sections[id] = 'stdlib';
      pages[id] = [title, description, ...(pages[id]?.slice(2) ?? [])];
      const members = catalog[name];
      notes[id] = (notes[id] ?? '') + `<p class="module"><code>.${name}</code></p>`;
      if (members.length) {
        notes[id] += `<h2>Reference</h2><p>Entries without parameters show the name only. Support varies by target.</p>
<ul class="members">${members.map(sig => `<li><code>${escape(sig)}</code></li>`).join('')}</ul>`;
      }
      return `<li><a href="${id}.html"><span>${title}</span><code>.${name}</code></a></li>`;
    });
    return `<section class="library"><h2>${group}</h2><ul>${items.join('')}</ul></section>`;
  });
  if (remaining.size) throw Error('Unlinked namespaces: '+[...remaining]);
  sections.core = 'stdlib';
  pages.core = ['Core', 'These operations are part of the language. You can use them without importing a module.',
    'Values and operators', 'Bind a number with a colon, combine values with arithmetic operators and print an expression with a double colon.', programs['syntax.html#syntax-extra-values-and-types-0']];
  notes.core = '<p>The result is <samp>42</samp>. Multiplication and powers are evaluated before addition.</p><h2>Control flow</h2><p>Use a match to choose a value. The final line of the match covers the remaining cases.</p><pre><code>'+escape(programs['syntax.html#syntax-example-12'])+'</code></pre>';
  topics.core = [['syntax','Functions and output','Define a function and print its result.'],['notation','Arrays and reductions','Select a diagonal and sum rows.'],['numbers','Number construction','Name the components of a quaternion.']];
  pages.stdlib = ['Standard Library', 'Start with Core for built-in features, or choose a library by subject. Some operations require a native host.'];
  notes.stdlib = '<section class="library"><h2>Core</h2><ul><li><a href="core.html">Built-in language features</a></li></ul></section>'+links.join('');
}
