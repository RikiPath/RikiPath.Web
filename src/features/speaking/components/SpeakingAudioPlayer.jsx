import { useEffect, useId, useRef, useState } from 'react';
import { Download, Pause, Play, Volume2 } from 'lucide-react';
import { Button, IconButton, cx } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import './speakingPractice.css';

function formatAudioTime(seconds) {
  const safe = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Clean, lightweight audio playback control using RikiPath Sakura design tokens.
 * Handles WebM MediaRecorder blobs and WAV recordings whose metadata duration initially
 * reports Infinity by falling back cleanly to the recorded duration in seconds.
 */
export default function SpeakingAudioPlayer({
  audioUrl,
  fallbackDuration = 0,
  downloadFileName = '',
  className,
}) {
  const { tr } = useLocale();
  const audioRef = useRef(null);
  const labelId = useId();
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [metadataDuration, setMetadataDuration] = useState(0);
  const [speed, setSpeed] = useState(1);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return undefined;

    const handleLoaded = () => {
      if (Number.isFinite(el.duration) && el.duration > 0) {
        setMetadataDuration(el.duration);
      }
    };
    const handleTimeUpdate = () => {
      setCurrentTime(el.currentTime || 0);
      if (Number.isFinite(el.duration) && el.duration > 0) {
        setMetadataDuration(el.duration);
      }
    };
    const handleEmptied = () => {
      setPlaying(false);
      setCurrentTime(0);
      setMetadataDuration(0);
    };
    const handleEnded = () => {
      setPlaying(false);
      setCurrentTime(0);
    };
    const handlePause = () => setPlaying(false);
    const handlePlay = () => setPlaying(true);

    el.addEventListener('emptied', handleEmptied);
    el.addEventListener('loadedmetadata', handleLoaded);
    el.addEventListener('durationchange', handleLoaded);
    el.addEventListener('timeupdate', handleTimeUpdate);
    el.addEventListener('ended', handleEnded);
    el.addEventListener('pause', handlePause);
    el.addEventListener('play', handlePlay);

    return () => {
      el.removeEventListener('emptied', handleEmptied);
      el.removeEventListener('loadedmetadata', handleLoaded);
      el.removeEventListener('durationchange', handleLoaded);
      el.removeEventListener('timeupdate', handleTimeUpdate);
      el.removeEventListener('ended', handleEnded);
      el.removeEventListener('pause', handlePause);
      el.removeEventListener('play', handlePlay);
    };
  }, [audioUrl]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = speed;
    }
  }, [speed]);

  if (!audioUrl) return null;

  const displayDuration = metadataDuration > 0 ? metadataDuration : (Number(fallbackDuration) || 0);
  const effectiveDuration = Math.max(displayDuration, currentTime, 0.1);
  const progressPercent = Math.min(100, Math.max(0, (currentTime / effectiveDuration) * 100));

  function togglePlay() {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
    } else {
      void el.play().catch(() => {
        setPlaying(false);
      });
    }
  }

  function handleSeek(event) {
    const next = Number(event.target.value);
    const el = audioRef.current;
    if (!el || !Number.isFinite(next)) return;
    el.currentTime = next;
    setCurrentTime(next);
  }

  function toggleSpeed() {
    setSpeed((prev) => (prev === 1 ? 0.75 : 1));
  }

  return (
    <div
      role="group"
      aria-labelledby={labelId}
      className={cx(
        'rounded-rp-card border border-rp-line bg-rp-bg-2 px-4 py-3',
        className,
      )}
    >
      <audio ref={audioRef} src={audioUrl} preload="metadata" className="sr-only" />

      <div className="mb-2 flex items-center justify-between gap-2">
        <span id={labelId} className="inline-flex items-center gap-1.5 text-xs font-semibold text-rp-text-2">
          <Volume2 aria-hidden="true" className="h-3.5 w-3.5 text-rp-brand-strong" />
          {tr('Nghe lại bản thu của bạn')}
        </span>

        <div className="flex items-center gap-1.5">
          {downloadFileName && (
            <Button
              as="a"
              href={audioUrl}
              download={downloadFileName}
              variant="ghost"
              size="xs"
              icon={Download}
            >
              {tr('Tải bản ghi')}
            </Button>
          )}
          <Button
            type="button"
            variant="neutral"
            size="xs"
            onClick={toggleSpeed}
            aria-label={tr('Tốc độ phát')}
            className="min-w-[44px] tabular-nums"
          >
            {speed === 1 ? '1×' : '0.75×'}
          </Button>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <IconButton
          icon={playing ? Pause : Play}
          variant="soft"
          size="md"
          shape="circle"
          label={playing ? tr('Tạm dừng') : tr('Nghe lại bản thu âm')}
          onClick={togglePlay}
        />

        <div className="flex min-w-0 flex-1 items-center gap-3">
          <input
            type="range"
            min={0}
            max={effectiveDuration}
            step={0.05}
            value={Math.min(currentTime, effectiveDuration)}
            onChange={handleSeek}
            aria-label={tr('Thanh tua bản thu âm')}
            style={{
              background: `linear-gradient(to right, var(--color-rp-brand) ${progressPercent}%, var(--color-rp-line) ${progressPercent}%)`,
            }}
            className="rp-audio-range rp-focus"
          />

          <span className="shrink-0 text-xs font-medium tabular-nums text-rp-text-muted">
            {formatAudioTime(currentTime)} / {formatAudioTime(displayDuration)}
          </span>
        </div>
      </div>
    </div>
  );
}
