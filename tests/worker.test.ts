import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker, {redirectFor, liveDataPath, accountPolicy, type Env} from '../src/worker.ts';

test('www redirects to the apex, keeping path and query', () => {
  assert.equal(redirectFor('https://www.equadis.dev/octobot/sim/?x=1#h'), 'https://equadis.dev/octobot/sim/?x=1');
  assert.equal(redirectFor('https://www.equadis.dev/'), 'https://equadis.dev/');
  assert.equal(redirectFor('https://equadis.dev/octobot/'), null);
});

test('only OctoBot measurement files are read live from the repo', () => {
  for (const p of ['live.json', 'online-history.json', 'status/latest.json', 'status/history.json', 'history/2026-11.json'])
    assert.equal(liveDataPath('/octobot/' + p), p);
  for (const p of ['/octobot/telemetry.json', '/octobot/realms.json', '/octobot/status/', '/octobot/history/../x.json', '/live.json', '/octobot/history/a/b.json'])
    assert.equal(liveDataPath(p), null, p);
});

test('requests are served by the assets binding, and www is redirected before it', async () => {
  const seen: string[] = [];
  const env: Env = {ASSETS: {fetch: async (r: Request) => { seen.push(new URL(r.url).pathname); return new Response('ok'); }}};
  const served = await worker.fetch(new Request('https://equadis.dev/octobot/'), env);
  assert.equal(served.status, 200);
  assert.equal(served.headers.get('x-content-type-options'), 'nosniff');
  const redirected = await worker.fetch(new Request('https://www.equadis.dev/octobot/'), env);
  assert.equal(redirected.status, 301);
  assert.equal(redirected.headers.get('location'), 'https://equadis.dev/octobot/');
  assert.deepEqual(seen, ['/octobot/']);
});

test('the account page is served with a strict policy that allows only the account service', async () => {
  const env: Env = {ASSETS: {fetch: async () => new Response('<html></html>')}};
  for (const path of ['/account', '/account/']) {
    const res = await worker.fetch(new Request('https://equadis.dev' + path), env);
    const csp = res.headers.get('content-security-policy') || '';
    assert.match(csp, /default-src 'none'/);
    assert.match(csp, /connect-src https:\/\/accounts\.equadis\.dev(;|$)/);
    assert.match(csp, /script-src 'self'(;|$)/);
    assert.match(csp, /frame-ancestors 'none'/);
    assert.equal(res.headers.get('cache-control'), 'no-store');
  }
  assert.equal(accountPolicy('/octobot/'), null, 'other pages are untouched');
  assert.equal((await worker.fetch(new Request('https://equadis.dev/'), env)).headers.get('content-security-policy'), null);
});

test('live data falls back to the bundled copy when the repo is unreachable', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = (async () => { throw new Error('offline'); }) as typeof fetch;
  try {
    const env: Env = {ASSETS: {fetch: async () => new Response('{"bundled":true}')}};
    const res = await worker.fetch(new Request('https://equadis.dev/octobot/live.json'), env);
    assert.equal(await res.text(), '{"bundled":true}');
  } finally { globalThis.fetch = original; }
});
