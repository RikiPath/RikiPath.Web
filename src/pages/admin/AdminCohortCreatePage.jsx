import { CalendarPlus } from 'lucide-react';
import { AdminShell } from '@/layouts';
import AdminPageHeader from '@/features/admin/components/AdminPageHeader.jsx';
import { AdminWorkspace } from '@/features/admin/components/AdminPrimitives.jsx';
import AdminCohortAssignmentWorkspace from '@/features/cohorts/components/AdminCohortAssignmentWorkspace.jsx';
import { useLocale } from '@/locales/locale.js';

export default function AdminCohortCreatePage() {
  const { tr } = useLocale();
  return (
    <AdminShell breadcrumb={tr('Phân công lớp học')}>
      <AdminWorkspace viewportLocked>
        <AdminPageHeader icon={CalendarPlus} title="Phân công lớp học" />
        <AdminCohortAssignmentWorkspace />
      </AdminWorkspace>
    </AdminShell>
  );
}
