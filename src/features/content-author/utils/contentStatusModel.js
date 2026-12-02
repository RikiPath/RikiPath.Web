import { translateText } from '@/locales/locale.js';

/**
 * Shared Content Author status & Vietnamese domain terminology helpers.
 * Keeps Approved ("Đã duyệt") strictly distinct from Published ("Đã xuất bản"),
 * and aligns tones with STATUS_COLOR_MATRIX.md and AdminStatusBadge.
 */
export const CONTENT_STATUS_META = Object.freeze({
  Draft: { label: 'Bản nháp', tone: 'neutral' },
  PendingReview: { label: 'Chờ duyệt', tone: 'warning' },
  Pending: { label: 'Chờ duyệt', tone: 'warning' },
  ChangesRequested: { label: 'Cần chỉnh sửa', tone: 'orange' },
  NeedsRevision: { label: 'Cần chỉnh sửa', tone: 'orange' },
  Approved: { label: 'Đã duyệt', tone: 'info' },
  Published: { label: 'Đã xuất bản', tone: 'success' },
  Unpublished: { label: 'Ngừng sử dụng', tone: 'neutral' },
  Rejected: { label: 'Từ chối', tone: 'danger' },
  Archived: { label: 'Đã lưu trữ', tone: 'neutral' },
});

const STATUS_BY_NUMERIC = {
  0: 'Draft',
  1: 'PendingReview',
  2: 'Published',
  3: 'Rejected',
  4: 'Unpublished',
  5: 'ChangesRequested',
  6: 'Approved',
};

export function normalizeContentStatus(raw) {
  if (raw == null || raw === '') return 'Draft';
  if (typeof raw === 'number' && STATUS_BY_NUMERIC[raw]) return STATUS_BY_NUMERIC[raw];
  const str = String(raw).trim();
  if (/^\d+$/.test(str) && STATUS_BY_NUMERIC[Number(str)]) return STATUS_BY_NUMERIC[Number(str)];
  return str;
}

export function getContentStatusMeta(raw) {
  const key = normalizeContentStatus(raw);
  return CONTENT_STATUS_META[key] || { label: 'Bản nháp', tone: 'neutral' };
}

export const SKILL_VI_LABELS = Object.freeze({
  Vocabulary: 'Từ vựng',
  VOCABULARY: 'Từ vựng',
  Kanji: 'Hán tự',
  KANJI: 'Hán tự',
  Grammar: 'Ngữ pháp',
  GRAMMAR: 'Ngữ pháp',
  Reading: 'Đọc hiểu',
  READING: 'Đọc hiểu',
  Listening: 'Nghe hiểu',
  LISTENING: 'Nghe hiểu',
  Kaiwa: 'Hội thoại',
  KAIWA: 'Hội thoại',
  Speaking: 'Hội thoại',
  Kana: 'Bảng chữ Kana',
  KANA: 'Bảng chữ Kana',
  Mixed: 'Tổng hợp',
  MIXED: 'Tổng hợp',
  Integrated: 'Tổng hợp liên kỹ năng',
  INTEGRATED_PRACTICE: 'Tổng hợp liên kỹ năng',
  VOCABULARY_EXPANSION: 'Mở rộng từ vựng',
});

export function formatSkillLabel(skill, tr = translateText) {
  if (!skill) return '—';
  const raw = String(skill).trim();
  const mapped = SKILL_VI_LABELS[raw];
  return tr(mapped || raw);
}

export const SOURCE_TYPE_VI_LABELS = Object.freeze({
  Manual: 'Biên soạn thủ công',
  AiAssisted: 'Hỗ trợ AI',
  Excel: 'Nhập Excel',
  Json: 'Nhập JSON',
  Pdf: 'Nhập PDF',
  Zip: 'Nhập gói nén',
  CurriculumV2: 'Gói giáo trình chuẩn',
});

export function formatSourceTypeLabel(source, tr = translateText) {
  if (!source) return tr('Biên soạn thủ công');
  const raw = String(source).trim();
  const mapped = SOURCE_TYPE_VI_LABELS[raw];
  return tr(mapped || raw);
}

export const ENTITY_TYPE_VI_LABELS = Object.freeze({
  Vocabulary: 'Từ vựng',
  Kanji: 'Hán tự',
  Grammar: 'Ngữ pháp',
  GrammarPattern: 'Ngữ pháp',
  Topic: 'Chủ đề / Chương học',
  Lesson: 'Bài học',
  PracticeExercise: 'Bài luyện tập',
  PracticeSet: 'Bộ đề luyện tập',
  MockTest: 'Đề thi thử JLPT',
  FullMockTest: 'Đề thi thử JLPT',
  QuestionBank: 'Câu hỏi ngân hàng',
  MockQuestion: 'Câu hỏi',
  Passage: 'Đoạn đọc / Nhóm nghe',
  ContentPassage: 'Đoạn đọc / Nhóm nghe',
  SrsCardTemplate: 'Thẻ mẫu SRS',
});

export function formatEntityTypeLabel(entity, tr = translateText) {
  if (!entity) return '—';
  const raw = String(entity).trim();
  const mapped = ENTITY_TYPE_VI_LABELS[raw];
  return tr(mapped || raw);
}

export const TEMPLATE_KIND_VI_LABELS = Object.freeze({
  VocabMeaning: 'Trắc nghiệm nghĩa từ vựng',
  VocabReading: 'Trắc nghiệm cách đọc từ vựng',
  VocabContextFill: 'Điền từ theo ngữ cảnh',
  VocabUsage: 'Cách dùng từ vựng',
  KanjiReading: 'Trắc nghiệm âm đọc Kanji',
  KanjiMeaning: 'Trắc nghiệm nghĩa Kanji',
  KanjiContextSelect: 'Chọn Kanji theo ngữ cảnh',
  GrammarMultipleChoice: 'Trắc nghiệm ngữ pháp',
  GrammarFillBlank: 'Điền mẫu ngữ pháp',
  GrammarOrdering: 'Sắp xếp câu ngữ pháp',
  ReadingPassageMcq: 'Đọc hiểu theo đoạn văn',
  ListeningAudioMcq: 'Nghe hiểu qua tệp âm thanh',
  ListeningVisualMcq: 'Nghe hiểu kết hợp hình ảnh',
});

export function formatTemplateKindLabel(kind, tr = translateText) {
  if (!kind) return '—';
  const raw = String(kind).trim();
  const mapped = TEMPLATE_KIND_VI_LABELS[raw];
  return tr(mapped || raw);
}

export const QUESTION_TYPE_VI_LABELS = Object.freeze({
  SingleChoice: 'Chọn một đáp án',
  MultipleChoice: 'Trắc nghiệm nhiều lựa chọn',
  FillBlank: 'Điền vào chỗ trống',
  Ordering: 'Sắp xếp thứ tự câu',
  VisualMultipleChoice: 'Trắc nghiệm hình ảnh',
  SentenceOrdering: 'Sắp xếp câu',
  ReadingComprehension: 'Đọc hiểu',
  Listening: 'Nghe hiểu',
});

export function formatQuestionTypeLabel(qType, tr = translateText) {
  if (!qType) return tr('Chọn một đáp án');
  const raw = String(qType).trim();
  return tr(QUESTION_TYPE_VI_LABELS[raw] || raw);
}
