import { useState } from 'react';
import { Badge, Banner, Card, EmptyState, SegmentedControl } from '@/components/ui';
import ExamSkillRadar from '@/features/mock-test/components/ExamSkillRadar.jsx';
import { DeltaValue, SkillComparisonList } from '@/features/competency/components/CompetencyParts.jsx';
import { formatSkillLabel } from '@/features/cohorts/utils/skillLabels.js';
import { currentIntlTag, useLocale } from '@/locales/locale.js';
import { formatJlptLevel } from '@/utils/jlptLevel.js';
import { comparePlacementDiagnostics, diagnosePlacement } from '@/utils/diagnostics/placementDiagnosticEngine.js';
import { compareAttempts, formatPct } from '../placementResultModel.js';
import { ResultCardHeader, ResultStatLine, StudySuggestionList } from './PlacementResultView.jsx';

/**
 * "So sánh năng lực" (Lần 1 vs Lần 2, same scope) as one report card: overlay radar left (green = Lần 1, Sakura = Lần 2),
 * per-skill bars right (Mentor progress component, change in percentage points), then conclusion and study suggestions.
 * Only levels and skills graded in BOTH attempts are compared; anything else is a gap, never "+x from 0%".
 */
export default function PlacementComparisonView({ first, second, headerAside = null, embedded = false }) {
  const { tr, trf } = useLocale();
  const tag = currentIntlTag();
  const cmp = compareAttempts(first, second);
  const isNonJlptComparison = cmp.levels.some((l) => !/^N[1-5]$/i.test(String(l || '').trim()));
  const cmpDiag = comparePlacementDiagnostics(first, second, { tr, trf });
  const latestDiag = diagnosePlacement(second, { tr, trf });
  const [level, setLevel] = useState(cmp.levels[cmp.levels.length - 1] || null);
  const active = level && cmp.perLevel[level] ? level : cmp.levels[cmp.levels.length - 1];
  const view = active ? cmp.perLevel[active] : null;
  const header = !embedded ? (
    <ResultCardHeader
      title={tr('So sánh năng lực')}
      chip={cmp.levels.length ? <Badge tone="brand" icon={false} size="sm">{cmp.levels.map(formatJlptLevel).join(' + ')}</Badge> : null}
      aside={headerAside}
    />
  ) : null;

  if (!cmp.comparable || (!isNonJlptComparison && cmpDiag.code === 'C06')) {
    const emptyContent = (
      <>
        {header}
        {cmpDiag.scopeNotice && <Banner tone="warning">{cmpDiag.scopeNotice}</Banner>}
        <EmptyState
          variant="compact"
          illustration="chart"
          title={cmpDiag.headline || tr('Chưa đủ dữ liệu so sánh')}
          description={cmpDiag.recommendation || tr('Hai lượt chưa có cấp độ và kỹ năng được chấm chung.')}
        />
      </>
    );
    return embedded ? emptyContent : <Card className="space-y-4 p-5 sm:p-6">{emptyContent}</Card>;
  }

  const improvedLabel = cmp.mostImproved ? formatSkillLabel(cmp.mostImproved.skillCode, tr) : null;

  const body = (
    <>
      <div className="flex flex-col gap-2.5">
        {header}
        <ResultStatLine
          items={[
            <span key="a">{tr('Lần 1')} <strong className="tabular-nums text-rp-text">{formatPct(cmp.first.percent, tag)}</strong> ({cmp.first.correct}/{cmp.first.count})</span>,
            <span key="b">{tr('Lần 2')} <strong className="tabular-nums text-rp-brand-strong">{formatPct(cmp.second.percent, tag)}</strong> ({cmp.second.correct}/{cmp.second.count})</span>,
            <span key="d" className="inline-flex items-center gap-1.5">{tr('Thay đổi')} <DeltaValue delta={cmp.delta} from={cmp.first.percent} to={cmp.second.percent} unit="đpt" className="text-xs" /></span>,
            improvedLabel ? <span key="m">{trf('Cải thiện nhiều nhất: {0}', { 0: improvedLabel })}</span> : null,
          ]}
        />
      </div>
      {(!isNonJlptComparison && cmpDiag.scopeNotice) || cmp.onlyFirstLevels.length > 0 || cmp.onlySecondLevels.length > 0 ? (
        <Banner tone="warning">
          <span className="text-xs leading-5">
            {(!isNonJlptComparison && cmpDiag.scopeNotice) || tr('Hai lượt có phạm vi cấp độ khác nhau; chỉ so sánh các cấp độ có ở cả hai lượt.')}
          </span>
        </Banner>
      ) : null}

      <div className="grid items-stretch gap-4 border-t border-rp-line/70 pt-3.5 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1fr)]">
        <div className="relative min-w-0">
          <div className="flex h-[360px] flex-col gap-2.5 lg:absolute lg:inset-0 lg:h-auto">
          {cmp.levels.length > 1 && (
            <SegmentedControl
              size="sm"
              value={active}
              onChange={setLevel}
              label={tr('Cấp độ so sánh')}
              options={cmp.levels.map((l) => ({ value: l, label: formatJlptLevel(l) }))}
            />
          )}
          <div key={active} className="rp-tab-enter min-h-0 flex-1">
            <ExamSkillRadar
              compare
              chartOnly
              animate
              chartConfig={second?.chartConfig || first?.chartConfig || null}
              series={view.series.map((s) => ({ ...s, label: tr(s.label) }))}
            />
          </div>
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-3">
          <section className="rounded-xl border border-rp-line/80 px-3.5 py-2.5">
            <h3 className="m-0 mb-1.5 text-sm font-bold text-rp-text">{trf('Theo từng kỹ năng · {0}', { 0: formatJlptLevel(active) })}</h3>
            {view.rows.length === 0
              ? <p className="m-0 text-xs text-rp-text-2">{tr('Chưa đủ dữ liệu so sánh')}</p>
              : <SkillComparisonList rows={view.rows} gaps={view.gaps} baselineLabel="Lần 1" currentLabel="Lần 2" deltaUnit="đpt" />}
          </section>
          {!isNonJlptComparison && (
            <section
              aria-label={tr('Phân tích tiến bộ giữa hai lần')}
              className="space-y-2 rounded-xl border border-rp-line bg-rp-bg-2/40 p-3.5"
            >
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={cmpDiag.tone} size="sm" icon={false}>{cmpDiag.badgeLabel}</Badge>
                <span className="text-sm font-bold text-rp-text">{cmpDiag.headline}</span>
              </div>
              <p className="m-0 text-xs leading-5 text-rp-text">{cmpDiag.detail}</p>
              <p className="m-0 text-xs leading-5 text-rp-text-2">
                <strong className="text-rp-text">{tr('Định hướng tiếp theo')}:</strong> {cmpDiag.recommendation}
              </p>
            </section>
          )}
        </div>
      </div>
      {!isNonJlptComparison && <StudySuggestionList skillDiagnostics={latestDiag.skillDiagnostics} />}
    </>
  );

  return embedded ? <div className="flex flex-col gap-4">{body}</div> : <Card className="flex flex-col gap-4 p-4 sm:p-5">{body}</Card>;
}
