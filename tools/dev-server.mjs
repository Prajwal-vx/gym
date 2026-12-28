#!/usr/bin/env node
/* Minimal static file server for local development / manual testing.
 *
 * Security properties (do not weaken):
 *   - Binds to 127.0.0.1 only — never expose a dev server to a network.
 *   - Serves ONLY whitelisted project files; no directory listing,
 *     no path traversal (any request for an unlisted file => 404).
 *   - Explicit Content-Type map; unknown types are never served.
 *   - Basic security headers to mirror a hardened deployment.
 *
 * Usage: npm run serve   (then open http://127.0.0.1:8080)
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, isAbsolute, join, normalize, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLatencyWindow, preferredEncoding, staticRepresentation } from './static-performance.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PORT = Number(process.env.PORT || 8080);
const HOST = '127.0.0.1'; // loopback only

const ALLOWED_FILES = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/404.html', ['404.html', 'text/html; charset=utf-8']],
  ['/js/app.js', [join('js', 'app.js'), 'text/javascript; charset=utf-8']],
  ['/js/app-logic.js', [join('js', 'app-logic.js'), 'text/javascript; charset=utf-8']],
  ['/js/config.js', [join('js', 'config.js'), 'text/javascript; charset=utf-8']],
  ['/js/data-store.js', [join('js', 'data-store.js'), 'text/javascript; charset=utf-8']],
  ['/js/member-service.js', [join('js', 'member-service.js'), 'text/javascript; charset=utf-8']],
  ['/js/members.js', [join('js', 'members.js'), 'text/javascript; charset=utf-8']],
  ['/js/security-utils.js', [join('js', 'security-utils.js'), 'text/javascript; charset=utf-8']],
  ['/css/site.css', [join('css', 'site.css'), 'text/css; charset=utf-8']],
  ['/assets/favicon.svg', [join('assets', 'favicon.svg'), 'image/svg+xml']],
]);

const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com https://cdnjs.cloudflare.com; font-src https://fonts.gstatic.com https://cdnjs.cloudflare.com; img-src 'self' data: https://images.unsplash.com; connect-src 'self'; object-src 'none'; frame-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'Cache-Control': 'no-store',
};

const latency = createLatencyWindow();
const server = createServer(async (req, res) => {
  const started = performance.now();
  res.once('finish', () => {
    const durationMs = Number((performance.now() - started).toFixed(2));
    const p95Ms = latency.record(durationMs);
    console.log(JSON.stringify({ event: 'http.request', method: req.method, path: (req.url || '/').split('?')[0], status: res.statusCode, durationMs, p95Ms }));
  });
  try {
    const method = req.method || 'GET';
    if (method !== 'GET' && method !== 'HEAD') {
      res.writeHead(405, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Allow': 'GET, HEAD',
        ...SECURITY_HEADERS,
      });
      res.end();
      return;
    }
    const isHead = method === 'HEAD';
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    // Exact-match lookup against the whitelist. Convert decoded backslashes
    // to forward slashes so crafted "\..\..\" paths can never confuse the
    // lookup — anything not exactly whitelisted is a 404.
    let requested;
    try {
      requested = decodeURIComponent(url.pathname).replace(/\\/g, '/');
    } catch (decodeError) {
      res.writeHead(400, {
        'Content-Type': 'text/plain; charset=utf-8',
        ...SECURITY_HEADERS,
      });
      res.end(isHead ? undefined : 'Bad request');
      return;
    }
    const entry = ALLOWED_FILES.get(requested);
    if (!entry) {
      const [notFoundFile, contentType] = ALLOWED_FILES.get('/404.html');
      const body = await readFile(join(ROOT, notFoundFile));
      res.writeHead(404, { 'Content-Type': contentType, 'Content-Length': body.length, ...SECURITY_HEADERS });
      res.end(isHead ? undefined : body);
      return;
    }
    const [relPath, contentType] = entry;
    const absPath = normalize(join(ROOT, relPath));
    const relativePath = relative(ROOT, absPath);
    if (relativePath === '..' || relativePath.startsWith('..\\') || relativePath.startsWith('../') || isAbsolute(relativePath)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS });
      res.end(isHead ? undefined : 'Forbidden');
      return;
    }
    const encoding = preferredEncoding(req.headers['accept-encoding']);
    const { body, etag } = await staticRepresentation(absPath, encoding);
    const responseHeaders = {
      ...SECURITY_HEADERS,
      'Cache-Control': contentType.startsWith('text/html') ? 'no-cache' : 'public, max-age=300',
      'Content-Type': contentType,
      'Vary': 'Accept-Encoding',
      'ETag': etag,
      ...(encoding === 'identity' ? {} : { 'Content-Encoding': encoding }),
    };
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, responseHeaders);
      res.end();
      return;
    }
    res.writeHead(200, { ...responseHeaders, 'Content-Length': body.length });
    res.end(isHead ? undefined : body);
  } catch (err) {
    console.error('Request failed:', err?.message || err);
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS });
    res.end(req.method === 'HEAD' ? undefined : 'Internal error');
  }
});

server.requestTimeout = 15000;
server.headersTimeout = 10000;

server.listen(PORT, HOST, () => {
  console.log(`IRONFORGE dev server: http://${HOST}:${server.address().port} (loopback only — do not expose)`);
});
