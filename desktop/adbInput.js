const { spawn, execFile } = require('node:child_process');
const path = require('node:path');

const SAFE_SERIAL_RE = /^[A-Za-z0-9._:-]{1,128}$/;

function getAdbCwd(bin) {
  return bin && path.isAbsolute(bin) ? path.dirname(bin) : undefined;
}

function clamp01(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0.5;
  if (n < 0) return 0;
  if (n > 1) return 1;
  return n;
}

function clampInt(val, min, max) {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n)) return min;
  if (n < min) return min;
  if (n > max) return max;
  return n;
}

/**
 * Persistent hidden `adb -s <serial> shell` input injector for low-latency
 * PC mouse/drag/wheel/back control on an attached Android tablet/phone.
 * Avoids per-tap process spawn overhead (~150ms) and requires zero AccessibilityService setup.
 */
function createAdbInput(getAdbBin) {
  let proc = null;
  let activeSerial = '';
  let screenW = 1280;
  let screenH = 720;
  let downX = 0;
  let downY = 0;
  let downAt = 0;
  let isDown = false;
  let moved = false;

  function resolveAdb() {
    if (typeof getAdbBin === 'function') return getAdbBin() || 'adb';
    return 'adb';
  }

  function isValidSerial(serial) {
    return typeof serial === 'string' && SAFE_SERIAL_RE.test(serial);
  }

  function stop() {
    if (proc && proc.stdin && proc.stdin.writable) {
      try {
        proc.stdin.write('exit\n');
      } catch {}
    }
    try {
      if (proc) proc.kill();
    } catch {}
    proc = null;
    isDown = false;
    moved = false;
  }

  function setDevice(serial) {
    const clean = isValidSerial(serial) ? serial : '';
    if (clean === activeSerial) return;
    stop();
    activeSerial = clean;
    if (clean) {
      refreshScreenSize(clean);
    }
  }

  function refreshScreenSize(serial) {
    const target = isValidSerial(serial) ? serial : activeSerial;
    if (!target) return;
    try {
      const adbBin = resolveAdb();
      execFile(
        adbBin,
        ['-s', target, 'shell', 'wm', 'size'],
        { timeout: 2500, windowsHide: true, cwd: getAdbCwd(adbBin) },
        (err, stdout) => {
          if (err || !stdout) return;
          const text = String(stdout);
          const m =
            text.match(/Override size:\s*(\d+)x(\d+)/i) ||
            text.match(/Physical size:\s*(\d+)x(\d+)/i);
          if (m) {
            const w = clampInt(m[1], 240, 8192);
            const h = clampInt(m[2], 240, 8192);
            if (target === activeSerial) {
              screenW = w;
              screenH = h;
            }
          }
        }
      );
    } catch {}
  }

  function ensureShell() {
    if (!activeSerial || !isValidSerial(activeSerial)) return null;
    if (proc && !proc.killed && proc.stdin && proc.stdin.writable) return proc;
    try {
      const adbBin = resolveAdb();
      proc = spawn(adbBin, ['-s', activeSerial, 'shell'], {
        windowsHide: true,
        cwd: getAdbCwd(adbBin),
        stdio: ['pipe', 'ignore', 'ignore'],
      });
      proc.on('exit', () => {
        proc = null;
      });
      proc.on('error', () => {
        proc = null;
      });
      if (proc.stdin) proc.stdin.on('error', () => {});
    } catch {
      proc = null;
    }
    return proc;
  }

  function sendCommand(cmd) {
    const p = ensureShell();
    if (!p || !p.stdin || !p.stdin.writable) return false;
    try {
      p.stdin.write(`${cmd}\n`);
      return true;
    } catch {
      return false;
    }
  }

  function handleEvent(evt) {
    if (!activeSerial || !evt || typeof evt !== 'object') return false;
    const action = String(evt.action || '');

    if (action === 'key') {
      const code = clampInt(evt.code, 1, 300);
      return sendCommand(`input keyevent ${code}`);
    }

    if (action === 'rightclick' || action === 'back') {
      return sendCommand('input keyevent 4');
    }

    if (action === 'scroll') {
      const dyRaw = Number(evt.dy || 0);
      if (!Number.isFinite(dyRaw) || dyRaw === 0) return false;
      const cx = clampInt(screenW * clamp01(evt.nx ?? 0.5), 1, screenW - 1);
      const cy = clampInt(screenH * clamp01(evt.ny ?? 0.5), 1, screenH - 1);
      const dist = clampInt(Math.abs(dyRaw) * 0.45, 90, Math.round(screenH * 0.42));
      const y2 = dyRaw > 0
        ? clampInt(cy + dist, 1, screenH - 1)
        : clampInt(cy - dist, 1, screenH - 1);
      return sendCommand(`input swipe ${cx} ${cy} ${cx} ${y2} 120`);
    }

    const x = clampInt(clamp01(evt.nx) * screenW, 0, screenW - 1);
    const y = clampInt(clamp01(evt.ny) * screenH, 0, screenH - 1);

    if (action === 'down') {
      isDown = true;
      moved = false;
      downX = x;
      downY = y;
      downAt = Date.now();
      return true;
    }

    if (action === 'move') {
      if (!isDown) return true;
      if (Math.abs(x - downX) > 10 || Math.abs(y - downY) > 10) {
        moved = true;
      }
      return true;
    }

    if (action === 'up') {
      if (!isDown) return false;
      isDown = false;
      const elapsed = Math.max(40, Math.min(800, Date.now() - downAt));
      if (moved) {
        return sendCommand(`input swipe ${downX} ${downY} ${x} ${y} ${elapsed}`);
      }
      return sendCommand(`input tap ${x} ${y}`);
    }

    if (action === 'click') {
      return sendCommand(`input tap ${x} ${y}`);
    }

    if (action === 'dblclick') {
      return sendCommand(`input tap ${x} ${y} && input tap ${x} ${y}`);
    }

    return false;
  }

  return {
    setDevice,
    refreshScreenSize,
    handleEvent,
    getSize: () => ({ width: screenW, height: screenH }),
    getSerial: () => activeSerial,
    stop,
  };
}

module.exports = { createAdbInput };
