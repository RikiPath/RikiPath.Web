import { UserAvatar } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';

/** Plain classification facts shared by class detail drawers and modals. */
export default function CohortHeaderFacts({ mentorName, mentorAvatarUrl, levelCode }) {
  const { tr } = useLocale();
  return (
    <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="inline-flex items-center gap-1.5">
        {mentorName && <UserAvatar src={mentorAvatarUrl || undefined} name={mentorName} size={20} />}
        <span>
          <span className="text-rp-text-muted">{tr('Giáo viên')}: </span>
          <span className="font-medium text-rp-text-2">{mentorName || '—'}</span>
        </span>
      </span>
      {levelCode && (
        <span className="border-l border-rp-line pl-3">
          <span className="text-rp-text-muted">{tr('Cấp độ')}: </span>
          <span className="font-medium text-rp-text-2">{levelCode}</span>
        </span>
      )}
    </span>
  );
}
