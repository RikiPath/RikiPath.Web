import { cx } from '@/components/ui';
import { RingProgress } from '@/features/learner-ui';
import { useLocale } from '@/locales/locale.js';

/**
 * "Tiến độ của tôi" — shared by the Standard and the AI roadmap overview.
 * Header with compact actions on the right; the real progress ring (completed / total) with a short summary;
 * then label/value facts as one row of tiles (auto-fit, wrapping on narrow widths).
 * Rows with an empty value are dropped; no badges, the completed count is shown once.
 */
export default function RoadmapProgressCard({
  completed = 0,
  total = 0,
  countLabel,
  positionLabel,
  rows = [],
  actions,
  footnote,
  className,
}) {
  const { tr } = useLocale();
  const shownRows = rows.filter((row) => row && row.value != null && row.value !== '');

  return (
    <section
      aria-labelledby="roadmap-progress-title"
      className={cx('rounded-rp-card border border-rp-line bg-rp-surface p-4 shadow-rp-xs sm:p-5', className)}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 id="roadmap-progress-title" className="text-[16px] font-bold text-rp-text">{tr('Tiến độ của tôi')}</h2>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>

      <div className="mt-3 flex items-center gap-3">
        <RingProgress
          value={completed}
          max={total > 0 ? total : 1}
          size={76}
          strokeWidth={7}
          tone="brand"
          valueClassName="text-[15px]"
          label={tr('Tiến độ lộ trình')}
        />
        <div className="min-w-0">
          {countLabel && <p className="text-[15px] font-bold tabular-nums text-rp-text">{countLabel}</p>}
          <p className="text-[12px] text-rp-text-muted">{tr('Đã hoàn thành')}</p>
          {positionLabel && <p className="mt-0.5 text-[12.5px] font-semibold text-rp-brand-strong dark:text-rp-brand">{positionLabel}</p>}
        </div>
      </div>

      {shownRows.length > 0 && (
        <dl className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(7.5rem,1fr))] gap-1.5 text-[13px]">
          {shownRows.map((row) => (
            <div key={row.label} className="min-w-0 rounded-lg border border-rp-line bg-rp-bg-2 px-2.5 py-1.5">
              <dt className="truncate text-[11.5px] text-rp-text-muted">{row.label}</dt>
              <dd className="truncate font-semibold tabular-nums text-rp-text">{row.value}</dd>
            </div>
          ))}
        </dl>
      )}

      {footnote && <div className="mt-3 text-[12px] leading-5 text-rp-text-2">{footnote}</div>}
    </section>
  );
}
