import { useState } from 'react';
import { ArrowLeft, ArrowRight, Send } from 'lucide-react';
import { Button, ProgressBar, Textarea, cx } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';

function skillTextRows(question) {
  const type = String(question?.questionType ?? '').toLowerCase();
  return type.includes('writ') || type.includes('essay') ? 6 : 4;
}

/** Shared stimulus of a question: picture, listening audio and/or reading passage (transcripts stay hidden). */
function QuizPassage({ passage, questionId }) {
  const { tr } = useLocale();
  return (
    <div className="mb-4 space-y-3">
      {passage.imageUrl && (
        <img
          src={passage.imageUrl}
          alt={tr('Tranh minh họa của câu hỏi')}
          loading="lazy"
          className="max-h-80 w-auto max-w-full rounded-xl border border-rp-line object-contain"
        />
      )}
      {passage.audioUrl && (
        <div className="rounded-xl border border-rp-line bg-rp-bg-2 px-3 py-2.5">
          <p className="text-[12.5px] font-semibold text-rp-text-2">{tr('Nghe đoạn hội thoại rồi trả lời')}</p>
          <audio key={questionId} className="mt-1.5 w-full" controls preload="none" src={passage.audioUrl} aria-label={tr('Bài nghe của câu hỏi')} />
        </div>
      )}
      {passage.passageText && (
        <div className="max-h-80 overflow-y-auto rounded-xl border border-rp-line bg-rp-bg-2 px-4 py-3">
          {passage.title && <p className="mb-1.5 text-[12.5px] font-semibold text-rp-text-2">{passage.title}</p>}
          <p lang="ja" className="rp-jp whitespace-pre-wrap break-words text-[15px] leading-7 text-rp-text">{passage.passageText}</p>
        </div>
      )}
    </div>
  );
}

/**
 * One-question-at-a-time quiz runner shared by Lesson QuickCheck and roadmap checkpoints.
 * Answers are owned by the parent (survive tab switches, resizes and re-renders); grading stays on the
 * Backend — this component never knows the correct option.
 */
export default function QuizStepper({
  name,
  questions = [],
  answers = {},
  onAnswer,
  onSubmit,
  submitting = false,
  disabled = false,
  submitLabel = 'Nộp bài',
  passages = [],
}) {
  const { tr, trf } = useLocale();
  const [index, setIndex] = useState(0);
  const total = questions.length;
  const safeIndex = Math.min(index, Math.max(total - 1, 0));
  const question = questions[safeIndex];
  const isAnswered = (question) => {
    const value = answers[question.questionId];
    if ((question.options ?? []).length > 0) return value != null && value !== '';
    return String(value ?? '').trim().length > 0;
  };
  const answeredCount = questions.filter(isAnswered).length;
  const firstUnanswered = questions.findIndex((q) => !isAnswered(q));
  const isLast = safeIndex === total - 1;
  const locked = disabled || submitting;

  if (!question) return null;
  const passage = question.passageCode
    ? (passages ?? []).find((item) => item.passageCode === question.passageCode) ?? null
    : null;

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
          <span className="font-semibold text-rp-text">{trf('Câu {0}/{1}', { 0: safeIndex + 1, 1: total })}</span>
          <span className="text-rp-text-muted">{trf('Đã trả lời {0}/{1} câu hỏi', { 0: answeredCount, 1: total })}</span>
        </div>
        <ProgressBar value={answeredCount} max={total || 1} size="sm" label={tr('Tiến độ làm bài')} />
      </div>

      <fieldset key={question.questionId} className="rp-anim-fade min-w-0 rounded-rp-card border border-rp-line bg-white p-4 sm:p-5" disabled={locked}>
        <legend className="sr-only">{trf('Câu {0}/{1}', { 0: safeIndex + 1, 1: total })}</legend>
        {passage && <QuizPassage passage={passage} questionId={question.questionId} />}
        {question.imageUrl && (
          <img src={question.imageUrl} alt="" loading="lazy" className="mb-3 max-h-72 w-auto max-w-full rounded-xl border border-rp-line object-contain" />
        )}
        <p className="whitespace-pre-wrap break-words text-[16px] font-semibold leading-7 text-rp-text">{question.questionText}</p>
        {(question.options ?? []).length > 0 ? (
          <div className="mt-4 grid gap-2">
            {(question.options ?? []).map((option) => {
              const selected = answers[question.questionId] === option.optionId;
              return (
                <label
                  key={option.optionId}
                  className={cx(
                    'flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-2.5 transition-colors duration-[var(--rp-dur-fast)]',
                    'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-rp-brand-strong/30',
                    selected ? 'border-rp-brand bg-rp-brand-tint' : 'border-rp-line hover:border-rp-brand-border hover:bg-rp-brand-tint/40',
                    locked && 'cursor-not-allowed opacity-70',
                  )}
                >
                  <input
                    type="radio"
                    name={`${name}-${question.questionId}`}
                    className="mt-1 h-4 w-4 shrink-0 accent-[var(--color-rp-brand)]"
                    checked={selected}
                    onChange={() => onAnswer?.(question.questionId, option.optionId)}
                  />
                  <span className="min-w-0 space-y-2">
                    {option.imageUrl && (
                      <img src={option.imageUrl} alt="" loading="lazy" className="max-h-40 w-auto max-w-full rounded-lg border border-rp-line object-contain" />
                    )}
                    <span className="block whitespace-pre-wrap break-words text-[15px] leading-6 text-rp-text">{option.optionText}</span>
                  </span>
                </label>
              );
            })}
          </div>
        ) : (
          <Textarea
            className="mt-4"
            rows={skillTextRows(question)}
            value={answers[question.questionId] ?? ''}
            onChange={(event) => onAnswer?.(question.questionId, event.target.value)}
            placeholder={tr('Nhập câu trả lời của bạn…')}
            aria-label={tr('Câu trả lời')}
            disabled={locked}
          />
        )}
      </fieldset>

      {total > 1 && (
        <nav aria-label={tr('Danh sách câu hỏi')} className="flex flex-wrap gap-1.5">
          {questions.map((q, i) => {
            const answered = isAnswered(q);
            return (
              <button
                key={q.questionId}
                type="button"
                onClick={() => setIndex(i)}
                aria-current={i === safeIndex ? 'step' : undefined}
                aria-label={trf('Câu {0}', { 0: i + 1 }) + (answered ? ` · ${tr('Đã trả lời')}` : '')}
                className={cx(
                  'rp-focus h-8 min-w-8 rounded-lg border px-2 text-[12px] font-semibold tabular-nums',
                  i === safeIndex
                    ? 'border-rp-brand-pressed bg-rp-brand-pressed text-white'
                    : answered
                      ? 'border-rp-brand-border bg-rp-brand-tint text-rp-brand-strong'
                      : 'border-rp-line bg-white text-rp-text-muted hover:border-rp-brand-border',
                )}
              >
                {i + 1}
              </button>
            );
          })}
        </nav>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-rp-line pt-3">
        <Button variant="secondary" size="md" icon={ArrowLeft} disabled={safeIndex === 0 || submitting} onClick={() => setIndex(safeIndex - 1)}>
          {tr('Câu trước')}
        </Button>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {isLast && firstUnanswered >= 0 && (
            <button type="button" className="rp-link text-[12.5px]" onClick={() => setIndex(firstUnanswered)}>
              {trf('Còn {0} câu chưa trả lời', { 0: total - answeredCount })}
            </button>
          )}
          {isLast ? (
            <Button
              variant="primary"
              size="md"
              icon={Send}
              loading={submitting}
              disabled={locked || answeredCount < total}
              onClick={onSubmit}
            >
              {tr(submitLabel)}
            </Button>
          ) : (
            <Button variant="primary" size="md" iconRight={ArrowRight} disabled={submitting} onClick={() => setIndex(safeIndex + 1)}>
              {tr('Câu sau')}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
