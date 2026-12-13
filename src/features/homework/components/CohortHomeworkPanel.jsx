import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import HomeworkCreateModal from '@/features/homework/components/HomeworkCreateModal.jsx';
import LearnerHomeworkList from '@/features/homework/components/LearnerHomeworkList.jsx';
import MentorHomeworkBoard from '@/features/homework/components/MentorHomeworkBoard.jsx';
import {
  AttachmentPreviewModal,
  Banner,
  Button,
  ContextualEmptyState,
  SegmentedControl,
  Tooltip,
  useAttachmentPreview,
} from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import ClassQuizPanel from '@/features/class-quiz/components/ClassQuizPanel.jsx';

/**
 * Single homework surface for every role and placement (Class Workspace tab, Sidebar hub, Admin monitor).
 * Placements only change the data scope passed in `items`; data, business rules and components are shared.
 *   Mentor  → assignment table (grouped per giao bài) + detail drawer + two-zone grading workspace.
 *   Admin   → same table, read-only.
 *   Learner → compact white cards with status-driven CTA, submit / result modals.
 */
export default function CohortHomeworkPanel({
  cohortId,
  cohortName = '',
  cohortLevel = '',
  isClassCompleted = false,
  cohortMap = null,
  coursesInCohort = [],
  items = [],
  isFiltered = false,
  onClearFilter,
  role = 'Learner',
  canAssign = true,
  hideDisabledAssign = false,
  assignBlockedTitle = '',
  assignBlockedReason = '',
  busy = false,
  onRun,
  focusAssignmentId = null,
  focusAssignmentGroupKey = null,
  // Optional: host page renders its own toolbar row and places the "Giao bài tập" button in it (no extra row).
  renderToolbar = null,
  // Learner Class Workspace: shorter homework cards (the class context is already on screen).
  dense = false,
}) {
  const { tr } = useLocale();
  // Sub-tabs shared by every placement: homework (0–10, graded by the Mentor) vs. in-class quiz (auto-graded, 0–100%).
  const [searchParams, setSearchParams] = useSearchParams();
  const kind = searchParams.get('hwTab') === 'quiz' ? 'quiz' : 'homework';
  const setKind = (next) => setSearchParams((prev) => {
    const params = new URLSearchParams(prev);
    if (next === 'quiz') params.set('hwTab', 'quiz');
    else params.delete('hwTab');
    params.delete('quizAssignmentId');
    params.delete('quizId');
    return params;
  }, { replace: true });
  const isMentor = role === 'Mentor';
  const isLearner = role === 'Learner';
  const attachmentPreview = useAttachmentPreview();
  const [createOpen, setCreateOpen] = useState(false);

  // Recipients follow real enrollment, including graduates receiving post-course homework.
  const activeLearners = useMemo(
    () => (coursesInCohort || []).filter(
      (c) => c?.learnerId && (!c.paymentStatus || c.paymentStatus === 'Paid' || c.paymentStatus === 'PartiallyRefunded')
        && (!c.status || c.status === 'Active' || (isClassCompleted && c.status === 'Completed')),
    ),
    [coursesInCohort, isClassCompleted],
  );
  const spansCohorts = useMemo(() => new Set(items.map((x) => x?.cohortId).filter(Boolean)).size > 1, [items]);

  // One shared preview modal for every private homework file (đề bài, đáp án, bài làm).
  const openPreview = (spec) => {
    if (!spec?.fetchBlob) return;
    void attachmentPreview.openPreview({
      key: spec.key,
      attachment: { name: spec.name || tr('Bài nộp'), contentType: spec.contentType || '' },
      fetchBlob: spec.fetchBlob,
      fetchDownloadBlob: spec.fetchDownloadBlob,
      fetchPreview: spec.fetchPreview,
    });
  };

  const showAssign = isMentor && Boolean(cohortId) && !isClassCompleted && (canAssign || !hideDisabledAssign);
  const assignButton = showAssign ? (
    canAssign ? (
      <Button variant="primary" size="md" icon={Plus} disabled={busy} onClick={() => setCreateOpen(true)}>
        {tr('Giao bài tập')}
      </Button>
    ) : (
      <Tooltip content={tr(assignBlockedReason || 'Bạn có thể giao bài tập khi lớp chính thức mở.')}>
        <span className="inline-flex">
          <Button variant="primary" size="md" icon={Plus} disabled>{tr('Giao bài tập')}</Button>
        </span>
      </Tooltip>
    )
  ) : null;

  const kindTabs = (
    <SegmentedControl
      size="md"
      value={kind}
      onChange={setKind}
      label={tr('Loại bài')}
      options={[{ value: 'homework', label: tr('Bài tập về nhà') }, { value: 'quiz', label: tr('Bài kiểm tra') }]}
    />
  );

  const completedBanner = isClassCompleted ? (
    <Banner tone="info" title={tr('Lớp học đã hoàn thành')}>
      {tr('Lớp học đã hoàn thành. Toàn bộ bài tập, bài kiểm tra, điểm số và tài liệu chỉ còn chế độ xem.')}
    </Banner>
  ) : null;

  if (kind === 'quiz') {
    return (
      <div className="space-y-3">
        {completedBanner}
        <ClassQuizPanel
          role={role}
          cohortId={cohortId}
          cohortName={cohortName}
          learners={activeLearners}
          canAssign={canAssign && !isClassCompleted}
          dense={dense}
          topLeft={kindTabs}
          focusAssignmentId={searchParams.get('quizAssignmentId')}
          focusQuizId={searchParams.get('quizId')}
        />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {completedBanner}
      {renderToolbar ? (
        <>
          {kindTabs}
          {renderToolbar(assignButton)}
        </>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {kindTabs}
          {assignButton && <div className="sm:ml-auto">{assignButton}</div>}
        </div>
      )}

      {isMentor && !canAssign && !hideDisabledAssign && Boolean(cohortId) && items.length > 0 && (
        <Banner tone="info" title={tr(assignBlockedTitle || 'Chưa thể giao bài tập')}>
          {tr(assignBlockedReason || 'Bạn có thể giao bài tập khi lớp chính thức mở.')}
        </Banner>
      )}

      {items.length === 0 ? (
        <ContextualEmptyState
          variant={isFiltered ? 'search' : 'compact'}
          context="homework"
          illustration={isFiltered ? 'search' : 'homework'}
          title={
            isFiltered
              ? 'Không tìm thấy kết quả phù hợp'
              : isMentor && !canAssign && !hideDisabledAssign
                ? (assignBlockedTitle || 'Lớp học chưa mở')
                : 'Chưa có bài tập nào được giao'
          }
          description={
            isFiltered
              ? 'Thử chọn trạng thái khác hoặc xóa bộ lọc để xem toàn bộ bài tập.'
              : isMentor
                ? (canAssign
                    ? 'Nhấn "Giao bài tập" để tạo bài mới cho lớp.'
                    : (!hideDisabledAssign ? (assignBlockedReason || 'Bạn có thể giao bài tập khi lớp chính thức mở.') : ''))
                : 'Khi Giáo viên giao bài, danh sách sẽ hiển thị tại đây.'
          }
          action={isFiltered && onClearFilter ? (
            <Button type="button" variant="outline" size="sm" onClick={onClearFilter}>{tr('Xóa bộ lọc')}</Button>
          ) : null}
        />
      ) : isLearner ? (
        <LearnerHomeworkList
          items={items}
          showCohortName={!cohortId || spansCohorts}
          dense={dense}
          cohortMap={cohortMap}
          busy={busy}
          onRun={onRun}
          onOpenPreview={openPreview}
          focusAssignmentId={focusAssignmentId}
          focusAssignmentGroupKey={focusAssignmentGroupKey}
        />
      ) : (
        <MentorHomeworkBoard
          items={items}
          readOnly={!isMentor || isClassCompleted}
          showCohortColumn={!cohortId || spansCohorts}
          jlptLevel={cohortLevel}
          busy={busy}
          onRun={onRun}
          onOpenPreview={openPreview}
          resetPageKey={`${cohortId ?? 'all'}|${isFiltered}`}
          focusAssignmentId={focusAssignmentId}
        />
      )}

      {isMentor && Boolean(cohortId) && !isClassCompleted && (
        <HomeworkCreateModal
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          cohortId={cohortId}
          cohortName={cohortName}
          cohortLevel={cohortLevel}
          learners={activeLearners}
          canAssign={canAssign}
          assignBlockedReason={assignBlockedReason}
          busy={busy}
          onRun={onRun}
          onOpenPreview={openPreview}
          onCreated={() => setCreateOpen(false)}
        />
      )}

      <AttachmentPreviewModal
        open={attachmentPreview.modalOpen}
        onClose={attachmentPreview.closePreview}
        attachment={attachmentPreview.activeAttachment}
        loading={attachmentPreview.previewLoading}
        error={attachmentPreview.previewError}
        preview={attachmentPreview.previewData}
        onDownload={attachmentPreview.handleDownloadActive}
        downloading={Boolean(attachmentPreview.busyKey && attachmentPreview.busyKey.endsWith('-modal-dl'))}
      />
    </div>
  );
}
