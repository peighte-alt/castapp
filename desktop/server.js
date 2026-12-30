const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const dgram = require('node:dgram');
const { execFile } = require('node:child_process');
const { createDlnaRenderer } = require('./dlnaServer');
const { createAdbInput } = require('./adbInput');

const DISCOVERY_PORT = 45678;
const BEACON_INTERVAL_MS = 2000;
const PEER_TIMEOUT_MS = 10000;
const USB_PEER_TIMEOUT_MS = 9000;
const ADB_POLL_INTERVAL_MS = 800;
const ANDROID_COMPONENT = 'com.aircast.tv.offline/.MainActivity';
const SAFE_ADB_SERIAL_RE = /^[A-Za-z0-9._:-]{1,128}$/;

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

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, HEAD, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Private-Network': 'true',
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
    if (ip.startsWith('192.168.42.')) return 0;
    if (ip.startsWith('192.168.')) return 1;
    if (ip.startsWith('10.')) return 2;
    if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) return 3;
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

function isPrivateIpv4(ip) {
  return (
    /^192\.168\.\d+\.\d+$/.test(ip) ||
    /^10\.\d+\.\d+\.\d+$/.test(ip) ||
    /^172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+$/.test(ip)
  );
}

function getDefaultGateways() {
  return new Promise((resolve) => {
    const isWin = process.platform === 'win32';
    const cmd = isWin ? 'route' : 'ip';
    const args = isWin ? ['print', '0.0.0.0'] : ['route', 'show', 'default'];
    execFile(cmd, args, { timeout: 1800, windowsHide: true }, (err, stdout) => {
      if (err || !stdout) {
        resolve([]);
        return;
      }
      const found = new Set();
      const text = String(stdout);
      if (isWin) {
        const re = /0\.0\.0\.0\s+0\.0\.0\.0\s+(\d{1,3}(?:\.\d{1,3}){3})/g;
        let m;
        while ((m = re.exec(text)) !== null) {
          if (isPrivateIpv4(m[1])) found.add(m[1]);
        }
      } else {
        const re = /default\s+via\s+(\d{1,3}(?:\.\d{1,3}){3})/g;
        let m;
        while ((m = re.exec(text)) !== null) {
          if (isPrivateIpv4(m[1])) found.add(m[1]);
        }
      }
      resolve(Array.from(found));
    });
  });
}

function findAdbBinary() {
  const exeDir = path.dirname(process.execPath || '');
  const resDir = process.resourcesPath || '';
  const cwd = process.cwd();
  const localAppData = process.env.LOCALAPPDATA || '';
  const candidates = process.platform === 'win32'
    ? [
        resDir ? path.join(resDir, 'platform-tools', 'adb.exe') : '',
        path.join(__dirname, 'platform-tools', 'adb.exe'),
        path.join(__dirname, 'adb.exe'),
        path.join(exeDir, 'platform-tools', 'adb.exe'),
        path.join(exeDir, 'adb.exe'),
        path.join(cwd, 'platform-tools', 'adb.exe'),
        path.join(cwd, 'adb.exe'),
        localAppData ? path.join(localAppData, 'Android', 'Sdk', 'platform-tools', 'adb.exe') : '',
      ]
    : [
        resDir ? path.join(resDir, 'platform-tools', 'adb') : '',
        path.join(__dirname, 'platform-tools', 'adb'),
        path.join(__dirname, 'adb'),
        path.join(exeDir, 'platform-tools', 'adb'),
        path.join(exeDir, 'adb'),
        path.join(cwd, 'adb'),
        path.join(os.homedir(), 'Android', 'Sdk', 'platform-tools', 'adb'),
      ];
  for (const c of candidates) {
    if (!c) continue;
    try {
      if (fs.existsSync(c)) return c;
    } catch {}
  }
  return process.platform === 'win32' ? 'adb.exe' : 'adb';
}

function parseAdbDevices(stdout) {
  const ready = [];
  const unauthorized = [];
  const offline = [];
  for (const line of String(stdout || '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('List of devices') || trimmed.startsWith('*')) continue;
    const m = trimmed.match(/^([^\s]+)\s+(device|unauthorized|offline|recovery|sideload|authorizing|no\s+permissions)(?:\s+(.*))?$/i);
    if (!m || !m[1] || !SAFE_ADB_SERIAL_RE.test(m[1])) continue;
    const stateRaw = m[2].toLowerCase().replace(/\s+/g, '_');
    const extra = m[3] || '';
    const modelMatch = extra.match(/model:([^\s]+)/i);
    const cleanModel = modelMatch ? modelMatch[1].replace(/_/g, ' ') : '';
    const entry = { serial: m[1], state: stateRaw, model: cleanModel };
    if (stateRaw === 'device') {
      ready.push(entry);
    } else if (stateRaw === 'unauthorized' || stateRaw === 'authorizing') {
      unauthorized.push(entry);
    } else {
      offline.push(entry);
    }
  }
  return { ready, unauthorized, offline };
}

function detectWindowsAndroidUsb() {
  if (process.platform !== 'win32') return Promise.resolve(false);
  const psCmd =
    "$p = Get-PnpDevice -PresentOnly -Status OK -ErrorAction SilentlyContinue | " +
    "Where-Object { $_.Class -in @('AndroidUsbDeviceClass','WPD','Net','USBDevice') -and " +
    "$_.FriendlyName -match 'Android|ADB|Composite|MTP|RNDIS|Samsung|Galaxy|Huawei|Honor|Xiaomi|Redmi|POCO|Lenovo|OPPO|Vivo|OnePlus|Realme|Pixel|Tablet|Phone' -and " +
    "$_.FriendlyName -notmatch 'Root Hub|Host Controller|Bluetooth|Wi-Fi|Ethernet|Wireless|Camera|Audio|Mouse|Keyboard' }; " +
    "if ($p) { 'FOUND' }";
  return new Promise((resolve) => {
    try {
      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-Command', psCmd],
        { timeout: 3500, windowsHide: true },
        (err, stdout) => {
          resolve(!err && String(stdout || '').includes('FOUND'));
        }
      );
    } catch {
      resolve(false);
    }
  });
}

function execFileAsync(bin, args, timeout = 3000) {
  return new Promise((resolve) => {
    try {
      const cwd = bin && path.isAbsolute(bin) ? path.dirname(bin) : undefined;
      execFile(bin, args, { timeout, windowsHide: true, cwd }, (err, stdout, stderr) => {
        resolve({
          ok: !err,
          stdout: String(stdout || ''),
          stderr: String(stderr || ''),
          code: err && err.code ? String(err.code) : '',
          killed: Boolean(err && err.killed),
        });
      });
    } catch (e) {
      resolve({
        ok: false,
        stdout: '',
        stderr: String((e && e.message) || ''),
        code: e && e.code ? String(e.code) : '',
        killed: false,
      });
    }
  });
}

function httpGetJson(urlStr, timeoutMs = 850) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (val) => {
      if (done) return;
      done = true;
      resolve(val);
    };
    try {
      const req = http.get(urlStr, { timeout: timeoutMs }, (resp) => {
        if (resp.statusCode !== 200) {
          resp.resume();
          finish(null);
          return;
        }
        let raw = '';
        resp.on('data', (chunk) => {
          raw += chunk;
          if (raw.length > 65536) req.destroy();
        });
        resp.on('end', () => {
          try {
            finish(JSON.parse(raw));
          } catch {
            finish(null);
          }
        });
      });
      req.on('error', () => finish(null));
      req.on('timeout', () => {
        req.destroy();
        finish(null);
      });
    } catch {
      finish(null);
    }
  });
}

function httpPostSimple(urlStr, timeoutMs = 1200) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (val) => {
      if (done) return;
      done = true;
      resolve(val);
    };
    try {
      const u = new URL(urlStr);
      const req = http.request(
        {
          hostname: u.hostname,
          port: u.port || 80,
          path: `${u.pathname}${u.search}`,
          method: 'POST',
          timeout: timeoutMs,
        },
        (resp) => {
          resp.resume();
          resp.on('end', () => finish(resp.statusCode >= 200 && resp.statusCode < 300));
        }
      );
      req.on('error', () => finish(false));
      req.on('timeout', () => {
        req.destroy();
        finish(false);
      });
      req.end();
    } catch {
      finish(false);
    }
  });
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
    ...CORS_HEADERS,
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

function isAllowedControlUrl(raw) {
  if (!raw || typeof raw !== 'string') return '';
  try {
    const u = new URL(raw);
    if (u.protocol !== 'http:') return '';
    const h = u.hostname;
    if (h === '127.0.0.1' || h === 'localhost' || isPrivateIpv4(h)) {
      return `${u.origin}${u.pathname}`;
    }
  } catch {}
  return '';
}

function createAirCastServer({
  wwwDir,
  preferredPort = 3000,
  onInputEvent = null,
  onGetDisplays = null,
  onSelectDisplay = null,
  onSystemAction = null,
}) {
  const rooms = new Map();
  const socketMeta = new WeakMap();
  const clients = new Set();
  const channels = new Map();
  const stoppedUntil = new Map();
  const discoveredPeers = new Map();
  const usbPeers = new Map();

  const selfId = `pc-${crypto.randomBytes(6).toString('hex')}`;
  let selfName = os.hostname() || 'Windows PC';
  let selfDeviceType = 'computer';
  let selfPin = '';
  let activePort = preferredPort;
  let lastGateways = [];
  let lastAdbFound = false;
  let lastAdbDevices = [];
  let lastAdbSerial = '';
  let lastAdbModel = '';
  let lastTunnelSerial = '';
  let lastLaunchAttemptAt = 0;
  let usbScanBusy = false;
  let activeUsbPin = '';
  let adbServerReady = false;
  let lastStartServerAt = 0;
  let adbStatus = 'disconnected';
  let cableDetected = false;
  let lastCableProbeAt = 0;
  let lastStateSignature = '';
  const adbInput = createAdbInput(findAdbBinary);

  function updateDiscoveryInfo(info) {
    if (!info || typeof info !== 'object') return;
    const prevName = selfName;
    if (info.name) selfName = String(info.name).trim().slice(0, 48) || selfName;
    if (info.deviceType) selfDeviceType = String(info.deviceType).trim().slice(0, 16) || 'computer';
    if (info.pin) selfPin = normalizePin(info.pin) || selfPin;
    if (dlna && selfName !== prevName) {
      dlna.announce();
    }
  }

  function getPeersList() {
    const now = Date.now();
    const out = [];
    const seenPins = new Set();

    // USB-discovered phones/tablets go FIRST (lowest latency!)
    for (const [id, peer] of usbPeers.entries()) {
      if (now - peer.lastSeen > USB_PEER_TIMEOUT_MS) {
        usbPeers.delete(id);
        continue;
      }
      if (peer.pin) seenPins.add(peer.pin);
      out.push({
        id: peer.id,
        name: peer.name,
        deviceType: peer.deviceType,
        ip: peer.ip,
        port: peer.port,
        pin: peer.pin,
        serverUrl: peer.serverUrl,
        source: 'udp',
        usb: true,
        transport: peer.transport || 'usb-adb',
        serial: peer.serial || undefined,
      });
    }

    for (const [id, peer] of discoveredPeers.entries()) {
      if (now - peer.lastSeen > PEER_TIMEOUT_MS) {
        discoveredPeers.delete(id);
        continue;
      }
      if (peer.pin && seenPins.has(peer.pin)) continue;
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
    return out;
  }

  function getUsbAdbState() {
    return {
      connected: Boolean(lastAdbSerial) || usbPeers.size > 0,
      adbFound: lastAdbFound,
      adbDevices: lastAdbDevices,
      serial: lastAdbSerial,
      deviceName: lastAdbModel,
      pin: activeUsbPin,
      serverUrl: lastAdbSerial ? 'http://127.0.0.1:3001' : '',
      status: adbStatus,
      cableDetected,
    };
  }

  function emitUsbAdbState(force = false) {
    const state = getUsbAdbState();
    const sig = `${state.connected}|${state.status}|${state.serial}|${state.pin}|${state.deviceName}|${state.cableDetected}`;
    if (!force && sig === lastStateSignature) return;
    lastStateSignature = sig;
    broadcastAll({
      type: 'usb:adb-state',
      connected: state.connected,
      serial: state.serial,
      deviceName: state.deviceName,
      pin: state.pin,
      serverUrl: state.serverUrl,
      status: state.status,
      cableDetected: state.cableDetected,
      transport: state.connected ? 'usb-adb' : undefined,
    });
  }

  async function launchTabletApp(forceSerial = '') {
    const serial = SAFE_ADB_SERIAL_RE.test(forceSerial) ? forceSerial : lastAdbSerial;
    if (!serial) return { ok: false };
    const adbBin = findAdbBinary();
    const res = await execFileAsync(
      adbBin,
      [
        '-s',
        serial,
        'shell',
        'am',
        'start',
        '-n',
        ANDROID_COMPONENT,
        '--ez',
        'aircast_usb_auto',
        'true',
        '--es',
        'aircast_pc_url',
        `http://127.0.0.1:${activePort}`,
      ],
      2200
    );
    return { ok: res.ok, serial };
  }

  async function swapUsbDirection(targetDir = 'toggle') {
    const dir = String(targetDir || 'toggle');
    let nextDir = dir;
    if (dir === 'toggle') {
      const anyActiveIncoming = Array.from(channels.values()).some((ch) => ch.active);
      nextDir = anyActiveIncoming ? 'pc-to-tablet' : 'tablet-to-pc';
    }
    if (nextDir === 'pc-to-tablet') {
      for (const pin of Array.from(channels.keys())) {
        stoppedUntil.delete(pin);
        cleanupChannel(pin, 'swap');
      }
      if (lastAdbSerial) {
        httpPostSimple('http://127.0.0.1:3001/api/usb/command?cmd=stop-cast', 800).catch(() => {});
      }
      broadcastAll({
        type: 'usb:start-pc-cast',
        serverUrl: 'http://127.0.0.1:3001',
        pin: activeUsbPin,
        deviceName: lastAdbModel || 'Tablet',
        transport: 'usb-adb',
      });
      return { ok: true, direction: 'pc-to-tablet' };
    }
    if (nextDir === 'tablet-to-pc') {
      if (selfPin) stoppedUntil.delete(selfPin);
      if (lastAdbSerial) {
        adbInput.refreshScreenSize(lastAdbSerial);
      }
      const encPin = encodeURIComponent(selfPin || '');
      const encPc = encodeURIComponent(`http://127.0.0.1:${activePort}`);
      const ok = await httpPostSimple(
        `http://127.0.0.1:3001/api/usb/command?cmd=start-cast&pin=${encPin}&pcUrl=${encPc}`,
        1500
      );
      broadcastAll({
        type: 'usb:expect-tablet-cast',
        serial: lastAdbSerial,
        deviceName: lastAdbModel || 'Tablet',
        transport: 'usb-adb',
      });
      return { ok, direction: 'tablet-to-pc' };
    }
    return { ok: false, direction: '' };
  }

  async function scanUsbAndGateways() {
    if (usbScanBusy) {
      return {
        ...getUsbAdbState(),
        gateways: lastGateways,
        peers: getPeersList(),
      };
    }
    usbScanBusy = true;
    try {
      const adbBin = findAdbBinary();

      // Start the ADB daemon cleanly once on Windows (first start can take 2.5–6s)
      if (!adbServerReady) {
        const now = Date.now();
        if (now - lastStartServerAt > 8000) {
          lastStartServerAt = now;
          adbStatus = 'starting';
          emitUsbAdbState();
          const startRes = await execFileAsync(adbBin, ['start-server'], 8000);
          if (startRes.code === 'ENOENT') {
            lastAdbFound = false;
            adbServerReady = false;
            adbStatus = 'adb_missing';
            cableDetected = false;
            lastAdbDevices = [];
            lastAdbSerial = '';
            lastAdbModel = '';
            lastTunnelSerial = '';
            activeUsbPin = '';
            usbPeers.clear();
            adbInput.setDevice('');
            emitUsbAdbState();
            return {
              ...getUsbAdbState(),
              gateways: lastGateways,
              peers: getPeersList(),
            };
          }
          if (startRes.killed) {
            adbStatus = 'starting';
            emitUsbAdbState();
            return {
              ...getUsbAdbState(),
              gateways: lastGateways,
              peers: getPeersList(),
            };
          }
          lastAdbFound = startRes.ok;
          adbServerReady = startRes.ok;
        }
      }

      const devTimeout = process.platform === 'win32' ? 3500 : 2500;
      const devRes = await execFileAsync(adbBin, ['devices', '-l'], devTimeout);
      if (devRes.code === 'ENOENT') {
        lastAdbFound = false;
        adbServerReady = false;
        adbStatus = 'adb_missing';
        cableDetected = false;
        lastAdbDevices = [];
        lastAdbSerial = '';
        lastAdbModel = '';
        lastTunnelSerial = '';
        activeUsbPin = '';
        usbPeers.clear();
        adbInput.setDevice('');
        emitUsbAdbState();
        return {
          ...getUsbAdbState(),
          gateways: lastGateways,
          peers: getPeersList(),
        };
      }
      if (devRes.killed) {
        adbServerReady = false;
        adbStatus = 'starting';
        emitUsbAdbState();
        return {
          ...getUsbAdbState(),
          gateways: lastGateways,
          peers: getPeersList(),
        };
      }

      lastAdbFound = devRes.ok;
      adbServerReady = devRes.ok;
      const parsed = devRes.ok
        ? parseAdbDevices(devRes.stdout)
        : { ready: [], unauthorized: [], offline: [] };

      const allSerials = [
        ...parsed.ready.map((d) => d.serial),
        ...parsed.unauthorized.map((d) => d.serial),
        ...parsed.offline.map((d) => d.serial),
      ];
      lastAdbDevices = allSerials;

      const primary = parsed.ready[0] || null;

      if (!primary) {
        lastAdbSerial = '';
        lastTunnelSerial = '';
        activeUsbPin = '';
        usbPeers.clear();
        adbInput.setDevice('');

        if (parsed.unauthorized.length > 0) {
          const u = parsed.unauthorized[0];
          lastAdbModel = u.model || 'Android Device';
          cableDetected = true;
          adbStatus = 'unauthorized';
          emitUsbAdbState();
          return {
            ...getUsbAdbState(),
            gateways: lastGateways,
            peers: getPeersList(),
          };
        }

        if (parsed.offline.length > 0) {
          const o = parsed.offline[0];
          lastAdbModel = o.model || 'Android Device';
          cableDetected = true;
          adbStatus = 'offline';
          emitUsbAdbState();
          return {
            ...getUsbAdbState(),
            gateways: lastGateways,
            peers: getPeersList(),
          };
        }

        lastAdbModel = '';
        const now = Date.now();
        if (process.platform === 'win32' && now - lastCableProbeAt > 5000) {
          lastCableProbeAt = now;
          cableDetected = await detectWindowsAndroidUsb();
        }
        adbStatus = cableDetected ? 'debugging_off' : 'disconnected';
        emitUsbAdbState();
        return {
          ...getUsbAdbState(),
          gateways: lastGateways,
          peers: getPeersList(),
        };
      }

      const serial = primary.serial;
      lastAdbSerial = serial;
      cableDetected = true;
      if (primary.model) lastAdbModel = primary.model;
      adbInput.setDevice(serial);

      // Establish dual localhost tunnels in parallel when newly attached or missing
      if (lastTunnelSerial !== serial) {
        await Promise.all([
          execFileAsync(adbBin, ['-s', serial, 'forward', 'tcp:3001', 'tcp:3000'], 2500),
          execFileAsync(
            adbBin,
            ['-s', serial, 'reverse', `tcp:${activePort}`, `tcp:${activePort}`],
            2500
          ),
        ]);
        lastTunnelSerial = serial;
      }

      // Probe tablet's embedded server strictly over ADB loopback (zero internet / zero tethering!)
      let data = await httpGetJson('http://127.0.0.1:3001/api/rooms', 600);
      if (!data || !Array.isArray(data.rooms) || !data.rooms.length) {
        const now = Date.now();
        if (now - lastLaunchAttemptAt > 6000) {
          lastLaunchAttemptAt = now;
          await launchTabletApp(serial);
          await new Promise((r) => setTimeout(r, 550));
          data = await httpGetJson('http://127.0.0.1:3001/api/rooms', 650);
        } else {
          await Promise.all([
            execFileAsync(adbBin, ['-s', serial, 'forward', 'tcp:3001', 'tcp:3000'], 2000),
            execFileAsync(
              adbBin,
              ['-s', serial, 'reverse', `tcp:${activePort}`, `tcp:${activePort}`],
              2000
            ),
          ]);
        }
      }

      if (data && Array.isArray(data.rooms) && data.rooms.length > 0) {
        const room = data.rooms.find((r) => r && r.pin) || data.rooms[0];
        const pin = normalizePin(room && room.pin);
        if (pin && pin !== selfPin) {
          const cleanName =
            String(room.name || lastAdbModel || 'Tablet').trim().slice(0, 40) || 'Tablet';
          const key = `usb-adb-${serial}`;
          activeUsbPin = pin;
          lastAdbModel = cleanName.replace(/\s*\(USB\)\s*$/i, '');
          adbStatus = 'ready';
          usbPeers.clear();
          usbPeers.set(key, {
            id: key,
            name: cleanName.includes('USB') ? cleanName : `${cleanName} (USB)`,
            deviceType: String(room.deviceType || 'tablet').slice(0, 16),
            ip: '127.0.0.1',
            port: 3001,
            pin,
            serverUrl: 'http://127.0.0.1:3001',
            lastSeen: Date.now(),
            transport: 'usb-adb',
            serial,
          });
          emitUsbAdbState();
        }
      } else {
        adbStatus = 'app_starting';
        emitUsbAdbState();
      }
    } catch {
      // ignore transient ADB error
    } finally {
      usbScanBusy = false;
    }
    return {
      ...getUsbAdbState(),
      gateways: lastGateways,
      peers: getPeersList(),
    };
  }

  function sendWs(sock, obj) {
    try {
      if (sock && !sock.destroyed && sock.writable) sock.write(wsFrame(JSON.stringify(obj)));
    } catch {}
  }

  function broadcastAll(obj) {
    for (const s of clients) sendWs(s, obj);
  }

  function broadcastRooms() {
    const list = Array.from(rooms.values()).map((r) => ({
      pin: r.pin,
      name: r.name,
      busy: Boolean(r.sender && !r.sender.destroyed),
      deviceType: r.deviceType,
      createdAt: r.createdAt,
    }));
    broadcastAll({ type: 'rooms:list', rooms: list });
  }

  const dlna = createDlnaRenderer({
    getName: () => selfName,
    getPort: () => activePort,
    getLocalIps: getLocalAddresses,
    onEvent: (evt) => broadcastAll(evt),
  });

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

    if (p.startsWith('/dlna/')) {
      const handled = await dlna.handleRequest(req, res, p);
      if (handled) return;
    }

    if (p.startsWith('/api/')) {
      for (const [k, v] of Object.entries(CORS_HEADERS)) res.setHeader(k, v);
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

    if (p === '/api/usb/scan' || p === '/api/usb/status' || p === '/api/usb/adb-state') {
      const status = p === '/api/usb/scan'
        ? await scanUsbAndGateways()
        : {
            ...getUsbAdbState(),
            gateways: lastGateways,
            peers: getPeersList(),
          };
      sendJson(res, 200, status);
      return;
    }

    if (p === '/api/usb/launch-tablet' && (req.method === 'POST' || req.method === 'GET')) {
      const rawAddr = String((req.socket && req.socket.remoteAddress) || '').replace(/^::ffff:/, '');
      const allowedAddr = rawAddr === '127.0.0.1' || rawAddr === '::1' || isPrivateIpv4(rawAddr);
      if (!allowedAddr) {
        sendJson(res, 403, { ok: false });
        return;
      }
      const resLaunch = await launchTabletApp();
      sendJson(res, 200, resLaunch);
      return;
    }

    if (p === '/api/usb/swap' && (req.method === 'POST' || req.method === 'GET')) {
      const rawAddr = String((req.socket && req.socket.remoteAddress) || '').replace(/^::ffff:/, '');
      const allowedAddr = rawAddr === '127.0.0.1' || rawAddr === '::1' || isPrivateIpv4(rawAddr);
      if (!allowedAddr) {
        sendJson(res, 403, { ok: false });
        return;
      }
      const dir = String(parsed.searchParams.get('dir') || 'toggle');
      const result = await swapUsbDirection(dir);
      sendJson(res, 200, result);
      return;
    }

    if (p === '/api/usb/tablet-input' && req.method === 'POST') {
      const rawAddr = String((req.socket && req.socket.remoteAddress) || '').replace(/^::ffff:/, '');
      const allowedAddr = rawAddr === '127.0.0.1' || rawAddr === '::1' || isPrivateIpv4(rawAddr);
      if (!allowedAddr) {
        sendJson(res, 403, { ok: false });
        return;
      }
      try {
        const buf = await readBody(req, 4096);
        const evt = JSON.parse(buf.toString('utf8'));
        const ok = Boolean(adbInput.handleEvent(evt));
        sendJson(res, 200, { ok });
      } catch {
        sendJson(res, 400, { ok: false });
      }
      return;
    }

    if (p === '/api/input' && req.method === 'POST') {
      const rawAddr = String((req.socket && req.socket.remoteAddress) || '').replace(/^::ffff:/, '');
      const allowedAddr =
        rawAddr === '127.0.0.1' || rawAddr === '::1' || isPrivateIpv4(rawAddr);
      if (!allowedAddr || typeof onInputEvent !== 'function') {
        sendJson(res, 403, { ok: false });
        return;
      }
      try {
        const buf = await readBody(req, 8192);
        const evt = JSON.parse(buf.toString('utf8'));
        const ok = Boolean(onInputEvent(evt));
        sendJson(res, 200, { ok });
      } catch {
        sendJson(res, 400, { ok: false });
      }
      return;
    }

    if (p === '/api/rescue/displays' && req.method === 'GET') {
      const rawAddr = String((req.socket && req.socket.remoteAddress) || '').replace(/^::ffff:/, '');
      const allowedAddr =
        rawAddr === '127.0.0.1' || rawAddr === '::1' || isPrivateIpv4(rawAddr);
      if (!allowedAddr) {
        sendJson(res, 403, { ok: false, displays: [] });
        return;
      }
      try {
        const displays = typeof onGetDisplays === 'function' ? await onGetDisplays() : [];
        sendJson(res, 200, {
          ok: true,
          platform: process.platform,
          hostname: selfName,
          displays: Array.isArray(displays) ? displays : [],
        });
      } catch {
        sendJson(res, 500, { ok: false, displays: [] });
      }
      return;
    }

    if (p === '/api/rescue/select-display' && req.method === 'POST') {
      const rawAddr = String((req.socket && req.socket.remoteAddress) || '').replace(/^::ffff:/, '');
      const allowedAddr =
        rawAddr === '127.0.0.1' || rawAddr === '::1' || isPrivateIpv4(rawAddr);
      if (!allowedAddr || typeof onSelectDisplay !== 'function') {
        sendJson(res, 403, { ok: false });
        return;
      }
      try {
        const buf = await readBody(req, 2048);
        const body = JSON.parse(buf.toString('utf8'));
        const result = await onSelectDisplay(String(body && body.id ? body.id : ''));
        if (result && result.ok) {
          broadcastAll({ type: 'usb:restart-pc-cast', selectedId: result.selectedId || '' });
        }
        sendJson(res, 200, result || { ok: false });
      } catch {
        sendJson(res, 400, { ok: false });
      }
      return;
    }

    if (p === '/api/rescue/system' && req.method === 'POST') {
      const rawAddr = String((req.socket && req.socket.remoteAddress) || '').replace(/^::ffff:/, '');
      const allowedAddr =
        rawAddr === '127.0.0.1' || rawAddr === '::1' || isPrivateIpv4(rawAddr);
      if (!allowedAddr || typeof onSystemAction !== 'function') {
        sendJson(res, 403, { ok: false });
        return;
      }
      try {
        const buf = await readBody(req, 1024);
        const body = JSON.parse(buf.toString('utf8'));
        const cmd = String(body && body.cmd ? body.cmd : '').toLowerCase();
        const result = await onSystemAction(cmd);
        sendJson(res, 200, result || { ok: false });
      } catch {
        sendJson(res, 400, { ok: false });
      }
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
        const buf = await readBody(req, 8 * 1024 * 1024);
        if (!buf.length) {
          sendJson(res, 400, { error: 'Empty frame' });
          return;
        }
        const rawSid = String(parsed.searchParams.get('sid') || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
        const channelKey = rawSid ? `${pin}:${rawSid}` : pin;
        const sidParam = rawSid ? `&sid=${encodeURIComponent(rawSid)}` : '';
        const ch = getCh(channelKey);
        const wasActive = ch.active;
        ch.active = true;
        ch.senderName = (parsed.searchParams.get('name') || 'Device').slice(0, 48);
        ch.latestFrame = buf;
        ch.seq += 1;
        if (!wasActive) {
          const room = rooms.get(pin);
          const rawAddr = String((req.socket && req.socket.remoteAddress) || '').replace(/^::ffff:/, '');
          const isUsbLoopback =
            (rawAddr === '127.0.0.1' || rawAddr === '::1') && Boolean(lastAdbSerial);
          const explicitCtrl = isAllowedControlUrl(parsed.searchParams.get('ctrl'));
          const autoTabletCtrl =
            !explicitCtrl && isUsbLoopback
              ? `http://127.0.0.1:${activePort}/api/usb/tablet-input`
              : '';
          const controlUrl = explicitCtrl || autoTabletCtrl;
          sendWs(room && room.receiver, {
            type: 'mirror:started',
            pin,
            senderId: rawSid || undefined,
            senderName: ch.senderName,
            streamUrl: `/api/mirror/stream?pin=${encodeURIComponent(pin)}${sidParam}`,
            audioUrl: `/api/mirror/audio-stream?pin=${encodeURIComponent(pin)}${sidParam}`,
            controlUrl: controlUrl || undefined,
            transport: isUsbLoopback ? 'usb-adb' : undefined,
            hasAudio: true,
            sampleRate: ch.sampleRate,
            channels: ch.channels,
          });
        }
        if (req.socket && req.socket.setNoDelay) req.socket.setNoDelay(true);
        const head = Buffer.from(
          `--aircastframe\r\nContent-Type: image/jpeg\r\nContent-Length: ${buf.length}\r\n\r\n`,
          'utf8'
        );
        const tail = Buffer.from('\r\n', 'utf8');
        const packet = Buffer.concat([head, buf, tail]);
        for (const r of ch.frameClients) {
          if (r.destroyed || r.writableEnded) {
            ch.frameClients.delete(r);
            continue;
          }
          // Skip stale frame if receiver socket is backpressured so video stays live & smooth
          if (r.writableNeedDrain) continue;
          try {
            r.write(packet);
          } catch {
            ch.frameClients.delete(r);
          }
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
        const rawSid = String(parsed.searchParams.get('sid') || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
        const channelKey = rawSid ? `${pin}:${rawSid}` : pin;
        const sidParam = rawSid ? `&sid=${encodeURIComponent(rawSid)}` : '';
        const srRaw = Number(parsed.searchParams.get('sr') || 44100);
        const sr = [48000, 44100, 24000, 16000].includes(srRaw) ? srRaw : 44100;
        const channels = Number(parsed.searchParams.get('ch')) === 1 ? 1 : 2;
        const ch = getCh(channelKey);
        const wasAudio = ch.audioActive;
        ch.audioActive = true;
        ch.sampleRate = sr;
        ch.channels = channels;
        if (!wasAudio) {
          const room = rooms.get(pin);
          sendWs(room && room.receiver, {
            type: 'mirror:audio-started',
            pin,
            senderId: rawSid || undefined,
            audioUrl: `/api/mirror/audio-stream?pin=${encodeURIComponent(pin)}${sidParam}&sr=${sr}&ch=${channels}`,
            sampleRate: sr,
            channels,
          });
        }
        if (req.socket && req.socket.setNoDelay) req.socket.setNoDelay(true);
        for (const r of ch.audioClients) {
          if (r.destroyed || r.writableEnded) {
            ch.audioClients.delete(r);
            continue;
          }
          try { r.write(buf); } catch { ch.audioClients.delete(r); }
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
      const rawSid = String(parsed.searchParams.get('sid') || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
      const ch = getCh(rawSid ? `${pin}:${rawSid}` : pin);
      if (req.socket && req.socket.setNoDelay) req.socket.setNoDelay(true);
      res.writeHead(200, {
        'Content-Type': 'multipart/x-mixed-replace; boundary=aircastframe',
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Pragma': 'no-cache',
        'Connection': 'keep-alive',
        ...CORS_HEADERS,
      });
      if (typeof res.flushHeaders === 'function') res.flushHeaders();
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
      const rawSid = String(parsed.searchParams.get('sid') || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
      const ch = getCh(rawSid ? `${pin}:${rawSid}` : pin);
      if (req.socket && req.socket.setNoDelay) req.socket.setNoDelay(true);
      res.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Pragma': 'no-cache',
        'Connection': 'keep-alive',
        ...CORS_HEADERS,
        'X-Audio-Sample-Rate': String(ch.sampleRate),
        'X-Audio-Channels': String(ch.channels),
        'Access-Control-Expose-Headers': 'X-Audio-Sample-Rate, X-Audio-Channels',
      });
      if (typeof res.flushHeaders === 'function') res.flushHeaders();
      ch.audioClients.add(res);
      req.on('close', () => {
        ch.audioClients.delete(res);
      });
      return;
    }

    if (p === '/api/mirror/volume') {
      const pin = normalizePin(parsed.searchParams.get('pin'));
      if (!pin) {
        sendJson(res, 400, { error: 'Invalid PIN' });
        return;
      }
      const volNum = Number(parsed.searchParams.get('volume'));
      const volume = Number.isFinite(volNum) ? Math.max(0, Math.min(100, Math.round(volNum))) : 100;
      const muted = parsed.searchParams.get('muted') === '1' || parsed.searchParams.get('muted') === 'true';
      const room = rooms.get(pin);
      sendWs(room && room.receiver, { type: 'mirror:volume', pin, volume, muted });
      sendJson(res, 200, { ok: true, volume, muted });
      return;
    }

    if (p === '/api/mirror/stop') {
      const pin = normalizePin(parsed.searchParams.get('pin'));
      const rawSid = String(parsed.searchParams.get('sid') || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
      const by = parsed.searchParams.get('by') || 'sender';
      if (pin) {
        const keys = rawSid
          ? [`${pin}:${rawSid}`]
          : Array.from(channels.keys()).filter((k) => k === pin || k.startsWith(`${pin}:`));
        for (const k of keys) {
          cleanupChannel(k, rawSid ? 'sender' : by);
        }
        if (!rawSid && by === 'receiver') {
          stoppedUntil.set(pin, Date.now() + 2500);
        } else if (!rawSid) {
          stoppedUntil.delete(pin);
        }
        const room = rooms.get(pin);
        sendWs(room && room.receiver, {
          type: 'mirror:stopped',
          pin,
          senderId: rawSid || undefined,
        });
      }
      if (!rawSid) dlna.setTransportStopped();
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
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;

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
          } else if (t === 'mirror:volume') {
            const m = socketMeta.get(sock);
            if (!m || m.role !== 'sender') continue;
            const room = rooms.get(m.pin);
            if (!room || !room.receiver) continue;
            const volNum = Number(msg.volume);
            const volume = Number.isFinite(volNum) ? Math.max(0, Math.min(100, Math.round(volNum))) : 100;
            const muted = Boolean(msg.muted);
            sendWs(room.receiver, { type: 'mirror:volume', pin: m.pin, volume, muted });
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

  // UDP discovery listener + broadcaster + automatic USB/Gateway/ADB scanner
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

    // Run immediately on launch, then every 800ms for instant ADB-only USB-A ↔ USB-C plug-and-play
    scanUsbAndGateways().catch(() => {});
    usbTimer = setInterval(() => {
      scanUsbAndGateways().catch(() => {});
    }, ADB_POLL_INTERVAL_MS);
  }

  function start() {
    return new Promise((resolve) => {
      const tryListen = (port, host) => {
        const onErr = () => {
          if (port !== 0) {
            tryListen(0, host);
          } else if (host !== '127.0.0.1') {
            tryListen(0, '127.0.0.1');
          } else {
            resolve(0);
          }
        };
        server.once('error', onErr);
        server.listen(port, host, () => {
          server.removeListener('error', onErr);
          const addr = server.address();
          activePort = addr && typeof addr === 'object' ? addr.port : preferredPort;
          startUdpDiscovery();
          dlna.start();
          resolve(activePort);
        });
      };
      tryListen(preferredPort, '0.0.0.0');
    });
  }

  function stop() {
    if (beaconTimer) clearInterval(beaconTimer);
    if (usbTimer) clearInterval(usbTimer);
    try { adbInput.stop(); } catch {}
    try { dlna.stop(); } catch {}
    try { udpSocket && udpSocket.close(); } catch {}
    for (const pin of Array.from(channels.keys())) cleanupChannel(pin, 'sender');
    try { server.close(); } catch {}
  }

  function getControlUrlFor(targetBase) {
    try {
      const u = new URL(String(targetBase || ''));
      const host = u.hostname;
      if (host === '127.0.0.1' || host === 'localhost' || (lastAdbSerial && u.port === '3001')) {
        return `http://127.0.0.1:${activePort}/api/input`;
      }
      const ips = getLocalAddresses();
      if (ips.length === 0) {
        return `http://127.0.0.1:${activePort}/api/input`;
      }
      const parts = host.split('.');
      if (parts.length === 4) {
        const prefix = `${parts[0]}.${parts[1]}.${parts[2]}.`;
        const match = ips.find((ip) => ip.startsWith(prefix));
        if (match) return `http://${match}:${activePort}/api/input`;
      }
      if (ips.length > 0) return `http://${ips[0]}:${activePort}/api/input`;
    } catch {}
    return `http://127.0.0.1:${activePort}/api/input`;
  }

  return {
    start,
    stop,
    getPort: () => activePort,
    getPeers: getPeersList,
    scanUsb: scanUsbAndGateways,
    getUsbAdbState,
    swapUsbDirection,
    launchTabletApp,
    getControlUrlFor,
    updateDiscoveryInfo,
  };
}

module.exports = { createAirCastServer, parseAdbDevices };
