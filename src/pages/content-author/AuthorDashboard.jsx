import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { FilePlus2, FolderUp, Layers, List, X } from 'lucide-react';
import { api } from '@/api/client.js';
import { errorMessage as formatApiError } from '@/api/apiErrors.js';
import { ContentAuthorShell } from '@/layouts';
import {
  AlertDialog,
  Badge,
  Banner,
  Button,
  ContextualEmptyState,
  ContextualErrorState,
  CustomSelect,
  DataPanel,
  DataRefreshBoundary,
  Modal,
  PageContainer,
  SakuraLoader,
  SegmentedControl,
  UnifiedToolbar,
  notify,
  useDebouncedValue,
} from '@/components/ui';
import {
  AdminDataTable,
  AdminIconAction,
  AdminRowActions,
  AdminStatusBadge,
} from '@/features/admin/components/AdminPrimitives.jsx';
import AuthorPageHeaderCard from '@/features/content-author/components/AuthorPageHeaderCard.jsx';
import { useAuthorLookups } from '@/features/content-author/hooks/useAuthorLookups.js';
import { definitions } from '@/features/content-author/utils/contentDefinitions.js';
import { formatEntityTypeLabel, getContentStatusMeta } from '@/features/content-author/utils/contentStatusModel.js';
import {
  ContentForm,
  ContentPreviewPanel,
} from '@/pages/content-author/ManualContentPage.jsx';
import { useLocale } from '@/locales/locale.js';
import { formatVnDateTime } from '@/utils/vnDateTime.js';
import { invalidateSidebarCounters } from '@/features/sidebar-counters/api/sidebarCountersApi.js';

const STATUS_TABS = [
  { id: 'all', label: 'Tất cả' },
  { id: 'Rejected', label: 'Cần chỉnh sửa' },
  { id: 'Draft', label: 'Bản nháp' },
  { id: 'PendingReview', label: 'Chờ duyệt' },
  { id: 'Approved', label: 'Đã duyệt' },
];

function resolveGroupKey(item) {
  if (item.batchId) {
    return item.sourceFileName
      ? `batch:${item.batchId}:${item.sourceFileName}`
      : `batch:${item.batchId}`;
  }
  return item.sourceFileName ? `manual:${item.sourceFileName}` : 'manual:direct';
}

export default function AuthorDashboard() {
  const { tr, trf } = useLocale();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialStatus = searchParams.get('status') || 'all';

  const [statusFilter, setStatusFilter] = useState(
    STATUS_TABS.some((t) => t.id === initialStatus) ? initialStatus : 'all',
  );
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [levelFilter, setLevelFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState('recent');
  const [viewMode, setViewMode] = useState('flat');
  const [searchText, setSearchText] = useState('');
  const debouncedSearch = useDebouncedValue(searchText.trim().toLowerCase(), 250);

  const [previewTarget, setPreviewTarget] = useState(null);
  const [editTarget, setEditTarget] = useState(null);
  const [submitTarget, setSubmitTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const [lastUrlStatus, setLastUrlStatus] = useState(initialStatus);
  if (initialStatus !== lastUrlStatus) {
    setLastUrlStatus(initialStatus);
    setStatusFilter(STATUS_TABS.some((t) => t.id === initialStatus) ? initialStatus : 'all');
  }

  const { lookups, levels, levelById } = useAuthorLookups();

  const mineQuery = useQuery({
    queryKey: ['content-approvals-mine'],
    queryFn: async () => {
      const response = await api.get('/content-approvals/mine');
      return Array.isArray(response) ? response : response?.result || [];
    },
  });

  const activeDetailId = previewTarget?.targetEntityId || editTarget?.targetEntityId || null;
  const detailQuery = useQuery({
    queryKey: ['manual-content-detail', activeDetailId],
    queryFn: () => api.get(`/content-author/manual/items/detail/${activeDetailId}`),
    enabled: Boolean(activeDetailId),
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['content-approvals-mine'] });
    queryClient.invalidateQueries({ queryKey: ['manual-content-items'] });
    queryClient.invalidateQueries({ queryKey: ['manual-content-lookups'] });
    queryClient.invalidateQueries({ queryKey: ['author-import-batches'] });
    invalidateSidebarCounters(queryClient);
  };

  const saveEdit = useMutation({
    mutationFn: (payload) =>
      api.put(
        `/content-author/manual/items/${editTarget.entityType}/${editTarget.targetEntityId}`,
        payload,
      ),
    onSuccess: () => {
      invalidateAll();
      queryClient.invalidateQueries({ queryKey: ['manual-content-detail', editTarget?.targetEntityId] });
      notify.success(tr('Đã cập nhật học liệu.'), { key: 'author-dash-save', replace: true });
      setEditTarget(null);
    },
    onError: (err) => notify.apiError(err, tr('Không lưu được chỉnh sửa'), { key: 'author-dash-save', replace: true }),
  });

  const saveAndSubmitEdit = useMutation({
    mutationFn: async (payload) => {
      const targetType = editTarget.entityType;
      const targetId = editTarget.targetEntityId;
      await api.put(`/content-author/manual/items/${targetType}/${targetId}`, payload);
      await api.post(`/content-author/manual/items/${targetId}/submit`, {});
      return targetId;
    },
    onSuccess: () => {
      invalidateAll();
      notify.success(tr('Đã lưu và gửi Quản trị viên duyệt.'), { key: 'author-dash-submit', replace: true });
      setEditTarget(null);
    },
    onError: (err) => notify.apiError(err, tr('Không gửi duyệt được mục này'), { key: 'author-dash-submit', replace: true }),
  });

  const submitItem = useMutation({
    mutationFn: (id) => api.post(`/content-author/manual/items/${id}/submit`, {}),
    onSuccess: () => {
      invalidateAll();
      setSubmitTarget(null);
      notify.success(tr('Đã gửi mục nội dung cho Quản trị viên duyệt.'), { key: 'author-dash-send', replace: true });
    },
    onError: (err) => notify.apiError(err, tr('Chưa thể gửi duyệt mục này'), { key: 'author-dash-send', replace: true }),
  });

  const deleteItem = useMutation({
    mutationFn: (id) => api.delete(`/content-author/manual/items/${id}`),
    onSuccess: () => {
      invalidateAll();
      setDeleteTarget(null);
      notify.success(tr('Đã xóa bản nháp.'), { key: 'author-dash-delete', replace: true });
    },
    onError: (err) => notify.apiError(err, tr('Không thể xóa mục này'), { key: 'author-dash-delete', replace: true }),
  });

  const items = useMemo(() => mineQuery.data || [], [mineQuery.data]);

  const counts = useMemo(() => {
    const tally = { all: items.length, Rejected: 0, Draft: 0, PendingReview: 0, Approved: 0 };
    items.forEach((item) => {
      if (item.status === 'ChangesRequested' || item.status === 'Rejected') tally.Rejected += 1;
      else if (Object.hasOwn(tally, item.status)) tally[item.status] += 1;
    });
    return tally;
  }, [items]);

  const entityTypesPresent = useMemo(() => {
    const present = new Set(items.map((item) => item.entityType).filter(Boolean));
    return Object.keys(definitions).filter((k) => present.has(k));
  }, [items]);

  const filteredItems = useMemo(() => {
    const list = items.filter((item) => {
      if (statusFilter === 'Rejected') {
        if (item.status !== 'Rejected' && item.status !== 'ChangesRequested') return false;
      } else if (statusFilter !== 'all' && item.status !== statusFilter) {
        return false;
      }
      if (typeFilter !== 'ALL' && item.entityType !== typeFilter) return false;
      if (levelFilter !== 'ALL' && String(item.certificateLevelId || '') !== levelFilter) return false;
      if (!debouncedSearch) return true;
      const haystack = `${item.rowKey || ''} ${item.sourceFileName || ''} ${item.reviewNote || ''}`.toLowerCase();
      return haystack.includes(debouncedSearch);
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'name') {
        return String(a.rowKey || '').localeCompare(String(b.rowKey || ''), 'vi');
      }
      const ta = new Date(a.updatedAt || a.submittedAt || 0).getTime();
      const tb = new Date(b.updatedAt || b.submittedAt || 0).getTime();
      return sortBy === 'oldest' ? ta - tb : tb - ta;
    });
  }, [items, statusFilter, typeFilter, levelFilter, debouncedSearch, sortBy]);

  const groupedBatches = useMemo(() => {
    const groups = new Map();
    filteredItems.forEach((item) => {
      const key = resolveGroupKey(item);
      if (!groups.has(key)) {
        groups.set(key, {
          key,
          batchId: item.batchId,
          sourceFileName: item.sourceFileName,
          items: [],
        });
      }
      groups.get(key).items.push(item);
    });
    return Array.from(groups.values());
  }, [filteredItems]);

  const hasFilters = statusFilter !== 'all' || typeFilter !== 'ALL' || levelFilter !== 'ALL' || searchText.trim() !== '';

  const resetFilters = () => {
    setStatusFilter('all');
    setTypeFilter('ALL');
    setLevelFilter('ALL');
    setSearchText('');
    setSearchParams({});
  };

  const handleStatusChange = (id) => {
    setStatusFilter(id);
    const next = new URLSearchParams(searchParams);
    if (id === 'all') next.delete('status');
    else next.set('status', id);
    setSearchParams(next, { replace: true });
  };

  const columns = [
    {
      key: 'rowKey',
      header: tr('Tên học liệu'),
      align: 'left',
      render: (row) => (
        <div className="min-w-0 max-w-[380px] space-y-1">
          <p title={row.rowKey || ''} className="rp-jp truncate font-semibold text-rp-text">{row.rowKey || '—'}</p>
          {(row.status === 'Rejected' || row.status === 'ChangesRequested') && row.reviewNote && (
            <p className="line-clamp-2 rounded-lg border border-rp-danger-line bg-rp-danger-bg px-2 py-1 text-xs text-rp-danger">
              {tr('Góp ý')}: {row.reviewNote}
            </p>
          )}
          {row.sourceFileName && (
            <p title={row.sourceFileName} className="truncate text-xs text-rp-text-muted">{row.sourceFileName}</p>
          )}
        </div>
      ),
    },
    {
      key: 'entityType',
      header: tr('Loại'),
      align: 'center',
      compact: true,
      render: (row) => (
        <Badge tone="brand" size="sm" icon={false}>
          {formatEntityTypeLabel(row.entityType, tr)}
        </Badge>
      ),
    },
    {
      key: 'level',
      header: tr('Cấp độ'),
      align: 'center',
      compact: true,
      render: (row) => {
        const code = row.certificateLevelCode || levelById.get(Number(row.certificateLevelId))?.code;
        return code ? <Badge tone="neutral" size="sm" icon={false}>{code}</Badge> : <span className="text-xs text-rp-text-muted">—</span>;
      },
    },
    {
      key: 'status',
      header: tr('Trạng thái'),
      align: 'center',
      compact: true,
      render: (row) => {
        const meta = getContentStatusMeta(row.status);
        return <AdminStatusBadge tone={meta.tone} label={meta.label} />;
      },
    },
    {
      key: 'updatedAt',
      header: tr('Cập nhật'),
      align: 'center',
      compact: true,
      render: (row) => (
        <span className="whitespace-nowrap text-xs text-rp-text-2">
          {formatVnDateTime(row.updatedAt || row.submittedAt)}
        </span>
      ),
    },
  ];

  const renderRowActions = (row) => {
    const editable = Boolean(row.targetEntityId) && row.status !== 'PendingReview';
    const canModify = Boolean(row.targetEntityId) && (row.status === 'Draft' || row.status === 'Rejected' || row.status === 'ChangesRequested');
    return (
      <AdminRowActions>
        {row.targetEntityId && (
          <AdminIconAction
            kind="view"
            tooltip="Xem trước"
            onClick={() => setPreviewTarget(row)}
          />
        )}
        {editable && (
          <AdminIconAction
            kind="edit"
            tone="brand"
            tooltip={row.status === 'Rejected' || row.status === 'ChangesRequested' ? 'Sửa & gửi lại' : 'Chỉnh sửa'}
            onClick={() => setEditTarget(row)}
          />
        )}
        {canModify && (
          <>
            <AdminIconAction
              kind="send"
              tone="success"
              tooltip="Gửi Quản trị viên duyệt"
              onClick={() => setSubmitTarget(row)}
            />
            <AdminIconAction
              kind="delete"
              tone="danger"
              tooltip="Xóa bản nháp"
              onClick={() => setDeleteTarget(row)}
            />
          </>
        )}
      </AdminRowActions>
    );
  };

  const resetPageKey = `${statusFilter}|${typeFilter}|${levelFilter}|${debouncedSearch}|${sortBy}`;

  return (
    <ContentAuthorShell breadcrumb={tr('Nội dung của tôi')}>
      <PageContainer as="div" data-page="author-dashboard" width="default" className="space-y-4 sm:space-y-5">
        <AuthorPageHeaderCard
          feature="overview"
          eyebrow="Quản lý sản xuất học liệu"
          title="Nội dung của tôi"
          description="Theo dõi toàn bộ bài học, từ vựng, Hán tự, ngữ pháp và đề thi theo trạng thái kiểm duyệt."
          actions={
            <>
              <Button variant="secondary" icon={FolderUp} onClick={() => navigate('/bulk-import/')}>
                {tr('Nhập học liệu')}
              </Button>
              <Button variant="primary" icon={FilePlus2} onClick={() => navigate('/content-manual/')}>
                {tr('Soạn nội dung')}
              </Button>
            </>
          }
        />

        {counts.Rejected > 0 && statusFilter !== 'Rejected' && (
          <Banner
            tone="danger"
            title={trf('Có {0} mục cần rà soát lại theo góp ý của Quản trị viên', { 0: counts.Rejected })}
            actions={
              <Button size="sm" variant="outline" onClick={() => handleStatusChange('Rejected')}>
                {tr('Lọc mục cần sửa')}
              </Button>
            }
          >
            {tr('Mở trực tiếp từng mục ở đây để đọc góp ý, chỉnh sửa và gửi duyệt lại.')}
          </Banner>
        )}

        {mineQuery.isSuccess && items.length > 0 && (
          <UnifiedToolbar
            tabs={{
              label: tr('Lọc theo trạng thái'),
              value: statusFilter,
              onChange: handleStatusChange,
              tabs: STATUS_TABS.map((tab) => ({
                value: tab.id,
                label: tr(tab.label),
                count: counts[tab.id] || 0,
              })),
            }}
            search={{
              value: searchText,
              onChange: (e) => setSearchText(e.target.value),
              onClear: () => setSearchText(''),
              placeholder: 'Tìm tên mục, tệp, góp ý…',
              ariaLabel: 'Tìm kiếm nội dung',
              className: 'sm:max-w-[205px] xl:max-w-[220px]',
            }}
            filters={
              <>
                <CustomSelect
                  fitContent
                  size="md"
                  value={typeFilter}
                  aria-label={tr('Loại học liệu')}
                  onChange={setTypeFilter}
                  options={[
                    { value: 'ALL', label: tr('Tất cả') },
                    ...(entityTypesPresent.length > 0 ? entityTypesPresent : Object.keys(definitions)).map((key) => ({
                      value: key,
                      label: formatEntityTypeLabel(key, tr),
                    })),
                  ]}
                />

                <CustomSelect
                  fitContent
                  size="md"
                  value={levelFilter}
                  aria-label={tr('Cấp độ')}
                  onChange={setLevelFilter}
                  options={[
                    { value: 'ALL', label: tr('Tất cả') },
                    ...levels.map((lvl) => ({
                      value: String(lvl.id),
                      label: lvl.code,
                    })),
                  ]}
                />

                <CustomSelect
                  fitContent
                  size="md"
                  value={sortBy}
                  aria-label={tr('Sắp xếp')}
                  onChange={setSortBy}
                  options={[
                    { value: 'recent', label: tr('Mới cập nhật') },
                    { value: 'name', label: tr('Tên A–Z') },
                    { value: 'oldest', label: tr('Cũ nhất') },
                  ]}
                />
              </>
            }
            actions={
              <>
                {hasFilters && (
                  <Button variant="ghost" size="md" icon={X} onClick={resetFilters}>
                    {tr('Xóa bộ lọc')}
                  </Button>
                )}
                <SegmentedControl
                  size="md"
                  label={tr('Kiểu hiển thị')}
                  value={viewMode}
                  onChange={setViewMode}
                  options={[
                    { value: 'flat', label: 'Danh sách', icon: List },
                    { value: 'grouped', label: 'Theo lô', icon: Layers },
                  ]}
                />
              </>
            }
            refresh={{
              onRefresh: () => mineQuery.refetch({ cancelRefetch: true }),
              refreshing: mineQuery.isFetching && !mineQuery.isPending,
              disabled: mineQuery.isPending,
            }}
          />
        )}

        <DataRefreshBoundary
          query={mineQuery}
          hasData={items.length > 0}
          context="lesson"
          loadingLabel={tr('Đang tải nội dung của bạn…')}
          errorTitle={tr('Chưa tải được danh sách nội dung')}
        >
          {filteredItems.length === 0 ? (
            <ContextualEmptyState
              variant={items.length > 0 && hasFilters ? 'search' : 'default'}
              illustration={items.length > 0 && hasFilters ? 'search' : 'book'}
              title={items.length > 0 && hasFilters ? tr('Không có mục nào khớp bộ lọc') : tr('Chưa có học liệu nào')}
              description={
                items.length > 0 && hasFilters
                  ? tr('Thử đổi trạng thái, cấp độ hoặc xóa bộ lọc để xem toàn bộ mục của bạn.')
                  : tr('Bắt đầu tạo bài học, từ vựng hoặc nhập gói học liệu mới để gửi duyệt.')
              }
              action={
                items.length > 0 && hasFilters ? (
                  <Button variant="outline" onClick={resetFilters}>
                    {tr('Xóa bộ lọc')}
                  </Button>
                ) : (
                  <Button variant="primary" icon={FilePlus2} onClick={() => navigate('/content-manual/')}>
                    {tr('Soạn nội dung mới')}
                  </Button>
                )
              }
            />
          ) : viewMode === 'flat' ? (
            <AdminDataTable
              columns={columns}
              rows={filteredItems}
              keyField="id"
              resetPageKey={resetPageKey}
              itemLabel="mục"
              rowActions={renderRowActions}
            />
          ) : (
            <div className="space-y-4">
              {groupedBatches.map((group) => (
                <DataPanel
                  key={group.key}
                  scrollable={false}
                  title={
                    group.batchId
                      ? trf('Lô #{0} · {1}', { 0: group.batchId, 1: group.sourceFileName || tr('Nhập hàng loạt') })
                      : group.sourceFileName || tr('Soạn thủ công')
                  }
                  description={trf('{0} mục nội dung', { 0: group.items.length })}
                  actions={
                    group.batchId ? (
                      <Link
                        to={`/bulk-import/?view=history&batchId=${group.batchId}`}
                        className="rp-link text-xs font-semibold text-rp-brand-strong"
                      >
                        {tr('Mở chi tiết lô')} →
                      </Link>
                    ) : null
                  }
                >
                  <div className="divide-y divide-rp-line">
                    {group.items.map((item) => {
                      const code = item.certificateLevelCode || levelById.get(Number(item.certificateLevelId))?.code;
                      const meta = getContentStatusMeta(item.status);
                      return (
                        <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rp-jp font-semibold text-rp-text">{item.rowKey || '—'}</span>
                              <Badge tone="brand" size="sm" icon={false}>
                                {formatEntityTypeLabel(item.entityType, tr)}
                              </Badge>
                              {code && <Badge tone="neutral" size="sm" icon={false}>{code}</Badge>}
                              <AdminStatusBadge tone={meta.tone} label={meta.label} />
                            </div>
                            {(item.status === 'Rejected' || item.status === 'ChangesRequested') && item.reviewNote && (
                              <p className="text-xs text-rp-danger">{tr('Góp ý')}: {item.reviewNote}</p>
                            )}
                          </div>
                          {renderRowActions(item)}
                        </div>
                      );
                    })}
                  </div>
                </DataPanel>
              ))}
            </div>
          )}
        </DataRefreshBoundary>

        {/* Preview Modal */}
        <Modal
          variant="detail"
          open={Boolean(previewTarget)}
          onClose={() => setPreviewTarget(null)}
          title={previewTarget ? `${tr('Xem trước')}: ${previewTarget.rowKey}` : ''}
          size="lg"
          footer={
            previewTarget && previewTarget.status !== 'PendingReview' ? (
              <div className="flex justify-end gap-2">
                <Button
                  variant="primary"
                  onClick={() => {
                    const next = previewTarget;
                    setPreviewTarget(null);
                    setEditTarget(next);
                  }}
                >
                  {tr('Chỉnh sửa')}
                </Button>
              </div>
            ) : null
          }
        >
          {detailQuery.isPending ? (
            <SakuraLoader variant="section" context="lesson" delay={120} />
          ) : detailQuery.isError ? (
            <ContextualErrorState
              compact
              error={detailQuery.error}
              title={tr('Chưa tải được bản xem trước')}
              onRetry={() => detailQuery.refetch()}
            />
          ) : detailQuery.data && previewTarget ? (
            <ContentPreviewPanel
              type={previewTarget.entityType}
              data={detailQuery.data}
              lookups={lookups}
            />
          ) : null}
        </Modal>

        {/* Edit Modal */}
        <Modal
          variant="workspace"
          open={Boolean(editTarget)}
          onClose={() => setEditTarget(null)}
          title={editTarget ? `${tr('Chỉnh sửa')}: ${editTarget.rowKey}` : ''}
          size="xl"
        >
          {editTarget && (detailQuery.isPending ? (
            <SakuraLoader variant="section" context="lesson" delay={120} />
          ) : detailQuery.isError ? (
            <ContextualErrorState
              compact
              error={detailQuery.error}
              title={tr('Không tải được chi tiết mục cần sửa')}
              description={formatApiError(detailQuery.error)}
              onRetry={() => detailQuery.refetch()}
            />
          ) : detailQuery.data ? (
            <ContentForm
              key={editTarget.targetEntityId}
              type={editTarget.entityType}
              record={{
                id: editTarget.targetEntityId,
                entityType: editTarget.entityType,
                rowKey: editTarget.rowKey,
                status: editTarget.status,
                reviewNote: editTarget.reviewNote,
              }}
              initial={detailQuery.data}
              lookups={lookups}
              save={saveEdit}
              saveAndSubmit={saveAndSubmitEdit}
              close={() => setEditTarget(null)}
            />
          ) : null)}
        </Modal>

        <AlertDialog
          open={Boolean(submitTarget)}
          onClose={() => setSubmitTarget(null)}
          onConfirm={() => submitTarget?.targetEntityId && submitItem.mutate(submitTarget.targetEntityId)}
          loading={submitItem.isPending}
          tone="success"
          title={tr('Gửi Quản trị viên kiểm duyệt?')}
          description={submitTarget ? trf('Mục "{0}" sẽ chuyển sang trạng thái Chờ duyệt.', { 0: submitTarget.rowKey }) : ''}
          confirmLabel={tr('Gửi duyệt')}
          cancelLabel={tr('Quay lại')}
        />

        <AlertDialog
          open={Boolean(deleteTarget)}
          onClose={() => setDeleteTarget(null)}
          onConfirm={() => deleteTarget?.targetEntityId && deleteItem.mutate(deleteTarget.targetEntityId)}
          loading={deleteItem.isPending}
          tone="danger"
          title={tr('Xóa bản nháp này?')}
          description={deleteTarget ? trf('Bản nháp "{0}" sẽ bị xóa khỏi danh sách và không thể khôi phục.', { 0: deleteTarget.rowKey }) : ''}
          confirmLabel={tr('Xóa bản nháp')}
          cancelLabel={tr('Giữ lại')}
        />
      </PageContainer>
    </ContentAuthorShell>
  );
}
