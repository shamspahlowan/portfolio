// The WheelAssist chair, built from separate parts so it can come apart. x is the rider's side, y up, z forwards.
import { KIND, seeded } from './geometry.ts';
import { TURN } from './track.ts';

type V = [number, number, number];

/** pivot, how far it moves when taken apart, when it leaves (0 first, 1 last), how much it turns on the way */
export const PARTS = [
  { id: 'frame', pivot: [0, 1.2, 0], move: [0, 0.25, 0], order: 1, turn: 0 },
  { id: 'wheelL', pivot: [-1, 0.95, -0.25], move: [-1.35, 0.1, -0.1], order: 0, turn: 4 },
  { id: 'wheelR', pivot: [1, 0.95, -0.25], move: [1.35, 0.1, -0.1], order: 0, turn: 4 },
  { id: 'casterL', pivot: [-0.62, 0.3, 1.05], move: [-0.75, 0, 0.8], order: 0.25, turn: 5 },
  { id: 'casterR', pivot: [0.62, 0.3, 1.05], move: [0.75, 0, 0.8], order: 0.25, turn: 5 },
  { id: 'seat', pivot: [0, 1.42, 0.15], move: [0, 1.15, 0.1], order: 0.45, turn: 0.12 },
  { id: 'back', pivot: [0, 2.1, -0.68], move: [0, 0.75, -1.1], order: 0.35, turn: -0.15 },
  { id: 'armL', pivot: [-0.78, 1.7, 0.1], move: [-0.75, 0.6, 0], order: 0.55, turn: 0 },
  { id: 'armR', pivot: [0.78, 1.7, 0.1], move: [0.75, 0.6, 0], order: 0.55, turn: 0 },
  { id: 'feet', pivot: [0, 0.4, 1.45], move: [0, -0.15, 1], order: 0.4, turn: 0.2 },
  { id: 'battery', pivot: [0, 0.82, -0.2], move: [0, -0.5, 0.1], order: 0.75, turn: 0 },
  { id: 'esp32', pivot: [0, 0.86, 0.5], move: [0, -0.25, 0.95], order: 0.85, turn: 0.5 },
  { id: 'motorL', pivot: [-0.68, 0.95, -0.25], move: [-0.62, 0.05, 0], order: 0.2, turn: 2 },
  { id: 'motorR', pivot: [0.68, 0.95, -0.25], move: [0.62, 0.05, 0], order: 0.2, turn: 2 },
  { id: 'phone', pivot: [0.78, 2.2, 0.68], move: [0.35, 0.95, 0.5], order: 0.65, turn: 3.4 },
  { id: 'camera', pivot: [0, 1.08, 1.02], move: [-0.45, 0.2, 1.05], order: 0.7, turn: 0 },
] as const;
export const part = (id: (typeof PARTS)[number]['id']) => PARTS.findIndex((p) => p.id === id);
export const STUFF = { bone: 0, dark: 1, copper: 2, screen: 3 } as const;

const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v: V): V => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

/** Pipes, boxes and drums that add up to one shape. `use` says which part the next pieces belong to. */
export function modeller(detail = 1) {
  const spot: number[] = [], face: number[] = [], bit: number[] = [], index: number[] = []; // bit: part, stuff, surface pattern x and y
  const n = (k: number) => Math.max(4, Math.round(k * detail));
  let now = 0;

  /** Round the corners of a path. */
  function curve(pts: V[], steps = 5): V[] {
    const out: V[] = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      const [a, b, c] = [pts[i - 1], pts[i], pts[i + 1]];
      const r = Math.min(0.16, Math.hypot(...sub(a, b)) / 2, Math.hypot(...sub(c, b)) / 2);
      const [u, v] = [unit(sub(a, b)), unit(sub(c, b))];
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        out.push([0, 1, 2].map((j) => b[j] + u[j] * r * (1 - t) ** 2 + v[j] * r * t ** 2) as V);
      }
    }
    return [...out, pts[pts.length - 1]];
  }

  function pipe(pts: V[], radius: number, stuff: number, closed = false, sides = n(9)) {
    const first = spot.length / 3, count = pts.length;
    let run = 0;
    let right: V = [0, 0, 0];
    for (let i = 0; i < count + +closed; i++) {
      const p = pts[i % count];
      const t = unit(sub(pts[closed ? (i + 1) % count : Math.min(count - 1, i + 1)], pts[closed ? (i + count - 1) % count : Math.max(0, i - 1)]));
      if (i === 0) right = unit(cross(t, Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
      else { // carry the frame along, so the pipe never twists
        run += Math.hypot(...sub(p, pts[(i - 1) % count]));
        const d = right[0] * t[0] + right[1] * t[1] + right[2] * t[2];
        right = unit([right[0] - t[0] * d, right[1] - t[1] * d, right[2] - t[2] * d]);
      }
      const up = cross(right, t);
      for (let k = 0; k <= sides; k++) {
        const a = (k / sides) * Math.PI * 2;
        const m = right.map((r, j) => r * Math.cos(a) + up[j] * Math.sin(a)) as V;
        spot.push(...p.map((v, j) => v + m[j] * radius)); face.push(...m);
        bit.push(now, stuff, run, (a * radius));
      }
    }
    for (let i = 0; i < count - 1 + +closed; i++) for (let k = 0; k < sides; k++) {
      const q = first + i * (sides + 1) + k, w = q + sides + 1;
      index.push(q, w, q + 1, q + 1, w, w + 1);
    }
  }

  /** A box with soft edges, turned by `lean` around x. */
  function box(c: V, size: V, stuff: number, lean = 0, top: number = stuff) {
    const soft = Math.min(0.05, Math.min(...size) * 0.45);
    const [co, si] = [Math.cos(lean), Math.sin(lean)];
    const cuts = 4;
    for (let axis = 0; axis < 3; axis++) for (const end of [-1, 1]) {
      const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
      const first = spot.length / 3;
      for (let i = 0; i <= cuts; i++) for (let j = 0; j <= cuts; j++) {
        const p: V = [0, 0, 0];
        const at = (k: number, half: number) => [-half, -half + soft, 0, half - soft, half][k];
        p[axis] = (end * size[axis]) / 2; p[u] = at(i, size[u] / 2); p[v] = at(j, size[v] / 2);
        const inner = p.map((x, k) => Math.max(-size[k] / 2 + soft, Math.min(size[k] / 2 - soft, x))) as V;
        const m = unit(sub(p, inner));
        const q = inner.map((x, k) => x + m[k] * soft) as V;
        spot.push(c[0] + q[0], c[1] + q[1] * co - q[2] * si, c[2] + q[1] * si + q[2] * co);
        face.push(m[0], m[1] * co - m[2] * si, m[1] * si + m[2] * co);
        bit.push(now, axis === 2 && end === 1 ? top : stuff, p[u], p[v]);
      }
      for (let i = 0; i < cuts; i++) for (let j = 0; j < cuts; j++) {
        const q = first + i * (cuts + 1) + j, w = q + cuts + 1;
        index.push(q, w, q + 1, q + 1, w, w + 1);
      }
    }
  }

  const ring = (c: V, r: number, count: number): V[] =>
    Array.from({ length: count }, (_, i) => { const a = (i / count) * Math.PI * 2; return [c[0], c[1] + Math.sin(a) * r, c[2] + Math.cos(a) * r]; });
  /** A solid drum along x. */
  const drum = (c: V, r: number, long: number, stuff: number) => {
    const x = (k: number): V => [c[0] + k * long, c[1], c[2]];
    pipe([x(-0.5), x(0.5)], r, stuff, false, n(20));
    for (const e of [-0.5, 0.5]) for (const f of [0.82, 0.55, 0.28]) pipe(ring(x(e), r * f, n(20)), r * 0.15, stuff, true, 5);
  };

  const use = (i: number) => { now = i; };
  const shape = () => ({ spot: new Float32Array(spot), face: new Float32Array(face), bit: new Float32Array(bit), index: new Uint32Array(index) });
  return { n, curve, pipe, box, ring, drum, use, shape };
}
export type Shape = ReturnType<ReturnType<typeof modeller>['shape']>;

/** `detail` 1 for desktop, about 0.6 for phones. */
export function buildChair(detail = 1) {
  const { n, curve, pipe, box, ring, drum, use, shape } = modeller(detail);
  use(part('frame'));
  for (const s of [-0.75, 0.75]) {
    pipe(curve([[s, 2.72, -1.2], [s, 2.8, -0.86], [s, 1.3, -0.55], [s, 0.7, -0.5], [s, 0.7, 0.85], [s, 1.28, 0.9], [s, 1.28, -0.5]]), 0.042, STUFF.bone);
    pipe([[s, 2.72, -1.1], [s, 2.72, -1.32]], 0.06, STUFF.dark);
    pipe([[s * 0.83, 0.42, 1.05], [s * 0.83, 0.95, 1.05]], 0.034, STUFF.bone);
    pipe([[s * 0.83, 0.8, 1.05], [s, 0.8, 0.88]], 0.034, STUFF.bone);
  }
  pipe([[-0.75, 0.74, 0.05], [0.75, 1.26, 0.05]], 0.034, STUFF.bone);
  pipe([[-0.75, 1.26, 0.13], [0.75, 0.74, 0.13]], 0.034, STUFF.bone);
  pipe([[-0.95, 0.95, -0.25], [0.95, 0.95, -0.25]], 0.03, STUFF.bone);
  pipe([[-0.75, 1, 0.9], [0.75, 1, 0.9]], 0.03, STUFF.bone);
  pipe([[-0.75, 2.45, -0.8], [0.75, 2.45, -0.8]], 0.03, STUFF.bone);

  for (const s of [-1, 1]) {
    use(part(s < 0 ? 'wheelL' : 'wheelR'));
    const hub: V = [s, 0.95, -0.25];
    pipe(ring(hub, 0.9, n(72)), 0.055, STUFF.dark, true);
    pipe(ring(hub, 0.83, n(72)), 0.022, STUFF.bone, true, 6);
    pipe(ring([s * 1.1, 0.95, -0.25], 0.74, n(64)), 0.02, STUFF.copper, true, 6); // the rim you push
    drum(hub, 0.11, 0.18, STUFF.copper);
    for (let k = 0; k < 20; k++) {
      const a = (k / 20) * Math.PI * 2, b = a + (k % 2 ? 0.35 : -0.35), off = k % 2 ? 0.05 : -0.05;
      pipe([[s + off, 0.95 + Math.sin(b) * 0.1, -0.25 + Math.cos(b) * 0.1], [s, 0.95 + Math.sin(a) * 0.83, -0.25 + Math.cos(a) * 0.83]], 0.0065, STUFF.bone, false, 4);
    }
    use(part(s < 0 ? 'motorL' : 'motorR'));
    drum([s * 0.68, 0.95, -0.25], 0.24, 0.26, STUFF.copper);
    for (const k of [-0.07, 0, 0.07]) pipe(ring([s * 0.68 + k, 0.95, -0.25], 0.245, n(32)), 0.014, STUFF.bone, true, 5);

    use(part(s < 0 ? 'casterL' : 'casterR'));
    const small: V = [s * 0.62, 0.3, 1.05];
    pipe(ring(small, 0.24, n(36)), 0.05, STUFF.dark, true);
    drum(small, 0.12, 0.07, STUFF.bone);

    use(part(s < 0 ? 'armL' : 'armR'));
    pipe(curve([[s * 0.78, 1.34, -0.4], [s * 0.78, 1.9, -0.4], [s * 0.78, 1.9, 0.62], [s * 0.78, 1.34, 0.62]]), 0.032, STUFF.bone);
    box([s * 0.78, 1.96, 0.1], [0.2, 0.1, 0.95], STUFF.dark);

    use(part('feet'));
    pipe(curve([[s * 0.42, 1, 1], [s * 0.42, 0.8, 1.28], [s * 0.42, 0.24, 1.5]]), 0.03, STUFF.bone);
    box([s * 0.42, 0.2, 1.62], [0.42, 0.05, 0.34], STUFF.bone, 0.15);
  }

  use(part('seat'));
  box([0, 1.42, 0.15], [1.36, 0.2, 1.3], STUFF.dark);
  pipe([[-0.6, 1.525, 0.72], [0.6, 1.525, 0.72]], 0.012, STUFF.copper, false, 5);
  pipe([[-0.6, 1.525, -0.4], [0.6, 1.525, -0.4]], 0.012, STUFF.copper, false, 5);
  use(part('back'));
  box([0, 2.08, -0.64], [1.36, 1.1, 0.14], STUFF.dark, -0.19);
  use(part('battery'));
  box([0, 0.82, -0.2], [0.82, 0.34, 0.5], STUFF.copper);
  for (const k of [-0.27, 0, 0.27]) box([k, 0.82, 0.06], [0.05, 0.36, 0.03], STUFF.bone);
  use(part('esp32'));
  box([0, 0.84, 0.5], [0.5, 0.04, 0.32], STUFF.copper);
  box([-0.06, 0.885, 0.5], [0.2, 0.05, 0.18], STUFF.bone);
  for (let k = 0; k < 9; k++) for (const z of [0.365, 0.635]) box([-0.2 + k * 0.05, 0.88, z], [0.018, 0.07, 0.018], STUFF.bone);
  use(part('phone'));
  pipe([[0.78, 1.95, 0.5], [0.78, 2.12, 0.66]], 0.022, STUFF.copper);
  box([0.78, 2.22, 0.68], [0.32, 0.62, 0.045], STUFF.bone, 0, STUFF.bone);
  box([0.78, 2.22, 0.655], [0.28, 0.56, 0.02], STUFF.screen);
  use(part('camera'));
  box([0, 1.08, 1.0], [0.26, 0.2, 0.12], STUFF.copper);
  for (const [r, z] of [[0.075, 1.08], [0.05, 1.1], [0.022, 1.11]] as const) {
    pipe(Array.from({ length: n(24) }, (_, i): V => { const a = (i / n(24)) * Math.PI * 2; return [Math.cos(a) * r, 1.08 + Math.sin(a) * r, z]; }), 0.016, r > 0.03 ? STUFF.bone : STUFF.screen, true, 6);
  }
  return shape();
}

/** Spread `count` particles over the skin of a shape, more on parts with a higher weight. Gives position, then part and stuff. */
export function dust({ spot, face, bit, index }: Shape, count: number, rand: () => number, weight: (part: number) => number) {
  const at = (a: Float32Array, i: number, size: number) => Array.from(a.subarray(i * size, i * size + size));
  const sums: number[] = [];
  let total = 0;
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => at(spot, index[t + k], 3) as V);
    const area = Math.hypot(...cross(sub(b, a), sub(c, a))) / 2;
    sums.push((total += area * weight(bit[index[t] * 4])));
  }
  const spots = new Float32Array(count * 3), info = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const want = rand() * total;
    let lo = 0, hi = sums.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (sums[mid] < want) lo = mid + 1; else hi = mid; }
    let [u, v] = [rand(), rand()];
    if (u + v > 1) [u, v] = [1 - u, 1 - v];
    const [a, b, c] = [0, 1, 2].map((k) => index[lo * 3 + k]);
    const [pa, pb, pc, m] = [at(spot, a, 3), at(spot, b, 3), at(spot, c, 3), at(face, a, 3)];
    const off = 0.006 + rand() ** 4 * 0.09;
    for (let k = 0; k < 3; k++) spots[i * 3 + k] = pa[k] + (pb[k] - pa[k]) * u + (pc[k] - pa[k]) * v + m[k] * off;
    info.set([bit[a * 4], bit[a * 4 + 1]], i * 2);
  }
  return { spots, info };
}

export const dustChair = (count: number, rand = seeded(5)) => dust(buildChair(0.6), count, rand, (i) => {
  const { id } = PARTS[i];
  return /phone|camera|esp32/.test(id) ? 4 : /motor|battery/.test(id) ? 1.8 : 1; // the parts that think are small, so they get more
});

/** What a particle is in the Mind world, after the parts: the thing in the way, the signal between parts, ground, air. */
export const EXTRA = { block: 16, link: 17, ground: 18, air: 19 } as const;
export const LINKS = [['camera', 'phone'], ['phone', 'esp32'], ['esp32', 'motorL'], ['esp32', 'motorR']] as const;
export const ROW = 0.45, ROWS = 40;

/** Fill the Mind world for the same particles as buildParticles(). `info` tells their kind at home. */
export function buildMind(info: Float32Array, rand = seeded(9)) {
  const n = info.length / 4;
  const chair = new Float32Array(n * 3), bit = new Float32Array(n * 2);
  let skin = 0;
  for (let i = 0; i < n; i++) if (info[i * 4] <= TURN) skin++;
  const dust = dustChair(skin);
  let next = 0;
  for (let i = 0; i < n; i++) {
    const kind = info[i * 4];
    if (kind <= TURN) {
      chair.set(dust.spots.subarray(next * 3, next * 3 + 3), i * 3);
      bit.set(dust.info.subarray(next * 2, next * 2 + 2), i * 2);
      next++;
    } else if (kind === KIND.twig) {
      if (rand() < 0.4) { // a crate, mostly edges
        const p = [0, 1, 2].map(() => (rand() < 0.5 ? -1 : 1) * 0.42);
        p[Math.floor(rand() * 3)] = (rand() * 2 - 1) * 0.42;
        if (rand() < 0.3) p[Math.floor(rand() * 3)] = (rand() * 2 - 1) * 0.42;
        chair.set([p[0], p[1] + 0.43, p[2]], i * 3); bit.set([EXTRA.block, 0], i * 2);
      } else {
        chair.set([rand(), rand() * 6.283, rand() ** 2], i * 3); bit.set([EXTRA.link, Math.floor(rand() * LINKS.length)], i * 2);
      }
    } else if (kind === KIND.field) {
      chair.set([(Math.floor(rand() * 61) - 30) * 0.3, 0, Math.floor(rand() * ROWS) * ROW], i * 3); bit.set([EXTRA.ground, 0], i * 2);
    } else {
      chair.set([rand() * 18 - 9, rand() * 8 - 1, rand() * 12 - 8], i * 3); bit.set([EXTRA.air, 0], i * 2);
    }
  }
  return { chair, bit };
}
