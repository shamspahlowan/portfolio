// Runs once. The canvas survives page changes, so this wires each new page to the same scene.
import type { createScene, World } from './scene';
import type { Rule } from './swarm';
import { wireVisitor } from './visitor';
import { frame, tell } from './perf';
import { guess, levels, probe, top } from './quality';
import { phone } from './screen';

const IDS = ['aiub', 'app', 'work', 'mind', 'signal', 'silicon']; // the same order as BRANCHES in geometry.ts
const root = document.documentElement;
const worldOf = (path: string) => (/^\/(aiub|app|mind|signal|silicon)\b/.exec(path)?.[1] ?? 'home') as World;

// Private browsing can block storage. The site must still work without it.
const memory = {
  get(key: string) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key: string, value: string) { try { localStorage.setItem(key, value); } catch { /* not remembered */ } },
};

const returning = memory.get('visited') === 'yes';
let scene: Awaited<ReturnType<typeof createScene>> | null = null;
let failed = false;
let settle = async () => {};
let later = 0;
let arrived = false;

/** Phones and computers have their own levels. Turning a phone round does not change which it is. */
const small = Math.min(innerWidth, innerHeight) < 600;
/** The level this device got last time holds for an hour, so one busy moment does not cost it a whole day of quality. After that, or on a new device, a quick test guesses it. `?level=0` to 5 forces one. */
async function pickLevel() {
  const forced = /[?&]level=([0-5])/.exec(location.search);
  if (forced) return { level: Math.min(+forced[1], top(small)), how: 'Forced.', forced: true };
  try {
    const was = JSON.parse(memory.get('level') ?? '');
    if (was.small === small && Date.now() - was.at < 36e5 && was.level >= 0 && was.level <= top(small)) return { level: was.level as number, how: 'Known from the last visit.', forced: false };
  } catch { /* nothing kept, or not readable */ }
  const ms = await probe();
  tell({ probe: ms });
  return { level: guess(ms, small, innerWidth * innerHeight, devicePixelRatio), how: 'Guessed by the quick test.', forced: false };
}
const keepLevel = (level: number) => memory.set('level', JSON.stringify({ level, small, at: Date.now() }));

let job: Promise<void> | undefined;
/** Get the 3D. Only the first call does anything. */
const load = () => (job ??= boot());
async function boot() {
  const canvas = document.querySelector<HTMLCanvasElement>('#world')!;
  try {
    // The word cards are drawn in this font. A slow font must not hold up the page.
    const font = Promise.race([document.fonts.load('124px "Departure Mono"'), new Promise((r) => setTimeout(r, 1500))]).catch(() => {});
    const began = performance.now(), pick = await pickLevel();
    const [{ createScene }] = await Promise.all([import('./scene'), font]);
    scene = await createScene(canvas, small, pick.level);
    const report = (level: number) => tell({ level, dots: levels(small)[level].dots });
    tell({ gpu: scene.gpu(), started: pick.level, how: pick.how, ready: performance.now() - began });
    report(pick.level);
    scene.onFrame((ms) => { if (begun) frame(worldOf(location.pathname), ms); }, (level) => {
      report(level);
      clearTimeout(later); // a busy moment must not count, so only a level that lasts is kept
      if (!pick.forced) later = window.setTimeout(() => keepLevel(level), 20000);
    });
    settle = async () => {
      if (pick.forced) return;
      const ms = await scene!.fit(() => root.classList.contains('asking') && !document.hidden && !document.querySelector('[data-gate].open-up'));
      if (ms === undefined) return;
      const { level } = scene!.stats();
      tell({ test: ms, how: 'Timed behind the question.' });
      report(level); keepLevel(level);
    };
  } catch (error) {
    console.warn('No 3D here, showing the still timeline.', error);
    failed = true;
    root.classList.add('no-3d');
    return;
  }
  const world = worldOf(location.pathname);
  IDS.forEach((id, i) => { if (memory.get(id) === 'yes') scene!.light(i); });
  scene.attach(world, true);
  scene.above(ring);
  wireMind();
  wireApp();
  wireSignal();
  wireCampus();
  scene.rest(document.body.dataset.world === 'facts'); // they may have left while it loaded
  begin();
  root.classList.add('has-3d');
  // Behind the question: a few unseen frames put everything on the graphics card, then time it, then wait.
  setTimeout(async () => { if (!root.classList.contains('asking')) return; scene!.rest(true); await settle(); }, 400);
  if (location.search.includes('fps')) showStats();
}

/** The opening waits for the question at the door. */
let begun = false;
let crossed = false; // they came in through the question, which already drew the line
function begin() {
  if (!scene || begun || root.classList.contains('asking')) return;
  begun = true;
  scene.start(worldOf(location.pathname) !== 'home' ? 0 : crossed ? 2.6 : returning ? 0.9 : 2.6, crossed ? 0.42 : 0);
}

/** Asked once, on the first visit to the timeline: recruiters get the plain page, everyone else comes in. */
let asked = memory.get('asked') === 'yes';
function wireGate() {
  const gate = document.querySelector<HTMLDialogElement>('[data-gate]');
  const wanted = !!gate && !asked;
  root.classList.toggle('asking', wanted);
  if (!wanted) return;
  gate.addEventListener('close', () => {
    if (asked) return; // a recruiter, already on the way to the facts
    asked = true;
    memory.set('asked', 'yes');
    printArrival();
  });
  gate.querySelector('[data-recruiter]')!.addEventListener('click', (e) => { if (!(e as MouseEvent).metaKey && !(e as MouseEvent).ctrlKey && !(e as MouseEvent).shiftKey) { asked = true; memory.set('asked', 'yes'); } });
  import('./gate').then(({ openGate }) => openGate(gate, matchMedia('(prefers-reduced-motion: reduce)').matches, document.querySelector('[data-stage]')!, load, () => {
    // One shot: the 3D line comes up under the drawn one, its branches grow, and the words come last.
    crossed = true;
    root.classList.remove('asking', 'crossed');
    root.classList.add('arriving');
    setTimeout(() => root.classList.remove('arriving'), 3000);
    scene?.rest(false);
    begin();
    return scene ? (u: number) => { const p = scene!.line(u); return [p.x, p.y] as [number, number]; } : undefined;
  }))
    .catch(() => root.classList.remove('asking'));
}

/** The panel for one section. Its wire follows the branch, which never quite holds still. */
let hud: HTMLDialogElement | null = null;
let quiet = false; // they closed it by hand, so hovering waits until the mouse has left the branches
function openHud(id: string, from: HTMLElement, onClose: () => void, hovered = false) {
  const panel = document.querySelector<HTMLDialogElement>(`[data-hud="${id}"]`)!;
  const wire = panel.querySelector<HTMLElement>('.wire')!;
  hud = panel;
  if (hovered) panel.open = true; // not show(), which would take the keyboard focus from wherever it is
  else panel.showModal();
  const wide = !phone(), tip = from.getBoundingClientRect(), size = panel.getBoundingClientRect();
  if (wide) {
    const right = tip.right + 60;
    const left = right + size.width + 24 < innerWidth ? right : Math.max(24, tip.left - innerWidth * 0.15 - size.width);
    panel.style.left = `${left}px`;
    panel.style.top = `${Math.max(16, Math.min(innerHeight - size.height - 16, tip.top + tip.height / 2 - size.height / 2))}px`;
  }
  const follow = () => {
    if (!panel.open) return;
    const p = panel.getBoundingClientRect(), t = from.getBoundingClientRect();
    const after = p.left > t.left; // the panel is right of its branch
    const x = after ? 0 : p.width, y = Math.min(p.height - 20, Math.max(20, t.top + t.height / 2 - p.top));
    const dx = (after ? t.right + 6 : t.left - 6) - p.left - x, dy = t.top + t.height / 2 - p.top - y;
    wire.style.cssText = `left:${x}px;top:${y}px;width:${Math.hypot(dx, dy)}px;rotate:${Math.atan2(dy, dx)}rad`;
    requestAnimationFrame(follow);
  };
  if (wide) follow();
  panel.addEventListener('close', () => { if (hud && hud !== panel) return; hud = null; onClose(); }, { once: true }); // another one may already have taken its place
}
addEventListener('keydown', (e) => { if (e.key === 'Escape' && hud && !hud.matches(':modal')) { quiet = true; hud.close(); } });

function showStats() {
  const box = Object.assign(document.createElement('output'), { className: 'stats' });
  root.append(box); // outside <body>, so page changes keep it
  setInterval(() => {
    const s = scene!.stats();
    box.textContent = `${s.fps} fps · ${s.dots} dots · ${s.dpr}x · level ${s.level}`;
  }, 500);
}

function wireContact() {
  const button = document.querySelector<HTMLElement>('[data-copy]');
  button?.addEventListener('click', async () => {
    const said = document.querySelector('[data-copied]')!;
    try { await navigator.clipboard.writeText(button.dataset.copy!); said.textContent = 'Copied.'; }
    catch { getSelection()?.selectAllChildren(button); said.textContent = 'Selected. Copy it from here.'; } // no clipboard without https
  });
}

/** The row at the top: which branches they have seen, and what time it is where Shams is. */
function wireBar() {
  document.querySelectorAll<HTMLElement>('[data-place]').forEach((dot) => dot.classList.toggle('seen', memory.get(dot.dataset.place!) === 'yes'));
  document.querySelector('[data-dhaka]')!.textContent = new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Dhaka', hour: '2-digit', minute: '2-digit' });
  const born = document.querySelector<HTMLElement>('[data-born]');
  if (born) born.textContent = `Day ${Math.floor((Date.now() - Date.parse(born.dataset.born!)) / 864e5).toLocaleString('en')}`;
}
setInterval(wireBar, 10000);

function printArrival() {
  const row = document.querySelector<HTMLElement>('[data-arrival]');
  if (!row || root.classList.contains('asking')) return;
  const now = new Date();
  const two = (n: number) => String(n).padStart(2, '0');
  const late = now.getHours() < 5;
  row.querySelector('[data-when]')!.textContent = `${two(now.getDate())}.${two(now.getMonth() + 1)}.${now.getFullYear()}`;
  row.querySelector('[data-what]')!.textContent = returning
    ? "You're back, and my timeline is still here."
    : late ? 'You arrived. Up late? Same.' : `You arrived, at ${two(now.getHours())}:${two(now.getMinutes())}`;
  const show = () => { row.classList.add('here'); scene?.spark(); };
  if (arrived) row.classList.add('here');
  else setTimeout(show, returning ? 900 : 2800);
  arrived = true;
  memory.set('visited', 'yes');
}

/** Say something in the line under the timeline, for a while or until the next thing. */
let announce: (text: string, ms?: number) => void = () => {};
function wireHome() {
  announce = () => {};
  const stage = document.querySelector<HTMLElement>('[data-stage]');
  const readout = document.querySelector<HTMLElement>('[data-readout]');
  if (!stage || !readout) return;
  const labels = IDS.map((id) => document.querySelector<HTMLElement>(`[data-branch="${id}"]`)!);
  const usual = readout.textContent!;
  let idle = usual;
  let current = -1;

  const preview = (i: number) => {
    if (i === current || hud) return; // an open panel keeps its branch lit
    current = i;
    scene?.hover(i);
    labels.forEach((label, k) => label.classList.toggle('on', k === i));
    stage.style.cursor = i < 0 ? '' : 'pointer';
    readout.textContent = i < 0 ? idle : labels[i].dataset.question!;
  };

  // With a mouse the panel opens on hover. It waits a moment, so crossing the line doesn't open everything on the way.
  let aimed = -1, due = 0, start = { x: 0, y: 0 }; // start: where the mouse was when it reached the branch
  const peek = (i: number) => {
    clearTimeout(due);
    if (hud) { hud.close(); hud = null; }
    preview(i);
    if (i >= 0) openHud(IDS[i], labels[i], () => preview(-1), true);
  };
  const aim = (i: number, e?: PointerEvent) => {
    if (quiet) { quiet = i >= 0; aimed = -1; return; }
    if (i === aimed || phone() || hud?.matches(':modal') || root.classList.contains('arriving')) return;
    aimed = i;
    if (e && i >= 0) start = { x: e.clientX, y: e.clientY };
    clearTimeout(due);
    if (i === (hud ? IDS.indexOf(hud.dataset.hud!) : -1)) return;
    due = window.setTimeout(() => { if (stage.isConnected) peek(i); }, i < 0 ? 300 : hud ? 220 : 130); // time to reach the panel
  };
  // Only the space between the branch and its panel gets that time. Anywhere further off closes it at once.
  document.body.addEventListener('pointermove', (e) => { // a new page brings a new <body>, so this never piles up
    if (!hud || aimed >= 0 || e.pointerType === 'touch' || hud.matches(':modal')) return;
    const p = hud.getBoundingClientRect(), t = labels[IDS.indexOf(hud.dataset.hud!)].getBoundingClientRect(), room = 24;
    if (e.clientX < Math.min(p.left, t.left, start.x) - room || e.clientX > Math.max(p.right, t.right, start.x) + room
      || e.clientY < Math.min(p.top, t.top, start.y) - room || e.clientY > Math.max(p.bottom, t.bottom, start.y) + room) peek(-1);
  });

  announce = (text, ms) => {
    idle = text;
    if (current < 0) readout.textContent = text;
    if (ms) setTimeout(() => { idle = usual; if (current < 0) readout.textContent = usual; }, ms);
  };

  labels.forEach((label, i) => {
    label.addEventListener('focus', () => { if (label.matches(':focus-visible')) preview(i); });
    label.addEventListener('blur', () => preview(-1));
    label.addEventListener('click', (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return; // a new tab still opens the world itself
      e.preventDefault();
      if (hud?.dataset.hud === IDS[i]) { hud.querySelector<HTMLElement>('.go a')!.click(); return; } // already open from hovering, so a click goes in
      if (aimed === i) { peek(i); return; } // clicked before the hover had opened it
      if (hud) { hud.close(); hud = null; }
      preview(i);
      openHud(IDS[i], label, () => preview(-1));
    });
  });

  // Outside the panel: another section switches to it, the same one again goes in, anywhere else closes.
  document.querySelectorAll<HTMLDialogElement>('[data-hud]').forEach((panel) => {
    panel.querySelector('[data-shut]')!.addEventListener('click', () => { quiet = !panel.matches(':modal'); panel.close(); });
    panel.addEventListener('pointerenter', () => aim(IDS.indexOf(panel.dataset.hud!)));
    panel.addEventListener('pointerleave', () => aim(-1));
    panel.addEventListener('click', (e) => {
      if (e.target !== panel) return;
      const p = panel.getBoundingClientRect();
      if (e.clientX >= p.left && e.clientX <= p.right && e.clientY >= p.top && e.clientY <= p.bottom) return;
      const on = labels.find((el) => { const b = el.getBoundingClientRect(); return e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom; })
        ?? labels[scene?.branchAt(e.clientX, e.clientY) ?? -1];
      if (on && on.dataset.branch === panel.dataset.hud) { panel.querySelector<HTMLElement>('.go a')!.click(); return; }
      panel.addEventListener('close', () => on?.click(), { once: true });
      panel.close();
    });
  });

  stage.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const over = labels.findIndex((label) => label.contains(e.target as Node));
    const i = over >= 0 ? over : scene?.branchAt(e.clientX, e.clientY) ?? -1;
    preview(i);
    aim(i, e);
  });
  stage.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') { preview(-1); aim(-1); } });
  stage.addEventListener('click', (e) => {
    if ((e.target as Element).closest('.branch, .meet')) return;
    const i = scene?.branchAt(e.clientX, e.clientY) ?? -1;
    if (i < 0) preview(-1);
    else labels[i].click();
  });
}

/** The WheelAssist page: one button takes the chair apart, and each part in the list lights up in 3D. */
function wireMind() {
  const button = document.querySelector<HTMLButtonElement>('[data-unfold]');
  const state = document.querySelector<HTMLElement>('[data-state]');
  if (!button || !state) return;
  let open = false;
  const unfold = (on: boolean) => {
    open = on;
    scene!.unfold(on);
    button.textContent = on ? 'Put it together' : 'Take it apart';
  };
  button.addEventListener('click', () => unfold(!open));
  scene!.onTell((text) => { state.textContent = text; });
  document.querySelectorAll<HTMLButtonElement>('[data-think]').forEach((el, i) => {
    el.addEventListener('pointerenter', () => scene!.point(i));
    el.addEventListener('pointerleave', () => scene!.point(-1));
    el.addEventListener('focus', () => scene!.point(i));
    el.addEventListener('blur', () => scene!.point(-1));
    el.addEventListener('click', () => {
      unfold(true);
      scene!.point(i);
      scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); // on a phone the chair is above the list
    });
  });
}

/** The campus page: drag to turn, and "Look around" clears the words away for zooming, moving and visiting places. */
function wireCampus() {
  const box = document.querySelector<HTMLElement>('[data-tour]');
  if (!box) return;
  const ground = box.querySelector<HTMLElement>('[data-ground]')!, words = document.querySelector<HTMLElement>('.world')!;
  const start = document.querySelector<HTMLButtonElement>('[data-look]')!, places = box.querySelectorAll<HTMLButtonElement>('[data-place]');
  const { tour } = scene!;
  let on = false;
  const here = box.querySelector<HTMLElement>('[data-here]')!;
  const visit = (i: number) => {
    tour.visit(i);
    places.forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
    here.textContent = places[i].dataset.note!;
  };
  const open = (next: boolean) => {
    on = next;
    document.body.classList.toggle('looking', on);
    words.inert = on;
    tour.open(on);
    if (on) { scrollTo({ top: 0 }); visit(0); ground.focus({ preventScroll: true }); }
    else start.focus({ preventScroll: true });
  };
  start.addEventListener('click', () => open(true));
  box.querySelector('[data-done]')!.addEventListener('click', () => open(false));
  places.forEach((b, i) => b.addEventListener('click', () => visit(i)));
  box.querySelectorAll<HTMLElement>('[data-pin]').forEach((b) => b.addEventListener('click', () => { if (!on) open(true); visit(+b.dataset.pin!); ground.focus({ preventScroll: true }); }));
  box.querySelectorAll<HTMLButtonElement>('[data-zoom]').forEach((b) => b.addEventListener('click', () => tour.zoom(+b.dataset.zoom!)));

  // One finger or the mouse turns, two fingers pinch and move, the right button or Shift moves
  const down = new Map<number, { x: number; y: number }>();
  ground.addEventListener('pointerdown', (e) => { down.set(e.pointerId, { x: e.clientX, y: e.clientY }); ground.setPointerCapture(e.pointerId); });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) ground.addEventListener(type, (e) => down.delete(e.pointerId));
  ground.addEventListener('pointermove', (e) => {
    const was = down.get(e.pointerId);
    if (!was) return;
    const x = (e.clientX - was.x) / innerHeight, y = (e.clientY - was.y) / innerHeight;
    const other = [...down].find(([id]) => id !== e.pointerId)?.[1];
    down.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (other) {
      const far = (p: { x: number; y: number }) => Math.max(20, Math.hypot(p.x - other.x, p.y - other.y));
      tour.zoom(far(was) / far({ x: e.clientX, y: e.clientY }));
      tour.slide(x / 2, y / 2);
    } else if (on && (e.shiftKey || e.buttons === 2)) tour.slide(x, y);
    else tour.turn(x * 3.2, y * 2.2);
  });
  ground.addEventListener('contextmenu', (e) => { if (on) e.preventDefault(); });
  ground.addEventListener('wheel', (e) => { if (on) { e.preventDefault(); tour.zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY * (e.deltaMode ? 16 : 1))) * (e.ctrlKey ? 0.01 : 0.002))); } }, { passive: false });
  box.addEventListener('keydown', (e) => {
    if (!on || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Escape') return open(false);
    if (e.key === '+' || e.key === '=') return tour.zoom(0.85);
    if (e.key === '-') return tour.zoom(1 / 0.85);
    const [x, y] = ({ ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] } as Record<string, number[]>)[e.key] ?? [0, 0];
    if (!x && !y) return;
    e.preventDefault();
    if (e.shiftKey) tour.slide(x * 0.08, y * 0.08); else tour.turn(x * 0.16, y * 0.1);
  });
}

/** The Lexis page: a real flashcard. The answer decides how far out the word's orbit is. */
function wireApp() {
  const card = document.querySelector<HTMLElement>('[data-words]');
  if (!card) return;
  const words: string[][] = JSON.parse(card.dataset.words!);
  const gaps: string[] = JSON.parse(card.dataset.gaps!);
  const find = <T extends HTMLElement>(name: string) => card.querySelector<T>(`[data-${name}]`)!;
  const [word, meaning, flip, missed, knew, result] = [find('word'), find('meaning'), find<HTMLButtonElement>('flip'), find('missed'), find('knew'), find('result')];
  let at = 0;
  const show = (open: boolean) => {
    word.textContent = words[at][0];
    meaning.textContent = open ? words[at][1] : 'Think first, then flip it.';
    flip.hidden = open;
    missed.hidden = knew.hidden = !open;
  };
  const grade = (good: boolean) => {
    result.textContent = `${words[at][0]} comes back in ${gaps[scene!.grade(good)]}.`;
    at = (at + 1) % words.length;
    show(false);
    flip.focus({ preventScroll: true });
  };
  flip.addEventListener('click', () => { show(true); knew.focus({ preventScroll: true }); });
  missed.addEventListener('click', () => grade(false));
  knew.addEventListener('click', () => grade(true));
  const tabs = document.querySelectorAll<HTMLButtonElement>('[data-screen]');
  tabs.forEach((tab, i) => tab.addEventListener('click', () => {
    scene!.screen(i);
    tabs.forEach((other) => other.setAttribute('aria-pressed', String(other === tab)));
    scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }));
}

/** The Signal page: scrolling moves the camera from scene to scene, and a slider flies the drone. */
let scenes: HTMLElement[] = [];
function followScroll() {
  if (!scenes.length || !scenes[0].isConnected) return;
  const middle = scenes.map((el) => { const box = el.getBoundingClientRect(); return box.top + (Math.min(box.height, innerHeight * (phone() ? 1 : 2)) - innerHeight) / 2; }); // long scenes on a phone count from their first screen
  let at = 0;
  for (let i = 1; i < middle.length; i++) {
    const t = Math.min(1, Math.max(0, (-middle[i - 1] / (middle[i] - middle[i - 1]) - 0.3) / 0.4)); // rests at each scene, moves between them
    at += t * t * (3 - 2 * t);
  }
  scenes.forEach((el, i) => el.classList.toggle('on', i === Math.round(at)));
  scene!.chapter(at);
}
addEventListener('scroll', followScroll, { passive: true });
addEventListener('resize', followScroll);
function wireSignal() {
  scenes = [...document.querySelectorAll<HTMLElement>('[data-scene]')];
  document.querySelector('[data-send]')?.addEventListener('click', () => scene!.round());
  const press = (buttons: NodeListOf<HTMLElement>, on: HTMLElement) => buttons.forEach((b) => b.setAttribute('aria-pressed', String(b === on)));
  const talks = document.querySelectorAll<HTMLElement>('[data-talk]'), rules = document.querySelectorAll<HTMLElement>('[data-rule]');
  talks.forEach((b) => b.addEventListener('click', () => { press(talks, b); scene!.share(b.dataset.talk === 'answers'); }));
  rules.forEach((b) => b.addEventListener('click', () => { press(rules, b); scene!.trust(b.dataset.rule as Rule); }));
  const harm = document.querySelector<HTMLButtonElement>('[data-harm]'), mend = document.querySelector<HTMLButtonElement>('[data-mend]');
  const health = document.querySelector<HTMLElement>('[data-health]'), verdict = document.querySelector<HTMLElement>('[data-verdict]');
  if (harm && mend && health && verdict) {
    const count = (n: number) => {
      health.textContent = n ? `${n} of 9 drones broken.` : 'All 9 drones healthy.';
      harm.textContent = n ? 'Break another' : 'Break a drone';
      harm.disabled = n === 5; mend.disabled = n === 0;
    };
    harm.addEventListener('click', () => count(scene!.harm(true)));
    mend.addEventListener('click', () => count(scene!.harm(false)));
    count(0);
    scene!.onVerdict((says) => {
      verdict.textContent = says === 'chair' ? "The swarm says chair, and it's right." : `The swarm says ${says}, but it's a chair.`;
      verdict.classList.toggle('wrong', says !== 'chair');
    });
  }
  const slider = document.querySelector<HTMLInputElement>('[data-fly]');
  const seen = document.querySelector<HTMLElement>('[data-seen]');
  if (!slider || !seen) return;
  slider.value = '0'; // some browsers restore the old place
  slider.addEventListener('input', () => scene!.fly(+slider.value));
  scene!.onScan((share) => { seen.textContent = share ? `${share}% of the chair seen so far.` : 'Waiting for the first flash.'; });
  followScroll();
}

/** The arrows on the Signal page. They work without the 3D too. */
let count = () => {}, turn = new AbortController();
addEventListener('scroll', () => count(), { passive: true });
addEventListener('resize', () => count());
function wireThrough() {
  count = () => {};
  turn.abort();
  const box = document.querySelector<HTMLElement>('[data-through]');
  if (!box) return;
  const all = [...document.querySelectorAll<HTMLElement>('[data-scene]')], now = box.querySelector('[data-now]')!, up = box.querySelector<HTMLElement>('[data-top]')!;
  const buttons = box.querySelectorAll<HTMLButtonElement>('[data-by]');
  let goal = 0, asked = -1e4;
  const current = () => Math.max(0, all.findLastIndex((el) => el.getBoundingClientRect().top < innerHeight / 2));
  count = () => {
    const at = current();
    if (now.textContent !== String(at + 1)) now.textContent = String(at + 1);
    buttons.forEach((b) => b.setAttribute('aria-disabled', String(!all[at + +b.dataset.by!])));
    const end = at === all.length - 1, held = document.activeElement;
    box.classList.toggle('end', end); // the way on becomes the ways out
    if (held === (end ? buttons[1] : up)) (end ? up : buttons[1]).focus({ preventScroll: true }); // the button they were on is gone
  };
  const go = (by: number) => {
    const from = performance.now() - asked < 800 ? goal : current(); // a second click during the move goes one further
    goal = Math.min(all.length - 1, Math.max(0, from + by));
    asked = performance.now();
    all[goal].scrollIntoView();
  };
  buttons.forEach((b) => b.addEventListener('click', () => go(+b.dataset.by!)));
  up.addEventListener('click', () => {
    if (performance.now() - asked < 1000) return; // it takes the arrow's place, so a quick extra click on the arrow lands here
    go(-all.length);
  });
  // One turn of the wheel or one swipe is one scene, however small. A scene taller than the screen scrolls as usual until its end.
  turn = new AbortController();
  let last = 0, size = 0;
  addEventListener('wheel', (e) => {
    if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || !e.deltaY) return;
    const t = performance.now(), by = Math.sign(e.deltaY), push = Math.abs(e.deltaY);
    const fresh = t - last > 150 || push > size * 1.5 + 10; // a trackpad keeps coasting after the swipe, ever slower
    last = t; size = push;
    if (t - asked < 700) { e.preventDefault(); return; }
    const at = current(), edge = all[at].getBoundingClientRect();
    if (!all[at + by] || (by > 0 ? edge.bottom > innerHeight + 20 : edge.top < -20)) return;
    e.preventDefault();
    if (fresh) go(by);
  }, { passive: false, signal: turn.signal });
  count();
}

/** A lesson draws its own stage, and tells the scene where to hang the drones around it. It works without the 3D too. */
let ring: { x: number; y: number; r: number } | null = null;
function wireLesson() {
  ring = null;
  const page = document.querySelector<HTMLElement>('[data-lesson]');
  if (page) import('./lesson').then(({ start }) => start(page, (at) => { ring = at; scene?.above(at); }));
}

/** The way from the facts into the timeline: the paper burns, and the line behind it becomes the real one. */
let burnt: Promise<void> | null = null;
function wireTear() {
  burnt = null;
  const rift = document.querySelector<HTMLElement>('[data-rift]');
  if (rift) import('./rift').then(({ wireRift }) => wireRift(rift, matchMedia('(prefers-reduced-motion: reduce)').matches, load, (x, reach) => {
    if (!scene) return false;
    scene.rest(false);
    scene.enter(x, reach);
    return true;
  }, (done) => { burnt = done; }));
  // They already said what they want, so the timeline must not ask again
  rift?.querySelector('a')!.addEventListener('click', () => { asked = true; memory.set('asked', 'yes'); });
}

document.addEventListener('astro:before-preparation', (event) => {
  if (burnt) { const load = event.loader, wait = burnt; event.loader = async () => { await Promise.all([load(), wait]); }; }
  document.querySelectorAll('dialog').forEach((d) => d.close());
  const next = worldOf(event.to.pathname);
  if (next === worldOf(event.from.pathname)) return;
  if (!scene) return;
  // Leave at once: the ride covers the loading. The words wait until it ends.
  if (next !== 'home') {
    root.classList.add('riding');
    scene.go(next, 1.6, () => root.classList.remove('riding'));
  } else {
    root.classList.remove('riding');
    scene.go(next, 1);
  }
  root.classList.add('leaving');
  const load = event.loader;
  event.loader = async () => { await Promise.all([load(), new Promise((r) => setTimeout(r, 420))]); };
});

// How many visitors have crossed, and how many gave a 10. Without an answer from the server neither shows.
let counts: { crossed: number; ten: number } | null = null;
async function line(add?: 'crossed' | 'ten') {
  try {
    const answer = await fetch(`/api/line/${add ? `?add=${add}` : ''}`, { method: add ? 'POST' : 'GET' });
    if (!answer.ok) return false;
    counts = await answer.json();
    if (add) memory.set(add, 'yes'); // each browser counts once
    showCounts();
    return true;
  } catch { return false; }
}
const people = (n: number) => `${n.toLocaleString('en')} ${n === 1 ? 'person' : 'people'}`;
function showCounts() {
  const count = document.querySelector('[data-count]');
  if (!counts || !count) return;
  count.querySelector('strong')!.textContent = counts.crossed.toLocaleString('en');
  count.querySelector('span')!.textContent = `${counts.crossed === 1 ? 'visitor has' : 'visitors have'} crossed my life line`;
  count.classList.add('on');
}
function thank(rate: HTMLElement) {
  rate.querySelector('h2')!.textContent = 'You gave my site 10/10.';
  rate.querySelector<HTMLElement>('.act')!.hidden = true;
  rate.querySelector('[role=status]')!.textContent = `Great taste. ${people(counts!.ten)} gave it a 10 so far.`;
}
let offered = false; // it opens by itself once a visit
function wireCounts() {
  const rate = document.querySelector<HTMLElement>('[data-rate]'), dot = document.querySelector<HTMLElement>('[data-dot]');
  if (!rate || !dot) return;
  const yes = rate.querySelector<HTMLButtonElement>('[data-ten]')!, says = rate.querySelector('[role=status]')!;
  yes.addEventListener('click', async () => {
    yes.disabled = true;
    if (await line('ten')) { thank(rate); dot.hidden = true; setTimeout(() => { if (rate.matches(':popover-open')) rate.hidePopover(); }, 6000); }
    else { yes.disabled = false; says.textContent = "That didn't save. Try once more?"; }
  });
  rate.querySelector('[data-nothing]')!.addEventListener('click', () => { says.textContent = 'That button does nothing. The other one works great.'; });
  rate.addEventListener('beforetoggle', () => { if (!dot.hidden) rate.style.setProperty('--from', `${innerHeight - scrollY - dot.getBoundingClientRect().bottom}px`); }); // on phones it grows where the circle is
  rate.addEventListener('toggle', (e) => { if ((e as ToggleEvent).newState === 'closed') memory.set('rate', 'closed'); }); // after that it only opens when they press the circle
  showCounts();
  // A small circle in the corner. It opens into the question by itself, but never on top of the gate or an open panel.
  const ask = () => {
    if (!rate.isConnected || offered || memory.get('rate') === 'closed' || rate.matches(':popover-open')) return;
    if (document.hidden || document.querySelector('dialog[open]')) { setTimeout(ask, 1000); return; }
    if (phone()) { // on a phone it waits until they can see the circle
      const at = dot.getBoundingClientRect();
      if (at.top < 0 || at.bottom > innerHeight) { setTimeout(ask, 1000); return; }
    }
    offered = true;
    rate.showPopover();
  };
  const show = () => {
    if (!rate.isConnected || memory.get('ten')) return;
    if (root.classList.contains('asking') || root.classList.contains('arriving')) { setTimeout(show, 500); return; }
    dot.hidden = false;
    setTimeout(ask, 3500);
  };
  line().then(() => { if (counts) show(); });
}

document.addEventListener('astro:page-load', () => {
  root.classList.remove('leaving');
  const world = worldOf(location.pathname);
  const plain = document.body.dataset.world === 'facts';
  wireHome();
  wireVisitor((u) => scene?.line(u), () => { scene?.spark(); announce('A visitor has crossed my life line.', 7000); line(memory.get('crossed') ? undefined : 'crossed'); }, () => announce('A visitor is coming close to my life line.'));
  wireContact();
  wireCounts();
  wireGate();
  wireLesson();
  wireThrough();
  wireTear();
  if (scene) { scene.attach(world, false); scene.above(ring); }
  else if (!plain && !root.classList.contains('asking')) load(); // the facts page and the question don't download the 3D by themselves
  scene?.rest(plain);
  begin();
  if (scene) { wireMind(); wireApp(); wireSignal(); wireCampus(); }
  if (world !== 'home') { memory.set(world, 'yes'); scene?.light(IDS.indexOf(world)); }
  if (location.pathname === '/facts/') memory.set('work', 'yes');
  wireBar();
  printArrival();
});

let onRide = false;
document.addEventListener('astro:before-swap', () => { onRide = root.classList.contains('riding'); });
document.addEventListener('astro:after-swap', () => {
  // The router copies the new page's <html> attributes, which drops these.
  root.classList.add('crossed');
  root.classList.toggle('riding', onRide);
  root.classList.toggle('has-3d', !!scene);
  root.classList.toggle('no-3d', failed);
  root.classList.toggle('asking', !asked && location.pathname === '/');
});
