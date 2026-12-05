import { Check } from 'lucide-react';
import { Badge, UserAvatar, cx } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';

export default function MentorCandidateGrid({
  mentors = [],
  selectedMentorId = '',
  onSelect,
  disabled = false,
}) {
  const { tr, trf } = useLocale();
  if (!Array.isArray(mentors) || mentors.length === 0) return null;

  return (
    <div
      role="radiogroup"
      aria-label={tr('Chọn Giáo viên phù hợp')}
      className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
    >
      {mentors.map((mentor) => {
        const selected = mentor.selectable && String(mentor.mentorId) === String(selectedMentorId);
        const levelSummary = mentor.teachingLevels?.length
          ? mentor.teachingLevels.join(', ')
          : (mentor.jlptLevel || tr('Chưa cập nhật'));

        return (
          <button
            key={mentor.mentorId}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={!mentor.selectable || disabled}
            onClick={() => onSelect?.(String(mentor.mentorId))}
            className={cx(
              'rp-focus flex w-full items-start gap-3 rounded-rp-card border p-3 text-left transition-all duration-150',
              selected
                ? 'border-rp-brand bg-rp-brand-tint/60 shadow-rp-xs ring-1 ring-rp-brand/25'
                : mentor.selectable
                  ? 'border-rp-line bg-rp-surface hover:border-rp-brand-border hover:bg-rp-brand-tint/25'
                  : 'cursor-not-allowed border-rp-line bg-rp-bg-2/75 opacity-65',
            )}
          >
            <UserAvatar src={mentor.avatarUrl || undefined} name={mentor.name} size={36} />
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <p className="truncate text-sm font-bold text-rp-text" title={mentor.name}>
                  {mentor.name}
                </p>
                {selected && (
                  <span
                    aria-hidden="true"
                    className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-rp-brand-pressed text-white"
                  >
                    <Check className="h-3 w-3 stroke-[3]" />
                  </span>
                )}
              </div>
              <p className="mt-0.5 truncate text-xs text-rp-text-muted">
                {tr('Cấp độ giảng dạy')}: <span className="font-semibold text-rp-text-2">{levelSummary}</span>
              </p>
              {mentor.selectable && mentor.activeCohortCount != null && (
                <p className="mt-0.5 truncate text-xs text-rp-text-muted">
                  {mentor.activeCohortCount > 0
                    ? trf('Đang phụ trách: {0} lớp', { 0: mentor.activeCohortCount })
                    : tr('Chưa phụ trách lớp nào')}
                </p>
              )}
              <div className="mt-1.5">
                <Badge tone={mentor.tone} size="sm">
                  {tr(mentor.statusLabel)}
                </Badge>
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
}
