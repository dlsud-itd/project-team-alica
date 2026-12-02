import assert from 'node:assert/strict';
import test from 'node:test';
import worker from './worker.mjs';

function makeAssets(existingPaths) {
  return {
    async fetch(request) {
      const url = new URL(request.url);
      if (existingPaths.has(url.pathname)) {
        return new Response(`asset:${url.pathname}`, { status: 200 });
      }
      return new Response('Not found', { status: 404 });
    },
  };
}

test('falls back to root index for missing extensionless SPA GET/HEAD routes', async () => {
  const env = { ASSETS: makeAssets(new Set(['/', '/main.js', '/logo/ALICA_Logo.png'])) };

  for (const path of ['/events', '/login', '/hub', '/organizer/events/evt-1/overview']) {
    const res = await worker.fetch(new Request(`https://dev-checkpoint.dlsud-ilt.workers.dev${path}`), env);
    assert.equal(res.status, 200);
    assert.equal(await res.text(), 'asset:/');
  }

  const headRes = await worker.fetch(
    new Request('https://dev-checkpoint.dlsud-ilt.workers.dev/events', { method: 'HEAD' }),
    env,
  );
  assert.equal(headRes.status, 200);
});

test('preserves existing static assets and 404s on missing asset files or non-GET methods', async () => {
  const env = { ASSETS: makeAssets(new Set(['/', '/main.js'])) };

  const jsRes = await worker.fetch(new Request('https://example.com/main.js'), env);
  assert.equal(jsRes.status, 200);
  assert.equal(await jsRes.text(), 'asset:/main.js');

  const missingAsset = await worker.fetch(new Request('https://example.com/missing.chunk.js'), env);
  assert.equal(missingAsset.status, 404);

  const postRes = await worker.fetch(
    new Request('https://example.com/events', { method: 'POST' }),
    env,
  );
  assert.equal(postRes.status, 404);
});
