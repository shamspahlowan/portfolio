// The question at the door. The warning sign is the life line bent into a loop, with small branches getting out.
// Drawn in 2D, so nothing of the 3D has to load before the visitor answers.
import { navigate } from 'astro:transitions/client';
import { lineY } from './geometry';
import { upright } from './screen';

type P = [number, number];
const TAU = Math.PI * 2;
const COLORS = ['#f3e9dc', '#ed9e33', '#f2622e']; // bone, amber, ember
const smooth = (v: number) => { const t = Math.min(1, Math.max(0, v)); return t * t * (3 - 2 * t); };

/** A triangle with round corners, as an even walk from 0 to 1. The size is the distance from the middle to a side. */
function triangle(size: number, round: number) {
  const corner = (i: number): P => [Math.cos(-Math.PI / 2 + (i * TAU) / 3) * (size - round) * 2, Math.sin(-Math.PI / 2 + (i * TAU) / 3) * (size - round) * 2];
  const side = Math.hypot(corner(0)[0] - corner(1)[0], corner(0)[1] - corner(1)[1]), bend = (round * TAU) / 3;
  return (t: number): { at: P; out: P } => {
    const far = (((t % 1) + 1) % 1) * 3, i = Math.floor(far), d = (far - i) * (side + bend);
    const face = -Math.PI / 6 + (i * TAU) / 3; // which way this side looks
    const a = corner(i), b = corner(i + 1), k = Math.min(1, d / side);
    const turn = face + (d > side ? ((d - side) / bend) * (TAU / 3) : 0), out: P = [Math.cos(turn), Math.sin(turn)];
    return { at: [a[0] + (b[0] - a[0]) * k + out[0] * round, a[1] + (b[1] - a[1]) * k + out[1] * round], out };
  };
}
const rim = triangle(0.5, 0.1), inner = triangle(0.36, 0.03);
const TWIGS = [0.07, 0.2, 0.29, 0.42, 0.56, 0.64, 0.78, 0.9];

interface Dot { kind: 'line' | 'coil' | 'inner' | 'mark' | 'twig' | 'ghost'; t: number; a: number; b: number; from: P; late: number; color: number; size: number }

export function openGate(gate: HTMLDialogElement, calm: boolean, stage: HTMLElement, load: () => Promise<unknown>, arrive: () => ((u: number) => P) | undefined) {
  const canvas = gate.querySelector('canvas')!, sign = gate.querySelector<HTMLElement>('.sign')!, pen = canvas.getContext('2d')!;
  const now = new Date(), two = (n: number) => String(n).padStart(2, '0');
  gate.querySelector('[data-clock]')!.textContent = `${two(now.getDate())}.${two(now.getMonth() + 1)}.${now.getFullYear()} ${two(now.getHours())}:${two(now.getMinutes())}`;

  const dots: Dot[] = Array.from({ length: innerWidth < 800 ? 3200 : 7000 }, () => {
    const roll = Math.random(), kind = roll < 0.32 ? 'line' : roll < 0.53 ? 'coil' : roll < 0.59 ? 'inner' : roll < 0.72 ? 'mark' : roll < 0.89 ? 'twig' : 'ghost';
    const far = 0.8 + Math.random() * 1.6, way = Math.random() * TAU;
    return {
      kind, t: Math.random(), a: Math.random(), b: Math.random(), from: [Math.cos(way) * far, Math.sin(way) * far], late: Math.random() * 0.5,
      color: kind === 'ghost' ? 2 : kind === 'line' ? (Math.random() < 0.75 ? 0 : 1) : kind === 'twig' ? (Math.random() < 0.6 ? 2 : 1) : kind === 'mark' && Math.random() < 0.3 ? 0 : 1,
      size: 0.9 + Math.random() ** 3 * 2,
    };
  });

  let leaving = 0, plain = false; // when they answered, and whether it was yes
  // Yes means one clean line, no means every branch. The sign shows it before they press. 1 is neither.
  let mood = 1, over: Element | null = null, keyed = false;
  const yes = gate.querySelector<HTMLAnchorElement>('[data-recruiter]')!, no = gate.querySelector<HTMLButtonElement>('[data-visitor]')!;
  for (const el of [yes, no]) {
    el.addEventListener('pointerenter', () => { over = el; });
    el.addEventListener('pointerleave', () => { over = null; });
  }
  gate.addEventListener('keydown', () => { keyed = true; });
  const mouse = { x: -999, y: -999 }, tilt = { x: 0, y: 0 };
  gate.addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch') { mouse.x = e.clientX; mouse.y = e.clientY; } });

  const start = performance.now();
  setTimeout(load, calm ? 0 : 1500); // once the sign has formed, get the timeline ready behind it
  /** Where a dot belongs, in sign sizes, with its depth and light. */
  function place(d: Dot, time: number): { x: number; y: number; z: number; light: number } {
    const wild = (d.a + d.b - 1) * 0.05, extra = Math.min(1, mood);
    if (d.kind === 'mark') { // the "!": a tapering bar and a dot, in front of the rest
      const bar = d.t < 0.8, y = bar ? -0.27 + d.a * 0.36 : 0.16 + d.a * 0.085, shake = Math.max(0, mood - 1) * 0.012 * Math.sin(time * 47);
      return { x: (d.b - 0.5) * (bar ? 0.13 - d.a * 0.055 : 0.1) + shake, y, z: -0.16 + (d.t * 5 % 1) * 0.06, light: 0.46 + 0.16 * Math.sin(time * 3.4) };
    }
    if (d.kind === 'ghost') { // the same sign in other timelines, behind this one
      const n = d.a < 0.6 ? 1 : 2, { at } = rim(d.t - time * 0.01 * n), k = 1 + n * 0.3;
      return { x: at[0] * k, y: at[1] * k, z: n * 0.34 * mood, light: (0.85 / n) * extra };
    }
    if (d.kind === 'twig') {
      const { at, out } = rim(TWIGS[Math.floor(d.t * TWIGS.length)]), s = d.a, lean = Math.floor(d.t * 97) % 2 ? 1 : -1;
      const long = out[1] > 0.5 ? extra : mood; // the ones at the bottom must not grow into the question
      const reach = 0.34 * s * long, fork = Math.max(0, s - 0.45) * (d.b < 0.5 ? 0.45 : -0.45) * Math.max(0, long - 1);
      const bend = lean * 0.16 * s * s * long + fork + wild * s * 1.3 + 0.012 * Math.sin(time * (1 + mood) + d.t * 40) * s;
      return { x: at[0] + out[0] * reach - out[1] * bend, y: at[1] + out[1] * reach + out[0] * bend, z: lean * 0.3 * s * long, light: (0.9 * (1 - s) + 0.1) * extra * (1 + Math.max(0, mood - 1) * 0.6) };
    }
    if (d.kind === 'inner') return { x: inner(d.t).at[0], y: inner(d.t).at[1], z: -0.07, light: 0.5 };
    const t = d.t + time * 0.012, { at, out } = rim(t), turn = t * TAU * 21 + Math.floor(d.a * 2) * Math.PI - time * 0.7;
    const coil = d.kind === 'coil', off = coil ? Math.sin(turn) * 0.055 * mood ** 0.7 + (d.b - 0.5) * 0.014 : wild * 0.42;
    const behind = (((time * 0.16 - t) % 1) + 1) % 1; // a pulse runs round the loop
    return { x: at[0] + out[0] * off, y: at[1] + out[1] * off, z: coil ? Math.cos(turn) * 0.055 * mood ** 0.7 : 0, light: (coil ? 0.38 * extra : 0.52) + 0.8 * Math.exp(-behind * 14) };
  }

  let last = start;
  let line: ((u: number) => P) | undefined, met = 0; // the real 3D line, and when it took over
  function draw(stamp: number) {
    if (!gate.open) return;
    const dpr = Math.min(devicePixelRatio, 2), w = innerWidth, h = innerHeight, dt = Math.min(0.05, (stamp - last) / 1000);
    last = stamp;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    const time = calm ? 1.4 : (stamp - start) / 1000, gone = leaving ? (stamp - leaving) / 1000 : 0;
    const box = sign.getBoundingClientRect(), size = box.width / 1.75, cx = box.left + box.width / 2, cy = box.top + box.height * 0.6;
    const road = stage.getBoundingClientRect();
    const on = leaving ? (plain ? yes : no) : over ?? (keyed ? document.activeElement : null);
    mood += ((on === yes ? 0 : on === no ? 2 : 1) - mood) * Math.min(1, dt * 6);
    const seen = mouse.x > -999;
    tilt.y += ((seen ? (mouse.x - cx) / w : Math.sin(time * 0.5) * 0.18) * 1.1 - tilt.y) * Math.min(1, dt * 4); // it turns to the pointer, or sways by itself
    tilt.x += ((seen ? (mouse.y - cy) / h : Math.cos(time * 0.4) * 0.12) * 0.9 - tilt.x) * Math.min(1, dt * 4);
    const [sx, kx, sy, ky] = [Math.sin(tilt.x), Math.cos(tilt.x), Math.sin(tilt.y), Math.cos(tilt.y)];
    pen.setTransform(dpr, 0, 0, dpr, 0, 0);
    pen.clearRect(0, 0, w, h);
    pen.globalCompositeOperation = 'lighter';
    // The road ahead: a guess at first, then exactly the 3D line, so one can turn into the other
    const near3d = met ? smooth((stamp - met) / 350) : 0;
    const down = upright(); // on a phone the line runs down the screen
    const path = Array.from({ length: 49 }, (_, i): P => {
      const u = i / 24 - 1, along = (u + 1) / 2, over = (1 - lineY(u)) / 2;
      const x = down ? (1 - over) * w : along * w, y = road.top + (down ? along : over) * road.height;
      if (!line || !near3d) return [x, y];
      const [lx, ly] = line(u);
      return [x + (lx - x) * near3d, y + (ly - y) * near3d];
    });
    const at = (u: number): P => { const f = Math.min(47.999, (u + 1) * 24), i = Math.floor(f), k = f - i; return [path[i][0] + (path[i + 1][0] - path[i][0]) * k, path[i][1] + (path[i + 1][1] - path[i][1]) * k]; };
    COLORS.forEach((color, c) => {
      pen.fillStyle = color;
      for (const d of dots) {
        if (d.color !== c) continue;
        const p = place(d, time), k = calm ? 1 : smooth((time - d.late) / 0.9);
        const deep = p.z * ky - p.x * sy, near = 1 / (1 + (deep * kx + p.y * sx) * 0.45);
        const px = (p.x * ky + p.z * sy) * near, py = (p.y * kx - deep * sx) * near;
        let x = cx + (d.from[0] + (px - d.from[0]) * k) * size, y = cy + (d.from[1] + (py - d.from[1]) * k) * size;
        let light = p.light;
        if (!gone) { // the pointer parts the dots
          const dx = x - mouse.x, dy = y - mouse.y, far = Math.hypot(dx, dy);
          if (far < 60 && far > 0.1) { const push = (1 - far / 60) ** 2 * 26; x += (dx / far) * push; y += (dy / far) * push; }
        } else {
          const u = ((d.t * 7.3 + d.a) % 1) * 2 - 1;
          if (plain) { // one straight line, and everything extra goes out
            const m = smooth((gone - d.late * 0.3) / 0.4);
            x += (((u + 1) / 2) * w - x) * m; y += (cy + (d.b - 0.5) * 2 - y) * m;
            light = (d.kind === 'line' ? 0.9 : light * (1 - m)) * (1 - smooth((gone - 0.45) / 0.2));
          } else { // a burst, then the loop opens and lies down as the life line
            const burst = Math.sin(Math.min(1, gone / 0.45) * Math.PI) * (0.3 + d.b * 0.9) * size * 0.5, way = Math.atan2(y - cy, x - cx);
            x += Math.cos(way) * burst; y += Math.sin(way) * burst;
            const m = smooth((gone - 0.12 - d.late * 0.5) / 0.75);
            const wave = d.kind === 'coil' || d.kind === 'twig' || d.kind === 'ghost' ? Math.sin(u * 26 + (d.b < 0.5 ? 0 : Math.PI) - time * 0.7) * 13 : (d.a + d.b - 1) * 9;
            const [tx, ty] = at(u);
            x += (tx + (down ? wave : 0) - x) * m;
            y += (ty + (down ? 0 : wave) - y) * m;
          }
        }
        pen.globalAlpha = Math.min(1, light * (0.25 + 0.75 * k));
        pen.fillRect(x, y, d.size * near, d.size * near);
        if (d.size < 0.99) { pen.globalAlpha *= 0.022; pen.beginPath(); pen.arc(x, y, 7, 0, TAU); pen.fill(); } // the glow around it
      }
    });
    if (!calm) requestAnimationFrame(draw);
  }

  const enter = async () => {
    if (leaving) return;
    leaving = performance.now();
    gate.classList.add('open-up');
    // The 3D gets ready behind the falling line. A slow network must not lock the door.
    await Promise.all([new Promise((r) => setTimeout(r, calm ? 0 : 1100)), Promise.race([load(), new Promise((r) => setTimeout(r, 5000))])]);
    line = arrive();
    met = performance.now();
    gate.classList.add('fade');
    setTimeout(() => gate.close(), calm ? 0 : 1300);
  };
  yes.addEventListener('click', (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    if (leaving) return;
    leaving = performance.now(); plain = true;
    gate.classList.add('open-up');
    setTimeout(() => navigate(yes.href), calm ? 0 : 600);
  });
  gate.addEventListener('cancel', (e) => { e.preventDefault(); enter(); });
  no.addEventListener('click', enter);
  gate.showModal();
  requestAnimationFrame(draw);
  if (calm) addEventListener('resize', () => requestAnimationFrame(draw));
}
