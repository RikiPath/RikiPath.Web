import { useRef } from 'react';
import { BookOpen, CalendarDays, Clock, Repeat } from 'lucide-react';
import { Banner, Button, Modal, OverlayCard, UserAvatar } from '@/components/ui';
import WeeklyScheduleDisplay from '@/features/scheduling/components/WeeklyScheduleDisplay.jsx';
import { fmtDateOnly, frequencyLabelOf, money } from '@/features/cohorts/utils/cohortCardModel';
import { formatJlptLevel } from '@/utils/jlptLevel.js';
import { useLocale } from '@/locales/locale.js';

/**
 * Shared Enrollment Confirmation Modal across Learner Discovery and Mentor Public Profile.
 * Structured as White Header -> Soft Neutral Gray Body -> White Content Cards -> Sticky White Footer.
 */
export default function CohortConfirmEnrollModal({
  cohort,
  busy = false,
  onClose,
  onConfirm,
}) {
  const { tr, trf } = useLocale();
  const bodyFocusRef = useRef(null);

  const confirmTotalSessions = cohort ? (cohort.totalSessions ?? cohort.sessions?.length ?? 0) : 0;
  const parsedHoldMinutes = Number(cohort?.checkoutHoldMinutes);
  const holdMinutes = Number.isFinite(parsedHoldMinutes) && parsedHoldMinutes > 0 ? parsedHoldMinutes : 10;
  const levelLabel = cohort?.level ? formatJlptLevel(cohort.level) : '';

  const overviewStats = cohort
    ? [
        {
          key: 'startsAt',
          icon: CalendarDays,
          label: tr('Ngày bắt đầu'),
          value: fmtDateOnly(cohort.startsAt),
        },
        {
          key: 'frequency',
          icon: Repeat,
          label: tr('Tần suất'),
          value: frequencyLabelOf(cohort),
        },
        {
          key: 'sessions',
          icon: BookOpen,
          label: tr('Tổng số buổi'),
          value: trf('{0} buổi', { 0: confirmTotalSessions }),
        },
        {
          key: 'duration',
          icon: Clock,
          label: tr('Thời lượng mỗi buổi'),
          value: cohort.sessionMinutes ? trf('{0} phút', { 0: cohort.sessionMinutes }) : '—',
        },
      ]
    : [];

  return (
    <Modal
      open={Boolean(cohort)}
      onClose={() => { if (!busy) onClose?.(); }}
      initialFocusRef={bodyFocusRef}
      title={tr('Xác nhận đăng ký')}
      description={tr('Kiểm tra thông tin lớp và lịch học trước khi thanh toán.')}
      size="lg"
      className="sm:max-w-[700px]"
      footer={cohort ? (
        cohort.hasApprovedEntitlement ? (
          <div className="flex w-full flex-wrap items-center justify-end gap-2.5">
            <Button type="button" variant="neutral" size="md" disabled={busy} onClick={onClose}>
              {tr('Hủy')}
            </Button>
            <Button type="button" variant="primary" size="md" disabled={busy} loading={busy} onClick={onConfirm}>
              {tr('Xác nhận ghi danh')}
            </Button>
          </div>
        ) : (
          <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-[13.5px] font-medium text-rp-text-muted">
                {tr('Học phí trọn khóa')}
              </span>
              <span aria-hidden="true" className="h-5 w-px shrink-0 bg-rp-line/85" />
              <strong className="text-[22px] font-extrabold leading-none tracking-[-0.02em] tabular-nums text-rp-brand-strong">
                {money(cohort.price)}
              </strong>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2.5">
              <Button type="button" variant="neutral" size="md" disabled={busy} onClick={onClose}>
                {tr('Hủy')}
              </Button>
              <Button type="button" variant="primary" size="md" disabled={busy} loading={busy} onClick={onConfirm}>
                {tr('Thanh toán ngay')}
              </Button>
            </div>
          </div>
        )
      ) : undefined}
    >
      {cohort && (
        <div ref={bodyFocusRef} tabIndex={-1} className="space-y-4 outline-none">
          {/* Card 1: Thông tin lớp học + Giáo viên + 4 chỉ số tổng quan */}
          <OverlayCard>
            <div className="flex flex-col gap-3.5 border-b border-rp-line/75 pb-4 sm:flex-row sm:items-center sm:justify-between sm:gap-5">
              <div className="min-w-0 flex-1">
                <h3 className="m-0 break-words text-[16px] font-bold leading-snug text-[color:var(--rp-heading,var(--color-rp-text))] sm:text-[17px]">
                  {cohort.name}
                </h3>
                {levelLabel && (
                  <p className="m-0 mt-1 text-[13px] font-medium leading-5 text-rp-text-muted">
                    {trf('Cấp độ: {0}', { 0: levelLabel })}
                  </p>
                )}
              </div>

              <span aria-hidden="true" className="hidden h-9 w-px shrink-0 bg-rp-line/80 sm:block" />

              <div className="flex shrink-0 items-center gap-2.5">
                <UserAvatar
                  src={cohort.mentorAvatarUrl}
                  name={cohort.mentorName}
                  size={36}
                  className="shrink-0"
                />
                <span className="text-[13px] leading-5 text-rp-text-2">
                  {tr('Giáo viên')}:{' '}
                  <strong className="font-semibold text-[color:var(--rp-heading,var(--color-rp-text))]">
                    {cohort.mentorName}
                  </strong>
                </span>
              </div>
            </div>

            <dl className="m-0 grid grid-cols-1 gap-y-3.5 pt-4 sm:grid-cols-2 sm:gap-x-4 md:grid-cols-4 md:gap-x-0 md:gap-y-0 md:divide-x md:divide-rp-line/75">
              {overviewStats.map((stat) => {
                const StatIcon = stat.icon;
                return (
                  <div key={stat.key} className="min-w-0 md:px-3.5 md:first:pl-0 md:last:pr-0">
                    <dt className="m-0 flex items-center gap-1.5 text-[12.5px] font-medium leading-4 text-rp-text-muted">
                      <StatIcon className="h-3.5 w-3.5 shrink-0 text-rp-brand" aria-hidden="true" />
                      <span className="leading-4">{stat.label}</span>
                    </dt>
                    <dd className="m-0 mt-1.5 text-[15px] font-bold leading-5 tabular-nums text-[color:var(--rp-heading,var(--color-rp-text))]">
                      {stat.value}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </OverlayCard>

          {/* Card 2: Lịch học hằng tuần */}
          <OverlayCard>
            <WeeklyScheduleDisplay
              title="Lịch học hằng tuần"
              showSlotCount={false}
              embedded
              schedulePattern={cohort.schedulePattern}
              sessions={cohort.sessions}
              sessionDurationMinutes={cohort.sessionMinutes || 90}
              variant="detailed"
            />
          </OverlayCard>

          {/* Card / Banner 3: Quyền học đã cấp hoặc thông báo giữ chỗ thanh toán */}
          {cohort.hasApprovedEntitlement ? (
            <Banner tone="success">
              {tr('Ghi danh bằng quyền học đã được Quản trị viên cấp · Không phát sinh thanh toán.')}
            </Banner>
          ) : (
            <div className="flex items-center gap-2.5 rounded-xl border border-rp-warning-line bg-rp-warning-bg px-4 py-2.5 text-[13px] font-medium leading-5 text-rp-text-2 dark:border-[var(--rp-notif-warning-icon-border)] dark:bg-[var(--rp-notif-warning-bg)]">
              <Clock className="h-4 w-4 shrink-0 text-[var(--rp-notif-warning-dot)]" aria-hidden="true" />
              <p className="m-0">
                {trf('Bạn được giữ chỗ trong {0} phút. Ghi danh thành công sau khi thanh toán.', {
                  0: holdMinutes,
                })}
              </p>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
