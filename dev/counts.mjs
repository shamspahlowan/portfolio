// Only while developing: runs the real worker against a small local database, in perf/counts.db.
import { mkdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import worker from '../worker/index.ts';

/** Just enough of Cloudflare's database for the worker. */
export function localDb(path) {
  const db = new DatabaseSync(path);
  const prepare = (sql, values = []) => ({ bind: (...v) => prepare(sql, v), run: () => ({ results: db.prepare(sql).all(...values) }) });
  return { prepare, batch: async (list) => list.map((s) => s.run()) };
}

export default {
  name: 'local-counts',
  hooks: {
    'astro:server:setup': ({ server }) => {
      const folder = new URL('../perf/', import.meta.url);
      mkdirSync(folder, { recursive: true });
      const env = { DB: localDb(fileURLToPath(new URL('counts.db', folder))), LIMIT: { limit: async () => ({ success: true }) } };
      server.middlewares.use('/api/line', async (req, res, next) => {
        try {
          const answer = await worker.fetch(new Request(`http://${req.headers.host}${req.originalUrl}`, { method: req.method, headers: { origin: req.headers.origin ?? '' } }), env);
          res.writeHead(answer.status, Object.fromEntries(answer.headers));
          res.end(await answer.text());
        } catch (error) { next(error); }
      });
    },
  },
};
