// The App world: Lexis on a phone, with word cards circling it. A card fades as the word is forgotten.
import { KIND, seeded } from './geometry.ts';

/** From the app's own list of the 1,500 words it teaches first. */
export const WORDS = [
  ['capricious', 'given to sudden, unpredictable changes'],
  ['obdurate', "stubbornly refusing to change one's mind"],
  ['ephemeral', 'lasting a very short time'],
  ['meticulous', 'extremely careful about details'],
  ['laconic', 'using very few words'],
  ['specious', 'seemingly plausible but actually false'],
  ['audacious', 'boldly daring'],
  ['mitigate', 'to make less severe or painful'],
] as const;
/** When the app's scheduler (FSRS, 90% retention) brings a word back, if you keep knowing it. */
export const GAPS = ['10 minutes', '4 days', '14 days', '45 days', '135 days'];
export const ORBITS = [1.35, 1.65, 1.95, 2.25, 2.55];
export const THINGS = WORDS.length + 1; // the phone, then the cards
export const FILL = { phone: 0, screen: 1, card: 2 } as const;
export const APP = { ring: 20, spark: 21, air: 22 } as const;

const PHONE = { w: 1.5, h: 3.1, d: 0.13, r: 0.23 };
const CARD = { w: 1.5, h: 0.375, d: 0.05, r: 0.09 };
const GLASS = 0.05; // frame around the screen

type Slab = { w: number; h: number; d: number; r: number };
/** Point on a rounded rectangle, t from 0 to 1, and the way it faces. */
function rim({ w, h, r }: Slab, t: number) {
  const straight = [h - 2 * r, w - 2 * r, h - 2 * r, w - 2 * r], bend = (Math.PI * r) / 2;
  let d = t * (2 * (w + h - 4 * r) + 4 * bend);
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2, [c, s] = [Math.round(Math.cos(a)), Math.round(Math.sin(a))];
    const [halfOut, half] = k % 2 ? [h / 2, w / 2] : [w / 2, h / 2];
    if (d <= straight[k]) { const l = d - half + r; return { x: c * halfOut - s * l, y: s * halfOut + c * l, nx: c, ny: s }; }
    d -= straight[k];
    if (d <= bend || k === 3) {
      const b = a + d / r, [ox, oy] = [halfOut - r, half - r];
      return { x: c * ox - s * oy + Math.cos(b) * r, y: s * ox + c * oy + Math.sin(b) * r, nx: Math.cos(b), ny: Math.sin(b) };
    }
    d -= bend;
  }
  throw new Error('unreachable');
}

export function buildLexis() {
  const spot: number[] = [], face: number[] = [], bit: number[] = [], index: number[] = []; // bit: thing, fill, u, v
  function slab(thing: number, size: Slab, fill: number, z = 0, frontOnly = false) {
    const N = 64, soft = Math.min(0.03, size.d * 0.45), { w, h, d } = size;
    const small = { ...size, w: w - soft * 2, h: h - soft * 2, r: size.r - soft };
    const rings = frontOnly ? [[size, d / 2, 1]] as const : [[small, d / 2, 1], [size, d / 2 - soft, 0], [size, -d / 2 + soft, 0], [small, -d / 2, -1]] as const;
    const put = (x: number, y: number, pz: number, n: [number, number, number]) => {
      spot.push(x, y, pz + z); face.push(...n); bit.push(thing, fill, x / w + 0.5, y / h + 0.5);
      return spot.length / 3 - 1;
    };
    const starts = rings.map(([shape, pz, front]) => {
      const first = spot.length / 3;
      for (let i = 0; i <= N; i++) { const p = rim(shape, i / N); put(p.x, p.y, pz, front ? [0, 0, front] : [p.nx, p.ny, 0]); }
      return first;
    });
    for (let k = 0; k < starts.length - 1; k++) for (let i = 0; i < N; i++) {
      const [a, b] = [starts[k] + i, starts[k + 1] + i];
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
    for (const [k, n] of (frontOnly ? [[0, 1]] : [[0, 1], [3, -1]]) as [number, number][]) {
      const mid = put(0, 0, rings[k][1], [0, 0, n]);
      for (let i = 0; i < N; i++) index.push(mid, starts[k] + i, starts[k] + i + 1);
    }
  }
  slab(0, PHONE, FILL.phone);
  slab(0, { w: PHONE.w - GLASS * 2, h: PHONE.h - GLASS * 2, d: 0, r: PHONE.r - GLASS }, FILL.screen, PHONE.d / 2 + 0.004, true);
  WORDS.forEach((_, i) => slab(i + 1, CARD, FILL.card));
  return { spot: new Float32Array(spot), face: new Float32Array(face), bit: new Float32Array(bit), index: new Uint32Array(index) };
}

/**
 * Fill the App world for the same particles as buildParticles(). `ink` holds, for each word, points of its
 * letters on the card, from 0 to 1.
 */
export function buildApp(info: Float32Array, ink: [number, number][][], rand = seeded(13)) {
  const n = info.length / 4;
  const app = new Float32Array(n * 3), of = new Float32Array(n * 2); // of: thing or APP, brightness
  for (let i = 0; i < n; i++) {
    const kind = info[i * 4], pick = rand(), loose = rand() ** 4 * 0.1;
    if (kind === KIND.field) {
      app.set([Math.floor(rand() * ORBITS.length), rand() * 6.2832, (rand() - 0.5) ** 3 * 0.5], i * 3); of.set([APP.ring, 1], i * 2);
    } else if (kind === KIND.twig) {
      app.set([rand() * 6.2832, rand(), rand() * 2 - 1], i * 3); of.set([APP.spark, 1], i * 2);
    } else if (kind === KIND.dust) {
      app.set([rand() * 16 - 8, rand() * 9 - 4.5, rand() * 9 - 6], i * 3); of.set([APP.air, 1], i * 2);
    } else if (pick < 0.34) { // the phone's edge, and a little on its back
      const p = rim(PHONE, rand()), side = rand();
      if (side < 0.8) app.set([p.x + p.nx * loose, p.y + p.ny * loose, (rand() - 0.5) * PHONE.d], i * 3);
      else app.set([(rand() - 0.5) * PHONE.w * 0.9, (rand() - 0.5) * PHONE.h * 0.9, -PHONE.d / 2 - loose], i * 3);
      of.set([0, side < 0.8 ? 1 : 0.4], i * 2);
    } else {
      const k = Math.floor(rand() * WORDS.length), letters = ink[k];
      if (pick < 0.8 && letters.length) {
        const [u, v] = letters[Math.floor(rand() * letters.length)];
        app.set([(u - 0.5) * CARD.w, (v - 0.5) * CARD.h, CARD.d / 2 + 0.01 + loose * 0.5], i * 3); of.set([k + 1, 1], i * 2);
      } else {
        const p = rim(CARD, rand());
        app.set([p.x + p.nx * loose, p.y + p.ny * loose, (rand() - 0.5) * CARD.d], i * 3); of.set([k + 1, 0.55], i * 2);
      }
    }
  }
  return { app, of };
}

/** Draw every word once, for the cards' texture and for the particles that sit on the letters. */
export function drawWords() {
  const sheet = Object.assign(document.createElement('canvas'), { width: 1024, height: 256 * WORDS.length });
  const pen = sheet.getContext('2d', { willReadFrequently: true })!;
  Object.assign(pen, { font: '124px "Departure Mono", monospace', fillStyle: '#fff', textAlign: 'center', textBaseline: 'middle' });
  const ink = WORDS.map(([word], k) => {
    pen.fillText(word, 512, 256 * k + 122, 930);
    const { data } = pen.getImageData(0, 256 * k, 1024, 256);
    const points: [number, number][] = [];
    for (let y = 0; y < 256; y += 4) for (let x = 0; x < 1024; x += 4) if (data[(y * 1024 + x) * 4 + 3] > 128) points.push([x / 1024, 1 - y / 256]);
    return points;
  });
  return { sheet, ink };
}
