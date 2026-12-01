import { useId, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Layers, Plus, X } from 'lucide-react';
import { ContentAuthorShell } from '@/layouts';
import {
  Badge,
  Button,
  Checkbox,
  ContextualEmptyState,
  CustomSelect,
  DataRefreshBoundary,
  Field,
  Input,
  Modal,
  PageContainer,
  SegmentedControl,
  UnifiedToolbar,
  confirmAction,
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
import {
  createSrsTemplate,
  deleteSrsTemplate,
  getMySrsTemplates,
  submitSrsTemplate,
  updateSrsTemplate,
} from '@/features/content-author/api/srsTemplatesApi.js';
import SrsCardPreviewModal from '@/features/srs/components/SrsCardPreviewModal.jsx';
import {
  formatSrsCardTypeLabel,
  normalizeSrsCardType,
} from '@/features/srs/utils/srsLabels.js';
import { getContentStatusMeta } from '@/features/content-author/utils/contentStatusModel.js';
import { useLocale } from '@/locales/locale.js';
import { invalidateSidebarCounters } from '@/features/sidebar-counters/api/sidebarCountersApi.js';

const EMPTY_FORM = {
  cardType: 'Vocabulary',
  frontText: '',
  reading: '',
  meaning: '',
  exampleSentence: '',
  exampleMeaning: '',
  showExamples: false,
};

function canEditTemplate(status) {
  return (
    status === 'Draft' ||
    status === 0 ||
    status === 'Rejected' ||
    status === 3 ||
    status === 'Unpublished' ||
    status === 4 ||
    status === 'ChangesRequested' ||
    status === 5
  );
}

function canDeleteTemplate(status) {
  return status === 'Draft' || status === 0 || status === 'Rejected' || status === 3;
}

export default function SrsTemplatesPage() {
  const { pathname } = useLocation();
  const { tr, trf } = useLocale();
  const queryClient = useQueryClient();
  const formId = useId();

  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search.trim(), 300);
  const [cardTypeFilter, setCardTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [editorState, setEditorState] = useState(null);
  const [submitted, setSubmitted] = useState(false);
  const [previewItem, setPreviewItem] = useState(null);

  const hasActiveFilters = Boolean(search.trim() || cardTypeFilter || statusFilter);

  const listQuery = useQuery({
    queryKey: ['author-srs-templates', { status: statusFilter, cardType: cardTypeFilter, search: debouncedSearch }],
    queryFn: () =>
      getMySrsTemplates({
        status: statusFilter,
        cardType: cardTypeFilter,
        search: debouncedSearch,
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
      };
      if (editorState.mode === 'edit' && editorState.id) {
        return updateSrsTemplate(editorState.id, payload);
      }
      return createSrsTemplate(payload);
    },
    onSuccess: async () => {
      notify.success(tr('Đã lưu thẻ mẫu SRS (bản nháp).'));
      setEditorState(null);
      setSubmitted(false);
      await refreshAll();
    },
    onError: (err) => notify.apiError(err, tr('Không thể lưu thẻ mẫu SRS')),
  });

  const submitMut = useMutation({
    mutationFn: (id) => submitSrsTemplate(id),
    onSuccess: async () => {
      notify.success(tr('Đã gửi thẻ mẫu lên Quản trị viên phê duyệt.'));
      await refreshAll();
    },
    onError: (err) => notify.apiError(err, tr('Không thể gửi duyệt')),
  });

  const deleteMut = useMutation({
    mutationFn: (id) => deleteSrsTemplate(id),
    onSuccess: async () => {
      notify.info(tr('Đã xóa thẻ mẫu nháp.'));
      await refreshAll();
    },
    onError: (err) => notify.apiError(err, tr('Không thể xóa thẻ mẫu')),
  });

  function openCreate() {
    setSubmitted(false);
    setEditorState({ mode: 'create', form: { ...EMPTY_FORM } });
  }

  function openEdit(item) {
    setSubmitted(false);
    const hasExample = Boolean(item.exampleSentence || item.exampleMeaning);
    setEditorState({
      mode: 'edit',
      id: item.id,
      form: {
        cardType: normalizeSrsCardType(item.cardType),
        frontText: item.frontText || '',
        reading: item.reading || '',
        meaning: item.meaning || item.backText || '',
        exampleSentence: item.exampleSentence || '',
        exampleMeaning: item.exampleMeaning || '',
        showExamples: hasExample,
      },
    });
  }

  function updateForm(patch) {
    setEditorState((prev) => (prev ? { ...prev, form: { ...prev.form, ...patch } } : prev));
  }

  function handleFormSubmit(e) {
    e.preventDefault();
    if (!editorState || saveMut.isPending) return;
    setSubmitted(true);
    if (!editorState.form.frontText.trim() || !editorState.form.meaning.trim()) return;
    saveMut.mutate();
  }

  async function handleDelete(item) {
    const ok = await confirmAction({
      title: tr('Xóa thẻ mẫu SRS?'),
      description: trf('Bản nháp “{0}” sẽ bị xóa khỏi danh sách biên soạn và không thể khôi phục.', { 0: item.frontText }),
      confirmLabel: tr('Xác nhận xóa'),
      cancelLabel: tr('Giữ lại'),
      tone: 'danger',
    });
    if (ok) deleteMut.mutate(item.id);
  }

  const items = listQuery.data || [];
  const form = editorState?.form;
  const frontError = submitted && !form?.frontText.trim() ? tr('Vui lòng nhập mặt trước') : undefined;
  const meaningError = submitted && !form?.meaning.trim() ? tr('Vui lòng nhập nghĩa tiếng Việt') : undefined;

  const resetFilters = () => {
    setSearch('');
    setCardTypeFilter('');
    setStatusFilter('');
  };

  const columns = [
    {
      key: 'frontText',
      header: tr('Nội dung thẻ'),
      align: 'left',
      render: (row) => (
        <div className="min-w-0 max-w-[360px] space-y-0.5">
          <div className="flex flex-wrap items-baseline gap-2">
            <span lang="ja" className="rp-jp font-bold text-rp-text">{row.frontText}</span>
            {row.reading && (
              <span lang="ja" className="rp-jp text-xs text-rp-brand-strong">{row.reading}</span>
            )}
          </div>
          <p className="truncate text-xs text-rp-text-2">{row.meaning || row.backText}</p>
          {row.reviewNote && (
            <p className="line-clamp-2 text-[11px] text-rp-danger">{tr('Ghi chú duyệt')}: {row.reviewNote}</p>
          )}
        </div>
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
      key: 'jlptLevel',
      header: tr('Cấp độ'),
      align: 'center',
      compact: true,
      render: (row) => (
        row.jlptLevel
          ? <Badge tone="neutral" size="sm" icon={false}>{row.jlptLevel}</Badge>
          : <span className="text-xs text-rp-text-muted">—</span>
      ),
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
      key: 'version',
      header: tr('Phiên bản'),
      align: 'center',
      compact: true,
      render: (row) => (
        <span className="tabular-nums text-xs font-medium text-rp-text-muted">
          {trf('Bản {0}', { 0: row.version || 1 })}
        </span>
      ),
    },
  ];

  const resetPageKey = `${debouncedSearch}|${cardTypeFilter}|${statusFilter}`;

  return (
    <ContentAuthorShell pathname={pathname} breadcrumb={tr('Thẻ mẫu SRS')}>
      <PageContainer width="default" density="comfortable" className="space-y-4 sm:space-y-5 text-rp-text">
        <AuthorPageHeaderCard
          icon={Layers}
          eyebrow="Biên soạn thẻ ghi nhớ"
          title="Thẻ mẫu SRS"
          description="Biên soạn thẻ Từ vựng và Hán tự, xem trước như Học viên và gửi Quản trị viên phê duyệt."
          actions={
            <Button type="button" variant="primary" size="md" icon={Plus} onClick={openCreate}>
              {tr('Tạo thẻ mẫu SRS')}
            </Button>
          }
        />

        {(items.length > 0 || hasActiveFilters) && (
          <UnifiedToolbar
            search={{
              value: search,
              onChange: (e) => setSearch(e.target.value),
              onClear: () => setSearch(''),
              placeholder: 'Tìm mặt trước, cách đọc hoặc nghĩa…',
              ariaLabel: 'Tìm thẻ mẫu SRS',
            }}
            filters={
              <>
                <CustomSelect
                  fitContent
                  size="md"
                  aria-label={tr('Loại thẻ')}
                  value={cardTypeFilter}
                  onChange={setCardTypeFilter}
                  options={[
                    { value: '', label: tr('Tất cả') },
                    { value: 'Vocabulary', label: tr('Từ vựng') },
                    { value: 'Kanji', label: tr('Hán tự') },
                  ]}
                />
                <CustomSelect
                  fitContent
                  size="md"
                  aria-label={tr('Trạng thái')}
                  value={statusFilter}
                  onChange={setStatusFilter}
                  options={[
                    { value: '', label: tr('Tất cả') },
                    { value: 'Draft', label: tr('Bản nháp') },
                    { value: 'PendingReview', label: tr('Chờ duyệt') },
                    { value: 'Published', label: tr('Đã xuất bản') },
                    { value: 'Rejected', label: tr('Từ chối') },
                    { value: 'Unpublished', label: tr('Ngừng sử dụng') },
                  ]}
                />
              </>
            }
            actions={
              hasActiveFilters ? (
                <Button type="button" variant="ghost" size="md" icon={X} onClick={resetFilters}>
                  {tr('Xóa bộ lọc')}
                </Button>
              ) : null
            }
            refresh={{
              onRefresh: () => listQuery.refetch({ cancelRefetch: true }),
              refreshing: listQuery.isFetching && !listQuery.isPending,
              disabled: listQuery.isPending,
            }}
          />
        )}

        <DataRefreshBoundary
          query={listQuery}
          hasData={items.length > 0}
          context="flashcard"
          loadingLabel={tr('Đang tải danh sách thẻ mẫu SRS…')}
          errorTitle={tr('Chưa tải được danh sách thẻ mẫu SRS')}
        >
          {items.length === 0 ? (
            <ContextualEmptyState
              variant={hasActiveFilters ? 'search' : 'default'}
              illustration={hasActiveFilters ? 'search' : 'flashcard'}
              title={hasActiveFilters ? tr('Không tìm thấy kết quả phù hợp') : tr('Chưa có thẻ mẫu SRS nào')}
              description={
                hasActiveFilters
                  ? tr('Hãy thử từ khóa khác hoặc xóa bộ lọc để xem toàn bộ thẻ mẫu của bạn.')
                  : tr('Nhấn “Tạo thẻ mẫu SRS” để biên soạn thẻ mới, xem trước và gửi Quản trị viên phê duyệt.')
              }
              action={
                hasActiveFilters ? (
                  <Button type="button" variant="outline" onClick={resetFilters}>
                    {tr('Xóa bộ lọc')}
                  </Button>
                ) : (
                  <Button type="button" variant="primary" icon={Plus} onClick={openCreate}>
                    {tr('Tạo thẻ mẫu SRS')}
                  </Button>
                )
              }
            />
          ) : (
            <AdminDataTable
              columns={columns}
              rows={items}
              keyField="id"
              resetPageKey={resetPageKey}
              itemLabel="thẻ mẫu"
              rowActions={(item) => {
                const editable = canEditTemplate(item.status);
                const deletable = canDeleteTemplate(item.status);
                const isBusy =
                  (submitMut.isPending && submitMut.variables === item.id) ||
                  (deleteMut.isPending && deleteMut.variables === item.id);
                return (
                  <AdminRowActions>
                    <AdminIconAction
                      kind="view"
                      tooltip="Xem trước"
                      onClick={() => setPreviewItem(item)}
                    />
                    {editable && (
                      <>
                        <AdminIconAction
                          kind="edit"
                          tone="brand"
                          tooltip="Sửa"
                          disabled={isBusy}
                          onClick={() => openEdit(item)}
                        />
                        <AdminIconAction
                          kind="send"
                          tone="success"
                          tooltip="Gửi duyệt"
                          disabled={isBusy}
                          onClick={() => submitMut.mutate(item.id)}
                        />
                      </>
                    )}
                    {deletable && (
                      <AdminIconAction
                        kind="delete"
                        tone="danger"
                        tooltip="Xóa bản nháp"
                        disabled={isBusy}
                        onClick={() => handleDelete(item)}
                      />
                    )}
                  </AdminRowActions>
                );
              }}
            />
          )}
        </DataRefreshBoundary>

        <Modal
          variant="form"
          open={Boolean(editorState)}
          onClose={saveMut.isPending ? undefined : () => setEditorState(null)}
          title={editorState?.mode === 'edit' ? tr('Chỉnh sửa thẻ mẫu SRS') : tr('Tạo thẻ mẫu SRS mới')}
          size="md"
          footer={(
            <>
              <Button
                type="button"
                variant="secondary"
                disabled={saveMut.isPending}
                onClick={() => setEditorState(null)}
              >
                {tr('Hủy')}
              </Button>
              <Button
                type="submit"
                form={formId}
                variant="primary"
                loading={saveMut.isPending}
                disabled={saveMut.isPending}
              >
                {tr('Lưu bản nháp')}
              </Button>
            </>
          )}
        >
          {form && (
            <form id={formId} noValidate onSubmit={handleFormSubmit} className="space-y-3.5">
              <Field label={tr('Loại thẻ')}>
                {() => (
                  <SegmentedControl
                    fullWidth
                    label={tr('Loại thẻ')}
                    value={form.cardType}
                    onChange={(val) => updateForm({ cardType: val })}
                    options={[
                      { value: 'Vocabulary', label: 'Từ vựng' },
                      { value: 'Kanji', label: 'Hán tự' },
                    ]}
                  />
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

              <div className="pt-1">
                <Checkbox
                  checked={Boolean(form.showExamples)}
                  onChange={(e) => updateForm({ showExamples: e.target.checked })}
                  label={tr('Thêm câu ví dụ minh họa (không bắt buộc)')}
                />
              </div>

              {form.showExamples && (
                <div className="space-y-3 rounded-xl border border-rp-line/80 bg-rp-surface-subtle p-3">
                  <Field label={tr('Câu ví dụ (tiếng Nhật)')}>
                    {({ id }) => (
                      <Input
                        id={id}
                        value={form.exampleSentence}
                        maxLength={500}
                        onChange={(e) => updateForm({ exampleSentence: e.target.value })}
                        placeholder="毎日図書館で日本語を勉強します。"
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
                        placeholder={tr('Mỗi ngày tôi học tiếng Nhật ở thư viện.')}
                      />
                    )}
                  </Field>
                </div>
              )}
            </form>
          )}
        </Modal>

        <SrsCardPreviewModal
          open={Boolean(previewItem)}
          onClose={() => setPreviewItem(null)}
          card={previewItem}
        />
      </PageContainer>
    </ContentAuthorShell>
  );
}
