// The visitor's own line. It comes up from below and joins Shams's near today.
// Drawn as a thin SVG over the 3D, so it costs next to nothing.
import { lineY } from './geometry';
import { phone, upright } from './screen';

type P = [number, number];
let grown = 0; // 0 not here yet, 1 the lines have met. Kept between pages, so they only arrive once
let turn = 0; // a new page ends the old loop
const lean = { x: 0, y: 0 }, pointer = { x: 0, y: 0 };
addEventListener('pointermove', (e) => { pointer.x = (e.clientX / innerWidth) * 2 - 1; pointer.y = (e.clientY / innerHeight) * 2 - 1; }, { passive: true });

const bend = (a: P, b: P, c: P, d: P, t: number): P => {
  const s = 1 - t, at = (i: 0 | 1) => s ** 3 * a[i] + 3 * s * s * t * b[i] + 3 * s * t * t * c[i] + t ** 3 * d[i];
  return [at(0), at(1)];
};
const two = (n: number) => String(n).padStart(2, '0');

/** The moment they touch: a soft glow and a few sparks along the line. */
function burst(canvas: HTMLCanvasElement) {
  const pen = canvas.getContext('2d')!, size = canvas.offsetWidth, dpr = Math.min(devicePixelRatio, 2), start = performance.now();
  canvas.width = canvas.height = size * dpr;
  const sparks = Array.from({ length: 36 }, () => {
    const side = Math.random() < 0.75, way = side ? (Math.random() < 0.5 ? 0 : Math.PI) + (Math.random() - 0.5) * 0.9 : Math.random() * 6.283; // most fly off along the line
    return { way, fast: (0.08 + Math.random() ** 2 * 0.24) * size, big: 0.8 + Math.random() * 1.8, life: 0.5 + Math.random() * 1.1, color: ['#fff8ec', '#ed9e33', '#f2622e'][Math.floor(Math.random() * 3)] };
  });
  (function draw(now: number) {
    const t = Math.max(0, now - start) / 1000, half = size / 2;
    pen.setTransform(dpr, 0, 0, dpr, 0, 0);
    pen.clearRect(0, 0, size, size);
    if (t > 1.7 || !canvas.isConnected) return;
    pen.globalCompositeOperation = 'lighter';
    const flash = pen.createRadialGradient(half, half, 0, half, half, half * 0.32);
    flash.addColorStop(0, '#fff8ec'); flash.addColorStop(0.18, '#ed9e3399'); flash.addColorStop(1, '#f2622e00');
    pen.globalAlpha = 0.55 * Math.exp(-t * 3.5); pen.fillStyle = flash; pen.fillRect(0, 0, size, size);
    for (const s of sparks) {
      if (t > s.life) continue;
      const far = s.fast * (1 - Math.exp(-t * 4)), x = half + Math.cos(s.way) * far, y = half + Math.sin(s.way) * far + t * t * 14;
      pen.globalAlpha = 1 - t / s.life; pen.fillStyle = s.color; pen.fillRect(x, y, s.big, s.big);
    }
    requestAnimationFrame(draw);
  })(start);
}

/** `line` gives the 3D line on the screen, once there is one. `onCome` is called when the visitor's sets off, `onMeet` the moment the two touch. */
export function wireVisitor(line: (u: number) => { x: number; y: number } | undefined, onMeet: () => void, onCome: () => void) {
  const mine = ++turn, root = document.documentElement;
  const stage = document.querySelector<HTMLElement>('[data-stage]'), guest = stage?.querySelector('[data-guest]');
  if (!stage || !guest) return;
  const paths = guest.querySelectorAll('path'), tip = guest.querySelector('circle')!, you = stage.querySelector<HTMLElement>('[data-you]')!;
  const spot = stage.querySelector<HTMLElement>('[data-spot]')!, meet = stage.querySelector<HTMLElement>('[data-meet]'), shared = document.querySelector('[data-shared]');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const now = new Date(), clock = stage.querySelector('[data-now]');
  if (clock) clock.textContent = `${two(now.getHours())}:${two(now.getMinutes())}`;

  let last = 0, wait = grown ? 0 : 1.6, seen = false;
  function draw(stamp: number) {
    if (mine !== turn) return;
    const dt = last ? Math.min(0.05, (stamp - last) / 1000) : 0;
    last = stamp;
    if (shared) { // how long the two lines have run side by side
      const s = Math.floor(performance.now() / 1000), text = `${Math.floor(s / 60)}:${two(s % 60)}`;
      if (shared.textContent !== text) shared.textContent = text;
    }
    const ready = root.classList.contains('no-3d') || (root.classList.contains('has-3d') && stage!.classList.contains('grown') && !root.classList.contains('asking') && !root.classList.contains('arriving'));
    if (ready && (grown || seen) && (wait -= dt) <= 0) { // it only sets off once the place where they meet is on the screen
      const before = grown;
      grown = calm.matches ? 1 : Math.min(1, grown + dt / 4.4);
      if (!before && grown < 1) onCome();
      if (before < 1 && grown >= 1) { onMeet(); if (!calm.matches) burst(spot.querySelector('canvas')!); }
    }
    const box = stage!.getBoundingClientRect(), { width: w, height: h } = box, meetW = meet?.offsetWidth ?? 0, meetH = meet?.offsetHeight ?? 0; // every size is read before anything is written, so the page is laid out once
    const again = () => { if (calm.matches) setTimeout(() => draw(performance.now()), 400); else requestAnimationFrame(draw); };
    if (grown >= 1 && (box.bottom < 0 || box.top > innerHeight)) return again(); // scrolled away
    const down = upright() && !!meet, narrow = phone() && w < 800, u = down ? 0.74 : narrow ? 0.72 : 0.8, real = line(u), along = (u + 1) / 2, over = (1 - lineY(u)) / 2;
    const c: P = real ? [real.x - box.left, real.y - box.top] : down ? [(1 - over) * w, along * h] : [along * w, over * h];
    seen = box.top + c[1] > 0 && box.top + c[1] < innerHeight - 30;
    lean.x += (pointer.x - lean.x) * Math.min(1, dt * 2); lean.y += (pointer.y - lean.y) * Math.min(1, dt * 2);
    const [px, py] = calm.matches ? [0, 0] : [lean.x * 16, lean.y * 10];
    const from: P = down ? [w + 2, c[1] - 16] : [w * (narrow ? 0.65 : 0.39), h + 2], points: P[] = [];
    // Up from below, past the names, faster and faster until it hits
    const a: P = down ? [w * 0.8 + px, c[1] - 22 + py] : [w * (narrow ? 0.65 : 0.62) + px, h * (narrow ? 0.82 : 0.95) + py], b: P = down ? [c[0] + 40, c[1] - 40] : [w * (narrow ? 0.72 : 0.81), h * (narrow ? 0.68 : 0.77)];
    if (grown > 0) for (let i = 0; i <= 44; i++) points.push(bend(from, a, b, c, (i / 44) * grown ** 1.5));
    const drawn = points.length ? `M${points.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L')}` : '', head = points.at(-1) ?? from;
    for (const path of paths) path.setAttribute('d', drawn);
    if (!calm.matches) paths[1].style.strokeDashoffset = `${-(stamp * 0.012) % 14}`; // the dashes run towards the meeting point
    tip.setAttribute('cx', head[0].toFixed(1)); tip.setAttribute('cy', head[1].toFixed(1));
    spot.style.transform = `translate(${c[0].toFixed(1)}px, ${c[1].toFixed(1)}px)`;
    const at: P = down ? [c[0] + 12, c[1] - 2] : meet ? [Math.min(c[0] + 12, w - meetW - 4), c[1] - meetH - 26] : [c[0] + 4, c[1] - 58];
    if (meet) meet.style.transform = `translate(${at[0].toFixed(1)}px, ${at[1].toFixed(1)}px)`;
    // "You" rides ahead of the tip, and lands exactly on the "You" of the link
    const land = grown ** 5, ride = (i: 0 | 1, by: number, pad: number) => Math.min(head[i] + by, i || !down ? 1e4 : w - 42) * (1 - land) + (at[i] + pad) * land;
    you.style.transform = `translate(${ride(0, 13, 10).toFixed(1)}px, ${ride(1, -16, 8).toFixed(1)}px)`;
    stage!.classList.toggle('coming', grown > 0);
    stage!.classList.toggle('met', grown >= 1);
    again();
  }
  requestAnimationFrame(draw);
}
