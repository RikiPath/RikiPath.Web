import { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Clock,
  GraduationCap,
  Timer,
  UserRound,
  Users,
} from 'lucide-react';
import {
  AttachmentItemRow,
  AttachmentPreviewModal,
  Button,
  ContextualEmptyState,
  Drawer,
  Modal,
  ProgressBar,
  UserAvatar,
  useAttachmentPreview,
} from '@/components/ui';
import { AdminStatusBadge } from '@/features/admin/components/AdminPrimitives.jsx';
import {
  fetchCohortAttachmentBlob,
  fetchCohortAttachmentPreview,
} from '@/features/cohorts/api/cohortApi.js';
import OccupancyProgressBar from '@/features/cohorts/components/OccupancyProgressBar.jsx';
import CohortHeaderFacts from './CohortHeaderFacts.jsx';
import AdminCohortPreparationZipPanel from './AdminCohortPreparationZipPanel.jsx';
import CohortPreparationMaterialsReadonlyList from './CohortPreparationMaterialsReadonlyList.jsx';
import {
  cohortWeeksOf,
  frequencyLabelOf,
} from '@/features/cohorts/utils/cohortCardModel.js';
import ProposalDetailedScheduleCard from '@/features/scheduling/components/ProposalDetailedScheduleCard.jsx';
import { mapCohortSessionsToOccurrences } from '@/features/scheduling/utils/proposalScheduleFormatters.js';
import {
  computeClassProgress,
  isPreEnrollmentCloseLifecycle,
  resolveClassLifecycleStatus,
  resolveClassSessionsStepByStep,
  resolveWorkScheduleSessionStatus,
} from '@/features/scheduling/utils/teachingLifecycleModel.js';
import { formatDate } from '@/utils/dateTimeFormat.js';
import { formatJlptLevel } from '@/utils/jlptLevel.js';
import { formatVnDateTime } from '@/utils/vnDateTime.js';
import { useLocale } from '@/locales/locale.js';

const fmtDateOnly = (v) => (v ? formatDate(v, '—') : '—');
const fmtDateTime = (v) => (v ? formatVnDateTime(v, '—') : '—');

const SESSION_TONE_META = Object.freeze({
  tentative: { id: 'tentative', label: '', tone: 'neutral' },
  notStarted: { id: 'notStarted', label: 'Chưa đến lịch', tone: 'neutral' },
  upcoming: { id: 'upcoming', label: 'Sắp diễn ra', tone: 'brand' },
  session: { id: 'notStarted', label: 'Chưa đến lịch', tone: 'neutral' },
  live: { id: 'live', label: 'Đang diễn ra', tone: 'warning' },
  completed: { id: 'completed', label: 'Đã hoàn thành', tone: 'success' },
  present: { id: 'completed', label: 'Đã hoàn thành', tone: 'success' },
  overdue_unhandled: { id: 'overdue_unhandled', label: 'Chờ xác nhận', tone: 'warning' },
  cancelled: { id: 'cancelled', label: 'Đã hủy', tone: 'danger' },
  rescheduled: { id: 'rescheduled', label: 'Đã đổi lịch', tone: 'info' },
});

/**
 * Shared right-side Class Detail Drawer synchronized between Admin (`/admin/study-courses/`)
 * and Mentor (`/mentor-study-courses/`). Role-gates financial metrics, hold counts, and actions.
 */
export default function CohortDetailDrawer({
  mode = 'mentor',
  presentation = 'drawer',
  cohort = null,
  lifecycle: lifecycleProp = null,
  confirmedCourses: confirmedCoursesProp = null,
  activeHoldCourses: activeHoldCoursesProp = null,
  sessions: sessionsProp = null,
  busy = false,
  nowMs: nowMsProp = null,
  onClose,
  onSelectLearner,
  onOpenWorkspace,
  onCloseEnrollment,
  onCancelRecruiting,
}) {
  const { tr, trf, fmt } = useLocale();
  const attachmentPreview = useAttachmentPreview();
  const [fallbackNowMs] = useState(() => Date.now());
  const nowMs = nowMsProp ?? fallbackNowMs;

  const isAdminMode = mode === 'admin';
  const isMentorMode = !isAdminMode;
  const fmtCollectedVnd = (v) => `${Math.max(0, Math.round(Number(v) || 0)).toLocaleString(fmt.tag)} đ`;

  const resolvedSessions = useMemo(
    () => (Array.isArray(sessionsProp) ? sessionsProp : (cohort?.mergedSessions || cohort?.sessions || [])),
    [sessionsProp, cohort],
  );

  const confirmedCourses = useMemo(
    () => (Array.isArray(confirmedCoursesProp)
      ? confirmedCoursesProp
      : (cohort?.confirmedCourses || cohort?.enrolledCourses || [])),
    [confirmedCoursesProp, cohort],
  );

  const activeHoldCourses = useMemo(
    () => (Array.isArray(activeHoldCoursesProp) ? activeHoldCoursesProp : (cohort?.activeHoldCourses || [])),
    [activeHoldCoursesProp, cohort],
  );

  const lifecycle = useMemo(() => {
    if (!cohort) return null;
    if (lifecycleProp || cohort.lifecycle) return lifecycleProp || cohort.lifecycle;
    return resolveClassLifecycleStatus({
      cohortStatus: cohort.status,
      confirmedEnrolledCount: cohort.confirmedEnrolledCount ?? cohort.confirmedCount ?? confirmedCourses.length,
      enrolledCount: cohort.enrolledCount ?? confirmedCourses.length,
      capacity: cohort.capacitySnapshot ?? cohort.capacity,
      maxLearners: cohort.capacitySnapshot ?? cohort.capacity ?? cohort.maxLearners,
      startsAt: cohort.startsAt,
      enrollmentClosesAtUtc: cohort.enrollmentClosesAtUtc ?? null,
      enrollmentClosedAtUtc: cohort.enrollmentClosedAtUtc ?? null,
      isEnrollmentWindowOpen: cohort.isEnrollmentWindowOpen,
      isWorkScheduleEligible: cohort.isWorkScheduleEligible,
      isWorkspaceOpen: cohort.isWorkspaceOpen,
      totalSessions: cohort.totalSessions || resolvedSessions.length,
      sessions: resolvedSessions,
      enrolledCourses: confirmedCourses,
      nowMs,
    });
  }, [cohort, lifecycleProp, confirmedCourses, resolvedSessions, nowMs]);

  const isPreLock = Boolean(
    cohort && (cohort.status === 'Draft' || isPreEnrollmentCloseLifecycle(lifecycle?.id)),
  );
  const isWorkspaceOpen = Boolean(
    cohort && (
      typeof cohort.isWorkspaceOpen === 'boolean'
        ? cohort.isWorkspaceOpen
        : (!isPreLock && lifecycle?.id !== 'Cancelled' && Number(cohort.confirmedCount ?? cohort.confirmedEnrolledCount ?? confirmedCourses.length) >= 1)
    ),
  );

  const sessionMinutes = Number(cohort?.sessionMinutes || 0) || 90;
  const totalSessions = Number(
    cohort?.progress?.totalSessions ?? cohort?.totalSessions ?? resolvedSessions.length ?? 0,
  ) || 0;
  const weeks = cohort ? cohortWeeksOf({ ...cohort, totalSessions }) : 0;
  const totalTeachingHours = cohort?.totalTeachingHours != null
    ? cohort.totalTeachingHours
    : (totalSessions > 0 && sessionMinutes > 0
        ? Math.round(((totalSessions * sessionMinutes) / 60) * 10) / 10
        : null);

  const progress = useMemo(() => {
    if (!cohort) return { completedSessions: 0, totalSessions: 0, percent: 0 };
    if (cohort.progress) return cohort.progress;
    return computeClassProgress(resolvedSessions, totalSessions);
  }, [cohort, resolvedSessions, totalSessions]);

  const scheduleOccurrences = useMemo(() => {
    if (!cohort || resolvedSessions.length === 0) return [];
    const stepProgression = !isPreLock
      ? resolveClassSessionsStepByStep({
          sessions: resolvedSessions,
          cohortStatus: cohort.status,
          lifecycleId: lifecycle?.id,
          sessionMinutes,
          nowMs,
          requireRoomStartForLive: isAdminMode,
        })
      : null;

    return mapCohortSessionsToOccurrences(resolvedSessions, {
      fallbackDurationMinutes: sessionMinutes,
      resolveStatus: isPreLock
        ? () => SESSION_TONE_META.tentative
        : (s, { startDate, endDate }) => {
            const stepMeta = stepProgression?.getMeta(s);
            const sessionMeta = resolveWorkScheduleSessionStatus({
              status: s.status,
              lifecycleStatus: s.lifecycleStatus,
              cohortStatus: cohort.status,
              sessionCompleted: s.sessionCompleted,
              wasRescheduled: s.wasRescheduled,
              isSessionLive: Boolean(s.isSessionLive),
              sessionStartedAtUtc: s.sessionStartedAtUtc || null,
              startMs: startDate ? startDate.getTime() : NaN,
              endMs: endDate ? endDate.getTime() : NaN,
              nowMs,
              isNextUpcoming: stepMeta?.id === 'upcoming',
            });
            return SESSION_TONE_META[sessionMeta.id] || SESSION_TONE_META.notStarted;
          },
    });
  }, [cohort, resolvedSessions, isPreLock, lifecycle?.id, sessionMinutes, nowMs, isAdminMode]);

  const levelCode = formatJlptLevel(cohort?.level);
  const confirmedCount = Number(
    cohort?.confirmedCount ?? cohort?.confirmedEnrolledCount ?? confirmedCourses.length ?? 0,
  ) || 0;
  const capacity = Number(cohort?.capacitySnapshot || cohort?.capacity || 0) || 0;
  const pendingHoldCount = activeHoldCourses.length;
  const objective = String(cohort?.courseObjective || '').trim();
  const attachments = (cohort?.attachments || []).filter((a) => a && a.name);
  const hasObjectiveOrAttachments = Boolean(objective || attachments.length > 0);

  const statusTone = lifecycle?.tone || 'neutral';
  const statusLabel = tr(lifecycle?.label || '');

  const canCancelRecruiting = Boolean(
    isMentorMode
    && lifecycle?.id === 'Recruiting'
    && confirmedCount === 0
    && (typeof cohort?.canSelfCancelRecruiting === 'boolean'
      ? cohort.canSelfCancelRecruiting
      : Number(cohort?.pendingHoldCount || 0) === 0)
    && typeof onCancelRecruiting === 'function',
  );

  const handleCloseDrawer = () => {
    if (attachmentPreview.modalOpen) {
      attachmentPreview.closePreview();
    }
    onClose?.();
  };

  const renderFooter = () => {
    if (!cohort) return undefined;
    if (!isMentorMode) {
      return (
        <div className="flex w-full items-center justify-end gap-2">
          <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={handleCloseDrawer}>
            {tr('Đóng')}
          </Button>
        </div>
      );
    }
    return (
      <div className="flex w-full flex-wrap items-center justify-between gap-3">
        <p className="m-0 text-xs text-rp-text-muted">
          {isWorkspaceOpen
            ? tr('Lớp học đã sẵn sàng.')
            : lifecycle?.id === 'Cancelled'
              ? tr('Lớp học đã ngừng tổ chức.')
              : cohort.canCloseEnrollment === true
                ? tr('Có thể chốt lớp ngay khi đã có học viên thanh toán.')
                : tr('Lớp học sẽ tự mở sau khi kết thúc tuyển sinh.')}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {cohort.canCloseEnrollment === true && onCloseEnrollment && (
            <Button type="button" variant="primary" size="sm" disabled={busy} onClick={() => onCloseEnrollment(cohort)}>
              {tr('Chốt lớp & bắt đầu')}
            </Button>
          )}
          {canCancelRecruiting && (
            <Button
              type="button"
              variant="danger"
              size="sm"
              disabled={busy}
              onClick={() => onCancelRecruiting(cohort)}
            >
              {tr('Hủy mở tuyển sinh')}
            </Button>
          )}
          <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={handleCloseDrawer}>
            {tr('Đóng')}
          </Button>
          {isWorkspaceOpen && onOpenWorkspace && (
            <Button
              type="button"
              variant="primary"
              size="sm"
              iconRight={ArrowRight}
              disabled={busy}
              onClick={() => onOpenWorkspace(cohort)}
            >
              {tr('Mở không gian lớp')}
            </Button>
          )}
        </div>
      </div>
    );
  };

  const headerBadge = cohort && statusLabel ? (
    <AdminStatusBadge tone={statusTone} label={statusLabel} />
  ) : null;
  const headerDescription = cohort
    ? <CohortHeaderFacts mentorName={cohort.mentorName} mentorAvatarUrl={cohort.mentorAvatarUrl} levelCode={levelCode} />
    : undefined;

  const bodyContent = cohort && (
          <div className="@container space-y-5">
            {/* A. Thông tin tổng quan */}
            {isAdminMode ? (
              <div className={`grid auto-rows-fr grid-cols-1 gap-3.5 @[360px]:grid-cols-2 ${pendingHoldCount > 0 ? '@[680px]:grid-cols-4' : '@[540px]:grid-cols-3'}`}>
                <div className="rp-drawer-elevated-card flex h-full min-w-0 flex-col p-4">
                  <div className="flex items-center gap-1.5 text-[12px] font-medium text-rp-text-muted">
                    <Users className="h-3.5 w-3.5 shrink-0 text-rp-brand" aria-hidden="true" />
                    <span>{tr('Đã ghi danh')}</span>
                  </div>
                  <div className="mt-2">
                    <div className="whitespace-nowrap text-[18px] font-bold leading-6 tracking-[-0.015em] tabular-nums text-[color:var(--rp-drawer-title)] sm:text-[19px]">
                      {confirmedCount}/{capacity || '—'}
                    </div>
                    <OccupancyProgressBar
                      enrolledCount={confirmedCount}
                      capacity={capacity}
                      size="sm"
                      className="mt-2"
                      label={trf('Sĩ số tối đa: {0} học viên · Đã ghi danh: {1}/{0}', {
                        0: capacity,
                        1: confirmedCount,
                      })}
                    />
                  </div>
                </div>

                {pendingHoldCount > 0 && <div className="rp-drawer-elevated-card flex h-full min-w-0 flex-col p-4">
                  <div className="flex items-center gap-1.5 text-[12px] font-medium text-rp-text-muted">
                    <Clock className="h-3.5 w-3.5 shrink-0 text-rp-warning" aria-hidden="true" />
                    <span>{tr('Đang giữ chỗ')}</span>
                  </div>
                  <div className="mt-2">
                    <div className="whitespace-nowrap text-[18px] font-bold leading-6 tracking-[-0.015em] tabular-nums text-[color:var(--rp-drawer-title)] sm:text-[19px]">
                      {pendingHoldCount}
                    </div>
                    <div className="mt-1 text-[12px] leading-4 text-rp-text-muted">
                      {tr('Chờ hoàn tất thanh toán')}
                    </div>
                  </div>
                </div>}

                <div className="rp-drawer-elevated-card flex h-full min-w-0 flex-col p-4">
                  <div className="flex items-center gap-1.5 text-[12px] font-medium text-rp-text-muted">
                    {!isWorkspaceOpen && progress.completedSessions === 0 ? (
                      <Clock className="h-3.5 w-3.5 shrink-0 text-rp-text-muted" aria-hidden="true" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-rp-success" aria-hidden="true" />
                    )}
                    <span>{tr('Tiến trình học')}</span>
                  </div>
                  <div className="mt-2">
                    {!isWorkspaceOpen && progress.completedSessions === 0 ? (
                      <>
                        <div className="text-[15px] font-bold leading-6 text-rp-text-2">
                          {tr('Chưa bắt đầu')}
                        </div>
                        <div className="mt-1 text-[12px] leading-4 tabular-nums text-rp-text-muted">
                          {progress.totalSessions > 0
                            ? trf('{0} buổi dự kiến', { 0: progress.totalSessions })
                            : '—'}
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="whitespace-nowrap text-[18px] font-bold leading-6 tracking-[-0.015em] tabular-nums text-[color:var(--rp-drawer-title)] sm:text-[19px]">
                          {progress.completedSessions}/{progress.totalSessions || 0} {tr('buổi')}
                        </div>
                        {progress.totalSessions > 0 && <ProgressBar
                          value={progress.completedSessions}
                          max={progress.totalSessions}
                          tone={
                            lifecycle?.displayId === 'Completed'
                              ? 'success'
                              : lifecycle?.displayId === 'Cancelled'
                                ? 'danger'
                                : 'brand'
                          }
                          size="sm"
                          className="mt-2"
                          label={tr('Tiến trình học')}
                        />}
                      </>
                    )}
                  </div>
                </div>

                <div className="rp-drawer-elevated-card flex h-full min-w-0 flex-col p-4">
                  <div className="flex items-center gap-1.5 text-[12px] font-medium text-rp-text-muted">
                    <GraduationCap className="h-3.5 w-3.5 shrink-0 text-rp-brand" aria-hidden="true" />
                    <span>{tr('Học phí đã thu')}</span>
                  </div>
                  <div className="mt-2">
                    <div className="whitespace-nowrap text-[18px] font-bold leading-6 tracking-[-0.015em] tabular-nums text-[color:var(--rp-drawer-title)] sm:text-[19px]">
                      {fmtCollectedVnd(cohort.totalCollectedAmount)}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className={`grid auto-rows-fr grid-cols-1 gap-3.5 @[360px]:grid-cols-2 ${pendingHoldCount > 0 ? '@[640px]:grid-cols-4' : '@[540px]:grid-cols-3'}`}>
                <div className="rp-drawer-elevated-card flex h-full min-w-0 flex-col p-4">
                  <div className="flex items-center gap-1.5 text-[12px] font-medium text-rp-text-muted">
                    <Users className="h-3.5 w-3.5 shrink-0 text-rp-brand" aria-hidden="true" />
                    <span>{tr('Đã ghi danh')}</span>
                  </div>
                  <div className="mt-2">
                    <div className="text-[19px] font-bold leading-6 tracking-[-0.015em] tabular-nums text-[color:var(--rp-drawer-title)]">
                      {confirmedCount}/{capacity || '—'}
                    </div>
                    <OccupancyProgressBar
                      enrolledCount={confirmedCount}
                      capacity={capacity}
                      size="sm"
                      className="mt-2"
                      label={trf('Sĩ số tối đa: {0} học viên · Đã ghi danh: {1}/{0}', {
                        0: capacity,
                        1: confirmedCount,
                      })}
                    />
                  </div>
                </div>

                {pendingHoldCount > 0 && (
                  <div className="rp-drawer-elevated-card flex h-full min-w-0 flex-col p-4">
                    <div className="flex items-center gap-1.5 text-[12px] font-medium text-rp-text-muted">
                      <Clock className="h-3.5 w-3.5 shrink-0 text-rp-warning" aria-hidden="true" />
                      <span>{tr('Đang giữ chỗ')}</span>
                    </div>
                    <div className="mt-2">
                      <div className="text-[19px] font-bold leading-6 tracking-[-0.015em] tabular-nums text-[color:var(--rp-drawer-title)]">
                        {pendingHoldCount}
                      </div>
                      <div className="mt-1 text-[12px] leading-4 text-rp-text-muted">
                        {tr('Chờ hoàn tất thanh toán')}
                      </div>
                    </div>
                  </div>
                )}

                <div className="rp-drawer-elevated-card flex h-full min-w-0 flex-col p-4">
                  <div className="flex items-center gap-1.5 text-[12px] font-medium text-rp-text-muted">
                    <CalendarClock className="h-3.5 w-3.5 shrink-0 text-rp-brand" aria-hidden="true" />
                    <span>{tr('Thời lượng khóa học')}</span>
                  </div>
                  <div className="mt-2">
                    <div className="text-[19px] font-bold leading-6 tracking-[-0.015em] tabular-nums text-[color:var(--rp-drawer-title)]">
                      {weeks > 0 ? trf('{0} tuần', { 0: weeks }) : '—'}
                    </div>
                    <div className="mt-1 text-[12px] leading-4 tabular-nums text-rp-text-muted">
                      {totalSessions > 0 ? trf('{0} buổi học', { 0: totalSessions }) : tr('Đang cập nhật')}
                    </div>
                  </div>
                </div>

                <div className="rp-drawer-elevated-card flex h-full min-w-0 flex-col p-4">
                  <div className="flex items-center gap-1.5 text-[12px] font-medium text-rp-text-muted">
                    <Timer className="h-3.5 w-3.5 shrink-0 text-rp-brand" aria-hidden="true" />
                    <span>{tr('Tổng giờ giảng dạy')}</span>
                  </div>
                  <div className="mt-2">
                    <div className="text-[19px] font-bold leading-6 tracking-[-0.015em] tabular-nums text-[color:var(--rp-drawer-title)]">
                      {totalTeachingHours != null ? trf('{0} giờ', { 0: totalTeachingHours }) : '—'}
                    </div>
                    <div className="mt-1 text-[12px] leading-4 text-rp-text-muted">
                      {tr('Dự kiến toàn khóa')}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* B. Thông tin lớp học */}
            <div className="rp-drawer-elevated-card space-y-3.5 p-5">
              {!isAdminMode && isWorkspaceOpen && progress.totalSessions > 0 && (
                <div className="space-y-2">
                  <p className="m-0 flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="font-medium text-rp-text-muted">{tr('Tiến trình học')}</span>
                    <span className="font-semibold tabular-nums text-rp-text">
                      {trf('{0}/{1} buổi', { 0: progress.completedSessions, 1: progress.totalSessions })}
                    </span>
                  </p>
                  <ProgressBar value={progress.completedSessions} max={progress.totalSessions}
                    tone={
                      lifecycle?.displayId === 'Completed'
                        ? 'success'
                        : lifecycle?.displayId === 'Cancelled'
                          ? 'danger'
                          : 'brand'
                    }
                    size="sm" label={tr('Tiến trình học')} />
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-[color:var(--rp-drawer-title)]">
                  <CalendarClock className="h-4 w-4 text-rp-brand" aria-hidden="true" />
                  <span>{isAdminMode ? tr('Thông tin khóa học') : tr('Thông tin lớp học')}</span>
                </h3>
                {isAdminMode && Number(totalTeachingHours) > 0 && (
                  <span className="text-[12.5px] font-medium tabular-nums text-rp-text-muted">
                    {trf('{0} giờ giảng dạy', { 0: totalTeachingHours })}
                  </span>
                )}
              </div>

              {isAdminMode ? (
                <dl className="grid auto-rows-fr grid-cols-1 gap-3 text-[13px] sm:grid-cols-2">
                  <div className="flex h-full flex-col justify-between rounded-xl border border-[var(--rp-drawer-inset-border)] bg-[var(--rp-drawer-inset-bg)] px-3.5 py-2.5">
                    <dt className="text-[12px] font-medium text-rp-text-muted">{tr('Mở tuyển sinh')}</dt>
                    <dd className="mt-1 text-[13.5px] font-semibold leading-5 tabular-nums text-rp-text">
                      {fmtDateTime(cohort.enrollmentOpensAtUtc || cohort.createdAt)}
                    </dd>
                  </div>
                  <div className="flex h-full flex-col justify-between rounded-xl border border-[var(--rp-drawer-inset-border)] bg-[var(--rp-drawer-inset-bg)] px-3.5 py-2.5">
                    <dt className="text-[12px] font-medium text-rp-text-muted">{tr('Hạn tuyển sinh')}</dt>
                    <dd className="mt-1 text-[13.5px] font-semibold leading-5 tabular-nums text-rp-text">
                      {fmtDateTime(cohort.enrollmentClosesAtUtc)}
                    </dd>
                  </div>
                  <div className="flex h-full flex-col justify-between rounded-xl border border-[var(--rp-drawer-inset-border)] bg-[var(--rp-drawer-inset-bg)] px-3.5 py-2.5">
                    <dt className="text-[12px] font-medium text-rp-text-muted">{tr('Ngày bắt đầu')}</dt>
                    <dd className="mt-1 text-[13.5px] font-semibold leading-5 tabular-nums text-rp-text">{fmtDateOnly(cohort.startsAt)}</dd>
                  </div>
                  <div className="flex h-full flex-col justify-between rounded-xl border border-[var(--rp-drawer-inset-border)] bg-[var(--rp-drawer-inset-bg)] px-3.5 py-2.5">
                    <dt className="text-[12px] font-medium text-rp-text-muted">{tr('Ngày kết thúc')}</dt>
                    <dd className="mt-1 text-[13.5px] font-semibold leading-5 tabular-nums text-rp-text">{fmtDateOnly(cohort.endsAt)}</dd>
                  </div>
                </dl>
              ) : (
                <dl className="grid auto-rows-fr grid-cols-1 gap-3 text-[13px] sm:grid-cols-2 lg:grid-cols-3">
                  <div className="flex h-full flex-col justify-between rounded-xl border border-[var(--rp-drawer-inset-border)] bg-[var(--rp-drawer-inset-bg)] px-3.5 py-2.5">
                    <dt className="text-[12px] font-medium text-rp-text-muted">{tr('Hạn tuyển sinh')}</dt>
                    <dd className="mt-1 text-[13.5px] font-semibold leading-5 tabular-nums text-rp-text">
                      {fmtDateTime(cohort.enrollmentClosesAtUtc)}
                    </dd>
                  </div>
                  <div className="flex h-full flex-col justify-between rounded-xl border border-[var(--rp-drawer-inset-border)] bg-[var(--rp-drawer-inset-bg)] px-3.5 py-2.5">
                    <dt className="text-[12px] font-medium text-rp-text-muted">{tr('Ngày bắt đầu')}</dt>
                    <dd className="mt-1 text-[13.5px] font-semibold leading-5 tabular-nums text-rp-text">{fmtDateOnly(cohort.startsAt)}</dd>
                  </div>
                  <div className="flex h-full flex-col justify-between rounded-xl border border-[var(--rp-drawer-inset-border)] bg-[var(--rp-drawer-inset-bg)] px-3.5 py-2.5">
                    <dt className="text-[12px] font-medium text-rp-text-muted">{tr('Ngày kết thúc')}</dt>
                    <dd className="mt-1 text-[13.5px] font-semibold leading-5 tabular-nums text-rp-text">{fmtDateOnly(cohort.endsAt)}</dd>
                  </div>
                  <div className="flex h-full flex-col justify-between rounded-xl border border-[var(--rp-drawer-inset-border)] bg-[var(--rp-drawer-inset-bg)] px-3.5 py-2.5">
                    <dt className="text-[12px] font-medium text-rp-text-muted">{tr('Tần suất giảng dạy')}</dt>
                    <dd className="mt-1 text-[13.5px] font-semibold leading-5 tabular-nums text-rp-text">
                      {frequencyLabelOf(cohort)}
                    </dd>
                  </div>
                  <div className="flex h-full flex-col justify-between rounded-xl border border-[var(--rp-drawer-inset-border)] bg-[var(--rp-drawer-inset-bg)] px-3.5 py-2.5">
                    <dt className="text-[12px] font-medium text-rp-text-muted">{tr('Thời lượng mỗi buổi')}</dt>
                    <dd className="mt-1 text-[13.5px] font-semibold leading-5 tabular-nums text-rp-text">
                      {sessionMinutes > 0 ? trf('{0} phút', { 0: sessionMinutes }) : '—'}
                    </dd>
                  </div>
                </dl>
              )}

              {lifecycle?.id === 'Cancelled' && cohort.cancellationReason && (
                <div className="rounded-xl border border-rp-danger/25 bg-rp-danger-bg px-3.5 py-2.5 text-xs text-rp-danger">
                  <span className="font-semibold">{tr('Lý do hủy lớp')}: </span>
                  <span>{cohort.cancellationReason}</span>
                </div>
              )}
            </div>

            {/* C. Lịch giảng dạy hằng tuần + chi tiết (gom trong 1 card trắng, Compact Grid 6 buổi) */}
            <ProposalDetailedScheduleCard
              variant="cards"
              elevated
              scrollable={false}
              showWeeklyPatterns
              audience="mentor"
              schedulePattern={cohort.schedulePattern}
              sessions={resolvedSessions}
              sessionDurationMinutes={sessionMinutes}
              occurrences={scheduleOccurrences}
              durationWeeks={Math.max(1, Number(weeks || 1))}
              projected={isPreLock}
              showStatusBadges={!isPreLock}
              initialVisibleCount={6}
              columns={presentation === 'drawer' ? 'responsive-2' : 'responsive-3'}
              resetKey={`cohort-drawer-${mode}-${cohort.id}`}
            />

            {/* D. Danh sách học viên đã ghi danh */}
            <div className="rp-drawer-elevated-card space-y-3.5 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-[color:var(--rp-drawer-title)]">
                  <Users className="h-4 w-4 text-rp-brand" aria-hidden="true" />
                  <span>{tr('Danh sách học viên đã ghi danh')}</span>
                </h3>
                <span className="text-xs font-semibold tabular-nums text-rp-text-muted">
                  {confirmedCourses.length}/{capacity || '—'} {tr('học viên')}
                </span>
              </div>

              {confirmedCourses.length === 0 ? (
                <ContextualEmptyState
                  variant={activeHoldCourses.length > 0 ? 'compact' : undefined}
                  size={activeHoldCourses.length > 0 ? 64 : undefined}
                  illustration="classroom"
                  title={tr('Chưa có học viên ghi danh chính thức')}
                  description={tr('Học viên hoàn tất ghi danh chính thức sẽ hiển thị tại đây.')}
                />
              ) : (
                <div className="space-y-2.5">
                  {confirmedCourses.map((course) => {
                    const learnerDisplay = course.learnerName || tr('Học viên');
                    const enrolledAtValue = course.enrolledAtUtc || course.paymentConfirmedAtUtc || course.startsAt;
                    return (
                      <div
                        key={course.id || course.learnerId}
                        className="rp-overlay-inset flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <UserAvatar src={course.learnerAvatarUrl} name={learnerDisplay} size={40} />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="truncate text-sm font-semibold leading-5 text-rp-text">
                                {learnerDisplay}
                              </span>
                              {isAdminMode && course.learnerIsActive === false && (
                                <AdminStatusBadge
                                  tone="danger"
                                  label={tr('Đã khóa')}
                                  className="shrink-0"
                                />
                              )}
                            </div>
                            <p className="m-0 text-xs tabular-nums text-rp-text-muted">
                              {tr('Ngày ghi danh')}: {fmtDateOnly(enrolledAtValue)}
                            </p>
                          </div>
                        </div>

                        {onSelectLearner && (
                          <div className="flex shrink-0 items-center">
                            <Button
                              type="button"
                              variant="outline"
                              size="xs"
                              icon={UserRound}
                              onClick={() => onSelectLearner(course)}
                            >
                              {tr('Hồ sơ')}
                            </Button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {activeHoldCourses.length > 0 && (
                <div className="space-y-2.5 border-t border-[var(--rp-drawer-inset-border)] pt-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-bold uppercase tracking-[0.04em] text-rp-warning">
                      {trf('Đang giữ chỗ thanh toán ({0})', { 0: activeHoldCourses.length })}
                    </h4>
                  </div>
                  <div className="space-y-2.5">
                    {activeHoldCourses.map((course) => {
                      const learnerDisplay = course.learnerName || tr('Học viên');
                      return (
                        <div
                          key={course.id}
                          className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-xl border border-rp-warning-line/70 bg-rp-warning-bg/35 px-3.5 py-2.5"
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-3">
                            <UserAvatar src={course.learnerAvatarUrl} name={learnerDisplay} size={34} />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="truncate text-sm font-semibold leading-5 text-rp-text">
                                  {learnerDisplay}
                                </span>
                                <AdminStatusBadge tone="warning" label={tr('Đang giữ chỗ')} />
                              </div>
                              {course.paymentExpiresAt && (
                                <p className="mt-0.5 text-[11.5px] tabular-nums text-rp-warning">
                                  {tr('Hết hạn giữ chỗ')}: {fmtDateTime(course.paymentExpiresAt)}
                                </p>
                              )}
                            </div>
                          </div>

                          {isAdminMode && onSelectLearner && (
                            <div className="flex shrink-0 items-center">
                              <Button
                                type="button"
                                variant="outline"
                                size="xs"
                                icon={UserRound}
                                onClick={() => onSelectLearner(course)}
                              >
                                {tr('Hồ sơ')}
                              </Button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* F. Mục tiêu và tài liệu giảng dạy (ẩn hoàn toàn khi trống) */}
            {hasObjectiveOrAttachments && (
              <div className="rp-drawer-elevated-card space-y-3.5 p-5">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-[color:var(--rp-drawer-title)]">
                  <BookOpen className="h-4 w-4 text-rp-brand" aria-hidden="true" />
                  <span>{isMentorMode ? tr('Mục tiêu và tài liệu giảng dạy') : tr('Mục tiêu và tài liệu khóa học')}</span>
                </h3>

                {objective && (
                  <div className="rounded-xl border border-[var(--rp-drawer-inset-border)] bg-[var(--rp-drawer-inset-bg)] px-3.5 py-3 text-[13px] leading-relaxed text-rp-text-2">
                    <p className="mb-1 text-xs font-semibold text-rp-text">{tr('Mục tiêu khóa học')}</p>
                    <p className="whitespace-pre-line">{objective}</p>
                  </div>
                )}

                {attachments.length > 0 && (
                  <div className="flex flex-col gap-2">
                    <p className="text-xs font-semibold text-rp-text">
                      {isMentorMode ? tr('Tài liệu giảng dạy đính kèm') : tr('Tài liệu đính kèm')}
                    </p>
                    <div className="flex flex-col gap-2">
                      {attachments.map((att, idx) => {
                        const attIdx = att.index ?? idx;
                        const canAccess = Number.isFinite(Number(cohort.id));
                        return (
                          <AttachmentItemRow
                            key={`${attIdx}-${att.name}`}
                            name={att.name}
                            contentType={att.contentType}
                            sizeBytes={att.sizeBytes}
                            viewing={attachmentPreview.busyKey === `cohort:${cohort.id}:${attIdx}:view`}
                            downloading={attachmentPreview.busyKey === `cohort:${cohort.id}:${attIdx}:dl`}
                            disabled={!canAccess || Boolean(attachmentPreview.busyKey)}
                            onView={canAccess ? () => void attachmentPreview.openPreview({
                              key: `cohort:${cohort.id}:${attIdx}:view`,
                              attachment: att,
                              fetchBlob: () => fetchCohortAttachmentBlob(cohort.id, attIdx, { download: false }),
                              fetchDownloadBlob: () => fetchCohortAttachmentBlob(cohort.id, attIdx, { download: true }),
                              fetchPreview: () => fetchCohortAttachmentPreview(cohort.id, attIdx),
                            }) : null}
                            onDownload={canAccess ? () => void attachmentPreview.downloadAttachment({
                              key: `cohort:${cohort.id}:${attIdx}:dl`,
                              attachment: att,
                              fetchBlob: () => fetchCohortAttachmentBlob(cohort.id, attIdx, { download: true }),
                            }) : null}
                          />
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
            {isAdminMode && (
              <AdminCohortPreparationZipPanel
                key={`level-zip-${cohort.id}`}
                cohortId={cohort.id}
                level={cohort.level}
              />
            )}
            <CohortPreparationMaterialsReadonlyList
              key={`prep-materials-${cohort.id}`}
              cohortId={cohort.id}
              variant="drawer-card"
              title="Tài liệu chuẩn bị trước buổi học"
              showWhenEmpty={isAdminMode}
              enabled={Boolean(cohort?.id)}
            />
          </div>
  );

  return (
    <>
      {presentation === 'modal' ? (
        <Modal
          open={Boolean(cohort)}
          onClose={handleCloseDrawer}
          variant="detail"
          size="xl"
          title={cohort ? cohort.name : ''}
          titleBadge={headerBadge}
          description={headerDescription}
          footer={renderFooter()}
        >
          {bodyContent}
        </Modal>
      ) : (
        <Drawer
          open={Boolean(cohort)}
          onClose={handleCloseDrawer}
          surface="clean"
          title={cohort ? cohort.name : ''}
          titleBadge={headerBadge}
          description={headerDescription}
          width="w-[min(780px,100vw)]"
          footer={renderFooter()}
        >
          {bodyContent}
        </Drawer>
      )}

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
    </>
  );
}
