// The solid life line: a core with three wires wound around it, for the line and each branch.
// Every vertex also knows its place on the ride, where two wires unwind into the rails.
import { BRANCHES, TWIGS, branchDepth, branchPoint, lineY } from './geometry.ts';
import { GAUGE, LENGTH, TURN, TURNOFF, leave, trackAt } from './track.ts';

type V = [number, number, number];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v: V): V => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

const EDGE = 1.35; // the line runs a little past both sides of the screen
/** Parts of the object. The shader colours by these. */
export const PART = { core: 0, wire: 1, frame: 2 } as const;

const ALL = [...BRANCHES, ...TWIGS];

/** Home position of a path. Path 0 is the life line, then the branches, then the small unknown ones. */
function homeAt(path: number, s: number): V {
  if (path === 0) { const x = (s * 2 - 1) * EDGE; return [x, lineY(x), 0]; }
  const b = ALL[path - 1];
  return [...branchPoint(b, s), branchDepth(b, s)];
}

/** The same path on the ride. */
function rideAt(path: number, s: number, side: number, up: number): V {
  if (path > TURN) { // a spur that leaves the track and stops in the air
    const { u, height } = ALL[path - 1];
    const f = trackAt(((u + EDGE) / (2 * EDGE)) * TURNOFF + s * 0.05);
    const out = (path % 2 ? 1 : -1) * (GAUGE + 3.4 * s ** 1.6);
    return [0, 1, 2].map((k) => f.at[k] + f.right[k] * out + f.up[k] * (Math.sign(height) * 2.4 * s ** 2)) as V;
  }
  const q = path === 0 ? -0.08 + s * 1.12 : path === TURN ? TURNOFF + s * 0.26 : 0;
  const place = (q: number): V => {
    const f = trackAt(q);
    return [0, 1, 2].map((k) => f.at[k] + f.right[k] * side + f.up[k] * up) as V;
  };
  if (path === 0) return q < TURNOFF ? place(q) : leave(place(q), (q - TURNOFF) / 0.24, 0);
  return path === TURN ? place(q) : leave(place(leave.start(path) + s * 0.24), s, path);
}

/** `detail` 1 for desktop, about 0.5 for phones. */
export function buildSolid(detail = 1) {
  const out = { at: [] as number[], dir: [] as number[], coil: [] as number[], way: [] as number[], ride: [] as number[], rideNormal: [] as number[], round: [] as number[] };
  const index: number[] = [];

  /** Skin a tube over `rings` centres. `ref` is any direction that is never parallel to the tube. */
  function skin(centres: V[], sides: number, thick: number, closed: boolean, ref: V, put: (i: number) => void) {
    const first = out.round.length / 2;
    const n = centres.length;
    centres.forEach((c, i) => {
      const t = unit(sub(centres[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], centres[closed ? (i + n - 1) % n : Math.max(0, i - 1)]));
      const right = unit(cross(t, ref)), up = cross(right, t);
      for (let k = 0; k <= sides; k++) { // one extra, so the surface pattern meets itself
        const a = (k / sides) * Math.PI * 2;
        put(i);
        out.ride.push(...c);
        out.rideNormal.push(...right.map((r, j) => r * Math.cos(a) + up[j] * Math.sin(a)));
        out.round.push(a, thick);
      }
    });
    for (let i = 0; i < (closed ? n : n - 1); i++) for (let k = 0; k < sides; k++) {
      const [a, b] = [first + i * (sides + 1), first + ((i + 1) % n) * (sides + 1)];
      const l = k + 1;
      index.push(a + k, b + k, a + l, a + l, b + k, b + l);
    }
  }

  const born = (path: number, s: number, x: number) => (path === 0 ? Math.abs(x) * 0.35 : path > TURN ? 0.5 + s * 0.4 : 0.42 + (path - 1) * 0.03 + s * 0.36);
  function home(path: number, s: number, part: number, coil: number[]) {
    const p = homeAt(path, s);
    const e = 1e-3;
    const d = sub(homeAt(path, s + (s < 0.5 ? e : 0)), homeAt(path, s - (s < 0.5 ? 0 : e)));
    out.at.push(...p);
    out.dir.push(...d.map((v) => v / e));
    out.coil.push(...coil);
    out.way.push(path, s, part, born(path, s, p[0]));
  }

  for (let path = TURN + 1; path <= ALL.length; path++) {
    const rings = Math.round(60 * detail);
    for (const strand of [0, 1]) {
      const centres = Array.from({ length: rings }, (_, i) => rideAt(path, i / (rings - 1), 0, 0));
      skin(centres, 6, strand ? 0.012 : 0.028, false, [0, 1, 0], (i) => {
        const s = i / (rings - 1);
        home(path, s, strand ? PART.wire : PART.core, [0, strand ? 0.07 * Math.min(1, s * 4) : 0, (strand ? 0.006 : 0.02) * (1 - 0.6 * s), 60]);
      });
    }
  }

  for (let path = 0; path <= TURN; path++) {
    const rings = Math.round((path === 0 ? 640 : 200) * detail);
    const slim = path === 0 ? 1 : 0.8;
    const shrink = path === 0 ? 1 : 0.9; // a branch hides inside the line until it leaves it
    for (let strand = 0; strand < 4; strand++) {
      const core = strand === 0;
      const side = strand === 1 ? -GAUGE : strand === 2 ? GAUGE : 0; // the third wire folds into the spine
      const centres = Array.from({ length: rings }, (_, i) => rideAt(path, i / (rings - 1), side, side ? 0 : -0.42));
      skin(centres, core ? 10 : 6, (core ? 0.055 : side ? 0.045 : 0.03) * shrink, false, [0, 1, 0], (i) => {
        const s = i / (rings - 1);
        const tip = path === 0 ? 1 : 1 - 0.75 * s ** 2; // branches get finer towards the end
        const out = path === 0 ? 1 : Math.min(1, s * 4) * (1 - s * 0.6);
        home(path, s, core ? PART.core : PART.wire, [
          ((strand - 1) / 3) * Math.PI * 2, core ? 0 : 0.165 * slim * out, (core ? 0.05 : 0.011) * slim * tip, path === 0 ? 26 : 34,
        ]);
      });
    }

    // Sleepers and gates. They have no size on the timeline, and grow out of the core for the ride.
    const long = path === 0 ? LENGTH * 1.12 : path === TURN ? LENGTH * 0.26 : LENGTH * 0.24;
    for (let d = 1.1; d < long; d += 1.1) {
      const s = d / long;
      const v = [rideAt(path, s, -GAUGE, 0), rideAt(path, s, 0, -0.42), rideAt(path, s, GAUGE, 0)];
      skin(v, 4, 0.026, false, [0, 0, 1], () => home(path, s, PART.frame, [0, 0, 0, 0]));
    }
    if (path === 0 || path === TURN) for (let d = 5; d < (path ? long : LENGTH * (TURNOFF + 0.06)); d += 6) {
      const s = d / long;
      const n = Math.round(56 * detail);
      const ring = Array.from({ length: n }, (_, i) => {
        const a = (i / n) * Math.PI * 2;
        return rideAt(path, s, Math.cos(a) * 2.3, 0.8 + Math.sin(a) * 2.3);
      });
      skin(ring, 5, 0.022, true, [0, 0, 1], () => home(path, s, PART.frame, [0, 0, 0, 0]));
    }
  }
  const pack = (a: number[]) => new Float32Array(a);
  return {
    at: pack(out.at), dir: pack(out.dir), coil: pack(out.coil), way: pack(out.way),
    ride: pack(out.ride), rideNormal: pack(out.rideNormal), round: pack(out.round), index: new Uint32Array(index),
  };
}
