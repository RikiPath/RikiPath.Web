import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button, cx } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';

/**
 * Shared white Main Content Card shell for Character Detail views (Hiragana, Katakana, Kanji).
 * Matches the Page Header container width (`PageContainer width="default"`), provides consistent
 * desktop padding (24-32px) and mobile responsiveness, top navigation bar (Back + Prev/Next),
 * and clean internal spacing without loose cards floating on the cream/gray canvas.
 */
export default function CharacterDetailCard({
  backLabel = 'Quay lại thư viện',
  onBack,
  hasPrev = false,
  hasNext = false,
  onPrev,
  onNext,
  positionLabel,
  className,
  children,
}) {
  const { tr } = useLocale();

  return (
    <section
      data-rp-surface="true"
      className={cx(
        'w-full min-w-0 rounded-rp-card border border-rp-line bg-rp-surface p-5 shadow-rp-card sm:p-6 lg:p-8',
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rp-line pb-4">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          icon={ArrowLeft}
          onClick={onBack}
        >
          {typeof backLabel === 'string' ? tr(backLabel) : backLabel}
        </Button>

        {(hasPrev || hasNext || positionLabel) && (
          <div className="flex flex-wrap items-center gap-2">
            {positionLabel && (
              <span className="text-xs font-medium tabular-nums text-rp-text-muted">
                {positionLabel}
              </span>
            )}
            <Button
              type="button"
              variant="secondary"
              size="sm"
              icon={ChevronLeft}
              disabled={!hasPrev}
              onClick={onPrev}
            >
              {tr('Chữ trước')}
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              iconRight={ChevronRight}
              disabled={!hasNext}
              onClick={onNext}
            >
              {tr('Chữ tiếp theo')}
            </Button>
          </div>
        )}
      </div>

      <div className="mt-6 space-y-6">{children}</div>
    </section>
  );
}
