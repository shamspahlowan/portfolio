// Where every particle lives in each world. Pure maths, no Three.js, so it can be tested in Node.
import { TURN, onTrack } from './track.ts';

/** In the order they left the line. The last one is where the ride turns off. */
export const BRANCHES = [
  { id: 'aiub', u: -0.9, reach: 0.25, height: 0.68, depth: 0.7 },
  { id: 'app', u: -0.62, reach: 0.25, height: -0.68, depth: 0.9 },
  { id: 'work', u: -0.36, reach: 0.25, height: 0.72, depth: -1.6 },
  { id: 'mind', u: -0.1, reach: 0.25, height: -0.7, depth: -2.2 },
  { id: 'signal', u: 0.16, reach: 0.25, height: 0.7, depth: -1.8 },
  { id: 'silicon', u: 0.42, reach: 0.25, height: -0.62, depth: 1.1 },
] as const;

/** Small unknown branches: lives that never went far. u, reach, height, depth. They fray into dust at the end. */
export const TWIGS = [
  [-0.97, 0.1, 0.3, 1.2], [-0.86, 0.13, -0.36, -1.6], [-0.55, 0.12, -0.26, 1.6], [-0.47, 0.1, 0.34, -1.2],
  [-0.2, 0.13, 0.4, 1.4], [-0.08, 0.1, -0.3, -1.5], [0.2, 0.11, -0.34, 1.6], [0.33, 0.1, 0.3, -1.3],
  [0.57, 0.13, 0.42, 1.5], [0.68, 0.1, -0.24, -1.4], [0.8, 0.12, 0.28, -1.7], [0.9, 0.11, -0.36, 1.3],
].map(([u, reach, height, depth]) => ({ u, reach, height, depth }));

export const KIND = { line: 0, twig: TURN + 1, dust: TURN + 2, field: TURN + 3 }; // 1 to TURN are the branches

/** Height of the life line at u. x runs -1..1 across the screen, y -1..1 across the stage. */
export const lineY = (u: number) => 0.07 * Math.sin(u * 3.1 + 0.6) + 0.035 * Math.sin(u * 7.3);

/** Point on a branch, s = 0 at the line and 1 at the tip. */
export function branchPoint(b: { u: number; reach: number; height: number }, s: number): [number, number] {
  const settle = 1 - Math.min(1, s * 3); // leaves along the line, then peels away
  return [
    b.u + b.reach * s,
    lineY(b.u) + (lineY(b.u + b.reach * s) - lineY(b.u)) * settle + (b.height - lineY(b.u)) * s ** 1.75,
  ];
}

/** How far a branch has swung towards (+) or away from (-) the viewer, in world units. */
export const branchDepth = (b: { depth: number }, s: number) => b.depth * s ** 1.5;

export function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const DIE = 1.6;
const PADS = 26;

/** One copper trace: out from a pad, 45° fan, then straight. `drawn` is how much of it exists yet. */
export function makeTraces(rand = seeded(7)) {
  const traces: { pts: [number, number][]; len: number; drawn: number }[] = [];
  for (let side = 0; side < 4; side++) {
    let end = 0;
    for (let i = 0; i < PADS; i++) {
      if (i % 4 === 0) end = 5.4 + rand() * 3;
      const o = i - (PADS - 1) / 2;
      const a = o * 0.11;
      const b = o * 0.3;
      const turn = DIE + 0.15 + (PADS / 2 - Math.abs(o)) * 0.1;
      const local: [number, number][] = [[DIE, a], [turn, a], [turn + Math.abs(b - a), b], [end + (i % 4) * 0.12, b]];
      const pts = local.map(([n, l]): [number, number] =>
        side === 0 ? [n, l] : side === 1 ? [l, n] : side === 2 ? [-n, l] : [l, -n]);
      const len = pts.slice(1).reduce((sum, p, k) => sum + Math.hypot(p[0] - pts[k][0], p[1] - pts[k][1]), 0);
      // The far side is the unfinished one.
      const drawn = side === 1 ? 0.12 + rand() * 0.4 : side === 0 && i > 15 ? 0.3 + rand() * 0.4 : 1;
      traces.push({ pts, len, drawn });
    }
  }
  return traces;
}

function along(pts: [number, number][], dist: number): [number, number] {
  for (let k = 1; k < pts.length; k++) {
    const [ax, ay] = pts[k - 1];
    const [bx, by] = pts[k];
    const d = Math.hypot(bx - ax, by - ay);
    if (dist <= d || k === pts.length - 1) {
      const t = Math.min(1, dist / d);
      return [ax + (bx - ax) * t, ay + (by - ay) * t];
    }
    dist -= d;
  }
  return pts[0];
}

/** Cut the die into blocks, like a floorplan. */
function floorplan(rand: () => number) {
  const blocks: { x: number; y: number; w: number; h: number; style: number }[] = [];
  const cut = (x: number, y: number, w: number, h: number, depth: number) => {
    if (depth === 0) {
      blocks.push({ x: x + 0.05, y: y + 0.05, w: w - 0.1, h: h - 0.1, style: rand() < 0.2 ? 2 : rand() < 0.5 ? 0 : 1 });
      return;
    }
    const f = 0.35 + rand() * 0.3;
    if (w > h) { cut(x, y, w * f, h, depth - 1); cut(x + w * f, y, w * (1 - f), h, depth - 1); }
    else { cut(x, y, w, h * f, depth - 1); cut(x, y + h * f, w, h * (1 - f), depth - 1); }
  };
  cut(-1.35, -1.35, 2.7, 2.7, 4);
  return blocks;
}

function onRect(x: number, y: number, w: number, h: number, t: number): [number, number] {
  let d = t * 2 * (w + h);
  if (d < w) return [x + d, y];
  d -= w;
  if (d < h) return [x + w, y + d];
  d -= h;
  if (d < w) return [x + w - d, y + h];
  return [x, y + h - (d - w)];
}

/** Evenly pick a strand of the rope: a bright core, six twisted strands, and a loose halo. */
function tube(rand: () => number): [number, number] {
  const r = rand();
  if (r < 0.3) return [rand() * 6.283, rand() * 0.014];
  if (r < 0.86) return [(Math.floor(rand() * 6) / 6) * 6.283 + (rand() - 0.5) * 0.12, 0.115 + (rand() - 0.5) * 0.012];
  return [rand() * 6.283, 0.12 + rand() ** 2 * 0.3];
}

export const LAYER = 0.24; // gap between chip layers when closed
export const BODY = 1.42;

/**
 * Fills every attribute for n particles. Kinds are picked at random per particle, so drawing
 * only the first half of the buffer still shows the whole scene, just thinner.
 */
export function buildParticles(n: number) {
  const rand = seeded(42);
  const gauss = () => rand() + rand() + rand() + rand() - 2;
  const home = new Float32Array(n * 3);
  const rope = new Float32Array(n * 4); // angle and radius around its path, then tint and brightness on the track
  const track = new Float32Array(n * 3);
  const silicon = new Float32Array(n * 3);
  const info = new Float32Array(n * 4); // kind, position along its path, random, when it is born in the intro
  const chip = new Float32Array(n * 3); // distance along the trace, brightness, how far it lifts when the chip opens
  const traces = makeTraces();
  const total = traces.reduce((s, t) => s + t.len, 0);
  const starts: number[] = [];
  traces.reduce((s, t) => (starts.push(s), s + t.len), 0);
  const blocks = floorplan(seeded(11));

  for (let i = 0; i < n; i++) {
    // Home
    const pick = rand();
    let kind: number, s = rand(), x: number, y: number, z = 0, born: number;
    let angle = 0, radius = 0;
    if (pick < 0.05) {
      kind = KIND.dust;
      x = rand() * 2.6 - 1.3; y = rand() * 5 - 2.5; z = rand() * -9 + 4; born = 0.25 + rand() * 0.6;
    } else if (pick < 0.22) { // the landscape under the line: rows of dots running to the horizon
      kind = KIND.field;
      x = (Math.floor(rand() * 220) / 220) * 2 - 1; y = -1;
      z = -0.8 - (Math.floor(rand() * 44) / 44) ** 1.4 * 15; born = 0.3 + Math.abs(x) * 0.4;
    } else if (pick < 0.58) {
      kind = KIND.line;
      const u = s * 2.7 - 1.35;
      x = u; y = lineY(u); born = Math.abs(u) * 0.35;
      [angle, radius] = tube(rand);
    } else if (pick < 0.95) {
      const b = Math.floor(rand() * BRANCHES.length);
      kind = b + 1;
      [x, y] = branchPoint(BRANCHES[b], s); z = branchDepth(BRANCHES[b], s);
      [angle, radius] = tube(rand);
      born = 0.42 + b * 0.03 + s * 0.36;
    } else {
      kind = KIND.twig;
      const k = Math.floor(rand() * TWIGS.length);
      s = rand() ** 0.6 * 1.3; // most of the dust hangs around and past the frayed end
      [x, y] = branchPoint(TWIGS[k], s); z = branchDepth(TWIGS[k], s);
      [angle, radius] = [rand() * 6.283, 0.012 + rand() * 0.09 * s ** 2]; born = 0.55 + s * 0.3;
    }
    home.set([x, y, z], i * 3);
    const ride = onTrack(kind, rand);
    track.set(ride.p, i * 3);
    rope.set([angle, radius, ride.tint, ride.bright], i * 4);
    info.set([kind, s, rand(), born], i * 4);

    // Silicon
    let px: number, py: number, pz = 0, dist = 0, bright = 1, lift = 0;
    const part = rand();
    const onTrace = () => {
      const at = rand() * total;
      let k = traces.length - 1;
      while (starts[k] > at) k--;
      return { t: traces[k], d: at - starts[k] };
    };
    if (kind === KIND.dust) {
      px = rand() * 26 - 13; py = rand() * 24 - 9; pz = rand() * 5 - 1; bright = 0.35;
    } else if (kind === KIND.field) { // a second copper layer deep in the board
      const { t, d } = onTrace();
      dist = d; [px, py] = along(t.pts, d);
      [px, py] = [(px - py) * 0.95, (px + py) * 0.95]; pz = -1.5; bright = 0.2;
    } else if (part < 0.55) {
      const { t, d } = onTrace();
      dist = d;
      if (dist > t.drawn * t.len) bright = 0.07; // the ghost of a trace not drawn yet
      [px, py] = along(t.pts, dist);
      if (rand() < 0.07) { // where the drawn part stops, a via drops to the layer below
        [px, py] = along(t.pts, t.drawn * t.len);
        const a = rand() * Math.PI * 2;
        px += Math.cos(a) * 0.075; py += Math.sin(a) * 0.075; bright = 1.1;
        if (rand() < 0.6) { pz = -rand() * 1.5; bright = 0.5; }
      }
      px += gauss() * 0.006; py += gauss() * 0.006;
    } else if (part < 0.65) { // bond wires: arcs from the top of the chip down to the traces
      const t = traces[Math.floor(rand() * traces.length)];
      const [ex, ey] = t.pts[0];
      const w = rand();
      const inward = BODY / DIE;
      const flat = Math.abs(Math.abs(ex) - DIE) < 1e-6; // left and right sides
      const sx = flat ? ex * inward : ex, sy = flat ? ey : ey * inward;
      px = sx + (ex - sx) * w; py = sy + (ey - sy) * w;
      pz = LAYER * 3 * (1 - w) + Math.sin(w * Math.PI) * 0.34; lift = 1 - w; dist = -w; bright = 0.75;
    } else if (part < 0.72) { // the edges of each layer
      const layer = Math.floor(rand() * 4);
      [px, py] = onRect(-BODY, -BODY, BODY * 2, BODY * 2, rand());
      pz = layer * LAYER; lift = layer / 3; bright = layer === 3 ? 1.2 : 0.8;
    } else if (part < 0.76) { // pillars that join the layers
      px = (Math.floor(rand() * 5) / 4 - 0.5) * 2.7; py = (Math.floor(rand() * 5) / 4 - 0.5) * 2.7;
      const h = rand();
      pz = h * LAYER * 3; lift = h; bright = 0.55;
    } else if (part < 0.8) { // two metal layers, at right angles
      const across = rand() < 0.5;
      const a = rand() * 2.7 - 1.35, b = (Math.floor(rand() * 15) / 14) * 2.7 - 1.35;
      [px, py] = across ? [a, b] : [b, a];
      pz = across ? LAYER : LAYER * 2; lift = across ? 1 / 3 : 2 / 3; bright = 0.4;
    } else { // the blocks on top
      const b = blocks[Math.floor(rand() * blocks.length)];
      pz = LAYER * 3; lift = 1;
      if (b.style === 2 || rand() < 0.25) {
        [px, py] = onRect(b.x, b.y, b.w, b.h, rand()); bright = b.style === 2 ? 0.35 : 1.15;
      } else if (b.style === 0) { // memory array
        px = b.x + (Math.floor(rand() * (b.w / 0.06)) + 0.5) * 0.06;
        py = b.y + (Math.floor(rand() * (b.h / 0.06)) + 0.5) * 0.06; bright = 1;
      } else { // rows of logic
        px = b.x + rand() * b.w;
        py = b.y + (Math.floor(rand() * (b.h / 0.08)) + 0.5) * 0.08; bright = 0.8;
      }
    }
    silicon.set([px, py, pz], i * 3);
    chip.set([dist, bright, lift], i * 3);
  }
  return { home, rope, track, silicon, info, chip };
}
