import { CalendarPlus } from 'lucide-react';
import { AdminShell } from '@/layouts';
import AdminPageHeader from '@/features/admin/components/AdminPageHeader.jsx';
import { AdminWorkspace } from '@/features/admin/components/AdminPrimitives.jsx';
import AdminCohortInvitationControls from '@/features/cohorts/components/AdminCohortInvitationControls.jsx';
import { useLocale } from '@/locales/locale.js';

export default function AdminCohortCreatePage() {
  const { tr } = useLocale();
  return <AdminShell breadcrumb={tr('Tạo lịch & lớp học')}>
    <AdminWorkspace>
      <AdminPageHeader icon={CalendarPlus} title="Tạo lịch & lớp học" />
      <AdminCohortInvitationControls standalone />
    </AdminWorkspace>
  </AdminShell>;
}
