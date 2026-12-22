import CohortLearningFeedbackPanel from '@/features/cohorts/components/CohortLearningFeedbackPanel.jsx';
import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  CalendarDays,
  ChartNoAxesCombined,
  ClipboardCheck,
  ClipboardList,
  HelpCircle,
  History,
  Info,
  LayoutDashboard,
  Star,
  Users,
  Video,
} from 'lucide-react';
import { captureNavigationOrigin } from '@/utils/navigationContext.js';
import { LearnerShell } from '@/layouts';
import { formatJlptLevel } from '@/utils/jlptLevel.js';
import {
  courseGet,
  getCourseCompletionSummary,
} from '@/features/cohorts/api/cohortApi';
import CohortPreparationMaterialsReadonlyList from '@/features/cohorts/components/CohortPreparationMaterialsReadonlyList.jsx';
import { useLearnerCohortWorkspace } from '@/features/cohorts/hooks/useLearnerCohortWorkspace.js';
import { isConfirmedCourseAccess } from '@/features/cohorts/utils/completionHelpers';
import { resolveLearnerSessionReminder } from '@/features/cohorts/utils/learnerSessionReminder.js';
import LearnerDetailedScheduleSection from '@/features/cohorts/components/LearnerDetailedScheduleSection.jsx';
import SessionStatusBadge from '@/features/cohorts/components/SessionStatusBadge.jsx';
import AttendanceStatusBadge from '@/features/cohorts/components/AttendanceStatusBadge.jsx';
import SessionRecordingPlayer from '@/features/cohorts/components/SessionRecordingPlayer.jsx';
import CohortSessionsCalendar from '@/features/scheduling/components/CohortSessionsCalendar.jsx';
import CohortHomeworkPanel from '@/features/homework/components/CohortHomeworkPanel';
import { submissionStatusOf } from '@/features/homework/utils/homeworkModel.js';
import CohortMentorReviewSection from '@/features/cohorts/components/CohortMentorReviewSection.jsx';
import TeacherFeedbackCard from '@/features/cohorts/components/TeacherFeedbackCard.jsx';
import RetakeSupportPanel, { RetakeSupportToggle } from '@/features/cohorts/components/RetakeSupportPanel.jsx';
import { showRetakeSupportEntry } from '@/features/cohorts/utils/retakeSupportModel.js';
import CohortComplaintPanel from '@/features/complaints/components/CohortComplaintPanel';
import LearnerCompetencySection from '@/features/competency/components/LearnerCompetencySection.jsx';
import CompletedCourseHero, { CompletedScheduleSummary } from '@/features/cohorts/components/CompletedCourseHero.jsx';
import {
  COURSE_LIFECYCLE_STATES,
  getCourseLifecycleState,
  isCompletedLifecycleState,
} from '@/features/cohorts/utils/courseLifecycleState.js';
import { competencyKeys, getCourseFinalAssessment, getLearnerCourseCompetency } from '@/features/competency/competencyApi.js';
import { getMentorReviewPrompts, mentorReviewPromptKeys } from '@/features/cohorts/api/mentorReviewPrompts.js';
import { displayCourseTitle, getSessionJoinState } from '@/features/calendar/utils/calendarEventsModel.js';
import {
  computeClassProgress,
  computeParticipationProgress,
  resolveAttendanceDisplay,
  isPreEnrollmentCloseLifecycle,
  resolveClassSessionsStepByStep,
  resolveCourseLifecycle,
} from '@/features/scheduling/utils/teachingLifecycleModel.js';
import { formatDate, formatTimeRange } from '@/utils/dateTimeFormat.js';
import { formatVnDateTime, parseUtcDate } from '@/utils/vnDateTime.js';
import { useNow } from '@/hooks/useNow.js';
import { useLocale } from '@/locales/locale.js';
import {
  ActionMenu,
  BackButton,
  Badge,
  Banner,
  Button,
  Card,
  ContextualEmptyState,
  ContextualErrorState,
  DataTable,
  PageContainer,
  ProgressBar,
  SakuraLoader,
  Tabs,
  UserAvatar,
} from '@/components/ui';
import '@/pages/shared/studyCourses.css';

const SECTIONS = [
  { value: 'overview', label: 'Tổng quan', icon: LayoutDashboard },
  { value: 'schedule', label: 'Lịch học', icon: CalendarDays },
  { value: 'homework', label: 'Bài tập', icon: ClipboardList },
  { value: 'attendance', label: 'Điểm danh', icon: ClipboardCheck },
  { value: 'competency', label: 'Năng lực', icon: ChartNoAxesCombined },
  { value: 'review', label: 'Nhận xét lớp', icon: Star },
  { value: 'support', label: 'Hỗ trợ', icon: HelpCircle },
];

/** Once the class is completed only these stay on the tab bar; the rest move into the "Lưu trữ" menu. */
const COMPLETED_PRIMARY_SECTIONS = new Set(['overview', 'competency', 'review']);
/** Archived sections stay reachable by deep link (?section=...) and are highlighted in the "Lưu trữ" menu. */
const ARCHIVE_ITEMS = [
  { key: 'homework', section: 'homework', sections: ['homework'], label: 'Bài tập đã nộp', description: 'Xem lại điểm và lời phê của Giáo viên', icon: ClipboardList },
  { key: 'history', section: 'attendance', sections: ['attendance', 'schedule'], label: 'Lịch sử buổi học & Điểm danh', description: 'Các buổi đã học và kết quả điểm danh', icon: History },
  { key: 'support', section: 'support', sections: ['support'], label: 'Hỗ trợ lớp học', description: 'Liên hệ hỗ trợ sau khóa học', icon: HelpCircle },
];

const LEGACY_SECTION_ALIASES = Object.freeze({
  progress: 'overview',
  reviews: 'review',
  complaints: 'support',
});

const CANCELLED_SESSION_STATUSES = new Set(['Cancelled', 'CancelledByMentor', 'CancelledByLearner', 'TransferredOut']);

export default function CohortWorkspacePage() {
  const { tr, trf } = useLocale();
  const location = useLocation();
  const { courseId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const nowMs = useNow(60_000);

  const numericId = Number(courseId);
  const rawSection = searchParams.get('section') || 'overview';
  const normalizedSection = LEGACY_SECTION_ALIASES[rawSection] || rawSection;
  const activeSection = SECTIONS.some((s) => s.value === normalizedSection) ? normalizedSection : 'overview';

  useEffect(() => {
    if (rawSection !== 'progress') return;
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('section');
      return next;
    }, { replace: true });
  }, [rawSection, setSearchParams]);

  const setSection = (nextSection) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (nextSection === 'overview') next.delete('section');
      else next.set('section', nextSection);
      return next;
    });
  };

  const [retakeOpen, setRetakeOpen] = useState(() => Boolean(searchParams.get('retakeRequestId')));

  const workspace = useLearnerCohortWorkspace({ includeCohorts: true, includeHomework: true });
  const { uid, courses, cohorts, homeworks, coursesQuery, cohortsQuery, busy, actionError, actionNotice, setActionError, setActionNotice, runAction } = workspace;

  const matchedSummary = useMemo(
    () => courses.find((c) => Number(c.id) === numericId) || null,
    [courses, numericId],
  );
  const hasConfirmedAccess = isConfirmedCourseAccess(matchedSummary);

  const detailQuery = useQuery({
    queryKey: ['learner-cohort-workspace', 'detail', uid, numericId],
    queryFn: () => courseGet(`/${numericId}`),
    enabled: Boolean(numericId) && Number.isFinite(numericId) && (hasConfirmedAccess || (!coursesQuery.isPending && !matchedSummary)),
    staleTime: 30_000,
    retry: (count, err) => err?.status !== 403 && err?.status !== 404 && err?.status !== 409 && count < 1,
  });

  const current = useMemo(() => {
    const candidate = detailQuery.data || matchedSummary || null;
    return isConfirmedCourseAccess(candidate) ? candidate : null;
  }, [detailQuery.data, matchedSummary]);

  const currentCohort = useMemo(
    () => cohorts.find((c) => c.id === current?.cohortId) || null,
    [cohorts, current?.cohortId],
  );
  const canAccessPreparationZip = Boolean(
    current?.cohortId
      && isConfirmedCourseAccess(current)
  );

  const title = current ? displayCourseTitle(current, tr('Không gian lớp học')) : tr('Không gian lớp học');
  const levelCode = formatJlptLevel(current?.level);
  const sessions = useMemo(() => (Array.isArray(current?.sessions) ? current.sessions : []), [current]);
  const sessionMinutes = current?.sessionMinutes || 90;

  const validSessions = useMemo(
    () =>
      sessions
        .filter((s) => s && !CANCELLED_SESSION_STATUSES.has(s.status))
        .sort((a, b) => (parseUtcDate(a.scheduledAt)?.getTime() ?? 0) - (parseUtcDate(b.scheduledAt)?.getTime() ?? 0)),
    [sessions],
  );
  const firstValidSession = validSessions[0] || null;

  const lifecycle = useMemo(
    () => resolveCourseLifecycle(current, nowMs, currentCohort),
    [current, nowMs, currentCohort],
  );
  const isPreEnrollmentClose = isPreEnrollmentCloseLifecycle(lifecycle.id);
  const isStartedOrCompleted = lifecycle.id === 'Teaching' || lifecycle.id === 'Completed';

  const completionQuery = useQuery({
    queryKey: ['learner-cohort-workspace', 'completion', uid, numericId],
    queryFn: () => getCourseCompletionSummary(numericId),
    enabled: Boolean(isConfirmedCourseAccess(current) && current?.cohortId && numericId && isStartedOrCompleted),
    staleTime: 60_000,
    retry: false,
  });

  // Completed-course mode: the Backend final-assessment status decides between "invite to the final test" and
  // "course result summary". Shares its cache key with the Năng lực tab.
  const finalStatusQuery = useQuery({
    queryKey: competencyKeys.final(numericId),
    queryFn: () => getCourseFinalAssessment(numericId),
    enabled: Boolean(isConfirmedCourseAccess(current) && numericId && lifecycle.id === 'Completed'),
    staleTime: 15_000,
    retry: false,
  });
  const lifecycleState = getCourseLifecycleState({
    lifecycleId: lifecycle.id,
    finalStatus: finalStatusQuery.data || null,
  });
  const isCourseCompleted = isCompletedLifecycleState(lifecycleState);
  const isFinalized = lifecycleState === COURSE_LIFECYCLE_STATES.COMPLETED_FINALIZED;
  const competencyProfileQuery = useQuery({
    queryKey: competencyKeys.learner(numericId),
    queryFn: () => getLearnerCourseCompetency(numericId),
    enabled: Boolean(numericId && isFinalized && finalStatusQuery.data?.availability === 'Completed'),
    staleTime: 30_000,
    retry: false,
  });
  const reviewPromptsQuery = useQuery({
    queryKey: mentorReviewPromptKeys.all,
    queryFn: getMentorReviewPrompts,
    enabled: isCourseCompleted,
    staleTime: 60_000,
  });
  const reviewPending = Boolean(
    current && (reviewPromptsQuery.data || []).some((prompt) => Number(prompt.courseId) === Number(current.id)),
  );

  const wrappedAction = async (fn, message, opts) => {
    const res = await runAction(fn, message, opts);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['learner-cohort-workspace', 'detail', uid, numericId] }),
      queryClient.invalidateQueries({ queryKey: ['learner-cohort-workspace', 'completion', uid, numericId] }),
    ]);
    return res;
  };

  const classHomeworks = useMemo(() => {
    if (!current) return [];
    return homeworks.filter(
      (hw) =>
        (current.cohortId && Number(hw.cohortId) === Number(current.cohortId)) ||
        (hw.studyCourseId && Number(hw.studyCourseId) === Number(current.id)),
    );
  }, [homeworks, current]);

  const rawProgress = useMemo(
    () => computeClassProgress(sessions, current?.totalSessions || validSessions.length),
    [sessions, current?.totalSessions, validSessions.length],
  );
  const progress = useMemo(
    () => (isPreEnrollmentClose
      ? { completedSessions: 0, totalSessions: rawProgress.totalSessions, percent: 0 }
      : rawProgress),
    [isPreEnrollmentClose, rawProgress],
  );
  // Learner attendance history: own sessions only (the course payload is the learner's own enrollment).
  // Replaced (rescheduled) and cancelled slots are omitted; upcoming sessions show "—" (never a learner fault).
  const attendanceHistoryRows = useMemo(() => {
    if (isPreEnrollmentClose || lifecycle.id === 'Cancelled') return [];
    return sessions
      .filter((s) => s
        && !CANCELLED_SESSION_STATUSES.has(s.status)
        && !['Cancelled', 'Rescheduled'].includes(String(s.lifecycleStatus || '')))
      .map((s) => {
        const startDate = parseUtcDate(s.scheduledAt);
        const startMs = startDate?.getTime() ?? NaN;
        const endDate = s.endTime
          ? parseUtcDate(s.endTime)
          : (Number.isFinite(startMs) ? new Date(startMs + sessionMinutes * 60_000) : null);
        const display = resolveAttendanceDisplay(s);
        return {
          id: s.id ?? `s-${s.number}-${s.attempt || 1}`,
          sessionId: s.classSessionId ?? s.id,
          number: Number(s.number || 0),
          scheduledAt: s.scheduledAt,
          startDate,
          endDate,
          statusKey: display.id,
          provisional: String(s.lifecycleStatus || '') === 'InProgress' && ['Present', 'Absent'].includes(display.id),
        };
      })
      .sort((a, b) => a.number - b.number || (a.startDate?.getTime() ?? 0) - (b.startDate?.getTime() ?? 0));
  }, [sessions, sessionMinutes, isPreEnrollmentClose, lifecycle.id]);

  const participation = useMemo(
    () => computeParticipationProgress(sessions, attendanceHistoryRows.length || current?.totalSessions || 0),
    [sessions, attendanceHistoryRows.length, current?.totalSessions],
  );

  const rawMentorFeedback = completionQuery.data?.mentorFeedback;
  const personalCompletionResult = completionQuery.data?.isLearnerCompleted ?? completionQuery.data?.isCompleted;
  const publishedFeedbackList = useMemo(
    () => (Array.isArray(rawMentorFeedback) ? rawMentorFeedback : []),
    [rawMentorFeedback],
  );

  const attendanceColumns = useMemo(
    () => [
      {
        key: 'number',
        header: tr('Buổi học'),
        align: 'left',
        sortValue: (row) => row.number,
        render: (row) => (
          <span className="font-semibold tabular-nums text-rp-text">
            {trf('Buổi {0}', { 0: row.number })}
          </span>
        ),
      },
      {
        key: 'date',
        header: tr('Ngày học'),
        align: 'center',
        sortValue: (row) => row.startDate?.getTime() || 0,
        render: (row) => (
          <span className="whitespace-nowrap tabular-nums text-xs text-rp-text-2">
            {formatDate(row.scheduledAt, '—')}
          </span>
        ),
      },
      {
        key: 'time',
        header: tr('Khung giờ'),
        align: 'center',
        sortable: false,
        render: (row) => (
          <span className="whitespace-nowrap tabular-nums text-xs font-medium text-rp-text">
            {formatTimeRange(row.startDate, row.endDate, '—')}
          </span>
        ),
      },
      {
        key: 'status',
        header: tr('Trạng thái điểm danh'),
        align: 'center',
        sortable: false,
        render: (row) => {
          if (row.statusKey === 'Upcoming') return <span className="text-[13px] text-rp-text-muted">—</span>;
          return (
            <div className="inline-flex flex-col items-center gap-0.5">
              <AttendanceStatusBadge status={row.statusKey} />
              {row.provisional && (
                <span className="text-[11px] text-rp-text-muted">{tr('Chưa chốt')}</span>
              )}
            </div>
          );
        },
      },
      {
        key: 'recording',
        header: tr('Bản ghi buổi học'),
        sortable: false,
        render: (row) => <SessionRecordingPlayer sessionId={row.sessionId} compact allowDownload />,
      },
    ],
    [tr, trf],
  );

  const totalSessionsCount = progress.totalSessions || current?.totalSessions || validSessions.length || 0;
  const confirmedCount = Math.max(
    current && isConfirmedCourseAccess(current) ? 1 : 0,
    Number(currentCohort?.confirmedEnrolledCount ?? current?.cohortConfirmedEnrolledCount ?? 0) || 0,
  );
  const mentorId = current?.mentorId || currentCohort?.mentorId || null;
  const mentorName = current?.mentorName || tr('Chưa phân công');
  const mentorAvatarUrl = current?.mentorAvatarUrl || currentCohort?.mentorAvatarUrl || null;

  const nextSession = useMemo(
    () => validSessions.find((s) => s.canJoinRoom === true)
      || validSessions.find((s) => !['Completed', 'Cancelled', 'CancelledByMentor', 'CancelledByLearner', 'TransferredOut', 'Rescheduled'].includes(s.status)),
    [validSessions],
  );
  const nextJoinState = nextSession && current
    ? getSessionJoinState(nextSession, current, nowMs, { lifecycleId: lifecycle.id })
    : null;
  const sessionReminder = useMemo(
    () =>
      current
        ? resolveLearnerSessionReminder({
            sessions,
            lifecycleId: lifecycle.id,
            sessionMinutes,
            nowMs,
          })
        : null,
    [current, sessions, lifecycle.id, sessionMinutes, nowMs],
  );

  const pendingHwCount = classHomeworks.filter((h) => submissionStatusOf(h, nowMs) === 'notSubmitted').length;
  const tabsWithCounts = useMemo(
    () =>
      SECTIONS
        .filter((s) => !isCourseCompleted || COMPLETED_PRIMARY_SECTIONS.has(s.value))
        .map((s) => {
          const finalDot = s.value === 'competency' && lifecycleState === COURSE_LIFECYCLE_STATES.COMPLETED_PENDING_FINAL;
          const reviewDot = s.value === 'review' && isFinalized && reviewPending;
          return {
            ...s,
            label: tr(s.label),
            count: !isCourseCompleted && s.value === 'homework' && pendingHwCount > 0 ? pendingHwCount : undefined,
            countAriaLabel: s.value === 'homework' && pendingHwCount > 0 ? trf('{0} bài tập cần hoàn thành', { 0: pendingHwCount }) : undefined,
            dot: finalDot ? 'danger' : reviewDot ? 'brand' : undefined,
            dotLabel: finalDot ? 'Chưa làm bài kiểm tra năng lực cuối khóa' : reviewDot ? 'Chưa gửi nhận xét lớp' : undefined,
          };
        }),
    [pendingHwCount, isCourseCompleted, lifecycleState, isFinalized, reviewPending, tr, trf],
  );
  const archivedSectionActive = isCourseCompleted && !COMPLETED_PRIMARY_SECTIONS.has(activeSection);
  const archiveMenuItems = ARCHIVE_ITEMS.map((item) => ({
    key: item.key,
    label: item.label,
    description: item.description,
    icon: item.icon,
    active: item.sections.includes(activeSection),
    onClick: () => setSection(item.section),
  }));
  const openProgressReport = () => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('section', 'competency');
      next.set('tab', 'progress');
      return next;
    });
  };

  const cohortIdValue = current?.cohortId ?? null;
  const courseIdValue = current?.id ?? null;
  const cohortMap = useMemo(
    () => (cohortIdValue ? new Map([[cohortIdValue, { name: title, courseId: courseIdValue }]]) : null),
    [cohortIdValue, courseIdValue, title],
  );

  const progressSummaryNote = useMemo(() => {
    if (lifecycle.id === 'Completed') return tr('Khóa học đã hoàn thành đủ số buổi theo chương trình.');
    if (lifecycle.id === 'Cancelled') return tr('Lớp học đã ngừng vận hành.');
    if (lifecycle.id === 'Teaching') {
      return progress.completedSessions > 0
        ? trf('Đã hoàn thành {0}/{1} buổi học theo lịch trình của lớp.', {
            0: progress.completedSessions,
            1: totalSessionsCount,
          })
        : tr('Lớp học đang diễn ra theo lịch học chính thức.');
    }
    return tr('Khóa học chưa bắt đầu');
  }, [lifecycle.id, progress.completedSessions, totalSessionsCount, tr, trf]);

  // Chặn truy cập trực tiếp qua URL /my-courses/:id/ khi chưa xác nhận thanh toán hoặc không gian lớp chưa mở.
  if (!coursesQuery.isPending && matchedSummary && !isConfirmedCourseAccess(matchedSummary)) {
    return <Navigate to="/my-courses" replace />;
  }
  if (detailQuery.isError && detailQuery.error?.status === 403) {
    return <Navigate to="/my-courses" replace />;
  }
  const workspaceLockedByBackend = detailQuery.isError && (detailQuery.error?.status === 409 || detailQuery.error?.errorCode === 'WORKSPACE_NOT_OPEN');
  const workspaceLockedByState = Boolean(
    !coursesQuery.isPending
    && !cohortsQuery?.isPending
    && current
    && (isPreEnrollmentClose || current.cohortIsWorkspaceOpen === false),
  );
  if (workspaceLockedByBackend || workspaceLockedByState) {
    const fallbackCohortId = current?.cohortId ?? matchedSummary?.cohortId ?? '';
    return <Navigate to={`/my-courses/?detail=${fallbackCohortId}&courseId=${numericId}&blocked=workspace`} replace />;
  }

  // Card: Thông tin lớp học (không hiển thị học phí / giao dịch) — shared by the running and completed overviews.
  const classInfoCard = current ? (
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
            {current.startsAt ? formatDate(current.startsAt, '—') : '—'}
          </dd>
        </div>

        <div className="flex items-center justify-between gap-3 py-2.5">
          <dt className="flex items-center gap-1.5 text-rp-text-muted">
            <CalendarDays aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-rp-text-muted" />
            <span>{tr('Ngày kết thúc')}</span>
          </dt>
          <dd className="text-right font-semibold tabular-nums text-rp-text">
            {current.endsAt ? formatDate(current.endsAt, '—') : '—'}
          </dd>
        </div>

        <div className="flex items-center justify-between gap-3 py-2.5">
          <dt className="flex items-center gap-1.5 text-rp-text-muted">
            <Users aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-rp-text-muted" />
            <span>{tr('Sĩ số học viên')}</span>
          </dt>
          <dd className="text-right font-semibold tabular-nums text-rp-text">
            {trf('{0} học viên', { 0: confirmedCount })}
          </dd>
        </div>

        {current.sessionsPerWeek > 0 && (
          <div className="flex items-center justify-between gap-3 py-2.5">
            <dt className="text-rp-text-muted">{tr('Tần suất học')}</dt>
            <dd className="text-right font-semibold tabular-nums text-rp-text">
              {trf('{0} buổi/tuần', { 0: current.sessionsPerWeek })}
            </dd>
          </div>
        )}

        {(current.cohortId || current.sessionType) && (
          <div className="flex items-center justify-between gap-3 py-2.5 last:pb-1">
            <dt className="text-rp-text-muted">{tr('Hình thức học')}</dt>
            <dd className="text-right font-semibold text-rp-text">
              {tr('Học cùng Giáo viên (trực tuyến)')}
            </dd>
          </div>
        )}
      </dl>
    </Card>
  ) : null;

  return (
    <LearnerShell breadcrumb={title}>
      <PageContainer width="default" className="space-y-4">
        {/* Back link outside class header card */}
        <div>
          <BackButton
            variant="link"
            fallbackTo="/my-courses/"
            label="Quay lại lớp của tôi"
            defaultOriginLabel="Quay lại"
            restoreListKey="/my-courses"
          />
        </div>

        {/* Compact Class Header Card */}
        {current && (
          // Two columns so the card is only as tall as its tallest column: title + level/mentor left, tabs right.
          <Card className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-4 sm:px-5 sm:py-[18px]">
            <div className="min-w-0 space-y-2">
              <h1 className="m-0 min-w-0 text-lg font-bold leading-snug tracking-[-0.01em] text-rp-text sm:text-xl">
                {title}
              </h1>
              <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-rp-text-2">
                {levelCode && (
                  <span className="inline-flex items-center font-semibold text-rp-text">
                    {trf('Cấp độ: {0}', { 0: levelCode })}
                  </span>
                )}

                {levelCode && (
                  <span aria-hidden="true" className="hidden h-3.5 w-px bg-rp-line sm:inline-block" />
                )}

                <span className="inline-flex min-w-0 items-center gap-1.5">
                  <UserAvatar src={mentorAvatarUrl} name={mentorName} size={20} />
                  <span className="text-rp-text-muted">{tr('Giáo viên:')}</span>
                  {mentorId ? (
                    <Link
                      to={`/mentors/${mentorId}/`}
                      state={{
                        navigationOrigin: captureNavigationOrigin(location, {
                          backLabel: 'Quay lại lớp học',
                        }),
                      }}
                      className="rp-focus rp-link font-semibold text-rp-brand-strong hover:text-rp-brand-deep"
                    >
                      {mentorName}
                    </Link>
                  ) : (
                    <span className="font-semibold text-rp-text">{mentorName}</span>
                  )}
                </span>
              </div>
            </div>
            <div className="flex max-w-full flex-wrap items-center gap-2">
              <Tabs
                tabs={tabsWithCounts}
                value={activeSection}
                onChange={setSection}
                label={tr('Điều hướng trong lớp học')}
                variant="pill"
                className="max-w-full"
              />
              {isCourseCompleted && (
                <ActionMenu
                  label="Lưu trữ"
                  ariaLabel="Xem lại dữ liệu lưu trữ của lớp"
                  icon={Archive}
                  size="md"
                  items={archiveMenuItems}
                  triggerClassName={archivedSectionActive ? 'border-rp-brand-border! bg-rp-brand-tint! text-rp-brand-strong!' : undefined}
                />
              )}
            </div>
          </Card>
        )}

        {actionError && (
          <Banner tone="danger" title={tr('Chưa thực hiện được')} onDismiss={() => setActionError('')}>
            {actionError}
          </Banner>
        )}
        {actionNotice && (
          <Banner tone="success" title={tr('Thông báo')} onDismiss={() => setActionNotice('')}>
            {actionNotice}
          </Banner>
        )}

        {current && archivedSectionActive && (
          <Banner tone="info">
            {tr('Lớp học đã hoàn thành. Bạn đang xem lại dữ liệu lưu trữ của lớp.')}{' '}
            <button type="button" className="rp-focus rp-link font-semibold text-rp-brand-strong" onClick={() => setSection('overview')}>
              {tr('Về Tổng quan')}
            </button>
          </Banner>
        )}

        {(coursesQuery.isPending || detailQuery.isLoading) && !current ? (
          <Card className="p-8">
            <SakuraLoader context="cohort" label={tr('Đang tải không gian lớp học...')} />
          </Card>
        ) : coursesQuery.isError && !current ? (
          <Card className="p-6">
            <ContextualErrorState
              error={coursesQuery.error}
              title={tr('Chưa tải được thông tin lớp học')}
              onRetry={() => coursesQuery.refetch()}
              retrying={coursesQuery.isFetching}
            />
          </Card>
        ) : !current ? (
          <Card className="p-6">
            <ContextualEmptyState
              illustration="classroom"
              title={tr('Không tìm thấy lớp học này')}
              description={tr('Lớp có thể đã bị hủy hoặc không thuộc tài khoản của bạn.')}
              action={
                <Button as={Link} to="/my-courses" variant="primary" size="md">
                  {tr('Về Lớp của tôi')}
                </Button>
              }
            />
          </Card>
        ) : (
          <>
            {/* TAB 1: TỔNG QUAN (2-column dashboard ~65/35) */}
            {/* TAB 1 (lớp đã hoàn thành): hero theo trạng thái + tóm tắt lịch học; ẩn nút vào phòng và tài liệu chuẩn bị */}
            {activeSection === 'overview' && isCourseCompleted && (
              <div className="space-y-4 sm:space-y-5">
                <CompletedCourseHero
                  state={lifecycleState}
                  courseTitle={title}
                  enrollmentId={numericId}
                  finalStatus={finalStatusQuery.data || null}
                  finalLoading={finalStatusQuery.isLoading}
                  profile={competencyProfileQuery.data || null}
                  reviewPending={reviewPending}
                  onOpenProgress={openProgressReport}
                  onOpenReview={() => setSection('review')}
                />
                <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
                  <div className="min-w-0 lg:col-span-7">
                    <CompletedScheduleSummary
                      completedSessions={progress.completedSessions}
                      totalSessions={totalSessionsCount}
                      startsAt={current.startsAt}
                      endsAt={current.endsAt}
                      onOpenHistory={() => setSection('attendance')}
                    />
                  </div>
                  <div className="min-w-0 lg:col-span-5">{classInfoCard}</div>
                </div>
              </div>
            )}

            {activeSection === 'overview' && !isCourseCompleted && (
              <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
                {/* Left Column (~66%): Detailed Course Schedule grouped by teaching week */}
                <div className="min-w-0 lg:col-span-8">
                  <LearnerDetailedScheduleSection
                    cohortId={current?.cohortId}
                    courseId={current?.id}
                    cohortName={title}
                    sessions={sessions}
                    totalSessions={totalSessionsCount}
                    sessionMinutes={sessionMinutes}
                    cohortStatus={currentCohort?.status || current.cohortStatus || current.status}
                    lifecycleId={lifecycle.id}
                    cancellationReason={current?.cancellationReason || currentCohort?.cancellationReason || ''}
                    reminder={sessionReminder}
                    nextSession={nextSession}
                    nextJoinState={nextJoinState}
                    nowMs={nowMs}
                  />
                </div>

                {/* Right Column (~33%): Natural-height overview cards */}
                <div className="min-w-0 space-y-4 lg:col-span-4">
                  <CohortPreparationMaterialsReadonlyList
                    cohortId={current?.cohortId}
                    variant="card"
                    title="Tài liệu chuẩn bị trước buổi học"
                    emptyText="Lớp chưa có tài liệu chuẩn bị."
                    enabled={canAccessPreparationZip}
                  />
                  {/* Card 1: Tiến trình khóa học */}
                  <Card className="space-y-3 p-4 sm:p-5">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="m-0 flex items-center gap-2 text-sm font-bold text-rp-text">
                        <ChartNoAxesCombined aria-hidden="true" className="h-4 w-4 shrink-0 text-rp-brand" />
                        <span>{tr('Tiến trình khóa học')}</span>
                      </h2>
                      <span className="whitespace-nowrap text-xs font-semibold tabular-nums text-rp-text">
                        {trf('{0}/{1} buổi', { 0: progress.completedSessions, 1: totalSessionsCount })} ({progress.percent}%)
                      </span>
                    </div>

                    <ProgressBar
                      value={progress.completedSessions}
                      max={totalSessionsCount || 1}
                      tone={progress.percent >= 100 ? 'success' : 'brand'}
                      size="md"
                      label={trf('Tiến trình khóa học {0}/{1} buổi', {
                        0: progress.completedSessions,
                        1: totalSessionsCount,
                      })}
                    />

                    <p className="m-0 text-xs leading-5 text-rp-text-muted">
                      {progressSummaryNote}
                    </p>
                  </Card>

                  {classInfoCard}
                </div>
              </div>
            )}

            {/* TAB 2: LỊCH HỌC */}
            {activeSection === 'schedule' && (
              <div className="course-page" style={{ padding: 0 }}>
                <CohortSessionsCalendar
                  course={current}
                  cohort={currentCohort}
                  lifecycleId={lifecycle.id}
                >
                  {sessions.length === 0 ? (
                    <ContextualEmptyState
                      variant="inline"
                      size="sm"
                      illustration="calendar"
                      title={tr('Chưa có buổi học nào được xếp lịch.')}
                    />
                  ) : (
                    (() => {
                      const stepProgression = resolveClassSessionsStepByStep({
                        sessions,
                        cohortStatus: current.cohortStatus || current.status,
                        lifecycleId: lifecycle.id,
                        sessionMinutes: current.sessionMinutes || 90,
                        nowMs,
                        requireRoomStartForLive: false,
                      });
                      return sessions.map((s) => {
                        const stepMeta = stepProgression.getMeta(s);
                        const joinState = getSessionJoinState(s, current, nowMs, { lifecycleId: lifecycle.id });
                        return (
                          <article className="course-row" key={s.id}>
                            <div className="course-buttons" style={{ justifyContent: 'space-between' }}>
                              <div className="flex flex-wrap items-center gap-2">
                                <span>
                                  <strong>
                                    {tr('Buổi')} {s.number}
                                    {s.attempt > 1 ? trf(' (học bù {0})', { 0: s.attempt - 1 }) : ''}
                                  </strong>{' '}
                                  · {formatVnDateTime(s.scheduledAt)}
                                </span>
                                {!isPreEnrollmentClose && (
                                  <SessionStatusBadge statusMeta={stepMeta} />
                                )}
                              </div>
                              {joinState.canJoin && joinState.roomHref && (
                                <Button as={Link} to={joinState.roomHref} variant="primary" size="sm" icon={Video}>
                                  {tr('Tham gia buổi học')}
                                </Button>
                              )}
                            </div>
                          </article>
                        );
                      });
                    })()
                  )}
                </CohortSessionsCalendar>
              </div>
            )}

            {/* TAB 3: BÀI TẬP — no legacy .course-page wrapper: its global section/p/h3 rules inflated the homework cards. */}
            {activeSection === 'homework' && (
              <div>
                <CohortHomeworkPanel
                  cohortId={current.cohortId}
                  cohortName={title}
                  isClassCompleted={lifecycle.id === 'Completed'}
                  cohortMap={cohortMap}
                  coursesInCohort={[current]}
                  items={classHomeworks}
                  role="Learner"
                  dense
                  busy={busy}
                  onRun={wrappedAction}
                />
              </div>
            )}

            {/* TAB 4: ĐIỂM DANH — chỉ kết quả của bản thân; không có thao tác điểm danh hay KPI card */}
            {activeSection === 'attendance' && (
              attendanceHistoryRows.length === 0 ? (
                <Card className="p-6">
                  <ContextualEmptyState
                    variant="compact"
                    illustration={lifecycle.id === 'Cancelled' ? 'classroom' : 'calendar'}
                    title={
                      lifecycle.id === 'Cancelled'
                        ? tr('Lớp học đã bị hủy.')
                        : tr('Chưa có lịch học chính thức')
                    }
                    description={
                      lifecycle.id !== 'Cancelled' && firstValidSession
                        ? trf('Buổi học đầu tiên dự kiến: {0}', { 0: formatVnDateTime(firstValidSession.scheduledAt) })
                        : undefined
                    }
                  />
                </Card>
              ) : (
                <Card className="space-y-4 p-5">
                  <div>
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h2 className="m-0 text-sm font-bold text-rp-text">{tr('Lịch sử điểm danh')}</h2>
                      <span className="text-xs font-medium tabular-nums text-rp-text-2">
                        {trf('Số buổi tham gia: {0}/{1} buổi', { 0: participation.attended, 1: participation.total })}
                        <span className="ml-1.5 text-rp-text-muted">· {participation.percent}%</span>
                      </span>
                    </div>
                    {lifecycle.id === 'Completed' && typeof personalCompletionResult === 'boolean' && (
                      <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-rp-text-2">
                        <span>{tr('Kết quả cá nhân')}</span>
                        <Badge tone={personalCompletionResult ? 'success' : 'neutral'} icon={false} size="sm">
                          {tr(personalCompletionResult
                            ? 'Đáp ứng điều kiện hoàn thành'
                            : 'Chưa đáp ứng đầy đủ điều kiện')}
                        </Badge>
                      </p>
                    )}
                  </div>
                  <DataTable
                    columns={attendanceColumns}
                    rows={attendanceHistoryRows}
                    rowKey={(r) => r.id}
                    pageSize={10}
                    alwaysShowPagination={false}
                    itemLabel="buổi học"
                    minTableWidth="min-w-[560px]"
                  />
                </Card>
              )
            )}

            {/* TAB 5: ĐÁNH GIÁ — nhận xét của Giáo viên và đánh giá do Học viên gửi */}
            {activeSection === 'competency' && current && (
              <LearnerCompetencySection enrollmentId={numericId} />
            )}

            {activeSection === 'review' && (
              current.cohortId ? (
                <div className="grid items-start gap-4 lg:grid-cols-2">
                  <TeacherFeedbackCard
                    items={publishedFeedbackList}
                    loading={isStartedOrCompleted && completionQuery.isPending}
                    error={completionQuery.isError ? completionQuery.error : null}
                    onRetry={() => completionQuery.refetch()}
                  />
                  <CohortMentorReviewSection
                    courseId={current.id}
                    summary={completionQuery.data || null}
                    cohortName={current.cohortName || title}
                  />
                  <div className="lg:col-span-2">
                    <CohortLearningFeedbackPanel key={current.id} course={current} isClassCompleted={lifecycle.id === 'Completed'} busy={busy} onRun={wrappedAction} compact />
                  </div>
                </div>
              ) : (
                <Card className="p-6">
                  <ContextualEmptyState
                    variant="compact"
                    illustration="review"
                    title={tr('Chưa khả dụng đánh giá cho khóa học này.')}
                  />
                </Card>
              )
            )}

            {/* TAB 6: HỖ TRỢ (tách độc lập với Đánh giá) */}
            {activeSection === 'support' && (
              <CohortComplaintPanel
                role="Learner"
                course={current}
                mentors={completionQuery.data?.mentors || []}
                busy={busy}
                onRun={wrappedAction}
                toolbarExtra={(
                  <RetakeSupportToggle course={current} open={retakeOpen} onToggle={() => setRetakeOpen((v) => !v)} />
                )}
                beforeList={showRetakeSupportEntry(current) ? (
                  <RetakeSupportPanel
                    course={current}
                    open={retakeOpen}
                    busy={busy}
                    onRun={wrappedAction}
                  />
                ) : null}
              />
            )}
          </>
        )}
      </PageContainer>
    </LearnerShell>
  );
}
