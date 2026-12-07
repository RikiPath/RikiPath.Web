import { useEffect, useRef } from 'react';
import { cx } from '@/components/ui';

const BAR_COUNT = 28;
const BAR_INDICES = Array.from({ length: BAR_COUNT }, (_, idx) => idx);
const MIN_SCALE = 0.18;

/**
 * Symmetrical live audio waveform powered by Web Audio API AnalyserNode.
 * Reacts smoothly to actual microphone frequency energy via direct DOM transforms
 * (zero React state churn during 60fps capture) and honors prefers-reduced-motion.
 */
export default function SpeakingWaveform({ stream, isRecording, className }) {
  const barRefs = useRef([]);

  useEffect(() => {
    const resetBars = () => {
      barRefs.current.forEach((bar) => {
        if (!bar) return;
        bar.style.transform = `scaleY(${MIN_SCALE})`;
        bar.style.opacity = '0.45';
      });
    };

    resetBars();
    if (!isRecording || !stream) return undefined;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    if (prefersReducedMotion) return undefined;

    const AudioCtx = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AudioCtx) return undefined;

    let rafId = 0;
    let context;
    let source;
    let analyser;

    try {
      context = new AudioCtx();
      if (context.state === 'suspended') {
        void context.resume().catch(() => {});
      }
      source = context.createMediaStreamSource(stream);
      analyser = context.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.78;
      source.connect(analyser);

      const bins = new Uint8Array(analyser.frequencyBinCount);
      const half = BAR_COUNT / 2;

      const tick = () => {
        analyser.getByteFrequencyData(bins);

        for (let i = 0; i < BAR_COUNT; i++) {
          const bar = barRefs.current[i];
          if (!bar) continue;

          // Symmetrical mapping: strongest speech bins shape the center, tapering smoothly outward.
          const distanceFromCenter = Math.abs(i - (half - 0.5)) / half;
          const binIndex = Math.min(
            bins.length - 1,
            Math.max(1, Math.floor(distanceFromCenter * (bins.length * 0.55)) + 1),
          );
          const energy = (bins[binIndex] || 0) / 255;
          const centerBoost = 1 - distanceFromCenter * 0.35;
          const scale = Math.min(1, Math.max(MIN_SCALE, MIN_SCALE + energy * 0.92 * centerBoost));
          const opacity = Math.min(1, 0.45 + energy * 0.55);

          bar.style.transform = `scaleY(${scale.toFixed(3)})`;
          bar.style.opacity = opacity.toFixed(2);
        }

        rafId = window.requestAnimationFrame(tick);
      };

      rafId = window.requestAnimationFrame(tick);
    } catch {
      resetBars();
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      try {
        source?.disconnect();
        analyser?.disconnect();
      } catch {
        // Ignore teardown disconnect errors.
      }
      if (context && context.state !== 'closed') {
        void context.close().catch(() => {});
      }
      resetBars();
    };
  }, [isRecording, stream]);

  return (
    <div
      aria-hidden="true"
      className={cx(
        'mx-auto flex h-10 w-full max-w-[300px] items-center justify-center gap-1',
        className,
      )}
    >
      {BAR_INDICES.map((index) => (
        <span
          key={index}
          ref={(el) => {
            barRefs.current[index] = el;
          }}
          style={{ transform: `scaleY(${MIN_SCALE})`, opacity: 0.45 }}
          className={cx(
            'h-8 w-1.5 origin-center rounded-full transition-colors duration-200',
            isRecording ? 'bg-rp-brand' : 'bg-rp-line-strong',
          )}
        />
      ))}
    </div>
  );
}
