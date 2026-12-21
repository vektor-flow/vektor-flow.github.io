// A monotone cosine series. All endpoint speeds vanish and complementary
// times are symmetric. Coefficients come from tune-clock.mjs.
export function clock(q, coefficients) {
  if (q <= 0 || q >= 1) return q;
  let u = (1 - Math.cos(Math.PI * q)) / 2;
  for (let i = 0; i < coefficients.length; i++)
    u +=
      coefficients[i] *
      (Math.cos(Math.PI * q) - Math.cos((3 + 2 * i) * Math.PI * q));
  return u;
}

// Preserve a shared axis when a single centered apex opens into an edge.
// The other two corners stay pinned. Only use this correspondence when
// both sides have the same baseline and height, in either direction.
export function symmetricEdge(a, b) {
  if (a.length === 4 && b.length === 3) {
    const inverse = symmetricEdge(b, a);
    return inverse && ((t) => inverse(1 - t));
  }
  if (a.length !== 3 || b.length !== 4) return;
  const close = (x, y) => Math.abs(x - y) < 1e-6;
  for (let i = 0; i < 3; i++) {
    const p = a[i],
      r = a[(i + 1) % 3],
      apex = a[(i + 2) % 3];
    for (let j = 0; j < 4; j++) {
      const target = b.slice(j).concat(b.slice(0, j));
      if (
        ![0, 1].every(
          (k) =>
            close(p[k], target[0][k]) &&
            close(r[k], target[1][k]) &&
            close(apex[k], (target[2][k] + target[3][k]) / 2),
        )
      )
        continue;
      if (
        !close(p[1], r[1]) ||
        !close(target[2][1], target[3][1]) ||
        !close(apex[0], (p[0] + r[0]) / 2) ||
        !close(target[2][0], r[0]) ||
        !close(target[3][0], p[0])
      )
        continue;
      const source = [p, r, apex, apex];
      return (t) =>
        source.map((v, k) => v.map((x, l) => x + (target[k][l] - x) * t));
    }
  }
}
export const coefficients = [
  -0.0195, 0.002041666666666667, -0.00011111111111111113,
  -0.000010416666666666666, -0.000059999999999999995,
];
export const progress = (q) => clock(q, coefficients);
