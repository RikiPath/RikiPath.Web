import { MentorShell } from '@/layouts';
import { PageContainer } from '@/components/ui';
import MentorCohortInvitationPanel from '@/features/cohorts/components/MentorCohortInvitationPanel.jsx';
import { useLocale } from '@/locales/locale.js';

export default function MentorCohortInvitationsPage() {
  const { tr } = useLocale();
  return <MentorShell breadcrumb={tr('Lời mời dạy lớp')}>
    <PageContainer width="default" className="space-y-4 text-rp-text">
      <h1 className="text-xl font-semibold">{tr('Lời mời dạy lớp')}</h1>
      <MentorCohortInvitationPanel showEmpty />
    </PageContainer>
  </MentorShell>;
}
