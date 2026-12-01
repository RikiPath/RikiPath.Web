import { BookOpen, Headphones, Languages, NotebookPen, PenLine } from 'lucide-react';
import { AnimatedScoreReveal, Badge, Card, EmptyState, FeatureIcon, Tooltip, cx } from '@/components/ui';
import ExamSkillRadar from '@/features/mock-test/components/ExamSkillRadar.jsx';
import { resolveSkillFeedbackSummary } from '@/features/mock-test/utils/examSkillScores.js';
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
  studySuggestions,
} from '../placementResultModel.js';

/** A skill at/above this graded rate may be called "nền tảng vững"; below it the best skill is only "tốt nhất hiện tại". */
const MASTERY_PERCENT = 80;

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
});

/**
 * "Gợi ý ôn tập": one bordered block, 2-column grid with vertical + horizontal dividers.
 * Unified 3-column horizontal grid per item: skill icon | compact skill name | detailed natural guidance.
 */
export function StudySuggestionList({ suggestions }) {
  const { tr, trf } = useLocale();
  const n = suggestions.length;
  if (!n) return null;
  const odd = n % 2 === 1;
  return (
    <section className="space-y-3 border-t border-rp-line/70 pt-3.5">
      <h3 className="m-0 text-[15px] font-bold leading-5 text-rp-text">{tr('Gợi ý ôn tập')}</h3>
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
              <FeatureIcon
                feature={skillKey}
                icon={SkillIcon}
                size="sm"
                interactive={false}
              />
              <span className="pt-[5px] text-[13.5px] font-semibold leading-[22px] text-rp-text">
                {formatSkillLabel(s.skillCode, tr)}
              </span>
              <p className="col-start-2 m-0 text-[13px] leading-[21px] text-rp-text sm:col-start-auto sm:pt-[5px]">
                {guidance}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * Result of ONE Placement attempt as a single report card (graded scope only — see placementResultModel):
 * left = radar + level results, right = skill table, insights, study suggestions.
 */
export default function PlacementResultView({ result, attemptNumber, animate = false, headerAside = null, embedded = false }) {
  const { tr, trf } = useLocale();
  const tag = currentIntlTag();
  const graded = gradedSummary(result);
  const levels = levelResults(result);
  const byLevel = scoresByLevel(result);
  const series = Object.entries(byLevel).map(([level, scores]) => ({ label: formatJlptLevel(level), scores }));
  const suggestions = studySuggestions(result);
  const feedback = resolveSkillFeedbackSummary(result);
  const top = feedback.topSkills?.[0] || null;
  const strongEnough = Boolean(top && top.scorePercent >= MASTERY_PERCENT);
  const scope = levels.map((l) => formatJlptLevel(l.level)).join(' + ');
  const detail = graded && graded.blank !== null && graded.wrong !== null
    ? trf('Đúng {0} · Sai {1} · Bỏ trống {2}', { 0: graded.correct, 1: graded.wrong, 2: graded.blank })
    : null;
  const countText = trf('{0}/{1} câu đúng', { 0: graded?.correct ?? 0, 1: graded?.evaluated ?? 0 });

  const statLine = (
    <ResultStatLine
      items={[
        <span key="pct"><strong className="text-[15px] font-bold tabular-nums text-rp-brand-strong">
          {graded?.percent == null ? '—' : <AnimatedScoreReveal key={result.attemptId} value={graded.percent} animate={animate} formatFn={(v) => formatPct(v, tag)} />}
        </strong> {tr('tỷ lệ đúng')}</span>,
        detail ? <Tooltip key="cnt" content={detail}><span tabIndex={0} className="rp-focus tabular-nums underline decoration-dotted underline-offset-4">{countText}</span></Tooltip> : <span key="cnt" className="tabular-nums">{countText}</span>,
        result.durationSeconds > 0 ? <span key="dur" className="font-semibold text-rp-text">{formatDuration(result.durationSeconds, trf)}</span> : null,
        graded?.unevaluated > 0 ? <span key="un">{trf('{0} câu chưa đánh giá', { 0: graded.unevaluated })}</span> : null,
      ]}
    />
  );

  const body = (
    <>
      {embedded ? statLine : (
        <div className="space-y-1.5">
          <ResultCardHeader
            title={attemptNumber ? trf('Kết quả lần {0}', { 0: attemptNumber }) : tr('Kết quả gần nhất')}
            chip={scope ? <Badge tone="brand" icon={false} size="sm">{scope}</Badge> : null}
            aside={headerAside}
            date={formatDateTime24(result.submittedAt || result.startedAt)}
          />
          {statLine}
        </div>
      )}

      {series.length === 0 ? (
        <EmptyState variant="inline" size="sm" illustration="chart" title={tr('Chưa có kết quả đánh giá')} />
      ) : (
        <div className="grid items-stretch gap-4 border-t border-rp-line/70 pt-3.5 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1fr)]">
          {/* Left: radar (stretched to the right column's height via grid stretch; legend keeps the level colours) */}
          {/* Desktop: the chart fills (and never exceeds) the right column's height; mobile: fixed comfortable height. */}
          <div className="relative min-w-0">
            <div className="h-[320px] lg:absolute lg:inset-0 lg:h-auto">
              <ExamSkillRadar series={series} animate={animate} chartOnly />
            </div>
          </div>

          {/* Right: table → insights → suggestions */}
          <div className="flex min-w-0 flex-col gap-2.5">
            <ExamSkillRadar series={series} tableOnly />
            {feedback.hasEvaluated && (
              <>
                <InsightBlock
                  tone="positive"
                  title={top && top.scorePercent > 0
                    ? `${strongEnough ? tr('Kỹ năng nổi bật') : tr('Kỹ năng tốt nhất hiện tại')} — ${feedback.topSkills.map((s) => `${tr(s.skill)} (${s.scorePercent}%)`).join(', ')}`
                    : tr('Chưa có kỹ năng đạt điểm')}
                >
                  {top && top.scorePercent > 0
                    ? (strongEnough
                      ? trf('Đạt {0}/{1} câu đúng — nền tảng vững để luyện đề.', { 0: top.correctCount, 1: top.totalCount })
                      : trf('{0} có tỷ lệ đúng cao nhất ({1}/{2} câu) nhưng chưa đạt mức vững; tiếp tục củng cố nền tảng.', { 0: tr(top.skill), 1: top.correctCount, 2: top.totalCount }))
                    : tr('Hãy bắt đầu từ bài học nền tảng theo cấp độ phù hợp.')}
                </InsightBlock>
                {feedback.focusSkills.length > 0 && (
                  <InsightBlock
                    tone="focus"
                    title={`${tr('Kỹ năng cần củng cố')} — ${feedback.focusSkills.map((s) => `${tr(s.skill)} (${s.scorePercent}%)`).join(', ')}`}
                  >
                    {feedback.focusMode === 'maintain'
                      ? tr('Các kỹ năng đã chấm đều từ 80% trở lên; duy trì và luyện tốc độ làm bài.')
                      : trf('Ưu tiên củng cố {0} ở trình độ {1} trước khi chuyển sang nội dung nâng cao.', {
                        0: feedback.focusSkills.map((s) => tr(s.skill).toLowerCase()).join(', '),
                        1: suggestions.find((s) => s.skillCode === feedback.focusSkills[0].skillCode)?.studyLevel
                          ? formatJlptLevel(suggestions.find((s) => s.skillCode === feedback.focusSkills[0].skillCode).studyLevel)
                          : scope || '—',
                      })}
                  </InsightBlock>
                )}
              </>
            )}
          </div>
        </div>
      )}
      <StudySuggestionList suggestions={suggestions} />
    </>
  );

  if (embedded) {
    return <div className="space-y-3.5">{body}</div>;
  }

  return <Card className="space-y-3.5 p-4 sm:p-5">{body}</Card>;
}
