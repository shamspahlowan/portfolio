// The only server code: two public numbers, and each can only go up by one.
// GET /api/line/ reads them, POST /api/line/?add=crossed (or ten) adds one. Nothing about the visitor is kept.
type Statement = { bind(...values: unknown[]): Statement };
export type Env = {
  DB: { prepare(sql: string): Statement; batch(list: Statement[]): Promise<{ results: unknown[] }[]> };
  LIMIT: { limit(by: { key: string }): Promise<{ success: boolean }> };
  ASSETS: { fetch(request: Request): Promise<Response> };
};

const KINDS = ['crossed', 'ten'];
const say = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname !== '/api/line/') return env.ASSETS.fetch(request);

    const steps = [env.DB.prepare('CREATE TABLE IF NOT EXISTS counts (what TEXT PRIMARY KEY, n INTEGER NOT NULL)')];
    if (request.method === 'POST') {
      const what = url.searchParams.get('add') ?? '';
      if (!KINDS.includes(what)) return say({ error: 'Unknown count' }, 400);
      if (request.headers.get('origin') !== url.origin) return say({ error: 'Only from this site' }, 403);
      // Loose on purpose: a whole campus can share one address
      const { success } = await env.LIMIT.limit({ key: request.headers.get('cf-connecting-ip') ?? 'unknown' });
      if (!success) return say({ error: 'Too many at once' }, 429);
      steps.push(env.DB.prepare('INSERT INTO counts VALUES (?, 1) ON CONFLICT (what) DO UPDATE SET n = n + 1').bind(what));
    } else if (request.method !== 'GET') return say({ error: 'Not allowed' }, 405);

    steps.push(env.DB.prepare('SELECT what, n FROM counts'));
    const rows = (await env.DB.batch(steps)).at(-1)!.results as { what: string; n: number }[];
    return say(Object.fromEntries(KINDS.map((k) => [k, rows.find((r) => r.what === k)?.n ?? 0])));
  },
};
