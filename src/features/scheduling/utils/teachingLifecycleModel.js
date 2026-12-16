import { parseUtcDate } from '@/utils/vnDateTime.js';

/**
 * Four management class statuses; enrolled-learner visibility is contextual below.
 * Internal phases remain separate from presentation
 * so changing a badge never changes session sequencing, permissions or lifecycle actions.
 * Maps Backend completion/workspace facts + confirmed enrollment + capacity
 * without leaking payment/database technical states (`Active`/`Ready`) into UI status pills.
 */
export const CLASS_LIFECYCLE_STATUSES = Object.freeze([
  { id: 'Recruiting', label: 'Đang tuyển sinh', tone: 'info', dotClass: 'bg-rp-info' },
  { id: 'Open', label: 'Lớp đang mở', tone: 'brand', dotClass: 'bg-rp-brand' },
  { id: 'Completed', label: 'Đã hoàn thành', tone: 'success', dotClass: 'bg-rp-success' },
  { id: 'Cancelled', label: 'Đã hủy lớp', tone: 'danger', dotClass: 'bg-rp-danger' },
]);

const CLASS_DISPLAY_META_BY_ID = Object.freeze(
  Object.fromEntries(CLASS_LIFECYCLE_STATUSES.map((item) => [item.id, item]))
);
const CLASS_META_BY_ID = Object.freeze(
  {
    ...CLASS_DISPLAY_META_BY_ID,
    Closed: { id: 'Closed', label: '', tone: 'neutral', dotClass: 'bg-rp-text-muted' },
    Full: { ...CLASS_DISPLAY_META_BY_ID.Recruiting, id: 'Full' },
    Upcoming: { ...CLASS_DISPLAY_META_BY_ID.Open, id: 'Upcoming' },
    Teaching: { ...CLASS_DISPLAY_META_BY_ID.Open, id: 'Teaching' },
  }
);

/** Presentation only: planned dates, device time and session progress never open a class. */
export function resolveClassStatusPresentation({
  cohortStatus = '', confirmedEnrolledCount, enrolledCount = 0,
  enrollmentClosedAtUtc, isWorkspaceOpen, isEnrollmentWindowOpen,
} = {}) {
  const status = String(cohortStatus).trim();
  if (status === 'Completed') return CLASS_DISPLAY_META_BY_ID.Completed;
  if (status === 'Cancelled') return CLASS_DISPLAY_META_BY_ID.Cancelled;
  if (['Draft', 'Transferred'].includes(status)) return null;
  const count = Math.max(0, Number(confirmedEnrolledCount ?? enrolledCount) || 0);
  if (isWorkspaceOpen === true || (
    isWorkspaceOpen !== false && Boolean(enrollmentClosedAtUtc) && count > 0
  )) {
    return CLASS_DISPLAY_META_BY_ID.Open;
  }
  // Closed without a ready workspace is an internal reconciliation state, not recruiting/open.
  if (enrollmentClosedAtUtc || isEnrollmentWindowOpen === false) return null;
  if (isEnrollmentWindowOpen !== true && !['Published', 'Recruiting', 'Full'].includes(status)) return null;
  return CLASS_DISPLAY_META_BY_ID.Recruiting;
}

/**
 * Canonical lifecycle phase helpers shared across Learner, Mentor, and Admin views.
 * - `Recruiting` and `Full` (before enrollment window closes) are BOTH Recruitment phase:
 *   schedules are planned ("dự kiến"), no per-session operational badges ("Sắp diễn ra"),
 *   no upcoming-session reminders, no attendance/room join, and excluded from official Work Schedule.
 */
export function isClassInRecruitmentPhase(lifecycleId) {
  return lifecycleId === 'Recruiting' || lifecycleId === 'Full';
}

export function isClassPreStartLifecycle(lifecycleId) {
  return lifecycleId === 'Recruiting' || lifecycleId === 'Full' || lifecycleId === 'Upcoming';
}

export function isClassOperationalForTeaching(lifecycleId) {
  return lifecycleId === 'Teaching' || lifecycleId === 'Completed';
}

export function shouldShowSessionOperationalStatus(lifecycleId) {
  return (
    lifecycleId === 'Upcoming'
    || lifecycleId === 'Teaching'
    || lifecycleId === 'Completed'
    || lifecycleId === 'Cancelled'
  );
}

/**
 * Returns true while a class is still in enrollment window (`Recruiting` or `Full`)
 * and has not yet closed enrollment for confirmed operational start.
 */
export function isPreEnrollmentCloseLifecycle(lifecycleOrId) {
  const id = typeof lifecycleOrId === 'string' ? lifecycleOrId : lifecycleOrId?.id;
  return isClassInRecruitmentPhase(id) || id === 'Closed';
}

/**
 * Resolves the contextual display badge without changing underlying business lifecycle state.
 * Management keeps four statuses; enrolled learners only see recruiting/completed.
 * Hiding a badge never changes the underlying phase or room/workspace capabilities.
 */
export function resolveContextualClassBadge(lifecycle, { context = 'management' } = {}) {
  if (!lifecycle) return null;
  const id = Object.prototype.hasOwnProperty.call(lifecycle, 'displayId') ? lifecycle.displayId : lifecycle.id;
  if (context === 'learner-enrolled') {
    if (id === 'Open' || id === 'Upcoming' || id === 'Teaching') return null;
    if (id === 'Recruiting' || id === 'Full') {
      return { ...CLASS_DISPLAY_META_BY_ID.Recruiting, label: 'Chờ khai giảng' };
    }
  }
  return CLASS_LIFECYCLE_STATUSES.find((status) => status.id === id) || null;
}

const LIFECYCLE_CANCELLED_SESSION_STATUSES = new Set([
  'Cancelled',
  'CancelledByMentor',
  'CancelledByLearner',
  'TransferredOut',
]);

const LIFECYCLE_COMPLETED_SESSION_STATUSES = new Set([
  'Completed',
  'Present',
  'Absent',
  'ExcusedAbsent',
]);

const ATTENDANCE_MARKED_STATUSES = new Set([
  'Present',
  'Absent',
  'ExcusedAbsent',
]);

export function isConfirmedClassEnrollment(course) {
  if (!course) return false;
  if (course.status === 'Cancelled' || course.status === 'PendingPayment' || course.status === 'PaymentExpired' || course.status === 'PaymentFailed' || course.status === 'PaymentReview' || course.status === 'Transferred') {
    return false;
  }
  if (course.paymentStatus && course.paymentStatus !== 'Paid' && course.paymentStatus !== 'PartiallyRefunded') {
    return false;
  }
  return true;
}

/**
 * Computes actual verified course progress from official distinct session numbers
 * (deduplicating makeup attempts and never inferring completion from elapsed time).
 */
export function computeClassProgress(sessions = [], totalSessionsOverride = 0) {
  const list = Array.isArray(sessions) ? sessions : [];
  const officialKeys = new Set();
  const completedKeys = new Set();

  list.forEach((s, idx) => {
    if (!s) return;
    const status = String(s.lifecycleStatus || s.status || '').trim();
    if (LIFECYCLE_CANCELLED_SESSION_STATUSES.has(status)) return;

    const num = Number(s.number ?? s.sessionNumber ?? 0);
    const key = Number.isFinite(num) && num > 0 ? `num:${num}` : `idx:${s.id ?? idx}`;
    officialKeys.add(key);

    if (s.lifecycleStatus != null ? status === 'Completed' : (s.sessionCompleted === true || LIFECYCLE_COMPLETED_SESSION_STATUSES.has(status))) {
      completedKeys.add(key);
    }
  });

  const safeOverride = Math.max(0, Number(totalSessionsOverride) || 0);
  const totalSessions = safeOverride > 0 ? safeOverride : officialKeys.size;
  const completedSessions = totalSessions > 0
    ? Math.min(totalSessions, completedKeys.size)
    : completedKeys.size;
  const percent = totalSessions > 0
    ? Math.min(100, Math.round((completedSessions / totalSessions) * 100))
    : 0;

  return {
    completedSessions,
    totalSessions,
    percent,
  };
}

/** Mentor-selectable attendance results for the class attendance workflow (no Late/Excused for new data). */
export const CLASS_ATTENDANCE_CHOICES = Object.freeze(['Present', 'Absent']);

/** Statuses that block a learner-session from being edited once the class session has ended (locked). */
export function isAttendanceMarked(status) {
  return ATTENDANCE_MARKED_STATUSES.has(String(status || '').trim()) || String(status || '').trim() === 'Completed';
}

/**
 * Participation progress for one learner: sessions confirmed `Present` whose class session has
 * actually ended (attendance locked) divided by the class's valid required sessions.
 * Never counts meeting joins, unmarked sessions, cancelled or rescheduled (replaced) slots.
 */
export function computeParticipationProgress(learnerSessions = [], totalSessions = 0) {
  const list = Array.isArray(learnerSessions) ? learnerSessions : [];
  const latest = new Map();
  list.forEach((s, idx) => {
    if (!s) return;
    const lifecycle = String(s.lifecycleStatus || '').trim();
    if (lifecycle === 'Cancelled' || lifecycle === 'Rescheduled') return;
    const num = Number(s.number ?? 0);
    const key = Number.isFinite(num) && num > 0 ? `num:${num}` : `idx:${s.id ?? idx}`;
    const attempt = Number(s.attempt || 1);
    const prev = latest.get(key);
    if (!prev || attempt >= prev.attempt) latest.set(key, { status: String(s.status || ''), lifecycle, attempt });
  });
  let attended = 0;
  for (const item of latest.values()) {
    // Cohort sessions expose lifecycle; legacy individual courses (no lifecycle) count confirmed Present.
    const locked = item.lifecycle ? item.lifecycle === 'Completed' : true;
    if (locked && item.status === 'Present') attended += 1;
  }
  const total = Math.max(0, Number(totalSessions) || 0);
  const safeAttended = total > 0 ? Math.min(attended, total) : attended;
  return {
    attended: safeAttended,
    total,
    percent: total > 0 ? Math.min(100, Math.round((safeAttended / total) * 100)) : 0,
  };
}

/** Number of valid required class sessions (excludes cancelled and rescheduled/replaced slots). */
export function countRequiredClassSessions(classSessions = [], fallbackTotal = 0) {
  const list = Array.isArray(classSessions) ? classSessions : [];
  const valid = list.filter((s) => {
    const st = String(s?.lifecycleStatus ?? s?.status ?? '').trim();
    return st !== 'Cancelled' && st !== 'Rescheduled';
  }).length;
  return valid > 0 ? valid : Math.max(0, Number(fallbackTotal) || 0);
}

/**
 * Display state of one learner-session attendance result.
 * - `upcoming`: session not started → render "—" (not a learner fault).
 * - `Present` / `Absent` / legacy `ExcusedAbsent`: recorded result (`locked` when the session ended).
 * - `Unmarked`: session in progress and no result saved yet.
 * - `AwaitingSupplement`: session completed but the mentor has not recorded a result.
 */
export function resolveAttendanceDisplay(learnerSession, classLifecycleStatus) {
  const lifecycle = String(classLifecycleStatus ?? learnerSession?.lifecycleStatus ?? '').trim();
  const status = String(learnerSession?.status || '').trim();
  if (lifecycle === 'Cancelled' || status === 'CancelledByMentor') return { id: 'Cancelled', locked: true };
  if (lifecycle === 'Rescheduled') return { id: 'Rescheduled', locked: true };
  // `ExcusedAbsent` / `Late` are legacy results: displayed for history, never offered for new records.
  const recorded = status === 'Present' || status === 'Absent' || status === 'ExcusedAbsent' || status === 'Late';
  if (lifecycle === 'InProgress') return { id: recorded ? status : 'Unmarked', locked: false };
  if (lifecycle === 'Completed') return { id: recorded ? status : 'AwaitingSupplement', locked: recorded };
  if (recorded) return { id: status, locked: true };
  return { id: 'Upcoming', locked: false };
}

/**
 * Computes learner personal attendance ratio strictly over sessions that actually had
 * attendance recorded (`Present` / `Absent` / `ExcusedAbsent`), never dividing by future sessions.
 * Returns `percent: null` when `markedCount === 0` so UI renders "Chưa có điểm danh".
 */
export function computeLearnerAttendance(sessions = []) {
  const list = Array.isArray(sessions) ? sessions : [];
  const latestByLogicalSession = new Map();

  list.forEach((s, idx) => {
    if (!s) return;
    const status = String(s.status || '').trim();
    if (!ATTENDANCE_MARKED_STATUSES.has(status)) return;

    const num = Number(s.number ?? s.sessionNumber ?? 0);
    const key = Number.isFinite(num) && num > 0 ? `num:${num}` : `idx:${s.id ?? idx}`;
    const attempt = Number(s.attempt || 1);
    const prev = latestByLogicalSession.get(key);
    if (!prev || attempt >= prev.attempt) {
      latestByLogicalSession.set(key, { status, attempt });
    }
  });

  let presentCount = 0;
  let absentCount = 0;
  let excusedCount = 0;
  for (const item of latestByLogicalSession.values()) {
    if (item.status === 'Present') presentCount += 1;
    else if (item.status === 'Absent') absentCount += 1;
    else if (item.status === 'ExcusedAbsent') excusedCount += 1;
  }

  const markedCount = presentCount + absentCount + excusedCount;
  return {
    presentCount,
    absentCount,
    excusedCount,
    markedCount,
    percent: markedCount > 0 ? Math.round((presentCount / markedCount) * 100) : null,
  };
}

/**
 * Derives the canonical Class Lifecycle status for a group class (`StudyCohort`):
 * - `Cancelled`: Cohort cancelled per valid cancellation workflow.
 * - `Completed`: Cohort reached official `Completed` status with required official sessions finished.
 * - `Recruiting`: Open/published cohort still within enrollment window.
 * - `Upcoming` ("Sắp diễn ra"): Enrollment closed with >= 1 confirmed learner, awaiting first valid session.
 * - `Teaching` ("Đang học"): >= 1 confirmed learner and first valid session started or completed.
 */
function resolveClassLifecyclePhase({
  cohortStatus = '',
  enrolledCount = 0,
  confirmedEnrolledCount = null,
  capacity = null,
  maxLearners = null,
  startsAt = null,
  enrollmentClosesAtUtc = null,
  enrollmentClosedAtUtc = null,
  isEnrollmentWindowOpen = undefined,
  isWorkScheduleEligible = undefined,
  totalSessions = 0,
  sessions = [],
  enrolledCourses = [],
  nowMs = Date.now(),
} = {}) {
  const normalized = String(cohortStatus || '').trim();
  if (normalized === 'Cancelled') {
    return CLASS_META_BY_ID.Cancelled;
  }

  const progress = computeClassProgress(sessions, totalSessions);

  if (normalized === 'Completed') {
    return CLASS_META_BY_ID.Completed;
  }

  const confirmedCourses = (enrolledCourses || []).filter(isConfirmedClassEnrollment);
  const effectiveConfirmedCount = confirmedEnrolledCount != null
    ? Math.max(Number(confirmedEnrolledCount) || 0, confirmedCourses.length)
    : Math.max(Number(enrolledCount) || 0, confirmedCourses.length);

  if (
    confirmedCourses.length > 0
    && effectiveConfirmedCount > 0
    && confirmedCourses.every((c) => c.status === 'Completed')
    && (progress.totalSessions === 0 || progress.completedSessions >= progress.totalSessions)
  ) {
    return CLASS_META_BY_ID.Completed;
  }

  // Zero confirmed paid learners -> still Recruiting (never falsely "Sắp diễn ra" or "Đang học")
  if (effectiveConfirmedCount < 1) {
    return CLASS_META_BY_ID.Recruiting;
  }

  const list = Array.isArray(sessions) ? sessions : [];
  const validSessions = list.filter(
    (s) => s && !LIFECYCLE_CANCELLED_SESSION_STATUSES.has(String(s.status || '').trim()),
  );
  const validStartTimes = validSessions
    .map((s) => parseUtcDate(s.scheduledAt || s.startTime)?.getTime())
    .filter((ms) => Number.isFinite(ms))
    .sort((a, b) => a - b);

  const fallbackStartDate = startsAt ? parseUtcDate(startsAt) : null;
  const fallbackStartMs = fallbackStartDate ? fallbackStartDate.getTime() : NaN;
  const firstValidStartMs = validStartTimes.length > 0
    ? validStartTimes[0]
    : (list.length === 0 ? fallbackStartMs : NaN);

  const hasLiveSession = validSessions.some(
    (s) => s.lifecycleStatus != null ? s.lifecycleStatus === 'InProgress' : (s.isSessionLive === true || Boolean(s.sessionStartedAtUtc)),
  );

  const cutoffDate = enrollmentClosesAtUtc ? parseUtcDate(enrollmentClosesAtUtc) : null;
  const cutoffMs = cutoffDate ? cutoffDate.getTime() : NaN;
  const closedAtDate = enrollmentClosedAtUtc ? parseUtcDate(enrollmentClosedAtUtc) : null;
  const closedAtMs = closedAtDate ? closedAtDate.getTime() : NaN;
  const isEnrollmentClosed = Number.isFinite(closedAtMs) && closedAtMs <= nowMs;
  const isEnrollmentStillOpen = !isEnrollmentClosed && Number.isFinite(cutoffMs) && cutoffMs > nowMs;
  const backendHoldRecruitment = !isEnrollmentClosed && (
    isEnrollmentWindowOpen === true
    || isWorkScheduleEligible === false
  );
  const effectiveCapacity = Math.max(0, Number(capacity ?? maxLearners ?? 0) || 0);

  if (
    progress.completedSessions === 0
    && !hasLiveSession
    && (backendHoldRecruitment || isEnrollmentStillOpen)
  ) {
    if (effectiveCapacity > 0 && effectiveConfirmedCount >= effectiveCapacity) {
      return CLASS_META_BY_ID.Full;
    }
    return CLASS_META_BY_ID.Recruiting;
  }

  if (
    progress.completedSessions > 0
    || hasLiveSession
    || (!validSessions.some((s) => s.lifecycleStatus != null) && Number.isFinite(firstValidStartMs) && firstValidStartMs <= nowMs)
  ) {
    return CLASS_META_BY_ID.Teaching;
  }

  return CLASS_META_BY_ID.Upcoming;
}

export function resolveClassLifecycleStatus(input = {}) {
  const phase = resolveClassLifecyclePhase(input);
  const display = resolveClassStatusPresentation(input);
  return { ...phase, displayId: display?.id ?? null, label: display?.label ?? '', tone: display?.tone ?? 'neutral' };
}

/**
 * Resolves the canonical Class Lifecycle status for a learner `StudyCourse` DTO
 * using its cohort metadata and session records (never inferring "Đang học" from payment alone).
 */
export function resolveCourseLifecycle(course, nowMs = Date.now(), cohort = null) {
  if (!course) return CLASS_META_BY_ID.Recruiting;
  if (course.status === 'Transferred') {
    return { id: 'Transferred', label: 'Đã chuyển lớp', tone: 'info' };
  }
  const confirmed = isConfirmedClassEnrollment(course);
  if (!confirmed) {
    if (course.status === 'Cancelled' || course.status === 'PaymentExpired' || course.status === 'PaymentFailed') {
      return CLASS_META_BY_ID.Cancelled;
    }
    return CLASS_META_BY_ID.Recruiting;
  }

  const sessions = Array.isArray(course.sessions) && course.sessions.length > 0
    ? course.sessions
    : (Array.isArray(cohort?.sessions) ? cohort.sessions : []);

  return resolveClassLifecycleStatus({
    cohortStatus: cohort?.status ?? course.cohortStatus ?? (course.status === 'Completed' ? 'Completed' : 'Published'),
    confirmedEnrolledCount: cohort?.confirmedEnrolledCount ?? course.cohortConfirmedEnrolledCount ?? 1,
    capacity: cohort?.capacitySnapshot ?? cohort?.capacity ?? course.cohortCapacity ?? course.capacitySnapshot ?? null,
    startsAt: cohort?.startsAt ?? course.cohortFirstSessionStartUtc ?? course.startsAt,
    enrollmentClosesAtUtc: cohort?.enrollmentClosesAtUtc ?? course.cohortEnrollmentClosesAtUtc ?? null,
    enrollmentClosedAtUtc: cohort?.enrollmentClosedAtUtc ?? course.cohortEnrollmentClosedAtUtc ?? null,
    isEnrollmentWindowOpen: cohort?.isEnrollmentWindowOpen ?? course.cohortIsEnrollmentWindowOpen ?? undefined,
    isWorkScheduleEligible: cohort?.isWorkScheduleEligible ?? course.cohortIsWorkScheduleEligible ?? undefined,
    isWorkspaceOpen: cohort?.isWorkspaceOpen ?? course.cohortIsWorkspaceOpen,
    totalSessions: cohort?.totalSessions ?? course.totalSessions ?? 0,
    sessions,
    enrolledCourses: [course],
    nowMs,
  });
}

/**
 * Determines whether a cohort is eligible to project official teaching sessions onto /work-schedule/ and Quick Calendar:
 * - Cohort must not be Cancelled or Draft.
 * - Enrollment must be closed (or cohort already Started/Completed).
 * - At least 1 confirmed paid learner is enrolled (pending checkout holds never count).
 */
export function isCohortEligibleForWorkSchedule(
  cohort,
  {
    confirmedEnrolledCount = null,
    enrolledCourses = [],
    sessions = [],
    nowMs = Date.now(),
  } = {},
) {
  if (!cohort) return false;
  const normalized = String(cohort.status || '').trim();
  if (!normalized || normalized === 'Cancelled' || normalized === 'Draft') {
    return false;
  }

  const confirmedCourses = (Array.isArray(enrolledCourses) ? enrolledCourses : []).filter(isConfirmedClassEnrollment);
  const effectiveConfirmedCount = confirmedEnrolledCount != null
    ? Math.max(Number(confirmedEnrolledCount) || 0, confirmedCourses.length)
    : Math.max(Number(cohort.confirmedEnrolledCount ?? 0) || 0, confirmedCourses.length);
  if (effectiveConfirmedCount < 1) {
    return false;
  }

  const progress = computeClassProgress(sessions);
  const startMs = cohort.startsAt ? (parseUtcDate(cohort.startsAt)?.getTime() ?? NaN) : NaN;
  const cutoffMs = cohort.enrollmentClosesAtUtc ? (parseUtcDate(cohort.enrollmentClosesAtUtc)?.getTime() ?? NaN) : NaN;
  const closedAtMs = cohort.enrollmentClosedAtUtc ? (parseUtcDate(cohort.enrollmentClosedAtUtc)?.getTime() ?? NaN) : NaN;
  const explicitlyClosed = Number.isFinite(closedAtMs) && closedAtMs <= nowMs;
  const enrollmentClosed = normalized === 'Completed'
    || progress.completedSessions > 0
    || explicitlyClosed
    || (Number.isFinite(cutoffMs) ? cutoffMs <= nowMs : (Number.isFinite(startMs) && startMs <= nowMs))
    || (Number.isFinite(startMs) && startMs <= nowMs);

  if (!enrollmentClosed) {
    return false;
  }

  // Respect explicit backend eligibility guard when enrollment closes dynamically hasn't flipped yet
  if (cohort.isWorkScheduleEligible === false && !explicitlyClosed && Number.isFinite(cutoffMs) && cutoffMs > nowMs && progress.completedSessions === 0) {
    return false;
  }

  return true;
}

/**
 * Canonical Session Lifecycle metadata for Step-by-Step progression across Learner, Mentor, and Admin:
 * - `notStarted` ("Chưa đến lịch"): Neutral grey
 * - `upcoming` ("Sắp diễn ra"): Sakura Pink (brand token) — strictly at most 1 next valid session per class when none is live
 * - `live` ("Đang diễn ra"): Yellow (warning)
 * - `completed` ("Đã hoàn thành"): Green (success)
 * - `cancelled` ("Đã hủy"): Red (danger)
 * - `rescheduled` ("Đã đổi lịch"): Blue (info)
 * - `tentative` ("Lịch dự kiến"): Neutral dashed — pre-enrollment-close preview with no operational status badge
 */
export const SESSION_LIFECYCLE_META = Object.freeze({
  tentative: {
    id: 'tentative',
    label: 'Lịch dự kiến',
    cardLabel: null,
    tone: 'neutral',
    calendarTone: 'tentative',
    dot: 'bg-[#94A3B8]',
    isTentative: true,
    isCompleted: false,
    isLive: false,
    awaitingConfirmation: false,
  },
  notStarted: {
    id: 'notStarted',
    label: 'Chưa đến lịch',
    cardLabel: 'Chưa đến lịch',
    tone: 'neutral',
    calendarTone: 'notStarted',
    dot: 'bg-[#6B7280]',
    isTentative: false,
    isCompleted: false,
    isLive: false,
    awaitingConfirmation: false,
  },
  upcoming: {
    id: 'upcoming',
    label: 'Sắp diễn ra',
    cardLabel: 'Sắp diễn ra',
    tone: 'brand',
    calendarTone: 'workUpcoming',
    dot: 'bg-rp-brand',
    isTentative: false,
    isCompleted: false,
    isLive: false,
    awaitingConfirmation: false,
  },
  // Group class session opened by the Backend lifecycle ("Đang mở", Sakura): Meeting Room + attendance allowed.
  // Replaces the former clock-based "Sắp diễn ra" / "Đang diễn ra" pair for group sessions.
  live: {
    id: 'live',
    label: 'Đang mở',
    cardLabel: 'Đang mở',
    tone: 'brand',
    calendarTone: 'workLive',
    dot: 'bg-rp-brand',
    isTentative: false,
    isCompleted: false,
    isLive: true,
    awaitingConfirmation: false,
  },
  completed: {
    id: 'completed',
    label: 'Đã hoàn thành',
    cardLabel: 'Đã hoàn thành',
    tone: 'success',
    calendarTone: 'workCompleted',
    dot: 'bg-[#16A34A]',
    isTentative: false,
    isCompleted: true,
    isLive: false,
    awaitingConfirmation: false,
  },
  cancelled: {
    id: 'cancelled',
    label: 'Đã hủy',
    cardLabel: 'Đã hủy',
    tone: 'danger',
    calendarTone: 'workCancelled',
    dot: 'bg-[#DC2626]',
    isTentative: false,
    isCompleted: false,
    isLive: false,
    awaitingConfirmation: false,
  },
  rescheduled: {
    id: 'rescheduled',
    label: 'Đã đổi lịch',
    cardLabel: 'Đã đổi lịch',
    tone: 'info',
    calendarTone: 'workRescheduled',
    dot: 'bg-[#2563EB]',
    isTentative: false,
    isCompleted: false,
    isLive: false,
    awaitingConfirmation: false,
  },
  overdue_unhandled: {
    id: 'overdue_unhandled',
    label: 'Chờ xác nhận',
    cardLabel: 'Chờ xác nhận',
    tone: 'warning',
    calendarTone: 'pending',
    dot: 'bg-[#D97706]',
    isTentative: false,
    isCompleted: false,
    isLive: false,
    awaitingConfirmation: true,
  },
});

const SESSION_CANCELLED_STATUS_SET = new Set([
  'Cancelled',
  'CancelledByMentor',
  'CancelledByLearner',
  'TransferredOut',
]);

const SESSION_COMPLETED_STATUS_SET = new Set([
  'Present',
  'Absent',
  'ExcusedAbsent',
  'Completed',
]);

/**
 * Resolves Step-by-Step progression for a single class's sessions:
 * - Pre-enrollment close (`Recruiting` / `Full`) -> all non-cancelled sessions are `tentative`.
 * - If any session is currently `live`, NO future session is marked `upcoming` (all future -> `notStarted`).
 * - Otherwise, strictly AT MOST ONE earliest valid future `Scheduled` session becomes `upcoming` (`Sắp diễn ra`, Sakura Pink),
 *   and all subsequent future sessions become `notStarted` (`Chưa đến lịch`, neutral grey).
 */
export function resolveClassSessionsStepByStep({
  sessions = [],
  cohortStatus = '',
  lifecycleId = null,
  sessionMinutes = 90,
  nowMs = Date.now(),
  requireRoomStartForLive = false,
} = {}) {
  const list = Array.isArray(sessions) ? sessions : [];
  const isTentativePhase = isPreEnrollmentCloseLifecycle(lifecycleId);
  const normalizedCohortStatus = String(cohortStatus || '').trim();
  const isCohortCancelled = normalizedCohortStatus === 'Cancelled' || lifecycleId === 'Cancelled';
  const defaultMins = Math.max(15, Number(sessionMinutes) || 90);

  const bySession = new WeakMap();
  const byKey = new Map();
  const resolvedItems = [];

  const futureCandidates = [];
  let hasLiveSession = false;
  let liveItem = null;

  list.forEach((s, index) => {
    if (!s) return;
    const normalized = String(s.lifecycleStatus || s.status || 'Scheduled').trim();
    const startIso = s.scheduledAt || s.startTime || null;
    const startDate = startIso ? parseUtcDate(startIso) : null;
    const startMs = startDate ? startDate.getTime() : NaN;
    const mins = Number(s.sessionMinutes) || defaultMins;
    const endIso = s.endTime || s.endsAt || null;
    const endDate = endIso ? parseUtcDate(endIso) : (Number.isFinite(startMs) ? new Date(startMs + mins * 60_000) : null);
    const endMs = endDate ? endDate.getTime() : NaN;
    const num = Number(s.number ?? s.sessionNumber ?? (index + 1));

    const entry = {
      session: s,
      index,
      number: Number.isFinite(num) ? num : index + 1,
      startMs,
      endMs,
      meta: null,
    };

    if (s.wasRescheduled === true || normalized === 'Rescheduled') {
      entry.meta = SESSION_LIFECYCLE_META.rescheduled;
    } else if (
      isCohortCancelled
      || SESSION_CANCELLED_STATUS_SET.has(normalized)
      || normalizedCohortStatus === 'Draft'
    ) {
      entry.meta = SESSION_LIFECYCLE_META.cancelled;
    } else if (isTentativePhase) {
      entry.meta = SESSION_LIFECYCLE_META.tentative;
    } else if (s.sessionCompleted === true || SESSION_COMPLETED_STATUS_SET.has(normalized)) {
      entry.meta = SESSION_LIFECYCLE_META.completed;
    } else {
      const withinRoomWindow = (!Number.isFinite(startMs) || nowMs >= startMs - 15 * 60_000)
        && (!Number.isFinite(endMs) || nowMs <= endMs);
      const authoritativeLive = s.lifecycleStatus === 'InProgress';
      const hasAuthoritativeStatus = s.lifecycleStatus != null;
      const roomStartedLive = !hasAuthoritativeStatus && (s.isSessionLive === true || Boolean(s.sessionStartedAtUtc && s.isSessionLive !== false))
        && withinRoomWindow;
      const clockLive = !hasAuthoritativeStatus && !requireRoomStartForLive
        && Number.isFinite(startMs)
        && Number.isFinite(endMs)
        && nowMs >= startMs
        && nowMs <= endMs;

      if (hasAuthoritativeStatus && !authoritativeLive) {
        // Backend lifecycle is known and the session is not open: "Chưa đến lịch", never promoted by the clock.
        entry.meta = SESSION_LIFECYCLE_META.notStarted;
      } else if (authoritativeLive || roomStartedLive || clockLive) {
        entry.meta = SESSION_LIFECYCLE_META.live;
        hasLiveSession = true;
        if (!liveItem || (Number.isFinite(startMs) && startMs < liveItem.startMs)) {
          liveItem = entry;
        }
      } else if (Number.isFinite(endMs) && nowMs > endMs) {
        entry.meta = SESSION_LIFECYCLE_META.overdue_unhandled;
      } else {
        futureCandidates.push(entry);
      }
    }

    resolvedItems.push(entry);
  });

  // Sort future candidates chronologically and promote at most ONE next valid session
  futureCandidates.sort((a, b) => {
    const aValid = Number.isFinite(a.startMs);
    const bValid = Number.isFinite(b.startMs);
    if (aValid && bValid && a.startMs !== b.startMs) return a.startMs - b.startMs;
    if (aValid !== bValid) return aValid ? -1 : 1;
    return a.number - b.number || a.index - b.index;
  });

  let nextUpcomingItem = null;
  futureCandidates.forEach((entry, idx) => {
    if (!hasLiveSession && idx === 0) {
      entry.meta = SESSION_LIFECYCLE_META.upcoming;
      nextUpcomingItem = entry;
    } else {
      entry.meta = SESSION_LIFECYCLE_META.notStarted;
    }
  });

  for (const entry of resolvedItems) {
    bySession.set(entry.session, entry.meta);
    if (entry.session.id != null) byKey.set(`id:${entry.session.id}`, entry.meta);
    if (entry.session.availabilityId != null) byKey.set(`av:${entry.session.availabilityId}`, entry.meta);
    byKey.set(`num:${entry.number}`, entry.meta);
  }

  return {
    bySession,
    byKey,
    items: resolvedItems,
    isTentativePhase,
    hasLiveSession,
    liveSession: liveItem?.session || null,
    nextUpcomingSession: nextUpcomingItem?.session || null,
    activeOrNextSession: liveItem?.session || nextUpcomingItem?.session || null,
    getMeta(session) {
      if (!session) return SESSION_LIFECYCLE_META.notStarted;
      if (bySession.has(session)) return bySession.get(session);
      if (session.id != null && byKey.has(`id:${session.id}`)) return byKey.get(`id:${session.id}`);
      if (session.availabilityId != null && byKey.has(`av:${session.availabilityId}`)) {
        return byKey.get(`av:${session.availabilityId}`);
      }
      const n = Number(session.number ?? session.sessionNumber);
      if (Number.isFinite(n) && byKey.has(`num:${n}`)) return byKey.get(`num:${n}`);
      return isTentativePhase ? SESSION_LIFECYCLE_META.tentative : SESSION_LIFECYCLE_META.notStarted;
    },
  };
}

/**
 * Canonical status filter options for session schedules (/work-schedule/ & session calendars):
 * Chưa đến lịch (Xám) · Sắp diễn ra (Hồng Sakura) · Đang diễn ra (Vàng) · Đã hoàn thành (Xanh lá) · Đã hủy (Đỏ) · Đã đổi lịch (Xanh biển).
 */
export const WORK_SCHEDULE_STATUS_OPTIONS = Object.freeze([
  { id: 'ALL', label: 'Tất cả', dot: 'bg-rp-brand', tone: 'workUpcoming' },
  { id: 'notStarted', label: 'Chưa đến lịch', dot: 'bg-[#6B7280]', tone: 'notStarted' },
  { id: 'live', label: 'Đang mở', dot: 'bg-rp-brand', tone: 'workLive' },
  { id: 'completed', label: 'Đã hoàn thành', dot: 'bg-[#16A34A]', tone: 'workCompleted' },
  { id: 'cancelled', label: 'Đã hủy', dot: 'bg-[#DC2626]', tone: 'workCancelled' },
  { id: 'rescheduled', label: 'Đã đổi lịch', dot: 'bg-[#2563EB]', tone: 'workRescheduled' },
]);

/**
 * Strict official teaching session classifier for /work-schedule/ and Quick Calendar:
 * - Includes Cancelled & Rescheduled historical session cards on /work-schedule/ (`includeHistoricalStatuses: true`).
 * - NEVER auto-transitions to `live` solely from wall-clock without real room/session start data.
 * - NEVER auto-transitions to `completed` solely because session end time passed.
 * - Distinguishes single next `upcoming` ("Sắp diễn ra", Sakura Pink) from `notStarted` ("Chưa đến lịch", grey) via `isNextUpcoming`.
 */
export function resolveWorkScheduleSessionStatus({
  status = 'Scheduled',
  cohortStatus = '',
  sessionCompleted = false,
  lifecycleStatus = null,
  wasRescheduled = false,
  isSessionLive = false,
  sessionStartedAtUtc = null,
  startMs = NaN,
  endMs = NaN,
  nowMs = Date.now(),
  includeHistoricalStatuses = false,
  isNextUpcoming = true,
} = {}) {
  const normalized = String(lifecycleStatus || status || '').trim();
  const normalizedCohort = String(cohortStatus || '').trim();
  if (wasRescheduled === true || normalized === 'Rescheduled') {
    return {
      id: 'rescheduled',
      label: 'Đã đổi lịch',
      tone: 'workRescheduled',
      visibleOnWorkSchedule: Boolean(includeHistoricalStatuses),
      isCompleted: false,
      isLive: false,
      awaitingConfirmation: false,
    };
  }
  if (
    normalized === 'Cancelled'
    || normalized === 'CancelledByMentor'
    || normalized === 'CancelledByLearner'
    || normalizedCohort === 'Cancelled'
  ) {
    return {
      id: 'cancelled',
      label: 'Đã hủy',
      tone: 'workCancelled',
      visibleOnWorkSchedule: Boolean(includeHistoricalStatuses),
      isCompleted: false,
      isLive: false,
      awaitingConfirmation: false,
    };
  }

  if (normalizedCohort === 'Draft') {
    return {
      id: 'notStarted',
      label: 'Chưa đến lịch',
      tone: 'notStarted',
      visibleOnWorkSchedule: true,
      isCompleted: false,
      isLive: false,
      awaitingConfirmation: false,
    };
  }

  if (
    sessionCompleted === true
    || normalized === 'Completed'
    || normalized === 'Present'
    || normalized === 'Absent'
    || normalized === 'ExcusedAbsent'
  ) {
    return {
      id: 'completed',
      label: 'Đã hoàn thành',
      tone: 'workCompleted',
      visibleOnWorkSchedule: true,
      isCompleted: true,
      isLive: false,
      awaitingConfirmation: false,
    };
  }

  const withinLiveWindow = (!Number.isFinite(startMs) || nowMs >= startMs - 15 * 60_000)
    && (!Number.isFinite(endMs) || nowMs <= endMs);
  if (lifecycleStatus === 'InProgress' || (lifecycleStatus == null && (isSessionLive === true || Boolean(sessionStartedAtUtc && isSessionLive !== false)) && withinLiveWindow)) {
    return {
      id: 'live',
      label: 'Đang mở',
      tone: 'workLive',
      visibleOnWorkSchedule: true,
      isCompleted: false,
      isLive: true,
      awaitingConfirmation: false,
    };
  }

  // Backend lifecycle known and not open → "Chưa đến lịch" (no clock-based "Sắp diễn ra" / overdue for class sessions).
  if (lifecycleStatus != null) {
    return {
      id: 'notStarted',
      label: 'Chưa đến lịch',
      tone: 'notStarted',
      visibleOnWorkSchedule: true,
      isCompleted: false,
      isLive: false,
      awaitingConfirmation: false,
    };
  }

  // Past end time without completion confirmation -> hide from active teaching schedule (defer to Attendance/KPI)
  if (Number.isFinite(endMs) && nowMs > endMs) {
    return {
      id: 'overdue_unhandled',
      label: 'Chờ xử lý sau giờ học',
      tone: 'pending',
      visibleOnWorkSchedule: false,
      isCompleted: false,
      isLive: false,
      awaitingConfirmation: true,
    };
  }

  if (!isNextUpcoming) {
    return {
      id: 'notStarted',
      label: 'Chưa đến lịch',
      tone: 'notStarted',
      visibleOnWorkSchedule: true,
      isCompleted: false,
      isLive: false,
      awaitingConfirmation: false,
    };
  }

  return {
    id: 'upcoming',
    label: 'Sắp diễn ra',
    tone: 'workUpcoming',
    visibleOnWorkSchedule: true,
    isCompleted: false,
    isLive: false,
    awaitingConfirmation: false,
  };
}

/**
 * Separated Teaching Session Lifecycle statuses (managed in Lịch làm việc — WorkSchedule).
 * Never leaked into the Teaching Registration Calendar status filter.
 */
export const TEACHING_SESSION_STATUSES = Object.freeze([
  { id: 'ALL', label: 'Tất cả', dot: 'bg-rp-brand', tone: 'workUpcoming' },
  { id: 'notStarted', label: 'Chưa đến lịch', dot: 'bg-[#6B7280]', tone: 'notStarted' },
  { id: 'live', label: 'Đang mở', dot: 'bg-rp-brand', tone: 'workLive' },
  { id: 'completed', label: 'Đã hoàn thành', dot: 'bg-[#16A34A]', tone: 'workCompleted' },
  { id: 'rescheduled', label: 'Đã đổi lịch', dot: 'bg-[#2563EB]', tone: 'workRescheduled' },
  { id: 'cancelled', label: 'Đã hủy', dot: 'bg-[#DC2626]', tone: 'workCancelled' },
]);

/**
 * Classifies a real teaching session strictly from verified lifecycle/attendance state:
 * - NEVER auto-marks a session `completed` solely because `endMs <= nowMs`.
 * - Flags `awaitingConfirmation: true` when end time has passed without attendance confirmation.
 */
export function resolveTeachingSessionStatus({
  status = 'Scheduled',
  cohortStatus = '',
  sessionCompleted = false,
  wasRescheduled = false,
  startMs = NaN,
  endMs = NaN,
  nowMs = Date.now(),
} = {}) {
  const normalized = String(status || '').trim();
  if (
    normalized === 'Cancelled'
    || normalized === 'CancelledByMentor'
    || normalized === 'CancelledByLearner'
    || String(cohortStatus || '').trim() === 'Cancelled'
  ) {
    return {
      id: 'cancelled',
      label: 'Đã hủy',
      tone: 'cancelled',
      isCompleted: false,
      awaitingConfirmation: false,
    };
  }

  if (sessionCompleted === true || normalized === 'Completed') {
    return {
      id: 'completed',
      label: 'Đã hoàn thành',
      tone: 'present',
      isCompleted: true,
      awaitingConfirmation: false,
    };
  }

  if (wasRescheduled === true || normalized === 'Rescheduled') {
    return {
      id: 'rescheduled',
      label: 'Đã đổi lịch',
      tone: 'rescheduled',
      isCompleted: false,
      awaitingConfirmation: false,
    };
  }

  if (Number.isFinite(startMs) && Number.isFinite(endMs) && nowMs >= startMs && nowMs <= endMs) {
    return {
      id: 'live',
      label: 'Đang diễn ra',
      tone: 'live',
      isCompleted: false,
      awaitingConfirmation: false,
    };
  }

  const awaitingConfirmation = Number.isFinite(endMs) && endMs < nowMs;
  return {
    id: 'upcoming',
    label: awaitingConfirmation ? 'Chờ xác nhận hoàn thành' : 'Sắp diễn ra',
    tone: 'session',
    isCompleted: false,
    awaitingConfirmation,
  };
}

const VALID_ROOM_GUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ZERO_ROOM_GUID = '00000000-0000-0000-0000-000000000000';
const WORK_CANCELLED_SESSION_STATUSES = new Set(['Cancelled', 'CancelledByMentor', 'CancelledByLearner']);
const WORK_COMPLETED_SESSION_STATUSES = new Set(['Present', 'Absent', 'ExcusedAbsent', 'Completed']);

function extractRoomIdFromSession(cohortSession, matchedCourseSessions = []) {
  const rawRoom = String(cohortSession?.roomId || '').trim();
  if (rawRoom && rawRoom !== ZERO_ROOM_GUID && VALID_ROOM_GUID_RE.test(rawRoom)) {
    return rawRoom;
  }
  for (const s of matchedCourseSessions) {
    const match = String(s?.meetingUrl || '').match(/\/meeting-room\/([0-9a-f-]+)/i);
    if (match && match[1] && match[1] !== ZERO_ROOM_GUID) {
      return match[1];
    }
  }
  return null;
}

/**
 * Canonical builder for official teaching sessions shown on /work-schedule/ and Quick Calendar.
 * Strictly isolates to mentorId (when provided), excludes recruiting/0-learner/cancelled/draft cohorts,
 * excludes unpaid checkout holds from headcount, deduplicates rescheduled attempts by session number,
 * and omits cancelled or unhandled overdue exceptions.
 */
export function buildMentorWorkScheduleSessions({
  cohorts = [],
  courses = [],
  invitations = [],
  defaultSessionMinutes = 90,
  mentorId = null,
  nowMs = Date.now(),
  includeHistoricalStatuses = false,
  includeAssignedRecruiting = true,
} = {}) {
  const safeCohorts = Array.isArray(cohorts) ? cohorts : [];
  const safeCourses = Array.isArray(courses) ? courses : [];
  const safeInvitations = Array.isArray(invitations) ? invitations : [];
  const hasMentorFilter = mentorId != null && mentorId !== '' && mentorId !== 'anon' && Number.isFinite(Number(mentorId));
  const numericMentorId = hasMentorFilter ? Number(mentorId) : null;

  const coursesByCohortId = new Map();
  for (const c of safeCourses) {
    if (!c || !c.cohortId) continue;
    const key = Number(c.cohortId);
    if (!coursesByCohortId.has(key)) coursesByCohortId.set(key, []);
    coursesByCohortId.get(key).push(c);
  }

  // Merge Admin-created Draft cohorts (from pending/change-requested mentor invitations)
  // so Mentor sees their assigned schedule immediately from the moment Admin creates the class.
  const existingCohortIds = new Set(safeCohorts.filter((c) => c?.id != null).map((c) => Number(c.id)));
  const draftCohortsFromInvitations = [];
  if (includeAssignedRecruiting && safeInvitations.length > 0) {
    for (const inv of safeInvitations) {
      if (!inv || inv.cohortId == null) continue;
      if (existingCohortIds.has(Number(inv.cohortId))) continue;
      if (inv.status !== 'Pending' && inv.status !== 'ChangeRequested') continue;
      if (String(inv.cohortStatus || '').trim() === 'Cancelled') continue;
      if (numericMentorId != null && inv.mentorId != null && Number(inv.mentorId) !== numericMentorId) {
        continue;
      }
      const invSessions = Array.isArray(inv.sessions) ? inv.sessions : [];
      if (invSessions.length === 0) continue;
      const firstStart = parseUtcDate(invSessions[0]?.startsAtUtc || invSessions[0]?.startTime);
      const firstEnd = parseUtcDate(invSessions[0]?.endsAtUtc || invSessions[0]?.endTime);
      const computedMins = firstStart && firstEnd && firstEnd > firstStart
        ? Math.round((firstEnd.getTime() - firstStart.getTime()) / 60_000)
        : Number(defaultSessionMinutes) || 90;
      existingCohortIds.add(Number(inv.cohortId));
      draftCohortsFromInvitations.push({
        id: inv.cohortId,
        name: inv.cohortName || 'Lớp nhóm',
        mentorId: inv.mentorId ?? numericMentorId,
        status: inv.cohortStatus || 'Draft',
        level: inv.level || null,
        capacity: inv.capacity ?? 0,
        totalSessions: invSessions.length,
        sessionMinutes: computedMins,
        confirmedEnrolledCount: 0,
        invitationId: inv.id ?? null,
        invitationStatus: inv.status || 'Pending',
        sessions: invSessions.map((s) => ({
          number: s.number,
          startTime: s.startsAtUtc || s.startTime,
          endTime: s.endsAtUtc || s.endTime,
          scheduledAt: s.startsAtUtc || s.startTime,
          status: 'Scheduled',
          lifecycleStatus: 'Scheduled',
          sessionMentorId: inv.mentorId ?? numericMentorId,
          isMyTeachingSession: true,
        })),
      });
    }
  }

  const allCohorts = [...safeCohorts, ...draftCohortsFromInvitations];

  const items = [];
  for (const cohort of allCohorts) {
    if (!cohort || !cohort.id) continue;
    const rawSessions = Array.isArray(cohort.sessions) ? cohort.sessions : [];
    const isPrimaryMentorForCohort = numericMentorId == null
      || cohort.mentorId == null
      || Number(cohort.mentorId) === numericMentorId;
    const hasSubstituteSessions = numericMentorId != null
      && !isPrimaryMentorForCohort
      && rawSessions.some((s) => s && (Number(s.sessionMentorId) === numericMentorId || s.isMyTeachingSession === true));
    if (!isPrimaryMentorForCohort && !hasSubstituteSessions) {
      continue;
    }

    const cohortCourses = coursesByCohortId.get(Number(cohort.id)) || [];
    const confirmedCourses = cohortCourses.filter(isConfirmedClassEnrollment);

    // Deduplicate official sessions per logical session number, scoped to sessions this mentor actually teaches
    const canonicalByNumber = new Map();
    for (const s of rawSessions) {
      if (!s) continue;
      if (numericMentorId != null) {
        if (!isPrimaryMentorForCohort) {
          const isMine = Number(s.sessionMentorId) === numericMentorId || s.isMyTeachingSession === true;
          if (!isMine) continue;
        } else if (s.isSubstituted === true && s.sessionMentorId != null && Number(s.sessionMentorId) !== numericMentorId) {
          // Buổi này đã chuyển cho Giáo viên dạy thay -> không hiện trùng trong lịch bận của GV chính
          continue;
        }
      }
      const num = Number(s.number ?? s.sessionNumber ?? 0);
      if (!Number.isFinite(num) || num <= 0) continue;
      canonicalByNumber.set(num, s);
    }
    const canonicalSessions = [...canonicalByNumber.values()].sort((a, b) => Number(a.number) - Number(b.number));
    if (canonicalSessions.length === 0) continue;

    // Collect course sessions indexed for eligibility pre-check and attendance summary
    const enrichedSessionsForEligibility = canonicalSessions.map((cs) => {
      const matched = [];
      for (const course of confirmedCourses) {
        const cSessions = Array.isArray(course.sessions) ? course.sessions : [];
        let target = cs.availabilityId != null
          ? cSessions.find((s) => s && s.availabilityId != null && Number(s.availabilityId) === Number(cs.availabilityId))
          : null;
        if (!target) {
          const sameNum = cSessions.filter((s) => s && Number(s.number) === Number(cs.number));
          if (sameNum.length > 0) {
            sameNum.sort((a, b) => Number(b.attempt || 1) - Number(a.attempt || 1));
            target = sameNum[0];
          }
        }
        if (target) matched.push({ course, session: target });
      }
      const completed = cs.lifecycleStatus != null ? cs.lifecycleStatus === 'Completed' : (cohort.status === 'Completed'
        || Boolean(cs.sessionCompleted)
        || (matched.length > 0 && matched.every((m) => WORK_COMPLETED_SESSION_STATUSES.has(m.session?.status))));
      return { ...cs, sessionCompleted: completed, _matched: matched };
    });

    const normalizedCohortStatus = String(cohort.status || '').trim();
    const isCancelledCohort = normalizedCohortStatus === 'Cancelled';
    if (isCancelledCohort) {
      continue;
    }
    if (!includeAssignedRecruiting && !isCohortEligibleForWorkSchedule(cohort, {
      confirmedEnrolledCount: cohort.confirmedEnrolledCount,
      enrolledCourses: confirmedCourses,
      sessions: enrichedSessionsForEligibility,
      nowMs,
    })) {
      continue;
    }

    const mins = Number(cohort.sessionMinutes) || Number(confirmedCourses[0]?.sessionMinutes) || Number(defaultSessionMinutes) || 90;
    const capacity = Number(cohort.capacitySnapshot ?? cohort.capacity ?? confirmedCourses[0]?.capacity ?? 0) || 0;
    const confirmedEnrolledCount = Math.max(Number(cohort.confirmedEnrolledCount ?? 0) || 0, confirmedCourses.length);
    const totalSessions = Number(cohort.totalSessions ?? canonicalSessions.length ?? 0) || canonicalSessions.length;
    const learnerNames = [...new Set(confirmedCourses.map((c) => c.learnerName).filter(Boolean))];

    const preparedSessions = [];
    for (const cs of enrichedSessionsForEligibility) {
      const startIso = cs.scheduledAt || cs.startTime;
      const startDate = parseUtcDate(startIso);
      if (!startDate || Number.isNaN(startDate.getTime())) continue;
      const startMs = startDate.getTime();
      const endDate = parseUtcDate(cs.endTime || cs.endsAt) || new Date(startMs + mins * 60_000);
      const endMs = endDate.getTime();

      const matchedSessions = cs._matched.map((m) => m.session);
      const attendanceSummary = {
        presentCount: 0,
        absentCount: 0,
        excusedCount: 0,
        cancelledCount: 0,
        scheduledCount: 0,
        confirmedCount: 0,
        totalRecords: matchedSessions.length,
      };
      for (const m of matchedSessions) {
        const st = String(m?.status || 'Scheduled');
        if (st === 'Present') {
          attendanceSummary.presentCount += 1;
          attendanceSummary.confirmedCount += 1;
        } else if (st === 'Absent') {
          attendanceSummary.absentCount += 1;
          attendanceSummary.confirmedCount += 1;
        } else if (st === 'ExcusedAbsent') {
          attendanceSummary.excusedCount += 1;
          attendanceSummary.confirmedCount += 1;
        } else if (WORK_CANCELLED_SESSION_STATUSES.has(st)) {
          attendanceSummary.cancelledCount += 1;
        } else {
          attendanceSummary.scheduledCount += 1;
        }
      }

      const derivedStatus = cs.lifecycleStatus || (attendanceSummary.totalRecords > 0
        && attendanceSummary.cancelledCount === attendanceSummary.totalRecords
        ? 'CancelledByMentor'
        : cs.sessionCompleted
          ? 'Completed'
          : 'Scheduled');

      preparedSessions.push({
        cs,
        startIso,
        startMs,
        endDate,
        endMs,
        matchedSessions,
        attendanceSummary,
        derivedStatus,
      });
    }

    // Step-by-Step Progression per Cohort:
    // If any session in this cohort is currently live, NO future session is elevated to `upcoming`.
    // Otherwise, strictly the earliest future Scheduled session gets `upcoming`; the rest get `notStarted`.
    const stepSessions = preparedSessions.map((p) => ({
      ...p.cs,
      status: p.derivedStatus,
      lifecycleStatus: p.cs.lifecycleStatus,
      scheduledAt: p.startIso,
      endTime: p.endDate.toISOString(),
    }));
    const cohortStepProgression = resolveClassSessionsStepByStep({
      sessions: stepSessions,
      cohortStatus: cohort.status,
      sessionMinutes: mins,
      nowMs,
      requireRoomStartForLive: true,
    });

    for (let idx = 0; idx < preparedSessions.length; idx += 1) {
      const {
        cs,
        startIso,
        startMs,
        endDate,
        endMs,
        matchedSessions,
        attendanceSummary,
        derivedStatus,
      } = preparedSessions[idx];
      const stepMeta = cohortStepProgression.getMeta(stepSessions[idx]);

      const workStatus = resolveWorkScheduleSessionStatus({
        status: derivedStatus,
        lifecycleStatus: cs.lifecycleStatus,
        cohortStatus: cohort.status,
        sessionCompleted: Boolean(cs.sessionCompleted),
        isSessionLive: Boolean(cs.isSessionLive),
        sessionStartedAtUtc: cs.sessionStartedAtUtc || null,
        startMs,
        endMs,
        nowMs,
        includeHistoricalStatuses,
        isNextUpcoming: stepMeta?.id === 'upcoming',
      });

      if (!workStatus.visibleOnWorkSchedule) continue;

      const roomId = workStatus.id === 'cancelled' || workStatus.id === 'rescheduled'
        ? null
        : extractRoomIdFromSession(cs, matchedSessions);
      const roomHref = roomId ? `/meeting-room/${roomId}` : null;
      // Cohort session entry is server-authoritative; device time never grants room access.
      const canJoin = Boolean(roomHref) && cs.canJoinRoom === true;

      items.push({
        id: cs.availabilityId ? `av-${cs.availabilityId}` : `cohort-${cohort.id}-s${cs.number}`,
        availabilityId: cs.availabilityId || null,
        cohortId: cohort.id,
        sessionId: cs.classSessionId || cs.sessionId || cs.id || null,
        lifecycleStatus: cs.lifecycleStatus || derivedStatus,
        mentorId: cohort.mentorId ?? null,
        cohortName: cohort.name || confirmedCourses[0]?.cohortName || 'Lớp nhóm',
        cohortStatus: cohort.status,
        level: cohort.level || confirmedCourses[0]?.level || null,
        sessionNumber: Number(cs.number),
        totalSessions,
        capacity,
        confirmedEnrolledCount,
        enrolledCount: confirmedEnrolledCount,
        learnerNames,
        scheduledAt: startIso,
        startTime: startIso,
        endTime: endDate.toISOString(),
        startMs,
        endMs,
        sessionMinutes: mins,
        roomId,
        roomHref,
        meetingUrl: roomHref,
        canJoin,
        canJoinRoom: canJoin,
        isSessionLive: Boolean(cs.isSessionLive),
        sessionStartedAtUtc: cs.sessionStartedAtUtc || null,
        sessionCompleted: workStatus.isCompleted,
        invitationId: cohort.invitationId ?? null,
        invitationStatus: cohort.invitationStatus ?? null,
        isSubstitutedIn: !isPrimaryMentorForCohort,
        attendanceSummary: attendanceSummary.totalRecords > 0 ? attendanceSummary : null,
        workStatus,
      });
    }

    if (includeHistoricalStatuses && Array.isArray(cohort.rescheduledHistorySessions)) {
      for (const oldHist of cohort.rescheduledHistorySessions) {
        if (!oldHist) continue;
        const histStartIso = oldHist.startTime || oldHist.scheduledAt;
        const histStartDate = parseUtcDate(histStartIso);
        if (!histStartDate || Number.isNaN(histStartDate.getTime())) continue;
        const histStartMs = histStartDate.getTime();
        const histEndDate = parseUtcDate(oldHist.endTime || oldHist.endsAt) || new Date(histStartMs + mins * 60_000);
        const histEndMs = histEndDate.getTime();
        const histWorkStatus = resolveWorkScheduleSessionStatus({
          status: 'Rescheduled',
          cohortStatus: cohort.status,
          wasRescheduled: true,
          startMs: histStartMs,
          endMs: histEndMs,
          nowMs,
          includeHistoricalStatuses: true,
        });
        if (!histWorkStatus.visibleOnWorkSchedule) continue;

        items.push({
          id: `resched-${cohort.id}-${oldHist.availabilityId || histStartMs}`,
          availabilityId: oldHist.availabilityId || null,
          cohortId: cohort.id,
          mentorId: cohort.mentorId ?? null,
          cohortName: cohort.name || confirmedCourses[0]?.cohortName || 'Lớp nhóm',
          cohortStatus: cohort.status,
          level: cohort.level || confirmedCourses[0]?.level || null,
          sessionNumber: null,
          totalSessions,
          capacity,
          confirmedEnrolledCount,
          enrolledCount: confirmedEnrolledCount,
          learnerNames,
          scheduledAt: histStartIso,
          startTime: histStartIso,
          endTime: histEndDate.toISOString(),
          startMs: histStartMs,
          endMs: histEndMs,
          sessionMinutes: mins,
          roomId: null,
          roomHref: null,
          meetingUrl: null,
          canJoin: false,
          isSessionLive: false,
          sessionStartedAtUtc: null,
          sessionCompleted: false,
          isHistoricalRescheduled: true,
          changeResolution: oldHist.changeResolution || null,
          attendanceSummary: null,
          workStatus: histWorkStatus,
        });
      }
    }
  }

  return items.sort((a, b) => a.startMs - b.startMs || Number(a.sessionNumber) - Number(b.sessionNumber));
}
