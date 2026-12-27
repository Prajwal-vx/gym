import { readFile, stat } from 'node:fs/promises';
import { brotliCompress, gzip } from 'node:zlib';
import { promisify } from 'node:util';

const compressBrotli = promisify(brotliCompress);
const compressGzip = promisify(gzip);
const files = new Map();

export function createLatencyWindow(limit = 1000) {
  const samples = [];
  return {
    record(milliseconds) {
      samples.push(milliseconds);
      if (samples.length > limit) samples.shift();
      const sorted = [...samples].sort((a, b) => a - b);
      return sorted[Math.ceil(sorted.length * 0.95) - 1];
    },
  };
}

export function preferredEncoding(header = '') {
  const weights = new Map();
  for (const part of header.toLowerCase().split(',')) {
    const [name, ...parameters] = part.trim().split(';');
    const q = parameters.find(p => p.trim().startsWith('q='));
    const weight = q ? Number(q.trim().slice(2)) : 1;
    weights.set(name, Number.isFinite(weight) && weight >= 0 && weight <= 1 ? weight : 0);
  }
  const candidates = ['br', 'gzip'].map(name => ({ name, q: weights.get(name) ?? weights.get('*') ?? 0 }));
  candidates.sort((a, b) => b.q - a.q);
  const identity = weights.get('identity') ?? 0;
  return candidates[0].q > 0 && candidates[0].q >= identity ? candidates[0].name : 'identity';
}

export async function staticRepresentation(path, encoding) {
  const info = await stat(path);
  const version = `${info.mtimeMs}-${info.size}`;
  let entry = files.get(path);
  if (!entry || entry.version !== version) {
    entry = { version, variants: new Map([['identity', readFile(path)]]) };
    files.set(path, entry);
  }
  if (!entry.variants.has(encoding)) {
    const original = entry.variants.get('identity');
    const compress = encoding === 'br' ? compressBrotli : compressGzip;
    entry.variants.set(encoding, original.then(compress));
  }
  return { body: await entry.variants.get(encoding), etag: `"${version}-${encoding}"` };
}
