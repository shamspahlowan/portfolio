// Federated averaging, for real: nine drones, one tiny neural network, dots on a round map. No drawing in here.

export const DRONES = 9;
const HIDDEN = 8;
export const WEIGHTS = HIDDEN * 4 + 1; // two inputs and a bias into each hidden node, one weight out of it, and a last bias
const RATE = 0.8;

export type Dot = { x: number; y: number; chair: 0 | 1 };

export function random(seed: number) {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** What is really out there: two arms that curl into each other. */
export const truth = (x: number, y: number): 0 | 1 => (Math.sin(Math.atan2(y, x) + 2.4 * Math.hypot(x, y)) > 0 ? 1 : 0);

const dotAt = (angle: number, radius: number): Dot => { const x = Math.cos(angle) * radius, y = Math.sin(angle) * radius; return { x, y, chair: truth(x, y) }; };

/** Where a drone sits around the map, and so which part of it is its own. */
export const angleOf = (drone: number) => (drone / DRONES) * Math.PI * 2 - Math.PI / 2;

/** Each drone's own dots. `apart` 0: everyone sees everywhere. 1: each sees only its own slice. */
export function scans(apart: number, seed = 5): Dot[][] {
  const rand = random(seed);
  return Array.from({ length: DRONES }, (_, k) => Array.from({ length: 16 + ((k * 5) % 9) * 5 }, () => {
    const own = rand() < apart, turn = rand();
    return dotAt(own ? angleOf(k) + (turn - 0.5) * ((Math.PI * 2) / DRONES) * 1.3 : turn * Math.PI * 2, Math.sqrt(rand()) * 0.97);
  }));
}

/** Dots no drone has seen, to mark the models with. */
export const exam: Dot[] = (() => { const rand = random(99); return Array.from({ length: 600 }, () => dotAt(rand() * Math.PI * 2, Math.sqrt(rand()) * 0.97)); })();

export function fresh(seed = 3): Float64Array {
  const rand = random(seed);
  return Float64Array.from({ length: WEIGHTS }, (_, i) => (rand() * 2 - 1) * (i < HIDDEN * 3 ? 2 : 0.5));
}

/** How sure a model is that a dot is part of a chair, 0 to 1. */
export function guess(w: Float64Array, x: number, y: number) {
  let z = w[WEIGHTS - 1];
  for (let h = 0; h < HIDDEN; h++) z += w[HIDDEN * 3 + h] * Math.tanh(w[h * 3] * x + w[h * 3 + 1] * y + w[h * 3 + 2]);
  return 1 / (1 + Math.exp(-z));
}

/** One step of gradient descent on a drone's own dots. Changes `w`. */
export function train(w: Float64Array, dots: Dot[]) {
  const slope = new Float64Array(WEIGHTS), a = new Float64Array(HIDDEN);
  for (const { x, y, chair } of dots) {
    let z = w[WEIGHTS - 1];
    for (let h = 0; h < HIDDEN; h++) z += w[HIDDEN * 3 + h] * (a[h] = Math.tanh(w[h * 3] * x + w[h * 3 + 1] * y + w[h * 3 + 2]));
    const miss = 1 / (1 + Math.exp(-z)) - chair;
    slope[WEIGHTS - 1] += miss;
    for (let h = 0; h < HIDDEN; h++) {
      slope[HIDDEN * 3 + h] += miss * a[h];
      const back = miss * w[HIDDEN * 3 + h] * (1 - a[h] * a[h]);
      slope[h * 3] += back * x; slope[h * 3 + 1] += back * y; slope[h * 3 + 2] += back;
    }
  }
  for (let i = 0; i < WEIGHTS; i++) w[i] -= (RATE * slope[i]) / dots.length;
}

/** FedAvg: the average of the drones' weights, where a drone with more dots counts for more. */
export function average(models: Float64Array[], counts: number[]) {
  const n = counts.reduce((a, b) => a + b);
  return Float64Array.from({ length: WEIGHTS }, (_, i) => models.reduce((sum, w, k) => sum + (counts[k] / n) * w[i], 0));
}

export const score = (w: Float64Array) => exam.filter((d) => (guess(w, d.x, d.y) > 0.5 ? 1 : 0) === d.chair).length / exam.length;
