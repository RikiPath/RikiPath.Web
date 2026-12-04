import { useEffect, useId, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, MessageSquareWarning, Pencil, Plus, Search, Send } from 'lucide-react';
import { useAuth } from '@/app/auth/authContext.js';
import { ContentAuthorShell } from '@/layouts';
import {
  ActiveFilterBar,
  AlertDialog,
  Badge,
  Banner,
  Button,
  Checkbox,
  ContextualEmptyState,
  DataRefreshBoundary,
  Field,
  FilterChip,
  FilterPopover,
  FilterPopoverSection,
  Input,
  Modal,
  RowActions,
  UnifiedToolbar,
  confirmAction,
  cx,
  notify,
} from '@/components/ui';
import { AdminDataTable, AdminStatusBadge, AdminWorkspace } from '@/features/admin/components/AdminPrimitives.jsx';
import {
  createSrsTemplate,
  deleteSrsTemplate,
  getMySrsTemplates,
  submitSrsTemplate,
  updateSrsTemplate,
} from '@/features/content-author/api/srsTemplatesApi.js';
import { useAuthorSessionDraft } from '@/features/content-author/hooks/useAuthorSessionDraft.js';
import SrsCardPreviewModal, { SrsCardPreviewContent } from '@/features/srs/components/SrsCardPreviewModal.jsx';
import {
  formatSrsCardTypeLabel,
  normalizeSrsCardType,
} from '@/features/srs/utils/srsLabels.js';
import {
  PRIMARY_AUTHOR_STATUS_OPTIONS,
  formatDisplayTitle,
  getAuthorStatusMeta,
  isAuthorNeedsRevisionStatus,
  matchesAuthorStatusFilter,
} from '@/features/content-author/utils/authorStatus.js';
import { invalidateSidebarCounters } from '@/features/sidebar-counters/api/sidebarCountersApi.js';
import { useLocale } from '@/locales/locale.js';

const EMPTY_FORM = {
  cardType: 'Vocabulary',
  frontText: '',
  reading: '',
  meaning: '',
  exampleSentence: '',
  exampleMeaning: '',
  showExamples: false,
};

function isLegacyDraftStatus(status) {
  return matchesAuthorStatusFilter(status, 'Draft');
}

function isUnpublishedStatus(status) {
  return status === 'Unpublished' || status === 4;
}

function matchesSrsStatusFilter(status, filterValue) {
  if (!filterValue || filterValue === 'ALL') return true;
  if (filterValue === 'Unpublished') return isUnpublishedStatus(status);
  return matchesAuthorStatusFilter(status, filterValue);
}

function canEditTemplate(status) {
  return (
    isLegacyDraftStatus(status) ||
    isAuthorNeedsRevisionStatus(status) ||
    isUnpublishedStatus(status)
  );
}

function canDeleteTemplate(status) {
  return isLegacyDraftStatus(status) || isAuthorNeedsRevisionStatus(status);
}

export default function SrsTemplatesPage() {
  const { tr, trf } = useLocale();
  const { user } = useAuth();
  const userId = user?.userId ?? user?.id;
  const queryClient = useQueryClient();
  const formId = useId();

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [cardTypeFilter, setCardTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [editorState, setEditorState] = useState(null); // { mode: 'create'|'edit', id?, status?, reviewNote?, unpublishedReason?, form, baseline }
  const [previewMode, setPreviewMode] = useState(false);
  const [restoreDismissed, setRestoreDismissed] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [previewItem, setPreviewItem] = useState(null);
  const [submitTarget, setSubmitTarget] = useState(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const sessionEnabled = !editorState || editorState.mode === 'create';
  const {
    hasRestorable,
    saveStatusLabel,
    saveSnapshot,
    restoreSnapshot,
    clearSnapshot,
  } = useAuthorSessionDraft({
    userId,
    scopeKey: 'srs-template-create',
    enabled: sessionEnabled,
  });

  const trimmedSearch = debouncedSearch;
  const hasActiveFilters = Boolean(trimmedSearch || cardTypeFilter || statusFilter !== 'ALL');

  const listQuery = useQuery({
    queryKey: ['author-srs-templates', { cardType: cardTypeFilter, search: trimmedSearch }],
    queryFn: () =>
      getMySrsTemplates({
        cardType: cardTypeFilter,
        search: trimmedSearch,
      }),
    placeholderData: (prev) => prev,
  });

  const refreshAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['author-srs-templates'] }),
      invalidateSidebarCounters(queryClient),
    ]);
  };

  const saveMut = useMutation({
    mutationFn: async () => {
      const f = editorState.form;
      const trimmedFront = f.frontText.trim();
      const trimmedMeaning = f.meaning.trim();
      const includeExamples = Boolean(f.showExamples);
      const trimmedExample = includeExamples ? f.exampleSentence.trim() : '';
      const trimmedExampleMeaning = includeExamples ? f.exampleMeaning.trim() : '';

      const payload = {
        cardType: f.cardType === 'Kanji' ? 'Kanji' : 'Vocabulary',
        frontText: trimmedFront,
        backText: trimmedMeaning,
        reading: f.reading.trim() || null,
        meaning: trimmedMeaning,
        exampleSentence: trimmedExample || null,
        exampleMeaning: trimmedExampleMeaning || null,
        submitForReview: true,
      };
      if (editorState.mode === 'edit' && editorState.id) {
        return updateSrsTemplate(editorState.id, payload);
      }
      return createSrsTemplate(payload);
    },
    onSuccess: async () => {
      if (editorState?.mode === 'create') {
        clearSnapshot();
      }
      const wasRevision = isAuthorNeedsRevisionStatus(editorState?.status);
      notify.success(
        wasRevision
          ? tr('Đã cập nhật và gửi lại mẫu thẻ để Quản trị viên xét duyệt.')
          : tr('Đã gửi mẫu thẻ lên Quản trị viên xét duyệt.'),
      );
      setEditorState(null);
      setPreviewMode(false);
      setSubmitted(false);
      await refreshAll();
    },
    onError: (err) => notify.apiError(err, tr('Không thể gửi duyệt mẫu thẻ ôn tập')),
  });

  const submitMut = useMutation({
    mutationFn: (id) => submitSrsTemplate(id),
    onSuccess: async () => {
      setSubmitTarget(null);
      notify.success(tr('Đã gửi mẫu thẻ lên Quản trị viên phê duyệt.'));
      await refreshAll();
    },
    onError: (err) => {
      setSubmitTarget(null);
      notify.apiError(err, tr('Không thể gửi duyệt'));
    },
  });

  const deleteMut = useMutation({
    mutationFn: (id) => deleteSrsTemplate(id),
    onSuccess: async () => {
      notify.info(tr('Đã xóa mẫu thẻ ôn tập.'));
      await refreshAll();
    },
    onError: (err) => notify.apiError(err, tr('Không thể xóa mẫu thẻ')),
  });

  function openCreate() {
    setSubmitted(false);
    setPreviewMode(false);
    setRestoreDismissed(false);
    const initialForm = { ...EMPTY_FORM };
    setEditorState({
      mode: 'create',
      form: initialForm,
      baseline: JSON.stringify(initialForm),
    });
  }

  function openEdit(item) {
    setSubmitted(false);
    setPreviewMode(false);
    const hasExample = Boolean(item.exampleSentence || item.exampleMeaning);
    const initialForm = {
      cardType: normalizeSrsCardType(item.cardType),
      frontText: item.frontText || '',
      reading: item.reading || '',
      meaning: item.meaning || item.backText || '',
      exampleSentence: item.exampleSentence || '',
      exampleMeaning: item.exampleMeaning || '',
      showExamples: hasExample,
    };
    setEditorState({
      mode: 'edit',
      id: item.id,
      status: item.status,
      reviewNote: item.reviewNote || '',
      unpublishedReason: item.unpublishedReason || '',
      form: initialForm,
      baseline: JSON.stringify(initialForm),
    });
  }

  function updateForm(patch) {
    setEditorState((prev) => {
      if (!prev) return prev;
      const nextForm = { ...prev.form, ...patch };
      if (prev.mode === 'create') {
        saveSnapshot(nextForm);
      }
      return { ...prev, form: nextForm };
    });
  }

  const formDirty = Boolean(editorState && JSON.stringify(editorState.form) !== editorState.baseline);

  async function requestCloseEditor() {
    if (saveMut.isPending) return false;
    if (formDirty) {
      const ok = await confirmAction({
        title: 'Bỏ thay đổi chưa gửi?',
        description: 'Thay đổi trên mẫu thẻ này sẽ không được gửi lên hệ thống.',
        confirmLabel: 'Bỏ thay đổi',
        cancelLabel: 'Tiếp tục chỉnh sửa',
        tone: 'brand',
      });
      if (!ok) return false;
    }
    if (editorState?.mode === 'create') {
      clearSnapshot();
    }
    setPreviewMode(false);
    setEditorState(null);
    return true;
  }

  function handleFormSubmit(e) {
    e.preventDefault();
    if (!editorState || saveMut.isPending) return;
    setSubmitted(true);
    const front = editorState.form.frontText.trim();
    const meaning = editorState.form.meaning.trim();
    if (!front || !meaning) return;
    saveMut.mutate();
  }

  async function handleDelete(item) {
    const ok = await confirmAction({
      title: tr('Xóa mẫu thẻ ôn tập?'),
      description: trf('Mẫu thẻ “{0}” sẽ bị xóa khỏi danh sách của bạn và không thể khôi phục.', { 0: item.frontText }),
      confirmLabel: tr('Xác nhận xóa'),
      cancelLabel: tr('Giữ lại'),
      tone: 'danger',
    });
    if (ok) deleteMut.mutate(item.id);
  }

  const allItems = useMemo(() => listQuery.data || [], [listQuery.data]);
  const hasLegacyDrafts = useMemo(
    () => allItems.some((item) => isLegacyDraftStatus(item.status)),
    [allItems],
  );
  const hasUnpublished = useMemo(
    () => allItems.some((item) => isUnpublishedStatus(item.status)),
    [allItems],
  );

  const items = useMemo(
    () => allItems.filter((item) => matchesSrsStatusFilter(item.status, statusFilter)),
    [allItems, statusFilter],
  );

  const statusFilterOptions = useMemo(() => {
    const base = PRIMARY_AUTHOR_STATUS_OPTIONS.map((opt) => ({ value: opt.value, label: tr(opt.label) }));
    if (hasLegacyDrafts) base.push({ value: 'Draft', label: tr('Chưa gửi duyệt') });
    if (hasUnpublished) base.push({ value: 'Unpublished', label: tr('Ngừng xuất bản') });
    return base;
  }, [hasLegacyDrafts, hasUnpublished, tr]);

  const activeFilterCount = (cardTypeFilter ? 1 : 0) + (statusFilter !== 'ALL' ? 1 : 0);

  const resetFilters = () => {
    setSearch('');
    setCardTypeFilter('');
    setStatusFilter('ALL');
  };

  const activeFilterChips = useMemo(() => {
    const chips = [];
    if (trimmedSearch) {
      chips.push({ key: 'search', icon: Search, label: trimmedSearch, onClear: () => setSearch('') });
    }
    if (cardTypeFilter) {
      chips.push({
        key: 'cardType',
        label: `${tr('Loại thẻ')}: ${formatSrsCardTypeLabel(cardTypeFilter, tr)}`,
        onClear: () => setCardTypeFilter(''),
      });
    }
    if (statusFilter !== 'ALL') {
      const label = statusFilterOptions.find((opt) => opt.value === statusFilter)?.label || tr(getAuthorStatusMeta(statusFilter).label);
      chips.push({
        key: 'status',
        label: `${tr('Trạng thái')}: ${label}`,
        onClear: () => setStatusFilter('ALL'),
      });
    }
    return chips;
  }, [cardTypeFilter, statusFilter, statusFilterOptions, tr, trimmedSearch]);

  const columns = [
    {
      key: 'frontText',
      header: tr('Mặt trước'),
      align: 'left',
      render: (row) => (
        <div className="min-w-[140px] space-y-1">
          <p className="rp-jp text-base font-bold text-rp-text">{formatDisplayTitle(row.frontText, tr)}</p>
          {(row.reviewNote || (row.unpublishedReason && isUnpublishedStatus(row.status))) && (
            <span className="inline-flex items-center gap-1 rounded-full bg-rp-danger-bg px-2 py-0.5 text-[11px] font-semibold text-rp-danger">
              <MessageSquareWarning className="h-3 w-3 shrink-0" aria-hidden="true" />
              {row.reviewNote ? tr('Có phản hồi') : tr('Có lý do ngừng xuất bản')}
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'reading',
      header: tr('Cách đọc'),
      align: 'left',
      render: (row) => (
        <span className="rp-jp text-sm font-medium text-rp-brand-strong">
          {row.reading || '—'}
        </span>
      ),
    },
    {
      key: 'meaning',
      header: tr('Nghĩa'),
      align: 'left',
      render: (row) => (
        <span className="line-clamp-2 max-w-[320px] text-sm text-rp-text-2">
          {row.meaning || row.backText || '—'}
        </span>
      ),
    },
    {
      key: 'cardType',
      header: tr('Loại thẻ'),
      align: 'center',
      compact: true,
      render: (row) => (
        <Badge tone="brand" size="sm" icon={false}>
          {formatSrsCardTypeLabel(row.cardType, tr)}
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
        return <AdminStatusBadge tone={meta.tone} label={tr(meta.label)} />;
      },
    },
  ];

  const form = editorState?.form;
  const frontError = submitted && !form?.frontText.trim() ? tr('Vui lòng nhập mặt trước') : undefined;
  const meaningError = submitted && !form?.meaning.trim() ? tr('Vui lòng nhập nghĩa tiếng Việt') : undefined;
  const submitButtonLabel = isAuthorNeedsRevisionStatus(editorState?.status)
    ? tr('Gửi lại')
    : tr('Gửi duyệt');

  return (
    <ContentAuthorShell breadcrumb={tr('Thẻ ôn tập')}>
      <AdminWorkspace viewportLocked page="SrsTemplates">
        <h1 className="sr-only">{tr('Thẻ ôn tập')}</h1>

        <UnifiedToolbar
          ariaLabel={tr('Thẻ ôn tập')}
          summary={{
            count: items.length,
            totalCount: allItems.length,
            label: tr('mẫu thẻ'),
            loading: listQuery.isPending,
          }}
          search={{
            value: search,
            onChange: (e) => setSearch(e.target.value),
            onClear: () => {
              setSearch('');
              setDebouncedSearch('');
            },
            placeholder: 'Tìm mặt trước, cách đọc hoặc nghĩa…',
            ariaLabel: 'Tìm mẫu thẻ ôn tập',
            className: 'sm:max-w-[260px]',
          }}
          filters={
            <FilterPopover activeCount={activeFilterCount} onReset={resetFilters}>
              <div className="space-y-4">
                <FilterPopoverSection label="Loại thẻ">
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { value: '', label: tr('Tất cả') },
                      { value: 'Vocabulary', label: tr('Từ vựng') },
                      { value: 'Kanji', label: tr('Hán tự') },
                    ].map((opt) => (
                      <FilterChip
                        key={opt.value || 'all'}
                        active={cardTypeFilter === opt.value}
                        onClick={() => setCardTypeFilter(opt.value)}
                      >
                        {opt.label}
                      </FilterChip>
                    ))}
                  </div>
                </FilterPopoverSection>

                <FilterPopoverSection label="Trạng thái">
                  <div className="flex flex-wrap gap-1.5">
                    {statusFilterOptions.map((opt) => (
                      <FilterChip
                        key={opt.value}
                        active={statusFilter === opt.value}
                        onClick={() => setStatusFilter(opt.value)}
                      >
                        {opt.label}
                      </FilterChip>
                    ))}
                  </div>
                </FilterPopoverSection>
              </div>
            </FilterPopover>
          }
          actions={
            <Button type="button" variant="primary" size="md" icon={Plus} onClick={openCreate}>
              {tr('Tạo thẻ ôn tập')}
            </Button>
          }
          refresh={{
            onRefresh: () => listQuery.refetch({ cancelRefetch: true }),
            refreshing: listQuery.isFetching && !listQuery.isPending,
          }}
        />

        <ActiveFilterBar
          items={activeFilterChips}
          count={listQuery.isSuccess ? items.length : undefined}
          onResetAll={resetFilters}
        />

        <DataRefreshBoundary
          query={listQuery}
          hasData={allItems.length > 0}
          context="lesson"
          fillHeight
          loadingLabel={tr('Đang tải danh sách mẫu thẻ ôn tập…')}
          errorTitle={tr('Chưa tải được danh sách mẫu thẻ ôn tập')}
          onRetry={() => listQuery.refetch()}
        >
          {items.length === 0 ? (
            <ContextualEmptyState
              variant={hasActiveFilters ? 'search' : 'compact'}
              illustration={hasActiveFilters ? 'search' : 'flashcard'}
              title={hasActiveFilters ? tr('Không tìm thấy kết quả phù hợp') : tr('Chưa có mẫu thẻ ôn tập nào')}
              description={
                hasActiveFilters
                  ? tr('Hãy thử từ khóa khác hoặc xóa bộ lọc để xem toàn bộ mẫu thẻ của bạn.')
                  : tr('Nhấn “Tạo thẻ ôn tập” để biên soạn thẻ mới, xem trước và gửi Quản trị viên phê duyệt.')
              }
              action={
                hasActiveFilters ? (
                  <Button type="button" variant="outline" onClick={resetFilters}>
                    {tr('Xóa bộ lọc')}
                  </Button>
                ) : (
                  <Button type="button" variant="primary" icon={Plus} onClick={openCreate}>
                    {tr('Tạo thẻ ôn tập')}
                  </Button>
                )
              }
            />
          ) : (
            <AdminDataTable
              columns={columns}
              rows={items}
              keyField="id"
              pageSize={12}
              itemLabel="mẫu thẻ"
              fillHeight
              showTotal={false}
              showPageJump={false}
              actionsHeader={tr('Thao tác')}
              onRowClick={(row) => setPreviewItem(row)}
              rowActions={(row) => {
                const editable = canEditTemplate(row.status);
                const deletable = canDeleteTemplate(row.status);
                const isLegacyDraft = isLegacyDraftStatus(row.status);
                const needsRevision = isAuthorNeedsRevisionStatus(row.status);
                const isSubmitting = submitMut.isPending && submitMut.variables === row.id;
                const isDeleting = deleteMut.isPending && deleteMut.variables === row.id;

                return (
                  <RowActions
                    items={[
                      {
                        key: 'view',
                        kind: 'view',
                        tooltip: tr('Xem chi tiết'),
                        onClick: () => setPreviewItem(row),
                      },
                      ...(editable
                        ? [
                            {
                              key: 'edit',
                              kind: 'edit',
                              tooltip: tr('Chỉnh sửa'),
                              tone: needsRevision ? 'warning' : 'neutral',
                              onClick: () => openEdit(row),
                            },
                          ]
                        : []),
                      ...(isLegacyDraft
                        ? [
                            {
                              key: 'submit',
                              kind: 'submit',
                              tooltip: tr('Gửi duyệt'),
                              tone: 'success',
                              loading: isSubmitting,
                              disabled: isSubmitting || isDeleting,
                              onClick: () => setSubmitTarget(row),
                            },
                          ]
                        : []),
                      ...(deletable
                        ? [
                            {
                              key: 'delete',
                              kind: 'delete',
                              tooltip: tr('Xóa'),
                              disabled: isSubmitting || isDeleting,
                              onClick: () => handleDelete(row),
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

        {/* Create / Edit Modal */}
        <Modal
          variant="form"
          open={Boolean(editorState)}
          onClose={() => {
            setPreviewMode(false);
            setEditorState(null);
          }}
          beforeClose={requestCloseEditor}
          dismissible={!saveMut.isPending}
          title={
            editorState?.mode === 'edit'
              ? isAuthorNeedsRevisionStatus(editorState?.status)
                ? tr('Chỉnh sửa & gửi lại thẻ ôn tập')
                : tr('Chỉnh sửa thẻ ôn tập')
              : tr('Tạo thẻ ôn tập mới')
          }
          size="md"
          footer={(
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-rp-text-muted">
                {editorState?.mode === 'create' && formDirty && saveStatusLabel ? tr(saveStatusLabel) : ''}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={saveMut.isPending}
                  onClick={requestCloseEditor}
                >
                  {tr('Hủy')}
                </Button>
                <Button
                  type="button"
                  variant={previewMode ? 'secondary' : 'outline'}
                  icon={previewMode ? Pencil : Eye}
                  disabled={saveMut.isPending}
                  onClick={() => setPreviewMode((prev) => !prev)}
                >
                  {previewMode ? tr('Quay lại chỉnh sửa') : tr('Xem trước')}
                </Button>
                <Button
                  type="submit"
                  form={formId}
                  variant="primary"
                  icon={Send}
                  loading={saveMut.isPending}
                  disabled={saveMut.isPending}
                >
                  {submitButtonLabel}
                </Button>
              </div>
            </div>
          )}
        >
          {form && (
            <form id={formId} noValidate onSubmit={handleFormSubmit} className="rounded-rp-card border border-rp-line bg-rp-surface p-4 shadow-rp-card sm:p-5 space-y-3.5">
              {editorState?.mode === 'create' && hasRestorable && !restoreDismissed && !formDirty && (
                <Banner
                  tone="info"
                  title={tr('Phát hiện nội dung đang soạn dở ở phiên này')}
                  actions={
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        onClick={() => {
                          const snap = restoreSnapshot();
                          if (snap) {
                            setEditorState((prev) => (prev ? { ...prev, form: snap } : prev));
                          }
                          setRestoreDismissed(true);
                        }}
                      >
                        {tr('Khôi phục')}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          clearSnapshot();
                          setRestoreDismissed(true);
                        }}
                      >
                        {tr('Bỏ qua')}
                      </Button>
                    </div>
                  }
                >
                  {tr('Bạn có thể khôi phục nội dung thẻ vừa soạn dở trước đó.')}
                </Banner>
              )}

              {editorState?.reviewNote && (
                <Banner tone="danger" title={tr('Phản hồi từ Quản trị viên')}>
                  {editorState.reviewNote}
                </Banner>
              )}

              {editorState?.unpublishedReason && isUnpublishedStatus(editorState?.status) && (
                <Banner tone="warning" title={tr('Lý do ngừng xuất bản')}>
                  {editorState.unpublishedReason}
                </Banner>
              )}

              {previewMode ? (
                <SrsCardPreviewContent
                  item={form}
                  statusBadge={editorState?.status ? (
                    <AdminStatusBadge
                      tone={getAuthorStatusMeta(editorState.status).tone}
                      label={tr(getAuthorStatusMeta(editorState.status).label)}
                    />
                  ) : null}
                />
              ) : (
                <>
                  <Field label={tr('Loại thẻ')}>
                    {() => (
                      <div className="grid grid-cols-2 gap-2">
                        {[
                          { id: 'Vocabulary', label: tr('Từ vựng') },
                          { id: 'Kanji', label: tr('Hán tự') },
                        ].map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => updateForm({ cardType: opt.id })}
                            className={cx(
                              'rp-focus flex h-10 items-center justify-center rounded-xl border text-sm font-bold transition-colors',
                              form.cardType === opt.id
                                ? 'border-rp-brand bg-rp-brand-tint text-rp-brand-strong'
                                : 'border-rp-line bg-rp-surface text-rp-text hover:bg-rp-muted/50',
                            )}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </Field>

                  <Field label={tr('Mặt trước')} required error={frontError}>
                    {({ id, describedBy, invalid }) => (
                      <Input
                        id={id}
                        value={form.frontText}
                        maxLength={200}
                        onChange={(e) => updateForm({ frontText: e.target.value })}
                        placeholder={tr('Ví dụ: 図書館 hoặc 水')}
                        invalid={invalid}
                        aria-describedby={describedBy}
                      />
                    )}
                  </Field>

                  <Field label={tr('Cách đọc')}>
                    {({ id, describedBy }) => (
                      <Input
                        id={id}
                        value={form.reading}
                        maxLength={200}
                        onChange={(e) => updateForm({ reading: e.target.value })}
                        placeholder="としょかん / すい・みず"
                        aria-describedby={describedBy}
                      />
                    )}
                  </Field>

                  <Field label={tr('Nghĩa tiếng Việt')} required error={meaningError}>
                    {({ id, describedBy, invalid }) => (
                      <Input
                        id={id}
                        value={form.meaning}
                        maxLength={400}
                        onChange={(e) => updateForm({ meaning: e.target.value })}
                        placeholder={tr('Ví dụ: Thư viện')}
                        invalid={invalid}
                        aria-describedby={describedBy}
                      />
                    )}
                  </Field>

                  <Checkbox
                    checked={Boolean(form.showExamples)}
                    onChange={(e) => updateForm({ showExamples: e.target.checked })}
                    label={tr('Thêm câu ví dụ')}
                  />

                  {form.showExamples && (
                    <div className="space-y-3">
                      <Field label={tr('Câu ví dụ')}>
                        {({ id }) => (
                          <Input
                            id={id}
                            value={form.exampleSentence}
                            maxLength={500}
                            onChange={(e) => updateForm({ exampleSentence: e.target.value })}
                            placeholder="図書館で本を読みます。"
                          />
                        )}
                      </Field>
                      <Field label={tr('Nghĩa câu ví dụ')}>
                        {({ id }) => (
                          <Input
                            id={id}
                            value={form.exampleMeaning}
                            maxLength={500}
                            onChange={(e) => updateForm({ exampleMeaning: e.target.value })}
                            placeholder={tr('Tôi đọc sách ở thư viện.')}
                          />
                        )}
                      </Field>
                    </div>
                  )}
                </>
              )}
            </form>
          )}
        </Modal>

        <AlertDialog
          open={Boolean(submitTarget)}
          onClose={() => setSubmitTarget(null)}
          onConfirm={() => submitTarget && submitMut.mutate(submitTarget.id)}
          loading={submitMut.isPending}
          tone="success"
          title={tr('Gửi mẫu thẻ để xét duyệt?')}
          description={submitTarget ? trf('Mẫu thẻ “{0}” sẽ được chuyển tới Quản trị viên phê duyệt.', { 0: submitTarget.frontText }) : ''}
          confirmLabel={tr('Gửi duyệt')}
          cancelLabel={tr('Quay lại')}
        />

        <SrsCardPreviewModal
          open={Boolean(previewItem)}
          item={previewItem}
          title={tr('Chi tiết thẻ ôn tập')}
          statusBadge={previewItem ? (
            <AdminStatusBadge
              tone={getAuthorStatusMeta(previewItem.status).tone}
              label={tr(getAuthorStatusMeta(previewItem.status).label)}
            />
          ) : null}
          banner={
            previewItem && (previewItem.reviewNote || (previewItem.unpublishedReason && isUnpublishedStatus(previewItem.status))) ? (
              <div className="space-y-2">
                {previewItem.reviewNote && (
                  <Banner tone="danger" title={tr('Phản hồi từ Quản trị viên')}>
                    {previewItem.reviewNote}
                  </Banner>
                )}
                {previewItem.unpublishedReason && isUnpublishedStatus(previewItem.status) && (
                  <Banner tone="warning" title={tr('Lý do ngừng xuất bản')}>
                    {previewItem.unpublishedReason}
                  </Banner>
                )}
              </div>
            ) : null
          }
          versionLabel=""
          onClose={() => setPreviewItem(null)}
          footer={previewItem && (
            <>
              <Button type="button" variant="secondary" size="sm" onClick={() => setPreviewItem(null)}>
                {tr('Đóng')}
              </Button>
              {canEditTemplate(previewItem.status) && (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  icon={Pencil}
                  onClick={() => {
                    const target = previewItem;
                    setPreviewItem(null);
                    openEdit(target);
                  }}
                >
                  {isAuthorNeedsRevisionStatus(previewItem.status) ? tr('Chỉnh sửa & gửi lại') : tr('Chỉnh sửa')}
                </Button>
              )}
            </>
          )}
        />
      </AdminWorkspace>
    </ContentAuthorShell>
  );
}
