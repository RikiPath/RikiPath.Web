import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import {
  Banner,
  Button,
  SakuraLoader,
  cx,
} from '@/components/ui';
import CustomAudioPlayer from './CustomAudioPlayer.jsx';
import FeedbackDrawer from './FeedbackDrawer.jsx';
import SplitPassagePane from './SplitPassagePane.jsx';
import {
  extractEvidenceQuotes,
  resolveListeningTranscriptParsed,
  resolveSplitPassageBlocks,
} from '../utils/passageSplitter.js';
import { playCorrectSound, playIncorrectSound } from '../utils/soundEffects.js';
import {
  MISTAKE_REVIEW_MAX_RETRIES,
  acknowledgeMistake,
  createMistakeReview,
  currentMistakeId,
  isMistakeReviewDone,
  recordMistakeAnswer,
  remainingMistakes,
  retryCountOf,
} from '../utils/mistakeReviewQueue.js';
import { useLocale } from '@/locales/locale.js';
import './lessonPlayerAnimations.css';

/**
 * Interactive single-question-at-a-time runner supporting:
 * - Split-Screen 2-column mode (Desktop >=1024px) & Sticky Collapsible Top-Bottom mode (<1024px)
 *   for Reading, Listening, and passage/audio-backed questions
 * - Centered 1-column mode for standalone Vocab, Kanji, and Grammar questions
 * - Touch-friendly Option Cards with keyboard shortcuts 1–4 and Enter
 * - 2-step check loop (Chọn -> Kiểm tra -> FeedbackDrawer -> Tiếp tục) scoped inside the active column
 * - Mistake review mode: a fixed "Còn {remaining}/{totalUnique}" counter (see mistakeReviewQueue.js); a wrong answer
 *   re-queues the question, and after MISTAKE_REVIEW_MAX_RETRIES wrong answers the answer is shown and the round moves on.
 *   Nothing is sent to SRS during the lesson: LessonPlayer offers the mistakes in the end-of-lesson SRS picker.
 */
export default function InteractiveQuizStep({
  questions = [],
  passages = [],
  readingPassages = [],
  skillKind = 'vocab',
  lessonTitle = '',
  lessonAudioUrl = null,
  lessonTranscript = '',
  attemptId = null,
  isMistakeReview = false,
  isMicroCheck = false,
  splitScreen = false,
  readingFontSize = 18,
  minFontSize = 15,
  maxFontSize = 24,
  onChangeReadingFontSize = null,
  loadingQuestions = false,
  lockedBannerText = null,
  submitting = false,
  checkCache = {},
  onCheckQuestion,
  onQuestionOutcome,
  onProgressTick,
  onRevealTranslation,
  onMistakeCapped,
  onComplete,
}) {
  const { tr, trf } = useLocale();
  const [queue, setQueue] = useState(() => questions);
  const [cursor, setCursor] = useState(0);
  const [selectedOptionId, setSelectedOptionId] = useState(null);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState(null);
  const [checkResult, setCheckResult] = useState(null);
  const [shakeOptionId, setShakeOptionId] = useState(null);
  const [review, setReview] = useState(() => createMistakeReview((questions ?? []).map((q) => q?.questionId)));
  const [reviewTurn, setReviewTurn] = useState(0);

  const questionsSignature = (questions ?? []).map((q) => q?.questionId ?? '').join(',');
  const [prevQuestionsSig, setPrevQuestionsSig] = useState(questionsSignature);
  if (prevQuestionsSig !== questionsSignature) {
    setPrevQuestionsSig(questionsSignature);
    setQueue(questions);
    setCursor(0);
    setReview(createMistakeReview((questions ?? []).map((q) => q?.questionId)));
    setReviewTurn(0);
    setSelectedOptionId(null);
    setCheckResult(null);
    setCheckError(null);
    setShakeOptionId(null);
  }

  const rightPaneRef = useRef(null);
  const feedbackAnchorRef = useRef(null);

  const reviewQuestionId = isMistakeReview ? currentMistakeId(review) : null;
  const currentQuestion = isMistakeReview
    ? (queue.find((q) => q.questionId === reviewQuestionId) ?? null)
    : (queue[cursor] ?? null);
  // Re-keys the question card (enter animation, scroll reset) on every turn, including a re-queued question.
  const turnKey = isMistakeReview ? reviewTurn : cursor;
  const progressDone = isMistakeReview ? review.resolved.length : cursor;
  const progressTotal = isMistakeReview ? review.totalUnique : queue.length;

  useEffect(() => {
    onProgressTick?.(progressDone, progressTotal);
  }, [progressDone, progressTotal, onProgressTick]);

  useEffect(() => {
    if (rightPaneRef.current) {
      rightPaneRef.current.scrollTop = 0;
    }
  }, [turnKey]);

  useEffect(() => {
    if (!checkResult) return;
    feedbackAnchorRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
  }, [checkResult]);

  const passage = currentQuestion?.passageCode
    ? (passages ?? []).find((p) => p.passageCode === currentQuestion.passageCode) ?? null
    : ((passages ?? []).length === 1 ? passages[0] : null);

  const activeAudioUrl = passage?.audioUrl || lessonAudioUrl || null;
  const activeImageUrl = passage?.imageUrl || null;

  const passageData = resolveSplitPassageBlocks({
    currentPassage: passage,
    attemptPassages: passages,
    readingPassages,
    lessonTranscript,
    skillKind,
  });

  const listeningTranscript = resolveListeningTranscriptParsed({
    checkResult,
    currentPassage: passage,
    attemptPassages: passages,
    lessonTranscript,
  });

  const hasSplitPassage = Boolean(
    !isMicroCheck && (
      splitScreen
      || skillKind === 'reading'
      || skillKind === 'listening'
      || passageData.hasJapanesePassage
      || activeAudioUrl
    ),
  );

  const evidenceQuotes = checkResult?.explanation && passageData.hasJapanesePassage
    ? extractEvidenceQuotes(checkResult.explanation, passageData.fullJapaneseText)
    : [];

  const evaluateLocalFromCache = (question, optId) => {
    const cached = checkCache?.[question.questionId];
    if (!cached || cached.correctOptionId == null) return null;
    const chosen = (question.options ?? []).find((o) => o.optionId === optId);
    const isCorrect = Number(optId) === Number(cached.correctOptionId);
    return {
      questionId: question.questionId,
      selectedOptionId: optId,
      selectedOptionText: chosen?.optionText ?? '',
      correctOptionId: cached.correctOptionId,
      correctOptionText: cached.correctOptionText,
      isCorrect,
      explanation: cached.explanation,
      audioTranscript: cached.audioTranscript,
      passageText: cached.passageText,
    };
  };

  const handleCheck = async () => {
    if (!currentQuestion || selectedOptionId == null || checking || checkResult) return;
    setCheckError(null);
    setChecking(true);
    try {
      let result = evaluateLocalFromCache(currentQuestion, selectedOptionId);
      if (!result) {
        result = await onCheckQuestion?.(attemptId, currentQuestion, selectedOptionId);
      }
      if (!result) {
        throw new Error('Không nhận được kết quả kiểm tra câu hỏi.');
      }

      setCheckResult(result);
      if (result.isCorrect) {
        playCorrectSound();
      } else {
        playIncorrectSound();
        setShakeOptionId(selectedOptionId);
      }

      onQuestionOutcome?.({
        question: currentQuestion,
        selectedOptionId,
        result,
        isMistakeReview,
        isMicroCheck,
      });
    } catch (err) {
      setCheckError(err?.message || tr('Chưa kiểm tra được câu trả lời. Vui lòng thử lại.'));
    } finally {
      setChecking(false);
    }
  };

  // Mistake review: this wrong answer reaches the retry cap → show the answer and resolve the question.
  const capReached = Boolean(
    isMistakeReview && checkResult && !checkResult.isCorrect && currentQuestion
      && retryCountOf(review, currentQuestion.questionId) + 1 >= MISTAKE_REVIEW_MAX_RETRIES,
  );

  const resetAnswerState = () => {
    setSelectedOptionId(null);
    setCheckResult(null);
    setCheckError(null);
    setShakeOptionId(null);
  };

  const handleContinue = () => {
    if (!checkResult || submitting) return;

    if (isMistakeReview) {
      if (!currentQuestion) return;
      const id = currentQuestion.questionId;
      let next = recordMistakeAnswer(review, id, Boolean(checkResult.isCorrect));
      if (capReached) {
        next = acknowledgeMistake(next, id);
        onMistakeCapped?.(currentQuestion);
      }
      resetAnswerState();
      setReview(next);
      if (isMistakeReviewDone(next)) {
        onComplete?.();
      } else {
        setReviewTurn((t) => t + 1);
      }
      return;
    }

    const nextIdx = cursor + 1;
    resetAnswerState();

    if (nextIdx >= queue.length) {
      onComplete?.();
    } else {
      setCursor(nextIdx);
    }
  };

  useEffect(() => {
    const onKeyDown = (event) => {
      if (!currentQuestion || submitting || loadingQuestions || lockedBannerText) return;
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.target?.closest?.('input, textarea, select, [role="dialog"]')) return;

      if (!checkResult && !checking) {
        const optionIdx = Number(event.key) - 1;
        const opt = currentQuestion.options?.[optionIdx];
        if (optionIdx >= 0 && optionIdx < 4 && opt) {
          event.preventDefault();
          setSelectedOptionId(opt.optionId);
          return;
        }
        if (event.key === 'Enter' && selectedOptionId != null) {
          event.preventDefault();
          void handleCheck();
        }
      } else if (checkResult && event.key === 'Enter') {
        event.preventDefault();
        handleContinue();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!hasSplitPassage && !currentQuestion) return null;

  const isLastInQueue = isMistakeReview
    ? remainingMistakes(review) <= 1 && (Boolean(checkResult?.isCorrect) || capReached)
    : cursor + 1 >= queue.length;
  const retryNote = isMistakeReview && checkResult && !checkResult.isCorrect && !capReached
    ? (remainingMistakes(review) > 1 ? 'Câu này sẽ xuất hiện lại sau vài lượt' : 'Thử lại câu này ở lượt tiếp theo')
    : null;
  const options = Array.isArray(currentQuestion?.options) ? currentQuestion.options : [];
  const headerTag = isMistakeReview
    ? trf('Ôn lại câu sai · Còn {0}/{1} câu', { 0: remainingMistakes(review), 1: review.totalUnique })
    : isMicroCheck
      ? tr('Kiểm tra nhanh vừa học')
      : trf('Câu {0}/{1}', { 0: cursor + 1, 1: queue.length });

  const renderQuestionCard = () => (
    <div
      key={`${currentQuestion.questionId}-${turnKey}`}
      className="rp-lesson-step-enter space-y-4 rounded-rp-card border border-rp-line bg-rp-surface p-4 shadow-rp-card sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="rounded-full bg-rp-brand-tint px-3 py-1 text-xs font-bold text-rp-brand-strong">
          {headerTag}
        </span>
      </div>

      {/* Inline stimulus inside 1-column fallback mode only (Split-Screen renders media in Left Column) */}
      {!hasSplitPassage && activeAudioUrl && (
        <CustomAudioPlayer
          key={`audio-${currentQuestion.questionId}`}
          audioUrl={activeAudioUrl}
          label="Nghe đoạn hội thoại rồi trả lời"
        />
      )}

      {((!hasSplitPassage && activeImageUrl) || currentQuestion.imageUrl) && (
        <div className="flex flex-wrap gap-3">
          {!hasSplitPassage && activeImageUrl && (
            <img
              src={activeImageUrl}
              alt={tr('Tranh minh họa của câu hỏi')}
              loading="lazy"
              className="max-h-72 w-auto max-w-full rounded-xl border border-rp-line object-contain"
            />
          )}
          {currentQuestion.imageUrl && (
            <img
              src={currentQuestion.imageUrl}
              alt=""
              loading="lazy"
              className="max-h-72 w-auto max-w-full rounded-xl border border-rp-line object-contain"
            />
          )}
        </div>
      )}

      <p className="whitespace-pre-wrap break-words text-base font-semibold leading-7 text-rp-text sm:text-lg">
        {currentQuestion.questionText}
      </p>

      <div className="grid gap-2.5" role="radiogroup" aria-label={tr('Các lựa chọn đáp án')}>
        {options.map((option, idx) => {
          const selected = selectedOptionId === option.optionId;
          const checked = Boolean(checkResult);
          const isCorrectOption = checked && Number(option.optionId) === Number(checkResult.correctOptionId);
          const isWrongChosen = checked && selected && !checkResult.isCorrect;
          const shouldShake = isWrongChosen && Number(shakeOptionId) === Number(option.optionId);

          return (
            <button
              key={option.optionId}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={checked || checking}
              onClick={() => {
                if (!checked && !checking) setSelectedOptionId(option.optionId);
              }}
              className={cx(
                'rp-focus rp-press flex min-h-[54px] w-full items-center gap-3 rounded-2xl border-2 px-3.5 py-3 text-left transition-colors duration-150',
                shouldShake && 'rp-quiz-shake',
                isCorrectOption
                  ? 'border-[#10B981] bg-[#ECFDF5] text-[#065F46] dark:border-emerald-500/70 dark:bg-emerald-950/45 dark:text-emerald-100'
                  : isWrongChosen
                    ? 'border-[#EF4444] bg-[#FEF2F2] text-[#991B1B] dark:border-rose-500/70 dark:bg-rose-950/45 dark:text-rose-100'
                    : selected
                      ? 'border-rp-brand-pressed bg-rp-brand-tint text-rp-text shadow-rp-xs'
                      : 'border-rp-line bg-rp-surface text-rp-text hover:border-rp-brand-border hover:bg-rp-brand-tint/40',
                (checked || checking) && !isCorrectOption && !isWrongChosen && 'opacity-70',
              )}
            >
              <span
                className={cx(
                  'rp-num-center flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border text-xs font-bold',
                  isCorrectOption
                    ? 'border-[#10B981] bg-[#10B981] text-white'
                    : isWrongChosen
                      ? 'border-[#EF4444] bg-[#EF4444] text-white'
                      : selected
                        ? 'border-rp-brand-pressed bg-rp-brand-pressed text-white'
                        : 'border-rp-line bg-rp-bg-2 text-rp-text-muted',
                )}
              >
                {idx + 1}
              </span>

              <div className="min-w-0 flex-1 space-y-1.5">
                {option.imageUrl && (
                  <img
                    src={option.imageUrl}
                    alt=""
                    loading="lazy"
                    className="max-h-36 w-auto max-w-full rounded-lg border border-rp-line object-contain"
                  />
                )}
                <span className="block whitespace-pre-wrap break-words text-sm font-medium leading-6 sm:text-base">
                  {option.optionText}
                </span>
              </div>

              {isCorrectOption && (
                <CheckCircle2 className="h-5 w-5 shrink-0 text-[#10B981]" aria-hidden="true" />
              )}
              {isWrongChosen && (
                <XCircle className="h-5 w-5 shrink-0 text-[#EF4444]" aria-hidden="true" />
              )}
            </button>
          );
        })}
      </div>

      {checkError && (
        <Banner tone="danger">{checkError}</Banner>
      )}

      {!checkResult ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-rp-line pt-3">
          <span className="hidden text-xs text-rp-text-muted sm:inline">
            {tr('Mẹo: nhấn phím 1–4 để chọn nhanh, Enter để kiểm tra')}
          </span>
          <Button
            type="button"
            variant="primary"
            size="md"
            loading={checking}
            disabled={selectedOptionId == null}
            onClick={handleCheck}
            className="w-full sm:ml-auto sm:w-auto"
          >
            {tr('Kiểm tra')}
          </Button>
        </div>
      ) : (
        <div ref={feedbackAnchorRef}>
          <FeedbackDrawer
            result={checkResult}
            questionId={currentQuestion.questionId}
            skillKind={skillKind}
            lessonTitle={lessonTitle}
            passage={passage}
            lessonTranscript={lessonTranscript}
            hideListeningTranscript={hasSplitPassage}
            isMistakeReview={isMistakeReview}
            isFinalQuestion={isLastInQueue}
            retryNote={retryNote}
            capReached={capReached}
            submitting={submitting}
            onContinue={handleContinue}
          />
        </div>
      )}
    </div>
  );

  if (hasSplitPassage) {
    return (
      <div className="flex min-h-0 flex-1 flex-col lg:grid lg:h-full lg:grid-cols-[minmax(0,48fr)_minmax(0,52fr)] lg:overflow-hidden">
        <SplitPassagePane
          skillKind={skillKind}
          lessonTitle={lessonTitle}
          blocks={passageData.blocks}
          labelParagraphs={passageData.labelParagraphs}
          hasJapanesePassage={passageData.hasJapanesePassage}
          hasTranslation={passageData.hasTranslation}
          listeningTranscript={listeningTranscript}
          audioUrl={activeAudioUrl}
          imageUrl={activeImageUrl}
          checked={Boolean(checkResult)}
          evidenceQuotes={evidenceQuotes}
          fontSize={readingFontSize}
          minFontSize={minFontSize}
          maxFontSize={maxFontSize}
          onChangeFontSize={onChangeReadingFontSize}
          onRevealTranslation={onRevealTranslation}
          questionKey={currentQuestion ? `${currentQuestion.questionId}-${turnKey}` : 'loading'}
        />

        <div
          ref={rightPaneRef}
          data-testid="split-question-pane"
          className="rp-neutral-scroll flex min-w-0 flex-1 flex-col bg-rp-bg px-4 py-4 sm:px-6 lg:min-h-0 lg:overflow-y-auto lg:px-8 lg:py-6"
        >
          <div className="mx-auto w-full max-w-2xl">
            {lockedBannerText ? (
              <Banner tone="info">{lockedBannerText}</Banner>
            ) : loadingQuestions || !currentQuestion ? (
              <div className="rounded-rp-card border border-rp-line bg-rp-surface p-6 shadow-rp-card">
                <SakuraLoader variant="section" context="homework" label={tr('Đang tải câu hỏi ôn tập')} />
              </div>
            ) : renderQuestionCard()}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {renderQuestionCard()}
    </div>
  );
}
