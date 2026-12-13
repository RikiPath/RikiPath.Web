import { useId, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Eye,
  FileSpreadsheet,
  Pencil,
  Search,
  Send,
} from 'lucide-react';
import { api } from '@/api/client.js';
import {
  CONTENT_IMPORT_TYPES,
  getAuthorImportBatch,
  getAuthorImportBatches,
  publishAdminImportBatch,
  submitAuthorImportBatch,
} from '@/features/content-author/api/contentImportApi.js';
import { invalidateAdminDomains } from '@/features/admin/api/adminQueryKeys.js';
import {
  ContentForm,
  ContentPreviewPanel,
} from '@/features/content-author/components/ManualContentForm.jsx';
import { useAuthorLookups } from '@/features/content-author/hooks/useAuthorLookups.js';
import { useAuth } from '@/app/auth/authContext.js';
import { ContentAuthorShell } from '@/layouts';
import {
  ActiveFilterBar,
  AlertDialog,
  Badge,
  Banner,
  Button,
  ContextualEmptyState,
  ContextualErrorState,
  DataRefreshBoundary,
  FilterChip,
  FilterPopover,
  FilterPopoverSection,
  Modal,
  RowActions,
  SakuraLoader,
  UnifiedToolbar,
  confirmAction,
  notify,
} from '@/components/ui';
import { AdminDataTable, AdminStatusBadge, AdminWorkspace } from '@/features/admin/components/AdminPrimitives.jsx';
import {
  formatContentTypeLabel,
  formatDisplayTitle,
  getAuthorStatusMeta,
  isAuthorNeedsRevisionStatus,
  matchesAuthorStatusFilter,
} from '@/features/content-author/utils/authorStatus.js';
import { invalidateSidebarCounters } from '@/features/sidebar-counters/api/sidebarCountersApi.js';
import { normalizeKeys } from '@/features/content-author/utils/contentModel.js';
import { useLocale } from '@/locales/locale.js';
import { formatVnDateTime } from '@/utils/vnDateTime.js';

const endpoint = '/content-author/manual';

function BatchContents({ batchId, batch, userId, importPath, onBack }) {
  const { tr, trf } = useLocale();
  const { hasAnyRole } = useAuth();
  const isAdmin = hasAnyRole(['Admin']);
  const navigate = useNavigate();
  const formId = useId();
  const [modalState, setModalState] = useState(null); // { item, mode: 'detail' | 'edit' }
  const [editPreviewMode, setEditPreviewMode] = useState(false);
  const [formDirty, setFormDirty] = useState(false);
  const [type, setType] = useState('ALL');
  const [search, setSearch] = useState('');
  const [confirmSubmit, setConfirmSubmit] = useState(false);

  const queryClient = useQueryClient();
  const batchKey = ['author-import-batch', userId, batchId];
  const items = useQuery({ queryKey: batchKey, queryFn: () => getAuthorImportBatch(batchId), retry: false });
  const { lookups } = useAuthorLookups();

  const inspectedItem = modalState?.item || null;
  const inspectedItemId = inspectedItem?.id || null;
  const detailKey = ['manual-content-detail', userId, inspectedItemId];
  const detail = useQuery({
    queryKey: detailKey,
    queryFn: async () => normalizeKeys((await api.get(`${endpoint}/items/detail/${inspectedItemId}`)).result),
    enabled: Boolean(inspectedItemId),
    retry: false,
  });

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: batchKey }),
      queryClient.invalidateQueries({ queryKey: ['author-import-batches', userId] }),
      queryClient.invalidateQueries({ queryKey: ['manual-content-items', userId] }),
      queryClient.invalidateQueries({ queryKey: ['content-approvals-mine'] }),
      ...(isAdmin ? [invalidateAdminDomains(queryClient, ['content'])] : []),
      invalidateSidebarCounters(queryClient),
    ]);

  const saveAndSubmit = useMutation({
    mutationFn: (data) =>
      api.put(`${endpoint}/items/${modalState.item.entityType}/${modalState.item.id}?submitForReview=true`, data),
    onSuccess: async () => {
      notify.success(tr('Đã cập nhật và gửi lại để Quản trị viên xét duyệt.'), '', { key: 'author-batch-item-save' });
      await queryClient.invalidateQueries({ queryKey: detailKey });
      setFormDirty(false);
      setEditPreviewMode(false);
      setModalState(null);
      await refresh();
    },
    onError: (err) => notify.apiError(err, tr('Không cập nhật và gửi duyệt được mục nội dung'), { key: 'author-batch-item-save-err' }),
  });

  const submit = useMutation({
    mutationFn: () => {
      notify.loading(
        isAdmin ? tr('Đang tải và tự động mapping lô nhập liệu…') : tr('Đang gửi lô nhập liệu để xét duyệt…'),
        '',
        { key: `author-batch-submit-${batchId}`, maxWaitMs: 30000 },
      );
      return isAdmin
        ? publishAdminImportBatch(batchId, {
            maxItems: 5,
            onProgress: ({ publishedCount, totalCount }) => {
              notify.loading(
                trf('Đang tải & mapping {0}/{1} mục', { 0: publishedCount, 1: totalCount }),
                '',
                { key: `author-batch-submit-${batchId}`, maxWaitMs: 300000 },
              );
            },
          })
        : submitAuthorImportBatch(batchId);
    },
    onSuccess: async () => {
      notify.success(
        isAdmin ? tr('Đã tải và tự động mapping lô nhập liệu lên hệ thống.') : tr('Đã gửi lô nhập liệu để Quản trị viên xét duyệt.'),
        '',
        { key: `author-batch-submit-${batchId}`, replace: true },
      );
      setConfirmSubmit(false);
      await refresh();
    },
    onError: (err) =>
      notify.apiError(
        err,
        isAdmin ? tr('Không thể tự động mapping lô nhập liệu') : tr('Không gửi được lô nhập liệu để duyệt'),
        {
          key: `author-batch-submit-${batchId}`,
          replace: true,
        },
      ),
  });

  const legacyDraftCount = useMemo(
    () =>
      (items.data || []).filter((item) =>
        isAdmin
          ? matchesAuthorStatusFilter(item.status, 'Draft') || matchesAuthorStatusFilter(item.status, 'PendingReview')
          : matchesAuthorStatusFilter(item.status, 'Draft'),
      ).length,
    [items.data, isAdmin],
  );

  const query = search.trim().toLocaleLowerCase('vi');
  const typesPresent = CONTENT_IMPORT_TYPES.filter((opt) => (items.data || []).some((item) => item.entityType === opt.value));

  const visibleItems = useMemo(
    () =>
      (items.data || []).filter(
        (item) => (type === 'ALL' || type === item.entityType) && item.rowKey.toLocaleLowerCase('vi').includes(query),
      ),
    [items.data, type, query],
  );

  const resetFilters = () => {
    setType('ALL');
    setSearch('');
  };

  const activeChips = useMemo(() => {
    const chips = [];
    if (search.trim()) {
      chips.push({ key: 'search', icon: Search, label: search.trim(), onClear: () => setSearch('') });
    }
    if (type !== 'ALL') {
      chips.push({ key: 'type', label: `${tr('Loại')}: ${formatContentTypeLabel(type, tr)}`, onClear: () => setType('ALL') });
    }
    return chips;
  }, [search, tr, type]);

  const closeModal = async () => {
    if (saveAndSubmit.isPending) return false;
    if (modalState?.mode === 'edit' && formDirty) {
      const ok = await confirmAction({
        title: 'Bỏ thay đổi chưa gửi?',
        description: 'Thay đổi trên mục này sẽ không được gửi lên hệ thống.',
        confirmLabel: 'Bỏ thay đổi',
        cancelLabel: 'Tiếp tục chỉnh sửa',
        tone: 'brand',
      });
      if (!ok) return false;
    }
    setFormDirty(false);
    setEditPreviewMode(false);
    setModalState(null);
    return true;
  };

  const openItemModal = (item, mode) => {
    saveAndSubmit.reset();
    setFormDirty(false);
    setEditPreviewMode(false);
    setModalState({ item, mode });
  };

  const batchTitle = batch?.sourceFileName ?? items.data?.[0]?.sourceFileName ?? tr('Lô nhập liệu');

  const columns = [
    {
      key: 'rowKey',
      header: tr('Mục nội dung'),
      align: 'left',
      render: (item) => (
        <div className="space-y-1">
          <p className="rp-jp font-semibold text-rp-text">{formatDisplayTitle(item.rowKey, tr)}</p>
          {item.sourceRowNumber && (
            <p className="text-xs text-rp-text-muted">{trf('Dòng {0}', { 0: item.sourceRowNumber })}</p>
          )}
          {item.reviewNote && <p className="text-xs text-rp-danger">{tr('Có phản hồi')}</p>}
        </div>
      ),
    },
    {
      key: 'entityType',
      header: tr('Loại'),
      align: 'center',
      compact: true,
      render: (item) => (
        <Badge tone="brand" size="sm" icon={false}>
          {formatContentTypeLabel(item.entityType, tr)}
        </Badge>
      ),
    },
    {
      key: 'status',
      header: tr('Trạng thái'),
      align: 'center',
      compact: true,
      render: (item) => {
        const meta = getAuthorStatusMeta(item.status);
        return <AdminStatusBadge tone={meta.tone} label={tr(meta.label)} />;
      },
    },
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <UnifiedToolbar
        ariaLabel={batchTitle}
        left={
          <span className="max-w-[260px] truncate text-sm font-semibold text-rp-text" title={batchTitle}>
            {batchTitle}
          </span>
        }
        summary={{
          count: visibleItems.length,
          totalCount: (items.data || []).length,
          label: tr('mục'),
          loading: items.isPending,
        }}
        search={{
          value: search,
          onChange: (e) => setSearch(e.target.value),
          onClear: () => setSearch(''),
          placeholder: 'Tìm mục trong lô nhập liệu…',
          ariaLabel: 'Tìm mục trong lô nhập liệu',
        }}
        filters={
          <FilterPopover
            label="Bộ lọc"
            panelTitle="Lọc mục nhập liệu"
            activeCount={type !== 'ALL' ? 1 : 0}
            hasReset={type !== 'ALL' || Boolean(search.trim())}
            onReset={resetFilters}
          >
            <FilterPopoverSection label="Loại nội dung">
              <div className="flex flex-wrap gap-1.5">
                <FilterChip active={type === 'ALL'} onClick={() => setType('ALL')}>
                  {tr('Tất cả')}
                </FilterChip>
                {typesPresent.map((opt) => (
                  <FilterChip
                    key={opt.value}
                    active={type === opt.value}
                    onClick={() => setType(opt.value)}
                  >
                    {formatContentTypeLabel(opt.value, tr)}
                  </FilterChip>
                ))}
              </div>
            </FilterPopoverSection>
          </FilterPopover>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="md" icon={ArrowLeft} onClick={onBack}>
              {tr('Tất cả lô')}
            </Button>
            {legacyDraftCount > 0 && (
              <Button
                variant="primary"
                size="md"
                icon={Send}
                disabled={saveAndSubmit.isPending || submit.isPending}
                onClick={() => setConfirmSubmit(true)}
              >
                {isAdmin ? trf('Tải toàn bộ ({0})', { 0: legacyDraftCount }) : trf('Gửi toàn bộ ({0})', { 0: legacyDraftCount })}
              </Button>
            )}
            <Button variant="secondary" size="md" icon={FileSpreadsheet} onClick={() => navigate(importPath)}>
              {tr('Nhập tệp mới')}
            </Button>
          </div>
        }
        refresh={{
          onRefresh: () => items.refetch({ cancelRefetch: true }),
          refreshing: items.isFetching && !items.isPending,
          disabled: items.isPending,
        }}
      />

      <ActiveFilterBar
        items={activeChips}
        count={items.isSuccess ? visibleItems.length : undefined}
        onResetAll={resetFilters}
      />

      <DataRefreshBoundary
        query={items}
        hasData={(items.data || []).length > 0}
        context="data"
        fillHeight
        errorTitle={tr('Không tải được các mục trong lô nhập liệu')}
      >
        {visibleItems.length === 0 ? (
          <ContextualEmptyState
            variant={(items.data || []).length === 0 ? 'compact' : 'search'}
            illustration={(items.data || []).length === 0 ? 'book' : 'search'}
            title={tr((items.data || []).length === 0 ? 'Chưa có mục nào trong lô nhập liệu.' : 'Không có mục nào khớp bộ lọc')}
            description={(items.data || []).length === 0 ? '' : tr('Hãy xóa bộ lọc hoặc chọn loại nội dung khác.')}
            action={(items.data || []).length > 0 ? <Button variant="outline" size="sm" onClick={resetFilters}>{tr('Xóa bộ lọc')}</Button> : null}
          />
        ) : (
          <AdminDataTable
            columns={columns}
            rows={visibleItems}
            keyField="id"
            fillHeight
            showTotal={false}
            showPageJump={false}
            actionsHeader={tr('Thao tác')}
            onRowClick={(item) => openItemModal(item, 'detail')}
            rowActions={(item) => {
              const editable = matchesAuthorStatusFilter(item.status, 'Draft') || isAuthorNeedsRevisionStatus(item.status);
              const needsRevision = isAuthorNeedsRevisionStatus(item.status);
              return (
                <RowActions
                  items={[
                    {
                      key: 'view',
                      kind: 'view',
                      tooltip: tr('Xem chi tiết'),
                      onClick: () => openItemModal(item, 'detail'),
                    },
                    ...(editable
                      ? [
                          {
                            key: 'edit',
                            kind: 'edit',
                            tooltip: tr('Chỉnh sửa'),
                            tone: needsRevision ? 'warning' : 'neutral',
                            onClick: () => openItemModal(item, 'edit'),
                          },
                        ]
                      : []),
                  ]}
                />
              );
            }}
          />
        )}
      </DataRefreshBoundary>

      <Modal
        open={Boolean(modalState)}
        onClose={() => {
          setFormDirty(false);
          setEditPreviewMode(false);
          setModalState(null);
        }}
        beforeClose={closeModal}
        dismissible={!saveAndSubmit.isPending}
        variant={modalState?.mode === 'edit' ? 'form' : 'detail'}
        size={inspectedItem?.entityType === 'Lesson' ? 'xl' : 'lg'}
        title={
          inspectedItem
            ? modalState?.mode === 'edit'
              ? `${tr('Chỉnh sửa')}: ${formatDisplayTitle(inspectedItem.rowKey, tr)}`
              : formatDisplayTitle(inspectedItem.rowKey, tr)
            : ''
        }
        titleBadge={
          inspectedItem ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone="brand" size="sm" icon={false}>
                {formatContentTypeLabel(inspectedItem.entityType, tr)}
              </Badge>
              <AdminStatusBadge
                tone={getAuthorStatusMeta(inspectedItem.status).tone}
                label={tr(getAuthorStatusMeta(inspectedItem.status).label)}
              />
            </div>
          ) : null
        }
        footer={
          inspectedItem && (
            modalState?.mode === 'edit' ? (
              <div className="flex w-full flex-wrap items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={saveAndSubmit.isPending}
                  onClick={() => void closeModal()}
                >
                  {tr('Hủy')}
                </Button>
                <Button
                  type="button"
                  variant={editPreviewMode ? 'secondary' : 'outline'}
                  icon={editPreviewMode ? Pencil : Eye}
                  disabled={saveAndSubmit.isPending || detail.isPending || !detail.data}
                  onClick={() => setEditPreviewMode((prev) => !prev)}
                >
                  {editPreviewMode ? tr('Quay lại chỉnh sửa') : tr('Xem trước')}
                </Button>
                <Button
                  type="submit"
                  form={formId}
                  variant="primary"
                  icon={Send}
                  loading={saveAndSubmit.isPending}
                  disabled={saveAndSubmit.isPending || detail.isPending || !detail.data}
                >
                  {isAuthorNeedsRevisionStatus(inspectedItem.status) ? tr('Gửi lại') : tr('Gửi duyệt')}
                </Button>
              </div>
            ) : (
              <div className="flex w-full flex-wrap justify-end gap-2">
                {(matchesAuthorStatusFilter(inspectedItem.status, 'Draft') || isAuthorNeedsRevisionStatus(inspectedItem.status)) && (
                  <Button
                    variant="primary"
                    icon={Pencil}
                    onClick={() => {
                      saveAndSubmit.reset();
                      setFormDirty(false);
                      setEditPreviewMode(false);
                      setModalState((prev) => (prev ? { ...prev, mode: 'edit' } : prev));
                    }}
                  >
                    {isAuthorNeedsRevisionStatus(inspectedItem.status) ? tr('Chỉnh sửa & gửi lại') : tr('Chỉnh sửa')}
                  </Button>
                )}
                <Button variant="secondary" onClick={() => setModalState(null)}>{tr('Đóng')}</Button>
              </div>
            )
          )
        }
      >
        {inspectedItem && (
          modalState?.mode === 'edit' ? (
            detail.isPending ? (
              <SakuraLoader variant="section" context="lesson" delay={120} />
            ) : detail.isError ? (
              <ContextualErrorState
                compact
                error={detail.error}
                title={tr('Không tải được chi tiết mục')}
                onRetry={() => detail.refetch()}
              />
            ) : detail.data ? (
              <div className="space-y-4">
                {inspectedItem.reviewNote && (
                  <Banner
                    tone={isAuthorNeedsRevisionStatus(inspectedItem.status) ? 'danger' : 'info'}
                    title={tr('Phản hồi từ Quản trị viên')}
                  >
                    {inspectedItem.reviewNote}
                  </Banner>
                )}
                <div className="rounded-rp-card border border-rp-line bg-rp-surface p-4 shadow-rp-card sm:p-5">
                  <ContentForm
                    key={inspectedItem.id}
                    formId={formId}
                    hideFooter
                    previewMode={editPreviewMode}
                    onPreviewModeChange={setEditPreviewMode}
                    type={inspectedItem.entityType}
                    record={inspectedItem}
                    initial={detail.data}
                    lookups={lookups}
                    save={saveAndSubmit}
                    saveAndSubmit={saveAndSubmit}
                    close={() => void closeModal()}
                    onDirtyChange={setFormDirty}
                    viewOnly={!matchesAuthorStatusFilter(inspectedItem.status, 'Draft') && !isAuthorNeedsRevisionStatus(inspectedItem.status)}
                  />
                </div>
              </div>
            ) : null
          ) : (
            <div className="space-y-4">
              {inspectedItem.reviewNote && (
                <Banner
                  tone={isAuthorNeedsRevisionStatus(inspectedItem.status) ? 'danger' : 'info'}
                  title={tr('Phản hồi từ Quản trị viên')}
                >
                  {inspectedItem.reviewNote}
                </Banner>
              )}
              {detail.isPending ? (
                <SakuraLoader variant="section" context="lesson" delay={120} />
              ) : detail.isError ? (
                <ContextualErrorState compact error={detail.error} onRetry={() => detail.refetch()} />
              ) : detail.data && lookups ? (
                <ContentPreviewPanel type={inspectedItem.entityType} data={detail.data} lookups={lookups} />
              ) : null}
            </div>
          )
        )}
      </Modal>

      <AlertDialog
        open={confirmSubmit}
        onClose={() => setConfirmSubmit(false)}
        onConfirm={() => submit.mutate()}
        loading={submit.isPending}
        tone="success"
        title={isAdmin ? tr('Tải và tự động mapping toàn bộ lô nhập liệu?') : tr('Gửi toàn bộ lô nhập liệu để xét duyệt?')}
        description={
          isAdmin
            ? trf('{0} mục chưa tải trong lô này sẽ được tự động mapping và xuất bản lên hệ thống.', { 0: legacyDraftCount })
            : trf('{0} mục chưa gửi trong lô này sẽ được chuyển sang trạng thái Chờ duyệt.', { 0: legacyDraftCount })
        }
        confirmLabel={isAdmin ? tr('Tải nội dung') : tr('Xác nhận gửi')}
        cancelLabel={tr('Quay lại')}
      />
    </div>
  );
}

export default function AuthorImportHistory() {
  const { tr, trf } = useLocale();
  const navigate = useNavigate();
  const { user } = useAuth();
  const userId = user?.userId ?? user?.id;
  const [params, setParams] = useSearchParams();
  const importPath = params.get('mode') === 'legacy-excel' ? '/bulk-import?mode=legacy-excel' : '/bulk-import/';
  const batchId = params.get('batchId');
  const [searchText, setSearchText] = useState('');

  const history = useQuery({
    queryKey: ['author-import-batches', userId],
    queryFn: getAuthorImportBatches,
    retry: false,
  });

  const allBatches = useMemo(() => history.data || [], [history.data]);
  const filteredBatches = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return allBatches;
    return allBatches.filter((b) => String(b.sourceFileName || '').toLowerCase().includes(q));
  }, [allBatches, searchText]);

  const activeChips = useMemo(() => {
    if (!searchText.trim()) return [];
    return [{ key: 'search', icon: Search, label: searchText.trim(), onClear: () => setSearchText('') }];
  }, [searchText]);

  const batchColumns = [
    {
      key: 'sourceFileName',
      header: tr('Tệp nguồn'),
      align: 'left',
      render: (batch) => (
        <div className="space-y-0.5">
          <p className="font-semibold text-rp-text">{batch.sourceFileName}</p>
          <p className="text-xs text-rp-text-muted">{formatVnDateTime(batch.savedAt)}</p>
        </div>
      ),
    },
    {
      key: 'itemCount',
      header: tr('Tổng mục'),
      align: 'center',
      compact: true,
      render: (batch) => <Badge tone="neutral" size="sm" icon={false}>{batch.itemCount}</Badge>,
    },
    {
      key: 'breakdown',
      header: tr('Tiến độ duyệt'),
      align: 'left',
      render: (batch) => (
        <div className="flex flex-wrap gap-1.5 text-xs">
          {batch.pendingCount > 0 && <AdminStatusBadge tone="warning" label={trf('Chờ duyệt: {0}', { 0: batch.pendingCount })} />}
          {batch.approvedCount > 0 && <AdminStatusBadge tone="success" label={trf('Đã duyệt: {0}', { 0: batch.approvedCount })} />}
          {batch.rejectedCount > 0 && <AdminStatusBadge tone="danger" label={trf('Cần chỉnh sửa: {0}', { 0: batch.rejectedCount })} />}
          {batch.draftCount > 0 && <AdminStatusBadge tone="neutral" label={trf('Chưa gửi duyệt: {0}', { 0: batch.draftCount })} />}
        </div>
      ),
    },
  ];

  const openBatch = (id) => {
    const next = new URLSearchParams(params);
    next.set('view', 'history');
    next.set('batchId', id);
    setParams(next);
  };

  const backToList = () => {
    const next = new URLSearchParams(params);
    next.set('view', 'history');
    next.delete('batchId');
    setParams(next);
  };

  return (
    <ContentAuthorShell pathname="/bulk-import/?view=history" breadcrumb={tr('Lịch sử nhập liệu')}>
      <AdminWorkspace viewportLocked page="author-import-history">
        <h1 className="sr-only">{tr('Lịch sử nhập liệu')}</h1>

        {batchId ? (
          <BatchContents
            key={batchId}
            batchId={batchId}
            userId={userId}
            importPath={importPath}
            batch={allBatches.find((b) => b.batchId === batchId)}
            onBack={backToList}
          />
        ) : (
          <>
            <UnifiedToolbar
              ariaLabel={tr('Lịch sử nhập liệu')}
              summary={{
                count: filteredBatches.length,
                totalCount: allBatches.length,
                label: tr('lô nhập liệu'),
                loading: history.isPending,
              }}
              search={{
                value: searchText,
                onChange: (e) => setSearchText(e.target.value),
                onClear: () => setSearchText(''),
                placeholder: 'Tìm tên tệp nguồn…',
                ariaLabel: 'Tìm kiếm lô nhập liệu',
              }}
              actions={
                <Button variant="primary" size="md" icon={FileSpreadsheet} onClick={() => navigate(importPath)}>
                  {tr('Nhập tệp mới')}
                </Button>
              }
              refresh={{
                onRefresh: () => history.refetch({ cancelRefetch: true }),
                refreshing: history.isFetching && !history.isPending,
                disabled: history.isPending,
              }}
            />

            <ActiveFilterBar
              items={activeChips}
              count={history.isSuccess ? filteredBatches.length : undefined}
              onResetAll={() => setSearchText('')}
            />

            <DataRefreshBoundary
              query={history}
              hasData={allBatches.length > 0}
              context="data"
              fillHeight
              loadingLabel={tr('Đang tải lịch sử nhập liệu…')}
              errorTitle={tr('Chưa tải được lịch sử nhập liệu')}
            >
              {filteredBatches.length === 0 ? (
                <ContextualEmptyState
                  variant={searchText.trim() ? 'search' : 'default'}
                  illustration={searchText.trim() ? 'search' : 'table'}
                  title={searchText.trim() ? tr('Không tìm thấy lô nhập liệu phù hợp') : tr('Bạn chưa có lô nhập liệu nào')}
                  description={searchText.trim() ? tr('Hãy thử từ khóa khác hoặc xóa tìm kiếm.') : tr('Tải tệp lên ở trang Nhập học liệu để kiểm tra đối chiếu và gửi duyệt.')}
                  action={
                    searchText.trim() ? (
                      <Button variant="outline" onClick={() => setSearchText('')}>{tr('Xóa bộ lọc')}</Button>
                    ) : (
                      <Button variant="primary" icon={FileSpreadsheet} onClick={() => navigate(importPath)}>
                        {tr('Mở Nhập học liệu')}
                      </Button>
                    )
                  }
                />
              ) : (
                <AdminDataTable
                  columns={batchColumns}
                  rows={filteredBatches}
                  keyField="batchId"
                  fillHeight
                  showTotal={false}
                  showPageJump={false}
                  actionsHeader={tr('Thao tác')}
                  onRowClick={(batch) => openBatch(batch.batchId)}
                  rowActions={(batch) => (
                    <RowActions
                      items={[
                        {
                          key: 'view',
                          kind: 'view',
                          tooltip: tr('Xem chi tiết'),
                          onClick: () => openBatch(batch.batchId),
                        },
                      ]}
                    />
                  )}
                />
              )}
            </DataRefreshBoundary>
          </>
        )}
      </AdminWorkspace>
    </ContentAuthorShell>
  );
}
