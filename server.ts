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

const server = http.createServer(app);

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
