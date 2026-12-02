import CohortMentorReviewsReadonly from '@/features/cohorts/components/CohortMentorReviewsReadonly.jsx';
import CohortLearningFeedbackPanel from '@/features/cohorts/components/CohortLearningFeedbackPanel.jsx';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Ban,
  BookOpen,
  CalendarClock,
  CalendarDays,
  ChartNoAxesCombined,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Info,
  Layers,
  MessageSquareWarning,
  Users,
  X,
} from 'lucide-react';
import { MentorShell } from '@/layouts';
import { formatJlptLevel } from '@/utils/jlptLevel.js';
import {
  AttachmentItemRow,
  AttachmentPreviewModal,
  BackButton,
  Banner,
  Button,
  Card,
  CardHeader,
  ContextualEmptyState,
  ContextualErrorState,
  Collapsible,
  CustomSelect,
  Drawer,
  Field,
  Modal,
  PageContainer,
  ProgressBar,
  RefreshingIndicator,
  SakuraLoader,
  SearchInput,
  Tabs,
  Textarea,
  UnifiedToolbar,
  UserAvatar,
  cx,
  notify,
  confirmAction,
  useAttachmentPreview,
  useUnsavedGuard,
} from '@/components/ui';
import {
  AdminDataTable,
  AdminIconAction,
  AdminRowActions,
  AdminStatusBadge,
} from '@/features/admin/components/AdminPrimitives.jsx';
import { getSession } from '@/app/auth/session.js';
import { publishAttendanceSignal, subscribeAttendanceSignals } from '@/features/cohorts/utils/attendanceSync.js';
import { queryClient } from '@/api/queryClient.js';
import { invalidateSidebarCounters } from '@/features/sidebar-counters/api/sidebarCountersApi.js';
import { NOTIFICATION_EVENT } from '@/features/notifications/hooks/useNotification.js';
import {
  courseGet,
  coursePost,
  fetchCohortAttachmentBlob,
  fetchCohortAttachmentPreview,
  getCohortComplaints,
  getCohortHomework,
  getCohorts,
  saveRetakeSupportPlan,
} from '@/features/cohorts/api/cohortApi.js';
import {
  fetchMentorProposalAttachmentBlob,
  fetchMentorProposalAttachmentPreview,
  mentorCancelRecruitingCohort,
} from '@/features/scheduling/api/teachingProposalApi.js';
import CohortHomeworkPanel from '@/features/homework/components/CohortHomeworkPanel.jsx';
import CohortComplaintPanel from '@/features/complaints/components/CohortComplaintPanel.jsx';
import CohortScheduleRequestPanel from '@/features/scheduling/components/CohortScheduleRequestPanel.jsx';
import CohortSessionsCalendar from '@/features/scheduling/components/CohortSessionsCalendar.jsx';
import ClassStatusBadge from '@/features/cohorts/components/ClassStatusBadge.jsx';
import AdminLearnerProfileModal from '@/features/cohorts/components/AdminLearnerProfileModal.jsx';
import CohortDetailDrawer from '@/features/cohorts/components/CohortDetailDrawer.jsx';
import MentorCohortInvitationPanel from '@/features/cohorts/components/MentorCohortInvitationPanel.jsx';
import LearnerDetailedScheduleSection from '@/features/cohorts/components/LearnerDetailedScheduleSection.jsx';
import { EnrollmentCapacityCell } from '@/features/cohorts/components/OccupancyProgressBar.jsx';
import SessionStatusBadge from '@/features/cohorts/components/SessionStatusBadge.jsx';
import AttendanceStatusBadge from '@/features/cohorts/components/AttendanceStatusBadge.jsx';
import AttendanceChoice from '@/features/cohorts/components/AttendanceChoice.jsx';
import ParticipationProgressCell from '@/features/cohorts/components/ParticipationProgressCell.jsx';
import { cohortWeeksOf, schedulePatternText } from '@/features/cohorts/utils/cohortCardModel.js';
import { getSessionJoinState } from '@/features/calendar/utils/calendarEventsModel.js';
import WeeklyScheduleDisplay from '@/features/scheduling/components/WeeklyScheduleDisplay.jsx';
import { normalizeWeeklyScheduleEntries } from '@/features/scheduling/utils/weeklyScheduleGrouping.js';
import {
  CLASS_LIFECYCLE_STATUSES,
  computeClassProgress,
  computeParticipationProgress,
  countRequiredClassSessions,
  isClassPreStartLifecycle,
  isConfirmedClassEnrollment,
  isPreEnrollmentCloseLifecycle,
  resolveClassLifecycleStatus,
  resolveAttendanceDisplay,
  resolveClassSessionsStepByStep,
} from '@/features/scheduling/utils/teachingLifecycleModel.js';
import { formatDate } from '@/utils/dateTimeFormat.js';
import { formatVnSlotWindow, parseUtcDate } from '@/utils/vnDateTime.js';
import { useLocale } from '@/locales/locale.js';

const TABS = [
  { id: 'overview', label: 'Tổng quan', icon: Layers },
  { id: 'learners', label: 'Học viên', icon: Users },
  { id: 'schedule', label: 'Lịch học', icon: CalendarDays },
  { id: 'homework', label: 'Bài tập', icon: ClipboardList },
  { id: 'support', label: 'Hỗ trợ', icon: MessageSquareWarning },
];

const SHORT_WEEKDAY = { 1: 'T2', 2: 'T3', 3: 'T4', 4: 'T5', 5: 'T6', 6: 'T7', 0: 'CN' };

const fmtDateOnly = (v) => (v ? formatDate(v, '—') : '—');

function isActivePaymentHold(course, nowMs = Date.now()) {
  if (!course) return false;
  if (String(course.status || '').toLowerCase() !== 'pendingpayment') return false;
  if (course.paymentStatus && String(course.paymentStatus).toLowerCase() !== 'pending') return false;
  const expiresAt = course.paymentExpiresAt ?? course.paymentExpiresAtUtc;
  if (!expiresAt) return false;
  const expiresMs = parseUtcDate(expiresAt)?.getTime() ?? 0;
  return expiresMs > nowMs;
}

function findRoomId(session, cohortObj) {
  if (session?.meetingUrl && /\/meeting-room\/([0-9a-f-]+)/i.test(session.meetingUrl)) {
    return session.meetingUrl.match(/\/meeting-room\/([0-9a-f-]+)/i)[1];
  }
  const match = cohortObj?.sessions?.find((s) => Number(s.number) === Number(session?.number)) || cohortObj?.sessions?.[0];
  return match?.roomId || session?.roomId || null;
}

function compactScheduleSummary(cohortObj, totalSessions, sessionMinutes, tr, trf) {
  const spw = Number(cohortObj?.sessionsPerWeek) || 0;
  const pattern = Array.isArray(cohortObj?.schedulePattern) ? cohortObj.schedulePattern : [];
  if (pattern.length > 0) {
    const order = (d) => (d === 0 ? 7 : d);
    const uniqueDays = [...new Set([...pattern].sort((a, b) => order(a.weekday) - order(b.weekday)).map((p) => SHORT_WEEKDAY[p.weekday] || p.weekdayLabel))];
    const freqText = spw > 0 ? trf('{0} buổi/tuần', { 0: spw }) : trf('{0} buổi/tuần', { 0: pattern.length });
    return `${freqText} · ${uniqueDays.join(', ')}`;
  }
  return trf('{0} buổi · {1} phút/buổi', { 0: totalSessions || 0, 1: sessionMinutes || 90 });
}

export default function MentorClassWorkspace() {
  const { tr, trf } = useLocale();
  const navigate = useNavigate();
  const { cohortId: pathCohortId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const sessionUserId = getSession()?.userId ?? null;

  const queryCohortId = searchParams.get('cohortId');
  const activeCohortIdParam = pathCohortId || queryCohortId || '';
  const rawSection = searchParams.get('section') || 'overview';
  // Attendance now lives inside Học viên (Attendance Mode); legacy `section=attendance` links resolve there.
  const normalizedSection = rawSection === 'attendance' ? 'learners' : rawSection;
  const activeSection = TABS.some((t) => t.id === normalizedSection) ? normalizedSection : 'overview';

  const [courses, setCourses] = useState([]);
  const [cohorts, setCohorts] = useState([]);
  const [complaints, setComplaints] = useState([]);
  const [complaintsError, setComplaintsError] = useState(false);

  const [homeworkState, setHomeworkState] = useState({ cohortId: null, items: [] });
  const [homeworkLoading, setHomeworkLoading] = useState(false);
  const [homeworkError, setHomeworkError] = useState(null);
  const [homeworkTick, setHomeworkTick] = useState(0);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [busy, setBusy] = useState(false);

  const [search, setSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const refreshSeqRef = useRef(0);
  const inFlightRefreshRef = useRef(null);
  const loadAllInFlightRef = useRef(null);
  const expiredHoldSyncedIdsRef = useRef(new Set());
  const refreshFromEventsRef = useRef(null);

  const [sessionSelection, setSessionSelection] = useState({ cohortId: null, number: null });
  // Attendance Mode inside the Học viên tab:
  // { cohortId, open, supplementSessionId, draftSessionId, draft: { [courseId]: 'Present' | 'Absent' } }.
  const [attendanceModeState, setAttendanceModeState] = useState(null);
  const [supportModalState, setSupportModalState] = useState(null);
  const [scheduleDrawerState, setScheduleDrawerState] = useState({ cohortId: null, open: false });
  const [cancelRecruitingState, setCancelRecruitingState] = useState(null);
  const [detailCohortId, setDetailCohortId] = useState(null);
  const [handledDetailRequest, setHandledDetailRequest] = useState('');
  const [learnerProfileCourse, setLearnerProfileCourse] = useState(null);
  const blockedToastRef = useRef('');

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  async function runClassAction(path, title, confirmOptions = {}) {
    if (!await confirmAction({ title, confirmLabel: title, ...confirmOptions })) return;
    setBusy(true);
    try {
      await coursePost(path);
      await loadAll();
      await invalidateSidebarCounters(queryClient);
    } catch (error) {
      notify.apiError(error, tr('Không thể cập nhật lớp học.'));
    } finally { setBusy(false); }
  }

  function requestCloseEnrollment(cohort) {
    const cohortId = cohort?.id ?? cohort?.cohortId;
    if (!cohortId) return;

    const confirmedCount = Number(
      cohort.confirmedEnrolledCount
      ?? cohort.confirmedCount
      ?? cohort.enrolledCount
      ?? 0,
    ) || 0;
    const capacity = Number(
      cohort.capacitySnapshot
      ?? cohort.capacity
      ?? 0,
    ) || 0;
    const totalSessions = Number(
      cohort.totalSessions
      ?? cohort.progress?.totalSessions
      ?? cohort.sessions?.length
      ?? 0,
    ) || 0;

    return runClassAction(
      `/cohorts/${cohortId}/close-enrollment`,
      tr('Chốt lớp & bắt đầu'),
      {
        title: 'Xác nhận mở lớp',
        description: trf(
          'Lớp hiện có {0}/{1} học viên đã ghi danh và tổng cộng {2} buổi học. Sau khi xác nhận, tuyển sinh sẽ kết thúc và không gian lớp học được mở ngay.',
          { 0: confirmedCount, 1: capacity || '—', 2: totalSessions },
        ),
        confirmLabel: 'Xác nhận mở lớp',
        cancelLabel: 'Hủy',
        tone: 'brand',
      },
    );
  }

  function loadAll() {
    if (loadAllInFlightRef.current) return loadAllInFlightRef.current;
    const request = Promise.all([
      courseGet(),
      getCohorts(),
      getCohortComplaints()
        .then((res) => ({ ok: true, data: res }))
        .catch(() => ({ ok: false, data: [] })),
    ]).then(([coursesData, cohortsData, complaintsRes]) => {
      setCourses(Array.isArray(coursesData) ? coursesData : []);
      setCohorts(Array.isArray(cohortsData) ? cohortsData : []);
      setComplaintsError(!complaintsRes.ok);
      setComplaints(Array.isArray(complaintsRes.data) ? complaintsRes.data : []);
      setLoadError(null);
    });
    loadAllInFlightRef.current = request;
    const clear = () => {
      if (loadAllInFlightRef.current === request) loadAllInFlightRef.current = null;
    };
    request.then(clear, clear);
    return request;
  }

  useEffect(() => {
    let alive = true;
    Promise.resolve()
      .then(() => loadAll())
      .catch((e) => {
        if (alive) setLoadError(e);
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  // Tự động loại bỏ giữ chỗ hết hạn đúng thời điểm trên UI và đồng bộ lại dữ liệu lớp.
  useEffect(() => {
    const now = Date.now();
    let hasNewlyExpired = false;
    let earliestExpiryMs = Infinity;

    const holdCandidates = [
      ...courses.filter((course) => String(course?.status || '').toLowerCase() === 'pendingpayment'),
      ...cohorts.flatMap((cohort) => (
        Array.isArray(cohort?.activeHoldCourses) ? cohort.activeHoldCourses : []
      )),
    ];

    for (const c of holdCandidates) {
      const expiresAt = c?.paymentExpiresAt ?? c?.paymentExpiresAtUtc;
      if (!expiresAt) continue;
      const expMs = parseUtcDate(expiresAt)?.getTime();
      if (!Number.isFinite(expMs)) continue;
      if (expMs <= now) {
        if (!expiredHoldSyncedIdsRef.current.has(c.id)) {
          expiredHoldSyncedIdsRef.current.add(c.id);
          hasNewlyExpired = true;
        }
      } else if (expMs < earliestExpiryMs) {
        earliestExpiryMs = expMs;
      }
    }

    if (hasNewlyExpired) {
      const immediateTimerId = setTimeout(() => {
        void loadAll().catch(() => {});
      }, 0);
      return () => clearTimeout(immediateTimerId);
    }

    if (!Number.isFinite(earliestExpiryMs)) return undefined;
    const delayMs = Math.max(150, earliestExpiryMs - now + 200);
    const timeoutId = setTimeout(() => {
      setNowMs(Date.now());
      void loadAll().catch(() => {});
    }, delayMs);
    return () => clearTimeout(timeoutId);
  }, [courses, cohorts, nowMs]);

  const mentorCohortEntries = useMemo(() => {
    const byId = new Map();
    const courseCohortIds = new Set(courses.map((c) => c.cohortId).filter(Boolean));
    const cohortById = new Map(cohorts.map((g) => [Number(g.id), g]));

    for (const c of courses) {
      if (!c.cohortId) continue;
      const cid = Number(c.cohortId);
      const cohortObj = cohortById.get(cid) || null;
      const existing = byId.get(cid) || {
        cohortId: cid,
        cohortObj,
        name: cohortObj?.name || c.cohortName || c.name || tr('Lớp học JLPT'),
        level: cohortObj?.level || c.level || 'JLPT',
        status: cohortObj?.status || c.status || 'Active',
        startsAt: cohortObj?.startsAt || c.startsAt,
        endsAt: cohortObj?.endsAt || c.endsAt,
        totalSessions: cohortObj?.totalSessions ?? c.totalSessions ?? 0,
        sessionMinutes: cohortObj?.sessionMinutes ?? c.sessionMinutes ?? 90,
        sessionsPerWeek: cohortObj?.sessionsPerWeek ?? c.sessionsPerWeek ?? 0,
        courseDurationWeeks: cohortObj?.courseDurationWeeks ?? c.courseDurationWeeks ?? null,
        courseObjective: cohortObj?.courseObjective || null,
        attachments: Array.isArray(cohortObj?.attachments) ? cohortObj.attachments : [],
        sourceProposalId: cohortObj?.sourceProposalId || null,
        capacity: cohortObj?.capacitySnapshot || cohortObj?.capacity || null,
        price: cohortObj?.price ?? cohortObj?.tuitionPerLearner ?? c.amount ?? 0,
        enrolledCourses: [],
        holdCourses: [],
        allCourses: [],
      };
      existing.allCourses.push(c);
      if (isConfirmedClassEnrollment(c)) {
        const lid = c.learnerId ?? `course-${c.id}`;
        const prevIdx = existing.enrolledCourses.findIndex((x) => (x.learnerId ?? `course-${x.id}`) === lid);
        if (prevIdx < 0) existing.enrolledCourses.push(c);
        else if (Number(c.id) > Number(existing.enrolledCourses[prevIdx].id)) existing.enrolledCourses[prevIdx] = c;
      } else if (isActivePaymentHold(c, nowMs)) {
        const lid = c.learnerId ?? `course-${c.id}`;
        const prevIdx = existing.holdCourses.findIndex((x) => (x.learnerId ?? `course-${x.id}`) === lid);
        if (prevIdx < 0) existing.holdCourses.push(c);
        else if (Number(c.id) > Number(existing.holdCourses[prevIdx].id)) existing.holdCourses[prevIdx] = c;
      }
      byId.set(cid, existing);
    }

    for (const ch of cohorts) {
      const cid = Number(ch.id);
      const isMine = courseCohortIds.has(cid) || (sessionUserId && String(ch.mentorId) === String(sessionUserId));
      if (!isMine || byId.has(cid)) continue;
      byId.set(cid, {
        cohortId: cid,
        cohortObj: ch,
        name: ch.name || trf('Lớp JLPT {0}', { 0: ch.level || '' }).trim(),
        level: ch.level || 'JLPT',
        status: ch.status || 'Published',
        startsAt: ch.startsAt,
        endsAt: ch.endsAt,
        totalSessions: ch.totalSessions ?? (ch.sessions?.length || 0),
        sessionMinutes: ch.sessionMinutes ?? 90,
        sessionsPerWeek: ch.sessionsPerWeek ?? 0,
        courseDurationWeeks: ch.courseDurationWeeks ?? null,
        courseObjective: ch.courseObjective || null,
        attachments: Array.isArray(ch.attachments) ? ch.attachments : [],
        sourceProposalId: ch.sourceProposalId || null,
        capacity: ch.capacitySnapshot || ch.capacity || null,
        price: ch.price ?? ch.tuitionPerLearner ?? 0,
        enrolledCourses: [],
        holdCourses: [],
        allCourses: [],
      });
    }

    return [...byId.values()].map((entry) => {
      const confirmedLearnerKeys = new Set(
        entry.enrolledCourses.map((c) => c.learnerId ?? `course-${c.id}`),
      );
      const cohortHoldCourses = Array.isArray(entry.cohortObj?.activeHoldCourses)
        ? entry.cohortObj.activeHoldCourses.map((hold) => ({
          ...hold,
          cohortId: entry.cohortId,
          paymentExpiresAt: hold.paymentExpiresAt ?? hold.paymentExpiresAtUtc ?? null,
        }))
        : [];
      // The cohort payload is the shared source for both the table count and drawer roster.
      // Fall back to course results only when talking to an older API that omits the list.
      const mergedHoldCourses = Array.isArray(entry.cohortObj?.activeHoldCourses)
        ? cohortHoldCourses
        : entry.holdCourses;
      const holdByLearner = new Map();
      mergedHoldCourses.forEach((course) => {
        const learnerKey = course.learnerId ?? `course-${course.id}`;
        const previous = holdByLearner.get(learnerKey);
        holdByLearner.set(learnerKey, previous
          ? {
            ...previous,
            ...course,
            learnerName: course.learnerName || previous.learnerName,
            learnerAvatarUrl: course.learnerAvatarUrl || previous.learnerAvatarUrl,
            paymentExpiresAt: course.paymentExpiresAt || previous.paymentExpiresAt,
          }
          : course);
      });
      const cleanHoldCourses = [...holdByLearner.values()]
        .filter((c) => !confirmedLearnerKeys.has(c.learnerId ?? `course-${c.id}`))
        .sort((a, b) => Number(b.id) - Number(a.id));
      const rosterCourses = [...entry.enrolledCourses, ...cleanHoldCourses];

      const repCourse = entry.enrolledCourses.find((c) => c.status === 'Active')
        || entry.enrolledCourses[0]
        || entry.allCourses[0]
        || null;

      // Deduplicate strictly by session number; use cohortObj.sessions.startTime as authoritative schedule source even when 0 learners exist.
      const sessionMap = new Map();
      (entry.cohortObj?.sessions || []).forEach((s) => {
        const startIso = s.scheduledAt || s.startTime || null;
        sessionMap.set(Number(s.number), {
          id: s.id ?? s.number,
          number: Number(s.number),
          availabilityId: s.availabilityId || null,
          scheduledAt: startIso,
          startTime: s.startTime || startIso,
          endTime: s.endTime || null,
          roomId: s.roomId || null,
          status: entry.status === 'Cancelled' ? 'Cancelled' : (s.status || 'Scheduled'),
          lifecycleStatus: s.lifecycleStatus ?? s.status,
          classSessionId: s.id,
          canMarkAttendance: s.canMarkAttendance,
          canSupplementAttendance: s.canSupplementAttendance,
          pendingAttendanceCount: Number(s.pendingAttendanceCount) || 0,
          canJoinRoom: s.canJoinRoom,
          actualStartedAtUtc: s.actualStartedAtUtc,
          actualEndedAtUtc: s.actualEndedAtUtc,
        });
      });

      (repCourse?.sessions || []).forEach((s) => {
        const num = Number(s.number);
        const cur = sessionMap.get(num) || {};
        sessionMap.set(num, {
          ...cur,
          id: s.id ?? cur.id ?? num,
          number: num,
          attempt: s.attempt,
          scheduledAt: cur.scheduledAt || s.scheduledAt,
          startTime: cur.startTime || s.scheduledAt,
          endTime: cur.endTime || null,
          meetingUrl: s.meetingUrl,
          roomId: findRoomId(s, entry.cohortObj) || cur.roomId,
          status: cur.lifecycleStatus || s.status || cur.status || 'Scheduled',
          note: s.note,
          sessionCompleted: cur.lifecycleStatus != null ? cur.lifecycleStatus === 'Completed' : (Boolean(s.confirmedAt)
            || s.status === 'Completed' || s.status === 'Present' || s.status === 'Absent' || s.status === 'ExcusedAbsent'),
        });
      });

      const sessions = [...sessionMap.values()].sort((a, b) => Number(a.number) - Number(b.number));
      const confirmedCount = entry.cohortObj?.confirmedEnrolledCount ?? entry.enrolledCourses.length;
      const serverHoldCount = entry.cohortObj?.pendingHoldCount;
      const pendingHoldCount = serverHoldCount !== null && serverHoldCount !== undefined
        && Number.isFinite(Number(serverHoldCount))
        ? Math.max(0, Number(serverHoldCount))
        : cleanHoldCourses.length;
      const seatsAvailable = entry.cohortObj?.seatsAvailable ?? (
        entry.capacity != null ? Math.max(0, Number(entry.capacity) - confirmedCount - pendingHoldCount) : null
      );

      const lifecycle = resolveClassLifecycleStatus({
        cohortStatus: entry.status,
        confirmedEnrolledCount: confirmedCount,
        enrolledCount: entry.cohortObj?.enrolledCount ?? confirmedCount,
        capacity: entry.capacity,
        maxLearners: entry.capacity,
        startsAt: entry.startsAt,
        enrollmentClosesAtUtc: entry.cohortObj?.enrollmentClosesAtUtc ?? null,
        enrollmentClosedAtUtc: entry.cohortObj?.enrollmentClosedAtUtc ?? null,
        isEnrollmentWindowOpen: entry.cohortObj?.isEnrollmentWindowOpen,
        isWorkScheduleEligible: entry.cohortObj?.isWorkScheduleEligible,
        isWorkspaceOpen: entry.cohortObj?.isWorkspaceOpen,
        totalSessions: entry.totalSessions || sessions.length,
        sessions,
        enrolledCourses: entry.enrolledCourses,
        nowMs,
      });

      const stepProgression = resolveClassSessionsStepByStep({
        sessions,
        cohortStatus: entry.status,
        lifecycleId: lifecycle.id,
        sessionMinutes: entry.sessionMinutes || 90,
        nowMs,
        requireRoomStartForLive: false,
      });
      const durationMinutes = entry.sessionMinutes || 90;
      const candidateNext = sessions.find((session) => session.canJoinRoom === true)
        || stepProgression.activeOrNextSession;
      let nextSession = null;
      let liveSession = null;

      if (stepProgression.liveSession) {
        const ls = stepProgression.liveSession;
        const joinState = getSessionJoinState(
          ls,
          repCourse ? { ...repCourse, paymentStatus: 'Paid', status: 'Active' } : null,
          nowMs,
          { lifecycleId: lifecycle.id },
        );
        if (joinState.canJoin && ls.roomId) liveSession = ls;
      }

      if (candidateNext) {
        const joinState = getSessionJoinState(
          candidateNext,
          repCourse ? { ...repCourse, paymentStatus: 'Paid', status: 'Active' } : null,
          nowMs,
          { lifecycleId: lifecycle.id },
        );
        nextSession = {
          ...candidateNext,
          canJoin: Boolean(joinState.canJoin && candidateNext.roomId),
        };
      }

      // Actionable count = completed sessions (real lifecycle) that still need "Điểm danh bổ sung" (server capability).
      const pendingAttendanceCount = sessions.filter((s) => s.canSupplementAttendance === true).length;

      const approvedRetakeRequests = entry.allCourses.flatMap((c) =>
        (c.requests || [])
          .filter((r) => r.status === 'Approved')
          .map((r) => ({ ...r, courseId: c.id, learnerName: c.learnerName })),
      );
      const classComplaints = complaints.filter((cp) => Number(cp.cohortId) === entry.cohortId);
      const openComplaintsCount = complaintsError
        ? 0
        : classComplaints.filter((cp) => cp.status === 'Open' || cp.status === 'UnderReview').length;

      const progress = computeClassProgress(sessions, entry.totalSessions || sessions.length);
      const patternText = entry.cohortObj
        ? schedulePatternText(entry.cohortObj.schedulePattern, entry.cohortObj.sessions)
        : (sessions.length > 0 ? schedulePatternText([], sessions) : '');
      const effectiveTotalSessions = progress.totalSessions || entry.totalSessions || sessions.length || 0;
      const totalTeachingHours = entry.cohortObj?.totalTeachingHours
        ?? (effectiveTotalSessions > 0 ? Math.round(((effectiveTotalSessions * durationMinutes) / 60) * 10) / 10 : 0);

      const isPreClose = entry.status === 'Draft' || isPreEnrollmentCloseLifecycle(lifecycle.id);
      const isWorkspaceOpen = typeof entry.cohortObj?.isWorkspaceOpen === 'boolean'
        ? entry.cohortObj.isWorkspaceOpen
        : (!isPreClose && lifecycle.id !== 'Cancelled' && confirmedCount >= 1);

      return {
        ...entry,
        holdCourses: cleanHoldCourses,
        rosterCourses,
        confirmedCount,
        pendingHoldCount,
        seatsAvailable,
        totalTeachingHours,
        lifecycle,
        isWorkspaceOpen,
        progress,
        repCourse,
        sessions,
        nextSession,
        liveSession,
        pendingAttendanceCount,
        approvedRetakeRequests,
        classComplaintsCount: classComplaints.length,
        openComplaintsCount,
        patternText,
        compactSchedule: compactScheduleSummary(entry.cohortObj, entry.totalSessions || sessions.length, entry.sessionMinutes, tr, trf),
      };
    });
  }, [courses, cohorts, complaints, complaintsError, sessionUserId, nowMs, tr, trf]);

  const selectedCohort = useMemo(() => {
    if (!activeCohortIdParam) return null;
    const idNum = Number(activeCohortIdParam);
    return mentorCohortEntries.find((c) => c.cohortId === idNum) || null;
  }, [activeCohortIdParam, mentorCohortEntries]);

  const detailParam = Number(searchParams.get('detail'));
  const blockedParam = searchParams.get('blocked');
  const detailRequestKey = !loading && !activeCohortIdParam && detailParam > 0
    && (blockedParam === 'workspace' || mentorCohortEntries.some((cohort) => cohort.cohortId === detailParam))
    ? `${blockedParam || ''}|${detailParam}` : '';
  if (detailRequestKey !== handledDetailRequest) {
    setHandledDetailRequest(detailRequestKey);
    if (detailRequestKey) setDetailCohortId(detailParam);
  }

  useEffect(() => {
    if (loading || activeCohortIdParam) return;
    if (blockedParam === 'workspace') {
      const key = `mentor|${detailParam}`;
      if (blockedToastRef.current !== key) {
        blockedToastRef.current = key;
        notify.info(
          tr('Lớp học chưa mở. Bạn có thể xem thông tin lớp trước nhé.'),
          '',
          { key: 'workspace-locked-redirect' },
        );
      }
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.delete('blocked');
        next.delete('detail');
        return next;
      }, { replace: true });
      return;
    }
    if (detailParam > 0 && mentorCohortEntries.some((c) => c.cohortId === detailParam)) {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.delete('detail');
        return next;
      }, { replace: true });
    }
  }, [loading, activeCohortIdParam, detailParam, blockedParam, mentorCohortEntries, setSearchParams, tr]);

  const detailEntry = useMemo(
    () => (detailCohortId ? mentorCohortEntries.find((c) => c.cohortId === Number(detailCohortId)) || null : null),
    [detailCohortId, mentorCohortEntries],
  );

  const detailModalCohort = useMemo(() => {
    if (!detailEntry) return null;
    const base = detailEntry.cohortObj || {};
    return {
      ...base,
      id: detailEntry.cohortId,
      name: detailEntry.name,
      level: detailEntry.level,
      status: detailEntry.status,
      startsAt: detailEntry.startsAt,
      endsAt: detailEntry.endsAt,
      capacity: detailEntry.capacity,
      capacitySnapshot: detailEntry.capacity,
      totalSessions: detailEntry.totalSessions,
      sessionMinutes: detailEntry.sessionMinutes,
      sessionsPerWeek: detailEntry.sessionsPerWeek,
      courseDurationWeeks: detailEntry.courseDurationWeeks,
      totalTeachingHours: detailEntry.totalTeachingHours,
      confirmedEnrolledCount: detailEntry.confirmedCount,
      enrolledCount: detailEntry.confirmedCount,
      pendingHoldCount: detailEntry.pendingHoldCount,
      canSelfCancelRecruiting: base.canSelfCancelRecruiting,
      isWorkspaceOpen: detailEntry.isWorkspaceOpen,
      enrollmentClosesAtUtc: base.enrollmentClosesAtUtc ?? null,
      enrollmentClosedAtUtc: base.enrollmentClosedAtUtc ?? null,
      schedulePattern: base.schedulePattern ?? null,
      sessions: detailEntry.sessions || [],
      courseObjective: base.courseObjective ?? null,
      attachments: base.attachments ?? [],
      cancellationReason: base.cancellationReason ?? null,
    };
  }, [detailEntry]);

  const activeCohortId = selectedCohort?.cohortId ?? null;
  const cohortHomework = useMemo(
    () => (homeworkState.cohortId === activeCohortId ? homeworkState.items : []),
    [homeworkState, activeCohortId],
  );
  const selectedSessionNumber =
    sessionSelection.cohortId === activeCohortId ? sessionSelection.number : null;
  const attendanceMode = attendanceModeState?.cohortId === activeCohortId ? attendanceModeState : null;
  const supportModal = supportModalState?.cohortId === activeCohortId ? supportModalState : null;
  const scheduleDrawerOpen = Boolean(
    scheduleDrawerState.open && scheduleDrawerState.cohortId === activeCohortId,
  );

  const setSupportModal = useCallback(
    (updater) => {
      if (typeof updater === 'function') {
        setSupportModalState((cur) => {
          const next = updater(cur?.cohortId === activeCohortId ? cur : null);
          return next ? { ...next, cohortId: activeCohortId } : null;
        });
      } else {
        setSupportModalState(updater ? { ...updater, cohortId: activeCohortId } : null);
      }
    },
    [activeCohortId],
  );

  const setScheduleDrawerOpen = useCallback(
    (open) => {
      setScheduleDrawerState(open ? { cohortId: activeCohortId, open: true } : { cohortId: null, open: false });
    },
    [activeCohortId],
  );

  useEffect(() => {
    if (!activeCohortId) return undefined;
    let alive = true;
    const reqCohortId = activeCohortId;
    Promise.resolve()
      .then(() => {
        if (!alive) return null;
        setHomeworkLoading(true);
        setHomeworkError(null);
        return getCohortHomework(reqCohortId);
      })
      .then((rows) => {
        if (!alive || rows == null) return;
        setHomeworkState({
          cohortId: reqCohortId,
          items: Array.isArray(rows) ? rows : [],
        });
      })
      .catch((e) => {
        if (alive) setHomeworkError(e);
      })
      .finally(() => alive && setHomeworkLoading(false));
    return () => {
      alive = false;
    };
  }, [activeCohortId, homeworkTick]);

  const handleRefresh = () => {
    if (inFlightRefreshRef.current) return inFlightRefreshRef.current;
    const seq = ++refreshSeqRef.current;
    setRefreshing(true);
    const reqCohortId = selectedCohort?.cohortId;
    const job = Promise.all([
      loadAll(),
      reqCohortId
        ? getCohortHomework(reqCohortId)
            .then((rows) => {
              if (refreshSeqRef.current === seq) {
                setHomeworkState({
                  cohortId: reqCohortId,
                  items: Array.isArray(rows) ? rows : [],
                });
                setHomeworkError(null);
              }
            })
            .catch(() => {})
        : Promise.resolve(),
    ])
      .catch((e) => {
        if (refreshSeqRef.current === seq) {
          if (mentorCohortEntries.length === 0) setLoadError(e);
          else notify.apiError(e, tr('Không thể làm mới dữ liệu lớp.'));
        }
      })
      .finally(() => {
        if (inFlightRefreshRef.current === job) inFlightRefreshRef.current = null;
        if (refreshSeqRef.current === seq) setRefreshing(false);
      });
    inFlightRefreshRef.current = job;
    return job;
  };

  useEffect(() => {
    refreshFromEventsRef.current = handleRefresh;
  });
  useEffect(() => {
    let timerId;
    let lastRefreshAt = Date.now();
    const scheduleRefresh = () => {
      if (document.visibilityState === 'hidden') return;
      clearTimeout(timerId);
      timerId = setTimeout(() => {
        lastRefreshAt = Date.now();
        setNowMs(lastRefreshAt);
        void refreshFromEventsRef.current?.();
      }, 250);
    };
    // Returning to the tab (focus / visibility) only resyncs when data is older than 30s, so rapid
    // focus/visibility toggles never cause a refetch storm or a flickering refresh indicator.
    const RETURN_REFRESH_MIN_MS = 30_000;
    const onReturn = () => {
      if (Date.now() - lastRefreshAt < RETURN_REFRESH_MIN_MS) return;
      scheduleRefresh();
    };
    const onStorage = (event) => {
      if (event.key === 'rikipath:payment-updated') scheduleRefresh();
    };
    const onNotification = (event) => {
      const detail = event?.detail;
      const type = String(detail?.type || '').toLowerCase();
      const path = String(detail?.linkUrl || detail?.link || '').toLowerCase().split(/[?#]/, 1)[0];
      if (!type && !path) {
        scheduleRefresh();
      } else if (!type.includes('homework') && (
        ['payment', 'cohort', 'study-course', 'enrollment'].some((word) => type.includes(word))
        || ['/my-courses', '/mentor-study-courses', '/cohorts'].some((prefix) => path.startsWith(prefix))
      )) {
        scheduleRefresh();
      }
    };
    window.addEventListener(NOTIFICATION_EVENT, onNotification);
    window.addEventListener('rikipath:payment-updated', scheduleRefresh);
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', onReturn);
    document.addEventListener('visibilitychange', onReturn);
    return () => {
      clearTimeout(timerId);
      window.removeEventListener(NOTIFICATION_EVENT, onNotification);
      window.removeEventListener('rikipath:payment-updated', scheduleRefresh);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', onReturn);
      document.removeEventListener('visibilitychange', onReturn);
    };
  }, []);

  async function runAction(fn, message = 'Đã lưu thay đổi.', opts = {}) {
    if (busy) return;
    setBusy(true);
    const key = opts.key || 'mentor-class-action';
    const toastId = opts.silentLoading ? null : notify.loading(opts.loading || 'Đang xử lý…', '', { key });
    try {
      const result = await fn();
      if (opts.refresh === 'homework') {
        if (selectedCohort?.cohortId) setHomeworkTick((t) => t + 1);
      } else {
        await loadAll();
      }
      void invalidateSidebarCounters(queryClient);
      const resolved = typeof message === 'function' ? message(result) : message;
      if (resolved) {
        notify.success(resolved, '', { id: toastId || undefined, key, replace: true });
      } else if (toastId) {
        notify.dismiss(toastId);
      }
    } catch (e) {
      notify.apiError(e, opts.errorTitle || 'Chưa thực hiện được', { id: toastId || undefined, key, replace: true });
      throw e;
    } finally {
      setBusy(false);
    }
  }

  function openCohort(cid, section = 'overview') {
    setSessionSelection({ cohortId: null, number: null });
    setScheduleDrawerState({ cohortId: null, open: false });
    setAttendanceModeState(null);
    setSupportModalState(null);
    navigate(`/mentor-study-courses/${cid}/?section=${section}`);
  }

  function switchSection(section) {
    if (!selectedCohort) return;
    const next = new URLSearchParams(searchParams);
    next.set('section', section);
    next.delete('cohortId');
    setSearchParams(next, { replace: true });
  }

  const attachmentPreview = useAttachmentPreview();

  function buildAttachmentFetchers(cohortId, proposalId, attIdx) {
    if (cohortId) {
      return {
        fetchBlob: (download) => fetchCohortAttachmentBlob(cohortId, attIdx, { download }),
        fetchPreview: () => fetchCohortAttachmentPreview(cohortId, attIdx),
      };
    }
    return {
      fetchBlob: (download) => fetchMentorProposalAttachmentBlob(proposalId, attIdx, { download }),
      fetchPreview: () => fetchMentorProposalAttachmentPreview(proposalId, attIdx),
    };
  }

  const levelOptions = useMemo(() => {
    const levels = [...new Set(mentorCohortEntries.map((e) => String(e.level || '').trim()).filter(Boolean))].sort();
    return [
      { value: 'ALL', label: tr('Tất cả') },
      ...levels.map((lvl) => ({ value: lvl, label: formatJlptLevel(lvl) })),
    ];
  }, [mentorCohortEntries, tr]);

  const hasFilters = search.trim() !== '' || levelFilter !== 'ALL' || statusFilter !== 'ALL';
  const resetFilters = () => {
    setSearch('');
    setLevelFilter('ALL');
    setStatusFilter('ALL');
  };

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mentorCohortEntries.filter((entry) => {
      if (statusFilter !== 'ALL' && entry.lifecycle.displayId !== statusFilter) return false;
      if (levelFilter !== 'ALL' && String(entry.level || '').trim().toUpperCase() !== levelFilter.toUpperCase()) return false;
      if (!q) return true;
      const learnerNames = (entry.rosterCourses || entry.enrolledCourses).map((c) => c.learnerName || '').join(' ').toLowerCase();
      return (
        String(entry.name || '').toLowerCase().includes(q)
        || String(entry.level || '').toLowerCase().includes(q)
        || String(entry.patternText || '').toLowerCase().includes(q)
        || learnerNames.includes(q)
      );
    });
  }, [mentorCohortEntries, search, levelFilter, statusFilter]);

  const submittedHomeworkCount = useMemo(
    () => cohortHomework.filter((h) => String(h.status || '').toLowerCase() === 'submitted').length,
    [cohortHomework],
  );

  // Attendance: official class sessions (real lifecycle from Backend). Replaced (rescheduled) slots are never attendable,
  // so they are omitted; the replacement session carries the attendance instead.
  const attendanceSessions = useMemo(() => {
    if (!selectedCohort) return [];
    const raw = Array.isArray(selectedCohort.cohortObj?.sessions) && selectedCohort.cohortObj.sessions.length > 0
      ? selectedCohort.cohortObj.sessions
      : selectedCohort.sessions;
    return raw
      .filter((s) => String(s.lifecycleStatus ?? s.status ?? '') !== 'Rescheduled')
      .map((s) => ({
        classSessionId: s.classSessionId ?? s.id,
        number: Number(s.number),
        availabilityId: s.availabilityId ?? null,
        scheduledAt: s.scheduledAt || s.startTime || null,
        endTime: s.endTime || null,
        status: selectedCohort.lifecycle.id === 'Cancelled' ? 'Cancelled' : (s.lifecycleStatus ?? s.status ?? 'Scheduled'),
        lifecycleStatus: s.lifecycleStatus ?? s.status,
        canMarkAttendance: s.canMarkAttendance === true,
        canSupplementAttendance: s.canSupplementAttendance === true,
        pendingAttendanceCount: Number(s.pendingAttendanceCount) || 0,
        actualEndedAtUtc: s.actualEndedAtUtc || null,
      }))
      .sort((a, b) => a.number - b.number || (parseUtcDate(a.scheduledAt)?.getTime() ?? 0) - (parseUtcDate(b.scheduledAt)?.getTime() ?? 0));
  }, [selectedCohort]);

  const requestedSessionParam = Number(searchParams.get('session')) || null;
  // Real class session id from the Meeting Room ("Điểm danh ngay"); never the session number.
  const requestedSessionIdParam = Number(searchParams.get('sessionId')) || null;

  // Default selection: explicit choice → deep link (?session=N) → in-progress → completed needing supplement → next upcoming → latest.
  const currentCohortSessionMeta = useMemo(() => {
    if (attendanceSessions.length === 0) return null;
    const picked = selectedSessionNumber != null
      ? attendanceSessions.find((s) => String(s.classSessionId) === String(selectedSessionNumber))
      : null;
    if (picked) return picked;
    const linked = (requestedSessionIdParam
      ? attendanceSessions.find((s) => Number(s.classSessionId) === requestedSessionIdParam)
      : null)
      || (requestedSessionParam ? attendanceSessions.find((s) => s.number === requestedSessionParam) : null);
    return linked
      || attendanceSessions.find((s) => s.lifecycleStatus === 'InProgress')
      || attendanceSessions.find((s) => s.canSupplementAttendance)
      || attendanceSessions.find((s) => !['Completed', 'Cancelled'].includes(s.lifecycleStatus))
      || attendanceSessions[attendanceSessions.length - 1];
  }, [attendanceSessions, selectedSessionNumber, requestedSessionParam, requestedSessionIdParam]);

  const sessionRoster = useMemo(() => {
    if (!selectedCohort || !currentCohortSessionMeta) return [];
    const meta = currentCohortSessionMeta;
    return selectedCohort.enrolledCourses
      .map((course) => {
        const list = course.sessions || [];
        const match = (pred) => list.filter(pred).sort((a, b) => Number(b.attempt || 1) - Number(a.attempt || 1))[0] || null;
        const sess = (meta.availabilityId && match((cs) => String(cs.availabilityId) === String(meta.availabilityId)))
          || match((cs) => cs.classSessionId != null && String(cs.classSessionId) === String(meta.classSessionId))
          || null;
        return { course, session: sess };
      })
      .filter((r) => Boolean(r.session))
      .sort((a, b) => String(a.course.learnerName || '').localeCompare(String(b.course.learnerName || ''), 'vi'));
  }, [selectedCohort, currentCohortSessionMeta]);

  // Attendance Mode (inside the Học viên tab). Editing is decided per selected session from Backend capabilities only:
  // in-progress → live marking (save many times); completed with missing results → explicit "Điểm danh bổ sung".
  const attendanceOpen = Boolean(attendanceMode?.open);
  const currentSessionKey = currentCohortSessionMeta ? String(currentCohortSessionMeta.classSessionId) : '';
  const editMode = !attendanceOpen || !currentCohortSessionMeta
    ? null
    : currentCohortSessionMeta.canMarkAttendance
      ? 'live'
      : currentCohortSessionMeta.canSupplementAttendance
        && attendanceMode.supplementSessionId != null
        && String(attendanceMode.supplementSessionId) === currentSessionKey
        ? 'supplement'
        : null;
  const isEditingAttendance = Boolean(editMode);
  const attendanceDraft = useMemo(
    () => (isEditingAttendance && attendanceMode?.draftSessionId != null
      && String(attendanceMode.draftSessionId) === currentSessionKey ? attendanceMode.draft : {}),
    [isEditingAttendance, attendanceMode, currentSessionKey],
  );
  const sessionByCourseId = useMemo(
    () => new Map(sessionRoster.map(({ course, session }) => [course.id, session])),
    [sessionRoster],
  );
  const attendanceChanges = useMemo(() => {
    if (!isEditingAttendance) return [];
    return sessionRoster
      .map(({ course, session }) => {
        if (!Object.prototype.hasOwnProperty.call(attendanceDraft, course.id)) return null;
        const next = attendanceDraft[course.id];
        // Cleared choice: only a result already saved in this live session needs a "clear" (back to Chưa điểm danh).
        if (next == null) {
          return editMode === 'live' && ['Present', 'Absent'].includes(session.status)
            ? { courseId: course.id, status: 'Scheduled' }
            : null;
        }
        return next !== session.status ? { courseId: course.id, status: next } : null;
      })
      .filter(Boolean);
  }, [isEditingAttendance, sessionRoster, attendanceDraft, editMode]);
  const hasUnsavedAttendance = attendanceChanges.length > 0;
  const markedInSession = sessionRoster.filter(({ session }) => ['Present', 'Absent', 'ExcusedAbsent'].includes(session.status)).length;

  // Unsaved attendance choices are never dropped silently: browser unload, in-app navigation, session switch and collapse.
  const { confirmLeave: confirmDiscardAttendance } = useUnsavedGuard(hasUnsavedAttendance, {
    title: tr('Bỏ thay đổi điểm danh?'),
    description: tr('Kết quả điểm danh bạn vừa chọn chưa được lưu.'),
    confirmLabel: tr('Bỏ thay đổi'),
    cancelLabel: tr('Tiếp tục điểm danh'),
  });

  // Deep links land on Học viên with Attendance Mode already open:
  // legacy `?section=attendance[&session=N]` and Meeting Room `?section=learners&attendance=1&sessionId=<id>`.
  const wantsAttendanceMode = rawSection === 'attendance' || searchParams.get('attendance') === '1';
  const attendanceDeepLinkKey = wantsAttendanceMode && activeCohortId
    ? `${activeCohortId}|${searchParams.get('session') || ''}|${searchParams.get('sessionId') || ''}` : '';
  const [handledAttendanceLink, setHandledAttendanceLink] = useState('');
  if (attendanceDeepLinkKey && attendanceDeepLinkKey !== handledAttendanceLink) {
    setHandledAttendanceLink(attendanceDeepLinkKey);
    setAttendanceModeState({ cohortId: activeCohortId, open: true, supplementSessionId: null, draftSessionId: null, draft: {} });
  }
  useEffect(() => {
    if (!wantsAttendanceMode || !activeCohortId) return;
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('section', 'learners');
      next.delete('attendance');
      return next;
    }, { replace: true });
  }, [wantsAttendanceMode, activeCohortId, setSearchParams]);

  // Cross-tab: when the Meeting Room confirms the session ended, refresh from the Backend so this table switches to
  // the locked (view-only) results. The signal itself is never trusted as data.
  const refreshForSignalRef = useRef(null);
  useEffect(() => {
    refreshForSignalRef.current = (msg) => {
      if (!activeCohortId || msg.cohortId !== Number(activeCohortId)) return;
      if (msg.type !== 'session-ended') return;
      setAttendanceModeState((cur) => (cur ? { ...cur, supplementSessionId: null, draftSessionId: null, draft: {} } : cur));
      notify.success(tr('Điểm danh đã hoàn tất và buổi học đã kết thúc. Kết quả đã được chốt.'), '', { key: 'attendance-session-ended' });
      void handleRefresh();
    };
  });
  useEffect(() => subscribeAttendanceSignals((msg) => refreshForSignalRef.current?.(msg)), []);

  function openAttendanceMode() {
    setAttendanceModeState({ cohortId: activeCohortId, open: true, supplementSessionId: null, draftSessionId: null, draft: {} });
  }

  function collapseAttendanceMode() {
    setAttendanceModeState((cur) => (cur ? { ...cur, open: false, supplementSessionId: null, draftSessionId: null, draft: {} } : cur));
  }

  async function toggleAttendanceMode() {
    if (!attendanceOpen) {
      openAttendanceMode();
      return;
    }
    if (hasUnsavedAttendance && !await confirmDiscardAttendance()) return;
    collapseAttendanceMode();
  }

  function startSupplement() {
    if (!currentCohortSessionMeta) return;
    setAttendanceModeState((cur) => (cur ? { ...cur, supplementSessionId: currentCohortSessionMeta.classSessionId } : cur));
  }

  function setDraftStatus(courseId, status) {
    setAttendanceModeState((cur) => {
      if (!cur) return cur;
      const sameSession = cur.draftSessionId != null && String(cur.draftSessionId) === currentSessionKey;
      return {
        ...cur,
        draftSessionId: currentCohortSessionMeta?.classSessionId ?? null,
        draft: { ...(sameSession ? cur.draft : {}), [courseId]: status },
      };
    });
  }

  async function selectAttendanceSession(classSessionId) {
    if (String(classSessionId) === currentSessionKey) return;
    if (hasUnsavedAttendance && !await confirmDiscardAttendance()) return;
    setAttendanceModeState((cur) => (cur ? { ...cur, supplementSessionId: null, draftSessionId: null, draft: {} } : cur));
    setSessionSelection({ cohortId: activeCohortId, number: classSessionId });
  }

  // Hủy: discard unsaved choices (saved results stay as they are) and collapse back to the default roster.
  function cancelAttendance() {
    collapseAttendanceMode();
  }

  async function saveAttendance() {
    if (!currentCohortSessionMeta || attendanceChanges.length === 0) return;
    try {
      await runAction(
        () => coursePost(
          `/cohorts/${activeCohortId}/sessions/${currentCohortSessionMeta.classSessionId}/attendance`,
          { items: attendanceChanges },
        ),
        tr('Đã lưu điểm danh.'),
        { key: 'cohort-attendance-save', loading: tr('Đang lưu điểm danh…') },
      );
      // Signal only (after the Backend confirmed the save): a Meeting tab waiting to end re-verifies on its own.
      publishAttendanceSignal({
        type: 'attendance-saved',
        cohortId: Number(activeCohortId),
        sessionId: Number(currentCohortSessionMeta.classSessionId),
      });
      collapseAttendanceMode();
    } catch {
      // runAction already surfaced the API error; keep every choice so the mentor can retry.
    }
  }

  // "Kết thúc buổi học" lives only in Phòng học RikiPath (Mentor leave menu); the workspace never ends a session.

  // Overview "buổi học cần điểm danh bổ sung" task → Học viên with Attendance Mode on the first session needing it.
  function goToPendingAttendance() {
    const target = attendanceSessions.find((s) => s.canSupplementAttendance);
    if (target) setSessionSelection({ cohortId: activeCohortId, number: target.classSessionId });
    if (activeSection !== 'learners') switchSection('learners');
    openAttendanceMode();
  }

  const calendarRepresentativeCourse = useMemo(() => {
    if (!selectedCohort) return null;
    if (selectedCohort.repCourse && isConfirmedClassEnrollment(selectedCohort.repCourse)) {
      return selectedCohort.repCourse;
    }
    return {
      id: selectedCohort.cohortId,
      cohortId: selectedCohort.cohortId,
      name: selectedCohort.name,
      sessionMinutes: selectedCohort.sessionMinutes,
      status: selectedCohort.status,
      paymentStatus: 'Paid',
      sessions: selectedCohort.sessions,
    };
  }, [selectedCohort]);

  // Directory DataTable Columns (adaptive: anchored first & last, flexible middle)
  const directoryColumns = [
    {
      key: 'name',
      header: tr('Lớp học'),
      alignment: 'left',
      preferredWidth: '26%',
      minWidth: '200px',
      maxWidth: '330px',
      truncate: 2,
      sortValue: (row) => row.name || '',
      render: (row) => (
        <button
          type="button"
          onClick={() => (row.isWorkspaceOpen ? openCohort(row.cohortId, 'overview') : setDetailCohortId(row.cohortId))}
          title={row.name}
          className="rp-focus block w-full rounded text-left text-[14px] font-semibold leading-5 text-rp-text transition-colors hover:text-[#C84666]"
        >
          {row.name}
        </button>
      ),
    },
    {
      key: 'level',
      header: tr('Cấp độ'),
      compact: true,
      alignment: 'center',
      flexWeight: 0.75,
      minWidth: '84px',
      maxWidth: '120px',
      sortValue: (row) => formatJlptLevel(row.level) || row.level || '',
      render: (row) => {
        const levelLabel = formatJlptLevel(row.level) || row.level;
        return levelLabel
          ? <span className="whitespace-nowrap text-[13.5px] font-medium text-rp-text">{levelLabel}</span>
          : <span className="text-[13px] text-rp-text-muted">—</span>;
      },
    },
    {
      key: 'duration',
      header: tr('Thời gian học'),
      alignment: 'left',
      compact: true,
      flexWeight: 1.45,
      minWidth: '185px',
      maxWidth: '250px',
      sortValue: (row) => parseUtcDate(row.startsAt)?.getTime() ?? 0,
      render: (row) => {
        const totalSessions = Number(row.progress?.totalSessions || row.totalSessions || 0);
        const weeks = cohortWeeksOf({ ...row, totalSessions });
        const metaParts = [
          weeks > 0 ? trf('{0} tuần', { 0: weeks }) : null,
          totalSessions > 0 ? trf('{0} buổi', { 0: totalSessions }) : null,
        ].filter(Boolean);
        return (
          <div className="space-y-0.5">
            <div className="whitespace-nowrap text-[13.5px] font-medium leading-5 tabular-nums text-rp-text">
              {fmtDateOnly(row.startsAt)} – {fmtDateOnly(row.endsAt)}
            </div>
            <div className="whitespace-nowrap text-[12.5px] leading-4 tabular-nums text-rp-text-muted">
              {metaParts.length > 0 ? metaParts.join(' · ') : '—'}
            </div>
          </div>
        );
      },
    },
    {
      key: 'capacity',
      header: tr('Sĩ số'),
      compact: true,
      alignment: 'center',
      flexWeight: 1.1,
      minWidth: '116px',
      maxWidth: '165px',
      sortValue: (row) => Number(row.confirmedCount || 0),
      render: (row) => {
        const cap = Number(row.capacity || 0);
        return (
          <EnrollmentCapacityCell
            confirmedCount={row.confirmedCount}
            capacity={cap}
            holdCount={row.pendingHoldCount}
            holdLabel={trf('+{0} giữ chỗ', { 0: row.pendingHoldCount })}
            progressLabel={trf('Đã ghi danh: {0}/{1} học viên', { 0: row.confirmedCount, 1: cap })}
          />
        );
      },
    },
    {
      key: 'progress',
      header: tr('Tiến trình'),
      compact: true,
      alignment: 'center',
      flexWeight: 1.05,
      minWidth: '112px',
      maxWidth: '160px',
      sortValue: (row) => {
        const isUnopened = row.status === 'Draft'
          || isPreEnrollmentCloseLifecycle(row.lifecycle?.id)
          || (!row.isWorkspaceOpen && row.lifecycle?.id !== 'Cancelled' && row.lifecycle?.id !== 'Completed');
        return isUnopened ? -1 : Number(row.progress.completedSessions || 0);
      },
      render: (row) => {
        const isUnopened = row.status === 'Draft'
          || isPreEnrollmentCloseLifecycle(row.lifecycle?.id)
          || (!row.isWorkspaceOpen && row.lifecycle?.id !== 'Cancelled' && row.lifecycle?.id !== 'Completed');
        if (isUnopened) {
          return (
            <span className="whitespace-nowrap text-[12.5px] font-medium text-rp-text-muted">
              {tr('Chưa mở lớp')}
            </span>
          );
        }
        if (row.lifecycle?.id === 'Cancelled' && Number(row.progress.completedSessions || 0) === 0) {
          return <span className="whitespace-nowrap text-[12.5px] text-rp-text-muted">—</span>;
        }
        return (
          <span className="whitespace-nowrap tabular-nums text-[13px] font-medium text-rp-text-2">
            {row.progress.completedSessions}/{row.progress.totalSessions || 0} {tr('buổi')}
          </span>
        );
      },
    },
    {
      key: 'status',
      header: tr('Trạng thái'),
      compact: true,
      alignment: 'center',
      flexWeight: 1.25,
      minWidth: '140px',
      maxWidth: '200px',
      sortValue: (row) => (row.status === 'Draft' ? 'Chờ mở lớp' : row.lifecycle?.label || ''),
      render: (row) => {
        if (row.status === 'Draft') {
          return <AdminStatusBadge tone="neutral" label={tr('Chờ mở lớp')} />;
        }
        return <ClassStatusBadge lifecycle={row.lifecycle} context="management" />;
      },
    },
  ];

  // Valid required class sessions (dynamic: excludes cancelled and replaced slots; never hardcoded).
  const requiredSessionTotal = useMemo(() => (
    selectedCohort
      ? countRequiredClassSessions(
        selectedCohort.cohortObj?.sessions?.length ? selectedCohort.cohortObj.sessions : selectedCohort.sessions,
        selectedCohort.progress?.totalSessions || selectedCohort.totalSessions,
      )
      : 0
  ), [selectedCohort]);

  // Learner roster: observation only (participation progress + competency). No status/attendance-score/homework columns.
  // Plain array (not memoized): it closes over the live attendance draft and handlers.
  const learnerColumns = [
    {
      key: 'learner',
      header: tr('Học viên'),
      align: 'left',
      sortValue: (c) => c.learnerName || '',
      render: (c) => (
        <div className="flex items-center gap-2.5">
          <UserAvatar src={c.learnerAvatarUrl} name={c.learnerName || tr('Học viên')} size={32} />
          <div className="min-w-0">
            <p className="truncate font-semibold text-rp-text">{c.learnerName || tr('Học viên')}</p>
            {c.status === 'Transferred' && (
              <p className="text-xs text-rp-text-muted">{tr('Đã chuyển lớp')}</p>
            )}
          </div>
        </div>
      ),
    },
    {
      key: 'enrolledAt',
      header: tr('Ngày ghi danh'),
      align: 'center',
      compact: true,
      flexWeight: 1,
      sortValue: (c) => parseUtcDate(c.enrolledAtUtc || c.paymentConfirmedAtUtc)?.getTime() || 0,
      render: (c) => (
        <span className="whitespace-nowrap tabular-nums text-xs text-rp-text-2">
          {fmtDateOnly(c.enrolledAtUtc || c.paymentConfirmedAtUtc || c.startsAt)}
        </span>
      ),
    },
    {
      key: 'participation',
      header: tr('Số buổi tham gia'),
      align: 'center',
      flexWeight: 1,
      minWidth: '160px',
      maxWidth: '240px',
      sortValue: (c) => computeParticipationProgress(c.sessions || [], requiredSessionTotal).attended,
      render: (c) => {
        const p = computeParticipationProgress(c.sessions || [], requiredSessionTotal);
        return <ParticipationProgressCell attended={p.attended} total={p.total} percent={p.percent} />;
      },
    },
    // Attendance column is always part of the same table (stable structure, no remount). Collapsed it has a 0% track
    // and a 0-width wrapper; opening animates the wrapper (max-width + padding + opacity) so the browser redistributes
    // the other columns smoothly. Cells never pad themselves (px-0!) — the wrapper owns the padding.
    {
      key: 'attendance',
      header: (
        <div className="rp-expand-col mx-auto" data-open={attendanceOpen ? 'true' : 'false'} aria-hidden={!attendanceOpen || undefined}>
          {tr('Điểm danh')}
        </div>
      ),
      align: 'center',
      sortable: false,
      preferredWidth: '0%',
      minWidth: '0px',
      maxWidth: 'none',
      className: 'px-0!',
      headerClassName: 'px-0!',
      render: (c) => {
        const session = sessionByCourseId.get(c.id) || null;
        // Content stays rendered while collapsed (hidden + inert) so the reverse animation has something to fold away.
        let content = null;
        if (selectedCohort) {
          if (!session) {
            content = <span className="text-[13px] text-rp-text-muted">—</span>;
          } else {
            const editable = editMode === 'live'
              ? ['Scheduled', 'Present', 'Absent'].includes(session.status)
              : editMode === 'supplement' && session.status === 'Scheduled';
            if (editable) {
              // An explicit null in the draft = the mentor cleared this row's choice (click the selected option again).
              // In a live session a cleared saved result is saved back to "Chưa điểm danh"; locked results never reach here.
              const current = Object.prototype.hasOwnProperty.call(attendanceDraft, c.id)
                ? attendanceDraft[c.id]
                : (['Present', 'Absent'].includes(session.status) ? session.status : null);
              content = (
                <AttendanceChoice
                  value={current}
                  disabled={busy}
                  learnerName={c.learnerName}
                  className="rp-attendance-reveal"
                  onChange={(val) => setDraftStatus(c.id, val)}
                />
              );
            } else {
              const display = resolveAttendanceDisplay(session, currentCohortSessionMeta?.lifecycleStatus);
              // Mentor sees "Chưa điểm danh" for any started session without a result; upcoming sessions show "—".
              const badgeId = display.id === 'AwaitingSupplement' ? 'Unmarked' : display.id;
              content = <AttendanceStatusBadge status={badgeId === 'Upcoming' ? null : badgeId} />;
            }
          }
        }
        return (
          <div
            className="rp-expand-col mx-auto"
            data-open={attendanceOpen ? 'true' : 'false'}
            aria-hidden={!attendanceOpen || undefined}
            inert={!attendanceOpen || undefined}
          >
            {content}
          </div>
        );
      },
    },
    {
      key: 'actions',
      header: tr('Năng lực'),
      align: 'center',
      sortable: false,
      compact: true,
      render: (c) => (
        <div className="inline-flex flex-nowrap items-center justify-center gap-1.5 whitespace-nowrap">
          <Button
            variant="secondary"
            size="sm"
            iconRight={ArrowRight}
            onClick={() => navigate(`/mentor-study-courses/${selectedCohort.cohortId}/learners/${c.learnerId}/competency`)}
          >
            {tr('Xem năng lực')}
          </Button>
        </div>
      ),
    },
  ];

  const attendanceStepProgression = useMemo(() => {
    if (!selectedCohort) return null;
    return resolveClassSessionsStepByStep({
      sessions: attendanceSessions,
      cohortStatus: selectedCohort.status,
      lifecycleId: selectedCohort.lifecycle?.id,
      sessionMinutes: selectedCohort.sessionMinutes,
      nowMs,
      requireRoomStartForLive: true,
    });
  }, [selectedCohort, attendanceSessions, nowMs]);

  // Derived data for Overview Pending Tasks (hide completely if zero actions exist)
  const overviewPendingTasks = useMemo(() => {
    if (!selectedCohort) return [];
    const list = [];
    if (selectedCohort.pendingAttendanceCount > 0) {
      list.push({
        section: 'attendance',
        count: selectedCohort.pendingAttendanceCount,
        label: 'buổi học cần điểm danh bổ sung',
        cta: 'Điểm danh bổ sung',
      });
    }
    if (submittedHomeworkCount > 0) {
      list.push({
        section: 'homework',
        count: submittedHomeworkCount,
        label: 'bài tập đã nộp chờ chấm',
        cta: 'Chấm bài',
      });
    }
    if ((selectedCohort.openComplaintsCount || 0) > 0) {
      list.push({
        section: 'support',
        count: selectedCohort.openComplaintsCount,
        label: 'khiếu nại cần phản hồi',
        cta: 'Xử lý',
      });
    }
    if (selectedCohort.approvedRetakeRequests.length > 0 && selectedCohort.approvedRetakeRequests.some((r) => !r.mentorSupportPlan)) {
      list.push({
        section: 'support',
        count: selectedCohort.approvedRetakeRequests.filter((r) => !r.mentorSupportPlan).length,
        label: 'yêu cầu lập lộ trình ôn JLPT',
        cta: 'Lập lộ trình',
      });
    }
    return list;
  }, [selectedCohort, submittedHomeworkCount]);

  const canAssignHomework = Boolean(
    selectedCohort
    && (selectedCohort.cohortObj?.canAssignHomework ?? (
      selectedCohort.isWorkspaceOpen
      && ['Upcoming', 'Teaching'].includes(selectedCohort.lifecycle.id)
      && selectedCohort.enrolledCourses.some((c) => ['Paid', 'PartiallyRefunded'].includes(c.paymentStatus) && c.status === 'Active')
    )),
  );
  const isPreStartLifecycle = Boolean(
    selectedCohort && isClassPreStartLifecycle(selectedCohort.lifecycle.id),
  );
  const homeworkBlockMeta = useMemo(() => {
    if (!selectedCohort || canAssignHomework) return { title: '', reason: '' };
    if (selectedCohort.lifecycle.id === 'Cancelled') {
      return {
        title: 'Lớp học đã hủy',
        reason: 'Lớp học đã bị hủy nên không thể giao thêm bài tập.',
      };
    }
    if (selectedCohort.lifecycle.id === 'Completed') {
      return {
        title: 'Lớp học đã hoàn thành',
        reason: 'Lớp học đã kết thúc nên không thể phát hành thêm bài tập.',
      };
    }
    if (selectedCohort.confirmedCount === 0) {
      return {
        title: 'Lớp chưa có học viên ghi danh',
        reason: 'Bạn có thể giao bài tập sau khi lớp có học viên ghi danh chính thức và bắt đầu.',
      };
    }
    if (isPreEnrollmentCloseLifecycle(selectedCohort.lifecycle.id)) {
      return {
        title: 'Khóa học chưa bắt đầu',
        reason: 'Lớp đang trong giai đoạn tuyển sinh; bạn có thể giao bài tập khi lớp bắt đầu.',
      };
    }
    if (selectedCohort.lifecycle.id === 'Upcoming') {
      return {
        title: 'Khóa học chưa bắt đầu',
        reason: 'Bạn có thể giao bài tập khi lớp bắt đầu.',
      };
    }
    if (!selectedCohort.enrolledCourses.some((c) => c.paymentStatus === 'Paid' && c.status === 'Active')) {
      return {
        title: 'Chưa thể giao bài tập',
        reason: 'Chưa có học viên đang theo học trong lớp.',
      };
    }
    return { title: '', reason: '' };
  }, [selectedCohort, canAssignHomework]);

  // Guard direct URL access (/mentor-study-courses/:id/) before enrollment closes & confirms the class.
  if (!loading && selectedCohort && !selectedCohort.isWorkspaceOpen) {
    return <Navigate to={`/mentor-study-courses/?detail=${selectedCohort.cohortId}&blocked=workspace`} replace />;
  }

  return (
    <MentorShell breadcrumb={selectedCohort ? selectedCohort.name : tr('Quản lý lớp học')}>
      <PageContainer width="default" className="relative space-y-4 text-rp-text">
        <MentorCohortInvitationPanel onChanged={loadAll} />
        {refreshing && (
          <div className="pointer-events-none sticky top-2 z-30 h-0 overflow-visible">
            <div className="flex justify-end">
              <div className="pointer-events-auto">
                <RefreshingIndicator active delay={60} />
              </div>
            </div>
          </div>
        )}

        {loading ? (
          <SakuraLoader variant="section" context="cohort" delay={160} />
        ) : loadError && mentorCohortEntries.length === 0 ? (
          <Card>
            <ContextualErrorState
              error={loadError}
              title={tr('Chưa tải được danh sách lớp học')}
              onRetry={() => handleRefresh()}
              retrying={refreshing}
            />
          </Card>
        ) : !selectedCohort ? (
          /* ===================== DIRECTORY VIEW: SHARED DATATABLE ===================== */
          <div className="space-y-4">
            {complaintsError && (
              <Banner tone="warning">
                {tr('Chưa tải được dữ liệu khiếu nại; danh sách lớp học vẫn hoạt động bình thường.')}
              </Banner>
            )}

            {mentorCohortEntries.length > 0 ? (
              <UnifiedToolbar
                refresh={{
                  onRefresh: handleRefresh,
                  refreshing,
                  disabled: loading,
                }}
                actions={(
                  <Button as={Link} to="/work-schedule/" variant="outline" size="sm" icon={CalendarDays}>
                    {tr('Lịch làm việc')}
                  </Button>
                )}
              >
                <SearchInput
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onClear={() => setSearch('')}
                  placeholder="Tìm lớp, cấp độ, học viên…"
                  aria-label={tr('Tìm lớp học')}
                  className="w-full sm:w-[240px]"
                />

                <CustomSelect
                  fitContent
                  value={levelFilter}
                  label={tr('Cấp độ')}
                  aria-label={tr('Cấp độ')}
                  onChange={setLevelFilter}
                  options={levelOptions}
                />

                <CustomSelect
                  fitContent
                  value={statusFilter}
                  label={tr('Trạng thái lớp')}
                  aria-label={tr('Trạng thái lớp')}
                  onChange={setStatusFilter}
                  options={[
                    { value: 'ALL', label: tr('Tất cả') },
                    ...CLASS_LIFECYCLE_STATUSES.map((st) => ({
                      value: st.id,
                      label: tr(st.label),
                      dotClass: st.dotClass,
                    })),
                  ]}
                />

                {hasFilters && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-9"
                    icon={X}
                    onClick={resetFilters}
                  >
                    {tr('Xóa bộ lọc')}
                  </Button>
                )}
              </UnifiedToolbar>
            ) : (
              <div className="flex flex-wrap items-center justify-end gap-2">
                <Button as={Link} to="/work-schedule/" variant="outline" size="sm" icon={CalendarDays}>
                  {tr('Lịch làm việc')}
                </Button>
              </div>
            )}

            {filteredList.length === 0 ? (
              <Card>
                <ContextualEmptyState
                  variant={mentorCohortEntries.length > 0 && hasFilters ? 'search' : 'default'}
                  illustration={mentorCohortEntries.length > 0 && hasFilters ? 'search' : 'classroom'}
                  title={
                    mentorCohortEntries.length > 0 && hasFilters
                      ? tr('Không tìm thấy lớp học phù hợp')
                      : tr('Chưa có lớp học được phân công')
                  }
                  description={
                    mentorCohortEntries.length > 0 && hasFilters
                      ? tr('Thử thay đổi bộ lọc cấp độ, trạng thái hoặc từ khóa tìm kiếm.')
                      : tr('Lớp học sẽ xuất hiện sau khi bạn đồng ý lời mời dạy lớp.')
                  }
                  action={
                    mentorCohortEntries.length > 0 && hasFilters ? (
                      <Button variant="outline" size="sm" onClick={resetFilters}>
                        {tr('Xóa bộ lọc')}
                      </Button>
                    ) : (
                      <Button as={Link} to="/mentor/cohort-invitations" variant="primary">
                        {tr('Xem lời mời dạy lớp')}
                      </Button>
                    )
                  }
                />
              </Card>
            ) : (
              <AdminDataTable
                columns={directoryColumns}
                rows={filteredList}
                rowKey={(row) => row.cohortId}
                rowActionsAlign={(row) => (row.cohortObj?.canCloseEnrollment === true ? 'right' : 'center')}
                minTableWidth="min-w-[720px]"
                itemLabel="lớp học"
                rowActions={(row) => (
                  <AdminRowActions>
                    {row.cohortObj?.canCloseEnrollment === true && (
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        icon={BookOpen}
                        disabled={busy}
                        onClick={() => requestCloseEnrollment(row)}
                      >
                        {tr('Mở lớp')}
                      </Button>
                    )}
                    {row.isWorkspaceOpen ? (
                      <AdminIconAction
                        kind="openWorkspace"
                        tone="brand"
                        tooltip="Mở không gian lớp"
                        onClick={() => openCohort(row.cohortId, 'overview')}
                      />
                    ) : (
                      <AdminIconAction
                        kind="view"
                        tone="brand"
                        tooltip="Xem chi tiết"
                        onClick={() => setDetailCohortId(row.cohortId)}
                      />
                    )}
                  </AdminRowActions>
                )}
              />
            )}
          </div>
        ) : (
          /* ===================== CLASS DETAIL WORKSPACE (6 SECTIONS) ===================== */
          <>
            {/* Back link outside class header card */}
            <div>
              <BackButton
                variant="link"
                fallbackTo="/mentor-study-courses/"
                label="Quay lại danh sách lớp"
                defaultOriginLabel="Quay lại danh sách lớp"
                restoreListKey="/mentor-study-courses"
              />
            </div>

            {/* Compact Class Header Card (aligned with Learner workspace) */}
            {/* Two columns so the card is only as tall as its tallest column: title + level left, actions + tabs right. */}
            <Card className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-4 sm:px-5 sm:py-[18px]">
              <div className="min-w-0 space-y-2">
                <h1 className="m-0 min-w-0 text-lg font-bold leading-snug tracking-[-0.01em] text-rp-text sm:text-xl">
                  {selectedCohort.name}
                </h1>
                {selectedCohort.level && (
                  <p className="m-0 text-[13px] font-semibold text-rp-text">
                    {trf('Cấp độ: {0}', { 0: formatJlptLevel(selectedCohort.level) })}
                  </p>
                )}
              </div>

              <div className="flex max-w-full flex-wrap items-center justify-end gap-2">
                  {selectedCohort.cohortObj?.canCloseEnrollment && (
                    <Button size="sm" disabled={busy} onClick={() => requestCloseEnrollment({
                      ...selectedCohort.cohortObj,
                      id: selectedCohort.cohortId,
                      confirmedEnrolledCount: selectedCohort.confirmedCount,
                      capacity: selectedCohort.capacity,
                      totalSessions: selectedCohort.progress.totalSessions || selectedCohort.totalSessions,
                    })}>
                      {tr('Chốt lớp & bắt đầu')}
                    </Button>
                  )}
                  {selectedCohort.lifecycle.id === 'Recruiting' && selectedCohort.confirmedCount === 0 && (
                    <Button
                      variant="danger-soft"
                      size="sm"
                      icon={Ban}
                      disabled={busy}
                      onClick={() => setCancelRecruitingState({
                        cohortId: selectedCohort.cohortId,
                        name: selectedCohort.name,
                        reason: '',
                      })}
                    >
                      {tr('Hủy mở tuyển sinh')}
                    </Button>
                  )}
                <Tabs
                  tabs={TABS.map((tab) => ({
                    value: tab.id,
                    label: tab.label,
                    icon: tab.icon,
                    count: tab.id === 'homework'
                      ? (submittedHomeworkCount || undefined)
                      : tab.id === 'learners'
                        // Actionable only: completed sessions still needing "Điểm danh bổ sung" (never learner totals).
                        ? (selectedCohort.pendingAttendanceCount || undefined)
                        : tab.id === 'support'
                          ? ((selectedCohort.openComplaintsCount || 0)
                            + selectedCohort.approvedRetakeRequests.filter((r) => !r.mentorSupportPlan).length) || undefined
                          : undefined,
                  }))}
                  value={activeSection}
                  onChange={switchSection}
                  label={tr('Điều hướng không gian lớp')}
                  variant="pill"
                  className="max-w-full"
                />
              </div>
            </Card>

            {/* ---------- 1. OVERVIEW (2-column ~65/35 dashboard aligned with Learner workspace) ---------- */}
            {activeSection === 'overview' && (() => {
              const totalSessionsCount = selectedCohort.progress.totalSessions || selectedCohort.totalSessions || 0;
              const weeklyCount = normalizeWeeklyScheduleEntries({
                schedulePattern: selectedCohort.cohortObj?.schedulePattern,
                sessions: selectedCohort.sessions,
                sessionDurationMinutes: selectedCohort.sessionMinutes,
                translateFn: tr,
              }).length;
              const actualCompletedHours = selectedCohort.progress.completedSessions > 0
                ? Math.round(((selectedCohort.progress.completedSessions * (selectedCohort.sessionMinutes || 90)) / 60) * 10) / 10
                : 0;
              const hasMaterialsSection = Boolean(selectedCohort.courseObjective || selectedCohort.attachments.length > 0);
              const wideMaterials = selectedCohort.attachments.length > 2
                || selectedCohort.attachments.some((att) => String(att?.name || '').length > 34);
              const overviewJoinState = selectedCohort.nextSession?.canJoin && selectedCohort.nextSession?.roomId
                ? { canJoin: true, roomHref: `/meeting-room/${selectedCohort.nextSession.roomId}` }
                : null;

              const materialsCard = hasMaterialsSection ? (
                <Card className="space-y-3 p-4 sm:p-5">
                  {selectedCohort.courseObjective && (
                    <div>
                      <p className="text-xs font-semibold text-rp-text-muted">{tr('Mục tiêu khóa học')}</p>
                      <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-rp-text">{selectedCohort.courseObjective}</p>
                    </div>
                  )}
                  {selectedCohort.attachments.length > 0 && (
                    <div className={cx(selectedCohort.courseObjective && 'border-t border-rp-line/70 pt-3', 'space-y-2')}>
                      <p className="text-xs font-semibold text-rp-text-muted">{tr('Tài liệu giảng dạy')}</p>
                      <div className={cx('grid gap-2', wideMaterials && selectedCohort.attachments.length > 1 ? 'sm:grid-cols-2' : 'grid-cols-1')}>
                        {selectedCohort.attachments.map((att, idx) => {
                          const attIdx = att.index ?? idx;
                          const { fetchBlob, fetchPreview } = buildAttachmentFetchers(selectedCohort.id, selectedCohort.sourceProposalId, attIdx);
                          return (
                            <AttachmentItemRow
                              key={`${att.name}-${idx}`}
                              name={att.name || trf('Tài liệu {0}', { 0: idx + 1 })}
                              contentType={att.contentType}
                              sizeBytes={att.sizeBytes}
                              viewing={attachmentPreview.busyKey === `ws:${selectedCohort.id}:${attIdx}:view`}
                              downloading={attachmentPreview.busyKey === `ws:${selectedCohort.id}:${attIdx}:dl`}
                              disabled={Boolean(attachmentPreview.busyKey)}
                              onView={() => void attachmentPreview.openPreview({
                                key: `ws:${selectedCohort.id}:${attIdx}:view`,
                                attachment: att,
                                fetchBlob: () => fetchBlob(false),
                                fetchDownloadBlob: () => fetchBlob(true),
                                fetchPreview,
                              })}
                              onDownload={() => void attachmentPreview.downloadAttachment({
                                key: `ws:${selectedCohort.id}:${attIdx}:dl`,
                                attachment: att,
                                fetchBlob: () => fetchBlob(true),
                              })}
                            />
                          );
                        })}
                      </div>
                    </div>
                  )}
                </Card>
              ) : null;

              return (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
                    {/* Left Column (~66%): Detailed Teaching Schedule + Teaching Insights */}
                    <div className="min-w-0 space-y-4 lg:col-span-8">
                      <LearnerDetailedScheduleSection
                        audience="mentor"
                        cohortId={selectedCohort.cohortId}
                        cohortName={selectedCohort.name}
                        sessions={selectedCohort.sessions}
                        totalSessions={totalSessionsCount}
                        sessionMinutes={selectedCohort.sessionMinutes}
                        cohortStatus={selectedCohort.status}
                        lifecycleId={selectedCohort.lifecycle.id}
                        cancellationReason={selectedCohort.cohortObj?.cancellationReason || ''}
                        nextSession={selectedCohort.nextSession}
                        nextJoinState={overviewJoinState}
                        nowMs={nowMs}
                      />

                      {/* "Hoạt động giảng dạy" removed: the join CTA already sits beside the schedule title. Only real tasks remain. */}
                      {selectedCohort.lifecycle.id === 'Teaching' && overviewPendingTasks.length > 0 && (
                        <div className="grid gap-4">
                          {overviewPendingTasks.length > 0 && (
                            <Card className="space-y-3 p-4 sm:p-5">
                              <CardHeader title={tr('Việc cần xử lý')} description={tr('Chuyển nhanh tới đúng công việc phát sinh')} />
                              <div className="space-y-2">
                                {overviewPendingTasks.map((item) => (
                                  <button
                                    key={`${item.section}-${item.label}`}
                                    type="button"
                                    onClick={() => (item.section === 'attendance' ? goToPendingAttendance() : switchSection(item.section))}
                                    className="rp-focus rp-card-hover flex w-full items-center justify-between rounded-xl border border-rp-line bg-rp-surface px-3.5 py-2.5 text-left text-sm"
                                  >
                                    <span>
                                      <strong className="tabular-nums">{item.count}</strong> {tr(item.label)}
                                    </span>
                                    <span className="text-xs font-semibold text-rp-brand-strong">{tr(item.cta)}</span>
                                  </button>
                                ))}
                              </div>
                            </Card>
                          )}
                        </div>
                      )}

                      {selectedCohort.lifecycle.id === 'Completed' && (
                        <Banner tone="success" title={tr('Lớp học đã hoàn thành')}>
                          {trf('Đã hoàn tất {0}/{1} buổi học. Toàn bộ lịch sử điểm danh, bài tập và hồ sơ năng lực được lưu giữ để tra cứu.', {
                            0: selectedCohort.progress.completedSessions,
                            1: totalSessionsCount,
                          })}
                        </Banner>
                      )}

                      {selectedCohort.lifecycle.id === 'Cancelled' && (
                        <Banner tone="danger" title={tr('Lớp học đã hủy')}>
                          {tr('Lớp học này đã được hủy; các thao tác giảng dạy, giao bài tập và điểm danh đã được khóa.')}
                        </Banner>
                      )}
                    </div>

                    {/* Right Column (~33%): Natural-height Progress, Class Info, Weekly Schedule */}
                    <div className="min-w-0 space-y-4 lg:col-span-4">
                      {/* Card 1: Tiến trình khóa học */}
                      <Card className="space-y-3 p-4 sm:p-5">
                        <div className="flex items-center justify-between gap-2">
                          <h2 className="m-0 flex items-center gap-2 text-sm font-bold text-rp-text">
                            <ChartNoAxesCombined aria-hidden="true" className="h-4 w-4 shrink-0 text-rp-brand" />
                            <span>{tr('Tiến trình khóa học')}</span>
                          </h2>
                          <span className="whitespace-nowrap text-xs font-semibold tabular-nums text-rp-text">
                            {trf('{0}/{1} buổi', {
                              0: selectedCohort.progress.completedSessions,
                              1: totalSessionsCount,
                            })} ({selectedCohort.progress.percent}%)
                          </span>
                        </div>
                        <ProgressBar
                          value={selectedCohort.progress.completedSessions}
                          max={totalSessionsCount || 1}
                          tone={selectedCohort.lifecycle.id === 'Completed' ? 'success' : 'brand'}
                          size="md"
                          label={trf('Tiến trình khóa học {0}/{1} buổi', {
                            0: selectedCohort.progress.completedSessions,
                            1: totalSessionsCount,
                          })}
                        />
                        {isPreStartLifecycle && selectedCohort.progress.completedSessions === 0 && (
                          <p className="m-0 text-xs leading-5 text-rp-text-muted">
                            {tr('Khóa học chưa bắt đầu')}
                          </p>
                        )}
                      </Card>

                      {/* Card 2: Thông tin lớp học */}
                      <Card className="flex flex-col gap-3.5 p-4 sm:p-5">
                        <h2 className="m-0 flex items-center gap-2 text-sm font-bold text-rp-text">
                          <Info aria-hidden="true" className="h-4 w-4 shrink-0 text-rp-brand" />
                          <span>{tr('Thông tin lớp học')}</span>
                        </h2>

                        <dl className="m-0 divide-y divide-rp-line/60 text-[13px]">
                          <div className="flex items-center justify-between gap-3 py-2.5 first:pt-1">
                            <dt className="flex items-center gap-1.5 text-rp-text-muted">
                              <CalendarDays aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-rp-text-muted" />
                              <span>{tr('Ngày bắt đầu')}</span>
                            </dt>
                            <dd className="text-right font-semibold tabular-nums text-rp-text">
                              {fmtDateOnly(selectedCohort.startsAt)}
                            </dd>
                          </div>
                          <div className="flex items-center justify-between gap-3 py-2.5">
                            <dt className="flex items-center gap-1.5 text-rp-text-muted">
                              <CalendarDays aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-rp-text-muted" />
                              <span>{tr('Ngày kết thúc')}</span>
                            </dt>
                            <dd className="text-right font-semibold tabular-nums text-rp-text">
                              {fmtDateOnly(selectedCohort.endsAt)}
                            </dd>
                          </div>
                          <div className="flex items-center justify-between gap-3 py-2.5">
                            <dt className="flex items-center gap-1.5 text-rp-text-muted">
                              <Users aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-rp-text-muted" />
                              <span>{tr('Sĩ số học viên')}</span>
                            </dt>
                            <dd className="text-right font-semibold tabular-nums text-rp-text">
                              {selectedCohort.capacity != null
                                ? trf('{0}/{1} học viên', { 0: selectedCohort.confirmedCount, 1: selectedCohort.capacity })
                                : trf('{0} học viên', { 0: selectedCohort.confirmedCount })}
                            </dd>
                          </div>
                          {weeklyCount > 0 && (
                            <div className="flex items-center justify-between gap-3 py-2.5">
                              <dt className="text-rp-text-muted">{tr('Tần suất giảng dạy')}</dt>
                              <dd className="text-right font-semibold tabular-nums text-rp-text">
                                {trf('{0} buổi/tuần', { 0: weeklyCount })}
                              </dd>
                            </div>
                          )}
                          <div className="flex items-center justify-between gap-3 py-2.5 last:pb-0">
                            <dt className="text-rp-text-muted">{tr('Tổng giờ giảng dạy')}</dt>
                            <dd className="text-right font-semibold tabular-nums text-rp-text">
                              {trf('{0} giờ', { 0: selectedCohort.totalTeachingHours || 0 })}
                            </dd>
                          </div>
                          {actualCompletedHours > 0 && (
                            <div className="flex items-center justify-between gap-3 py-2.5 last:pb-0">
                              <dt className="text-rp-text-muted">{tr('Đã giảng dạy thực tế')}</dt>
                              <dd className="text-right font-semibold tabular-nums text-rp-success">
                                {trf('{0} giờ', { 0: actualCompletedHours })}
                              </dd>
                            </div>
                          )}
                        </dl>

                        {selectedCohort.lifecycle.id === 'Cancelled' && selectedCohort.cohortObj?.cancellationReason && (
                          <div className="rounded-lg border border-rp-danger/25 bg-rp-danger-bg px-3 py-2 text-xs text-rp-danger">
                            <span className="font-semibold">{tr('Lý do hủy lớp')}: </span>
                            <span>{selectedCohort.cohortObj.cancellationReason}</span>
                          </div>
                        )}
                      </Card>

                      {/* Card 4: Lịch giảng dạy hằng tuần */}
                      <Card className="space-y-3.5 p-4 sm:p-5">
                        <div className="flex items-center justify-between gap-2">
                          <h2 className="m-0 flex items-center gap-2 text-sm font-bold text-rp-text">
                            <CalendarClock aria-hidden="true" className="h-4 w-4 shrink-0 text-rp-brand" />
                            <span>{tr('Lịch giảng dạy hằng tuần')}</span>
                          </h2>
                          {weeklyCount > 0 && (
                            <span className="whitespace-nowrap text-xs font-semibold tabular-nums text-rp-text-2">
                              {trf('{0} buổi/tuần', { 0: weeklyCount })}
                            </span>
                          )}
                        </div>
                        <WeeklyScheduleDisplay
                          schedulePattern={selectedCohort.cohortObj?.schedulePattern}
                          sessions={selectedCohort.sessions}
                          sessionDurationMinutes={selectedCohort.sessionMinutes}
                          variant="detailed"
                        />
                        <div className="flex justify-end border-t border-rp-line/70 pt-3">
                          <Button variant="secondary" size="sm" icon={CalendarDays} onClick={() => switchSection('schedule')}>
                            {tr('Xem lịch trên Calendar')}
                          </Button>
                        </div>
                      </Card>

                      {hasMaterialsSection && !wideMaterials && materialsCard}
                    </div>
                  </div>

                  {hasMaterialsSection && wideMaterials && materialsCard}
                </div>
              );
            })()}

            {/* ---------- 2. LEARNERS (Default Mode roster + expandable Attendance Mode, one shared table) ---------- */}
            {activeSection === 'learners' && (
              selectedCohort.enrolledCourses.length === 0 ? (
                <Card>
                  <ContextualEmptyState
                    variant="compact"
                    illustration="mentor"
                    title={tr('Chưa có học viên nào trong lớp')}
                    description={tr('Học viên hoàn tất ghi danh sẽ hiển thị tại đây.')}
                  />
                </Card>
              ) : (() => {
                const meta = currentCohortSessionMeta;
                const stepMeta = attendanceStepProgression && meta ? attendanceStepProgression.getMeta(meta) : null;
                const canStartSupplement = Boolean(meta?.canSupplementAttendance) && editMode !== 'supplement';
                const sessionHint = !meta ? ''
                  : meta.lifecycleStatus === 'Cancelled' || selectedCohort.lifecycle.id === 'Cancelled'
                    ? tr('Buổi học đã hủy; không ghi nhận điểm danh.')
                    : meta.lifecycleStatus === 'InProgress' || meta.lifecycleStatus === 'Completed'
                      ? (meta.lifecycleStatus === 'Completed' && !meta.canSupplementAttendance ? tr('Kết quả điểm danh đã được chốt.') : '')
                      : tr('Điểm danh mở khi buổi học bắt đầu.');
                return (
                  <div>
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <h2 className="m-0 text-sm font-bold text-rp-text">{tr('Danh sách học viên')}</h2>
                      <div className="flex items-center gap-3">
                        <span className="text-xs font-medium tabular-nums text-rp-text-muted">
                          {trf('{0} học viên', { 0: selectedCohort.enrolledCourses.length })}
                        </span>
                        {attendanceSessions.length > 0 && (
                          <Button
                            variant="secondary"
                            size="sm"
                            icon={ClipboardCheck}
                            iconRight={<ChevronDown aria-hidden="true" className="rp-disclosure-chevron h-4 w-4 shrink-0" data-open={attendanceOpen ? 'true' : 'false'} />}
                            aria-expanded={attendanceOpen}
                            aria-controls="mentor-attendance-toolbar"
                            onClick={() => void toggleAttendanceMode()}
                            className={cx('rp-disclosure-toggle', attendanceOpen && 'rp-disclosure-toggle--active')}
                          >
                            {tr('Điểm danh')}
                          </Button>
                        )}
                      </div>
                    </div>

                    <Collapsible id="mentor-attendance-toolbar" open={attendanceOpen} className="rp-collapsible--subtle">
                      <div className="pb-3">
                        <UnifiedToolbar
                          actions={canStartSupplement ? (
                            <Button variant="primary" size="sm" icon={ClipboardCheck} disabled={busy} onClick={startSupplement}>
                              {tr('Điểm danh bổ sung')}
                            </Button>
                          ) : null}
                        >
                          <div className="w-full sm:w-56">
                            <CustomSelect
                              label={tr('Buổi học')}
                              aria-label={tr('Chọn buổi học')}
                              value={String(meta?.classSessionId ?? '')}
                              onChange={(val) => void selectAttendanceSession(val)}
                              options={attendanceSessions.map((s) => ({
                                value: String(s.classSessionId),
                                label: trf('Buổi {0}', { 0: s.number }),
                              }))}
                            />
                          </div>
                          {meta && (
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] text-rp-text-2">
                              <span className="inline-flex items-center gap-1.5 tabular-nums">
                                <CalendarDays className="h-3.5 w-3.5 text-rp-brand" aria-hidden="true" />
                                {fmtDateOnly(meta.scheduledAt)}
                              </span>
                              <span className="inline-flex items-center gap-1.5 tabular-nums">
                                <Clock className="h-3.5 w-3.5 text-rp-brand" aria-hidden="true" />
                                {formatVnSlotWindow(meta.scheduledAt, meta.endTime)}
                              </span>
                              <SessionStatusBadge statusMeta={stepMeta} hideTentative={false} />
                              {['InProgress', 'Completed'].includes(meta.lifecycleStatus) ? (
                                <span className="text-xs tabular-nums text-rp-text-muted">
                                  {trf('{0}/{1} học viên đã điểm danh', { 0: markedInSession, 1: sessionRoster.length })}
                                </span>
                              ) : null}
                              {sessionHint && <span className="text-xs text-rp-text-muted">{sessionHint}</span>}
                            </div>
                          )}
                        </UnifiedToolbar>
                      </div>
                    </Collapsible>

                    <AdminDataTable
                      columns={learnerColumns}
                      rows={selectedCohort.enrolledCourses}
                      rowKey={(c) => c.id}
                      itemLabel="học viên"
                      minTableWidth={attendanceOpen ? 'min-w-[860px]' : 'min-w-[640px]'}
                    />

                    <Collapsible open={isEditingAttendance} className="rp-collapsible--subtle">
                      <div className="flex flex-wrap items-center justify-end gap-2 pt-3">
                        <Button variant="secondary" size="sm" disabled={busy} onClick={cancelAttendance}>
                          {tr('Hủy')}
                        </Button>
                        <Button
                          variant="primary"
                          size="sm"
                          loading={busy}
                          disabled={!hasUnsavedAttendance}
                          onClick={() => void saveAttendance()}
                        >
                          {tr('Lưu điểm danh')}
                        </Button>
                      </div>
                    </Collapsible>
                  </div>
                );
              })()
            )}

            {/* ---------- 3. SCHEDULE (UNIFIED CALENDAR + EMPTY-COHORT REQUEST DRAWER) ---------- */}
            {activeSection === 'schedule' && (() => {
              const canRequestEmptyCohortChange = Boolean(
                selectedCohort.cohortObj
                && selectedCohort.confirmedCount === 0
                && !isPreEnrollmentCloseLifecycle(selectedCohort.lifecycle.id)
                && selectedCohort.lifecycle.id !== 'Completed'
                && selectedCohort.lifecycle.id !== 'Cancelled',
              );
              return (
                <div className="space-y-4">
                  {calendarRepresentativeCourse && (
                    <CohortSessionsCalendar
                      key={selectedCohort.cohortId}
                      course={calendarRepresentativeCourse}
                      cohort={selectedCohort.cohortObj}
                      sessions={selectedCohort.sessions}
                      lifecycleId={selectedCohort.lifecycle.id}
                      audience="mentor"
                      onRefresh={handleRefresh}
                      refreshing={refreshing}
                      headerTopRight={
                        canRequestEmptyCohortChange ? (
                          <Button variant="secondary" size="sm" onClick={() => setScheduleDrawerOpen(true)}>
                            {tr('Yêu cầu dời lịch / hủy lớp trống')}
                          </Button>
                        ) : null
                      }
                    />
                  )}

                  {canRequestEmptyCohortChange && (
                    <Drawer
                      open={scheduleDrawerOpen && Boolean(selectedCohort.cohortObj)}
                      onClose={() => setScheduleDrawerOpen(false)}
                      title={tr('Yêu cầu dời lịch / hủy lớp trống')}
                      width="w-[min(560px,100vw)]"
                    >
                      <CohortScheduleRequestPanel
                        key={selectedCohort.cohortId}
                        cohorts={[selectedCohort.cohortObj]}
                        initialCohortId={selectedCohort.cohortId}
                        busy={busy}
                        onRun={runAction}
                      />
                    </Drawer>
                  )}
                </div>
              );
            })()}

            {/* ---------- 4. HOMEWORK ---------- */}
            {activeSection === 'homework' && (
              homeworkLoading && cohortHomework.length === 0 ? (
                <Card>
                  <SakuraLoader variant="section" context="homework" className="min-h-[140px]" delay={160} />
                </Card>
              ) : homeworkError ? (
                <Card>
                  <ContextualErrorState
                    compact
                    error={homeworkError}
                    title={tr('Chưa tải được bài tập của lớp')}
                    onRetry={() => setHomeworkTick((t) => t + 1)}
                    retrying={homeworkLoading}
                  />
                </Card>
              ) : (
                <CohortHomeworkPanel
                  key={selectedCohort.cohortId}
                  cohortId={selectedCohort.cohortId}
                  cohortName={selectedCohort.name}
                  cohortLevel={selectedCohort.level}
                  coursesInCohort={selectedCohort.enrolledCourses}
                  items={cohortHomework}
                  role="Mentor"
                  canAssign={canAssignHomework}
                  hideDisabledAssign={selectedCohort.lifecycle.id === 'Completed' || selectedCohort.lifecycle.id === 'Cancelled'}
                  assignBlockedTitle={homeworkBlockMeta.title}
                  assignBlockedReason={homeworkBlockMeta.reason}
                  busy={busy}
                  onRun={(fn, message, opts) => runAction(fn, message, { ...opts, refresh: 'homework' })}
                  focusAssignmentId={searchParams.get('assignmentId')}
                />
              )
            )}

            {/* ---------- 6. SUPPORT (COMPLAINTS & JLPT RETAKE SUPPORT) ---------- */}
            {activeSection === 'support' && (
              <div className="space-y-4">
              {selectedCohort.status === 'Completed' && <CohortMentorReviewsReadonly cohortId={selectedCohort.cohortId} />}
              <CohortLearningFeedbackPanel key={selectedCohort.cohortId} role="Mentor" cohortId={selectedCohort.cohortId} busy={busy} onRun={runAction} />
              <CohortComplaintPanel
                key={selectedCohort.cohortId}
                role="Mentor"
                cohortId={selectedCohort.cohortId}
                busy={busy}
                onRun={runAction}
              />
                  {selectedCohort.approvedRetakeRequests.length > 0 && (
                    <Card className="space-y-4">
                      <CardHeader
                        title="Hỗ trợ ôn lại JLPT"
                        description="Lập kế hoạch ôn tập cho các học viên đã được Quản trị viên duyệt minh chứng kết quả JLPT."
                      />
                      <div className="space-y-3">
                        {selectedCohort.approvedRetakeRequests.map((r) => (
                          <div key={r.id} className="space-y-2 rounded-xl border border-rp-line bg-rp-bg-2 p-3.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <strong className="text-sm text-rp-text">{r.learnerName || tr('Học viên')}</strong>
                              <span className="text-xs tabular-nums text-rp-text-muted">
                                {trf('Thi: {0} · Công bố: {1}', { 0: fmtDateOnly(r.examDate), 1: fmtDateOnly(r.resultPublishedAt) })}
                              </span>
                            </div>
                            {r.reason && (
                              <p className="text-xs leading-relaxed text-rp-text-2">
                                <strong>{tr('Lý do học viên')}:</strong> {r.reason}
                              </p>
                            )}
                            {r.response && (
                              <p className="text-xs leading-relaxed text-rp-text-2">
                                <strong>{tr('Quyết định của Quản trị viên')}:</strong> {r.response}
                              </p>
                            )}
                            {r.mentorSupportPlan && (
                              <p className="rounded-lg border border-rp-line bg-rp-surface px-3 py-2 text-xs text-rp-text">
                                <strong>{tr('Lộ trình đã lưu')}:</strong> {r.mentorSupportPlan}
                              </p>
                            )}
                            <div className="flex justify-end">
                              <Button
                                variant={r.mentorSupportPlan ? 'secondary' : 'primary'}
                                size="sm"
                                onClick={() => setSupportModal({ request: r, plan: r.mentorSupportPlan || '' })}
                              >
                                {tr(r.mentorSupportPlan ? 'Cập nhật lộ trình' : 'Lập lộ trình hỗ trợ')}
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </Card>
                  )}
              </div>
            )}
          </>
        )}

        {/* JLPT Retake Support Plan Modal */}
        <Modal
          variant="form"
          open={Boolean(supportModal)}
          onClose={() => !busy && setSupportModal(null)}
          title="Lộ trình hỗ trợ ôn lại JLPT của Giáo viên"
          description={supportModal?.request?.learnerName || tr('Học viên')}
          size="md"
          footer={(
            <>
              <Button variant="secondary" onClick={() => setSupportModal(null)} disabled={busy}>
                {tr('Hủy')}
              </Button>
              <Button
                type="submit"
                form="retake-support-plan-form"
                variant="primary"
                loading={busy}
                disabled={!supportModal?.plan?.trim()}
              >
                {tr('Lưu lộ trình hỗ trợ')}
              </Button>
            </>
          )}
        >
          {supportModal && (
            <form
              id="retake-support-plan-form"
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                const val = supportModal.plan.trim();
                if (!val) return;
                runAction(
                  async () => {
                    await saveRetakeSupportPlan(supportModal.request.courseId, supportModal.request.id, val);
                    setSupportModal(null);
                  },
                  'Đã lưu kế hoạch hỗ trợ ôn lại cho học viên.',
                );
              }}
            >
              <Field label="Nội dung lộ trình" required counter={`${supportModal.plan.trim().length} / 2000`}>
                <Textarea
                  required
                  rows={5}
                  disabled={busy}
                  maxLength={2000}
                  value={supportModal.plan}
                  onChange={(e) => setSupportModal((cur) => cur && ({ ...cur, plan: e.target.value }))}
                  placeholder={tr('Nhập kế hoạch ôn luyện kỹ năng yếu và lịch đồng hành…')}
                />
              </Field>
            </form>
          )}
        </Modal>

        {/* Mentor Cancel Empty Recruiting Cohort Modal */}
        <Modal
          variant="form"
          open={Boolean(cancelRecruitingState)}
          onClose={() => !busy && setCancelRecruitingState(null)}
          title={tr('Hủy mở tuyển sinh lớp học')}
          description={cancelRecruitingState?.name || ''}
          size="md"
          footer={(
            <>
              <Button variant="neutral" onClick={() => setCancelRecruitingState(null)} disabled={busy}>
                {tr('Quay lại')}
              </Button>
              <Button
                type="submit"
                form="cancel-recruiting-cohort-form"
                variant="danger"
                icon={Ban}
                loading={busy}
              >
                {tr('Xác nhận hủy lớp')}
              </Button>
            </>
          )}
        >
          {cancelRecruitingState && (
            <form
              id="cancel-recruiting-cohort-form"
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                const { cohortId, reason } = cancelRecruitingState;
                runAction(
                  async () => {
                    await mentorCancelRecruitingCohort(cohortId, reason.trim() || null);
                    setCancelRecruitingState(null);
                    await Promise.allSettled([
                      queryClient.invalidateQueries({ queryKey: ['mentor-teaching-proposals-context'] }),
                      queryClient.invalidateQueries({ queryKey: ['mentor-work-schedule-cohorts'] }),
                      queryClient.invalidateQueries({ queryKey: ['workspace-calendar', 'courses'] }),
                      queryClient.invalidateQueries({ queryKey: ['workspace-calendar', 'mentor-cohorts'] }),
                    ]);
                  },
                  'Đã hủy mở tuyển sinh lớp học.',
                );
              }}
            >
              <p className="m-0 text-sm leading-6 text-rp-text-2">
                {tr('Lớp học hiện chưa có học viên nào đăng ký. Khi hủy mở tuyển sinh, lớp sẽ chuyển sang trạng thái Đã hủy và các khung giờ giảng dạy đã giữ sẽ được giải phóng ngay lập tức.')}
              </p>
              <Field label={tr('Lý do hủy (không bắt buộc)')} counter={`${cancelRecruitingState.reason.length} / 300`}>
                <Textarea
                  rows={3}
                  disabled={busy}
                  maxLength={300}
                  value={cancelRecruitingState.reason}
                  onChange={(e) => setCancelRecruitingState((cur) => cur && ({ ...cur, reason: e.target.value }))}
                  placeholder={tr('Ví dụ: Thay đổi kế hoạch giảng dạy trong khoảng thời gian này…')}
                />
              </Field>
            </form>
          )}
        </Modal>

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

        <CohortDetailDrawer
          mode="mentor"
          cohort={detailModalCohort}
          lifecycle={detailEntry?.lifecycle || null}
          confirmedCourses={detailEntry?.enrolledCourses || []}
          activeHoldCourses={detailEntry?.holdCourses || []}
          sessions={detailEntry?.sessions || []}
          busy={busy}
          nowMs={nowMs}
          onClose={() => {
            setLearnerProfileCourse(null);
            setDetailCohortId(null);
          }}
          onSelectLearner={(course) => setLearnerProfileCourse(course)}
          onCloseEnrollment={requestCloseEnrollment}
          onOpenWorkspace={() => {
            const cid = detailEntry?.cohortId;
            setLearnerProfileCourse(null);
            setDetailCohortId(null);
            if (cid) openCohort(cid, 'overview');
          }}
          onCancelRecruiting={() => {
            if (!detailEntry) return;
            const target = detailEntry;
            setLearnerProfileCourse(null);
            setDetailCohortId(null);
            setCancelRecruitingState({ cohortId: target.cohortId, name: target.name, reason: '' });
          }}
        />

        <AdminLearnerProfileModal
          open={Boolean(learnerProfileCourse)}
          audience="mentor"
          course={learnerProfileCourse}
          cohort={detailModalCohort}
          onClose={() => setLearnerProfileCourse(null)}
        />
      </PageContainer>
    </MentorShell>
  );
}
