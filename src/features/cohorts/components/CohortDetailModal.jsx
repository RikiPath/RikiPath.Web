import { useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Clock,
  Lock,
  Star,
  UserRound,
  Users,
} from 'lucide-react';
import { captureNavigationOrigin } from '@/utils/navigationContext.js';
import {
  AttachmentItemRow,
  AttachmentPreviewModal,
  Banner,
  Button,
  Modal,
  ProgressBar,
  OverlayCard,
  OverlayCardHeader,
  UserAvatar,
  useAttachmentPreview,
} from '@/components/ui';
import {
  fetchCohortAttachmentBlob,
  fetchCohortAttachmentPreview,
} from '@/features/cohorts/api/cohortApi';
import { StatusBadge } from '@/features/admin/components/AdminPrimitives.jsx';
import ClassStatusBadge from './ClassStatusBadge.jsx';
import CohortHeaderFacts from './CohortHeaderFacts.jsx';
import CohortLevelAndOccupancyBar from './CohortLevelAndOccupancyBar.jsx';
import ProposalDetailedScheduleCard from '@/features/scheduling/components/ProposalDetailedScheduleCard.jsx';
import { mapCohortSessionsToOccurrences } from '@/features/scheduling/utils/proposalScheduleFormatters.js';
import {
  computeClassProgress,
  isPreEnrollmentCloseLifecycle,
  resolveClassLifecycleStatus,
  resolveClassSessionsStepByStep,
  resolveContextualClassBadge,
  resolveWorkScheduleSessionStatus,
} from '@/features/scheduling/utils/teachingLifecycleModel.js';
import {
  fmtDate,
  fmtDateOnly,
  frequencyLabelOf,
  money,
  cohortWeeksOf,
} from '@/features/cohorts/utils/cohortCardModel';
import { formatJlptLevel } from '@/utils/jlptLevel.js';
import { useLocale } from '@/locales/locale.js';
import HoldCountdown from '@/features/checkout/components/HoldCountdown.jsx';

const MODAL_SESSION_TONE_META = Object.freeze({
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

function OverviewFact({ label, value }) {
  return (
    <div className="rp-overlay-inset px-3 py-2.5">
      <dt className="text-[12px] font-medium text-rp-text-muted">{label}</dt>
      <dd className="mt-1 text-[13.5px] font-semibold tabular-nums text-rp-text">{value}</dd>
    </div>
  );
}

/**
 * Shared Class Detail Modal across Discovery (`mode="discovery"`),
 * Enrolled Learner (`mode="learner-enrolled"`), and Mentor (`mode="mentor"`).
 * Renders grouped clean white cards over a neutral modal body with compact 6-session grid + toggle.
 */
export default function CohortDetailModal({
  mode = 'discovery',
  cohort,
  statusInfo,
  paymentCourse = null,
  lifecycle: lifecycleProp = null,
  enrolledLearners = [],
  busy = false,
  checkingEligibility = false,
  hideMentorProfileLink = false,
  mentorLinkState,
  onBeforeMentorNavigate,
  onClose,
  onEnroll,
  onViewCourse,
  onOpenWorkspace,
  onOpenLearnerProfile,
  onOpenCompetencyProfile,
  onCancelRecruiting,
  nowMs: nowMsProp,
}) {
  const { tr, trf } = useLocale();
  const location = useLocation();
  const attachmentPreview = useAttachmentPreview();
  const [initialNowMs] = useState(Date.now);
  const nowMs = nowMsProp ?? initialNowMs;

  const resolvedSessions = useMemo(
    () => (Array.isArray(cohort?.sessions) ? cohort.sessions.filter(Boolean) : []),
    [cohort],
  );

  const lifecycle = cohort
    ? (lifecycleProp || resolveClassLifecycleStatus({
        cohortStatus: cohort.status,
        confirmedEnrolledCount: cohort.confirmedEnrolledCount ?? cohort.enrolledCount ?? 0,
        enrolledCount: cohort.enrolledCount ?? 0,
        capacity: cohort.capacitySnapshot ?? cohort.capacity,
        startsAt: cohort.startsAt,
        enrollmentClosesAtUtc: cohort.enrollmentClosesAtUtc ?? null,
        enrollmentClosedAtUtc: cohort.enrollmentClosedAtUtc ?? null,
        isEnrollmentWindowOpen: cohort.isEnrollmentWindowOpen,
        isWorkScheduleEligible: cohort.isWorkScheduleEligible,
        isWorkspaceOpen: cohort.isWorkspaceOpen,
        totalSessions: cohort.totalSessions || resolvedSessions.length,
        sessions: resolvedSessions,
        nowMs,
      }))
    : null;

  const isPreEnrollmentClose = lifecycle ? isPreEnrollmentCloseLifecycle(lifecycle.id) : true;
  const sessionMinutes = Number(cohort?.sessionMinutes || 0);

  const scheduleOccurrences = useMemo(() => {
    if (!cohort || resolvedSessions.length === 0) return [];
    const stepProgression = !isPreEnrollmentClose
      ? resolveClassSessionsStepByStep({
          sessions: resolvedSessions,
          cohortStatus: cohort.status,
          lifecycleId: lifecycle?.id,
          sessionMinutes: sessionMinutes || 90,
          nowMs,
          requireRoomStartForLive: false,
        })
      : null;

    return mapCohortSessionsToOccurrences(resolvedSessions, {
      fallbackDurationMinutes: sessionMinutes || 90,
      resolveStatus: isPreEnrollmentClose
        ? () => MODAL_SESSION_TONE_META.tentative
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
            return MODAL_SESSION_TONE_META[sessionMeta.id] || MODAL_SESSION_TONE_META.notStarted;
          },
    });
  }, [cohort, resolvedSessions, isPreEnrollmentClose, lifecycle?.id, sessionMinutes, nowMs]);

  if (!cohort || !lifecycle) return null;

  const isMentorMode = mode === 'mentor';
  const isLearnerEnrolledMode = mode === 'learner-enrolled';
  const isDiscoveryMode = !isMentorMode && !isLearnerEnrolledMode;

  const resolvedMentorLinkState = mentorLinkState || {
    navigationOrigin: captureNavigationOrigin(location, { backLabel: 'Quay lại chi tiết lớp' }),
  };

  const handleMentorNavClick = () => {
    onBeforeMentorNavigate?.(cohort);
    onClose?.();
  };

  const isWorkspaceOpen = typeof cohort.isWorkspaceOpen === 'boolean'
    ? cohort.isWorkspaceOpen
    : (!isPreEnrollmentClose && lifecycle.id !== 'Cancelled' && Number(cohort.confirmedEnrolledCount ?? cohort.enrolledCount ?? 0) >= 1);

  const weeks = cohortWeeksOf(cohort);
  const totalSessions = Number(cohort.totalSessions ?? resolvedSessions.length ?? 0);
  const progress = cohort.progress || computeClassProgress(resolvedSessions, totalSessions);
  const totalHours = cohort.totalTeachingHours != null
    ? cohort.totalTeachingHours
    : (totalSessions > 0 && sessionMinutes > 0
        ? Math.round(((totalSessions * sessionMinutes) / 60) * 10) / 10
        : null);
  const confirmedCount = Number(cohort.confirmedEnrolledCount ?? cohort.enrolledCount ?? 0) || 0;
  const pendingHoldCount = Number(cohort.pendingHoldCount || 0) || 0;
  const isPendingPayment = isDiscoveryMode && statusInfo?.actionKind === 'resume_payment';
  const paymentExpiresAt = cohort.myEnrollmentPaymentExpiresAtUtc || paymentCourse?.paymentExpiresAt;
  const checkoutUrl = typeof paymentCourse?.checkoutUrl === 'string'
    && paymentCourse.checkoutUrl.startsWith('https://')
    ? paymentCourse.checkoutUrl
    : '';
  const levelCode = formatJlptLevel(cohort.level);
  const objective = String(cohort.courseObjective || '').trim();
  const attachments = (cohort.attachments || []).filter((a) => a && a.name);
  const hasPublicContent = Boolean(objective || attachments.length > 0);
  const hasRealRating = Number(cohort.mentorReviewCount || 0) > 0 && cohort.mentorRatingAverage != null;
  const actionPending = busy || checkingEligibility;

  const learnerEnrolledBadge = resolveContextualClassBadge(lifecycle, { context: 'learner-enrolled' });
  const headerBadge = isPendingPayment
    ? <StatusBadge tone="warning" label={tr('Chờ thanh toán')} />
    : isLearnerEnrolledMode
    ? (learnerEnrolledBadge ? <ClassStatusBadge lifecycle={lifecycle} context="learner-enrolled" /> : null)
    : <ClassStatusBadge lifecycle={lifecycle} context="management" />;

  const discoveryPrimaryAction = () => {
    if (!statusInfo) return null;
    if (statusInfo.actionKind === 'view_course') {
      return (
        <Button type="button" variant="success" size="md" disabled={busy} onClick={() => onViewCourse?.(cohort.myEnrollmentCourseId)}>
          {tr('Mở lớp học')}
        </Button>
      );
    }
    if (statusInfo.actionKind === 'resume_payment') {
      const buttonClassName = 'border-rp-warning-line bg-rp-warning-bg text-rp-warning hover:border-rp-warning hover:bg-rp-warning-bg/80 hover:text-rp-warning';
      if (checkoutUrl) {
        return (
          <Button as="a" href={checkoutUrl} variant="secondary" size="md" className={buttonClassName}>
            {tr('Tiếp tục thanh toán')}
          </Button>
        );
      }
      return (
        <Button type="button" variant="secondary" size="md" className={buttonClassName} disabled={busy} onClick={() => onViewCourse?.(cohort.myEnrollmentCourseId, 'resume_payment')}>
          {tr('Tiếp tục thanh toán')}
        </Button>
      );
    }
    if (statusInfo.canEnroll) {
      return (
        <Button
          type="button"
          variant="primary"
          size="md"
          disabled={actionPending}
          loading={checkingEligibility}
          onClick={() => onEnroll?.(cohort)}
        >
          {cohort.hasApprovedEntitlement ? tr('Ghi danh bằng quyền học') : tr('Đăng ký & thanh toán')}
        </Button>
      );
    }
    if (statusInfo.actionKind === 'full') {
      return (
        <Button type="button" variant="secondary" size="md" icon={Lock} disabled>
          {tr(statusInfo.actionLabel)}
        </Button>
      );
    }
    if (statusInfo.actionKind === 'held') {
      return (
        <Button type="button" variant="secondary" size="md" icon={Clock} disabled>
          {tr(statusInfo.actionLabel)}
        </Button>
      );
    }
    return (
      <Button type="button" variant="secondary" size="md" disabled>
        {tr(statusInfo.actionLabel)}
      </Button>
    );
  };

  const renderFooter = () => {
    if (isDiscoveryMode) {
      return (
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            {cohort.hasApprovedEntitlement ? (
              <div className="space-y-0.5">
                <span className="inline-block text-sm font-bold text-rp-success">
                  {tr('Miễn học phí · Sử dụng quyền ghi danh đã cấp')}
                </span>
                <p className="m-0 text-xs text-rp-text-muted">
                  {trf('Học phí niêm yết: {0}', { 0: money(cohort.price) })}
                </p>
              </div>
            ) : (
              <div>
                <div className="flex flex-wrap items-baseline gap-1.5">
                  <span className="text-xs font-medium text-rp-text-muted">{tr('Học phí trọn khóa:')}</span>
                  <strong className="text-lg font-extrabold tabular-nums text-rp-brand-strong">
                    {money(cohort.price)}
                  </strong>
                  <span className="text-xs text-rp-text-muted">/ {tr('học viên')}</span>
                </div>
                {!isPendingPayment && Number(cohort.checkoutHoldMinutes) > 0 && (
                  <p className="m-0 text-[11.5px] text-rp-text-muted">
                    {trf('Giữ chỗ {0} phút trong lúc thanh toán.', { 0: Number(cohort.checkoutHoldMinutes) })}
                  </p>
                )}
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="secondary" size="md" disabled={actionPending} onClick={onClose}>
              {tr('Đóng')}
            </Button>
            {discoveryPrimaryAction()}
          </div>
        </div>
      );
    }

    if (isLearnerEnrolledMode) {
      return (
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
          <p className="m-0 text-xs text-rp-text-muted">
            {isPreEnrollmentClose
              ? tr('Đang chờ chốt lớp')
              : lifecycle.id === 'Cancelled'
                ? tr('Lớp học đã ngừng tổ chức.')
                : tr('Lớp học đã sẵn sàng để bạn theo dõi và học tập.')}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="secondary" size="md" onClick={onClose}>
              {tr('Đóng')}
            </Button>
            {isWorkspaceOpen && onOpenWorkspace && (
              <Button type="button" variant="primary" size="md" iconRight={ArrowRight} onClick={() => onOpenWorkspace(cohort)}>
                {lifecycle.id === 'Completed' ? tr('Xem lại lớp học') : tr('Mở không gian lớp')}
              </Button>
            )}
          </div>
        </div>
      );
    }

    // Mentor detail mode
    const canCancelRecruiting = lifecycle.id === 'Recruiting'
      && confirmedCount === 0
      && pendingHoldCount === 0
      && typeof onCancelRecruiting === 'function';

    return (
      <div className="flex w-full flex-wrap items-center justify-between gap-3">
        <p className="m-0 text-xs text-rp-text-muted">
          {isPreEnrollmentClose
            ? tr('Lớp học sẽ mở khi kết thúc tuyển sinh.')
            : tr('Lớp đã chốt danh sách và mở không gian giảng dạy.')}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {canCancelRecruiting && (
            <Button type="button" variant="danger" size="md" disabled={busy} onClick={() => onCancelRecruiting(cohort)}>
              {tr('Hủy mở tuyển sinh')}
            </Button>
          )}
          <Button type="button" variant="secondary" size="md" disabled={busy} onClick={onClose}>
            {tr('Đóng')}
          </Button>
          {isWorkspaceOpen && onOpenWorkspace && (
            <Button type="button" variant="primary" size="md" iconRight={ArrowRight} onClick={() => onOpenWorkspace(cohort)}>
              {tr('Mở không gian lớp')}
            </Button>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <Modal
        open={Boolean(cohort)}
        onClose={onClose}
        size="xl"
        title={cohort.name}
        titleBadge={headerBadge}
        description={<CohortHeaderFacts mentorName={cohort.mentorName} mentorAvatarUrl={cohort.mentorAvatarUrl} levelCode={levelCode} />}
        footer={renderFooter()}
      >
        <div className="flex flex-col gap-5">
          {isDiscoveryMode && (statusInfo?.actionKind === 'full' || statusInfo?.isAllHeld || statusInfo?.disabledReason) && (
            <Banner
              tone={
                statusInfo.actionKind === 'full' || statusInfo.isAllHeld || statusInfo.actionKind === 'conflict'
                  ? 'warning'
                  : 'neutral'
              }
            >
              {statusInfo.actionKind === 'full'
                ? tr('Lớp học này đã đủ sĩ số.')
                : statusInfo.isAllHeld
                  ? tr('Tất cả chỗ còn lại đang được giữ chờ thanh toán.')
                  : tr(statusInfo.disabledReason)}
            </Banner>
          )}

          {lifecycle.id === 'Cancelled' && (
            <Banner tone="danger">
              {cohort.cancellationReason
                ? `${tr('Lớp học đã bị hủy.')} ${tr('Lý do')}: ${cohort.cancellationReason}`
                : tr('Lớp học này đã bị hủy.')}
            </Banner>
          )}

          {/* A. Thông tin Giáo viên (hiển thị ở Learner Discovery & Learner đã ghi danh) */}
          {!isMentorMode && (
            <OverlayCard className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <UserAvatar
                  src={cohort.mentorAvatarUrl}
                  name={cohort.mentorName}
                  size={44}
                />
                <div className="min-w-0">
                  <p className="m-0 text-xs font-medium text-rp-text-muted">{tr('Giáo viên phụ trách')}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    {hideMentorProfileLink || !cohort.mentorId ? (
                      <span className="truncate text-[14.5px] font-bold text-rp-text">
                        {cohort.mentorName || tr('Giáo viên lớp nhóm')}
                      </span>
                    ) : (
                      <Link
                        to={`/mentors/${cohort.mentorId}/`}
                        state={resolvedMentorLinkState}
                        onClick={handleMentorNavClick}
                        className="rp-underline truncate text-[14.5px] font-bold text-rp-text hover:text-rp-brand-strong"
                      >
                        {cohort.mentorName || tr('Giáo viên lớp nhóm')}
                      </Link>
                    )}
                    {hasRealRating && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600 tabular-nums">
                        <Star aria-hidden="true" className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                        {Number(cohort.mentorRatingAverage).toFixed(1)}
                        <span className="font-normal text-rp-text-muted">
                          ({cohort.mentorReviewCount})
                        </span>
                      </span>
                    )}
                  </div>
                </div>
              </div>
              {cohort.mentorId && !hideMentorProfileLink && (
                <Button
                  as={Link}
                  to={`/mentors/${cohort.mentorId}/`}
                  state={resolvedMentorLinkState}
                  onClick={handleMentorNavClick}
                  variant="outline"
                  size="sm"
                  iconRight={ArrowRight}
                >
                  {tr('Xem hồ sơ Giáo viên')}
                </Button>
              )}
            </OverlayCard>
          )}

          {/* B. Tổng quan khóa học */}
          <OverlayCard className="flex flex-col gap-3.5">
            <OverlayCardHeader
              icon={BookOpen}
              title={isMentorMode ? 'Thông tin lớp học' : 'Tổng quan khóa học'}
            />
            <dl className="m-0 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <OverviewFact
                label={tr('Tổng số buổi')}
                value={totalSessions > 0 ? trf('{0} buổi', { 0: totalSessions }) : '—'}
              />
              <OverviewFact
                label={isMentorMode ? tr('Tần suất giảng dạy') : tr('Tần suất học')}
                value={frequencyLabelOf(cohort)}
              />
              <OverviewFact
                label={tr('Thời lượng mỗi buổi')}
                value={sessionMinutes > 0 ? trf('{0} phút', { 0: sessionMinutes }) : '—'}
              />
              <OverviewFact
                label={isMentorMode ? tr('Tổng giờ giảng dạy') : tr('Tổng số giờ học')}
                value={totalHours != null ? trf('{0} giờ', { 0: totalHours }) : '—'}
              />
              <OverviewFact
                label={tr('Thời lượng khóa học')}
                value={weeks ? trf('{0} tuần', { 0: weeks }) : '—'}
              />
              {(isDiscoveryMode || isPreEnrollmentClose || isMentorMode) && cohort.enrollmentClosesAtUtc && isPreEnrollmentClose && (
                <OverviewFact label={tr('Hạn tuyển sinh')} value={fmtDate(cohort.enrollmentClosesAtUtc)} />
              )}
              {isDiscoveryMode && !cohort.enrollmentClosesAtUtc && (
                <OverviewFact label={tr('Hạn tuyển sinh')} value="—" />
              )}
              <OverviewFact label={tr('Ngày bắt đầu')} value={fmtDateOnly(cohort.startsAt)} />
              <OverviewFact label={tr('Ngày kết thúc')} value={fmtDateOnly(cohort.endsAt)} />
              {isLearnerEnrolledMode && (
                <OverviewFact
                  label={tr('Sĩ số học viên')}
                  value={trf('{0} học viên', { 0: Math.max(1, confirmedCount) })}
                />
              )}
            </dl>
            {isWorkspaceOpen && progress.totalSessions > 0 && (
              <div className="space-y-2">
                <p className="m-0 flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="font-medium text-rp-text-muted">{tr('Tiến trình học')}</span>
                  <span className="font-semibold tabular-nums text-rp-text">
                    {trf('{0}/{1} buổi', { 0: progress.completedSessions, 1: progress.totalSessions })}
                  </span>
                </p>
                <ProgressBar value={progress.completedSessions} max={progress.totalSessions}
                  tone={lifecycle?.displayId === 'Completed' ? 'success' : 'brand'}
                  size="sm" label={tr('Tiến trình học')} />
              </div>
            )}
            {(isDiscoveryMode || isMentorMode) && (
              <CohortLevelAndOccupancyBar
                cohort={cohort}
                statusInfo={statusInfo}
                showPendingHold={isDiscoveryMode}
                showLevel={false}
              />
            )}
            {isPendingPayment && (
              <div className="space-y-2 border-t border-rp-line/65 pt-3">
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="text-rp-text-muted">{tr('Trạng thái giữ chỗ')}</span>
                  <span className="font-semibold text-rp-warning">{tr('Chờ hoàn tất thanh toán')}</span>
                </div>
                {paymentExpiresAt && (
                  <div className="rounded-xl border border-rp-warning-line bg-rp-warning-bg/70 px-3 py-2">
                    <HoldCountdown expiresAt={paymentExpiresAt} className="text-sm" />
                  </div>
                )}
              </div>
            )}
          </OverlayCard>

          {/* C. Lịch học / Lịch giảng dạy (hằng tuần + compact grid 6 buổi kèm Xem tất cả / Thu gọn trong 1 card trắng) */}
          <ProposalDetailedScheduleCard
            variant="cards"
            elevated
            scrollable={false}
            showWeeklyPatterns
            audience={isMentorMode ? 'mentor' : 'learner'}
            schedulePattern={cohort.schedulePattern}
            sessions={resolvedSessions}
            sessionDurationMinutes={sessionMinutes || 90}
            occurrences={scheduleOccurrences}
            durationWeeks={Math.max(1, Number(weeks || 1))}
            projected={isPreEnrollmentClose}
            showStatusBadges={!isPreEnrollmentClose}
            initialVisibleCount={6}
            columns="responsive-3"
            resetKey={`cohort-modal-${mode}-${cohort.id}`}
          />

          {/* D. Danh sách học viên đã ghi danh + Năng lực (dành cho Giáo viên) */}
          {isMentorMode && (
            <OverlayCard className="flex flex-col gap-3.5">
              <OverlayCardHeader
                icon={Users}
                title="Danh sách học viên đã ghi danh"
                badge={(
                  <span className="text-xs font-semibold tabular-nums text-rp-text-muted">
                    {confirmedCount}/{cohort.capacitySnapshot ?? cohort.capacity ?? '—'} {tr('học viên')}
                  </span>
                )}
              />

              {enrolledLearners.length === 0 ? (
                <p className="m-0 rp-overlay-inset px-3.5 py-3 text-[13px] text-rp-text-muted">
                  {tr('Chưa có học viên ghi danh chính thức.')}
                </p>
              ) : (
                <div className="space-y-2">
                  {enrolledLearners.map((c) => (
                    <div
                      key={c.id || c.learnerId}
                      className="rp-overlay-inset flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <UserAvatar
                          src={c.learnerAvatarUrl}
                          name={c.learnerName || tr('Học viên')}
                          size={32}
                        />
                        <div className="min-w-0">
                          <p className="m-0 truncate text-[13.5px] font-semibold text-rp-text">
                            {c.learnerName || tr('Học viên')}
                          </p>
                          <p className="m-0 text-xs tabular-nums text-rp-text-muted">
                            {tr('Ghi danh')}: {fmtDateOnly(c.enrolledAtUtc || c.paymentConfirmedAtUtc || c.startsAt)}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {onOpenLearnerProfile && c.learnerId && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            icon={UserRound}
                            onClick={() => onOpenLearnerProfile(c)}
                          >
                            {tr('Hồ sơ')}
                          </Button>
                        )}
                        {isWorkspaceOpen && onOpenCompetencyProfile && c.learnerId && (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            iconRight={ArrowRight}
                            onClick={() => {
                              onClose?.();
                              onOpenCompetencyProfile(c.learnerId);
                            }}
                          >
                            {tr('Xem năng lực')}
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </OverlayCard>
          )}

          {/* E. Nội dung & tài liệu (chỉ hiển thị khi có dữ liệu thực) */}
          {hasPublicContent && (
            <OverlayCard className="flex flex-col gap-3.5">
              <OverlayCardHeader
                icon={BookOpen}
                title={isMentorMode ? 'Mục tiêu và tài liệu giảng dạy' : 'Mục tiêu và tài liệu khóa học'}
              />
              {objective && (
                <div className="rp-overlay-inset px-3.5 py-3 text-[13px] leading-relaxed text-rp-text-2">
                  <p className="m-0 mb-1 text-xs font-semibold text-rp-text">{tr('Mục tiêu khóa học')}</p>
                  <p className="m-0 whitespace-pre-line">{objective}</p>
                </div>
              )}
              {attachments.length > 0 && (
                <div className="flex flex-col gap-2">
                  <p className="m-0 text-xs font-semibold text-rp-text">
                    {isMentorMode ? tr('Tài liệu giảng dạy đính kèm') : tr('Tài liệu giới thiệu khóa học')}
                  </p>
                  <div className="flex flex-col gap-1.5">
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
            </OverlayCard>
          )}
        </div>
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
    </>
  );
}
