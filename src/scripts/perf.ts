// Notes how the site runs on each visitor's device: what it is, how it loaded, and how smooth each page was.
// No name, no address, no full browser string. Nothing is kept or sent when the browser asks not to be tracked,
// and nothing at all without a place to send it: on this Mac that is /perf/ (dev/perf.mjs), online it is PUBLIC_PERF_URL.
import { p95 } from './quality';

const URL_ = import.meta.env.DEV ? '/perf/' : (import.meta.env.PUBLIC_PERF_URL as string | undefined);
const nav = navigator as Navigator & { globalPrivacyControl?: boolean; deviceMemory?: number; connection?: { effectiveType?: string; saveData?: boolean }; userAgentData?: { getHighEntropyValues(k: string[]): Promise<{ model?: string }> } };
const wanted = !!URL_ && !nav.globalPrivacyControl && nav.doNotTrack !== '1';

const id = () => Math.random().toString(36).slice(2, 10);
function deviceId() {
  try { const was = localStorage.getItem('device'), now = was ?? id(); if (!was) localStorage.setItem('device', now); return now; } catch { return 'unknown'; }
}
const first = (list: [RegExp, string][], ua: string) => list.find(([r]) => r.test(ua))?.[1] ?? 'other';

const ua = nav.userAgent, touch = nav.maxTouchPoints > 1;
const os = first([[/iPhone/, 'iOS'], [/iPad/, 'iPadOS'], [/Android/, 'Android'], [/Windows/, 'Windows'], [/Mac/, touch ? 'iPadOS' : 'macOS'], [/CrOS/, 'ChromeOS'], [/Linux/, 'Linux']], ua);
const note: Record<string, unknown> = {
  kind: Math.min(screen.width, screen.height) < 600 ? 'phone' : touch && /iPadOS|Android/.test(os) ? 'tablet' : 'computer', os,
  browser: first([[/Edg/, 'Edge'], [/OPR/, 'Opera'], [/SamsungBrowser/, 'Samsung'], [/Firefox|FxiOS/, 'Firefox'], [/Chrome|CriOS/, 'Chrome'], [/Safari/, 'Safari']], ua),
  cores: nav.hardwareConcurrency, memory: nav.deviceMemory, dpr: devicePixelRatio, window: `${innerWidth}x${innerHeight}`,
  net: nav.connection?.effectiveType, saver: nav.connection?.saveData, calm: matchMedia('(prefers-reduced-motion: reduce)').matches,
};

/** Frame times of one page, counted per millisecond, so a long visit takes no more room than a short one. */
interface Page { frames: number; ms: number; worst: number; late: number; count: Uint32Array }
const pages = new Map<string, Page>();
export function frame(page: string, ms: number) {
  if (!wanted) return;
  let p = pages.get(page);
  if (!p) pages.set(page, (p = { frames: 0, ms: 0, worst: 0, late: 0, count: new Uint32Array(101) }));
  p.frames++; p.ms += ms; p.worst = Math.max(p.worst, ms); p.late += +(ms > 34); p.count[Math.min(100, Math.round(ms))]++;
}
/** Add something about this visit: the graphics card, the level it got, how long it took to load. */
export function tell(more: Record<string, unknown>) { Object.assign(note, more); }

let sent = '';
function send() {
  const body = JSON.stringify({
    ...note, seconds: Math.round(performance.now() / 1000),
    pages: [...pages].map(([name, p]) => ({ name, seconds: Math.round(p.ms / 1000), fps: Math.round((p.frames * 1000) / p.ms), p95: p95(p.count, p.frames), worst: Math.round(p.worst), late: p.late })),
  });
  if (body === sent) return;
  sent = body;
  navigator.sendBeacon(URL_!, body); // still goes out while the page closes
}
if (wanted) {
  tell({ visit: id(), device: deviceId() });
  nav.userAgentData?.getHighEntropyValues(['model']).then(({ model }) => { if (model) tell({ model }); }).catch(() => {});
  addEventListener('visibilitychange', () => { if (document.hidden) send(); });
  addEventListener('pagehide', send);
  setInterval(() => { if (!document.hidden) send(); }, 15000); // phones often close a page without a word
}
