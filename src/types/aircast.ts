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
      setKeepScreenOn: (enabled: boolean) => void;
      openSystemCastSettings?: () => boolean;
    };
  }
}
