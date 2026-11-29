import { Check, X } from 'lucide-react';
import { cx } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';

const OPTIONS = [
  { value: 'Present', label: 'Có mặt', icon: Check, activeText: 'text-rp-success' },
  { value: 'Absent', label: 'Vắng mặt', icon: X, activeText: 'text-rp-danger' },
];

const INDICATOR_TONE = {
  Present: 'border-rp-success-line bg-rp-success-bg',
  Absent: 'border-rp-danger-line bg-rp-danger-bg',
};

/**
 * Two-option attendance segmented control (radiogroup): Có mặt (green) / Vắng mặt (red).
 * - One sliding semantic indicator moves between the options (transform only), so switching feels instant and smooth.
 * - Clicking the selected option again clears the choice (`onChange(null)`); nothing is ever pre-selected and
 *   "Chưa điểm danh" stays a system state, not a third option.
 */
export default function AttendanceChoice({ value, onChange, disabled = false, learnerName, className }) {
  const { tr, trf } = useLocale();
  const selectedIndex = OPTIONS.findIndex((opt) => opt.value === value);
  const hasSelection = selectedIndex >= 0;

  return (
    <div
      role="radiogroup"
      aria-label={learnerName ? trf('Điểm danh {0}', { 0: learnerName }) : tr('Điểm danh')}
      className={cx(
        // `1fr 1fr` (not grid-cols-2 = minmax(0,1fr)): tracks never shrink below their label, both halves stay equal.
        'rp-attendance-segment relative inline-grid shrink-0 grid-cols-[1fr_1fr] items-center rounded-[10px] border border-rp-line bg-rp-surface p-[3px]',
        disabled && 'opacity-60',
        className,
      )}
    >
      {/* Sliding indicator: hidden (scaled down) when nothing is selected. */}
      <span
        aria-hidden="true"
        data-selected={hasSelection ? 'true' : 'false'}
        className={cx(
          'rp-attendance-indicator pointer-events-none absolute top-[3px] bottom-[3px] left-[3px] w-[calc(50%-3px)] rounded-[7px] border',
          hasSelection ? INDICATOR_TONE[value] : 'border-transparent bg-transparent',
        )}
        style={{ transform: `translateX(${hasSelection ? selectedIndex * 100 : 0}%)` }}
      />
      {OPTIONS.map((opt) => {
        const active = value === opt.value;
        const Icon = opt.icon;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            title={active ? tr('Bấm lần nữa để bỏ chọn') : undefined}
            onClick={() => onChange?.(active ? null : opt.value)}
            className={cx(
              'rp-focus rp-attendance-option relative z-[1] inline-flex h-7 items-center justify-center gap-1 whitespace-nowrap rounded-[7px] px-3 text-[12.5px] font-semibold',
              'disabled:cursor-not-allowed',
              active ? opt.activeText : 'text-rp-text-2 hover:text-rp-text',
            )}
          >
            <Icon
              aria-hidden="true"
              className="rp-attendance-option-icon h-3.5 w-3.5 shrink-0"
              data-active={active ? 'true' : 'false'}
            />
            {tr(opt.label)}
          </button>
        );
      })}
    </div>
  );
}
