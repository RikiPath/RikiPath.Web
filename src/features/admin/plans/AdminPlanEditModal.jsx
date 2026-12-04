import { useMemo } from 'react';
import { Eye } from 'lucide-react';

import {
  Banner,
  Badge,
  Button,
  Checkbox,
  CustomSelect,
  Field,
  Input,
  Modal,
  OverlayCard,
  Switch,
  Textarea,
} from '@/components/ui';
import { AdminStatusBadge } from '@/features/admin/components/AdminPrimitives.jsx';
import PlanGroupCard from '@/features/checkout/components/PlanGroupCard.jsx';
import { CANONICAL_GROUP_META, featureDisplayName } from '@/features/checkout/planGroups.js';
import { useLocale } from '@/locales/locale.js';
import {
  PLAN_CATEGORY_OPTIONS,
  groupFeaturesForAdminForm,
  isAiPackKind,
  toCatalogPlan,
} from './adminPlansModel.js';

const DRAFT_PREVIEW_ID = -1;

/** Fields compared to tell "unsaved draft" from "what learners currently see". */
function draftSignature(d) {
  return JSON.stringify([
    String(d.name || '').trim(),
    String(d.description || '').trim(),
    d.planCategory,
    String(d.durationDays),
    String(d.price),
    String(d.aiGradingQuota),
    String(d.sortOrder),
    Boolean(d.isPopular),
    Boolean(d.isActive),
    [...(d.featureIds || [])].sort(),
  ]);
}

/**
 * Create / edit one plan option (`self_study`, `ai_pack`, `combo`).
 * - Header & Footer stay fixed on Shared `Modal`.
 * - Only Modal Body scrolls cleanly (zero nested scrollbars).
 * - Left column wraps the ENTIRE form inside ONE white `<OverlayCard>` (no raw inputs on neutral gray body).
 * - Right column shows the live sticky Learner `<PlanGroupCard readOnly />` preview.
 */
export default function AdminPlanEditModal({
  open,
  draft,
  original,
  setDraft,
  errors,
  features,
  plans,
  saving,
  onSubmit,
  onClose,
}) {
  const { tr, trf } = useLocale();
  const category = draft.planCategory || 'self_study';
  const isAiPack = isAiPackKind(category);
  const isCombo = category === 'combo';
  const isSelfStudy = category === 'self_study';

  const featuresById = useMemo(() => new Map(features.map((f) => [f.id, f])), [features]);
  const groupedFeatures = useMemo(() => groupFeaturesForAdminForm(features), [features]);
  const dirty = !original || draftSignature(draft) !== draftSignature(original);

  // Live preview reuses the exact Learner <PlanGroupCard> component with current draft values.
  const previewGroup = useMemo(() => {
    const draftPlan = toCatalogPlan({
      id: draft.id ?? DRAFT_PREVIEW_ID,
      name: String(draft.name || '').trim() || tr('Tên lựa chọn gói'),
      description: draft.description,
      planCategory: category,
      price: Number(draft.price) || 0,
      durationDays: Number(draft.durationDays) || 0,
      aiGradingQuota: Number(draft.aiGradingQuota) || 0,
      isPopular: draft.isPopular,
      isActive: draft.isActive,
      featureIds: draft.featureIds,
    }, featuresById);

    const siblings = plans
      .filter((p) => p.planCategory === category && p.isActive && p.id !== draft.id)
      .map((p) => toCatalogPlan(p, featuresById));

    const variants = [...siblings, draftPlan].sort((a, b) => (isAiPack
      ? (a.aiUses - b.aiUses || a.durationDays - b.durationDays || a.price - b.price)
      : (a.durationDays - b.durationDays || a.aiUses - b.aiUses || a.price - b.price)));

    return {
      key: category,
      kind: category,
      meta: CANONICAL_GROUP_META[category] ?? null,
      variants,
      defaultPlanId: draftPlan.id,
    };
  }, [draft, plans, featuresById, category, isAiPack, tr]);

  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));

  function handleCategoryChange(nextCategory) {
    setDraft((d) => {
      const nextAiPack = isAiPackKind(nextCategory);
      const nextSelfStudy = nextCategory === 'self_study';
      const defaultDuration = nextAiPack ? '0' : (Number(d.durationDays) > 0 ? String(d.durationDays) : '30');
      const defaultQuota = nextSelfStudy
        ? (Number(d.aiGradingQuota) >= 0 ? String(d.aiGradingQuota) : '0')
        : (Number(d.aiGradingQuota) >= 1 ? String(d.aiGradingQuota) : '20');
      return {
        ...d,
        planCategory: nextCategory,
        durationDays: defaultDuration,
        aiGradingQuota: defaultQuota,
      };
    });
  }

  function renderFeatureCheckboxes(list) {
    return (
      <div className="grid gap-2 sm:grid-cols-2">
        {list.map((f) => (
          <Checkbox
            key={f.id}
            checked={draft.featureIds.includes(f.id)}
            onChange={(e) => {
              const checked = e.target.checked;
              setDraft((d) => ({
                ...d,
                featureIds: checked ? [...d.featureIds, f.id] : d.featureIds.filter((id) => id !== f.id),
              }));
            }}
            label={tr(featureDisplayName(f))}
          />
        ))}
      </div>
    );
  }

  const namePlaceholder = isAiPack
    ? tr('Ví dụ: Gói AI - 50 lượt')
    : isCombo
      ? tr('Ví dụ: Gói kết hợp toàn diện - 3 tháng')
      : tr('Ví dụ: Tự học tiếng Nhật - 3 tháng');

  return (
    <Modal
      variant="workspace"
      open={open}
      onClose={() => !saving && onClose()}
      dismissible={!saving}
      title={draft.id ? tr('Chỉnh sửa gói học') : tr('Thêm lựa chọn gói học')}
      description={tr('Điều chỉnh thông tin và quyền lợi. Thay đổi chỉ áp dụng cho đơn mua mới sau khi lưu.')}
      size="2xl"
      footer={(
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={saving}>{tr('Hủy')}</Button>
          <Button onClick={onSubmit} loading={saving} data-testid="save-subscription-plan-btn">
            {draft.id ? tr('Lưu thay đổi') : tr('Tạo gói học')}
          </Button>
        </div>
      )}
    >
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(320px,1fr)] lg:items-start">
        {/* ONE single white OverlayCard wrapping ALL form inputs & sections */}
        <OverlayCard className="space-y-5" data-testid="plan-edit-form">
          {draft.paidPurchaseCount > 0 && (
            <Banner tone="info" title={tr('Bảo vệ đơn đã mua')}>
              {trf('Gói này đã có {0} đơn thanh toán thành công. Học viên đã mua vẫn giữ giá, thời hạn và lượt AI tại thời điểm mua.', {
                0: draft.paidPurchaseCount,
              })}
            </Banner>
          )}

          {/* Section 1: Core info & commercial options */}
          <div className="space-y-3.5">
            <h3 className="text-xs font-bold uppercase tracking-[0.06em] text-rp-text-muted">
              {tr('Thông tin gói học')}
            </h3>
            <div className="grid gap-3.5 sm:grid-cols-2">
              <Field label={tr('Tên lựa chọn')} required error={errors.name} className="sm:col-span-2">
                <Input
                  value={draft.name}
                  maxLength={150}
                  invalid={Boolean(errors.name)}
                  onChange={(e) => set({ name: e.target.value })}
                  placeholder={namePlaceholder}
                />
              </Field>

              <Field
                label={tr('Nhóm gói')}
                required
                hint={draft.paidPurchaseCount > 0 ? tr('Không đổi nhóm của gói đã có đơn mua.') : undefined}
              >
                <CustomSelect
                  value={category}
                  disabled={draft.paidPurchaseCount > 0}
                  onChange={handleCategoryChange}
                  options={PLAN_CATEGORY_OPTIONS.map((o) => ({ value: o.value, label: tr(o.label) }))}
                />
              </Field>

              <Field label={tr('Giá bán (VND)')} required error={errors.price}>
                <Input
                  type="number"
                  min={0}
                  step={1000}
                  value={draft.price}
                  invalid={Boolean(errors.price)}
                  onChange={(e) => set({ price: e.target.value })}
                />
              </Field>

              {isAiPack ? (
                <>
                  <Field label={tr('Số lượt AI')} required error={errors.aiGradingQuota}>
                    <Input
                      type="number"
                      min={1}
                      max={5000}
                      value={draft.aiGradingQuota}
                      invalid={Boolean(errors.aiGradingQuota)}
                      onChange={(e) => set({ aiGradingQuota: e.target.value })}
                    />
                  </Field>

                  <Field
                    label={tr('Thời hạn sử dụng lượt AI (ngày)')}
                    hint={tr('Nhập 0 nếu lượt AI không giới hạn ngày sử dụng.')}
                    error={errors.durationDays}
                  >
                    <Input
                      type="number"
                      min={0}
                      max={1095}
                      value={draft.durationDays}
                      invalid={Boolean(errors.durationDays)}
                      onChange={(e) => set({ durationDays: e.target.value })}
                    />
                  </Field>
                </>
              ) : (
                <>
                  <Field
                    label={isCombo ? tr('Thời hạn tự học (ngày)') : tr('Thời hạn sử dụng (ngày)')}
                    required
                    error={errors.durationDays}
                  >
                    <Input
                      type="number"
                      min={1}
                      max={1095}
                      value={draft.durationDays}
                      invalid={Boolean(errors.durationDays)}
                      onChange={(e) => set({ durationDays: e.target.value })}
                    />
                  </Field>

                  <Field
                    label={isSelfStudy ? tr('Lượt AI tặng kèm (tùy chọn)') : tr('Số lượt AI đi kèm')}
                    required={!isSelfStudy}
                    hint={isSelfStudy ? tr('Nhập 0 nếu gói tự học không kèm lượt AI.') : undefined}
                    error={errors.aiGradingQuota}
                  >
                    <Input
                      type="number"
                      min={isSelfStudy ? 0 : 1}
                      max={5000}
                      value={draft.aiGradingQuota}
                      invalid={Boolean(errors.aiGradingQuota)}
                      onChange={(e) => set({ aiGradingQuota: e.target.value })}
                    />
                  </Field>
                </>
              )}
            </div>
          </div>

          {/* Section 2: Display & description */}
          <div className="space-y-3.5 border-t border-rp-line pt-4">
            <div className="grid gap-3.5 sm:grid-cols-2">
              <Field label={tr('Thứ tự hiển thị')} required error={errors.sortOrder}>
                <Input
                  type="number"
                  min={1}
                  value={draft.sortOrder}
                  invalid={Boolean(errors.sortOrder)}
                  onChange={(e) => set({ sortOrder: e.target.value })}
                />
              </Field>

              <Field label={tr('Lý do thay đổi')} hint={tr('Ghi vào lịch sử thay đổi.')}>
                <Input
                  maxLength={300}
                  value={draft.reason}
                  onChange={(e) => set({ reason: e.target.value })}
                  placeholder={tr('Ví dụ: Điều chỉnh giá quý IV')}
                />
              </Field>

              <Field label={tr('Mô tả hiển thị cho học viên')} error={errors.description} className="sm:col-span-2">
                <Textarea
                  rows={2}
                  maxLength={500}
                  value={draft.description}
                  invalid={Boolean(errors.description)}
                  onChange={(e) => set({ description: e.target.value })}
                  placeholder={tr('Tóm tắt quyền lợi và đối tượng phù hợp…')}
                />
              </Field>
            </div>
          </div>

          {/* Section 3: Grouped entitlements inside the same white card */}
          {features.length > 0 && (
            <div className="space-y-3.5 border-t border-rp-line pt-4">
              <h3 className="text-xs font-bold uppercase tracking-[0.06em] text-rp-text-muted">
                {tr('Quyền lợi của gói học')}
              </h3>

              {!isAiPack && groupedFeatures.selfStudy.length > 0 && (
                <fieldset className="space-y-2">
                  <legend className="text-xs font-semibold text-rp-text">{tr('Quyền lợi tự học & thư viện')}</legend>
                  {renderFeatureCheckboxes(groupedFeatures.selfStudy)}
                </fieldset>
              )}

              {groupedFeatures.ai.length > 0 && (isAiPack || isCombo || Number(draft.aiGradingQuota) > 0 || groupedFeatures.ai.some((f) => draft.featureIds.includes(f.id))) && (
                <fieldset className="space-y-2">
                  <legend className="text-xs font-semibold text-rp-text">{tr('Công cụ AI được sử dụng')}</legend>
                  {renderFeatureCheckboxes(groupedFeatures.ai)}
                </fieldset>
              )}
            </div>
          )}

          {/* Section 4: Sale status & popular tag */}
          <div className="space-y-3 border-t border-rp-line pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Switch
                checked={draft.isActive}
                onChange={(e) => set({ isActive: e.target.checked })}
                label={tr('Cho phép học viên mua gói này')}
              />
              <AdminStatusBadge
                tone={draft.isActive ? 'success' : 'neutral'}
                label={draft.isActive ? 'Đang mở bán' : 'Đã ngừng bán'}
              />
            </div>
            {!draft.isActive && (
              <p className="text-xs leading-5 text-rp-text-muted">
                {tr('Học viên sẽ không thể mua mới gói này; các gói đã kích hoạt vẫn giữ nguyên quyền lợi.')}
              </p>
            )}
            <Switch
              checked={draft.isPopular}
              onChange={(e) => set({ isPopular: e.target.checked })}
              label={tr('Gắn nhãn "Phổ biến"')}
            />
          </div>
        </OverlayCard>

        {/* Right column: sticky Learner Product Card Preview */}
        <aside className="space-y-3 lg:sticky lg:top-0" aria-label={tr('Xem trước gói học')}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.06em] text-rp-text-muted">
              <Eye aria-hidden="true" className="h-3.5 w-3.5" />
              {tr('Xem trước gói học')}
            </p>
            <Badge tone={dirty ? 'warning' : 'success'} size="sm" icon={false}>
              {dirty ? tr('Bản xem trước — Chưa lưu') : tr('Đang áp dụng cho học viên')}
            </Badge>
          </div>
          {!draft.isActive && (
            <p className="rounded-xl border border-rp-line bg-rp-surface px-3 py-2 text-xs text-rp-text-2">
              {tr('Gói đã ngừng bán sẽ không hiển thị trên trang Gói học của học viên.')}
            </p>
          )}
          <div className={draft.isActive ? '' : 'opacity-70'}>
            <PlanGroupCard
              group={previewGroup}
              selectedPlanId={previewGroup.defaultPlanId}
              onSelect={() => {}}
              onBuy={() => {}}
              readOnly
              ctaLabel={isAiPack ? tr('Bổ sung lượt AI') : tr('Chọn mua gói')}
            />
          </div>
        </aside>
      </div>
    </Modal>
  );
}
