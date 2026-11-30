import CohortLearningFeedbackPanel from '@/features/cohorts/components/CohortLearningFeedbackPanel.jsx';
import { useMemo, useState } from 'react';
import { Link, Navigate, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarDays,
  ChartNoAxesCombined,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  HelpCircle,
  Info,
  LayoutDashboard,
  Star,
  TrendingUp,
  Users,
  Video,
} from 'lucide-react';
import { captureNavigationOrigin } from '@/utils/navigationContext.js';
import { LearnerShell } from '@/layouts';
import { formatJlptLevel } from '@/utils/jlptLevel.js';
import {
  courseGet,
  getCourseCompletionSummary,
  openRetakeEvidence,
  uploadRetakeEvidence,
} from '@/features/cohorts/api/cohortApi';
import { useLearnerCohortWorkspace } from '@/features/cohorts/hooks/useLearnerCohortWorkspace.js';
import { isConfirmedCourseAccess } from '@/features/cohorts/utils/completionHelpers';
import { resolveLearnerSessionReminder } from '@/features/cohorts/utils/learnerSessionReminder.js';
import { formatSkillLabel } from '@/features/cohorts/utils/skillLabels.js';
import LearnerDetailedScheduleSection from '@/features/cohorts/components/LearnerDetailedScheduleSection.jsx';
import SessionStatusBadge from '@/features/cohorts/components/SessionStatusBadge.jsx';
import AttendanceStatusBadge from '@/features/cohorts/components/AttendanceStatusBadge.jsx';
import CohortSessionsCalendar from '@/features/scheduling/components/CohortSessionsCalendar.jsx';
import CohortHomeworkPanel from '@/features/homework/components/CohortHomeworkPanel';
import CohortCompletionSummary from '@/features/cohorts/components/CohortCompletionSummary';
import CohortMentorReviewSection from '@/features/cohorts/components/CohortMentorReviewSection.jsx';
import LearnerCohortTransferPanel from '@/features/cohorts/components/LearnerCohortTransferPanel';
import CohortComplaintPanel from '@/features/complaints/components/CohortComplaintPanel';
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
  BackButton,
  Badge,
  Banner,
  Button,
  Card,
  CardHeader,
  Collapsible,
  ContextualEmptyState,
  ContextualErrorState,
  DataTable,
  DateInput,
  Field,
  FileUpload,
  PageContainer,
  ProgressBar,
  SakuraLoader,
  Tabs,
  Textarea,
  UserAvatar,
  cx,
} from '@/components/ui';
import '@/pages/shared/studyCourses.css';

const SECTIONS = [
  { value: 'overview', label: 'Tổng quan', icon: LayoutDashboard },
  { value: 'schedule', label: 'Lịch học', icon: CalendarDays },
  { value: 'homework', label: 'Bài tập', icon: ClipboardList },
  { value: 'attendance', label: 'Điểm danh', icon: ClipboardCheck },
  { value: 'progress', label: 'Tiến độ', icon: ChartNoAxesCombined },
  { value: 'review', label: 'Đánh giá', icon: Star },
  { value: 'support', label: 'Hỗ trợ', icon: HelpCircle },
];

const LEGACY_SECTION_ALIASES = Object.freeze({
  reviews: 'review',
  complaints: 'support',
});

const CANCELLED_SESSION_STATUSES = new Set(['Cancelled', 'CancelledByMentor', 'CancelledByLearner', 'TransferredOut']);

function toUtcIsoDate(val) {
  if (!val) return null;
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(val) ? new Date(`${val}T00:00:00Z`) : parseUtcDate(val);
  return parsed && !Number.isNaN(parsed.getTime()) ? parsed.toISOString() : null;
}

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

  const setSection = (nextSection) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (nextSection === 'overview') next.delete('section');
      else next.set('section', nextSection);
      return next;
    });
  };

  const [showComplaintBox, setShowComplaintBox] = useState(false);
  const [examDate, setExamDate] = useState('');
  const [resultPublishedAt, setResultPublishedAt] = useState('');
  const [retakeReason, setRetakeReason] = useState('');
  const [retakeFile, setRetakeFile] = useState(null);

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
    enabled: Boolean(hasConfirmedAccess && current?.cohortId && numericId && isStartedOrCompleted),
    staleTime: 60_000,
    retry: false,
  });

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

  const homeworkSummaryStats = useMemo(() => {
    if (classHomeworks.length > 0) {
      const assigned = classHomeworks.length;
      const graded = classHomeworks.filter((h) => h.status === 'Graded' || Boolean(h.publishedGrade)).length;
      const submitted = classHomeworks.filter(
        (h) => Boolean(h.submission) || h.status === 'Submitted' || h.status === 'Graded',
      ).length;
      const outstanding = Math.max(0, assigned - submitted);
      return { assigned, submitted, graded, outstanding };
    }
    const serverHw = completionQuery.data?.homework;
    return {
      assigned: serverHw?.assigned ?? 0,
      submitted: serverHw?.submitted ?? 0,
      graded: serverHw?.graded ?? 0,
      outstanding: serverHw?.outstanding ?? 0,
    };
  }, [classHomeworks, completionQuery.data?.homework]);

  const rawMentorFeedback = completionQuery.data?.mentorFeedback;
  const publishedFeedbackList = useMemo(
    () => (Array.isArray(rawMentorFeedback) ? rawMentorFeedback : []),
    [rawMentorFeedback],
  );

  const skillProgress = completionQuery.data?.skillProgress || null;
  const baselinePlacement = skillProgress?.baselinePlacement || null;
  const skillComparison = skillProgress?.comparison || null;
  const hasSkillProgressSection = Boolean(
    lifecycle.id !== 'Completed'
    && completionQuery.data?.skillProgressAvailable
    && (skillComparison?.isComparable || baselinePlacement),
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

  const pendingHwCount = classHomeworks.filter((h) => h.status !== 'Graded' && h.status !== 'Submitted' && !h.submission).length;
  const tabsWithCounts = useMemo(
    () =>
      SECTIONS.map((s) => ({
        ...s,
        label: tr(s.label),
        count: s.value === 'homework' && pendingHwCount > 0 ? pendingHwCount : undefined,
      })),
    [pendingHwCount, tr],
  );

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
            <Tabs
              tabs={tabsWithCounts}
              value={activeSection}
              onChange={setSection}
              label={tr('Điều hướng trong lớp học')}
              variant="pill"
              className="max-w-full"
            />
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
            {activeSection === 'overview' && (
              <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
                {/* Left Column (~66%): Detailed Course Schedule grouped by teaching week */}
                <div className="min-w-0 lg:col-span-8">
                  <LearnerDetailedScheduleSection
                    cohortId={current?.cohortId}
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
                      tone={lifecycle.id === 'Completed' ? 'success' : 'brand'}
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

                  {/* Card 2: Thông tin lớp học (không hiển thị học phí / giao dịch) */}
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

            {/* TAB 3: BÀI TẬP */}
            {activeSection === 'homework' && (
              <div className="course-page" style={{ padding: 0 }}>
                <CohortHomeworkPanel
                  cohortId={current.cohortId}
                  cohortName={title}
                  cohortMap={cohortMap}
                  coursesInCohort={[current]}
                  items={classHomeworks}
                  role="Learner"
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
                  </div>
                  <DataTable
                    columns={attendanceColumns}
                    rows={attendanceHistoryRows}
                    rowKey={(r) => r.id}
                    pageSize={10}
                    alwaysShowPagination={false}
                    itemLabel="buổi học"
                    minTableWidth="min-w-[440px]"
                  />
                </Card>
              )
            )}

            {/* TAB 5: TIẾN ĐỘ (tách độc lập với Điểm danh) */}
            {activeSection === 'progress' && (
              !isStartedOrCompleted ? (
                <Card className="p-6">
                  <ContextualEmptyState
                    variant="compact"
                    illustration={lifecycle.id === 'Cancelled' ? 'classroom' : 'calendar'}
                    title={
                      lifecycle.id === 'Cancelled'
                        ? tr('Lớp học đã bị hủy.')
                        : tr('Tiến độ học tập sẽ hiển thị khi lớp học bắt đầu.')
                    }
                    description={
                      lifecycle.id !== 'Cancelled' && firstValidSession
                        ? trf('Buổi học đầu tiên dự kiến: {0}', { 0: formatVnDateTime(firstValidSession.scheduledAt) })
                        : undefined
                    }
                  />
                </Card>
              ) : (
                <div className="space-y-5">
                  {/* 1. Tiến trình khóa học */}
                  <Card className="space-y-4 p-5">
                    <CardHeader
                      title={tr('Tiến trình khóa học')}
                      actions={
                        <Link to="/group-learning/progress" className="rp-link text-xs font-semibold">
                          {tr('Xem tổng hợp tất cả lớp')}
                        </Link>
                      }
                    />
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs text-rp-text-muted">
                        <span>{tr('Số buổi đã hoàn thành')}</span>
                        <span className="font-semibold tabular-nums text-rp-text">
                          {trf('{0}/{1} buổi', { 0: progress.completedSessions, 1: totalSessionsCount })} ({progress.percent}%)
                        </span>
                      </div>
                      <ProgressBar
                        value={progress.completedSessions}
                        max={totalSessionsCount || 1}
                        tone={lifecycle.id === 'Completed' ? 'success' : 'brand'}
                      />
                    </div>
                  </Card>

                  {/* 2. Kết quả bài tập (phân biệt rõ chưa giao bài với điểm 0) */}
                  <Card className="space-y-4 p-5">
                    <CardHeader
                      title={tr('Kết quả bài tập')}
                      actions={
                        homeworkSummaryStats.assigned > 0 && (
                          <Button type="button" variant="ghost" size="sm" onClick={() => setSection('homework')}>
                            {tr('Xem bài tập')}
                          </Button>
                        )
                      }
                    />
                    {homeworkSummaryStats.assigned === 0 ? (
                      <ContextualEmptyState
                        variant="inline"
                        size="sm"
                        illustration="homework"
                        title={tr('Chưa có bài tập nào được giao trong lớp học này.')}
                      />
                    ) : (
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        <div className="rp-overlay-inset p-3.5 text-xs">
                          <p className="text-rp-text-muted">{tr('Được giao')}</p>
                          <p className="mt-1 text-xl font-bold tabular-nums text-rp-text">{homeworkSummaryStats.assigned}</p>
                        </div>
                        <div className="rp-overlay-inset p-3.5 text-xs">
                          <p className="text-rp-text-muted">{tr('Đã nộp')}</p>
                          <p className="mt-1 text-xl font-bold tabular-nums text-rp-text">{homeworkSummaryStats.submitted}</p>
                        </div>
                        <div className="rp-overlay-inset p-3.5 text-xs">
                          <p className="text-rp-text-muted">{tr('Đã chấm')}</p>
                          <p className="mt-1 text-xl font-bold tabular-nums text-rp-success">{homeworkSummaryStats.graded}</p>
                        </div>
                        <div className="rp-overlay-inset p-3.5 text-xs">
                          <p className="text-rp-text-muted">{tr('Chưa nộp')}</p>
                          <p className={cx('mt-1 text-xl font-bold tabular-nums', homeworkSummaryStats.outstanding > 0 ? 'text-rp-brand-strong' : 'text-rp-text')}>
                            {homeworkSummaryStats.outstanding}
                          </p>
                        </div>
                      </div>
                    )}
                  </Card>

                  {/* 3. Đánh giá năng lực & so sánh kết quả (chỉ hiển thị khi có dữ liệu thực tế) */}
                  {hasSkillProgressSection && (
                    <Card className="space-y-4 p-5">
                      <div className="flex items-center gap-2">
                        <TrendingUp aria-hidden="true" className="h-4 w-4 text-rp-brand" />
                        <h3 className="m-0 text-sm font-bold text-rp-text">{tr('Đánh giá năng lực & đối chiếu tiến bộ')}</h3>
                      </div>

                      {skillComparison?.isComparable ? (
                        <div className="space-y-3">
                          <div className="grid gap-2.5 text-xs sm:grid-cols-3">
                            <div className="rp-overlay-inset p-3">
                              <p className="text-rp-text-muted">{tr('Năng lực đầu vào')}</p>
                              <p className="mt-1 text-base font-bold tabular-nums text-rp-text">
                                {skillComparison.baselineOverallPercent != null ? `${skillComparison.baselineOverallPercent}%` : '—'}
                              </p>
                            </div>
                            <div className="rp-overlay-inset p-3">
                              <p className="text-rp-text-muted">{tr('Kết quả hiện tại')}</p>
                              <p className="mt-1 text-base font-bold tabular-nums text-rp-brand-strong">
                                {skillComparison.currentOverallPercent != null ? `${skillComparison.currentOverallPercent}%` : '—'}
                              </p>
                            </div>
                            <div className="rp-overlay-inset p-3">
                              <p className="text-rp-text-muted">{tr('Mức thay đổi')}</p>
                              <p className={cx(
                                'mt-1 text-base font-bold tabular-nums',
                                (skillComparison.overallDeltaPercent ?? 0) > 0
                                  ? 'text-rp-success'
                                  : (skillComparison.overallDeltaPercent ?? 0) < 0
                                    ? 'text-rp-danger'
                                    : 'text-rp-text',
                              )}>
                                {skillComparison.overallDeltaPercent != null
                                  ? `${skillComparison.overallDeltaPercent > 0 ? '+' : ''}${skillComparison.overallDeltaPercent}%`
                                  : '—'}
                              </p>
                            </div>
                          </div>

                          {Array.isArray(skillComparison.skillComparisons) && skillComparison.skillComparisons.length > 0 && (
                            <div className="grid gap-2.5 sm:grid-cols-2">
                              {skillComparison.skillComparisons.map((sc) => (
                                <div key={sc.skillCode} className="space-y-1.5 rounded-xl border border-rp-line bg-rp-surface p-3 text-xs">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-semibold text-rp-text">{formatSkillLabel(sc.skillLabel || sc.skillCode, tr)}</span>
                                    <span className="font-bold tabular-nums text-rp-text">
                                      {sc.baselineScorePercent}% → {sc.currentScorePercent}%
                                    </span>
                                  </div>
                                  <ProgressBar value={sc.currentScorePercent} max={100} tone="success" size="sm" />
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      ) : baselinePlacement ? (
                        <p className="rp-overlay-inset m-0 px-3.5 py-2.5 text-xs text-rp-text-muted">
                          {trf('Đánh giá đầu vào: {0} ({1}%). {2}', {
                            0: baselinePlacement.assessedJlptLevel || baselinePlacement.targetLevelCode || '—',
                            1: baselinePlacement.overallScorePercent,
                            2: skillComparison?.reasonIfNotComparable || tr('Chưa có kết quả đánh giá trong khóa cùng thang đo để đối chiếu.'),
                          })}
                        </p>
                      ) : null}
                    </Card>
                  )}

                  {/* 4. Nhận xét của Giáo viên */}
                  {lifecycle.id !== 'Completed' && (
                    <Card className="space-y-4 p-5">
                      <CardHeader title={tr('Nhận xét của Giáo viên')} />
                      {completionQuery.isPending ? (
                        <SakuraLoader variant="inline" size={18} context="data" delay={140} />
                      ) : publishedFeedbackList.length === 0 ? (
                        <ContextualEmptyState
                          variant="inline"
                          size="sm"
                          illustration="review"
                          title={tr('Chưa có nhận xét nào được công bố.')}
                        />
                      ) : (
                        <div className="space-y-2.5 text-xs">
                          {publishedFeedbackList.map((f, idx) => (
                            <article key={`${f.publishedAtUtc}-${idx}`} className="rp-overlay-inset space-y-2 p-3.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <UserAvatar src={f.mentorAvatarUrl} name={f.mentorName || tr('Giáo viên')} size="xs" />
                                  <span className="font-semibold text-rp-text">{f.mentorName || tr('Giáo viên')}</span>
                                </div>
                                <span className="text-[12px] tabular-nums text-rp-text-muted">
                                  {formatVnDateTime(f.publishedAtUtc)}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                {f.title && <span className="font-medium text-rp-text-2">{f.title}</span>}
                                {f.score != null && (
                                  <Badge tone="brand" icon={false} size="sm">
                                    {trf('Điểm {0}', { 0: f.score })}
                                  </Badge>
                                )}
                              </div>
                              <p className="whitespace-pre-wrap leading-relaxed text-rp-text-2">{f.feedback}</p>
                            </article>
                          ))}
                        </div>
                      )}
                    </Card>
                  )}

                  {/* 5. Báo cáo tổng kết khóa học — Strictly ONLY when class is Completed */}
                  {current.cohortId && lifecycle.id === 'Completed' && (
                    <CohortCompletionSummary
                      summary={completionQuery.data || null}
                      error={completionQuery.error || null}
                      onRetry={() => completionQuery.refetch()}
                      retrying={completionQuery.isFetching}
                    />
                  )}
                </div>
              )
            )}

            {/* TAB 6: ĐÁNH GIÁ (tách độc lập với Hỗ trợ) */}
            {activeSection === 'review' && (
              current.cohortId ? (
                <div className="space-y-4">
                <CohortMentorReviewSection
                  courseId={current.id}
                  summary={completionQuery.data || null}
                  busy={busy}
                  onRun={wrappedAction}
                />
                <CohortLearningFeedbackPanel key={current.id} course={current} busy={busy} onRun={wrappedAction} />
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

            {/* TAB 7: HỖ TRỢ (tách độc lập với Đánh giá) */}
            {activeSection === 'support' && (
              <div className="space-y-5">
                {current.cohortId && current.status !== 'Completed' && (
                  <LearnerCohortTransferPanel course={current} cohorts={cohorts} busy={busy} onRun={wrappedAction} />
                )}

                {(current.status === 'Completed' || (current.requests || []).length > 0) && (
                  <Card className="space-y-4 p-5">
                    <CardHeader title={tr('Hỗ trợ ôn lại khi trượt JLPT chính thức')} />
                    <p className="text-xs text-rp-text-muted">
                      {tr('Quản trị viên duyệt minh chứng và điều kiện nộp bài tập. Sau khi Quản trị viên duyệt, Giáo viên lập kế hoạch hỗ trợ ôn lại (không tự cấp buổi học miễn phí).')}
                    </p>

                    {current.status === 'Completed' && !(current.requests || []).some((r) => r.status === 'Pending') && (
                      <form
                        className="space-y-3 rounded-xl border border-rp-line bg-rp-bg-2/60 p-4"
                        onSubmit={(e) => {
                          e.preventDefault();
                          wrappedAction(async () => {
                            const payload = new FormData();
                            const utcExam = toUtcIsoDate(examDate);
                            const utcPublished = toUtcIsoDate(resultPublishedAt);
                            if (utcExam) payload.append('examDate', utcExam);
                            if (utcPublished) payload.append('resultPublishedAt', utcPublished);
                            payload.append('reason', retakeReason.trim());
                            if (retakeFile) payload.append('evidence', retakeFile);
                            await uploadRetakeEvidence(current.id, payload);
                            setExamDate('');
                            setResultPublishedAt('');
                            setRetakeReason('');
                            setRetakeFile(null);
                          }, 'Đã gửi yêu cầu hỗ trợ JLPT lên Quản trị viên.');
                        }}
                      >
                        <div className="grid gap-3 sm:grid-cols-2">
                          <Field label={tr('Ngày thi JLPT')} required>
                            <DateInput value={examDate} onChange={(e) => setExamDate(e.target.value)} required disabled={busy} />
                          </Field>
                          <Field label={tr('Ngày công bố kết quả')} required>
                            <DateInput value={resultPublishedAt} onChange={(e) => setResultPublishedAt(e.target.value)} required disabled={busy} />
                          </Field>
                        </div>
                        <Field label={tr('Lý do / Tường trình kết quả thi')} required>
                          <Textarea
                            required
                            rows={3}
                            maxLength={1000}
                            disabled={busy}
                            value={retakeReason}
                            onChange={(e) => setRetakeReason(e.target.value)}
                            placeholder={tr('Trình bày kết quả kỳ thi JLPT vừa qua và phần kỹ năng cần ôn lại…')}
                          />
                        </Field>
                        <Field label={tr('Minh chứng chính thức (PDF/PNG/JPG ≤ 10 MB)')}>
                          <FileUpload
                            accept="application/pdf,image/png,image/jpeg"
                            maxSizeMb={10}
                            disabled={busy}
                            value={retakeFile}
                            onChange={(file) => setRetakeFile(file || null)}
                          />
                        </Field>
                        <div className="flex justify-end">
                          <Button
                            type="submit"
                            variant="primary"
                            size="sm"
                            disabled={busy || !examDate || !resultPublishedAt || !retakeReason.trim()}
                            loading={busy}
                          >
                            {tr('Gửi Quản trị viên xét duyệt')}
                          </Button>
                        </div>
                      </form>
                    )}

                    {(current.requests || []).map((r) => (
                      <article className="rp-overlay-inset space-y-2 p-4 text-xs" key={r.id}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Badge
                            tone={r.status === 'Approved' ? 'success' : r.status === 'Rejected' ? 'danger' : 'warning'}
                            size="sm"
                          >
                            {tr(
                              r.status === 'Approved'
                                ? 'Đã duyệt'
                                : r.status === 'Rejected'
                                  ? 'Từ chối'
                                  : r.status === 'Pending'
                                    ? 'Chờ duyệt'
                                    : r.status,
                            )}
                          </Badge>
                          {r.hasEvidence && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={busy}
                              onClick={() => wrappedAction(() => openRetakeEvidence(current.id, r.id), 'Đã tải minh chứng riêng tư.')}
                            >
                              {tr('Tải minh chứng riêng tư')}
                            </Button>
                          )}
                        </div>
                        {r.reason && <p className="whitespace-pre-wrap text-rp-text">{r.reason}</p>}
                        {r.decisionNote && (
                          <Banner tone={r.status === 'Rejected' ? 'danger' : 'info'}>
                            <strong>{tr('Ghi chú xét duyệt:')}</strong>{' '}{r.decisionNote}
                          </Banner>
                        )}
                        {r.mentorSupportPlan && (
                          <div className="space-y-1 rounded-xl border border-rp-brand-border bg-white p-3">
                            <p className="font-semibold text-rp-brand-strong">{tr('Kế hoạch hỗ trợ ôn lại từ Giáo viên')}</p>
                            <p className="whitespace-pre-wrap text-rp-text">{r.mentorSupportPlan}</p>
                            {r.mentorSupportPlanAtUtc && (
                              <p className="text-[12px] text-rp-text-muted">
                                {trf('Cập nhật lúc {0}', { 0: formatVnDateTime(r.mentorSupportPlanAtUtc) })}
                              </p>
                            )}
                          </div>
                        )}
                      </article>
                    ))}
                  </Card>
                )}

                <Card className="p-5">
                  <button
                    type="button"
                    onClick={() => setShowComplaintBox((v) => !v)}
                    aria-expanded={showComplaintBox}
                    aria-controls="cohort-complaint-panel"
                    className="rp-focus flex w-full items-center justify-between gap-3 text-left"
                  >
                    <div>
                      <h3 className="text-sm font-bold text-rp-text">{tr('Khiếu nại & hỗ trợ lớp học')}</h3>
                      <p className="mt-0.5 text-xs text-rp-text-muted">
                        {tr('Mở mục này khi bạn cần báo cáo chất lượng buổi học, lịch dạy hoặc cần Quản trị viên hỗ trợ.')}
                      </p>
                    </div>
                    <ChevronDown aria-hidden="true" className="rp-disclosure-chevron h-4 w-4 shrink-0 text-rp-text-muted" />
                  </button>
                  <Collapsible open={showComplaintBox} id="cohort-complaint-panel">
                    <div className="course-page mt-4 border-t border-rp-line pt-4" style={{ padding: '16px 0 0' }}>
                      <CohortComplaintPanel
                        role="Learner"
                        course={current}
                        mentors={completionQuery.data?.mentors || []}
                        busy={busy}
                        onRun={wrappedAction}
                      />
                    </div>
                  </Collapsible>
                </Card>

                <div className="rp-overlay-inset flex items-center gap-2 px-4 py-3 text-xs text-rp-text-muted">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-rp-brand-strong" />
                  <span>{tr('Các yêu cầu hỗ trợ và khiếu nại được lưu riêng theo từng lớp học để dễ theo dõi trạng thái xử lý.')}</span>
                </div>
              </div>
            )}
          </>
        )}
      </PageContainer>
    </LearnerShell>
  );
}
