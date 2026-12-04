import { useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, X } from 'lucide-react';
import { Button, IconButton, useFocusTrap } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import { CELEBRATION_ACCENTS } from './momentCatalog.js';
import CelebrationVisual from './CelebrationVisual.jsx';
import ConfettiBurst from './ConfettiBurst.jsx';
import './learningMoments.css';

/**
 * Shared Learning Moment dialog shell (goal confirmed, roadmap ready, placement, lessons, SRS, checkpoints).
 * - `hero` replaces the default badge (GoalHero / JourneyHero); no mascot.
 * - `chips` are strings or `{ label, icon }`; `children` renders extra facts above the actions.
 * - Copy rises in with a short stagger after the hero. Bottom sheet on phones, centered card from `sm`.
 * Focus-trapped; Escape/backdrop/X close ("Để sau" semantics); reduced-motion shows the final state.
 * Actions always use the shared Sakura `Button` / `IconButton` (one primary CTA); the family `accent` only colours the
 * hero badge and a soft halo, never the CTA (RIKIPATH_UI_GOVERNANCE — brand vs semantic colour).
 */
export default function CelebrationDialog({
  open,
  accent = 'sakura',
  visual = 'verified',
  animation = 'badge-pop',
  confetti = false,
  hero = null,
  eyebrow,
  title,
  description,
  chips = [],
  children,
  ctaLabel,
  ctaIcon = ArrowRight,
  secondaryLabel,
  onSecondary,
  extraAction,
  onCta,
  onClose,
}) {
  const { tr } = useLocale();
  const panelRef = useRef(null);
  const titleId = useId();
  const descId = useId();
  useFocusTrap(panelRef, { open, onEscape: onClose });
  const a = CELEBRATION_ACCENTS[accent] || CELEBRATION_ACCENTS.sakura;
  const CtaIcon = ctaIcon;
  // Copy follows the hero; heroes with a longer intro push the text a little later.
  const base = hero ? 520 : 260;

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div className="fixed inset-0 z-[110] flex items-end justify-center p-0 sm:items-center sm:p-4">
      <div aria-hidden="true" className="rp-anim-fade rp-backdrop absolute inset-0" onClick={onClose} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        tabIndex={-1}
        className="rp-mh-dialog-in rp-pu-panel-body relative flex max-h-[96dvh] w-full max-w-[460px] flex-col overflow-hidden rounded-t-[28px] border border-[var(--rp-popup-border)] bg-[var(--rp-popup-bg)] text-rp-text shadow-[var(--rp-popup-shadow)] outline-none sm:rounded-[28px]"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[220px] opacity-50 dark:opacity-15"
          style={{ background: `radial-gradient(ellipse at 50% 22%, ${a.halo} 0%, ${a.soft} 34%, rgba(255,255,255,0) 66%)` }}
        />
        {confetti && <ConfettiBurst />}

        <div className="absolute right-3.5 top-3.5 z-10">
          <IconButton
            label={tr('Đóng')}
            icon={X}
            size="lg"
            onClick={onClose}
            className="bg-rp-muted/80"
          />
        </div>

        <div className="rp-no-scrollbar relative min-h-0 overflow-y-auto px-5 pb-5 pt-6 text-center sm:px-7">
          {hero || <CelebrationVisual visual={visual} accent={a} animation={animation} size="lg" className="mt-2" />}

          {eyebrow && (
            <p className="rp-mh-rise mt-4 text-[12px] font-extrabold uppercase tracking-[0.16em] text-rp-brand-strong" style={{ '--d': `${base}ms` }}>
              {eyebrow}
            </p>
          )}
          <h2 id={titleId} className="rp-mh-rise mt-1.5 text-[21px] font-black leading-tight text-rp-text sm:text-[23px]" style={{ '--d': `${base + 80}ms` }}>
            {title}
          </h2>
          <p id={descId} className="rp-mh-rise mx-auto mt-2 max-w-[380px] text-[14.5px] leading-6 text-rp-text-2" style={{ '--d': `${base + 160}ms` }}>
            {description}
          </p>

          {chips.length > 0 && (
            <ul className="mt-3.5 flex flex-wrap justify-center gap-2" aria-label={tr('Thông tin tóm tắt')}>
              {chips.map((chip, i) => {
                const item = typeof chip === 'string' ? { label: chip } : chip;
                const ChipIcon = item.icon;
                return (
                  <li
                    key={item.label}
                    className="rp-mh-fact rp-jp inline-flex max-w-full items-center gap-1.5 rounded-full border border-rp-brand-soft bg-rp-brand-tint px-3 py-1.5 text-[13px] font-bold text-rp-brand-strong"
                    style={{ '--d': `${base + 260 + i * 90}ms` }}
                  >
                    {ChipIcon && <ChipIcon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />}
                    <span className="min-w-0 break-words">{item.label}</span>
                  </li>
                );
              })}
            </ul>
          )}

          {children}

          <div className="rp-mh-rise" style={{ '--d': `${base + 420 + chips.length * 60}ms` }}>
            <Button variant="primary" size="lg" iconRight={CtaIcon || undefined} onClick={onCta} className="mt-5 w-full">
              {ctaLabel}
            </Button>
            {extraAction && (
              <Button variant="secondary" size="lg" onClick={extraAction.onClick} className="mt-2 w-full">
                {extraAction.label}
              </Button>
            )}
            <div className="mt-2 flex justify-center">
              <Button variant="ghost" size="md" onClick={onSecondary || onClose}>
                {secondaryLabel || tr('Để sau')}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
