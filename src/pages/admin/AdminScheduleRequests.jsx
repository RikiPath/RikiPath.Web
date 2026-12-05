import { useState } from 'react';
import { CalendarClock } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { AdminShell } from '@/layouts';
import AdminPageHeader from '@/features/admin/components/AdminPageHeader.jsx';
import { AdminWorkspace } from '@/features/admin/components/AdminPrimitives.jsx';
import { useAdminAction } from '@/features/admin/hooks/useAdminAction.js';
import AdminCohortScheduleRequestsPanel from '@/features/scheduling/components/AdminCohortScheduleRequestsPanel.jsx';
import { useLocale } from '@/locales/locale.js';

export default function AdminScheduleRequests() {
  const { tr } = useLocale();
  const [searchParams] = useSearchParams();
  const initialReqId = searchParams.get('cohortScheduleRequestId');
  const [refreshTick, setRefreshTick] = useState(0);

  const { busy, runAction } = useAdminAction({
    toastKey: 'admin-schedule-requests',
    onAfterSuccess: () => setRefreshTick((t) => t + 1),
  });

  return (
    <AdminShell breadcrumb={tr('Yêu cầu đổi/hủy lịch')}>
      <AdminWorkspace data-page="AdminScheduleRequests" viewportLocked>
        <AdminPageHeader
          icon={CalendarClock}
          title="Yêu cầu đổi/hủy lịch"
        />

        <AdminCohortScheduleRequestsPanel
          busy={busy}
          fillHeight
          refreshSignal={refreshTick}
          initialRequestId={initialReqId}
          onRun={runAction}
        />
      </AdminWorkspace>
    </AdminShell>
  );
}
