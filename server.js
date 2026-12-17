// The app's server (Railway or anywhere with Node). No dependencies.
// - Serves only the public files: index.html, sw.js, src/ and assets/.
// - Passes Google sign-in pages through from Firebase (/__/auth/), so sign-in
//   works in home-screen apps and browsers that block third-party storage.
// - Sends push notifications (/api/notify) when the app is closed.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { firebaseConfig } from './src/firebase-config.js';
import { createFirestoreReader } from './server/firestore-rest.js';
import { createNotifier, NotifyError } from './server/notify.js';
import { sendPush } from './server/webpush.js';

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

// Firebase talks to these. Google sign-in also loads Google's iframe helper
// (apis.google.com) and our own /__/auth/ pages. CW_DEV=1 allows the local emulators.
const FIREBASE = 'https://firestore.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com';
const DEV_ON = process.env.CW_DEV === '1';
const DEV = DEV_ON ? ' http://127.0.0.1:8085 http://127.0.0.1:9099 http://localhost:8085 http://localhost:9099 ws://localhost:8085' : '';
const DEV_FRAME = DEV_ON ? ' http://127.0.0.1:9099 http://localhost:9099' : '';

const SECURITY_HEADERS = {
  'Content-Security-Policy': `default-src 'self'; img-src 'self' data: blob:; style-src 'self'; script-src 'self' https://apis.google.com; frame-src 'self'${DEV_FRAME}; worker-src 'self'; font-src 'self'; connect-src 'self' ${FIREBASE}${DEV}; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), geolocation=(), microphone=(self)',
};

export function resolvePublicPath(urlPath) {
  let p;
  try { p = decodeURIComponent(urlPath.split('?')[0]); } catch { return null; }
  if (p === '/' || p === '/index.html') return join(ROOT, 'index.html');
  if (p === '/sw.js') return join(ROOT, 'sw.js');
  const rel = normalize(p).replace(/^[/\\]+/, '');
  if (rel.includes('\0') || rel.split(/[/\\]/).includes('..')) return null;
  const top = rel.split(/[/\\]/)[0];
  if (!PUBLIC_DIRS.includes(top)) return null;
  const full = join(ROOT, rel);
  if (!full.startsWith(ROOT + top + sep)) return null;
  return full;
}

/* ---------- Google sign-in pass-through ---------- */

const AUTH_ORIGIN = process.env.CW_AUTH_ORIGIN ?? (firebaseConfig ? `https://${firebaseConfig.projectId}.firebaseapp.com` : null);
const HOP = new Set(['connection', 'keep-alive', 'transfer-encoding', 'content-encoding', 'content-length', 'set-cookie', 'strict-transport-security', 'alt-svc']);

export function isAuthPath(url) {
  const path = (url ?? '').split('?')[0];
  if (path.split('/').includes('..')) return false;
  return /^\/__\/auth\/[A-Za-z0-9._/-]*$/.test(path) || path === '/__/firebase/init.json';
}

async function proxyAuth(req, res, fetchImpl = fetch) {
  if (!AUTH_ORIGIN) { res.writeHead(404).end(); return; }
  const upstream = await fetchImpl(AUTH_ORIGIN + req.url, {
    method: req.method, redirect: 'manual',
    headers: { accept: req.headers.accept ?? '*/*', 'accept-language': req.headers['accept-language'] ?? 'en', 'user-agent': req.headers['user-agent'] ?? 'chore-warfare' },
  });
  const headers = {};
  upstream.headers.forEach((v, k) => { if (!HOP.has(k)) headers[k] = v; });
  res.writeHead(upstream.status, headers);
  res.end(req.method === 'HEAD' ? undefined : Buffer.from(await upstream.arrayBuffer()));
}

/* ---------- push notifications ---------- */

const VAPID = process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY
  ? { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY, subject: process.env.VAPID_SUBJECT ?? 'https://web-production-4a6852f1.up.railway.app' }
  : null;
const reader = firebaseConfig || process.env.CW_FIRESTORE_REST
  ? createFirestoreReader({ projectId: firebaseConfig?.projectId, base: process.env.CW_FIRESTORE_REST ?? null })
  : null;
const pushSender = process.env.CW_PUSH_LOG
  ? async (sub, data) => { console.log('push', JSON.stringify({ endpoint: sub.endpoint, data })); return 201; } // local testing only
  : (sub, data) => sendPush(sub, data, VAPID);
const notify = reader && (VAPID || process.env.CW_PUSH_LOG) ? createNotifier({ reader, send: pushSender }) : null;

const json = (res, status, data) => res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...SECURITY_HEADERS }).end(JSON.stringify(data));

function readBody(req, limit = 2048) {
  return new Promise((resolve, reject) => {
    let size = 0; const parts = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(new NotifyError(413, 'too big')); req.destroy(); } else parts.push(c); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(parts).toString() || '{}')); } catch { reject(new NotifyError(400, 'bad json')); } });
    req.on('error', reject);
  });
}

async function api(req, res) {
  const path = req.url.split('?')[0];
  if (path === '/api/push/key' && req.method === 'GET') {
    if (!VAPID && !process.env.CW_PUSH_LOG) return json(res, 503, { error: 'push is not set up' });
    return json(res, 200, { key: VAPID?.publicKey ?? process.env.CW_PUSH_LOG_KEY });
  }
  if (path === '/api/notify' && req.method === 'POST') {
    if (!notify) return json(res, 503, { error: 'push is not set up' });
    try {
      const token = (req.headers.authorization ?? '').replace(/^Bearer /, '');
      const sent = await notify(token, await readBody(req));
      return json(res, 200, { sent });
    } catch (e) {
      if (e instanceof NotifyError) return json(res, e.status, { error: e.message });
      console.error('notify failed', e.message);
      return json(res, 502, { error: 'try again later' });
    }
  }
  return json(res, 404, { error: 'not found' });
}

const server = createServer(async (req, res) => {
  if (req.url?.startsWith('/api/')) return api(req, res);
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  if (req.url === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'text/plain' }).end('ok');
    return;
  }
  if (isAuthPath(req.url)) {
    try { await proxyAuth(req, res); } catch (e) { console.error('auth proxy', e.message); res.writeHead(502).end(); }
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
