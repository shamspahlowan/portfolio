import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { type Env } from '../worker/index.ts';
import { localDb } from '../dev/counts.mjs';

const site = 'https://example.com';
const setUp = (success = true) => {
  const env = { DB: localDb(':memory:'), LIMIT: { limit: async () => ({ success }) }, ASSETS: { fetch: async () => new Response('page') } } as unknown as Env;
  return (path = '', method = 'GET', origin = site) => worker.fetch(new Request(`${site}/api/line/${path}`, { method, headers: { origin } }), env);
};

test('counts start at nothing and go up one at a time, apart from each other', async () => {
  const ask = setUp();
  assert.deepEqual(await (await ask()).json(), { crossed: 0, ten: 0 });
  await ask('?add=crossed', 'POST');
  assert.deepEqual(await (await ask('?add=crossed', 'POST')).json(), { crossed: 2, ten: 0 });
  assert.deepEqual(await (await ask('?add=ten', 'POST')).json(), { crossed: 2, ten: 1 });
});

test('other sites, made up counts and floods change nothing', async () => {
  const ask = setUp();
  assert.equal((await ask('?add=crossed', 'POST', 'https://other.com')).status, 403);
  assert.equal((await ask('?add=nine', 'POST')).status, 400);
  assert.equal((await ask('', 'DELETE')).status, 405);
  assert.deepEqual(await (await ask()).json(), { crossed: 0, ten: 0 });
  assert.equal((await setUp(false)('?add=crossed', 'POST')).status, 429);
});
