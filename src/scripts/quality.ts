// How much 3D a device gets. A tiny test guesses before anything is built, the real scene is timed behind the question at the door,
// and if it is still slow later, it goes down a level.
/** `over`: a screen with a lower ratio is still drawn this sharp and then shrunk, in place of the samples. Rounder dots, and less work than samples. */
export interface Level { dots: number; dpr: number; glow: boolean; samples: number; over?: number }

const BIG: Level[] = [
  { dots: 12000, dpr: 1, glow: false, samples: 0 },
  { dots: 27000, dpr: 1, glow: true, samples: 0 },
  { dots: 50000, dpr: 1.5, glow: true, samples: 2 },
  { dots: 90000, dpr: 2, glow: true, samples: 4 },
  { dots: 140000, dpr: 2, glow: true, samples: 4 },
  { dots: 200000, dpr: 2, glow: true, samples: 4, over: 2 },
];
const SMALL: Level[] = [
  { dots: 6000, dpr: 1, glow: false, samples: 0 },
  { dots: 10000, dpr: 1.25, glow: true, samples: 0 },
  { dots: 15000, dpr: 1.5, glow: true, samples: 2 },
  { dots: 24000, dpr: 1.5, glow: true, samples: 4 },
  { dots: 36000, dpr: 2, glow: true, samples: 4 },
];
export const levels = (small: boolean) => (small ? SMALL : BIG);
export const top = (small: boolean) => levels(small).length - 1;
/** How sharp a level is drawn on a screen with this ratio. */
export const sharp = (level: Level, ratio: number) => Math.min(Math.max(ratio, level.over ?? 0), level.dpr);
export const SLOW = 21; // ms. A device that stays above this, under about 48 fps, goes down a level
export const BUDGET = 9; // ms of drawing per frame. 60 fps gives 16.7, and the page itself needs some of it

/** Fewer dots have to work harder, so the picture keeps its light. */
export const gainOf = (dots: number, small: boolean) => (small ? 1.5 * Math.sqrt(15000 / dots) : Math.sqrt(90000 / dots));

/** The highest level that should fit, from the tiny test. A bit hopeful, because the timing behind the question can only lower it.
 *  The numbers come from timing each level on an M4 at 1440 x 900 and 2880 x 1800: work for the dots, for the pixels, and a little for the rest. */
export function guess(probe: number, small: boolean, area: number, ratio: number) {
  for (let i = top(small); i > 0; i--) {
    const level = levels(small)[i], { dots } = level, drawn = sharp(level, ratio);
    const pixels = area * drawn ** 2 * (drawn > ratio ? 0.3 : 1); // without samples a pixel takes a third of the time
    if (probe * (dots * 1.6e-5 + pixels * 3.6e-7 + 0.2) <= BUDGET * 1.3) return i;
  }
  return 0;
}

/** Watches the real frames, one average at a time, and says which level to be on. Two slow ones in a row go down a level.
 *  If two levels down changes nothing, the dots are not the problem (a battery saver holds the screen at 30), so they come back. */
export function governor(start: number, limit: number) {
  let level = start, base = start, before = 0, tries = 0, armed = false, done = false;
  return (mean: number) => {
    if (done) return level;
    if (mean < limit) { armed = false; tries = 0; base = level; return level; }
    if (!armed) { armed = true; return level; }
    armed = false;
    if (tries && mean < before * 0.85) { tries = 0; base = level; } // it helped, so carry on from here
    if (tries === 2 || level === 0) { done = true; level = base; return level; }
    if (!tries) before = mean;
    tries++;
    return --level;
  };
}

/** Times the graphics card on a small drawing of its own, before anything is built: ms for 100,000 dots. Takes a few tenths of a second, in small pieces. */
export async function probe(): Promise<number> {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const gl = canvas.getContext('webgl2', { antialias: false, powerPreference: 'high-performance' });
  if (!gl) return Infinity;
  try {
    const program = gl.createProgram();
    for (const [type, code] of [
      [gl.VERTEX_SHADER, `#version 300 es
        void main() {
          float i = float(gl_VertexID); vec3 p = fract(sin(vec3(i, i + 1.7, i + 3.1) * vec3(12.9, 78.2, 37.7)) * 43758.5);
          for (int k = 0; k < 6; k++) p = fract(p * 1.7 + sin(p.zxy * 6.3) * .3);
          gl_Position = vec4(p.xy * 2. - 1., 0., 1.); gl_PointSize = 3. + p.z * 9.;
        }`],
      [gl.FRAGMENT_SHADER, `#version 300 es
        precision highp float; out vec4 color;
        void main() { float d = length(gl_PointCoord - .5) * 2.; color = vec4(vec3(1., .6, .2) * exp(-d * d * 4.5) * .1, .1); }`],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, code); gl.compileShader(shader); gl.attachShader(program, shader);
    }
    gl.linkProgram(program); gl.useProgram(program);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    const pixel = new Uint8Array(4), runs: number[] = [];
    const began = performance.now();
    // Twice the dots each time until it takes long enough to time well. The first ones also wake the card up.
    for (let dots = 20000; runs.length < 3 && performance.now() - began < 400;) {
      await new Promise((r) => setTimeout(r, 8)); // let the sign keep moving in between
      const t = performance.now();
      gl.drawArrays(gl.POINTS, 0, dots);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); // waits until it is really drawn
      const ms = performance.now() - t;
      if (ms < 6 && dots < 2e6) dots *= 2;
      else runs.push((ms * 100000) / dots);
    }
    return runs.length ? Math.min(...runs) : Infinity; // not even one in time is a no
  } finally {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

/** The frame time that only the slowest 5% go over, from a count per millisecond. */
export function p95(count: Uint32Array, frames: number) {
  let left = frames * 0.05;
  for (let ms = count.length - 1; ms > 0; ms--) if ((left -= count[ms]) <= 0) return ms;
  return 0;
}
