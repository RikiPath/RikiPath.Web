import { useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, ChevronDown, FileText, RotateCcw, XCircle } from 'lucide-react';
import { Badge, Button, Collapsible, cx } from '@/components/ui';
import HighlightableText from '@/features/notebook/components/HighlightableText.jsx';
import { useLocale } from '@/locales/locale.js';
import './lessonPlayerAnimations.css';

const PRAISE_PHRASES = [
  'Chính xác!',
  'Chuẩn luôn!',
  'Tuyệt vời, giữ vững phong độ nhé!',
  'Rất tốt, bạn nhớ rất chắc!',
];

/**
 * Duolingo-style immediate answer feedback drawer:
 * - Correct: fresh green surface (#ECFDF5 / border #10B981), pop icon, praise copy, explanation & next button.
 * - Incorrect: warm coral-red surface (#FEF2F2 / border #EF4444), correct option highlight, memory tip,
 *   "Sẽ ôn lại ở cuối bài" cue, and optional post-check Listening Transcript toggle.
 */
export default function FeedbackDrawer({
  result,
  questionId,
  skillKind = 'vocab',
  lessonTitle = '',
  passage = null,
  lessonTranscript = '',
  hideListeningTranscript = false,
  isMistakeReview = false,
  isFinalQuestion = false,
  submitting = false,
  retryNote = null,
  capReached = false,
  onContinue,
}) {
  const { tr } = useLocale();
  const [transcriptOpen, setTranscriptOpen] = useState(false);

  const praiseText = useMemo(() => {
    const idx = Math.abs(Number(questionId) || 0) % PRAISE_PHRASES.length;
    return PRAISE_PHRASES[idx];
  }, [questionId]);

  if (!result) return null;

  const isCorrect = Boolean(result.isCorrect);
  const safeLessonTranscript =
    skillKind === 'listening' && /[\u3040-\u30ff\u4e00-\u9faf]/u.test(String(lessonTranscript || ''))
      ? lessonTranscript
      : '';
  const transcriptText = String(
    result.audioTranscript || passage?.audioTranscript || safeLessonTranscript || '',
  ).trim();
  const hasListeningTranscript = !hideListeningTranscript && skillKind === 'listening' && Boolean(transcriptText);
  const explanationText = String(result.explanation || '').trim();

  // Mistake-review retry cap: the answer + explanation are shown and the round moves on instead of retrying.
  const ctaLabel = isFinalQuestion
    ? tr('Hoàn thành')
    : isCorrect
      ? tr('Tiếp tục')
      : tr('Đã hiểu, tiếp tục');

  return (
    <div
      role="status"
      aria-live="polite"
      className={cx(
        '@container rp-feedback-drawer-enter rounded-rp-card border-2 p-4 shadow-rp-card sm:p-5',
        isCorrect
          ? 'border-[#10B981] bg-[#ECFDF5] text-[#065F46] dark:border-emerald-500/70 dark:bg-emerald-950/55 dark:text-emerald-100'
          : 'border-[#EF4444] bg-[#FEF2F2] text-[#991B1B] dark:border-rose-500/70 dark:bg-rose-950/55 dark:text-rose-100',
      )}
    >
      {/* Container query: in the narrow split-screen question column the CTA stacks under the feedback text. */}
      <div className="flex flex-col gap-3 @[560px]:flex-row @[560px]:items-start @[560px]:justify-between">
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cx(
                'rp-check-pop inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white',
                isCorrect ? 'bg-[#10B981]' : 'bg-[#EF4444]',
              )}
            >
              {isCorrect
                ? <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                : <XCircle className="h-4 w-4" aria-hidden="true" />}
            </span>

            <p className="text-base font-bold">
              {isCorrect ? tr(praiseText) : tr('Chưa chính xác lắm, xem lại một chút nhé!')}
            </p>

            {!isCorrect && (
              <Badge tone="warning" size="sm" icon={RotateCcw}>
                {capReached
                  ? tr('Đã sai 3 lần · xem kỹ đáp án')
                  : retryNote
                    ? tr(retryNote)
                    : isMistakeReview ? tr('Câu này sẽ xuất hiện lại sau vài lượt') : tr('Sẽ ôn lại ở cuối bài')}
              </Badge>
            )}
          </div>

          {!isCorrect && result.correctOptionText && (
            <p className="text-sm font-semibold">
              <span>{tr('Đáp án đúng')}: </span>
              <span lang="ja" className="rp-jp underline decoration-1 underline-offset-2">
                {result.correctOptionText}
              </span>
            </p>
          )}

          {explanationText && (
            <div className="rounded-xl bg-white/80 px-3 py-2 text-xs leading-relaxed text-rp-text dark:bg-black/25 dark:text-rp-text">
              <span className="font-bold">{tr('Giải thích')}: </span>
              <HighlightableText
                text={explanationText}
                contentId={`quiz-exp-${questionId}`}
                sourceTitle={lessonTitle || tr('Bài học')}
              />
            </div>
          )}

          {hasListeningTranscript && (
            <div className="pt-0.5">
              <button
                type="button"
                aria-expanded={transcriptOpen}
                onClick={() => setTranscriptOpen((prev) => !prev)}
                className="rp-focus inline-flex items-center gap-1.5 rounded-lg bg-white/80 px-2.5 py-1.5 text-xs font-bold text-rp-text hover:bg-white dark:bg-black/25 dark:text-rp-text"
              >
                <FileText className="h-3.5 w-3.5 text-rp-brand-strong" aria-hidden="true" />
                <span>{tr('Xem nội dung hội thoại (Transcript)')}</span>
                <ChevronDown
                  className={cx('h-3.5 w-3.5 transition-transform duration-200', transcriptOpen && 'rotate-180')}
                  aria-hidden="true"
                />
              </button>

              <Collapsible open={transcriptOpen}>
                <div className="mt-2 rounded-xl border border-rp-line bg-rp-surface px-3.5 py-2.5 text-rp-text">
                  <p lang="ja" className="rp-jp whitespace-pre-wrap break-words text-sm leading-7">
                    <HighlightableText
                      text={transcriptText}
                      contentId={`quiz-transcript-${questionId}`}
                      sourceTitle={lessonTitle || tr('Bài nghe')}
                    />
                  </p>
                </div>
              </Collapsible>
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center justify-end @[560px]:pt-0.5">
          <Button
            type="button"
            variant="primary"
            size="md"
            loading={submitting}
            iconRight={ArrowRight}
            onClick={onContinue}
            className={cx(
              'w-full @[560px]:w-auto',
              isCorrect && '!border-[#10B981] !bg-[#10B981] hover:!bg-[#059669]',
            )}
          >
            {ctaLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
