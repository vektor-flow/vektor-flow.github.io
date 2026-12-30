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
    'physics.flow': ['Flow and heat transfer', 'Follow the motion and temperature of gases and liquids as they move between cells and exchange heat with solid surfaces.'],
    'physics.gravity': ['Gravity', 'Find the acceleration towards a mass. Add the contributions of several masses to build a field.'],
    'physics.electromagnetism': ['Electromagnetism', 'Calculate electric and magnetic fields and follow the motion of a charged particle.'],
    'physics.vibration': ['Vibration', 'Explore how mass, stiffness and damping change the motion of a solid.'],
    'physics.supported_contact': ['Sliding and rolling', 'Use this model when a wheel or ball stays on a surface and friction changes its speed and spin.'],
    'physics.rigid': ['3D mesh collisions', 'Simulate a moving convex solid and a fixed obstacle in the browser. Each mesh consists of vertices and triangular faces.']
  },
  'Text and data': {
    collections: ['Collections', 'Group named fields in a map or pass values through a queue.'],
    data: ['Data', 'The compiler reserves this namespace for data operations. Its public interface is still under review.'],
    regex: ['Regular expressions', 'Match text against a fixed pattern and retrieve captures by name or position.']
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
// rigid-body solver handles mesh preparation and runtime state.
const implementation = ['physics.preparation','physics.convex_preparation','physics.runtime'];
const unitVariants = ['physics.units.si','units','units.si'];

const lessons = {
  'physics.rigid': ['Track a tetrahedron', 'The tetrahedron moves at constant velocity with gravity off. Run two steps of 0.25 and 0.5 seconds and compare the center positions in metres.',
    `r:.physics.rigid
u:.units
v:[[0,0,0],[1,0,0],[0,1,0],[0,0,1]]
f:[[0,2,1],[0,1,3],[0,3,2],[1,2,3]]
p:[0.25,0.25,0.25]*u.m
q:[0,0,0,1]
z:[0,0,0]
a:r.body(v*u.m,f,1*u.kg,0.6,0.6,0.2,p,q,[2,-1,0.5]*u.m/u.s,z/u.s)
b:r.environment(v*u.m,f,1,1,1,[0,0,-10]*u.m,q)
s:r.prepare(a,b,z*u.m/u.s^2)
x:r.step(s,0.25*u.s)
:: x.position/u.m
y:r.step(x,0.5*u.s)
:: y.position/u.m
status:r.close(y)`],
  interpolation: ['Fade a light', 'Find the brightness halfway from 20 to 80. Change 0.5 to 0.25 to see the brightness a quarter of the way through the fade.',
    `i:.interpolation
:: i.lerp(20,80,0.5)`],
  collections: ['Read a score', 'Team B scored 8 and 12. Index 1 selects the second score. Try index 0 to see the first.',
    `c:.collections
:: c.map(a:5,b:[8,12]).b.1`],
  stat: ['Average wait time', 'Two customers waited 10 and 15 minutes. Their mean wait was 12.5 minutes. Add a third time and run the example again.',
    `s:.stat
:: s.mean([10,15])`],
  regex: ['Read a booking prefix', 'The pattern matches two capital letters followed by digits. The group named prefix captures the letters, so the program prints BK.',
    `r:.regex
:: r.match("BK2048","(?P<prefix>[A-Z]{2})([0-9]+)").prefix`],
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
  'physics.flow': ['Warm a fluid with a solid', 'A wall at 310 K heats a stationary fluid at 300 K. Over a quarter second, 5 joules move from the wall into the fluid. Their different heat capacities give different temperature changes. These are illustrative SI values.',
    `f:.physics.flow
gas:f.material(2,0,2,2,0)
cell:f.state(gas,2,[0,0],300)
h:f.conductance(gas.3,0.5,2,0.5)
hot:f.wall_flux(gas,cell,[1,0],310,h,0)
back:f.wall_flux(gas,cell,[-1,0],300,0,0)
next:f.advance(gas,cell,hot+back,0.25,1)
:: f.temperature(gas,next)
:: f.solid_temperature(310,2,hot.4,0.25)`],
  'physics.gravity': ['Double the distance', 'The vector points towards a mass of one billion kilograms. Doubling the distance reduces the acceleration to one quarter. The last argument sets the softening length to zero.',
    `g:.physics.gravity
a:g.acceleration([1,0],1000000000,0)
b:g.acceleration([2,0],1000000000,0)
:: a.0/b.0`],
  'physics.electromagnetism': ['Turn a charged particle', 'A magnetic field points along the z axis. A single time step rotates the velocity without changing its magnitude. Reverse the sign of the charge per mass to reverse the turn.',
    `e:.physics.electromagnetism
:: e.velocity_step([1,0,0],1,[0,0,0],[0,0,2],1)`],
  'physics.vibration': ['Change the bar length', 'Compare the first longitudinal resonance of two steel bars. Doubling the length halves the frequency. The output is the ratio of the two frequencies.',
    `v:.physics.vibration
short:v.bar(7850,200000000000.0,1,0.0001,0.001,1)
long:v.bar(7850,200000000000.0,2,0.0001,0.001,1)
:: v.frequency(short)/v.frequency(long)`],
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
  notes['lib-physics.vibration'] = '<p><a href="sound.html">Listen to the vibration</a> using a separate sound player.</p>';
  notes['lib-physics.flow'] = '<h2>Moving fluid</h2><p>Supply a face direction with two or three components. Use <code>flux</code> to compute what leaves one cell and enters the next. Multiply by face area, sum outward contributions and call <code>advance</code>. The caller supplies the mesh and stable time step. The current wall model handles stationary surfaces.</p>';
  notes['lib-physics'] = '<p>For collisions between balls, enable <code>p.rigid_collisions</code> in the world. For a solid described by vertices and faces, see <a href="lib-physics.rigid.html">3D mesh collisions</a>.</p>';
  notes['lib-physics.rigid'] = '<h2>Follow the motion</h2><p>The vertices in <code>v</code> and the face indices in <code>f</code> define both shapes. The fixed obstacle sits ten metres below the origin. Change the velocity in <code>body</code> to see how far the tetrahedron moves.</p><p>Pass the most recent state to <code>step</code>. Each step advances the same world, so an earlier state cannot restart it. Call <code>close</code> on the final state.</p>';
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
      return `<li><a href="${id}.html"><span>${title}</span><code>.${name}</code></a></li>`;
    });
    return `<section class="library"><h2>${group}</h2><ul>${items.join('')}</ul></section>`;
  });
  if (remaining.size) throw Error('Unlinked namespaces: '+[...remaining]);
  sections.core = 'stdlib';
  pages.core = ['Core', 'These operations are part of the language. You can use them without importing a module.',
    'Select characters', 'Positions start at zero. The pin occupies one position. Select both ends of a range, then swap them to read it backwards.',
    `label: "📍東京"
:: label.length()
:: label.0
:: label.(1..2)
:: label.(2..1)
:: label.slice(1,3)`];
  notes.core = '<p>Each position counts one Unicode scalar. A combining mark counts separately. A dot range includes its last position. The second argument to <code>slice</code> is the first position to leave out.</p><p>For byte offsets, use <code>str.bytes(label)</code>, <code>str.nextbyte(label,0)</code> and <code>str.byteslice(label,4,10)</code>. The label has three scalars and ten UTF-8 bytes.</p><h2>Values and operators</h2><pre><code>'+escape(programs['syntax.html#syntax-extra-values-and-types-0'])+'</code></pre><p>The result is <samp>42</samp>. Multiplication and powers are evaluated before addition.</p><h2>Control flow</h2><p>Use a match to choose a value. The final line of the match covers the remaining cases.</p><pre><code>'+escape(programs['syntax.html#syntax-example-12'])+'</code></pre>';
  topics.core = [['syntax','Functions and output','Define a function and print its result.'],['notation','Arrays and reductions','Select a diagonal and sum rows.'],['numbers','Number construction','Name the components of a quaternion.']];
  pages.stdlib = ['Standard Library', 'Start with Core for built-in features, or choose a library by subject. Some operations require a native host.'];
  notes.stdlib = '<section class="library"><h2>Core</h2><ul><li><a href="core.html">Built-in language features</a></li></ul></section>'+links.join('');
}
