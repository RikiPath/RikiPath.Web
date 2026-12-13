import { useMemo } from 'react';
import { CalendarCheck, CheckCircle2, Layers, Target, TrendingUp } from 'lucide-react';
import { Badge, Card, DataTable, ProgressBar } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import CompetencyRadarChart from '@/features/cohorts/components/CompetencyRadarChart.jsx';
import { diagnosePlacement } from '@/utils/diagnostics/placementDiagnosticEngine.js';
import {
  formatDataSourceLabel,
  formatPercent,
  formatSkillLabel,
  sortSkillsCanonical,
} from '@/features/cohorts/utils/skillLabels.js';
import { formatDate } from '@/utils/dateTimeFormat.js';
import { formatJlptLevel } from '@/utils/jlptLevel.js';
import {
  PHASE_COLORS,
  baselineSkillComment,
  buildBaselineRows,
  hasNumericCompetencyValue,
  radarFromRows,
  strengthsAndFocus,
} from '../competencyModel.js';
import { MetricTile, SectionCard } from './CompetencyParts.jsx';

function baselineResult(baseline, tr, trf) {
  if (baseline.assessedLevelStatus === 'Assessed' && baseline.assessedJlptLevel) {
    return { value: trf('Đạt {0}', { 0: formatJlptLevel(baseline.assessedJlptLevel) }), tone: 'text-rp-success' };
  }
  if (baseline.assessedLevelStatus === 'BelowTestedLevel') {
    return { value: tr('Dưới ngưỡng 60%'), tone: 'text-rp-text' };
  }
  return { value: tr('Chưa đánh giá'), tone: 'text-rp-text-muted' };
}

/** Tab 1 — pre-course baseline (green identity). Shared by Mentor and Learner. */
export default function BaselinePanel({ profile, role }) {
  const { tr, trf } = useLocale();
  const baseline = profile?.baselinePlacement || null;
  const rows = useMemo(() => buildBaselineRows(baseline), [baseline]);
  const { strengths, focus } = useMemo(() => strengthsAndFocus(rows), [rows]);
  const evaluatedCount = rows.filter((r) => r.assessed && r.band.id !== 'lowSample').length;
  const levelCode = formatJlptLevel(baseline?.targetLevelCode || profile?.cohortContext?.targetLevelCode || '');
  const baselineCrossSkill = useMemo(() => {
    if (role !== 'learner' || evaluatedCount < 2) return null;
    const skillsMap = {};
    for (const r of rows) {
      if (r.assessed && r.band.id !== 'lowSample') {
        skillsMap[r.code] = { targetPct: r.scorePercent, overallPct: r.scorePercent, evaluated: true };
      } else {
        skillsMap[r.code] = { evaluated: false };
      }
    }
    return diagnosePlacement({ targetLevel: levelCode || 'N5', skills: skillsMap }, { tr, trf }).crossSkill;
  }, [role, evaluatedCount, rows, levelCode, tr, trf]);
  const assessedDate = baseline ? formatDate(baseline.assessedAtUtc, '—') : '—';
  const radar = useMemo(
    () => radarFromRows(rows, {
      key: 'baseline',
      label: 'Đầu vào',
      color: PHASE_COLORS.baseline,
      dateLabel: assessedDate,
    }),
    [rows, assessedDate],
  );
  const practice = useMemo(
    () => sortSkillsCanonical(profile?.preCoursePracticeSkills || [], (x) => x.skillCode),
    [profile?.preCoursePracticeSkills],
  );

  const practiceColumns = useMemo(() => [
    {
      key: 'skillCode',
      header: tr('Kỹ năng'),
      align: 'left',
      render: (row) => <span className="font-semibold text-rp-text">{formatSkillLabel(row.skillLabel || row.skillCode, tr)}</span>,
    },
    {
      key: 'averageScorePercent',
      header: tr('Kết quả trung bình'),
      align: 'left',
      render: (row) => {
        const hasScore = row.averageScorePercent != null && row.averageScorePercent !== ''
          && Number.isFinite(Number(row.averageScorePercent));
        return hasScore ? (
          <div className="flex min-w-[150px] items-center gap-2.5">
            <ProgressBar value={Number(row.averageScorePercent)} tone="success" size="sm" label={tr('Kết quả trung bình')} className="flex-1" />
            <span className="w-12 whitespace-nowrap text-right font-semibold tabular-nums text-rp-text">{formatPercent(row.averageScorePercent)}</span>
          </div>
        ) : <span className="text-rp-text-muted">—</span>;
      },
    },
    {
      key: 'sampleCount',
      header: tr('Số lượt'),
      align: 'center',
      render: (row) => <span className="whitespace-nowrap tabular-nums text-rp-text-2">{row.sampleCount ?? '—'}</span>,
    },
    {
      key: 'dataSource',
      header: tr('Nguồn'),
      align: 'left',
      render: (row) => <span className="text-rp-text-2">{formatDataSourceLabel(row.dataSource, tr)}</span>,
    },
    {
      key: 'latestAtUtc',
      header: tr('Gần nhất'),
      align: 'right',
      render: (row) => <span className="whitespace-nowrap tabular-nums text-rp-text-muted">{formatDate(row.latestAtUtc, '—')}</span>,
    },
  ], [tr]);

  if (!baseline) {
    return (
      <Card className="p-4 text-sm text-rp-text-2">
        {tr('Chưa đánh giá')}
      </Card>
    );
  }

  const result = baselineResult(baseline, tr, trf);
  const overallScore = baseline.overallScorePercent != null && baseline.overallScorePercent !== ''
    && Number.isFinite(Number(baseline.overallScorePercent))
    ? Number(baseline.overallScorePercent)
    : null;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <MetricTile
          label="Mục tiêu JLPT"
          icon={Target}
          value={levelCode || '—'}
        />
        <MetricTile
          label="Kết quả đánh giá đầu vào"
          icon={CheckCircle2}
          value={result.value}
          valueClassName={result.tone}
        />
        <MetricTile
          label="Tỷ lệ trả lời đúng"
          icon={TrendingUp}
          iconClassName="text-rp-success"
          value={overallScore != null ? formatPercent(overallScore) : '—'}
          valueClassName={overallScore != null ? 'text-rp-success' : 'text-rp-text-muted'}
          progress={overallScore != null ? { value: overallScore, tone: 'success' } : null}
          subtext={hasNumericCompetencyValue(baseline.correctCount)
            && hasNumericCompetencyValue(baseline.totalQuestions)
            && baseline.totalQuestions > 0
            ? trf('{0}/{1} câu đúng', { 0: baseline.correctCount, 1: baseline.totalQuestions })
            : undefined}
        />
        <MetricTile label="Ngày đánh giá" icon={CalendarCheck} value={assessedDate} valueClassName="text-[18px]" />
      </div>

      <SectionCard
        title="Kết quả từng kỹ năng"
        hint="Tỷ lệ đúng trong bài đánh giá năng lực của RikiPath, không phải điểm thi JLPT chính thức. Kỹ năng chưa đánh giá không được tính thành 0%."
      >
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-6">
            <CompetencyRadarChart
              axes={radar.axes}
              series={radar.series}
              interactiveLegend={false}
              emptyTitle="Chưa đánh giá"
              ariaLabel="Biểu đồ năng lực đầu vào"
              className="h-full min-h-[360px]"
            />
          </div>

          <div className="min-w-0 space-y-3 lg:col-span-6">
            <div className="overflow-x-auto rounded-rp-card border border-rp-line">
              <table className="w-full min-w-[520px] border-collapse text-left text-[13px]">
                <thead className="bg-rp-bg-2/70 text-[12px] text-rp-text-2">
                  <tr className="border-b border-rp-line">
                    <th scope="col" className="px-3.5 py-2.5 font-semibold">{tr('Kỹ năng')}</th>
                    <th scope="col" className="px-3 py-2.5 font-semibold">{tr('Tỷ lệ đúng')}</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-semibold">{tr('Số câu')}</th>
                    <th scope="col" className="px-3 py-2.5 text-center font-semibold">{tr('Mức độ')}</th>
                    <th scope="col" className="px-3.5 py-2.5 font-semibold">{tr('Nhận xét')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rp-line/70">
                  {rows.map((row) => (
                    <tr key={row.code}>
                      <td className="whitespace-nowrap px-3.5 py-3 font-semibold text-rp-text">{formatSkillLabel(row.code, tr)}</td>
                      <td className="px-3 py-3">
                        {row.assessed ? (
                          <div className="flex min-w-[130px] items-center gap-2.5">
                            <ProgressBar value={row.scorePercent} tone="success" size="sm" label={formatSkillLabel(row.code, tr)} className="flex-1" />
                            <span className="w-12 whitespace-nowrap text-right font-bold tabular-nums text-rp-text">{formatPercent(row.scorePercent)}</span>
                          </div>
                        ) : (
                          <span className="text-rp-text-muted">—</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums text-rp-text-2">
                        {row.assessed && row.correctCount != null ? `${row.correctCount}/${row.totalCount}` : '—'}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-center">
                        <Badge tone={row.band.tone} size="sm" icon={false}>{tr(row.band.label)}</Badge>
                      </td>
                      <td className="min-w-[180px] px-3.5 py-3 text-xs leading-5 text-rp-text-2">
                        {row.assessed
                          ? baselineSkillComment(row, levelCode, tr, trf)
                          : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-rp-card border border-rp-line bg-rp-bg-2/40 px-3.5 py-3">
                <p className="text-[12px] font-semibold text-rp-success">{tr('Điểm mạnh')}</p>
                <p className="mt-1 text-[13px] leading-5 text-rp-text-2">
                  {strengths.length > 0
                    ? strengths.map((c) => formatSkillLabel(c, tr)).join(', ')
                    : evaluatedCount > 0 ? tr('Chưa ghi nhận điểm mạnh nổi bật.') : '—'}
                </p>
              </div>
              <div className="rounded-rp-card border border-rp-line bg-rp-bg-2/40 px-3.5 py-3">
                <p className="text-[12px] font-semibold text-rp-warning">
                  {role === 'learner' ? tr('Kỹ năng bạn cần củng cố') : tr('Kỹ năng cần củng cố')}
                </p>
                <p className="mt-1 text-[13px] leading-5 text-rp-text-2">
                  {focus.length > 0
                    ? focus.map((c) => formatSkillLabel(c, tr)).join(', ')
                    : evaluatedCount > 0 ? tr('Chưa có kỹ năng cần ưu tiên ôn tập.') : '—'}
                </p>
              </div>
            </div>

            {baselineCrossSkill && (
              <div className="rounded-rp-card border border-rp-brand-border/80 bg-rp-brand-tint/40 p-3.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-rp-brand-strong">
                  <Layers className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{tr('Điểm nghẽn gốc đầu vào (Phân tích chéo)')}: {baselineCrossSkill.title}</span>
                </div>
                <p className="mt-1 text-xs leading-5 text-rp-text">{baselineCrossSkill.diagnosis}</p>
                <p className="mt-1 text-xs font-medium leading-5 text-rp-text-2">
                  <strong className="text-rp-text">{tr('Định hướng')}:</strong> {baselineCrossSkill.actionPlan}
                </p>
              </div>
            )}
          </div>
        </div>
      </SectionCard>

      {practice.length > 0 && (
        <SectionCard
          title="Kết quả tự luyện trước khóa học"
          hint="Bài luyện tập và thi thử trước khi lớp bắt đầu. Chỉ để tham khảo, không thay thế kết quả đánh giá đầu vào."
        >
          <DataTable
            columns={practiceColumns}
            rows={practice}
            rowKey={(row) => `${row.skillCode}-${row.dataSource}`}
            density="compact"
            pageSize={6}
            itemLabel={tr('kỹ năng')}
            paginationVariant="neutral"
            minTableWidth="min-w-[520px]"
          />
        </SectionCard>
      )}
    </div>
  );
}
