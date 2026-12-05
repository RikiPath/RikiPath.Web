import { useState } from 'react';
import { CalendarPlus, Mail } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import CohortCreateWizardModal from './CohortCreateWizardModal.jsx';

/**
 * Compact toolbar controls inside Lớp học & ghi danh (`/admin/study-courses`).
 * Reuses `CohortCreateWizardModal` and routes invitation management to `/admin/cohorts/create/`.
 */
export default function AdminCohortInvitationControls({ onRefresh, busy: parentBusy = false }) {
  const { tr } = useLocale();
  const navigate = useNavigate();
  const [createOpen, setCreateOpen] = useState(false);

  return (
    <>
      <Button
        size="sm"
        icon={CalendarPlus}
        disabled={parentBusy}
        onClick={() => setCreateOpen(true)}
      >
        {tr('Tạo lớp nhóm')}
      </Button>
      <Button
        size="sm"
        variant="outline"
        icon={Mail}
        disabled={parentBusy}
        onClick={() => navigate('/admin/cohorts/create/')}
      >
        {tr('Phân công lớp học')}
      </Button>

      <CohortCreateWizardModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={onRefresh}
      />
    </>
  );
}
