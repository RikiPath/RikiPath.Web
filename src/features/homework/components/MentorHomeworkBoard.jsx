import { useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ClipboardCheck, Eye, FileText, Paperclip } from 'lucide-react';
import {
  Badge,
  Button,
  Collapsible,
  DataTable,
  Drawer,
  FileUpload,
  Modal,
  OverlayCard,
  ProgressBar,
  UserAvatar,
  cx,
} from '@/components/ui';
import HomeworkSubmissionView from '@/features/homework/components/HomeworkSubmissionView.jsx';
import HomeworkFileList from '@/features/homework/components/HomeworkFileList.jsx';
import {
  addHomeworkAttachments,
  fetchHomeworkAttachmentBlob,
  fetchHomeworkAttachmentPreview,
  fetchHomeworkScanBlob,
  fetchHomeworkSubmissionFileBlob,
  removeHomeworkAttachment,
} from '@/features/cohorts/api/cohortApi';
import {
  HOMEWORK_ATTACHMENT_MAX_FILES,
  HOMEWORK_SCAN_MAX_BYTES,
  HOMEWORK_SCAN_TYPES,
  ASSIGNMENT_STATUS_META,
  firstGradingItemOf,
  formatHomeworkScore,
  groupHomeworkAssignments,
  submissionFilesOf,
  submissionStatusMeta,
} from '@/features/homework/utils/homeworkModel';
import { formatVnDateTime } from '@/utils/vnDateTime.js';
import { useNow } from '@/hooks/useNow.js';
import { useLocale } from '@/locales/locale.js';

const fmt = (v) => (v ? formatVnDateTime(v, '—') : '—');

function SubmittedProgressCell({ done, total, label }) {
  const complete = total > 0 && done >= total;
  return (
    <div className="mx-auto w-[112px] space-y-1 text-left">
      <span className="block text-[12.5px] font-semibold tabular-nums text-rp-text">{done}/{total} <span className="font-normal text-rp-text-muted">{label}</span></span>
      <ProgressBar value={done} max={Math.max(total, 1)} size="sm" tone={complete ? 'success' : 'brand'} label={`${done}/${total}`} />
    </div>
  );
}

/** Private blob loader for one submission file (multi-file or the legacy single scan). */
const fetchSubmissionFile = (row, file, { download }) => (file.legacy
  ? fetchHomeworkScanBlob(row.id, { download })
  : fetchHomeworkSubmissionFileBlob(row.id, file.key, { download }));

/**
 * "Bài làm" cell: the first file (opens the shared preview), "+n" for more files, or "Xem bài làm" for typed work.
 * Never more than one line, so the table height stays even.
 */
function SubmissionCell({ row, onOpenPreview, onOpenSubmission }) {
  const { tr, trf } = useLocale();
  if (!row.submission) return <span className="text-[12.5px] text-rp-text-muted">—</span>;
  const files = submissionFilesOf(row);
  if (files.length === 0) {
    return (
      <button type="button" className="rp-link rp-focus text-[12.5px] font-semibold" onClick={() => onOpenSubmission(row)}>
        {tr('Xem bài làm')}
      </button>
    );
  }
  const first = files[0];
  return (
    <span className="inline-flex min-w-0 max-w-[132px] items-center gap-1.5">
      <FileText aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-rp-brand" />
      <button
        type="button"
        title={first.fileName}
        className="rp-link rp-focus min-w-0 truncate text-[12.5px] font-semibold"
        onClick={() => onOpenPreview?.({
          key: `hws:${row.id}:${first.key}`,
          name: first.fileName,
          contentType: first.contentType,
          fetchBlob: () => fetchSubmissionFile(row, first, { download: false }),
          fetchDownloadBlob: () => fetchSubmissionFile(row, first, { download: true }),
        })}
      >
        {first.fileName}
      </button>
      {(files.length > 1 || row.submission.textContent) && (
        <button
          type="button"
          className="rp-focus shrink-0 rounded-full border border-rp-line px-1.5 text-[11px] font-semibold tabular-nums text-rp-text-2 transition-colors hover:border-rp-brand-border hover:text-rp-brand-strong"
          aria-label={trf('Xem toàn bộ bài làm của {0}', { 0: row.learnerName || tr('Học viên') })}
          onClick={() => onOpenSubmission(row)}
        >
          {files.length > 1 ? `+${files.length - 1}` : tr('Xem')}
        </button>
      )}
    </span>
  );
}

/**
 * Mentor / Admin view of assigned homework for the current scope. Rows are regrouped per "giao bài" (Backend keeps one
 * row per recipient). Shared by Class Workspace › Bài tập and Sidebar › Bài tập & chấm điểm — same data, same logic.
 * Flow: list → detail Drawer (overview + submission table) → one "Chấm bài (n)" CTA → full Grading Detail Page.
 * Admin is read-only (no grading CTA).
 */
export default function MentorHomeworkBoard({
  items = [],
  readOnly = false,
  showCohortColumn = false,
  busy = false,
  onRun,
  onOpenPreview,
  resetPageKey,
  focusAssignmentId = null,
}) {
  const { tr, trf } = useLocale();
  const nowMs = useNow();
  const navigate = useNavigate();
  const location = useLocation();
  const groups = useMemo(() => groupHomeworkAssignments(items, nowMs), [items, nowMs]);
  const [detailKey, setDetailKey] = useState(null);
  // Returning from the grading page (`?assignmentId=`) reopens the same drawer once the data is there.
  const [focusHandled, setFocusHandled] = useState(false);
  if (!focusHandled && focusAssignmentId && groups.length > 0) {
    setFocusHandled(true);
    const focused = groups.find((g) => g.rows.some((row) => String(row.id) === String(focusAssignmentId)));
    if (focused) setDetailKey(focused.key);
  }
  const [submissionRowId, setSubmissionRowId] = useState(null);
  // Resolve from fresh query data each render so published grades update the open drawer in place (no remount).
  const detail = groups.find((g) => g.key === detailKey) || null;
  const submissionRow = detail?.rows.find((row) => Number(row.id) === Number(submissionRowId)) || null;

  const openGrading = (group) => {
    const first = firstGradingItemOf(group);
    if (!first || !group.cohortId) return;
    // Back target = this exact list/workspace with the drawer reopened.
    const back = new URLSearchParams(location.search);
    back.set('assignmentId', String(group.id));
    const from = `${location.pathname}?${back.toString()}`;
    const query = new URLSearchParams({ learner: String(first.id), from });
    navigate(`/mentor-homework/cohorts/${group.cohortId}/assignments/${group.id}/grading?${query.toString()}`);
  };

  const columns = [
    {
      key: 'title',
      header: 'Bài tập',
      align: 'left',
      sortValue: (g) => g.title,
      render: (g) => (
        <div className="min-w-0 text-left">
          <p className="m-0 truncate text-[13px] font-semibold text-rp-text">{g.title}</p>
          <p className="m-0 text-[11.5px] text-rp-text-muted">
            {g.assignmentScope === 'CohortIndividual' ? trf('Giao riêng {0} học viên', { 0: g.total }) : tr('Toàn bộ lớp')}
          </p>
        </div>
      ),
    },
    ...(showCohortColumn ? [{
      key: 'cohortName',
      header: 'Lớp học',
      align: 'left',
      render: (g) => <span className="text-[12.5px] text-rp-text-2">{g.cohortName || '—'}</span>,
    }] : []),
    {
      key: 'dueAt',
      header: 'Hạn nộp',
      sortValue: (g) => g.dueAt || '',
      render: (g) => (
        <span className={cx('whitespace-nowrap text-[12.5px] tabular-nums', g.pastDue ? 'text-rp-text-muted' : 'text-rp-text-2')}>
          {fmt(g.dueAt)}
        </span>
      ),
    },
    {
      key: 'submitted',
      header: 'Đã nộp',
      sortValue: (g) => (g.total ? g.submitted / g.total : 0),
      render: (g) => <SubmittedProgressCell done={g.submitted} total={g.total} label={tr('học viên')} />,
    },
    {
      key: 'graded',
      header: 'Đã chấm',
      sortValue: (g) => g.graded,
      render: (g) => (
        <span className="text-[12.5px] font-semibold tabular-nums text-rp-text">
          {g.graded}/{g.submitted}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Trạng thái',
      sortValue: (g) => g.statusId,
      render: (g) => {
        const meta = ASSIGNMENT_STATUS_META[g.statusId];
        return <Badge tone={meta.tone} size="sm" icon={false}>{tr(meta.label)}</Badge>;
      },
    },
  ];

  const learnerColumns = [
    {
      key: 'learnerName',
      header: 'Học viên',
      align: 'left',
      sortValue: (row) => row.learnerName,
      render: (row) => (
        <span className="inline-flex min-w-0 items-center gap-2">
          <UserAvatar src={row.learnerAvatarUrl} name={row.learnerName} size={28} decorative />
          <span className="truncate text-[13px] font-medium text-rp-text">{row.learnerName || tr('Học viên')}</span>
        </span>
      ),
    },
    {
      key: 'submittedAt',
      header: 'Thời gian nộp',
      sortValue: (row) => row.submission?.submittedAt || '',
      render: (row) => <span className="whitespace-nowrap text-[12.5px] tabular-nums text-rp-text-2">{fmt(row.submission?.submittedAt)}</span>,
    },
    {
      key: 'work',
      header: 'Bài làm',
      align: 'left',
      minWidth: '112px',
      maxWidth: '152px',
      flexWeight: 0.65,
      truncate: 1,
      render: (row) => <SubmissionCell row={row} onOpenPreview={onOpenPreview} onOpenSubmission={(r) => setSubmissionRowId(r.id)} />,
    },
    {
      key: 'status',
      header: 'Trạng thái',
      render: (row) => {
        const meta = submissionStatusMeta(row, nowMs);
        return <Badge tone={meta.tone} size="sm" icon={false}>{tr(meta.label)}</Badge>;
      },
    },
    {
      key: 'score',
      header: 'Điểm',
      sortValue: (row) => row.publishedGrade?.score ?? -1,
      // Only the published official score; 0 is shown as 0, feedback-only as badge, ungraded as "—".
      render: (row) => (
        row.publishedGrade && row.publishedGrade.score == null ? (
          <Badge tone="info" size="sm" icon={false}>{tr('Không chấm điểm')}</Badge>
        ) : (
          <span className="text-[13px] font-semibold tabular-nums text-rp-text">
            {formatHomeworkScore(row.publishedGrade?.score)}
          </span>
        )
      ),
    },
  ];

  const detailReadOnly = Boolean(readOnly || detail?.classCompleted);
  const footer = detail && detail.submitted > 0 ? (
    <div className="flex w-full justify-end">
      {!detailReadOnly && detail.pendingGrade > 0 ? (
        <Button variant="primary" icon={ClipboardCheck} disabled={busy} onClick={() => openGrading(detail)}>
          {trf('Chấm bài ({0})', { 0: detail.pendingGrade })}
        </Button>
      ) : (
        <Button variant="outline" icon={Eye} disabled={busy} onClick={() => openGrading(detail)}>
          {tr('Xem kết quả')}
        </Button>
      )}
    </div>
  ) : null;

  return (
    <>
      <DataTable
        columns={columns}
        rows={groups}
        rowKey={(g) => g.key}
        onRowClick={(g) => setDetailKey(g.key)}
        resetPageKey={resetPageKey}
        itemLabel="bài tập"
        minTableWidth={showCohortColumn ? 'min-w-[880px]' : 'min-w-[760px]'}
        actionsHeader
        rowActions={(g) => (
          <Button
            variant="outline"
            size="sm"
            icon={Eye}
            onClick={(event) => {
              event.stopPropagation();
              setDetailKey(g.key);
            }}
          >
            {tr('Xem chi tiết')}
          </Button>
        )}
      />

      <Drawer
        open={Boolean(detail)}
        onClose={() => setDetailKey(null)}
        size="xl"
        title={detail?.title || ''}
        subtitle={detail?.cohortName || ''}
        footer={footer}
      >
        {detail && (
          <div className="space-y-4">
            <OverlayCard className="space-y-3">
              <dl className="m-0 grid gap-x-6 gap-y-2 text-[12.5px] sm:grid-cols-3">
                <div><dt className="text-rp-text-muted">{tr('Giao lúc')}</dt><dd className="m-0 font-semibold tabular-nums">{fmt(detail.assignedAt)}</dd></div>
                <div><dt className="text-rp-text-muted">{tr('Hạn nộp')}</dt><dd className="m-0 font-semibold tabular-nums">{fmt(detail.dueAt)}</dd></div>
                <div>
                  <dt className="text-rp-text-muted">{tr('Đối tượng nhận bài')}</dt>
                  <dd className="m-0 font-semibold">
                    {detail.assignmentScope === 'CohortIndividual' ? trf('{0} học viên được chọn', { 0: detail.total }) : tr('Toàn bộ lớp')}
                  </dd>
                </div>
              </dl>
              {detail.instructions && (
                <p className="m-0 whitespace-pre-wrap border-t border-[var(--rp-drawer-inset-border)] pt-3 text-[13px] leading-6 text-rp-text-2" lang="ja">
                  {detail.instructions}
                </p>
              )}
              {Array.isArray(detail.questions) && detail.questions.length > 0 && (
                <p className="m-0 text-xs text-rp-text-muted">{trf('{0} câu trắc nghiệm · cấp độ {1}', { 0: detail.questions.length, 1: detail.jlptLevel || '—' })}</p>
              )}
              {(detail.lessons?.length > 0 || detail.exercises?.length > 0) && (
                <div className="flex flex-wrap gap-1.5">
                  {(detail.lessons || []).map((lesson) => <Badge key={`l${lesson.id}`} tone="neutral" size="sm" icon={false}>{lesson.title}</Badge>)}
                  {(detail.exercises || []).map((ex) => <Badge key={`e${ex.id}`} tone="brand" size="sm" icon={false}>{ex.title}</Badge>)}
                </div>
              )}
              <AssignmentAttachments
                assignmentId={detail.id}
                attachments={detail.attachments}
                answerGuide={detail.answerGuide}
                readOnly={detailReadOnly}
                busy={busy}
                onRun={onRun}
                onOpenPreview={onOpenPreview}
              />
            </OverlayCard>

            <section className="space-y-2.5" aria-label={tr('Tình trạng nộp bài')}>
              <div className="flex flex-wrap items-baseline justify-between gap-2 px-1">
                <h3 className="m-0 text-sm font-semibold text-rp-text">{tr('Tình trạng nộp bài')}</h3>
                <span className="text-xs tabular-nums text-rp-text-muted">
                  {trf('{0}/{1} đã nộp · {2} đã chấm', { 0: detail.submitted, 1: detail.total, 2: detail.graded })}
                </span>
              </div>
              <DataTable
                columns={learnerColumns}
                rows={detail.rows}
                itemLabel="học viên"
                minTableWidth="min-w-[680px]"
                pageSize={20}
              />
            </section>
          </div>
        )}
      </Drawer>

      {/* Whole submission (typed text + every file) of one learner, read-only. Files open in the shared preview. */}
      <Modal
        open={Boolean(submissionRow)}
        onClose={() => setSubmissionRowId(null)}
        variant="info"
        size="lg"
        title={submissionRow?.learnerName || tr('Bài làm')}
        description={detail?.title || ''}
      >
        {submissionRow && (
          <HomeworkSubmissionView item={submissionRow} showAnswerKey fileDisplay="list" onOpenPreview={onOpenPreview} onRun={onRun} />
        )}
      </Modal>
    </>
  );
}

/** Đề bài (learners) + đáp án nội bộ (Mentor/Admin) for one giao bài; Mentor can add or remove files at any time. */
function AssignmentAttachments({ assignmentId, attachments = [], answerGuide = '', readOnly = false, busy = false, onRun, onOpenPreview, showAnswerKey = true }) {
  const { tr } = useLocale();
  const [adding, setAdding] = useState(null); // null | 'Prompt' | 'AnswerKey'
  const prompt = attachments.filter((a) => a.kind !== 'AnswerKey');
  const answerKey = showAnswerKey ? attachments.filter((a) => a.kind === 'AnswerKey') : [];
  const fetchBlob = (file, options) => fetchHomeworkAttachmentBlob(assignmentId, file.key, options);
  const fetchPreview = (file) => fetchHomeworkAttachmentPreview(assignmentId, file.key);
  const remove = readOnly ? null : (file) => onRun(
    () => removeHomeworkAttachment(assignmentId, file.key),
    'Đã gỡ tệp đính kèm.',
  ).catch(() => {});
  const upload = (files, kind) => {
    if (!files?.length) return;
    onRun(() => addHomeworkAttachments(assignmentId, files, kind), 'Đã thêm tệp đính kèm.')
      .then(() => setAdding(null))
      .catch(() => {});
  };
  if (readOnly && prompt.length === 0 && answerKey.length === 0 && !answerGuide) return null;
  return (
    <div className="space-y-3 border-t border-[var(--rp-drawer-inset-border)] pt-3">
      {prompt.length > 0 && (
        <div className="space-y-1.5">
          <p className="m-0 text-xs font-semibold text-rp-text-2">{tr('Tài liệu bài tập')}</p>
          <HomeworkFileList files={prompt} fetchBlob={fetchBlob} fetchPreview={fetchPreview} onOpenPreview={onOpenPreview} onRemove={remove} disabled={busy} />
        </div>
      )}
      {(answerKey.length > 0 || (showAnswerKey && answerGuide)) && (
        <div className="space-y-1.5">
          <p className="m-0 text-xs font-semibold text-rp-text-2">{tr('Đáp án / hướng dẫn chấm (chỉ Giáo viên xem)')}</p>
          {showAnswerKey && answerGuide && (
            <p className="rp-overlay-inset m-0 whitespace-pre-wrap p-2.5 text-[13px] leading-6 text-rp-text" lang="ja">{answerGuide}</p>
          )}
          <HomeworkFileList files={answerKey} fetchBlob={fetchBlob} fetchPreview={fetchPreview} onOpenPreview={onOpenPreview} onRemove={remove} disabled={busy} />
        </div>
      )}
      {!readOnly && (
        <>
          <div className="flex flex-wrap gap-1.5">
            <Button variant="ghost" size="sm" icon={Paperclip} disabled={busy} onClick={() => setAdding(adding === 'Prompt' ? null : 'Prompt')}>
              {tr('Thêm tài liệu đề bài')}
            </Button>
            <Button variant="ghost" size="sm" icon={Paperclip} disabled={busy} onClick={() => setAdding(adding === 'AnswerKey' ? null : 'AnswerKey')}>
              {tr('Thêm đáp án')}
            </Button>
          </div>
          <Collapsible open={Boolean(adding)}>
            <FileUpload
              compact
              multiple
              label={adding === 'AnswerKey' ? 'Kéo thả hoặc chọn tệp đáp án' : 'Kéo thả hoặc chọn tệp đề bài'}
              accept={HOMEWORK_SCAN_TYPES}
              maxBytes={HOMEWORK_SCAN_MAX_BYTES}
              files={[]}
              disabled={busy}
              onChange={(files) => upload(files.slice(0, HOMEWORK_ATTACHMENT_MAX_FILES), adding || 'Prompt')}
            />
          </Collapsible>
        </>
      )}
    </div>
  );
}
