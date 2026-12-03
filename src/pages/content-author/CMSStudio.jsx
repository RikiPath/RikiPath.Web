import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Clock3,
  ExternalLink,
  FileSpreadsheet,
  Layers,
  Plus,
} from 'lucide-react';
import { api } from '@/api/client.js';
import { useAuth } from '@/app/auth/authContext.js';
import { ContentAuthorShell } from '@/layouts';
import {
  Badge,
  Banner,
  Button,
  Card,
  ContextualEmptyState,
  ContextualErrorState,
  Modal,
  OverlayCard,
  PageContainer,
  RowActions,
  SakuraLoader,
  UnifiedToolbar,
} from '@/components/ui';
import { AdminStatusBadge } from '@/features/admin/components/AdminPrimitives.jsx';
import { ContentPreviewPanel } from '@/features/content-author/components/ManualContentForm.jsx';
import { useAuthorLookups } from '@/features/content-author/hooks/useAuthorLookups.js';
import {
  formatContentTypeLabel,
  formatDisplayTitle,
  getAuthorStatusMeta,
  isAuthorApprovedStatus,
  isAuthorNeedsRevisionStatus,
  isAuthorPendingStatus,
  resolveAuthorEditRoute,
} from '@/features/content-author/utils/authorStatus.js';
import { normalizeKeys } from '@/features/content-author/utils/contentModel.js';
import { useLocale } from '@/locales/locale.js';
import { formatVnDateTime } from '@/utils/vnDateTime.js';

const QUICK_ACTIONS = [
  { to: '/lesson-cms/', label: 'Bài học', icon: BookOpen },
  { to: '/srs-templates/', label: 'Thẻ ôn tập', icon: Layers },
  { to: '/practice-builder/', label: 'Bộ đề luyện tập', icon: ClipboardList },
  { to: '/bulk-import/', label: 'Nhập hàng loạt', icon: FileSpreadsheet },
];

export default function CMSStudio() {
  const { tr, trf } = useLocale();
  const navigate = useNavigate();
  const { user } = useAuth();
  const userId = user?.userId ?? user?.id;
  const { lookups, levelById } = useAuthorLookups();
  const [selectedItem, setSelectedItem] = useState(null);

  const mineQuery = useQuery({
    queryKey: ['content-approvals-mine'],
    queryFn: async () => {
      const response = await api.get('/content-approvals/mine');
      return Array.isArray(response) ? response : response?.result || [];
    },
  });

  const studioRequestId = selectedItem?.id ?? selectedItem?.targetEntityId;
  const canFetchManualDetail = Boolean(
    studioRequestId &&
      ['Vocabulary', 'Kanji', 'Grammar', 'Lesson', 'PracticeExercise'].includes(selectedItem?.entityType),
  );

  const detailQuery = useQuery({
    queryKey: ['manual-content-detail', userId, studioRequestId],
    queryFn: async () =>
      normalizeKeys((await api.get(`/content-author/manual/items/detail/${studioRequestId}`)).result),
    enabled: canFetchManualDetail,
  });

  const stats = useMemo(() => {
    const items = mineQuery.data || [];
    return {
      pending: items.filter((item) => isAuthorPendingStatus(item.status)).length,
      needsRevision: items.filter((item) => isAuthorNeedsRevisionStatus(item.status)).length,
      approved: items.filter((item) => isAuthorApprovedStatus(item.status)).length,
    };
  }, [mineQuery.data]);

  const actionableItems = useMemo(() => {
    const items = mineQuery.data || [];
    return [...items]
      .filter((item) => isAuthorNeedsRevisionStatus(item.status) || isAuthorPendingStatus(item.status))
      .sort((a, b) => {
        const score = (row) => (isAuthorNeedsRevisionStatus(row.status) ? 0 : 1);
        const diff = score(a) - score(b);
        if (diff !== 0) return diff;
        return new Date(b.updatedAt || b.submittedAt || 0) - new Date(a.updatedAt || a.submittedAt || 0);
      })
      .slice(0, 6);
  }, [mineQuery.data]);

  const displayName = user?.fullName || user?.userName || tr('Người biên soạn');

  return (
    <ContentAuthorShell breadcrumb={tr('Tổng quan')}>
      <PageContainer as="div" data-page="content-studio" width="default" className="space-y-5">
        <h1 className="sr-only">{tr('Tổng quan biên soạn học liệu')}</h1>

        <UnifiedToolbar
          ariaLabel={tr('Tổng quan')}
          left={
            <span className="text-sm font-semibold text-rp-text">
              {trf('Xin chào, {0}', { 0: displayName })}
            </span>
          }
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" size="md" onClick={() => navigate('/author-dashboard/')}>
                {tr('Nội dung của tôi')}
              </Button>
              <Button variant="primary" size="md" icon={Plus} onClick={() => navigate('/lesson-cms/')}>
                {tr('Tạo bài học')}
              </Button>
            </div>
          }
          refresh={{
            onRefresh: () => mineQuery.refetch({ cancelRefetch: true }),
            refreshing: mineQuery.isFetching && !mineQuery.isPending,
          }}
        />

        {/* Quick 4-item Creation Strip */}
        <section aria-label={tr('Lối tắt thao tác')} className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {QUICK_ACTIONS.map((action) => {
            const ActionIcon = action.icon;
            return (
              <Button
                key={action.to}
                type="button"
                variant="outline"
                className="h-auto justify-start gap-2.5 rounded-xl bg-rp-surface px-3.5 py-3 text-left"
                icon={ActionIcon}
                onClick={() => navigate(action.to)}
              >
                <span className="truncate font-semibold text-rp-text">{tr(action.label)}</span>
              </Button>
            );
          })}
        </section>

        {/* Real Actionable KPI Cards (rendered after data resolves) */}
        {mineQuery.isSuccess && (
          <section aria-label={tr('Tổng hợp tiến độ')} className="grid gap-3 sm:grid-cols-3">
            {[
              {
                key: 'NeedsRevision',
                label: tr('Cần chỉnh sửa'),
                count: stats.needsRevision,
                icon: AlertCircle,
                toneClass: 'bg-rp-danger-bg text-rp-danger',
                to: '/author-dashboard/?status=ChangesRequested',
              },
              {
                key: 'PendingReview',
                label: tr('Chờ duyệt'),
                count: stats.pending,
                icon: Clock3,
                toneClass: 'bg-rp-warning-bg text-rp-warning',
                to: '/author-dashboard/?status=PendingReview',
              },
              {
                key: 'Approved',
                label: tr('Đã duyệt'),
                count: stats.approved,
                icon: CheckCircle2,
                toneClass: 'bg-rp-success-bg text-rp-success',
                to: '/author-dashboard/?status=Approved',
              },
            ].map((stat) => {
              const IconComp = stat.icon;
              return (
                <Card
                  key={stat.key}
                  className="flex cursor-pointer items-center justify-between gap-3 p-4 transition-colors hover:border-rp-brand-border"
                  onClick={() => navigate(stat.to)}
                >
                  <div>
                    <p className="text-xs font-medium text-rp-text-muted">{stat.label}</p>
                    <p className="mt-1 text-2xl font-bold tabular-nums text-rp-text">{stat.count}</p>
                  </div>
                  <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${stat.toneClass}`}>
                    <IconComp className="h-5 w-5" />
                  </span>
                </Card>
              );
            })}
          </section>
        )}

        {mineQuery.isSuccess && stats.needsRevision > 0 && (
          <Banner
            tone="danger"
            title={trf('Bạn có {0} mục cần chỉnh sửa theo phản hồi của Quản trị viên', { 0: stats.needsRevision })}
            actions={
              <Button size="sm" variant="outline" onClick={() => navigate('/author-dashboard/?status=ChangesRequested')}>
                {tr('Xem & chỉnh sửa')}
              </Button>
            }
          >
            {tr('Mở từng mục để đọc góp ý chi tiết, cập nhật nội dung và gửi lại xét duyệt.')}
          </Banner>
        )}

        {/* Actionable Queue */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-rp-text">{tr('Cần xử lý gần đây')}</h2>
              <p className="text-xs text-rp-text-muted">
                {tr('Ưu tiên hiển thị các mục cần chỉnh sửa và nội dung đang chờ Quản trị viên xét duyệt.')}
              </p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => navigate('/author-dashboard/')}>
              {tr('Xem tất cả')} →
            </Button>
          </div>

          {mineQuery.isPending ? (
            <SakuraLoader variant="section" context="lesson" delay={150} />
          ) : mineQuery.isError ? (
            <ContextualErrorState
              compact
              error={mineQuery.error}
              title={tr('Chưa tải được danh sách công việc')}
              onRetry={() => mineQuery.refetch()}
              retrying={mineQuery.isFetching}
            />
          ) : actionableItems.length === 0 ? (
            <ContextualEmptyState
              variant="compact"
              illustration="done"
              title={tr('Không có mục nào đang chờ xử lý')}
              description={tr('Mọi nội dung bạn gửi đều đã hoàn tất hoặc chưa có yêu cầu mới.')}
              action={
                <Button variant="primary" icon={Plus} onClick={() => navigate('/lesson-cms/')}>
                  {tr('Tạo bài học mới')}
                </Button>
              }
            />
          ) : (
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {actionableItems.map((item) => {
                const levelCode = item.certificateLevelCode || levelById.get(Number(item.certificateLevelId))?.code;
                const statusMeta = getAuthorStatusMeta(item.status);
                const needsRevision = isAuthorNeedsRevisionStatus(item.status);
                return (
                  <Card key={item.id} className="flex flex-col justify-between gap-3 p-4">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge tone="brand" size="sm" icon={false}>
                            {formatContentTypeLabel(item.entityType, tr)}
                          </Badge>
                          {levelCode && <Badge tone="neutral" size="sm" icon={false}>{levelCode}</Badge>}
                        </div>
                        <AdminStatusBadge tone={statusMeta.tone} label={tr(statusMeta.label)} />
                      </div>
                      <h3 className="rp-jp line-clamp-1 text-sm font-semibold text-rp-text">
                        {formatDisplayTitle(item.rowKey, tr)}
                      </h3>
                      {item.reviewNote && (
                        <p className="text-xs font-medium text-rp-danger">
                          {tr('Có phản hồi từ Quản trị viên')}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 border-t border-rp-line pt-2.5 text-xs text-rp-text-muted">
                      <span>{formatVnDateTime(item.updatedAt || item.submittedAt)}</span>
                      <RowActions
                        items={[
                          {
                            key: 'view',
                            kind: 'view',
                            tooltip: tr('Xem chi tiết'),
                            onClick: () => setSelectedItem(item),
                          },
                          ...(needsRevision
                            ? [
                                {
                                  key: 'edit',
                                  kind: 'edit',
                                  tooltip: tr('Chỉnh sửa'),
                                  tone: 'warning',
                                  onClick: () => navigate(resolveAuthorEditRoute(item)),
                                },
                              ]
                            : []),
                        ]}
                      />
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </section>
      </PageContainer>

      <Modal
        variant="detail"
        open={Boolean(selectedItem)}
        onClose={() => setSelectedItem(null)}
        size="lg"
        title={selectedItem ? formatDisplayTitle(selectedItem.rowKey, tr) : ''}
        titleBadge={
          selectedItem ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone="brand" size="sm" icon={false}>
                {formatContentTypeLabel(selectedItem.entityType, tr)}
              </Badge>
              <AdminStatusBadge
                tone={getAuthorStatusMeta(selectedItem.status).tone}
                label={tr(getAuthorStatusMeta(selectedItem.status).label)}
              />
            </div>
          ) : null
        }
        footer={
          selectedItem && (
            <div className="flex w-full flex-wrap items-center justify-end gap-2">
              {selectedItem.status !== 'PendingReview' && (
                <Button
                  variant="primary"
                  icon={ExternalLink}
                  onClick={() => {
                    const dest = resolveAuthorEditRoute(selectedItem);
                    setSelectedItem(null);
                    navigate(dest);
                  }}
                >
                  {isAuthorNeedsRevisionStatus(selectedItem.status) ? tr('Chỉnh sửa & gửi lại') : tr('Mở trang quản lý')}
                </Button>
              )}
              <Button variant="secondary" onClick={() => setSelectedItem(null)}>
                {tr('Đóng')}
              </Button>
            </div>
          )
        }
      >
        {selectedItem && (
          <div className="space-y-4">
            <OverlayCard className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <AdminStatusBadge
                  tone={getAuthorStatusMeta(selectedItem.status).tone}
                  label={tr(getAuthorStatusMeta(selectedItem.status).label)}
                />
                {selectedItem.updatedAt && (
                  <span className="text-xs text-rp-text-muted">
                    {tr('Cập nhật')}: {formatVnDateTime(selectedItem.updatedAt)}
                  </span>
                )}
              </div>
              {selectedItem.reviewNote && (
                <Banner
                  tone={isAuthorNeedsRevisionStatus(selectedItem.status) ? 'danger' : 'info'}
                  title={tr('Phản hồi từ Quản trị viên')}
                >
                  {selectedItem.reviewNote}
                </Banner>
              )}
            </OverlayCard>

            {canFetchManualDetail && (
              detailQuery.isPending ? (
                <SakuraLoader variant="section" context="lesson" delay={120} />
              ) : detailQuery.isError ? (
                <ContextualErrorState
                  compact
                  error={detailQuery.error}
                  title={tr('Chưa tải được chi tiết nội dung')}
                  onRetry={() => detailQuery.refetch()}
                />
              ) : detailQuery.data && lookups ? (
                <ContentPreviewPanel
                  type={selectedItem.entityType}
                  data={detailQuery.data}
                  lookups={lookups}
                />
              ) : null
            )}
          </div>
        )}
      </Modal>
    </ContentAuthorShell>
  );
}
