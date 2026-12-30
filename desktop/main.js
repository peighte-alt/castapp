const { app, BrowserWindow, desktopCapturer, dialog, ipcMain, Menu, nativeImage, screen, session, shell, Tray } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { createAirCastServer } = require('./server');
const { createWindowsInput } = require('./windowsInput');

const LOG_FILE = path.join(os.tmpdir(), 'AirCast-PC-error.log');
function logError(context, err) {
  const detail = err && (err.stack || err.message) ? String(err.stack || err.message) : String(err);
  try {
    fs.appendFileSync(LOG_FILE, `[${new Date().toISOString()}] ${context}: ${detail}\n`);
  } catch {}
}

function showFatalError(title, err) {
  logError(title, err);
  const msg = err && err.message ? String(err.message) : String(err);
  try {
    dialog.showErrorBox(title, `${msg}\n\nLog: ${LOG_FILE}`);
  } catch {}
}

process.on('uncaughtException', (err) => {
  showFatalError('AirCast PC Error', err);
});

process.on('unhandledRejection', (err) => {
  logError('unhandledRejection', err);
});

app.commandLine.appendSwitch('disable-features', 'WebRtcHideLocalIpsWithMdns');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

let mainWindow = null;
let tray = null;
let isQuitting = false;
let localServer = null;
let winInput = null;
let selectedSourceId = '';
let selectedDisplayBounds = null;
const START_HIDDEN = process.argv.includes('--hidden');

function getPrefsPath() {
  return path.join(app.getPath('userData'), 'aircast-prefs.json');
}

function readPrefs() {
  try {
    return JSON.parse(fs.readFileSync(getPrefsPath(), 'utf8')) || {};
  } catch {
    return {};
  }
}

function writePrefs(prefs) {
  try {
    fs.writeFileSync(getPrefsPath(), JSON.stringify(prefs, null, 2), 'utf8');
  } catch {}
}

function isAutoStartEnabled() {
  if (process.platform !== 'win32') return false;
  try {
    const prefs = readPrefs();
    if (typeof prefs.autoStart === 'boolean') return prefs.autoStart;
    return Boolean(app.getLoginItemSettings({ args: ['--hidden'] }).openAtLogin);
  } catch {
    return true;
  }
}

function isRescueEnabled() {
  if (process.platform !== 'win32') return false;
  try {
    const prefs = readPrefs();
    return prefs.rescueMode !== false;
  } catch {
    return true;
  }
}

function applyAutoStart(enabled) {
  if (process.platform !== 'win32') return false;
  const targetExe = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
  try {
    app.setLoginItemSettings({
      openAtLogin: Boolean(enabled),
      path: targetExe,
      args: ['--hidden'],
    });
    const prefs = readPrefs();
    prefs.autoStart = Boolean(enabled);
    writePrefs(prefs);
    return true;
  } catch (err) {
    logError('applyAutoStart', err);
    return false;
  }
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    if (localServer) createWindow(localServer.getPort(), false);
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function rebuildTrayMenu() {
  if (!tray) return;
  const autoStart = isAutoStartEnabled();
  const menu = Menu.buildFromTemplate([
    { label: 'AirCast PC (USB Ready)', enabled: false },
    { type: 'separator' },
    { label: 'Open AirCast PC', click: () => showMainWindow() },
    {
      label: 'Swap PC ⇄ Tablet',
      click: () => {
        if (localServer && localServer.swapUsbDirection) {
          localServer.swapUsbDirection('toggle').catch(() => {});
        }
      },
    },
    {
      label: 'Open Wireless Display (Miracast)',
      enabled: process.platform === 'win32',
      click: () => {
        shell.openExternal('ms-settings:projecting-to-this-pc').catch(() => {
          shell.openExternal('ms-settings:displays').catch(() => {});
        });
      },
    },
    {
      label: 'Broken-Screen Rescue (Full Control)',
      type: 'checkbox',
      checked: isRescueEnabled(),
      enabled: process.platform === 'win32',
      click: (item) => {
        const next = Boolean(item.checked);
        const prefs = readPrefs();
        prefs.rescueMode = next;
        writePrefs(prefs);
        if (winInput) winInput.setEnabled(next);
        rebuildTrayMenu();
      },
    },
    { type: 'separator' },
    {
      label: 'Start with Windows (Tray)',
      type: 'checkbox',
      checked: autoStart,
      enabled: process.platform === 'win32',
      click: (item) => {
        applyAutoStart(Boolean(item.checked));
        rebuildTrayMenu();
      },
    },
    { type: 'separator' },
    {
      label: 'Quit AirCast PC',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
}

function createTray() {
  if (tray) return;
  try {
    const iconPath = path.join(__dirname, 'icon.png');
    let icon = fs.existsSync(iconPath) ? nativeImage.createFromPath(iconPath) : nativeImage.createEmpty();
    if (!icon.isEmpty() && process.platform === 'win32') {
      icon = icon.resize({ width: 16, height: 16 });
    }
    tray = new Tray(icon);
    tray.setToolTip('AirCast PC — USB Ready');
    tray.on('click', () => showMainWindow());
    tray.on('double-click', () => showMainWindow());
    rebuildTrayMenu();
  } catch (err) {
    logError('createTray', err);
  }
}

const LOCAL_LAN_USB_URL_RE =
  /^http:\/\/(127\.0\.0\.1:3001|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3})(:\d+)?\//i;

function getDisplayListWithBounds() {
  return desktopCapturer
    .getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })
    .then((sources) => {
      const displays = screen.getAllDisplays();
      return sources.map((src, idx) => {
        const matched =
          displays.find((d) => String(d.id) === String(src.display_id)) || displays[idx] || screen.getPrimaryDisplay();
        const b = matched ? matched.bounds : { x: 0, y: 0, width: 1920, height: 1080 };
        const scale = matched ? matched.scaleFactor || 1 : 1;
        return {
          id: src.id,
          name: src.name || `Display ${idx + 1}`,
          width: Math.round(b.width * scale),
          height: Math.round(b.height * scale),
          bounds: b,
        };
      });
    })
    .catch(() => []);
}

function createWindow(port, showImmediately = true) {
  const iconPath = path.join(__dirname, 'icon.png');
  const winOpts = {
    width: 1080,
    height: 740,
    minWidth: 420,
    minHeight: 520,
    show: showImmediately,
    backgroundColor: '#090C12',
    title: 'AirCast TV Offline',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      additionalArguments: [`--aircast-host=${encodeURIComponent(os.hostname() || 'Windows PC')}`],
    },
  };
  if (fs.existsSync(iconPath)) {
    winOpts.icon = iconPath;
  }

  mainWindow = new BrowserWindow(winOpts);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });

  const targetUrl = `http://127.0.0.1:${port}/`;
  let retried = false;
  mainWindow.webContents.on('did-fail-load', (_evt, errorCode, errorDesc) => {
    logError('did-fail-load', `${errorCode} ${errorDesc} (${targetUrl})`);
    if (!retried && mainWindow && !mainWindow.isDestroyed()) {
      retried = true;
      setTimeout(() => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.loadURL(targetUrl).catch(() => {});
        }
      }, 600);
    }
  });

  mainWindow.loadURL(targetUrl).catch((err) => showFatalError('AirCast PC Load Error', err));
  mainWindow.on('close', (evt) => {
    if (!isQuitting && tray) {
      evt.preventDefault();
      mainWindow.hide();
    }
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showMainWindow();
  });

  app.whenReady().then(async () => {
    try {
      session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
        const allowed = ['media', 'mediaKeySystem', 'display-capture', 'fullscreen', 'clipboard-sanitized-write'];
        callback(allowed.includes(permission));
      });

      winInput = createWindowsInput();
      winInput.setEnabled(isRescueEnabled());
      winInput.setBoundsProvider(() => selectedDisplayBounds || screen.getPrimaryDisplay().bounds);

      try {
        session.defaultSession.setDisplayMediaRequestHandler(
          (_request, callback) => {
            desktopCapturer
              .getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })
              .then((sources) => {
                if (!sources || sources.length === 0) {
                  callback({});
                  return;
                }
                const chosen =
                  (selectedSourceId && sources.find((s) => s.id === selectedSourceId)) || sources[0];
                const displays = screen.getAllDisplays();
                const matched =
                  displays.find((d) => String(d.id) === String(chosen.display_id)) ||
                  screen.getPrimaryDisplay();
                selectedDisplayBounds = matched ? matched.bounds : null;
                callback({ video: chosen, audio: 'loopback' });
              })
              .catch(() => callback({}));
          },
          { useSystemPicker: false }
        );
      } catch (err) {
        logError('setDisplayMediaRequestHandler', err);
      }

      // Use valid Chromium match pattern 'http://*/*' (wildcards inside IP octets throw synchronously!)
      try {
        session.defaultSession.webRequest.onHeadersReceived(
          { urls: ['http://*/*'] },
          (details, callback) => {
            if (!LOCAL_LAN_USB_URL_RE.test(details.url || '')) {
              callback({ responseHeaders: details.responseHeaders });
              return;
            }
            const headers = { ...(details.responseHeaders || {}) };
            for (const k of Object.keys(headers)) {
              if (k.toLowerCase().startsWith('access-control-')) delete headers[k];
            }
            headers['Access-Control-Allow-Origin'] = ['*'];
            headers['Access-Control-Allow-Methods'] = ['GET, POST, HEAD, OPTIONS'];
            headers['Access-Control-Allow-Headers'] = ['Content-Type'];
            headers['Access-Control-Allow-Private-Network'] = ['true'];
            callback({ responseHeaders: headers });
          }
        );
      } catch (err) {
        logError('onHeadersReceived', err);
      }

      async function selectDisplayById(sourceId) {
        selectedSourceId = String(sourceId || '');
        const list = await getDisplayListWithBounds();
        const found = list.find((d) => d.id === selectedSourceId) || list[0];
        selectedDisplayBounds = found ? found.bounds : null;
        return { ok: Boolean(found), selectedId: found ? found.id : '' };
      }

      async function runSystemRescueAction(cmd) {
        if (!isRescueEnabled()) return { ok: false, error: 'rescue_disabled' };
        if (process.platform !== 'win32') return { ok: false, error: 'win_only' };
        if (cmd === 'osk') {
          execFile('osk.exe', [], { windowsHide: false }, () => {});
          return { ok: true, cmd };
        }
        if (cmd === 'explorer') {
          execFile('explorer.exe', [], { windowsHide: false }, () => {});
          return { ok: true, cmd };
        }
        if (cmd === 'taskmgr') {
          return { ok: Boolean(winInput && winInput.handleEvent({ action: 'hotkey', combo: 'taskmgr' })), cmd };
        }
        if (cmd === 'settings') {
          await shell.openExternal('ms-settings:display').catch(() => {});
          return { ok: true, cmd };
        }
        if (cmd === 'lock') {
          execFile('rundll32.exe', ['user32.dll,LockWorkStation'], { windowsHide: true }, () => {});
          return { ok: true, cmd };
        }
        if (cmd === 'restart') {
          execFile('shutdown.exe', ['/r', '/t', '2'], { windowsHide: true }, () => {});
          return { ok: true, cmd };
        }
        if (cmd === 'shutdown') {
          execFile('shutdown.exe', ['/s', '/t', '2'], { windowsHide: true }, () => {});
          return { ok: true, cmd };
        }
        return { ok: false, error: 'unknown_cmd' };
      }

      localServer = createAirCastServer({
        wwwDir: path.join(__dirname, 'www'),
        preferredPort: 3000,
        onInputEvent: (evt) => (winInput ? winInput.handleEvent(evt) : false),
        onGetDisplays: async () => {
          const list = await getDisplayListWithBounds();
          return list.map(({ id, name, width, height }) => ({
            id,
            name,
            width,
            height,
            selected: selectedSourceId ? id === selectedSourceId : list[0] && id === list[0].id,
          }));
        },
        onSelectDisplay: selectDisplayById,
        onSystemAction: runSystemRescueAction,
      });
      const port = await localServer.start();
      if (!port) {
        throw new Error('Could not start local AirCast HTTP server on any port.');
      }

      function createDesktopShortcut(force = false) {
        if (process.platform !== 'win32') {
          return { ok: false, error: 'Windows only' };
        }
        try {
          const desktopDir = app.getPath('desktop');
          const shortcutPath = path.join(desktopDir, 'AirCast PC.lnk');
          const exists = fs.existsSync(shortcutPath);
          if (exists && !force) {
            return { ok: true, path: shortcutPath, existed: true };
          }
          const targetExe = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
          const ok = shell.writeShortcutLink(shortcutPath, exists ? 'replace' : 'create', {
            target: targetExe,
            cwd: path.dirname(targetExe),
            description: 'AirCast TV Offline - SuperDisplay-style USB & Wi-Fi Mirroring',
            icon: targetExe,
            iconIndex: 0,
          });
          return { ok: Boolean(ok), path: shortcutPath };
        } catch (err) {
          logError('createDesktopShortcut', err);
          return { ok: false, error: err && err.message ? String(err.message) : String(err) };
        }
      }

      if (process.platform === 'win32' && (process.env.PORTABLE_EXECUTABLE_FILE || app.isPackaged)) {
        createDesktopShortcut(false);
      }

      ipcMain.handle('aircast:get-peers', () => (localServer ? localServer.getPeers() : []));
      ipcMain.handle('aircast:scan-usb', () =>
        localServer ? localServer.scanUsb() : { connected: false, peers: [] }
      );
      ipcMain.handle('aircast:usb-adb-state', () =>
        localServer && localServer.getUsbAdbState
          ? localServer.getUsbAdbState()
          : { connected: false, adbFound: false, serial: '', deviceName: '' }
      );
      ipcMain.handle('aircast:usb-swap', (_evt, targetDir) =>
        localServer && localServer.swapUsbDirection
          ? localServer.swapUsbDirection(String(targetDir || 'toggle'))
          : { ok: false }
      );
      ipcMain.handle('aircast:usb-launch-tablet', () =>
        localServer && localServer.launchTabletApp
          ? localServer.launchTabletApp()
          : { ok: false }
      );
      ipcMain.handle('aircast:get-displays', async () => {
        const list = await getDisplayListWithBounds();
        return list.map(({ id, name, width, height }) => ({ id, name, width, height }));
      });
      ipcMain.handle('aircast:select-display', async (_evt, sourceId) => {
        selectedSourceId = String(sourceId || '');
        const list = await getDisplayListWithBounds();
        const found = list.find((d) => d.id === selectedSourceId) || list[0];
        selectedDisplayBounds = found ? found.bounds : null;
        return { ok: true, selectedId: found ? found.id : '' };
      });
      ipcMain.handle('aircast:get-control-url', (_evt, targetBase) =>
        localServer ? localServer.getControlUrlFor(targetBase) : ''
      );
      ipcMain.handle('aircast:set-touch-enabled', (_evt, enabled) => {
        if (winInput) winInput.setEnabled(Boolean(enabled));
        return { ok: true, enabled: winInput ? winInput.isEnabled() : false };
      });
      ipcMain.handle('aircast:create-shortcut', () => createDesktopShortcut(true));
      ipcMain.handle('aircast:open-wireless-display', async () => {
        if (process.platform !== 'win32') return false;
        try {
          await shell.openExternal('ms-settings:projecting-to-this-pc');
          return true;
        } catch {
          try {
            await shell.openExternal('ms-settings:displays');
            return true;
          } catch {
            return false;
          }
        }
      });
      ipcMain.handle('aircast:open-bluetooth', async () => {
        if (process.platform !== 'win32') return false;
        try {
          await shell.openExternal('ms-settings:bluetooth');
          return true;
        } catch {
          try {
            await shell.openExternal('ms-settings:connecteddevices');
            return true;
          } catch {
            return false;
          }
        }
      });
      ipcMain.handle('aircast:get-bluetooth-devices', async () => {
        if (process.platform !== 'win32') return [];
        return new Promise((resolve) => {
          execFile(
            'powershell.exe',
            [
              '-NoProfile',
              '-NonInteractive',
              '-Command',
              'Get-PnpDevice -Class Bluetooth -Status OK -ErrorAction SilentlyContinue | Select-Object -First 20 -ExpandProperty FriendlyName',
            ],
            { timeout: 3000, windowsHide: true },
            (err, stdout) => {
              if (err || !stdout) {
                resolve([]);
                return;
              }
              const list = Array.from(
                new Set(
                  String(stdout)
                    .split(/\r?\n/)
                    .map((s) => s.trim())
                    .filter((s) => s && !/^(microsoft bluetooth|bluetooth device|rfcomm)/i.test(s))
                )
              ).slice(0, 16);
              resolve(list);
            }
          );
        });
      });
      ipcMain.on('aircast:update-discovery', (_evt, info) => {
        if (localServer) localServer.updateDiscoveryInfo(info);
      });
      ipcMain.on('aircast:open-external', (_evt, url) => {
        if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
          shell.openExternal(url).catch(() => {});
        }
      });

      if (process.platform === 'win32' && (process.env.PORTABLE_EXECUTABLE_FILE || app.isPackaged)) {
        const prefs = readPrefs();
        if (typeof prefs.autoStart !== 'boolean') {
          applyAutoStart(true);
        }
      }
      createTray();
      createWindow(port, !START_HIDDEN);

      app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0 && localServer) {
          createWindow(localServer.getPort(), true);
        } else {
          showMainWindow();
        }
      });
    } catch (err) {
      showFatalError('AirCast PC Startup Error', err);
      app.quit();
    }
  });

  app.on('before-quit', () => {
    isQuitting = true;
    if (tray) {
      try { tray.destroy(); } catch {}
      tray = null;
    }
    if (winInput) {
      winInput.stop();
      winInput = null;
    }
    if (localServer) {
      localServer.stop();
      localServer = null;
    }
  });

  app.on('window-all-closed', () => {
    if (tray && !isQuitting) return;
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
