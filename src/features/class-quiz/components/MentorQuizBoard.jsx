import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import {
  Badge,
  Collapsible,
  DataTable,
  Drawer,
  Modal,
  OverlayCard,
  ProgressBar,
  RichQuestionText,
  SakuraLoader,
  SegmentedControl,
  UserAvatar,
  cx,
} from '@/components/ui';
import { AdminIconAction } from '@/features/admin/components/AdminPrimitives.jsx';
import { useLocale } from '@/locales/locale.js';
import { formatPercent, formatSkillLabel } from '@/features/cohorts/utils/skillLabels.js';
import { formatJlptLevel } from '@/utils/jlptLevel.js';
import { classQuizKeys, getMentorQuizDetail, getMentorQuizLearnerResult } from '../classQuizApi.js';
import { QUIZ_LIST_STATUS_META, formatQuizDateTime, quizStatusMeta } from '../classQuizModel.js';
import QuizResultView from './QuizResultView.jsx';

const FILTERS = ['all', 'Open', 'Closed'];

/** Mentor/Admin quiz list (auto-graded: no grading queue, no "Chấm bài"), detail drawer and per-learner result. */
export default function MentorQuizBoard({
  quizzes = [],
  showCohortColumn = false,
  focusQuizId = null,
  toolbarLeft = null,
  toolbarRight = null,
}) {
  const { tr, trf } = useLocale();
  const [filter, setFilter] = useState('all');
  const [openQuizId, setOpenQuizId] = useState(focusQuizId ? Number(focusQuizId) : null);
  const [resultAssignmentId, setResultAssignmentId] = useState(null);
  const [showQuestions, setShowQuestions] = useState(false);
  const rows = useMemo(() => quizzes.filter((q) => filter === 'all' || q.status === filter), [quizzes, filter]);

  const detailQuery = useQuery({
    queryKey: classQuizKeys.mentorDetail(openQuizId),
    queryFn: () => getMentorQuizDetail(openQuizId),
    enabled: Boolean(openQuizId),
  });
  const resultQuery = useQuery({
    queryKey: classQuizKeys.mentorResult(resultAssignmentId),
    queryFn: () => getMentorQuizLearnerResult(resultAssignmentId),
    enabled: Boolean(resultAssignmentId),
  });
  const detail = detailQuery.data || null;

  const columns = useMemo(() => [
    {
      key: 'title',
      header: tr('Bài kiểm tra'),
      align: 'left',
      render: (q) => (
        <div className="min-w-0">
          <p className="line-clamp-1 font-semibold text-rp-text" title={q.title}>{q.title}</p>
          {showCohortColumn && <p className="line-clamp-1 text-[12px] text-rp-text-muted">{q.cohortName}</p>}
        </div>
      ),
    },
    {
      key: 'skills',
      header: tr('Kỹ năng'),
      align: 'left',
      sortable: false,
      render: (q) => (
        <div className="flex flex-wrap gap-1">
          {(q.skills || []).map((s) => <Badge key={s.skillCode} tone="neutral" size="sm" icon={false}>{formatSkillLabel(s.skillCode, tr)}</Badge>)}
        </div>
      ),
    },
    { key: 'questionCount', header: tr('Số câu'), align: 'center', render: (q) => <span className="tabular-nums">{q.questionCount}</span> },
    { key: 'timeLimitMinutes', header: tr('Thời lượng'), align: 'center', render: (q) => <span className="whitespace-nowrap tabular-nums">{trf('{0} phút', { 0: q.timeLimitMinutes })}</span> },
    {
      key: 'dueAtUtc',
      header: tr('Hạn làm bài'),
      align: 'center',
      sortValue: (q) => Date.parse(q.dueAtUtc) || 0,
      render: (q) => <span className="whitespace-nowrap tabular-nums text-rp-text-2">{formatQuizDateTime(q.dueAtUtc)}</span>,
    },
    {
      key: 'completedCount',
      header: tr('Đã hoàn thành'),
      align: 'center',
      sortValue: (q) => (q.assignedCount ? q.completedCount / q.assignedCount : 0),
      render: (q) => (
        <div className="mx-auto w-24 space-y-1">
          <p className="text-center text-[12.5px] font-semibold tabular-nums">{`${q.completedCount}/${q.assignedCount}`}</p>
          <ProgressBar value={q.assignedCount ? (q.completedCount * 100) / q.assignedCount : 0} tone="brand" size="sm" label={tr('Đã hoàn thành')} />
        </div>
      ),
    },
    {
      key: 'status',
      header: tr('Trạng thái'),
      align: 'center',
      sortable: false,
      render: (q) => {
        const meta = QUIZ_LIST_STATUS_META[q.status] || QUIZ_LIST_STATUS_META.Closed;
        return <Badge tone={meta.tone} size="sm" icon={false}>{tr(meta.label)}</Badge>;
      },
    },
  ], [tr, trf, showCohortColumn]);

  const learnerColumns = useMemo(() => [
    {
      key: 'learnerName',
      header: tr('Học viên'),
      align: 'left',
      render: (r) => (
        <span className="inline-flex min-w-0 items-center gap-2">
          <UserAvatar src={r.avatarUrl} name={r.learnerName} size={28} />
          <span className="truncate font-semibold text-rp-text">{r.learnerName}</span>
        </span>
      ),
    },
    {
      key: 'status',
      header: tr('Trạng thái'),
      align: 'center',
      sortable: false,
      render: (r) => { const m = quizStatusMeta(r.status); return <Badge tone={m.tone} size="sm" icon={false}>{tr(m.label)}</Badge>; },
    },
    {
      key: 'completedAtUtc',
      header: tr('Hoàn thành lúc'),
      align: 'center',
      render: (r) => <span className="whitespace-nowrap tabular-nums text-rp-text-2">{formatQuizDateTime(r.completedAtUtc)}</span>,
    },
    {
      key: 'scorePercent',
      header: tr('Kết quả'),
      align: 'center',
      sortValue: (r) => r.scorePercent ?? -1,
      render: (r) => (r.scorePercent != null ? (
        <span className="whitespace-nowrap tabular-nums">
          <strong className="text-rp-brand-strong">{formatPercent(r.scorePercent)}</strong>
          <span className="ml-1 text-[12px] text-rp-text-muted">({r.correctCount}/{r.totalCount})</span>
        </span>
      ) : <span className="text-rp-text-muted">—</span>),
    },
  ], [tr]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {toolbarLeft}
        <div className="flex flex-wrap items-center gap-2.5 sm:ml-auto">
          <SegmentedControl
            size="md"
            value={filter}
            onChange={setFilter}
            label={tr('Lọc trạng thái bài kiểm tra')}
            options={FILTERS.map((f) => ({
              value: f,
              label: f === 'all' ? tr('Tất cả') : tr(QUIZ_LIST_STATUS_META[f].label),
            }))}
          />
          {toolbarRight}
        </div>
      </div>
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(q) => q.quizId}
        density="compact"
        pageSize={10}
        itemLabel={tr('bài kiểm tra')}
        paginationVariant="neutral"
        minTableWidth="min-w-[860px]"
        resetPageKey={filter}
        onRowClick={(q) => { setShowQuestions(false); setOpenQuizId(q.quizId); }}
        empty={tr('Chưa có bài kiểm tra nào.')}
        rowActions={(q) => <AdminIconAction kind="view" tooltip={tr('Xem chi tiết')} onClick={() => { setShowQuestions(false); setOpenQuizId(q.quizId); }} />}
      />

      <Drawer
        open={Boolean(openQuizId)}
        onClose={() => setOpenQuizId(null)}
        size="xl"
        title={detail?.quiz?.title || ''}
        subtitle={detail?.quiz ? `${detail.quiz.cohortName} · ${formatJlptLevel(detail.quiz.levelCode)}` : ''}
      >
        {detailQuery.isLoading || !detail ? (
          <SakuraLoader variant="section" context="assessment" label={tr('Đang tải bài kiểm tra')} delay={160} />
        ) : (
          <div className="space-y-4">
            <OverlayCard className="space-y-3">
              <dl className="m-0 grid gap-x-6 gap-y-2 text-[12.5px] sm:grid-cols-4">
                <div><dt className="text-rp-text-muted">{tr('Giao lúc')}</dt><dd className="m-0 font-semibold tabular-nums">{formatQuizDateTime(detail.quiz.publishedAtUtc)}</dd></div>
                <div><dt className="text-rp-text-muted">{tr('Hạn làm bài')}</dt><dd className="m-0 font-semibold tabular-nums">{formatQuizDateTime(detail.quiz.dueAtUtc)}</dd></div>
                <div><dt className="text-rp-text-muted">{tr('Số câu · thời gian')}</dt><dd className="m-0 font-semibold tabular-nums">{trf('{0} câu · {1} phút', { 0: detail.quiz.questionCount, 1: detail.quiz.timeLimitMinutes })}</dd></div>
                <div><dt className="text-rp-text-muted">{tr('Điểm trung bình')}</dt><dd className="m-0 font-semibold tabular-nums">{detail.quiz.averageScorePercent != null ? formatPercent(detail.quiz.averageScorePercent) : '—'}</dd></div>
              </dl>
              <div className="flex flex-wrap gap-1.5">
                {detail.quiz.skills.map((s) => <Badge key={s.skillCode} tone="neutral" size="sm" icon={false}>{`${formatSkillLabel(s.skillCode, tr)} · ${s.questionCount}`}</Badge>)}
              </div>
            </OverlayCard>

            <OverlayCard className="space-y-2">
              <p className="text-[13px] font-semibold text-rp-text">{trf('Học viên ({0}/{1} đã hoàn thành)', { 0: detail.quiz.completedCount, 1: detail.quiz.assignedCount })}</p>
              <DataTable
                columns={learnerColumns}
                rows={detail.learners}
                rowKey={(r) => r.assignmentId}
                density="compact"
                pageSize={10}
                itemLabel={tr('học viên')}
                paginationVariant="neutral"
                minTableWidth="min-w-[560px]"
                rowActions={(r) => (r.status === 'Completed'
                  ? <AdminIconAction kind="view" tooltip={tr('Xem bài làm')} onClick={() => setResultAssignmentId(r.assignmentId)} />
                  : null)}
              />
            </OverlayCard>

            <OverlayCard className="space-y-2">
              <button type="button" className="rp-focus inline-flex items-center gap-1.5 rounded text-[13px] font-semibold text-rp-brand-strong" aria-expanded={showQuestions} onClick={() => setShowQuestions((v) => !v)}>
                {trf('Cấu trúc đề và đáp án ({0} câu)', { 0: detail.questions.length })}
              </button>
              <Collapsible open={showQuestions}>
                <ol className="mt-2 space-y-2">
                  {detail.questions.map((q, i) => (
                    <li key={q.questionId} className="rounded-rp-card border border-rp-line bg-rp-surface p-3">
                      <p className="text-[11.5px] font-semibold text-rp-text-muted">{`${i + 1}. ${formatSkillLabel(q.skillCode, tr)}`} · {tr(q.isCustom ? 'Giáo viên soạn' : 'Kho câu hỏi')}</p>
                      {q.passageText && <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-[12.5px] text-rp-text-2" lang="ja">{q.passageText}</p>}
                      {q.audioUrl && <audio controls preload="none" src={q.audioUrl} className="mt-1 h-8 w-full max-w-xs" />}
                      <div className="mt-1 text-[13.5px] font-medium" lang="ja"><RichQuestionText text={q.content} /></div>
                      <ul className="mt-1.5 flex flex-wrap gap-1.5">
                        {q.options.map((o) => (
                          <li key={o.optionId} className={cx('rounded-lg border px-2 py-0.5 text-[12.5px]', o.isCorrect ? 'border-rp-success-line bg-rp-success-bg font-semibold text-rp-success' : 'border-rp-line text-rp-text-2')} lang="ja">
                            {o.isCorrect && <CheckCircle2 className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />}
                            <RichQuestionText text={o.content} />
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ol>
              </Collapsible>
            </OverlayCard>
          </div>
        )}
      </Drawer>

      <Modal
        open={Boolean(resultAssignmentId)}
        onClose={() => setResultAssignmentId(null)}
        size="lg"
        title={resultQuery.data?.quiz?.title || tr('Kết quả bài kiểm tra')}
        description={detail?.learners?.find((l) => l.assignmentId === resultAssignmentId)?.learnerName || ''}
      >
        {resultQuery.isLoading
          ? <SakuraLoader variant="section" context="assessment" label={tr('Đang tải kết quả')} delay={160} />
          : <QuizResultView result={resultQuery.data} viewer="mentor" />}
      </Modal>
    </div>
  );
}
