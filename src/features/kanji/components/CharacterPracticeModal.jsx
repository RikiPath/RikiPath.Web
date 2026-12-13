import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Lightbulb,
  PenLine,
  RotateCcw,
  TriangleAlert,
  Volume2,
} from 'lucide-react';
import StrokeOrderViewer from './StrokeOrderViewer.jsx';
import KanaAudioButton from './KanaAudioButton.jsx';
import KanjiWritingCanvas from './KanjiWritingCanvas.jsx';
import { hasKanaStrokeData, loadKanaCharData } from '@/features/kanji/utils/kanaCharData.js';
import {
  Badge,
  Banner,
  Button,
  Modal,
  ProgressBar,
  SegmentedControl,
  cx,
} from '@/components/ui';
import { useLocale } from '@/locales/locale.js';

const MODE_OPTIONS = [
  { value: 'guide', label: 'Hướng dẫn' },
  { value: 'practice', label: 'Luyện viết' },
];

function useSquareCanvasSize(ref, { min = 240, max = 296 } = {}) {
  const [size, setSize] = useState(max);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof window === 'undefined') return undefined;
    const measure = () => {
      const next = Math.max(min, Math.min(max, Math.floor(el.clientWidth / 16) * 16));
      setSize((prev) => (prev === next ? prev : next));
    };
    measure();
    if (typeof ResizeObserver !== 'function') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, min, max]);
  return size;
}

function speakJapaneseItem({ audioUrl, character, kunYomi, onYomi }) {
  if (audioUrl && typeof Audio !== 'undefined') {
    const audio = new Audio(audioUrl);
    audio.play().catch(() => {});
    return;
  }
  if (typeof window === 'undefined' || !window.speechSynthesis) return;
  const reading = String(kunYomi || onYomi || character || '').split(/[,、/\s]+/)[0];
  if (!reading) return;
  const utterance = new SpeechSynthesisUtterance(reading);
  utterance.lang = 'ja-JP';
  utterance.rate = 0.85;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}

/**
 * Shared Character Practice Modal across Hiragana, Katakana, and Kanji:
 * - `guide`: StrokeOrderViewer (animated stroke order + numbered start markers + replay + individual stroke)
 * - `practice`: HanziWriter guided stroke practice (outline toggle, hint, restart)
 * Kanji writing completion is scored and saved to the learner's Kanji skill profile.
 */
export default function CharacterPracticeModal({
  open,
  onClose,
  script = 'kanji',
  item,
  initialMode = 'guide',
  mode: controlledMode,
  onModeChange,
  hasPrev = false,
  hasNext = false,
  onPrev,
  onNext,
  onPracticeComplete,
}) {
  const { tr, trf } = useLocale();
  const isKana = script === 'hiragana' || script === 'katakana';
  const boxRef = useRef(null);
  const writerRef = useRef(null);
  const size = useSquareCanvasSize(boxRef);

  const [internalMode, setInternalMode] = useState(initialMode);
  const requestedMode = controlledMode || internalMode;
  const activeMode = requestedMode === 'guide' ? 'guide' : 'practice';
  const setActiveMode = (next) => {
    if (onModeChange) onModeChange(next);
    else setInternalMode(next);
  };

  const [outline, setOutline] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [resolvedStrokeCount, setResolvedStrokeCount] = useState(item?.strokeCount || 1);
  const [charDataError, setCharDataError] = useState(false);
  const [progress, setProgress] = useState({ done: 0, mistakes: 0, wrongStrokes: [], event: null });
  const [completion, setCompletion] = useState(null); // { mistakes, wrongStrokes }

  const character = item?.character || '';
  const totalStrokes = Math.max(1, resolvedStrokeCount || item?.strokeCount || 1);
  const canPractice = isKana ? hasKanaStrokeData(character) : Boolean(character);

  const [prevOpen, setPrevOpen] = useState(open);
  if (prevOpen !== open) {
    setPrevOpen(open);
    if (open && !controlledMode) {
      setInternalMode(initialMode);
    }
  }

  const resetKey = `${character}:${activeMode}`;
  const [prevResetKey, setPrevResetKey] = useState(resetKey);
  if (prevResetKey !== resetKey) {
    setPrevResetKey(resetKey);
    setAttempt((n) => n + 1);
    setOutline(activeMode === 'practice');
    setCharDataError(false);
    setProgress({ done: 0, mistakes: 0, wrongStrokes: [], event: null });
    setCompletion(null);
    setResolvedStrokeCount(item?.strokeCount || 1);
  }

  useEffect(() => {
    if (!open && typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    return () => {
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    };
  }, [open, character, activeMode]);

  if (!item) return null;

  const subtitle = isKana
    ? `${script === 'katakana' ? 'Katakana' : 'Hiragana'} · / ${item.romaji || character} /`
    : [item.sinoVietnamese, item.meaning].filter(Boolean).join(' · ') || tr('Hán tự Kanji');

  const restartWriting = () => {
    setAttempt((n) => n + 1);
    setProgress({ done: 0, mistakes: 0, wrongStrokes: [], event: null });
    setCompletion(null);
  };

  const triggerHint = () => {
    const writer = writerRef.current;
    if (!writer || completion || charDataError) return;
    writer.highlightStroke(progress.done);
  };

  const handleWritingComplete = (mistakes) => {
    const totalMistakes = Math.max(0, Number(mistakes) || 0);
    const wrongStrokes = [...(progress.wrongStrokes || [])].sort((left, right) => left - right);
    setCompletion({ mistakes: totalMistakes, wrongStrokes });
    if (!isKana) {
      const correctStrokeCount = Math.max(0, totalStrokes - wrongStrokes.length);
      onPracticeComplete?.({
        kanjiId: Number(item?.kanjiId ?? item?.id),
        totalMistakes,
        score: Math.round((correctStrokeCount / totalStrokes) * 100),
        correctStrokeCount,
        totalStrokeCount: totalStrokes,
        practiceMode: 'guided',
      });
    }
  };

  const event = progress.event;
  let feedback;
  if (completion) {
    feedback = {
      tone: completion.mistakes === 0 ? 'success' : 'warn',
      icon: completion.mistakes === 0 ? CheckCircle2 : TriangleAlert,
      text: completion.mistakes === 0
        ? trf('Đúng: hoàn thành đủ {0} nét, không có lỗi.', { 0: totalStrokes })
        : trf('Đã hoàn thành sau khi sửa {0} nét sai ({1}); tổng {2} lần thử sai.', {
            0: completion.wrongStrokes.length,
            1: completion.wrongStrokes.join(', '),
            2: completion.mistakes,
          }),
    };
  } else if (event?.type === 'mistake') {
    feedback = {
      tone: 'warn',
      icon: TriangleAlert,
      text: event.backwards
        ? trf('Nét {0}/{1} đang đi ngược chiều. Tổng số lần vẽ sai: {2}. Hãy thử lại.', {
            0: event.stroke,
            1: totalStrokes,
            2: event.mistakes,
          })
        : trf('Nét {0}/{1} chưa đúng. Tổng số lần vẽ sai: {2}. Hãy thử lại.', {
            0: event.stroke,
            1: totalStrokes,
            2: event.mistakes,
          }),
    };
  } else if (event?.type === 'correct') {
    feedback = {
      tone: 'ok',
      icon: CheckCircle2,
      text: trf('Tốt lắm! Nét {0}/{1}', { 0: event.stroke, 1: totalStrokes }),
    };
  } else {
    feedback = {
      tone: 'idle',
      icon: PenLine,
      text: trf('Nét {0}/{1}', { 0: Math.min(progress.done + 1, totalStrokes), 1: totalStrokes }),
    };
  }

  const FeedbackIcon = feedback.icon;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      surface="white"
      title={
        <div className="flex flex-wrap items-center gap-2.5">
          <span lang="ja" className="rp-kanji text-2xl font-bold leading-none text-rp-text">
            {character}
          </span>
          <span>{tr('Thực hành viết chữ')}</span>
        </div>
      }
      titleBadge={
        <div className="flex flex-wrap items-center gap-1.5">
          {!isKana && item.jlptLevels?.[0] && (
            <Badge tone="brand" icon={false} size="sm">
              {item.jlptLevels[0]}
            </Badge>
          )}
          <Badge tone="neutral" icon={false} size="sm">
            {totalStrokes} {tr('nét')}
          </Badge>
        </div>
      }
      description={subtitle}
      subheader={
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <SegmentedControl
            label={tr('Chế độ thực hành')}
            value={activeMode}
            onChange={(val) => {
              if (val !== 'guide' && !canPractice) return;
              setActiveMode(val);
            }}
            options={MODE_OPTIONS.map((opt) => ({
              ...opt,
              disabled: opt.value !== 'guide' && !canPractice,
            }))}
          />

          {(hasPrev || hasNext) && (
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                icon={ArrowLeft}
                disabled={!hasPrev}
                onClick={onPrev}
              >
                {tr('Trước')}
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                iconRight={ArrowRight}
                disabled={!hasNext}
                onClick={onNext}
              >
                {tr('Sau')}
              </Button>
            </div>
          )}
        </div>
      }
    >
      <div className="space-y-5">
        {activeMode === 'guide' ? (
          <StrokeOrderViewer
            character={character}
            isKana={isKana}
            audioUrl={item.audioUrl}
            onPlayAudio={() => speakJapaneseItem(item)}
            canPractice={canPractice}
            onStartPractice={() => setActiveMode('practice')}
            onStrokeCountResolved={setResolvedStrokeCount}
          />
        ) : charDataError ? (
          <Banner tone="warning" title={tr('Chưa có dữ liệu nét viết tương tác')}>
            {tr('Không thể mở bảng vẽ tương tác cho chữ này (chưa có dữ liệu hoặc mất kết nối). Bạn vẫn có thể xem thông tin chi tiết hoặc chọn chữ khác.')}
          </Banner>
        ) : (
          <div className="grid gap-6 md:grid-cols-[minmax(0,296px)_minmax(0,1fr)] md:items-start">
            {/* Writing canvas column */}
            <div ref={boxRef} className="mx-auto w-full max-w-[296px] space-y-3">
              <KanjiWritingCanvas
                key={`${character}-${activeMode}-${attempt}-${size}`}
                character={character}
                charDataLoader={isKana ? loadKanaCharData : undefined}
                mode="guided"
                showCharacter={false}
                outline={outline}
                size={size}
                guides
                quizOptions={{ showHintAfterMisses: 2, leniency: 1.15 }}
                ariaLabel={trf('Khung {0} chữ {1}', { 0: 'luyện viết', 1: character })}
                className="mx-auto shadow-rp-xs"
                onLoadCharDataSuccess={(data) => {
                  setCharDataError(false);
                  if (Array.isArray(data?.strokes) && data.strokes.length > 0) {
                    setResolvedStrokeCount(data.strokes.length);
                  }
                }}
                onLoadCharDataError={() => setCharDataError(true)}
                onReady={(writer) => {
                  writerRef.current = writer;
                }}
                onCorrectStroke={(strokeNum, data) => {
                  setProgress((prev) => ({
                    ...prev,
                    done: strokeNum + 1,
                    mistakes: data?.totalMistakes ?? prev.mistakes,
                    event: { type: 'correct', stroke: strokeNum + 1 },
                  }));
                }}
                onMistake={(data) => {
                  const strokeNumber = data.strokeNum + 1;
                  setProgress((prev) => ({
                    ...prev,
                    mistakes: data.totalMistakes,
                    wrongStrokes: prev.wrongStrokes.includes(strokeNumber)
                      ? prev.wrongStrokes
                      : [...prev.wrongStrokes, strokeNumber],
                    event: {
                      type: 'mistake',
                      stroke: strokeNumber,
                      mistakes: data.totalMistakes,
                      backwards: data.isBackwards,
                    },
                  }));
                }}
                onComplete={handleWritingComplete}
              />

              <ProgressBar
                value={progress.done}
                max={totalStrokes}
                tone={completion ? 'success' : 'brand'}
                size="sm"
                label={tr('Tiến độ các nét')}
              />
            </div>

            {/* Controls & live assessment panel */}
            <div className="min-w-0 space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setOutline((v) => !v)}
                  aria-pressed={outline}
                  icon={outline ? EyeOff : Eye}
                >
                  {outline ? tr('Ẩn mẫu') : tr('Hiện mẫu')}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={Boolean(completion)}
                  onClick={triggerHint}
                  icon={Lightbulb}
                >
                  {tr('Gợi ý')}
                </Button>

                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={restartWriting}
                  icon={RotateCcw}
                >
                  {tr('Viết lại')}
                </Button>

                {isKana ? (
                  <KanaAudioButton audioUrl={item.audioUrl} character={character} />
                ) : (
                  <Button
                    type="button"
                    variant="soft"
                    size="sm"
                    icon={Volume2}
                    onClick={() => speakJapaneseItem(item)}
                  >
                    {tr('Nghe phát âm')}
                  </Button>
                )}
              </div>

              <p className="text-xs leading-5 text-rp-text-muted">
                {tr('Viết theo nét mẫu trên khung. Bạn có thể ẩn/hiện mẫu hoặc dùng gợi ý nét tiếp theo khi cần.')}
              </p>

              <div
                role="status"
                aria-live="polite"
                className={cx(
                  'flex items-start gap-2.5 rounded-rp-input border px-3.5 py-2.5 text-[13px] font-medium leading-5',
                  feedback.tone === 'success' && 'border-rp-success-line bg-rp-success-bg text-rp-success',
                  feedback.tone === 'warn' && 'border-rp-warning-line bg-rp-warning-bg text-rp-warning',
                  feedback.tone === 'ok' && 'border-rp-brand-border bg-rp-brand-tint text-rp-brand-strong',
                  feedback.tone === 'idle' && 'border-rp-line bg-rp-surface-subtle text-rp-text-2',
                )}
              >
                <FeedbackIcon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                <span className="min-w-0 flex-1">{feedback.text}</span>
              </div>

              {completion && (
                <div className="rounded-rp-input border border-rp-line bg-rp-surface-subtle px-4 py-3 text-[13px] text-rp-text-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Button type="button" variant="secondary" size="sm" onClick={restartWriting} icon={RotateCcw}>
                      {tr('Luyện lại')}
                    </Button>
                    {hasNext && (
                      <Button type="button" variant="primary" size="sm" onClick={onNext} iconRight={ArrowRight}>
                        {tr('Chữ tiếp theo')}
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        <p className="border-t border-rp-line pt-3 text-[11px] text-rp-text-muted">
          {tr('Nguồn dữ liệu nét viết:')}{' '}
          {isKana ? (
            <>
              <a href="https://kanjivg.tagaini.net/" target="_blank" rel="noreferrer" className="underline">
                KanjiVG · Ulrich Apel
              </a>
              {' · '}
              <a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noreferrer" className="underline">
                CC BY-SA 3.0
              </a>
            </>
          ) : (
            <span>HanziWriter · MakeMeAHanzi (LGPL)</span>
          )}
        </p>
      </div>
    </Modal>
  );
}
