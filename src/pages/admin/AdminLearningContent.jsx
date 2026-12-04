import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, EyeOff, FolderUp, Pencil, Plus, RefreshCw } from 'lucide-react';
import { api } from '@/api/client.js';
import { AdminShell } from '@/layouts';
import { useAuthorLookups } from '@/features/content-author/hooks/useAuthorLookups.js';
import { ContentForm, ContentPreviewPanel } from '@/features/content-author/components/ManualContentForm.jsx';
import { newMockSection, newQuestion, normalizeKeys, withRowId } from '@/features/content-author/utils/contentModel.js';
import { AdminDataTable, AdminStatusBadge, AdminWorkspace } from '@/features/admin/components/AdminPrimitives.jsx';
import AdminPageHeader from '@/features/admin/components/AdminPageHeader.jsx';
import {
  Button, Card, ContextualEmptyState, ContextualErrorState,
  CustomSelect, Field, Modal, SearchInput, SakuraLoader, Textarea, confirmAction, notify,
} from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import { formatDate } from '@/utils/dateTimeFormat.js';

const TYPES = [
  { value: 'Lesson', label: 'Bài học', child: 'học liệu' },
  { value: 'Vocabulary', label: 'Từ vựng', child: 'bài học' },
  { value: 'Kanji', label: 'Hán tự', child: 'bài học' },
  { value: 'Grammar', label: 'Ngữ pháp', child: 'bài học' },
  { value: 'PracticeExercise', label: 'Bài luyện tập', child: 'câu hỏi' },
  { value: 'MockTest', label: 'Đề thi', child: 'phần thi' },
];
const STATUS = [
  { value: '', label: 'Tất cả trạng thái' },
  { value: 'Published', label: 'Đang xuất bản' },
  { value: 'Unpublished', label: 'Ngừng xuất bản' },
];
const RELATED_TOOLS = [
  { label: 'Ngân hàng câu hỏi', path: '/question-bank' },
  { label: 'Bài đọc', path: '/reading-passages' },
  { label: 'Bài nghe', path: '/listening-passages' },
  { label: 'Thẻ ôn tập', path: '/srs-templates' },
  { label: 'Nhập học liệu', path: '/bulk-import' },
  { label: 'Duyệt nội dung', path: '/admin/content-review' },
];
const supportsPublish = (type) => !['PracticeExercise', 'MockTest'].includes(type);
const published = (status) => status === 'Published' || status === 2;
const unpublished = (status) => status === 'Unpublished' || status === 4;
const approvedReview = (status) => status === 'Approved' || status === 2;
const unpublishedReview = (status) => status === 'Unpublished' || status === 5;
const canToggle = (type, row) => type === 'MockTest'
  ? approvedReview(row.reviewStatus) || unpublishedReview(row.reviewStatus)
  : supportsPublish(type) && (published(row.status) || unpublished(row.status));
const isRowPublished = (type, row) => type === 'MockTest'
  ? approvedReview(row.reviewStatus) : published(row.status);
const reviewMeta = (status) => {
  if (status === 'Approved' || status === 2) return { label: 'Đã duyệt', tone: 'success' };
  if (status === 'PendingReview' || status === 1) return { label: 'Chờ duyệt', tone: 'warning' };
  if (status === 'Unpublished' || status === 5) return { label: 'Ngừng xuất bản', tone: 'neutral' };
  if (status === 'Rejected' || status === 3) return { label: 'Từ chối', tone: 'danger' };
  if (status === 'ChangesRequested' || status === 4) return { label: 'Cần chỉnh sửa', tone: 'warning' };
  return { label: 'Đã có nội dung', tone: 'neutral' };
};

function parseStoredJson(value) {
  if (!value || typeof value !== 'string') return value || null;
  try { return JSON.parse(value); } catch { return value; }
}

function editableData(type, raw) {
  const data = normalizeKeys(raw);
  if (data.levels?.length) {
    data.certificateLevelId = data.levels[0].certificateLevelId;
    data.certificateLevelCode = data.levels[0].code;
  }
  if (data.lessons?.length) data.lessonTitle = data.lessons[0].title;
  if (type === 'MockTest') {
    data.sections = (data.sections || []).map((section) => ({
      ...section,
      questions: (section.questions || []).map((question) => {
        const answerKey = parseStoredJson(question.answerKeyJson);
        return {
          ...question,
          interactionData: parseStoredJson(question.interactionDataJson),
          answerKey,
          ...(question.questionType === 'Ordering' && Array.isArray(answerKey)
            ? { orderingParts: answerKey.map((text) => ({ text, uiId: crypto.randomUUID() })) }
            : {}),
        };
      }),
    }));
  }
  return data;
}

export default function AdminLearningContent() {
  const { tr, trf } = useLocale();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const lookups = useAuthorLookups();
  const [type, setType] = useState('Lesson');
  const [level, setLevel] = useState('');
  const [status, setStatus] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [selection, setSelection] = useState(null); // { mode, item? }
  const [dirty, setDirty] = useState(false);
  const [publishTarget, setPublishTarget] = useState(null);
  const [reason, setReason] = useState('');

  useEffect(() => {
    const timer = window.setTimeout(() => { setSearch(searchInput.trim()); setPage(1); }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const list = useQuery({
    queryKey: ['admin-learning-content', type, level, status, search, page, pageSize],
    queryFn: async ({ signal }) => {
      const response = await api.get('/admin/learning-content', {
        params: {
          entityType: type, page, pageSize,
          ...(level ? { certificateLevelId: Number(level) } : {}),
          ...(supportsPublish(type) && status ? { status } : {}),
          ...(search ? { search } : {}),
        },
        signal,
      });
      return response.result;
    },
  });
  const detail = useQuery({
    queryKey: ['admin-learning-content-detail', type, selection?.item?.entityId],
    queryFn: async () => (await api.get(`/admin/learning-content/${type}/${selection.item.entityId}`)).result,
    enabled: Boolean(selection?.item?.entityId),
  });
  const selectedData = useMemo(() => detail.data ? editableData(type, detail.data) : null, [detail.data, type]);
  const items = list.data?.items || [];
  const typeLabel = TYPES.find((entry) => entry.value === type)?.label || type;
  const childLabel = TYPES.find((entry) => entry.value === type)?.child || 'mục';

  async function closeEditor() {
    if (dirty) {
      const discard = await confirmAction({
        title: tr('Bỏ thay đổi chưa lưu?'),
        description: tr('Nội dung đang chỉnh sửa chưa được gửi duyệt.'),
        confirmLabel: tr('Bỏ thay đổi'),
        cancelLabel: tr('Tiếp tục chỉnh sửa'),
        tone: 'brand',
      });
      if (!discard) return;
    }
    setDirty(false);
    setSelection(null);
  }

  const save = useMutation({
    mutationFn: async (payload) => {
      const response = await api.post(`/content-author/manual/items/${type}`, payload, {
        params: {
          submitForReview: true,
          ...(selection?.item ? { targetEntityId: selection.item.entityId } : {}),
        },
      });
      const requestId = response.result;
      try {
        await api.post(`/content-approvals/requests/${requestId}/review`, { approve: true, reviewNote: '' }, { timeout: 0 });
        return { reviewed: true };
      } catch {
        return { reviewed: false };
      }
    },
    onSuccess: async ({ reviewed }) => {
      setDirty(false);
      setSelection(null);
      notify[reviewed ? 'success' : 'warning'](reviewed
        ? tr('Đã lưu và duyệt nội dung.')
        : tr('Đã gửi nội dung, nhưng chưa duyệt được. Hãy kiểm tra trang Duyệt nội dung.'));
      await queryClient.invalidateQueries({ queryKey: ['admin-learning-content'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-publish-catalog'] });
    },
    onError: (error) => notify.apiError(error, tr('Không thể lưu nội dung')),
  });

  const toggle = useMutation({
    mutationFn: () => type === 'MockTest'
      ? api.post(isRowPublished(type, publishTarget)
        ? '/content-approvals/v2/unpublish' : '/content-approvals/v2/republish', {
        targetType: 'Exam', targetId: publishTarget.entityId, reason: reason.trim(),
      })
      : api.post('/admin/content-publish/toggle', {
        entityType: type === 'Grammar' ? 'GrammarPattern' : type,
        entityId: publishTarget.entityId,
        publish: unpublished(publishTarget.status),
        reason: unpublished(publishTarget.status) ? '' : reason.trim(),
      }),
    onSuccess: async () => {
      notify.success(isRowPublished(type, publishTarget) ? tr('Đã ngừng xuất bản nội dung.') : tr('Đã xuất bản lại nội dung.'));
      setPublishTarget(null);
      setReason('');
      await queryClient.invalidateQueries({ queryKey: ['admin-learning-content'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-learning-content-detail'] });
    },
    onError: (error) => notify.apiError(error, tr('Không thể đổi trạng thái xuất bản')),
  });

  const columns = [
    { key: 'title', header: tr('Nội dung'), align: 'left', render: (row) => (
      <div className="min-w-[220px]">
        <p className="rp-jp line-clamp-1 font-semibold text-rp-text" title={row.title}>{row.title}</p>
        {row.subtitle && <p className="line-clamp-1 text-xs text-rp-text-muted" title={row.subtitle}>{row.subtitle}</p>}
      </div>
    ) },
    { key: 'level', header: tr('Cấp độ'), compact: true, render: (row) => row.level || '—' },
    { key: 'childCount', header: tr(childLabel), compact: true, align: 'right', render: (row) => row.childCount ?? 0 },
    { key: 'status', header: tr('Trạng thái'), compact: true, render: (row) => supportsPublish(type) ? (
      <AdminStatusBadge
        tone={published(row.status) ? 'success' : unpublished(row.status) ? 'neutral' : 'warning'}
        label={published(row.status) ? 'Đang xuất bản' : unpublished(row.status) ? 'Ngừng xuất bản' : 'Chờ duyệt'}
      />
    ) : <AdminStatusBadge {...reviewMeta(row.reviewStatus)} /> },
    { key: 'updatedAtUtc', header: tr('Cập nhật'), compact: true, render: (row) => row.updatedAtUtc
      ? formatDate(row.updatedAtUtc) : '—' },
  ];

  const changeType = (next) => { setType(next); setStatus(''); setLevel(''); setPage(1); setSelection(null); };
  const canEdit = selection?.mode === 'create' || selection?.mode === 'edit';
  const initial = useMemo(() => {
    if (selection?.mode !== 'create') return selectedData;
    const levelId = Number(level || lookups.levels[0]?.id) || undefined;
    const sections = (lookups.sections || []).filter((item) => item.certificateLevelId === levelId)
      .sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999));
    return {
      certificateLevelId: levelId,
      ...(type === 'MockTest' ? {
        timeLimitMinutes: sections.reduce((sum, item) => sum + (Number(item.durationMinutes) || 0), 0) || 45,
        sections: sections.length ? sections.map((item) => withRowId({
          title: item.name, certificateSectionCode: item.code, questions: [newQuestion()],
        })) : [withRowId(newMockSection())],
      } : {}),
      ...(type === 'PracticeExercise' ? { scope: 'LessonQuickCheck', passages: [], questions: [withRowId({ ...newQuestion(), points: 1 })] } : {}),
    };
  }, [selection, type, level, lookups.levels, lookups.sections, selectedData]);

  return (
    <AdminShell breadcrumb={tr('Kho nội dung học tập')}>
      <AdminWorkspace page="admin-learning-content" viewportLocked>
        <AdminPageHeader title="Kho nội dung học tập" />
        <div className="flex flex-wrap items-center gap-2 rounded-rp-card border border-rp-line bg-rp-surface p-3 shadow-rp-card">
          <CustomSelect fitContent label={tr('Loại nội dung')} value={type} onChange={changeType}
            options={TYPES.map((entry) => ({ value: entry.value, label: tr(entry.label) }))} />
          <CustomSelect fitContent label={tr('Cấp độ')} value={level}
            onChange={(value) => { setLevel(value); setPage(1); }}
            options={[{ value: '', label: tr('Tất cả cấp độ') }, ...lookups.levels.map((entry) => ({ value: String(entry.id), label: `${entry.certificate} · ${entry.code}` }))]} />
          {supportsPublish(type) && <CustomSelect fitContent label={tr('Trạng thái')} value={status}
            onChange={(value) => { setStatus(value); setPage(1); }}
            options={STATUS.map((entry) => ({ value: entry.value, label: tr(entry.label) }))} />}
          <div className="min-w-[180px] flex-1 sm:max-w-sm">
            <SearchInput value={searchInput} onChange={(event) => setSearchInput(event.target.value)}
              onClear={() => setSearchInput('')} placeholder={tr('Tìm nội dung...')} />
          </div>
          <Button variant="secondary" icon={RefreshCw} onClick={() => list.refetch()} loading={list.isFetching}>{tr('Làm mới')}</Button>
          <Button variant="outline" icon={FolderUp} onClick={() => navigate('/bulk-import?mode=legacy-excel')}>
            {tr('Nhập Excel')}
          </Button>
          <Button variant="primary" icon={Plus} disabled={!lookups.levels.length}
            onClick={() => {
              if (type === 'MockTest') { navigate('/exam-builder'); return; }
              setDirty(false); setSelection({ mode: 'create' });
            }}>
            {trf('Thêm {0}', { 0: tr(typeLabel).toLowerCase() })}
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2 rounded-rp-card border border-rp-line bg-rp-surface px-3 py-2">
          <span className="mr-1 text-xs font-semibold text-rp-text-muted">{tr('Công cụ nội dung khác')}</span>
          {RELATED_TOOLS.map((tool) => <Button key={tool.path} size="sm" variant="outline"
            onClick={() => navigate(tool.path)}>{tr(tool.label)}</Button>)}
        </div>

        {lookups.isError && <Card><ContextualErrorState compact error={lookups.error}
          title={tr('Chưa tải được danh mục cấp độ')} onRetry={() => lookups.refetch()} /></Card>}
        {list.isError && <Card><ContextualErrorState compact error={list.error}
          title={tr('Chưa tải được kho nội dung')} onRetry={() => list.refetch()} /></Card>}
        {!list.isError && !list.isPending && items.length === 0 ? <Card>
          <ContextualEmptyState variant={search || level || status ? 'search' : 'compact'} illustration="book"
            title={tr(search || level || status ? 'Không tìm thấy nội dung phù hợp' : 'Chưa có nội dung trong nhóm này')}
            action={search || level || status ? <Button variant="outline" size="sm" onClick={() => {
              setSearchInput(''); setSearch(''); setLevel(''); setStatus(''); setPage(1);
            }}>{tr('Xóa bộ lọc')}</Button> : null} />
        </Card> : !list.isError && <AdminDataTable
          fillHeight rows={items} loading={list.isPending} rowKey={(row) => row.entityId} columns={columns}
          page={page} pageSize={pageSize} total={list.data?.total || 0}
          onPageChange={setPage} onPageSizeChange={(value) => { setPageSize(value); setPage(1); }}
          itemLabel={tr('mục')} resetPageKey={`${type}|${level}|${status}|${search}`}
          rowActions={(row) => <div className="flex items-center gap-1">
            <Button size="sm" variant="ghost" icon={Eye} onClick={() => { setDirty(false); setSelection({ mode: 'view', item: row }); }}>{tr('Xem')}</Button>
            <Button size="sm" variant="ghost" icon={Pencil} onClick={() => {
              if (type === 'MockTest' && row.isManagedWorkflow) {
                navigate(`/exam-builder?editId=${row.entityId}`);
                return;
              }
              setDirty(false); setSelection({ mode: 'edit', item: row });
            }}>{tr('Sửa')}</Button>
            {canToggle(type, row) &&
              <Button size="sm" variant="ghost" icon={isRowPublished(type, row) ? EyeOff : Eye}
                onClick={() => { setPublishTarget(row); setReason(''); }}>
                {tr(isRowPublished(type, row) ? 'Ẩn' : 'Hiện')}
              </Button>}
          </div>}
        />}

        <Modal open={Boolean(selection)} onClose={closeEditor}
          title={selection?.mode === 'create' ? trf('Thêm {0}', { 0: tr(typeLabel).toLowerCase() }) : selection?.item?.title || tr(typeLabel)}
          size={type === 'Lesson' || type === 'MockTest' ? 'fullscreen' : 'xl'}
          variant={selection?.mode === 'view' ? 'detail' : 'form'}>
          {selection?.mode !== 'create' && detail.isPending && <SakuraLoader variant="section" />}
          {selection?.mode !== 'create' && detail.isError && <ContextualErrorState compact error={detail.error}
            title={tr('Chưa tải được nội dung')} onRetry={() => detail.refetch()} />}
          {selection && (selection.mode === 'create' || selectedData) && (selection.mode === 'view' || !canEdit
            ? <ContentPreviewPanel type={type} data={initial} lookups={lookups.lookups} embedded />
            : <ContentForm key={`${type}-${selection.item?.entityId || 'new'}`} type={type}
                initial={initial} record={null} lookups={lookups.lookups}
                save={save} close={closeEditor} onDirtyChange={setDirty} submitLabel="Lưu và duyệt" />)}
        </Modal>

        <Modal variant="confirm" size="sm" open={Boolean(publishTarget)}
          onClose={() => setPublishTarget(null)}
          title={publishTarget && !isRowPublished(type, publishTarget) ? tr('Xuất bản lại nội dung') : tr('Ngừng xuất bản nội dung')}
          footer={<div className="flex justify-end gap-2">
            <Button variant="neutral" onClick={() => setPublishTarget(null)}>{tr('Hủy')}</Button>
            <Button variant={publishTarget && !isRowPublished(type, publishTarget) ? 'primary' : 'danger'}
              loading={toggle.isPending} disabled={Boolean(publishTarget && isRowPublished(type, publishTarget) && !reason.trim())}
              onClick={() => toggle.mutate()}>{tr('Xác nhận')}</Button>
          </div>}>
          <div className="space-y-3">
            <p className="text-sm text-rp-text-2">{publishTarget?.title}</p>
            {publishTarget && isRowPublished(type, publishTarget) && <Field label={tr('Lý do ngừng xuất bản')} required>
              <Textarea value={reason} onChange={(event) => setReason(event.target.value)} rows={3} />
            </Field>}
          </div>
        </Modal>
      </AdminWorkspace>
    </AdminShell>
  );
}
