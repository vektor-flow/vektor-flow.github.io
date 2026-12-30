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
    physics: ['Motion and collisions', 'Start with a world. Add a body, give it a velocity and advance the clock to find its new position.'],
    'physics.units': ['Physical units', 'Use one set of SI units for lengths, times, masses and forces. The compiler checks that the quantities you add have matching dimensions.'],
    'physics.optics': ['Light and polarization', 'Predict how much light reaches a detector after it passes through a filter.'],
    'physics.flow': ['Flow around a cylinder', 'Find the velocity at a point in a steady, two-dimensional flow around a circular cylinder. This model assumes an incompressible fluid with no viscosity.'],
    'physics.supported_contact': ['Sliding and rolling', 'Use this model when a wheel or ball stays on a surface and friction changes its speed and spin.'],
    'physics.rigid': ['3D mesh collisions', 'Use this native interface when the shape of a solid matters, for example when a die tumbles onto a table.']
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

// Keep the full compiler inventory, but teach one default units path. The
// native rigid-body wrapper handles mesh preparation and runtime state.
const implementation = ['physics.preparation','physics.convex_preparation','physics.runtime'];
const unitVariants = ['physics.units.si','units','units.si'];

const lessons = {
  physics: ['Move a body', 'The body starts at (1, 0) and travels two units per second to the right. After three seconds, its position is (7, 0). Try changing the duration.',
    `p:.physics
w:p.World()
w.add(p:[1,0],v:[2,0])
w.step(3)
:: w.p`],
  'physics.units': ['Convert centimetres to metres', 'Multiply by a unit to make a length. Divide by the unit you want to display. The same length prints as 1.5 metres and 150 centimetres.',
    `u:.physics.units
length:150*u.cm
:: length/u.m
:: length/u.cm`],
  'physics.optics': ['Turn a polarizer', 'The beam starts with two units of power. An aligned filter passes both. Turn it by a quarter of π radians (45 degrees) and the detector reads one.',
    `o:.physics.optics
m:.math
beam:o.linear(2,0)
:: o.detector(o.polarizer(beam,0))
:: o.detector(o.polarizer(beam,m.pi/4))`],
  'physics.flow': ['Compare two points', 'Water approaches at 4 m/s. The cylinder has a radius of 1 m and sits at the origin. At (2, 0) the speed is 3 m/s. At (0, 2) it is 5 m/s. Each result gives the horizontal and vertical components.',
    `f:.physics.flow
:: f.cylinder_velocity([2,0],1,4)
:: f.cylinder_velocity([0,2],1,4)`],
  'physics.supported_contact': ['When does sliding stop?', 'A wheel of radius 1 m starts at 3 m/s with no spin. After one second the centre moves at 2 m/s and the wheel turns at 2 rad/s. The rim speed now matches the travel speed.',
    `c:.physics.supported_contact
u:.physics.units
v:3*u.m/u.s
zero:0*u.rad/u.s
r:c.advance(1*u.kg,0.5*u.kg*u.m^2,1*u.m,
    10*u.N,0*u.N,v,zero,zero,1*u.s,
    0.6,0.5,0,0*u.m,0,0*u.m)
:: r.v/(u.m/u.s)
:: r.omega/(u.rad/u.s)`]
};

export function addLibrary({pages, sections, notes, topics, programs, escape}) {
  const remaining = new Set(Object.keys(catalog));
  for (const name of [...implementation,...unitVariants]) {
    if (!remaining.delete(name)) throw Error('Review library classification: '+name);
  }
  notes['lib-physics'] = '<p>For collisions between balls, enable <code>p.rigid_collisions</code> in the world. For a solid described by vertices and faces, see <a href="lib-physics.rigid.html">3D mesh collisions on a native host</a>.</p>';
  notes['lib-physics.rigid'] = '<h2>Native host required</h2><p>The browser preview cannot run mesh simulations. For simple motion or collisions between balls, use <a href="lib-physics.html">a physics world</a>.</p><h2>Model a die and a table</h2><ol><li>Describe the moving die with <code>body</code>, using its vertices, triangular faces, mass and initial motion.</li><li>Describe the stationary table with <code>environment</code>.</li><li>Call <code>prepare</code> with the die, the table and gravity. It checks the geometry and creates the simulation state.</li><li>Pass the state and a duration to <code>step</code>. Read the new position and orientation, then use the returned state for the next step.</li></ol>';
  notes['lib-physics.supported_contact'] = '<h2>Read the inputs</h2><p>The first line of <code>advance</code> gives mass, moment of inertia and radius. The next gives support force, drive force, speed, rotation, spin and duration. The final line sets static and sliding friction to 0.6 and 0.5, then disables rolling and spin resistance.</p>';
  const links = Object.entries(groups).map(([group, entries]) => {
    const items = Object.entries(entries).map(([name, [title, description]]) => {
      if (!remaining.delete(name)) throw Error('Missing or duplicate namespace: '+name);
      const id = 'lib-'+name;
      sections[id] = 'stdlib';
      pages[id] = [title, description, ...(lessons[name] ?? pages[id]?.slice(2) ?? [])];
      const members = catalog[name];
      notes[id] = (notes[id] ?? '') + `<p class="module"><code>.${name}</code></p>`;
      if (members.length) {
        notes[id] += `<h2>Reference</h2><p>Entries without parameters show the name only. Support varies by target.</p>
<ul class="members">${members.map(sig => `<li><code>${escape(sig)}</code></li>`).join('')}</ul>`;
      }
      if (name === 'physics.rigid') return '';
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
