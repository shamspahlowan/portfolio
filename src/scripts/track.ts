// The ride from the life line to Silicon. Everything here is in the track's own space, far bigger than the timeline.
type V = [number, number, number];

export const LENGTH = 72;
export const TURNOFF = 0.8; // where Silicon leaves the life line
const FORKS = [ // the branches you pass: where, which way, how high
  { q: 0.12, side: -1, rise: 4 },
  { q: 0.27, side: 1, rise: 5 },
  { q: 0.42, side: -1, rise: -3 },
  { q: 0.53, side: -1, rise: 4 },
  { q: 0.61, side: 1, rise: 6 },
];
/** Number of the branch you turn into: the last one. */
export const TURN = FORKS.length + 1;

const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const add = (p: V, d: V, k: number): V => [p[0] + d[0] * k, p[1] + d[1] * k, p[2] + d[2] * k];
const unit = (v: V): V => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

const wind = (q: number) => q * 7.4;
/** Middle of the track: level at both ends, hills and bends between. */
export function centre(q: number): V {
  const alive = smooth(0, 0.2, q) * (1 - smooth(0.86, 1, q));
  return [5.5 * Math.sin(wind(q)) * alive, 3.6 * Math.sin(q * 11 + 0.4) * alive, -LENGTH * q];
}

/** Position and directions at q. The track banks into its bends. */
export function trackAt(q: number) {
  const at = centre(q);
  const ahead = unit(add(centre(q + 0.004), centre(q - 0.004), -1));
  const alive = smooth(0, 0.2, q) * (1 - smooth(0.86, 1, q));
  const right = unit(cross(ahead, unit([-0.55 * Math.sin(wind(q)) * alive, 1, 0])));
  return { at, ahead, right, up: cross(right, ahead) };
}

export const GAUGE = 0.62;

/** Swing a piece of track away from the main line. Way 0 is the life line going on without you, then the branches you pass. */
export function leave(p: V, t: number, way: number): V {
  const { side, rise } = way ? FORKS[way - 1] : { side: -1, rise: 3 };
  return [p[0] + side * 13 * t * t, p[1] + rise * t * t, p[2]];
}
leave.start = (way: number) => FORKS[way - 1].q;

/** Where a home particle goes on the track, and its tint (0 bone, 1 ember, 2 amber) and brightness. */
export function onTrack(kind: number, rand: () => number): { p: V; tint: number; bright: number } {
  /** Sparks close around the two rails. The rails themselves are solid, see solid.ts. */
  const piece = (q: number): { p: V; bright: number } => {
    const f = trackAt(q);
    const a = rand() * Math.PI * 2, r = 0.05 + rand() ** 2 * 0.3;
    const rail = rand() < 0.5 ? -GAUGE : GAUGE;
    return { p: add(add(f.at, f.right, rail + Math.cos(a) * r), f.up, Math.sin(a) * r), bright: 1 };
  };

  if (kind === 0) { // the life line, which carries straight on where Silicon turns off
    if (rand() < 0.12) {
      const t = rand();
      const { p, bright } = piece(TURNOFF + t * 0.24);
      return { p: leave(p, t, 0), tint: 0, bright };
    }
    return { ...piece(-0.08 + rand() * (TURNOFF + 0.08)), tint: 0 };
  }
  if (kind === TURN) return { ...piece(TURNOFF + rand() * 0.26), tint: rand() < 0.4 ? 2 : 1 };
  if (kind < TURN) {
    const t = rand();
    const { p, bright } = piece(leave.start(kind) + t * 0.24);
    return { p: leave(p, t, kind), tint: 1, bright };
  }
  if (kind === TURN + 3) { // ground, in rows
    const z = -Math.floor(rand() * 90) * 1.1 + 6;
    const x = (Math.floor(rand() * 90) - 45) * 0.9;
    return { p: [x, -7.5 + 1.3 * Math.sin(x * 0.22 + z * 0.1) + 0.8 * Math.sin(z * 0.27 - x * 0.1), z], tint: 1, bright: 0.9 };
  }
  // sparks in the air around the track
  const q = rand() * 1.1;
  const c = centre(q);
  const a = rand() * Math.PI * 2, r = 3.2 + rand() * 9;
  return { p: [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r, c[2]], tint: rand() < 0.5 ? 0 : 2, bright: 0.8 };
}
