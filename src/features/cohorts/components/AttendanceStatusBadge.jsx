import { StatusBadge } from '@/features/admin/components/AdminPrimitives.jsx';
import { useLocale } from '@/locales/locale.js';

/**
 * Canonical attendance result badge (see STATUS_COLOR_MATRIX.md → Attendance Status).
 * - Present → success (green) "Có mặt"
 * - Absent → danger (red) "Vắng mặt"
 * - Unmarked → neutral (grey) "Chưa điểm danh" (system state, never a mentor choice)
 * - AwaitingSupplement → neutral "Chờ Giáo viên bổ sung" (learner view of a completed, unmarked session)
 * - ExcusedAbsent / Late → warning "Vắng có phép" / "Đi muộn" (legacy data only; preserved, never offered for new records)
 * - Upcoming → plain dash (not a learner fault)
 */
const ATTENDANCE_BADGE_META = {
  Present: { tone: 'success', label: 'Có mặt' },
  Absent: { tone: 'danger', label: 'Vắng mặt' },
  ExcusedAbsent: { tone: 'warning', label: 'Vắng có phép' },
  Late: { tone: 'warning', label: 'Đi muộn' },
  Unmarked: { tone: 'neutral', label: 'Chưa điểm danh' },
  AwaitingSupplement: { tone: 'neutral', label: 'Chờ Giáo viên bổ sung' },
  Cancelled: { tone: 'neutral', label: 'Buổi học đã hủy' },
  Rescheduled: { tone: 'neutral', label: 'Đã đổi lịch' },
};

export default function AttendanceStatusBadge({ status, className }) {
  const { tr } = useLocale();
  const meta = ATTENDANCE_BADGE_META[status];
  if (!meta) {
    return <span className="text-[13px] text-rp-text-muted" aria-label={tr('Chưa diễn ra')}>—</span>;
  }
  return <StatusBadge tone={meta.tone} label={meta.label} className={className} />;
}
