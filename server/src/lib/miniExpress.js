import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

export class Router {
  constructor() {
    this.routes = [];
  }
  add(method, pattern, ...handlers) {
    const keys = [];
    const regexStr = pattern
      .replace(/\/:([^/]+)/g, (_m, k) => {
        keys.push(k);
        return '/([^/]+)';
      })
      .replace(/\//g, '\\/');
    this.routes.push({
      method,
      regex: new RegExp(`^${regexStr}$`),
      keys,
      handlers
    });
  }
  get(p, ...h) { this.add('GET', p, ...h); }
  post(p, ...h) { this.add('POST', p, ...h); }
  patch(p, ...h) { this.add('PATCH', p, ...h); }
  delete(p, ...h) { this.add('DELETE', p, ...h); }
}

export function createMiniApp() {
  const mounts = [];
  const rateMap = new Map();

  function use(prefixOrFn, routerOrFn) {
    if (typeof prefixOrFn === 'function') {
      mounts.push({ prefix: '', type: 'mw', fn: prefixOrFn });
    } else if (routerOrFn instanceof Router) {
      mounts.push({ prefix: prefixOrFn === '/' ? '' : prefixOrFn, type: 'router', router: routerOrFn });
    } else if (typeof routerOrFn === 'function') {
      mounts.push({ prefix: prefixOrFn, type: 'mw', fn: routerOrFn });
    }
  }

  function get(p, ...h) {
    const r = new Router();
    r.get(p, ...h);
    use('', r);
  }

  async function handleRequest(req, res) {
    // Security & CORS headers
    const reqOrigin = String(req.headers.origin || '').trim();
    const configuredOrigins = String(process.env.ALLOWED_ORIGINS || process.env.CLIENT_ORIGIN || '*')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const isLocalOrMobileOrigin =
      /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(reqOrigin) ||
      /^https?:\/\/learnimbe\.local$/i.test(reqOrigin) ||
      reqOrigin === 'capacitor://localhost' ||
      reqOrigin === 'ionic://localhost';
    const allowAll = configuredOrigins.length === 0 || configuredOrigins.includes('*');

    if (allowAll) {
      res.setHeader('Access-Control-Allow-Origin', '*');
    } else if (reqOrigin && (configuredOrigins.includes(reqOrigin) || isLocalOrMobileOrigin)) {
      res.setHeader('Access-Control-Allow-Origin', reqOrigin);
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    req.path = urlObj.pathname;
    req.query = Object.fromEntries(urlObj.searchParams.entries());
    req.params = {};

    // Basic rate limit on auth mutation endpoints
    if (['/api/auth/login', '/api/auth/signup', '/api/auth/forgot-password', '/api/auth/reset-password'].includes(req.path)) {
      const ip = req.socket.remoteAddress || 'local';
      const now = Date.now();
      const rec = rateMap.get(ip) || { count: 0, resetAt: now + 15 * 60_000 };
      if (now > rec.resetAt) {
        rec.count = 0;
        rec.resetAt = now + 15 * 60_000;
      }
      rec.count += 1;
      rateMap.set(ip, rec);
      if (rec.count > 120) {
        res.status(429).json({ error: 'Too many authentication requests. Please wait.' });
        return;
      }
    }

    res.status = (code) => {
      res.statusCode = code;
      return res;
    };
    res.json = (obj) => {
      const payload = Buffer.from(JSON.stringify(obj), 'utf8');
      if (!res.headersSent) {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        const ae = String(req.headers['accept-encoding'] || '');
        if (payload.length > 1024 && ae.includes('gzip')) {
          res.setHeader('Content-Encoding', 'gzip');
          res.setHeader('Vary', 'Accept-Encoding');
          res.end(zlib.gzipSync(payload, { level: 4 }));
          return;
        }
      }
      res.end(payload);
    };
    res.sendFile = (filePath) => {
      const ext = path.extname(filePath).toLowerCase();
      const mime = {
        '.html': 'text/html; charset=utf-8',
        '.js': 'application/javascript; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.svg': 'image/svg+xml',
        '.webp': 'image/webp',
        '.mp4': 'video/mp4',
        '.webm': 'video/webm',
        '.json': 'application/json'
      }[ext] || 'application/octet-stream';
      const stat = fs.statSync(filePath);
      res.setHeader('Content-Type', mime);
      res.setHeader('Accept-Ranges', 'bytes');
      if (['.png', '.jpg', '.jpeg', '.svg', '.webp', '.mp4', '.webm'].includes(ext)) {
        res.setHeader('Cache-Control', 'public, max-age=86400');
      } else {
        res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      }
      const rangeHeader = String(req.headers.range || '').trim();
      if (rangeHeader && rangeHeader.startsWith('bytes=')) {
        const [startStr, endStr] = rangeHeader.slice(6).split('-');
        const start = Number.parseInt(startStr, 10) || 0;
        const end = endStr ? Math.min(Number.parseInt(endStr, 10), stat.size - 1) : stat.size - 1;
        if (start >= 0 && start <= end && end < stat.size) {
          res.statusCode = 206;
          res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
          res.setHeader('Content-Length', String(end - start + 1));
          fs.createReadStream(filePath, { start, end }).pipe(res);
          return;
        }
      }
      res.setHeader('Content-Length', String(stat.size));
      fs.createReadStream(filePath).pipe(res);
    };

    // Parse JSON body for POST/PATCH/PUT
    if (['POST', 'PATCH', 'PUT'].includes(req.method || '')) {
      try {
        req.body = await readJsonBody(req, 1024 * 1024);
      } catch {
        res.status(400).json({ error: 'Invalid JSON request body' });
        return;
      }
    } else {
      req.body = {};
    }

    // Match route
    for (const m of mounts) {
      if (m.type === 'mw') {
        if (!m.prefix || req.path.startsWith(m.prefix)) {
          let cont = false;
          await m.fn(req, res, () => { cont = true; });
          if (!cont || res.writableEnded) return;
        }
      } else if (m.type === 'router') {
        if (m.prefix && !req.path.startsWith(m.prefix)) continue;
        const subPath = m.prefix ? (req.path.slice(m.prefix.length) || '/') : req.path;
        for (const r of m.router.routes) {
          if (r.method !== req.method) continue;
          const match = subPath.match(r.regex);
          if (!match) continue;
          r.keys.forEach((k, idx) => {
            req.params[k] = decodeURIComponent(match[idx + 1]);
          });
          for (const h of r.handlers) {
            let nextCalled = false;
            await h(req, res, () => { nextCalled = true; });
            if (res.writableEnded || !nextCalled) return;
          }
          return;
        }
      }
    }

    if (!res.writableEnded) {
      res.status(404).json({ error: 'Not found' });
    }
  }

  return { use, get, handleRequest };
}

function readJsonBody(req, limitBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limitBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch (e) { reject(e); }
    });
    req.on('error', reject);
  });
}

// Lightweight RFC 6455 WebSocket upgrade & text frame broadcaster
export function attachWebSocketServer(server, verifyTokenFn, authorizeRoomFn) {
  const roomClients = new Map();

  server.on('upgrade', (req, socket) => {
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      if (url.pathname !== '/ws') {
        socket.destroy();
        return;
      }
      const roomId = url.searchParams.get('roomId');
      const token = url.searchParams.get('token');
      if (!roomId || !token) {
        socket.destroy();
        return;
      }
      const payload = verifyTokenFn(token);
      if (authorizeRoomFn && !authorizeRoomFn(payload.sub, roomId)) {
        socket.destroy();
        return;
      }

      const key = req.headers['sec-websocket-key'];
      if (!key) {
        socket.destroy();
        return;
      }
      const accept = crypto
        .createHash('sha1')
        .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
        .digest('base64');

      socket.write(
        'HTTP/1.1 101 Switching Protocols\r\n' +
        'Upgrade: websocket\r\n' +
        'Connection: Upgrade\r\n' +
        `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
      );

      if (!roomClients.has(roomId)) roomClients.set(roomId, new Set());
      roomClients.get(roomId).add(socket);

      socket.on('data', (chunk) => {
        if (!chunk || chunk.length < 2) return;
        const opcode = chunk[0] & 0x0f;
        if (opcode === 0x08) {
          // RFC 6455 Close frame: echo close handshake and end socket cleanly
          try { socket.end(Buffer.from([0x88, 0x00])); } catch {}
          roomClients.get(roomId)?.delete(socket);
        } else if (opcode === 0x09) {
          // RFC 6455 Ping frame: reply with Pong
          try { socket.write(Buffer.from([0x8a, 0x00])); } catch {}
        }
      });
      socket.on('close', () => roomClients.get(roomId)?.delete(socket));
      socket.on('error', () => roomClients.get(roomId)?.delete(socket));
    } catch {
      socket.destroy();
    }
  });

  return function broadcast(roomId, payload) {
    const clients = roomClients.get(roomId);
    if (!clients) return;
    const jsonBuf = Buffer.from(JSON.stringify(payload), 'utf8');
    const len = jsonBuf.length;
    let header;
    if (len < 126) {
      header = Buffer.from([0x81, len]);
    } else if (len < 65536) {
      header = Buffer.alloc(4);
      header[0] = 0x81;
      header[1] = 126;
      header.writeUInt16BE(len, 2);
    } else {
      header = Buffer.alloc(10);
      header[0] = 0x81;
      header[1] = 127;
      header.writeBigUInt64BE(BigInt(len), 2);
    }
    const frame = Buffer.concat([header, jsonBuf]);
    for (const sock of clients) {
      if (!sock.destroyed) {
        try { sock.write(frame); } catch {}
      }
    }
  };
}
