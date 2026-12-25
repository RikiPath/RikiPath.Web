import { Link } from 'react-router-dom';
import { BookOpen, CalendarCheck, CalendarDays, Clock, Eye, Lock, Star } from 'lucide-react';
import { Badge, Button, Card, UserAvatar, cx } from '@/components/ui';
import { StatusBadge } from '@/features/admin/components/AdminPrimitives.jsx';
import OccupancyProgressBar from './OccupancyProgressBar.jsx';
import HoldCountdown from '@/features/checkout/components/HoldCountdown.jsx';
import {
  cohortWeeksOf,
  fmtDate,
  fmtDateOnly,
  money,
  enrollmentStatusOf,
} from '@/features/cohorts/utils/cohortCardModel';
import { formatJlptLevel } from '@/utils/jlptLevel.js';
import { formatCohortSkillFocus, cohortSkillFocusTone } from '@/features/cohorts/utils/cohortSkillFocus.js';
import { useLocale } from '@/locales/locale.js';

export default function CohortDiscoveryCard({
  cohort,
  paymentCourse = null,
  statusInfo,
  busy = false,
  checking = false,
  highlighted = false,
  showMentorRow = true,
  mentorLinkState,
  onBeforeMentorNavigate,
  onOpenDetail,
  onEnroll,
  onViewCourse,
}) {
  const { tr, trf } = useLocale();
  const levelCode = formatJlptLevel(cohort?.level || cohort?.jlptLevelCode);
  const sessionsPerWeek = Number(
    cohort?.sessionsPerWeek
    || (Array.isArray(cohort?.schedulePattern) ? cohort.schedulePattern.length : 0)
    || 0,
  );
  const weeks = cohortWeeksOf(cohort);
  const totalSessions = Number(cohort.totalSessions ?? cohort.sessions?.length ?? 0);
  const sessionMinutes = Number(cohort.sessionMinutes || 0);
  const hasRealRating = Number(cohort.mentorReviewCount || 0) > 0 && cohort.mentorRatingAverage != null;
  const hasEnrollmentDeadline = Boolean(cohort.enrollmentClosesAtUtc);
  const hasCapacity = Boolean(statusInfo && statusInfo.capacity > 0);
  const confirmedCount = Number(statusInfo?.confirmedCount ?? 0);
  const capacity = Number(statusInfo?.capacity ?? 0);
  const classStatus = enrollmentStatusOf(cohort);
  const isPendingPayment = statusInfo?.actionKind === 'resume_payment';
  const displayStatus = isPendingPayment
    ? { label: 'Chờ thanh toán', tone: 'warning' }
    : classStatus;
  const paymentExpiresAt = cohort?.myEnrollmentPaymentExpiresAtUtc || paymentCourse?.paymentExpiresAt;
  const checkoutUrl = typeof paymentCourse?.checkoutUrl === 'string'
    && paymentCourse.checkoutUrl.startsWith('https://')
    ? paymentCourse.checkoutUrl
    : '';

  return (
    <Card
      id={`cohort-discovery-card-${cohort.id}`}
      data-testid={`cohort-card-${cohort.id}`}
      padded={false}
      className={cx(
        '@container flex flex-col p-4 sm:p-5 transition-colors hover:border-rp-brand-border/75',
        highlighted && 'ring-2 ring-rp-brand ring-offset-2',
      )}
    >
      {/* 1 & 2. Tên lớp + badge trạng thái; Avatar + tên Giáo viên */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          <button
            type="button"
            onClick={() => onOpenDetail?.(cohort)}
            className="rp-focus block max-w-full truncate rounded text-left text-[16.5px] font-bold leading-snug text-rp-text transition-colors hover:text-rp-brand-strong"
            title={cohort.name}
          >
            {cohort.name}
          </button>
          {showMentorRow && (
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <Link
                to={`/mentors/${cohort.mentorId}/`}
                state={mentorLinkState}
                onClick={() => onBeforeMentorNavigate?.(cohort)}
                className="group inline-flex min-w-0 items-center gap-1.5 text-[13px] font-semibold text-rp-text-2 transition-colors hover:text-rp-brand-strong"
              >
                <UserAvatar
                  src={cohort.mentorAvatarUrl}
                  name={cohort.mentorName}
                  size={22}
                />
                <span className="rp-underline truncate group-hover:[background-size:100%_1.5px]">
                  {cohort.mentorName || tr('Giáo viên')}
                </span>
              </Link>
              {hasRealRating && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold tabular-nums text-amber-600">
                  <Star aria-hidden="true" className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                  {Number(cohort.mentorRatingAverage).toFixed(1)}
                  <span className="font-normal text-rp-text-muted">({cohort.mentorReviewCount})</span>
                </span>
              )}
            </div>
          )}
        </div>

        {statusInfo?.actionKind === 'enroll' ? (
          <StatusBadge
            tone={statusInfo.tone}
            label={tr(statusInfo.label)}
            className="shrink-0"
          />
        ) : displayStatus && (
          <StatusBadge
            tone={displayStatus.tone}
            label={tr(displayStatus.label)}
            className="shrink-0"
          />
        )}
      </div>

      {/* 3. Số buổi/tuần, số tuần, tổng số buổi và thời lượng mỗi buổi */}
      <div className="mt-3 flex flex-wrap items-center gap-x-3.5 gap-y-1.5 border-t border-rp-line/65 pt-2.5 text-[12.5px] font-medium tabular-nums text-rp-text-2">
        {sessionsPerWeek > 0 && (
          <span className="inline-flex items-center gap-1 whitespace-nowrap">
            <CalendarCheck aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-rp-brand" />
            {trf('{0} buổi/tuần', { 0: sessionsPerWeek })}
          </span>
        )}
        {weeks ? (
          <span className="inline-flex items-center gap-1 whitespace-nowrap">
            <CalendarDays aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-rp-brand" />
            {trf('{0} tuần', { 0: weeks })}
          </span>
        ) : null}
        <span className="inline-flex items-center gap-1 whitespace-nowrap">
          <BookOpen aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-rp-brand" />
          {totalSessions > 0 ? trf('{0} buổi', { 0: totalSessions }) : '—'}
        </span>
        {sessionMinutes > 0 && (
          <span className="inline-flex items-center gap-1 whitespace-nowrap">
            <Clock aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-rp-brand" />
            {trf('{0} phút/buổi', { 0: sessionMinutes })}
          </span>
        )}
      </div>

      {/* 4. Hạn tuyển sinh, Ngày bắt đầu, Ngày kết thúc (3 cột) */}
      {isPendingPayment ? (
        <div className="mt-2.5 space-y-2 border-t border-rp-line/65 pt-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-rp-text-muted">{tr('Trạng thái giữ chỗ')}</span>
            <span className="font-semibold text-rp-warning">{tr('Chờ hoàn tất thanh toán')}</span>
          </div>
          {paymentExpiresAt && (
            <div className="rounded-xl border border-rp-warning-line bg-rp-warning-bg/70 px-3 py-2">
              <HoldCountdown expiresAt={paymentExpiresAt} className="text-xs" />
            </div>
          )}
        </div>
      ) : (
        <>
      <div className="mt-2.5 grid grid-cols-1 divide-y divide-rp-line/60 border-t border-rp-line/65 pt-2.5 @[400px]:grid-cols-3 @[400px]:divide-x @[400px]:divide-y-0">
        <div className="flex items-center justify-between gap-2 pb-1.5 @[400px]:flex-col @[400px]:items-start @[400px]:justify-center @[400px]:gap-0.5 @[400px]:pb-0 @[400px]:pr-3">
          <span className="flex items-center gap-1 text-[11.5px] font-medium text-rp-text-muted">
            <Clock aria-hidden="true" className="h-3 w-3 shrink-0 text-rp-brand" />
            <span>{tr('Hạn tuyển sinh')}</span>
          </span>
          <strong className="text-[12.5px] font-semibold tabular-nums text-rp-text">
            {hasEnrollmentDeadline ? fmtDate(cohort.enrollmentClosesAtUtc) : '—'}
          </strong>
        </div>

        <div className="flex items-center justify-between gap-2 py-1.5 @[400px]:flex-col @[400px]:items-start @[400px]:justify-center @[400px]:gap-0.5 @[400px]:px-3 @[400px]:py-0">
          <span className="flex items-center gap-1 text-[11.5px] font-medium text-rp-text-muted">
            <CalendarDays aria-hidden="true" className="h-3 w-3 shrink-0 text-rp-brand" />
            <span>{tr('Ngày bắt đầu')}</span>
          </span>
          <strong className="text-[12.5px] font-semibold tabular-nums text-rp-text">
            {fmtDateOnly(cohort.startsAt)}
          </strong>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1.5 @[400px]:flex-col @[400px]:items-start @[400px]:justify-center @[400px]:gap-0.5 @[400px]:pl-3 @[400px]:pt-0">
          <span className="flex items-center gap-1 text-[11.5px] font-medium text-rp-text-muted">
            <CalendarDays aria-hidden="true" className="h-3 w-3 shrink-0 text-rp-brand" />
            <span>{tr('Ngày kết thúc')}</span>
          </span>
          <strong className="text-[12.5px] font-semibold tabular-nums text-rp-text">
            {fmtDateOnly(cohort.endsAt)}
          </strong>
        </div>
      </div>

      {/* 5. Cấp độ, sĩ số và thanh tiến trình */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-rp-line/65 pt-2.5">
        {levelCode && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[12.5px] font-medium text-rp-text-muted">
              {tr('Cấp độ')}
            </span>
            <Badge tone="brand" size="sm" icon={false}>
              {levelCode}
            </Badge>
            <Badge tone={cohortSkillFocusTone(cohort.skillFocus)} size="sm" icon={false}>
              {formatCohortSkillFocus(cohort.skillFocus, tr)}
            </Badge>
          </div>
        )}

        <div
          className={cx(
            'flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5',
            levelCode && 'sm:ml-auto sm:border-l sm:border-rp-line/70 sm:pl-4',
          )}
        >
          <span className="text-[12.5px] font-semibold tabular-nums text-rp-text">
            {hasCapacity
              ? trf('Đã ghi danh: {0}/{1} học viên', {
                0: confirmedCount,
                1: capacity,
              })
              : tr('Đã ghi danh: —')}
          </span>

          {hasCapacity && (
            <div className="w-[96px] shrink-0 sm:w-[108px]">
              <OccupancyProgressBar
                enrolledCount={confirmedCount}
                capacity={capacity}
                size="sm"
                label={trf('Sĩ số đã ghi danh {0}/{1} học viên', {
                  0: confirmedCount,
                  1: capacity,
                })}
              />
            </div>
          )}
        </div>
      </div>
        </>
      )}

      {/* 6. Học phí trọn khóa bên trái, Xem chi tiết và Đăng ký lớp bên phải */}
      <div className="mt-3">
        <div className="flex flex-wrap items-end justify-between gap-3 border-t border-rp-line/70 pt-3">
          <div className="min-w-0">
            <p className="m-0 text-[11.5px] font-medium text-rp-text-muted">{tr('Học phí trọn khóa')}</p>
            <div className="flex items-baseline gap-1">
              <strong className="text-[19px] font-extrabold leading-tight tabular-nums text-rp-brand-strong">
                {money(cohort.price)}
              </strong>
            </div>
            {cohort.hasApprovedEntitlement && (
              <p className="m-0 mt-0.5 text-[11px] font-semibold text-rp-success">
                {tr('Miễn phí bằng quyền ghi danh')}
              </p>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              icon={Eye}
              onClick={() => onOpenDetail?.(cohort)}
            >
              {tr('Xem chi tiết')}
            </Button>

            {statusInfo.actionKind === 'view_course' ? (
              <Button
                type="button"
                variant="success"
                size="sm"
                disabled={busy}
                onClick={() => onViewCourse?.(cohort.myEnrollmentCourseId, 'view_course')}
              >
                {tr('Mở lớp học')}
              </Button>
            ) : statusInfo.actionKind === 'resume_payment' ? (
              checkoutUrl ? (
                <Button
                  as="a"
                  href={checkoutUrl}
                  variant="secondary"
                  size="sm"
                  className="border-rp-warning-line bg-rp-warning-bg text-rp-warning hover:border-rp-warning hover:bg-rp-warning-bg/80 hover:text-rp-warning"
                >
                  {tr('Tiếp tục thanh toán')}
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={busy}
                  className="border-rp-warning-line bg-rp-warning-bg text-rp-warning hover:border-rp-warning hover:bg-rp-warning-bg/80 hover:text-rp-warning"
                  onClick={() => onViewCourse?.(cohort.myEnrollmentCourseId, 'resume_payment')}
                >
                  {tr('Tiếp tục thanh toán')}
                </Button>
              )
            ) : statusInfo.actionKind === 'full' ? (
              <Button type="button" variant="secondary" size="sm" icon={Lock} disabled>
                {tr('Đã đủ sĩ số')}
              </Button>
            ) : statusInfo.actionKind === 'held' ? (
              <Button type="button" variant="secondary" size="sm" icon={Clock} disabled>
                {tr('Đang giữ chỗ')}
              </Button>
            ) : (
              <Button
                type="button"
                variant={statusInfo.canEnroll ? 'primary' : 'secondary'}
                size="sm"
                loading={checking}
                disabled={busy || checking || !statusInfo.canEnroll}
                onClick={() => onEnroll?.(cohort)}
              >
                {tr(statusInfo.actionLabel)}
              </Button>
            )}
          </div>
        </div>

        {(statusInfo.isAllHeld || statusInfo.actionKind === 'conflict') && statusInfo.disabledReason && (
          <p className="m-0 mt-2 text-[11.5px] font-medium text-rp-warning">
            {tr(statusInfo.disabledReason)}
          </p>
        )}
      </div>
    </Card>
  );
}
