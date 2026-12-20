// Optional Node server: serves the app and proxies OpenStreetMap calls server-side.
// Used for local runs and for the desktop build; the public site can run without it.
//   node server.js            -> http://localhost:8080
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { searchBusinesses } from './osm.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8080);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
};

const cache = new Map(); // key -> { at, payload }
const CACHE_TTL = 10 * 60 * 1000;

function json(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

async function serveStatic(res, urlPath) {
  const clean = decodeURIComponent(urlPath.split('?')[0]);
  const rel = clean === '/' ? 'index.html' : clean.replace(/^\/+/, '');
  const file = path.join(ROOT, rel);
  if (!file.startsWith(ROOT)) { res.writeHead(403); res.end('forbidden'); return; }
  try {
    const info = await stat(file);
    if (!info.isFile()) throw new Error('not a file');
    const body = await readFile(file);
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': rel === 'index.html' ? 'no-cache' : 'public, max-age=300',
    });
    res.end(body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('غير موجود');
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  if (url.pathname === '/api/search') {
    const keyword = (url.searchParams.get('q') || '').trim();
    const area = (url.searchParams.get('a') || '').trim();
    const limit = Number(url.searchParams.get('limit') || 100);
    if (!keyword || !area) return json(res, 400, { error: 'اكتب النشاط والمكان' });

    const key = `${keyword}|${area}|${limit}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_TTL) return json(res, 200, { ...hit.payload, cached: true });

    try {
      const result = await searchBusinesses({ keyword, area, limit });
      const payload = {
        places: result.places,
        bbox: result.bbox,
        source: result.source,
        warnings: result.warnings,
      };
      cache.set(key, { at: Date.now(), payload });
      if (cache.size > 200) cache.delete(cache.keys().next().value);
      return json(res, 200, payload);
    } catch (err) {
      return json(res, 502, { error: err.message || 'تعذر إكمال البحث' });
    }
  }

  if (url.pathname === '/health') return json(res, 200, { ok: true });
  return serveStatic(res, url.pathname);
});

server.listen(PORT, () => {
  console.log(`باحث الأعمال يعمل على http://localhost:${PORT}`);
});
