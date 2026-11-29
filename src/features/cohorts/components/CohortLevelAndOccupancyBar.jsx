import { Badge, cx } from '@/components/ui';
import OccupancyProgressBar from './OccupancyProgressBar.jsx';
import { formatCohortCertificateLevel } from '@/features/cohorts/utils/cohortCardModel';
import { formatJlptLevel } from '@/utils/jlptLevel.js';
import { useLocale } from '@/locales/locale.js';

/**
 * Shared row displaying certificate level (left) and confirmed enrollment progress (right)
 * for CohortDiscoveryCard and CohortDetailModal.
 */
export default function CohortLevelAndOccupancyBar({
  cohort,
  statusInfo,
  showPendingHold = false,
  levelFormat = 'code',
  showLevel = true,
}) {
  const { tr, trf } = useLocale();
  const levelLabel = levelFormat === 'full'
    ? formatCohortCertificateLevel(cohort)
    : formatJlptLevel(cohort?.level || cohort?.jlptLevelCode);
  const capacity = Number(statusInfo?.capacity ?? cohort?.capacitySnapshot ?? cohort?.capacity ?? 0);
  const hasCapacity = capacity > 0;
  const confirmedCount = Math.max(0, Number(statusInfo?.confirmedCount ?? cohort?.confirmedEnrolledCount ?? cohort?.enrolledCount ?? 0) || 0);
  const pendingHoldCount = Math.max(0, Number(statusInfo?.pendingHoldCount ?? cohort?.pendingHoldCount ?? 0) || 0);

  return (
    <div className="rp-overlay-inset flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3.5 py-2.5">
      {showLevel && levelLabel && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[12.5px] font-medium text-rp-text-muted">
            {tr('Cấp độ')}
          </span>
          <Badge tone="brand" size="sm" icon={false}>
            {levelLabel}
          </Badge>
        </div>
      )}

      <div
        className={cx(
          'flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5',
          showLevel && levelLabel && 'sm:ml-auto sm:border-l sm:border-rp-line/70 sm:pl-4',
        )}
      >
        <span className="text-[13px] font-semibold tabular-nums text-rp-text">
          {hasCapacity
            ? trf('Đã ghi danh: {0}/{1} học viên', {
              0: confirmedCount,
              1: capacity,
            })
            : confirmedCount > 0
              ? trf('Đã ghi danh: {0} học viên', { 0: confirmedCount })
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

        {showPendingHold && pendingHoldCount > 0 && (
          <span className="text-xs text-rp-text-muted">
            {trf('Đang giữ chỗ: {0}', { 0: pendingHoldCount })}
          </span>
        )}
      </div>
    </div>
  );
}
