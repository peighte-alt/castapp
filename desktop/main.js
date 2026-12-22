const { app, BrowserWindow, desktopCapturer, dialog, ipcMain, session, shell } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createAirCastServer } = require('./server');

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
let localServer = null;

const LOCAL_LAN_USB_URL_RE =
  /^http:\/\/(127\.0\.0\.1:3001|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3})(:\d+)?\//i;

function createWindow(port) {
  const iconPath = path.join(__dirname, 'icon.png');
  const winOpts = {
    width: 1080,
    height: 740,
    minWidth: 420,
    minHeight: 520,
    show: true,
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
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    try {
      // Allow media capture automatically for 1-click PC -> Phone/TV screen + system audio casting
      session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
        const allowed = ['media', 'mediaKeySystem', 'display-capture', 'fullscreen', 'clipboard-sanitized-write'];
        callback(allowed.includes(permission));
      });

      try {
        session.defaultSession.setDisplayMediaRequestHandler(
          (_request, callback) => {
            desktopCapturer
              .getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })
              .then((sources) => {
                if (sources && sources.length > 0) {
                  callback({ video: sources[0], audio: 'loopback' });
                } else {
                  callback({});
                }
              })
              .catch(() => callback({}));
          },
          { useSystemPicker: false }
        );
      } catch (err) {
        logError('setDisplayMediaRequestHandler', err);
      }

      // Use valid Chromium match pattern 'http://*/*' (wildcards inside IP octets throw synchronously and crash launch!)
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

      localServer = createAirCastServer({
        wwwDir: path.join(__dirname, 'www'),
        preferredPort: 3000,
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
          // For portable electron-builder exe, PORTABLE_EXECUTABLE_FILE is the real downloaded .exe path (not %TEMP%!).
          const targetExe = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
          const ok = shell.writeShortcutLink(shortcutPath, exists ? 'replace' : 'create', {
            target: targetExe,
            cwd: path.dirname(targetExe),
            description: 'AirCast TV Offline - Wireless & USB Screen Mirroring',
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
      ipcMain.handle('aircast:create-shortcut', () => createDesktopShortcut(true));
      ipcMain.on('aircast:update-discovery', (_evt, info) => {
        if (localServer) localServer.updateDiscoveryInfo(info);
      });
      ipcMain.on('aircast:open-external', (_evt, url) => {
        if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
          shell.openExternal(url).catch(() => {});
        }
      });

      createWindow(port);

      app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0 && localServer) {
          createWindow(localServer.getPort());
        }
      });
    } catch (err) {
      showFatalError('AirCast PC Startup Error', err);
      app.quit();
    }
  });

  app.on('before-quit', () => {
    if (localServer) {
      localServer.stop();
      localServer = null;
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
