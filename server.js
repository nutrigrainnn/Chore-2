// Minimal static file server for hosting (Railway or anywhere with Node).
// No dependencies. Serves only the app's public files: index.html, src/ and assets/.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIRS = ['src', 'assets'];

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};
const COMPRESS = new Set(['.html', '.js', '.css', '.json', '.svg', '.webmanifest', '.txt']);
const gzCache = new Map();

// Firebase talks to these. CW_DEV=1 also allows the local emulators.
const FIREBASE = 'https://firestore.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com';
const DEV = process.env.CW_DEV === '1' ? ' http://127.0.0.1:8085 http://127.0.0.1:9099 http://localhost:8085 http://localhost:9099 ws://localhost:8085' : '';

const SECURITY_HEADERS = {
  'Content-Security-Policy': `default-src 'self'; img-src 'self' data: blob:; style-src 'self'; script-src 'self'; font-src 'self'; connect-src 'self' ${FIREBASE}${DEV}; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), geolocation=(), microphone=(self)',
};

export function resolvePublicPath(urlPath) {
  let p;
  try { p = decodeURIComponent(urlPath.split('?')[0]); } catch { return null; }
  if (p === '/' || p === '/index.html') return join(ROOT, 'index.html');
  const rel = normalize(p).replace(/^[/\\]+/, '');
  if (rel.includes('\0') || rel.split(/[/\\]/).includes('..')) return null;
  const top = rel.split(/[/\\]/)[0];
  if (!PUBLIC_DIRS.includes(top)) return null;
  const full = join(ROOT, rel);
  if (!full.startsWith(ROOT + top + sep)) return null;
  return full;
}

const server = createServer(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  if (req.url === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'text/plain' }).end('ok');
    return;
  }
  const file = resolvePublicPath(req.url ?? '/');
  try {
    if (!file || !(await stat(file)).isFile()) throw new Error('not found');
    let body = await readFile(file);
    const ext = extname(file);
    const type = TYPES[ext] ?? 'application/octet-stream';
    const cache = ext === '.woff2' ? 'public, max-age=31536000, immutable' : 'no-cache';
    const headers = { 'Content-Type': type, 'Cache-Control': cache, Vary: 'Accept-Encoding', ...SECURITY_HEADERS };
    if (COMPRESS.has(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '')) {
      const key = `${file}:${body.length}`;
      if (!gzCache.has(key)) gzCache.set(key, gzipSync(body));
      body = gzCache.get(key);
      headers['Content-Encoding'] = 'gzip';
    }
    res.writeHead(200, headers);
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS }).end('Not found');
  }
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  server.listen(PORT, () => console.log(`Chore Warfare on http://localhost:${PORT}`));
}

export { server };
