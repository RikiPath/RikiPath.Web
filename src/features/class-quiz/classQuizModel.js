import { formatDate, formatTime24 } from '@/utils/dateTimeFormat.js';

/** Learner/Mentor quiz status (Backend enum) → shared Badge tone. Sakura = in progress, never green for "new". */
export const QUIZ_STATUS_META = Object.freeze({
  NotStarted: { label: 'Chưa làm', tone: 'neutral' },
  InProgress: { label: 'Đang làm', tone: 'brand' },
  Completed: { label: 'Đã hoàn thành', tone: 'success' },
  Overdue: { label: 'Quá hạn', tone: 'danger' },
});

export const QUIZ_LIST_STATUS_META = Object.freeze({
  Open: { label: 'Đang mở', tone: 'brand' },
  Closed: { label: 'Đã đóng', tone: 'neutral' },
});

export const QUIZ_SKILLS = Object.freeze(['vocabulary', 'grammar', 'reading', 'listening']);

export function quizStatusMeta(status) {
  return QUIZ_STATUS_META[status] || QUIZ_STATUS_META.NotStarted;
}

/** `HH:mm - dd/MM/yyyy` (24-hour, Asia/Ho_Chi_Minh). */
export function formatQuizDateTime(value) {
  if (!value || !formatDate(value)) return '—';
  return `${formatTime24(value)} - ${formatDate(value)}`;
}

export function formatDuration(seconds, trf) {
  const s = Math.max(0, Number(seconds) || 0);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return m > 0 ? trf('{0} phút {1} giây', { 0: m, 1: r }) : trf('{0} giây', { 0: r });
}

export function quizPath(assignmentId) {
  return `/class-quizzes/${assignmentId}`;
}

export function quizResultPath(assignmentId) {
  return `/class-quizzes/${assignmentId}/result`;
}

/** Ordered counts per skill from the editable draft list (bank + Mentor-authored questions). */
export function draftSkillCounts(items) {
  const counts = {};
  for (const item of items) counts[item.skillCode] = (counts[item.skillCode] || 0) + 1;
  return QUIZ_SKILLS.filter((s) => counts[s]).map((s) => ({ skillCode: s, questionCount: counts[s] }));
}

/** Same encoding as the Backend structure key (skill:count, sorted by skill code). */
export function structureOf(skillCounts) {
  return [...skillCounts]
    .sort((a, b) => (a.skillCode < b.skillCode ? -1 : 1))
    .map((s) => `${s.skillCode}:${s.questionCount}`)
    .join(',');
}

/** Client-side checks mirroring the Backend validation (the Backend stays authoritative). */
export function validateCustomQuestion(q) {
  const options = (q.options || []).map((o) => o.trim());
  if (!q.skillCode) return 'Chọn kỹ năng.';
  if (!q.content?.trim()) return 'Nhập nội dung câu hỏi.';
  if (options.length < 2 || options.some((o) => !o)) return 'Cần ít nhất 2 phương án và không để trống phương án.';
  if (new Set(options.map((o) => o.toLowerCase())).size !== options.length) return 'Các phương án không được trùng nhau.';
  if (!(q.correctIndex >= 0 && q.correctIndex < options.length)) return 'Chọn đáp án đúng.';
  if (q.skillCode === 'listening' && !/^(https?:\/\/|\/)/i.test(q.audioUrl?.trim() || '')) return 'Câu Nghe hiểu cần đường dẫn audio hợp lệ.';
  return null;
}
