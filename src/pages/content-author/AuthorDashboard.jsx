import { useId, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Eye,
  FileSpreadsheet,
  GitBranch,
  Layers,
  List,
  MessageSquareWarning,
  Pencil,
  Search,
  Send,
} from 'lucide-react';
import { api } from '@/api/client.js';
import { useAuth } from '@/app/auth/authContext.js';
import { ContentAuthorShell } from '@/layouts';
import {
  ActiveFilterBar,
  AlertDialog,
  Badge,
  Banner,
  Button,
  Card,
  ContextualEmptyState,
  ContextualErrorState,
  CustomSelect,
  DataRefreshBoundary,
  FilterChip,
  FilterPopover,
  FilterPopoverSection,
  IconButton,
  Modal,
  OverlayCard,
  RowActions,
  SakuraLoader,
  UnifiedToolbar,
  confirmAction,
  notify,
} from '@/components/ui';
import { AdminDataTable, AdminStatusBadge, AdminWorkspace } from '@/features/admin/components/AdminPrimitives.jsx';
import {
  ContentForm,
  ContentPreviewPanel,
} from '@/features/content-author/components/ManualContentForm.jsx';
import { useAuthorLookups } from '@/features/content-author/hooks/useAuthorLookups.js';
import {
  PRIMARY_AUTHOR_STATUS_OPTIONS,
  formatContentTypeLabel,
  formatDisplayTitle,
  getAuthorStatusMeta,
  isAuthorApprovedStatus,
  isAuthorNeedsRevisionStatus,
  matchesAuthorStatusFilter,
  resolveAuthorEditRoute,
} from '@/features/content-author/utils/authorStatus.js';
import { normalizeKeys } from '@/features/content-author/utils/contentModel.js';
import { definitions } from '@/features/content-author/utils/contentDefinitions.js';
import { invalidateSidebarCounters } from '@/features/sidebar-counters/api/sidebarCountersApi.js';
import { formatVnDateTime } from '@/utils/vnDateTime.js';
import { useLocale } from '@/locales/locale.js';

const MANUAL_MODAL_TYPES = new Set(['Vocabulary', 'Kanji', 'Grammar', 'Lesson', 'PracticeExercise']);

function resolveGroupKey(item) {
  if (item.batchId) {
    return item.sourceFileName
      ? `batch:${item.batchId}:${item.sourceFileName}`
      : `batch:${item.batchId}`;
  }
  return item.sourceFileName ? `manual:${item.sourceFileName}` : 'manual:direct';
}

function normalizeUrlStatus(raw) {
  if (!raw || raw === 'all' || raw === 'ALL') return 'ALL';
  if (raw === 'Rejected') return 'ChangesRequested';
  return raw;
}

export default function AuthorDashboard() {
  const { tr, trf } = useLocale();
  const navigate = useNavigate();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const formId = useId();
  const [searchParams, setSearchParams] = useSearchParams();

  const statusFilter = normalizeUrlStatus(searchParams.get('status'));
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [levelFilter, setLevelFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState('recent');
  const [viewMode, setViewMode] = useState('flat');
  const [searchText, setSearchText] = useState('');

  const [modalState, setModalState] = useState(null); // { item, mode: 'detail' | 'edit' }
  const [editPreviewMode, setEditPreviewMode] = useState(false);
  const [formDirty, setFormDirty] = useState(false);
  const [submitTarget, setSubmitTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const { lookups, levels, levelById } = useAuthorLookups();

  const mineQuery = useQuery({
    queryKey: ['content-approvals-mine'],
    queryFn: async () => {
      const response = await api.get('/content-approvals/mine');
      return Array.isArray(response) ? response : response?.result || [];
    },
  });

  const activeItem = modalState?.item || null;
  const activeRequestId = activeItem?.id ?? activeItem?.targetEntityId;
  const isManualModalItem = Boolean(activeItem && MANUAL_MODAL_TYPES.has(activeItem.entityType));
  const canFetchManualDetail = Boolean(activeRequestId && isManualModalItem);

  const detailQuery = useQuery({
    queryKey: ['manual-content-detail', user?.userId, activeRequestId],
    queryFn: async () =>
      normalizeKeys((await api.get(`/content-author/manual/items/detail/${activeRequestId}`)).result),
    enabled: canFetchManualDetail,
  });

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['content-approvals-mine'] });
    void queryClient.invalidateQueries({ queryKey: ['manual-content-items'] });
    void queryClient.invalidateQueries({ queryKey: ['author-unified-content'] });
    void queryClient.invalidateQueries({ queryKey: ['author-import-batches'] });
    void invalidateSidebarCounters(queryClient);
  };

  const saveManualItem = useMutation({
    mutationFn: (payload) =>
      api.put(
        `/content-author/manual/items/${activeItem.entityType}/${activeRequestId}?submitForReview=true`,
        payload,
      ),
    onSuccess: () => {
      const wasApproved = isAuthorApprovedStatus(activeItem?.status);
      invalidateAll();
      setFormDirty(false);
      setEditPreviewMode(false);
      setModalState(null);
      notify.success(
        tr(wasApproved ? 'Đã gửi đề xuất chỉnh sửa để Quản trị viên xét duyệt.' : 'Đã cập nhật và gửi lại để Quản trị viên xét duyệt.'),
        { key: 'author-dash-save', replace: true },
      );
    },
    onError: (err) => notify.apiError(err, tr('Không cập nhật và gửi duyệt được mục nội dung'), { key: 'author-dash-save', replace: true }),
  });

  const submitItem = useMutation({
    mutationFn: (id) => api.post(`/content-author/manual/items/${id}/submit`, {}),
    onSuccess: () => {
      invalidateAll();
      setSubmitTarget(null);
      notify.success(tr('Đã gửi mục nội dung để Quản trị viên duyệt.'), { key: 'author-dash-send', replace: true });
    },
    onError: (err) => notify.apiError(err, tr('Chưa thể gửi duyệt mục này'), { key: 'author-dash-send', replace: true }),
  });

  const deleteItem = useMutation({
    mutationFn: (id) => api.delete(`/content-author/manual/items/${id}`),
    onSuccess: () => {
      invalidateAll();
      setDeleteTarget(null);
      notify.success(tr('Đã xóa nội dung khỏi danh sách.'), { key: 'author-dash-delete', replace: true });
    },
    onError: (err) => notify.apiError(err, tr('Không thể xóa mục này'), { key: 'author-dash-delete', replace: true }),
  });

  const closeModal = async () => {
    if (saveManualItem.isPending) return false;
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

  const openModalForItem = (item, mode = 'detail') => {
    if (mode === 'edit' && !MANUAL_MODAL_TYPES.has(item.entityType)) {
      navigate(resolveAuthorEditRoute(item));
      return;
    }
    saveManualItem.reset();
    setFormDirty(false);
    setEditPreviewMode(false);
    setModalState({ item, mode });
  };

  const items = useMemo(() => mineQuery.data || [], [mineQuery.data]);
  const hasLegacyDrafts = useMemo(
    () => items.some((item) => matchesAuthorStatusFilter(item.status, 'Draft')),
    [items],
  );
  const needsRevisionCount = useMemo(
    () => items.filter((item) => isAuthorNeedsRevisionStatus(item.status)).length,
    [items],
  );

  const statusFilterOptions = useMemo(() => {
    const base = PRIMARY_AUTHOR_STATUS_OPTIONS.map((opt) => ({ value: opt.value, label: tr(opt.label) }));
    if (hasLegacyDrafts) base.push({ value: 'Draft', label: tr('Chưa gửi duyệt') });
    return base;
  }, [hasLegacyDrafts, tr]);

  const entityTypesPresent = useMemo(() => {
    const present = new Set(items.map((item) => item.entityType).filter(Boolean));
    return Object.keys(definitions).filter((k) => present.has(k));
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    const list = items.filter((item) => {
      if (!matchesAuthorStatusFilter(item.status, statusFilter)) return false;
      if (typeFilter !== 'ALL' && item.entityType !== typeFilter) return false;
      if (levelFilter !== 'ALL' && String(item.certificateLevelId || '') !== levelFilter) return false;
      if (!q) return true;
      const haystack = `${item.rowKey || ''} ${item.sourceFileName || ''} ${item.reviewNote || ''}`.toLowerCase();
      return haystack.includes(q);
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'name') {
        return String(a.rowKey || '').localeCompare(String(b.rowKey || ''), 'vi');
      }
      const ta = new Date(a.updatedAt || a.submittedAt || 0).getTime();
      const tb = new Date(b.updatedAt || b.submittedAt || 0).getTime();
      return sortBy === 'oldest' ? ta - tb : tb - ta;
    });
  }, [items, levelFilter, searchText, sortBy, statusFilter, typeFilter]);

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

  const setStatusFilterParam = (nextStatus) => {
    const next = new URLSearchParams(searchParams);
    if (!nextStatus || nextStatus === 'ALL') next.delete('status');
    else next.set('status', nextStatus);
    setSearchParams(next, { replace: true });
  };

  const activeAdvancedFilterCount =
    (statusFilter !== 'ALL' ? 1 : 0) +
    (typeFilter !== 'ALL' ? 1 : 0) +
    (levelFilter !== 'ALL' ? 1 : 0) +
    (sortBy !== 'recent' ? 1 : 0);

  const hasFilters = activeAdvancedFilterCount > 0 || searchText.trim() !== '';

  const resetFilters = () => {
    setTypeFilter('ALL');
    setLevelFilter('ALL');
    setSortBy('recent');
    setSearchText('');
    setStatusFilterParam('ALL');
  };

  const activeFilterChips = useMemo(() => {
    const chips = [];
    if (searchText.trim()) {
      chips.push({
        key: 'search',
        icon: Search,
        label: searchText.trim(),
        onClear: () => setSearchText(''),
      });
    }
    if (statusFilter !== 'ALL') {
      const lbl = statusFilterOptions.find((o) => o.value === statusFilter)?.label || tr(getAuthorStatusMeta(statusFilter).label);
      chips.push({
        key: 'status',
        label: `${tr('Trạng thái')}: ${lbl}`,
        onClear: () => setStatusFilterParam('ALL'),
      });
    }
    if (typeFilter !== 'ALL') {
      chips.push({
        key: 'type',
        label: `${tr('Loại học liệu')}: ${formatContentTypeLabel(typeFilter, tr)}`,
        onClear: () => setTypeFilter('ALL'),
      });
    }
    if (levelFilter !== 'ALL') {
      const lvl = levels.find((item) => String(item.id) === String(levelFilter));
      chips.push({
        key: 'level',
        label: `${tr('Cấp độ')}: ${lvl?.code || levelFilter}`,
        onClear: () => setLevelFilter('ALL'),
      });
    }
    if (sortBy !== 'recent') {
      chips.push({
        key: 'sort',
        label: sortBy === 'name' ? tr('Tên A–Z') : tr('Cũ nhất'),
        onClear: () => setSortBy('recent'),
      });
    }
    return chips;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [levelFilter, levels, searchText, sortBy, statusFilter, statusFilterOptions, tr, typeFilter]);

  const columns = [
    {
      key: 'rowKey',
      header: tr('Tên học liệu'),
      align: 'left',
      render: (row) => (
        <div className="min-w-0 max-w-[380px] space-y-1">
          <div className="flex flex-wrap items-center justify-start gap-1.5">
            <span title={row.rowKey || ''} className="rp-jp truncate font-semibold text-rp-text">
              {formatDisplayTitle(row.rowKey, tr)}
            </span>
          </div>
          {row.reviewNote && (
            <div className="inline-flex items-center gap-1 text-xs font-medium text-rp-danger">
              <MessageSquareWarning className="h-3.5 w-3.5 shrink-0" />
              <span>{tr('Có phản hồi')}</span>
            </div>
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
          {formatContentTypeLabel(row.entityType, tr)}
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
        const meta = getAuthorStatusMeta(row.status);
        return <AdminStatusBadge tone={meta.tone} label={tr(meta.label)} />;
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
    const isManual = MANUAL_MODAL_TYPES.has(row.entityType);
    const isLegacyDraft = matchesAuthorStatusFilter(row.status, 'Draft');
    const needsRevision = isAuthorNeedsRevisionStatus(row.status);
    const approved = isAuthorApprovedStatus(row.status);
    const hasEditTarget = isManual ? Boolean(row.id) : Boolean(row.targetEntityId);
    const canDelete = isManual && Boolean(row.id) && (isLegacyDraft || needsRevision);
    const canEdit = hasEditTarget && row.status !== 'PendingReview';

    return (
      <RowActions
        items={[
          {
            key: 'view',
            kind: 'view',
            tooltip: tr('Xem chi tiết'),
            onClick: () => openModalForItem(row, 'detail'),
          },
          ...(canEdit
            ? [
                approved
                  ? {
                      key: 'propose',
                      kind: 'propose',
                      tooltip: tr('Đề xuất chỉnh sửa'),
                      onClick: () => openModalForItem(row, 'edit'),
                    }
                  : {
                      key: 'edit',
                      kind: 'edit',
                      tooltip: tr('Chỉnh sửa'),
                      tone: needsRevision ? 'warning' : 'neutral',
                      onClick: () => openModalForItem(row, 'edit'),
                    },
              ]
            : []),
          ...(isLegacyDraft && isManual && row.id
            ? [
                {
                  key: 'submit',
                  kind: 'submit',
                  tooltip: tr('Gửi duyệt'),
                  tone: 'success',
                  onClick: () => setSubmitTarget(row),
                },
              ]
            : []),
          ...(canDelete
            ? [
                {
                  key: 'delete',
                  kind: 'delete',
                  tooltip: tr('Xóa'),
                  onClick: () => setDeleteTarget(row),
                },
              ]
            : []),
        ]}
      />
    );
  };

  return (
    <ContentAuthorShell breadcrumb={tr('Nội dung của tôi')}>
      <AdminWorkspace viewportLocked={viewMode === 'flat'} page="author-dashboard">
        <h1 className="sr-only">{tr('Nội dung của tôi')}</h1>

        {mineQuery.isSuccess && needsRevisionCount > 0 && statusFilter !== 'ChangesRequested' && (
          <Banner
            tone="danger"
            title={trf('Có {0} mục cần chỉnh sửa theo phản hồi của Quản trị viên', { 0: needsRevisionCount })}
            actions={
              <Button size="sm" variant="outline" onClick={() => setStatusFilterParam('ChangesRequested')}>
                {tr('Lọc mục cần chỉnh sửa')}
              </Button>
            }
          >
            {tr('Mở chi tiết để xem phản hồi và lịch sử xét duyệt, sau đó chỉnh sửa và gửi lại.')}
          </Banner>
        )}

        <UnifiedToolbar
          ariaLabel={tr('Nội dung của tôi')}
          summary={{
            count: filteredItems.length,
            totalCount: items.length,
            label: tr('nội dung'),
            loading: mineQuery.isPending,
          }}
          search={{
            value: searchText,
            onChange: (e) => setSearchText(e.target.value),
            onClear: () => setSearchText(''),
            placeholder: 'Tìm tên mục, tệp, góp ý…',
            ariaLabel: 'Tìm kiếm nội dung',
            className: 'sm:max-w-[260px]',
          }}
          filters={
            <FilterPopover
              label="Bộ lọc"
              panelTitle="Lọc & sắp xếp"
              activeCount={activeAdvancedFilterCount}
              hasReset={hasFilters}
              onReset={resetFilters}
              triggerTestId="author-dashboard-filters-trigger"
              resetTestId="author-dashboard-filters-reset"
            >
              <div className="space-y-3.5">
                <FilterPopoverSection label="Trạng thái">
                  <div className="flex flex-wrap gap-1.5">
                    {statusFilterOptions.map((opt) => (
                      <FilterChip
                        key={opt.value}
                        active={statusFilter === opt.value}
                        onClick={() => setStatusFilterParam(opt.value)}
                      >
                        {opt.label}
                      </FilterChip>
                    ))}
                  </div>
                </FilterPopoverSection>

                <FilterPopoverSection label="Loại học liệu">
                  <div className="flex flex-wrap gap-1.5">
                    <FilterChip active={typeFilter === 'ALL'} onClick={() => setTypeFilter('ALL')}>
                      {tr('Tất cả')}
                    </FilterChip>
                    {(entityTypesPresent.length > 0 ? entityTypesPresent : Object.keys(definitions)).map((key) => (
                      <FilterChip
                        key={key}
                        active={typeFilter === key}
                        onClick={() => setTypeFilter(key)}
                      >
                        {formatContentTypeLabel(key, tr)}
                      </FilterChip>
                    ))}
                  </div>
                </FilterPopoverSection>

                <FilterPopoverSection label="Cấp độ">
                  <div className="flex flex-wrap gap-1.5">
                    <FilterChip active={levelFilter === 'ALL'} onClick={() => setLevelFilter('ALL')}>
                      {tr('Tất cả')}
                    </FilterChip>
                    {levels.map((lvl) => (
                      <FilterChip
                        key={lvl.id}
                        active={String(levelFilter) === String(lvl.id)}
                        onClick={() => setLevelFilter(String(lvl.id))}
                      >
                        {lvl.code}
                      </FilterChip>
                    ))}
                  </div>
                </FilterPopoverSection>

                <FilterPopoverSection label="Sắp xếp">
                  <CustomSelect
                    size="sm"
                    floatingLabel={false}
                    value={sortBy}
                    aria-label={tr('Sắp xếp')}
                    onChange={setSortBy}
                    options={[
                      { value: 'recent', label: tr('Mới cập nhật nhất') },
                      { value: 'oldest', label: tr('Cũ nhất') },
                      { value: 'name', label: tr('Tên A–Z') },
                    ]}
                  />
                </FilterPopoverSection>
              </div>
            </FilterPopover>
          }
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex h-10 items-center rounded-rp-input border border-rp-line bg-white p-0.5 shadow-rp-xs">
                <IconButton
                  icon={List}
                  size="sm"
                  variant={viewMode === 'flat' ? 'secondary' : 'ghost'}
                  label={tr('Dạng bảng')}
                  onClick={() => setViewMode('flat')}
                />
                <IconButton
                  icon={Layers}
                  size="sm"
                  variant={viewMode === 'grouped' ? 'secondary' : 'ghost'}
                  label={tr('Nhóm theo nguồn')}
                  onClick={() => setViewMode('grouped')}
                />
              </div>
              <Button variant="secondary" size="md" icon={FileSpreadsheet} onClick={() => navigate('/bulk-import/')}>
                {tr('Nhập hàng loạt')}
              </Button>
            </div>
          }
          refresh={{
            onRefresh: () => mineQuery.refetch({ cancelRefetch: true }),
            refreshing: mineQuery.isFetching && !mineQuery.isPending,
          }}
        />

        <ActiveFilterBar
          items={activeFilterChips}
          count={mineQuery.isSuccess ? filteredItems.length : undefined}
          onResetAll={resetFilters}
        />

        <DataRefreshBoundary
          query={mineQuery}
          hasData={items.length > 0}
          context="lesson"
          fillHeight={viewMode === 'flat'}
          loadingLabel={tr('Đang tải danh sách nội dung của bạn…')}
          errorTitle={tr('Chưa tải được danh sách nội dung')}
          onRetry={() => mineQuery.refetch()}
        >
          {filteredItems.length === 0 ? (
            <ContextualEmptyState
              variant={hasFilters ? 'search' : 'default'}
              illustration={hasFilters ? 'search' : 'book'}
              title={hasFilters ? tr('Không tìm thấy mục phù hợp') : tr('Chưa có nội dung nào được gửi')}
              description={hasFilters ? tr('Thử thay đổi bộ lọc hoặc từ khóa tìm kiếm.') : tr('Hãy biên soạn nội dung tại các trang chuyên biệt trong thanh điều hướng bên trái.')}
              action={
                hasFilters ? (
                  <Button variant="outline" size="sm" onClick={resetFilters}>
                    {tr('Đặt lại bộ lọc')}
                  </Button>
                ) : (
                  <Button variant="primary" onClick={() => navigate('/lesson-cms/')}>
                    {tr('Đi tới Bài học')}
                  </Button>
                )
              }
            />
          ) : viewMode === 'flat' ? (
            <AdminDataTable
              columns={columns}
              rows={filteredItems}
              keyField="id"
              pageSize={15}
              itemLabel="mục"
              fillHeight
              showTotal={false}
              showPageJump={false}
              actionsHeader={tr('Thao tác')}
              onRowClick={(row) => openModalForItem(row, 'detail')}
              rowActions={renderRowActions}
            />
          ) : (
            <div className="space-y-4">
              {groupedBatches.map((group) => (
                <Card key={group.key} className="overflow-hidden border border-rp-line">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rp-line bg-rp-bg-2/70 px-4 py-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="neutral" size="sm" icon={false}>
                        {group.sourceFileName || tr('Nhập thủ công')}
                      </Badge>
                      <span className="text-xs font-medium text-rp-text-muted">
                        {trf('{0} mục', { 0: group.items.length })}
                      </span>
                    </div>
                    {group.batchId && (
                      <Link
                        to={`/bulk-import/?view=history&batchId=${encodeURIComponent(group.batchId)}`}
                        className="rp-link text-xs font-semibold text-rp-brand-strong"
                      >
                        {tr('Mở lô nhập liệu')} →
                      </Link>
                    )}
                  </div>
                  <div className="divide-y divide-rp-line">
                    {group.items.map((item) => {
                      const code = item.certificateLevelCode || levelById.get(Number(item.certificateLevelId))?.code;
                      const meta = getAuthorStatusMeta(item.status);
                      return (
                        <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rp-jp font-semibold text-rp-text">{formatDisplayTitle(item.rowKey, tr)}</span>
                              <Badge tone="brand" size="sm" icon={false}>
                                {formatContentTypeLabel(item.entityType, tr)}
                              </Badge>
                              {code && <Badge tone="neutral" size="sm" icon={false}>{code}</Badge>}
                              <AdminStatusBadge tone={meta.tone} label={tr(meta.label)} />
                            </div>
                            {item.reviewNote && (
                              <span className="inline-flex items-center gap-1 text-xs font-medium text-rp-danger">
                                <MessageSquareWarning className="h-3.5 w-3.5 shrink-0" />
                                <span>{tr('Có phản hồi')}</span>
                              </span>
                            )}
                          </div>
                          {renderRowActions(item)}
                        </div>
                      );
                    })}
                  </div>
                </Card>
              ))}
            </div>
          )}
        </DataRefreshBoundary>

        {/* Unified Detail / Edit Modal with Full Feedback + ReviewHistory */}
        <Modal
          open={Boolean(modalState)}
          onClose={() => {
            setFormDirty(false);
            setEditPreviewMode(false);
            setModalState(null);
          }}
          beforeClose={closeModal}
          dismissible={!saveManualItem.isPending}
          variant={modalState?.mode === 'edit' ? 'form' : 'detail'}
          size={activeItem?.entityType === 'Lesson' ? 'xl' : 'lg'}
          title={
            activeItem
              ? modalState?.mode === 'edit'
                ? `${tr(isAuthorApprovedStatus(activeItem.status) ? 'Đề xuất chỉnh sửa' : 'Chỉnh sửa')}: ${formatDisplayTitle(activeItem.rowKey, tr)}`
                : formatDisplayTitle(activeItem.rowKey, tr)
              : ''
          }
          titleBadge={
            activeItem ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone="brand" size="sm" icon={false}>
                  {formatContentTypeLabel(activeItem.entityType, tr)}
                </Badge>
                <AdminStatusBadge
                  tone={getAuthorStatusMeta(activeItem.status).tone}
                  label={tr(getAuthorStatusMeta(activeItem.status).label)}
                />
              </div>
            ) : null
          }
          footer={
            activeItem && (
              modalState?.mode === 'edit' ? (
                <div className="flex w-full flex-wrap items-center justify-end gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={saveManualItem.isPending}
                    onClick={() => void closeModal()}
                  >
                    {tr('Hủy')}
                  </Button>
                  <Button
                    type="button"
                    variant={editPreviewMode ? 'secondary' : 'outline'}
                    icon={editPreviewMode ? Pencil : Eye}
                    disabled={saveManualItem.isPending || detailQuery.isPending || !detailQuery.data}
                    onClick={() => setEditPreviewMode((prev) => !prev)}
                  >
                    {editPreviewMode ? tr('Quay lại chỉnh sửa') : tr('Xem trước')}
                  </Button>
                  <Button
                    type="submit"
                    form={formId}
                    variant="primary"
                    icon={Send}
                    loading={saveManualItem.isPending}
                    disabled={saveManualItem.isPending || detailQuery.isPending || !detailQuery.data}
                  >
                    {isAuthorApprovedStatus(activeItem.status)
                      ? tr('Gửi đề xuất chỉnh sửa')
                      : isAuthorNeedsRevisionStatus(activeItem.status)
                        ? tr('Gửi lại')
                        : tr('Gửi duyệt')}
                  </Button>
                </div>
              ) : (
                <div className="flex w-full flex-wrap justify-end gap-2">
                  {activeItem.status !== 'PendingReview' && (
                    <Button
                      variant="primary"
                      icon={isAuthorApprovedStatus(activeItem.status) ? GitBranch : Pencil}
                      onClick={() => openModalForItem(activeItem, 'edit')}
                    >
                      {isAuthorApprovedStatus(activeItem.status)
                        ? tr('Đề xuất chỉnh sửa')
                        : isManualModalItem
                          ? isAuthorNeedsRevisionStatus(activeItem.status)
                            ? tr('Chỉnh sửa & gửi lại')
                            : tr('Chỉnh sửa')
                          : tr('Mở trình biên soạn')}
                    </Button>
                  )}
                  <Button variant="secondary" onClick={() => setModalState(null)}>{tr('Đóng')}</Button>
                </div>
              )
            )
          }
        >
          {activeItem && (
            modalState?.mode === 'edit' ? (
              detailQuery.isPending ? (
                <SakuraLoader variant="section" context="lesson" delay={120} />
              ) : detailQuery.isError ? (
                <ContextualErrorState
                  compact
                  error={detailQuery.error}
                  title={tr('Chưa tải được chi tiết để chỉnh sửa')}
                  onRetry={() => detailQuery.refetch()}
                />
              ) : detailQuery.data ? (
                <div className="space-y-4">
                  {activeItem.reviewNote && (
                    <Banner
                      tone={isAuthorNeedsRevisionStatus(activeItem.status) ? 'danger' : 'info'}
                      title={tr('Phản hồi từ Quản trị viên')}
                    >
                      {activeItem.reviewNote}
                    </Banner>
                  )}
                  <div className="rounded-rp-card border border-rp-line bg-rp-surface p-4 shadow-rp-card sm:p-5">
                    <ContentForm
                      key={activeRequestId}
                      formId={formId}
                      hideFooter
                      previewMode={editPreviewMode}
                      onPreviewModeChange={setEditPreviewMode}
                      type={activeItem.entityType}
                      record={activeItem}
                      initial={detailQuery.data}
                      lookups={lookups}
                      save={saveManualItem}
                      saveAndSubmit={saveManualItem}
                      close={() => void closeModal()}
                      onDirtyChange={setFormDirty}
                    />
                  </div>
                </div>
              ) : null
            ) : (
              <div className="space-y-4">
                <OverlayCard className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <AdminStatusBadge
                      tone={getAuthorStatusMeta(activeItem.status).tone}
                      label={tr(getAuthorStatusMeta(activeItem.status).label)}
                    />
                    {activeItem.updatedAt && (
                      <span className="text-xs text-rp-text-muted">
                        {tr('Cập nhật')}: {formatVnDateTime(activeItem.updatedAt)}
                      </span>
                    )}
                  </div>
                  {activeItem.reviewNote && (
                    <Banner tone={isAuthorNeedsRevisionStatus(activeItem.status) ? 'danger' : 'info'} title={tr('Phản hồi từ Quản trị viên')}>
                      {activeItem.reviewNote}
                    </Banner>
                  )}
                  {activeItem.sourceFileName && (
                    <p className="text-xs text-rp-text-muted">
                      {tr('Nguồn dữ liệu')}: <strong className="text-rp-text-2">{activeItem.sourceFileName}</strong>
                    </p>
                  )}
                </OverlayCard>

                {Array.isArray(activeItem.reviewHistory) && activeItem.reviewHistory.length > 0 && (
                  <OverlayCard className="space-y-2.5">
                    <p className="text-xs font-bold uppercase tracking-wider text-rp-text-muted">
                      {tr('Lịch sử xét duyệt')}
                    </p>
                    <ul className="space-y-2 border-l-2 border-rp-line pl-3 text-xs">
                      {activeItem.reviewHistory.map((entry, idx) => (
                        <li key={idx} className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-rp-text">
                              {tr(getAuthorStatusMeta(entry.status || entry.decision).label)}
                            </span>
                            {entry.actorName && <span className="text-rp-text-muted">· {entry.actorName}</span>}
                            {(entry.atUtc || entry.reviewedAt) && (
                              <span className="text-rp-text-muted">· {formatVnDateTime(entry.atUtc || entry.reviewedAt)}</span>
                            )}
                          </div>
                          {entry.note && <p className="text-rp-text-2">{entry.note}</p>}
                        </li>
                      ))}
                    </ul>
                  </OverlayCard>
                )}

                {canFetchManualDetail && (
                  detailQuery.isPending ? (
                    <SakuraLoader variant="section" context="lesson" delay={120} />
                  ) : detailQuery.isError ? (
                    <ContextualErrorState
                      compact
                      error={detailQuery.error}
                      title={tr('Chưa tải được bản xem trước')}
                      onRetry={() => detailQuery.refetch()}
                    />
                  ) : detailQuery.data ? (
                    <ContentPreviewPanel
                      type={activeItem.entityType}
                      data={detailQuery.data}
                      lookups={lookups}
                    />
                  ) : null
                )}
              </div>
            )
          )}
        </Modal>

        {/* Submit Confirm */}
        <AlertDialog
          open={Boolean(submitTarget)}
          onClose={() => setSubmitTarget(null)}
          onConfirm={() => (submitTarget?.id ?? submitTarget?.targetEntityId) && submitItem.mutate(submitTarget?.id ?? submitTarget?.targetEntityId)}
          loading={submitItem.isPending}
          tone="success"
          title={tr('Gửi Quản trị viên kiểm duyệt?')}
          description={submitTarget ? trf('Mục "{0}" sẽ chuyển sang trạng thái Chờ duyệt.', { 0: formatDisplayTitle(submitTarget.rowKey, tr) }) : ''}
          confirmLabel={tr('Gửi duyệt')}
          cancelLabel={tr('Quay lại')}
        />

        {/* Delete Confirm */}
        <AlertDialog
          open={Boolean(deleteTarget)}
          onClose={() => setDeleteTarget(null)}
          onConfirm={() => (deleteTarget?.id ?? deleteTarget?.targetEntityId) && deleteItem.mutate(deleteTarget?.id ?? deleteTarget?.targetEntityId)}
          loading={deleteItem.isPending}
          tone="danger"
          title={tr('Xóa mục nội dung này?')}
          description={deleteTarget ? trf('Mục "{0}" sẽ bị xóa khỏi danh sách và không thể khôi phục.', { 0: formatDisplayTitle(deleteTarget.rowKey, tr) }) : ''}
          confirmLabel={tr('Xóa')}
          cancelLabel={tr('Giữ lại')}
        />
      </AdminWorkspace>
    </ContentAuthorShell>
  );
}
