import {tetrahedralIntersectionWgsl} from './vf-tetrahedral-intersection.mjs';

// Each instance contributes an opaque solid cell to the scene depth buffer.
// These matrices operate in the cell's local coordinates, so the existing
// model transform can be folded into viewProjection before submission.
export const tetrahedralVolumeWgsl = tetrahedralIntersectionWgsl + /* wgsl */ `
struct VolumeCamera {
  viewProjection: mat4x4f,
  inverseViewProjection: mat4x4f,
  color: vec4f,
  model: mat4x4f,
  low: vec4f,
  high: vec4f,
}
struct VolumeCell {
  positions: array<vec4f, 4>,
}
struct VolumeVertex {
  @builtin(position) position: vec4f,
  @location(0) ndc: vec2f,
  @location(1) @interpolate(flat) cellIndex: u32,
}
struct VolumeFragment {
  @builtin(frag_depth) depth: f32,
  @location(0) color: vec4f,
}

@group(0) @binding(0) var<uniform> camera: VolumeCamera;
@group(0) @binding(1) var<storage, read> cells: array<VolumeCell>;

@vertex
fn volumeVertex(@builtin(vertex_index) vertex: u32, @builtin(instance_index) index: u32) -> VolumeVertex {
  let corners = array(vec2f(0,0), vec2f(1,0), vec2f(0,1), vec2f(0,1), vec2f(1,0), vec2f(1,1));
  var lo = vec2f(1.0);
  var hi = vec2f(-1.0);
  for (var corner = 0u; corner < 4u; corner += 1u) {
    let clip = camera.viewProjection * cells[index].positions[corner];
    // Cells crossing the near plane need a conservative bound, including
    // the case where the camera lies inside the cell.
    if (clip.w <= 0.0 || clip.z < 0.0) {
      lo = vec2f(-1.0);
      hi = vec2f(1.0);
      break;
    }
    let ndc = clip.xy / clip.w;
    lo = min(lo, ndc);
    hi = max(hi, ndc);
  }
  let ndc = mix(clamp(lo, vec2f(-1.0), vec2f(1.0)), clamp(hi, vec2f(-1.0), vec2f(1.0)), corners[vertex]);
  return VolumeVertex(vec4f(ndc, 0.0, 1.0), ndc, index);
}

@fragment
fn volumeFragment(in: VolumeVertex) -> VolumeFragment {
  let near = camera.inverseViewProjection * vec4f(in.ndc, 0.0, 1.0);
  let far = camera.inverseViewProjection * vec4f(in.ndc, 1.0, 1.0);
  let origin = near.xyz / near.w;
  let direction = far.xyz / far.w - origin;
  let stored = cells[in.cellIndex].positions;
  let cell = array(stored[0].xyz, stored[1].xyz, stored[2].xyz, stored[3].xyz);
  // Intersect the ray interval, not just its front hit. Zoom can expose
  // a solid cross-section inside a cell whose original entry is outside.
  var interval = vec2f(0.0, 1.0);
  if (camera.low.w != 0.0) {
    let point = (camera.model * vec4f(origin, 1.0)).xyz;
    let delta = (camera.model * vec4f(direction, 0.0)).xyz;
    for (var i = 0u; i < 3u; i++) {
      let lo = camera.low[i] - point[i];
      let hi = camera.high[i] - point[i];
      if (delta[i] == 0.0) {
        if (lo > 0.0 || hi < 0.0) { discard; }
      } else {
        let a = lo / delta[i];
        let b = hi / delta[i];
        interval.x = max(interval.x, min(a,b));
        interval.y = min(interval.y, max(a,b));
      }
    }
    if (interval.x >= interval.y) { discard; }
  }
  let hit = intersectTetrahedron(cell, origin, direction, interval);
  if (!hit.hit || camera.color.a == 0.0) {
    discard;
  }
  let clip = camera.viewProjection * vec4f(origin + hit.enter * direction, 1.0);
  return VolumeFragment(clamp(clip.z / clip.w, 0.0, 1.0), camera.color);
}
`;

export async function createTetrahedralVolumePass(device, {colorFormat, depthFormat, sampleCount = 1}) {
  const module = device.createShaderModule({code:tetrahedralVolumeWgsl, label:'VKF solid tetrahedral volumes'});
  const pipeline = await device.createRenderPipelineAsync({
    label:'VKF solid tetrahedral volumes',
    layout:'auto',
    vertex:{module, entryPoint:'volumeVertex'},
    fragment:{module, entryPoint:'volumeFragment', targets:[{format:colorFormat}]},
    primitive:{topology:'triangle-list'},
    depthStencil:{format:depthFormat, depthWriteEnabled:true, depthCompare:'less'},
    multisample:{count:sampleCount},
  });

  function upload(vertices, indices) {
    if (!(vertices instanceof Float32Array) || vertices.length % 3 ||
        !(indices instanceof Uint32Array) || indices.length === 0 || indices.length % 4) {
      throw new TypeError('Expected packed positions and four indices per tetrahedron');
    }
    const cells = new Float32Array(indices.length * 4);
    for (let index = 0; index < indices.length; index += 1) {
      const offset = indices[index] * 3;
      if (offset >= vertices.length) throw new RangeError('Volume vertex index is outside the position list');
      cells.set(vertices.subarray(offset, offset + 3), index * 4);
      cells[index * 4 + 3] = 1;
    }
    const cellBuffer = device.createBuffer({
      label:'VKF tetrahedral cells',
      size:cells.byteLength,
      usage:GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(cellBuffer, 0, cells);
    let disposed = false;

    function createViewBinding() {
      if (disposed) throw new Error('Tetrahedral cells are disposed');
      const data = new Float32Array(60);
      const uniform = device.createBuffer({
        label:'VKF tetrahedral view', size:data.byteLength,
        usage:GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      });
      const bindGroup = device.createBindGroup({
        layout:pipeline.getBindGroupLayout(0),
        entries:[{binding:0,resource:{buffer:uniform}}, {binding:1,resource:{buffer:cellBuffer}}],
      });
      let viewDisposed = false;
      return {
        draw(pass, {viewProjection, inverseViewProjection, color, model, viewClip}) {
          if (disposed || viewDisposed) throw new Error('Tetrahedral view is disposed');
          if (viewProjection?.length !== 16 || inverseViewProjection?.length !== 16 || color?.length !== 4)
            throw new TypeError('Expected projection matrices and RGBA color');
          data.set(viewProjection, 0);
          data.set(inverseViewProjection, 16);
          data.set(color, 32);
          if (model) data.set(model, 36);
          if (viewClip) data.set(viewClip, 52);
          else data[55] = 0;
          device.queue.writeBuffer(uniform, 0, data);
          pass.setPipeline(pipeline);
          pass.setBindGroup(0, bindGroup);
          pass.draw(6, indices.length / 4);
        },
        dispose() {
          if (viewDisposed) return;
          viewDisposed = true;
          uniform.destroy();
        },
      };
    }

    return {
      createViewBinding,
      dispose() {
        if (disposed) return;
        disposed = true;
        cellBuffer.destroy();
      },
    };
  }

  return {upload};
}
