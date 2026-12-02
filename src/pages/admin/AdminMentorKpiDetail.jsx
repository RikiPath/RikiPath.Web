import { useParams } from 'react-router-dom';
import { AdminShell } from '@/layouts';
import { BackButton, UserAvatar } from '@/components/ui';
import { AdminWorkspace } from '@/features/admin/components/AdminPrimitives.jsx';
import MentorKpiWorkspace from '@/features/mentor-kpi/components/MentorKpiWorkspace.jsx';
import { useLocale } from '@/locales/locale.js';

/** Admin › Chấm công & KPI › Giáo viên: the Mentor dashboard itself (same API/components), plus reconciliation. */
export default function AdminMentorKpiDetail() {
  const { tr } = useLocale();
  const { mentorId } = useParams();
  const id = Number(mentorId);
  return (
    <AdminShell breadcrumb={tr('Chấm công & KPI Giáo viên')}>
      <AdminWorkspace>
        <MentorKpiWorkspace
          mentorId={id}
          // Name/avatar come from the same dashboard payload (no extra request).
          header={(cached) => (
            <div className="flex min-w-0 items-center gap-3">
              <BackButton variant="link" to="/admin/mentor-quality/" fallbackTo="/admin/mentor-quality/" label="Quay lại danh sách Giáo viên" restoreListKey="/admin/mentor-quality" />
              {cached && (
                <span className="flex min-w-0 items-center gap-2.5">
                  <UserAvatar src={cached.mentorAvatarUrl} name={cached.mentorName} size={36} />
                  <span className="truncate text-[18px] font-bold text-rp-text">{cached.mentorName}</span>
                </span>
              )}
            </div>
          )}
        />
      </AdminWorkspace>
    </AdminShell>
  );
}
