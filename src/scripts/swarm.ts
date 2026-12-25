// The Signal world: a swarm of drones over a land of LiDAR rings. One scans the chair, then they teach each other what it is.
import { STUFF, dust, modeller } from './chair.ts';
import { KIND, seeded } from './geometry.ts';
import { TURN } from './track.ts';

/** Where each drone hangs in the swarm. The first is the one that scans. */
export const FORMATION = [
  [0.5, 2.0, 2.2], [-1.6, 2.7, 0.7], [2.5, 2.9, 0.6], [-0.4, 3.7, -1.2], [1.7, 4.1, -2.4],
  [-2.2, 4.4, -3.2], [4.2, 4.0, -2.6], [0.4, 5.1, -5.4], [3.4, 5.6, -6],
] as const;
export const DRONES = FORMATION.length;
/** Who hears whom: every drone and its two nearest neighbours. */
export const HEARS = [...new Set(FORMATION.flatMap((a, i) =>
  FORMATION.map((b, j) => ({ j, d: Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) }))
    .filter(({ j }) => j !== i).sort((p, q) => p.d - q.d).slice(0, 2)
    .map(({ j }) => `${Math.min(i, j)} ${Math.max(i, j)}`)))].map((pair) => pair.split(' ').map(Number) as [number, number]);

/** The scan: how far from the chair the drone flies, how high, and from how many places its view is worked out. */
export const SCAN = { reach: 2.7, height: 3.3, views: 16 } as const;
export const ROLE = { scan: 0, drone: 1, land: 2, beam: 3, air: 4 } as const;
export const ROTORS = [[0.46, 0.46], [-0.46, 0.46], [-0.46, -0.46], [0.46, -0.46]] as const;
const BODY = 0, PUCK = 5; // 1 to 4 are the rotors

/** What the drones think the scan is. Drawn to explain the rules, not taken from a trained model. */
export const CLASSES = ['chair', 'table', 'lamp', 'plant'] as const;
export const RULES = ['everyone', 'surest', 'majority'] as const;
export type Rule = (typeof RULES)[number];
/** The order they break in. They all share one fault, so they are all wrong in the same way, and sound surer than the rest. */
export const BREAKS = [0, 4, 7, 2, 5] as const;
export const belief = (drone: number, broken: boolean) => {
  if (broken) return [0.04, 0.05, 0.06, 0.85];
  const sway = Math.sin(drone * 2.4) * 0.06;
  return [0.6 + sway, 0.2 - sway * 0.5, 0.11 - sway * 0.3, 0.09 - sway * 0.2];
};
/** What the swarm is taught, under each rule. */
export function teach(answers: number[][], rule: Rule) {
  const surest = (p: number[]) => p.indexOf(Math.max(...p));
  if (rule === 'surest') return answers.reduce((best, p) => (Math.max(...p) > Math.max(...best) ? p : best));
  const heard = rule === 'majority' ? answers.map((p) => p.map((_, c) => +(c === surest(p)))) : answers;
  return CLASSES.map((_, c) => heard.reduce((sum, p) => sum + p[c], 0) / answers.length);
}

/** Around the meeting point, where the drones hang while they teach each other. The first is nearest the viewer. */
export const ringAt = (i: number): [number, number] => { const a = Math.PI / 2 - 0.16 + (i / DRONES) * Math.PI * 2; return [Math.cos(a), Math.sin(a)]; };
/** Models come in three sizes once the drones no longer need to run the same one. */
export const KINDS = [1, 0.62, 1.3] as const;
export const CORE = DRONES; // particles of the shared answer, instead of a drone's model
const LAYERS = 4;

/** Points on a small neural network: nodes in layers, and the links between them. Gives place and layer. */
function network(rand: () => number, links: number[][]): [number, number, number, number] {
  const node = (layer: number, k: number) => [((k % 3) - 1) * 0.21, (layer - (LAYERS - 1) / 2) * 0.2, (Math.floor(k / 3) - 1) * 0.21];
  const loose = () => (rand() + rand() - 1) * 0.022;
  if (rand() < 0.5) {
    const layer = Math.floor(rand() * LAYERS), [x, y, z] = node(layer, Math.floor(rand() * 9));
    return [x + loose(), y + loose(), z + loose(), layer];
  }
  const [layer, from, to] = links[Math.floor(rand() * links.length)], t = rand();
  const [a, b] = [node(layer, from), node(layer + 1, to)];
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, layer + Math.round(t)];
}

/** One drone, about 1.5 across. y is up and z is forwards. */
export function buildDrone(detail = 1) {
  const { n, pipe, box, use, shape } = modeller(detail);
  const flat = (x: number, y: number, z: number, r: number, count: number) =>
    Array.from({ length: count }, (_, i): [number, number, number] => { const a = (i / count) * Math.PI * 2; return [x + Math.cos(a) * r, y, z + Math.sin(a) * r]; });
  use(BODY);
  box([0, 0.02, 0], [0.34, 0.13, 0.5], STUFF.bone);
  box([0, 0.1, -0.03], [0.22, 0.07, 0.3], STUFF.dark);
  box([0, 0.03, 0.26], [0.14, 0.07, 0.04], STUFF.copper); // the eye
  for (const [x, z] of ROTORS) {
    pipe([[x * 0.2, 0.03, z * 0.3], [x, 0.07, z]], 0.03, STUFF.bone);
    pipe([[x, 0.02, z], [x, 0.14, z]], 0.055, STUFF.copper);
    pipe(flat(x, 0.12, z, 0.3, n(36)), 0.018, STUFF.dark, true, 6);
    pipe([[x * 0.32, -0.02, z * 0.4], [x * 0.42, -0.26, z * 0.5]], 0.014, STUFF.bone, false, 5);
  }
  for (const s of [-1, 1]) pipe([[s * 0.19, -0.26, -0.32], [s * 0.19, -0.26, 0.32]], 0.016, STUFF.bone, false, 5);
  ROTORS.forEach(([x, z], i) => { use(i + 1); box([x, 0.155, z], [0.54, 0.012, 0.045], STUFF.bone); });
  use(PUCK);
  pipe([[0, -0.2, 0], [0, -0.06, 0]], 0.1, STUFF.copper, false, n(20));
  pipe(flat(0, -0.13, 0, 0.104, n(24)), 0.012, STUFF.screen, true, 5);
  box([0.1, -0.13, 0], [0.03, 0.09, 0.05], STUFF.bone);
  return shape();
}

/**
 * Which of the drone's views can see each point: bit k is set when nothing is nearer along the same ray
 * from view k. This is what makes the gaps in the scan true gaps.
 */
export function seenFrom(points: Float32Array) {
  const n = points.length / 3, wide = Math.max(24, Math.round(Math.sqrt(n / 4)));
  const seen = new Uint16Array(n), cell = new Int32Array(n), far = new Float32Array(n);
  for (let k = 0; k < SCAN.views; k++) {
    const a = (k / SCAN.views) * Math.PI * 2, eye = [Math.cos(a) * SCAN.reach, SCAN.height, Math.sin(a) * SCAN.reach];
    const near = new Float32Array(wide * wide).fill(Infinity);
    for (let i = 0; i < n; i++) {
      const [x, y, z] = [points[i * 3] - eye[0], points[i * 3 + 1] - eye[1], points[i * 3 + 2] - eye[2]];
      const ahead = -(x * Math.cos(a) + z * Math.sin(a)), side = z * Math.cos(a) - x * Math.sin(a), flat = Math.hypot(x, z);
      const u = Math.atan2(side, ahead) / 2.4 + 0.5, v = Math.atan2(-y, flat) / 1.6;
      cell[i] = Math.min(wide - 1, Math.max(0, Math.floor(u * wide))) + wide * Math.min(wide - 1, Math.max(0, Math.floor(v * wide)));
      far[i] = Math.hypot(x, y, z);
      if (far[i] < near[cell[i]]) near[cell[i]] = far[i];
    }
    for (let i = 0; i < n; i++) if (far[i] < near[cell[i]] + 0.14) seen[i] |= 1 << k;
  }
  return seen;
}

/** When the sweep reaches a point: the drone scans from the top of the chair down. */
export const sweepAt = (y: number) => Math.min(1, Math.max(0, 1 - y / 2.9));

/** Fill the Signal world for the same particles as buildParticles(). `chair` holds the skin of the chair, from buildMind(). */
export function buildSwarm(info: Float32Array, chair: Float32Array, rand = seeded(21)) {
  const n = info.length / 4;
  const spot = new Float32Array(n * 4), role = new Float32Array(n * 2);
  const net = new Float32Array(n * 4); // place in a model or in a bar, then whose it is and its layer
  const links = Array.from({ length: 36 }, (_, i) => [i % (LAYERS - 1), Math.floor(rand() * 9), Math.floor(rand() * 9)]);
  const scanned: number[] = [], skin: number[] = [], light: number[] = [];
  for (let i = 0; i < n; i++) {
    const pick = rand(), kind = info[i * 4];
    if (kind === KIND.twig || (kind <= TURN && pick < 0.1)) light.push(i);
    else if (kind <= TURN) (pick < 0.28 ? skin : scanned).push(i);
  }

  const hull = dust(buildDrone(0.6), skin.length, rand, (part) => (part === PUCK ? 3 : part ? 0.5 : 1));
  skin.forEach((i, k) => { spot.set([...hull.spots.subarray(k * 3, k * 3 + 3), hull.info[k * 2]], i * 4); role.set([ROLE.drone, k % DRONES], i * 2); });

  const surface = new Float32Array(scanned.length * 3);
  scanned.forEach((i, k) => surface.set(chair.subarray(i * 3, i * 3 + 3), k * 3));
  const seen = seenFrom(surface);
  const land = (): [number, number] => { // rings that widen with distance, mostly in front of the viewer
    const ring = 0.5 * 1.045 ** Math.floor(rand() ** 0.75 * 84);
    return [ring * (1 + (rand() - 0.5) * 0.004), rand() < 0.8 ? Math.PI * (1 + rand()) : Math.PI * rand()];
  };
  scanned.forEach((i, k) => {
    spot.set([...land(), seen[k], 0], i * 4); role.set([ROLE.scan, 0], i * 2);
    if (k % 8 === 0) net.set([Math.floor(rand() * CLASSES.length), rand(), rand() * 2 - 1, CORE + rand() * 0.9], i * 4);
    else { const [x, y, z, layer] = network(rand, links); net.set([x, y, z, (k % DRONES) + layer / 10], i * 4); }
  });

  for (let i = 0; i < n; i++) {
    const kind = info[i * 4];
    if (kind === KIND.field) { spot.set([...land(), 0, 0], i * 4); role.set([ROLE.land, 0], i * 2); }
    else if (kind === KIND.dust) { spot.set([rand() * 20 - 10, rand() * 8, rand() * 14 - 9, 0], i * 4); role.set([ROLE.air, 0], i * 2); }
  }
  for (const i of light) { // on its way to a point of the chair, or a message between two drones
    const k = Math.floor(rand() * scanned.length);
    spot.set([...surface.subarray(k * 3, k * 3 + 3), seen[k]], i * 4); role.set([ROLE.beam, Math.floor(rand() * HEARS.length)], i * 2);
  }
  return { spot, role, net, surface, seen };
}
