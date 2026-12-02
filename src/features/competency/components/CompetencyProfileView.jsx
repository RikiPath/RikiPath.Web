import { useMemo } from 'react';
import { Tabs } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import { resolveCompetencyTab } from '../competencyModel.js';
import BaselinePanel from './BaselinePanel.jsx';
import InClassPanel from './InClassPanel.jsx';
import ProgressPanel from './ProgressPanel.jsx';

const TAB_LABELS = Object.freeze({
  baseline: 'Năng lực đầu vào',
  'in-class': 'Trong khóa học',
  progress: 'Mức tiến bộ',
});

/**
 * One competency profile for one learner in one class, rendered for the Mentor or the Learner from the same
 * Backend payload. `role` only changes wording and actions (Learner gets the final-assessment CTA and
 * homework links; Mentor gets post-course support data).
 */
export default function CompetencyProfileView({
  profile,
  role = 'mentor',
  tab,
  onTabChange,
  finalAction,
  resultAction,
  quizLink,
  tabsClassName,
}) {
  const { tr } = useLocale();
  const activeTab = resolveCompetencyTab(tab);
  const tabs = useMemo(
    () => Object.entries(TAB_LABELS).map(([value, label]) => ({
      value,
      id: `competency-${value}`,
      label: tr(label),
      panelId: `competency-panel-${value}`,
    })),
    [tr],
  );

  return (
    <div className="space-y-4">
      <div className={tabsClassName}>
        <Tabs
          variant="pill"
          tone="segmented"
          size="md"
          value={activeTab}
          onChange={(next) => onTabChange?.(resolveCompetencyTab(next))}
          tabs={tabs}
          label={tr('Hồ sơ năng lực')}
        />
      </div>

      <section
        key={activeTab}
        id={`competency-panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`competency-${activeTab}`}
        className="rp-anim-fade motion-reduce:animate-none"
      >
        {activeTab === 'baseline' && <BaselinePanel profile={profile} role={role} />}
        {activeTab === 'in-class' && <InClassPanel profile={profile} role={role} quizLink={quizLink} />}
        {activeTab === 'progress' && (
          <ProgressPanel profile={profile} role={role} finalAction={finalAction} resultAction={resultAction} />
        )}
      </section>
    </div>
  );
}
