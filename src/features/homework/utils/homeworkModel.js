import { translateTemplate, translateText } from '@/locales/locale.js';
// Class homework rules (Web side of HomeworkService). Pure functions, no JSX.
// Homework = digitised paper homework: Mentor gives content and/or documents, learners answer in text or files,
// the Mentor grades manually (AI is optional) and publishes one official score (0–10) + feedback.

export const HOMEWORK_FILE_MAX_BYTES = 10 * 1024 * 1024;
export const HOMEWORK_DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
// Accepted by the private storage: images, PDF and Word DOCX (legacy binary .doc is rejected for safety).
export const HOMEWORK_FILE_TYPES = ['image/png', 'image/jpeg', 'application/pdf', HOMEWORK_DOCX_TYPE, '.docx'];
// Count limits only bound one request (10 × 10 MB); mirrors Backend MaxHomework*Files.
export const HOMEWORK_ATTACHMENT_MAX_FILES = 10;
export const HOMEWORK_SUBMISSION_MAX_FILES = 10;
export const HOMEWORK_FEEDBACK_MAX = 2000;
export const HOMEWORK_INSTRUCTIONS_MAX = 10000;
export const HOMEWORK_ANSWER_GUIDE_MAX = 10000;
export const AI_DRAFT_UNAVAILABLE_CODE = 'HOMEWORK_AI_DRAFT_UNAVAILABLE';
export const SUBMISSION_CHANGED_CODE = 'HOMEWORK_SUBMISSION_CHANGED';

// Backward-compatible names used by older imports.
export const HOMEWORK_SCAN_MAX_BYTES = HOMEWORK_FILE_MAX_BYTES;
export const HOMEWORK_SCAN_TYPES = HOMEWORK_FILE_TYPES;

/* ------------------------------------------------------------------ Score scale
 * Official scores are shown and entered on 0–10. Storage keeps the historical 0–100 scale (score100 = score10 × 10),
 * so grades published before this change and every Backend consumer (reports, competency) stay correct.
 */
export const HOMEWORK_SCORE_MAX = 10;

export function scoreTo10(score100) {
  if (score100 == null || score100 === '') return null;
  const value = Number(score100);
  return Number.isFinite(value) ? Math.round(value * 10) / 100 : null;
}

export function formatHomeworkScore(score100) {
  const value = scoreTo10(score100);
  if (value == null) return '—';
  return `${Number(value.toFixed(2))}/10`;
}

/** Optional score 0–10 (decimals allowed, 0 is valid) when includeScore !== false + non-empty feedback. Returns the 0–100 payload the API stores. */
export function buildGradePayload(draft = {}, { expectedRevision, questionReviews, corrections } = {}) {
  const feedback = String(draft.feedback ?? '').trim();
  const includeScore = draft.includeScore !== false;
  let score100 = null;
  if (includeScore) {
    const raw = typeof draft.score === 'string' ? draft.score.trim().replace(',', '.') : draft.score;
    const score10 = raw === '' || raw == null ? NaN : Number(raw);
    if (!Number.isFinite(score10) || score10 < 0 || score10 > HOMEWORK_SCORE_MAX) {
      return { error: translateText('Nhập điểm từ 0 đến 10 trước khi công bố.') };
    }
    if (Math.abs(Math.round(score10 * 100) - score10 * 100) > 1e-6) {
      return { error: translateText('Điểm chỉ dùng tối đa 2 chữ số thập phân.') };
    }
    score100 = Math.round(score10 * 1000) / 100;
  }
  if (!feedback) return { error: translateText('Vui lòng nhập nhận xét trước khi công bố cho học viên.') };
  if (feedback.length > HOMEWORK_FEEDBACK_MAX) return { error: translateTemplate('Nhận xét tối đa {0} ký tự.', { 0: HOMEWORK_FEEDBACK_MAX }) };
  return {
    payload: {
      // Class homework has no pass mark: never send Đạt/Chưa đạt.
      passed: null,
      score: score100,
      feedback,
      publishAiDraft: false,
      expectedRevision: expectedRevision ?? null,
      questionReviews: Array.isArray(questionReviews) ? questionReviews : [],
      corrections: Array.isArray(corrections) ? corrections : [],
    },
  };
}

/** AI unavailable is an expected outcome: the reason is stored and the Mentor grades manually. */
export function isAiDraftUnavailable(info) {
  return info?.code === AI_DRAFT_UNAVAILABLE_CODE || (info?.status === 503 && !info?.code);
}

export function aiDraftNotice(result) {
  return result?.available === false
    ? translateTemplate('AI chưa tạo được gợi ý: {0}. Bạn vẫn có thể chấm trực tiếp.', { 0: result.reason || translateText('dịch vụ tạm thời gián đoạn') })
    : translateText('Đã có gợi ý chấm từ AI.');
}

/* ------------------------------------------------------------------ Legacy formats (read/submit compatibility only)
 * New homework has no type. Homework assigned earlier as online multiple choice or speaking keeps working. */
export const HOMEWORK_AUDIO_MAX_BYTES = 5 * 1024 * 1024;
export const HOMEWORK_AUDIO_TYPES = ['audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/mp4', 'audio/x-m4a', 'audio/webm', '.mp3', '.wav', '.m4a', '.webm'];
export const isLegacyQuizHomework = (item) => item?.assignmentType === 'MultipleChoice' && Array.isArray(item?.questions) && item.questions.length > 0;
export const isLegacySpeakingHomework = (item) => item?.assignmentType === 'Speaking';

/* ------------------------------------------------------------------ Dates & statuses */

export function parseHomeworkDate(value) {
  if (!value) return null;
  const text = String(value);
  const date = new Date(/(?:Z|[+-]\d{2}:\d{2})$/.test(text) ? text : `${text}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Due time has passed (Backend then rejects both new submissions and edits — no late submission). */
export function isHomeworkPastDue(item, nowMs = Date.now()) {
  const due = parseHomeworkDate(item?.dueAt);
  return Boolean(due && due.getTime() <= nowMs);
}

/** "Quá hạn" only applies to learners who never submitted; an on-time submission stays "Đã nộp". */
export function isHomeworkOverdue(item, nowMs = Date.now()) {
  return isHomeworkPastDue(item, nowMs) && !item?.submission && !item?.publishedGrade && item?.status === 'Assigned';
}

/** Learner may submit or edit before the deadline, before the Mentor publishes a grade, and while the class has not completed. */
export function canLearnerSubmitHomework(item, nowMs = Date.now()) {
  return Boolean(item)
    && !item.classCompleted
    && !item.publishedGrade
    && (item.status === 'Assigned' || item.status === 'Submitted')
    && !isHomeworkPastDue(item, nowMs);
}

/**
 * The only four per-learner statuses, shared by Learner, Mentor and Admin (badges, filters, calendar):
 * Chưa nộp · Đã nộp · Đã chấm · Quá hạn. `graded` reflects only the Mentor-published grade.
 */
export function submissionStatusOf(item, nowMs = Date.now()) {
  if (item?.publishedGrade || item?.status === 'Graded') return 'graded';
  if (item?.submission) return 'submitted';
  if (isHomeworkOverdue(item, nowMs)) return 'overdue';
  return 'notSubmitted';
}

// tone keys are shared Badge / ProgressBar tones (no page-level hex).
export const SUBMISSION_STATUS_META = Object.freeze({
  notSubmitted: { id: 'notSubmitted', label: 'Chưa nộp', tone: 'neutral' },
  submitted: { id: 'submitted', label: 'Đã nộp', tone: 'warning' },
  graded: { id: 'graded', label: 'Đã chấm', tone: 'success' },
  overdue: { id: 'overdue', label: 'Quá hạn', tone: 'danger' },
});

export const HOMEWORK_STATUS_FILTERS = Object.freeze([
  { value: 'ALL', label: 'Tất cả' },
  { value: 'notSubmitted', label: 'Chưa nộp' },
  { value: 'submitted', label: 'Đã nộp' },
  { value: 'graded', label: 'Đã chấm' },
  { value: 'overdue', label: 'Quá hạn' },
]);

export function submissionStatusMeta(item, nowMs = Date.now()) {
  return SUBMISSION_STATUS_META[submissionStatusOf(item, nowMs)];
}

/* ------------------------------------------------------------------ Assignment (giao bài) level */

/**
 * Backend stores one HomeworkAssignment row per recipient; rows of one giao bài share CohortAssignmentGroupKey
 * (older individually-assigned rows fall back to title/due/assigned minute).
 */
export function homeworkGroupKey(item) {
  if (item?.cohortAssignmentGroupKey) return `g:${item.cohortAssignmentGroupKey}`;
  const assigned = String(item?.assignedAt || '').slice(0, 16);
  return `i:${item?.cohortId ?? ''}|${item?.title ?? ''}|${item?.dueAt ?? ''}|${assigned}|${item?.assignmentScope ?? ''}`;
}

/**
 * Overall status of a giao bài (does not replace per-learner statuses):
 *   completed — everyone submitted and all published; or past due with ≥1 submission and every submission published.
 *   expired   — past due and still something to grade, or nobody submitted.
 *   open      — otherwise.
 */
export function assignmentStatusOf({ total, submitted, graded, pastDue }) {
  if ((total > 0 && submitted === total && graded === submitted) || (pastDue && submitted > 0 && graded === submitted)) {
    return 'completed';
  }
  return pastDue ? 'expired' : 'open';
}

export const ASSIGNMENT_STATUS_META = Object.freeze({
  open: { id: 'open', label: 'Đang mở', tone: 'brand' },
  expired: { id: 'expired', label: 'Đã hết hạn', tone: 'danger' },
  completed: { id: 'completed', label: 'Đã hoàn thành', tone: 'success' },
});

export function groupHomeworkAssignments(items = [], nowMs = Date.now()) {
  const map = new Map();
  for (const item of items) {
    if (!item) continue;
    const key = homeworkGroupKey(item);
    if (!map.has(key)) map.set(key, { key, items: [] });
    map.get(key).items.push(item);
  }
  return [...map.values()].map((group) => {
    const rows = [...group.items].sort((a, b) => String(a.learnerName || '').localeCompare(String(b.learnerName || ''), 'vi'));
    const head = rows[0];
    const total = rows.length;
    const submitted = rows.filter((row) => row.submission).length;
    // "Đã chấm" counts only published results — never AI drafts or unpublished input.
    const graded = rows.filter((row) => row.publishedGrade || row.status === 'Graded').length;
    const pastDue = isHomeworkPastDue(head, nowMs);
    return {
      key: group.key,
      id: head.id,
      title: head.title,
      instructions: head.instructions,
      answerGuide: head.answerGuide || '',
      cohortId: head.cohortId,
      cohortName: head.cohortName,
      // Completed class: read-only learning records (Backend capability).
      classCompleted: rows.some((row) => row.classCompleted),
      assignmentScope: head.assignmentScope,
      jlptLevel: head.jlptLevel,
      questions: head.questions,
      lessons: head.lessons,
      exercises: head.exercises,
      attachments: Array.isArray(head.attachments) ? head.attachments : [],
      assignedAt: head.assignedAt,
      dueAt: head.dueAt,
      rows,
      total,
      submitted,
      graded,
      pendingGrade: submitted - graded,
      pastDue,
      statusId: assignmentStatusOf({ total, submitted, graded, pastDue }),
    };
  });
}

/**
 * Grading queue of one giao bài: only learners with a real submission (never "Chưa nộp" / "Quá hạn"),
 * learners still waiting for a published result first, then graded ones (review). Name order inside each part.
 */
export function gradingQueueOf(group) {
  const rows = (group?.rows || []).filter((row) => row?.submission);
  const pending = rows.filter((row) => !row.publishedGrade);
  const graded = rows.filter((row) => row.publishedGrade);
  return [...pending, ...graded];
}

/** First learner to open from "Chấm bài (n)": the first pending one, otherwise the first graded one (read-only). */
export function firstGradingItemOf(group) {
  return gradingQueueOf(group)[0] || null;
}

/** Files of one submission in display order (legacy single scan first). */
export function submissionFilesOf(item) {
  const submission = item?.submission;
  if (!submission) return [];
  const files = Array.isArray(submission.files) ? submission.files : [];
  return submission.hasScan
    ? [{ key: 'legacy-scan', fileName: translateText('Tệp bài làm'), contentType: '', legacy: true }, ...files]
    : files;
}

/* Mentor / Admin filters act on the giao bài (assignment), not on one learner's status. "Cần chấm" is a work-queue
 * filter (submitted, not yet published), not an extra homework status. */
export const ASSIGNMENT_STATUS_FILTERS = Object.freeze([
  { value: 'ALL', label: 'Tất cả' },
  { value: 'open', label: 'Đang mở' },
  { value: 'expired', label: 'Đã hết hạn' },
  { value: 'completed', label: 'Đã hoàn thành' },
  { value: 'needsGrading', label: 'Cần chấm' },
]);

export function filterAssignmentsByStatus(items = [], filterId = 'ALL', nowMs = Date.now()) {
  const list = Array.isArray(items) ? items : [];
  if (!filterId || filterId === 'ALL') return list;
  const keep = new Set(groupHomeworkAssignments(list, nowMs)
    .filter((g) => (filterId === 'needsGrading' ? g.pendingGrade > 0 : g.statusId === filterId))
    .map((g) => g.key));
  return list.filter((item) => keep.has(homeworkGroupKey(item)));
}

/**
 * Same filter semantics for every role. Grouped (Mentor/Admin) views keep whole assignments that contain at least one
 * learner in the chosen status, so the submitted/graded counts in the table stay complete.
 */
export function filterHomeworkByStatus(items = [], statusId = 'ALL', { grouped = false, nowMs = Date.now() } = {}) {
  const list = Array.isArray(items) ? items : [];
  if (!statusId || statusId === 'ALL') return list;
  const matches = (item) => submissionStatusOf(item, nowMs) === statusId;
  if (!grouped) return list.filter(matches);
  const keys = new Set(list.filter(matches).map(homeworkGroupKey));
  return list.filter((item) => keys.has(homeworkGroupKey(item)));
}

/** Clipboard images (Ctrl+V) as File objects for upload zones. */
export function filesFromClipboard(event) {
  const items = Array.from(event?.clipboardData?.items || []);
  return items
    .filter((item) => item.kind === 'file' && /^image\/(png|jpeg)$/.test(item.type))
    .map((item, index) => {
      const file = item.getAsFile();
      if (!file) return null;
      const ext = file.type === 'image/png' ? 'png' : 'jpg';
      return new File([file], file.name && file.name !== 'image.png' ? file.name : `anh-dan-${Date.now()}-${index + 1}.${ext}`, { type: file.type });
    })
    .filter(Boolean);
}
