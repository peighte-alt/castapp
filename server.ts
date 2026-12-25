import express from 'express';
import http from 'http';
import os from 'os';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  buildAndroidProjectZip,
  generateAndroidManifest,
  sanitizeConfig,
  type AndroidProjectConfig,
} from './server/androidProject.ts';
import { buildDesktopUsbLauncherZip } from './server/usbLauncher.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

interface RoomEntry {
  pin: string;
  name: string;
  receiver: WebSocket;
  sender: WebSocket | null;
  createdAt: number;
  deviceType: string;
}

const rooms = new Map<string, RoomEntry>();
const socketMeta = new WeakMap<WebSocket, { pin: string; role: 'receiver' | 'sender' }>();

function getLocalAddresses(): string[] {
  const result: string[] = [];
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    const entries = nets[name];
    if (!entries) continue;
    for (const info of entries) {
      if (info.family === 'IPv4' && !info.internal) {
        result.push(info.address);
      }
    }
  }
  const unique = Array.from(new Set(result));
  const rank = (ip: string) => {
    if (ip.startsWith('192.168.')) return 0;
    if (ip.startsWith('10.')) return 1;
    if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) return 2;
    if (ip.startsWith('169.254.')) return 9;
    return 5;
  };
  return unique.sort((a, b) => rank(a) - rank(b));
}

function normalizePin(raw: unknown): string {
  const digits = String(raw || '').replace(/\D/g, '').slice(0, 6);
  if (digits.length !== 6) return '';
  return `${digits.slice(0, 3)}-${digits.slice(3, 6)}`;
}

function sendJson(ws: WebSocket | null, payload: Record<string, unknown>): void {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastRoomList(): void {
  const list = Array.from(rooms.values()).map((r) => ({
    pin: r.pin,
    name: r.name,
    busy: Boolean(r.sender && r.sender.readyState === WebSocket.OPEN),
    deviceType: r.deviceType,
    createdAt: r.createdAt,
  }));
  const message = JSON.stringify({ type: 'rooms:list', rooms: list });
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  });
}

const app = express();
app.use(express.json({ limit: '256kb' }));
app.use('/api', (req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, activeRooms: rooms.size });
});

// Local network addresses for QR code and LAN pairing URL
app.get('/api/network-info', (req, res) => {
  const ips = getLocalAddresses();
  const hostHeader = req.headers.host || `localhost:${PORT}`;
  const proto = req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
  const primaryOrigin =
    ips.length > 0 && !hostHeader.includes('.run.app')
      ? `http://${ips[0]}:${PORT}`
      : `${proto}://${hostHeader}`;

  res.json({
    port: PORT,
    ips,
    primaryOrigin,
    requestOrigin: `${proto}://${hostHeader}`,
    activeReceivers: rooms.size,
  });
});

// Discover active TV receivers on the local LAN signaling server
app.get('/api/rooms', (_req, res) => {
  const list = Array.from(rooms.values()).map((r) => ({
    pin: r.pin,
    name: r.name,
    busy: Boolean(r.sender && r.sender.readyState === WebSocket.OPEN),
    deviceType: r.deviceType,
    createdAt: r.createdAt,
  }));
  res.json({ rooms: list });
});

// Preview generated AndroidManifest.xml with live customizer options
app.post('/api/android/manifest-preview', (req, res) => {
  const config = sanitizeConfig((req.body || {}) as Partial<AndroidProjectConfig>);
  res.json({
    config,
    manifest: generateAndroidManifest(config),
  });
});

// Download complete ready-to-build Android TV APK Project ZIP
app.post('/api/download/android-tv-project', async (req, res) => {
  try {
    const rawConfig = (req.body || {}) as Partial<AndroidProjectConfig>;
    const { buffer, filename } = await buildAndroidProjectZip(rawConfig, __dirname);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', String(buffer.length));
    res.send(buffer);
  } catch (err) {
    console.error('Failed to generate Android TV project ZIP:', err);
    res.status(500).json({ error: 'Unable to package Android TV project ZIP.' });
  }
});

// Download standalone single-file offline HTML receiver
app.get('/api/download/standalone-html', (_req, res) => {
  const filePath = path.join(
    __dirname,
    'public',
    'assets',
    'aistudio',
    'AirCast_TV_Offline_________________________bbfcecd9.html'
  );
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Standalone HTML receiver not found.' });
    return;
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="AirCast-TV-Offline-Receiver.html"');
  res.sendFile(filePath);
});

// Download Computer / Browser App Launcher + USB Plug-and-Play Scripts (.ZIP)
app.get('/api/download/desktop-usb-launcher', async (req, res) => {
  try {
    const rawOrigin = typeof req.query.origin === 'string' ? req.query.origin : undefined;
    const hostHeader = req.headers.host || `localhost:${PORT}`;
    const proto = req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
    const fallbackOrigin = `${proto}://${hostHeader}`;
    const { buffer, filename } = await buildDesktopUsbLauncherZip(
      rawOrigin || fallbackOrigin,
      __dirname
    );
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', String(buffer.length));
    res.send(buffer);
  } catch (err) {
    console.error('Failed to generate desktop USB launcher ZIP:', err);
    res.status(500).json({ error: 'Unable to package desktop USB launcher ZIP.' });
  }
});

// Live MJPEG video + PCM16 audio relay for native Android MediaProjection casting
interface MirrorChannel {
  active: boolean;
  senderName: string;
  latestFrame: Buffer | null;
  listeners: Set<express.Response>;
  audioActive: boolean;
  audioSampleRate: number;
  audioChannels: number;
  audioListeners: Set<express.Response>;
}

const mirrorChannels = new Map<string, MirrorChannel>();
const stoppedByReceiverUntil = new Map<string, number>();

function getOrCreateMirrorChannel(pin: string): MirrorChannel {
  let ch = mirrorChannels.get(pin);
  if (!ch) {
    ch = {
      active: false,
      senderName: 'Android Phone',
      latestFrame: null,
      listeners: new Set(),
      audioActive: false,
      audioSampleRate: 44100,
      audioChannels: 2,
      audioListeners: new Set(),
    };
    mirrorChannels.set(pin, ch);
  }
  return ch;
}

function writeMjpegFrame(res: express.Response, frame: Buffer): void {
  const head = Buffer.from(
    `--aircastframe\r\nContent-Type: image/jpeg\r\nContent-Length: ${frame.length}\r\n\r\n`,
    'utf8'
  );
  const tail = Buffer.from('\r\n', 'utf8');
  res.write(Buffer.concat([head, frame, tail]));
}

app.post(
  '/api/mirror/frame',
  express.raw({ type: 'image/jpeg', limit: '4mb' }),
  (req, res) => {
    const pin = normalizePin(req.query.pin);
    if (!pin) {
      res.status(400).json({ error: 'Invalid PIN' });
      return;
    }
    const frame = Buffer.isBuffer(req.body) ? req.body : null;
    if (!frame || frame.length === 0) {
      res.status(400).json({ error: 'Empty frame' });
      return;
    }

    const pausedUntil = stoppedByReceiverUntil.get(pin);
    if (pausedUntil && Date.now() < pausedUntil) {
      res.status(410).json({ ok: false, stopped: true });
      return;
    }
    stoppedByReceiverUntil.delete(pin);

    const rawSid = String(req.query.sid || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
    const channelKey = rawSid ? `${pin}:${rawSid}` : pin;
    const senderName = String(req.query.name || 'Android Phone').trim().slice(0, 48) || 'Android Phone';
    const channel = getOrCreateMirrorChannel(channelKey);
    const wasActive = channel.active;
    channel.active = true;
    channel.senderName = senderName;
    channel.latestFrame = frame;

    if (!wasActive) {
      const room = rooms.get(pin);
      const rawCtrl = String(req.query.ctrl || '').trim().slice(0, 160);
      const safeCtrl =
        rawCtrl.startsWith('http://') && !rawCtrl.includes(' ') ? rawCtrl : undefined;
      const sidParam = rawSid ? `&sid=${encodeURIComponent(rawSid)}` : '';
      sendJson(room?.receiver || null, {
        type: 'mirror:started',
        pin,
        senderId: rawSid || undefined,
        senderName,
        streamUrl: `/api/mirror/stream?pin=${encodeURIComponent(pin)}${sidParam}`,
        audioUrl: `/api/mirror/audio-stream?pin=${encodeURIComponent(pin)}${sidParam}`,
        controlUrl: safeCtrl,
        hasAudio: true,
        sampleRate: channel.audioSampleRate,
        channels: channel.audioChannels,
      });
    }

    req.socket?.setNoDelay?.(true);
    for (const clientRes of Array.from(channel.listeners)) {
      if (clientRes.destroyed || clientRes.writableEnded) {
        channel.listeners.delete(clientRes);
        continue;
      }
      if (clientRes.writableNeedDrain) continue;
      try {
        writeMjpegFrame(clientRes, frame);
      } catch {
        channel.listeners.delete(clientRes);
      }
    }
    res.json({ ok: true });
  }
);

app.post(
  '/api/mirror/audio',
  express.raw({ type: 'application/octet-stream', limit: '512kb' }),
  (req, res) => {
    const pin = normalizePin(req.query.pin);
    if (!pin) {
      res.status(400).json({ error: 'Invalid PIN' });
      return;
    }
    const chunk = Buffer.isBuffer(req.body) ? req.body : null;
    if (!chunk || chunk.length === 0) {
      res.status(400).json({ error: 'Empty audio chunk' });
      return;
    }

    const pausedUntil = stoppedByReceiverUntil.get(pin);
    if (pausedUntil && Date.now() < pausedUntil) {
      res.status(410).json({ ok: false, stopped: true });
      return;
    }

    const rawSid = String(req.query.sid || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
    const channelKey = rawSid ? `${pin}:${rawSid}` : pin;
    const sidParam = rawSid ? `&sid=${encodeURIComponent(rawSid)}` : '';
    const srRaw = Number(req.query.sr);
    const chRaw = Number(req.query.ch);
    const sampleRate = srRaw === 48000 || srRaw === 44100 || srRaw === 24000 || srRaw === 16000 ? srRaw : 44100;
    const channels = chRaw === 1 ? 1 : 2;
    const channel = getOrCreateMirrorChannel(channelKey);
    const wasAudioActive = channel.audioActive;
    channel.audioActive = true;
    channel.audioSampleRate = sampleRate;
    channel.audioChannels = channels;

    if (!wasAudioActive) {
      const room = rooms.get(pin);
      sendJson(room?.receiver || null, {
        type: 'mirror:audio-started',
        pin,
        senderId: rawSid || undefined,
        audioUrl: `/api/mirror/audio-stream?pin=${encodeURIComponent(pin)}${sidParam}&sr=${sampleRate}&ch=${channels}`,
        sampleRate,
        channels,
      });
    }

    req.socket?.setNoDelay?.(true);
    for (const clientRes of Array.from(channel.audioListeners)) {
      if (clientRes.destroyed || clientRes.writableEnded) {
        channel.audioListeners.delete(clientRes);
        continue;
      }
      try {
        clientRes.write(chunk);
      } catch {
        channel.audioListeners.delete(clientRes);
      }
    }
    res.json({ ok: true });
  }
);

app.get('/api/mirror/stream', (req, res) => {
  const pin = normalizePin(req.query.pin);
  if (!pin) {
    res.status(400).json({ error: 'Invalid PIN' });
    return;
  }
  const rawSid = String(req.query.sid || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
  const channel = getOrCreateMirrorChannel(rawSid ? `${pin}:${rawSid}` : pin);
  req.socket.setNoDelay(true);
  res.writeHead(200, {
    'Content-Type': 'multipart/x-mixed-replace; boundary=aircastframe',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    Pragma: 'no-cache',
    Connection: 'keep-alive',
    'Access-Control-Allow-Origin': '*',
  });
  res.flushHeaders?.();
  channel.listeners.add(res);
  if (channel.latestFrame) {
    try {
      writeMjpegFrame(res, channel.latestFrame);
    } catch {
      channel.listeners.delete(res);
      res.end();
      return;
    }
  }
  req.on('close', () => {
    channel.listeners.delete(res);
  });
});

app.get('/api/mirror/audio-stream', (req, res) => {
  const pin = normalizePin(req.query.pin);
  if (!pin) {
    res.status(400).json({ error: 'Invalid PIN' });
    return;
  }
  const rawSid = String(req.query.sid || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
  const channel = getOrCreateMirrorChannel(rawSid ? `${pin}:${rawSid}` : pin);
  req.socket.setNoDelay(true);
  res.writeHead(200, {
    'Content-Type': 'application/octet-stream',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    Pragma: 'no-cache',
    Connection: 'keep-alive',
    'X-Audio-Sample-Rate': String(channel.audioSampleRate),
    'X-Audio-Channels': String(channel.audioChannels),
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Expose-Headers': 'X-Audio-Sample-Rate, X-Audio-Channels',
  });
  res.flushHeaders?.();
  channel.audioListeners.add(res);
  req.on('close', () => {
    channel.audioListeners.delete(res);
  });
});

app.all('/api/mirror/volume', (req, res) => {
  const pin = normalizePin(req.query.pin);
  if (!pin) {
    res.status(400).json({ error: 'Invalid PIN' });
    return;
  }
  const volNum = Number(req.query.volume);
  const volume = Number.isFinite(volNum) ? Math.max(0, Math.min(100, Math.round(volNum))) : 100;
  const muted = req.query.muted === '1' || req.query.muted === 'true';
  const room = rooms.get(pin);
  sendJson(room?.receiver || null, { type: 'mirror:volume', pin, volume, muted });
  res.json({ ok: true, volume, muted });
});

app.post('/api/mirror/stop', (req, res) => {
  const pin = normalizePin(req.query.pin);
  if (pin) {
    const rawSid = String(req.query.sid || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
    if (req.query.by === 'receiver' && !rawSid) {
      stoppedByReceiverUntil.set(pin, Date.now() + 2500);
    } else if (!rawSid) {
      stoppedByReceiverUntil.delete(pin);
    }
    const keys = rawSid
      ? [`${pin}:${rawSid}`]
      : Array.from(mirrorChannels.keys()).filter((k) => k === pin || k.startsWith(`${pin}:`));
    for (const key of keys) {
      const channel = mirrorChannels.get(key);
      if (channel) {
        channel.active = false;
        channel.audioActive = false;
        channel.latestFrame = null;
        for (const clientRes of Array.from(channel.listeners)) {
          try {
            clientRes.end();
          } catch {
            // Ignore close error
          }
        }
        for (const audioRes of Array.from(channel.audioListeners)) {
          try {
            audioRes.end();
          } catch {
            // Ignore close error
          }
        }
        channel.listeners.clear();
        channel.audioListeners.clear();
        mirrorChannels.delete(key);
      }
    }
    const room = rooms.get(pin);
    sendJson(room?.receiver || null, {
      type: 'mirror:stopped',
      pin,
      senderId: rawSid || undefined,
    });
  }
  res.json({ ok: true });
});

const server = http.createServer(app);
server.keepAliveTimeout = 65000;
server.headersTimeout = 66000;

// WebSocket signaling server for real-time local LAN WebRTC pairing
const wss = new WebSocketServer({
  noServer: true,
  maxPayload: 512 * 1024,
});

server.on('upgrade', (req, socket, head) => {
  const pathname = (req.url || '').split('?')[0];
  if (pathname === '/ws') {
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  }
});

wss.on('connection', (ws: WebSocket) => {
  // Send active rooms immediately on connect
  sendJson(ws, {
    type: 'rooms:list',
    rooms: Array.from(rooms.values()).map((r) => ({
      pin: r.pin,
      name: r.name,
      busy: Boolean(r.sender && r.sender.readyState === WebSocket.OPEN),
      deviceType: r.deviceType,
      createdAt: r.createdAt,
    })),
  });

  ws.on('message', (rawData) => {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(String(rawData));
    } catch {
      sendJson(ws, { type: 'error', message: 'Invalid JSON payload' });
      return;
    }

    const type = String(msg.type || '');

    if (type === 'room:register') {
      const pin = normalizePin(msg.pin);
      if (!pin) {
        sendJson(ws, { type: 'error', message: 'Invalid 6-digit PIN' });
        return;
      }

      // Clean up previous room owned by this socket
      const prev = socketMeta.get(ws);
      if (prev && prev.role === 'receiver' && prev.pin !== pin) {
        const oldRoom = rooms.get(prev.pin);
        if (oldRoom && oldRoom.receiver === ws) {
          sendJson(oldRoom.sender, { type: 'peer:left', role: 'receiver', pin: prev.pin });
          rooms.delete(prev.pin);
        }
      }

      const name = String(msg.name || 'Android TV').trim().slice(0, 48) || 'Android TV';
      const deviceType = String(msg.deviceType || 'tv').slice(0, 16);
      rooms.set(pin, {
        pin,
        name,
        receiver: ws,
        sender: null,
        createdAt: Date.now(),
        deviceType,
      });
      socketMeta.set(ws, { pin, role: 'receiver' });
      sendJson(ws, { type: 'room:registered', pin, name });
      broadcastRoomList();
      return;
    }

    if (type === 'room:join') {
      const pin = normalizePin(msg.pin);
      const room = rooms.get(pin);
      if (!room || room.receiver.readyState !== WebSocket.OPEN) {
        sendJson(ws, { type: 'room:not-found', pin });
        return;
      }

      // Replace prior sender cleanly if reconnecting
      if (room.sender && room.sender !== ws && room.sender.readyState === WebSocket.OPEN) {
        sendJson(room.sender, { type: 'peer:left', role: 'replaced', pin });
      }

      room.sender = ws;
      socketMeta.set(ws, { pin, role: 'sender' });
      const senderName = String(msg.name || 'Sender Device').trim().slice(0, 48) || 'Sender Device';
      sendJson(ws, { type: 'room:joined', pin, receiverName: room.name });
      sendJson(room.receiver, { type: 'peer:joined', role: 'sender', name: senderName, pin });
      broadcastRoomList();
      return;
    }

    if (type === 'signal:offer' || type === 'signal:answer' || type === 'signal:ice') {
      const meta = socketMeta.get(ws);
      if (!meta) return;
      const room = rooms.get(meta.pin);
      if (!room) return;
      const target = meta.role === 'sender' ? room.receiver : room.sender;
      sendJson(target, {
        type,
        pin: meta.pin,
        payload: msg.payload,
        senderName: typeof msg.senderName === 'string' ? msg.senderName.slice(0, 48) : undefined,
      });
      return;
    }

    if (type === 'mirror:volume') {
      const meta = socketMeta.get(ws);
      if (!meta || meta.role !== 'sender') return;
      const room = rooms.get(meta.pin);
      if (!room?.receiver) return;
      const volNum = Number(msg.volume);
      const volume = Number.isFinite(volNum) ? Math.max(0, Math.min(100, Math.round(volNum))) : 100;
      const muted = Boolean(msg.muted);
      sendJson(room.receiver, { type: 'mirror:volume', pin: meta.pin, volume, muted });
      return;
    }

    if (type === 'room:leave') {
      const meta = socketMeta.get(ws);
      if (!meta) return;
      const room = rooms.get(meta.pin);
      if (room) {
        if (meta.role === 'sender' && room.sender === ws) {
          room.sender = null;
          sendJson(room.receiver, { type: 'peer:left', role: 'sender', pin: meta.pin });
        } else if (meta.role === 'receiver' && room.receiver === ws) {
          sendJson(room.sender, { type: 'peer:left', role: 'receiver', pin: meta.pin });
          rooms.delete(meta.pin);
        }
        broadcastRoomList();
      }
      return;
    }

    if (type === 'ping') {
      sendJson(ws, { type: 'pong', ts: Date.now() });
    }
  });

  ws.on('close', () => {
    const meta = socketMeta.get(ws);
    if (!meta) return;
    const room = rooms.get(meta.pin);
    if (!room) return;

    if (meta.role === 'receiver' && room.receiver === ws) {
      sendJson(room.sender, { type: 'peer:left', role: 'receiver', pin: meta.pin });
      rooms.delete(meta.pin);
      broadcastRoomList();
    } else if (meta.role === 'sender' && room.sender === ws) {
      room.sender = null;
      sendJson(room.receiver, { type: 'peer:left', role: 'sender', pin: meta.pin });
      broadcastRoomList();
    }
  });
});

async function startServer() {
  if (!IS_PROD) {
    // Self-destruct any previously installed VitePWA dev service worker in user browsers
    app.get('/dev-sw.js', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(`
        self.addEventListener('install', () => self.skipWaiting());
        self.addEventListener('activate', (event) => {
          event.waitUntil(
            caches.keys()
              .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
              .then(() => self.registration.unregister())
              .then(() => self.clients.matchAll({ type: 'window' }))
              .then((clients) => {
                clients.forEach((client) => client.navigate(client.url));
              })
          );
        });
      `);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: {
          server,
          path: '/__vite_hmr',
        },
        hmr: {
          server,
          path: '/__vite_hmr',
          overlay: false,
        },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`AirCast TV Offline server running at http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
