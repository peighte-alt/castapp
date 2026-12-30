const { spawn } = require('node:child_process');

// Whitelisted Win32 virtual-key codes for safe keyboard & hotkey injection.
const VK_MAP = {
  enter: 0x0d,
  backspace: 0x08,
  tab: 0x09,
  esc: 0x1b,
  space: 0x20,
  delete: 0x2e,
  home: 0x24,
  end: 0x23,
  pgup: 0x21,
  pgdn: 0x22,
  left: 0x25,
  up: 0x26,
  right: 0x27,
  down: 0x28,
  win: 0x5b,
  f1: 0x70,
  f2: 0x71,
  f4: 0x73,
  f5: 0x74,
  f11: 0x7a,
  f12: 0x7b,
};

// Whitelisted modifier+key combos (array of VK hex codes pressed in order, released in reverse).
const HOTKEY_MAP = {
  alttab: [0x12, 0x09], // Alt + Tab
  altf4: [0x12, 0x73], // Alt + F4
  ctrlc: [0x11, 0x43], // Ctrl + C
  ctrlv: [0x11, 0x56], // Ctrl + V
  ctrlx: [0x11, 0x58], // Ctrl + X
  ctrlz: [0x11, 0x5a], // Ctrl + Z
  ctrla: [0x11, 0x41], // Ctrl + A
  ctrls: [0x11, 0x53], // Ctrl + S
  wind: [0x5b, 0x44], // Win + D (Desktop)
  wine: [0x5b, 0x45], // Win + E (File Explorer)
  winr: [0x5b, 0x52], // Win + R (Run)
  winp: [0x5b, 0x50], // Win + P (Display mode)
  winx: [0x5b, 0x58], // Win + X (Power menu)
  winl: [0x5b, 0x4c], // Win + L (Lock)
  taskmgr: [0x11, 0x10, 0x1b], // Ctrl + Shift + Esc
  winshift: [0x5b, 0x10, 0x53], // Win + Shift + S (Snip)
};

// Persistent hidden PowerShell Win32 mouse + trackpad + keyboard + Unicode SendInput injector.
// Zero native Node addons, <1ms latency, supports Khmer & English Unicode via base64 UTF-8.
const PS_SCRIPT = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class ACInput {
  [StructLayout(LayoutKind.Sequential)]
  public struct POINT { public int X; public int Y; }

  [StructLayout(LayoutKind.Sequential)]
  public struct MOUSEINPUT {
    public int dx;
    public int dy;
    public uint mouseData;
    public uint dwFlags;
    public uint time;
    public IntPtr dwExtraInfo;
  }

  [StructLayout(LayoutKind.Sequential)]
  public struct KEYBDINPUT {
    public ushort wVk;
    public ushort wScan;
    public uint dwFlags;
    public uint time;
    public IntPtr dwExtraInfo;
  }

  [StructLayout(LayoutKind.Sequential)]
  public struct HARDWAREINPUT {
    public uint uMsg;
    public ushort wParamL;
    public ushort wParamH;
  }

  [StructLayout(LayoutKind.Explicit)]
  public struct InputUnion {
    [FieldOffset(0)] public MOUSEINPUT mi;
    [FieldOffset(0)] public KEYBDINPUT ki;
    [FieldOffset(0)] public HARDWAREINPUT hi;
  }

  [StructLayout(LayoutKind.Sequential)]
  public struct INPUT {
    public uint type;
    public InputUnion U;
  }

  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT lpPoint);
  [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, int dx, int dy, int dwData, UIntPtr dwExtraInfo);
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
  [DllImport("user32.dll", SetLastError = true)] public static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);

  public const uint LEFTDOWN = 0x0002;
  public const uint LEFTUP = 0x0004;
  public const uint RIGHTDOWN = 0x0008;
  public const uint RIGHTUP = 0x0010;
  public const uint WHEEL = 0x0800;
  public const uint KEYUP = 0x0002;
  public const uint UNICODE = 0x0004;
  public const uint INPUT_KEYBOARD = 1;

  public static void MoveRel(int dx, int dy) {
    POINT pt;
    if (GetCursorPos(out pt)) {
      SetCursorPos(pt.X + dx, pt.Y + dy);
    }
  }

  public static void ClickHere(int mode) {
    if (mode == 2) {
      mouse_event(LEFTDOWN, 0, 0, 0, UIntPtr.Zero);
      mouse_event(LEFTUP, 0, 0, 0, UIntPtr.Zero);
      mouse_event(LEFTDOWN, 0, 0, 0, UIntPtr.Zero);
      mouse_event(LEFTUP, 0, 0, 0, UIntPtr.Zero);
    } else if (mode == 3) {
      mouse_event(RIGHTDOWN, 0, 0, 0, UIntPtr.Zero);
      mouse_event(RIGHTUP, 0, 0, 0, UIntPtr.Zero);
    } else if (mode == 4) {
      mouse_event(LEFTDOWN, 0, 0, 0, UIntPtr.Zero);
    } else if (mode == 5) {
      mouse_event(LEFTUP, 0, 0, 0, UIntPtr.Zero);
    } else {
      mouse_event(LEFTDOWN, 0, 0, 0, UIntPtr.Zero);
      mouse_event(LEFTUP, 0, 0, 0, UIntPtr.Zero);
    }
  }

  public static void PressVk(byte vk) {
    keybd_event(vk, 0, 0, UIntPtr.Zero);
    keybd_event(vk, 0, KEYUP, UIntPtr.Zero);
  }

  public static void PressCombo(byte[] vks) {
    for (int i = 0; i < vks.Length; i++) {
      keybd_event(vks[i], 0, 0, UIntPtr.Zero);
    }
    for (int i = vks.Length - 1; i >= 0; i--) {
      keybd_event(vks[i], 0, KEYUP, UIntPtr.Zero);
    }
  }

  public static void TypeUnicode(string text) {
    if (string.IsNullOrEmpty(text)) return;
    INPUT[] inputs = new INPUT[2];
    int size = Marshal.SizeOf(typeof(INPUT));
    for (int i = 0; i < text.Length; i++) {
      ushort ch = text[i];
      inputs[0].type = INPUT_KEYBOARD;
      inputs[0].U.ki.wVk = 0;
      inputs[0].U.ki.wScan = ch;
      inputs[0].U.ki.dwFlags = UNICODE;
      inputs[0].U.ki.time = 0;
      inputs[0].U.ki.dwExtraInfo = IntPtr.Zero;

      inputs[1].type = INPUT_KEYBOARD;
      inputs[1].U.ki.wVk = 0;
      inputs[1].U.ki.wScan = ch;
      inputs[1].U.ki.dwFlags = UNICODE | KEYUP;
      inputs[1].U.ki.time = 0;
      inputs[1].U.ki.dwExtraInfo = IntPtr.Zero;

      SendInput(2, inputs, size);
    }
  }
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
    } elseif ($cmd -eq 'moverel' -and $parts.Length -ge 3) {
      [ACInput]::MoveRel([int]$parts[1], [int]$parts[2])
    } elseif ($cmd -eq 'down' -and $parts.Length -ge 3) {
      [ACInput]::SetCursorPos([int]$parts[1], [int]$parts[2]) | Out-Null
      [ACInput]::mouse_event([ACInput]::LEFTDOWN, 0, 0, 0, [UIntPtr]::Zero)
    } elseif ($cmd -eq 'up' -and $parts.Length -ge 3) {
      [ACInput]::SetCursorPos([int]$parts[1], [int]$parts[2]) | Out-Null
      [ACInput]::mouse_event([ACInput]::LEFTUP, 0, 0, 0, [UIntPtr]::Zero)
    } elseif ($cmd -eq 'click' -and $parts.Length -ge 3) {
      [ACInput]::SetCursorPos([int]$parts[1], [int]$parts[2]) | Out-Null
      [ACInput]::ClickHere(1)
    } elseif ($cmd -eq 'dblclick' -and $parts.Length -ge 3) {
      [ACInput]::SetCursorPos([int]$parts[1], [int]$parts[2]) | Out-Null
      [ACInput]::ClickHere(2)
    } elseif ($cmd -eq 'rightclick' -and $parts.Length -ge 3) {
      [ACInput]::SetCursorPos([int]$parts[1], [int]$parts[2]) | Out-Null
      [ACInput]::ClickHere(3)
    } elseif ($cmd -eq 'clickhere') {
      [ACInput]::ClickHere(1)
    } elseif ($cmd -eq 'dblclickhere') {
      [ACInput]::ClickHere(2)
    } elseif ($cmd -eq 'rightclickhere') {
      [ACInput]::ClickHere(3)
    } elseif ($cmd -eq 'downhere') {
      [ACInput]::ClickHere(4)
    } elseif ($cmd -eq 'uphere') {
      [ACInput]::ClickHere(5)
    } elseif ($cmd -eq 'scroll' -and $parts.Length -ge 2) {
      [ACInput]::mouse_event([ACInput]::WHEEL, 0, 0, [int]$parts[1], [UIntPtr]::Zero)
    } elseif ($cmd -eq 'vk' -and $parts.Length -ge 2) {
      [ACInput]::PressVk([byte]([int]$parts[1]))
    } elseif ($cmd -eq 'combo' -and $parts.Length -ge 2) {
      $arr = New-Object byte[] ($parts.Length - 1)
      for ($i = 1; $i -lt $parts.Length; $i++) { $arr[$i - 1] = [byte]([int]$parts[$i]) }
      [ACInput]::PressCombo($arr)
    } elseif ($cmd -eq 'typeb64' -and $parts.Length -ge 2) {
      $bytes = [Convert]::FromBase64String($parts[1])
      $txt = [System.Text.Encoding]::UTF8.GetString($bytes)
      [ACInput]::TypeUnicode($txt)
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

function clampInt(val, min, max) {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n)) return 0;
  if (n < min) return min;
  if (n > max) return max;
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

    // Cursor-relative virtual trackpad actions (ideal on phones when PC screen is broken)
    if (action === 'moverel') {
      const dx = clampInt(evt.dx, -400, 400);
      const dy = clampInt(evt.dy, -400, 400);
      if (dx === 0 && dy === 0) return true;
      return sendLine(`moverel ${dx} ${dy}`);
    }
    if (
      action === 'clickhere' ||
      action === 'dblclickhere' ||
      action === 'rightclickhere' ||
      action === 'downhere' ||
      action === 'uphere'
    ) {
      return sendLine(action);
    }

    // Keyboard & Unicode typing (safe base64 UTF-8 -> Win32 KEYEVENTF_UNICODE)
    if (action === 'type') {
      const rawText = typeof evt.text === 'string' ? evt.text : '';
      if (!rawText) return false;
      const clipped = rawText.slice(0, 512);
      const b64 = Buffer.from(clipped, 'utf8').toString('base64');
      return sendLine(`typeb64 ${b64}`);
    }

    if (action === 'key') {
      const keyName = String(evt.key || '').toLowerCase();
      const vk = VK_MAP[keyName];
      if (!vk) return false;
      return sendLine(`vk ${vk}`);
    }

    if (action === 'hotkey') {
      const comboName = String(evt.combo || '').toLowerCase();
      const seq = HOTKEY_MAP[comboName];
      if (!seq || !seq.length) return false;
      return sendLine(`combo ${seq.join(' ')}`);
    }

    // Scroll wheel
    if (action === 'scroll') {
      const dyRaw = Number(evt.dy || 0);
      if (!Number.isFinite(dyRaw) || dyRaw === 0) return false;
      const wheel = clampInt(dyRaw, -1200, 1200);
      return sendLine(`scroll ${wheel}`);
    }

    // Absolute pointer actions mapped to active captured monitor bounds
    if (
      action === 'move' ||
      action === 'down' ||
      action === 'up' ||
      action === 'click' ||
      action === 'dblclick' ||
      action === 'rightclick'
    ) {
      const bounds = getBounds() || { x: 0, y: 0, width: 1920, height: 1080 };
      const x = Math.round(Number(bounds.x || 0) + clamp01(evt.nx) * Math.max(1, Number(bounds.width || 1920)));
      const y = Math.round(Number(bounds.y || 0) + clamp01(evt.ny) * Math.max(1, Number(bounds.height || 1080)));
      return sendLine(`${action} ${x} ${y}`);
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
