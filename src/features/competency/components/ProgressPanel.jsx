import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Award, Compass, Flag, Hourglass, Layers, Sparkles, Sprout, Target, TrendingUp } from 'lucide-react';
import { Badge, Banner, Button, Card } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import CompetencyRadarChart from '@/features/cohorts/components/CompetencyRadarChart.jsx';
import { formatPercent, formatSkillLabel, sortSkillsCanonical } from '@/features/cohorts/utils/skillLabels.js';
import { formatDate } from '@/utils/dateTimeFormat.js';
import { formatJlptLevel } from '@/utils/jlptLevel.js';
import { diagnoseCourseFinalAssessment, diagnosePreFinalReadiness } from '@/utils/diagnostics/courseFinalDiagnosticEngine.js';
import {
  DELTA_TEXT_CLASS,
  PHASE_COLORS,
  buildProgressConclusion,
  comparisonGapMessage,
  deltaDirection,
  hasNumericCompetencyValue,
} from '../competencyModel.js';
import { DeltaValue, MetricTile, SectionCard, SkillComparisonList } from './CompetencyParts.jsx';

function PostCourseSupport({ support }) {
  const { tr, trf } = useLocale();
  if (!support || support.assignedHomeworkCount <= 0) return null;
  const percent = support.submittedHomeworkPercent;
  const op = support.homeworkThresholdComparison === '>' ? tr('trên') : tr('từ');
  return (
    <SectionCard
      title="Hỗ trợ sau khóa học"
      hint="Căn cứ: tỷ lệ bài tập đã nộp so với ngưỡng của lớp và kết quả đánh giá cuối khóa (ngưỡng 60%)."
    >
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px] text-rp-text-2">
        <span>
          {tr('Bài tập đã nộp')}: <strong className="tabular-nums text-rp-text">{support.submittedHomeworkCount}/{support.assignedHomeworkCount}</strong>
          {percent != null && <span className="ml-1 tabular-nums">({formatPercent(percent)})</span>}
        </span>
        <span>
          {trf('Ngưỡng của lớp: {0} {1}%', { 0: op, 1: support.homeworkThresholdPercent })}
          {' · '}
          <strong className={support.meetsHomeworkThreshold ? 'text-rp-success' : 'text-rp-text'}>
            {support.meetsHomeworkThreshold ? tr('Đạt') : tr('Chưa đạt')}
          </strong>
        </span>
        {support.notSubmittedHomeworkCount > 0 && (
          <span>{trf('Chưa nộp: {0} bài', { 0: support.notSubmittedHomeworkCount })}</span>
        )}
      </div>
      {support.needsReinforcementPlan && (
        <Banner tone="warning" className="mt-3" title={tr('Có căn cứ xây dựng kế hoạch củng cố')}>
          {tr('Học viên đạt ngưỡng hoàn thành bài tập nhưng kết quả đánh giá cuối khóa chưa đạt 60%.')}
        </Banner>
      )}
    </SectionCard>
  );
}

const MENTOR_FINAL_STATE = Object.freeze({
  InProgress: { tone: 'info', label: 'Học viên đang làm bài' },
  PendingSubmission: { tone: 'warning', label: 'Hết giờ, chờ học viên nộp bài' },
});

/**
 * Mentor view while the class is completed but the learner has not finished the end-of-course test.
 * There is no Backend endpoint to send a reminder yet, so this only states the waiting status (no fake action).
 */
function MentorFinalPendingCard({ profile, finalAssessment }) {
  const { tr, trf } = useLocale();
  const learnerName = profile?.learnerName || tr('Học viên');
  const state = MENTOR_FINAL_STATE[finalAssessment?.availability];
  const attempts = finalAssessment?.attemptLimit
    ? trf('Đã dùng {0}/{1} lượt làm bài', { 0: finalAssessment.attemptsUsed ?? 0, 1: finalAssessment.attemptLimit })
    : null;
  return (
    <Card className="flex flex-wrap items-start gap-4 p-4 sm:p-5">
      <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-rp-warning/30 bg-rp-warning-bg text-rp-warning">
        <Hourglass className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="m-0 text-[15px] font-bold text-rp-text">{tr('Lớp học đã hoàn thành')}</h3>
          <Badge tone={state?.tone || 'warning'} size="sm" icon={false}>{tr(state?.label || 'Chưa làm bài cuối khóa')}</Badge>
        </div>
        <p className="m-0 text-[13.5px] leading-6 text-rp-text-2">
          {trf('Học viên {0} chưa làm bài kiểm tra năng lực cuối khóa.', { 0: learnerName })}
        </p>
        <p className="m-0 text-[12.5px] text-rp-text-muted">
          {[tr('Kết quả so sánh đầu vào – cuối khóa sẽ hiển thị ngay khi học viên nộp bài.'), attempts].filter(Boolean).join(' · ')}
        </p>
      </div>
    </Card>
  );
}

function assessmentDetails(correctCount, totalCount, assessedAtUtc, trf) {
  const counts = hasNumericCompetencyValue(correctCount)
    && hasNumericCompetencyValue(totalCount)
    && Number(totalCount) > 0
    ? trf('{0}/{1} câu đúng', { 0: correctCount, 1: totalCount })
    : null;
  const date = formatDate(assessedAtUtc, '—');
  return [counts, date !== '—' ? date : null].filter(Boolean).join(' · ') || undefined;
}

/**
 * Tab 3 — before/after comparison. Green = baseline, Sakura = end of course; trend colours are separate
 * (green up, red down, grey unchanged). Shared by Mentor and Learner; the Learner passes `finalAction`.
 */
export default function ProgressPanel({ profile, role, finalAction, resultAction }) {
  const { tr, trf } = useLocale();
  const comparison = profile?.comparison || null;
  const baseline = profile?.baselinePlacement || null;
  const finalAssessment = profile?.finalAssessment || null;
  const levelCode = formatJlptLevel(profile?.cohortContext?.targetLevelCode || baseline?.targetLevelCode || '');

  const rows = useMemo(
    () => sortSkillsCanonical(comparison?.skillComparisons || [], (r) => r.skillCode),
    [comparison?.skillComparisons],
  );
  const radar = useMemo(() => {
    const base = {};
    const fin = {};
    const baseDate = formatDate(comparison?.baselineAssessedAtUtc, '—');
    const finDate = formatDate(comparison?.currentAssessedAtUtc, '—');
    for (const r of rows) {
      base[r.skillCode] = { scorePercent: r.baselineScorePercent, correctCount: r.baselineCorrectCount, totalCount: r.baselineTotalCount, dateLabel: baseDate };
      fin[r.skillCode] = { scorePercent: r.currentScorePercent, correctCount: r.currentCorrectCount, totalCount: r.currentTotalCount, dateLabel: finDate };
    }
    return {
      axes: rows.map((r) => ({ code: r.skillCode, label: r.skillCode })),
      series: [
        { key: 'baseline', label: 'Đầu vào', color: PHASE_COLORS.baseline, values: base },
        { key: 'final', label: 'Cuối khóa', color: PHASE_COLORS.course, values: fin },
      ],
    };
  }, [rows, comparison?.baselineAssessedAtUtc, comparison?.currentAssessedAtUtc]);

  const conclusion = useMemo(
    () => buildProgressConclusion(comparison, { role, levelCode, tr, trf }),
    [comparison, role, levelCode, tr, trf],
  );
  const learnerFinalDiag = useMemo(
    () => (role === 'learner' ? diagnoseCourseFinalAssessment(profile, { tr, trf }) : null),
    [role, profile, tr, trf],
  );
  const preFinalReadiness = useMemo(
    () => (role === 'learner' ? diagnosePreFinalReadiness(profile, { tr, trf }) : null),
    [role, profile, tr, trf],
  );
  const standaloneFinalRadar = useMemo(() => {
    if (!finalAssessment || finalAssessment.availability !== 'Completed' || !Array.isArray(finalAssessment.skills)) {
      return null;
    }
    const valid = finalAssessment.skills.filter((s) => Number(s?.totalCount ?? 0) > 0 && hasNumericCompetencyValue(s?.scorePercent));
    if (valid.length === 0) return null;
    const fin = {};
    const finDate = formatDate(finalAssessment.completedAtUtc, '—');
    for (const s of valid) {
      const code = String(s.skillCode || '').toLowerCase();
      fin[code] = {
        scorePercent: Number(s.scorePercent),
        correctCount: s.correctCount,
        totalCount: s.totalCount,
        dateLabel: finDate,
      };
    }
    return {
      axes: valid.map((s) => ({ code: String(s.skillCode || '').toLowerCase(), label: String(s.skillCode || '').toLowerCase() })),
      series: [{ key: 'final', label: 'Cuối khóa', color: PHASE_COLORS.course, values: fin }],
    };
  }, [finalAssessment]);

  function renderLearnerFinalDiagnostics(diag) {
    if (!diag) return null;
    const n = diag.skillDiagnostics.length;
    const odd = n % 2 === 1;
    return (
      <>
        <SectionCard
          title="Chẩn đoán năng lực tổng kết khóa học"
          hint="Kết hợp kết quả cuối khóa, đối chiếu đầu vào, tương quan giữa 4 kỹ năng và quá trình học trên lớp."
        >
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={diag.outcome.tone} size="sm" icon={Sparkles}>
                  {diag.outcome.badgeLabel}
                </Badge>
                <span className="text-xs font-semibold text-rp-text-muted">
                  {trf('Cấp độ {0}', { 0: formatJlptLevel(diag.levelCode) })}
                </span>
              </div>
              {diag.outcome.recommendNextLevel && (
                <Button as={Link} to="/onboarding/" variant="secondary" size="sm" iconRight={ArrowRight}>
                  {trf('Nâng mục tiêu lên {0}', { 0: diag.outcome.recommendNextLevel })}
                </Button>
              )}
            </div>

            <div className="space-y-1">
              <p className="text-base font-bold text-rp-text">{diag.outcome.headline}</p>
              <p className="text-xs leading-5 text-rp-text-2">{diag.outcome.summary}</p>
            </div>

            <div className="grid gap-3 lg:grid-cols-2">
              <div className="rounded-rp-card border border-rp-brand-border/80 bg-rp-brand-tint/40 p-3.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-rp-brand-strong">
                  <Layers className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{tr('Tương quan 4 kỹ năng cuối khóa')}: {diag.crossSkill.title}</span>
                </div>
                <p className="mt-1.5 text-xs leading-5 text-rp-text">{diag.crossSkill.diagnosis}</p>
                <p className="mt-1.5 text-xs font-medium leading-5 text-rp-text-2">
                  <strong className="text-rp-text">{tr('Định hướng ưu tiên')}:</strong> {diag.crossSkill.actionPlan}
                </p>
              </div>

              {diag.processCorrelation && (
                <div className="rounded-rp-card border border-rp-line bg-rp-bg-2/60 p-3.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-rp-text">
                    <TrendingUp className="h-4 w-4 shrink-0 text-rp-brand-strong" aria-hidden="true" />
                    <span>{diag.processCorrelation.title}</span>
                  </div>
                  {diag.processCorrelation.metricsSummary && (
                    <p className="mt-1 text-xs font-semibold tabular-nums text-rp-brand-strong">
                      {diag.processCorrelation.metricsSummary}
                    </p>
                  )}
                  <p className="mt-1.5 text-xs leading-5 text-rp-text-2">{diag.processCorrelation.explanation}</p>
                  <p className="mt-1 text-xs font-medium leading-5 text-rp-text">{diag.processCorrelation.advice}</p>
                </div>
              )}
            </div>
          </div>
        </SectionCard>

        {n > 0 && (
          <SectionCard
            title="Định hướng ôn tập sau khóa học"
            hint="Gợi ý cụ thể theo từng kỹ năng dựa trên điểm thực tế ở bài đánh giá cuối khóa."
          >
            <ul className="grid gap-3 lg:grid-cols-2">
              {diag.skillDiagnostics.map((item, idx) => {
                const spansFull = odd && idx === n - 1;
                return (
                  <li
                    key={item.skillKey}
                    className={`flex flex-col justify-between gap-3 rounded-rp-card border border-rp-line bg-rp-surface p-3.5 shadow-rp-xs sm:p-4${spansFull ? ' lg:col-span-2' : ''}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="text-sm font-bold text-rp-text">{item.skillLabel}</span>
                        <Badge tone={item.tone} size="sm" icon={false}>{item.statusLabel}</Badge>
                      </div>
                      <span className="whitespace-nowrap rounded-md border border-rp-line bg-rp-bg-2 px-2 py-0.5 text-xs font-semibold tabular-nums text-rp-text-2">
                        {item.scoreSummary}
                      </span>
                    </div>

                    <div className="space-y-2">
                      <p className="text-xs leading-5 text-rp-text">{item.diagnosis}</p>
                      <div className="rounded-lg border border-rp-line/70 bg-rp-bg-2/50 px-3 py-2">
                        <p className="text-xs font-bold text-rp-text">{tr('Trọng tâm ưu tiên')}</p>
                        <ul className="mt-1 list-disc space-y-1 pl-4 text-xs leading-5 text-rp-text-2">
                          {(item.focusBullets || []).map((b, bi) => (
                            <li key={bi}>{b}</li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end pt-0.5">
                      <Button as={Link} to={item.action.to} variant="ghost" size="sm" iconRight={ArrowRight}>
                        {item.action.label}
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </SectionCard>
        )}
      </>
    );
  }

  function renderPreFinalReadinessCard() {
    if (role !== 'learner' || !preFinalReadiness) return null;
    return (
      <SectionCard
        title="Chẩn đoán chuẩn bị cho Đánh giá cuối khóa"
        hint="Tổng hợp nhịp học thực tế từ kết quả đầu vào và quá trình học trên lớp."
      >
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={preFinalReadiness.tone} size="sm" icon={Sparkles}>
              {preFinalReadiness.badgeLabel}
            </Badge>
          </div>
          <p className="text-sm font-bold text-rp-text">{preFinalReadiness.headline}</p>
          <p className="text-xs leading-5 text-rp-text-2">{preFinalReadiness.summary}</p>
          {preFinalReadiness.bottleneckNote && (
            <div className="rounded-lg border border-rp-warning-line bg-rp-warning-bg/45 px-3 py-2 text-xs font-medium text-rp-text">
              {preFinalReadiness.bottleneckNote}
            </div>
          )}
          {preFinalReadiness.actionBullets?.length > 0 && (
            <ul className="list-disc space-y-1 pl-4 text-xs leading-5 text-rp-text-2">
              {preFinalReadiness.actionBullets.map((b, i) => (
                <li key={i}>{b}</li>
              ))}
            </ul>
          )}
        </div>
      </SectionCard>
    );
  }

  if (!comparison?.isComparable) {
    const classNotCompleted = comparison?.reasonCode === 'CLASS_NOT_COMPLETED'
      || finalAssessment?.availability === 'NotOpen';
    if (classNotCompleted) {
      if (role !== 'learner') {
        return <Banner tone="info">{tr(comparisonGapMessage(comparison, finalAssessment, { role }))}</Banner>;
      }
      return (
        <div className="space-y-4">
          <Banner tone="info">{tr(comparisonGapMessage(comparison, finalAssessment, { role }))}</Banner>
          {renderPreFinalReadinessCard()}
        </div>
      );
    }

    const finalAssessmentPending = comparison?.reasonCode === 'FINAL_NOT_COMPLETED'
      || (finalAssessment?.availability && finalAssessment.availability !== 'Completed');
    if (finalAssessmentPending) {
      if (role === 'learner') {
        return (
          <div className="space-y-4">
            {finalAction || <Banner tone="info">{tr('Chưa đánh giá cuối khóa.')}</Banner>}
            {renderPreFinalReadinessCard()}
          </div>
        );
      }
      if (role !== 'learner' && finalAssessment?.availability === 'NotEligible') {
        return <Banner tone="warning">{tr('Ghi danh của học viên không còn hiệu lực để làm bài kiểm tra năng lực cuối khóa.')}</Banner>;
      }
      if (role !== 'learner') return <MentorFinalPendingCard profile={profile} finalAssessment={finalAssessment} />;
      return <Banner tone="info">{tr('Chưa đánh giá cuối khóa.')}</Banner>;
    }

    if (role === 'learner' && learnerFinalDiag) {
      return (
        <div className="space-y-4">
          <Banner tone="info">{tr(comparisonGapMessage(comparison, finalAssessment, { role }))}</Banner>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            <MetricTile
              label="Đánh giá cuối khóa"
              icon={Flag}
              iconClassName="text-rp-brand"
              value={hasNumericCompetencyValue(finalAssessment.overallScorePercent) ? formatPercent(finalAssessment.overallScorePercent) : '—'}
              valueClassName="text-rp-brand-strong"
              progress={hasNumericCompetencyValue(finalAssessment.overallScorePercent) ? { value: Number(finalAssessment.overallScorePercent), tone: 'brand' } : null}
              subtext={assessmentDetails(finalAssessment.correctCount, finalAssessment.totalQuestions, finalAssessment.completedAtUtc, trf)}
            />
            <MetricTile
              label="Cấp độ đánh giá"
              icon={Target}
              value={formatJlptLevel(learnerFinalDiag.levelCode) || '—'}
            />
            <MetricTile
              label="Ngưỡng hoàn thành"
              icon={Award}
              value={trf('{0}%', { 0: Math.round(Number(finalAssessment.passThresholdPercent ?? 60)) })}
              subtext={finalAssessment.passed === true ? tr('Đã đạt ngưỡng') : finalAssessment.passed === false ? tr('Chưa đạt ngưỡng') : undefined}
            />
          </div>
          {standaloneFinalRadar && (
            <SectionCard title="Biểu đồ kết quả cuối khóa">
              <CompetencyRadarChart
                axes={standaloneFinalRadar.axes}
                series={standaloneFinalRadar.series}
                interactiveLegend={false}
                ariaLabel="Biểu đồ năng lực cuối khóa"
                className="min-h-[340px]"
              />
            </SectionCard>
          )}
          {renderLearnerFinalDiagnostics(learnerFinalDiag)}
        </div>
      );
    }

    return <Banner tone="info">{tr(comparisonGapMessage(comparison, finalAssessment, { role }))}</Banner>;
  }

  const overallDir = deltaDirection(comparison.overallDeltaPercent);
  const top = comparison.mostImprovedSkill;
  const baselineOverall = hasNumericCompetencyValue(comparison.baselineOverallPercent)
    ? Number(comparison.baselineOverallPercent)
    : null;
  const currentOverall = hasNumericCompetencyValue(comparison.currentOverallPercent)
    ? Number(comparison.currentOverallPercent)
    : null;
  const baselineDetails = assessmentDetails(
    comparison.baselineCorrectCount,
    comparison.baselineTotalCount,
    comparison.baselineAssessedAtUtc,
    trf,
  );
  const currentDetails = assessmentDetails(
    comparison.currentCorrectCount,
    comparison.currentTotalCount,
    comparison.currentAssessedAtUtc,
    trf,
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricTile
          label="Đánh giá đầu vào"
          icon={Sprout}
          iconClassName="text-rp-success"
          value={baselineOverall != null ? formatPercent(baselineOverall) : '—'}
          valueClassName={baselineOverall != null ? 'text-rp-success' : 'text-rp-text-muted'}
          progress={baselineOverall != null ? { value: baselineOverall, tone: 'success' } : null}
          subtext={baselineDetails}
        />
        <MetricTile
          label="Đánh giá cuối khóa"
          icon={Flag}
          iconClassName="text-rp-brand"
          value={currentOverall != null ? formatPercent(currentOverall) : '—'}
          valueClassName={currentOverall != null ? 'text-rp-brand-strong' : 'text-rp-text-muted'}
          progress={currentOverall != null ? { value: currentOverall, tone: 'brand' } : null}
          subtext={currentDetails}
        />
        <MetricTile
          label="Mức thay đổi tổng thể"
          value={<DeltaValue delta={comparison.overallDeltaPercent} from={baselineOverall} to={currentOverall} className="text-[20px]" />}
          valueClassName={DELTA_TEXT_CLASS[overallDir]}
          subtext={trf('Phạm vi so sánh: {0}', { 0: comparison.comparedLevelScope || levelCode })}
        />
        <MetricTile
          label="Cải thiện nhiều nhất"
          icon={Award}
          value={top ? formatSkillLabel(top, tr) : '—'}
          valueClassName={top ? 'text-[19px]' : 'text-rp-text-muted'}
          subtext={top && comparison.mostImprovedDeltaPercent != null
            ? <DeltaValue delta={comparison.mostImprovedDeltaPercent} className="text-[12px]" />
            : undefined}
        />
      </div>

      <SectionCard
        title="So sánh từng kỹ năng"
        hint="Mức thay đổi được tính từ chênh lệch tỷ lệ đúng giữa hai lần đánh giá trên cùng phạm vi cấp độ."
        actions={resultAction}
      >
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-6">
            <CompetencyRadarChart
              axes={radar.axes}
              series={radar.series}
              interactiveLegend
              ariaLabel="Biểu đồ so sánh năng lực đầu vào và cuối khóa"
              className="h-full min-h-[360px]"
            />
          </div>
          <div className="min-w-0 lg:col-span-6">
            <SkillComparisonList
              rows={rows}
              gaps={comparison.unmatchedSkills || []}
            />
          </div>
        </div>
      </SectionCard>

      {role === 'learner' && learnerFinalDiag ? (
        renderLearnerFinalDiagnostics(learnerFinalDiag)
      ) : conclusion && (
        <SectionCard
          title="Đánh giá tổng kết và định hướng ôn thi"
          hint="Kết quả là tỷ lệ đúng trong bài đánh giá của RikiPath, không phải điểm thi JLPT chính thức."
        >
          <ul className="divide-y divide-rp-line/60">
            {[
              {
                key: 'result',
                icon: Flag,
                title: 'Kết quả sau khóa học',
                body: (
                  <>
                    {trf('Tỷ lệ đúng từ {0} lên {1}', { 0: formatPercent(baselineOverall), 1: formatPercent(currentOverall) })}
                    {' '}
                    <DeltaValue delta={comparison.overallDeltaPercent} from={baselineOverall} to={currentOverall} className="align-middle text-[13px]" />
                    {conclusion.lines[0] ? <span className="block">{conclusion.lines[0]}</span> : null}
                  </>
                ),
              },
              top && {
                key: 'improved',
                icon: TrendingUp,
                title: 'Kỹ năng cải thiện nổi bật',
                body: (
                  <>
                    {formatSkillLabel(top, tr)}{' '}
                    <DeltaValue delta={comparison.mostImprovedDeltaPercent} className="align-middle text-[13px]" />
                    {conclusion.lines.slice(1).length > 0 && <span className="block">{conclusion.lines.slice(1).join(' ')}</span>}
                  </>
                ),
              },
              {
                key: 'focus',
                icon: Target,
                title: role === 'learner' ? 'Kỹ năng bạn cần củng cố' : 'Kỹ năng cần củng cố',
                body: conclusion.focus.length > 0
                  ? conclusion.focus.map((c) => {
                    const row = rows.find((r) => r.skillCode === c);
                    return row ? `${formatSkillLabel(c, tr)} (${formatPercent(row.currentScorePercent)})` : formatSkillLabel(c, tr);
                  }).join(', ')
                  : tr('Không có kỹ năng dưới ngưỡng 60% ở bài cuối khóa.'),
              },
              conclusion.nextSteps.length > 0 && {
                key: 'next',
                icon: Compass,
                title: 'Định hướng ôn thi JLPT',
                body: conclusion.nextSteps.join(' '),
              },
            ].filter(Boolean).map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.key} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                  <span aria-hidden="true" className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-rp-brand-soft bg-rp-brand-tint text-rp-brand-strong">
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold text-rp-text">{tr(item.title)}</p>
                    <div className="text-[13.5px] leading-6 text-rp-text-2">{item.body}</div>
                  </div>
                </li>
              );
            })}
          </ul>
        </SectionCard>
      )}

      {role !== 'learner' && <PostCourseSupport support={profile?.postCourseSupport} />}
    </div>
  );
}

