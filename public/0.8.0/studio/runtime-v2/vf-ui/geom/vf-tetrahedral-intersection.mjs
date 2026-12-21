// The caller supplies a camera ray and its accepted parameter interval.
// Clip against all four inward half-spaces. If the ray begins in the solid,
// the entry stays at the near plane, including when the camera is inside.
export const tetrahedralIntersectionWgsl = /* wgsl */ `
struct TetrahedralHit {
  hit: bool,
  enter: f32,
  exit: f32,
}

fn intersectTetrahedron(
  cell: array<vec3f, 4>,
  origin: vec3f,
  direction: vec3f,
  window: vec2f
) -> TetrahedralHit {
  var enter = window.x;
  var exit = window.y;
  for (var opposite = 0u; opposite < 4u; opposite += 1u) {
    let a = cell[(opposite + 1u) % 4u];
    let b = cell[(opposite + 2u) % 4u];
    let c = cell[(opposite + 3u) % 4u];
    let normal = cross(b - a, c - a);
    let cellSide = dot(normal, cell[opposite] - a);
    if (cellSide == 0.0) {
      return TetrahedralHit(false, enter, exit);
    }
    let outward = select(normal, -normal, cellSide > 0.0);
    let signedOrigin = dot(outward, origin - a);
    let slope = dot(outward, direction);
    if (slope < 0.0) {
      enter = max(enter, -signedOrigin / slope);
    } else if (slope > 0.0) {
      exit = min(exit, -signedOrigin / slope);
    } else if (signedOrigin > 0.0) {
      return TetrahedralHit(false, enter, exit);
    }
    if (enter >= exit) {
      return TetrahedralHit(false, enter, exit);
    }
  }
  return TetrahedralHit(enter < exit, enter, exit);
}
`;
