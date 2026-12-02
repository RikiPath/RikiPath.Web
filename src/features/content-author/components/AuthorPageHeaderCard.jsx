import { isValidElement } from 'react';
import { FeatureIcon, cx } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';

/**
 * Standardized White Card Page Header for Content Author workspace pages.
 * Aligns geometry, typography, border radius, and action spacing with Admin & Management UI standards,
 * keeping Page Header cleanly inside a white surface instead of floating loose on gray/cream background.
 */
export default function AuthorPageHeaderCard({
  icon: Icon,
  feature,
  eyebrow,
  title,
  description,
  badges,
  actions,
  children,
  className,
}) {
  const { tr } = useLocale();
  const titleText = typeof title === 'string' ? tr(title) : title;

  return (
    <header
      data-page-header="true"
      className={cx(
        'min-w-0 rounded-rp-card border border-rp-line bg-rp-surface px-5 py-4 shadow-rp-card',
        className,
      )}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-1 items-start gap-3 sm:items-center">
          {feature ? (
            <FeatureIcon feature={feature} size="lg" className="shrink-0" />
          ) : Icon ? (
            <span
              aria-hidden="true"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-rp-brand-soft bg-rp-brand-tint text-rp-brand-strong"
            >
              {isValidElement(Icon) ? Icon : <Icon className="h-5 w-5" strokeWidth={2} />}
            </span>
          ) : null}

          <div className="min-w-0 flex-1">
            {eyebrow && (
              <p className="text-[11px] font-bold uppercase tracking-[0.09em] text-rp-brand-strong">
                {typeof eyebrow === 'string' ? tr(eyebrow) : eyebrow}
              </p>
            )}
            <div className="mt-0.5 flex flex-wrap items-center gap-2">
              <h1 className="text-[19px] font-extrabold leading-tight tracking-[-0.015em] text-rp-text sm:text-[22px]">
                {titleText}
              </h1>
              {badges}
            </div>
            {description && (
              <p className="mt-0.5 max-w-2xl text-[13px] leading-5 text-rp-text-muted">
                {typeof description === 'string' ? tr(description) : description}
              </p>
            )}
          </div>
        </div>

        {actions && (
          <div className="flex max-w-full shrink-0 flex-wrap items-center gap-2 sm:justify-end">
            {actions}
          </div>
        )}
      </div>

      {children && (
        <div className="mt-3.5 border-t border-rp-line/70 pt-3">
          {children}
        </div>
      )}
    </header>
  );
}
