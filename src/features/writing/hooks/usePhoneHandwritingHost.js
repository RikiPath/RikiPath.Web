import { useCallback, useEffect, useRef, useState } from 'react';
import * as signalR from '@microsoft/signalr';
import { getSession } from '@/app/auth/session.js';
import { hubEndpoint } from '@/config/backend.js';

/**
 * Host-side SignalR hook for desktop writing inputs.
 * Creates an ephemeral pairing session and streams characters/commands from the paired phone
 * directly into the desktop textarea in real time.
 */
export function usePhoneHandwritingHost({
  onInsertText,
  onBackspace,
  onPhoneConnected,
} = {}) {
  const [status, setStatus] = useState('idle'); // idle | starting | waiting | connected | error
  const [sessionToken, setSessionToken] = useState('');
  const [phoneLabel, setPhoneLabel] = useState('');
  const [error, setError] = useState('');
  const [lastReceivedText, setLastReceivedText] = useState('');

  const connectionRef = useRef(null);
  const tokenRef = useRef('');
  const previewTimerRef = useRef(null);
  const callbacksRef = useRef({ onInsertText, onBackspace, onPhoneConnected });

  useEffect(() => {
    callbacksRef.current = { onInsertText, onBackspace, onPhoneConnected };
  });

  const stopConnection = useCallback(async (notifyServer = true) => {
    if (previewTimerRef.current) {
      clearTimeout(previewTimerRef.current);
      previewTimerRef.current = null;
    }
    const conn = connectionRef.current;
    const token = tokenRef.current;
    connectionRef.current = null;
    tokenRef.current = '';

    if (conn) {
      try {
        if (notifyServer && token && conn.state === signalR.HubConnectionState.Connected) {
          await conn.invoke('CloseSession', token).catch(() => {});
        }
      } finally {
        await conn.stop().catch(() => {});
      }
    }
  }, []);

  const disconnect = useCallback(async () => {
    await stopConnection(true);
    setStatus('idle');
    setSessionToken('');
    setPhoneLabel('');
    setError('');
    setLastReceivedText('');
  }, [stopConnection]);

  const startSession = useCallback(async () => {
    setError('');
    setPhoneLabel('');
    setLastReceivedText('');
    setStatus('starting');

    await stopConnection(true);

    const token = getSession()?.accessToken;
    if (!token) {
      setStatus('error');
      setError('Bạn cần đăng nhập để kết nối điện thoại viết tay.');
      return;
    }

    const connection = new signalR.HubConnectionBuilder()
      .withUrl(hubEndpoint('/hubs/handwriting-sync'), {
        accessTokenFactory: () => getSession()?.accessToken || '',
        transport: signalR.HttpTransportType.WebSockets | signalR.HttpTransportType.LongPolling,
      })
      .withAutomaticReconnect([0, 2000, 5000, 10000])
      .configureLogging(signalR.LogLevel.Warning)
      .build();

    connection.on('PhoneConnected', (payload) => {
      if (connectionRef.current !== connection) return;
      const label = payload?.deviceLabel || 'Điện thoại';
      setPhoneLabel(label);
      setStatus('connected');
      setError('');
      callbacksRef.current.onPhoneConnected?.(label);
    });

    connection.on('PhoneDisconnected', () => {
      if (connectionRef.current !== connection) return;
      setPhoneLabel('');
      setStatus('waiting');
    });

    connection.on('ReceiveText', (payload) => {
      if (connectionRef.current !== connection) return;
      const text = typeof payload?.text === 'string' ? payload.text : '';
      if (!text) return;
      setLastReceivedText(text);
      callbacksRef.current.onInsertText?.(text);
    });

    connection.on('ReceiveCommand', (payload) => {
      if (connectionRef.current !== connection) return;
      const cmd = String(payload?.command || '').toLowerCase();
      if (cmd === 'backspace') {
        callbacksRef.current.onBackspace?.();
      } else if (cmd === 'newline') {
        callbacksRef.current.onInsertText?.('\n');
      } else if (cmd === 'space') {
        callbacksRef.current.onInsertText?.('　');
      }
    });

    connection.onreconnected(async () => {
      if (connectionRef.current !== connection) return;
      try {
        const res = await connection.invoke('CreateSession');
        if (connectionRef.current !== connection) return;
        const nextToken = res?.token || '';
        tokenRef.current = nextToken;
        setSessionToken(nextToken);
        setPhoneLabel('');
        setStatus('waiting');
      } catch {
        setStatus('error');
        setError('Mất kết nối máy chủ. Vui lòng tạo lại mã QR.');
      }
    });

    connection.onclose(() => {
      if (connectionRef.current !== connection) return;
      connectionRef.current = null;
      tokenRef.current = '';
      setSessionToken('');
      setPhoneLabel('');
      setStatus('idle');
    });

    connectionRef.current = connection;

    try {
      await connection.start();
      if (connectionRef.current !== connection) {
        await connection.stop().catch(() => {});
        return;
      }
      const res = await connection.invoke('CreateSession');
      if (connectionRef.current !== connection) return;
      const nextToken = res?.token || '';
      if (!nextToken) {
        throw new Error('Không nhận được mã phiên từ máy chủ.');
      }
      tokenRef.current = nextToken;
      setSessionToken(nextToken);
      setStatus('waiting');
    } catch (err) {
      if (connectionRef.current === connection) {
        connectionRef.current = null;
      }
      await connection.stop().catch(() => {});
      setSessionToken('');
      setStatus('error');
      setError(err?.message || 'Không thể kết nối máy chủ đồng bộ viết tay. Vui lòng thử lại.');
    }
  }, [stopConnection]);

  const sendPreview = useCallback((fullText) => {
    const conn = connectionRef.current;
    const token = tokenRef.current;
    if (!conn || !token || conn.state !== signalR.HubConnectionState.Connected) return;

    if (previewTimerRef.current) clearTimeout(previewTimerRef.current);
    previewTimerRef.current = setTimeout(() => {
      const activeConn = connectionRef.current;
      const activeToken = tokenRef.current;
      if (!activeConn || !activeToken || activeConn.state !== signalR.HubConnectionState.Connected) return;
      const safe = String(fullText || '');
      const tail = safe.length > 100 ? safe.slice(-100) : safe;
      activeConn.invoke('SendHostPreview', activeToken, tail).catch(() => {});
    }, 120);
  }, []);

  useEffect(() => () => {
    void stopConnection(true);
  }, [stopConnection]);

  return {
    status,
    sessionToken,
    phoneLabel,
    error,
    lastReceivedText,
    startSession,
    disconnect,
    sendPreview,
  };
}
