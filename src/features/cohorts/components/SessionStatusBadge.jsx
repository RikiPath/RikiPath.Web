import { StatusBadge } from '@/features/admin/components/AdminPrimitives.jsx';
import { SESSION_LIFECYCLE_META } from '@/features/scheduling/utils/teachingLifecycleModel.js';

/**
 * Shared badge for individual teaching/learning sessions.
 * Uses the unified session status palette:
 * - Chưa đến lịch (`neutral` / grey)
 * - Sắp diễn ra (`brand` / Sakura Pink)
 * - Đang diễn ra (`warning` / yellow)
 * - Đã hoàn thành (`success` / green)
 * - Đã hủy (`danger` / red)
 * - Đã đổi lịch (`info` / blue)
 * Omits tentative (`Lịch dự kiến` pre-enrollment-close) items or when no operational label applies.
 */
export default function SessionStatusBadge({
  statusMeta,
  tone,
  label,
  className,
  withDot = true,
  hideTentative = true,
}) {
  if (statusMeta) {
    if (hideTentative && statusMeta.isTentative) return null;
    const text = statusMeta.cardLabel ?? statusMeta.label;
    if (!text) return null;
    return (
      <StatusBadge
        tone={SESSION_LIFECYCLE_META[statusMeta.id]?.tone || statusMeta.tone || 'neutral'}
        label={text}
        className={className}
        withDot={withDot}
      />
    );
  }
  if (!label) return null;
  return (
    <StatusBadge
      tone={tone || 'neutral'}
      label={label}
      className={className}
      withDot={withDot}
    />
  );
}
