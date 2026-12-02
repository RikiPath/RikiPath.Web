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
  ShieldCheck,
  TriangleAlert,
  Volume2,
} from 'lucide-react';
import StrokeOrderViewer from './StrokeOrderViewer.jsx';
import KanaAudioButton from './KanaAudioButton.jsx';
import KanjiWritingCanvas from './KanjiWritingCanvas.jsx';
import { hasKanaStrokeData, loadKanaCharData } from '@/features/kanji/utils/kanaCharData.js';
import { computeWritingScore } from '@/features/kanji/utils/kanjiLibrary.js';
import {
  Badge,
  Banner,
  Button,
  Modal,
  ProgressBar,
  SakuraLoader,
  SegmentedControl,
  cx,
} from '@/components/ui';
import { currentIntlTag, useLocale } from '@/locales/locale.js';

const MODE_OPTIONS = [
  { value: 'guide', label: 'Hướng dẫn' },
  { value: 'practice', label: 'Luyện viết' },
  { value: 'test', label: 'Kiểm tra' },
];

const TEST_PASS_MIN_SCORE = 70;
const TEST_MAX_MISTAKES = 3;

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
 * - `practice`: HanziWriter guided quiz (outline toggle, hint, restart, progress persistence)
 * - `test`: HanziWriter strict free-write assessment (no outline, shape/order/direction evaluation)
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
  onSubmitPractice,
  submitting = false,
  lastResult = null,
  saveError = null,
}) {
  const { tr, trf, locale } = useLocale();
  const isKana = script === 'hiragana' || script === 'katakana';
  const boxRef = useRef(null);
  const writerRef = useRef(null);
  const size = useSquareCanvasSize(boxRef);

  const [internalMode, setInternalMode] = useState(initialMode);
  const activeMode = controlledMode || internalMode;
  const setActiveMode = (next) => {
    if (onModeChange) onModeChange(next);
    else setInternalMode(next);
  };

  const [outline, setOutline] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [resolvedStrokeCount, setResolvedStrokeCount] = useState(item?.strokeCount || 1);
  const [charDataError, setCharDataError] = useState(false);
  const [progress, setProgress] = useState({ done: 0, mistakes: 0, event: null });
  const [completion, setCompletion] = useState(null); // { mistakes, score, passed, mode, saving }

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
    setProgress({ done: 0, mistakes: 0, event: null });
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

  const isTestMode = activeMode === 'test';
  const subtitle = isKana
    ? `${script === 'katakana' ? 'Katakana' : 'Hiragana'} · / ${item.romaji || character} /`
    : [item.sinoVietnamese, item.meaning].filter(Boolean).join(' · ') || tr('Hán tự Kanji');

  const restartWriting = () => {
    setAttempt((n) => n + 1);
    setProgress({ done: 0, mistakes: 0, event: null });
    setCompletion(null);
  };

  const triggerHint = () => {
    const writer = writerRef.current;
    if (!writer || completion || isTestMode || charDataError) return;
    writer.highlightStroke(progress.done);
  };

  const handleWritingComplete = async (mistakes) => {
    const { score } = computeWritingScore(mistakes, totalStrokes);
    const passed = !isTestMode || (score >= TEST_PASS_MIN_SCORE && mistakes <= TEST_MAX_MISTAKES);
    const practiceMode = isTestMode ? 'free' : 'guided';

    setCompletion({
      mistakes,
      score,
      passed,
      mode: practiceMode,
      saving: Boolean(passed && onSubmitPractice),
    });

    if (passed && onSubmitPractice) {
      try {
        await onSubmitPractice({ item, totalMistakes: mistakes, score, practiceMode });
      } finally {
        setCompletion((prev) => (prev ? { ...prev, saving: false } : prev));
      }
    }
  };

  const event = progress.event;
  let feedback;
  if (completion) {
    if (isTestMode && !completion.passed) {
      feedback = {
        tone: 'warn',
        icon: TriangleAlert,
        text: trf('Chưa đạt yêu cầu kiểm tra ({0}/100 điểm, {1} lần sai). Hãy viết lại đúng thứ tự và hướng nét.', {
          0: completion.score,
          1: completion.mistakes,
        }),
      };
    } else if (isTestMode) {
      feedback = {
        tone: 'success',
        icon: ShieldCheck,
        text: trf('Đạt kiểm tra tự viết ({0}/100 điểm, {1} lỗi)!', {
          0: completion.score,
          1: completion.mistakes,
        }),
      };
    } else {
      feedback = {
        tone: 'success',
        icon: CheckCircle2,
        text: completion.mistakes === 0
          ? tr('Hoàn thành luyện viết, không sai nét nào!')
          : trf('Hoàn thành luyện viết với {0} lần chưa đúng.', { 0: completion.mistakes }),
      };
    }
  } else if (event?.type === 'mistake') {
    feedback = {
      tone: 'warn',
      icon: TriangleAlert,
      text: event.backwards ? tr('Ngược chiều nét. Hãy thử lại.') : tr('Nét chưa đúng. Hãy thử lại.'),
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
      text: isTestMode
        ? trf('Tự viết không mẫu — Nét {0}/{1}', { 0: Math.min(progress.done + 1, totalStrokes), 1: totalStrokes })
        : trf('Nét {0}/{1}', { 0: Math.min(progress.done + 1, totalStrokes), 1: totalStrokes }),
    };
  }

  const nextReview = lastResult?.nextReviewDate ? new Date(lastResult.nextReviewDate) : null;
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
                isNew={Boolean(item.isNew)}
                charDataLoader={isKana ? loadKanaCharData : undefined}
                mode={isTestMode ? 'free' : 'guided'}
                showCharacter={false}
                outline={isTestMode ? false : outline}
                size={size}
                guides
                quizOptions={
                  isTestMode
                    ? { showHintAfterMisses: 3, leniency: 1.0 }
                    : { showHintAfterMisses: 2, leniency: 1.15 }
                }
                ariaLabel={trf('Khung {0} chữ {1}', {
                  0: isTestMode ? 'kiểm tra tự viết' : 'luyện viết',
                  1: character,
                })}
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
                  setProgress({
                    done: strokeNum + 1,
                    mistakes: data?.totalMistakes ?? 0,
                    event: { type: 'correct', stroke: strokeNum + 1 },
                  });
                }}
                onMistake={(data) => {
                  setProgress((prev) => ({
                    ...prev,
                    mistakes: data.totalMistakes,
                    event: {
                      type: 'mistake',
                      stroke: data.strokeNum + 1,
                      backwards: data.isBackwards,
                    },
                  }));
                }}
                onComplete={handleWritingComplete}
              />

              <ProgressBar
                value={progress.done}
                max={totalStrokes}
                tone={completion ? (completion.passed ? 'success' : 'warning') : 'brand'}
                size="sm"
                label={tr('Tiến độ các nét')}
              />
            </div>

            {/* Controls & live assessment panel */}
            <div className="min-w-0 space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                {!isTestMode && (
                  <>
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
                  </>
                )}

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
                {isTestMode
                  ? tr('Chế độ kiểm tra ẩn nét mẫu và đánh giá theo hình dạng, thứ tự và hướng nét chuẩn (đạt từ 70/100 điểm, tối đa 3 lỗi).')
                  : tr('Viết theo nét mẫu trên khung. Bạn có thể ẩn/hiện mẫu hoặc dùng gợi ý nét tiếp theo khi cần.')}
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
                <div className="space-y-3 rounded-rp-input border border-rp-line bg-rp-surface-subtle px-4 py-3 text-[13px] text-rp-text-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-rp-text">
                      {trf('Điểm đánh giá: {0}/100', { 0: completion.score })}
                    </span>
                    <span className="text-xs text-rp-text-muted">
                      {trf('Số lỗi: {0}', { 0: completion.mistakes })}
                    </span>
                  </div>

                  {(completion.saving || submitting) && (
                    <SakuraLoader variant="inline" size={16} context="writing" label={tr('Đang lưu kết quả…')} />
                  )}

                  {!(completion.saving || submitting) && completion.passed && !saveError && nextReview && !Number.isNaN(nextReview.getTime()) && (
                    <p className="text-xs font-medium text-rp-success">
                      {trf('Đã đồng bộ tiến độ. Lần ôn kế: {0}', {
                        0: nextReview.toLocaleDateString(currentIntlTag(locale)),
                      })}
                    </p>
                  )}

                  {!(completion.saving || submitting) && saveError && (
                    <p role="alert" className="text-xs text-rp-danger">
                      {typeof saveError === 'string' ? saveError : tr('Chưa đồng bộ được tiến độ lên máy chủ.')}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Button type="button" variant="secondary" size="sm" onClick={restartWriting} icon={RotateCcw}>
                      {isTestMode && !completion.passed ? tr('Kiểm tra lại') : tr('Luyện lại')}
                    </Button>
                    {!isTestMode && (
                      <Button type="button" variant="soft" size="sm" onClick={() => setActiveMode('test')} icon={ShieldCheck}>
                        {tr('Thử kiểm tra không mẫu')}
                      </Button>
                    )}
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
