import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import * as signalR from '@microsoft/signalr';
import { CheckCircle2, Keyboard, PenTool, RefreshCw, Send, Unplug, WifiOff } from 'lucide-react';
import { hubEndpoint } from '@/config/backend.js';
import { Button } from '@/components/ui';
import JapaneseHandwritingPad from '@/features/writing/components/JapaneseHandwritingPad.jsx';
import { useLocale } from '@/locales/locale.js';

function detectDeviceLabel() {
  if (typeof navigator === 'undefined') return 'Điện thoại';
  const ua = navigator.userAgent || '';
  if (/iPhone/i.test(ua)) return 'iPhone';
  if (/iPad/i.test(ua)) return 'iPad';
  if (/Android/i.test(ua)) return 'Android';
  return 'Thiết bị di động';
}

export default function PhoneHandwritingPadPage() {
  const { token = '' } = useParams();
  const { tr, trf } = useLocale();

  const [status, setStatus] = useState(() => (String(token || '').trim() ? 'connecting' : 'error')); // connecting | connected | reconnecting | closed | error
  const [statusMessage, setStatusMessage] = useState(() => (
    String(token || '').trim() ? '' : tr('Đường dẫn thiếu mã phiên kết nối. Hãy quét lại mã QR trên máy tính.')
  ));
  const [connectAttempt, setConnectAttempt] = useState(0);
  const [hostPreview, setHostPreview] = useState('');
  const [lastSent, setLastSent] = useState('');
  const [quickText, setQuickText] = useState('');
  const [showKeyboardInput, setShowKeyboardInput] = useState(false);

  const connectionRef = useRef(null);
  const flashTimerRef = useRef(null);
  const closedByUserRef = useRef(false);

  const flashSent = useCallback((label) => {
    setLastSent(label);
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    flashTimerRef.current = setTimeout(() => setLastSent(''), 1400);
  }, []);

  const retryConnect = useCallback(() => {
    const cleanToken = String(token || '').trim();
    if (!cleanToken) {
      setStatus('error');
      setStatusMessage(tr('Đường dẫn thiếu mã phiên kết nối. Hãy quét lại mã QR trên máy tính.'));
      return;
    }
    setStatus('connecting');
    setStatusMessage('');
    setConnectAttempt((n) => n + 1);
  }, [token, tr]);

  useEffect(() => {
    const cleanToken = String(token || '').trim();
    if (!cleanToken) return undefined;

    let cancelled = false;
    closedByUserRef.current = false;

    const deviceLabel = detectDeviceLabel();
    const connection = new signalR.HubConnectionBuilder()
      .withUrl(hubEndpoint('/hubs/handwriting-sync'), {
        transport: signalR.HttpTransportType.WebSockets | signalR.HttpTransportType.LongPolling,
      })
      .withAutomaticReconnect([0, 2000, 5000, 10000])
      .configureLogging(signalR.LogLevel.Warning)
      .build();

    connection.on('HostPreviewUpdated', (payload) => {
      if (cancelled || connectionRef.current !== connection) return;
      if (typeof payload?.tailText === 'string') {
        setHostPreview(payload.tailText);
      }
    });

    connection.on('SessionClosed', (payload) => {
      if (cancelled || connectionRef.current !== connection) return;
      closedByUserRef.current = true;
      setStatus('closed');
      setStatusMessage(payload?.message || tr('Phiên viết tay trên máy tính đã đóng.'));
      void connection.stop().catch(() => {});
    });

    connection.onreconnecting(() => {
      if (cancelled || connectionRef.current !== connection || closedByUserRef.current) return;
      setStatus('reconnecting');
      setStatusMessage(tr('Đang kết nối lại với máy tính…'));
    });

    connection.onreconnected(async () => {
      if (cancelled || connectionRef.current !== connection || closedByUserRef.current) return;
      try {
        await connection.invoke('JoinAsPhone', cleanToken, deviceLabel);
        if (cancelled || connectionRef.current !== connection) return;
        setStatus('connected');
        setStatusMessage('');
      } catch (err) {
        if (cancelled) return;
        setStatus('closed');
        setStatusMessage(err?.message || tr('Phiên viết tay đã hết hạn. Hãy quét lại mã QR trên máy tính.'));
      }
    });

    connection.onclose(() => {
      if (cancelled || connectionRef.current !== connection || closedByUserRef.current) return;
      setStatus('error');
      setStatusMessage(tr('Mất kết nối tới máy chủ. Bấm "Kết nối lại" hoặc quét lại mã QR.'));
    });

    connectionRef.current = connection;

    connection
      .start()
      .then(() => {
        if (cancelled || connectionRef.current !== connection) return null;
        return connection.invoke('JoinAsPhone', cleanToken, deviceLabel);
      })
      .then((res) => {
        if (cancelled || !res || connectionRef.current !== connection) return;
        setStatus('connected');
        setStatusMessage('');
      })
      .catch((err) => {
        if (cancelled) return;
        if (connectionRef.current === connection) {
          connectionRef.current = null;
        }
        void connection.stop().catch(() => {});
        setStatus('error');
        setStatusMessage(
          err?.message
            ?.replace(/^An unexpected error occurred invoking '[^']+' on the server\.\s*/i, '')
            ?.replace(/^HubException:\s*/i, '')
          || tr('Không thể kết nối vào phiên viết tay. Mã QR có thể đã hết hạn.'),
        );
      });

    return () => {
      cancelled = true;
      closedByUserRef.current = true;
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      if (connectionRef.current === connection) {
        connectionRef.current = null;
      }
      if (cleanToken && connection.state === signalR.HubConnectionState.Connected) {
        connection.invoke('CloseSession', cleanToken).catch(() => {});
      }
      connection.stop().catch(() => {});
    };
  }, [connectAttempt, token, tr]);

  const sendText = useCallback(async (text) => {
    const conn = connectionRef.current;
    if (!text || !conn || conn.state !== signalR.HubConnectionState.Connected) return;
    try {
      await conn.invoke('SendText', token, text);
      setHostPreview((prev) => `${prev}${text}`.slice(-100));
      flashSent(text);
    } catch (err) {
      setStatus('error');
      setStatusMessage(err?.message || tr('Không gửi được chữ. Hãy thử kết nối lại.'));
    }
  }, [flashSent, token, tr]);

  const sendCommand = useCallback(async (command) => {
    const conn = connectionRef.current;
    if (!conn || conn.state !== signalR.HubConnectionState.Connected) return;
    try {
      await conn.invoke('SendCommand', token, command);
      if (command === 'backspace') {
        setHostPreview((prev) => prev.slice(0, -1));
        flashSent(tr('Xóa 1 ký tự'));
      } else if (command === 'newline') {
        setHostPreview((prev) => `${prev}\n`.slice(-100));
        flashSent(tr('Xuống dòng'));
      } else if (command === 'space') {
        setHostPreview((prev) => `${prev}\u3000`.slice(-100));
        flashSent(tr('Dấu cách'));
      }
    } catch (err) {
      setStatus('error');
      setStatusMessage(err?.message || tr('Không gửi được thao tác. Hãy thử kết nối lại.'));
    }
  }, [flashSent, token, tr]);

  const handleDisconnect = async () => {
    closedByUserRef.current = true;
    const conn = connectionRef.current;
    connectionRef.current = null;
    if (conn) {
      if (token && conn.state === signalR.HubConnectionState.Connected) {
        await conn.invoke('CloseSession', token).catch(() => {});
      }
      await conn.stop().catch(() => {});
    }
    setStatus('closed');
    setStatusMessage(tr('Bạn đã ngắt kết nối với máy tính.'));
  };

  const handleQuickKeyboardSubmit = async (event) => {
    event.preventDefault();
    const text = quickText;
    if (!text.trim()) return;
    const chunks = text.match(/.{1,60}/gs) || [];
    for (const chunk of chunks) {
      await sendText(chunk);
    }
    setQuickText('');
  };

  const isConnected = status === 'connected';

  return (
    <div className="flex min-h-screen min-h-[100dvh] flex-col bg-rp-bg text-rp-text">
      {/* Compact mobile top bar */}
      <header className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b border-rp-line bg-white/95 px-3.5 py-2.5 backdrop-blur">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-rp-brand-tint text-rp-brand-strong">
            <PenTool aria-hidden="true" className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold leading-tight text-rp-text">RikiPath Pad</p>
            <div className="flex items-center gap-1.5 text-[11px]">
              <span
                aria-hidden="true"
                className={`h-2 w-2 rounded-full ${
                  isConnected
                    ? 'bg-emerald-500'
                    : status === 'connecting' || status === 'reconnecting'
                      ? 'animate-pulse bg-amber-400'
                      : 'bg-rose-500'
                }`}
              />
              <span className="truncate text-rp-text-muted">
                {isConnected
                  ? tr('Đã kết nối máy tính')
                  : status === 'connecting'
                    ? tr('Đang kết nối…')
                    : status === 'reconnecting'
                      ? tr('Đang kết nối lại…')
                      : tr('Chưa kết nối')}
              </span>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {isConnected && (
            <Button
              type="button"
              size="xs"
              variant={showKeyboardInput ? 'primary' : 'outline'}
              icon={Keyboard}
              onClick={() => setShowKeyboardInput((v) => !v)}
            >
              {tr('Gõ nhanh')}
            </Button>
          )}
          {isConnected ? (
            <Button
              type="button"
              size="xs"
              variant="outline"
              icon={Unplug}
              onClick={() => void handleDisconnect()}
            >
              {tr('Ngắt')}
            </Button>
          ) : (
            <Button
              type="button"
              size="xs"
              variant="primary"
              icon={RefreshCw}
              onClick={retryConnect}
            >
              {tr('Kết nối lại')}
            </Button>
          )}
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-3 px-3.5 py-3">
        {/* Live preview of laptop textarea */}
        <div className="rounded-2xl border border-rp-line bg-white px-3.5 py-2.5 shadow-xs">
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-rp-text-muted">
              {tr('Đang hiện trên máy tính')}
            </span>
            {lastSent && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                <CheckCircle2 aria-hidden="true" className="h-3 w-3" />
                {trf('Đã gửi: {0}', { 0: lastSent })}
              </span>
            )}
          </div>
          <p
            lang="ja"
            className="min-h-[28px] whitespace-pre-wrap break-words text-sm leading-relaxed text-rp-text"
          >
            {hostPreview || (
              <span className="text-xs text-rp-text-muted">
                {tr('Chữ bạn viết ở dưới sẽ hiện ngay tại bài viết trên máy tính…')}
              </span>
            )}
          </p>
        </div>

        {/* Main pad or closed/error notice */}
        {isConnected ? (
          <>
            {showKeyboardInput && (
              <form onSubmit={handleQuickKeyboardSubmit} className="flex items-center gap-2 rounded-2xl border border-rp-brand-border/60 bg-white p-2 shadow-xs">
                <input
                  type="text"
                  lang="ja"
                  value={quickText}
                  onChange={(e) => setQuickText(e.target.value)}
                  placeholder={tr('Gõ/viết bằng bàn phím điện thoại rồi gửi…')}
                  className="w-full min-w-0 bg-transparent px-2 py-1.5 text-sm text-rp-text placeholder:text-rp-text-muted focus:outline-none"
                />
                <Button
                  type="submit"
                  size="sm"
                  variant="primary"
                  icon={Send}
                  disabled={!quickText.trim()}
                >
                  {tr('Gửi')}
                </Button>
              </form>
            )}

            <JapaneseHandwritingPad
              variant="mobile"
              disabled={!isConnected}
              onInsert={(snippet) => void sendText(snippet)}
              onCommand={(cmd) => void sendCommand(cmd)}
            />
          </>
        ) : (
          <div className="my-auto flex flex-col items-center justify-center rounded-2xl border border-rp-line bg-white p-6 text-center shadow-xs">
            <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-rp-bg-2 text-rp-text-muted">
              {status === 'connecting' || status === 'reconnecting' ? (
                <RefreshCw aria-hidden="true" className="h-6 w-6 animate-spin text-rp-brand-strong" />
              ) : (
                <WifiOff aria-hidden="true" className="h-6 w-6 text-rose-500" />
              )}
            </span>
            <p className="text-sm font-semibold text-rp-text">
              {status === 'connecting'
                ? tr('Đang kết nối tới máy tính…')
                : status === 'reconnecting'
                  ? tr('Đang khôi phục kết nối…')
                  : status === 'closed'
                    ? tr('Phiên viết tay đã kết thúc')
                    : tr('Không thể kết nối')}
            </p>
            {statusMessage && (
              <p className="mt-1.5 text-xs text-rp-text-muted">{statusMessage}</p>
            )}
            {(status === 'error' || status === 'closed') && (
              <Button
                type="button"
                variant="primary"
                size="sm"
                icon={RefreshCw}
                className="mt-4"
                onClick={retryConnect}
              >
                {tr('Thử kết nối lại')}
              </Button>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
