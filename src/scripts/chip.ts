// The solid parts of the chip: four glass layers, gold legs, and copper traces under the particles.
import { BODY, DIE, LAYER, makeTraces } from './geometry.ts';

export const SOLID = { glass: 0, leg: 1, trace: 2 } as const;

export function buildChip() {
  const spot: number[] = [], face: number[] = [], info: number[] = [], index: number[] = []; // info: part, lift, distance along the trace

  /** A box from corner a to corner b, cut into `cuts` squares a side so it can bend. */
  function box(a: number[], b: number[], cuts: number, put: (x: number, y: number) => number[]) {
    for (let axis = 0; axis < 3; axis++) for (const end of [0, 1]) {
      const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
      const first = spot.length / 3;
      for (let i = 0; i <= cuts; i++) for (let j = 0; j <= cuts; j++) {
        const p = [0, 0, 0], n = [0, 0, 0];
        p[axis] = end ? b[axis] : a[axis];
        p[u] = a[u] + ((b[u] - a[u]) * i) / cuts;
        p[v] = a[v] + ((b[v] - a[v]) * j) / cuts;
        n[axis] = end ? 1 : -1;
        spot.push(...p); face.push(...n); info.push(...put(p[0], p[1]));
      }
      for (let i = 0; i < cuts; i++) for (let j = 0; j < cuts; j++) {
        const k = first + i * (cuts + 1) + j;
        index.push(k, k + cuts + 1, k + 1, k + 1, k + cuts + 1, k + cuts + 2);
      }
    }
  }

  makeTraces().forEach(({ pts, len, drawn }, which) => {
    let gone = 0;
    for (let k = 1; k < pts.length && gone < drawn * len; k++) {
      const [ax, ay] = pts[k - 1], [bx, by] = pts[k];
      const d = Math.hypot(bx - ax, by - ay);
      if (d < 1e-6) continue;
      const [dx, dy] = [(bx - ax) / d, (by - ay) / d];
      const long = Math.min(d, drawn * len - gone);
      const steps = Math.max(1, Math.ceil(long / 0.35));
      const first = spot.length / 3;
      for (let i = 0; i <= steps; i++) for (const side of [-0.022, 0.022]) {
        const t = (long * i) / steps;
        spot.push(ax + dx * t - dy * side, ay + dy * t + dx * side, -0.012);
        face.push(0, 0, 1); info.push(SOLID.trace, 0, gone + t + which * 2.7); // the offset keeps pulses out of step
      }
      for (let i = 0; i < steps; i++) { const q = first + i * 2; index.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
      gone += d;
    }
    // The leg that joins this trace to the body
    const [x, y] = pts[0];
    const flat = Math.abs(Math.abs(x) - DIE) < 1e-6;
    const [ix, iy] = flat ? [Math.sign(x) * BODY, y] : [x, Math.sign(y) * BODY];
    const w = 0.026;
    box([Math.min(ix, x) - (flat ? 0 : w), Math.min(iy, y) - (flat ? w : 0), -0.05],
      [Math.max(ix, x) + (flat ? 0 : w), Math.max(iy, y) + (flat ? w : 0), 0.03], 1, () => [SOLID.leg, 0, 0]);
  });
  // Bottom to top, so each layer is seen through the one above it
  for (let layer = 0; layer < 4; layer++) {
    const z = layer * LAYER - 0.02;
    box([-BODY, -BODY, z - 0.075], [BODY, BODY, z], 6, () => [SOLID.glass, layer / 3, 0]);
  }
  return { spot: new Float32Array(spot), face: new Float32Array(face), info: new Float32Array(info), index: new Uint32Array(index) };
}
