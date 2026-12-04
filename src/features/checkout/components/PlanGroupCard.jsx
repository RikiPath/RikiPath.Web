import { useId, useRef, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Ticket,
} from 'lucide-react';

import { Badge, Button, Modal, cx } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import {
  featureDisplayName,
  formatVnd,
  isAiPackKind,
  isUsageBased,
  productAccentOf,
  variantLabels,
} from '../planGroups.js';
import { AI_CREDIT_ICON, PLAN_GROUP_ICONS } from '../planIcons.js';

/**
 * Shared Product Card for both Learner `/plans/` and Admin live preview (`readOnly`).
 * Keeps consistent alignment across the 3 canonical groups (`self_study`, `ai_pack`, `combo`):
 * Header + description + highlighted benefits grow cleanly (`flex-1`), while option chips,
 * price summary, and footer CTA align horizontally at the bottom without fixed height clipping.
 */
export default function PlanGroupCard({
  group,
  selectedPlanId,
  onSelect,
  onBuy,
  onViewBenefits,
  activePlanName,
  hasActiveSelfStudy,
  activeCategories,
  readOnly = false,
  showPopularBadge = true,
  ctaLabel,
}) {
  const { tr, trf } = useLocale();
  const labelId = useId();
  const chipRefs = useRef([]);
  const [fallbackModalOpen, setFallbackModalOpen] = useState(false);

  const variants = Array.isArray(group?.variants) ? group.variants : [];
  const selected = variants.find((v) => v.id === selectedPlanId)
    ?? variants.find((v) => v.id === group?.defaultPlanId)
    ?? variants[0];

  if (!group || !selected) return null;

  const labels = variantLabels(variants, { tr, trf });
  const meta = group.meta;
  const accent = productAccentOf(group.kind);
  const Icon = PLAN_GROUP_ICONS[meta?.icon] ?? AI_CREDIT_ICON;
  const title = group.customTitle ? group.title : (meta ? tr(meta.title) : selected.name);
  const features = Array.isArray(selected.features) ? selected.features.filter((f) => featureDisplayName(f)) : [];
  const aiPack = isAiPackKind(group.kind);
  const usageBased = isUsageBased(selected);
  const isCurrent = Boolean(
    !readOnly
    && !aiPack
    && (
      (activePlanName && variants.some((v) => v.name === activePlanName))
      || (activeCategories?.has(group.kind) && !usageBased)
    ),
  );
  const selectedIndex = Math.max(0, variants.findIndex((v) => v.id === selected.id));
  const description = (group.customTitle ? selected.description : (meta?.description || selected.description)) || '';
  const isUpgradeCandidate = Boolean(!readOnly && hasActiveSelfStudy && group.kind === 'combo' && !activeCategories?.has('combo'));
  const highlightedFeatures = features.slice(0, 4);
  const extraFeatureCount = Math.max(0, features.length - highlightedFeatures.length);

  function moveSelection(event) {
    const keys = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
    let next = null;
    if (event.key in keys) next = (selectedIndex + keys[event.key] + variants.length) % variants.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = variants.length - 1;
    if (next === null) return;
    event.preventDefault();
    onSelect?.(variants[next].id);
    chipRefs.current[next]?.focus();
  }

  const resolvedCta = ctaLabel ?? (() => {
    if (aiPack || group.kind === 'ai_grading' || group.kind === 'learning_path') return tr('Bổ sung lượt AI');
    if (isCurrent) return tr('Gia hạn gói');
    if (isUpgradeCandidate) return tr('Nâng cấp gói');
    return tr('Chọn mua gói');
  })();

  function handleOpenBenefits() {
    if (onViewBenefits) {
      onViewBenefits(group, selected);
      return;
    }
    setFallbackModalOpen(true);
  }

  const showPopular = Boolean(showPopularBadge && selected.isPopular);
  const variantPickerLabel = aiPack || usageBased
    ? tr('Chọn số lượt AI')
    : tr('Chọn thời hạn');

  return (
    <>
      <article
        data-plan-group={group.key}
        data-rp-surface="true"
        className={cx(
          'rp-card-hover flex h-full flex-col rounded-rp-card border bg-rp-surface p-4 shadow-rp-card sm:p-5',
          showPopular ? 'border-rp-brand-border/90' : cx('border-rp-line', accent.hoverBorder),
        )}
      >
        {/* Header */}
        <div className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border', accent.iconTile)}
          >
            <Icon className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className={cx('text-[11px] font-bold uppercase tracking-[0.06em]', accent.eyebrow)}>
              {meta ? tr(meta.eyebrow) : tr('Gói học')}
            </p>
            <h3 className="mt-0.5 break-words text-[15px] font-bold leading-5 text-rp-text">{title}</h3>
          </div>
          {(showPopular || isCurrent) && (
            <div className="flex shrink-0 flex-col items-end gap-1">
              {showPopular && <Badge tone="brand" size="sm" icon={false}>{tr('Phổ biến')}</Badge>}
              {isCurrent && <Badge tone="success" size="sm" icon={false}>{tr('Đang dùng')}</Badge>}
            </div>
          )}
        </div>

        {/* Description */}
        {description && (
          <p className="mt-2.5 line-clamp-2 min-h-[2.5rem] text-[13px] leading-5 text-rp-text-2">{tr(description)}</p>
        )}

        {/* Highlighted benefits */}
        <div className="mt-3 flex-1">
          {highlightedFeatures.length > 0 ? (
            <ul className="space-y-1.5 text-[12.5px] leading-5 text-rp-text-2">
              {highlightedFeatures.map((f, idx) => (
                <li key={f.id ?? f.code ?? idx} className="flex items-start gap-2">
                  <CheckCircle2 aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rp-success" />
                  <span className="min-w-0 break-words">{tr(featureDisplayName(f))}</span>
                </li>
              ))}
              {extraFeatureCount > 0 && (
                <li className="pl-5.5 text-xs font-medium text-rp-text-muted">
                  {trf('Và {0} quyền lợi khác…', { 0: extraFeatureCount })}
                </li>
              )}
            </ul>
          ) : (
            <p className="text-[12.5px] leading-5 text-rp-text-2">
              {aiPack
                ? tr('Dùng chung cho luyện nói, luyện viết, chấm bài và tạo lộ trình AI.')
                : tr('Kích hoạt các quyền lợi học tập theo cấu hình gói.')}
            </p>
          )}
        </div>

        {/* Option Picker + Price block pinned above footer so cards align across row */}
        <div className="mt-4 space-y-3 border-t border-rp-line/60 pt-3.5">
          {variants.length > 0 && (
            <div>
              <p id={labelId} className="mb-1.5 text-xs font-semibold text-rp-text-2">{variantPickerLabel}</p>
              <div role="radiogroup" aria-labelledby={labelId} className="flex flex-wrap gap-1.5" onKeyDown={moveSelection}>
                {variants.map((variant, index) => {
                  const checked = variant.id === selected.id;
                  return (
                    <button
                      key={variant.id}
                      ref={(node) => { chipRefs.current[index] = node; }}
                      type="button"
                      role="radio"
                      aria-checked={checked}
                      tabIndex={checked ? 0 : -1}
                      data-plan-variant={variant.id}
                      onClick={() => onSelect?.(variant.id)}
                      className={cx(
                        'rp-focus h-7 rounded-full border px-2.5 text-xs font-semibold transition-colors duration-150',
                        checked
                          ? accent.chipSelected
                          : 'border-rp-line bg-rp-surface text-rp-text-2 hover:border-rp-brand-border hover:text-rp-text',
                      )}
                    >
                      {labels[index]}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1.5" aria-live="polite" aria-atomic="true">
            <p key={selected.id} className="rp-anim-fade text-[22px] font-extrabold leading-7 tabular-nums text-rp-brand-strong">
              {formatVnd(selected.price)}
            </p>
            <p className="inline-flex flex-wrap items-center gap-1.5 text-xs font-medium text-rp-text-muted">
              {Number(selected.durationDays) > 0 ? (
                <span className="inline-flex items-center gap-1">
                  <Calendar aria-hidden="true" className="h-3.5 w-3.5 text-rp-text-muted" />
                  {aiPack
                    ? trf('Hạn dùng {0} ngày', { 0: selected.durationDays })
                    : trf('{0} ngày truy cập', { 0: selected.durationDays })}
                </span>
              ) : (
                aiPack && <span>{tr('Không giới hạn ngày sử dụng')}</span>
              )}
              {Number(selected.aiUses) > 0 && (
                <span className="inline-flex items-center gap-1 font-medium text-rp-text-2">
                  <Ticket aria-hidden="true" className="h-3.5 w-3.5 text-rp-brand-strong" />
                  {trf('+{0} lượt AI', { 0: selected.aiUses })}
                </span>
              )}
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2.5 border-t border-rp-line/70 pt-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={handleOpenBenefits}
            data-testid={`view-benefits-${selected.id}`}
            iconRight={ChevronRight}
            className="px-2 text-rp-text-2 hover:text-rp-brand-strong"
          >
            {tr('Xem quyền lợi')}
          </Button>

          <Button
            variant="primary"
            size="md"
            onClick={readOnly ? undefined : () => onBuy?.(selected.id)}
            aria-disabled={readOnly || undefined}
            tabIndex={readOnly ? -1 : undefined}
            data-testid={readOnly ? undefined : `buy-plan-${selected.id}`}
            iconRight={ArrowRight}
            className={readOnly ? 'pointer-events-none' : undefined}
          >
            {resolvedCta}
          </Button>
        </div>
      </article>

      {fallbackModalOpen && (
        <Modal
          variant="info"
          open={fallbackModalOpen}
          onClose={() => setFallbackModalOpen(false)}
          title={title}
          size="md"
          footer={<Button variant="secondary" onClick={() => setFallbackModalOpen(false)}>{tr('Đóng')}</Button>}
        >
          {features.length > 0 ? (
            <ul className="space-y-2 text-sm text-rp-text-2">
              {features.map((f, idx) => (
                <li key={f.id ?? f.code ?? idx}>{tr(featureDisplayName(f))}</li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-rp-text-2">{tr(description)}</p>
          )}
        </Modal>
      )}
    </>
  );
}
