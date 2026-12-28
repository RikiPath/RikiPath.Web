import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Brain,
  CheckCircle2,
  Eye,
  EyeOff,
  Lightbulb,
  PenLine,
  PlayCircle,
  RotateCcw,
  Sparkles,
  TriangleAlert,
  Volume2,
} from 'lucide-react';
import KanjiWritingCanvas from './KanjiWritingCanvas.jsx';
import StrokeOrderViewer from './StrokeOrderViewer.jsx';
import { loadKanaCharData } from '@/features/kanji/utils/kanaCharData.js';
import { extractWritableWordChars } from '@/features/kanji/utils/vocabWriting.js';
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
  { value: 'guided', label: 'Luyện nét' },
  { value: 'recall', label: 'Tự nhớ' },
  { value: 'guide', label: 'Xem nét mẫu' },
];

function speakVocab(word, reading, audioUrl) {
  if (audioUrl && typeof Audio !== 'undefined') {
    const audio = new Audio(audioUrl);
    audio.play().catch(() => {});
    return;
  }
  if (typeof window === 'undefined' || !window.speechSynthesis) return;
  const text = String(reading || word || '').trim();
  if (!text) return;
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'ja-JP';
  utterance.rate = 0.85;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}

/**
 * Interactive writing practice modal for a Japanese vocabulary word (especially 2+ character Kanji compounds).
 * Learners practice writing each character in sequence (e.g. 人 → 材 for 人材), either with faint stroke guides
 * or in Memory Recall mode (word hidden until written) to reinforce long-term retention.
 */
export default function VocabWordWritingModal({
  open,
  onClose,
  words = [],
  initialWordIndex = 0,
}) {
  const { tr, trf } = useLocale();
  const writerRef = useRef(null);
  const autoAdvanceTimerRef = useRef(null);

  const safeWords = useMemo(
    () => (Array.isArray(words) ? words.filter((w) => extractWritableWordChars(w?.word).length > 0) : []),
    [words],
  );

  const clampedInitial = Math.max(0, Math.min(initialWordIndex, Math.max(0, safeWords.length - 1)));
  const [wordIndex, setWordIndex] = useState(clampedInitial);
  const [mode, setMode] = useState('guided'); // guided | recall | guide
  const [charIndex, setCharIndex] = useState(0);
  const [outlineOverride, setOutlineOverride] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [charDataError, setCharDataError] = useState(false);
  const [strokeMeta, setStrokeMeta] = useState({ done: 0, total: 1, mistakes: 0, lastEvent: null });
  const [completedChars, setCompletedChars] = useState({}); // { [charIdx]: { mistakes, totalStrokes } }

  // Reset state whenever modal opens or target word changes.
  const openSyncKey = open ? `${clampedInitial}:${safeWords[clampedInitial]?.id ?? safeWords[clampedInitial]?.word ?? ''}` : 'closed';
  const [prevOpenSyncKey, setPrevOpenSyncKey] = useState(openSyncKey);
  if (prevOpenSyncKey !== openSyncKey) {
    setPrevOpenSyncKey(openSyncKey);
    if (open) {
      setWordIndex(clampedInitial);
      setMode('guided');
      setCharIndex(0);
      setOutlineOverride(null);
      setAttempt((n) => n + 1);
      setCharDataError(false);
      setStrokeMeta({ done: 0, total: 1, mistakes: 0, lastEvent: null });
      setCompletedChars({});
    }
  }

  useEffect(() => () => {
    if (autoAdvanceTimerRef.current) clearTimeout(autoAdvanceTimerRef.current);
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
  }, []);

  const currentWord = safeWords[wordIndex] || null;
  const charSteps = useMemo(
    () => (currentWord ? extractWritableWordChars(currentWord.word) : []),
    [currentWord],
  );
  const safeCharIndex = Math.max(0, Math.min(charIndex, Math.max(0, charSteps.length - 1)));
  const activeStep = charSteps[safeCharIndex] || null;

  const isRecall = mode === 'recall';
  const isGuide = mode === 'guide';
  const showOutline = outlineOverride !== null ? outlineOverride : !isRecall;

  const completedCount = Object.keys(completedChars).length;
  const wordFinished = charSteps.length > 0 && completedCount >= charSteps.length;
  const totalWordMistakes = Object.values(completedChars).reduce((sum, entry) => sum + (entry?.mistakes || 0), 0);

  const resetForWord = useCallback((nextWordIdx, nextMode = mode) => {
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    setWordIndex(nextWordIdx);
    setMode(nextMode);
    setCharIndex(0);
    setOutlineOverride(null);
    setAttempt((n) => n + 1);
    setCharDataError(false);
    setStrokeMeta({ done: 0, total: 1, mistakes: 0, lastEvent: null });
    setCompletedChars({});
  }, [mode]);

  const selectCharStep = useCallback((nextIdx) => {
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    setCharIndex(nextIdx);
    setAttempt((n) => n + 1);
    setCharDataError(false);
    setStrokeMeta({ done: 0, total: 1, mistakes: 0, lastEvent: null });
  }, []);

  const handleModeChange = (nextMode) => {
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    setMode(nextMode);
    setOutlineOverride(null);
    setCharIndex(0);
    setAttempt((n) => n + 1);
    setCharDataError(false);
    setStrokeMeta({ done: 0, total: 1, mistakes: 0, lastEvent: null });
    setCompletedChars({});
  };

  const handleCharComplete = (mistakes) => {
    const cleanMistakes = Math.max(0, Number(mistakes) || 0);
    const totalStrokes = Math.max(1, strokeMeta.total || 1);
    const nextCompleted = {
      ...completedChars,
      [safeCharIndex]: { mistakes: cleanMistakes, totalStrokes },
    };
    setCompletedChars(nextCompleted);

    // Find next unfinished character in the word
    const nextUnfinished = charSteps.findIndex((_, idx) => idx > safeCharIndex && !nextCompleted[idx]);
    const fallbackUnfinished = nextUnfinished >= 0
      ? nextUnfinished
      : charSteps.findIndex((_, idx) => !nextCompleted[idx]);

    if (fallbackUnfinished >= 0) {
      if (autoAdvanceTimerRef.current) clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = setTimeout(() => {
        selectCharStep(fallbackUnfinished);
      }, 650);
    } else if (currentWord) {
      speakVocab(currentWord.word, currentWord.reading, currentWord.audioUrl);
    }
  };

  const handleSkipBrokenChar = () => {
    handleCharComplete(0);
  };

  const triggerHint = () => {
    const writer = writerRef.current;
    if (!writer || charDataError || isGuide) return;
    writer.highlightStroke(strokeMeta.done);
  };

  if (!currentWord || !activeStep) return null;

  const hasPrevWord = wordIndex > 0;
  const hasNextWord = wordIndex < safeWords.length - 1;
  const wordLevels = Array.isArray(currentWord.levels) && currentWord.levels.length > 0
    ? currentWord.levels
    : currentWord.jlptLevelName
      ? String(currentWord.jlptLevelName).split(/[,/\s]+/).filter(Boolean)
      : [];

  const charDataLoader = activeStep.script === 'kana' ? loadKanaCharData : undefined;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      variant="workspace"
      title={tr('Luyện viết từ vựng theo cặp chữ')}
      titleBadge={
        safeWords.length > 1 ? (
          <Badge tone="neutral" icon={false} size="sm">
            {wordIndex + 1} / {safeWords.length}
          </Badge>
        ) : null
      }
      description={tr('Viết nối tiếp từng chữ trong từ vựng để ghi nhớ mặt chữ, cách đọc và nghĩa lâu hơn.')}
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {safeWords.length > 1 && (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  icon={ArrowLeft}
                  disabled={!hasPrevWord}
                  onClick={() => resetForWord(wordIndex - 1)}
                >
                  {tr('Từ trước')}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  iconRight={ArrowRight}
                  disabled={!hasNextWord}
                  onClick={() => resetForWord(wordIndex + 1)}
                >
                  {tr('Từ tiếp theo')}
                </Button>
              </>
            )}
          </div>
          <Button type="button" size="sm" variant="primary" onClick={onClose}>
            {tr('Hoàn tất')}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Top Word Identity Card */}
        <div className="rounded-rp-card border border-rp-line bg-white p-4 shadow-rp-xs">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span lang="ja" className="text-sm font-semibold text-rp-brand-strong">
                  {currentWord.reading || currentWord.word}
                </span>
                {wordLevels.map((lvl) => (
                  <Badge key={lvl} tone="brand" icon={false} size="sm">{lvl}</Badge>
                ))}
              </div>
              <p className="text-base font-bold text-rp-text">{currentWord.meaning || '—'}</p>
              {currentWord.exampleSentence && (
                <p lang="ja" className="text-xs text-rp-text-muted">{currentWord.exampleSentence}</p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="soft"
                icon={Volume2}
                onClick={() => speakVocab(currentWord.word, currentWord.reading, currentWord.audioUrl)}
              >
                {tr('Nghe từ')}
              </Button>
              <SegmentedControl
                size="sm"
                label={tr('Chế độ luyện viết từ')}
                value={mode}
                onChange={handleModeChange}
                options={MODE_OPTIONS.map((opt) => ({ value: opt.value, label: tr(opt.label) }))}
              />
            </div>
          </div>

          {/* Character sequence slots (e.g. [人] → [材]) */}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {charSteps.map((step, idx) => {
              const isDone = Boolean(completedChars[idx]);
              const isActive = idx === safeCharIndex && !wordFinished;
              const hiddenInRecall = isRecall && !isDone && !showOutline;
              return (
                <div key={`${step.char}-${idx}`} className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => selectCharStep(idx)}
                    className={cx(
                      'rp-focus relative flex h-14 min-w-[56px] flex-col items-center justify-center rounded-xl border px-3 transition-all',
                      isDone
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                        : isActive
                          ? 'border-rp-brand bg-rp-brand-tint/60 text-rp-brand-strong ring-2 ring-rp-brand/20'
                          : 'border-rp-line bg-rp-surface-subtle text-rp-text hover:border-rp-brand-border',
                    )}
                    title={trf('Chữ thứ {0}', { 0: idx + 1 })}
                  >
                    <span lang="ja" className="rp-kanji text-2xl font-semibold leading-none">
                      {hiddenInRecall ? '？' : step.char}
                    </span>
                    <span className="mt-1 text-[10px] font-medium opacity-75">
                      {isDone ? tr('Xong') : `${idx + 1}/${charSteps.length}`}
                    </span>
                    {isDone && (
                      <CheckCircle2
                        aria-hidden="true"
                        className="absolute -right-1.5 -top-1.5 h-4 w-4 rounded-full bg-white text-emerald-600"
                      />
                    )}
                  </button>
                  {idx < charSteps.length - 1 && (
                    <ArrowRight aria-hidden="true" className="h-3.5 w-3.5 text-rp-text-muted" />
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Completion celebration card OR Active Character Canvas */}
        {wordFinished && !isGuide ? (
          <div className="rounded-rp-card border border-emerald-200 bg-white p-6 text-center shadow-rp-xs">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
              <Sparkles aria-hidden="true" className="h-6 w-6" />
            </div>
            <p lang="ja" className="rp-kanji text-4xl font-semibold text-rp-text">
              {currentWord.word}
            </p>
            <p lang="ja" className="mt-1 text-sm font-medium text-rp-brand-strong">
              {currentWord.reading}
            </p>
            <p className="mt-1 text-sm text-rp-text-2">{currentWord.meaning}</p>

            <p className="mt-3 text-xs font-medium text-emerald-700">
              {totalWordMistakes === 0
                ? trf('Xuất sắc! Bạn đã viết chuẩn cả {0} chữ mà không sai nét nào.', { 0: charSteps.length })
                : trf('Đã hoàn thành đủ {0} chữ trong từ (tổng {1} lần chỉnh nét).', {
                  0: charSteps.length,
                  1: totalWordMistakes,
                })}
            </p>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              {mode !== 'recall' && (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  icon={Brain}
                  onClick={() => handleModeChange('recall')}
                >
                  {tr('Thử viết Tự nhớ (ẩn chữ)')}
                </Button>
              )}
              <Button
                type="button"
                variant="secondary"
                size="sm"
                icon={RotateCcw}
                onClick={() => resetForWord(wordIndex, mode)}
              >
                {tr('Viết lại từ này')}
              </Button>
              {hasNextWord && (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  iconRight={ArrowRight}
                  onClick={() => resetForWord(wordIndex + 1, mode)}
                >
                  {tr('Luyện từ tiếp theo')}
                </Button>
              )}
            </div>
          </div>
        ) : (
          <div className="rounded-rp-card border border-rp-line bg-white p-4 shadow-rp-xs sm:p-5">
            {isGuide ? (
              <div className="flex flex-col items-center gap-3">
                <p className="text-xs font-medium text-rp-text-muted">
                  {trf('Đang xem thứ tự nét của chữ thứ {0}/{1}: ', { 0: safeCharIndex + 1, 1: charSteps.length })}
                  <strong lang="ja" className="text-sm text-rp-text">{activeStep.char}</strong>
                </p>
                <StrokeOrderViewer
                  key={`guide-${currentWord.word}-${safeCharIndex}-${activeStep.char}`}
                  character={activeStep.char}
                  charDataLoader={charDataLoader}
                  size={240}
                />
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    icon={PenLine}
                    onClick={() => handleModeChange('guided')}
                  >
                    {tr('Chuyển sang Luyện viết')}
                  </Button>
                  {safeCharIndex < charSteps.length - 1 && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      iconRight={ArrowRight}
                      onClick={() => selectCharStep(safeCharIndex + 1)}
                    >
                      {tr('Xem chữ kế tiếp')}
                    </Button>
                  )}
                </div>
              </div>
            ) : (
              <div className="grid gap-5 md:grid-cols-[268px_minmax(0,1fr)] md:items-center">
                {/* Left: Interactive Canvas */}
                <div className="flex flex-col items-center gap-2.5">
                  {charDataError ? (
                    <div className="flex h-[256px] w-[256px] flex-col items-center justify-center rounded-[24px] border border-dashed border-rp-line bg-rp-surface-subtle p-4 text-center">
                      <TriangleAlert aria-hidden="true" className="mb-2 h-6 w-6 text-rp-warning" />
                      <p className="text-xs text-rp-text-muted">
                        {trf('Chưa có dữ liệu nét cho chữ "{0}".', { 0: activeStep.char })}
                      </p>
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        className="mt-3"
                        onClick={handleSkipBrokenChar}
                      >
                        {tr('Bỏ qua chữ này')}
                      </Button>
                    </div>
                  ) : (
                    <KanjiWritingCanvas
                      key={`practice-${wordIndex}-${safeCharIndex}-${activeStep.char}-${mode}-${attempt}`}
                      character={activeStep.char}
                      charDataLoader={charDataLoader}
                      mode="guided"
                      showCharacter={false}
                      outline={showOutline}
                      guides
                      size={256}
                      drawingWidth={34}
                      ariaLabel={trf('Khung luyện viết chữ thứ {0} của từ {1}', { 0: safeCharIndex + 1, 1: currentWord.word })}
                      onReady={(writer) => {
                        writerRef.current = writer;
                      }}
                      onLoadCharDataSuccess={(data) => {
                        setCharDataError(false);
                        setStrokeMeta((prev) => ({
                          ...prev,
                          total: Array.isArray(data?.strokes) && data.strokes.length > 0 ? data.strokes.length : 1,
                        }));
                      }}
                      onLoadCharDataError={() => setCharDataError(true)}
                      onCorrectStroke={(strokeNum) => {
                        setStrokeMeta((prev) => ({
                          ...prev,
                          done: Math.max(prev.done, Number(strokeNum) + 1),
                          lastEvent: { type: 'correct', stroke: Number(strokeNum) + 1 },
                        }));
                      }}
                      onMistake={(stroke) => {
                        setStrokeMeta((prev) => ({
                          ...prev,
                          mistakes: prev.mistakes + 1,
                          lastEvent: {
                            type: 'mistake',
                            stroke: Number(stroke?.strokeNum ?? prev.done) + 1,
                            backwards: Boolean(stroke?.isBackwards),
                          },
                        }));
                      }}
                      onComplete={handleCharComplete}
                    />
                  )}
                </div>

                {/* Right: Live progress, feedback & controls */}
                <div className="space-y-4">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold uppercase tracking-[0.06em] text-rp-brand-strong">
                        {trf('Chữ {0} / {1}', { 0: safeCharIndex + 1, 1: charSteps.length })}
                        {isRecall ? ` · ${tr('Chế độ Tự nhớ')}` : ''}
                      </span>
                      <span className="text-xs tabular-nums text-rp-text-muted">
                        {trf('{0}/{1} nét', { 0: strokeMeta.done, 1: strokeMeta.total })}
                      </span>
                    </div>
                    <ProgressBar
                      value={Math.min(100, Math.round((strokeMeta.done / Math.max(1, strokeMeta.total)) * 100))}
                      size="sm"
                    />
                  </div>

                  {strokeMeta.lastEvent?.type === 'mistake' ? (
                    <Banner tone="warning" compact>
                      {strokeMeta.lastEvent.backwards
                        ? trf('Nét {0} đang vẽ ngược chiều — thử vẽ lại đúng chiều nhé.', { 0: strokeMeta.lastEvent.stroke })
                        : trf('Nét {0} chưa khớp vị trí/thứ tự — bấm "Gợi ý nét" nếu cần xem mẫu.', { 0: strokeMeta.lastEvent.stroke })}
                    </Banner>
                  ) : (
                    <p className="text-xs leading-relaxed text-rp-text-muted">
                      {isRecall
                        ? tr('Hãy nhớ lại mặt chữ dựa theo cách đọc và nghĩa ở trên, sau đó vẽ đúng thứ tự nét. Viết xong chữ này hệ thống sẽ tự chuyển sang chữ tiếp theo trong cặp từ.')
                        : tr('Vẽ theo nét mờ bên trái. Viết xong chữ này hệ thống sẽ tự chuyển mượt sang chữ tiếp theo trong từ vựng.')}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="soft"
                      size="sm"
                      icon={Lightbulb}
                      disabled={charDataError}
                      onClick={triggerHint}
                    >
                      {tr('Gợi ý nét')}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      icon={showOutline ? EyeOff : Eye}
                      disabled={charDataError}
                      onClick={() => setOutlineOverride(!showOutline)}
                    >
                      {showOutline ? tr('Ẩn nét mờ') : tr('Hiện nét mờ')}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      icon={RotateCcw}
                      onClick={() => selectCharStep(safeCharIndex)}
                    >
                      {tr('Viết lại chữ này')}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      icon={PlayCircle}
                      onClick={() => setMode('guide')}
                    >
                      {tr('Xem nét mẫu')}
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
