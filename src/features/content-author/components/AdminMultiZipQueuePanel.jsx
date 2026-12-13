import { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Eye,
  FilePlus2,
  RotateCcw,
  Search,
  ShieldCheck,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { Badge, Banner, Button, CustomSelect, DataPanel, FilterChip, Input, notify } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import {
  confirmContentImport,
  publishAdminImportBatch,
} from '@/features/content-author/api/contentImportApi.js';
import { invalidateAdminDomains } from '@/features/admin/api/adminQueryKeys.js';
import {
  checkZipExcelImport,
  getZipExcelTranscripts,
  prepareZipExcelImport,
  workbookFileFromBase64,
} from '@/features/content-author/api/zipExcelImportApi.js';
import { invalidateSidebarCounters } from '@/features/sidebar-counters/api/sidebarCountersApi.js';
import ZipRowDetailModal from './ZipRowDetailModal.jsx';
import {
  CONFIRM_CHUNK_SIZE,
  SORT_PRIORITY,
  actionableRows,
  formatFieldLabel,
  formatFileSizeMb,
  getInlinePreviewPairs,
  getReviewStatus,
  getReviewTone,
  getRowCategory,
  getRowFields,
  splitChange,
} from './zipImportHelpers.js';

const TRANSCRIPT_POLL_MS = 3000;
const TRANSCRIPT_MAX_ATTEMPTS = 120; // ~6 minutes max per ZIP

function sleep(ms) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function summarizeItem(item) {
  const sheets = item.preview?.sheets || [];
  const reviewRows = item.review?.rows || [];
  const ready = actionableRows(sheets, reviewRows);
  const newCount = ready.filter((row) => row.action === 'New').length;
  const updatedCount = ready.filter((row) => row.action === 'Modified').length;
  const unchangedCount = reviewRows.filter((row) => row.decision === 'Exists' || row.decision === 'Unchanged').length;
  const pendingCount = reviewRows.filter((row) => row.decision === 'Pending' || row.decision === 'Draft').length;
  const blockedCount = reviewRows.filter((row) => row.decision === 'Invalid' || row.decision === 'DuplicateInZip').length;
  return {
    sheets,
    reviewRows,
    ready,
    newCount,
    updatedCount,
    confirmableCount: ready.length,
    unchangedCount,
    pendingCount,
    blockedCount,
    mediaCount: item.prepared?.media?.length || 0,
  };
}

function getQueueStatusBadge(item, tr) {
  switch (item.status) {
    case 'preparing':
      return { tone: 'info', label: tr('Đang tải media & phân tích…') };
    case 'transcribing':
      return { tone: 'warning', label: tr('Đang chờ bản chép lời MP3…') };
    case 'checking':
      return { tone: 'info', label: tr('Đang đối chiếu với hệ thống…') };
    case 'ready':
      return { tone: 'success', label: tr('Đã kiểm tra') };
    case 'publishing':
      return { tone: 'info', label: item.progressText || tr('Đang tải & mapping…') };
    case 'done':
      return {
        tone: item.publishOutcome?.failures?.length ? 'warning' : 'success',
        label: tr('Đã tải và tự động mapping'),
      };
    case 'error':
      return { tone: 'danger', label: tr('Có lỗi') };
    default:
      return { tone: 'neutral', label: tr('Chờ xử lý') };
  }
}

function QueueItemReviewInspector({ item, onInspectRow }) {
  const { tr, trf } = useLocale();
  const [statusFilter, setStatusFilter] = useState('all');
  const [sheetFilter, setSheetFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('default');
  const [page, setPage] = useState(1);

  const sheets = useMemo(() => item.preview?.sheets || [], [item.preview?.sheets]);
  const reviewRows = useMemo(() => item.review?.rows || [], [item.review?.rows]);
  const rows = useMemo(() => {
    const reviewByRow = new Map(
      reviewRows.map((entry) => [`${entry.entityType}:${entry.sheetName}:${entry.sourceRowNumber}`, entry]),
    );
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

  const counts = useMemo(() => summarizeItem(item), [item]);
  const sheetOptions = useMemo(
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
  const hasFilters = statusFilter !== 'all' || sheetFilter !== 'ALL' || searchQuery.trim() !== '' || sortBy !== 'default';

  function resetFilters() {
    setStatusFilter('all');
    setSheetFilter('ALL');
    setSearchQuery('');
    setSortBy('default');
    setPage(1);
  }

  return (
    <div className="mt-3 space-y-3 border-t border-rp-line pt-3">
      <div className="flex flex-wrap gap-1.5">
        <FilterChip active={statusFilter === 'all'} onClick={() => { setStatusFilter('all'); setPage(1); }}>
          {tr('Tất cả')} ({rows.length})
        </FilterChip>
        <FilterChip active={statusFilter === 'new'} dotClass="bg-emerald-500" onClick={() => { setStatusFilter((c) => (c === 'new' ? 'all' : 'new')); setPage(1); }}>
          {trf('{0} mục mới', { 0: counts.newCount })}
        </FilterChip>
        <FilterChip active={statusFilter === 'updated'} dotClass="bg-amber-500" onClick={() => { setStatusFilter((c) => (c === 'updated' ? 'all' : 'updated')); setPage(1); }}>
          {trf('{0} mục cập nhật', { 0: counts.updatedCount })}
        </FilterChip>
        <FilterChip active={statusFilter === 'unchanged'} dotClass="bg-rp-text-disabled" onClick={() => { setStatusFilter((c) => (c === 'unchanged' ? 'all' : 'unchanged')); setPage(1); }}>
          {trf('{0} mục không thay đổi', { 0: counts.unchangedCount })}
        </FilterChip>
        <FilterChip active={statusFilter === 'blocked'} dotClass="bg-rose-500" onClick={() => { setStatusFilter((c) => (c === 'blocked' ? 'all' : 'blocked')); setPage(1); }}>
          {trf('{0} lỗi hoặc trùng trong ZIP', { 0: counts.blockedCount })}
        </FilterChip>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-[200px] flex-1">
          <Input
            size="sm"
            icon={Search}
            value={searchQuery}
            onChange={(event) => { setSearchQuery(event.target.value); setPage(1); }}
            placeholder={tr('Tìm theo tên, mã dòng, nội dung…')}
            aria-label={tr('Tìm theo tên, mã dòng, nội dung…')}
          />
        </div>
        <div className="w-full sm:w-48">
          <CustomSelect size="sm" value={sheetFilter} onChange={(val) => { setSheetFilter(val); setPage(1); }} options={sheetOptions} aria-label={tr('Trang tính')} />
        </div>
        <div className="w-full sm:w-48">
          <CustomSelect size="sm" value={sortBy} onChange={(val) => { setSortBy(val); setPage(1); }} options={sortOptions} aria-label={tr('Sắp xếp')} />
        </div>
        {hasFilters && (
          <Button type="button" variant="ghost" size="sm" icon={RotateCcw} onClick={resetFilters}>
            {tr('Xóa bộ lọc')}
          </Button>
        )}
      </div>

      {filteredRows.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-rp-line bg-rp-bg-2/40 px-3 py-2.5 text-xs text-rp-text-2">
          <span>{tr('Không có mục nào khớp bộ lọc hiện tại.')}</span>
          {hasFilters && (
            <Button type="button" variant="secondary" size="xs" onClick={resetFilters}>{tr('Xóa bộ lọc')}</Button>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          {filteredRows.slice((safePage - 1) * 20, safePage * 20).map((row, index) => {
            const changedEntries = Object.entries(row.changedFields || {});
            const previewPairs = changedEntries.length === 0 ? getInlinePreviewPairs(row) : [];
            return (
              <div key={`${row.sheetName}-${row.sourceRowNumber}-${index}`} className="rounded-lg border border-rp-line bg-rp-bg-2/30 p-2.5 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <strong className="text-rp-text">{row.sheetName} · {row.rowKey}</strong>
                    <Badge tone={getReviewTone(row)} size="sm" icon={false}>{getReviewStatus(row, tr)}</Badge>
                    {changedEntries.length > 0 && (
                      <Badge tone="warning" size="xs" icon={false}>{trf('{0} trường đổi', { 0: changedEntries.length })}</Badge>
                    )}
                  </div>
                  <Button type="button" variant="ghost" size="xs" icon={Eye} onClick={() => onInspectRow(row)}>
                    {tr('Xem chi tiết')}
                  </Button>
                </div>
                {row.review?.message && <p className="mt-1 text-rp-text-2">{tr(row.review.message)}</p>}
                {changedEntries.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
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
                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-rp-text-2">
                    {previewPairs.map(([field, value]) => (
                      <span key={field} className="max-w-full truncate">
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
            <Button type="button" variant="secondary" size="xs" disabled={safePage <= 1} onClick={() => setPage((c) => Math.max(1, c - 1))}>{tr('Trước')}</Button>
            <Button type="button" variant="secondary" size="xs" disabled={safePage >= totalPages} onClick={() => setPage((c) => Math.min(totalPages, c + 1))}>{tr('Sau')}</Button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminMultiZipQueuePanel({ items, setItems, onAddFiles, onClearAll }) {
  const { tr, trf } = useLocale();
  const queryClient = useQueryClient();
  const [runningMode, setRunningMode] = useState(null); // null | 'analyze' | 'publish'
  const [activeIndex, setActiveIndex] = useState(-1);
  const [expandedId, setExpandedId] = useState(null);
  const [detailRow, setDetailRow] = useState(null);
  const [stopRequested, setStopRequested] = useState(false);

  const itemsRef = useRef(items);
  const stopRef = useRef(false);
  const mountedRef = useRef(true);
  const addInputRef = useRef(null);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopRef.current = true;
    };
  }, []);

  function patchItem(id, patch) {
    if (!mountedRef.current) return;
    setItems((current) =>
      current.map((entry) => (entry.id === id ? { ...entry, ...(typeof patch === 'function' ? patch(entry) : patch) } : entry)),
    );
  }

  function moveItem(index, delta) {
    if (runningMode) return;
    setItems((current) => {
      const target = index + delta;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  }

  function removeItem(id) {
    if (runningMode) return;
    if (expandedId === id) setExpandedId(null);
    setItems((current) => current.filter((entry) => entry.id !== id));
  }

  async function waitForFinalWorkbook(id, prepared) {
    for (let attempt = 0; attempt < TRANSCRIPT_MAX_ATTEMPTS; attempt += 1) {
      if (!mountedRef.current) throw new Error(tr('Đã hủy phiên xử lý gói ZIP.'));
      const status = await getZipExcelTranscripts(prepared.transcriptToken);
      const failedAudio = (status?.media || []).find((m) => m.kind === 'audio' && m.transcriptStatus === 'Failed');
      if (failedAudio) {
        throw new Error(failedAudio.transcriptError || tr('Bản chép lời MP3 gặp lỗi; hãy kiểm tra file audio trong ZIP.'));
      }
      if (status?.ready) {
        const completed = await getZipExcelTranscripts(prepared.transcriptToken, prepared.workbookBase64);
        if (!completed?.ready || !completed?.workbookBase64) {
          throw new Error(tr('Bản chép lời MP3 chưa sẵn sàng.'));
        }
        return workbookFileFromBase64(completed.workbookBase64, prepared.workbookFileName);
      }
      patchItem(id, { status: 'transcribing' });
      await sleep(TRANSCRIPT_POLL_MS);
    }
    throw new Error(tr('Chờ bản chép lời MP3 quá thời gian cho phép.'));
  }

  async function prepareAndCheckItem(entry, forceRecheck = false) {
    let prepared = entry.prepared;
    let finalWorkbook = entry.finalWorkbook;

    if (!finalWorkbook) {
      patchItem(entry.id, { status: 'preparing', error: '', progressText: '' });
      prepared = await prepareZipExcelImport({ file: entry.file });
      patchItem(entry.id, { prepared });
      finalWorkbook = await waitForFinalWorkbook(entry.id, prepared);
      patchItem(entry.id, { finalWorkbook });
    }

    if (!entry.review || forceRecheck) {
      patchItem(entry.id, { status: 'checking', error: '' });
      const review = await checkZipExcelImport(finalWorkbook);
      const updated = {
        ...entry,
        prepared,
        finalWorkbook,
        review,
        preview: review.preview,
        status: 'ready',
        error: '',
      };
      patchItem(entry.id, {
        review,
        preview: review.preview,
        status: 'ready',
        error: '',
      });
      return updated;
    }

    return { ...entry, prepared, finalWorkbook };
  }

  async function publishSingleItem(entry, hadEarlierPublish) {
    const prevSummary = summarizeItem(entry);
    const shouldRecheck = !entry.review || (hadEarlierPublish && (prevSummary.blockedCount > 0 || prevSummary.confirmableCount === 0));
    const readyItem = await prepareAndCheckItem(entry, shouldRecheck);
    const summary = summarizeItem(readyItem);

    if (summary.confirmableCount === 0) {
      if (summary.blockedCount > 0) {
        const msg = trf('Gói ZIP có {0} dòng lỗi và không có mục hợp lệ để tải lên.', { 0: summary.blockedCount });
        patchItem(entry.id, { status: 'error', error: msg });
        return { ok: false, publishedCount: 0 };
      }
      patchItem(entry.id, {
        status: 'done',
        publishOutcome: { publishedCount: 0, alreadyApprovedCount: 0, failures: [] },
        progressText: '',
        error: '',
      });
      return { ok: true, publishedCount: 0 };
    }

    const batchId = readyItem.batchId || crypto.randomUUID();
    const rows = summary.ready;
    patchItem(entry.id, {
      batchId,
      status: 'publishing',
      error: '',
      progressText: trf('Đang tải & mapping {0}/{1} mục', { 0: 0, 1: rows.length }),
    });

    if (!readyItem.savedBatchId) {
      for (let idx = 0; idx < rows.length; idx += CONFIRM_CHUNK_SIZE) {
        await confirmContentImport({
          batchId,
          sourceFileName: entry.file.name,
          rows: rows.slice(idx, idx + CONFIRM_CHUNK_SIZE),
        });
        const saved = Math.min(rows.length, idx + CONFIRM_CHUNK_SIZE);
        patchItem(entry.id, {
          progressText: trf('Đã lưu {0}/{1} mục', { 0: saved, 1: rows.length }),
        });
      }
      patchItem(entry.id, { savedBatchId: batchId });
    }

    const outcome = await publishAdminImportBatch(batchId, {
      maxItems: 5,
      onProgress: ({ publishedCount, totalCount }) => {
        patchItem(entry.id, {
          progressText: trf('Đang tải & mapping {0}/{1} mục', {
            0: publishedCount,
            1: totalCount || rows.length,
          }),
        });
      },
    });

    patchItem(entry.id, {
      status: 'done',
      publishOutcome: outcome,
      progressText: '',
      error: '',
    });

    return { ok: true, publishedCount: Number(outcome?.publishedCount || 0) };
  }

  async function runQueue(mode, targetIds = null) {
    if (runningMode) return;
    stopRef.current = false;
    setStopRequested(false);
    setRunningMode(mode);

    let successPackages = 0;
    let failedPackages = 0;
    let totalPublished = 0;
    let publishedAnyEarlier = false;

    const idList = targetIds || itemsRef.current.map((entry) => entry.id);

    try {
      for (let i = 0; i < idList.length; i += 1) {
        if (stopRef.current || !mountedRef.current) break;
        const currentList = itemsRef.current;
        const itemIndex = currentList.findIndex((entry) => entry.id === idList[i]);
        if (itemIndex === -1) continue;
        const entry = currentList[itemIndex];
        if (entry.status === 'done') continue;
        if (mode === 'analyze' && entry.status === 'ready') continue;

        setActiveIndex(itemIndex);
        try {
          if (mode === 'analyze') {
            await prepareAndCheckItem(entry, false);
            successPackages += 1;
          } else {
            const res = await publishSingleItem(entry, publishedAnyEarlier);
            if (res.ok) {
              successPackages += 1;
              totalPublished += res.publishedCount;
              if (res.publishedCount > 0) publishedAnyEarlier = true;
            } else {
              failedPackages += 1;
            }
          }
        } catch (err) {
          failedPackages += 1;
          patchItem(entry.id, {
            status: 'error',
            progressText: '',
            error: err?.message || tr('Chưa tải và mapping được gói ZIP.'),
          });
        }
      }
    } finally {
      if (mountedRef.current) {
        setRunningMode(null);
        setActiveIndex(-1);
        setStopRequested(false);
      }
      if (mode === 'publish' && (totalPublished > 0 || successPackages > 0)) {
        void queryClient.invalidateQueries({ queryKey: ['author-import-batches'] });
        void queryClient.invalidateQueries({ queryKey: ['content-approvals-mine'] });
        void invalidateAdminDomains(queryClient, ['content']);
        void invalidateSidebarCounters(queryClient);
      }
      if (mountedRef.current) {
        if (mode === 'analyze') {
          if (failedPackages > 0) {
            notify.warning(
              tr('Đã phân tích hàng đợi ZIP (có gói lỗi).'),
              trf('Thành công {0} gói, lỗi {1} gói.', { 0: successPackages, 1: failedPackages }),
              { key: 'multi-zip-analyze' },
            );
          } else if (successPackages > 0) {
            notify.success(
              trf('Đã phân tích và kiểm tra xong {0} gói ZIP.', { 0: successPackages }),
              '',
              { key: 'multi-zip-analyze' },
            );
          }
        } else if (failedPackages > 0) {
          notify.warning(
            tr('Đã tải và tự động mapping một phần hàng đợi ZIP.'),
            trf('Thành công {0} gói ({1} mục), lỗi {2} gói.', { 0: successPackages, 1: totalPublished, 2: failedPackages }),
            { key: 'multi-zip-publish' },
          );
        } else if (successPackages > 0) {
          notify.success(
            trf('Đã tải và tự động mapping {0} gói ZIP ({1} mục).', { 0: successPackages, 1: totalPublished }),
            '',
            { key: 'multi-zip-publish' },
          );
        }
      }
    }
  }

  const stats = useMemo(() => {
    let done = 0;
    let ready = 0;
    let errored = 0;
    let remaining = 0;
    let totalPublishedItems = 0;
    for (const entry of items) {
      if (entry.status === 'done') {
        done += 1;
        totalPublishedItems += Number(entry.publishOutcome?.publishedCount || 0);
      } else {
        remaining += 1;
        if (entry.status === 'ready') ready += 1;
        if (entry.status === 'error') errored += 1;
      }
    }
    return { done, ready, errored, remaining, totalPublishedItems };
  }, [items]);

  const busy = Boolean(runningMode);

  return (
    <DataPanel className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="m-0 flex items-center gap-2 text-sm font-bold text-rp-text">
            <Archive className="h-4 w-4 text-rp-brand-strong" />
            {trf('Hàng đợi nhập nhiều gói ZIP ({0} gói)', { 0: items.length })}
          </h3>
          <p className="mt-1 text-xs text-rp-text-2">
            {tr('Hệ thống xử lý tuần tự từng gói ZIP (ưu tiên bài học trước bài luyện tập), tự tải MP3 lên AWS S3, ảnh lên Supabase và tự động mapping vào hệ thống.')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={addInputRef}
            type="file"
            accept=".zip"
            multiple
            className="sr-only"
            disabled={busy}
            onChange={(event) => {
              const selected = Array.from(event.target.files || []);
              event.target.value = '';
              if (selected.length > 0) onAddFiles(selected);
            }}
          />
          <Button
            type="button"
            variant="secondary"
            size="sm"
            icon={FilePlus2}
            disabled={busy}
            onClick={() => addInputRef.current?.click()}
          >
            {tr('Thêm gói ZIP')}
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            icon={ShieldCheck}
            loading={runningMode === 'analyze'}
            disabled={busy || stats.remaining === 0}
            onClick={() => void runQueue('analyze')}
          >
            {tr('Phân tích & kiểm tra tất cả')}
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            icon={Upload}
            loading={runningMode === 'publish'}
            disabled={busy || stats.remaining === 0}
            onClick={() => void runQueue('publish')}
          >
            {trf('Tải & mapping tất cả ({0})', { 0: stats.remaining })}
          </Button>
          {busy && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              icon={Square}
              disabled={stopRequested}
              onClick={() => {
                stopRef.current = true;
                setStopRequested(true);
              }}
            >
              {stopRequested ? tr('Đang dừng…') : tr('Dừng sau gói hiện tại')}
            </Button>
          )}
          {!busy && (
            <Button type="button" variant="ghost" size="sm" icon={Trash2} onClick={onClearAll}>
              {tr('Xóa danh sách')}
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Badge tone="neutral" size="sm" icon={false}>{trf('{0} gói chờ xử lý', { 0: stats.remaining - stats.ready - stats.errored })}</Badge>
        <Badge tone="info" size="sm" icon={false}>{trf('{0} gói đã kiểm tra', { 0: stats.ready })}</Badge>
        <Badge tone="success" size="sm" icon={false}>{trf('{0} gói hoàn tất ({1} mục)', { 0: stats.done, 1: stats.totalPublishedItems })}</Badge>
        {stats.errored > 0 && (
          <Badge tone="danger" size="sm" icon={false}>{trf('{0} gói lỗi', { 0: stats.errored })}</Badge>
        )}
      </div>

      {busy && activeIndex >= 0 && (
        <Banner tone="info">
          {trf('Đang xử lý gói {0}/{1}: {2}', {
            0: activeIndex + 1,
            1: items.length,
            2: items[activeIndex]?.file?.name || '',
          })}
        </Banner>
      )}

      <div className="space-y-2.5">
        {items.map((item, index) => {
          const badge = getQueueStatusBadge(item, tr);
          const summary = summarizeItem(item);
          const isExpanded = expandedId === item.id;
          const isActive = busy && activeIndex === index;
          return (
            <div
              key={item.id}
              className={`rounded-xl border bg-white p-3.5 text-xs transition-colors ${
                isActive ? 'border-rp-brand-border ring-1 ring-rp-brand-border/50' : 'border-rp-line'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-rp-text-muted">#{index + 1}</span>
                    <strong className="break-all text-sm text-rp-text">{item.file.name}</strong>
                    <span className="text-rp-text-muted">{formatFileSizeMb(item.file.size)}</span>
                    <Badge tone={badge.tone} size="sm" icon={false}>{badge.label}</Badge>
                  </div>
                  {(item.review || item.prepared) && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {item.prepared && (
                        <Badge tone="neutral" size="xs" icon={false}>{trf('{0} media', { 0: summary.mediaCount })}</Badge>
                      )}
                      {item.review && (
                        <>
                          <Badge tone="success" size="xs" icon={false}>{trf('{0} mục mới', { 0: summary.newCount })}</Badge>
                          <Badge tone="warning" size="xs" icon={false}>{trf('{0} mục cập nhật', { 0: summary.updatedCount })}</Badge>
                          <Badge tone="neutral" size="xs" icon={false}>{trf('{0} mục không thay đổi', { 0: summary.unchangedCount })}</Badge>
                          {summary.blockedCount > 0 && (
                            <Badge tone="danger" size="xs" icon={false}>{trf('{0} lỗi hoặc trùng trong ZIP', { 0: summary.blockedCount })}</Badge>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {!busy && item.status !== 'done' && (
                    <>
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        icon={ArrowUp}
                        disabled={index === 0}
                        aria-label={tr('Đưa lên trước')}
                        onClick={() => moveItem(index, -1)}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        icon={ArrowDown}
                        disabled={index === items.length - 1}
                        aria-label={tr('Đưa xuống sau')}
                        onClick={() => moveItem(index, 1)}
                      />
                    </>
                  )}
                  {item.review && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="xs"
                      icon={isExpanded ? ChevronUp : ChevronDown}
                      onClick={() => setExpandedId((cur) => (cur === item.id ? null : item.id))}
                    >
                      {isExpanded ? tr('Thu gọn') : tr('Xem kết quả')}
                    </Button>
                  )}
                  {!busy && item.status !== 'done' && (
                    <Button
                      type="button"
                      variant={item.status === 'error' ? 'secondary' : 'primary'}
                      size="xs"
                      icon={item.status === 'error' ? RotateCcw : Upload}
                      onClick={() => void runQueue('publish', [item.id])}
                    >
                      {item.status === 'error' ? tr('Thử lại') : tr('Tải gói này')}
                    </Button>
                  )}
                  {!busy && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      icon={Trash2}
                      aria-label={tr('Xóa gói này')}
                      onClick={() => removeItem(item.id)}
                    />
                  )}
                </div>
              </div>

              {item.error && (
                <Banner tone="danger" className="mt-2.5">
                  {item.error}
                </Banner>
              )}

              {item.status === 'done' && item.publishOutcome && (
                <Banner tone={item.publishOutcome.failures?.length ? 'warning' : 'success'} className="mt-2.5">
                  <p className="m-0 font-semibold">
                    {trf('Đã tải và tự động mapping {0} mục lên hệ thống.', {
                      0: Number(item.publishOutcome.publishedCount || 0),
                    })}
                    {Number(item.publishOutcome.alreadyApprovedCount || 0) > 0
                      ? ` ${trf('({0} mục đã được xuất bản trước đó.)', { 0: item.publishOutcome.alreadyApprovedCount })}`
                      : ''}
                  </p>
                  {item.publishOutcome.failures?.length > 0 && (
                    <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-xs">
                      {item.publishOutcome.failures.slice(0, 8).map((f, idx) => (
                        <li key={`${f.requestId}-${idx}`}>{trf('Mục #{0}: {1}', { 0: f.requestId, 1: f.reason })}</li>
                      ))}
                    </ul>
                  )}
                </Banner>
              )}

              {isExpanded && item.review && (
                <QueueItemReviewInspector item={item} onInspectRow={setDetailRow} />
              )}
            </div>
          );
        })}
      </div>

      <ZipRowDetailModal row={detailRow} onClose={() => setDetailRow(null)} />
    </DataPanel>
  );
}
