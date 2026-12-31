import { useCallback, useEffect, useRef, useState } from 'react';
import { Square, Volume2 } from 'lucide-react';
import { Badge, Button } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';

function pickJapaneseVoice(voices) {
  if (!Array.isArray(voices) || voices.length === 0) return null;
  return (
    voices.find((v) => v.lang?.toLowerCase() === 'ja-jp' && /google|kyoko|otoya|nanami|keita/i.test(v.name || ''))
    || voices.find((v) => v.lang?.toLowerCase().startsWith('ja'))
    || null
  );
}

/**
 * Compact Japanese TTS audio player for Listening placement questions
 * that supply `interactionData.audioScript` instead of a static audio file URL.
 */
export default function PlacementTtsAudioPlayer({
  audioScript,
  defaultRate = 0.92,
  contextLabel = '',
  compact = false,
}) {
  const { tr, trf } = useLocale();
  const [playing, setPlaying] = useState(false);
  const [slowMode, setSlowMode] = useState(false);
  const [playCount, setPlayCount] = useState(0);
  const utteranceRef = useRef(null);

  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window && Boolean(audioScript);

  const stop = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    utteranceRef.current = null;
    setPlaying(false);
  }, []);

  useEffect(() => () => {
    stop();
  }, [stop]);

  const handleTogglePlay = useCallback(() => {
    if (!supported) return;
    if (playing) {
      stop();
      return;
    }

    const synth = window.speechSynthesis;
    synth.cancel();

    const utterance = new SpeechSynthesisUtterance(String(audioScript));
    utterance.lang = 'ja-JP';
    const baseRate = Number.isFinite(Number(defaultRate)) ? Number(defaultRate) : 0.92;
    utterance.rate = slowMode ? Math.max(0.7, Number((baseRate - 0.18).toFixed(2))) : baseRate;

    const voice = pickJapaneseVoice(synth.getVoices());
    if (voice) utterance.voice = voice;

    utterance.onstart = () => setPlaying(true);
    utterance.onend = () => {
      setPlaying(false);
      setPlayCount((prev) => prev + 1);
      utteranceRef.current = null;
    };
    utterance.onerror = () => {
      setPlaying(false);
      utteranceRef.current = null;
    };

    utteranceRef.current = utterance;
    setPlaying(true);
    synth.speak(utterance);
  }, [audioScript, defaultRate, playing, slowMode, stop, supported]);

  if (!audioScript) return null;

  return (
    <div
      className={compact
        ? 'flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rp-line bg-rp-bg-2/70 px-3 py-2'
        : 'mb-3 flex flex-col gap-2.5 rounded-xl border border-rp-line bg-rp-bg-2/60 p-3.5'}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-rp-brand-tint text-rp-brand-strong">
            <Volume2 className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="m-0 text-xs font-bold text-rp-text">
              {contextLabel || tr('Đoạn hội thoại nghe hiểu (Tiếng Nhật)')}
            </p>
            {!compact && (
              <p className="m-0 text-[11.5px] text-rp-text-muted">
                {playCount > 0
                  ? trf('Đã nghe {0} lần · Có thể nghe lại trước khi chọn đáp án', { 0: playCount })
                  : tr('Nhấn Nghe âm thanh để phát đoạn hội thoại tiếng Nhật')}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {!compact && (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => setSlowMode((prev) => !prev)}
              disabled={!supported}
            >
              {slowMode ? tr('Tốc độ: Chậm (0.75x)') : tr('Tốc độ: Chuẩn')}
            </Button>
          )}
          <Button
            type="button"
            variant={playing ? 'danger' : 'primary'}
            size="sm"
            icon={playing ? Square : Volume2}
            onClick={handleTogglePlay}
            disabled={!supported}
          >
            {playing ? tr('Dừng phát') : tr('Nghe âm thanh')}
          </Button>
        </div>
      </div>

      {!supported && (
        <div className="flex items-center gap-2">
          <Badge tone="warning" size="sm" icon={false}>{tr('Trình duyệt không hỗ trợ đọc tự động')}</Badge>
        </div>
      )}
    </div>
  );
}
