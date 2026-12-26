// Only while developing: keeps the speed notes from perf.ts in perf/visits.jsonl, and shows them at /perf/.
import { appendFile, mkdir, readFile } from 'node:fs/promises';

const folder = new URL('../perf/', import.meta.url), file = new URL('visits.jsonl', folder);
const safe = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const n = (v, d = 0) => (Number.isFinite(v) ? v.toFixed(d) : '?');

async function visits() {
  const text = await readFile(file, 'utf8').catch(() => '');
  const all = new Map(); // a visit reports many times, the last one counts
  for (const line of text.split('\n')) { try { const v = JSON.parse(line); all.set(v.visit, { ...v, first: all.get(v.visit)?.first ?? v.at }); } catch { /* half a line */ } }
  return [...all.values()].reverse();
}

const page = (list) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="refresh" content="15"><title>Speed notes</title>
<style>body{margin:0;padding:28px;background:#0a0807;color:#f3e9dc;font:15px/1.5 system-ui}h1{font-size:24px;margin:0}p{color:#bfb2a2;margin:4px 0 24px;max-width:75ch}
article{border-top:1px solid #4a2c1c;padding:16px 0 22px}h2{font-size:17px;margin:0;color:#ed9e33}.sub{margin:2px 0 10px}table{border-collapse:collapse}th,td{text-align:right;padding:3px 0 3px 26px;font-variant-numeric:tabular-nums}
th:first-child,td:first-child{text-align:left;padding-left:0;min-width:8em}th{font-weight:400;color:#bfb2a2}.bad{color:#ff7a4d;font-weight:600}div{overflow-x:auto}</style>
<h1>Speed notes</h1><p>Devices: ${new Set(list.map((v) => v.device)).size}. Visits: ${list.length}. Newest first. A page is marked when its slowest 5% of frames take longer than 20 ms, which you can feel.</p>
${list.map((v) => `<article><h2>${safe([v.model, v.os, v.browser, v.kind].filter(Boolean).join(', '))}</h2>
<p class="sub">${safe(new Date(v.first).toLocaleString('en-GB'))}, device ${safe(v.device)}<br>${v.gpu ? `${safe(v.gpu)}, ` : ''}${safe(v.cores ?? '?')} cores, ${v.memory ? `${safe(v.memory)} GB or more` : 'memory unknown'}, window ${safe(v.window)} at ${n(v.dpr, 2)}x${v.calm ? ', reduced motion' : ''}<br>
${v.level === undefined ? 'The 3D did not load on this visit.</p></article>' : `Level ${safe(v.level)} of ${v.kind === 'computer' ? 5 : 4}, ${safe(v.dots ?? '?')} dots${v.started !== undefined && v.started !== v.level ? `, started at ${safe(v.started)}` : ''}. ${safe(v.how ?? '')}${v.probe ? ` Quick test ${n(v.probe, 2)} ms.` : ''}${v.test ? ` Real scene ${n(v.test, 1)} ms a frame.` : ''} 3D ready in ${n(v.ready / 1000, 2)} s.</p>
<div><table><tr><th>Page<th>Seconds<th>Average fps<th>Slowest 5%<th>Worst frame<th>Late frames</tr>
${(Array.isArray(v.pages) ? v.pages : []).map((p) => `<tr><td>${safe(p.name)}<td>${n(p.seconds)}<td>${n(p.fps)}<td${p.p95 > 20 ? ' class="bad"' : ''}>${n(p.p95)} ms<td>${n(p.worst)} ms<td>${n(p.late)}</tr>`).join('')}</table></div></article>`}`).join('')}`;

export default {
  name: 'speed-notes',
  hooks: {
    'astro:server:setup': ({ server }) => {
      server.middlewares.use('/perf', (req, res, next) => {
        if (req.method === 'GET') {
          visits().then((list) => { res.setHeader('content-type', 'text/html; charset=utf-8'); res.end(page(list)); }, next);
        } else if (req.method === 'POST') {
          let body = '';
          req.on('data', (part) => { body += part; if (body.length > 20000) req.destroy(); });
          req.on('end', async () => {
            try {
              const visit = JSON.parse(body);
              if (typeof visit?.visit !== 'string') throw new Error('not a visit');
              await mkdir(folder, { recursive: true });
              await appendFile(file, `${JSON.stringify({ ...visit, at: Date.now() })}\n`);
              res.statusCode = 204;
            } catch { res.statusCode = 400; }
            res.end();
          });
        } else next();
      });
    },
  },
};
