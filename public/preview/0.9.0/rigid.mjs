// Convex SI inputs for the existing persistent WASM world transport.
export function meshProperties(vertices, faces, mass) {
  const count = vertices.length;
  if (count < 4 || faces.length < 4 || count * faces.length > 1e7 ||
      !Number.isFinite(mass) || mass <= 0 ||
      vertices.some(v => v.length !== 3 || !v.every(Number.isFinite)) ||
      new Set(vertices.map(v => v.join(','))).size !== count)
    throw new RangeError('Invalid convex mesh or mass');
  const sub = (a,b) => a.map((x,i) => x-b[i]);
  const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  // Accumulate around a local origin so translating the mesh cannot dominate inertia.
  const axes = [0,1,2], first = [0,0,0], second = axes.map(() => [0,0,0]);
  const origin = vertices[0].map((x,i) => x+vertices.reduce((s,v) => s+(v[i]-x),0)/count);
  const local = vertices.map(v => sub(v,origin));
  const edges = new Map(), used = new Set();
  let volume = 0;
  for (const face of faces) {
    if (face.length !== 3 || new Set(face).size !== 3 ||
        face.some(k => !Number.isInteger(k) || k < 0 || k >= count))
      throw new RangeError('Invalid convex face indices');
    for (const i of axes) {
      const u = face[i], v = face[(i+1)%3];
      used.add(u);
      const key = Math.min(u,v)*count+Math.max(u,v);
      edges.set(key,(edges.get(key) || 0)+1);
    }
    const [a,b,c] = face.map(k => local[k]);
    const n = cross(sub(b,a),sub(c,a)), depth = -dot(a,n);
    if (!Number.isFinite(depth) || !depth ||
        local.some(v => dot(n,sub(v,a))/depth < -128*Number.EPSILON))
      throw new RangeError('Invalid convex supporting plane');
    const dv = Math.abs(depth)/6, sum = axes.map(i => a[i]+b[i]+c[i]);
    volume += dv;
    for (const i of axes) {
      first[i] += dv*sum[i]/4;
      for (const j of axes)
        second[i][j] += dv*(sum[i]*sum[j]+a[i]*a[j]+b[i]*b[j]+c[i]*c[j])/20;
    }
  }
  if (used.size !== count || [...edges.values()].some(n => n !== 2) ||
      !Number.isFinite(volume) || volume <= 0)
    throw new RangeError('Closed convex mesh required');
  const center = first.map(x => x/volume);
  const cov = second.map((row,i) => row.map((x,j) => x/volume-center[i]*center[j]));
  const inertia_tensor = cov.map((row,i) => row.map((x,j) => mass*(i === j ?
    cov[(i+1)%3][(i+1)%3]+cov[(i+2)%3][(i+2)%3] : -x)));
  const center_of_mass = center.map((x,i) => x+origin[i]);
  if (![...center_of_mass,...inertia_tensor.flat()].every(Number.isFinite))
    throw new RangeError('Nonfinite mesh properties');
  return {mass,volume,center_of_mass,inertia_tensor,geometry:{vertices,faces}};
}

// Keep a shared prefix per branch, never a full copy of every prior history.
// Solver storage is private to this guest and may grow during the call.
function replayState(module, description, history) {
  const count = history?.count ?? 0;
  if (count > 1000000) throw new RangeError('Rigid replay history too long');
  const bytes = 8*(description.length+count+15);
  const base = module._malloc(bytes);
  if (!base || base%8 || base+bytes > module.HEAPU8.length)
    throw new RangeError('Rigid replay allocation failed');
  try {
    const durations = base/8+description.length, output = durations+count;
    module.HEAPF64.set(description,base/8);
    for (let node=history;node;node=node.parent)
      module.HEAPF64[durations+node.count-1] = node.dt;
    module.ccall('vkf_normal_physics_replay_si',null,Array(5).fill('number'),
      [base,description.length,durations*8,count,output*8]);
    return module.HEAPF64.slice(output,output+15);
  } finally { module._free(base); }
}

export function bindRigidMesh(world, packNormalSessionInput, memory, packReplay, replay) {
  const handles = new Map(), views = [[20,0,32],[40,3,3],[44,6,4],[48,10,3],[52,13,3],[56,16,16]];
  const replayViews = [[20,2,3],[24,5,4],[28,9,3],[32,12,3]];
  let sequence = 0;
  return function mesh(op, frame, argc, reserved) {
    const required = [0,10,7,3,2,1,10,2][op];
    if (!required || reserved || argc < required || argc > required+(op<3?2:0))
      throw new TypeError('Invalid rigid mesh request');
    const data = new DataView(memory().buffer);
    const ptr = p => data.getUint32(p,true);
    const put = (p,x) => data.setUint32(p,x,true);
    const real = p => {
      const x = data.getFloat64(p,true);
      if (!Number.isFinite(x) || data.getFloat64(p+8,true) !== 0)
        throw new RangeError('Expected finite real mesh value');
      return x;
    };
    const number = (p,x) => {
      data.setFloat64(p,x,true);
      data.setFloat64(p+8,0,true);
    };
    const args = Array.from({length:argc},(_,i) => {
      const slot = frame+i*24, width = data.getInt32(slot,true);
      if (width === 0) return real(slot+8);
      const p = ptr(slot+8);
      if (width === -3) return p;
      if (width < 1 || width > 4095) throw new RangeError('Invalid mesh width');
      if ((op < 3 || op === 6) && i < 2) {
        if (width%3) throw new RangeError('Expected mesh triples');
        return Array.from({length:width/3},(_,k) =>
          [real(p+48*k),real(p+48*k+16),real(p+48*k+32)]);
      }
      return Array.from({length:width},(_,k) => real(p+k*16));
    });
    let description;
    if (op < 3 || op === 6) {
      // Replay has one friction coefficient for both static and dynamic contact.
      const gravity = op === 6 ? args.pop() : null;
      if (op === 6) args.splice(4,0,args[3]);
      if (op === 2) {
        args.splice(2,0,1);
        args.splice(8,0,[0,0,0],[0,0,0]);
      }
      const [points,faces,mass,mu_s,mu_d,restitution,position,orientation,velocity,omega,
        rolling_friction=0,spinning_friction=0] = args;
      if (!(mu_s >= mu_d && mu_d >= 0 && restitution >= 0 && restitution <= 1 &&
            rolling_friction >= 0 && spinning_friction >= 0))
        throw new RangeError('Invalid rigid contact material');
      const geometry = {...meshProperties(points,faces,mass),material:{mu_s,mu_d,restitution}};
      const initial = {position,orientation,velocity,omega};
      if (op < 3) {
        handles.set(++sequence,{op,value:{geometry,initial,rolling_friction,spinning_friction}});
        put(frame,sequence);
        return frame;
      }
      description = packReplay({geometry,initial,gravity},[]).description;
    }
    const lookup = (address,kind) => {
      const entry = handles.get(ptr(address));
      if (entry?.op !== kind) throw new TypeError('Invalid or closed rigid resource');
      return entry.value;
    };
    const edited = (p,state,fields) => fields.some(([offset,start,n]) => {
      const base = ptr(p+offset);
      for (let k=0;k<n;k++) if (real(base+k*16) !== state[start+k]) return true;
      return false;
    });
    let id,state,history = null;
    if (op >= 6) {
      if (op === 7) {
        const [p,dt] = args, previous = lookup(p,6);
        if (real(p+4) !== previous.state[1] || edited(p,previous.state,replayViews))
          throw new RangeError('Edited rigid replay snapshot');
        if (dt < 0) throw new RangeError('Expected nonnegative rigid duration');
        description = previous.description;
        history = previous.history;
        if (dt > 0) history = {dt,parent:history,count:(history?.count ?? 0)+1};
      }
      state = replay(description,history);
      if (state.length !== 15 || state[0] || !state.every(Number.isFinite))
        throw new RangeError('Invalid rigid replay result');
      id = ++sequence;
      handles.set(id,{op:6,value:{description,history,state}});
    } else if (op === 3) {
      const request = {body:lookup(args[0],1),environment:lookup(args[1],2),gravity:args[2]};
      const {status,resource} = world.open(packNormalSessionInput(request));
      if (status) throw new RangeError('Invalid or unsupported rigid mesh pair');
      id = ++sequence;
      handles.set(id,{op:3,value:resource});
      state = world.snapshot(resource);
    } else {
      const [p,dt] = args, resource = lookup(p,3);
      id = ptr(p);
      const current = world.snapshot(resource);
      if (current[0] || real(p+4) !== current[1] || real(p+24) !== current[2] ||
          edited(p,current,views)) throw new RangeError('Invalid or stale rigid state');
      if (op === 5) {
        handles.delete(id);
        return world.closeSession(resource);
      }
      state = world.advance(resource,current[1],dt);
    }
    if (state[0] || !state.every(Number.isFinite)) throw new RangeError('Rigid solver failed');
    put(frame,id);
    number(frame+4,state[1]);
    if (op < 6) number(frame+24,state[2]);
    for (const [offset,start] of op >= 6 ? replayViews : views) put(frame+offset,frame+64+start*16);
    state.forEach((value,i) => number(frame+64+i*16,value));
    return frame;
  };
}

// The package owner supplies its own reviewed asset directory. Each guest gets
// a fresh instance and handle table. No resource survives the guest's exit.
export async function openRigidMesh(root, memory, signal) {
  const wasmHash = 'd5e061d024f13e02a6a846dc043824ea510f92545302c33db8537dde3b43151a';
  const url = new URL('physics-replay-base.wasm?sha256='+wasmHash,root);
  const local = new URL(import.meta.url);
  if (url.protocol !== local.protocol || url.origin !== local.origin)
    throw new TypeError('Expected package-local rigid solver');
  let bytes;
  if (url.protocol === 'file:') {
    const {readFile} = await import('node:fs/promises');
    bytes = await readFile(url);
  } else {
    const response = await fetch(url,{signal,redirect:'error'});
    if (!response.ok) throw new Error('Rigid solver unavailable');
    bytes = await response.arrayBuffer();
  }
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  if (Array.from(hash,x=>x.toString(16).padStart(2,'0')).join('') !== wasmHash)
    throw new Error('Rigid solver identity mismatch');
  const [{default:create},{createNormalWorldTransport},{packNormalSessionInput,packNormalReplayInput}] = await Promise.all([
    import(new URL('physics-replay-base.mjs?sha256=b1ad2ececf397549e846cb5afce9183b2c0b9a722140543bf170472316696767',root)),
    import(new URL('normal-world-owner.mjs?sha256=030e0412b4ccc68dc2735dca2ad0cf15d2d7c2d9f8a91194b1199e2820de5e31',root)),
    import(new URL('normal-physics-input.mjs?sha256=8a956386e769b7b2e00e0c068a311db6d8bbaaa3b56d00a6c3071b2a2ebce78c',root))
  ]);
  signal?.throwIfAborted();
  const module = await create({wasmBinary:new Uint8Array(bytes)});
  const world = createNormalWorldTransport(f=>f(module), invalidate=>{
    try { module.ccall('vkf_normal_physics_world_dispose',null,[],[]); }
    finally { invalidate(); }
  },{signal});
  let closed = false;
  const mesh = bindRigidMesh(world,packNormalSessionInput,memory,packNormalReplayInput,
    (description,history)=>replayState(module,description,history));
  return {
    mesh(...args) {
      if (closed) throw new TypeError('Rigid solver closed');
      signal?.throwIfAborted();
      return mesh(...args);
    },
    close() { closed = true; world.close(); }
  };
}
