import { useId, useState } from 'react';
import { Check, ChevronDown, Circle, Lightbulb, ListOrdered, Sparkles } from 'lucide-react';
import { Badge, Button, Card, Checkbox, Collapsible, cx } from '@/components/ui';
import { readLessonWritingState, writeLessonWritingState } from '@/features/writing/utils/lessonWritingState.js';
import { useLocale } from '@/locales/locale.js';

/**
 * Rich writing brief: task, outline, checklist, vocab/grammar hints, optional sample.
 * Keeps practice first — aids are scannable chips, not a theory dump.
 */
export default function WritingSituationPrompt({
  topicPractice,
  onInsertText,
  footer = null,
  className,
  density = 'default',
  checklistStorageKey = null,
  draftText = '',
  sampleMinChars = 0,
}) {
  const { tr, trf } = useLocale();
  const [sampleOpen, setSampleOpen] = useState(false);
  const [checked, setChecked] = useState(() => {
    const savedChecks = readLessonWritingState(checklistStorageKey).checklist;
    return (topicPractice?.checklist || []).map((_, index) => Boolean(savedChecks[index]));
  });
  const samplePanelId = useId();
  const panel = density === 'panel';

  if (!topicPractice?.prompt) return null;

  const {
    prompt,
    tips,
    sample,
    checklist = [],
    outline = [],
    sentenceTarget,
    vocabHints = [],
    grammarHints = [],
    estimatedMinutes,
    level,
  } = topicPractice;

  const toggleCheck = (index) => {
    const next = checked.map((value, i) => (i === index ? !value : value));
    setChecked(next);
    if (checklistStorageKey) writeLessonWritingState(checklistStorageKey, { checklist: next });
  };
  const minimumSampleChars = Math.max(0, Math.trunc(Number(sampleMinChars) || 0));
  const draftCharCount = Array.from(String(draftText || '').replace(/\s/gu, '')).length;
  const sampleUnlocked = minimumSampleChars === 0 || draftCharCount >= minimumSampleChars;

  return (
    <Card
      padded={!panel}
      className={cx(
        'border-rp-brand-border/60 bg-rp-brand-tint/35',
        panel ? 'space-y-3 p-3.5 sm:p-4' : 'space-y-4',
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-[11px] font-bold uppercase tracking-wider text-rp-brand-strong">
          {tr('Đề bài luyện viết')}
        </p>
        {level && <Badge tone="neutral" size="sm">{level}</Badge>}
        {sentenceTarget?.label && (
          <Badge tone="brand" size="sm">{trf('Độ dài: {0}', { 0: sentenceTarget.label })}</Badge>
        )}
        {estimatedMinutes ? (
          <Badge tone="neutral" size="sm">{trf('~{0} phút', { 0: estimatedMinutes })}</Badge>
        ) : null}
      </div>

      <p className="whitespace-pre-wrap text-[15px] font-semibold leading-7 text-rp-text">
        {tr(prompt)}
      </p>

      {outline.length > 0 && (
        <section aria-label={tr('Khung bài viết')} className="rounded-rp-card border border-rp-line bg-rp-surface p-3.5">
          <div className="mb-2.5 inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-rp-text-muted">
            <ListOrdered className="h-3.5 w-3.5" aria-hidden="true" />
            {tr('Viết theo 3 bước')}
          </div>
          <ol className="space-y-2.5">
            {outline.map((step, index) => (
              <li key={step.title} className="grid grid-cols-[28px_minmax(0,1fr)] gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-rp-brand-tint text-xs font-bold text-rp-brand-strong">
                  {index + 1}
                </span>
                <div>
                  <p className="text-sm font-semibold text-rp-text">{tr(step.title)}</p>
                  {step.hint && (
                    <p className="mt-0.5 text-xs leading-5 text-rp-text-2">{tr(step.hint)}</p>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      {checklist.length > 0 && (
        <section aria-label={tr('Checklist trước khi nộp')} className="rounded-rp-card border border-rp-line bg-rp-surface p-3.5">
          <div className="mb-2.5 inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-rp-text-muted">
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            {tr('Checklist trước khi nộp')}
          </div>
          <ul className="space-y-2">
            {checklist.map((item, index) => (
              <li key={`${item}-${index}`}>
                <Checkbox
                  checked={Boolean(checked[index])}
                  onChange={() => toggleCheck(index)}
                  label={tr(item)}
                />
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-rp-text-muted">
            {tr('Checklist chỉ để tự rà soát; bạn vẫn có thể nộp bài khi chưa tích đủ.')}
          </p>
        </section>
      )}

      {!checklist.length && tips && (
        <p className="whitespace-pre-wrap text-sm leading-6 text-rp-text-2">{tr(tips)}</p>
      )}

      {vocabHints.length > 0 && (
        <section aria-label={tr('Gợi ý từ vựng')} className="space-y-2">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-rp-text-muted">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            {onInsertText ? tr('Gợi ý từ vựng — chạm để chèn') : tr('Gợi ý từ vựng tham khảo')}
          </div>
          <div className="flex flex-wrap gap-2">
            {vocabHints.map((item) => {
              const chipClass = 'rounded-full border border-rp-line bg-rp-surface px-3 py-1.5 text-left';
              const body = (
                <>
                  <span lang="ja" className="rp-jp text-sm font-semibold text-rp-text">{item.word}</span>
                  {item.reading && (
                    <span lang="ja" className="ml-1 text-[11px] text-rp-text-muted">({item.reading})</span>
                  )}
                  {item.meaning && (
                    <span className="mt-0.5 block text-[11px] leading-4 text-rp-text-2">{tr(item.meaning)}</span>
                  )}
                </>
              );
              if (!onInsertText) {
                return (
                  <span key={item.word} className={chipClass} title={item.meaning || item.word}>
                    {body}
                  </span>
                );
              }
              return (
                <button
                  key={item.word}
                  type="button"
                  className={cx(chipClass, 'rp-focus transition-colors hover:border-rp-brand-border hover:bg-rp-brand-tint')}
                  title={trf('Chèn “{0}” vào bài viết', { 0: item.word })}
                  onClick={() => onInsertText(item.word)}
                >
                  {body}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-rp-text-muted">
            {onInsertText
              ? tr('Chạm một từ để chèn vào ô viết.')
              : tr('Dùng các từ này khi viết bài của bạn.')}
          </p>
        </section>
      )}

      {grammarHints.length > 0 && (
        <section aria-label={tr('Mẫu ngữ pháp gợi ý')} className="space-y-2">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-rp-text-muted">
            <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
            {tr('Mẫu ngữ pháp gợi ý')}
          </div>
          <ul className="space-y-2">
            {grammarHints.map((item) => (
              <li
                key={`${item.title}-${item.structure}`}
                className="rounded-rp-card border border-rp-line bg-rp-surface px-3 py-2.5"
              >
                <p className="text-sm font-semibold text-rp-text">
                  <span lang="ja" className="rp-jp">{item.title || item.structure}</span>
                </p>
                {item.structure && item.title && (
                  <p className="mt-0.5 text-xs text-rp-text-2">{tr(item.structure)}</p>
                )}
                {item.example && (
                  <p lang="ja" className="rp-jp mt-1.5 text-xs leading-5 text-rp-text-muted">
                    {item.example}
                  </p>
                )}
                {onInsertText && item.example && (
                  <div className="mt-2">
                    <Button type="button" variant="ghost" size="xs" onClick={() => onInsertText(item.example)}>
                      {tr('Chèn câu ví dụ')}
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {sample && (
        <div className="overflow-hidden rounded-rp-card border border-rp-line bg-rp-surface">
          <button
            type="button"
            className={cx(
              'rp-focus flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left disabled:cursor-not-allowed disabled:opacity-60',
              !sampleUnlocked && 'cursor-not-allowed',
            )}
            aria-expanded={sampleOpen}
            aria-controls={samplePanelId}
            disabled={!sampleUnlocked}
            onClick={() => setSampleOpen((open) => !open)}
          >
            <span className="inline-flex items-center gap-2 text-sm font-semibold text-rp-text">
              <Circle className="h-3.5 w-3.5 text-rp-brand-strong" aria-hidden="true" />
              {tr('Xem bài viết mẫu (tham khảo)')}
            </span>
            <ChevronDown
              aria-hidden="true"
              className={cx(
                'h-4 w-4 shrink-0 text-rp-text-muted transition-transform duration-[var(--rp-dur-standard)]',
                sampleOpen && 'rotate-180',
              )}
            />
          </button>
          <Collapsible open={sampleOpen} id={samplePanelId} innerClassName="border-t border-rp-line px-3.5 pb-3.5 pt-2.5">
            <p lang="ja" className="rp-jp whitespace-pre-wrap text-sm leading-7 text-rp-text-2">
              {sample}
            </p>
            <p className="mt-2 text-xs text-rp-text-muted">
              {tr('Chỉ dùng để tham khảo cấu trúc — hãy tự viết bằng lời của bạn.')}
            </p>
          </Collapsible>
          {!sampleUnlocked && (
            <p className="px-3.5 pb-3 text-xs text-rp-text-muted">
              {trf('Hãy viết ít nhất {0} ký tự trước khi xem bài mẫu. Hiện có {1}/{0}.', { 0: minimumSampleChars, 1: draftCharCount })}
            </p>
          )}
        </div>
      )}

      {footer}
    </Card>
  );
}
