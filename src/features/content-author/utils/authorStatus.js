import { translateText } from '@/locales/locale.js';
import {
  formatContentEntityLabel,
  formatQuestionTypeLabel,
  formatSkillNameLabel,
} from '@/utils/terminology.js';
import { SKILL_TEMPLATES } from './canonicalQuestionTemplates.js';

/**
 * Simplified 3-status Content Author lifecycle metadata (PendingReview, Approved, ChangesRequested)
 * plus contextual exceptions (legacy unsubmitted items and revoked items).
 */
export const AUTHOR_STATUS_META = {
  Draft: { tone: 'neutral', label: 'Chưa gửi duyệt', style: 'bg-rp-muted text-rp-text-2' },
  0: { tone: 'neutral', label: 'Chưa gửi duyệt', style: 'bg-rp-muted text-rp-text-2' },
  PendingReview: { tone: 'warning', label: 'Chờ duyệt', style: 'bg-rp-warning-bg text-rp-warning' },
  PendingApproval: { tone: 'warning', label: 'Chờ duyệt', style: 'bg-rp-warning-bg text-rp-warning' },
  Pending: { tone: 'warning', label: 'Chờ duyệt', style: 'bg-rp-warning-bg text-rp-warning' },
  1: { tone: 'warning', label: 'Chờ duyệt', style: 'bg-rp-warning-bg text-rp-warning' },
  InReview: { tone: 'warning', label: 'Chờ duyệt', style: 'bg-rp-warning-bg text-rp-warning' },
  UnderReview: { tone: 'warning', label: 'Chờ duyệt', style: 'bg-rp-warning-bg text-rp-warning' },
  ChangesRequested: { tone: 'danger', label: 'Cần chỉnh sửa', style: 'bg-rp-danger-bg text-rp-danger' },
  NeedsRevision: { tone: 'danger', label: 'Cần chỉnh sửa', style: 'bg-rp-danger-bg text-rp-danger' },
  Rejected: { tone: 'danger', label: 'Cần chỉnh sửa', style: 'bg-rp-danger-bg text-rp-danger' },
  3: { tone: 'danger', label: 'Cần chỉnh sửa', style: 'bg-rp-danger-bg text-rp-danger' },
  Approved: { tone: 'success', label: 'Đã duyệt', style: 'bg-rp-success-bg text-rp-success' },
  Published: { tone: 'success', label: 'Đã duyệt', style: 'bg-rp-success-bg text-rp-success' },
  2: { tone: 'success', label: 'Đã duyệt', style: 'bg-rp-success-bg text-rp-success' },
  Unpublished: { tone: 'neutral', label: 'Ngừng xuất bản', style: 'bg-rp-muted text-rp-text-2' },
  4: { tone: 'neutral', label: 'Ngừng xuất bản', style: 'bg-rp-muted text-rp-text-2' },
  Archived: { tone: 'neutral', label: 'Ngừng xuất bản', style: 'bg-rp-muted text-rp-text-2' },
};

export const PRIMARY_AUTHOR_STATUS_OPTIONS = [
  { value: 'ALL', label: 'Tất cả' },
  { value: 'PendingReview', label: 'Chờ duyệt' },
  { value: 'Approved', label: 'Đã duyệt' },
  { value: 'ChangesRequested', label: 'Cần chỉnh sửa' },
];

export function matchesAuthorStatusFilter(status, filterValue) {
  if (!filterValue || filterValue === 'ALL') return true;
  const raw = String(status ?? '').trim().toLowerCase();
  const target = String(filterValue).trim().toLowerCase();
  if (target === 'approved' || target === 'published') {
    return raw === 'approved' || raw === 'published' || raw === '2';
  }
  if (target === 'pendingreview' || target === 'pending') {
    return raw === 'pendingreview' || raw === 'pendingapproval' || raw === 'pending' || raw === 'inreview' || raw === 'underreview' || raw === '1';
  }
  if (target === 'changesrequested' || target === 'rejected') {
    return raw === 'changesrequested' || raw === 'needsrevision' || raw === 'rejected' || raw === '3';
  }
  if (target === 'draft') {
    return raw === 'draft' || raw === '0';
  }
  if (target === 'unpublished') {
    return raw === 'unpublished' || raw === '4' || raw === 'archived';
  }
  return raw === target;
}

export function isAuthorNeedsRevisionStatus(status) {
  return matchesAuthorStatusFilter(status, 'ChangesRequested');
}

export function isAuthorApprovedStatus(status) {
  return matchesAuthorStatusFilter(status, 'Approved');
}

export function isAuthorPendingStatus(status) {
  return matchesAuthorStatusFilter(status, 'PendingReview');
}

const AUTHOR_STATUS_LOOKUP_LOWER = Object.fromEntries(
  Object.entries(AUTHOR_STATUS_META).map(([key, value]) => [String(key).toLowerCase(), value]),
);

export function getAuthorStatusMeta(status) {
  if (status === null || status === undefined || status === '') {
    return AUTHOR_STATUS_META.Draft;
  }
  const direct = AUTHOR_STATUS_META[status];
  if (direct) return direct;
  const normalized = String(status).trim().toLowerCase();
  return AUTHOR_STATUS_LOOKUP_LOWER[normalized] || { tone: 'neutral', label: 'Đang cập nhật', style: 'bg-rp-muted text-rp-text-2' };
}

const CONTENT_TYPE_LABELS = {
  Lesson: 'Bài học',
  Vocabulary: 'Từ vựng',
  Kanji: 'Hán tự',
  Grammar: 'Ngữ pháp',
  PracticeExercise: 'Bài tập luyện tập',
  PracticeSet: 'Bộ đề luyện tập',
  MixedPractice: 'Bộ luyện tập tổng hợp',
  MockTest: 'Đề thi thử JLPT',
  FullMockTest: 'Đề thi thử JLPT',
  QuestionBank: 'Câu hỏi',
  Passage: 'Bài đọc & Bài nghe',
  SrsCardTemplate: 'Thẻ ôn tập',
};

export function formatContentTypeLabel(type, tr = translateText) {
  if (!type) return '—';
  const raw = String(type).trim();
  const mapped = CONTENT_TYPE_LABELS[raw];
  if (mapped) return tr(mapped);
  return formatContentEntityLabel(raw, tr);
}

const SOURCE_TYPE_LABELS = {
  Manual: 'Biên soạn thủ công',
  AiAssisted: 'Có hỗ trợ AI',
  Excel: 'Nhập từ bảng tính Excel',
  ExcelImport: 'Nhập từ bảng tính Excel',
  Json: 'Nhập từ tệp cấu trúc',
  JsonImport: 'Nhập từ tệp cấu trúc',
  Pdf: 'Nhập từ tài liệu PDF',
  PdfImport: 'Nhập từ tài liệu PDF',
  Word: 'Nhập từ tài liệu Word',
  WordImport: 'Nhập từ tài liệu Word',
  Zip: 'Nhập từ gói tài liệu',
};

export function formatSourceTypeLabel(source, tr = translateText) {
  if (!source) return tr('Biên soạn thủ công');
  const raw = String(source).trim();
  const mapped = SOURCE_TYPE_LABELS[raw];
  return tr(mapped || 'Biên soạn thủ công');
}

const TEMPLATE_KIND_LABELS = {
  ...Object.fromEntries(
    Object.values(SKILL_TEMPLATES)
      .flat()
      .map((item) => [item.value, item.label]),
  ),
  GrammarOrdering: 'Ngữ pháp · Sắp xếp thứ tự câu',
  ReadingPassageMcq: 'Đọc hiểu · Đoạn văn & Câu hỏi',
  ListeningAudioMcq: 'Nghe hiểu · Âm thanh & Trắc nghiệm',
  ListeningVisualMcq: 'Nghe hiểu · Trắc nghiệm có hình ảnh',
  SingleChoice: 'Trắc nghiệm một đáp án',
  MultipleChoice: 'Trắc nghiệm 4 lựa chọn',
  Ordering: 'Sắp xếp thứ tự câu',
  FillBlank: 'Điền vào chỗ trống',
  FillInTheBlank: 'Điền vào chỗ trống',
  ReadingMultipleChoice: 'Đọc hiểu trắc nghiệm',
  ListeningMultipleChoice: 'Nghe hiểu trắc nghiệm',
  VisualMultipleChoice: 'Trắc nghiệm hình ảnh',
  TrueFalse: 'Đúng / Sai',
};

export function formatTemplateKindLabel(kind, tr = translateText) {
  if (!kind) return '—';
  const raw = String(kind).trim();
  const mapped = TEMPLATE_KIND_LABELS[raw];
  if (mapped) return tr(mapped);
  return formatQuestionTypeLabel(raw, tr);
}

const EXAM_KIND_LABELS = {
  PracticeSet: 'Bộ đề luyện tập',
  MixedPractice: 'Bộ luyện tập tổng hợp',
  FullMockTest: 'Đề thi thử JLPT',
  MockTest: 'Đề thi thử JLPT',
  SkillPractice: 'Bộ đề theo kỹ năng',
};

export function formatExamKindLabel(kind, tr = translateText) {
  if (!kind) return '—';
  const raw = String(kind).trim();
  return tr(EXAM_KIND_LABELS[raw] || 'Bộ đề luyện tập');
}

export function formatSkillLabel(skill, tr = translateText) {
  return formatSkillNameLabel(skill, tr);
}

export function formatDisplayTitle(title, tr = translateText) {
  const cleaned = typeof title === 'string' ? title.trim() : '';
  return cleaned || tr('Chưa đặt tên');
}

export function resolveAuthorEditRoute(item) {
  const manualId = item?.id ?? item?.targetEntityId;
  const targetId = item?.targetEntityId;
  switch (item?.entityType) {
    case 'Vocabulary':
      return manualId ? `/vocabulary-editor?editId=${encodeURIComponent(manualId)}` : '/vocabulary-editor';
    case 'Kanji':
      return manualId ? `/kanji-editor?editId=${encodeURIComponent(manualId)}` : '/kanji-editor';
    case 'Grammar':
      return manualId ? `/content-library?editId=${encodeURIComponent(manualId)}` : '/content-library';
    case 'Lesson':
      return manualId ? `/lesson-cms?editId=${encodeURIComponent(manualId)}` : '/lesson-cms';
    case 'PracticeExercise':
      return manualId
        ? `/practice-builder?source=lesson-exercise&editId=${encodeURIComponent(manualId)}`
        : '/practice-builder';
    case 'PracticeSet':
    case 'MixedPractice':
      return targetId ? `/practice-builder?editId=${encodeURIComponent(targetId)}` : '/practice-builder';
    case 'MockTest':
      return targetId ? `/exam-builder?editId=${encodeURIComponent(targetId)}` : '/exam-builder';
    default:
      return '/author-dashboard/';
  }
}
