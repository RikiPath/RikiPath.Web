export const CONFIRM_CHUNK_SIZE = 20;
export const ACTIONABLE_REVIEW_DECISIONS = new Set(['Ready', 'New', 'Updated', 'Modified']);
export const ACTIONABLE_CONTENT_ACTIONS = new Set(['New', 'Modified']);

export function getReviewAction(row) {
  const action = row.review?.action ?? row.action;
  if (action === 'New') return 'New';
  if (
    action === 'Updated' ||
    action === 'Modified' ||
    row.review?.decision === 'Updated' ||
    row.review?.decision === 'Modified'
  ) {
    return 'Modified';
  }
  if (row.review?.decision === 'New') return 'New';
  return action;
}

export function actionableRows(sheets, reviewRows) {
  const reviewByRow = new Map(
    (reviewRows || []).map((row) => [`${row.entityType}:${row.sheetName}:${row.sourceRowNumber}`, row]),
  );
  return (sheets || []).flatMap((sheet) =>
    (sheet.rows || []).flatMap((row) => {
      const review = reviewByRow.get(`${sheet.entityType}:${sheet.sheetName}:${row.sourceRowNumber}`);
      const action = getReviewAction({ ...row, review });
      if (
        !review ||
        !ACTIONABLE_REVIEW_DECISIONS.has(review.decision) ||
        !ACTIONABLE_CONTENT_ACTIONS.has(action) ||
        !row.payloadJson
      ) {
        return [];
      }
      return [
        {
          entityType: sheet.entityType,
          action,
          targetEntityId: row.targetEntityId || 0,
          rowKey: row.rowKey || '',
          sourceRowNumber: row.sourceRowNumber || 0,
          payloadJson: row.payloadJson,
          changedFields: row.changedFields || {},
        },
      ];
    }),
  );
}

export function getReviewStatus(row, tr) {
  if (ACTIONABLE_REVIEW_DECISIONS.has(row.review?.decision)) {
    return tr(getReviewAction(row) === 'Modified' ? 'Cập nhật' : 'Mới');
  }
  if (row.review?.decision === 'Exists' || row.review?.decision === 'Unchanged') return tr('Không thay đổi');
  if (row.review?.decision === 'Pending') return tr('Đang chờ duyệt');
  if (row.review?.decision === 'Draft') return tr('Đã lưu nháp');
  if (row.review?.decision === 'DuplicateInZip') return tr('Trùng trong ZIP');
  if (row.review?.decision === 'Invalid') return tr('Cần sửa');
  return tr('Chưa đủ điều kiện');
}

export function getReviewTone(row) {
  if (ACTIONABLE_REVIEW_DECISIONS.has(row.review?.decision)) {
    return getReviewAction(row) === 'Modified' ? 'warning' : 'success';
  }
  if (row.review?.decision === 'Exists' || row.review?.decision === 'Unchanged') return 'neutral';
  if (row.review?.decision === 'Pending' || row.review?.decision === 'Draft') return 'warning';
  if (row.review?.decision === 'DuplicateInZip' || row.review?.decision === 'Invalid') return 'danger';
  return 'neutral';
}

export function getRowCategory(row) {
  if (ACTIONABLE_REVIEW_DECISIONS.has(row.review?.decision)) {
    return getReviewAction(row) === 'Modified' ? 'updated' : 'new';
  }
  if (row.review?.decision === 'Exists' || row.review?.decision === 'Unchanged') return 'unchanged';
  if (row.review?.decision === 'Pending' || row.review?.decision === 'Draft') return 'pending';
  if (row.review?.decision === 'DuplicateInZip' || row.review?.decision === 'Invalid') return 'blocked';
  return 'other';
}

export const SORT_PRIORITY = {
  'new-first': { new: 0, updated: 1, blocked: 2, pending: 3, unchanged: 4, other: 5 },
  'updated-first': { updated: 0, new: 1, blocked: 2, pending: 3, unchanged: 4, other: 5 },
  'blocked-first': { blocked: 0, updated: 1, new: 2, pending: 3, unchanged: 4, other: 5 },
};

export const FIELD_LABELS = {
  character: 'Chữ Hán',
  meaning: 'Nghĩa tiếng Việt',
  sinovietnamese: 'Âm Hán Việt',
  onyomi: 'Âm On',
  kunyomi: 'Âm Kun',
  strokecount: 'Số nét',
  strokeorderimageurl: 'Thứ tự nét viết',
  certificatelevelcode: 'Cấp độ',
  certificatelevelid: 'Cấp độ',
  lessontitle: 'Bài học',
  word: 'Từ vựng',
  reading: 'Cách đọc',
  examplesentence: 'Câu ví dụ',
  examplesentencemeaning: 'Nghĩa câu ví dụ',
  audiourl: 'Tệp âm thanh',
  imageurl: 'Hình ảnh',
  title: 'Tiêu đề',
  structure: 'Cấu trúc',
  usagenotes: 'Cách dùng',
  description: 'Mô tả',
  languageskillname: 'Kỹ năng',
  languageskillcode: 'Kỹ năng',
  sortorder: 'Thứ tự',
  topictitle: 'Chủ đề',
  topicdescription: 'Mô tả chủ đề',
  mocktesttitle: 'Tên đề thi thử',
  mocktestdescription: 'Mô tả đề thi thử',
  timelimitminutes: 'Thời gian làm bài (phút)',
  exercisetitle: 'Tên bài tập',
  exercisedescription: 'Mô tả bài tập',
  exercisesortorder: 'Thứ tự bài tập',
};

export function formatFieldLabel(key, tr) {
  const normalized = String(key || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const mapped = FIELD_LABELS[normalized];
  return mapped ? tr(mapped) : key;
}

export function splitChange(text) {
  if (!text || typeof text !== 'string') return { from: '', to: String(text ?? '') };
  const idx = text.indexOf(' → ');
  return idx === -1 ? { from: '', to: text } : { from: text.slice(0, idx), to: text.slice(idx + 3) };
}

export function getRowFields(row) {
  const parsed = row?.parsedFields && typeof row.parsedFields === 'object' ? row.parsedFields : {};
  if (Object.keys(parsed).length > 0) return parsed;
  if (typeof row?.payloadJson === 'string' && row.payloadJson.trim()) {
    try {
      const payload = JSON.parse(row.payloadJson);
      if (payload && typeof payload === 'object') {
        return Object.fromEntries(
          Object.entries(payload).filter(([, value]) =>
            value !== null && value !== undefined && typeof value !== 'object' && String(value).trim() !== '',
          ),
        );
      }
    } catch {
      return {};
    }
  }
  return {};
}

export function getInlinePreviewPairs(row) {
  const fields = getRowFields(row);
  const preferredKeys = ['meaning', 'reading', 'structure', 'description', 'examplesentence', 'topictitle', 'lessontitle'];
  const byLower = Object.entries(fields).reduce((acc, [key, value]) => {
    if (value !== null && value !== undefined && String(value).trim() !== '') {
      acc[key.toLowerCase().replace(/[^a-z0-9]/g, '')] = [key, String(value).trim()];
    }
    return acc;
  }, {});
  const picked = [];
  for (const key of preferredKeys) {
    if (byLower[key]) picked.push(byLower[key]);
    if (picked.length >= 2) break;
  }
  return picked;
}

export function isMediaUrlField(key, value) {
  if (typeof value !== 'string' || !/^https?:\/\/|^\//i.test(value.trim())) return null;
  const lower = String(key || '').toLowerCase();
  if (lower.includes('image') || /\.(png|jpe?g|webp|gif)(\?|$)/i.test(value)) return 'image';
  if (lower.includes('audio') || /\.mp3(\?|$)/i.test(value)) return 'audio';
  return null;
}

export function getZipOrderPriority(fileName) {
  const lower = String(fileName || '').toLowerCase();
  if (/lesson|bai[_ -]?hoc|topic/.test(lower) && !/practice|exercise/.test(lower)) return 0;
  if (/vocab|kanji|grammar|tu[_ -]?vung|han[_ -]?tu|ngu[_ -]?phap/.test(lower)) return 1;
  if (/practice|exercise|luyen[_ -]?tap/.test(lower)) return 2;
  if (/mock|placement|exam|de[_ -]?thi/.test(lower)) return 3;
  return 4;
}

export function formatFileSizeMb(bytes) {
  const mb = (Number(bytes) || 0) / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round((Number(bytes) || 0) / 1024))} KB`;
}
