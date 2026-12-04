import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Navigate, useSearchParams } from 'react-router-dom';
import {
  Eye,
  FolderUp,
  History,
  Layers,
  Pencil,
  Plus,
  Search,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import SkillQuestionEditor from '@/features/content-author/components/SkillQuestionEditor.jsx';
import {
  ContentForm,
  ContentPreviewPanel,
} from '@/features/content-author/components/ManualContentForm.jsx';
import { api } from '@/api/client.js';
import { useAuth } from '@/app/auth/authContext.js';
import {
  ActionMenu,
  ActiveFilterBar,
  AlertDialog,
  Badge,
  Button,
  Card,
  ContextualEmptyState,
  ContextualErrorState,
  CustomSelect,
  DataRefreshBoundary,
  DataTable,
  Drawer,
  FilterChip,
  FilterPopover,
  FilterPopoverSection,
  IconButton,
  Modal,
  PageContainer,
  SakuraLoader,
  UnifiedToolbar,
  confirmAction,
  notify,
} from '@/components/ui';
import { AdminStatusBadge } from '@/features/admin/components/AdminPrimitives.jsx';
import { invalidateSidebarCounters } from '@/features/sidebar-counters/api/sidebarCountersApi.js';
import { useAuthorLookups } from '@/features/content-author/hooks/useAuthorLookups.js';
import {
  newMockSection,
  newQuestion,
  normalizeKeys,
  withRowId,
} from '@/features/content-author/utils/contentModel.js';
import {
  formatContentTypeLabel,
  formatDisplayTitle,
  getAuthorStatusMeta,
} from '@/features/content-author/utils/authorStatus.js';
import { definitions } from '@/features/content-author/utils/contentDefinitions.js';
import { formatVnDateTime } from '@/utils/vnDateTime.js';
import { useLocale } from '@/locales/locale.js';

export { ContentForm, ContentPreviewPanel };

const endpoint = '/content-author/manual';

const STATUS_FILTER_OPTIONS = [
  { value: '', label: 'Tất cả' },
  { value: 'Draft', label: 'Bản nháp' },
  { value: 'PendingReview', label: 'Chờ duyệt' },
  { value: 'Approved', label: 'Đã duyệt' },
  { value: 'Rejected', label: 'Từ chối' },
];

export function ManualContentWorkspace({
  heading = 'Biên soạn nội dung',
  pageName,
  children,
  examOnly = false,
  fixedType,
  modeTabs,
}) {
  const { tr, trf } = useLocale();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const paramType = searchParams.get('type');
  const paramEditId = searchParams.get('editId');

  const [selectedType, setType] = useState(() => (paramType && definitions[paramType] ? paramType : 'Lesson'));
  const type = fixedType ?? (examOnly ? 'MockTest' : selectedType);
  const [authoringMode, setAuthoringMode] = useState(() =>
    examOnly || fixedType || paramType || paramEditId ? 'legacy' : 'skill-studio',
  );

  const [activeLevel, setActiveLevel] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [approvalFilter, setApprovalFilter] = useState('');
  const [sortBy, setSortBy] = useState('updated_desc');

  const [editor, setEditor] = useState(null);
  const [previewItem, setPreviewItem] = useState(null);
  const [submitTarget, setSubmitTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [formDirty, setFormDirty] = useState(false);

  const queryClient = useQueryClient();
  const listPrefix = ['manual-content-items', user?.userId, type];
  const listKey = [...listPrefix, approvalFilter];

  const list = useQuery({
    queryKey: listKey,
    queryFn: ({ signal }) =>
      api.get(`${endpoint}/items/${type}`, {
        params: approvalFilter ? { status: approvalFilter } : undefined,
        signal,
      }),
    staleTime: 60_000,
    refetchInterval: 90_000,
    refetchOnWindowFocus: true,
    enabled: authoringMode === 'legacy' || Boolean(examOnly || fixedType),
  });

  const lookupsQuery = useAuthorLookups();
  const levels = lookupsQuery.levels;
  const activeLevelObj = activeLevel === 'ALL' ? null : levels.find((l) => String(l.id) === String(activeLevel));
  const defaultCreateLevelId = activeLevelObj?.id ?? levels[0]?.id ?? null;

  // Resolve the deep link once its list row is available, then remove the consumed URL parameter.
  const [handledEditId, setHandledEditId] = useState(null);
  if (paramEditId && paramEditId !== handledEditId && Array.isArray(list.data)) {
    const match = list.data.find((x) => Number(x.id) === Number(paramEditId));
    if (match) {
      setEditor(match);
      setHandledEditId(paramEditId);
    }
  }
  useEffect(() => {
    if (paramEditId && handledEditId === paramEditId) {
      const next = new URLSearchParams(searchParams);
      next.delete('editId');
      setSearchParams(next, { replace: true });
    }
  }, [paramEditId, handledEditId, searchParams, setSearchParams]);

  const visibleItems = useMemo(() => {
    const raw = Array.isArray(list.data) ? list.data : [];
    const q = searchTerm.trim().toLowerCase();
    const filtered = raw.filter((item) => {
      if (activeLevel !== 'ALL' && String(item.certificateLevelId) !== String(activeLevel)) return false;
      if (!q) return true;
      return (
        String(item.rowKey || '').toLowerCase().includes(q)
        || String(item.topicTitle || '').toLowerCase().includes(q)
        || String(item.sourceFileName || '').toLowerCase().includes(q)
      );
    });
    return [...filtered].sort((a, b) => {
      if (sortBy === 'title_asc') return String(a.rowKey || '').localeCompare(String(b.rowKey || ''));
      const da = new Date(a.updatedAt || a.submittedAt || 0).getTime();
      const db = new Date(b.updatedAt || b.submittedAt || 0).getTime();
      return db - da || (b.id - a.id);
    });
  }, [list.data, activeLevel, searchTerm, sortBy]);

  const detail = useQuery({
    queryKey: ['manual-content-detail', user?.userId, editor?.id],
    queryFn: async () => normalizeKeys((await api.get(`${endpoint}/items/detail/${editor.id}`)).result),
    enabled: Boolean(editor?.id),
  });

  const previewDetail = useQuery({
    queryKey: ['manual-content-preview', user?.userId, previewItem?.id],
    queryFn: async () => normalizeKeys((await api.get(`${endpoint}/items/detail/${previewItem.id}`)).result),
    enabled: Boolean(previewItem?.id),
  });

  const invalidateAll = async (savedId) => {
    await Promise.all([
      savedId ? queryClient.invalidateQueries({ queryKey: ['manual-content-detail', user?.userId, savedId] }) : Promise.resolve(),
      queryClient.invalidateQueries({ queryKey: listPrefix }),
      queryClient.invalidateQueries({ queryKey: ['content-approvals-mine'] }),
      queryClient.invalidateQueries({ queryKey: ['author-import-batches'] }),
      invalidateSidebarCounters(queryClient),
    ]);
  };

  const save = useMutation({
    mutationFn: async (data) => {
      notify.loading('Đang lưu bản nháp nội dung…', '', { key: 'manual-content-save', maxWaitMs: 30000 });
      const response = editor?.id
        ? await api.put(`${endpoint}/items/${type}/${editor.id}`, data)
        : await api.post(`${endpoint}/items/${type}`, data);
      return { id: response.result, levelId: data.certificateLevelId };
    },
    onSuccess: async (saved) => {
      setFormDirty(false);
      setEditor(null);
      notify.success('Đã lưu bản nháp.', '', {
        key: 'manual-content-save',
        replace: true,
      });
      await invalidateAll(saved.id);
    },
    onError: (err) => notify.apiError(err, 'Chưa lưu được bản nháp', { key: 'manual-content-save', replace: true }),
  });

  const saveAndSubmit = useMutation({
    mutationFn: async (data) => {
      notify.loading('Đang lưu và gửi duyệt nội dung…', '', { key: 'manual-content-save', maxWaitMs: 30000 });
      const response = editor?.id
        ? await api.put(`${endpoint}/items/${type}/${editor.id}`, data)
        : await api.post(`${endpoint}/items/${type}`, data);
      const id = response.result;
      await api.post(`${endpoint}/items/${id}/submit`);
      return { id, levelId: data.certificateLevelId };
    },
    onSuccess: async (saved) => {
      setFormDirty(false);
      setEditor(null);
      notify.success('Đã lưu và gửi Quản trị viên xét duyệt.', '', { key: 'manual-content-save', replace: true });
      await invalidateAll(saved.id);
    },
    onError: (err) => notify.apiError(err, 'Chưa gửi được nội dung để duyệt', { key: 'manual-content-save', replace: true }),
  });

  const send = useMutation({
    mutationFn: async (id) => {
      await api.post(`${endpoint}/items/${id}/submit`);
      return id;
    },
    onSuccess: async (id) => {
      setSubmitTarget(null);
      notify.success('Đã gửi nội dung để Quản trị viên xét duyệt.', '', { key: `manual-content-submit-${id}` });
      await invalidateAll(id);
    },
    onError: (err) => {
      setSubmitTarget(null);
      notify.apiError(err, 'Không gửi được nội dung để duyệt', { key: 'manual-content-submit-err' });
    },
  });

  const del = useMutation({
    mutationFn: (id) => api.delete(`${endpoint}/items/${id}`),
    onSuccess: async (_, id) => {
      setDeleteTarget(null);
      notify.success('Đã xóa bản nháp.');
      await invalidateAll(id);
    },
    onError: (err) => {
      setDeleteTarget(null);
      notify.apiError(err, 'Không xóa được bản nháp');
    },
  });

  async function openEditor(item) {
    if (save.isPending || saveAndSubmit.isPending || send.isPending) return false;
    if (formDirty && editor !== item) {
      const ok = await confirmAction({
        title: 'Bỏ thay đổi chưa lưu?',
        description: 'Nội dung bạn đang soạn hoặc chỉnh sửa chưa được lưu bản nháp.',
        confirmLabel: 'Bỏ thay đổi',
        cancelLabel: 'Tiếp tục chỉnh sửa',
        tone: 'brand',
      });
      if (!ok) return false;
    }
    setFormDirty(false);
    save.reset();
    send.reset();
    setEditor(item);
    return true;
  }

  function handleOpenCreate() {
    if (!defaultCreateLevelId) return;
    const defaultSections = lookupsQuery.sectionsForLevel(defaultCreateLevelId);
    void openEditor({
      initial: {
        certificateLevelId: defaultCreateLevelId,
        ...(type === 'MockTest'
          ? {
              timeLimitMinutes: defaultSections.reduce((sum, s) => sum + (Number(s.durationMinutes) || 0), 0) || 45,
              sections: defaultSections.length > 0
                ? defaultSections.map((s) =>
                    withRowId({
                      title: s.name,
                      certificateSectionCode: s.code,
                      passages: [],
                      questions: [newQuestion()],
                    }),
                  )
                : [withRowId(newMockSection())],
            }
          : {}),
        ...(type === 'PracticeExercise'
          ? { scope: 'LessonQuickCheck', passages: [], questions: [{ ...newQuestion(), points: 1 }] }
          : {}),
      },
    });
  }

  const columns = [
    {
      key: 'rowKey',
      header: tr('Nội dung'),
      render: (row) => {
        const lvl = lookupsQuery.levelById.get(Number(row.certificateLevelId));
        return (
          <div className="min-w-[200px]">
            <p className="rp-jp font-semibold text-rp-text">{formatDisplayTitle(row.rowKey, tr)}</p>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-rp-text-muted">
              {lvl && <span>{lvl.certificate} · {lvl.code}</span>}
              {row.topicTitle && <span>· {row.topicTitle}</span>}
              {row.sourceFileName && <span>· {row.sourceFileName}</span>}
            </div>
            {row.reviewNote && (
              <p className="mt-1 text-xs font-medium text-rp-danger">{trf('Phản hồi Quản trị viên: {0}', { 0: row.reviewNote })}</p>
            )}
          </div>
        );
      },
    },
    {
      key: 'certificateLevelId',
      header: tr('Cấp độ'),
      align: 'center',
      compact: true,
      render: (row) => (
        <Badge tone="neutral" size="sm" icon={false}>
          {row.certificateLevelCode || lookupsQuery.levelById.get(Number(row.certificateLevelId))?.code || '—'}
        </Badge>
      ),
    },
    {
      key: 'status',
      header: tr('Trạng thái'),
      align: 'center',
      compact: true,
      render: (row) => {
        const meta = getAuthorStatusMeta(row.status);
        return <AdminStatusBadge tone={meta.tone} label={meta.label} />;
      },
    },
    {
      key: 'updatedAt',
      header: tr('Cập nhật'),
      align: 'center',
      compact: true,
      render: (row) => (
        <span className="text-xs text-rp-text-2">
          {row.updatedAt ? formatVnDateTime(row.updatedAt) : '—'}
        </span>
      ),
    },
  ];

  const activeAdvancedFilterCount =
    (activeLevel !== 'ALL' ? 1 : 0) +
    (approvalFilter !== '' ? 1 : 0) +
    (sortBy !== 'updated_desc' ? 1 : 0);

  const hasFilters = activeLevel !== 'ALL' || searchTerm.trim() !== '' || approvalFilter !== '';
  const hasListData = Array.isArray(list.data) && list.data.length > 0;
  const isLegacyView = Boolean(examOnly || fixedType || authoringMode === 'legacy');

  const resetFilters = () => {
    setActiveLevel('ALL');
    setSearchTerm('');
    setApprovalFilter('');
    setSortBy('updated_desc');
  };

  const activeFilterChips = useMemo(() => {
    const chips = [];
    if (searchTerm.trim()) {
      chips.push({ key: 'search', icon: Search, label: searchTerm.trim(), onClear: () => setSearchTerm('') });
    }
    if (activeLevel !== 'ALL') {
      const lvl = levels.find((item) => String(item.id) === String(activeLevel));
      chips.push({ key: 'level', label: `${tr('Cấp độ')}: ${lvl?.code || activeLevel}`, onClear: () => setActiveLevel('ALL') });
    }
    if (approvalFilter) {
      chips.push({
        key: 'status',
        label: `${tr('Trạng thái')}: ${tr(getAuthorStatusMeta(approvalFilter).label)}`,
        onClear: () => setApprovalFilter(''),
      });
    }
    if (sortBy !== 'updated_desc') {
      chips.push({ key: 'sort', label: tr('Tên A–Z'), onClear: () => setSortBy('updated_desc') });
    }
    return chips;
  }, [activeLevel, approvalFilter, levels, searchTerm, sortBy, tr]);

  const handleRefresh = () => Promise.all([
    list.refetch({ cancelRefetch: true }),
    lookupsQuery.isError ? lookupsQuery.refetch({ cancelRefetch: true }) : Promise.resolve(),
  ]);
  const isRefreshing = (list.isFetching || lookupsQuery.isFetching) && !list.isPending && !lookupsQuery.isPending;

  return (
    <PageContainer as="div" data-page={pageName} width="default" className="space-y-4">
      <h1 className="sr-only">{tr(heading)}</h1>

      <UnifiedToolbar
        ariaLabel={tr(heading)}
        left={
          isLegacyView && list.isSuccess ? (
            <Badge tone="neutral" size="sm" icon={false}>
              {trf('{0} mục', { 0: visibleItems.length })}
            </Badge>
          ) : null
        }
        tabs={
          modeTabs
            ? modeTabs
            : !examOnly && !fixedType
              ? {
                  label: tr('Chế độ biên soạn'),
                  value: authoringMode,
                  onChange: setAuthoringMode,
                  tabs: [
                    { value: 'skill-studio', label: tr('Soạn câu hỏi'), icon: Sparkles },
                    { value: 'legacy', label: tr('Giáo trình & Bài tập') },
                  ],
                }
              : undefined
        }
        search={
          isLegacyView
            ? {
                value: searchTerm,
                onChange: (e) => setSearchTerm(e.target.value),
                onClear: () => setSearchTerm(''),
                placeholder: 'Tìm theo tên, chủ đề hoặc tên tệp…',
                ariaLabel: 'Tìm kiếm học liệu',
                className: 'sm:max-w-[210px]',
              }
            : undefined
        }
        filters={
          isLegacyView ? (
            <>
              {!examOnly && !fixedType && (
                <CustomSelect
                  fitContent
                  size="sm"
                  value={type}
                  aria-label={tr('Loại học liệu')}
                  onChange={(value) => {
                    if (save.isPending || send.isPending) return;
                    setType(value);
                    void openEditor(null);
                  }}
                  options={Object.entries(definitions).map(([value, item]) => ({
                    value,
                    label: tr(item.label),
                  }))}
                />
              )}

              <FilterPopover
                label="Bộ lọc"
                panelTitle="Bộ lọc & sắp xếp"
                activeCount={activeAdvancedFilterCount}
                hasReset={hasFilters || sortBy !== 'updated_desc'}
                onReset={resetFilters}
                triggerTestId="manual-content-filters-trigger"
              >
                <div className="space-y-3.5">
                  <FilterPopoverSection label="Cấp độ">
                    <div className="flex flex-wrap gap-1.5">
                      <FilterChip active={activeLevel === 'ALL'} onClick={() => setActiveLevel('ALL')}>
                        {tr('Tất cả')}
                      </FilterChip>
                      {levels.map((lvl) => (
                        <FilterChip
                          key={lvl.id}
                          active={String(activeLevel) === String(lvl.id)}
                          onClick={() => setActiveLevel(String(lvl.id))}
                        >
                          {lvl.code}
                        </FilterChip>
                      ))}
                    </div>
                  </FilterPopoverSection>

                  <FilterPopoverSection label="Trạng thái">
                    <div className="flex flex-wrap gap-1.5">
                      {STATUS_FILTER_OPTIONS.map((opt) => (
                        <FilterChip
                          key={opt.value || 'all'}
                          active={approvalFilter === opt.value}
                          onClick={() => setApprovalFilter(opt.value)}
                        >
                          {tr(opt.label)}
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
                        { value: 'updated_desc', label: tr('Mới cập nhật') },
                        { value: 'title_asc', label: tr('Tên A–Z') },
                      ]}
                    />
                  </FilterPopoverSection>
                </div>
              </FilterPopover>
            </>
          ) : null
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {!examOnly && !fixedType && (
              <ActionMenu
                label="Công cụ"
                icon={Layers}
                variant="secondary"
                size="md"
                items={[
                  { key: 'go-bank', label: 'Ngân hàng câu hỏi', icon: Sparkles, to: '/question-bank' },
                  { key: 'go-exams', label: 'Đề thi & Luyện tập', icon: Layers, to: '/exam-builder' },
                  { key: 'go-import', label: 'Nhập học liệu', icon: FolderUp, to: '/bulk-import' },
                  { key: 'go-history', label: 'Lịch sử nhập liệu', icon: History, to: '/bulk-import?view=history' },
                ]}
              />
            )}
            {isLegacyView && (
              <Button
                icon={Plus}
                variant="primary"
                size="md"
                disabled={!defaultCreateLevelId || save.isPending || send.isPending}
                onClick={handleOpenCreate}
                data-testid="create-author-item-btn"
              >
                {examOnly ? tr('Thêm đề thi') : fixedType === 'Lesson' ? tr('Thêm bài học') : tr('Tạo học liệu')}
              </Button>
            )}
          </div>
        }
        refresh={
          isLegacyView
            ? {
                onRefresh: handleRefresh,
                refreshing: isRefreshing,
              }
            : undefined
        }
      />

      {!examOnly && !fixedType && authoringMode === 'skill-studio' ? (
        <SkillQuestionEditor
          onSaved={() => {
            queryClient.invalidateQueries({ queryKey: ['question-bank-v2'] });
            invalidateSidebarCounters(queryClient);
          }}
          onSubmitted={() => {
            queryClient.invalidateQueries({ queryKey: ['question-bank-v2'] });
            queryClient.invalidateQueries({ queryKey: ['content-approvals-mine'] });
            invalidateSidebarCounters(queryClient);
          }}
        />
      ) : (
        <>
          {children}

          <ActiveFilterBar
            items={activeFilterChips}
            count={list.isSuccess ? visibleItems.length : undefined}
            onResetAll={resetFilters}
          />

          {(lookupsQuery.isError || detail.isError) && (
            <Card>
              <ContextualErrorState
                compact
                error={lookupsQuery.error || detail.error}
                title={
                  lookupsQuery.isError
                    ? tr('Chưa tải được danh mục cấp độ và kỹ năng')
                    : tr('Chưa tải được chi tiết mục đang sửa')
                }
                onRetry={() => (lookupsQuery.isError ? lookupsQuery.refetch() : detail.refetch())}
                retrying={lookupsQuery.isFetching || detail.isFetching}
              />
            </Card>
          )}

          <DataRefreshBoundary
            loading={(list.isPending || lookupsQuery.isPending) && !list.data}
            refreshing={isRefreshing}
            error={list.isError ? list.error : null}
            hasData={hasListData}
            context="data"
            loadingLabel={tr('Đang tải danh sách học liệu…')}
            errorTitle={tr('Chưa tải được danh sách học liệu')}
            onRetry={() => list.refetch()}
          >
            <DataTable
              columns={columns}
              rows={visibleItems}
              pageSize={10}
              itemLabel={tr('học liệu')}
              caption={tr(heading)}
              empty={
                <ContextualEmptyState
                  variant={hasFilters ? 'search' : 'compact'}
                  illustration={hasFilters ? 'search' : 'book'}
                  title={
                    hasFilters
                      ? tr('Không tìm thấy học liệu phù hợp bộ lọc.')
                      : trf('Chưa có {0} nào trong danh sách của bạn.', {
                          0: tr(definitions[type]?.label || 'học liệu').toLowerCase(),
                        })
                  }
                  description={
                    hasFilters
                      ? tr('Thử đổi cấp độ, xóa từ khóa hoặc chuyển sang trạng thái khác.')
                      : tr('Nhấn nút tạo mới để soạn bản nháp đầu tiên hoặc nhập học liệu từ tệp.')
                  }
                  actionLabel={hasFilters ? tr('Xóa bộ lọc') : tr('Tạo học liệu')}
                  onAction={() => {
                    if (hasFilters) {
                      resetFilters();
                    } else {
                      handleOpenCreate();
                    }
                  }}
                />
              }
              rowActions={(row) => (
                <div className="inline-flex flex-nowrap items-center justify-center gap-1.5 whitespace-nowrap">
                  <IconButton size="sm" variant="ghost" icon={Eye} label={tr('Xem trước')} onClick={() => setPreviewItem(row)} />
                  <Button
                    size="sm"
                    variant="outline"
                    icon={row.status === 'PendingReview' ? Eye : Pencil}
                    onClick={() => openEditor(row)}
                  >
                    {row.status === 'PendingReview' ? tr('Xem') : row.status === 'Approved' ? tr('Tạo bản sửa') : tr('Sửa')}
                  </Button>
                  {row.status === 'Draft' && (
                    <Button
                      size="sm"
                      icon={Send}
                      disabled={send.isPending || editor?.id === row.id}
                      onClick={() => setSubmitTarget(row)}
                    >
                      {tr('Gửi duyệt')}
                    </Button>
                  )}
                  {(row.status === 'Draft' || row.status === 'Rejected') && (
                    <IconButton
                      size="sm"
                      variant="ghost"
                      icon={Trash2}
                      label={tr('Xóa bản nháp')}
                      onClick={() => setDeleteTarget(row)}
                    />
                  )}
                </div>
              )}
            />
          </DataRefreshBoundary>

          {/* Editor Modal */}
          <Modal
            open={Boolean(editor)}
            onClose={() => {
              setFormDirty(false);
              setEditor(null);
            }}
            beforeClose={() => openEditor(null)}
            title={
              editor?.id
                ? `${tr('Chỉnh sửa')}: ${formatContentTypeLabel(type, tr)}`
                : `${tr('Tạo mới')}: ${formatContentTypeLabel(type, tr)}`
            }
            size={type === 'Lesson' || type === 'MockTest' ? 'fullscreen' : 'xl'}
          >
            {editor && lookupsQuery.data && (editor.id ? (
              detail.data ? (
                <ContentForm
                  key={editor.id}
                  type={type}
                  record={editor}
                  latestRecord={list.data?.find((x) => x.id === editor.id)}
                  initial={detail.data}
                  lookups={lookupsQuery.data}
                  save={save}
                  saveAndSubmit={saveAndSubmit}
                  close={() => openEditor(null)}
                  onDirtyChange={setFormDirty}
                />
              ) : (
                detail.isPending && <SakuraLoader variant="section" context="lesson" delay={140} />
              )
            ) : (
              <ContentForm
                key={type}
                type={type}
                initial={editor.initial ?? {}}
                lookups={lookupsQuery.data}
                save={save}
                saveAndSubmit={saveAndSubmit}
                close={() => openEditor(null)}
                onDirtyChange={setFormDirty}
              />
            ))}
          </Modal>

          {/* Quick Preview Drawer */}
          <Drawer
            open={Boolean(previewItem)}
            onClose={() => setPreviewItem(null)}
            size="lg"
            title={previewItem ? formatDisplayTitle(previewItem.rowKey, tr) : ''}
            subtitle={previewItem ? formatContentTypeLabel(previewItem.entityType || type, tr) : ''}
            footer={
              <div className="flex justify-end gap-2">
                {previewItem && previewItem.status !== 'PendingReview' && (
                  <Button
                    variant="outline"
                    icon={Pencil}
                    onClick={() => {
                      const target = previewItem;
                      setPreviewItem(null);
                      void openEditor(target);
                    }}
                  >
                    {tr('Chỉnh sửa')}
                  </Button>
                )}
                <Button variant="primary" onClick={() => setPreviewItem(null)}>{tr('Đóng')}</Button>
              </div>
            }
          >
            {previewDetail.isPending ? (
              <SakuraLoader variant="section" context="lesson" delay={120} />
            ) : previewDetail.isError ? (
              <ContextualErrorState compact error={previewDetail.error} title={tr('Chưa tải được bản xem trước')} onRetry={() => previewDetail.refetch()} />
            ) : previewDetail.data ? (
              <ContentPreviewPanel type={previewItem.entityType || type} data={previewDetail.data} lookups={lookupsQuery.lookups} />
            ) : null}
          </Drawer>

          {/* Submit Draft Confirm */}
          <AlertDialog
            open={Boolean(submitTarget)}
            onClose={() => setSubmitTarget(null)}
            onConfirm={() => submitTarget && send.mutate(submitTarget.id)}
            loading={send.isPending}
            tone="success"
            title={tr('Gửi Quản trị viên kiểm duyệt?')}
            description={submitTarget ? trf('Mục "{0}" sẽ chuyển sang trạng thái Chờ duyệt.', { 0: formatDisplayTitle(submitTarget.rowKey, tr) }) : ''}
            confirmLabel={tr('Gửi duyệt')}
            cancelLabel={tr('Quay lại')}
          />

          {/* Delete Draft Confirm */}
          <AlertDialog
            open={Boolean(deleteTarget)}
            onClose={() => setDeleteTarget(null)}
            onConfirm={() => deleteTarget && del.mutate(deleteTarget.id)}
            loading={del.isPending}
            tone="danger"
            title={tr('Xóa bản nháp này?')}
            description={deleteTarget ? trf('Bản nháp "{0}" sẽ bị xóa khỏi danh sách chưa gửi duyệt và không thể khôi phục.', { 0: formatDisplayTitle(deleteTarget.rowKey, tr) }) : ''}
            confirmLabel={tr('Xóa bản nháp')}
            cancelLabel={tr('Giữ lại')}
          />
        </>
      )}
    </PageContainer>
  );
}

export default function ManualContentPage() {
  const [params] = useSearchParams();
  const type = String(params.get('type') || '').trim();
  const editId = params.get('editId') || params.get('id');
  const qs = editId ? `?editId=${encodeURIComponent(editId)}` : '';

  if (type === 'Vocabulary') return <Navigate to={`/vocabulary-editor${qs}`} replace />;
  if (type === 'Kanji') return <Navigate to={`/kanji-editor${qs}`} replace />;
  if (type === 'Grammar' || type === 'GrammarPattern') return <Navigate to={`/content-library${qs}`} replace />;
  if (type === 'Lesson') return <Navigate to={`/lesson-cms${qs}`} replace />;
  if (type === 'MockTest' || type === 'FullMockTest') return <Navigate to={`/exam-builder${qs}`} replace />;
  if (type === 'PracticeExercise' || type === 'PracticeSet' || type === 'MixedPractice') {
    const suffix = editId
      ? `${qs}${type === 'PracticeExercise' ? '&source=lesson-exercise' : ''}`
      : '';
    return <Navigate to={`/practice-builder${suffix}`} replace />;
  }
  return <Navigate to="/author-dashboard" replace />;
}
