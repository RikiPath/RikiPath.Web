import { useEffect, useMemo, useRef, useState } from 'react';
import HanziWriter from 'hanzi-writer';
import { PenLine, PlayCircle, Volume2 } from 'lucide-react';
import kanaStrokes from '@/data/kanaStrokes.json';
import KanaAudioButton from './KanaAudioButton.jsx';
import { Button, ContextualErrorState, SakuraLoader, cx } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';

const BRAND = '#CC4B6B';
const KANJI_CANVAS_SIZE = 280;
const KANJI_CANVAS_PADDING = 22;
const kanjiStrokeCache = new Map();

function buildKanjiScreenPaths(data) {
  const { strokes = [], medians = [] } = data || {};
  const { x, y, scale, transform } = HanziWriter.getScalingTransform(
    KANJI_CANVAS_SIZE,
    KANJI_CANVAS_SIZE,
    KANJI_CANVAS_PADDING,
  );
  const toScreen = ([mx, my]) => [x + scale * mx, (KANJI_CANVAS_SIZE - y) - scale * my];

  const medianPaths = medians.map((pts) => {
    if (!Array.isArray(pts) || pts.length === 0) return { d: '', start: null, next: null };
    const screenPts = pts.map(toScreen);
    const d = `M ${screenPts.map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`).join(' L ')}`;
    return {
      d,
      start: screenPts[0],
      next: screenPts[Math.min(1, screenPts.length - 1)],
    };
  });

  return { outlinePaths: strokes, transform, medianPaths };
}

function clampCoord(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function directionOffset(start, next, dist) {
  if (!start) return { bx: 12, by: 12, angle: 0 };
  if (!next || (start[0] === next[0] && start[1] === next[1])) {
    return { bx: start[0] - dist, by: start[1] - dist, angle: 0 };
  }
  const dx = next[0] - start[0];
  const dy = next[1] - start[1];
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  const len = Math.hypot(dx, dy) || 1;
  // Offset label perpendicular/behind stroke start so it stays legible off the ink path.
  const bx = start[0] - (dx / len) * dist * 0.65 - (dy / len) * dist * 0.65;
  const by = start[1] - (dy / len) * dist * 0.65 + (dx / len) * dist * 0.65;
  return { bx, by, angle };
}

/**
 * Shared animated stroke-order viewer for Hiragana, Katakana (KanjiVG paths) and Kanji (HanziWriter data).
 */
export default function StrokeOrderViewer({
  character,
  isKana = false,
  audioUrl,
  onPlayAudio,
  canPractice = true,
  onStartPractice,
  onStrokeCountResolved,
}) {
  const { tr, trf } = useLocale();
  const strokePathRefs = useRef([]);
  const [kanjiDataState, setKanjiDataState] = useState({ character: null, data: null, error: null });
  const [kanaMarkers, setKanaMarkers] = useState([]);
  const [playback, setPlayback] = useState({ index: 0, all: true, run: 0 });
  const [current, setCurrent] = useState(0);
  const [playing, setPlaying] = useState(false);

  const kanaPaths = useMemo(
    () => (isKana ? (kanaStrokes[character] || []) : []),
    [character, isKana],
  );

  const [prevCharKey, setPrevCharKey] = useState(`${isKana ? 'k' : 'j'}:${character}`);
  const charKey = `${isKana ? 'k' : 'j'}:${character}`;
  if (prevCharKey !== charKey) {
    setPrevCharKey(charKey);
    setCurrent(0);
    setPlayback({ index: 0, all: true, run: 0 });
    setPlaying(false);
  }

  const cachedKanjiData = !isKana && character ? kanjiStrokeCache.get(character) || null : null;

  // Load Kanji stroke outlines + medians with module-level cache.
  useEffect(() => {
    if (isKana || !character) return undefined;
    if (kanjiStrokeCache.has(character)) {
      const cached = kanjiStrokeCache.get(character);
      onStrokeCountResolved?.(cached.medianPaths.length);
      return undefined;
    }

    let cancelled = false;
    HanziWriter.loadCharacterData(character)
      .then((raw) => {
        if (cancelled) return;
        if (!Array.isArray(raw?.strokes) || raw.strokes.length === 0) {
          setKanjiDataState({ character, data: null, error: new Error('No stroke data') });
          return;
        }
        const built = buildKanjiScreenPaths(raw);
        kanjiStrokeCache.set(character, built);
        setKanjiDataState({ character, data: built, error: null });
        onStrokeCountResolved?.(built.medianPaths.length);
      })
      .catch((err) => {
        if (cancelled) return;
        setKanjiDataState({ character, data: null, error: err || new Error('Load failed') });
      });

    return () => {
      cancelled = true;
    };
  }, [character, isKana, onStrokeCountResolved]);

  const activeKanjiData = !isKana
    ? (cachedKanjiData || (kanjiDataState.character === character ? kanjiDataState.data : null))
    : null;
  const kanjiError = !isKana && !cachedKanjiData && kanjiDataState.character === character ? kanjiDataState.error : null;
  const kanjiLoading = !isKana && !activeKanjiData && !kanjiError;

  const activeStrokes = useMemo(
    () => (isKana ? kanaPaths : (activeKanjiData?.medianPaths?.map((m) => m.d) || [])),
    [isKana, kanaPaths, activeKanjiData],
  );

  // Compute Kana start points + initial tangent direction from mounted SVG paths.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (!isKana || !kanaPaths.length) {
        setKanaMarkers([]);
        return;
      }
      const nextMarkers = kanaPaths.map((_, idx) => {
        const el = strokePathRefs.current[idx];
        if (!el || typeof el.getTotalLength !== 'function') return null;
        const len = el.getTotalLength();
        const p0 = el.getPointAtLength(0);
        const p1 = el.getPointAtLength(Math.min(len, 5));
        const { bx, by, angle } = directionOffset([p0.x, p0.y], [p1.x, p1.y], 6.5);
        return {
          start: [p0.x, p0.y],
          bx: clampCoord(bx, 7, 102),
          by: clampCoord(by, 7, 102),
          angle,
        };
      });
      setKanaMarkers(nextMarkers);
    });
    return () => cancelAnimationFrame(frame);
  }, [isKana, kanaPaths]);

  const kanjiMarkers = useMemo(() => {
    if (!activeKanjiData?.medianPaths) return [];
    return activeKanjiData.medianPaths.map((m) => {
      if (!m.start) return null;
      const { bx, by, angle } = directionOffset(m.start, m.next, 14);
      return {
        start: m.start,
        bx: clampCoord(bx, 13, KANJI_CANVAS_SIZE - 13),
        by: clampCoord(by, 13, KANJI_CANVAS_SIZE - 13),
        angle,
      };
    });
  }, [activeKanjiData]);

  // Animate strokes via Web Animations API on strokeDashoffset.
  useEffect(() => {
    let cancelled = false;
    let animation = null;
    const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const frame = requestAnimationFrame(async () => {
      if (cancelled || !activeStrokes.length) return;
      setPlaying(true);

      for (let idx = 0; idx < activeStrokes.length; idx += 1) {
        const path = strokePathRefs.current[idx];
        if (!path || typeof path.getTotalLength !== 'function') continue;
        const length = Math.max(1, path.getTotalLength());
        path.style.strokeDasharray = `${length}`;
        path.style.strokeDashoffset = idx < playback.index ? '0' : `${length}`;
      }

      for (let idx = playback.index; idx < activeStrokes.length; idx += 1) {
        if (cancelled) return;
        setCurrent(idx);
        const path = strokePathRefs.current[idx];
        if (!path || typeof path.getTotalLength !== 'function') continue;
        const length = Math.max(1, path.getTotalLength());
        animation = path.animate(
          [{ strokeDashoffset: length }, { strokeDashoffset: 0 }],
          { duration: reduced ? 1 : 820, easing: 'cubic-bezier(0.42, 0, 0.25, 1)', fill: 'forwards' },
        );
        try {
          await animation.finished;
        } catch {
          return;
        }
        if (cancelled) return;
        path.style.strokeDashoffset = '0';
        animation.cancel();
        if (!playback.all) break;
      }

      if (!cancelled) setPlaying(false);
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      animation?.cancel();
    };
  }, [playback, activeStrokes]);

  const play = (index = 0, all = true) => {
    setPlayback((prev) => ({ index, all, run: prev.run + 1 }));
  };

  if (kanjiLoading) {
    return (
      <div className="flex min-h-[280px] items-center justify-center">
        <SakuraLoader variant="inline" size={20} context="writing" label={tr('Đang tải thứ tự nét…')} />
      </div>
    );
  }

  if (kanjiError) {
    return (
      <ContextualErrorState
        variant="inline"
        error={kanjiError}
        title={tr('Chưa tải được hướng dẫn nét cho chữ này.')}
        onRetry={() => {
          kanjiStrokeCache.delete(character);
          setKanjiDataState({ character: null, data: null, error: null });
          setPlayback((p) => ({ ...p, run: p.run + 1 }));
        }}
      />
    );
  }

  if (!activeStrokes.length) {
    return (
      <p className="rounded-2xl border border-rp-line bg-rp-surface-subtle p-4 text-sm text-rp-text-2">
        {tr('Chưa có dữ liệu hướng dẫn nét cho ký tự này.')}
      </p>
    );
  }

  const markers = isKana ? kanaMarkers : kanjiMarkers;
  const viewBox = isKana ? '0 0 109 109' : `0 0 ${KANJI_CANVAS_SIZE} ${KANJI_CANVAS_SIZE}`;

  return (
    <div className="grid gap-6 md:grid-cols-[minmax(0,296px)_minmax(0,1fr)] md:items-start">
      <div className="mx-auto w-full max-w-[296px]">
        <div className="overflow-hidden rounded-[24px] border border-rp-line bg-white shadow-rp-xs">
          <svg
            viewBox={viewBox}
            role="img"
            aria-label={trf('Hướng dẫn {0} nét của chữ {1}', { 0: activeStrokes.length, 1: character })}
            className="block aspect-square w-full"
          >
            {isKana ? (
              <path
                d="M54.5 0V109 M0 54.5H109 M0 0L109 109 M109 0L0 109"
                fill="none"
                stroke="#EAE4E6"
                strokeWidth="0.4"
                strokeDasharray="2 2"
              />
            ) : (
              <path
                d={`M${KANJI_CANVAS_SIZE / 2} 0V${KANJI_CANVAS_SIZE} M0 ${KANJI_CANVAS_SIZE / 2}H${KANJI_CANVAS_SIZE} M0 0L${KANJI_CANVAS_SIZE} ${KANJI_CANVAS_SIZE} M${KANJI_CANVAS_SIZE} 0L0 ${KANJI_CANVAS_SIZE}`}
                fill="none"
                stroke="#EAE4E6"
                strokeWidth="1"
                strokeDasharray="5 5"
              />
            )}

            {/* Faint base character outline */}
            {isKana ? (
              <g fill="none" stroke="#EFE6E9" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round">
                {kanaPaths.map((d, idx) => (
                  <path key={idx} d={d} />
                ))}
              </g>
            ) : (
              <g transform={activeKanjiData.transform}>
                {activeKanjiData.outlinePaths.map((d, idx) => (
                  <path key={idx} d={d} fill="#EFE6E9" />
                ))}
              </g>
            )}

            {/* Animated centerlines */}
            <g
              fill="none"
              stroke={BRAND}
              strokeWidth={isKana ? 3.8 : 11}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {activeStrokes.map((d, idx) => (
                <path
                  key={`${character}-stroke-${idx}`}
                  ref={(el) => {
                    strokePathRefs.current[idx] = el;
                  }}
                  d={d}
                  style={{ strokeDasharray: 2000, strokeDashoffset: 2000 }}
                />
              ))}
            </g>

            {/* Start point markers, direction cue & stroke numbers */}
            {markers.map((marker, idx) => {
              if (!marker) return null;
              const isActive = current === idx;
              const rCircle = isKana ? 4.3 : 10.5;
              const fontSize = isKana ? 4.5 : 10.5;
              const startR = isKana ? 1.8 : 4.2;
              return (
                <g key={`${character}-num-${idx}`}>
                  <circle
                    cx={marker.start[0]}
                    cy={marker.start[1]}
                    r={startR}
                    fill={isActive ? '#B83358' : '#E89AB0'}
                  />
                  <circle
                    cx={marker.bx}
                    cy={marker.by}
                    r={rCircle}
                    fill={isActive ? BRAND : '#FFFFFF'}
                    stroke={BRAND}
                    strokeWidth={isKana ? 0.55 : 1.4}
                  />
                  <text
                    x={marker.bx}
                    y={marker.by + (isKana ? 1.55 : 3.7)}
                    textAnchor="middle"
                    fontSize={fontSize}
                    fontWeight="700"
                    fill={isActive ? '#FFFFFF' : BRAND}
                  >
                    {idx + 1}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        <p role="status" className="mt-3 text-center text-sm font-semibold text-rp-brand-strong">
          {playing
            ? trf('Đang viết nét {0} / {1}', { 0: current + 1, 1: activeStrokes.length })
            : playback.all
              ? trf('Hoàn thành {0} nét', { 0: activeStrokes.length })
              : trf('Nét {0} / {1}', { 0: current + 1, 1: activeStrokes.length })}
        </p>
      </div>

      <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={() => play(0, true)} icon={PlayCircle}>
            {tr('Xem lại toàn bộ')}
          </Button>
          {isKana ? (
            <KanaAudioButton audioUrl={audioUrl} character={character} />
          ) : (
            <Button type="button" variant="soft" size="sm" icon={Volume2} onClick={onPlayAudio}>
              {tr('Nghe phát âm')}
            </Button>
          )}
        </div>

        <div>
          <p className="text-[13px] font-semibold text-rp-text-2">{tr('Chọn một nét để xem riêng:')}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {activeStrokes.map((_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => play(idx, false)}
                aria-pressed={current === idx}
                className={cx(
                  'rp-focus h-9 rounded-xl border px-3 text-sm transition-colors',
                  current === idx
                    ? 'border-rp-brand-strong bg-rp-brand-tint font-semibold text-rp-brand-strong'
                    : 'border-rp-line bg-white text-rp-text-2 hover:border-rp-brand-border',
                )}
              >
                {trf('Nét {0}', { 0: idx + 1 })}
              </button>
            ))}
          </div>
        </div>

        <p className="text-xs leading-5 text-rp-text-muted">
          {tr('Chấm tròn đánh dấu điểm đặt bút của từng nét. Theo dõi số thứ tự và chiều nét trước khi chuyển sang luyện viết.')}
        </p>

        {onStartPractice && (
          <div className="pt-1">
            <Button
              type="button"
              variant="primary"
              onClick={onStartPractice}
              disabled={!canPractice}
              icon={PenLine}
              className="w-full sm:w-auto"
            >
              {tr('Chuyển sang luyện viết')}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
