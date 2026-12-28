import test from 'node:test';
import assert from 'node:assert/strict';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createLatencyWindow, preferredEncoding, staticRepresentation } from '../tools/static-performance.mjs';

test('negotiates supported compression and respects quality weights', () => {
  assert.equal(preferredEncoding('br, gzip'), 'br');
  assert.equal(preferredEncoding('br;q=0, gzip;q=0.8'), 'gzip');
  assert.equal(preferredEncoding('br;q=0.3, gzip;q=0.9'), 'gzip');
  assert.equal(preferredEncoding('br;q=0, gzip;q=0'), 'identity');
  assert.equal(preferredEncoding(''), 'identity');
});

test('compressed static representations decompress to the original', async () => {
  const path = new URL('../css/site.css', import.meta.url);
  const original = await readFile(path);
  const br = await staticRepresentation(path, 'br');
  const gzip = await staticRepresentation(path, 'gzip');
  assert.deepEqual(brotliDecompressSync(br.body), original);
  assert.deepEqual(gunzipSync(gzip.body), original);
  assert.notEqual(br.etag, gzip.etag);
  assert.ok(br.body.length < original.length);
});

test('p95 uses a bounded rolling window', () => {
  const window = createLatencyWindow(20);
  for (let i = 1; i <= 20; i++) window.record(i);
  assert.equal(window.record(21), 20);
});

test('local server serves compressed, revalidatable responses', async () => {
  const child = spawn(process.execPath, ['tools/dev-server.mjs'], {
    env: { ...process.env, PORT: '0' }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    const address = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Server startup timed out')), 10000);
      child.once('error', error => { clearTimeout(timeout); reject(error); });
      child.once('exit', code => { clearTimeout(timeout); reject(new Error(`Server exited: ${code}`)); });
      child.stdout.on('data', chunk => {
        const match = String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/);
        if (match) { clearTimeout(timeout); resolve(match[0]); }
      });
    });
    const response = await fetch(address + '/css/site.css', { headers: { 'accept-encoding': 'br' } });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-encoding'), 'br');
    assert.match(response.headers.get('content-security-policy'), /frame-ancestors 'none'/);
    assert.match(response.headers.get('cache-control'), /max-age/);
    assert.match(await response.text(), /list-pagination/);
    const cached = await fetch(address + '/css/site.css', {
      headers: { 'accept-encoding': 'br', 'if-none-match': response.headers.get('etag') },
    });
    assert.equal(cached.status, 304);

    assert.equal(response.headers.get('x-frame-options'), 'DENY');
    assert.match(response.headers.get('permissions-policy'), /camera=\(\)/);

    // Every script referenced by index.html is served without traversal gaps.
    for (const script of ['config', 'security-utils', 'data-store', 'member-service', 'members', 'app-logic', 'app']) {
      const scriptResponse = await fetch(`${address}/js/${script}.js`);
      assert.equal(scriptResponse.status, 200, script);
      assert.match(scriptResponse.headers.get('content-type'), /javascript/);
    }

    const post = await fetch(address + '/', { method: 'POST' });
    assert.equal(post.status, 405);
    assert.equal(post.headers.get('allow'), 'GET, HEAD');

    const missing = await fetch(address + '/does-not-exist');
    assert.equal(missing.status, 404);
    assert.match(missing.headers.get('content-security-policy'), /default-src 'self'/);

    const malformed = await fetch(address + '/%E0%A4%A');
    assert.equal(malformed.status, 400);

    const traversal = await fetch(address + '/..%2f..%2fpackage.json');
    assert.equal(traversal.status, 404);

    const head = await fetch(address + '/index.html', { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(await head.text(), '');
  } finally {
    child.kill();
    if (child.exitCode === null) await once(child, 'exit');
  }
});
