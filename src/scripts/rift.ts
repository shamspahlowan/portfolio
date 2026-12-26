// The tear in the facts page. The life line shows through it, drawn in 2D, so a recruiter never downloads the 3D unless they reach for it.
import { BRANCHES, TWIGS, branchPoint, lineY } from './geometry';
import { phone } from './screen';

const COLORS = ['#f3e9dc', '#ed9e33', '#f2622e']; // bone, amber, ember
const TAU = Math.PI * 2, TREE = [...BRANCHES, ...TWIGS];
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t); };

interface Dot { kind: 'line' | 'coil' | 'branch'; t: number; a: number; b: number; color: number; size: number }
interface Ember { x: number; y: number; vx: number; vy: number; age: number; life: number; size: number }

/**
 * `load` gets the 3D ready. `enter` puts its line where this one is, or says there is none.
 * `leave` gets a promise to wait for: the next page may only come once the paper has burnt away.
 */
export function wireRift(rift: HTMLElement, calm: boolean, load: () => Promise<unknown>, enter: (x: number, reach: number) => boolean, leave: (burnt: Promise<void>) => void) {
  const canvas = rift.querySelector('canvas')!, pen = canvas.getContext('2d')!, burn = rift.querySelector<HTMLElement>('.burn')!, way = rift.querySelector<HTMLAnchorElement>('a')!;
  const small = phone();
  const dots: Dot[] = Array.from({ length: small ? 800 : 1300 }, () => {
    const roll = Math.random(), kind = roll < 0.42 ? 'line' : roll < 0.6 ? 'coil' : 'branch';
    return { kind, t: Math.random(), a: Math.random(), b: Math.random(), color: kind === 'line' ? +(Math.random() > 0.7) : kind === 'coil' ? 1 : 1 + +(Math.random() < 0.6), size: 0.9 + Math.random() ** 3 * 2 };
  });
  const embers: Ember[] = [];
  let near = false, seen = true, heat = 0.2, last = 0, skipped = false, opened = 0, owed = 0;

  function draw(stamp: number) {
    if (!rift.isConnected) return;
    if (!calm && seen) requestAnimationFrame(draw);
    if (!opened && !near && !(skipped = !skipped)) return; // half the frames are enough while nobody touches it
    const dt = Math.min(0.06, (stamp - last) / 1000), time = calm ? 2 : stamp / 1000, h = innerHeight, side = !phone();
    last = stamp;
    const hole = rift.getBoundingClientRect(), view = canvas.getBoundingClientRect(), dpr = Math.min(devicePixelRatio, 2);
    const [cw, ch] = [Math.round(view.width * dpr), Math.round(view.height * dpr)];
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }

    // The further they read, the hotter it gets. Reaching for it does the rest.
    const read = side ? clamp(scrollY / Math.max(1, document.documentElement.scrollHeight - h)) : clamp((h - hole.top) / h);
    heat += ((opened ? 1.5 : near ? 1 : 0.22 + 0.5 * read) - heat) * (calm ? 1 : Math.min(1, dt * (opened ? 7 : 3.5)));
    const away = opened ? smooth((stamp - opened - 120) / 800) : 0;
    const shift = -heat * 20 - away * ((side ? hole.left : Math.max(0, hole.top)) + 90);
    burn.style.transform = side ? `translateX(${shift.toFixed(1)}px)` : `translateY(${shift.toFixed(1)}px)`;

    const cx = hole.left + hole.width / 2, reach = Math.min(260, hole.width * 0.6), grown = Math.min(1, heat * 1.15);
    pen.setTransform(dpr, 0, 0, dpr, -view.left * dpr, -view.top * dpr); // from here on in screen pixels, so the line stands still behind the page
    pen.clearRect(view.left, view.top, view.width, view.height);
    pen.globalCompositeOperation = 'lighter';
    // On a phone the paper is above the tear, and the line must stay under it
    if (!side) { pen.save(); pen.beginPath(); pen.rect(hole.left, hole.top + shift + 2, hole.width, h * 3); pen.clip(); }
    const line = new Path2D(), top = Math.max(-1, (view.top / h) * 2 - 1), end = Math.min(1, (view.bottom / h) * 2 - 1);
    for (let i = 0; i <= 60; i++) { const u = top + ((end - top) * i) / 60; line.lineTo(cx + lineY(u) * reach, ((u + 1) / 2) * h); }
    for (const [color, width, light] of [[COLORS[2], 44, 0.05], [COLORS[2], 22, 0.09], [COLORS[1], 9, 0.2], [COLORS[0], 2.4, 0.75]] as const) {
      pen.strokeStyle = color; pen.lineWidth = width * (0.6 + 0.5 * heat); pen.globalAlpha = Math.min(1, light * (0.35 + heat * 0.9)); pen.stroke(line);
    }
    COLORS.forEach((color, c) => {
      pen.fillStyle = color;
      for (const d of dots) {
        if (d.color !== c) continue;
        let u: number, x: number, light: number;
        if (d.kind === 'branch') {
          const s = d.a * grown, [bu, by] = branchPoint(TREE[Math.floor(d.t * TREE.length)], s);
          u = bu; x = by * reach + (d.b - 0.5) * 9 * s; light = 0.9 - 0.75 * d.a;
        } else {
          u = ((d.t + time * 0.012) % 1) * 2 - 1;
          x = lineY(u) * reach + (d.kind === 'coil' ? Math.sin(u * 26 + (d.b < 0.5 ? 0 : Math.PI) - time * 0.7) * 13 * grown : (d.a + d.b - 1) * (3 + 6 * heat));
          light = d.kind === 'coil' ? 0.45 : 0.8;
        }
        const y = ((u + 1) / 2) * h;
        if (y < view.top - 9 || y > view.bottom + 9) continue;
        light *= Math.min(1.1, 0.4 + heat * 0.8) * (0.8 + 0.2 * Math.sin(time * 2.6 + d.a * 30));
        pen.globalAlpha = Math.min(1, light);
        pen.fillRect(cx + x, y, d.size, d.size);
        if (d.size < 1.1) { pen.globalAlpha = light * 0.03 * (1 + heat); pen.beginPath(); pen.arc(cx + x, y, 9, 0, TAU); pen.fill(); } // the glow around it
      }
    });

    if (!side) pen.restore();

    // Embers come off the burning edge
    if (calm) return;
    owed += dt * (opened ? 260 * (1 - away) : 7 + 26 * heat);
    for (; owed > 1; owed--) {
      const along = Math.random(), off = (Math.random() - 0.5) * 18;
      embers.push({ x: side ? hole.left + shift + off : hole.left + along * hole.width, y: side ? along * h : hole.top + shift + off, vx: (Math.random() - 0.35) * 34, vy: -18 - Math.random() * 50, age: 0, life: 0.7 + Math.random() * 1.7, size: 1 + Math.random() * 1.8 });
    }
    pen.fillStyle = '#ff9a4a';
    for (let i = embers.length - 1; i >= 0; i--) {
      const e = embers[i];
      e.age += dt;
      if (e.age > e.life) { embers.splice(i, 1); continue; }
      e.x += (e.vx + Math.sin(time * 3 + i) * 12) * dt; e.y += e.vy * dt;
      pen.globalAlpha = 1 - e.age / e.life;
      pen.fillRect(e.x, e.y, e.size, e.size);
    }
  }

  if (calm) { requestAnimationFrame(draw); addEventListener('resize', () => requestAnimationFrame(draw)); return; } // the link is just a link
  new IntersectionObserver(([e]) => { const was = seen; seen = e.isIntersecting; if (seen && !was) requestAnimationFrame(draw); }).observe(rift);
  const reachFor = (on: boolean) => { near = on; if (on) load(); };
  rift.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') reachFor(true); });
  rift.addEventListener('pointerleave', () => reachFor(false));
  way.addEventListener('focus', () => reachFor(true));
  way.addEventListener('blur', () => reachFor(false));
  way.addEventListener('click', (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || opened) return;
    opened = performance.now();
    rift.classList.add('opening');
    import('./scene').catch(() => {}); // download now, but build it after the paper has burnt: both at once would stutter on a phone
    leave((async () => {
      await new Promise((r) => setTimeout(r, 950));
      await Promise.race([load(), new Promise((r) => setTimeout(r, 4000))]); // a slow network must not lock the way in
      const hole = rift.getBoundingClientRect();
      if (!enter(hole.left + hole.width / 2, Math.min(260, hole.width * 0.6))) return;
      document.documentElement.classList.add('entered');
      await new Promise((r) => setTimeout(r, 380));
    })());
  });
  requestAnimationFrame(draw);
}
