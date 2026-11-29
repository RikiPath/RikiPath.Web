import { ProgressBar, cx } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';

/**
 * Compact "Số buổi tham gia" cell: `{attended}/{total} buổi` left, `{percent}%` right, shared ProgressBar below.
 * Sakura (brand) fill, green (success) at 100%. Participation ≠ JLPT competency or homework completion.
 */
export default function ParticipationProgressCell({ attended = 0, total = 0, percent = 0, className }) {
  const { trf } = useLocale();
  const complete = total > 0 && attended >= total;
  return (
    // Bounded & centered like EnrollmentCapacityCell so it never stretches across a wide adaptive column.
    <div className={cx('mx-auto w-full min-w-[132px] max-w-[200px] space-y-1.5', className)}>
      <div className="flex items-baseline justify-between gap-2 text-[12.5px] tabular-nums">
        <span className="whitespace-nowrap font-medium text-rp-text-2">
          {trf('{0}/{1} buổi', { 0: attended, 1: total })}
        </span>
        <span className={cx('whitespace-nowrap font-semibold', complete ? 'text-rp-success' : 'text-rp-text-muted')}>
          {percent}%
        </span>
      </div>
      <ProgressBar
        value={percent}
        max={100}
        size="sm"
        tone={complete ? 'success' : 'brand'}
        label={trf('Số buổi tham gia: {0}/{1}', { 0: attended, 1: total })}
      />
    </div>
  );
}
