import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { Check, CheckCircle2, Copy, RefreshCw, Smartphone, Unplug, Wifi } from 'lucide-react';
import { Button, Modal } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';

const LAN_ORIGIN_STORAGE_KEY = 'rikipath:handwriting:lan-origin';

function isLocalhostHost(hostname) {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
}

function normalizeOrigin(raw, fallbackPort = '') {
  const trimmed = String(raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  try {
    const parsed = new URL(withProto);
    // If user typed a bare LAN IP (e.g. "192.168.1.15") without port, reuse current dev port (e.g. 5173).
    if (!parsed.port && fallbackPort && /^\d{1,3}(\.\d{1,3}){3}$/.test(parsed.hostname)) {
      parsed.port = fallbackPort;
    }
    return parsed.origin;
  } catch {
    return withProto;
  }
}

export default function PhoneHandwritingSyncModal({
  open,
  onClose,
  status,
  sessionToken,
  phoneLabel,
  error,
  onRefreshSession,
  onDisconnect,
}) {
  const { tr, trf } = useLocale();
  const [qrState, setQrState] = useState({ url: '', dataUrl: '', error: '' });
  const [copied, setCopied] = useState(false);

  const browserOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const browserHostname = typeof window !== 'undefined' ? window.location.hostname : '';
  const browserPort = typeof window !== 'undefined' ? window.location.port : '';
  const isLocalhost = isLocalhostHost(browserHostname);

  const [customOrigin, setCustomOrigin] = useState(() => {
    if (typeof window === 'undefined') return '';
    try {
      return window.localStorage.getItem(LAN_ORIGIN_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });

  const effectiveOrigin = useMemo(() => {
    if (isLocalhost && customOrigin.trim()) {
      return normalizeOrigin(customOrigin, browserPort);
    }
    return browserOrigin;
  }, [browserOrigin, browserPort, customOrigin, isLocalhost]);

  const pairUrl = useMemo(() => {
    if (!sessionToken || !effectiveOrigin) return '';
    return `${effectiveOrigin}/handwriting-pad/${encodeURIComponent(sessionToken)}/`;
  }, [effectiveOrigin, sessionToken]);

  useEffect(() => {
    if (!open || !pairUrl) return undefined;
    let cancelled = false;
    QRCode.toDataURL(pairUrl, {
      width: 240,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#231B20',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (!cancelled) setQrState({ url: pairUrl, dataUrl: url, error: '' });
      })
      .catch(() => {
        if (!cancelled) {
          setQrState({
            url: pairUrl,
            dataUrl: '',
            error: tr('Không thể tạo mã QR. Bạn có thể sao chép liên kết bên dưới.'),
          });
        }
      });
    return () => { cancelled = true; };
  }, [open, pairUrl, tr]);

  const qrDataUrl = open && pairUrl && qrState.url === pairUrl ? qrState.dataUrl : '';
  const qrError = open && pairUrl && qrState.url === pairUrl ? qrState.error : '';

  const handleSaveCustomOrigin = (nextVal) => {
    setCustomOrigin(nextVal);
    try {
      if (nextVal.trim()) {
        window.localStorage.setItem(LAN_ORIGIN_STORAGE_KEY, nextVal.trim());
      } else {
        window.localStorage.removeItem(LAN_ORIGIN_STORAGE_KEY);
      }
    } catch {
      // Ignore storage quota / private mode errors
    }
  };

  const handleCopyUrl = async () => {
    if (!pairUrl) return;
    try {
      await navigator.clipboard.writeText(pairUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignored
    }
  };

  const isConnected = status === 'connected';
  const isStarting = status === 'starting';

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      variant="info"
      title={tr('Viết tay tiếng Nhật từ điện thoại')}
      description={tr('Quét mã QR bằng Camera điện thoại — không cần cài app hay đăng nhập lại.')}
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div>
            {(status === 'waiting' || status === 'connected') && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                icon={Unplug}
                onClick={async () => {
                  await onDisconnect?.();
                  onClose?.();
                }}
              >
                {tr('Ngắt kết nối')}
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              icon={RefreshCw}
              disabled={isStarting}
              onClick={() => onRefreshSession?.()}
            >
              {tr('Tạo mã mới')}
            </Button>
            <Button type="button" variant="primary" size="sm" onClick={onClose}>
              {isConnected ? tr('Thu gọn & xem bài viết') : tr('Đóng')}
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Connection status banner */}
        {isConnected ? (
          <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-emerald-900">
            <CheckCircle2 aria-hidden="true" className="h-5 w-5 shrink-0 text-emerald-600" />
            <div className="min-w-0">
              <p className="text-sm font-semibold">
                {trf('Đã kết nối với {0}', { 0: phoneLabel || tr('Điện thoại') })}
              </p>
              <p className="text-xs text-emerald-700">
                {tr('Bạn có thể đóng cửa sổ này — mọi chữ bạn viết trên điện thoại sẽ tự động hiện vào bài viết.')}
              </p>
            </div>
          </div>
        ) : error ? (
          <div role="alert" className="rounded-xl border border-rp-danger/30 bg-rp-danger/5 px-3.5 py-3 text-xs font-medium text-rp-danger">
            {error}
          </div>
        ) : (
          <div className="flex items-center gap-2.5 rounded-xl border border-rp-line bg-rp-bg-2 px-3.5 py-2.5 text-xs text-rp-text-muted">
            <Wifi aria-hidden="true" className="h-4 w-4 shrink-0 text-rp-brand-strong" />
            <span>
              {isStarting
                ? tr('Đang tạo phiên kết nối bảo mật…')
                : tr('Đang chờ điện thoại quét mã QR. Phiên tự động hết hạn khi bạn rời trang.')}
            </span>
          </div>
        )}

        {/* QR Code Area */}
        <div className="flex flex-col items-center justify-center rounded-2xl border border-rp-line bg-rp-bg-2/60 p-5">
          {isStarting ? (
            <div className="flex h-[240px] w-[240px] flex-col items-center justify-center rounded-xl border border-dashed border-rp-line bg-white text-xs text-rp-text-muted">
              <Smartphone aria-hidden="true" className="mb-2 h-7 w-7 animate-pulse text-rp-brand-strong" />
              <span>{tr('Đang tạo mã QR…')}</span>
            </div>
          ) : qrDataUrl ? (
            <div className="rounded-2xl border border-rp-line bg-white p-3 shadow-sm">
              <img
                src={qrDataUrl}
                alt={tr('Mã QR mở bảng viết tay trên điện thoại')}
                className="h-[220px] w-[220px] select-none"
              />
            </div>
          ) : (
            <div className="flex h-[240px] w-[240px] items-center justify-center rounded-xl border border-dashed border-rp-line bg-white p-4 text-center text-xs text-rp-text-muted">
              {qrError || tr('Chưa có mã QR. Bấm "Tạo mã mới" để thử lại.')}
            </div>
          )}

          {pairUrl && (
            <div className="mt-3 flex w-full max-w-sm items-center gap-2">
              <input
                type="text"
                readOnly
                value={pairUrl}
                aria-label={tr('Đường dẫn bảng viết tay điện thoại')}
                className="w-full min-w-0 truncate rounded-lg border border-rp-line bg-white px-2.5 py-1.5 text-[11px] text-rp-text-muted"
              />
              <Button
                type="button"
                size="xs"
                variant="outline"
                icon={copied ? Check : Copy}
                onClick={handleCopyUrl}
              >
                {copied ? tr('Đã chép') : tr('Chép')}
              </Button>
            </div>
          )}
        </div>

        {/* Helpful LAN origin helper when developing on localhost */}
        {isLocalhost && (
          <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-950">
            <p className="font-semibold">
              {tr('Đang chạy ở localhost — cấu hình IP Wi-Fi để điện thoại quét được')}
            </p>
            <p className="mt-0.5 text-[11px] text-amber-900/90">
              {tr('Điện thoại không mở được "localhost". Hãy nhập IP mạng LAN của máy tính (cùng Wi-Fi, xem bằng lệnh ipconfig) ví dụ: http://192.168.1.10:5173')}
            </p>
            <input
              type="text"
              value={customOrigin}
              onChange={(e) => handleSaveCustomOrigin(e.target.value)}
              placeholder="http://192.168.1.10:5173"
              className="mt-2 w-full rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs text-rp-text placeholder:text-rp-text-muted focus:border-rp-brand focus:outline-none"
            />
          </div>
        )}

        {/* Quick 3-step guide */}
        <ol className="grid gap-1.5 text-xs text-rp-text-muted sm:grid-cols-3">
          <li className="rounded-xl border border-rp-line bg-white p-2.5">
            <span className="font-semibold text-rp-text">1. {tr('Quét mã QR')}</span>
            <p className="mt-0.5 text-[11px]">{tr('Mở Camera điện thoại hoặc Zalo và quét mã phía trên.')}</p>
          </li>
          <li className="rounded-xl border border-rp-line bg-white p-2.5">
            <span className="font-semibold text-rp-text">2. {tr('Viết trên màn hình')}</span>
            <p className="mt-0.5 text-[11px]">{tr('Dùng tay hoặc bút vẽ chữ Kanji, Hiragana, Katakana.')}</p>
          </li>
          <li className="rounded-xl border border-rp-line bg-white p-2.5">
            <span className="font-semibold text-rp-text">3. {tr('Tự động đồng bộ')}</span>
            <p className="mt-0.5 text-[11px]">{tr('Chữ bạn chọn sẽ hiện ngay vào ô bài viết trên máy tính.')}</p>
          </li>
        </ol>
      </div>
    </Modal>
  );
}
