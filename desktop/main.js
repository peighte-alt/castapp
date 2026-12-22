const { app, BrowserWindow, desktopCapturer, ipcMain, session, shell } = require('electron');
const os = require('node:os');
const path = require('node:path');
const { createAirCastServer } = require('./server');

app.commandLine.appendSwitch('disable-features', 'WebRtcHideLocalIpsWithMdns');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

let mainWindow = null;
let localServer = null;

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
}

function createWindow(port) {
  const iconPath = path.join(__dirname, 'icon.png');
  mainWindow = new BrowserWindow({
    width: 1080,
    height: 740,
    minWidth: 420,
    minHeight: 520,
    backgroundColor: '#090C12',
    title: 'AirCast TV Offline',
    icon: iconPath,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      additionalArguments: [`--aircast-host=${encodeURIComponent(os.hostname() || 'Windows PC')}`],
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });

  mainWindow.loadURL(`http://127.0.0.1:${port}/`);
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(async () => {
  // Allow media capture automatically for 1-click PC -> Phone/TV screen + system audio casting
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    const allowed = ['media', 'mediaKeySystem', 'display-capture', 'fullscreen', 'clipboard-sanitized-write'];
    callback(allowed.includes(permission));
  });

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

  localServer = createAirCastServer({
    wwwDir: path.join(__dirname, 'www'),
    preferredPort: 3000,
  });
  const port = await localServer.start();

  ipcMain.handle('aircast:get-peers', () => (localServer ? localServer.getPeers() : []));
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
