// The FedAvg lesson: a round you can play, stop and break. The models are really trained here, by fedavg.ts.
import { DRONES, WEIGHTS, angleOf, average, exam, fresh, guess, scans, score, train, truth, type Dot } from './fedavg';
import { flat, phone } from './screen';

type Ring = { x: number; y: number; r: number };
const START = 7; // one start for everybody, so that every visitor sees the same run
const GRID = 34;
const STEPS = [5, 25, 100, 400];
const SECONDS = [1.5, 2.4, 1.5, 3];
const SAY = [
  'Send: every drone gets a copy of the shared model.',
  'Train: each drone fits its copy to its own dots, and the dots stay there.',
  'Return: only the weights fly back.',
  'Average: column by column. A drone with more dots has a thicker row and a bigger say.',
];
const BONE = '#f3e9dc', AMBER = '#ed9e33', EMBER = '#f2622e';
const ease = (t: number) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
const mean = (list: number[]) => list.reduce((a, b) => a + b) / list.length;
const percent = (x: number) => `${Math.round(x * 100)}%`;

/** A model's whole view of the world: amber where it says chair, dark where it says floor, a pale line where it can't decide. */
class Picture {
  canvas = Object.assign(document.createElement('canvas'), { width: GRID, height: GRID });
  private at = this.canvas.getContext('2d')!;
  private image = this.at.createImageData(GRID, GRID);
  paint(says: (x: number, y: number) => number) {
    const d = this.image.data;
    for (let j = 0, i = 0; j < GRID; j++) for (let k = 0; k < GRID; k++, i += 4) {
      const p = says(((k + 0.5) / GRID) * 2 - 1, ((j + 0.5) / GRID) * 2 - 1), edge = Math.exp(-(((p - 0.5) / 0.1) ** 2)) * 0.35;
      d[i] = 38 + p * 150 + edge * 90; d[i + 1] = 19 + p * 92 + edge * 110; d[i + 2] = 13 + p * 18 + edge * 110; d[i + 3] = 255;
    }
    this.at.putImageData(this.image, 0, 0);
  }
}

export function start(page: HTMLElement, hang: (ring: Ring) => void) {
  const find = <T extends HTMLElement>(name: string) => page.querySelector<T>(`[data-${name}]`)!;
  const stage = find('stage-map'), canvas = stage.querySelector('canvas')!, pen = canvas.getContext('2d')!;
  const [say, tally, answer] = [find('say'), find('tally'), find('answer')];
  const [play, stepOn, many, again] = ['play', 'step', 'many', 'again'].map((name) => find<HTMLButtonElement>(name));
  const [apart, local] = [find<HTMLInputElement>('apart'), find<HTMLInputElement>('local')];
  const chart = find('chart') as HTMLElement as HTMLCanvasElement;
  const parts = [...page.querySelectorAll<HTMLElement>('[data-at]')];
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  let dots: Dot[][], counts: number[], total = 0;
  let shared: Float64Array, next: Float64Array, models: Float64Array[], loners: Float64Array[];
  let round = 0, p = 0, done = 0; // p runs 0 to 4 through a round, one for each step
  let until = 0, left = 0, playing = false; // where to stop, and how many quick rounds to go
  let log: { shared: number; alone: number }[] = [], before: typeof log = [];
  let guessed = false;
  const middle = new Picture(), after = new Picture(), maps = Array.from({ length: DRONES }, () => new Picture());
  const stale = new Set<number>();
  const steps = () => STEPS[+local.value];

  function restart() {
    if (log.length > 1) before = log;
    dots = scans(+apart.value / 100); counts = dots.map((d) => d.length); total = counts.reduce((a, b) => a + b);
    shared = fresh(START); next = shared;
    models = dots.map(() => shared.slice()); loners = dots.map(() => shared.slice());
    round = p = done = until = left = 0; playing = false;
    log = [{ shared: score(shared), alone: score(shared) }];
    middle.paint((x, y) => guess(shared, x, y));
    maps.forEach((_, k) => stale.add(k));
    tell(); plot(); wake();
  }

  /** Bring the learning up to where the round is. The picture only ever shows what has really been worked out. */
  function catchUp(from: number) {
    if (from === 0 && p > 0) models = dots.map(() => shared.slice()); // the copies set off
    if (from < 0.8 && p >= 0.8) maps.forEach((_, k) => stale.add(k));
    const due = Math.round(Math.min(1, Math.max(0, p - 1)) * steps());
    for (; done < due; done++) dots.forEach((d, k) => { train(models[k], d); train(loners[k], d); stale.add(k); });
    if (from < 3 && p >= 3) { next = average(models, counts); after.paint((x, y) => guess(next, x, y)); }
    if (p < 4) return;
    shared = next; round++; p = done = 0;
    middle.paint((x, y) => guess(shared, x, y));
    log.push({ shared: score(shared), alone: mean(loners.map(score)) });
    plot();
    if (guessed && round === 1) reveal();
  }

  function tell() {
    const now = p > 0 ? Math.min(3, Math.ceil(p) - 1) : -1;
    const line = now < 0 ? (round ? `Round ${round} is done. The new shared model is in the middle.` : 'Nine drones, one untrained model in the middle.') : SAY[now];
    if (say.textContent !== line) say.textContent = line;
    const { shared: s, alone } = log[log.length - 1];
    tally.textContent = round ? `Round ${round}. Right answers: shared ${percent(s)}, one drone alone ${percent(alone)}.` : `Before training: ${percent(s)} right.`;
    parts.forEach((el) => el.classList.toggle('lit', el.dataset.at!.includes(String(now))));
    play.textContent = playing ? 'Pause' : p > 0 ? 'Go on' : 'Play';
    stepOn.disabled = many.disabled = playing;
  }

  function plot() {
    const g = chart.getContext('2d')!, k = Math.min(devicePixelRatio, 2), w = chart.clientWidth, h = chart.clientHeight;
    if (!w) return;
    chart.width = w * k; chart.height = h * k; g.scale(k, k);
    g.font = '12px "Departure Mono", monospace';
    const span = Math.max(10, log.length - 1, before.length - 1);
    const at = (i: number, v: number): [number, number] => [40 + (i / span) * (w - 52), h - 24 - ((Math.max(0.4, v) - 0.4) / 0.6) * (h - 34)];
    g.fillStyle = '#bfb2a2'; g.strokeStyle = '#4a2c1c';
    for (const v of [0.5, 0.75, 1]) { const y = at(0, v)[1]; g.fillText(percent(v), 0, y + 4); g.beginPath(); g.moveTo(40, y); g.lineTo(w, y); g.stroke(); }
    g.fillText('0', 37, h - 4); g.textAlign = 'right'; g.fillText(`round ${span}`, w, h - 4); g.textAlign = 'left';
    const line = (values: number[], color: string, dash: number[], wide: number) => {
      g.strokeStyle = g.fillStyle = color; g.lineWidth = wide; g.setLineDash(dash); g.beginPath();
      values.forEach((v, i) => g.lineTo(...at(i, v))); g.stroke(); g.setLineDash([]);
      if (values.length === 1) { g.beginPath(); g.arc(...at(0, values[0]), 3, 0, 7); g.fill(); }
    };
    if (before.length) line(before.map((l) => l.shared), '#8a7462', [2, 5], 1.5);
    line(log.map((l) => l.alone), EMBER, [7, 5], 2);
    line(log.map((l) => l.shared), AMBER, [], 3);
  }

  const color = (v: number) => (v > 0 ? `rgb(237 158 51 / ${Math.min(1, 0.15 + v / 3)})` : `rgb(242 80 40 / ${Math.min(1, 0.15 - v / 3)})`);
  /** A model as a row of weights. Amber is above zero, ember below, and the stronger the brighter. */
  function row(w: Float64Array, x: number, y: number, wide: number, tall: number, alpha = 1) {
    const cell = wide / WEIGHTS;
    pen.globalAlpha = alpha;
    pen.fillStyle = '#0a0807'; pen.fillRect(x - wide / 2 - 1.5, y - tall / 2 - 1.5, wide + 3, tall + 3);
    w.forEach((v, i) => { pen.fillStyle = color(v); pen.fillRect(x - wide / 2 + i * cell, y - tall / 2, cell * 0.86, tall); });
    pen.globalAlpha = 1;
  }

  function disc(picture: Picture, x: number, y: number, r: number, alpha = 1) {
    pen.save(); pen.globalAlpha = alpha;
    pen.beginPath(); pen.arc(x, y, r, 0, 7); pen.clip();
    pen.drawImage(picture.canvas, x - r, y - r, r * 2, r * 2);
    pen.restore();
  }
  function rim(x: number, y: number, r: number, stroke: string, wide: number) { pen.strokeStyle = stroke; pen.lineWidth = wide; pen.beginPath(); pen.arc(x, y, r, 0, 7); pen.stroke(); }

  function draw() {
    const w = stage.clientWidth, h = stage.clientHeight, size = Math.min(w, h), k = Math.min(devicePixelRatio, 2);
    if (canvas.width !== Math.round(w * k) || canvas.height !== Math.round(h * k)) { canvas.width = Math.round(w * k); canvas.height = Math.round(h * k); }
    pen.setTransform(k, 0, 0, k, 0, 0); pen.clearRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2, far = size * 0.42, out = size * 0.288, small = size * 0.09, big = size * 0.15;
    const box = stage.getBoundingClientRect();
    hang({ x: box.left + cx, y: box.top + cy, r: far });
    const flat = !document.documentElement.classList.contains('has-3d');
    const q = calm.matches && p > 0 ? (p === 3.5 ? 3.2 : Math.ceil(p) - 0.5) : p; // without motion, show the middle of the step
    const place = (i: number) => { const a = angleOf(i); return [cx + Math.cos(a) * out, cy + Math.sin(a) * out, cx + Math.cos(a) * far, cy + Math.sin(a) * far]; };

    maps.forEach((map, i) => {
      const [x, y, dx, dy] = place(i);
      if (flat) { // no 3D: a plain drone, from above
        const s = size * 0.026;
        pen.strokeStyle = BONE; pen.lineWidth = 1.5; pen.beginPath(); pen.moveTo(dx - s, dy - s); pen.lineTo(dx + s, dy + s); pen.moveTo(dx + s, dy - s); pen.lineTo(dx - s, dy + s); pen.stroke();
        for (const [u, v] of [[-1, -1], [1, 1], [1, -1], [-1, 1]]) rim(dx + u * s, dy + v * s, s * 0.6, AMBER, 1.2);
      }
      disc(map, x, y, small);
      const busy = q > 1 && q < 2;
      rim(x, y, small, busy ? AMBER : '#8a5a34', busy ? 2 : 1);
      for (const d of dots[i]) {
        const r = Math.max(1.5, size * 0.0042), px = x + d.x * small, py = y + d.y * small;
        pen.beginPath(); pen.arc(px, py, r, 0, 7);
        if (d.chair) { pen.fillStyle = BONE; pen.fill(); pen.strokeStyle = '#0a0807'; pen.lineWidth = 0.7; pen.stroke(); } else { pen.strokeStyle = BONE; pen.lineWidth = 1; pen.stroke(); }
      }
    });

    const merge = q > 3 ? q - 3 : 0;
    disc(middle, cx, cy, big);
    if (merge) disc(after, cx, cy, big, ease((merge - 0.72) / 0.24));
    rim(cx, cy, big, BONE, 1.5);

    const long = big * 1.72, short = small * 1.5;
    if (q > 0 && q < 1) for (let i = 0; i < DRONES; i++) {
      const [x, y] = place(i), t = ease(q / 0.85), fade = Math.min(1, (1 - q) / 0.12);
      row(shared, cx + (x - cx) * t, cy + (y - cy) * t, short, size * 0.011, fade);
    }
    // A row is as thick as the drone's share of all the dots
    const thick = (i: number) => (counts[i] / total) * big * 1.25;
    let top = cy - (big * 1.25) / 2;
    if (q >= 2) {
      const dim = Math.min(ease((q - 2.5) / 0.4), 1 - ease((merge - 0.72) / 0.24));
      pen.globalAlpha = 0.72 * dim; pen.fillStyle = '#0a0807'; pen.beginPath(); pen.arc(cx, cy, big, 0, 7); pen.fill(); pen.globalAlpha = 1;
      for (let i = 0; i < DRONES; i++) {
        const [x, y] = place(i), t = ease((q - 2 - i * 0.015) / 0.86), high = thick(i), slot = top + high / 2;
        top += high;
        const fold = ease((merge - 0.3) / 0.3); // the nine rows fall into one
        row(models[i], x + (cx - x) * t, (y + (slot - y) * t) * (1 - fold) + cy * fold, short + (long - short) * t, Math.max(1.5, high - 2), 1 - fold);
      }
      if (merge > 0.45) row(next, cx, cy, long, big * 0.2, ease((merge - 0.45) / 0.15) * (1 - ease((merge - 0.82) / 0.18)));
    }
  }

  let last = 0, queued = 0;
  function wake() { if (!queued) queued = requestAnimationFrame(frame); }
  function frame(now: number) {
    queued = 0;
    if (!page.isConnected) return;
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
    last = now;
    if (playing) {
      const from = p;
      if (left) { p = 4; catchUp(from); left--; playing = left > 0; }
      else {
        p = calm.matches ? until : Math.min(until, p + dt / SECONDS[Math.min(3, Math.floor(p))]);
        const end = p >= until;
        catchUp(from);
        if (end) playing = false;
      }
      tell();
    }
    let budget = left ? 9 : 3; // repainting every map in every frame would be too much for a phone
    for (const k of stale) { if (!budget--) break; stale.delete(k); maps[k].paint((x, y) => guess(models[k], x, y)); }
    draw();
    if (playing || stale.size) wake(); else last = 0;
  }
  const run = (to: number) => { until = to; playing = true; tell(); wake(); };

  function reveal() {
    const { shared: s, alone } = log[1];
    answer.textContent = s > alone + 0.02
      ? `It's better than one drone. Alone they get ${percent(alone)} right on average, and the averaged model gets ${percent(s)}. They all started from the same model, so what each one learned can add up.`
      : `This time it's about the same, ${percent(alone)} alone and ${percent(s)} averaged. Their data is very different now, so one round isn't enough.`;
  }
  page.querySelectorAll<HTMLButtonElement>('[data-guess]').forEach((button, _, all) => button.addEventListener('click', () => {
    all.forEach((other) => other.setAttribute('aria-pressed', String(other === button)));
    guessed = true;
    answer.textContent = 'Watch the round.';
    if (round || p) { before = []; log = []; restart(); }
    run(4);
  }));
  play.addEventListener('click', () => { if (playing) { playing = false; left = 0; tell(); } else run(4); });
  stepOn.addEventListener('click', () => run(calm.matches && p === 3 ? 3.5 : Math.floor(p) + 1)); // without motion, stop once to show the nine rows
  many.addEventListener('click', () => { left = p > 0 ? 11 : 10; run(4); });
  again.addEventListener('click', restart);
  const label = () => {
    find('apart-is').textContent = apart.value === '0' ? 'every drone sees everywhere' : `${apart.value}% of a drone's dots come from its own slice`;
    find('local-is').textContent = `${steps()} training steps before they average`;
  };
  for (const slider of [apart, local]) slider.addEventListener('input', () => { label(); restart(); });
  const text = page.querySelector<HTMLElement>('.text')!, board = page.querySelector<HTMLElement>('.board')!;
  /** On a phone the text goes under the board, and the 3D has to show through the board. So cut the text off at its edge. */
  const trim = () => { text.style.clipPath = phone() && !flat() ? `inset(${Math.max(0, board.getBoundingClientRect().bottom - text.getBoundingClientRect().top)}px -50px 0)` : ''; };
  const moved = () => { if (page.isConnected) { trim(); wake(); } else { removeEventListener('scroll', moved); removeEventListener('resize', resized); } };
  const resized = () => { moved(); if (page.isConnected) plot(); };
  addEventListener('scroll', moved, { passive: true });
  addEventListener('resize', resized);

  // What is really out there, for the first part of the text
  const real = find('truth') as HTMLElement as HTMLCanvasElement, sketch = real.getContext('2d')!, world = new Picture();
  world.paint(truth);
  sketch.beginPath(); sketch.arc(110, 110, 108, 0, 7); sketch.clip(); sketch.drawImage(world.canvas, 0, 0, 220, 220);
  for (const d of exam.slice(0, 90)) { sketch.beginPath(); sketch.arc(110 + d.x * 106, 110 + d.y * 106, 2.4, 0, 7); sketch.strokeStyle = sketch.fillStyle = BONE; if (d.chair) sketch.fill(); else sketch.stroke(); }

  apart.value = '80'; local.value = '2'; // some browsers restore the old places
  label();
  document.fonts.ready.then(plot);
  trim();
  restart();
}
