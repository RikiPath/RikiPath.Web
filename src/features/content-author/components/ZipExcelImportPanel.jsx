import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Archive, Download, Eye, FileSpreadsheet, RotateCcw, Search, Send, ShieldCheck, Upload } from 'lucide-react';
import { Badge, Banner, Button, Card, CustomSelect, DataPanel, FilterChip, Input, notify } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import { useAuth } from '@/app/auth/authContext.js';
import {
  confirmContentImport,
  previewExcelWorkbook,
  publishAdminImportBatch,
  retryAudioTranscript,
  submitAuthorImportBatch,
} from '@/features/content-author/api/contentImportApi.js';
import { invalidateAdminDomains } from '@/features/admin/api/adminQueryKeys.js';
import {
  getZipExcelTranscripts,
  checkZipExcelImport,
  prepareZipExcelImport,
  workbookFileFromBase64,
} from '@/features/content-author/api/zipExcelImportApi.js';
import { invalidateSidebarCounters } from '@/features/sidebar-counters/api/sidebarCountersApi.js';
import WorkbookPreview from '@/pages/content-author/WorkbookPreview.jsx';
import AdminMultiZipQueuePanel from './AdminMultiZipQueuePanel.jsx';
import ZipRowDetailModal from './ZipRowDetailModal.jsx';
import {
  CONFIRM_CHUNK_SIZE,
  SORT_PRIORITY,
  actionableRows,
  formatFieldLabel,
  getInlinePreviewPairs,
  getReviewStatus,
  getReviewTone,
  getRowCategory,
  getRowFields,
  getZipOrderPriority,
  splitChange,
} from './zipImportHelpers.js';

function createQueueItem(file) {
  return {
    id: crypto.randomUUID(),
    file,
    status: 'idle',
    prepared: null,
    finalWorkbook: null,
    review: null,
    preview: null,
    batchId: null,
    savedBatchId: null,
    publishOutcome: null,
    progressText: '',
    error: '',
  };
}

function fileFingerprint(file) {
  return `${file.name}::${file.size}::${file.lastModified}`;
}

export default function ZipExcelImportPanel({ active = true }) {
  const { tr, trf } = useLocale();
  const { hasAnyRole } = useAuth();
  const isAdmin = hasAnyRole(['Admin']);
  const queryClient = useQueryClient();
  const [file, setFile] = useState(null);
  const [queueItems, setQueueItems] = useState([]);
  const [dragOver, setDragOver] = useState(false);
  const [prepared, setPrepared] = useState(null);
  const [finalWorkbook, setFinalWorkbook] = useState(null);
  const [preview, setPreview] = useState(null);
  const [review, setReview] = useState(null);
  const [savedBatchId, setSavedBatchId] = useState(null);
  const importBatchId = useRef(crypto.randomUUID());
  const [submitted, setSubmitted] = useState(false);
  const [publishOutcome, setPublishOutcome] = useState(null);
  const [publishProgress, setPublishProgress] = useState(null);
  const [processed, setProcessed] = useState(0);
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('all');
  const [sheetFilter, setSheetFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('default');
  const [detailRow, setDetailRow] = useState(null);
  const [error, setError] = useState('');
  const finalizingToken = useRef(null);
  const resultPanelRef = useRef(null);

  const prepareMutation = useMutation({
    mutationFn: prepareZipExcelImport,
    onSuccess: (result) => {
      setPrepared(result);
      setError('');
      notify.success(tr('Đã tải media trong ZIP lên kho lưu trữ.'), '', { key: 'zip-import-prepare' });
    },
    onError: (failure) => setError(failure?.message || tr('Không chuẩn bị được gói ZIP.')),
  });

  const transcriptQuery = useQuery({
    queryKey: ['zip-excel-transcripts', prepared?.transcriptToken],
    queryFn: () => getZipExcelTranscripts(prepared.transcriptToken),
    enabled: Boolean(active && prepared && !finalWorkbook),
    retry: false,
    refetchInterval: (query) => {
      const data = query.state.data;
      if (data?.ready || data?.media?.some((item) => item.transcriptStatus === 'Failed')) return false;
      return 3000;
    },
  });

  const workbookPreview = useQuery({
    queryKey: ['zip-excel-workbook-preview', prepared?.transcriptToken, Boolean(finalWorkbook)],
    queryFn: () => previewExcelWorkbook(finalWorkbook || workbookFileFromBase64(
      prepared.workbookBase64, prepared.workbookFileName)),
    enabled: Boolean(active && prepared),
    staleTime: Infinity,
    retry: false,
  });

  const sourcePreviews = useQueries({
    queries: (prepared?.workbooks || []).map((source, index) => ({
      queryKey: ['zip-excel-source-preview', prepared.transcriptToken, index],
      queryFn: () => previewExcelWorkbook(workbookFileFromBase64(source.workbookBase64, source.fileName)),
      enabled: Boolean(active),
      staleTime: Infinity,
      retry: false,
    })),
  });

  const finalizeMutation = useMutation({
    mutationFn: async (source) => {
      const completed = await getZipExcelTranscripts(source.transcriptToken, source.workbookBase64);
      if (!completed.ready || !completed.workbookBase64)
        throw new Error(tr('Bản chép lời MP3 chưa sẵn sàng.'));
      const workbook = workbookFileFromBase64(completed.workbookBase64, source.workbookFileName);
      return workbook;
    },
    onSuccess: (workbook) => {
      setFinalWorkbook(workbook);
      setError('');
      notify.success(tr('Đã chuẩn bị Excel trong ZIP để xem trước.'), '', { key: 'zip-import-preview' });
    },
    onError: (failure) => {
      setError(failure?.message || tr('Không xem trước được Excel trong ZIP.'));
    },
  });

  useEffect(() => {
    if (!prepared || !transcriptQuery.data?.ready || finalWorkbook ||
        finalizingToken.current === prepared.transcriptToken) return;
    finalizingToken.current = prepared.transcriptToken;
    finalizeMutation.mutate(prepared);
  }, [prepared, transcriptQuery.data?.ready, finalWorkbook, finalizeMutation]);

  const checkMutation = useMutation({
    mutationFn: checkZipExcelImport,
    onSuccess: (result) => {
      setReview(result);
      setPreview(result.preview);
      setProcessed(0);
      setPage(1);
      setStatusFilter('all');
      setSheetFilter('ALL');
      setSearchQuery('');
      setSortBy('default');
      setDetailRow(null);
      setError('');
      window.requestAnimationFrame(() => {
        const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
        resultPanelRef.current?.scrollIntoView({
          behavior: reducedMotion ? 'auto' : 'smooth',
          block: 'start',
        });
      });
    },
    onError: (failure) => setError(failure?.message || tr('Không kiểm tra được nội dung ZIP.')),
  });

  async function saveDraftRows() {
    if (savedBatchId) return savedBatchId;
    const rows = actionableRows(preview?.sheets || [], review?.rows);
    const batchId = importBatchId.current;
    for (let index = processed; index < rows.length; index += CONFIRM_CHUNK_SIZE) {
      await confirmContentImport({
        batchId,
        sourceFileName: file.name,
        rows: rows.slice(index, index + CONFIRM_CHUNK_SIZE),
      });
      setProcessed(Math.min(rows.length, index + CONFIRM_CHUNK_SIZE));
    }
    setSavedBatchId(batchId);
    return batchId;
  }

  const saveMutation = useMutation({
    mutationFn: saveDraftRows,
    onSuccess: (batchId) => {
      setSavedBatchId(batchId);
      setError('');
      void queryClient.invalidateQueries({ queryKey: ['author-import-batches'] });
      notify.success(tr('Đã lưu bản nháp từ gói ZIP.'), '', { key: 'zip-import-draft' });
    },
    onError: (failure) => setError(failure?.message || tr('Chưa lưu được bản nháp từ ZIP.')),
  });

  const submitMutation = useMutation({
    mutationFn: async () => {
      const batchId = await saveDraftRows();
      await submitAuthorImportBatch(batchId);
      return batchId;
    },
    onSuccess: (batchId) => {
      setSavedBatchId(batchId);
      setSubmitted(true);
      setError('');
      void queryClient.invalidateQueries({ queryKey: ['author-import-batches'] });
      void queryClient.invalidateQueries({ queryKey: ['content-approvals-mine'] });
      void invalidateSidebarCounters(queryClient);
      notify.success(tr('Đã gửi lô ZIP cho Quản trị viên duyệt.'), '', { key: 'zip-import-submit' });
    },
    onError: (failure) => setError(failure?.message || tr('Chưa gửi duyệt được lô ZIP.')),
  });

  const publishMutation = useMutation({
    mutationFn: async () => {
      setPublishProgress(null);
      const batchId = await saveDraftRows();
      return publishAdminImportBatch(batchId, {
        maxItems: 5,
        onProgress: ({ publishedCount, totalCount }) => {
          setPublishProgress({
            done: publishedCount,
            total: totalCount || confirmableCount,
          });
        },
      });
    },
    onSuccess: (outcome) => {
      setSavedBatchId(outcome?.batchId || importBatchId.current);
      setSubmitted(true);
      setPublishOutcome(outcome || { publishedCount: confirmableCount, failures: [] });
      setPublishProgress(null);
      setError('');
      void queryClient.invalidateQueries({ queryKey: ['author-import-batches'] });
      void queryClient.invalidateQueries({ queryKey: ['content-approvals-mine'] });
      void invalidateAdminDomains(queryClient, ['content']);
      void invalidateSidebarCounters(queryClient);
      const publishedCount = Number(outcome?.publishedCount || 0);
      const failureCount = Array.isArray(outcome?.failures) ? outcome.failures.length : 0;
      if (failureCount > 0) {
        notify.warning(
          tr('Đã tải và tự động mapping một phần nội dung.'),
          trf('Thành công {0} mục, lỗi {1} mục.', { 0: publishedCount, 1: failureCount }),
          { key: 'zip-import-publish' },
        );
      } else {
        notify.success(
          trf('Đã tải và tự động mapping {0} mục lên hệ thống.', { 0: publishedCount }),
          '',
          { key: 'zip-import-publish' },
        );
      }
    },
    onError: (failure) => {
      setPublishProgress(null);
      setError(failure?.message || tr('Chưa tải và mapping được gói ZIP.'));
    },
  });

  const retryMutation = useMutation({
    mutationFn: retryAudioTranscript,
    onSuccess: () => { void transcriptQuery.refetch(); },
    onError: (failure) => setError(failure?.message || tr('Chưa thể nhận dạng lại MP3.')),
  });

  const media = transcriptQuery.data?.media || prepared?.media || [];
  const sheets = useMemo(() => preview?.sheets || [], [preview?.sheets]);
  const reviewRows = useMemo(() => review?.rows || [], [review?.rows]);
  const rows = useMemo(() => {
    const reviewByRow = new Map(reviewRows.map((item) =>
      [`${item.entityType}:${item.sheetName}:${item.sourceRowNumber}`, item]));
    return sheets.flatMap((sheet) =>
      (sheet.rows || []).map((row, rowIndex) => ({
        ...row,
        sheetName: sheet.sheetName,
        entityType: sheet.entityType,
        _order: rowIndex,
        review: reviewByRow.get(`${sheet.entityType}:${sheet.sheetName}:${row.sourceRowNumber}`),
      })),
    );
  }, [sheets, reviewRows]);
  const readyRows = actionableRows(sheets, reviewRows);
  const newCount = readyRows.filter((row) => row.action === 'New').length;
  const updatedCount = readyRows.filter((row) => row.action === 'Modified').length;
  const confirmableCount = readyRows.length;
  const unchangedCount = reviewRows.filter((row) => row.decision === 'Exists' || row.decision === 'Unchanged').length;
  const draftCount = reviewRows.filter((row) => row.decision === 'Draft').length;
  const sentCount = reviewRows.filter((row) => row.decision === 'Pending').length;
  const pendingCount = reviewRows.filter((row) => row.decision === 'Pending' || row.decision === 'Draft').length;
  const blockedCount = reviewRows.filter((row) => row.decision === 'Invalid' || row.decision === 'DuplicateInZip').length;
  const hasActiveFilters = statusFilter !== 'all' || sheetFilter !== 'ALL' || searchQuery.trim() !== '' || sortBy !== 'default';

  const sheetFilterOptions = useMemo(
    () => [
      { value: 'ALL', label: tr('Tất cả trang tính') },
      ...sheets.map((sheet) => ({
        value: sheet.sheetName,
        label: `${sheet.sheetName} (${(sheet.rows || []).length})`,
      })),
    ],
    [sheets, tr],
  );

  const sortOptions = useMemo(
    () => [
      { value: 'default', label: tr('Thứ tự trong ZIP') },
      { value: 'new-first', label: tr('Mới trước') },
      { value: 'updated-first', label: tr('Cập nhật trước') },
      { value: 'blocked-first', label: tr('Lỗi / trùng trước') },
      { value: 'sheet-asc', label: tr('Theo trang tính (A → Z)') },
    ],
    [tr],
  );

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = rows.filter((row) => {
      if (statusFilter !== 'all' && getRowCategory(row) !== statusFilter) return false;
      if (sheetFilter !== 'ALL' && row.sheetName !== sheetFilter) return false;
      if (q) {
        const fieldsText = Object.values(getRowFields(row)).join(' ');
        const haystack = `${row.sheetName || ''} ${row.rowKey || ''} ${row.review?.message || ''} ${fieldsText}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    if (sortBy === 'default') return matched;
    const priorityMap = SORT_PRIORITY[sortBy];
    return [...matched].sort((a, b) => {
      if (priorityMap) {
        const diff = (priorityMap[getRowCategory(a)] ?? 9) - (priorityMap[getRowCategory(b)] ?? 9);
        if (diff !== 0) return diff;
      }
      if (sortBy === 'sheet-asc') {
        const sheetDiff = String(a.sheetName || '').localeCompare(String(b.sheetName || ''), 'vi');
        if (sheetDiff !== 0) return sheetDiff;
      }
      return (a.sourceRowNumber || 0) - (b.sourceRowNumber || 0);
    });
  }, [rows, statusFilter, sheetFilter, searchQuery, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / 20));
  const safePage = Math.min(page, totalPages);

  function resetListFilters() {
    setStatusFilter('all');
    setSheetFilter('ALL');
    setSearchQuery('');
    setSortBy('default');
    setPage(1);
  }
  const audioPending = media.filter((item) => item.kind === 'audio' &&
    item.transcriptStatus !== 'Completed' && item.transcriptStatus !== 'NotRequired').length;
  const busy = prepareMutation.isPending || finalizeMutation.isPending || checkMutation.isPending ||
    saveMutation.isPending || submitMutation.isPending || publishMutation.isPending;

  function resetSingleFileState() {
    setFile(null);
    setPrepared(null);
    setFinalWorkbook(null);
    setPreview(null);
    setReview(null);
    setSavedBatchId(null);
    setSubmitted(false);
    setPublishOutcome(null);
    setPublishProgress(null);
    setProcessed(0);
    importBatchId.current = crypto.randomUUID();
    setPage(1);
    setStatusFilter('all');
    setSheetFilter('ALL');
    setSearchQuery('');
    setSortBy('default');
    setDetailRow(null);
    finalizingToken.current = null;
  }

  function selectFile(next) {
    setQueueItems([]);
    resetSingleFileState();
    setFile(next);
    setError('');
    if (next && (!/\.zip$/i.test(next.name) || next.size > 250 * 1024 * 1024))
      setError(tr('Chọn gói ZIP hợp lệ, tối đa 250 MB.'));
  }

  function appendQueueFiles(selectedList) {
    const valid = [];
    const rejected = [];
    for (const candidate of selectedList) {
      if (!candidate) continue;
      if (!/\.zip$/i.test(candidate.name) || candidate.size > 250 * 1024 * 1024) {
        rejected.push(candidate.name);
      } else {
        valid.push(candidate);
      }
    }
    if (rejected.length > 0) {
      setError(trf('Bỏ qua {0} tệp không hợp lệ (chỉ nhận .zip tối đa 250 MB): {1}', {
        0: rejected.length,
        1: rejected.slice(0, 3).join(', '),
      }));
    } else {
      setError('');
    }
    if (valid.length === 0) return;

    setQueueItems((current) => {
      const seen = new Set(current.map((entry) => fileFingerprint(entry.file)));
      const additions = valid
        .filter((f) => !seen.has(fileFingerprint(f)))
        .sort((a, b) => getZipOrderPriority(a.name) - getZipOrderPriority(b.name) || a.name.localeCompare(b.name, 'vi'))
        .map(createQueueItem);
      return current.length === 0 ? additions : [...current, ...additions];
    });
  }

  function handleSelectFiles(fileList) {
    const selected = Array.from(fileList || []).filter(Boolean);
    if (selected.length === 0) return;
    if (!isAdmin) {
      selectFile(selected[0]);
      return;
    }
    if (queueItems.length > 0 || selected.length > 1) {
      const carrySingle = queueItems.length === 0 && file && !prepared ? [file] : [];
      resetSingleFileState();
      appendQueueFiles([...carrySingle, ...selected]);
      return;
    }
    selectFile(selected[0]);
  }

  function downloadWorkbook() {
    if (!finalWorkbook) return;
    const url = URL.createObjectURL(finalWorkbook);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = finalWorkbook.name;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const isMultiQueue = isAdmin && queueItems.length > 0;

  return (
    <div className="space-y-4">
      <Card className="space-y-4">
        <div>
          <h2 className="m-0 text-base font-bold text-rp-text">{tr('Nhập ZIP gồm Excel, MP3 và ảnh')}</h2>
          <p className="mt-1 text-sm text-rp-text-2">
            {isAdmin
              ? tr('Có thể chọn hoặc kéo thả cùng lúc nhiều gói ZIP (MP3 tự tải lên AWS S3, ảnh lên Supabase và tự động mapping lần lượt vào hệ thống).')
              : tr('ZIP có thể chứa nhiều file Excel theo từng loại nội dung. Điền tên tệp hoặc đường dẫn tương đối vào cột AudioUrl/ImageUrl; MP3 lưu trên AWS và ảnh lưu trên Supabase.')}
          </p>
        </div>
        <label
          onDragOver={(event) => {
            event.preventDefault();
            if (!busy) setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragOver(false);
            if (!busy) handleSelectFiles(event.dataTransfer?.files);
          }}
          className={`flex cursor-pointer items-center gap-3 rounded-xl border border-dashed p-4 text-sm font-medium text-rp-text transition-colors ${
            dragOver ? 'border-rp-brand-strong bg-rp-brand-tint/40' : 'border-rp-line bg-rp-bg-2 hover:bg-rp-bg-2/80'
          }`}
        >
          <Archive className="h-5 w-5 shrink-0 text-rp-brand-strong" />
          <span>
            {isMultiQueue
              ? trf('Đã chọn {0} gói ZIP (nhấn hoặc kéo thả để thêm gói khác)', { 0: queueItems.length })
              : file?.name || (isAdmin ? tr('Chọn 1 hoặc nhiều gói ZIP từ máy tính (có thể kéo thả)') : tr('Chọn gói ZIP từ máy tính'))}
          </span>
          <input
            type="file"
            accept=".zip"
            multiple={isAdmin}
            className="sr-only"
            disabled={busy}
            onChange={(event) => {
              handleSelectFiles(event.target.files);
              event.target.value = '';
            }}
          />
        </label>
        {error && <Banner tone="danger">{error}</Banner>}
        {!isMultiQueue && (
          <>
            {prepared && transcriptQuery.data?.ready && !finalWorkbook && !finalizeMutation.isPending && error &&
              <Button type="button" variant="secondary" onClick={() => finalizeMutation.mutate(prepared)}>{tr('Thử xem trước lại')}</Button>}
            <Button type="button" variant="primary" icon={Upload} loading={prepareMutation.isPending}
              disabled={!file || busy || Boolean(prepared) || Boolean(error)} onClick={() => prepareMutation.mutate({ file })}>
              {tr('Phân tích file')}
            </Button>
            {prepareMutation.isPending && <p role="status" className="m-0 text-sm text-rp-text-2">
              {tr('Hệ thống đang kiểm tra file, vui lòng chờ…')}
            </p>}
          </>
        )}
      </Card>

      {isMultiQueue && (
        <AdminMultiZipQueuePanel
          items={queueItems}
          setItems={setQueueItems}
          onAddFiles={appendQueueFiles}
          onClearAll={() => {
            setQueueItems([]);
            setError('');
          }}
        />
      )}

      {preview && <div ref={resultPanelRef} className="scroll-mt-4">
        <DataPanel className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="m-0 flex items-center gap-2 text-sm font-bold text-rp-text"><FileSpreadsheet className="h-4 w-4" />{tr('Kết quả đối chiếu nội dung ZIP')}</h3>
              <p className="mt-1 text-xs text-rp-text-2">
                {isAdmin
                  ? trf('{0} trang tính · {1} mục mới và cập nhật sẵn sàng tải lên', { 0: sheets.length, 1: confirmableCount })
                  : trf('{0} trang tính · {1} mục mới và cập nhật có thể gửi duyệt', { 0: sheets.length, 1: confirmableCount })}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="secondary" size="sm" icon={ShieldCheck} loading={checkMutation.isPending}
                disabled={busy || Boolean(savedBatchId) || !finalWorkbook || !workbookPreview.data || workbookPreview.data.isTruncated ||
                  sourcePreviews.some((source) => !source.isSuccess || source.data?.isTruncated)}
                onClick={() => checkMutation.mutate(finalWorkbook)}>
                {tr('Kiểm tra lại nội dung')}
              </Button>
              {!savedBatchId && (
                <Button type="button" variant="secondary" size="sm" disabled={confirmableCount === 0 || busy}
                  loading={saveMutation.isPending} onClick={() => saveMutation.mutate()}>
                  {saveMutation.isPending ? trf('Đã lưu {0}/{1} mục', { 0: processed, 1: confirmableCount }) : tr('Lưu bản nháp từ ZIP')}
                </Button>
              )}
              {savedBatchId && (
                <Badge tone="success" size="sm" icon={false}>{tr('Đã lưu bản nháp')}</Badge>
              )}
              {submitted ? (
                <Badge tone={isAdmin ? 'success' : 'warning'} size="sm" icon={false}>
                  {isAdmin ? tr('Đã tải và tự động mapping') : tr('Đang chờ Quản trị viên duyệt')}
                </Badge>
              ) : (confirmableCount > 0 || savedBatchId) && (isAdmin ? (
                <Button type="button" variant="primary" size="sm" icon={Upload}
                  loading={publishMutation.isPending} disabled={busy}
                  onClick={() => publishMutation.mutate()}>
                  {publishMutation.isPending
                    ? trf('Đang tải & mapping {0}/{1} mục', {
                        0: publishProgress ? publishProgress.done : processed,
                        1: publishProgress ? publishProgress.total : confirmableCount,
                      })
                    : tr('Tải nội dung')}
                </Button>
              ) : (
                <Button type="button" variant="primary" size="sm" icon={Send}
                  loading={submitMutation.isPending} disabled={busy}
                  onClick={() => submitMutation.mutate()}>{tr('Gửi Quản trị viên duyệt')}</Button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <FilterChip
              active={statusFilter === 'all'}
              onClick={() => { setStatusFilter('all'); setPage(1); }}
            >
              {tr('Tất cả')} ({rows.length})
            </FilterChip>
            <FilterChip
              active={statusFilter === 'new'}
              dotClass="bg-emerald-500"
              onClick={() => { setStatusFilter((cur) => (cur === 'new' ? 'all' : 'new')); setPage(1); }}
            >
              {trf('{0} mục mới', { 0: newCount })}
            </FilterChip>
            <FilterChip
              active={statusFilter === 'updated'}
              dotClass="bg-amber-500"
              onClick={() => { setStatusFilter((cur) => (cur === 'updated' ? 'all' : 'updated')); setPage(1); }}
            >
              {trf('{0} mục cập nhật', { 0: updatedCount })}
            </FilterChip>
            <FilterChip
              active={statusFilter === 'unchanged'}
              dotClass="bg-rp-text-disabled"
              onClick={() => { setStatusFilter((cur) => (cur === 'unchanged' ? 'all' : 'unchanged')); setPage(1); }}
            >
              {trf('{0} mục không thay đổi', { 0: unchangedCount })}
            </FilterChip>
            <FilterChip
              active={statusFilter === 'pending'}
              dotClass="bg-amber-400"
              onClick={() => { setStatusFilter((cur) => (cur === 'pending' ? 'all' : 'pending')); setPage(1); }}
            >
              {trf('{0} đã gửi hoặc lưu nháp', { 0: pendingCount })}
            </FilterChip>
            <FilterChip
              active={statusFilter === 'blocked'}
              dotClass="bg-rose-500"
              onClick={() => { setStatusFilter((cur) => (cur === 'blocked' ? 'all' : 'blocked')); setPage(1); }}
            >
              {trf('{0} lỗi hoặc trùng trong ZIP', { 0: blockedCount })}
            </FilterChip>
          </div>
          {confirmableCount > 0 && !submitted && <Banner tone="info">
            {isAdmin
              ? tr('Đã kiểm tra nội dung. Bấm Tải nội dung để tự động mapping và xuất bản trực tiếp lên hệ thống.')
              : tr('Đã kiểm tra nội dung. Các mục hợp lệ chưa được gửi cho Quản trị viên.')}
          </Banner>}
          {submitted && isAdmin && publishOutcome && (
            <Banner tone={publishOutcome.failures?.length ? 'warning' : 'success'}>
              <p className="m-0 font-semibold">
                {trf('Đã tải và tự động mapping {0} mục lên hệ thống.', { 0: Number(publishOutcome.publishedCount || 0) })}
                {Number(publishOutcome.alreadyApprovedCount || 0) > 0
                  ? ` ${trf('({0} mục đã được xuất bản trước đó.)', { 0: publishOutcome.alreadyApprovedCount })}`
                  : ''}
              </p>
              {publishOutcome.failures?.length > 0 && (
                <ul className="mt-2 list-disc space-y-1 pl-5 text-xs">
                  {publishOutcome.failures.slice(0, 10).map((f, idx) => (
                    <li key={`${f.requestId}-${idx}`}>{trf('Mục #{0}: {1}', { 0: f.requestId, 1: f.reason })}</li>
                  ))}
                </ul>
              )}
            </Banner>
          )}
          {confirmableCount === 0 && draftCount > 0 && <Banner tone="info">
            {isAdmin
              ? tr('Nội dung đã lưu nháp. Mở Lịch sử nhập liệu để tải lên hệ thống.')
              : tr('Nội dung đã lưu nháp. Mở Lịch sử nhập liệu để gửi Quản trị viên duyệt.')}
            <Button as={Link} to="/bulk-import?view=history" variant="link" size="sm">{tr('Lịch sử nhập liệu')}</Button>
          </Banner>}
          {confirmableCount === 0 && draftCount === 0 && sentCount > 0 && <Banner tone="info">
            {tr('Nội dung này đã được gửi và đang chờ Quản trị viên duyệt.')}
          </Banner>}
          {confirmableCount === 0 && draftCount === 0 && sentCount === 0 && <Banner tone="info">
            {tr('Không có nội dung mới hoặc cập nhật để tải lên. Hãy sửa Excel hoặc chọn gói ZIP khác.')}
          </Banner>}
          {review?.topics?.length > 0 && <section className="space-y-2" aria-label={tr('Chủ đề')}>
            <h4 className="m-0 text-sm font-bold text-rp-text">{tr('Chủ đề')} · {review.topics.length}</h4>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {review.topics.map((topic) => {
                const tone = topic.decision === 'New' ? 'success'
                  : topic.decision === 'Modified' || topic.decision === 'Pending' || topic.decision === 'Draft' ? 'warning'
                    : topic.decision === 'Invalid' ? 'danger' : 'neutral';
                const label = topic.decision === 'New' ? tr('Mới')
                  : topic.decision === 'Modified' ? tr('Cập nhật')
                    : topic.decision === 'Pending' ? tr('Đang chờ duyệt')
                      : topic.decision === 'Draft' ? tr('Đã lưu nháp')
                        : topic.decision === 'Invalid' ? tr('Cần sửa') : tr('Không thay đổi');
                return <div key={`${topic.title}:${topic.certificateLevelCode ?? ''}`} className="rounded-lg border border-rp-line bg-white p-3 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="text-rp-text">{topic.title}</strong>
                    {topic.certificateLevelCode && <span className="text-rp-text-2">{topic.certificateLevelCode}</span>}
                    <Badge tone={tone} size="sm" icon={false}>{label}</Badge>
                  </div>
                  {topic.decision === 'Modified' && <p className="mt-2 text-rp-text-2">{topic.existingDescription || '—'} → {topic.description}</p>}
                  {topic.decision !== 'Modified' && topic.description && <p className="mt-2 text-rp-text-2">{topic.description}</p>}
                  <p className="mt-1 text-rp-text-2">{tr(topic.message)}</p>
                </div>;
              })}
            </div>
          </section>}
          <div className="flex flex-wrap gap-2">
            {sheets.map((sheet) => {
              const sheetActive = sheetFilter === sheet.sheetName;
              const sheetNew = actionableRows([sheet], reviewRows).filter((row) => row.action === 'New').length;
              const sheetUpdated = actionableRows([sheet], reviewRows).filter((row) => row.action === 'Modified').length;
              return (
                <button
                  key={sheet.sheetName}
                  type="button"
                  aria-pressed={sheetActive}
                  onClick={() => {
                    setSheetFilter((cur) => (cur === sheet.sheetName ? 'ALL' : sheet.sheetName));
                    setPage(1);
                  }}
                  className={`rp-focus inline-flex flex-wrap items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                    sheetActive
                      ? 'border-rp-brand-border bg-rp-brand-tint/60 text-rp-brand-strong'
                      : 'border-rp-line bg-white text-rp-text hover:bg-rp-bg-2'
                  }`}
                >
                  <strong>{sheet.sheetName}</strong>
                  <Badge tone="success" size="xs" icon={false}>{trf('{0} mục mới', { 0: sheetNew })}</Badge>
                  <Badge tone="warning" size="xs" icon={false}>{trf('{0} mục cập nhật', { 0: sheetUpdated })}</Badge>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-[220px] flex-1">
              <Input
                size="sm"
                icon={Search}
                value={searchQuery}
                onChange={(event) => {
                  setSearchQuery(event.target.value);
                  setPage(1);
                }}
                placeholder={tr('Tìm theo tên, mã dòng, nội dung…')}
                aria-label={tr('Tìm theo tên, mã dòng, nội dung…')}
              />
            </div>
            <div className="w-full sm:w-52">
              <CustomSelect
                size="sm"
                value={sheetFilter}
                onChange={(nextValue) => {
                  setSheetFilter(nextValue);
                  setPage(1);
                }}
                options={sheetFilterOptions}
                aria-label={tr('Trang tính')}
              />
            </div>
            <div className="w-full sm:w-52">
              <CustomSelect
                size="sm"
                value={sortBy}
                onChange={(nextValue) => {
                  setSortBy(nextValue);
                  setPage(1);
                }}
                options={sortOptions}
                aria-label={tr('Sắp xếp')}
              />
            </div>
            {hasActiveFilters && (
              <Button type="button" variant="ghost" size="sm" icon={RotateCcw} onClick={resetListFilters}>
                {tr('Xóa bộ lọc')}
              </Button>
            )}
          </div>

          {filteredRows.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-rp-line bg-rp-bg-2/40 px-4 py-3 text-xs text-rp-text-2">
              <span>{tr('Không có mục nào khớp bộ lọc hiện tại.')}</span>
              {hasActiveFilters && (
                <Button type="button" variant="secondary" size="sm" onClick={resetListFilters}>
                  {tr('Xóa bộ lọc')}
                </Button>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {filteredRows.slice((safePage - 1) * 20, safePage * 20).map((row, index) => {
                const changedEntries = Object.entries(row.changedFields || {});
                const previewPairs = changedEntries.length === 0 ? getInlinePreviewPairs(row) : [];
                return (
                  <div key={`${row.sheetName}-${row.sourceRowNumber}-${index}`} className="rounded-lg border border-rp-line bg-white p-3 text-xs">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <strong className="text-rp-text">{row.sheetName} · {row.rowKey}</strong>
                        <Badge tone={getReviewTone(row)} size="sm" icon={false}>
                          {getReviewStatus(row, tr)}
                        </Badge>
                        {changedEntries.length > 0 && (
                          <Badge tone="warning" size="xs" icon={false}>
                            {trf('{0} trường đổi', { 0: changedEntries.length })}
                          </Badge>
                        )}
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        icon={Eye}
                        onClick={() => setDetailRow(row)}
                      >
                        {tr('Xem chi tiết')}
                      </Button>
                    </div>
                    {row.review?.message && <p className="mt-1 text-rp-text-2">{tr(row.review.message)}</p>}
                    {changedEntries.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {changedEntries.slice(0, 3).map(([field, changeText]) => {
                          const { from, to } = splitChange(changeText);
                          return (
                            <span key={field} className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-md border border-amber-200 bg-amber-50/70 px-2 py-0.5 text-[11px] text-amber-900">
                              <span className="font-semibold">{formatFieldLabel(field, tr)}:</span>
                              {from && <span className="line-through text-rp-text-muted">{from.length > 40 ? `${from.slice(0, 40)}…` : from}</span>}
                              {from && <span>→</span>}
                              <span className="font-medium">{to.length > 50 ? `${to.slice(0, 50)}…` : (to || tr('(Trống)'))}</span>
                            </span>
                          );
                        })}
                      </div>
                    )}
                    {previewPairs.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-rp-text-2">
                        {previewPairs.map(([field, value]) => (
                          <span key={field} className="truncate max-w-full">
                            <span className="font-semibold text-rp-text-muted">{formatFieldLabel(field, tr)}:</span>{' '}
                            {value.length > 90 ? `${value.slice(0, 90)}…` : value}
                          </span>
                        ))}
                      </div>
                    )}
                    {row.errors?.length > 0 && <p className="mt-1 text-rp-danger">{row.errors.join(' · ')}</p>}
                  </div>
                );
              })}
            </div>
          )}

          {filteredRows.length > 20 && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-rp-text-muted">
                {trf('Trang {0}/{1} · {2} mục', { 0: safePage, 1: totalPages, 2: filteredRows.length })}
              </span>
              <div className="flex items-center gap-2">
                <Button type="button" variant="secondary" size="sm" disabled={safePage <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>{tr('Trước')}</Button>
                <Button type="button" variant="secondary" size="sm" disabled={safePage >= totalPages} onClick={() => setPage((current) => Math.min(totalPages, current + 1))}>{tr('Sau')}</Button>
              </div>
            </div>
          )}
        </DataPanel>
      </div>}

      {prepared?.workbooks?.length > 0 && <DataPanel className="space-y-3">
        <h3 className="m-0 text-sm font-bold text-rp-text">{trf('{0} file Excel trong ZIP', { 0: prepared.workbooks.length })}</h3>
        {prepared.workbooks.map((source, index) => <details key={`${source.fileName}-${index}`} className="rounded-xl border border-rp-line bg-white p-3">
          <summary className="cursor-pointer text-sm font-semibold text-rp-text">{source.fileName}</summary>
          {sourcePreviews[index]?.isPending && <p className="text-sm text-rp-text-2">{tr('Đang đọc Excel…')}</p>}
          {sourcePreviews[index]?.isError && <Banner tone="danger">{sourcePreviews[index].error?.message || tr('Không đọc được Excel.')}</Banner>}
          {sourcePreviews[index]?.data?.isTruncated && <Banner tone="danger">
            {tr('Bản xem trước quá lớn để hiển thị đầy đủ. Hãy chia ZIP thành các gói nhỏ hơn rồi kiểm tra lại.')}
          </Banner>}
          {sourcePreviews[index]?.data && <WorkbookPreview workbook={sourcePreviews[index].data} changes={{}} readOnly />}
        </details>)}
      </DataPanel>}

      {prepared && <DataPanel className="space-y-3">
        <div>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="m-0 flex items-center gap-2 text-sm font-bold text-rp-text">
                <FileSpreadsheet className="h-4 w-4" />{tr('Nội dung Excel trong ZIP')}
              </h3>
              <p className="mt-1 text-xs text-rp-text-2">
                {tr('Xem tất cả trang tính, ảnh và nghe MP3 trước khi đối chiếu nội dung với hệ thống.')}
              </p>
              {!finalWorkbook && audioPending > 0 && <p role="status" className="mt-1 text-xs text-rp-text-muted">
                {tr('Đang chờ bản chép lời MP3; bảng sẽ tự cập nhật khi hoàn tất.')}
              </p>}
            </div>
            {!review && (
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="primary" size="sm" icon={ShieldCheck} loading={checkMutation.isPending}
                  disabled={busy || Boolean(savedBatchId) || !finalWorkbook || !workbookPreview.data || workbookPreview.data.isTruncated ||
                    sourcePreviews.some((source) => !source.isSuccess || source.data?.isTruncated)}
                  onClick={() => checkMutation.mutate(finalWorkbook)}>
                  {isAdmin
                    ? tr('Kiểm tra nội dung trước khi tải')
                    : tr('Kiểm tra nội dung trước khi gửi duyệt')}
                </Button>
              </div>
            )}
          </div>
        </div>
        {workbookPreview.isPending && <p role="status" className="text-sm text-rp-text-2">{tr('Đang đọc các trang tính…')}</p>}
        {workbookPreview.isError && <Banner tone="danger">
          {workbookPreview.error?.message || tr('Không đọc được nội dung Excel trong ZIP.')}
          <Button type="button" variant="secondary" size="sm" onClick={() => workbookPreview.refetch()}>{tr('Thử lại')}</Button>
        </Banner>}
        {workbookPreview.data && <WorkbookPreview
          key={`${prepared.transcriptToken}-${Boolean(finalWorkbook)}`}
          workbook={workbookPreview.data}
          changes={{}}
          readOnly
        />}
        {workbookPreview.data?.isTruncated && <Banner tone="danger">
          {tr('Bản xem trước quá lớn để hiển thị đầy đủ. Hãy chia ZIP thành các gói nhỏ hơn rồi kiểm tra lại.')}
        </Banner>}
        {finalWorkbook && <Button type="button" variant="secondary" size="sm" icon={Download}
          onClick={downloadWorkbook}>{tr('Tải Excel đã gắn media')}</Button>}
      </DataPanel>}

      {prepared && <DataPanel className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="m-0 text-sm font-bold text-rp-text">{tr('Media trong gói ZIP')}</h3>
          <Badge tone={audioPending ? 'warning' : 'success'} size="sm" icon={false}>
            {audioPending ? trf('{0} MP3 đang chờ bản chép lời', { 0: audioPending }) : tr('Media đã sẵn sàng')}
          </Badge>
        </div>
        {media.length === 0 && <p className="m-0 text-sm text-rp-text-2">{tr('ZIP không có MP3 hoặc ảnh; đang xem trước Excel.')}</p>}
        <div className="grid gap-2 md:grid-cols-2">
          {media.map((item) => <div key={item.archivePath} className="min-w-0 rounded-xl border border-rp-line bg-white p-3 text-xs">
            <p className="m-0 font-semibold text-rp-text">{item.archivePath}</p>
            <p className="mt-1 break-all text-rp-text-2">{item.url}</p>
            {item.kind === 'image' ? <>
              <img src={item.url} alt={item.archivePath} loading="lazy" className="mt-2 max-h-36 rounded-lg object-contain" />
              <Button as="a" href={item.url} target="_blank" rel="noopener noreferrer" variant="link" size="sm"
                className="mt-2">{tr('Xem ảnh gốc')}</Button>
            </> : <>
              <p className="mt-2 text-rp-text-2">{item.transcriptStatus === 'NotRequired'
                ? tr('Bài học không cần tạo bản chép lời')
                : <>{tr('Bản chép lời')}: {item.transcriptStatus || tr('Đang chờ')}</>}</p>
              {item.transcript && <p lang="ja" className="mt-1 max-h-28 overflow-y-auto whitespace-pre-wrap text-rp-text">{item.transcript}</p>}
              {item.transcriptError && <p className="mt-1 text-rp-danger">{item.transcriptError}</p>}
              <audio controls preload="none" src={item.url} aria-label={trf('Nghe lại {0}', { 0: item.archivePath })}
                className="mt-2 w-full" />
              {item.transcriptStatus === 'Failed' && <Button type="button" variant="secondary" size="sm" loading={retryMutation.isPending}
                onClick={() => retryMutation.mutate(item.url)}>{tr('Nhận dạng lại')}</Button>}
            </>}
          </div>)}
        </div>
        {transcriptQuery.isError && <Banner tone="warning">{tr('Chưa kiểm tra được bản chép lời; hãy thử lại.')}
          <Button type="button" variant="ghost" size="sm" onClick={() => transcriptQuery.refetch()}>{tr('Thử lại')}</Button>
        </Banner>}
        {finalizeMutation.isPending && <p role="status" className="text-sm text-rp-text-2">{tr('Đang chuẩn bị Excel để xem trước…')}</p>}
      </DataPanel>}

      <ZipRowDetailModal row={detailRow} onClose={() => setDetailRow(null)} />
    </div>
  );
}
