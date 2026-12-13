import { useNavigate } from 'react-router-dom';
import { Tabs } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';

const DESTINATIONS = {
  writing: {
    practice: '/lessons/?category=writing',
    studio: '/riki/essay/',
    label: 'Cách luyện viết',
    studioLabel: 'Viết bài',
  },
  speaking: {
    practice: '/lessons/?category=speaking',
    studio: '/speech/',
    label: 'Cách luyện nói',
    studioLabel: 'Ghi âm',
  },
};

/** Switch between lesson practice exercises and the writing/speaking studio. */
export default function SkillPracticeSwitch({ skill, active }) {
  const navigate = useNavigate();
  const { tr } = useLocale();
  const dest = DESTINATIONS[skill];
  if (!dest) return null;

  return (
    <Tabs
      variant="pill"
      size="md"
      label={tr(dest.label)}
      value={active}
      onChange={(next) => {
        if (next === active) return;
        navigate(next === 'studio' ? dest.studio : dest.practice);
      }}
      tabs={[
        { value: 'practice', label: tr('Bài luyện tập') },
        { value: 'studio', label: tr(dest.studioLabel) },
      ]}
    />
  );
}
