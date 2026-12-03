import { getPendingApprovals, batchReviewContentRequests } from '@/features/admin/api/adminApi.js';
import { invalidateAdminDomains } from '@/features/admin/api/adminQueryKeys.js';
import { describeApiError } from '@/api/apiErrors.js';
import { notify } from '@/components/ui/feedbackStore.js';

const PAGE_SIZE = 20;
const ENTITY_TYPES = ['Lesson', 'Kanji', 'Vocabulary', 'Grammar', 'PracticeExercise', 'MockTest', 'PracticeSet'];
const listeners = new Set();
let snapshot = { status: 'idle', stage: 'checking', successCount: 0, batchCount: 0, result: null };

export const getContentApprovalRun = () => snapshot;

export function subscribeContentApprovalRun(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function updateRun(next) {
  snapshot = { ...snapshot, ...next };
  listeners.forEach((listener) => listener());
}

export function resetFinishedContentApprovalRun() {
  if (snapshot.status !== 'finished') return;
  updateRun({ status: 'idle', stage: 'checking', successCount: 0, batchCount: 0, result: null });
}

// Read at most 20 pending items per request. Failed items are skipped for this run.
async function getNextPendingBatch(entityType, failedIds, tr) {
  const params = { entityType, pageSize: PAGE_SIZE };
  const requestConfig = { timeout: 0 };
  const first = await getPendingApprovals({ ...params, page: 1 }, requestConfig);
  const totalPages = Array.isArray(first)
    ? 1
    : Math.max(1, Number(first?.totalPages) || Math.ceil((Number(first?.totalCount) || 0) / PAGE_SIZE));
  const lessonFirst = entityType === 'Lesson';

  for (let page = lessonFirst ? totalPages : 1; lessonFirst ? page >= 1 : page <= totalPages; page += lessonFirst ? -1 : 1) {
    const response = page === 1 ? first : await getPendingApprovals({ ...params, page }, requestConfig);
    const items = Array.isArray(response) ? response : response?.items;
    if (!Array.isArray(items)) throw new Error(tr('Không thể đọc danh sách nội dung chờ duyệt.'));
    const candidates = items
      .filter((item) => item.entityType === entityType && !failedIds.has(item.requestId))
      .slice(0, PAGE_SIZE);
    if (candidates.length > 0) {
      return lessonFirst ? candidates.sort((left, right) => left.requestId - right.requestId) : candidates;
    }
  }
  return [];
}

async function approvePendingContent(tr) {
  const result = { successCount: 0, failures: [], batchCount: 0, unconfirmedCount: 0, lessonBlocked: false, interruptedReason: '' };
  const failedIdsByType = new Map(ENTITY_TYPES.map((type) => [type, new Set()]));
  let approvedThisPass;

  do {
    approvedThisPass = false;
    for (const entityType of ENTITY_TYPES) {
      const failedIds = failedIdsByType.get(entityType);
      while (true) {
        updateRun({ stage: 'checking', successCount: result.successCount, batchCount: result.batchCount });
        let chunk;
        try {
          chunk = await getNextPendingBatch(entityType, failedIds, tr);
        } catch (error) {
          result.interruptedReason = describeApiError(error).message;
          return result;
        }
        if (chunk.length === 0) break;

        for (const item of chunk) {
          const batchNumber = result.batchCount + 1;
          updateRun({ stage: 'reviewing', successCount: result.successCount, batchCount: batchNumber });
          result.batchCount = batchNumber;
          let outcome;
          try {
            outcome = await batchReviewContentRequests([{
              requestId: item.requestId,
              approve: true,
              reviewNote: '',
            }]);
          } catch (error) {
            // The server may already have committed when the connection drops. Do not retry this item.
            result.unconfirmedCount = 1;
            result.interruptedReason = describeApiError(error).message;
            return result;
          }

          const failures = Array.isArray(outcome?.failures) ? outcome.failures : [];
          const successCount = Number(outcome?.successCount) || 0;
          result.successCount += successCount;
          if (successCount > 0) approvedThisPass = true;
          result.failures.push(...failures);
          failures.forEach((failure) => failedIds.add(failure.requestId));
          if (successCount + failures.length !== 1) {
            result.unconfirmedCount = 1;
            result.interruptedReason = tr('Một đợt duyệt chưa trả đủ kết quả. Vui lòng tải lại danh sách trước khi tiếp tục.');
            return result;
          }
        }
      }
      if (entityType === 'Lesson' && failedIds.size > 0) {
        result.lessonBlocked = true;
        return result;
      }
    }
  } while (approvedThisPass);
  return result;
}

export function startContentApprovalRun({ queryClient, tr, trf }) {
  if (snapshot.status === 'running') return false;
  updateRun({ status: 'running', stage: 'checking', successCount: 0, batchCount: 0, result: null });

  void approvePendingContent(tr).then((result) => {
    updateRun({ status: 'finished', successCount: result.successCount, batchCount: result.batchCount, result });
    void invalidateAdminDomains(queryClient, ['content']);
    if (result.failures.length || result.unconfirmedCount || result.lessonBlocked || result.interruptedReason) {
      const summary = result.unconfirmedCount > 0
        ? trf('Đợt cuối có {0} mục chưa xác nhận kết quả.', { 0: result.unconfirmedCount })
        : result.interruptedReason || trf('Đã phê duyệt {0} mục qua {1} đợt; {2} mục lỗi.', {
          0: result.successCount, 1: result.batchCount, 2: result.failures.length,
        });
      notify.warning(tr('Đã dừng duyệt hàng loạt.'), summary, { key: 'admin-review-all', replace: true });
    } else {
      notify.success(result.batchCount === 0
        ? tr('Không có nội dung chung đang chờ duyệt.')
        : trf('Đã phê duyệt {0} mục nội dung.', { 0: result.successCount }), '', {
        key: 'admin-review-all', replace: true,
      });
    }
  }).catch((error) => {
    const result = { successCount: snapshot.successCount, batchCount: snapshot.batchCount, failures: [], unconfirmedCount: 0, lessonBlocked: false, interruptedReason: describeApiError(error).message };
    updateRun({ status: 'finished', result });
    void invalidateAdminDomains(queryClient, ['content']);
    notify.apiError(error, 'Không thể tải danh sách nội dung chờ duyệt', { key: 'admin-review-all', replace: true });
  });
  return true;
}
