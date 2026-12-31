import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, Clock, Headphones, Languages, Layers, Mic, NotebookPen, PenLine, PenTool, Sparkles } from 'lucide-react';
import { AnimatedScoreReveal, Badge, Banner, Button, Card, EmptyState, FeatureIcon, Tooltip, cx } from '@/components/ui';
import ExamSkillRadar from '@/features/mock-test/components/ExamSkillRadar.jsx';
import { diagnosePlacement } from '@/utils/diagnostics/placementDiagnosticEngine.js';
import { formatSkillLabel, normalizeSkillCode } from '@/features/cohorts/utils/skillLabels.js';
import { currentIntlTag, useLocale } from '@/locales/locale.js';
import { formatJlptLevel } from '@/utils/jlptLevel.js';
import {
  formatDateTime24,
  formatDuration,
  formatPct,
  formatStudySuggestionGuidance,
  gradedSummary,
  levelResults,
  scoresByLevel,
} from '../placementResultModel.js';

/** Compact "tỷ lệ đúng · đúng/được chấm · thời gian · chưa đánh giá" line shared by result and comparison headers. */
export function ResultStatLine({ items }) {
  return (
    <p className="m-0 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] leading-5 text-rp-text-2">
      {items.filter(Boolean).map((item, i) => (
        <span key={i} className="inline-flex items-center gap-2.5">
          {i > 0 && <span aria-hidden="true" className="text-rp-text-muted">·</span>}
          {item}
        </span>
      ))}
    </p>
  );
}

/** Result card header: title + scope chip, optional sub-tabs, date (24h) — vertically centered with balanced spacing. */
export function ResultCardHeader({ title, chip, aside, date }) {
  return (
    <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <h2 className="m-0 text-[17px] font-bold leading-6 tracking-[-0.01em] text-rp-text sm:text-[18px]">{title}</h2>
        {chip}
      </div>
      <div className="flex flex-wrap items-center gap-4 sm:gap-5">
        {aside}
        {date && (
          <span className="inline-flex items-center whitespace-nowrap text-[12.5px] font-medium leading-none tabular-nums text-rp-text-muted">
            {date}
          </span>
        )}
      </div>
    </div>
  );
}

/** Insight block: same padding/radius/typography for both tones — green for the best skill, Sakura for what to strengthen. */
export function InsightBlock({ tone, title, children }) {
  const positive = tone === 'positive';
  return (
    <div className={cx(
      'rounded-xl border px-3.5 py-2.5',
      positive ? 'border-rp-success-line bg-rp-success-bg/60' : 'border-rp-brand-border bg-rp-brand-tint/50',
    )}
    >
      <p className={cx('m-0 text-[13.5px] font-bold leading-5', positive ? 'text-rp-success' : 'text-rp-brand-strong')}>{title}</p>
      {children && <p className="m-0 mt-0.5 text-[13px] leading-[19px] text-rp-text">{children}</p>}
    </div>
  );
}

const SUGGESTION_SKILL_ICON_MAP = Object.freeze({
  vocabulary: Languages,
  grammar: NotebookPen,
  reading: BookOpen,
  listening: Headphones,
  kanji: PenLine,
  writing: PenTool,
  speaking: Mic,
});

/**
 * "Gợi ý ôn tập": 2-column grid of skill diagnostic cards
 * (1) Skill + 6-tier status badge + score pill, (2) concrete diagnosis + 2-bullet 7-day plan.
 */
export function StudySuggestionList({ suggestions = [], skillDiagnostics = [] }) {
  const { tr, trf } = useLocale();
  const hasDiagnostics = Array.isArray(skillDiagnostics) && skillDiagnostics.length > 0;
  const items = hasDiagnostics ? skillDiagnostics : suggestions;
  const n = items.length;
  if (!n) return null;
  const odd = n % 2 === 1;

  if (!hasDiagnostics) {
    return (
      <section className="space-y-3 border-t border-rp-line/70 pt-3.5">
        <h3 className="m-0 text-sm font-bold text-rp-text">{tr('Gợi ý ôn tập')}</h3>
        <ul className="m-0 grid list-none overflow-hidden rounded-xl border border-rp-line bg-rp-surface p-0 lg:grid-cols-2">
          {suggestions.map((s, i) => {
            const spansFull = odd && i === n - 1;
            const leftCol = !spansFull && i % 2 === 0;
            const inLastRow = spansFull || i >= n - (odd ? 1 : 2);
            const skillKey = normalizeSkillCode(s.skillCode) || 'neutral';
            const SkillIcon = SUGGESTION_SKILL_ICON_MAP[skillKey];
            const guidance = formatStudySuggestionGuidance(s, tr, trf);
            return (
              <li
                key={s.skillCode}
                className={cx(
                  'rp-stagger-item grid grid-cols-[32px_minmax(0,1fr)] items-start gap-x-3 gap-y-1 px-3.5 py-3 sm:grid-cols-[32px_88px_minmax(0,1fr)] sm:gap-x-3 sm:px-4 sm:py-3',
                  i < n - 1 && 'border-b border-rp-line/80',
                  inLastRow && 'lg:border-b-0',
                  leftCol && 'lg:border-r lg:border-rp-line/80',
                  spansFull && 'lg:col-span-2',
                )}
                style={{ '--rp-stagger-i': i }}
              >
                <FeatureIcon feature={skillKey} icon={SkillIcon} size="sm" interactive={false} />
                <span className="pt-1 text-sm font-semibold text-rp-text">{formatSkillLabel(s.skillCode, tr)}</span>
                <p className="col-start-2 m-0 text-xs leading-5 text-rp-text sm:col-start-auto sm:pt-1">{guidance}</p>
              </li>
            );
          })}
        </ul>
      </section>
    );
  }

  return (
    <section className="space-y-3 border-t border-rp-line/70 pt-3.5" aria-label={tr('Gợi ý ôn tập')}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="m-0 text-sm font-bold text-rp-text">{tr('Gợi ý ôn tập cá nhân hóa')}</h3>
        <span className="text-xs text-rp-text-muted">{tr('Định hướng ôn tập theo từng kỹ năng')}</span>
      </div>
      <ul className="m-0 grid list-none gap-3 p-0 lg:grid-cols-2">
        {skillDiagnostics.map((item, i) => {
          const SkillIcon = SUGGESTION_SKILL_ICON_MAP[item.skillKey] || BookOpen;
          const spansFull = odd && i === n - 1;
          return (
            <li
              key={item.skillKey}
              className={cx(
                'rp-stagger-item flex flex-col gap-3 rounded-xl border border-rp-line bg-rp-surface p-3.5 shadow-rp-xs sm:p-4',
                spansFull && 'lg:col-span-2',
              )}
              style={{ '--rp-stagger-i': i }}
            >
              <div className="space-y-3">
                {/* Layer 1: Skill identity + 6-tier badge + actual score chip */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <FeatureIcon feature={item.skillKey} icon={SkillIcon} size="sm" interactive={false} />
                    <span className="text-sm font-bold text-rp-text">{item.skillLabel}</span>
                    <Badge tone={item.tone} size="sm" icon={false}>{item.statusLabel}</Badge>
                  </div>
                  <span className="whitespace-nowrap rounded-md border border-rp-line bg-rp-bg-2 px-2 py-0.5 text-xs font-semibold tabular-nums text-rp-text-2">
                    {item.scoreSummary}
                  </span>
                </div>

                {/* Layer 2: Concrete diagnosis + priority focus bullets */}
                <div className="space-y-2">
                  <p className="m-0 text-xs leading-5 text-rp-text">{item.diagnosis}</p>
                  <div className="rounded-lg border border-rp-line/70 bg-rp-bg-2/50 px-3 py-2">
                    <p className="m-0 text-xs font-bold text-rp-text">{tr('Trọng tâm ưu tiên')}</p>
                    <ul className="m-0 mt-1 list-disc space-y-1 pl-4 text-xs leading-5 text-rp-text-2">
                      {(item.priorityFocus || item.sevenDayFocus || []).map((bullet, idx) => (
                        <li key={idx}>{bullet}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * Result of ONE Placement attempt as a single report card:
 * left = radar, right = 6-tier skill table + synthesized diagnostic panel, bottom = skill roadmap cards.
 */
export default function PlacementResultView({
  result,
  attemptNumber,
  targetLevel = null,
  canSupplement = false,
  onSupplement = null,
  animate = false,
  headerAside = null,
  embedded = false,
}) {
  const { tr, trf } = useLocale();
  const tag = currentIntlTag();
  const graded = gradedSummary(result);
  const levels = levelResults(result);
  const byLevel = scoresByLevel(result);
  const series = Object.entries(byLevel).map(([level, scores]) => ({ label: formatJlptLevel(level), scores }));
  const isNonJlptCertResult = levels.some((l) => !/^N[1-5]$/i.test(String(l.level || '').trim()));
  const diag = diagnosePlacement(result, { targetLevel, canSupplement, tr, trf });
  const nonJlptSkillDiagnostics = isNonJlptCertResult
    ? (result?.skillAssessments || [])
      .filter((a) => a && Number(a.totalCount) > 0)
      .map((a) => {
        const skillKey = normalizeSkillCode(a.skillCode || a.skill) || 'kanji';
        const pct = Number(a.scorePercent ?? (a.totalCount > 0 ? (a.correctCount * 100) / a.totalCount : 0));
        const tone = pct >= 75 ? 'success' : pct >= 55 ? 'info' : pct >= 40 ? 'warning' : 'danger';
        const statusLabel = pct >= 75 ? tr('Vững vàng') : pct >= 55 ? tr('Khá ổn định') : pct >= 40 ? tr('Cần củng cố') : tr('Cần luyện nền');
        return {
          skillKey,
          skillLabel: a.skill || formatSkillLabel(skillKey, tr),
          tone,
          statusLabel,
          scoreSummary: `${a.correctCount}/${a.totalCount} (${Math.round(pct)}%)`,
          diagnosis: a.comment || trf('Đạt {0}% ở kỹ năng này.', { 0: Math.round(pct) }),
          priorityFocus: [a.recommendation].filter(Boolean),
        };
      })
    : [];
  const scope = levels.map((l) => formatJlptLevel(l.level)).join(' + ');
  const detail = graded && graded.blank !== null && graded.wrong !== null
    ? trf('Đúng {0} · Sai {1} · Bỏ trống {2}', { 0: graded.correct, 1: graded.wrong, 2: graded.blank })
    : null;
  const showPartialNotice = !isNonJlptCertResult && Boolean(diag.partialNotice);
  const countText = showPartialNotice
    ? trf('{0}/{1} câu đúng (đã đánh giá)', { 0: graded?.correct ?? 0, 1: graded?.evaluated ?? 0 })
    : trf('{0}/{1} câu đúng', { 0: graded?.correct ?? 0, 1: graded?.evaluated ?? 0 });

  const statLine = (
    <ResultStatLine
      items={[
        <span key="pct">
          <strong className="text-sm font-bold tabular-nums text-rp-brand-strong">
            {graded?.percent == null ? '—' : <AnimatedScoreReveal key={result.attemptId} value={graded.percent} animate={animate} formatFn={(v) => formatPct(v, tag)} />}
          </strong>{' '}
          {showPartialNotice ? tr('tỷ lệ đúng (phần đã đánh giá)') : tr('tỷ lệ đúng')}
        </span>,
        detail ? <Tooltip key="cnt" content={detail}><span tabIndex={0} className="rp-focus tabular-nums underline decoration-dotted underline-offset-4">{countText}</span></Tooltip> : <span key="cnt" className="tabular-nums">{countText}</span>,
        result.durationSeconds > 0 ? <span key="dur" className="font-semibold text-rp-text">{formatDuration(result.durationSeconds, trf)}</span> : null,
        graded?.unevaluated > 0 ? <span key="un">{trf('{0} câu chưa đánh giá', { 0: graded.unevaluated })}</span> : null,
      ]}
    />
  );

  const body = (
    <>
      {embedded ? statLine : (
        <div className="flex flex-col gap-2.5">
          <ResultCardHeader
            title={attemptNumber ? trf('Kết quả lần {0}', { 0: attemptNumber }) : tr('Kết quả gần nhất')}
            chip={scope ? <Badge tone="brand" icon={false} size="sm">{scope}</Badge> : null}
            aside={headerAside}
            date={formatDateTime24(result.submittedAt || result.startedAt)}
          />
          {statLine}
        </div>
      )}

      {showPartialNotice && (
        <Banner tone="warning">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <span className="text-xs leading-5">{diag.partialNotice.message}</span>
            {canSupplement && typeof onSupplement === 'function' && (
              <Button variant="secondary" size="sm" iconRight={ArrowRight} onClick={onSupplement}>
                {diag.partialNotice.ctaLabel}
              </Button>
            )}
          </div>
        </Banner>
      )}

      {series.length === 0 ? (
        <EmptyState variant="inline" size="sm" illustration="chart" title={tr('Chưa có kết quả đánh giá')} />
      ) : (
        <div className="grid items-stretch gap-4 border-t border-rp-line/70 pt-3.5 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1fr)]">
          {/* Left: radar */}
          <div className="relative min-w-0">
            <div className="h-[320px] lg:absolute lg:inset-0 lg:h-auto">
              <ExamSkillRadar series={series} animate={animate} chartOnly showMissingKanjiAsZero={!result?.chartConfig} chartConfig={result?.chartConfig} />
            </div>
          </div>

          {/* Right: 6-tier table + synthesized multi-dimensional diagnostic panel */}
          <div className="flex min-w-0 flex-col gap-3">
            <ExamSkillRadar series={series} tableOnly showMissingKanjiAsZero={!result?.chartConfig} chartConfig={result?.chartConfig} />

            {isNonJlptCertResult ? (
              <section
                aria-label={tr('Chẩn đoán năng lực tổng hợp')}
                className="space-y-2.5 rounded-xl border border-rp-line bg-rp-bg-2/40 p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge tone={(graded?.percent ?? 0) >= 70 ? 'success' : (graded?.percent ?? 0) >= 50 ? 'info' : 'warning'} size="sm" icon={Sparkles}>
                    {scope || tr('Đánh giá năng lực')}
                  </Badge>
                  {result.durationSeconds > 0 && (
                    <Badge tone="neutral" size="sm" icon={Clock}>
                      {formatDuration(result.durationSeconds, trf)}
                    </Badge>
                  )}
                </div>
                <div className="space-y-1.5">
                  <p className="m-0 text-sm font-bold text-rp-text">
                    {(graded?.percent ?? 0) >= 70
                      ? trf('Nền tảng khá vững cho mục tiêu {0}', { 0: scope || formatJlptLevel(targetLevel) })
                      : (graded?.percent ?? 0) >= 50
                        ? trf('Đã có nền cơ bản cho {0}, cần rèn thêm thực hành', { 0: scope || formatJlptLevel(targetLevel) })
                        : trf('Cần củng cố nền tảng trước khi thi {0}', { 0: scope || formatJlptLevel(targetLevel) })}
                  </p>
                  <p className="m-0 text-xs leading-5 text-rp-text-2">
                    {trf('Bạn đạt {0}/{1} câu ({2}%) qua các phần thi chuyên biệt của chứng chỉ. Hãy xem phân tích từng kỹ năng bên dưới để ưu tiên luyện tập đúng trọng tâm.', {
                      0: graded?.correct ?? 0,
                      1: graded?.evaluated ?? 0,
                      2: Math.round(graded?.percent ?? 0),
                    })}
                  </p>
                </div>
              </section>
            ) : (
              <section
                aria-label={tr('Chẩn đoán năng lực tổng hợp')}
                className="space-y-2.5 rounded-xl border border-rp-line bg-rp-bg-2/40 p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone={diag.gradedArchetype.tone} size="sm" icon={Sparkles}>
                      {diag.gradedArchetype.label}
                    </Badge>
                    {diag.pacing && (
                      <Badge tone={diag.pacing.tone} size="sm" icon={Clock}>
                        {diag.pacing.label}
                      </Badge>
                    )}
                  </div>
                  {diag.gradedArchetype.recommendUpgradeLevel && (
                    <Button as={Link} to="/onboarding/" variant="secondary" size="sm" iconRight={ArrowRight}>
                      {trf('Nâng mục tiêu lên {0}', { 0: diag.gradedArchetype.recommendUpgradeLevel })}
                    </Button>
                  )}
                </div>

                <div className="space-y-1.5">
                  <p className="m-0 text-sm font-bold text-rp-text">{diag.gradedArchetype.title}</p>
                  {diag.partialNotice?.scopeSummary && (
                    <p className="m-0 rounded-lg border border-rp-warning-line bg-rp-warning-bg/45 px-2.5 py-1.5 text-xs font-medium leading-5 text-rp-text">
                      {diag.partialNotice.scopeSummary}
                    </p>
                  )}
                  <p className="m-0 text-xs leading-5 text-rp-text-2">{diag.gradedArchetype.summary}</p>
                  {diag.pacing && (
                    <p className="m-0 text-xs leading-5 text-rp-text-2">{diag.pacing.detail}</p>
                  )}
                </div>

                <div className="rounded-lg border border-rp-brand-border/80 bg-rp-brand-tint/40 p-3">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-rp-brand-strong">
                    <Layers className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{tr('Điểm nghẽn cốt lõi (Phân tích chéo)')}: {diag.crossSkill.title}</span>
                  </div>
                  <p className="m-0 mt-1 text-xs leading-5 text-rp-text">{diag.crossSkill.diagnosis}</p>
                  <p className="m-0 mt-1 text-xs font-medium leading-5 text-rp-text-2">
                    <strong className="text-rp-text">{tr('Hướng xử lý')}:</strong> {diag.crossSkill.actionPlan}
                  </p>
                </div>
              </section>
            )}
          </div>
        </div>
      )}
      <StudySuggestionList skillDiagnostics={isNonJlptCertResult ? nonJlptSkillDiagnostics : diag.skillDiagnostics} />
    </>
  );

  if (embedded) {
    return <div className="flex flex-col gap-4">{body}</div>;
  }

  return <Card className="flex flex-col gap-4 p-4 sm:p-5">{body}</Card>;
}
