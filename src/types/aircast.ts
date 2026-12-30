export type AppTab = 'receiver' | 'sender' | 'install';
export type Lang = 'km' | 'en';
export type DeviceType = 'computer' | 'phone' | 'tablet';
export type QualityPreset = 'fast' | 'hd' | 'saver';

export interface ActiveRoom {
  pin: string;
  name: string;
  busy: boolean;
  deviceType: string;
  createdAt: number;
}

export interface NetworkInfo {
  port: number;
  ips: string[];
  primaryOrigin: string;
  requestOrigin: string;
  activeReceivers: number;
}

export interface StreamStats {
  resolution: string;
  fps: number;
  latencyMs: number;
  bitrateMbps: string;
  audioEnabled: boolean;
}

export interface AndroidProjectConfig {
  appName: string;
  packageId: string;
  versionName: string;
  versionCode: number;
  serverUrl: string;
  launchMode: 'offline_embedded' | 'lan_server';
  orientation: 'sensorLandscape' | 'landscape' | 'fullSensor';
  autoStartOnBoot: boolean;
  keepScreenOn: boolean;
  allowCleartextLan: boolean;
  defaultReceiverMode: boolean;
}

export interface ToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'warning' | 'error';
}

export interface DiscoveredPeer {
  id: string;
  name: string;
  deviceType: string;
  ip?: string;
  port?: number;
  pin: string;
  serverUrl?: string;
  source: 'udp' | 'ws';
  busy?: boolean;
  usb?: boolean;
  transport?: string;
  serial?: string;
}

declare global {
  interface Window {
    AndroidTVBridge?: {
      isAndroidApp?: () => boolean;
      isAndroidTV: () => boolean;
      getDeviceName: () => string;
      getLocalIpAddress: () => string;
      getLocalServerPort?: () => number;
      isLocalServerRunning?: () => boolean;
      canNativeScreenCast?: () => boolean;
      isNativeScreenCasting?: () => boolean;
      startNativeScreenCast?: (
        serverUrl: string,
        pin: string,
        senderName: string,
        quality: string
      ) => boolean;
      stopNativeScreenCast?: () => boolean;
      setCastVolume?: (volume: number, muted: boolean) => void;
      updateDiscoveryInfo?: (name: string, deviceType: string, pin: string) => void;
      getDiscoveredPeersJson?: () => string;
      closeApp?: () => void;
      setKeepScreenOn: (enabled: boolean) => void;
      isImmersiveFullscreen?: () => boolean;
      setImmersiveFullscreen?: (enabled: boolean) => boolean;
      toggleSystemBars?: () => boolean;
      isUsbConnected?: () => boolean;
      getUsbDeviceName?: () => string;
      getPendingUsbAutoJson?: () => string;
      swapUsbToPc?: (pcUrl: string) => boolean;
      openUsbTetheringSettings?: () => boolean;
      savePcUsbLauncherToDownloads?: () => boolean;
      openSystemCastSettings?: () => boolean;
      openBluetoothSettings?: () => boolean;
      getBondedBluetoothDevicesJson?: () => string;
    };
    AirCastDesktop?: {
      isDesktopApp?: boolean;
      platform?: string;
      getDeviceName?: () => string;
      getPeers?: () => Promise<
        Array<{
          id: string;
          name: string;
          deviceType: string;
          ip: string;
          port: number;
          pin: string;
          serverUrl: string;
          usb?: boolean;
          transport?: string;
          serial?: string;
        }>
      >;
      scanUsb?: () => Promise<{
        connected: boolean;
        adbFound?: boolean;
        adbDevices?: string[];
        status?: 'ready' | 'unauthorized' | 'offline' | 'starting' | 'adb_missing' | 'app_starting' | 'debugging_off' | 'disconnected';
        cableDetected?: boolean;
        gateways?: string[];
        peers?: Array<{
          id: string;
          name: string;
          deviceType: string;
          ip: string;
          port: number;
          pin: string;
          serverUrl: string;
          usb?: boolean;
          transport?: string;
          serial?: string;
        }>;
      }>;
      getUsbAdbState?: () => Promise<{
        connected: boolean;
        adbFound?: boolean;
        adbDevices?: string[];
        serial?: string;
        deviceName?: string;
        pin?: string;
        serverUrl?: string;
        status?: 'ready' | 'unauthorized' | 'offline' | 'starting' | 'adb_missing' | 'app_starting' | 'debugging_off' | 'disconnected';
        cableDetected?: boolean;
      }>;
      swapUsbDirection?: (targetDir: 'pc-to-tablet' | 'tablet-to-pc' | 'toggle') => Promise<{
        ok: boolean;
        direction?: string;
      }>;
      launchUsbTablet?: () => Promise<{ ok: boolean; serial?: string }>;
      getDisplays?: () => Promise<Array<{ id: string; name: string; width: number; height: number }>>;
      selectDisplay?: (sourceId: string) => Promise<{ ok: boolean; selectedId?: string }>;
      getControlUrl?: (targetBase: string) => Promise<string>;
      setTouchEnabled?: (enabled: boolean) => Promise<{ ok: boolean; enabled?: boolean }>;
      createDesktopShortcut?: () => Promise<{ ok: boolean; path?: string; existed?: boolean; error?: string }>;
      openWirelessDisplay?: () => Promise<boolean>;
      openBluetooth?: () => Promise<boolean>;
      getBluetoothDevices?: () => Promise<string[]>;
      updateDiscoveryInfo?: (name: string, deviceType: string, pin: string) => void;
      openExternal?: (url: string) => void;
    };
  }
}
