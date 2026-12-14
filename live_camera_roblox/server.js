const http = require('http');
const fs = require('fs');
const path = require('path');
const PORT = Number(process.env.PORT || 3000);
const STREAM_TOKEN = process.env.STREAM_TOKEN;
const PUBLIC_DIR = path.join(__dirname, 'public');

if (!STREAM_TOKEN || STREAM_TOKEN.length < 16) {
  console.error('Set STREAM_TOKEN to a random secret of at least 16 characters.');
  process.exit(1);
}

let latest = { seq: 0, width: 64, height: 36, data: '', updatedAt: 0 };
function send(res, status, value) {
  const body = typeof value === 'string' ? value : JSON.stringify(value);
  res.writeHead(status, { 'Content-Type': typeof value === 'string' ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}
function authorized(url) {
  const supplied = url.searchParams.get('token') || '';
  return supplied.length === STREAM_TOKEN.length && supplied === STREAM_TOKEN;
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (req.method === 'GET' && url.pathname === '/health') return send(res, 200, { ok: true, hasFrame: latest.seq > 0, seq: latest.seq });
  if (req.method === 'GET' && url.pathname === '/frame') {
    if (!authorized(url)) return send(res, 401, { error: 'Unauthorized' });
    return send(res, 200, latest);
  }
  if (req.method === 'POST' && url.pathname === '/frame') {
    if (!authorized(url)) return send(res, 401, { error: 'Unauthorized' });
    let body = '';
    let tooLarge = false;
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 40000) { tooLarge = true; req.destroy(); }
    });
    req.on('end', () => {
      if (tooLarge) return;
      try {
        const packet = JSON.parse(body);
        const { width, height, data } = packet;
        if (width !== 64 || height !== 36 || typeof data !== 'string' || data.length > 20000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) {
          return send(res, 400, { error: 'Expected a 64x36 RGB frame encoded as Base64.' });
        }
        const bytes = Buffer.from(data, 'base64');
        if (bytes.length !== width * height * 3) return send(res, 400, { error: 'Incorrect RGB byte count.' });
        latest = { seq: latest.seq + 1, width, height, data, updatedAt: Date.now() };
        return send(res, 200, { ok: true, seq: latest.seq });
      } catch (_error) { return send(res, 400, { error: 'Invalid JSON.' }); }
    });
    return;
  }
  if (req.method === 'GET') {
    const requested = url.pathname === '/' ? 'index.html' : url.pathname.replace(/^\/+/, '');
    const file = path.resolve(PUBLIC_DIR, requested);
    if (!file.startsWith(PUBLIC_DIR + path.sep)) return send(res, 403, 'Forbidden');
    fs.readFile(file, (error, contents) => {
      if (error) return send(res, 404, 'Not found');
      const type = file.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
      res.end(contents);
    });
    return;
  }
  send(res, 404, { error: 'Not found' });
});
server.listen(PORT, '0.0.0.0', () => console.log(`Live camera relay listening on port ${PORT}`));
