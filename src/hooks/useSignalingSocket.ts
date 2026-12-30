import { useCallback, useEffect, useRef, useState } from 'react';
import type { ActiveRoom } from '../types/aircast';

export interface SignalMessage {
  type: string;
  pin?: string;
  name?: string;
  role?: string;
  receiverName?: string;
  senderId?: string;
  senderName?: string;
  streamUrl?: string;
  audioUrl?: string;
  controlUrl?: string;
  hasAudio?: boolean;
  sampleRate?: number;
  channels?: number;
  url?: string;
  title?: string;
  mediaKind?: string;
  action?: string;
  volume?: number;
  muted?: boolean;
  payload?: unknown;
  rooms?: ActiveRoom[];
  message?: string;
  transport?: string;
  serial?: string;
  connected?: boolean;
  deviceName?: string;
  serverUrl?: string;
  status?: string;
  cableDetected?: boolean;
  selectedId?: string;
}

export function useSignalingSocket(onMessage: (msg: SignalMessage) => void) {
  const [connected, setConnected] = useState(false);
  const [rooms, setRooms] = useState<ActiveRoom[]>([]);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const messageHandlerRef = useRef(onMessage);
  const mountedRef = useRef(true);

  messageHandlerRef.current = onMessage;

  const connect = useCallback(() => {
    if (!mountedRef.current) return;
    // Offline embedded Android APK runs directly from WebViewAssetLoader with no /ws server
    if (window.location.hostname === 'appassets.androidplatform.net') {
      setConnected(false);
      return;
    }
    if (
      wsRef.current &&
      (wsRef.current.readyState === WebSocket.OPEN ||
        wsRef.current.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;

    try {
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!mountedRef.current) return;
        setConnected(true);
      };

      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(String(event.data)) as SignalMessage;
          if (parsed.type === 'rooms:list' && Array.isArray(parsed.rooms)) {
            setRooms(parsed.rooms);
          }
          messageHandlerRef.current(parsed);
        } catch {
          // Ignore malformed signaling messages
        }
      };

      ws.onclose = () => {
        if (!mountedRef.current) return;
        setConnected(false);
        wsRef.current = null;
        if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = window.setTimeout(connect, 2500);
      };

      ws.onerror = () => {
        ws.close();
      };
    } catch {
      setConnected(false);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    connect();
    return () => {
      mountedRef.current = false;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [connect]);

  const send = useCallback((payload: Record<string, unknown>) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }, []);

  return { connected, rooms, send };
}
