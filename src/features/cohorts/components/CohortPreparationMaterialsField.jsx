import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  CheckCircle2,
  Download,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  Button,
  FileUpload,
  Tooltip,
  cx,
  notify,
} from '@/components/ui';
import {
  deleteCohortPreparationMaterial,
  discardCohortPreparationDraft,
  downloadCohortPreparationMaterial,
  getCohortPreparationMaterials,
  uploadCohortPreparationFileChunked,
} from '@/features/cohorts/api/cohortApi.js';
import { describeApiError } from '@/api/apiErrors.js';
import {
  COHORT_PREPARATION_EXTENSIONS,
  MAX_COHORT_PREPARATION_FILES,
  MAX_PREPARATION_MATERIAL_BYTES,
  validatePreparationMaterialFile,
} from '@/features/cohorts/utils/cohortAssignmentModel.js';
import {
  formatAttachmentSize,
  getAttachmentFormatInfo,
} from '@/features/scheduling/utils/attachmentHelpers.js';
import { useLocale } from '@/locales/locale.js';

function createLocalItemId() {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // Fallback below
  }
  return `mat-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function mapServerItemToRow(serverItem) {
  return {
    id: serverItem.isLegacy ? 'legacy' : String(serverItem.fileKey),
    fileKey: serverItem.isLegacy ? null : String(serverItem.fileKey),
    isLegacy: Boolean(serverItem.isLegacy),
    fileName: serverItem.fileName,
    contentType: serverItem.contentType,
    sizeBytes: Number(serverItem.sizeBytes || 0),
    status: 'uploaded',
    progress: 100,
    error: '',
    file: null,
    draftToken: null,
    uploadId: null,
  };
}

/**
 * Shared multi-file uploader for Cohort Preparation Materials.
 * - `mode="draft"`: controlled via `items` / `onChange`, uploads immediately via chunked drafts and emits `draftToken`s.
 * - `mode="cohort"`: loads & persists materials directly against `cohortId` (supports add, replace, delete, retry, download).
 */
export default function CohortPreparationMaterialsField({
  mode = 'draft',
  cohortId = null,
  items: controlledItems = null,
  onChange = null,
  onChanged = null,
  disabled = false,
  error = '',
  onUploadingChange = null,
}) {
  const { tr, trf } = useLocale();
  const isCohortMode = mode === 'cohort' && cohortId != null;

  const [internalItems, setInternalItems] = useState([]);
  const [loadingCohort, setLoadingCohort] = useState(isCohortMode);
  const [loadError, setLoadError] = useState('');
  const [validationNotice, setValidationNotice] = useState('');
  const [downloadingId, setDownloadingId] = useState(null);

  const items = useMemo(
    () => (isCohortMode ? internalItems : (Array.isArray(controlledItems) ? controlledItems : [])),
    [isCohortMode, internalItems, controlledItems],
  );
  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  const pickerRef = useRef(null);
  const replaceInputRef = useRef(null);
  const replaceTargetRef = useRef(null);
  const controllersRef = useRef(new Map());

  const applyItemsUpdate = useCallback((updater) => {
    if (isCohortMode) {
      setInternalItems((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        itemsRef.current = next;
        return next;
      });
      return;
    }
    const prev = Array.isArray(itemsRef.current) ? itemsRef.current : [];
    const next = typeof updater === 'function' ? updater(prev) : updater;
    itemsRef.current = next;
    onChange?.(next);
  }, [isCohortMode, onChange]);

  const loadCohortMaterials = useCallback(async () => {
    if (!isCohortMode) return;
    setLoadingCohort(true);
    setLoadError('');
    try {
      const data = await getCohortPreparationMaterials(cohortId);
      const serverRows = Array.isArray(data?.items) ? data.items.map(mapServerItemToRow) : [];
      setInternalItems((prev) => {
        const inFlight = prev.filter((item) => item.status === 'uploading' || item.status === 'error');
        return [...serverRows, ...inFlight];
      });
    } catch (err) {
      setLoadError(describeApiError(err).message || tr('Chưa tải được danh sách tài liệu của lớp.'));
    } finally {
      setLoadingCohort(false);
    }
  }, [isCohortMode, cohortId, tr]);

  useEffect(() => {
    if (!isCohortMode) return undefined;
    let alive = true;
    const timer = window.setTimeout(() => {
      if (alive) loadCohortMaterials();
    }, 0);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [isCohortMode, loadCohortMaterials]);

  useEffect(() => {
    const controllers = controllersRef.current;
    return () => {
      for (const ctrl of controllers.values()) {
        ctrl.abort();
      }
      controllers.clear();
    };
  }, []);

  const isAnyUploading = useMemo(
    () => items.some((item) => item.status === 'uploading' || item.status === 'pending'),
    [items],
  );

  useEffect(() => {
    onUploadingChange?.(isAnyUploading);
  }, [isAnyUploading, onUploadingChange]);

  const runUpload = useCallback(async (itemId, file, { replaceTarget = null, resumeUploadId = null } = {}) => {
    const prevCtrl = controllersRef.current.get(itemId);
    if (prevCtrl) prevCtrl.abort();
    const controller = new AbortController();
    controllersRef.current.set(itemId, controller);

    applyItemsUpdate((prev) => prev.map((it) => (
      it.id === itemId
        ? { ...it, status: 'uploading', progress: Math.max(it.progress || 0, 2), error: '' }
        : it
    )));

    try {
      const result = await uploadCohortPreparationFileChunked(file, {
        cohortId: isCohortMode ? cohortId : null,
        replaceFileKey: isCohortMode && replaceTarget?.fileKey ? replaceTarget.fileKey : null,
        replaceLegacy: Boolean(isCohortMode && replaceTarget?.isLegacy),
        resumeUploadId,
        signal: controller.signal,
        onSessionReady: ({ uploadId }) => {
          applyItemsUpdate((prev) => prev.map((it) => (
            it.id === itemId ? { ...it, uploadId } : it
          )));
        },
        onProgress: (pct) => {
          applyItemsUpdate((prev) => prev.map((it) => (
            it.id === itemId && it.status === 'uploading' ? { ...it, progress: pct } : it
          )));
        },
      });

      if (controller.signal.aborted) return;

      applyItemsUpdate((prev) => prev.map((it) => {
        if (it.id !== itemId) return it;
        if (isCohortMode) {
          return mapServerItemToRow(result);
        }
        return {
          ...it,
          fileName: result.fileName || it.fileName,
          contentType: result.contentType || it.contentType,
          sizeBytes: Number(result.sizeBytes ?? it.sizeBytes),
          draftToken: result.draftToken,
          status: 'uploaded',
          progress: 100,
          error: '',
          uploadId: null,
        };
      }));

      if (isCohortMode) {
        notify.success(tr(replaceTarget ? 'Đã thay thế tệp tài liệu.' : 'Đã tải lên tệp tài liệu.'));
        onChanged?.();
      }
    } catch (err) {
      if (controller.signal.aborted || err?.code === 'ERR_CANCELED') return;
      const msg = describeApiError(err).message || tr('Tải tệp lên thất bại. Vui lòng thử lại.');
      applyItemsUpdate((prev) => prev.map((it) => (
        it.id === itemId ? { ...it, status: 'error', error: msg } : it
      )));
    } finally {
      if (controllersRef.current.get(itemId) === controller) {
        controllersRef.current.delete(itemId);
      }
    }
  }, [applyItemsUpdate, cohortId, isCohortMode, onChanged, tr]);

  const handleFilesSelected = useCallback((incomingFiles) => {
    const incoming = [...(incomingFiles || [])];
    if (incoming.length === 0 || disabled) return;

    setValidationNotice('');
    let currentList = [...(itemsRef.current || [])];
    const newEntries = [];
    const errors = [];

    for (const file of incoming) {
      if (currentList.length + newEntries.length >= MAX_COHORT_PREPARATION_FILES) {
        errors.push(trf('Mỗi lớp chỉ hỗ trợ tối đa {0} tệp tài liệu.', { 0: MAX_COHORT_PREPARATION_FILES }));
        break;
      }
      const errMsg = validatePreparationMaterialFile(file, [...currentList, ...newEntries]);
      if (errMsg) {
        errors.push(errMsg);
        continue;
      }
      newEntries.push({
        id: createLocalItemId(),
        fileKey: null,
        isLegacy: false,
        fileName: file.name,
        contentType: file.type || '',
        sizeBytes: file.size,
        status: 'uploading',
        progress: 0,
        error: '',
        file,
        draftToken: null,
        uploadId: null,
      });
    }

    if (errors.length > 0) {
      setValidationNotice(errors[0]);
    }
    if (newEntries.length === 0) return;

    applyItemsUpdate((prev) => [...prev, ...newEntries]);
    for (const entry of newEntries) {
      void runUpload(entry.id, entry.file);
    }
  }, [applyItemsUpdate, disabled, runUpload, trf]);

  const handleReplaceFile = useCallback(async (targetItem, newFile) => {
    if (!targetItem || !newFile || disabled) return;
    setValidationNotice('');

    const errMsg = validatePreparationMaterialFile(newFile, itemsRef.current, { ignoreItemId: targetItem.id });
    if (errMsg) {
      setValidationNotice(errMsg);
      return;
    }

    const activeCtrl = controllersRef.current.get(targetItem.id);
    if (activeCtrl) activeCtrl.abort();

    if (!isCohortMode && targetItem.draftToken) {
      void discardCohortPreparationDraft(targetItem.draftToken).catch(() => {});
    }

    const replaceSnapshot = isCohortMode && (targetItem.fileKey || targetItem.isLegacy)
      ? { fileKey: targetItem.fileKey, isLegacy: targetItem.isLegacy }
      : null;

    applyItemsUpdate((prev) => prev.map((it) => (
      it.id === targetItem.id
        ? {
            ...it,
            fileName: newFile.name,
            contentType: newFile.type || '',
            sizeBytes: newFile.size,
            status: 'uploading',
            progress: 0,
            error: '',
            file: newFile,
            draftToken: null,
            uploadId: null,
          }
        : it
    )));

    await runUpload(targetItem.id, newFile, { replaceTarget: replaceSnapshot });
  }, [applyItemsUpdate, disabled, isCohortMode, runUpload]);

  const handleDeleteItem = useCallback(async (targetItem) => {
    if (!targetItem || disabled) return;
    setValidationNotice('');

    const activeCtrl = controllersRef.current.get(targetItem.id);
    if (activeCtrl) {
      activeCtrl.abort();
      controllersRef.current.delete(targetItem.id);
    }

    if (isCohortMode && (targetItem.fileKey || targetItem.isLegacy)) {
      const materialKey = targetItem.isLegacy ? 'legacy' : targetItem.fileKey;
      try {
        await deleteCohortPreparationMaterial(cohortId, materialKey);
        applyItemsUpdate((prev) => prev.filter((it) => it.id !== targetItem.id));
        notify.success(tr('Đã xóa tệp tài liệu.'));
        onChanged?.();
      } catch (err) {
        notify.apiError(err, tr('Chưa xóa được tệp tài liệu'));
      }
      return;
    }

    if (!isCohortMode && targetItem.draftToken) {
      void discardCohortPreparationDraft(targetItem.draftToken).catch(() => {});
    }
    applyItemsUpdate((prev) => prev.filter((it) => it.id !== targetItem.id));
  }, [applyItemsUpdate, cohortId, disabled, isCohortMode, onChanged, tr]);

  const handleDownloadItem = useCallback(async (targetItem) => {
    if (!isCohortMode || !targetItem || downloadingId) return;
    const key = targetItem.isLegacy ? 'legacy' : targetItem.fileKey;
    if (!key) return;
    setDownloadingId(targetItem.id);
    try {
      await downloadCohortPreparationMaterial(cohortId, key, targetItem.fileName, targetItem.contentType);
    } catch (err) {
      notify.apiError(err, tr('Chưa tải được tệp tài liệu'));
    } finally {
      setDownloadingId(null);
    }
  }, [cohortId, downloadingId, isCohortMode, tr]);

  const summary = useMemo(() => {
    const totalBytes = items.reduce((acc, item) => acc + Math.max(0, Number(item.sizeBytes || 0)), 0);
    return { count: items.length, totalBytes };
  }, [items]);

  const combinedError = validationNotice || error || loadError;

  return (
    <div className="space-y-3">
      <input
        ref={replaceInputRef}
        type="file"
        className="sr-only"
        accept={COHORT_PREPARATION_EXTENSIONS.join(',')}
        disabled={disabled}
        onChange={(e) => {
          const picked = e.target.files?.[0] || null;
          e.target.value = '';
          const target = replaceTargetRef.current;
          replaceTargetRef.current = null;
          if (picked && target) {
            void handleReplaceFile(target, picked);
          }
        }}
      />

      <FileUpload
        compact
        multiple
        hideFileList
        inputRef={pickerRef}
        accept={COHORT_PREPARATION_EXTENSIONS}
        maxBytes={MAX_PREPARATION_MATERIAL_BYTES}
        files={[]}
        disabled={disabled}
        label="Kéo thả hoặc bấm để thêm tài liệu"
        hint={tr('Hỗ trợ ZIP, PDF, DOCX, PPTX, XLSX và tệp học liệu · tối đa 100 MB/tệp')}
        onFilesAdded={handleFilesSelected}
        onValidationError={(msg) => setValidationNotice(msg || '')}
        error={combinedError}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-medium text-rp-text-muted tabular-nums">
          {summary.count === 0
            ? tr('Chưa có tệp tài liệu nào được tải lên.')
            : trf('{0} tệp tài liệu · Tổng dung lượng {1}', {
                0: summary.count,
                1: formatAttachmentSize(summary.totalBytes) || '0 KB',
              })}
        </p>

        <Button
          type="button"
          size="sm"
          variant="outline"
          icon={Plus}
          disabled={disabled || summary.count >= MAX_COHORT_PREPARATION_FILES}
          onClick={() => pickerRef.current?.click()}
        >
          {tr('Thêm tài liệu')}
        </Button>
      </div>

      {loadingCohort && items.length === 0 ? (
        <div className="flex items-center gap-2 rounded-rp-input border border-rp-line bg-rp-bg-2 px-3 py-2.5 text-xs text-rp-text-muted">
          <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin text-rp-brand" />
          <span>{tr('Đang tải danh sách tài liệu chuẩn bị…')}</span>
        </div>
      ) : null}

      {items.length > 0 && (
        <ul className="rp-neutral-scroll max-h-[216px] space-y-2 overflow-y-auto pr-1">
          {items.map((item) => {
            const fmtInfo = getAttachmentFormatInfo(item.fileName, item.contentType);
            const IconComp = fmtInfo.Icon;
            const isUploading = item.status === 'uploading' || item.status === 'pending';
            const isError = item.status === 'error';
            const isUploaded = item.status === 'uploaded';

            return (
              <li
                key={item.id}
                className={cx(
                  'rounded-rp-input border px-3 py-2 transition-colors',
                  isError
                    ? 'border-rp-danger-line bg-rp-danger-bg/25'
                    : 'border-rp-line bg-rp-surface',
                )}
              >
                <div className="flex items-center gap-2.5">
                  <span className={cx(
                    'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border',
                    fmtInfo.iconBgClass,
                  )}>
                    <IconComp aria-hidden="true" className={cx('h-4 w-4', fmtInfo.iconClass)} />
                  </span>

                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13.5px] font-semibold leading-5 text-rp-text" title={item.fileName}>
                      {item.fileName}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs leading-4">
                      <span className="tabular-nums text-rp-text-muted">
                        {formatAttachmentSize(item.sizeBytes) || '—'}
                      </span>
                      <span aria-hidden="true" className="text-rp-line-strong">·</span>
                      {isUploading && (
                        <span className="inline-flex items-center gap-1 font-medium tabular-nums text-rp-brand-strong">
                          <Loader2 aria-hidden="true" className="h-3 w-3 animate-spin" />
                          {trf('Đang tải lên {0}%', { 0: item.progress || 0 })}
                        </span>
                      )}
                      {isUploaded && (
                        <span className="inline-flex items-center gap-1 font-medium text-rp-success">
                          <CheckCircle2 aria-hidden="true" className="h-3 w-3" />
                          {tr('Đã tải lên')}
                        </span>
                      )}
                      {isError && (
                        <span className="font-medium text-rp-danger" title={item.error}>
                          {item.error || tr('Tải lên thất bại')}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    {isError && item.file && !disabled && (
                      <Tooltip content={tr('Tải lại tệp này')} side="top">
                        <button
                          type="button"
                          onClick={() => void runUpload(item.id, item.file, { resumeUploadId: item.uploadId })}
                          aria-label={trf('Tải lại tệp {0}', { 0: item.fileName })}
                          className="rp-focus inline-flex h-8 w-8 items-center justify-center rounded-lg text-rp-brand-strong transition-colors hover:bg-rp-brand-tint"
                        >
                          <RefreshCw aria-hidden="true" className="h-4 w-4" />
                        </button>
                      </Tooltip>
                    )}

                    {isCohortMode && isUploaded && (item.fileKey || item.isLegacy) && (
                      <Tooltip content={tr('Tải xuống')} side="top">
                        <button
                          type="button"
                          disabled={Boolean(downloadingId)}
                          onClick={() => void handleDownloadItem(item)}
                          aria-label={trf('Tải xuống {0}', { 0: item.fileName })}
                          className="rp-focus inline-flex h-8 w-8 items-center justify-center rounded-lg text-rp-text-2 transition-colors hover:bg-rp-bg-2 hover:text-rp-text disabled:opacity-50"
                        >
                          {downloadingId === item.id
                            ? <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin text-rp-brand" />
                            : <Download aria-hidden="true" className="h-4 w-4" />}
                        </button>
                      </Tooltip>
                    )}

                    {!disabled && (
                      <Tooltip content={tr('Thay thế tệp')} side="top">
                        <button
                          type="button"
                          onClick={() => {
                            replaceTargetRef.current = item;
                            replaceInputRef.current?.click();
                          }}
                          aria-label={trf('Thay thế tệp {0}', { 0: item.fileName })}
                          className="rp-focus inline-flex h-8 w-8 items-center justify-center rounded-lg text-rp-text-2 transition-colors hover:bg-rp-brand-tint hover:text-rp-brand-strong"
                        >
                          <ArrowLeftRight aria-hidden="true" className="h-4 w-4" />
                        </button>
                      </Tooltip>
                    )}

                    {!disabled && (
                      <Tooltip content={tr('Xóa tệp')} side="top">
                        <button
                          type="button"
                          onClick={() => void handleDeleteItem(item)}
                          aria-label={trf('Xóa tệp {0}', { 0: item.fileName })}
                          className="rp-focus inline-flex h-8 w-8 items-center justify-center rounded-lg text-rp-text-muted transition-colors hover:bg-rp-danger-bg hover:text-rp-danger"
                        >
                          <Trash2 aria-hidden="true" className="h-4 w-4" />
                        </button>
                      </Tooltip>
                    )}
                  </div>
                </div>

                {isUploading && (
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-rp-brand-tint/70">
                    <div
                      className="h-full rounded-full bg-rp-brand transition-[width] duration-150"
                      style={{ width: `${Math.max(4, Math.min(100, item.progress || 0))}%` }}
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
