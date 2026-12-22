const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const dgram = require('node:dgram');

const DISCOVERY_PORT = 45678;
const BEACON_INTERVAL_MS = 2000;
const PEER_TIMEOUT_MS = 10000;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};

function getLocalAddresses() {
  const out = [];
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const info of nets[name] || []) {
      if (info && info.family === 'IPv4' && !info.internal) out.push(info.address);
    }
  }
  const unique = Array.from(new Set(out));
  const rank = (ip) => {
    if (ip.startsWith('192.168.')) return 0;
    if (ip.startsWith('10.')) return 1;
    if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) return 2;
    if (ip.startsWith('169.254.')) return 9;
    return 5;
  };
  return unique.sort((a, b) => rank(a) - rank(b));
}

function getBroadcastAddresses() {
  const targets = new Set(['255.255.255.255']);
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const info of nets[name] || []) {
      if (!info || info.family !== 'IPv4' || info.internal || !info.address) continue;
      if (info.netmask) {
        const ipParts = info.address.split('.').map(Number);
        const maskParts = info.netmask.split('.').map(Number);
        if (ipParts.length === 4 && maskParts.length === 4) {
          const bcast = ipParts.map((p, i) => (p | (~maskParts[i] & 255)) & 255).join('.');
          if (bcast && bcast !== '0.0.0.0') targets.add(bcast);
        }
      } else {
        const parts = info.address.split('.');
        if (parts.length === 4) targets.add(`${parts[0]}.${parts[1]}.${parts[2]}.255`);
      }
    }
  }
  return Array.from(targets);
}

function normalizePin(raw) {
  const d = String(raw || '').replace(/\D/g, '').slice(0, 6);
  return d.length === 6 ? `${d.slice(0, 3)}-${d.slice(3, 6)}` : '';
}

function sendJson(res, code, data) {
  const body = JSON.stringify(data);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(body);
}

function readBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (c) => {
      total += c.length;
      if (total > maxBytes) {
        reject(new Error('too_large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function wsFrame(text) {
  const payload = Buffer.from(text, 'utf8');
  const len = payload.length;
  let head;
  if (len < 126) {
    head = Buffer.from([0x81, len]);
  } else if (len < 65536) {
    head = Buffer.alloc(4);
    head[0] = 0x81;
    head[1] = 126;
    head.writeUInt16BE(len, 2);
  } else {
    head = Buffer.alloc(10);
    head[0] = 0x81;
    head[1] = 127;
    head.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([head, payload]);
}

function createAirCastServer({ wwwDir, preferredPort = 3000 }) {
  const rooms = new Map();
  const socketMeta = new WeakMap();
  const clients = new Set();
  const channels = new Map();
  const stoppedUntil = new Map();
  const discoveredPeers = new Map();

  const selfId = `pc-${crypto.randomBytes(6).toString('hex')}`;
  let selfName = os.hostname() || 'Windows PC';
  let selfDeviceType = 'computer';
  let selfPin = '';
  let activePort = preferredPort;
  let usbPeer = null;

  function updateDiscoveryInfo(info) {
    if (!info || typeof info !== 'object') return;
    if (info.name) selfName = String(info.name).trim().slice(0, 48) || selfName;
    if (info.deviceType) selfDeviceType = String(info.deviceType).trim().slice(0, 16) || 'computer';
    if (info.pin) selfPin = normalizePin(info.pin) || selfPin;
  }

  function getPeersList() {
    const now = Date.now();
    const out = [];
    for (const [id, peer] of discoveredPeers.entries()) {
      if (now - peer.lastSeen > PEER_TIMEOUT_MS) {
        discoveredPeers.delete(id);
        continue;
      }
      out.push({
        id: peer.id,
        name: peer.name,
        deviceType: peer.deviceType,
        ip: peer.ip,
        port: peer.port,
        pin: peer.pin,
        serverUrl: `http://${peer.ip}:${peer.port}`,
        source: 'udp',
      });
    }
    if (usbPeer && now - usbPeer.lastSeen < 6000) {
      const exists = out.some((p) => p.pin && p.pin === usbPeer.pin);
      if (!exists) {
        out.unshift({
          id: usbPeer.id,
          name: usbPeer.name,
          deviceType: usbPeer.deviceType,
          ip: '127.0.0.1',
          port: 3001,
          pin: usbPeer.pin,
          serverUrl: 'http://127.0.0.1:3001',
          source: 'udp',
        });
      }
    }
    return out;
  }

  function sendWs(sock, obj) {
    try {
      if (sock && !sock.destroyed && sock.writable) sock.write(wsFrame(JSON.stringify(obj)));
    } catch {}
  }

  function broadcastRooms() {
    const list = Array.from(rooms.values()).map((r) => ({
      pin: r.pin,
      name: r.name,
      busy: Boolean(r.sender && !r.sender.destroyed),
      deviceType: r.deviceType,
      createdAt: r.createdAt,
    }));
    for (const s of clients) sendWs(s, { type: 'rooms:list', rooms: list });
  }

  function getCh(pin) {
    let ch = channels.get(pin);
    if (!ch) {
      ch = {
        active: false,
        senderName: '',
        latestFrame: null,
        seq: 0,
        frameClients: new Set(),
        audioActive: false,
        sampleRate: 44100,
        channels: 1,
        audioClients: new Set(),
      };
      channels.set(pin, ch);
    }
    return ch;
  }

  function cleanupChannel(pin, reason) {
    const ch = channels.get(pin);
    if (!ch) return;
    ch.active = false;
    ch.audioActive = false;
    for (const r of ch.frameClients) {
      try { r.end(); } catch {}
    }
    for (const r of ch.audioClients) {
      try { r.end(); } catch {}
    }
    ch.frameClients.clear();
    ch.audioClients.clear();
    if (reason === 'receiver') stoppedUntil.set(pin, Date.now() + 2500);
    channels.delete(pin);
  }

  const server = http.createServer(async (req, res) => {
    const parsed = new URL(req.url || '/', 'http://127.0.0.1');
    const p = parsed.pathname;

    if (p.startsWith('/api/')) {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }
    }

    if (p === '/api/health') {
      sendJson(res, 200, { ok: true, activeRooms: rooms.size, port: activePort });
      return;
    }

    if (p === '/api/network-info') {
      const ips = getLocalAddresses();
      sendJson(res, 200, {
        port: activePort,
        ips,
        primaryOrigin: ips.length ? `http://${ips[0]}:${activePort}` : `http://127.0.0.1:${activePort}`,
        requestOrigin: `http://${req.headers.host || `127.0.0.1:${activePort}`}`,
        activeReceivers: rooms.size,
      });
      return;
    }

    if (p === '/api/rooms') {
      const list = Array.from(rooms.values()).map((r) => ({
        pin: r.pin,
        name: r.name,
        busy: Boolean(r.sender && !r.sender.destroyed),
        deviceType: r.deviceType,
        createdAt: r.createdAt,
      }));
      sendJson(res, 200, { rooms: list });
      return;
    }

    if (p === '/api/peers') {
      sendJson(res, 200, { peers: getPeersList() });
      return;
    }

    if (p === '/api/mirror/frame' && req.method === 'POST') {
      const pin = normalizePin(parsed.searchParams.get('pin'));
      if (!pin) {
        sendJson(res, 400, { error: 'Invalid PIN' });
        return;
      }
      const until = stoppedUntil.get(pin) || 0;
      if (Date.now() < until) {
        sendJson(res, 410, { ok: false, stopped: true });
        return;
      }
      try {
        const buf = await readBody(req, 4 * 1024 * 1024);
        if (!buf.length) {
          sendJson(res, 400, { error: 'Empty frame' });
          return;
        }
        const ch = getCh(pin);
        const wasActive = ch.active;
        ch.active = true;
        ch.senderName = (parsed.searchParams.get('name') || 'Device').slice(0, 48);
        ch.latestFrame = buf;
        ch.seq += 1;
        if (!wasActive) {
          const room = rooms.get(pin);
          sendWs(room && room.receiver, {
            type: 'mirror:started',
            pin,
            senderName: ch.senderName,
            streamUrl: `/api/mirror/stream?pin=${encodeURIComponent(pin)}`,
            audioUrl: `/api/mirror/audio-stream?pin=${encodeURIComponent(pin)}`,
            hasAudio: true,
            sampleRate: ch.sampleRate,
            channels: ch.channels,
          });
        }
        const head = Buffer.from(
          `--aircastframe\r\nContent-Type: image/jpeg\r\nContent-Length: ${buf.length}\r\n\r\n`,
          'utf8'
        );
        const tail = Buffer.from('\r\n', 'utf8');
        for (const r of ch.frameClients) {
          try {
            r.write(head);
            r.write(buf);
            r.write(tail);
          } catch {}
        }
        sendJson(res, 200, { ok: true });
      } catch {
        sendJson(res, 400, { error: 'Frame error' });
      }
      return;
    }

    if (p === '/api/mirror/audio' && req.method === 'POST') {
      const pin = normalizePin(parsed.searchParams.get('pin'));
      if (!pin) {
        sendJson(res, 400, { error: 'Invalid PIN' });
        return;
      }
      const until = stoppedUntil.get(pin) || 0;
      if (Date.now() < until) {
        sendJson(res, 410, { ok: false, stopped: true });
        return;
      }
      try {
        const buf = await readBody(req, 512 * 1024);
        if (!buf.length) {
          sendJson(res, 400, { error: 'Empty audio' });
          return;
        }
        const srRaw = Number(parsed.searchParams.get('sr') || 44100);
        const sr = [48000, 44100, 24000, 16000].includes(srRaw) ? srRaw : 44100;
        const channels = Number(parsed.searchParams.get('ch')) === 1 ? 1 : 2;
        const ch = getCh(pin);
        const wasAudio = ch.audioActive;
        ch.audioActive = true;
        ch.sampleRate = sr;
        ch.channels = channels;
        if (!wasAudio) {
          const room = rooms.get(pin);
          sendWs(room && room.receiver, {
            type: 'mirror:audio-started',
            pin,
            audioUrl: `/api/mirror/audio-stream?pin=${encodeURIComponent(pin)}&sr=${sr}&ch=${channels}`,
            sampleRate: sr,
            channels,
          });
        }
        for (const r of ch.audioClients) {
          try { r.write(buf); } catch {}
        }
        sendJson(res, 200, { ok: true });
      } catch {
        sendJson(res, 400, { error: 'Audio error' });
      }
      return;
    }

    if (p === '/api/mirror/stream') {
      const pin = normalizePin(parsed.searchParams.get('pin'));
      if (!pin) {
        sendJson(res, 400, { error: 'Invalid PIN' });
        return;
      }
      const ch = getCh(pin);
      res.writeHead(200, {
        'Content-Type': 'multipart/x-mixed-replace; boundary=aircastframe',
        'Cache-Control': 'no-cache, no-store',
        'Connection': 'keep-alive',
        'Access-Control-Allow-Origin': '*',
      });
      ch.frameClients.add(res);
      if (ch.latestFrame) {
        const b = ch.latestFrame;
        res.write(`--aircastframe\r\nContent-Type: image/jpeg\r\nContent-Length: ${b.length}\r\n\r\n`);
        res.write(b);
        res.write('\r\n');
      }
      req.on('close', () => {
        ch.frameClients.delete(res);
      });
      return;
    }

    if (p === '/api/mirror/audio-stream') {
      const pin = normalizePin(parsed.searchParams.get('pin'));
      if (!pin) {
        sendJson(res, 400, { error: 'Invalid PIN' });
        return;
      }
      const ch = getCh(pin);
      res.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Cache-Control': 'no-cache, no-store',
        'Connection': 'keep-alive',
        'Access-Control-Allow-Origin': '*',
        'X-Audio-Sample-Rate': String(ch.sampleRate),
        'X-Audio-Channels': String(ch.channels),
      });
      ch.audioClients.add(res);
      req.on('close', () => {
        ch.audioClients.delete(res);
      });
      return;
    }

    if (p === '/api/mirror/stop') {
      const pin = normalizePin(parsed.searchParams.get('pin'));
      const by = parsed.searchParams.get('by') || 'sender';
      if (pin) {
        cleanupChannel(pin, by);
        const room = rooms.get(pin);
        sendWs(room && room.receiver, { type: 'mirror:stopped', pin });
      }
      sendJson(res, 200, { ok: true });
      return;
    }

    // Static www/ files
    let rel = decodeURIComponent(p === '/' ? '/index.html' : p).replace(/^\/+/, '');
    if (rel.includes('..')) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    let filePath = path.join(wwwDir, rel);
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      if (path.extname(rel)) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      filePath = path.join(wwwDir, 'index.html');
    }
    try {
      const ext = path.extname(filePath).toLowerCase();
      const data = fs.readFileSync(filePath);
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=86400',
      });
      res.end(data);
    } catch {
      res.writeHead(404);
      res.end('Not found');
    }
  });

  // Minimal RFC 6455 WebSocket server on /ws
  server.on('upgrade', (req, sock) => {
    const parsed = new URL(req.url || '/', 'http://127.0.0.1');
    if (parsed.pathname !== '/ws') {
      sock.destroy();
      return;
    }
    const key = req.headers['sec-websocket-key'];
    if (!key) {
      sock.destroy();
      return;
    }
    const accept = crypto
      .createHash('sha1')
      .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0C5BBE85`)
      .digest('base64');
    sock.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
        'Upgrade: websocket\r\n' +
        'Connection: Upgrade\r\n' +
        `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
    );
    clients.add(sock);
    broadcastRooms();

    let acc = Buffer.alloc(0);
    sock.on('data', (chunk) => {
      acc = Buffer.concat([acc, chunk]);
      while (acc.length >= 2) {
        const opcode = acc[0] & 0x0f;
        const masked = (acc[1] & 0x80) !== 0;
        let len = acc[1] & 0x7f;
        let off = 2;
        if (len === 126) {
          if (acc.length < 4) return;
          len = acc.readUInt16BE(2);
          off = 4;
        } else if (len === 127) {
          if (acc.length < 10) return;
          len = Number(acc.readBigUInt64BE(2));
          off = 10;
        }
        const maskLen = masked ? 4 : 0;
        if (acc.length < off + maskLen + len) return;
        const mask = masked ? acc.subarray(off, off + 4) : null;
        const payload = Buffer.from(acc.subarray(off + maskLen, off + maskLen + len));
        acc = acc.subarray(off + maskLen + len);
        if (opcode === 8) {
          sock.end();
          return;
        }
        if (opcode === 9) {
          try { sock.write(Buffer.from([0x8a, 0x00])); } catch {}
          continue;
        }
        if (opcode !== 1) continue;
        if (mask) {
          for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
        }
        try {
          const msg = JSON.parse(payload.toString('utf8'));
          const t = msg.type;
          if (t === 'room:register') {
            const pin = normalizePin(msg.pin);
            if (!pin) continue;
            const prev = socketMeta.get(sock);
            if (prev && prev.role === 'receiver' && prev.pin !== pin) rooms.delete(prev.pin);
            const name = String(msg.name || selfName).trim().slice(0, 48) || selfName;
            const deviceType = String(msg.deviceType || 'computer').slice(0, 16);
            rooms.set(pin, {
              pin,
              name,
              receiver: sock,
              sender: null,
              createdAt: Date.now(),
              deviceType,
            });
            socketMeta.set(sock, { pin, role: 'receiver' });
            updateDiscoveryInfo({ name, deviceType, pin });
            sendWs(sock, { type: 'room:registered', pin, name });
            broadcastRooms();
          } else if (t === 'room:join') {
            const pin = normalizePin(msg.pin);
            const room = rooms.get(pin);
            if (!room) {
              sendWs(sock, { type: 'error', message: 'Receiver not found' });
              continue;
            }
            room.sender = sock;
            socketMeta.set(sock, { pin, role: 'sender' });
            sendWs(sock, { type: 'room:joined', pin, receiverName: room.name });
            sendWs(room.receiver, { type: 'peer:joined', role: 'sender', pin, senderName: msg.name || 'Device' });
            broadcastRooms();
          } else if (t === 'signal:offer' || t === 'signal:answer' || t === 'signal:ice') {
            const m = socketMeta.get(sock);
            if (!m) continue;
            const room = rooms.get(m.pin);
            if (!room) continue;
            const dst = m.role === 'sender' ? room.receiver : room.sender;
            sendWs(dst, {
              type: t,
              payload: msg.payload,
              pin: m.pin,
              from: m.role,
              senderName: msg.senderName,
            });
          } else if (t === 'session:stop') {
            const m = socketMeta.get(sock);
            if (!m) continue;
            const room = rooms.get(m.pin);
            if (!room) continue;
            if (m.role === 'sender') {
              sendWs(room.receiver, { type: 'peer:left', role: 'sender', pin: m.pin });
              room.sender = null;
            } else if (m.role === 'receiver') {
              sendWs(room.sender, { type: 'peer:left', role: 'receiver', pin: m.pin });
              rooms.delete(m.pin);
            }
            broadcastRooms();
          }
        } catch {}
      }
    });

    sock.on('close', () => {
      clients.delete(sock);
      const m = socketMeta.get(sock);
      if (!m) return;
      const room = rooms.get(m.pin);
      if (!room) return;
      if (m.role === 'receiver' && room.receiver === sock) {
        sendWs(room.sender, { type: 'peer:left', role: 'receiver', pin: m.pin });
        rooms.delete(m.pin);
      } else if (m.role === 'sender' && room.sender === sock) {
        sendWs(room.receiver, { type: 'peer:left', role: 'sender', pin: m.pin });
        room.sender = null;
      }
      broadcastRooms();
    });
    sock.on('error', () => {});
  });

  // UDP discovery listener + broadcaster (matches Android LocalLanServer.kt port 45678)
  let udpSocket = null;
  let beaconTimer = null;
  let usbTimer = null;

  function startUdpDiscovery() {
    try {
      udpSocket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      udpSocket.on('error', () => {});
      udpSocket.on('message', (msg, rinfo) => {
        try {
          const json = JSON.parse(msg.toString('utf8'));
          if (json.app !== 'aircast') return;
          const id = String(json.id || '').trim();
          if (!id || id === selfId) return;
          const ip = String(json.ip || '').trim() || rinfo.address || '';
          if (!ip || ip.startsWith('127.')) return;
          const portNum = Number(json.port || 3000);
          const port = portNum >= 1 && portNum <= 65535 ? portNum : 3000;
          const name = String(json.name || 'Android Device').trim().slice(0, 48) || 'Android Device';
          const deviceType = String(json.type || 'tv').trim().slice(0, 16) || 'tv';
          const pin = normalizePin(json.pin);
          discoveredPeers.set(id, {
            id,
            name,
            deviceType,
            ip,
            port,
            pin,
            lastSeen: Date.now(),
          });
        } catch {}
      });
      udpSocket.bind(DISCOVERY_PORT, '0.0.0.0', () => {
        try { udpSocket.setBroadcast(true); } catch {}
      });
    } catch {}

    beaconTimer = setInterval(() => {
      if (!udpSocket || !selfPin) return;
      const ips = getLocalAddresses();
      const ip = ips[0] || '';
      if (!ip) return;
      const payload = Buffer.from(
        JSON.stringify({
          app: 'aircast',
          id: selfId,
          name: selfName,
          type: selfDeviceType,
          ip,
          port: activePort,
          pin: selfPin,
        }),
        'utf8'
      );
      for (const target of getBroadcastAddresses()) {
        try {
          udpSocket.send(payload, 0, payload.length, DISCOVERY_PORT, target);
        } catch {}
      }
    }, BEACON_INTERVAL_MS);

    // Watch ADB-forwarded USB direct phone (127.0.0.1:3001)
    usbTimer = setInterval(() => {
      const req = http.get('http://127.0.0.1:3001/api/rooms', { timeout: 900 }, (resp) => {
        if (resp.statusCode !== 200) {
          resp.resume();
          return;
        }
        let raw = '';
        resp.on('data', (d) => { raw += d; });
        resp.on('end', () => {
          try {
            const data = JSON.parse(raw);
            const room = Array.isArray(data.rooms) ? data.rooms[0] : null;
            if (room && room.pin) {
              usbPeer = {
                id: `usb-${room.pin}`,
                name: `${room.name || 'Phone'} (USB)`,
                deviceType: room.deviceType || 'phone',
                pin: normalizePin(room.pin),
                lastSeen: Date.now(),
              };
            }
          } catch {}
        });
      });
      req.on('error', () => {});
      req.on('timeout', () => { req.destroy(); });
    }, 2500);
  }

  function start() {
    return new Promise((resolve) => {
      const tryListen = (port) => {
        server.once('error', () => {
          if (port !== 0) {
            tryListen(0);
          } else {
            resolve(0);
          }
        });
        server.listen(port, '0.0.0.0', () => {
          const addr = server.address();
          activePort = addr && typeof addr === 'object' ? addr.port : preferredPort;
          startUdpDiscovery();
          resolve(activePort);
        });
      };
      tryListen(preferredPort);
    });
  }

  function stop() {
    if (beaconTimer) clearInterval(beaconTimer);
    if (usbTimer) clearInterval(usbTimer);
    try { udpSocket && udpSocket.close(); } catch {}
    for (const pin of Array.from(channels.keys())) cleanupChannel(pin, 'sender');
    try { server.close(); } catch {}
  }

  return {
    start,
    stop,
    getPort: () => activePort,
    getPeers: getPeersList,
    updateDiscoveryInfo,
  };
}

module.exports = { createAirCastServer };
