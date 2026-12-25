// The AIUB campus in Kuratoli, Dhaka. Outlines are the real ones, in metres east and north of the middle of the campus,
// from OpenStreetMap (© OpenStreetMap contributors, ODbL), put right against AIUB's own satellite picture where the two disagree.
// Heights and shapes are read off AIUB's floor counts and photos.
import { dust, type Shape } from './chair.ts';
import { KIND, seeded } from './geometry.ts';
import { TURN } from './track.ts';

type V = [number, number, number];
type P = [number, number]; // east, north
/** What a surface is made of. The shader draws the windows, so the shapes stay simple. */
export const WALL = { panel: 0, ribbon: 1, curtain: 2, globe: 3, roof: 4, brick: 5, tent: 6, tower: 7, seat: 8, steel: 9, white: 10, louvre: 11, water: 12, solar: 13, red: 14, slat: 15 } as const;
/** What a particle of this world is. */
export const GRAIN = { metal: 0, window: 1, leaf: 2, ground: 3, air: 4 } as const;

export const SCALE = 0.042; // one metre
const MIDDLE: P = [48, -20], LOOK: P = [0.8, 0.6]; // seen from the south-west, like AIUB's own drone photo
/** From the map to the scene: x to the right, y up, z towards the viewer. */
export const place = (e: number, n: number, h: number): V => {
  const x = e - MIDDLE[0], y = n - MIDDLE[1];
  return [(x * LOOK[1] - y * LOOK[0]) * SCALE, h * SCALE, -(x * LOOK[0] + y * LOOK[1]) * SCALE];
};
const mix = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const far = (a: P, b: P) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** C Building, the globe. In its own radius: where the metal cap ends, how far apart the bands of windows are, where it is cut off. */
const C: P = [14, 1]; // the map has it 8 m further east, on top of the motorbike parking
export const GLOBE = { r: 16, high: 15.8, cap: 0.38, band: 0.25, glass: 0.52, cut: -0.8 };
export const FLOOR = 3.7;

// D Building. Ten floors over an open ground floor. Its hollow curve of glass looks at the amphitheatre, and its long side steps
// back twice, above the third and the sixth floor, with plants and trees on both terraces.
const [DA, DB, DE, DF, DG]: P[] = [[79.1, 12.3], [74.7, 10.7], [63.8, -25.1], [83.5, -83.5], [114.9, -72.1]];
const curve = (t: number): P => { const [x, y] = mix(DB, DE, t), b = 3.6 * Math.sin(t * Math.PI); return [x + 0.957 * b, y - 0.291 * b]; };
const TIERS = [{ low: FLOOR, high: FLOOR * 4, back: 0 }, { low: FLOOR * 4, high: FLOOR * 7, back: 3.8 }, { low: FLOOR * 7, high: FLOOR * 11, back: 7.6 }].map((tier) => {
  let end = 1; // where the curve meets the long side, further in on every step
  while (end > 0 && (curve(end)[0] - DE[0]) * 0.947 + (curve(end)[1] - DE[1]) * 0.32 < tier.back) end -= 0.002;
  return { ...tier, end, from: curve(end), to: mix(DF, DG, tier.back / far(DF, DG)) };
});
/** A point of the D Building seen from above: s from north to south, t from the stepped side to the back. */
const CURVED = 0.35;
const inD = (s: number, t: number, tier: (typeof TIERS)[number]): P =>
  mix(s < CURVED ? curve((s / CURVED) * tier.end) : mix(tier.from, tier.to, (s - CURVED) / (1 - CURVED)), mix(DA, DG, s), t);

/** The annexes: corners, the first two along the ridge. */
const ANNEX: Record<1 | 2 | 3 | 4 | 5 | 6, [P, P, P, P]> = {
  1: [[-61.6, -50.4], [30, -36.6], [33.8, -54], [-59.5, -69.2]],
  2: [[-111, -43], [-66.5, -35.3], [-64.5, -54.2], [-109, -62]],
  3: [[-114, -12.2], [-68.5, -4.4], [-66, -24.3], [-111.5, -32.1]],
  4: [[-80, 28], [-64.5, -13], [-47.5, -7.5], [-60.5, 35.5]],
  5: [[-53, 38], [-39, 0], [-22.5, 6.5], [-35.1, 44.3]],
  6: [[-36.7, 61.4], [-19.5, 11], [-2, 20], [-18.7, 67.7]],
};
/** The glass hall between the annexes, with AIUB in big letters on its red roof: a along its length (east), b across. */
const onHall = (a: number, b: number): P => [-55.5 + a * 0.993 - b * 0.12, -27 + a * 0.12 + b * 0.993];
/** AIUB, as strokes on a sheet 18 wide and 5 high. */
const LETTERS: P[][] = [[[0, 0], [2, 5], [4, 0]], [[0.8, 1.7], [3.2, 1.7]], [[6, 0], [6, 5]], [[8, 5], [8, 1], [9, 0], [11, 0], [12, 1], [12, 5]], [[14, 0], [14, 5], [17, 5], [17.8, 4.3], [17.8, 3.4], [17, 2.7], [14, 2.7]], [[17, 2.7], [18, 2], [18, 0.8], [17.2, 0], [14, 0]]];
/** The pond, a drop with its tail bent north, and the garden round it. */
const pond = (k: number, big = 1): P => { const y = 7 * Math.cos(k) * big, x = 5.4 * big * Math.sin(k) * Math.abs(Math.sin(k / 2)) ** 1.3; return [-22 + x - 0.022 * (y + 7) ** 2 * +(y > -7), -25.5 + y]; };
const GARDEN: P[] = [[-41, -14], [-12.5, -5], [-3, -13], [-2, -27], [-8, -32.5], [-38, -38], [-41, -14]];

const STAGE: P = [56, 4.5]; // the amphitheatre
/** A point of its half circle: s from the south end round the back to the north end, r metres out. */
const ring = (s: number, r: number): P => { const k = (-77 + s * 191) * (Math.PI / 180); return [STAGE[0] + Math.cos(k) * r, STAGE[1] + Math.sin(k) * r]; };
/** The grandstand, on the field's own axes: a along it, b away from the field. */
const onStand = (a: number, b: number): P => [6 + a * 0.988 + b * 0.154, -99 + a * 0.154 - b * 0.988];

export function buildCampus(): Shape {
  const spot: number[] = [], face: number[] = [], bit: number[] = [], index: number[] = [];
  let part = 0;
  /** A curved or flat sheet. `at` gives the place of (s, t) in the scene, `uv` where that is in the pattern, in metres. */
  const sheet = (at: (s: number, t: number) => V, nu: number, nv: number, stuff: number, uv: (s: number, t: number) => P) => {
    const first = spot.length / 3, e = 1e-3;
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const s = i / nu, t = j / nv, p = at(s, t), a = at(s + e, t), c = at(s, t - e), b = at(s, t + e);
      const [ax, ay, az, bx, by, bz] = [a[0] - p[0], a[1] - p[1], a[2] - p[2], b[0] - c[0], b[1] - c[1], b[2] - c[2]];
      const m = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx], l = Math.hypot(...m) || 1;
      spot.push(...p); face.push(m[0] / l, m[1] / l, m[2] / l); bit.push(part, stuff, ...uv(s, t));
    }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const q = first + i * (nv + 1) + j, w = q + nv + 1;
      index.push(q, w, q + 1, q + 1, w, w + 1);
    }
  };
  const wall = (a: P, b: P, low: number, high: number, stuff: number, n = 4) =>
    sheet((s, t) => place(...mix(a, b, s), low + (high - low) * t), n, Math.min(n, 3), stuff, (s, t) => [s * far(a, b), low + (high - low) * t]);
  /** A slope between two level edges, each with its own height. */
  const slope = (a: P, b: P, c: P, d: P, low: number, high: number, stuff: number, n = 4) =>
    sheet((s, t) => place(...mix(mix(a, b, s), mix(c, d, s), t), low + (high - low) * t), n, Math.min(n, 3), stuff, (s, t) => [s * far(a, b), t * far(a, c)]);
  const block = (ring: P[], low: number, high: number, stuff: number, top: number, n = 4) => {
    ring.forEach((p, i) => wall(p, ring[(i + 1) % ring.length], low, high, stuff, n));
    slope(ring[0], ring[1], ring[3], ring[2], high, high, top, n);
  };

  /** A round pole between two points, each east, north, height. */
  const pole = (a: V, b: V, r = 0.16) => {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d), [x, y, z] = d.map((v) => v / l);
    const flat = Math.hypot(x, y), u = flat > 0.1 ? [-y / flat, x / flat, 0] : [1, 0, 0], v = [y * u[2] - z * u[1], z * u[0] - x * u[2], x * u[1] - y * u[0]];
    sheet((s, t) => { const c = Math.cos(s * 6.2832) * r, k = Math.sin(s * 6.2832) * r; return place(a[0] + d[0] * t + u[0] * c + v[0] * k, a[1] + d[1] * t + u[1] * c + v[1] * k, a[2] + d[2] * t + u[2] * c + v[2] * k); }, 6, 1, WALL.steel, (s, t) => [s, t]);
  };
  const up = (p: P, low: number, high: number, r?: number) => pole([...p, low], [...p, high], r);
  const drum = (p: P, r: number, low: number, high: number, stuff: number) => { // a short upright cylinder with a lid
    const at = (s: number, k: number): P => [p[0] + Math.sin(s * 6.2832) * r * k, p[1] + Math.cos(s * 6.2832) * r * k];
    sheet((s, t) => place(...at(s, 1), low + (high - low) * t), 10, 1, stuff, (s, t) => [s * 6, t]);
    sheet((s, t) => place(...at(s, t), high), 10, 1, stuff, (s, t) => [s * 6, t]);
  };

  /** The name in solid letters. `on` gives the point (east, north, height) for x from -9 to 9 and y from -2.5 to 2.5. */
  const name = (on: (x: number, y: number) => V, stuff: number) => {
    for (const stroke of LETTERS) stroke.slice(1).forEach((b, i) => {
      const a = stroke[i], l = far(a, b), [x, y] = [((b[0] - a[0]) / l) * 0.5, ((b[1] - a[1]) / l) * 0.5];
      sheet((s, t) => place(...on(a[0] - x + (b[0] - a[0] + 2 * x) * s - y * (2 * t - 1) - 9, a[1] - y + (b[1] - a[1] + 2 * y) * s + x * (2 * t - 1) - 2.5)), 1, 1, stuff, () => [0.5, 0.5]);
    });
  };

  // C Building
  const [gx, , gz] = place(...C, 0), R = GLOBE.r * SCALE, mid = GLOBE.high * SCALE, deep = 0.999 - GLOBE.cut;
  sheet((s, t) => {
    const up = 0.999 - t * deep, a = s * Math.PI * 2, r = Math.sqrt(Math.max(0, 1 - up * up)) * R;
    return [gx + Math.sin(a) * r, mid + up * R, gz + Math.cos(a) * r];
  }, 72, 40, WALL.globe, (s, t) => [s * 72, 0.999 - t * deep]);
  const round = (r: number, low: number, high: number, stuff: number) =>
    sheet((s, t) => { const a = s * Math.PI * 2; return place(C[0] + Math.sin(a) * r, C[1] + Math.cos(a) * r, low + (high - low) * t); }, 40, 2, stuff, (s, t) => [s * 6.283 * r, low + (high - low) * t]);
  round(9.9, 0, 3.3, WALL.curtain);
  round(12.5, 0, 0.8, WALL.panel); round(12.5, 0.8, 1.7, WALL.slat); // the walk round the base, with its railing
  const flat = (r1: number, r2: number, high: number, stuff: number) => sheet((s, t) => { const a = s * Math.PI * 2, r = r1 + (r2 - r1) * t; return place(C[0] + Math.sin(a) * r, C[1] + Math.cos(a) * r, high); }, 48, 2, stuff, (s, t) => [s * 6.283 * r1, (r2 - r1) * t]);
  flat(9.8, 12.5, 0.8, WALL.panel); flat(12.6, 17.6, 0.12, WALL.water); round(17.6, 0, 0.5, WALL.panel); // it stands in a pool
  const door = (a: number, b: number): P => [C[0] + a * 0.985 + b * 0.17, C[1] - 9 + a * 0.17 - b * 0.985]; // the way in, from the road
  slope(door(-2.4, 0), door(2.4, 0), door(-4, 11), door(4, 11), 5.2, 3.9, WALL.slat);
  slope(door(-2, 3), door(2, 3), door(-3, 11), door(3, 11), 0.9, 0.2, WALL.panel);
  for (const a of [-3.7, 3.7]) up(door(a, 10.6), 0, 4, 0.14);
  drum([C[0] - 1, C[1] + 5], 1.2, GLOBE.high + 14.6, GLOBE.high + 15.9, WALL.steel); // the hatch on top
  up(C, GLOBE.high + GLOBE.r - 0.2, GLOBE.high + GLOBE.r + 6.5, 0.12); // the mast

  // D Building
  part = 1;
  const west = (p: P, out: number): P => [p[0] - out * 0.948, p[1] - out * 0.32]; // out from the long side
  TIERS.forEach((tier, floor) => {
    const { low, high, end, from, to } = tier, last = floor === 2, slats = high - FLOOR;
    const [n, z] = [mix(from, to, 0.02 + floor * 0.035), mix(from, to, 0.985)]; // the plain strip by the glass is wider on every step
    wall(from, n, low, high, WALL.panel); wall(z, to, low, high, WALL.panel);
    if (last) { wall(n, z, low, slats, WALL.ribbon); wall(n, z, slats, high - 0.9, WALL.louvre); wall(n, z, high - 0.9, high, WALL.panel); } // the top floor is behind dark slats
    else wall(n, z, low, high, WALL.ribbon);
    wall(to, DG, low, high, WALL.panel); wall(DG, DA, low, high, WALL.ribbon); wall(DA, DB, low, high, WALL.panel);
    sheet((s, t) => place(...curve(s * end), low + (high - low) * t), 18, 3, WALL.curtain, (s, t) => [s * end * 38, low + (high - low) * t]);
    sheet((s, t) => place(...inD(s, t, tier), high), 24, 3, WALL.panel, (s, t) => [s * 97, t * 30]);
    wall(from, to, high, high + 1.1, WALL.panel); // the edge of the planters
    if (floor) { // the white awning over the terrace, on thin posts
      const [a, b] = [mix(from, to, 0.01), mix(from, to, 0.97)], reach = last ? 3 : 1.6;
      slope(west(a, 0), west(b, 0), west(a, reach), west(b, reach), low + 3.5, low + 3, WALL.tent);
      if (last) for (let i = 0; i <= 8; i++) up(west(mix(a, b, i / 8), 2.8), low, low + 3.1, 0.1);
    }
  });
  // The open ground floor: a glass wall set back, and columns under the edge
  const low = TIERS[0], behind = [west(low.from, -3.5), west(low.to, -3.5)];
  wall(behind[0], behind[1], 0, FLOOR, WALL.curtain); wall(behind[1], DG, 0, FLOOR, WALL.panel); wall(DG, DA, 0, FLOOR, WALL.panel); wall(DA, DB, 0, FLOOR, WALL.panel);
  sheet((s, t) => place(...curve(s), t * FLOOR), 18, 1, WALL.louvre, (s, t) => [s * 38, t * FLOOR]);
  for (let i = 0; i <= 8; i++) up(west(mix(low.from, low.to, 0.01 + i * 0.122), -0.5), 0, FLOOR, 0.35);
  slope(mix(low.from, low.to, 0.12), mix(low.from, low.to, 0.42), west(mix(low.from, low.to, 0.12), 4), west(mix(low.from, low.to, 0.42), 4), 3.5, 3.3, WALL.white); // over the entrance
  // The roof: a swimming pool under a big canopy, rooms behind it, and a second canopy to the south
  const top = TIERS[2], roof = top.high;
  const deck = (a: number, b: number): P => [top.from[0] + a * 0.32 + b * 0.948, top.from[1] - a * 0.947 + b * 0.32]; // metres south along the edge, and in from it
  const patch = (a1: number, a2: number, b1: number, b2: number) => [deck(a1, b1), deck(a2, b1), deck(a2, b2), deck(a1, b2)];
  block(patch(0, 25, 5, 12), roof, roof + 0.7, WALL.panel, WALL.water);
  block(patch(-5, 34, 15, 20), roof, roof + 3.4, WALL.panel, WALL.panel);
  const canopy = (a1: number, a2: number, b1: number, b2: number, high: number, posts: number, stuff: number) => {
    const q = patch(a1, a2, b1, b2);
    slope(q[0], q[1], q[3], q[2], roof + high, roof + high, stuff);
    q.forEach((p, i) => { pole([...p, roof + high], [...q[(i + 1) % 4], roof + high], 0.22); pole([...p, roof + high - 1.1], [...q[(i + 1) % 4], roof + high - 1.1], 0.12); });
    for (let i = 0; i < posts * 4; i++) { const [a, b] = [i, i + 1].map((k) => mix(q[0], q[1], k / (posts * 4))); pole([...a, roof + high - (i % 2 ? 1.1 : 0)], [...b, roof + high - (i % 2 ? 0 : 1.1)], 0.08); } // the truss
    for (let i = 0; i < posts; i++) for (const b of [b1 + 0.6, b2 - 0.6]) up(deck(a1 + 1.5 + ((a2 - a1 - 3) * i) / (posts - 1), b), roof, roof + high, 0.4);
  };
  name((x, y) => [...deck(12.5 + x * 1.1, 8.5 + y * 1.1), roof + 0.76] as V, WALL.white); // on the bottom of the pool
  canopy(-2, 28, 3.6, 14, 5.4, 4, WALL.solar);
  canopy(38, 53, 4, 17, 5.8, 2, WALL.slat);
  up(deck(6, 17.5), roof + 3, roof + 13, 0.12);
  // The dark stair tower, and the low plant block with its cooling towers
  const south = (s: number, out: number): P => { const p = mix(DF, DG, s); return [p[0] + out * 0.341, p[1] - out * 0.94]; };
  block([south(0.34, 0), south(0.6, 0), south(0.6, 7), south(0.34, 7)], 0, roof + 3.6, WALL.tower, WALL.tower);
  for (let i = 1; i < 11; i++) block([south(0.6, 2), south(0.645, 2), south(0.645, 5.5), south(0.6, 5.5)], i * FLOOR, i * FLOOR + 1, WALL.panel, WALL.panel, 1); // its small balconies
  block([south(0.14, 0), south(1, 0), south(1, 14), south(0.14, 14)], 0, 9.6, WALL.louvre, WALL.panel);
  for (let i = 0; i < 4; i++) {
    const q = south(0.68 + (i % 2) * 0.17, 3.5 + Math.floor(i / 2) * 6);
    block([[q[0] - 2, q[1] - 2], [q[0] + 2, q[1] - 2], [q[0] + 2, q[1] + 2], [q[0] - 2, q[1] + 2]], 9.6, 12.4, WALL.louvre, WALL.panel, 1);
    drum(q, 1.5, 12.4, 13.3, WALL.steel);
    pole([...q, 13.6], [...south(0.22, 3.5 + Math.floor(i / 2) * 6), 13.6], 0.22);
  }

  // The annexes: brick halls under wide metal roofs with a white edge and a pale strip along the ridge
  part = 2;
  const grow = ([a, b, c, d]: P[], u: number, v: number): P[] => {
    const [l, w] = [far(a, b), far(a, d)], x: P = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], y: P = [(d[0] - a[0]) / w, (d[1] - a[1]) / w];
    const go = (p: P, i: number, j: number): P => [p[0] + x[0] * u * i + y[0] * v * j, p[1] + x[1] * u * i + y[1] * v * j];
    return [go(a, -1, -1), go(b, 1, -1), go(c, 1, 1), go(d, -1, 1)];
  };
  const hall = (q: P[], high: number, ridge: number, stuff: number, { gable = WALL.panel as number, over = 1, roof = WALL.roof as number, from = 0 } = {}) => {
    q.forEach((p, i) => wall(p, q[(i + 1) % 4], from, high, stuff));
    const [r1, r2] = [mix(q[0], q[3], 0.5), mix(q[1], q[2], 0.5)];
    slope(q[0], q[3], r1, r1, high, ridge, gable); slope(q[1], q[2], r2, r2, high, ridge, gable);
    const [a, b, c, d] = grow(q, over, over), [k1, k2] = [mix(a, d, 0.5), mix(b, c, 0.5)], [e, k] = [high + 0.35, ridge + 0.4];
    slope(a, b, k1, k2, e, k, roof); slope(d, c, k1, k2, e, k, roof);
    wall(a, b, e - 0.7, e + 0.1, WALL.white); wall(d, c, e - 0.7, e + 0.1, WALL.white);
    for (const [p, m] of [[a, k1], [d, k1], [b, k2], [c, k2]]) sheet((s, t) => place(...mix(p, m, s), e + (k - e) * s - 0.7 + t * 0.8), 3, 1, WALL.white, (s, t) => [s, t]);
    const [m1, m2, m3, m4] = [mix(k1, a, 0.06), mix(k2, b, 0.06), mix(k1, d, 0.06), mix(k2, c, 0.06)], near = k - (k - e) * 0.06 + 0.12;
    slope(m1, m2, k1, k2, near, k + 0.12, WALL.white); slope(m3, m4, k1, k2, near, k + 0.12, WALL.white);
  };
  /** A walkway roof of slats along a to b, reaching out from a wall, on thin posts. `n` points outwards. */
  const pergola = (a: P, b: P, n: P, wide: number, high: number) => {
    const [c, d]: P[] = [[a[0] + n[0] * wide, a[1] + n[1] * wide], [b[0] + n[0] * wide, b[1] + n[1] * wide]], posts = Math.round(far(a, b) / 6);
    slope(a, b, c, d, high + 0.4, high, WALL.slat); pole([...c, high], [...d, high], 0.1);
    for (let i = 0; i <= posts; i++) up(mix(c, d, i / posts), 0, high, 0.1);
  };
  const crate = (p: P, u: P, long: number, deep: number, low: number, high: number, stuff: number) => { // a box standing at p, its long side along u
    const at = (i: number, j: number): P => [p[0] + u[0] * long * i - u[1] * deep * j, p[1] + u[1] * long * i + u[0] * deep * j];
    block([at(-0.5, -0.5), at(0.5, -0.5), at(0.5, 0.5), at(-0.5, 0.5)], low, high, stuff, WALL.panel, 1);
  };
  const unit = (a: P, b: P): P => [(b[0] - a[0]) / far(a, b), (b[1] - a[1]) / far(a, b)];

  // Annex 1: one long low hall by the pitch, its middle roof lifted above the rest
  const one = ANNEX[1], [a1, b1, c1, d1] = one, u1 = unit(a1, b1), n1: P = [-u1[1], u1[0]], s1: P = [u1[1], -u1[0]];
  hall(one, 4.6, 7.2, WALL.brick);
  hall([mix(a1, b1, 0.41), mix(a1, b1, 0.55), mix(d1, c1, 0.55), mix(d1, c1, 0.41)], 6.3, 8.9, WALL.steel, { over: 1.3, from: 4.6 });
  pergola(a1, b1, n1, 3.6, 3.1);
  slope(d1, c1, [d1[0] + s1[0] * 3, d1[1] + s1[1] * 3], [c1[0] + s1[0] * 3, c1[1] + s1[1] * 3], 4, 3.4, WALL.white); // the lower roof on the pitch side
  wall([d1[0] + s1[0] * 3, d1[1] + s1[1] * 3], [c1[0] + s1[0] * 3, c1[1] + s1[1] * 3], 0, 3.4, WALL.louvre);
  slope(mix(a1, b1, 0.88), mix(a1, b1, 0.97), mix(mix(a1, b1, 0.88), mix(d1, c1, 0.88), 0.4), mix(mix(a1, b1, 0.97), mix(d1, c1, 0.97), 0.4), 5.6, 7.7, WALL.solar);

  // Between it and the Registrar Office: a raised field of solar panels, a white shed, water tanks on a frame
  slope([29.5, -33.5], [38, -31.8], [31.5, -43], [40, -41], 8.6, 6.2, WALL.solar);
  for (const p of [[30, -34], [37.6, -32.4], [31.8, -42.5], [39.5, -40.7]] as P[]) up(p, 0, p[1] > -38 ? 8.4 : 6.2, 0.14);
  block([[34, -43.5], [40.5, -42], [41.5, -52], [35, -53.5]], 0, 4.2, WALL.brick, WALL.white);
  const tanks = (p: P, u: P, high: number) => { for (let i = 0; i < 8; i++) drum([p[0] + u[0] * ((i % 4) - 1.5) * 1.7 - u[1] * (Math.floor(i / 4) - 0.5) * 1.8, p[1] + u[1] * ((i % 4) - 1.5) * 1.7 + u[0] * (Math.floor(i / 4) - 0.5) * 1.8], 0.75, high, high + 1.7, WALL.white); };
  crate([38, -47], u1, 7.4, 4, 5.8, 6.1, WALL.steel); tanks([38, -47], u1, 6.1);
  for (const [i, j] of [[-3.4, -1.7], [3.4, -1.7], [-3.4, 1.7], [3.4, 1.7]]) up([38 + u1[0] * i - u1[1] * j, -47 + u1[1] * i + u1[0] * j], 4, 5.8, 0.12);

  // The Registrar Office, with a covered walk in front
  const office: P[] = [[40.5, -31.2], [58.5, -27.5], [63, -47], [43.5, -52.3]];
  hall(office, 4.6, 6.6, WALL.brick, { over: 1.2 });
  pergola(office[0], office[1], n1, 3, 3.1);

  // Annexes 2 and 3: two brick floors each, face to face across a garden path
  const u2 = unit(ANNEX[2][0], ANNEX[2][1]), n2: P = [-u2[1], u2[0]], s2: P = [u2[1], -u2[0]];
  for (const i of [2, 3] as const) hall(ANNEX[i], 8, 10.6, WALL.brick);
  pergola(ANNEX[2][0], ANNEX[2][1], n2, 2.6, 3.4); pergola(ANNEX[3][3], ANNEX[3][2], s2, 2.6, 3.4);
  for (const [p, n] of [[mix(ANNEX[2][0], ANNEX[2][1], 0.62), n2], [mix(ANNEX[3][3], ANNEX[3][2], 0.62), s2]]) { // a balcony with its own roof on each side
    crate([p[0] + n[0] * 1.4, p[1] + n[1] * 1.4], u2, 7, 2.6, 4, 4.3, WALL.white); crate([p[0] + n[0] * 2.6, p[1] + n[1] * 2.6], u2, 7, 0.1, 4.3, 5.3, WALL.slat);
    slope([p[0] - u2[0] * 4, p[1] - u2[1] * 4], [p[0] + u2[0] * 4, p[1] + u2[1] * 4], [p[0] - u2[0] * 4 + n[0] * 3, p[1] - u2[1] * 4 + n[1] * 3], [p[0] + u2[0] * 4 + n[0] * 3, p[1] + u2[1] * 4 + n[1] * 3], 7.2, 6.6, WALL.slat);
  }
  // In front of Annex 2: a terrace with a curved roof and the cooling units
  const front = ANNEX[2][2], onFront = (i: number, j: number): P => [front[0] + u2[0] * i + n2[0] * j, front[1] + u2[1] * i + n2[1] * j];
  block([onFront(0, 0), onFront(9, 0), onFront(9, 17), onFront(0, 17)], 0, 4.6, WALL.louvre, WALL.white);
  sheet((s, t) => place(...onFront(0.5 + s * 8, 0.5 + t * 7), 7.2 + 1.2 * Math.sin(s * Math.PI)), 8, 1, WALL.red, (s, t) => [s * 8, t * 7]);
  for (const [i, j] of [[0.7, 0.7], [8.3, 0.7], [8.3, 7.3], [0.7, 7.3]]) up(onFront(i, j), 4.6, 7.3, 0.1);
  for (let i = 0; i < 10; i++) crate(onFront(1.6 + (i % 5) * 1.6, 11 + Math.floor(i / 5) * 3), u2, 1.2, 1.2, 4.6, 6.5, WALL.louvre);
  crate(onFront(9, 8.5), n2, 17, 0.1, 4.6, 5.6, WALL.slat);

  // Annex 7, the west end: four floors closing the garden, under a hipped roof, then a brick stair tower and a flat-roofed wing
  const seven: P[] = [[-125, -31.5], [-126, -66], [-111, -64], [-112, -31.5]];
  seven.forEach((p, i) => wall(p, seven[(i + 1) % 4], 0, 15.2, WALL.brick));
  const [h1, h2, h3, h4] = grow(seven, 1.2, 1.2), [t1, t2] = [mix(mix(h1, h4, 0.5), mix(h2, h3, 0.5), 0.2), mix(mix(h1, h4, 0.5), mix(h2, h3, 0.5), 0.8)];
  slope(h1, h2, t1, t2, 15.4, 18, WALL.white); slope(h4, h3, t1, t2, 15.4, 18, WALL.white); slope(h1, h4, t1, t1, 15.4, 18, WALL.white); slope(h2, h3, t2, t2, 15.4, 18, WALL.white);
  [h1, h2, h3, h4].forEach((p, i, all) => wall(p, all[(i + 1) % 4], 14.6, 15.5, WALL.white));
  for (const f of [1, 2, 3]) wall([-110.7, -63], [-111.7, -32], f * 3.8 - 0.3, f * 3.8 + 0.7, WALL.white); // its open corridors
  crate([-112.5, -28.8], [0, 1], 5.4, 5, 0, 19.4, WALL.tower); crate([-112.5, -28.8], [0, 1], 6, 5.6, 19.4, 19.9, WALL.white); up([-112.5, -28.8], 19.9, 25, 0.1);
  block([[-124.6, -14], [-125, -26], [-115, -26], [-114.6, -12.5]], 0, 14.6, WALL.ribbon, WALL.white);
  tanks([-120, -20], [0, 1], 14.6);

  // The glass hall: two glazed floors lifted on steel legs, a gable to the garden, a red roof
  const glassy = [onHall(-11.3, 6.8), onHall(11.3, 6.8), onHall(11.3, -6.8), onHall(-11.3, -6.8)];
  hall(glassy, 10.6, 13.4, WALL.curtain, { roof: WALL.red, over: 1.2, from: 3.6 });
  slope(glassy[0], glassy[1], glassy[3], glassy[2], 3.6, 3.6, WALL.white); slope(glassy[0], glassy[1], glassy[3], glassy[2], 7.1, 7.1, WALL.white);
  glassy.forEach((p, i) => wall(p, glassy[(i + 1) % 4], 6.9, 7.4, WALL.steel));
  for (const [i, j] of [[-11.3, 7], [0, 7], [11.6, 7], [-11.3, -7], [0, -7], [11.6, -7]]) up(onHall(i, j), 0, 10.6, 0.3);
  for (const side of [1, -1]) name((x, y) => { const b = side * (y * 0.92 - 4); return [...onHall(side * x * 0.98, b), 13.98 - Math.abs(b) * (2.85 / 8)] as V; }, WALL.white);
  crate(onHall(8, 12), u2, 5, 5, 0, 12.4, WALL.brick); crate(onHall(8, 12), u2, 5.8, 5.8, 12.4, 12.9, WALL.white); // the brick stair tower next to it

  // Annexes 4, 5 and 6: wide low roofs, and to the garden two planted terraces with the cooling units on top
  ([4, 5, 6] as const).forEach((i) => {
    const q = ANNEX[i], [, b, c] = q, u = unit(b, c), n: P = [u[1], -u[0]], wide = far(b, c);
    const on = (s: number, out: number): P => [b[0] + u[0] * s + n[0] * out, b[1] + u[1] * s + n[1] * out];
    hall(q, 8.6, 10.2, WALL.brick, { over: 0.8 });
    for (const [out, high] of [[7, 4.2], [4, 8]]) { // the two terraces, open underneath
      const [s1, s2] = [-1.5, wide + 1.5];
      slope(on(s1, 0), on(s2, 0), on(s1, out), on(s2, out), high, high, WALL.panel);
      wall(on(s1, out), on(s2, out), high - 0.7, high + 0.6, WALL.white);
      wall(on(s1, 0), on(s1, out), high - 0.7, high + 0.6, WALL.white); wall(on(s2, 0), on(s2, out), high - 0.7, high + 0.6, WALL.white);
      for (let k = 0; k <= 4; k++) up(on(s1 + 0.4 + ((s2 - s1 - 0.8) * k) / 4, out - 0.5), high === 8 ? 4.2 : 0, high - 0.6, 0.22);
    }
    if (i > 4) for (let k = 0; k < 9; k++) crate(on(1 + k * ((wide - 2) / 8), 2), u, 1.3, 1.1, 8, 10, WALL.louvre);
    pergola(on(-1.5, 7), on(wide + 1.5, 7), n, 3, 3.1);
  });
  // The gable with the name on Annex 4, facing the garden
  const [, b4, c4] = ANNEX[4], u4 = unit(b4, c4), n4: P = [u4[1], -u4[0]], sign = (s: number, out: number): P => [b4[0] + u4[0] * s + n4[0] * out, b4[1] + u4[1] * s + n4[1] * out];
  hall([sign(1.5, 0), sign(1.5, 4.4), sign(16.5, 4.4), sign(16.5, 0)], 10.6, 12.2, WALL.panel, { over: 0.6, from: 8 });
  name((x, y) => [...sign(9 + x * 0.42, 4.55), 9.6 + y * 0.42] as V, WALL.seat);
  // Between 4 and 5: a flat strip, and a white service tower with water tanks
  slope([-60, 35.5], [-49, -3], [-53, 38], [-41, 4.5], 7.4, 7.4, WALL.white);
  crate([-44.5, 0.5], [0.33, -0.94], 7, 6.5, 0, 13, WALL.panel); tanks([-44.5, 0.5], [0.33, -0.94], 13);

  // By the parking: a flat grey office with a pale hall behind it, and a long shed along the wall
  const strip: P[] = [[37.4, 79], [46.4, 52], [53.5, 54.3], [45, 81]];
  block(strip, 0, 5, WALL.ribbon, WALL.white);
  hall([[45, 80], [53.5, 54.3], [63.5, 57.5], [55, 80]], 4.6, 6.4, WALL.brick);
  hall([[4, 85.5], [50, 98], [51.6, 91.6], [5.8, 79]], 3.6, 4.6, WALL.louvre, { over: 0.8 });
  // Small tents with tables by the fish pond, along Annex 6
  const tent = ([x, y]: P) => { sheet((s, t) => { const k = s * 6.2832 + 0.33, r = t * (2.6 - 0.75 * Math.abs(Math.sin(s * Math.PI * 4))); return place(x + Math.cos(k) * r, y + Math.sin(k) * r, 3.5 - 0.9 * Math.max(0, t) ** 0.6 + 0.35 * t * (1 - Math.abs(Math.sin(s * Math.PI * 4)))); }, 24, 3, WALL.tent, (s, t) => [s * 4, t]); up([x, y], 0, 3.4, 0.08); };
  for (let i = 0; i < 9; i++) tent(mix([-15.5, 70], [2, 23], (i + 0.5) / 9));
  for (let i = 0; i < 6; i++) tent(mix([-7, 68], [6, 34], (i + 0.5) / 6));
  slope([-12.4, 68.5], [4, 24], [-10.6, 69], [5.8, 24.6], 0.5, 0.5, WALL.water);
  for (const [a, b] of [[[-12.4, 68.5], [4, 24]], [[-10.6, 69], [5.8, 24.6]]] as [P, P][]) wall(a, b, 0, 0.8, WALL.panel);

  // The pond in the garden, with its stone rim and the sculpture, and the flags in front of the hall
  const around = (s: number) => s * Math.PI * 2, middle: P = [-22.5, -27];
  sheet((s, t) => place(...mix(middle, pond(around(s)), t), 0.45), 40, 2, WALL.water, (s, t) => mix(middle, pond(around(s)), t));
  sheet((s, t) => place(...pond(around(s), 1 + t * 0.12), 0.8), 40, 1, WALL.panel, (s, t) => [s * 34, t]);
  for (const big of [1, 1.12]) sheet((s, t) => place(...pond(around(s), big), t * 0.8), 40, 1, WALL.panel, (s, t) => [s * 34, t]);
  sheet((s, t) => { // a stone drop with a hole through it
    const k = around(s), r = 0.35 + t * (0.65 + 0.9 * Math.max(0, Math.cos(k)) ** 5);
    return place(-23.6, -21.4 + Math.sin(k) * r, 1.75 + Math.cos(k) * r * (Math.cos(k) > 0 ? 1.35 : 1));
  }, 28, 2, WALL.steel, (s, t) => [s, t]);
  for (let i = 0; i < 5; i++) { const p = onHall(17.5, -4 + i * 2); up(p, 0, 7.5, 0.06); slope(p, onHall(18.6, -3.6 + i * 2), p, onHall(18.6, -3.6 + i * 2), 5.9, 7.4, i % 2 ? WALL.red : WALL.white); }

  part = 3;
  /** Rows of seats going up and out. `on` gives the map point of (along 0 to 1, metres outwards); tone 0 is steps, 1 to 3 are seats. */
  const rows = (on: (s: number, out: number) => P, [s1, s2]: P, count: number, out: number, deep: number, low: number, rise: number, tone: number, long: number, nu: number) => {
    const uv = (s: number): P => [(s1 + (s2 - s1) * s) * long, tone], at = (s: number, o: number) => on(s1 + (s2 - s1) * s, o);
    for (let i = 0; i < count; i++) {
      const o = out + i * deep, h = low + i * rise, back = tone ? 0.3 : 0;
      sheet((s, t) => place(...at(s, o + t * deep), h), nu, 1, WALL.seat, uv);
      sheet((s, t) => place(...at(s, o), Math.max(0, h - rise) + t * (h + back - Math.max(0, h - rise))), nu, 1, WALL.seat, uv);
    }
  };
  // The amphitheatre: brick steps in a half circle, a big tent pulled out to its corners above them, a fan on a mast over the stage
  const BAYS = 7, bay = (s: number) => Math.abs(Math.sin(s * Math.PI * BAYS));
  for (let i = 0; i < 6; i++) { rows(ring, [i / 6 + 0.012, (i + 1) / 6 - 0.012], 5, 9.6, 1.35, 0.45, 0.45, 1 + (i % 2), 42, 6); rows(ring, [i / 6 - 0.012, i / 6 + 0.012], 5, 9.6, 1.35, 0.45, 0.45, 0, 42, 1); }
  sheet((s, t) => {
    const cut = bay(s), r = 9.4 + 0.9 * cut + t * (9 - 3.1 * cut);
    return place(...ring(s, r), 7.6 - 2.4 * t - cut * (0.5 + 0.6 * Math.sin(t * Math.PI)));
  }, 84, 6, WALL.tent, (s, t) => [s * BAYS, t * 9]);
  for (let i = 0; i <= BAYS; i++) { up(ring(i / BAYS, 9.6), 0.5, 7.5); up(ring(i / BAYS, 18), 0, 5.2); }
  const FAN = 8, mast = ring(0.5, -4), rim = (s: number, r: number): P => { const k = (18.5 + (s - 0.5) * 172) * (Math.PI / 180); return [mast[0] + Math.cos(k) * r, mast[1] + Math.sin(k) * r]; };
  sheet((s, t) => { const cut = Math.abs(Math.sin(s * Math.PI * FAN)); return place(...rim(s, 0.4 + t * (11 - 2.1 * cut)), 6.9 - 2.3 * t - cut * t * 0.5); }, 64, 5, WALL.tent, (s, t) => [s * FAN, t * 10]);
  up(mast, 0, 10, 0.3);
  for (let i = 0; i <= FAN; i++) pole([...mast, 9.8], [...rim(i / FAN, 11), 4.7], 0.11);
  for (const i of [0, 2, 4, 6, 8]) pole([...rim(i / FAN, 11), 4.7], [...rim(i / FAN, 11.8), 0.1], 0.2);

  // The stadium gallery: a low wall, nine rows of seats between flights of steps, five arches of tent on two rows of poles
  const HALF = 18, WAVES = 5, along = (s: number, out: number) => onStand(-HALF + s * HALF * 2, out);
  const arch = (s: number) => 1.9 * Math.sqrt(Math.abs(Math.sin(s * Math.PI * WAVES)));
  wall(along(0, 0), along(1, 0), 0, 1.5, WALL.panel);
  slope(along(0, 0), along(1, 0), along(0, 1.8), along(1, 1.8), 1.5, 1.5, WALL.panel);
  for (const [s1, s2, tone] of [[0, 0.04, 0], [0.04, 0.23, 1], [0.23, 0.38, 2], [0.38, 0.455, 3], [0.455, 0.545, 0], [0.545, 0.62, 3], [0.62, 0.77, 2], [0.77, 0.96, 1], [0.96, 1, 0]]) rows(along, [s1, s2], 9, 1.8, 1.05, 1.5 + 0.5, 0.5, tone, HALF * 2, 1);
  for (const s of [0, 1]) sheet((u, t) => place(...along(s, u * 11.3), t * (1.5 + u * 4.6)), 5, 2, WALL.panel, (u, t) => [u * 11.3, t * 6]);
  wall(along(0, 11.3), along(1, 11.3), 0, 6.8, WALL.panel);
  sheet((s, t) => place(...along(s, -0.6 + t * 13.4), 8.2 + arch(s) * (1 - 0.25 * t) + 0.9 * Math.sin(t * Math.PI) - 0.7 * t), 80, 6, WALL.tent, (s, t) => [s * WAVES, t * 13]);
  sheet((s, t) => place(...along(s, -0.6), 7.75 + arch(s) + t * 0.45), 80, 1, WALL.steel, (s, t) => [s, t]);
  for (let i = 0; i <= WAVES; i++) { up(along(i / WAVES, 0.5), 1.5, 8.2, 0.2); up(along(i / WAVES, 7), 4.4, 8.4, 0.2); }
  pole([...along(0, 0.1), 2.5], [...along(1, 0.1), 2.5], 0.07);
  for (let i = 0; i <= 24; i++) up(along(i / 24, 0.1), 1.5, 2.5, 0.06);
  return { spot: new Float32Array(spot), face: new Float32Array(face), bit: new Float32Array(bit), index: new Uint32Array(index) };
}

const EDGE: P[] = [[100.7, 15.8], [128.8, -54], [123.5, -55.8], [129.8, -75.3], [80.9, -103.5], [37.3, -102.9], [26.6, -104.8], [0.6, -116.6], [-9, -118.4], [-61.6, -115.7], [-70.2, -57.4], [-111.3, -63.6], [-128.9, -65.5], [-130.7, -29.5], [-125.4, -12], [-90.1, 0.5], [-91.3, 35.4], [-71.7, 46.4], [-46.3, 50.2], [-45.9, 61.1], [12, 97], [63.4, 106.6], [93.2, 13.7]];
const inside = ([x, y]: P) => EDGE.reduce((odd, a, i) => { const b = EDGE[(i + 1) % EDGE.length]; return a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0] ? !odd : odd; }, false);

/** Everything drawn on the ground, as lines: points, then how bright. */
function drawGround() {
  const lines: { at: P[]; bright: number }[] = [];
  const box = (q: P[], bright: number, s1 = 0, s2 = 1, t1 = 0, t2 = 1) => {
    const on = (s: number, t: number) => mix(mix(q[0], q[1], s), mix(q[3], q[2], s), t);
    lines.push({ at: [on(s1, t1), on(s2, t1), on(s2, t2), on(s1, t2), on(s1, t1)], bright });
    return on;
  };
  const circle = (c: P, r: number, bright: number) => lines.push({ at: Array.from({ length: 33 }, (_, i): P => [c[0] + Math.cos((i / 16) * Math.PI) * r, c[1] + Math.sin((i / 16) * Math.PI) * r]), bright });
  const pitch: P[] = [[-60.5, -70.5], [20.2, -57.9], [27, -100.7], [-53.8, -113.3]];
  const on = box(pitch, 0.9);
  lines.push({ at: [on(0.5, 0), on(0.5, 1)], bright: 0.9 }); circle(on(0.5, 0.5), 7, 0.9);
  for (const [s1, s2] of [[0, 0.15], [0.85, 1]]) box(pitch, 0.9, s1, s2, 0.2, 0.8);
  for (const [s1, s2] of [[0, 0.06], [0.94, 1]]) box(pitch, 0.9, s1, s2, 0.36, 0.64);
  const hoops: P[] = [[30.8, -58], [45.4, -55.7], [49.5, -81.4], [34.8, -83.7]];
  const court = box(hoops, 0.8); lines.push({ at: [court(0, 0.5), court(1, 0.5)], bright: 0.8 }); circle(court(0.5, 0.5), 2.4, 0.8); circle(court(0.5, 0.12), 4, 0.6); circle(court(0.5, 0.88), 4, 0.6);
  for (const q of [[[50.4, -55.2], [60.9, -53.6], [64.5, -77.6], [54, -79.1]], [[52.4, -83.9], [70, -80.3], [72.8, -89.2], [53.8, -92.7]], [[36.7, -87.1], [49.8, -85.7], [50.5, -92.6], [37.5, -94]]] as P[][]) { const net = box(q, 0.7); lines.push({ at: [net(0, 0.5), net(1, 0.5)], bright: 0.7 }); }
  // The road in from the gate, along the D Building, past the globe
  lines.push({ at: [[-6, -119], [21, -107], [51, -100], [74, -97], [84, -90], [80, -75], [67, -37], [59, -17], [51, -16], [-7, -26], [-34, -33]], bright: 0.5 }, { at: [[51, -16], [35, 29]], bright: 0.4 });
  lines.push({ at: GARDEN, bright: 0.6 }, { at: Array.from({ length: 41 }, (_, i) => pond((i / 20) * Math.PI, 1.3)), bright: 0.5 }); // the garden, and the stones round the pond
  for (let i = 0; i < 7; i++) lines.push({ at: [[33 + i * 1.7, 17 - i * 5.3], [47 + i * 0.5, 21 - i * 5.3]], bright: 0.5 }); // motorbike parking
  lines.push({ at: [[-111, -36], [-68, -28.5]], bright: 0.4 }, { at: [[-111, -39], [-68, -31.5]], bright: 0.4 }); // the path between Annexes 2 and 3
  lines.push({ at: [...EDGE, EDGE[0]], bright: 0.35 });
  // The paving in front of the stage
  for (const r of [5.5, 7.4, 9.2]) lines.push({ at: Array.from({ length: 25 }, (_, i) => ring(i / 24, r)), bright: 0.5 });
  for (let i = 0; i <= 12; i++) lines.push({ at: [ring(i / 12, 5.5), ring(i / 12, 9.2)], bright: 0.4 });
  return lines;
}
/** Fill the campus with the same particles as buildParticles(): place, then what it is plus its brightness (0 to 0.95). */
export function dustCampus(info: Float32Array, shape: Shape, rand = seeded(21)) {
  const n = info.length / 4, out = new Float32Array(n * 4);
  let skin = 0;
  for (let i = 0; i < n; i++) if (info[i * 4] <= TURN) skin++;
  const { spots, info: what } = dust(shape, skin, rand, (p) => [2.6, 1, 0.55, 1][p]);

  // Trees where the photos have them: east, north, height of the crown, size
  const trees: number[][] = [];
  const row = (a: P, b: P, count: number, high = 5.5, size = 2.3) => { for (let i = 0; i < count; i++) { const p = mix(a, b, (i + 0.5) / count); trees.push([p[0] + rand() * 2 - 1, p[1] + rand() * 2 - 1, high * (0.8 + rand() * 0.4), size * (0.8 + rand() * 0.5)]); } };
  for (let i = 0; i < 20; i++) { const k = (i / 20) * Math.PI * 2; if (Math.cos(k + 1.4) < 0.85) trees.push([C[0] + Math.cos(k) * 20, C[1] + Math.sin(k) * 20, 3 + rand() * 2.5, 2.2 + rand()]); }
  for (let i = 1; i < GARDEN.length; i++) row(GARDEN[i - 1], GARDEN[i], Math.round(far(GARDEN[i - 1], GARDEN[i]) / 4), 4.5, 1.5);
  trees.push([-36, -33, 6, 4.5], [-37, -17, 5.5, 4]); // the two big ones by the flags
  row([60, -33], [77, -84], 14, 5); row([66, -50], [75, -78], 7, 7, 2.6); // along the D Building and the courts
  row([-4, 70], [11, 32], 11, 4.5, 2.4); // by the parking
  row([-109, -39.6], [-69, -32.6], 12, 4, 1.5); row([-109, -35], [-69, -28], 12, 4, 1.5); row([-33, 45], [-22, 14], 9, 6.5, 2); // palms between Annexes 2 and 3, and 5 and 6
  row([44, 28], [51, 1], 7, 3, 2); row([28, -103], [78, -99], 11, 4.5, 2.6); row([-66, -62], [-58, -112], 9, 4, 2); row([58, 45], [70, 26], 5, 5, 3);
  const heavy = (t: number[]) => t[3] ** 2, forest = trees.reduce((s, t) => s + heavy(t), 0);

  const ground = drawGround().flatMap(({ at, bright }) => at.slice(1).map((b, i) => ({ a: at[i], b, bright, long: far(at[i], b) * bright })));
  const inked = ground.reduce((s, l) => s + l.long, 0);
  const choose = <T>(list: T[], size: (t: T) => number, total: number) => { let k = rand() * total; return list.find((t) => (k -= size(t)) <= 0) ?? list[list.length - 1]; };
  const CARS: [P, P] = [[11, 72], [25, 24]]; // the first row of the parking; the others follow it to the east

  let next = 0;
  for (let i = 0; i < n; i++) {
    const kind = info[i * 4];
    let p: V, is: number, bright: number;
    if (kind <= TURN && rand() < 0.8) {
      p = [spots[next * 3], spots[next * 3 + 1], spots[next * 3 + 2]];
      const stuff = what[next++ * 2 + 1], high = p[1] / SCALE, up = (high - GLOBE.high) / GLOBE.r;
      const glass = stuff === WALL.curtain || (stuff === WALL.ribbon && Math.abs(((high / FLOOR) % 1) - 0.57) < 0.23)
        || (stuff === WALL.globe && up < GLOBE.cap && ((GLOBE.cap - up) / GLOBE.band) % 1 < GLOBE.glass);
      is = glass ? GRAIN.window : GRAIN.metal; bright = (glass ? 0.3 + rand() * 0.6 : 0.3 + rand() * 0.4) * (stuff === WALL.roof ? 0.6 : 1);
    } else if (kind <= TURN || kind === KIND.twig) {
      is = GRAIN.leaf; bright = 0.3 + rand() * 0.6;
      const pick = rand();
      if (pick < 0.22) { // plants on the two ledges and the roof, some of them hanging over
        const tier = TIERS[Math.floor(rand() * 3)], q = mix(tier.from, tier.to, rand()), tree = rand() < 0.3 ? 1 : 0;
        const q2 = tree ? mix(tier.from, tier.to, (Math.floor(rand() * 8) + 0.5) / 8) : q; // small trees at even distances
        p = place(q2[0] + rand() * 1.8 - 0.6, q2[1] + rand() * 1.8 - 0.9, tier.high + 1 + (tree ? 1 + rand() * 2 : rand() ** 2 * 1.2 - (rand() < 0.4 ? rand() * 1.8 : 0)));
      } else if (pick < 0.27) { // the vines on the low block at the south end
        const s = 0.2 + rand() * 0.8, q = mix(DF, DG, s), side = rand() < 0.7 ? 14.3 : rand() * 14;
        p = place(q[0] + side * 0.341, q[1] - side * 0.94, 10.3 - rand() ** 2 * 5);
      } else if (pick < 0.36) { // the ones hanging from the terraces of Annexes 4, 5 and 6
        const [, b, c] = ANNEX[([4, 5, 6] as const)[Math.floor(rand() * 3)]], q = mix(b, c, rand()), l = far(b, c), up = rand() < 0.5, out = (up ? 4.1 : 7.1) + rand() * 0.4;
        p = place(q[0] + ((c[1] - b[1]) / l) * out, q[1] - ((c[0] - b[0]) / l) * out, (up ? 8.9 : 5.1) - rand() ** 2 * 2.2);
      } else {
        const t = choose(trees, heavy, forest), k = rand() * 6.283, up = rand() * 2 - 1, r = t[3] * rand() ** 0.4, flat = Math.sqrt(1 - up * up) * r;
        p = place(t[0] + Math.cos(k) * flat, t[1] + Math.sin(k) * flat, rand() < 0.06 ? rand() * t[2] : t[2] + up * r * 0.8);
      }
    } else if (kind === KIND.field) {
      is = GRAIN.ground;
      const pick = rand();
      if (pick < 0.5) {
        const l = choose(ground, (g) => g.long, inked), q = mix(l.a, l.b, rand());
        p = place(q[0] + rand() * 0.5 - 0.25, q[1] + rand() * 0.5 - 0.25, 0.1); bright = Math.min(0.95, l.bright);
      } else if (pick < 0.62) { // parked cars
        const lane = Math.floor(rand() * 4), q = mix(...CARS, (Math.floor(rand() * 15) + 0.2 + rand() * 0.6) / 15);
        p = place(q[0] + lane * 6 + rand() * 3.6, q[1] + lane * 1.8 + rand() * 1, rand() * 1.5); bright = 0.6;
      } else { // the ground itself, only inside the walls of the campus
        let q: P;
        do q = [Math.floor(rand() * 88) * 3 - 131, Math.floor(rand() * 76) * 3 - 119]; while (!inside(q));
        p = place(...q, 0); bright = 0.22;
      }
    } else { p = [rand() * 18 - 9, rand() * 7, rand() * 12 - 8]; is = GRAIN.air; bright = 0.2; }
    out.set([...p, is + bright], i * 4);
  }
  return out;
}
export const GLOBE_AT = place(...C, 0);

/** Where a visitor can go: what the camera looks at, which side it stands on (east, north), how much steeper and how much closer than at first. */
const visit = (name: string, note: string, at: V, [e, n]: P, pitch: number, zoom: number, top = 0) => {
  const o = place(0, 0, 0), d = place(e, n, 0);
  return { name, note, at, yaw: Math.atan2(d[0] - o[0], d[2] - o[2]), pitch, zoom, pin: [at[0], top * SCALE, at[2]] as V }; // its name hangs `top` metres up
};
export const PLACES = [
  visit('Whole campus', 'Pick a building to fly to it.', place(-8, -26, 0), [-0.8, -0.6], 0.12, 1.28),
  visit('Globe', 'The C Building: seven floors, with the library inside.', place(...C, 13), [-0.7, -0.72], -0.2, 0.4, 38),
  visit('D Building', 'Ten floors over an open ground floor, with a pool on the roof.', place(82, -32, 16), [-0.93, -0.36], -0.12, 0.6, 50),
  visit('AIUB hall', "A glass hall with the university's name on its roof.", place(...onHall(4, 0), 6), [0.93, -0.36], -0.1, 0.26, 15),
  visit('Annexes', 'Low brick halls, close around the garden.', place(-52, 4, 4), [0.75, -0.66], 0.1, 0.46, 13),
  visit('Amphitheatre', 'Half a circle of seats under a tent, beside the D Building.', place(...ring(0.5, 5), 3), [-0.85, 0.52], 0.3, 0.25, 14),
  visit('Stadium', 'The covered stand beside the football pitch.', place(...onStand(0, 5), 4.5), [0.3, 0.95], -0.14, 0.21, 11),
];
