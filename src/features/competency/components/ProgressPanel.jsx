import { useMemo } from 'react';
import { Award, Compass, Flag, Sprout, Target, TrendingUp } from 'lucide-react';
import { Banner } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import CompetencyRadarChart from '@/features/cohorts/components/CompetencyRadarChart.jsx';
import { formatPercent, formatSkillLabel, sortSkillsCanonical } from '@/features/cohorts/utils/skillLabels.js';
import { formatDate } from '@/utils/dateTimeFormat.js';
import { formatJlptLevel } from '@/utils/jlptLevel.js';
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

  if (!comparison?.isComparable) {
    const classNotCompleted = comparison?.reasonCode === 'CLASS_NOT_COMPLETED'
      || finalAssessment?.availability === 'NotOpen';
    if (classNotCompleted) {
      return <Banner tone="info">{tr(comparisonGapMessage(comparison, finalAssessment, { role }))}</Banner>;
    }

    const finalAssessmentPending = comparison?.reasonCode === 'FINAL_NOT_COMPLETED'
      || (finalAssessment?.availability && finalAssessment.availability !== 'Completed');
    if (finalAssessmentPending) {
      if (role === 'learner' && finalAction) return finalAction;
      return <Banner tone="info">{tr('Chưa đánh giá cuối khóa.')}</Banner>;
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

      {conclusion && (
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

