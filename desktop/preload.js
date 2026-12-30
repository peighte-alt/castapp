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
  getUsbAdbState: () => ipcRenderer.invoke('aircast:usb-adb-state'),
  swapUsbDirection: (targetDir) => ipcRenderer.invoke('aircast:usb-swap', targetDir),
  launchUsbTablet: () => ipcRenderer.invoke('aircast:usb-launch-tablet'),
  getDisplays: () => ipcRenderer.invoke('aircast:get-displays'),
  selectDisplay: (sourceId) => ipcRenderer.invoke('aircast:select-display', sourceId),
  getControlUrl: (targetBase) => ipcRenderer.invoke('aircast:get-control-url', targetBase),
  setTouchEnabled: (enabled) => ipcRenderer.invoke('aircast:set-touch-enabled', enabled),
  createDesktopShortcut: () => ipcRenderer.invoke('aircast:create-shortcut'),
  openWirelessDisplay: () => ipcRenderer.invoke('aircast:open-wireless-display'),
  openBluetooth: () => ipcRenderer.invoke('aircast:open-bluetooth'),
  getBluetoothDevices: () => ipcRenderer.invoke('aircast:get-bluetooth-devices'),
  updateDiscoveryInfo: (name, deviceType, pin) =>
    ipcRenderer.send('aircast:update-discovery', { name, deviceType, pin }),
  openExternal: (url) => ipcRenderer.send('aircast:open-external', url),
});
