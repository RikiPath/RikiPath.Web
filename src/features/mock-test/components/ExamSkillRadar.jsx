import { useId, useState } from 'react';
import { Badge, EmptyState, Tooltip, cx } from '@/components/ui';
import {
  COMPARE_SERIES_COLORS,
  LEVEL_SERIES_COLORS,
  examSkills,
  formatSkillDiffNumber,
  formatSkillPercent,
  getCommonEvaluatedSkills,
  getEvaluatedSkills,
  isValidSkillScore,
  resolveChartSkills,
  resolveComparisonChartMode,
  scoreDifference,
  skillPercentNumber,
} from '@/features/mock-test/utils/examSkillScores.js';
import { useLocale } from '@/locales/locale.js';
import { resolveSkillDiagnosticTier } from '@/utils/diagnostics/placementDiagnosticEngine.js';

const CENTER = { x: 0, y: 0 };
const RADIUS = 150;
const LABEL_GAP = 14;
const TICKS = [20, 40, 60, 80, 100];
const CHART_SURFACE = 'var(--color-rp-surface, #FFFFFF)';

function buildAxes(skills) {
  return skills.map((skill, index) => {
    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / skills.length;
    return { ...skill, x: Math.cos(angle), y: Math.sin(angle) };
  });
}

function radarPoint(axis, pct) {
  const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
  const distance = (RADIUS * clamped) / 100;
  return { x: CENTER.x + axis.x * distance, y: CENTER.y + axis.y * distance };
}

function axisLabelPlacement(axis) {
  if (axis.y < -0.9) {
    return { x: 0, y: -RADIUS - 16, anchor: 'middle', baseline: 'auto' };
  }
  if (axis.y > 0.9) {
    return { x: 0, y: RADIUS + 21, anchor: 'middle', baseline: 'auto' };
  }
  const dy = axis.y > 0.35 ? 12 : axis.y < -0.35 ? -4 : 4;
  return {
    x: axis.x * (RADIUS + LABEL_GAP),
    y: axis.y * (RADIUS + LABEL_GAP) + dy,
    anchor: axis.x > 0.15 ? 'start' : axis.x < -0.15 ? 'end' : 'middle',
    baseline: 'auto',
  };
}

/**
 * Tight symmetric SVG frame derived from active axes (3, 4, 5, or N skills) so the radar stays balanced
 * at ~10-15% tighter scale than full bleed while centering cleanly with the right-hand breakdown.
 */
function buildRadarFrame(axes) {
  if (!axes.length) return { viewBox: '-230 -188 460 310' };
  const maxAbsX = Math.max(...axes.map((a) => Math.abs(a.x) * RADIUS));
  const minY = Math.min(...axes.map((a) => a.y * RADIUS));
  const maxY = Math.max(...axes.map((a) => a.y * RADIUS));
  const hasBottomSpoke = axes.some((a) => a.y > 0.9);
  const sidePad = 100;
  const topPad = 48;
  const bottomPad = hasBottomSpoke ? 56 : 48;
  const vbX = -(maxAbsX + sidePad);
  const vbW = (maxAbsX + sidePad) * 2;
  const vbY = minY - topPad;
  const vbH = maxY + bottomPad - vbY;
  return { viewBox: `${vbX.toFixed(1)} ${vbY.toFixed(1)} ${vbW.toFixed(1)} ${vbH.toFixed(1)}` };
}

function polygonString(points) {
  return points.map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
}

function ScoreSeries({ axes, scores, color, fillId, isBaseline, animate = false, activeCode, onHoverAxis, missingAsZeroCodes = null }) {
  const marks = axes.map((axis) => {
    const score = scores?.[axis.code];
    const pct = isValidSkillScore(score)
      ? skillPercentNumber(score)
      : (missingAsZeroCodes?.has(axis.code) ? 0 : null);
    return pct != null ? { axis, pct, ...radarPoint(axis, pct) } : null;
  });
  const activeMarks = marks.filter(Boolean);

  return (
    <g
      stroke={color}
      strokeWidth={isBaseline ? '2.2' : '2.6'}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={animate ? 'rp-radar-reveal' : undefined}
      style={animate ? { transformBox: 'view-box', transformOrigin: `${CENTER.x}px ${CENTER.y}px` } : undefined}
    >
      {activeMarks.length >= 3 ? (
        <polygon
          points={polygonString(activeMarks)}
          fill={`url(#${fillId})`}
          strokeDasharray={isBaseline ? '6 3.5' : undefined}
        />
      ) : (
        marks.map((mark, index) => {
          const next = marks[(index + 1) % marks.length];
          return mark && next ? (
            <line
              key={axes[index].code}
              x1={mark.x}
              y1={mark.y}
              x2={next.x}
              y2={next.y}
              strokeDasharray={isBaseline ? '6 3.5' : undefined}
            />
          ) : null;
        })
      )}
      {marks.map((mark) => {
        if (!mark) return null;
        const isHovered = activeCode === mark.axis.code;
        // Distinct hollow ring for Baseline (green) and white-halo solid dot for primary/after
        // ensures overlapping equal points remain clearly distinguishable at balanced visual scale.
        const r = isBaseline ? (isHovered ? 7.2 : 5.5) : (isHovered ? 6.5 : 4.75);
        return (
          <circle
            key={mark.axis.code}
            cx={mark.x}
            cy={mark.y}
            r={r}
            fill={isBaseline ? CHART_SURFACE : color}
            stroke={isBaseline ? color : CHART_SURFACE}
            strokeWidth={isBaseline ? '2.5' : '1.75'}
            className="cursor-pointer transition-[r] duration-150"
            onMouseEnter={() => onHoverAxis?.(mark.axis.code)}
            onMouseLeave={() => onHoverAxis?.(null)}
          />
        );
      })}
    </g>
  );
}

// Missing skills flagged with showAsZeroWhenMissing render as a display-only 0% fallback.
function displaySkillPercentText(score, skillCode, missingAsZeroCodes, tr) {
  if (isValidSkillScore(score)) return formatSkillPercent(score);
  return missingAsZeroCodes?.has(skillCode) ? '0%' : tr('Chưa đánh giá');
}

// Learners only see "Chưa đánh giá"; technical causes (e.g. missing audio) stay in diagnostics, never in the UI.
function ScoreCell({ value, missingAsZero = false }) {
  const { tr, trf } = useLocale();
  if (isValidSkillScore(value)) {
    return (
      <div className="space-y-0.5">
        <strong className="whitespace-nowrap text-[13px] font-bold tabular-nums text-rp-text">
          {formatSkillPercent(value)}
        </strong>
        <span className="block whitespace-nowrap text-[11.5px] font-medium leading-4 tabular-nums text-rp-text-2">
          {trf('{0}/{1} câu đúng', { 0: String(value.correct), 1: String(value.count) })}
        </span>
      </div>
    );
  }
  if (missingAsZero) {
    return (
      <div className="space-y-0.5">
        <strong className="whitespace-nowrap text-[13px] font-bold tabular-nums text-rp-text">0%</strong>
        <span className="block whitespace-nowrap text-[11.5px] font-medium leading-4 text-rp-text-2">
          {tr('Chưa đánh giá')}
        </span>
      </div>
    );
  }
  return (
    <span className="inline-flex flex-col items-center gap-0.5 text-xs text-rp-text-muted">
      <Badge tone="neutral" size="sm" icon={false}>{tr('Chưa đánh giá')}</Badge>
    </span>
  );
}

function resolveSkillRowStatus(scores = []) {
  const valid = scores.filter(isValidSkillScore);
  if (valid.length === 0) return resolveSkillDiagnosticTier({ evaluated: false });
  const toPct = (item) => {
    const count = BigInt(item.count);
    if (count <= 0n) return null;
    return Number((BigInt(item.correct) * 100n + count / 2n) / count);
  };
  if (scores.length >= 2) {
    const basePct = isValidSkillScore(scores[0]) ? toPct(scores[0]) : null;
    const targetPct = isValidSkillScore(scores[scores.length - 1]) ? toPct(scores[scores.length - 1]) : null;
    return resolveSkillDiagnosticTier({ basePct, targetPct, evaluated: basePct != null || targetPct != null });
  }
  const singlePct = isValidSkillScore(scores[0]) ? toPct(scores[0]) : null;
  return resolveSkillDiagnosticTier({ targetPct: singlePct, evaluated: singlePct != null });
}

function ChartLegend({ lines, tr }) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 rounded-full border border-rp-line bg-rp-bg-2/70 px-3 py-1.5 text-xs font-semibold text-rp-text-2">
      {lines.map((item) => (
        <span key={item.label} className="inline-flex items-center gap-2">
          <span
            aria-hidden="true"
            className="inline-flex h-2.5 w-2.5 rounded-full"
            style={{
              backgroundColor: item.isBaseline ? CHART_SURFACE : item.color,
              border: `2.5px solid ${item.color}`,
            }}
          />
          <span>{tr(item.label)}</span>
        </span>
      ))}
    </div>
  );
}

function RadarTooltipStrip({ activeSkill, lines, compare, tr, trf, missingAsZeroCodes = null }) {
  if (!activeSkill) return null;
  const s0 = lines[0]?.scores?.[activeSkill.code];
  const s1 = lines[1]?.scores?.[activeSkill.code];
  const diff = compare ? scoreDifference(s0, s1) : null;
  const diffText = diff ? formatSkillDiffNumber(diff, true, 1) : null;

  return (
    <div
      role="status"
      data-testid="radar-hover-tooltip"
      className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-xl border border-rp-line bg-rp-surface px-3 py-1.5 text-xs shadow-rp-xs"
    >
      <strong className="text-rp-text">{tr(activeSkill.label)}</strong>
      {lines.map((item) => {
        const sc = item.scores?.[activeSkill.code];
        return (
          <span key={item.label} className="inline-flex items-center gap-1.5 tabular-nums text-rp-text-2">
            <span
              aria-hidden="true"
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: item.color }}
            />
            <span>{tr(item.label)}:</span>
            <strong className="text-rp-text">
              {isValidSkillScore(sc)
                ? `${formatSkillPercent(sc)} (${String(sc.correct)}/${String(sc.count)})`
                : displaySkillPercentText(sc, activeSkill.code, missingAsZeroCodes, tr)}
            </strong>
          </span>
        );
      })}
      {compare && diff && (
        <span
          className={cx(
            'font-bold tabular-nums',
            diff.correct > 0n
              ? 'text-rp-success'
              : diff.correct < 0n
                ? 'text-rp-danger'
                : 'text-rp-text-muted',
          )}
        >
          {trf('{0} điểm phần trăm', { 0: diffText })}
        </span>
      )}
    </div>
  );
}

function GroupedHorizontalBars({ skills, lines, compare, tr, trf, missingAsZeroCodes = null }) {
  return (
    <div
      data-testid="comparison-bar-chart"
      className="flex flex-col gap-3 rounded-rp-card border border-rp-line bg-rp-bg-2/50 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-[0.05em] text-rp-text-muted">
          {skills.length === 1
            ? tr('Đối chiếu kỹ năng chung')
            : trf('Đối chiếu {0} kỹ năng chung', { 0: skills.length })}
        </span>
        <ChartLegend lines={lines} tr={tr} />
      </div>

      <ul className="space-y-4">
        {skills.map((skill) => {
          const s0 = lines[0]?.scores?.[skill.code];
          const s1 = lines[1]?.scores?.[skill.code];
          const diff = compare ? scoreDifference(s0, s1) : null;
          const diffText = diff ? formatSkillDiffNumber(diff, true, 1) : null;

          return (
            <li key={skill.code} className="space-y-2 rounded-xl border border-rp-line/80 bg-rp-surface p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-bold text-rp-text">{tr(skill.label)}</span>
                {compare && diff && (
                  <Badge
                    tone={diff.correct > 0n ? 'success' : diff.correct < 0n ? 'danger' : 'neutral'}
                    size="sm"
                    icon={false}
                    className="tabular-nums"
                  >
                    {trf('{0} điểm phần trăm', { 0: diffText })}
                  </Badge>
                )}
              </div>

              <div className="space-y-2">
                {lines.map((item) => {
                  const score = item.scores?.[skill.code];
                  const valid = isValidSkillScore(score);
                  const pct = valid ? skillPercentNumber(score) : null;
                  const missingAsZero = Boolean(missingAsZeroCodes?.has(skill.code) && !valid);
                  const pctText = valid ? formatSkillPercent(score) : (missingAsZero ? '0%' : tr('Chưa đánh giá'));
                  const detailText = valid
                    ? `${pctText} — ${trf('{0}/{1} câu đúng', { 0: String(score.correct), 1: String(score.count) })}`
                    : missingAsZero ? `${pctText} — ${tr('Chưa đánh giá')}` : tr('Chưa đánh giá');
                  const barWidth = pct != null ? Math.max(pct > 0 ? 3 : 0, Math.min(100, pct)) : 0;

                  return (
                    <div key={item.label} className="space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="inline-flex items-center gap-1.5 font-medium text-rp-text-2">
                          <span
                            aria-hidden="true"
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: item.color }}
                          />
                          {tr(item.label)}
                        </span>
                        <span className="font-semibold tabular-nums text-rp-text">
                          {detailText}
                        </span>
                      </div>
                      <Tooltip content={`${tr(skill.label)} · ${tr(item.label)}: ${detailText}`} fullWidth>
                        <div
                          role="progressbar"
                          aria-label={`${tr(skill.label)} - ${tr(item.label)}`}
                          aria-valuenow={pct != null ? Math.round(pct) : 0}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          className="relative h-3 w-full overflow-hidden rounded-full bg-rp-bg-2 ring-1 ring-inset ring-rp-line/60"
                        >
                          <div
                            className="h-full rounded-full transition-[width] duration-300"
                            style={{
                              width: `${barWidth}%`,
                              backgroundColor: item.color,
                            }}
                          />
                        </div>
                      </Tooltip>
                    </div>
                  );
                })}
              </div>
            </li>
          );
        })}
      </ul>

      {/* Shared 0-100% scale reference */}
      <div className="flex items-center justify-between px-1 text-[11px] font-medium tabular-nums text-rp-text-muted">
        <span>0%</span>
        <span>25%</span>
        <span>50%</span>
        <span>75%</span>
        <span>100%</span>
      </div>
    </div>
  );
}

function Differences({ rows, comparedLabel }) {
  const { tr, trf } = useLocale();
  const comparable = rows.filter((row) => row.difference);
  if (!comparable.length) {
    return (
      <p className="text-sm text-rp-text-2">
        {tr('Cần điểm của cùng một kỹ năng ở cả hai bài để tính chênh lệch.')}
      </p>
    );
  }
  const higher = comparable.filter((row) => row.difference.correct > 0n).map((row) => tr(row.skill.label));
  const lower = comparable.filter((row) => row.difference.correct < 0n).map((row) => tr(row.skill.label));
  const equal = comparable.filter((row) => row.difference.correct === 0n).map((row) => tr(row.skill.label));
  return (
    <div className="rounded-rp-input border border-rp-line bg-rp-surface p-3.5 text-sm">
      <p className="font-semibold text-rp-text">{trf('{0} so với mốc đối chiếu', { 0: comparedLabel })}</p>
      <ul className="mt-1.5 space-y-1 text-rp-text-2">
        {higher.length > 0 && <li>{trf('Cao hơn ở {0}.', { 0: higher.join(', ') })}</li>}
        {lower.length > 0 && <li>{trf('Thấp hơn ở {0}.', { 0: lower.join(', ') })}</li>}
        {equal.length > 0 && <li>{trf('Bằng điểm ở {0}.', { 0: equal.join(', ') })}</li>}
      </ul>
    </div>
  );
}

export default function ExamSkillRadar({
  series = [],
  compare = false,
  unevaluatedNotes = {},
  animate = false,
  hideSummary = false,
  chartOnly = false,
  tableOnly = false,
  showMissingKanjiAsZero = false,
  chartConfig = null,
}) {
  const { tr, trf } = useLocale();
  const gradientPrefix = useId().replace(/:/g, '');
  const [hoveredCode, setHoveredCode] = useState(null);

  // Compare: baseline green vs compared Sakura. Single result with several levels: clearly distinct colours per level
  // (never two near-identical Sakura series).
  const lines = series.map((item, index) => {
    const isBaseline = compare && series.length > 1 && index === 0;
    return {
      ...item,
      isBaseline,
      color: compare
        ? (isBaseline ? COMPARE_SERIES_COLORS.before : COMPARE_SERIES_COLORS.after)
        : LEVEL_SERIES_COLORS[index % LEVEL_SERIES_COLORS.length],
    };
  });

  const { skills: configuredSkills, minSkillsForRadar, fromConfig } = resolveChartSkills(chartConfig, showMissingKanjiAsZero);
  const missingAsZeroCodes = !compare
    ? new Set(configuredSkills.filter((skill) => skill.showAsZeroWhenMissing).map((skill) => skill.code))
    : new Set();

  const evaluatedSkills = getEvaluatedSkills(series, configuredSkills);
  const commonSkills = compare ? getCommonEvaluatedSkills(series, configuredSkills) : evaluatedSkills;
  const evaluatedSkillCodes = new Set(evaluatedSkills.map((skill) => skill.code));
  const displaySkills = !compare && missingAsZeroCodes.size > 0
    ? configuredSkills.filter((skill) => missingAsZeroCodes.has(skill.code) || evaluatedSkillCodes.has(skill.code))
    : evaluatedSkills;
  const resolvedChartMode = resolveComparisonChartMode(series, compare, configuredSkills, minSkillsForRadar);
  const chartMode = !compare && missingAsZeroCodes.size > 0 && displaySkills.length >= minSkillsForRadar
    ? 'radar'
    : !compare && missingAsZeroCodes.size > 0 && displaySkills.length > 0
      ? 'bars-single'
      : resolvedChartMode;

  // Compare stays evidence-based. Single result follows Admin chartConfig when present, else legacy Kanji handling.
  const tableSkills = compare
    ? (evaluatedSkills.length > 0 ? evaluatedSkills : configuredSkills.filter((s) => s.code !== 'kanji'))
    : fromConfig || showMissingKanjiAsZero
      ? configuredSkills
      : examSkills.filter((s) => s.code !== 'kanji' || evaluatedSkills.some((e) => e.code === 'kanji'));

  const rows = tableSkills.map((skill) => {
    const scores = series.map((item) => item.scores?.[skill.code]);
    return {
      skill,
      scores,
      missingAsZero: !compare && missingAsZeroCodes.has(skill.code),
      status: !compare ? resolveSkillRowStatus(scores) : null,
      difference: compare ? scoreDifference(scores[0], scores[1]) : null,
      unevaluatedReason: unevaluatedNotes?.[skill.code]?.reason ?? null,
    };
  });

  // Overlay only on axes valid in EVERY compared series; Placement's missing Kanji axis is a display-only zero.
  const radarSkills = chartMode === 'radar'
    ? (compare ? commonSkills : displaySkills)
    : [];
  const axes = chartMode === 'radar' ? buildAxes(radarSkills) : [];
  const radarFrame = chartMode === 'radar' ? buildRadarFrame(axes) : null;
  const activeAxisSkill = hoveredCode ? axes.find((a) => a.code === hoveredCode) ?? null : null;

  const isCompactBarLayout = chartMode === 'bars-1' || chartMode === 'bars-2' || chartMode === 'bars-single';

  return (
    <div className={cx('space-y-3', chartOnly && 'h-full')} aria-live="polite" data-chart-mode={chartMode}>
      <div
        className={cx(
          'grid min-w-0 gap-4',
          // Chart-only: the single grid row takes the host's height (not the SVG's intrinsic height) so the chart
          // shrinks to fit instead of overflowing.
          chartOnly && 'h-full grid-rows-[minmax(0,1fr)]',
          chartOnly || tableOnly
            ? 'grid-cols-1'
            : isCompactBarLayout
              ? 'items-start lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1.2fr)]'
              : 'items-stretch lg:grid-cols-2',
        )}
      >
        {/* Left: Adaptive Visualization (hosts may render chart and table in separate columns) */}
        {!tableOnly && (chartMode === 'radar' ? (
          <figure
            data-testid="comparison-radar-chart"
            className={cx(
              'relative mx-auto flex h-full min-h-0 w-full flex-col items-center justify-center gap-2.5 rounded-rp-card border border-rp-line bg-rp-surface px-3 pt-3 pb-3 text-rp-text shadow-rp-xs',
              !chartOnly && 'min-h-[340px]',
            )}
          >
            <div className="flex min-h-0 w-full flex-1 items-center justify-center">
              <svg
                viewBox={radarFrame.viewBox}
                role="group"
                aria-label={tr('Biểu đồ Radar năng lực theo kỹ năng')}
                className={cx(
                  'block w-full max-w-full overflow-visible select-none',
                  chartOnly ? 'h-full max-h-full' : 'h-auto max-h-[360px]',
                )}
              >
                <defs>
                  {lines.map((item, index) => (
                    <linearGradient key={item.label} id={`${gradientPrefix}-${index}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={item.color} stopOpacity={item.isBaseline ? '0.20' : '0.30'} />
                      <stop offset="100%" stopColor={item.color} stopOpacity={item.isBaseline ? '0.03' : '0.07'} />
                    </linearGradient>
                  ))}
                </defs>
                {TICKS.map((tick) => (
                  <polygon
                    key={tick}
                    points={polygonString(axes.map((axis) => radarPoint(axis, tick)))}
                    fill={tick === 100 ? 'var(--color-rp-brand-tint)' : 'none'}
                    fillOpacity={tick === 100 ? '0.36' : undefined}
                    stroke={tick === 100 ? 'var(--color-rp-line-strong)' : 'var(--color-rp-line)'}
                    strokeWidth={tick === 100 ? 1.7 : 1}
                    strokeDasharray={tick === 100 ? undefined : '3 4'}
                  />
                ))}
                <circle cx={CENTER.x} cy={CENTER.y} r="2.5" fill="var(--color-rp-line-strong)" />
                {axes.map((axis) => {
                  const end = radarPoint(axis, 100);
                  const labelPos = axisLabelPlacement(axis);
                  const isHovered = hoveredCode === axis.code;
                  const singleScore = lines.length === 1 ? lines[0].scores?.[axis.code] : null;
                  const singleScoreText = lines.length === 1
                    ? displaySkillPercentText(singleScore, axis.code, missingAsZeroCodes, tr)
                    : null;
                  return (
                    <g
                      key={axis.code}
                      tabIndex={0}
                      role="button"
                      aria-label={`${tr(axis.label)}: ${lines.map((item) => `${tr(item.label)} ${displaySkillPercentText(item.scores?.[axis.code], axis.code, missingAsZeroCodes, tr)}`).join(', ')}`}
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredCode(axis.code)}
                      onMouseLeave={() => setHoveredCode(null)}
                      onFocus={() => setHoveredCode(axis.code)}
                      onBlur={() => setHoveredCode(null)}
                      onClick={() => setHoveredCode(axis.code)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          setHoveredCode(axis.code);
                        }
                      }}
                    >
                      <line
                        x1={CENTER.x}
                        y1={CENTER.y}
                        x2={end.x}
                        y2={end.y}
                        stroke={isHovered ? 'var(--color-rp-brand-pressed)' : 'var(--color-rp-line-strong)'}
                        strokeWidth={isHovered ? 2 : 1}
                      />
                      <text
                        x={labelPos.x}
                        y={labelPos.y}
                        fill={isHovered ? 'var(--color-rp-brand-strong)' : 'var(--color-rp-text)'}
                        fontSize="13"
                        fontWeight="700"
                        textAnchor={labelPos.anchor}
                        dominantBaseline={labelPos.baseline}
                        paintOrder="stroke"
                        stroke={CHART_SURFACE}
                        strokeWidth="4"
                        strokeLinejoin="round"
                      >
                        {tr(axis.label)}
                      </text>
                      {singleScoreText && (
                        <text
                          x={labelPos.x}
                          y={axis.y < -0.9 ? labelPos.y - 17 : labelPos.y + 17}
                          fill={lines[0].color}
                          fontSize="11"
                          fontWeight="700"
                          textAnchor={labelPos.anchor}
                          dominantBaseline={labelPos.baseline}
                          paintOrder="stroke"
                          stroke={CHART_SURFACE}
                          strokeWidth="4"
                          strokeLinejoin="round"
                          className="tabular-nums"
                        >
                          {singleScoreText}
                        </text>
                      )}
                    </g>
                  );
                })}
                {/* Percent ticks sit on the top vertical spoke intersections (20%–100%) for exact grid alignment across 3+ axes. */}
                {axes[0] && TICKS.map((tick) => {
                  const p = radarPoint(axes[0], tick);
                  return (
                    <text
                      key={tick}
                      x={p.x + 7}
                      y={p.y}
                      fontSize="10"
                      fontWeight="600"
                      textAnchor="start"
                      dominantBaseline="middle"
                      paintOrder="stroke"
                      stroke={CHART_SURFACE}
                      strokeWidth="3.2"
                      strokeOpacity="0.9"
                      strokeLinejoin="round"
                      fill="var(--color-rp-text-2, #5E5458)"
                      className="pointer-events-none tabular-nums"
                    >
                      {tick}%
                    </text>
                  );
                })}
                {lines.map((item, index) => (
                  <ScoreSeries
                    key={item.label}
                    axes={axes}
                    scores={item.scores}
                    color={item.color}
                    fillId={`${gradientPrefix}-${index}`}
                    isBaseline={item.isBaseline}
                    animate={animate}
                    activeCode={hoveredCode}
                    onHoverAxis={setHoveredCode}
                    missingAsZeroCodes={missingAsZeroCodes}
                  />
                ))}
              </svg>
            </div>

            {activeAxisSkill && (
              <div className="pointer-events-none absolute inset-x-3 bottom-10 z-20 flex justify-center">
                <RadarTooltipStrip
                  activeSkill={activeAxisSkill}
                  lines={lines}
                  compare={compare}
                  tr={tr}
                  trf={trf}
                  missingAsZeroCodes={missingAsZeroCodes}
                />
              </div>
            )}

            <figcaption className="shrink-0">
              <ChartLegend lines={lines} tr={tr} />
            </figcaption>
          </figure>
        ) : chartMode === 'bars-1' || chartMode === 'bars-2' || chartMode === 'bars-single' ? (
          <GroupedHorizontalBars
            skills={compare ? commonSkills : displaySkills}
            lines={lines}
            compare={compare}
            tr={tr}
            trf={trf}
            missingAsZeroCodes={missingAsZeroCodes}
          />
        ) : chartMode === 'no-common' ? (
          <div
            data-testid="comparison-no-common-skills"
            className="flex items-center justify-center rounded-rp-card border border-rp-line bg-rp-bg-2/50 p-4"
          >
            <EmptyState
              variant="inline"
              size="sm"
              illustration="chart"
              title={tr('Chưa có kỹ năng chung để so sánh')}
              description={tr('Hãy chọn hai bài có kỹ năng tương đồng để đối chiếu kết quả.')}
            />
          </div>
        ) : (
          <div className="flex items-center justify-center rounded-rp-card border border-rp-line bg-rp-bg-2/50 p-4">
            <EmptyState
              variant="inline"
              size="sm"
              illustration="chart"
              title={tr('Chưa có đủ dữ liệu kỹ năng hợp lệ để vẽ biểu đồ.')}
            />
          </div>
        ))}

        {/* Right: Synced Skill Breakdown Table (omitted when the host renders its own skill panel) */}
        {!chartOnly && <div
          className={cx(
            'flex min-w-0 flex-col overflow-x-auto rounded-rp-card border border-rp-line bg-rp-surface',
            isCompactBarLayout ? 'self-start' : 'justify-center',
          )}
          tabIndex={0}
          role="region"
          aria-label={tr('Bảng điểm theo kỹ năng')}
        >
          <table aria-label={tr('Tỷ lệ câu đúng theo kỹ năng')} className="w-full min-w-[23rem] text-center text-[13px]">
            <thead className="bg-rp-brand-tint/60 text-[12.5px] text-rp-brand-strong">
              <tr className="divide-x divide-rp-line/70 border-b border-rp-brand-border/70">
                <th scope="col" className="whitespace-nowrap px-3.5 py-2 text-left align-middle font-bold">
                  {tr('Kỹ năng')}
                </th>
                {lines.map((item) => (
                  <th scope="col" key={item.label} className="whitespace-nowrap px-3 py-2 align-middle font-bold">
                    <span className="inline-flex items-center justify-center gap-1.5">
                      {compare && (
                        <span
                          aria-hidden="true"
                          className="inline-block h-2 w-2 rounded-full"
                          style={{ backgroundColor: item.color }}
                        />
                      )}
                      <span>{tr(item.label)}</span>
                    </span>
                  </th>
                ))}
                {!compare && (
                  <th scope="col" className="whitespace-nowrap px-3 py-2 align-middle font-bold">
                    {tr('Trạng thái')}
                  </th>
                )}
                {compare && (
                  <th scope="col" className="whitespace-nowrap px-3 py-2 align-middle font-bold">
                    {tr('Chênh lệch')}
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-rp-line/80">
              {rows.map(({ skill, scores, status, difference, missingAsZero }) => {
                const diffText = difference ? formatSkillDiffNumber(difference, true, 1) : null;
                return (
                  <tr
                    key={skill.code}
                    className={cx(
                      'divide-x divide-rp-line/70 transition-colors hover:bg-rp-bg-2/60',
                      hoveredCode === skill.code && 'bg-rp-brand-tint/30',
                    )}
                    onMouseEnter={() => chartMode === 'radar' && setHoveredCode(skill.code)}
                    onMouseLeave={() => chartMode === 'radar' && setHoveredCode(null)}
                  >
                    <th scope="row" className="whitespace-nowrap px-3.5 py-2 text-left align-middle font-semibold text-rp-text">
                      {tr(skill.label)}
                    </th>
                    {scores.map((value, index) => (
                      <td key={series[index].label} className="px-3 py-2 align-middle">
                        <ScoreCell
                          value={value}
                          missingAsZero={missingAsZero}
                        />
                      </td>
                    ))}
                    {!compare && status && (
                      <td className="px-3 py-2 align-middle">
                        <Badge tone={status.tone} size="sm" icon={false} className="whitespace-nowrap">
                          {tr(status.label)}
                        </Badge>
                      </td>
                    )}
                    {compare && (
                      <td
                        className={cx(
                          'whitespace-nowrap px-3 py-2 font-semibold tabular-nums',
                          difference?.correct > 0n
                            ? 'text-rp-success'
                            : difference?.correct < 0n
                              ? 'text-rp-danger'
                              : 'text-rp-text-muted',
                        )}
                      >
                        {difference ? (
                          <>
                            <span>{diffText}</span>
                            <span className="block text-[11px] font-normal">{tr('điểm phần trăm')}</span>
                          </>
                        ) : (
                          <span aria-label={tr('Chưa đánh giá')}>—</span>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>}
      </div>
      {compare && !hideSummary && !chartOnly && series[1] && (
        <Differences rows={rows} comparedLabel={tr(series[1].label)} />
      )}
    </div>
  );
}
