import { useNavigate } from 'react-router-dom';
import { cx } from '@/components/ui';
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

  const tabs = [
    { value: 'practice', label: tr('Bài luyện tập') },
    { value: 'studio', label: tr(dest.studioLabel) },
  ];

  return (
    <div
      role="tablist"
      aria-label={tr(dest.label)}
      className="inline-flex h-9 max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-rp-line bg-rp-surface p-1"
    >
      {tabs.map((tab) => {
        const selected = tab.value === active;
        return (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            className={cx(
              'rp-focus inline-flex h-7 shrink-0 items-center justify-center rounded-lg px-3.5 text-sm font-semibold transition-colors duration-[var(--rp-dur-standard)]',
              selected
                ? 'bg-rp-tab-active-bg text-rp-brand-strong'
                : 'text-rp-text-muted hover:bg-rp-brand-tint/45 hover:text-rp-brand-strong',
            )}
            onClick={() => {
              if (tab.value === active) return;
              navigate(tab.value === 'studio' ? dest.studio : dest.practice);
            }}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
