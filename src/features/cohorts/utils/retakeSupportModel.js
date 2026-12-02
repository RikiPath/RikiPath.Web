import { currentIntlTag } from '@/locales/locale.js';

/**
 * Presentation helpers for JLPT retake support. Thresholds, rates and eligibility come from the Backend
 * (`CourseRetakePolicy`); nothing here decides eligibility or hardcodes a threshold.
 */

/** Learner request status → shared Badge tone (success only once approved). */
export const RETAKE_REQUEST_STATUS_META = Object.freeze({
  Pending: { label: 'Chờ xét duyệt', tone: 'warning' },
  Approved: { label: 'Đã phê duyệt', tone: 'success' },
  Rejected: { label: 'Từ chối', tone: 'danger' },
});

const CRITERION_META = Object.freeze({
  Met: { label: 'Đạt', tone: 'success', progressTone: 'success' },
  NotMet: { label: 'Chưa đạt', tone: 'danger', progressTone: 'danger' },
  Undetermined: { label: 'Chưa xác định', tone: 'neutral', progressTone: 'neutral' },
});

export function retakeCriterionMeta(state) {
  return CRITERION_META[state] || CRITERION_META.Undetermined;
}

/** "≥ 90%" — always the inclusive operator used by the Backend. */
export function formatThreshold(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return `≥ ${n.toLocaleString(currentIntlTag(), { maximumFractionDigits: 2 })}%`;
}

/** Pending or approved request is the one in progress; a rejected one allows a new request. */
export function activeRetakeRequest(requests = []) {
  return requests.find((r) => r.status === 'Pending') || requests.find((r) => r.status === 'Approved') || null;
}

/** Entry point is offered after the course is completed when the pinned policy applies, or when requests exist. */
export function showRetakeSupportEntry(course) {
  if (!course) return false;
  if ((course.requests || []).length > 0) return true;
  const status = course.eligibility?.status;
  return course.status === 'Completed' && Boolean(status) && status !== 'PolicyDisabled' && status !== 'RetakeCourse'
    && status !== 'CourseNotCompleted';
}

const PLAN_FIELDS = [
  ['goal', 'Mục tiêu củng cố'],
  ['focusSkills', 'Kỹ năng trọng tâm'],
  ['content', 'Nội dung ôn tập'],
  ['materials', 'Tài liệu / bài luyện tập đề xuất'],
  ['timeline', 'Thời gian thực hiện dự kiến'],
  ['guidance', 'Hướng dẫn dành cho học viên'],
];

export const SKILL_LABELS = Object.freeze({
  vocabulary: 'Từ vựng',
  grammar: 'Ngữ pháp',
  reading: 'Đọc hiểu',
  listening: 'Nghe hiểu',
});

/** Mentor plan stored as JSON v1 (structured) or legacy free text. Returns { text } or { rows, data }. */
export function parseSupportPlan(raw, translate = (s) => s) {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed.startsWith('{')) {
    try {
      const data = JSON.parse(trimmed);
      if (data && data.v === 1) {
        const rows = PLAN_FIELDS
          .map(([key, label]) => {
            const value = key === 'focusSkills'
              ? (data.focusSkills || []).map((s) => translate(SKILL_LABELS[s] || s)).join(', ')
              : data[key];
            return value ? { label, value } : null;
          })
          .filter(Boolean);
        return { rows, data };
      }
    } catch {
      // Legacy plans are plain text.
    }
  }
  return { text: trimmed };
}
