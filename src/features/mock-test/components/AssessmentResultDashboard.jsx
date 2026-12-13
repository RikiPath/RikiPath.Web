import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  Clock,
  Compass,
  Layers,
  Sparkles,
} from 'lucide-react';
import {
  AnimatedScoreReveal,
  Badge,
  Banner,
  Button,
  Card,
  ProgressBar,
  SakuraPetalEffect,
  cx,
  markCelebratedOnce,
  shouldPlayCelebration,
} from '@/components/ui';
import SkillAssessmentChart from './SkillAssessmentChart.jsx';
import ResultScoreSummaryCard from './ResultScoreSummaryCard.jsx';
import {
  groupSkillCardsByLevel,
  translateBackendAssessmentMessage,
} from '../utils/examSkillScores.js';
import {
  formatDurationSeconds,
  formatPercentage,
} from '../utils/practiceStatusHelpers.js';
import { diagnosePlacement } from '@/utils/diagnostics/placementDiagnosticEngine.js';
import { StudySuggestionList } from '@/features/placement/components/PlacementResultView.jsx';
import { useLocale } from '@/locales/locale.js';

/**
 * Two-Column Placement Result Workspace:
 * - Left Sidebar: Compact vertical ResultScoreSummaryCard directly above Section & Level Overview Navigator.
 * - Right Column: SkillAssessmentChart (Radar + Table), Strength vs Improvement cards, Skill Breakdown, Actions.
 */
export default function AssessmentResultDashboard({
  result,
  onceKey,
  badgeText,
  targetLevelLabel,
  estimatedLevelLabel,
  chartTarget,
  visibleLevels,
  allowanceText,
  primaryCtaTo = '/roadmap/?generateAi=1',
  primaryCtaLabel,
  showAiCta = true,
  footerActions = null,
}) {
  const { tr, trf } = useLocale();
  const [playReveal] = useState(() => shouldPlayCelebration(onceKey));

  useEffect(() => {
    if (!result || !onceKey) return;
    markCelebratedOnce(onceKey);
  }, [result, onceKey]);

  if (!result) return null;

  const scoreValue = Number(result.totalScore) || 0;
  const correctCount = Math.max(0, Number(result.correctCount ?? 0));
  const blankCount = Math.max(0, Number(result.notStudiedCount ?? 0));
  const totalQuestions = Math.max(0, Number(result.totalQuestions ?? 0));
  const wrongCount = Math.max(0, totalQuestions - correctCount - blankCount);
  const accuracyPct = totalQuestions > 0 ? (correctCount / totalQuestions) * 100 : scoreValue;
  const durationStr = result.durationSeconds != null ? formatDurationSeconds(result.durationSeconds, trf) : '—';

  const diag = diagnosePlacement(result, { targetLevel: chartTarget, tr, trf });
  const levelGroups = groupSkillCardsByLevel(result);
  const showAnalyticsChart =
    (Array.isArray(result.sections) && result.sections.length > 0) ||
    (Array.isArray(result.skillAssessments) && result.skillAssessments.length > 0);
  const levelBreakdowns = Array.isArray(result.levelBreakdowns) ? result.levelBreakdowns : [];

  const jumpLinks = [
    showAnalyticsChart && { id: 'assessment-radar', label: tr('Biểu đồ & bảng kỹ năng'), Icon: BarChart3 },
    { id: 'assessment-feedback', label: tr('Nhận xét năng lực'), Icon: Sparkles },
    levelGroups.length > 0 && { id: 'assessment-breakdown', label: tr('Chi tiết kỹ năng'), Icon: Layers },
  ].filter(Boolean);

  return (
    <div
      className="grid gap-4 pb-16 lg:grid-cols-[minmax(280px,320px)_minmax(0,1fr)] lg:items-start lg:pb-2"
      data-testid="assessment-result-dashboard"
    >
      {/* Left Sidebar: Score Summary directly above Section & Level Overview */}
      <div className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-4">
        <ResultScoreSummaryCard
          mode="placement"
          title={badgeText || tr('Điểm đánh giá năng lực')}
          scoreValue={
            <AnimatedScoreReveal
              key={result.attemptId ?? scoreValue}
              value={scoreValue}
              animate={playReveal}
              formatFn={(v) => formatPercentage(v)}
            />
          }
          scoreToneClass={playReveal ? 'text-rp-brand-strong rp-celebrate-bloom' : 'text-rp-brand-strong'}
          accuracyText={formatPercentage(accuracyPct)}
          statusBadge={
            estimatedLevelLabel && estimatedLevelLabel !== '—'
              ? { tone: 'brand', label: `${tr('Trình độ ước tính')}: ${estimatedLevelLabel}` }
              : null
          }
          secondaryCaption={targetLevelLabel ? `${tr('Mục tiêu')}: ${targetLevelLabel}` : null}
          correctCount={correctCount}
          wrongCount={wrongCount}
          blankCount={blankCount}
          durationText={durationStr}
          overlay={<SakuraPetalEffect active={playReveal} density="card" />}
          footer={
            <>
              {result.assessmentMessage && (
                <p className="text-xs font-medium leading-5 text-rp-text-2">
                  {translateBackendAssessmentMessage(result.assessmentMessage, tr, trf)}
                </p>
              )}
              {showAiCta && (
                <Button
                  as={Link}
                  to={primaryCtaTo}
                  variant="primary"
                  size="sm"
                  icon={Sparkles}
                  iconRight={ArrowRight}
                  className={cx('w-full', playReveal && 'rp-celebrate-cta-glow')}
                >
                  {primaryCtaLabel || tr('Tạo lộ trình học với AI')}
                </Button>
              )}
            </>
          }
        />

        {/* Compact Section Navigator & Level Breakdown Card */}
        <aside className="rounded-rp-card border border-rp-line bg-rp-surface p-4 shadow-rp-xs">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <p className="text-[11px] font-bold uppercase tracking-[0.06em] text-rp-text-muted">
              {tr('Tổng quan phân tích')}
            </p>
            {allowanceText && (
              <span className="text-[11px] font-medium text-rp-text-muted">{allowanceText}</span>
            )}
          </div>

          <nav aria-label={tr('Điều hướng kết quả đánh giá')} className="space-y-1.5">
            {jumpLinks.map(({ id, label, Icon }) => (
              <a
                key={id}
                href={`#${id}`}
                onClick={(e) => {
                  const target = document.getElementById(id);
                  if (target) {
                    e.preventDefault();
                    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }
                }}
                className="rp-focus flex items-center justify-between gap-2 rounded-xl border border-rp-line/80 bg-rp-bg-2/60 px-3 py-2 text-xs font-semibold text-rp-text-2 transition-colors hover:border-rp-brand-border hover:bg-rp-brand-tint/30 hover:text-rp-brand-strong"
              >
                <span className="inline-flex items-center gap-2">
                  <Icon aria-hidden="true" className="h-3.5 w-3.5 text-rp-brand-strong" />
                  {label}
                </span>
                <ArrowRight aria-hidden="true" className="h-3 w-3 opacity-70" />
              </a>
            ))}
          </nav>

          {levelBreakdowns.length > 0 && (
            <div className="mt-3 space-y-2 border-t border-rp-line/70 pt-3">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.05em] text-rp-text-muted">
                <Compass aria-hidden="true" className="h-3 w-3 text-rp-brand-strong" />
                {tr('Kết quả theo cấp độ')}
              </p>
              <div className="space-y-1.5">
                {levelBreakdowns.map((lvl) => (
                  <div
                    key={lvl.jlptLevelId ?? lvl.jlptLevelName}
                    className="flex items-center justify-between gap-2 rounded-xl border border-rp-line/70 bg-rp-bg-2/50 px-3 py-1.5 text-xs"
                  >
                    <Badge tone="brand" size="sm" icon={false}>
                      {lvl.jlptLevelName}
                    </Badge>
                    <span className="font-semibold tabular-nums text-rp-text">
                      {trf('{0}/{1} câu đúng', { 0: lvl.correctCount, 1: lvl.totalCount })} · {Math.round(Number(lvl.scorePercent) || 0)}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* Right Column: Analytics, Feedback & Detailed Breakdown starting at Y = 0 */}
      <div className="min-w-0 space-y-4">
        {showAnalyticsChart && (
          <div id="assessment-radar">
            <SkillAssessmentChart
              key={result.attemptId}
              result={result}
              targetLevel={chartTarget}
              visibleLevels={visibleLevels}
              animate={playReveal}
            />
          </div>
        )}

        <section id="assessment-feedback" aria-label={tr('Nhận xét năng lực')} className="space-y-3">
          {diag.partialNotice && (
            <Banner tone="warning">
              <span className="text-xs leading-5">{diag.partialNotice.message}</span>
            </Banner>
          )}

          <Card className="space-y-3 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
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
              <p className="text-base font-bold text-rp-text">{diag.gradedArchetype.title}</p>
              {diag.partialNotice?.scopeSummary && (
                <p className="rounded-lg border border-rp-warning-line bg-rp-warning-bg/45 px-2.5 py-1.5 text-xs font-medium leading-5 text-rp-text">
                  {diag.partialNotice.scopeSummary}
                </p>
              )}
              <p className="text-xs leading-5 text-rp-text-2">{diag.gradedArchetype.summary}</p>
              {diag.pacing && <p className="text-xs leading-5 text-rp-text-2">{diag.pacing.detail}</p>}
            </div>

            <div className="rounded-rp-card border border-rp-brand-border/80 bg-rp-brand-tint/40 p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-rp-brand-strong">
                <Layers className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{tr('Điểm nghẽn cốt lõi (Phân tích chéo)')}: {diag.crossSkill.title}</span>
              </div>
              <p className="mt-1 text-xs leading-5 text-rp-text">{diag.crossSkill.diagnosis}</p>
              <p className="mt-1 text-xs font-medium leading-5 text-rp-text-2">
                <strong className="text-rp-text">{tr('Hướng xử lý')}:</strong> {diag.crossSkill.actionPlan}
              </p>
            </div>

            <StudySuggestionList skillDiagnostics={diag.skillDiagnostics} />
          </Card>
        </section>

        {levelGroups.length > 0 && (
          <Card id="assessment-breakdown" className="space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-base font-bold text-rp-text">{tr('Chi tiết kỹ năng')}</h3>
              <p className="text-xs text-rp-text-muted">
                {tr('Tỷ lệ đúng và số câu đã chấm theo từng kỹ năng JLPT.')}
              </p>
            </div>

            <div className={cx('grid gap-6', levelGroups.length > 1 ? 'md:grid-cols-2 md:gap-8' : 'grid-cols-1')}>
              {levelGroups.map((group) => (
                <div key={group.key} className="min-w-0">
                  <div className="flex items-center justify-between gap-2 border-b border-rp-line pb-2.5">
                    <div className="flex items-center gap-2">
                      {group.levelName && (
                        <Badge tone="brand" size="sm" icon={false}>
                          {group.levelName}
                        </Badge>
                      )}
                      <span className="text-sm font-bold text-rp-text">
                        {group.levelName ? trf('Kỹ năng {0}', { 0: group.levelName }) : tr('Các kỹ năng')}
                      </span>
                    </div>
                    {group.hasData ? (
                      <span className="text-xs font-semibold tabular-nums text-rp-text-2">
                        {trf('{0}/{1} đúng · {2}%', {
                          0: group.evaluatedCorrect,
                          1: group.evaluatedTotal,
                          2: group.scorePercent,
                        })}
                      </span>
                    ) : (
                      <Badge tone="neutral" size="sm" icon={false}>
                        {tr('Chưa đánh giá')}
                      </Badge>
                    )}
                  </div>

                  <ul className="divide-y divide-rp-line/70">
                    {group.items.map((item) => (
                      <li key={item.id} className="space-y-2 py-3">
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-sm font-semibold text-rp-text">{tr(item.title)}</span>
                          {item.hasData ? (
                            <div className="flex shrink-0 items-baseline gap-2.5 tabular-nums">
                              <span className="text-xs text-rp-text-muted">
                                {trf('{0}/{1} đúng', { 0: item.correctCount, 1: item.totalCount })}
                              </span>
                              <span className="min-w-[2.75rem] text-right text-sm font-bold text-rp-brand-strong">
                                {item.scorePercent}%
                              </span>
                            </div>
                          ) : (
                            <Badge tone="neutral" size="sm" icon={false}>
                              {tr('Chưa đánh giá')}
                            </Badge>
                          )}
                        </div>

                        {item.hasData ? (
                          <ProgressBar
                            value={item.scorePercent ?? 0}
                            max={100}
                            tone={(item.scorePercent ?? 0) >= 80 ? 'success' : 'brand'}
                            label={`${group.levelName || ''} ${tr(item.title)}`.trim()}
                          />
                        ) : (
                          <p className="text-xs text-rp-text-muted">
                            {item.unverifiedAudio
                              ? tr('Thiếu tệp âm thanh để chấm phần Nghe.')
                              : tr('Chưa đủ dữ liệu kiểm tra hợp lệ.')}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </Card>
        )}

        {footerActions && (
          <Card className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-semibold uppercase tracking-wide text-rp-text-muted">
              {tr('Hành động tiếp theo')}
            </span>
            <div className="flex flex-wrap items-center gap-3">{footerActions}</div>
          </Card>
        )}
      </div>
    </div>
  );
}
