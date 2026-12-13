import { useEffect, useId, useRef, useState } from 'react';
import { Headphones, Pause, Play, RotateCcw } from 'lucide-react';
import { cx } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import './lessonPlayerAnimations.css';

const SPEED_OPTIONS = [0.75, 1, 1.25];

function formatClock(seconds) {
  const safe = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

/**
 * Modern RikiPath Sakura Audio Player for Listening lessons:
 * circular Play/Pause, seek bar with mm:ss time, -5s rewind, and 0.75x / 1.0x / 1.25x speed selector.
 */
export default function CustomAudioPlayer({
  audioUrl,
  label = 'Nghe đoạn hội thoại',
  className,
}) {
  const { tr, trf } = useLocale();
  const audioRef = useRef(null);
  const labelId = useId();
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState(1);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return undefined;

    const handleLoaded = () => {
      if (Number.isFinite(el.duration) && el.duration > 0) setDuration(el.duration);
    };
    const handleTime = () => {
      setCurrentTime(el.currentTime || 0);
      if (Number.isFinite(el.duration) && el.duration > 0) setDuration(el.duration);
    };
    const handleReset = () => {
      setPlaying(false);
      setCurrentTime(0);
      setDuration(0);
    };
    const handleEnded = () => {
      setPlaying(false);
      setCurrentTime(0);
    };
    const handlePause = () => setPlaying(false);
    const handlePlay = () => setPlaying(true);

    el.addEventListener('emptied', handleReset);
    el.addEventListener('loadedmetadata', handleLoaded);
    el.addEventListener('durationchange', handleLoaded);
    el.addEventListener('timeupdate', handleTime);
    el.addEventListener('ended', handleEnded);
    el.addEventListener('pause', handlePause);
    el.addEventListener('play', handlePlay);

    return () => {
      el.pause();
      el.removeEventListener('emptied', handleReset);
      el.removeEventListener('loadedmetadata', handleLoaded);
      el.removeEventListener('durationchange', handleLoaded);
      el.removeEventListener('timeupdate', handleTime);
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

  const effectiveDuration = Math.max(duration, currentTime, 0.1);
  const progressPercent = Math.min(100, Math.max(0, (currentTime / effectiveDuration) * 100));

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
    } else {
      void el.play().catch(() => setPlaying(false));
    }
  };

  const rewindFiveSeconds = () => {
    const el = audioRef.current;
    if (!el) return;
    const next = Math.max(0, (el.currentTime || 0) - 5);
    el.currentTime = next;
    setCurrentTime(next);
  };

  const handleSeek = (event) => {
    const el = audioRef.current;
    const next = Number(event.target.value);
    if (!el || !Number.isFinite(next)) return;
    el.currentTime = next;
    setCurrentTime(next);
  };

  return (
    <div
      role="group"
      aria-labelledby={labelId}
      className={cx(
        'rounded-rp-card border border-rp-brand-border/80 bg-rp-brand-tint/45 p-3.5 sm:p-4',
        className,
      )}
    >
      <audio ref={audioRef} src={audioUrl} preload="metadata" className="sr-only" />

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <span id={labelId} className="inline-flex items-center gap-1.5 text-xs font-bold text-rp-brand-strong">
          <Headphones className="h-4 w-4 shrink-0" aria-hidden="true" />
          {tr(label)}
        </span>

        <div className="flex items-center gap-1.5" role="group" aria-label={tr('Tốc độ phát')}>
          <button
            type="button"
            onClick={rewindFiveSeconds}
            aria-label={tr('Tua lùi 5 giây')}
            className="rp-focus rp-press inline-flex h-7 items-center gap-1 rounded-full border border-rp-line bg-rp-surface px-2.5 text-xs font-semibold text-rp-text-2 hover:border-rp-brand-border hover:text-rp-brand-strong"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>-5s</span>
          </button>

          <div className="inline-flex items-center rounded-full border border-rp-line bg-rp-surface p-0.5">
            {SPEED_OPTIONS.map((opt) => {
              const active = speed === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSpeed(opt)}
                  className={cx(
                    'rp-focus h-6 rounded-full px-2 text-xs font-semibold tabular-nums transition-colors',
                    active
                      ? 'bg-rp-brand-pressed text-white'
                      : 'text-rp-text-muted hover:text-rp-text',
                  )}
                >
                  {opt === 1 ? '1.0x' : `${opt}x`}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={togglePlay}
          aria-label={playing ? tr('Tạm dừng') : tr('Phát âm thanh')}
          className={cx(
            'rp-focus rp-press flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-rp-brand-pressed text-white shadow-rp-xs hover:bg-rp-brand-strong',
          )}
        >
          {playing
            ? <Pause className="h-5 w-5" aria-hidden="true" />
            : <Play className="ml-0.5 h-5 w-5" aria-hidden="true" />}
        </button>

        <div className="flex min-w-0 flex-1 items-center gap-3">
          <input
            type="range"
            min={0}
            max={effectiveDuration}
            step={0.1}
            value={Math.min(currentTime, effectiveDuration)}
            onChange={handleSeek}
            aria-label={trf('Thanh tua âm thanh · {0}', { 0: formatClock(currentTime) })}
            style={{
              background: `linear-gradient(to right, var(--color-rp-brand-pressed) ${progressPercent}%, var(--color-rp-line) ${progressPercent}%)`,
            }}
            className="rp-lesson-audio-range rp-focus"
          />

          <span className="shrink-0 text-xs font-semibold tabular-nums text-rp-text-2">
            {formatClock(currentTime)} / {formatClock(duration)}
          </span>
        </div>
      </div>
    </div>
  );
}
