const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT || 3000);
const STREAM_TOKEN = process.env.STREAM_TOKEN;
const PUBLIC_DIR = path.join(__dirname, 'public');

const WIDTH = 320;
const HEIGHT = 180;
const FRAMES = 6;                                   // frames per bundle
const BUNDLE_BYTES = WIDTH * HEIGHT * FRAMES;       // 1 byte per pixel (RGB332)
const BASE64_LENGTH = Math.ceil(BUNDLE_BYTES / 3) * 4;
const MAX_BODY_BYTES = 1_500_000;
const MAX_QUEUE = 10;                               // bundles kept for Roblox to catch up

if (!STREAM_TOKEN || STREAM_TOKEN.length < 16) {
  console.error('Set STREAM_TOKEN to a random secret of at least 16 characters.');
  process.exit(1);
}

const queue = [];
let seq = 0;
let updatedAt = 0;

function send(res, status, value) {
  const body = typeof value === 'string' ? value : JSON.stringify(value);
  res.writeHead(status, {
    'Content-Type': typeof value === 'string' ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  });
  res.end(body);
}
function authorized(url) {
  const supplied = url.searchParams.get('token') || '';
  return supplied.length === STREAM_TOKEN.length && supplied === STREAM_TOKEN;
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    });
    return res.end();
  }

  if (req.method === 'GET' && url.pathname === '/health') {
    return send(res, 200, {ok:true, hasFrame:seq > 0, seq, width:WIDTH, height:HEIGHT, frames:FRAMES, updatedAt});
  }

  if (req.method === 'GET' && url.pathname === '/frame') {
    if (!authorized(url)) return send(res, 401, {error:'Unauthorized'});
    let since = Number(url.searchParams.get('since') || 0);
    if (!Number.isFinite(since) || since > seq) since = 0; // relay restarted: start over
    const next = queue.find(bundle => bundle.seq > since); // oldest bundle the caller hasn't seen
    if (!next) {
      res.writeHead(204, {'Cache-Control':'no-store', 'Access-Control-Allow-Origin':'*'});
      return res.end();
    }
    return send(res, 200, next);
  }

  if (req.method === 'POST' && url.pathname === '/frame') {
    if (!authorized(url)) return send(res, 401, {error:'Unauthorized'});
    const chunks = [];
    let received = 0;
    let tooLarge = false;
    req.on('data', chunk => {
      received += chunk.length;
      if (received > MAX_BODY_BYTES) { tooLarge = true; chunks.length = 0; }
      else if (!tooLarge) chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) return send(res, 413, {error:'Frame request is too large.'});
      try {
        const packet = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        const {width, height, frames, data} = packet;
        if (width !== WIDTH || height !== HEIGHT || frames !== FRAMES || typeof data !== 'string' ||
            data.length !== BASE64_LENGTH || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) {
          return send(res, 400, {error:`Expected a bundle of ${FRAMES} ${WIDTH}x${HEIGHT} RGB332 frames encoded as Base64.`});
        }
        if (Buffer.from(data, 'base64').length !== BUNDLE_BYTES) {
          return send(res, 400, {error:'Incorrect byte count.'});
        }
        seq += 1;
        updatedAt = Date.now();
        queue.push({seq, width, height, frames, data, updatedAt});
        while (queue.length > MAX_QUEUE) queue.shift();
        return send(res, 200, {ok:true, seq});
      } catch (_error) {
        return send(res, 400, {error:'Invalid JSON.'});
      }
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
      res.writeHead(200, {'Content-Type':type, 'Cache-Control':'no-store'});
      res.end(contents);
    });
    return;
  }
  send(res, 404, {error:'Not found'});
});

server.listen(PORT, '0.0.0.0', () => console.log(`30 FPS live relay listening on port ${PORT}`));
