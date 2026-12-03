import { Calendar, CheckCircle2, Info, Ticket } from 'lucide-react';
import { Button, Modal, OverlayCard, cx } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import {
  featureDisplayName,
  formatVnd,
  isAiPackKind,
  isUsageBased,
  productAccentOf,
  variantDurationLabel,
} from '../planGroups.js';
import { AI_CREDIT_ICON, PLAN_GROUP_ICONS } from '../planIcons.js';

/**
 * Shared Benefits Modal for `/plans/`.
 * Fixed header, fixed footer, scrollable body; translates technical feature catalogs into clear
 * learner groups ("Quyền lợi tự học" & "Công cụ AI") with zero raw codes or enums.
 */
export default function PlanBenefitsModal({
  open,
  onClose,
  group,
  plan,
  onBuy,
  ctaLabel,
  readOnly = false,
}) {
  const { tr, trf } = useLocale();
  if (!open || !group || !plan) return null;

  const meta = group.meta;
  const accent = productAccentOf(group.kind);
  const Icon = PLAN_GROUP_ICONS[meta?.icon] ?? AI_CREDIT_ICON;
  const title = group.customTitle ? group.title : (meta ? tr(meta.title) : plan.name);
  const description = (group.customTitle ? plan.description : (meta?.description || plan.description)) || '';
  const aiPack = isAiPackKind(group.kind);
  const usageBased = isUsageBased(plan);
  const variantLabel = variantDurationLabel(plan, { tr, trf });
  const features = Array.isArray(plan.features) ? plan.features.filter((f) => featureDisplayName(f)) : [];
  const aiFeatures = features.filter((f) => String(f?.category || '').toLowerCase() === 'ai_services');
  const selfStudyFeatures = features.filter((f) => String(f?.category || '').toLowerCase() !== 'ai_services');

  function handleBuyClick() {
    onClose?.();
    onBuy?.(plan.id);
  }

  function renderFeatureGroup(heading, items) {
    if (items.length === 0) return null;
    return (
      <div className="space-y-2">
        <h5 className="text-xs font-semibold text-rp-text">{tr(heading)}</h5>
        <ul className="space-y-2 text-sm text-rp-text-2">
          {items.map((feature, index) => (
            <li
              key={typeof feature === 'object' ? (feature.id ?? feature.code ?? index) : feature}
              className="rp-overlay-inset flex items-start gap-2.5 px-3 py-2"
            >
              <CheckCircle2 aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-rp-success" />
              <div className="min-w-0">
                <p className="font-semibold text-rp-text">{tr(featureDisplayName(feature))}</p>
                {feature.description && (
                  <p className="mt-0.5 text-xs text-rp-text-muted">{tr(feature.description)}</p>
                )}
              </div>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <Modal
      variant="detail"
      open={open}
      onClose={onClose}
      size="md"
      title={title}
      description={description ? tr(description) : undefined}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {tr('Đóng')}
          </Button>
          {!readOnly && onBuy && (
            <Button variant="primary" onClick={handleBuyClick} data-testid={`modal-buy-plan-${plan.id}`}>
              {ctaLabel || (aiPack ? tr('Bổ sung lượt AI') : tr('Chọn mua gói'))}
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-4">
        <OverlayCard className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border', accent.iconTile)}>
              <Icon aria-hidden="true" className="h-5 w-5" />
            </span>
            <div>
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <p className="text-sm font-bold text-rp-text">{plan.name}</p>
                {variantLabel && (
                  <span className="text-xs font-medium text-rp-text-muted">· {variantLabel}</span>
                )}
              </div>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-rp-text-muted">
                {Number(plan.durationDays) > 0 ? (
                  <span className="inline-flex items-center gap-1">
                    <Calendar aria-hidden="true" className="h-3.5 w-3.5" />
                    {aiPack
                      ? trf('Hạn dùng lượt AI: {0} ngày', { 0: plan.durationDays })
                      : trf('{0} ngày truy cập', { 0: plan.durationDays })}
                  </span>
                ) : (
                  aiPack && <span>{tr('Không giới hạn ngày sử dụng')}</span>
                )}
                {Number(plan.aiUses) > 0 && (
                  <span className="inline-flex items-center gap-1 font-medium text-rp-text-2">
                    <Ticket aria-hidden="true" className="h-3.5 w-3.5 text-rp-brand-strong" />
                    {trf('+{0} lượt AI', { 0: plan.aiUses })}
                  </span>
                )}
              </p>
            </div>
          </div>
          <p className="text-xl font-extrabold tabular-nums text-rp-brand-strong">
            {formatVnd(plan.price)}
          </p>
        </OverlayCard>

        <OverlayCard className="space-y-3">
          <h4 className="text-xs font-bold uppercase tracking-[0.05em] text-rp-text-2">
            {tr('Quyền lợi chi tiết')}
          </h4>
          {features.length > 0 ? (
            <div className="space-y-3.5">
              {renderFeatureGroup('Quyền lợi tự học', selfStudyFeatures)}
              {renderFeatureGroup('Công cụ AI được sử dụng', aiFeatures)}
            </div>
          ) : (
            <div className="rp-overlay-inset px-3.5 py-2.5 text-sm text-rp-text-2">
              {aiPack || usageBased
                ? trf('Cộng trực tiếp {0} lượt AI vào số dư Lượt AI còn lại ngay sau khi thanh toán.', { 0: Math.max(1, Number(plan.aiUses) || 1) })
                : trf('Kích hoạt quyền sử dụng gói trong {0} ngày kể từ thời điểm thanh toán thành công.', { 0: plan.durationDays })}
            </div>
          )}

          <div className="rp-overlay-inset px-3.5 py-2.5 text-xs leading-5 text-rp-text-2">
            <p className="inline-flex items-center gap-1.5 font-semibold text-rp-text">
              <Info aria-hidden="true" className="h-3.5 w-3.5 text-rp-brand-strong" />
              {tr('Điều kiện và giới hạn')}
            </p>
            <p className="mt-1">
              {aiPack
                ? (Number(plan.durationDays) > 0
                  ? trf('Gói bổ sung lượt AI dùng chung cho các công cụ AI hỗ trợ trong vòng {0} ngày; không mở khóa thư viện bài học của Gói tự học.', { 0: plan.durationDays })
                  : tr('Lượt AI dùng chung được cộng dồn vào Ví lượt AI; không mở khóa thư viện bài học của Gói tự học.'))
                : tr('Khi gia hạn cùng nhóm gói đang hiệu lực, thời hạn mới được cộng nối tiếp sau ngày hết hạn hiện tại.')}
            </p>
          </div>
        </OverlayCard>
      </div>
    </Modal>
  );
}
