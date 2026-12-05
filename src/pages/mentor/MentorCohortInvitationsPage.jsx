import { MentorShell } from '@/layouts';
import { PageContainer } from '@/components/ui';
import MentorCohortInvitationsWorkspace from '@/features/cohorts/components/MentorCohortInvitationsWorkspace.jsx';
import { useLocale } from '@/locales/locale.js';

export default function MentorCohortInvitationsPage() {
  const { tr } = useLocale();
  return (
    <MentorShell breadcrumb={tr('Lời mời dạy lớp')}>
      <PageContainer
        as="main"
        width="wide"
        paddedY={false}
        data-page="mentor-cohort-invitations"
        className="rp-container rp-workspace-viewport-locked flex min-h-[calc(100dvh-var(--spacing-rp-topbar))] min-w-0 flex-col gap-4 pt-[var(--rp-space-page-y)] pb-6 text-rp-text"
      >
        <h1 className="sr-only">{tr('Lời mời dạy lớp')}</h1>
        <MentorCohortInvitationsWorkspace />
      </PageContainer>
    </MentorShell>
  );
}
