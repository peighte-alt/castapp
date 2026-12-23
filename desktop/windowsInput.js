const { spawn } = require('node:child_process');

// Persistent hidden PowerShell Win32 mouse/touch injector (zero native Node addons, <1ms latency).
const PS_SCRIPT = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class ACInput {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, int dx, int dy, int dwData, UIntPtr dwExtraInfo);
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int nIndex);
  public const uint LEFTDOWN = 0x0002;
  public const uint LEFTUP = 0x0004;
  public const uint RIGHTDOWN = 0x0008;
  public const uint RIGHTUP = 0x0010;
  public const uint WHEEL = 0x0800;
}
"@
while ($null -ne ($line = [Console]::In.ReadLine())) {
  if ($line.Length -eq 0) { continue }
  $parts = $line.Split(' ')
  $cmd = $parts[0]
  try {
    if ($cmd -eq 'q') { break }
    if ($cmd -eq 'move' -and $parts.Length -ge 3) {
      [ACInput]::SetCursorPos([int]$parts[1], [int]$parts[2]) | Out-Null
    } elseif ($cmd -eq 'down' -and $parts.Length -ge 3) {
      [ACInput]::SetCursorPos([int]$parts[1], [int]$parts[2]) | Out-Null
      [ACInput]::mouse_event([ACInput]::LEFTDOWN, 0, 0, 0, [UIntPtr]::Zero)
    } elseif ($cmd -eq 'up' -and $parts.Length -ge 3) {
      [ACInput]::SetCursorPos([int]$parts[1], [int]$parts[2]) | Out-Null
      [ACInput]::mouse_event([ACInput]::LEFTUP, 0, 0, 0, [UIntPtr]::Zero)
    } elseif ($cmd -eq 'click' -and $parts.Length -ge 3) {
      [ACInput]::SetCursorPos([int]$parts[1], [int]$parts[2]) | Out-Null
      [ACInput]::mouse_event([ACInput]::LEFTDOWN, 0, 0, 0, [UIntPtr]::Zero)
      [ACInput]::mouse_event([ACInput]::LEFTUP, 0, 0, 0, [UIntPtr]::Zero)
    } elseif ($cmd -eq 'dblclick' -and $parts.Length -ge 3) {
      [ACInput]::SetCursorPos([int]$parts[1], [int]$parts[2]) | Out-Null
      [ACInput]::mouse_event([ACInput]::LEFTDOWN, 0, 0, 0, [UIntPtr]::Zero)
      [ACInput]::mouse_event([ACInput]::LEFTUP, 0, 0, 0, [UIntPtr]::Zero)
      [ACInput]::mouse_event([ACInput]::LEFTDOWN, 0, 0, 0, [UIntPtr]::Zero)
      [ACInput]::mouse_event([ACInput]::LEFTUP, 0, 0, 0, [UIntPtr]::Zero)
    } elseif ($cmd -eq 'rightclick' -and $parts.Length -ge 3) {
      [ACInput]::SetCursorPos([int]$parts[1], [int]$parts[2]) | Out-Null
      [ACInput]::mouse_event([ACInput]::RIGHTDOWN, 0, 0, 0, [UIntPtr]::Zero)
      [ACInput]::mouse_event([ACInput]::RIGHTUP, 0, 0, 0, [UIntPtr]::Zero)
    } elseif ($cmd -eq 'scroll' -and $parts.Length -ge 2) {
      [ACInput]::mouse_event([ACInput]::WHEEL, 0, 0, [int]$parts[1], [UIntPtr]::Zero)
    }
  } catch {}
}
`;

function clamp01(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0.5;
  if (n < 0) return 0;
  if (n > 1) return 1;
  return n;
}

function createWindowsInput() {
  let proc = null;
  let enabled = process.platform === 'win32';
  let getBounds = () => ({ x: 0, y: 0, width: 1920, height: 1080 });

  function ensureProcess() {
    if (process.platform !== 'win32') return null;
    if (proc && !proc.killed && proc.stdin && proc.stdin.writable) return proc;
    try {
      proc = spawn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-Command', PS_SCRIPT],
        { windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'] }
      );
      proc.on('exit', () => { proc = null; });
      proc.on('error', () => { proc = null; });
      if (proc.stdin) proc.stdin.on('error', () => {});
    } catch {
      proc = null;
    }
    return proc;
  }

  function sendLine(line) {
    const p = ensureProcess();
    if (!p || !p.stdin || !p.stdin.writable) return false;
    try {
      p.stdin.write(`${line}\n`);
      return true;
    } catch {
      return false;
    }
  }

  function handleEvent(evt) {
    if (!enabled || !evt || typeof evt !== 'object') return false;
    const action = String(evt.action || '');
    const bounds = getBounds() || { x: 0, y: 0, width: 1920, height: 1080 };
    const x = Math.round(Number(bounds.x || 0) + clamp01(evt.nx) * Math.max(1, Number(bounds.width || 1920)));
    const y = Math.round(Number(bounds.y || 0) + clamp01(evt.ny) * Math.max(1, Number(bounds.height || 1080)));

    if (action === 'move' || action === 'down' || action === 'up' || action === 'click' || action === 'dblclick' || action === 'rightclick') {
      return sendLine(`${action} ${x} ${y}`);
    }
    if (action === 'scroll') {
      const dyRaw = Number(evt.dy || 0);
      if (!Number.isFinite(dyRaw) || dyRaw === 0) return false;
      const wheel = Math.max(-1200, Math.min(1200, Math.round(dyRaw)));
      return sendLine(`scroll ${wheel}`);
    }
    return false;
  }

  function setBoundsProvider(fn) {
    if (typeof fn === 'function') getBounds = fn;
  }

  function setEnabled(val) {
    enabled = Boolean(val) && process.platform === 'win32';
  }

  function stop() {
    if (proc && proc.stdin && proc.stdin.writable) {
      try { proc.stdin.write('q\n'); } catch {}
    }
    try { proc && proc.kill(); } catch {}
    proc = null;
  }

  return {
    isSupported: () => process.platform === 'win32',
    isEnabled: () => enabled,
    setEnabled,
    setBoundsProvider,
    handleEvent,
    stop,
  };
}

module.exports = { createWindowsInput };
