import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookOpenCheck, CalendarCheck, ChevronDown, ClipboardCheck, ClipboardList, Target } from 'lucide-react';
import { Button, Card, Collapsible, DataTable, Modal, Tooltip, cx } from '@/components/ui';
import { AdminIconAction } from '@/features/admin/components/AdminPrimitives.jsx';
import { currentIntlTag, useLocale } from '@/locales/locale.js';
import { formatPercent, formatSkillLabel } from '@/features/cohorts/utils/skillLabels.js';
import { formatDate } from '@/utils/dateTimeFormat.js';
import {
  buildInClassInsights,
  formatScore10,
  hasNumericCompetencyValue,
  ratioPercent,
} from '../competencyModel.js';
import HomeworkScoreChart from './HomeworkScoreChart.jsx';
import SkillTrendChart from './SkillTrendChart.jsx';
import { DeltaValue, SectionCard, SummaryCard } from './CompetencyParts.jsx';
import HomeworkRecordModal from './HomeworkRecordModal.jsx';

const RECENT_HOMEWORK = 4;

const INSIGHT_ICONS = Object.freeze({
  attendance: CalendarCheck,
  homework: BookOpenCheck,
  quiz: ClipboardCheck,
  focus: Target,
});

function EmptyLine({ children }) {
  return <p className="flex min-h-[200px] items-center justify-center rounded-rp-card bg-rp-bg-2/40 text-[13px] text-rp-text-muted">{children}</p>;
}

/**
 * Tab 2 — learning process inside the class (Sakura identity), same for Mentor and Learner:
 * row 1 three summary cards, row 2 homework chart + skill development chart, row 3 their tables,
 * row 4 factual insights. Homework (0–10) and quizzes (0–100%) are never combined.
 */
export default function InClassPanel({ profile, role, quizLink }) {
  const { tr, trf } = useLocale();
  const navigate = useNavigate();
  const intlTag = currentIntlTag();
  const [showQuizHistory, setShowQuizHistory] = useState(false);
  const [recordId, setRecordId] = useState(null);
  const [showAllHomework, setShowAllHomework] = useState(false);
  const inClass = profile?.inClassCompetency || null;
  const quizzes = inClass?.quizzes || null;

  const timeline = useMemo(
    () => (inClass?.homeworkScoreTimeline || []).filter((p) => hasNumericCompetencyValue(p.score10)),
    [inClass?.homeworkScoreTimeline],
  );
  const graded = useMemo(
    () => (inClass?.assessments || [])
      .filter((a) => a.status === 'Graded')
      .sort((a, b) => (Date.parse(b.gradedAtUtc || 0) || 0) - (Date.parse(a.gradedAtUtc || 0) || 0)),
    [inClass?.assessments],
  );
  const quizResults = useMemo(() => quizzes?.results || [], [quizzes?.results]);
  const skillRows = useMemo(() => quizzes?.skillChanges || [], [quizzes?.skillChanges]);
  const insights = useMemo(
    () => buildInClassInsights(inClass, { role, tr, trf, intlTag, formatPercent }),
    [inClass, role, tr, trf, intlTag],
  );

  const homeworkColumns = useMemo(() => [
    {
      key: 'title',
      header: tr('Bài tập'),
      align: 'left',
      render: (row) => <span className="line-clamp-1 block max-w-[220px] font-semibold text-rp-text" title={row.title}>{row.title}</span>,
    },
    {
      key: 'gradedAtUtc',
      header: tr('Ngày chấm'),
      align: 'center',
      sortValue: (row) => Date.parse(row.gradedAtUtc || 0) || 0,
      render: (row) => <span className="whitespace-nowrap tabular-nums text-rp-text-2">{formatDate(row.gradedAtUtc, '—')}</span>,
    },
    {
      key: 'score10',
      header: tr('Điểm'),
      align: 'center',
      sortValue: (row) => row.score10 ?? -1,
      render: (row) => (
        <span className="whitespace-nowrap font-bold tabular-nums text-rp-brand-strong">
          {row.score10 != null ? formatScore10(row.score10, intlTag) : '—'}
        </span>
      ),
    },
    {
      key: 'mentorFeedback',
      header: tr('Nhận xét của Giáo viên'),
      align: 'left',
      sortable: false,
      render: (row) => (row.mentorFeedback ? (
        <Tooltip content={row.mentorFeedback} block>
          <span tabIndex={0} className="rp-focus line-clamp-2 block min-w-[200px] rounded text-[12.5px] leading-5 text-rp-text-2">{row.mentorFeedback}</span>
        </Tooltip>
      ) : <span className="text-rp-text-muted">—</span>),
    },
  ], [tr, intlTag]);

  const skillColumns = useMemo(() => [
    {
      key: 'skillCode',
      header: tr('Kỹ năng'),
      align: 'left',
      sortable: false,
      render: (row) => <span className="font-semibold text-rp-text">{formatSkillLabel(row.skillCode, tr)}</span>,
    },
    {
      key: 'firstScorePercent',
      header: tr('Lần đầu'),
      align: 'center',
      sortable: false,
      render: (row) => <span className="whitespace-nowrap tabular-nums text-rp-text-2">{row.deltaPercent != null ? formatPercent(row.firstScorePercent) : '—'}</span>,
    },
    {
      key: 'latestScorePercent',
      header: tr('Gần nhất'),
      align: 'center',
      sortable: false,
      render: (row) => <span className="whitespace-nowrap font-bold tabular-nums text-rp-text">{formatPercent(row.latestScorePercent)}</span>,
    },
    {
      key: 'deltaPercent',
      header: tr('Thay đổi'),
      align: 'right',
      sortable: false,
      render: (row) => <DeltaValue delta={row.deltaPercent} from={row.firstScorePercent} to={row.latestScorePercent} className="text-[12.5px]" />,
    },
  ], [tr]);

  if (!inClass?.hasClassStarted) {
    return <Card className="p-4 text-sm text-rp-text-muted">{tr('Chưa có dữ liệu trong khóa học.')}</Card>;
  }

  const marked = Number(inClass.attendanceMarkedCount) || 0;
  const present = Number(inClass.attendancePresentCount) || 0;
  const attendanceRate = marked > 0 && hasNumericCompetencyValue(inClass.attendanceRatePercent) ? Number(inClass.attendanceRatePercent) : null;
  const assigned = Number(inClass.homeworkStats?.assignedCount) || 0;
  const submitted = Number(inClass.homeworkStats?.submittedCount) || 0;
  const homeworkRate = assigned > 0 ? ratioPercent(submitted, assigned) : null;
  const quizAssigned = Number(quizzes?.assignedCount) || 0;
  const quizDone = Number(quizzes?.completedCount) || 0;
  const quizRate = quizAssigned > 0 ? ratioPercent(quizDone, quizAssigned) : null;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <SummaryCard
          label="Chuyên cần"
          icon={CalendarCheck}
          value={attendanceRate != null ? formatPercent(attendanceRate) : null}
          progress={attendanceRate != null ? { value: attendanceRate, tone: 'brand' } : null}
          detail={marked > 0 ? trf('Có mặt {0}/{1} buổi', { 0: present, 1: marked }) : ''}
          footerLabel="Vắng mặt"
          footerValue={marked > 0 ? trf('{0} buổi', { 0: marked - present }) : null}
        />
        <SummaryCard
          label="Bài tập về nhà"
          icon={ClipboardList}
          value={assigned > 0 ? `${submitted}/${assigned}` : null}
          unit="bài"
          progress={homeworkRate != null ? { value: homeworkRate, tone: 'brand' } : null}
          detail={homeworkRate != null ? trf('Hoàn thành {0}', { 0: formatPercent(homeworkRate) }) : ''}
          footerLabel="Điểm trung bình"
          footerValue={hasNumericCompetencyValue(inClass.averageHomeworkScore10) ? formatScore10(inClass.averageHomeworkScore10, intlTag) : null}
        />
        <SummaryCard
          label="Bài kiểm tra"
          icon={ClipboardCheck}
          value={quizAssigned > 0 ? `${quizDone}/${quizAssigned}` : null}
          unit="bài"
          progress={quizRate != null ? { value: quizRate, tone: 'brand' } : null}
          detail={quizRate != null ? trf('Hoàn thành {0}', { 0: formatPercent(quizRate) }) : ''}
          footerLabel="Điểm trung bình"
          footerValue={hasNumericCompetencyValue(quizzes?.averageScorePercent) ? formatPercent(quizzes.averageScorePercent) : null}
        />
      </div>

      <div className="grid items-stretch gap-4 lg:grid-cols-2">
        <SectionCard title="Kết quả bài tập" hint="Điểm đã công bố, thang 10." className="h-full">
          {timeline.length > 0 ? <HomeworkScoreChart points={timeline} /> : <EmptyLine>{tr('Chưa có bài tập được chấm.')}</EmptyLine>}
        </SectionCard>
        <SectionCard title="Phát triển kỹ năng" hint="Tỷ lệ trả lời đúng từng kỹ năng qua các bài kiểm tra trong khóa học." className="h-full">
          {quizResults.length > 0 ? <SkillTrendChart results={quizResults} /> : <EmptyLine>{tr('Chưa có bài kiểm tra hoàn thành.')}</EmptyLine>}
        </SectionCard>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <SectionCard title="Lịch sử bài tập">
          <DataTable
            columns={homeworkColumns}
            rows={graded.slice(0, RECENT_HOMEWORK)}
            rowKey={(row) => row.id}
            density="compact"
            pageSize={RECENT_HOMEWORK}
            itemLabel={tr('bài tập')}
            paginationVariant="neutral"
            minTableWidth="min-w-[540px]"
            empty={tr('Chưa có bài tập được chấm.')}
            rowActions={(row) => (row.id > 0 ? (
              <AdminIconAction kind="view" tooltip={tr('Xem chi tiết')} onClick={() => setRecordId(row.id)} />
            ) : null)}
          />
          {graded.length > RECENT_HOMEWORK && (
            <div className="mt-3 border-t border-rp-line/70 pt-2.5">
              <Button variant="ghost" size="sm" onClick={() => setShowAllHomework(true)}>
                {trf('Xem tất cả bài tập ({0})', { 0: graded.length })}
              </Button>
            </div>
          )}
        </SectionCard>

        <SectionCard
          title="Kết quả kiểm tra kỹ năng"
          hint={quizzes?.isComparable
            ? 'So sánh lần đầu và gần nhất trong nhóm bài kiểm tra được Giáo viên đánh dấu là tương đương.'
            : 'Mức thay đổi chỉ tính giữa các bài kiểm tra được Giáo viên đánh dấu là tương đương.'}
        >
          <DataTable
            columns={skillColumns}
            rows={skillRows}
            rowKey={(row) => row.skillCode}
            density="compact"
            pageSize={4}
            itemLabel={tr('kỹ năng')}
            paginationVariant="neutral"
            minTableWidth="min-w-[420px]"
            empty={tr('Chưa có bài kiểm tra hoàn thành.')}
          />
          {quizResults.length > 0 && (
            <div className="mt-3 border-t border-rp-line/70 pt-2.5">
              <button
                type="button"
                aria-expanded={showQuizHistory}
                onClick={() => setShowQuizHistory((v) => !v)}
                className="rp-focus inline-flex items-center gap-1.5 rounded text-[13px] font-semibold text-rp-brand-strong"
              >
                {trf('Lịch sử bài kiểm tra ({0})', { 0: quizResults.length })}
                <ChevronDown className={cx('rp-disclosure-chevron h-4 w-4', showQuizHistory && 'rotate-180')} aria-hidden="true" />
              </button>
              <Collapsible open={showQuizHistory}>
                <ul className="mt-2 divide-y divide-rp-line/60">
                  {[...quizResults].reverse().map((r) => (
                    <li key={r.assignmentId} className="flex items-center justify-between gap-3 py-2 text-[13px]">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-rp-text">{r.title}</p>
                        <p className="tabular-nums text-[12px] text-rp-text-muted">
                          {formatDate(r.completedAtUtc, '—')} · {trf('{0}/{1} câu đúng', { 0: r.correctCount, 1: r.totalCount })}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <strong className="tabular-nums text-rp-brand-strong">{formatPercent(r.scorePercent)}</strong>
                        {quizLink && (
                          <AdminIconAction kind="view" tooltip={tr('Xem kết quả')} onClick={() => navigate(quizLink(r))} />
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </Collapsible>
            </div>
          )}
        </SectionCard>
      </div>

      {insights.length > 0 && (
        <SectionCard title="Nhận xét quá trình học tập">
          <ul className="divide-y divide-rp-line/60">
            {insights.map((row) => {
              const Icon = INSIGHT_ICONS[row.key] || ClipboardCheck;
              return (
                <li key={row.key} className="flex items-start gap-3 py-2.5 first:pt-0 last:pb-0">
                  <span aria-hidden="true" className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-rp-brand-soft bg-rp-brand-tint text-rp-brand-strong">
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold text-rp-text">{tr(row.title)}</p>
                    <p className="text-[13.5px] leading-6 text-rp-text-2">{row.text}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </SectionCard>
      )}
      <HomeworkRecordModal
        open={Boolean(recordId)}
        onClose={() => setRecordId(null)}
        assignmentId={recordId}
        cohortId={profile?.cohortContext?.cohortId}
        learnerId={profile?.learnerId}
        role={role}
      />
      <Modal open={showAllHomework} onClose={() => setShowAllHomework(false)} size="xl" variant="list" title="Lịch sử bài tập" description={trf('{0} bài đã chấm', { 0: graded.length })}>
        <DataTable
          columns={homeworkColumns}
          rows={graded}
          rowKey={(row) => row.id}
          density="compact"
          pageSize={10}
          itemLabel={tr('bài tập')}
          paginationVariant="neutral"
          minTableWidth="min-w-[620px]"
          rowActions={(row) => (row.id > 0 ? (
            <AdminIconAction kind="view" tooltip={tr('Xem chi tiết')} onClick={() => setRecordId(row.id)} />
          ) : null)}
        />
      </Modal>
    </div>
  );
}
