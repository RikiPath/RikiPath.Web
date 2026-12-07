import { Navigate } from 'react-router-dom';
import { MentorShell } from '@/layouts';
import { PageContainer } from '@/components/ui';
import { useAuth } from '@/app/auth/authContext.js';
import MentorKpiWorkspace from '@/features/mentor-kpi/components/MentorKpiWorkspace.jsx';
import { useLocale } from '@/locales/locale.js';

/**
 * Mentor "Chấm công & KPI" (route kept: /mentor-attendance-kpi). Personal data only; an Admin opening this route is
 * sent to the centre view where every Giáo viên is reachable.
 */
export default function MentorAttendanceKpi() {
  const { tr } = useLocale();
  const { primaryRole } = useAuth();
  if (String(primaryRole || '').toLowerCase() === 'admin') return <Navigate to="/admin/mentor-quality/" replace />;
  return (
    <MentorShell breadcrumb={tr('Chấm công & KPI')}>
      <PageContainer width="wide" density="comfortable" className="text-rp-text">
        <MentorKpiWorkspace
          homeworkLink="/mentor-homework/"
          // Like the Admin overview: breadcrumb + active sidebar item name the page, so the title is screen-reader only.
          header={<h1 className="sr-only">{tr('Chấm công & KPI')}</h1>}
        />
      </PageContainer>
    </MentorShell>
  );
}
