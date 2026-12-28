#!/usr/bin/env node
/* ============================================================
   IRONFORGE GYM — Zero-dependency static quality gate
   Checks syntax, script load order, storage boundaries, HTML
   CSP hygiene, nginx context validity, and dev-server whitelist
   coverage. Exits non-zero on any violation.
   ============================================================ */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const issues = [];

function fail(file, message) {
  issues.push(`${file}: ${message}`);
}

function read(relPath) {
  const full = join(ROOT, relPath);
  if (!existsSync(full)) {
    fail(relPath, 'file is missing');
    return '';
  }
  return readFileSync(full, 'utf8');
}

function listDir(relDir, ext) {
  return readdirSync(join(ROOT, relDir))
    .filter(name => name.endsWith(ext))
    .map(name => `${relDir}/${name}`);
}

/* ---------- 1. Syntax check all JS sources ---------- */
const jsFiles = listDir('js', '.js');
const toolFiles = listDir('tools', '.mjs');
for (const file of [...jsFiles, ...toolFiles]) {
  const result = spawnSync(process.execPath, ['--check', join(ROOT, file)], { encoding: 'utf8' });
  if (result.status !== 0) {
    fail(file, 'syntax error: ' + (result.stderr || result.stdout || '').trim());
  }
}

/* ---------- 2. index.html script order & inline scripts ---------- */
const indexHtml = read('index.html');
const EXPECTED_SCRIPTS = [
  'js/config.js',
  'js/security-utils.js',
  'js/data-store.js',
  'js/member-service.js',
  'js/members.js',
  'js/app-logic.js',
  'js/app.js',
];
const scriptSrcs = [...indexHtml.matchAll(/<script\s+[^>]*src="([^"]+)"[^>]*>/gi)].map(m => m[1]);
if (JSON.stringify(scriptSrcs) !== JSON.stringify(EXPECTED_SCRIPTS)) {
  fail('index.html', `script order mismatch: expected ${EXPECTED_SCRIPTS.join(', ')}; got ${scriptSrcs.join(', ')}`);
}
for (const src of scriptSrcs) {
  if (!existsSync(join(ROOT, src))) fail('index.html', `referenced script does not exist: ${src}`);
}
if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(indexHtml)) {
  fail('index.html', 'inline <script> without src is not allowed under strict CSP');
}
if (/<script[^>]*>[\s\S]*?<\/script>/i.test(indexHtml.replace(/<script\s+[^>]*src="[^"]+"[^>]*>\s*<\/script>/gi, ''))) {
  fail('index.html', 'inline script body found');
}

/* ---------- 3. HTML CSP hygiene ---------- */
for (const file of ['index.html', '404.html']) {
  const html = read(file);
  if (html.includes("'unsafe-inline'")) fail(file, 'CSP must not allow unsafe-inline');
  if (/\son[a-z]+\s*=/i.test(html)) fail(file, 'inline on*= event handler found');
  if (/<style[\s>]/i.test(html)) fail(file, 'inline <style> tag found');
}

function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

/* ---------- 4. Storage boundary: only data-store may touch Web Storage ---------- */
for (const file of jsFiles) {
  if (file === 'js/data-store.js') continue;
  const stripped = stripComments(read(file));
  const lines = stripped.split(/\r?\n/);
  lines.forEach((line, idx) => {
    if (/\b(?:localStorage|sessionStorage)\b/.test(line)) {
      fail(file, `direct Web Storage access near line ${idx + 1}; use js/data-store.js`);
    }
  });
}

/* ---------- 5. Dangerous dynamic code APIs ---------- */
for (const file of [...jsFiles, ...toolFiles]) {
  if (file === 'tools/lint.mjs') continue;
  const stripped = stripComments(read(file));
  if (/\beval\s*\(/.test(stripped)) fail(file, 'eval() is not allowed');
  if (/\bnew\s+Function\s*\(/.test(stripped)) fail(file, 'new Function() is not allowed');
  if (/\bdocument\.write(?:ln)?\s*\(/.test(stripped)) fail(file, 'document.write() is not allowed');
}

/* ---------- 6. nginx example: limit_req_zone must be in http context ---------- */
const nginx = read('deploy/nginx.conf.example');
const nginxLines = nginx.split(/\r?\n/);
const zoneLines = nginxLines
  .map((line, idx) => ({ line, idx }))
  .filter(item => /^\s*limit_req_zone\b/.test(item.line));
if (!zoneLines.length) {
  fail('deploy/nginx.conf.example', 'limit_req_zone directive is missing');
}
for (const { line, idx } of zoneLines) {
  if (/^\s/.test(line)) fail('deploy/nginx.conf.example', `limit_req_zone indented inside a block at line ${idx + 1}`);
}
const serverIdx = nginxLines.findIndex(line => /^server\s*\{/.test(line));
const firstZoneIdx = zoneLines.length ? zoneLines[0].idx : -1;
if (serverIdx >= 0 && firstZoneIdx > serverIdx) {
  fail('deploy/nginx.conf.example', 'limit_req_zone must be declared before server {}');
}

/* ---------- 7. Dev server whitelist covers index assets ---------- */
const devServer = read('tools/dev-server.mjs');
const whitelist = new Set(
  [...devServer.matchAll(/\[\s*'(\/[^']+)'\s*,/g)].map(m => m[1])
);
for (const asset of ['/index.html', '/404.html', '/css/site.css', ...scriptSrcs.map(src => '/' + src)]) {
  if (!whitelist.has(asset)) {
    fail('tools/dev-server.mjs', `ALLOWED_FILES is missing ${asset}`);
  }
}

if (issues.length) {
  console.error(`Lint failed with ${issues.length} issue(s):`);
  for (const issue of issues) console.error(' - ' + issue);
  process.exit(1);
}
console.log(`Lint passed: ${jsFiles.length + toolFiles.length} sources checked.`);
