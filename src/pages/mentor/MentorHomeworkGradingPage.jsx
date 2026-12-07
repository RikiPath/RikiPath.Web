import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { getSession } from '@/app/auth/session.js';
import { MentorShell } from '@/layouts';
import { getCohortHomework } from '@/features/cohorts/api/cohortApi';
import { describeApiError } from '@/api/apiErrors.js';
import HomeworkGradingWorkspace from '@/features/homework/components/HomeworkGradingWorkspace.jsx';
import {
  AttachmentPreviewModal,
  Card,
  ContextualEmptyState,
  ErrorState,
  PageContainer,
  SakuraLoader,
  notify,
  useAttachmentPreview,
  useSubmitGuard,
} from '@/components/ui';
import { firstGradingItemOf, gradingQueueOf, groupHomeworkAssignments } from '@/features/homework/utils/homeworkModel';
import { invalidateScheduleAndHomeworkCaches } from '@/features/srs/utils/srsCacheSync.js';
import { useLocale } from '@/locales/locale.js';

/** Only same-app relative paths are accepted as the "back" target (no open redirect). */
function safeReturnPath(raw, fallback) {
  const value = String(raw || '');
  return value.startsWith('/') && !value.startsWith('//') ? value : fallback;
}

/**
 * Grading Detail Page — /mentor-homework/cohorts/:cohortId/assignments/:assignmentId/grading?learner=&from=
 * `assignmentId` is any recipient row of the giao bài; `learner` is the selected recipient row (submission owner).
 * The URL carries the whole context, so direct access and refresh restore the same learner. Data comes from the
 * existing class homework API (Backend scopes it to the class's current Mentor).
 */
export default function MentorHomeworkGradingPage() {
  const { tr } = useLocale();
  const { cohortId: rawCohortId, assignmentId: rawAssignmentId } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const uid = getSession()?.userId ?? 'anon';
  const cohortId = Number(rawCohortId);
  const assignmentId = Number(rawAssignmentId);
  // useSubmitGuard returns [run, pending]: one in-flight homework action at a time.
  const [guard, busy] = useSubmitGuard((task) => task());
  const attachmentPreview = useAttachmentPreview();

  // Same cache key as the Mentor homework hub, so publishing here updates the list/drawer without a reload.
  const hwQuery = useQuery({
    queryKey: ['homework-hub', uid, 'Mentor', 'items', cohortId],
    queryFn: () => getCohortHomework(cohortId),
    enabled: Number.isFinite(cohortId) && cohortId > 0,
  });

  const group = useMemo(() => {
    const groups = groupHomeworkAssignments(Array.isArray(hwQuery.data) ? hwQuery.data : []);
    return groups.find((g) => g.rows.some((row) => Number(row.id) === assignmentId)) || null;
  }, [hwQuery.data, assignmentId]);

  const requestedLearner = Number(params.get('learner'));
  const queue = useMemo(() => gradingQueueOf(group), [group]);
  const activeItemId = queue.some((row) => Number(row.id) === requestedLearner)
    ? requestedLearner
    : firstGradingItemOf(group)?.id ?? null;

  const returnTo = safeReturnPath(params.get('from'), `/mentor-homework?cohortId=${cohortId}`);

  const selectItem = (id) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('learner', String(id));
      return next;
    }, { replace: true });
  };

  // Same guarded action contract as the homework hub (single in-flight request, toast, cache refresh).
  const onRun = (fn, message = 'Đã lưu thay đổi.') => guard(async () => {
    const toastId = notify.loading('Đang xử lý bài tập…', '', { key: 'homework-action' });
    try {
      const result = await fn();
      await invalidateScheduleAndHomeworkCaches(queryClient);
      await queryClient.invalidateQueries({ queryKey: ['homework-hub', uid, 'Mentor', 'items', cohortId] });
      const resolved = typeof message === 'function' ? message(result) : message;
      const isAiUnavailable = Boolean(result?.available === false || result?.aiDraftUnavailable);
      notify[isAiUnavailable ? 'warning' : 'success'](resolved, '', { id: toastId, key: 'homework-action', replace: true });
      return result;
    } catch (e) {
      const info = describeApiError(e);
      notify.apiError(e, info.status === 409 ? 'Xung đột dữ liệu bài tập' : 'Thao tác thất bại', { id: toastId, key: 'homework-action', replace: true });
      if (info.status === 409) void hwQuery.refetch();
      throw e;
    }
  });

  const openPreview = (spec) => {
    if (!spec?.fetchBlob) return;
    void attachmentPreview.openPreview({
      key: spec.key,
      attachment: { name: spec.name || tr('Bài nộp'), contentType: spec.contentType || '' },
      fetchBlob: spec.fetchBlob,
      fetchDownloadBlob: spec.fetchDownloadBlob,
    });
  };

  return (
    <MentorShell breadcrumb={tr('Chấm bài')}>
      <PageContainer width="wide" density="comfortable" className="relative space-y-4 text-rp-text">
        {hwQuery.isPending ? (
          <SakuraLoader variant="section" context="homework" delay={160} />
        ) : hwQuery.isError ? (
          <Card><ErrorState error={hwQuery.error} onRetry={() => hwQuery.refetch()} retrying={hwQuery.isFetching} /></Card>
        ) : !group ? (
          <Card>
            <ContextualEmptyState
              variant="compact"
              illustration="homework"
              title="Không tìm thấy bài tập"
              description="Bài tập không còn tồn tại hoặc không thuộc lớp bạn đang phụ trách."
            />
          </Card>
        ) : (
          <HomeworkGradingWorkspace
            group={group}
            readOnly={Boolean(group?.classCompleted)}
            activeItemId={activeItemId}
            onSelectItem={selectItem}
            onBack={() => navigate(returnTo)}
            backLabel="Quay lại danh sách bài tập"
            jlptLevel={group.jlptLevel}
            busy={busy}
            onRun={onRun}
            onOpenPreview={openPreview}
          />
        )}
      </PageContainer>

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
    </MentorShell>
  );
}
