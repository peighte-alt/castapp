const { contextBridge, ipcRenderer } = require('electron');

const hostArg = process.argv.find((a) => a.startsWith('--aircast-host='));
const hostName = hostArg
  ? decodeURIComponent(hostArg.slice('--aircast-host='.length))
  : 'Windows PC';

contextBridge.exposeInMainWorld('AirCastDesktop', {
  isDesktopApp: true,
  platform: process.platform,
  getDeviceName: () => hostName,
  getPeers: () => ipcRenderer.invoke('aircast:get-peers'),
  scanUsb: () => ipcRenderer.invoke('aircast:scan-usb'),
  createDesktopShortcut: () => ipcRenderer.invoke('aircast:create-shortcut'),
  updateDiscoveryInfo: (name, deviceType, pin) =>
    ipcRenderer.send('aircast:update-discovery', { name, deviceType, pin }),
  openExternal: (url) => ipcRenderer.send('aircast:open-external', url),
});
