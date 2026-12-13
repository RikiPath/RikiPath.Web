import { Award, BookOpen, CalendarDays } from 'lucide-react';
import { Badge, ProgressBar, cx } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';

const STEP_ICON = { checkpoint: Award, day: CalendarDays, lesson: BookOpen };

/**
 * "Hôm nay nên học gì?" — shared by the Standard and the AI roadmap overview.
 * One recommended step (title, meta line, reason, stage progress) and the caller's actions, left-aligned
 * with the step text (full width on mobile). No synthetic numbers.
 *
 * @param {{ kind?: 'lesson'|'checkpoint'|'day', title: string, meta?: string[], reason?: string } | null} step
 * @param {{ label: string, completed: number, total: number, valueLabel: string } | null} progress
 */
export default function NextLearningCard({
  step,
  emptyMessage,
  progress,
  actions,
  className,
}) {
  const { tr } = useLocale();
  const StepIcon = STEP_ICON[step?.kind] || BookOpen;
  const hasProgress = Boolean(progress && progress.total > 0);
  // Actions sit in the content column next to the (shortened) stage progress; full width on mobile.
  const actionGroup = actions ? (
    <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center [&>*]:w-full sm:[&>*]:w-auto">
      {actions}
    </div>
  ) : null;

  return (
    <section
      aria-labelledby="journey-next-title"
      className={cx('rounded-rp-card border border-rp-brand-border/80 bg-rp-surface p-4 shadow-rp-xs sm:p-5', className)}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="journey-next-title" className="text-base font-bold text-rp-text">{tr('Hôm nay nên học gì?')}</h2>
        {step?.rhythmBadge?.label && (
          <Badge tone={step.rhythmBadge.tone || 'info'} size="sm" icon={false}>
            {step.rhythmBadge.label}
          </Badge>
        )}
      </div>

      {step ? (
        <div className="mt-3 flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rp-brand-tint text-rp-brand-strong">
            <StepIcon className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold leading-snug text-rp-text">{step.title}</p>
            {step.meta?.filter(Boolean).length > 0 && (
              <p className="mt-0.5 text-[12.5px] text-rp-text-muted">{step.meta.filter(Boolean).join(' · ')}</p>
            )}
            {step.reason && <p className="mt-2 text-[13px] leading-5 text-rp-text-2">{step.reason}</p>}
            {(hasProgress || actionGroup) && (
              <div className="mt-3 flex flex-wrap items-end gap-x-8 gap-y-3">
                {hasProgress && (
                  <div className="w-full space-y-1.5 sm:w-auto sm:min-w-48 sm:max-w-xs sm:flex-1">
                    <div className="flex items-center justify-between gap-2 text-[12px]">
                      <span className="font-medium text-rp-text-2">{progress.label}</span>
                      <span className="shrink-0 tabular-nums text-rp-text-muted">{progress.valueLabel}</span>
                    </div>
                    <ProgressBar value={progress.completed} max={progress.total} size="sm" label={progress.label} />
                  </div>
                )}
                {actionGroup}
              </div>
            )}
          </div>
        </div>
      ) : (
        <>
          {emptyMessage && <p className="mt-3 text-[13px] leading-6 text-rp-text-2">{emptyMessage}</p>}
          {actionGroup && <div className="mt-4">{actionGroup}</div>}
        </>
      )}
    </section>
  );
}
