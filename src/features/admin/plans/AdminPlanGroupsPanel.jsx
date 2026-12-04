import { useMemo, useState } from 'react';
import { Archive, ChevronDown, Plus } from 'lucide-react';

import {
  Badge,
  Banner,
  Button,
  Card,
  Collapsible,
  Modal,
  OverlayCard,
  cx,
} from '@/components/ui';
import {
  AdminDataTable,
  AdminIconAction,
  AdminRowActions,
  AdminStatusBadge,
} from '@/features/admin/components/AdminPrimitives.jsx';
import { featureDisplayName, formatVnd } from '@/features/checkout/planGroups.js';
import { AI_CREDIT_ICON, PLAN_GROUP_ICONS } from '@/features/checkout/planIcons.js';
import { useLocale } from '@/locales/locale.js';
import {
  LEGACY_CATEGORY_LABELS,
  adminVariantLabel,
  groupFeaturesForAdminForm,
  isAiPackKind,
  priceRangeLabel,
} from './adminPlansModel.js';

function PlanDetailModal({ plan, features, onClose }) {
  const { tr, trf } = useLocale();
  const featureIds = new Set((plan?.featureIds || []).map(String));
  const includedFeatures = features.filter((feature) => featureIds.has(String(feature.id)));
  const grouped = groupFeaturesForAdminForm(includedFeatures);
  const aiPack = isAiPackKind(plan?.planCategory);
  const durationDisplay = Number(plan?.durationDays) > 0
    ? trf('{0} ngày', { 0: plan.durationDays })
    : tr('Không giới hạn ngày');

  return (
    <Modal
      variant="detail"
      open={Boolean(plan)}
      onClose={onClose}
      title={plan?.name}
      size="md"
      footer={<Button variant="outline" onClick={onClose}>{tr('Đóng')}</Button>}
    >
      {plan && (
        <OverlayCard className="space-y-4 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <AdminStatusBadge
              tone={plan.isActive ? 'success' : 'neutral'}
              label={plan.isActive ? 'Đang mở bán' : 'Đã ngừng bán'}
            />
            {plan.isPopular && <Badge tone="brand" size="sm" icon={false}>{tr('Phổ biến')}</Badge>}
            <Badge tone="neutral" size="sm" icon={false}>{adminVariantLabel(plan, { tr, trf })}</Badge>
          </div>
          {plan.description && <p className="leading-6 text-rp-text-2">{plan.description}</p>}

          <dl className="rp-overlay-inset grid grid-cols-2 gap-x-5 gap-y-3 p-4">
            <div>
              <dt className="text-xs text-rp-text-muted">{tr('Giá bán')}</dt>
              <dd className="mt-1 font-bold tabular-nums text-rp-brand-strong">{formatVnd(plan.price)}</dd>
            </div>
            <div>
              <dt className="text-xs text-rp-text-muted">{aiPack ? tr('Thời hạn sử dụng') : tr('Thời hạn')}</dt>
              <dd className="mt-1 font-semibold text-rp-text">{durationDisplay}</dd>
            </div>
            <div>
              <dt className="text-xs text-rp-text-muted">{tr('Số lượt AI đi kèm')}</dt>
              <dd className="mt-1 font-semibold tabular-nums text-rp-text">
                {trf('{0} lượt AI', { 0: Number(plan.aiGradingQuota) || 0 })}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-rp-text-muted">{tr('Đơn đã thanh toán')}</dt>
              <dd className="mt-1 font-semibold tabular-nums text-rp-text">{plan.paidPurchaseCount ?? 0}</dd>
            </div>
          </dl>

          {includedFeatures.length > 0 && (
            <div className="space-y-3 border-t border-rp-line pt-3">
              <h3 className="text-xs font-bold uppercase tracking-[0.04em] text-rp-text-2">
                {tr('Quyền lợi của gói học')}
              </h3>
              {grouped.selfStudy.length > 0 && (
                <div>
                  <p className="mb-1 text-xs font-semibold text-rp-text">{tr('Quyền lợi tự học')}</p>
                  <ul className="list-inside list-disc space-y-1 text-xs text-rp-text-2">
                    {grouped.selfStudy.map((feature) => <li key={feature.id}>{tr(featureDisplayName(feature))}</li>)}
                  </ul>
                </div>
              )}
              {grouped.ai.length > 0 && (
                <div>
                  <p className="mb-1 text-xs font-semibold text-rp-text">{tr('Công cụ AI')}</p>
                  <ul className="list-inside list-disc space-y-1 text-xs text-rp-text-2">
                    {grouped.ai.map((feature) => <li key={feature.id}>{tr(featureDisplayName(feature))}</li>)}
                  </ul>
                </div>
              )}
            </div>
          )}
        </OverlayCard>
      )}
    </Modal>
  );
}

/**
 * Unified Admin Plans manager for the 3 canonical product groups (`self_study`, `ai_pack`, `combo`),
 * using shared `AdminDataTable`, `AdminStatusBadge`, `AdminRowActions`, and `AdminIconAction`.
 * Legacy retired AI plans appear below inside a collapsed read/retire archive section so historical orders
 * stay intact without cluttering the active 3-group catalog.
 */
export default function AdminPlanGroupsPanel({
  groups,
  legacyPlans = [],
  features,
  onEdit,
  onCreateInGroup,
  onToggleSale,
  savingPlanId,
}) {
  const { tr, trf } = useLocale();
  const [collapsed, setCollapsed] = useState(() => new Set());
  const [legacyOpen, setLegacyOpen] = useState(false);
  const [detailPlan, setDetailPlan] = useState(null);

  const toggle = (key) => setCollapsed((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  });

  function buildColumnsForKind(kind) {
    const aiPack = isAiPackKind(kind);
    const combo = kind === 'combo';

    const nameColumn = {
      key: 'name',
      header: tr('Tên lựa chọn'),
      align: 'left',
      flexWeight: 2.2,
      minWidth: '180px',
      render: (plan) => (
        <div className="min-w-0 py-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate font-semibold text-rp-text" title={plan.name}>{plan.name}</span>
            {plan.isPopular && <Badge tone="brand" size="sm" icon={false}>{tr('Phổ biến')}</Badge>}
          </div>
          <p className="mt-0.5 text-xs text-rp-text-muted">
            {trf('{0} đơn đã thanh toán', { 0: plan.paidPurchaseCount ?? 0 })}
          </p>
        </div>
      ),
    };

    const statusColumn = {
      key: 'status',
      header: tr('Trạng thái'),
      align: 'center',
      headerAlign: 'center',
      compact: true,
      render: (plan) => (
        <AdminStatusBadge
          tone={plan.isActive ? 'success' : 'neutral'}
          label={plan.isActive ? 'Đang mở bán' : 'Đã ngừng bán'}
        />
      ),
    };

    const priceColumn = {
      key: 'price',
      header: tr('Giá bán'),
      align: 'right',
      headerAlign: 'right',
      compact: true,
      render: (plan) => (
        <span className="font-bold tabular-nums text-rp-brand-strong whitespace-nowrap">
          {formatVnd(plan.price)}
        </span>
      ),
    };

    if (aiPack) {
      return [
        nameColumn,
        {
          key: 'aiGradingQuota',
          header: tr('Số lượt AI'),
          align: 'right',
          headerAlign: 'right',
          compact: true,
          render: (plan) => (
            <span className="font-semibold tabular-nums text-rp-text whitespace-nowrap">
              {trf('{0} lượt AI', { 0: Number(plan.aiGradingQuota) || 0 })}
            </span>
          ),
        },
        {
          key: 'durationDays',
          header: tr('Thời hạn sử dụng'),
          align: 'left',
          compact: true,
          render: (plan) => (
            <span className="text-xs font-medium text-rp-text-2 whitespace-nowrap">
              {Number(plan.durationDays) > 0
                ? trf('{0} ngày', { 0: plan.durationDays })
                : tr('Không giới hạn ngày')}
            </span>
          ),
        },
        priceColumn,
        statusColumn,
      ];
    }

    return [
      nameColumn,
      {
        key: 'durationDays',
        header: combo ? tr('Thời hạn tự học') : tr('Thời hạn'),
        align: 'left',
        compact: true,
        render: (plan) => (
          <span className="font-medium tabular-nums text-rp-text whitespace-nowrap">
            {Number(plan.durationDays) > 0 ? trf('{0} ngày', { 0: plan.durationDays }) : tr('Theo lượt')}
          </span>
        ),
      },
      {
        key: 'aiGradingQuota',
        header: tr('Lượt AI đi kèm'),
        align: 'right',
        headerAlign: 'right',
        compact: true,
        render: (plan) => (
          <span className={cx('tabular-nums whitespace-nowrap', Number(plan.aiGradingQuota) > 0 ? 'font-semibold text-rp-text' : 'text-rp-text-muted')}>
            {Number(plan.aiGradingQuota) > 0
              ? trf('{0} lượt AI', { 0: plan.aiGradingQuota })
              : tr('Không kèm')}
          </span>
        ),
      },
      priceColumn,
      statusColumn,
    ];
  }

  const legacyColumns = useMemo(() => [
    {
      key: 'name',
      header: tr('Tên gói cũ'),
      align: 'left',
      flexWeight: 2,
      minWidth: '180px',
      render: (plan) => (
        <span className="font-semibold text-rp-text">{plan.name}</span>
      ),
    },
    {
      key: 'planCategory',
      header: tr('Nhóm cũ'),
      align: 'left',
      compact: true,
      render: (plan) => (
        <Badge tone="neutral" size="sm" icon={false}>
          {tr(LEGACY_CATEGORY_LABELS[plan.planCategory] || plan.planCategory)}
        </Badge>
      ),
    },
    {
      key: 'terms',
      header: tr('Thời hạn / Lượt AI'),
      align: 'left',
      compact: true,
      render: (plan) => (
        <span className="text-xs text-rp-text-2 whitespace-nowrap">
          {Number(plan.durationDays) > 0 ? trf('{0} ngày', { 0: plan.durationDays }) : tr('Theo lượt')}
          {' · '}
          {trf('{0} lượt AI', { 0: Number(plan.aiGradingQuota) || 0 })}
        </span>
      ),
    },
    {
      key: 'price',
      header: tr('Giá bán'),
      align: 'right',
      headerAlign: 'right',
      compact: true,
      render: (plan) => <span className="font-semibold tabular-nums text-rp-text">{formatVnd(plan.price)}</span>,
    },
    {
      key: 'paidPurchaseCount',
      header: tr('Đơn đã mua'),
      align: 'right',
      headerAlign: 'right',
      compact: true,
      render: (plan) => <span className="tabular-nums text-rp-text-2">{plan.paidPurchaseCount ?? 0}</span>,
    },
    {
      key: 'status',
      header: tr('Trạng thái'),
      align: 'center',
      headerAlign: 'center',
      compact: true,
      render: (plan) => (
        <AdminStatusBadge
          tone={plan.isActive ? 'warning' : 'neutral'}
          label={plan.isActive ? 'Đã ẩn khỏi trang mua mới' : 'Đã ngừng bán'}
        />
      ),
    },
  ], [tr, trf]);

  const activeLegacyCount = legacyPlans.filter((p) => p.isActive).length;

  return (
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1 pb-2" data-testid="admin-plan-groups">
      {groups.map((group) => {
        const open = !collapsed.has(group.key);
        const aiPack = isAiPackKind(group.kind);
        const Icon = PLAN_GROUP_ICONS[group.meta?.icon] ?? AI_CREDIT_ICON;
        const panelId = `plan-group-${group.key}`;
        const title = group.meta ? tr(group.meta.title) : (group.variants[0]?.name ?? group.key);
        const range = priceRangeLabel(group);
        const columns = buildColumnsForKind(group.kind);

        return (
          <Card key={group.key} padded={false} className="overflow-hidden" data-plan-group={group.key}>
            <div className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5">
              <button
                type="button"
                onClick={() => toggle(group.key)}
                aria-expanded={open}
                aria-controls={panelId}
                className="rp-focus flex min-w-0 flex-1 items-center gap-3 rounded-xl text-left"
              >
                <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-rp-brand-tint text-rp-brand-strong">
                  <Icon className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-[15px] font-bold text-rp-text">{title}</span>
                    <span className="text-xs font-medium tabular-nums text-rp-text-muted">· {trf('{0} lựa chọn', { 0: group.variants.length })}</span>
                    <AdminStatusBadge
                      tone={group.sellingCount > 0 ? 'success' : 'neutral'}
                      label={group.variants.length === 0
                        ? tr('Chưa có lựa chọn')
                        : group.sellingCount > 0
                          ? trf('{0}/{1} đang mở bán', { 0: group.sellingCount, 1: group.variants.length })
                          : tr('Đã ngừng bán')}
                    />
                  </span>
                  {group.meta?.description && (
                    <span className="mt-0.5 block truncate text-xs text-rp-text-muted">{tr(group.meta.description)}</span>
                  )}
                </span>
                {range && <span className="hidden shrink-0 text-sm font-bold tabular-nums text-rp-brand-strong sm:inline">{range}</span>}
                <ChevronDown
                  aria-hidden="true"
                  className={cx('h-4 w-4 shrink-0 text-rp-text-muted transition-transform duration-200 motion-reduce:transition-none', open && 'rotate-180')}
                />
              </button>
              <Button size="sm" variant="outline" icon={Plus} onClick={() => onCreateInGroup(group.kind)}>
                {aiPack ? tr('Thêm lựa chọn lượt AI') : tr('Thêm thời hạn')}
              </Button>
            </div>

            <Collapsible open={open} id={panelId}>
              {group.variants.length > 0 ? (
                <AdminDataTable
                  columns={columns}
                  rows={group.variants}
                  rowKey={(row) => row.id}
                  fillHeight={false}
                  stickyHeader={false}
                  scrollClassName=""
                  pageSize={50}
                  alwaysShowPagination={false}
                  minTableWidth="min-w-[680px]"
                  className="rounded-none! border-0! border-t! border-rp-line! shadow-none!"
                  rowActions={(plan) => (
                    <AdminRowActions>
                      <AdminIconAction kind="view" tooltip="Xem chi tiết" onClick={() => setDetailPlan(plan)} />
                      <AdminIconAction kind="edit" tone="brand" tooltip="Chỉnh sửa gói học" onClick={() => onEdit(plan)} />
                      <AdminIconAction
                        kind={plan.isActive ? 'lock' : 'unlock'}
                        tone={plan.isActive ? 'warning' : 'success'}
                        tooltip={plan.isActive ? 'Ngừng bán gói' : 'Mở bán trở lại'}
                        disabled={savingPlanId === plan.id}
                        onClick={() => onToggleSale(plan)}
                      />
                    </AdminRowActions>
                  )}
                />
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rp-line bg-rp-bg-2/40 px-4 py-3.5 text-xs sm:px-5">
                  <span className="text-rp-text-muted">
                    {aiPack
                      ? tr('Nhóm Gói AI chưa có lựa chọn số lượt nào. Hãy tạo các mức lượt AI dùng chung (ví dụ 20, 50, 100 lượt).')
                      : tr('Nhóm này chưa có lựa chọn thời hạn nào.')}
                  </span>
                  <Button size="sm" variant="primary" icon={Plus} onClick={() => onCreateInGroup(group.kind)}>
                    {aiPack ? tr('Thêm lựa chọn lượt AI') : tr('Thêm thời hạn')}
                  </Button>
                </div>
              )}
            </Collapsible>
          </Card>
        );
      })}

      {legacyPlans.length > 0 && (
        <Card padded={false} className="overflow-hidden border-dashed" data-testid="legacy-ai-plans-section">
          <div className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5">
            <button
              type="button"
              onClick={() => setLegacyOpen((prev) => !prev)}
              aria-expanded={legacyOpen}
              aria-controls="plan-group-legacy-ai"
              className="rp-focus flex min-w-0 flex-1 items-center gap-3 rounded-xl text-left"
            >
              <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-rp-muted text-rp-text-muted">
                <Archive className="h-5 w-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-[14.5px] font-bold text-rp-text">{tr('Gói AI cũ (bảo toàn lịch sử đơn hàng)')}</span>
                  <span className="text-xs font-medium tabular-nums text-rp-text-muted">· {trf('{0} gói', { 0: legacyPlans.length })}</span>
                  {activeLegacyCount > 0 && (
                    <AdminStatusBadge tone="warning" label={trf('{0} gói chưa ngừng bán', { 0: activeLegacyCount })} />
                  )}
                </span>
                <span className="mt-0.5 block truncate text-xs text-rp-text-muted">
                  {tr('Các gói Luyện nói, Luyện viết, Chấm AI và Lộ trình cũ đã được hợp nhất vào Gói AI và không còn mở bán trên trang Learner.')}
                </span>
              </span>
              <ChevronDown
                aria-hidden="true"
                className={cx('h-4 w-4 shrink-0 text-rp-text-muted transition-transform duration-200', legacyOpen && 'rotate-180')}
              />
            </button>
          </div>

          <Collapsible open={legacyOpen} id="plan-group-legacy-ai">
            <div className="border-t border-rp-line bg-rp-bg-2/40 px-4 py-3 sm:px-5">
              <Banner tone="info" className="mb-3">
                {tr('Dữ liệu gói cũ được giữ nguyên để bảo vệ lịch sử mua hàng và số dư lượt AI còn lại của học viên. Quản trị viên có thể ngừng bán nhưng không thể mở bán lại nhóm cũ.')}
              </Banner>
              <AdminDataTable
                columns={legacyColumns}
                rows={legacyPlans}
                rowKey={(row) => row.id}
                fillHeight={false}
                stickyHeader={false}
                scrollClassName=""
                pageSize={50}
                alwaysShowPagination={false}
                minTableWidth="min-w-[720px]"
                rowActions={(plan) => (
                  <AdminRowActions>
                    <AdminIconAction kind="view" tooltip="Xem chi tiết" onClick={() => setDetailPlan(plan)} />
                    {plan.isActive && (
                      <AdminIconAction
                        kind="lock"
                        tone="warning"
                        tooltip="Ngừng bán gói"
                        disabled={savingPlanId === plan.id}
                        onClick={() => onToggleSale(plan)}
                      />
                    )}
                  </AdminRowActions>
                )}
              />
            </div>
          </Collapsible>
        </Card>
      )}

      <PlanDetailModal plan={detailPlan} features={features} onClose={() => setDetailPlan(null)} />
    </div>
  );
}
