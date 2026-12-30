import assert from 'node:assert/strict';

// Check the actual renderer packets emitted for examples/stress/06.vkf.
export function assertStress06(events) {
  assert.deepEqual(events.map(e => e.kind), ['add_window', 'add', 'add', 'push', 'show']);
  const colors = [[.9, .1, .1, .35], [.1, .1, .9, .35]];
  for (const [layer, curve] of [Math.sin, Math.cos].entries()) {
    const packet = events[layer + 1].properties.__renderer_line_packet_v2;
    const [, unit, vertices, indices, , width] = packet;
    assert.equal(unit, 'pixel');
    assert.equal(width, 12);
    assert.equal(vertices.length, 401 * 10);
    assert.equal(indices.length, 400 * 2);
    for (let i = 0; i <= 400; ++i) {
      const t = i / 40 - 5, offset = i * 10;
      const near = (channel, expected) => {
        const value = vertices[offset + channel];
        assert.ok(Number.isFinite(value) && Math.abs(value - expected) <= 1e-6,
          `curve ${layer}, sample ${i}, channel ${channel}: expected ${expected}, got ${value}`);
      };
      near(0, t);
      near(1, curve(t));
      colors[layer].forEach((value, j) => near(6 + j, value));
      if (i < 400) assert.deepEqual(indices.slice(i*2, i*2+2), [i, i+1]);
    }
  }
}
