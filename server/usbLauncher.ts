import JSZip from 'jszip';
import fs from 'fs';
import path from 'path';

function sanitizeOptionalOrigin(rawOrigin?: string): string {
  if (!rawOrigin || typeof rawOrigin !== 'string') return '';
  const trimmed = rawOrigin.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    // Never bake temporary AI Studio preview URLs that return 404 for end users
    if (parsed.hostname.includes('.run.app')) return '';
    if (/[^a-zA-Z0-9.:\/\-]/.test(parsed.origin)) return '';
    return parsed.origin;
  } catch {
    return '';
  }
}

function buildStandalonePcHtml(customOrigin: string): string {
  const originLiteral = JSON.stringify(customOrigin);
  return `<!doctype html>
<html lang="km">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>AirCast TV Offline — PC</title>
  <style>
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      background: #0B0D12;
      color: #F1F5F9;
      font-family: "Kantumruy Pro", "Segoe UI", system-ui, -apple-system, sans-serif;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .card {
      width: min(92vw, 460px);
      background: #1C1E24;
      border: 1px solid rgba(255,255,255,0.1);
      border-radius: 26px;
      padding: 26px;
      box-shadow: 0 24px 60px rgba(0,0,0,0.65);
    }
    .head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 14px;
    }
    h1 {
      margin: 0;
      font-size: 21px;
      font-weight: 600;
      color: #FFFFFF;
    }
    .spin {
      width: 18px;
      height: 18px;
      border: 2px solid rgba(255,255,255,0.2);
      border-top-color: #38BDF8;
      border-radius: 50%;
      animation: rot 0.9s linear infinite;
    }
    @keyframes rot { to { transform: rotate(360deg); } }
    .status {
      display: flex;
      align-items: center;
      padding: 10px 14px;
      border-radius: 14px;
      background: #14171F;
      border: 1px solid rgba(255,255,255,0.08);
      font-size: 13px;
      color: #CBD5E1;
      margin-bottom: 16px;
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #38BDF8;
      margin-right: 10px;
      flex-shrink: 0;
    }
    .dot.ok { background: #34D399; }
    label {
      display: block;
      font-size: 12px;
      color: #94A3B8;
      margin-bottom: 6px;
    }
    .row {
      display: flex;
      gap: 8px;
      margin-bottom: 14px;
    }
    input {
      flex: 1;
      min-width: 0;
      padding: 11px 14px;
      border-radius: 12px;
      border: 1px solid rgba(255,255,255,0.14);
      background: #111318;
      color: #FFFFFF;
      font-size: 14px;
      outline: none;
    }
    input:focus { border-color: #38BDF8; }
    button {
      padding: 11px 16px;
      border-radius: 12px;
      border: 0;
      background: #38BDF8;
      color: #0B0D12;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
    }
    button.sec {
      width: 100%;
      background: #2A2E38;
      color: #E2E8F0;
      margin-top: 8px;
    }
    button:hover { opacity: 0.92; }
    .tips {
      background: #14171F;
      border: 1px solid rgba(255,255,255,0.06);
      border-radius: 14px;
      padding: 12px 14px;
      font-size: 12.5px;
      line-height: 1.6;
      color: #94A3B8;
    }
    .tips strong { color: #F1F5F9; }
    .msg {
      min-height: 18px;
      font-size: 12.5px;
      color: #FDA4AF;
      margin-bottom: 10px;
    }
    .msg.ok { color: #6EE7B7; }
  </style>
</head>
<body>
  <div class="card">
    <div class="head">
      <h1>AirCast TV Offline (PC)</h1>
      <div class="spin" id="spinner"></div>
    </div>

    <div class="status">
      <span class="dot" id="dot"></span>
      <span id="statusText">កំពុងស្វែងរកទូរសព្ទ / Tablet តាម USB ឬ Local...</span>
    </div>

    <label for="addr">អាសយដ្ឋាន IP ទូរសព្ទ ឬ Tablet (USB Tethering / Wi-Fi)</label>
    <div class="row">
      <input id="addr" type="text" placeholder="192.168.42.129:3000" />
      <button id="goBtn" type="button">ភ្ជាប់</button>
    </div>
    <div class="msg" id="msg"></div>

    <div class="tips">
      <div><strong>វិធី ១ (USB ផ្ទាល់ — មិនបាច់ Wi-Fi):</strong> ដោតខ្សែ USB → បើក <strong>USB Tethering</strong> លើទូរសព្ទ/Tablet → មើល IP ក្នុងប៊ូតុង <strong>PC USB</strong> លើទូរសព្ទ រួចវាយបញ្ចូលខាងលើ។</div>
      <div style="margin-top:6px;"><strong>វិធី ២ (Auto USB / ADB):</strong> ដាក់ <code>adb.exe</code> នៅជិត <code>AirCast-USB-Windows.bat</code> ដើម្បីដោតខ្សែភ្លាមបើកភ្លាម។</div>
      <div style="margin-top:6px;"><strong>វិធី ៣ (Local Server):</strong> ប្រសិនបើមាន Node.js លើកុំព្យូទ័រ កម្មវិធីនឹងបើក <code>http://127.0.0.1:3000</code> ស្វ័យប្រវត្តិ។</div>
    </div>

    <button class="sec" id="castPcBtn" type="button" style="background:rgba(56,189,248,0.18);color:#7DD3FC;border:1px solid rgba(56,189,248,0.45);">បញ្ចាំងអេក្រង់កុំព្យូទ័រ → ទូរសព្ទ / TV</button>
    <button class="sec" id="stopPcBtn" type="button" style="display:none;background:rgba(244,63,94,0.22);color:#FDA4AF;border:1px solid rgba(244,63,94,0.45);">បញ្ឈប់ការបញ្ចាំង</button>
    <button class="sec" id="usbBtn" type="button">សាកភ្ជាប់ USB ផ្ទាល់ (127.0.0.1:3001)</button>
    <button class="sec" id="localBtn" type="button">បើក PC Local Server (127.0.0.1:3000)</button>
  </div>

  <script>
    const CUSTOM_ORIGIN = ${originLiteral};
    const addrInput = document.getElementById('addr');
    const msgEl = document.getElementById('msg');
    const statusText = document.getElementById('statusText');
    const dot = document.getElementById('dot');
    const castPcBtn = document.getElementById('castPcBtn');
    const stopPcBtn = document.getElementById('stopPcBtn');

    try {
      const last = localStorage.getItem('aircast_last_addr');
      if (last) addrInput.value = last;
    } catch {}

    function normalizeUrl(raw) {
      let val = String(raw || '').trim();
      if (!val) return '';
      if (!/^https?:\\/\\//i.test(val)) {
        if (!/:\\d+/.test(val)) val = val.replace(/\\/+$/, '') + ':3000';
        val = 'http://' + val;
      }
      return val.replace(/\\/+$/, '');
    }

    async function probe(baseUrl, timeoutMs) {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), timeoutMs || 1000);
      try {
        const res = await fetch(baseUrl + '/api/health', { signal: ctrl.signal, cache: 'no-store' });
        clearTimeout(t);
        return res.ok;
      } catch {
        clearTimeout(t);
        return false;
      }
    }

    async function connectTo(rawUrl, suffix) {
      const url = normalizeUrl(rawUrl);
      if (!url) return;
      msgEl.className = 'msg';
      msgEl.textContent = 'កំពុងភ្ជាប់ទៅ ' + url + '...';
      const ok = await probe(url, 1800);
      if (ok) {
        try { localStorage.setItem('aircast_last_addr', url); } catch {}
        dot.className = 'dot ok';
        msgEl.className = 'msg ok';
        msgEl.textContent = 'ភ្ជាប់ជោគជ័យ! កំពុងបើក...';
        window.location.href = url + (suffix || '/');
      } else {
        msgEl.className = 'msg';
        msgEl.textContent = 'មិនទាន់រកឃើញកម្មវិធីលើ ' + url + ' — សូមបើក AirCast លើទូរសព្ទ/Tablet ជាមុន។';
      }
    }

    // ---- Direct PC Screen + Audio -> Phone / Tablet / TV Casting ----
    let isCastingPc = false;
    let castStream = null;
    let castVideo = null;
    let castAudioCtx = null;
    let castProcessor = null;
    let castTargetBase = '';
    let castPin = '';

    function stopPcCast(notifyServer) {
      const wasActive = isCastingPc;
      isCastingPc = false;
      if (castProcessor) { try { castProcessor.disconnect(); } catch {} castProcessor = null; }
      if (castAudioCtx) { try { castAudioCtx.close(); } catch {} castAudioCtx = null; }
      if (castStream) { castStream.getTracks().forEach((tr) => tr.stop()); castStream = null; }
      if (castVideo) { castVideo.srcObject = null; castVideo = null; }
      castPcBtn.style.display = '';
      stopPcBtn.style.display = 'none';
      if (notifyServer && castTargetBase && castPin) {
        fetch(castTargetBase + '/api/mirror/stop?pin=' + encodeURIComponent(castPin) + '&by=sender', { method: 'POST' }).catch(() => {});
      }
      if (wasActive) {
        dot.className = 'dot';
        statusText.textContent = 'បានបញ្ឈប់ការបញ្ចាំងអេក្រង់កុំព្យូទ័រ';
      }
    }

    async function findTargetPhone() {
      const candidates = [];
      const typed = normalizeUrl(addrInput.value);
      if (typed) candidates.push(typed);
      candidates.push('http://127.0.0.1:3001');
      if (CUSTOM_ORIGIN) candidates.push(CUSTOM_ORIGIN);
      for (const base of candidates) {
        try {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 1400);
          const res = await fetch(base + '/api/rooms', { signal: ctrl.signal, cache: 'no-store' });
          clearTimeout(timer);
          if (!res.ok) continue;
          const data = await res.json();
          const room = data && Array.isArray(data.rooms) ? data.rooms[0] : null;
          if (room && room.pin) {
            return { base, pin: room.pin, name: room.name || 'Phone' };
          }
        } catch {}
      }
      return null;
    }

    async function startPcCast() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
        msgEl.className = 'msg';
        msgEl.textContent = 'Browser មិនអនុញ្ញាតចាប់អេក្រង់ពី file:// — សូមបើកតាម http://127.0.0.1:3000 ឬ USB (127.0.0.1:3001)។';
        return;
      }
      msgEl.className = 'msg';
      msgEl.textContent = 'កំពុងស្វែងរកទូរសព្ទ/Tablet...';
      const target = await findTargetPhone();
      if (!target) {
        msgEl.className = 'msg';
        msgEl.textContent = 'សូមវាយ IP ទូរសព្ទ (ឧ. 192.168.42.129:3000) ហើយប្រាកដថាបានបើក AirCast លើទូរសព្ទ។';
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getDisplayMedia({
          video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 } },
          audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        });
        castStream = stream;
        castTargetBase = target.base;
        castPin = target.pin;
        isCastingPc = true;
        scanning = false;

        try { localStorage.setItem('aircast_last_addr', target.base); } catch {}
        addrInput.value = target.base;
        dot.className = 'dot ok';
        statusText.textContent = 'កំពុងបញ្ចាំងអេក្រង់ PC ទៅ ' + target.name;
        msgEl.className = 'msg ok';
        msgEl.textContent = 'កំពុងបញ្ជូនរូបភាព HD + សំឡេង...';
        castPcBtn.style.display = 'none';
        stopPcBtn.style.display = '';

        const vTrack = stream.getVideoTracks()[0];
        if (vTrack) vTrack.onended = () => stopPcCast(true);

        const video = document.createElement('video');
        video.srcObject = stream;
        video.muted = true;
        video.playsInline = true;
        castVideo = video;
        await video.play();

        // Optional PC system/tab audio -> PCM16 stream
        const audioTracks = stream.getAudioTracks();
        if (audioTracks.length > 0) {
          try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            const ctx = new AudioCtx();
            castAudioCtx = ctx;
            const src = ctx.createMediaStreamSource(new MediaStream(audioTracks));
            const proc = ctx.createScriptProcessor(4096, 1, 1);
            castProcessor = proc;
            const sr = ctx.sampleRate || 44100;
            const audioUrl = target.base + '/api/mirror/audio?pin=' + encodeURIComponent(target.pin) + '&sr=' + sr + '&ch=1';
            let audioBusy = false;
            proc.onaudioprocess = (ev) => {
              if (!isCastingPc || audioBusy) return;
              const f32 = ev.inputBuffer.getChannelData(0);
              const pcm = new Int16Array(f32.length);
              for (let i = 0; i < f32.length; i++) {
                const s = Math.max(-1, Math.min(1, f32[i]));
                pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
              }
              audioBusy = true;
              fetch(audioUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/octet-stream' },
                body: pcm.buffer,
              })
                .then((r) => { if (r.status === 410) stopPcCast(false); })
                .catch(() => {})
                .finally(() => { audioBusy = false; });
            };
            src.connect(proc);
            proc.connect(ctx.destination);
          } catch {}
        }

        // HD JPEG frame loop with backpressure control
        const canvas = document.createElement('canvas');
        const ctx2d = canvas.getContext('2d');
        const frameUrl = target.base + '/api/mirror/frame?pin=' + encodeURIComponent(target.pin) + '&name=Computer';
        let failures = 0;

        async function sendNextFrame() {
          if (!isCastingPc || !video.videoWidth || !video.videoHeight) {
            if (isCastingPc) setTimeout(sendNextFrame, 60);
            return;
          }
          const maxEdge = 1280;
          const scale = Math.min(1, maxEdge / Math.max(video.videoWidth, video.videoHeight));
          const w = Math.max(2, Math.round(video.videoWidth * scale));
          const h = Math.max(2, Math.round(video.videoHeight * scale));
          if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
          }
          ctx2d.drawImage(video, 0, 0, w, h);
          canvas.toBlob(async (blob) => {
            if (!isCastingPc) return;
            if (!blob) { setTimeout(sendNextFrame, 40); return; }
            try {
              const res = await fetch(frameUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'image/jpeg' },
                body: blob,
              });
              if (res.status === 410) {
                stopPcCast(false);
                return;
              }
              failures = res.ok ? 0 : failures + 1;
            } catch {
              failures++;
            }
            if (failures >= 15) {
              stopPcCast(false);
              return;
            }
            setTimeout(sendNextFrame, 30);
          }, 'image/jpeg', 0.78);
        }
        sendNextFrame();
      } catch {
        stopPcCast(false);
      }
    }

    document.getElementById('goBtn').addEventListener('click', () => connectTo(addrInput.value));
    addrInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') connectTo(addrInput.value);
    });
    castPcBtn.addEventListener('click', startPcCast);
    stopPcBtn.addEventListener('click', () => stopPcCast(true));
    document.getElementById('usbBtn').addEventListener('click', () => connectTo('http://127.0.0.1:3001', '/?usb=1'));
    document.getElementById('localBtn').addEventListener('click', () => connectTo('http://127.0.0.1:3000', '/'));

    let scanning = true;
    async function autoScan() {
      if (!scanning || isCastingPc) return;
      const targets = [
        { url: 'http://127.0.0.1:3001', suffix: '/?usb=1', label: 'USB Direct (3001)' },
        { url: 'http://127.0.0.1:3000', suffix: '/', label: 'PC Local Server (3000)' },
      ];
      if (CUSTOM_ORIGIN) {
        targets.push({ url: CUSTOM_ORIGIN, suffix: '/', label: CUSTOM_ORIGIN });
      }
      for (const target of targets) {
        if (await probe(target.url, 800)) {
          if (isCastingPc || !scanning) return;
          scanning = false;
          dot.className = 'dot ok';
          statusText.textContent = 'រកឃើញ ' + target.label + ' — កំពុងបើក...';
          window.location.href = target.url + target.suffix;
          return;
        }
      }
      setTimeout(autoScan, 1800);
    }
    autoScan();
  </script>
</body>
</html>
`;
}

function buildLocalNodeServerMjs(): string {
  return `import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WWW_DIR = path.join(__dirname, 'www');
const PORTS = [3000, 3002, 3005, 8080];
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

const rooms = new Map();
const clients = new Set();
const meta = new WeakMap();
const mirrorChannels = new Map();
const stoppedUntil = new Map();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.zip': 'application/zip',
};

function getIps() {
  const out = [];
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const info of nets[name] || []) {
      if (info.family === 'IPv4' && !info.internal) out.push(info.address);
    }
  }
  return Array.from(new Set(out));
}

function normPin(raw) {
  const d = String(raw || '').replace(/\\D/g, '').slice(0, 6);
  return d.length === 6 ? d.slice(0, 3) + '-' + d.slice(3, 6) : '';
}

function sendWs(sock, obj) {
  if (!sock || sock.destroyed) return;
  const payload = Buffer.from(JSON.stringify(obj), 'utf8');
  const len = payload.length;
  let header;
  if (len <= 125) {
    header = Buffer.from([0x81, len]);
  } else if (len <= 65535) {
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
  try {
    sock.write(Buffer.concat([header, payload]));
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

function sendJson(res, status, obj) {
  const body = Buffer.from(JSON.stringify(obj));
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Private-Network': 'true',
  });
  res.end(body);
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (c) => {
      total += c.length;
      if (total > limit) {
        req.destroy();
        reject(new Error('Too large'));
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function getCh(pin) {
  let ch = mirrorChannels.get(pin);
  if (!ch) {
    ch = { active: false, latestFrame: null, listeners: new Set(), audioActive: false, sr: 44100, ch: 2, audioListeners: new Set() };
    mirrorChannels.set(pin, ch);
  }
  return ch;
}

function createServer() {
  const server = http.createServer(async (req, res) => {
    const parsed = new URL(req.url || '/', 'http://127.0.0.1');
    const p = parsed.pathname;

    if (req.method === 'OPTIONS') {
      res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,HEAD,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Private-Network': 'true' });
      res.end();
      return;
    }

    if (p === '/api/health') {
      sendJson(res, 200, { ok: true, activeRooms: rooms.size, port: server.address().port });
      return;
    }

    if (p === '/api/network-info') {
      const ips = getIps();
      const port = server.address().port;
      sendJson(res, 200, {
        port,
        ips,
        primaryOrigin: ips.length ? 'http://' + ips[0] + ':' + port : 'http://127.0.0.1:' + port,
        requestOrigin: 'http://' + (req.headers.host || '127.0.0.1:' + port),
        activeReceivers: rooms.size,
      });
      return;
    }

    if (p === '/api/rooms') {
      const list = Array.from(rooms.values()).map((r) => ({
        pin: r.pin, name: r.name, busy: Boolean(r.sender && !r.sender.destroyed), deviceType: r.deviceType, createdAt: r.createdAt,
      }));
      sendJson(res, 200, { rooms: list });
      return;
    }

    if (p === '/api/download/desktop-usb-launcher') {
      const selfZip = path.join(WWW_DIR, 'AirCast-PC-USB-Launcher.zip');
      if (fs.existsSync(selfZip)) {
        const buf = fs.readFileSync(selfZip);
        res.writeHead(200, {
          'Content-Type': 'application/zip',
          'Content-Disposition': 'attachment; filename="AirCast-PC-USB-Launcher.zip"',
          'Content-Length': buf.length,
        });
        res.end(buf);
        return;
      }
      sendJson(res, 404, { error: 'Not found' });
      return;
    }

    if (p === '/api/mirror/frame' && req.method === 'POST') {
      const pin = normPin(parsed.searchParams.get('pin'));
      if (!pin) { sendJson(res, 400, { error: 'Invalid PIN' }); return; }
      try {
        const frame = await readBody(req, 4 * 1024 * 1024);
        const until = stoppedUntil.get(pin);
        if (until && Date.now() < until) { sendJson(res, 410, { ok: false, stopped: true }); return; }
        stoppedUntil.delete(pin);
        const ch = getCh(pin);
        const was = ch.active;
        ch.active = true;
        ch.latestFrame = frame;
        if (!was) {
          const room = rooms.get(pin);
          sendWs(room?.receiver, {
            type: 'mirror:started', pin,
            senderName: (parsed.searchParams.get('name') || 'Android Phone').slice(0, 48),
            streamUrl: '/api/mirror/stream?pin=' + encodeURIComponent(pin),
            audioUrl: '/api/mirror/audio-stream?pin=' + encodeURIComponent(pin),
            hasAudio: true, sampleRate: ch.sr, channels: ch.ch,
          });
        }
        const header = Buffer.from('--aircastframe\\r\\nContent-Type: image/jpeg\\r\\nContent-Length: ' + frame.length + '\\r\\n\\r\\n');
        const tail = Buffer.from('\\r\\n');
        for (const lr of Array.from(ch.listeners)) {
          try { lr.write(header); lr.write(frame); lr.write(tail); } catch { ch.listeners.delete(lr); }
        }
        sendJson(res, 200, { ok: true });
      } catch { sendJson(res, 400, { error: 'Bad frame' }); }
      return;
    }

    if (p === '/api/mirror/audio' && req.method === 'POST') {
      const pin = normPin(parsed.searchParams.get('pin'));
      if (!pin) { sendJson(res, 400, { error: 'Invalid PIN' }); return; }
      try {
        const chunk = await readBody(req, 512 * 1024);
        const until = stoppedUntil.get(pin);
        if (until && Date.now() < until) { sendJson(res, 410, { ok: false, stopped: true }); return; }
        const srRaw = Number(parsed.searchParams.get('sr'));
        const chRaw = Number(parsed.searchParams.get('ch'));
        const sr = [48000, 44100, 24000, 16000].includes(srRaw) ? srRaw : 44100;
        const channels = chRaw === 1 ? 1 : 2;
        const ch = getCh(pin);
        const was = ch.audioActive;
        ch.audioActive = true; ch.sr = sr; ch.ch = channels;
        if (!was) {
          const room = rooms.get(pin);
          sendWs(room?.receiver, {
            type: 'mirror:audio-started', pin,
            audioUrl: '/api/mirror/audio-stream?pin=' + encodeURIComponent(pin) + '&sr=' + sr + '&ch=' + channels,
            sampleRate: sr, channels,
          });
        }
        for (const lr of Array.from(ch.audioListeners)) {
          try { lr.write(chunk); } catch { ch.audioListeners.delete(lr); }
        }
        sendJson(res, 200, { ok: true });
      } catch { sendJson(res, 400, { error: 'Bad audio' }); }
      return;
    }

    if (p === '/api/mirror/stream') {
      const pin = normPin(parsed.searchParams.get('pin'));
      if (!pin) { sendJson(res, 400, { error: 'Invalid PIN' }); return; }
      const ch = getCh(pin);
      req.socket.setNoDelay(true);
      res.writeHead(200, {
        'Content-Type': 'multipart/x-mixed-replace; boundary=aircastframe',
        'Cache-Control': 'no-store, no-cache',
        Connection: 'keep-alive',
        'Access-Control-Allow-Origin': '*',
      });
      ch.listeners.add(res);
      if (ch.latestFrame) {
        try {
          res.write('--aircastframe\\r\\nContent-Type: image/jpeg\\r\\nContent-Length: ' + ch.latestFrame.length + '\\r\\n\\r\\n');
          res.write(ch.latestFrame);
          res.write('\\r\\n');
        } catch {}
      }
      req.on('close', () => ch.listeners.delete(res));
      return;
    }

    if (p === '/api/mirror/audio-stream') {
      const pin = normPin(parsed.searchParams.get('pin'));
      if (!pin) { sendJson(res, 400, { error: 'Invalid PIN' }); return; }
      const ch = getCh(pin);
      req.socket.setNoDelay(true);
      res.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Cache-Control': 'no-store, no-cache',
        Connection: 'keep-alive',
        'X-Audio-Sample-Rate': String(ch.sr),
        'X-Audio-Channels': String(ch.ch),
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Expose-Headers': 'X-Audio-Sample-Rate, X-Audio-Channels',
      });
      res.flushHeaders?.();
      ch.audioListeners.add(res);
      req.on('close', () => ch.audioListeners.delete(res));
      return;
    }

    if (p === '/api/mirror/stop') {
      const pin = normPin(parsed.searchParams.get('pin'));
      if (pin) {
        if (parsed.searchParams.get('by') === 'receiver') stoppedUntil.set(pin, Date.now() + 2500);
        else stoppedUntil.delete(pin);
        const ch = mirrorChannels.get(pin);
        if (ch) {
          for (const lr of ch.listeners) { try { lr.end(); } catch {} }
          for (const lr of ch.audioListeners) { try { lr.end(); } catch {} }
          mirrorChannels.delete(pin);
        }
        sendWs(rooms.get(pin)?.receiver, { type: 'mirror:stopped', pin });
      }
      sendJson(res, 200, { ok: true });
      return;
    }

    // Serve bundled SPA static assets
    let rel = decodeURIComponent(p).replace(/^\\/+/, '');
    if (!rel) rel = 'index.html';
    if (rel.includes('..') || rel.includes('\\\\')) { res.writeHead(403); res.end('Forbidden'); return; }
    let filePath = path.join(WWW_DIR, rel);
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      if (!path.extname(rel)) filePath = path.join(WWW_DIR, 'index.html');
    }
    if (!fs.existsSync(filePath)) { res.writeHead(404); res.end('Not found'); return; }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
    });
    fs.createReadStream(filePath).pipe(res);
  });

  server.on('upgrade', (req, sock) => {
    const p = (req.url || '').split('?')[0];
    if (p !== '/ws' || !req.headers['sec-websocket-key']) { sock.destroy(); return; }
    const accept = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + WS_GUID).digest('base64');
    sock.write(
      'HTTP/1.1 101 Switching Protocols\\r\\nUpgrade: websocket\\r\\nConnection: Upgrade\\r\\nSec-WebSocket-Accept: ' + accept + '\\r\\n\\r\\n'
    );
    clients.add(sock);
    broadcastRooms();

    let buf = Buffer.alloc(0);
    sock.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      while (buf.length >= 2) {
        const opcode = buf[0] & 0x0f;
        const masked = (buf[1] & 0x80) !== 0;
        let len = buf[1] & 0x7f;
        let offset = 2;
        if (len === 126) {
          if (buf.length < 4) return;
          len = buf.readUInt16BE(2);
          offset = 4;
        } else if (len === 127) {
          if (buf.length < 10) return;
          len = Number(buf.readBigUInt64BE(2));
          offset = 10;
        }
        const maskLen = masked ? 4 : 0;
        if (buf.length < offset + maskLen + len) return;
        const mask = masked ? buf.subarray(offset, offset + 4) : null;
        const data = Buffer.from(buf.subarray(offset + maskLen, offset + maskLen + len));
        if (mask) for (let i = 0; i < data.length; i++) data[i] ^= mask[i % 4];
        buf = buf.subarray(offset + maskLen + len);

        if (opcode === 0x8) { sock.end(); return; }
        if (opcode === 0x9) { sock.write(Buffer.from([0x8a, 0x00])); continue; }
        if (opcode !== 0x1) continue;

        let msg;
        try { msg = JSON.parse(data.toString('utf8')); } catch { continue; }
        const t = msg.type;
        if (t === 'room:register') {
          const pin = normPin(msg.pin);
          if (!pin) continue;
          rooms.set(pin, {
            pin, name: String(msg.name || 'PC').slice(0, 48), receiver: sock, sender: null,
            createdAt: Date.now(), deviceType: String(msg.deviceType || 'computer').slice(0, 16),
          });
          meta.set(sock, { pin, role: 'receiver' });
          sendWs(sock, { type: 'room:registered', pin });
          broadcastRooms();
        } else if (t === 'room:join') {
          const pin = normPin(msg.pin);
          const room = rooms.get(pin);
          if (!room || room.receiver.destroyed) { sendWs(sock, { type: 'room:not-found', pin }); continue; }
          room.sender = sock;
          meta.set(sock, { pin, role: 'sender' });
          sendWs(sock, { type: 'room:joined', pin, receiverName: room.name });
          sendWs(room.receiver, { type: 'peer:joined', role: 'sender', name: String(msg.name || 'Sender').slice(0, 48), pin });
          broadcastRooms();
        } else if (t === 'signal:offer' || t === 'signal:answer' || t === 'signal:ice') {
          const m = meta.get(sock); if (!m) continue;
          const room = rooms.get(m.pin); if (!room) continue;
          sendWs(m.role === 'sender' ? room.receiver : room.sender, {
            type: t, pin: m.pin, payload: msg.payload, senderName: msg.senderName,
          });
        } else if (t === 'room:leave') {
          const m = meta.get(sock); if (!m) continue;
          const room = rooms.get(m.pin);
          if (room) {
            if (m.role === 'sender' && room.sender === sock) { room.sender = null; sendWs(room.receiver, { type: 'peer:left', role: 'sender', pin: m.pin }); }
            else if (m.role === 'receiver' && room.receiver === sock) { sendWs(room.sender, { type: 'peer:left', role: 'receiver', pin: m.pin }); rooms.delete(m.pin); }
            broadcastRooms();
          }
        } else if (t === 'ping') {
          sendWs(sock, { type: 'pong', ts: Date.now() });
        }
      }
    });

    sock.on('close', () => {
      clients.delete(sock);
      const m = meta.get(sock); if (!m) return;
      const room = rooms.get(m.pin); if (!room) return;
      if (m.role === 'receiver' && room.receiver === sock) {
        sendWs(room.sender, { type: 'peer:left', role: 'receiver', pin: m.pin });
        rooms.delete(m.pin);
      } else if (m.role === 'sender' && room.sender === sock) {
        room.sender = null;
        sendWs(room.receiver, { type: 'peer:left', role: 'sender', pin: m.pin });
      }
      broadcastRooms();
    });
  });

  return server;
}

function listenNext(idx) {
  if (idx >= PORTS.length) {
    console.error('No free port found.');
    process.exit(1);
  }
  const port = PORTS[idx];
  const srv = createServer();
  srv.on('error', () => listenNext(idx + 1));
  srv.listen(port, '0.0.0.0', () => {
    console.log('');
    console.log('====================================================');
    console.log('  AirCast TV Offline Local Server is RUNNING!');
    console.log('  PC App:  http://127.0.0.1:' + port);
    for (const ip of getIps()) {
      console.log('  LAN/USB: http://' + ip + ':' + port);
    }
    console.log('====================================================');
    console.log('');
  });
}

listenNext(0);
`;
}

export async function buildDesktopUsbLauncherZip(
  rawOrigin?: string,
  rootDir?: string
): Promise<{
  buffer: Buffer;
  filename: string;
}> {
  const customOrigin = sanitizeOptionalOrigin(rawOrigin);
  const zip = new JSZip();

  // Always embed the standalone zero-dependency HTML app (opens directly with ZERO 404, ZERO internet, ZERO Node!)
  zip.file('AirCast-PC-App.html', buildStandalonePcHtml(customOrigin));

  // Embed zero-dependency local Node.js server + bundled dist/ SPA when available
  const resolvedRoot = rootDir || process.cwd();
  const distDir = path.join(resolvedRoot, 'dist');
  const hasBundledWww = fs.existsSync(path.join(distDir, 'index.html'));
  if (hasBundledWww) {
    zip.file('aircast-pc-server.mjs', buildLocalNodeServerMjs());
    const addDistRecursive = (srcDir: string, targetPrefix: string) => {
      for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
        const full = path.join(srcDir, entry.name);
        const rel = `${targetPrefix}/${entry.name}`;
        if (entry.isDirectory()) {
          // Skip screenshot attachments folder & keep ZIP tiny
          if (rel.includes('assets/aistudio')) continue;
          addDistRecursive(full, rel);
        } else if (entry.isFile()) {
          if (entry.name.toLowerCase().endsWith('.zip')) continue;
          zip.file(rel, fs.readFileSync(full));
        }
      }
    };
    addDistRecursive(distDir, 'www');
  }

  const windowsBat = `@echo off
chcp 65001 >nul
title AirCast TV Offline - PC ^& USB Plug-and-Play
set "SCRIPT_DIR=%~dp0"
set "APP_HTML=%SCRIPT_DIR%AirCast-PC-App.html"
set "LOCAL_URL=http://127.0.0.1:3000/"

echo.
echo ================================================================
echo   AirCast TV Offline - Computer ^& USB Plug-and-Play (Offline)
echo ================================================================
echo.

:: Locate Edge or Chrome for standalone desktop app window mode
set "BROWSER="
if exist "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" set "BROWSER=%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe"
if not defined BROWSER if exist "%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe" set "BROWSER=%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe"
if not defined BROWSER if exist "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" set "BROWSER=%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe"
if not defined BROWSER if exist "%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe" set "BROWSER=%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe"

:: Start bundled local offline server if Node.js is installed
set "OPEN_TARGET=%APP_HTML%"
if exist "%SCRIPT_DIR%aircast-pc-server.mjs" if exist "%SCRIPT_DIR%www\\index.html" (
  where node >nul 2>nul
  if not errorlevel 1 (
    echo [OK] Starting local offline AirCast server on http://127.0.0.1:3000 ...
    start "AirCast Local Server" /MIN node "%SCRIPT_DIR%aircast-pc-server.mjs"
    timeout /t 1 /nobreak >nul
    set "OPEN_TARGET=%LOCAL_URL%"
  )
)

:: Check for ADB (bundled in same folder or on PATH)
set "ADB_BIN="
if exist "%SCRIPT_DIR%adb.exe" set "ADB_BIN=%SCRIPT_DIR%adb.exe"
if not defined ADB_BIN if exist "%SCRIPT_DIR%platform-tools\\adb.exe" set "ADB_BIN=%SCRIPT_DIR%platform-tools\\adb.exe"
if not defined ADB_BIN (
  where adb >nul 2>nul
  if not errorlevel 1 set "ADB_BIN=adb"
)

if defined ADB_BIN (
  echo [OK] ADB found - starting automatic USB Plug-and-Play watcher...
  powershell -NoProfile -ExecutionPolicy Bypass -File "%SCRIPT_DIR%AirCast-USB-AutoWatch.ps1" -AdbPath "%ADB_BIN%" -FallbackTarget "%OPEN_TARGET%" -BrowserPath "%BROWSER%"
  goto :eof
)

echo [OK] Opening AirCast offline PC app window...
if defined BROWSER (
  start "" "%BROWSER%" --app="%OPEN_TARGET%" --window-size=1280,760
) else (
  start "" "%OPEN_TARGET%"
)
echo.
echo [USB Tip] Plug USB cable phone/tablet to PC and turn ON "USB Tethering",
echo           or place adb.exe next to this file for auto plug-and-play.
echo.
`;

  const windowsPs1 = `param(
  [string]$AdbPath = "adb",
  [string]$FallbackTarget = "",
  [string]$BrowserPath = ""
)

$ErrorActionPreference = "SilentlyContinue"
$connectedSerials = @{}
$usbPort = 3001
$devicePort = 3000

function Open-AirCastWindow([string]$target) {
  if (-not $target) { return }
  if ($BrowserPath -and (Test-Path $BrowserPath)) {
    Start-Process -FilePath $BrowserPath -ArgumentList @("--app=$target", "--window-size=1280,760")
  } else {
    Start-Process $target
  }
}

Write-Host "Watching USB ports for Android phone / tablet..." -ForegroundColor Cyan
Write-Host "Press Ctrl+C to stop." -ForegroundColor DarkGray
Write-Host ""

$initialLines = & $AdbPath devices | Select-Object -Skip 1 | Where-Object { $_ -match "\\tdevice$" }
if (-not $initialLines -and $FallbackTarget) {
  Open-AirCastWindow $FallbackTarget
}

while ($true) {
  $lines = & $AdbPath devices | Select-Object -Skip 1 | Where-Object { $_ -match "\\tdevice$" }
  $current = @{}

  foreach ($line in $lines) {
    $serial = ($line -split "\\s+")[0].Trim()
    if (-not $serial) { continue }
    $current[$serial] = $true

    if (-not $connectedSerials.ContainsKey($serial)) {
      Write-Host "[USB CONNECTED] $serial - linking direct USB bridge..." -ForegroundColor Green
      & $AdbPath -s $serial forward "tcp:$usbPort" "tcp:$devicePort" | Out-Null
      & $AdbPath -s $serial shell am start -n "com.aircast.tv.offline/.MainActivity" | Out-Null
      Start-Sleep -Milliseconds 900
      $directUrl = "http://127.0.0.1:$usbPort/?usb=1"
      Write-Host "[READY] Opening $directUrl" -ForegroundColor Cyan
      Open-AirCastWindow $directUrl
    }
  }

  $connectedSerials = $current
  Start-Sleep -Seconds 2
}
`;

  const shortcutBat = `@echo off
chcp 65001 >nul
set "TARGET=%~dp0AirCast-USB-Windows.bat"
set "SHORTCUT=%USERPROFILE%\\Desktop\\AirCast TV Offline.lnk"

powershell -NoProfile -Command "$s=(New-Object -COM WScript.Shell).CreateShortcut('%SHORTCUT%'); $s.TargetPath='%TARGET%'; $s.WorkingDirectory='%~dp0'; $s.Description='AirCast TV Offline (PC & USB)'; $s.Save()"
echo [OK] Created Desktop shortcut: AirCast TV Offline
pause
`;

  const unixSh = `#!/usr/bin/env bash
set -e

USB_PORT="3001"
DEVICE_PORT="3000"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
OPEN_TARGET="$SCRIPT_DIR/AirCast-PC-App.html"

open_app_window() {
  local target="$1"
  if [[ "$OSTYPE" == "darwin"* ]]; then
    if [ -d "/Applications/Google Chrome.app" ]; then
      open -na "Google Chrome" --args --app="$target" --window-size=1280,760
      return
    fi
    if [ -d "/Applications/Microsoft Edge.app" ]; then
      open -na "Microsoft Edge" --args --app="$target" --window-size=1280,760
      return
    fi
    open "$target"
  else
    for bin in google-chrome chromium chromium-browser microsoft-edge; do
      if command -v "$bin" >/dev/null 2>&1; then
        nohup "$bin" --app="$target" --window-size=1280,760 >/dev/null 2>&1 &
        return
      fi
    done
    if command -v xdg-open >/dev/null 2>&1; then
      xdg-open "$target" >/dev/null 2>&1 &
    else
      echo "Open this file/URL in your browser: $target"
    fi
  fi
}

# Start bundled local offline server if Node.js is available
SERVER_PID=""
if [ -f "$SCRIPT_DIR/aircast-pc-server.mjs" ] && [ -d "$SCRIPT_DIR/www" ] && command -v node >/dev/null 2>&1; then
  node "$SCRIPT_DIR/aircast-pc-server.mjs" &
  SERVER_PID=$!
  trap 'if [ -n "$SERVER_PID" ]; then kill "$SERVER_PID" 2>/dev/null || true; fi' EXIT
  sleep 1
  OPEN_TARGET="http://127.0.0.1:3000/"
fi

ADB_BIN=""
if [ -x "$SCRIPT_DIR/adb" ]; then
  ADB_BIN="$SCRIPT_DIR/adb"
elif [ -x "$SCRIPT_DIR/platform-tools/adb" ]; then
  ADB_BIN="$SCRIPT_DIR/platform-tools/adb"
elif command -v adb >/dev/null 2>&1; then
  ADB_BIN="$(command -v adb)"
fi

if [ -z "$ADB_BIN" ]; then
  echo "[OK] Opening AirCast offline PC app window..."
  open_app_window "$OPEN_TARGET"
  if [ -n "$SERVER_PID" ]; then
    wait "$SERVER_PID"
  fi
  exit 0
fi

echo "[OK] ADB found - watching USB ports for Android phone / tablet..."
SEEN=""
if ! "$ADB_BIN" devices | tail -n +2 | grep -q $'\\tdevice$'; then
  open_app_window "$OPEN_TARGET"
fi

while true; do
  CURRENT="$("$ADB_BIN" devices | tail -n +2 | awk '$2=="device"{print $1}')"
  for serial in $CURRENT; do
    if ! echo " $SEEN " | grep -q " $serial "; then
      echo "[USB CONNECTED] $serial -> forwarding $USB_PORT -> $DEVICE_PORT"
      "$ADB_BIN" -s "$serial" forward "tcp:$USB_PORT" "tcp:$DEVICE_PORT" >/dev/null 2>&1 || true
      "$ADB_BIN" -s "$serial" shell am start -n "com.aircast.tv.offline/.MainActivity" >/dev/null 2>&1 || true
      sleep 1
      open_app_window "http://127.0.0.1:$USB_PORT/?usb=1"
    fi
  done
  SEEN="$CURRENT"
  sleep 2
done
`;

  const readme = `AirCast TV Offline — កម្មវិធីកុំព្យូទ័រ និង USB (ដំណើរការ 100% មិនបាច់អ៊ីនធឺណិត)
====================================================================================

1) ចាប់ផ្តើមលើកុំព្យូទ័រ (Windows)
----------------------------------
- ពន្លា (Extract) ថត ZIP នេះជាមុនសិន។
- ចុច 2 ដងលើ "AirCast-USB-Windows.bat"
  (ឬចុច "Install-Desktop-Shortcut-Windows.bat" ដើម្បីបង្កើត Shortcut លើ Desktop)។
- កម្មវិធីនឹងបើកភ្លាមៗ — មិនមាន Error 404 ទៀតទេ!

2) វិធីប្រើ USB ដោតដំណើរការ (ងាយបំផុត មិនបាច់ ADB ឬ Wi-Fi)
-----------------------------------------------------------
- ដោតខ្សែ USB ពីទូរសព្ទ/Tablet ទៅកុំព្យូទ័រ។
- លើទូរសព្ទ/Tablet៖ បើក Settings -> Hotspot & Tethering -> បើក "USB Tethering"។
- បើកកម្មវិធី AirCast លើទូរសព្ទ រួចចុចប៊ូតុង "PC USB" ដើម្បីមើល IP (ឧ. 192.168.42.129:3000)។
- វាយ IP នោះចូលលើកុំព្យូទ័រ រួចចុច "ភ្ជាប់"។

3) វិធី USB Plug-and-Play ស្វ័យប្រវត្តិ (ADB)
-----------------------------------------------
- បើក Developer Options -> USB Debugging លើទូរសព្ទ/Tablet។
- ដាក់ adb.exe ក្នុងថតដូចគ្នានឹង AirCast-USB-Windows.bat។
- គ្រាន់តែដោតខ្សែ USB ភ្លាម កុំព្យូទ័រនឹងបើក http://127.0.0.1:3001/?usb=1 ដោយស្វ័យប្រវត្តិ!

4) macOS / Linux
----------------
- រត់: chmod +x AirCast-USB-Mac-Linux.sh && ./AirCast-USB-Mac-Linux.sh
`;

  zip.file('AirCast-USB-Windows.bat', windowsBat.replace(/\n/g, '\r\n'));
  zip.file('AirCast-USB-AutoWatch.ps1', windowsPs1.replace(/\n/g, '\r\n'));
  zip.file('Install-Desktop-Shortcut-Windows.bat', shortcutBat.replace(/\n/g, '\r\n'));
  zip.file('AirCast-USB-Mac-Linux.sh', unixSh, { unixPermissions: '755' });
  zip.file('README-USB-KH-EN.txt', readme);

  const buffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  return {
    buffer,
    filename: 'AirCast-PC-USB-Launcher.zip',
  };
}
