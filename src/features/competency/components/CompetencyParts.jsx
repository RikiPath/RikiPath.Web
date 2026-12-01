import { Info, Minus, TrendingDown, TrendingUp } from 'lucide-react';
import { Card, ProgressBar, Tooltip, cx } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import { formatPercent, formatPercentagePointDelta, formatSkillLabel } from '@/features/cohorts/utils/skillLabels.js';
import { DELTA_TEXT_CLASS, PHASE_PROGRESS_TONE, deltaDirection, hasNumericCompetencyValue } from '../competencyModel.js';

/** Small info icon that keeps method notes out of the page body. */
export function InfoHint({ text, label }) {
  const { tr } = useLocale();
  if (!text) return null;
  return (
    <Tooltip content={tr(text)}>
      <span
        tabIndex={0}
        aria-label={tr(label || text)}
        className="rp-focus inline-flex h-5 w-5 items-center justify-center rounded-full text-rp-text-muted transition-colors hover:text-rp-text-2"
      >
        <Info className="h-3.5 w-3.5" aria-hidden="true" />
      </span>
    </Tooltip>
  );
}

/** White content card with a compact title row (title, optional info hint, optional right-side actions). */
export function SectionCard({ title, hint, actions, children, className, bodyClassName }) {
  const { tr } = useLocale();
  return (
    <Card className={cx('p-4 sm:p-5', className)}>
      {(title || actions) && (
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            {title && <h2 className="truncate text-[15px] font-bold leading-6 text-rp-text">{tr(title)}</h2>}
            <InfoHint text={hint} label={title} />
          </div>
          {actions}
        </div>
      )}
      <div className={bodyClassName}>{children}</div>
    </Card>
  );
}

/**
 * KPI tile used across the three competency tabs. Same surface, radius and type scale as AdminStatCard,
 * plus an optional authoritative progress bar (value never invented: pass null to hide it).
 */
export function MetricTile({ label, value, subtext, valueClassName, progress, icon: Icon, iconClassName }) {
  const { tr } = useLocale();
  const hasProgress = progress?.value != null && progress.value !== '' && Number.isFinite(Number(progress.value));
  return (
    <div className="flex min-w-0 flex-col rounded-rp-card border border-rp-line bg-rp-surface p-3.5 shadow-rp-card">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 truncate text-[12px] font-medium text-rp-text-muted">{tr(label)}</p>
        {Icon && <Icon className={cx('h-4 w-4 shrink-0 text-rp-text-muted', iconClassName)} aria-hidden="true" />}
      </div>
      <p className={cx('mt-1 truncate whitespace-nowrap text-[22px] font-bold leading-7 tracking-[-0.02em] tabular-nums text-rp-text', valueClassName)}>
        {value}
      </p>
      {hasProgress && (
        <ProgressBar
          value={progress.value}
          max={progress.max ?? 100}
          tone={progress.tone}
          size="sm"
          label={tr(label)}
          className="mt-2"
        />
      )}
      {subtext && <p className="mt-1.5 truncate text-[11.5px] tabular-nums text-rp-text-muted">{subtext}</p>}
    </div>
  );
}

/**
 * In-course summary card (attendance / homework / quiz): identical structure for the three cards —
 * value + unit, completion bar (Sakura, green at 100%), detail line, then a footer metric.
 * Missing data renders "—" and no bar (never a fake 0).
 */
export function SummaryCard({ label, icon: Icon, value, unit, progress, detail, footerLabel, footerValue }) {
  const { tr } = useLocale();
  const hasProgress = progress && hasNumericCompetencyValue(progress.value);
  return (
    <div className="flex h-full min-w-0 flex-col rounded-rp-card border border-rp-line bg-rp-surface p-4 shadow-rp-card sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="truncate text-[13px] font-semibold text-rp-text-2">{tr(label)}</p>
        {Icon && <Icon className="h-[18px] w-[18px] shrink-0 text-rp-brand-strong" aria-hidden="true" />}
      </div>
      <p className="mt-2 flex items-baseline gap-1.5 whitespace-nowrap tabular-nums">
        <span className={cx('text-[26px] font-bold leading-8 tracking-[-0.02em]', value == null ? 'text-rp-text-muted' : 'text-rp-text')}>
          {value ?? '—'}
        </span>
        {value != null && unit && <span className="text-[13px] font-medium text-rp-text-muted">{tr(unit)}</span>}
      </p>
      <div className="mt-2.5 h-2">
        {hasProgress && (
          <ProgressBar value={Number(progress.value)} tone={progress.tone} size="md" label={tr(label)} />
        )}
      </div>
      <p className="mt-2 min-h-[20px] truncate text-[13px] tabular-nums text-rp-text-2">{detail || ''}</p>
      <div className="mt-auto flex items-center justify-between gap-2 border-t border-rp-line/70 pt-3 text-[13px]">
        <span className="text-rp-text-muted">{tr(footerLabel)}</span>
        <strong className={cx('whitespace-nowrap tabular-nums', footerValue == null ? 'text-rp-text-muted' : 'text-rp-brand-strong')}>
          {footerValue ?? '—'}
        </strong>
      </div>
    </div>
  );
}

/**
 * Absolute change of a correct rate, e.g. "+40%" (40 percentage points). Green up, red down, grey unchanged.
 * Pass `from`/`to` to explain the pair in the tooltip.
 */
export function DeltaValue({ delta, from, to, className, unit = '%' }) {
  const { tr, trf } = useLocale();
  const dir = deltaDirection(delta);
  if (dir === 'none') {
    return <span className={cx('whitespace-nowrap font-bold tabular-nums text-rp-text-muted', className)}>—</span>;
  }
  const Icon = dir === 'up' ? TrendingUp : dir === 'down' ? TrendingDown : Minus;
  // `unit` lets a screen show percentage points explicitly (e.g. "đpt") without changing the competency default.
  const text = formatPercentagePointDelta(delta, unit === '%' ? '%' : tr(unit));
  const hint = hasNumericCompetencyValue(from) && hasNumericCompetencyValue(to)
    ? trf('{0} → {1} (chênh lệch tỷ lệ đúng)', { 0: formatPercent(from), 1: formatPercent(to) })
    : tr('Chênh lệch tỷ lệ đúng giữa hai lần đánh giá');
  return (
    <Tooltip content={hint}>
      <span
        tabIndex={0}
        aria-label={`${text} — ${hint}`}
        className={cx('rp-focus inline-flex items-center gap-1 whitespace-nowrap rounded font-bold tabular-nums', DELTA_TEXT_CLASS[dir], className)}
      >
        <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        {text}
      </span>
    </Tooltip>
  );
}

/** One labelled phase bar: "Đầu vào 40%" on a green track or "Cuối khóa 80%" on a Sakura track. */
export function PhaseBar({ phase, label, scorePercent, correctCount, totalCount }) {
  const { tr } = useLocale();
  const has = scorePercent != null && scorePercent !== '' && Number.isFinite(Number(scorePercent));
  const hasCounts = hasNumericCompetencyValue(correctCount)
    && hasNumericCompetencyValue(totalCount)
    && Number(totalCount) > 0;
  return (
    <div className="grid grid-cols-[72px_minmax(0,1fr)_auto] items-center gap-2.5">
      <span className="truncate text-[11.5px] text-rp-text-muted">{tr(label)}</span>
      {has ? (
        <ProgressBar
          value={Number(scorePercent)}
          tone={PHASE_PROGRESS_TONE[phase]}
          size="md"
          label={tr(label)}
        />
      ) : <span aria-hidden="true" />}
      <span className="min-w-[96px] whitespace-nowrap text-right text-[12.5px] tabular-nums text-rp-text">
        <strong className="font-bold">{has ? formatPercent(scorePercent) : '—'}</strong>
        {has && hasCounts && <span className="ml-1 text-rp-text-muted">({correctCount}/{totalCount})</span>}
      </span>
    </div>
  );
}

/** Per-skill before/after rows: green baseline bar, Sakura final bar and the percentage-point change. */
export function SkillComparisonList({ rows = [], gaps = [], baselineLabel = 'Đầu vào', currentLabel = 'Cuối khóa', deltaUnit = '%' }) {
  const { tr } = useLocale();
  return (
    <ul className="divide-y divide-rp-line/70">
      {rows.map((row) => (
        <li key={row.skillCode} className="space-y-2 py-3 first:pt-0 last:pb-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13.5px] font-semibold text-rp-text">{formatSkillLabel(row.skillCode, tr)}</span>
            <DeltaValue delta={row.deltaPercent} from={row.baselineScorePercent} to={row.currentScorePercent} unit={deltaUnit} className="text-[12.5px]" />
          </div>
          <PhaseBar
            phase="baseline"
            label={baselineLabel}
            scorePercent={row.baselineScorePercent}
            correctCount={row.baselineCorrectCount}
            totalCount={row.baselineTotalCount}
          />
          <PhaseBar
            phase="course"
            label={currentLabel}
            scorePercent={row.currentScorePercent}
            correctCount={row.currentCorrectCount}
            totalCount={row.currentTotalCount}
          />
        </li>
      ))}
      {gaps.map((gap) => (
        <li key={`gap-${gap.skillCode}`} className="flex items-center justify-between gap-2 py-3 last:pb-0">
          <span className="text-[13.5px] font-semibold text-rp-text-2">{formatSkillLabel(gap.skillCode, tr)}</span>
          <span className="text-[12px] text-rp-text-muted">{gap.note ? tr(gap.note) : '—'}</span>
        </li>
      ))}
    </ul>
  );
}
