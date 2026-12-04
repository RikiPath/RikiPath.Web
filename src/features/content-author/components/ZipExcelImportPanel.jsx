import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Download, FileSpreadsheet, Send, Upload } from 'lucide-react';
import { Badge, Banner, Button, Card, DataPanel, notify } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import {
  confirmContentImport,
  previewExcelWorkbook,
  previewContentImport,
  retryAudioTranscript,
  submitAuthorImportBatch,
} from '@/features/content-author/api/contentImportApi.js';
import {
  getZipExcelTranscripts,
  prepareZipExcelImport,
  workbookFileFromBase64,
} from '@/features/content-author/api/zipExcelImportApi.js';
import { invalidateSidebarCounters } from '@/features/sidebar-counters/api/sidebarCountersApi.js';
import WorkbookPreview from '@/pages/content-author/WorkbookPreview.jsx';

const CONFIRM_CHUNK_SIZE = 20;

function actionableRows(sheets) {
  return sheets.flatMap((sheet) => (sheet.rows || [])
    .filter((row) => (row.action === 'New' || row.action === 'Modified') && row.payloadJson)
    .map((row) => ({
      entityType: sheet.entityType,
      action: row.action,
      targetEntityId: row.targetEntityId || 0,
      rowKey: row.rowKey || '',
      sourceRowNumber: row.sourceRowNumber || 0,
      payloadJson: row.payloadJson,
      changedFields: row.changedFields || {},
    })));
}

export default function ZipExcelImportPanel({ active = true }) {
  const { tr, trf } = useLocale();
  const queryClient = useQueryClient();
  const [file, setFile] = useState(null);
  const [passingScorePercent, setPassingScorePercent] = useState('');
  const [questionPoints, setQuestionPoints] = useState('');
  const [prepared, setPrepared] = useState(null);
  const [finalWorkbook, setFinalWorkbook] = useState(null);
  const [preview, setPreview] = useState(null);
  const [savedBatchId, setSavedBatchId] = useState(null);
  const importBatchId = useRef(crypto.randomUUID());
  const [submitted, setSubmitted] = useState(false);
  const [processed, setProcessed] = useState(0);
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  const finalizingToken = useRef(null);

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
      try {
        const result = await previewContentImport(workbook);
        return { workbook, result };
      } catch (previewError) {
        return { workbook, previewError };
      }
    },
    onSuccess: ({ workbook, result, previewError }) => {
      setFinalWorkbook(workbook);
      setPreview(result ?? null);
      setError(previewError ? (previewError.message || tr('Không xem trước được Excel trong ZIP.')) : '');
      if (result) notify.success(tr('Đã gắn URL và bản chép lời vào Excel trong ZIP.'), '', { key: 'zip-import-preview' });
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

  const saveMutation = useMutation({
    mutationFn: async () => {
      const rows = actionableRows(preview?.sheets || []);
      const batchId = importBatchId.current;
      for (let index = processed; index < rows.length; index += CONFIRM_CHUNK_SIZE) {
        await confirmContentImport({
          batchId,
          sourceFileName: file.name,
          rows: rows.slice(index, index + CONFIRM_CHUNK_SIZE),
        });
        setProcessed(Math.min(rows.length, index + CONFIRM_CHUNK_SIZE));
      }
      return batchId;
    },
    onSuccess: (batchId) => {
      setSavedBatchId(batchId);
      void queryClient.invalidateQueries({ queryKey: ['author-import-batches'] });
      notify.success(tr('Đã lưu bản nháp từ gói ZIP.'), '', { key: 'zip-import-draft' });
    },
    onError: (failure) => setError(failure?.message || tr('Chưa lưu được bản nháp từ ZIP.')),
  });

  const submitMutation = useMutation({
    mutationFn: submitAuthorImportBatch,
    onSuccess: () => {
      setSubmitted(true);
      void queryClient.invalidateQueries({ queryKey: ['author-import-batches'] });
      void queryClient.invalidateQueries({ queryKey: ['content-approvals-mine'] });
      void invalidateSidebarCounters(queryClient);
      notify.success(tr('Đã gửi lô ZIP cho Quản trị viên duyệt.'), '', { key: 'zip-import-submit' });
    },
    onError: (failure) => setError(failure?.message || tr('Chưa gửi duyệt được lô ZIP.')),
  });

  const retryMutation = useMutation({
    mutationFn: retryAudioTranscript,
    onSuccess: () => { void transcriptQuery.refetch(); },
    onError: (failure) => setError(failure?.message || tr('Chưa thể nhận dạng lại MP3.')),
  });

  const media = transcriptQuery.data?.media || prepared?.media || [];
  const sheets = preview?.sheets || [];
  const rows = sheets.flatMap((sheet) => (sheet.rows || []).map((row) => ({ ...row, sheetName: sheet.sheetName })));
  const confirmableCount = actionableRows(sheets).length;
  const audioPending = media.filter((item) => item.kind === 'audio' && item.transcriptStatus !== 'Completed').length;
  const busy = prepareMutation.isPending || finalizeMutation.isPending || saveMutation.isPending || submitMutation.isPending;

  function selectFile(next) {
    setFile(next);
    setPrepared(null);
    setFinalWorkbook(null);
    setPreview(null);
    setSavedBatchId(null);
    setSubmitted(false);
    setProcessed(0);
    importBatchId.current = crypto.randomUUID();
    setPage(1);
    setError('');
    finalizingToken.current = null;
    if (next && (!/\.zip$/i.test(next.name) || next.size > 250 * 1024 * 1024))
      setError(tr('Chọn gói ZIP hợp lệ, tối đa 250 MB.'));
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

  return (
    <div className="space-y-4">
      <Card className="space-y-4">
        <div>
          <h2 className="m-0 text-base font-bold text-rp-text">{tr('Nhập ZIP gồm Excel, MP3 và ảnh')}</h2>
          <p className="mt-1 text-sm text-rp-text-2">{tr('ZIP có thể chứa nhiều file Excel theo từng loại nội dung. Điền tên tệp hoặc đường dẫn tương đối vào cột AudioUrl/ImageUrl; MP3 lưu trên AWS và ảnh lưu trên Supabase.')}</p>
        </div>
        <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-rp-line bg-rp-bg-2 p-4 text-sm font-medium text-rp-text">
          <Archive className="h-5 w-5 text-rp-brand-strong" />
          {file?.name || tr('Chọn gói ZIP từ máy tính')}
          <input type="file" accept=".zip" className="sr-only" disabled={busy}
            onChange={(event) => { selectFile(event.target.files?.[0] || null); event.target.value = ''; }} />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-medium text-rp-text">
            {tr('Điểm đạt bài luyện tập (%)')}
            <input type="number" min="1" max="100" step="0.01" value={passingScorePercent}
              onChange={(event) => setPassingScorePercent(event.target.value)} disabled={busy || Boolean(prepared)}
              placeholder={tr('Nhập nếu Excel chưa có cột này')}
              className="mt-1 w-full rounded-xl border border-rp-line bg-white px-3 py-2" />
          </label>
          <label className="text-sm font-medium text-rp-text">
            {tr('Điểm cho mỗi câu hỏi')}
            <input type="number" min="0.01" step="0.01" value={questionPoints}
              onChange={(event) => setQuestionPoints(event.target.value)} disabled={busy || Boolean(prepared)}
              placeholder={tr('Nhập nếu Excel chưa có cột này')}
              className="mt-1 w-full rounded-xl border border-rp-line bg-white px-3 py-2" />
          </label>
        </div>
        <p className="text-xs text-rp-text-2">{tr('Hai giá trị này chỉ điền vào các ô còn thiếu của PracticeExercise; giá trị trong Excel được giữ nguyên.')}</p>
        {error && <Banner tone="danger">{error}</Banner>}
        {prepared && transcriptQuery.data?.ready && !preview && !finalizeMutation.isPending && error &&
          <Button type="button" variant="secondary" onClick={() => finalizeMutation.mutate(prepared)}>{tr('Thử xem trước lại')}</Button>}
        <Button type="button" variant="primary" icon={Upload} loading={prepareMutation.isPending}
          disabled={!file || busy || Boolean(prepared) || Boolean(error)} onClick={() => prepareMutation.mutate({ file, passingScorePercent, questionPoints })}>
          {tr('Tải ZIP và xử lý media')}
        </Button>
      </Card>

      {prepared?.workbooks?.length > 0 && <DataPanel className="space-y-3">
        <h3 className="m-0 text-sm font-bold text-rp-text">{trf('{0} file Excel trong ZIP', { 0: prepared.workbooks.length })}</h3>
        {prepared.workbooks.map((source, index) => <details key={`${source.fileName}-${index}`} className="rounded-xl border border-rp-line bg-white p-3">
          <summary className="cursor-pointer text-sm font-semibold text-rp-text">{source.fileName}</summary>
          {sourcePreviews[index]?.isPending && <p className="text-sm text-rp-text-2">{tr('Đang đọc Excel…')}</p>}
          {sourcePreviews[index]?.isError && <Banner tone="danger">{sourcePreviews[index].error?.message || tr('Không đọc được Excel.')}</Banner>}
          {sourcePreviews[index]?.data && <WorkbookPreview workbook={sourcePreviews[index].data} changes={{}} readOnly />}
        </details>)}
      </DataPanel>}

      {prepared && <DataPanel className="space-y-3">
        <div>
          <h3 className="m-0 flex items-center gap-2 text-sm font-bold text-rp-text">
            <FileSpreadsheet className="h-4 w-4" />{tr('Nội dung Excel trong ZIP')}
          </h3>
          <p className="mt-1 text-xs text-rp-text-2">
            {tr('Các file Excel đã được gộp để kiểm tra nội dung trước khi lưu bản nháp gửi duyệt.')}
          </p>
          {!finalWorkbook && <p role="status" className="mt-1 text-xs text-rp-text-muted">
            {tr('Đang chờ bản chép lời MP3; bảng sẽ tự cập nhật khi hoàn tất.')}
          </p>}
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
      </DataPanel>}

      {prepared && <DataPanel className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="m-0 text-sm font-bold text-rp-text">{tr('Media trong gói ZIP')}</h3>
          <Badge tone={audioPending ? 'warning' : 'success'} size="sm" icon={false}>
            {audioPending ? trf('{0} MP3 đang chờ bản chép lời', { 0: audioPending }) : tr('Đã có đủ bản chép lời')}
          </Badge>
        </div>
        {media.length === 0 && <p className="m-0 text-sm text-rp-text-2">{tr('ZIP không có MP3 hoặc ảnh; đang xem trước Excel.')}</p>}
        <div className="grid gap-2 md:grid-cols-2">
          {media.map((item) => <div key={item.archivePath} className="min-w-0 rounded-xl border border-rp-line bg-white p-3 text-xs">
            <p className="m-0 font-semibold text-rp-text">{item.archivePath}</p>
            <p className="mt-1 break-all text-rp-text-2">{item.url}</p>
            {item.kind === 'image' ? <img src={item.url} alt={item.archivePath} loading="lazy" className="mt-2 max-h-36 rounded-lg object-contain" /> : <>
              <p className="mt-2 text-rp-text-2">{tr('Bản chép lời')}: {item.transcriptStatus || tr('Đang chờ')}</p>
              {item.transcript && <p lang="ja" className="mt-1 max-h-28 overflow-y-auto whitespace-pre-wrap text-rp-text">{item.transcript}</p>}
              {item.transcriptError && <p className="mt-1 text-rp-danger">{item.transcriptError}</p>}
              {item.transcriptStatus === 'Failed' && <Button type="button" variant="secondary" size="sm" loading={retryMutation.isPending}
                onClick={() => retryMutation.mutate(item.url)}>{tr('Nhận dạng lại')}</Button>}
            </>}
          </div>)}
        </div>
        {transcriptQuery.isError && <Banner tone="warning">{tr('Chưa kiểm tra được bản chép lời; hãy thử lại.')}
          <Button type="button" variant="ghost" size="sm" onClick={() => transcriptQuery.refetch()}>{tr('Thử lại')}</Button>
        </Banner>}
        {finalizeMutation.isPending && <p role="status" className="text-sm text-rp-text-2">{tr('Đang gắn URL và bản chép lời vào Excel…')}</p>}
      </DataPanel>}

      {preview && <DataPanel className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="m-0 flex items-center gap-2 text-sm font-bold text-rp-text"><FileSpreadsheet className="h-4 w-4" />{tr('Xem trước Excel trong ZIP')}</h3>
            <p className="mt-1 text-xs text-rp-text-2">{trf('{0} sheet · {1} mục mới hoặc thay đổi', { 0: sheets.length, 1: confirmableCount })}</p>
          </div>
          <Button type="button" variant="secondary" size="sm" icon={Download} onClick={downloadWorkbook}>{tr('Tải Excel đã gắn media')}</Button>
        </div>
        {sheets.map((sheet) => <div key={sheet.sheetName} className="flex flex-wrap items-center gap-2 text-xs">
          <strong>{sheet.sheetName}</strong>
          <Badge tone="success" size="sm" icon={false}>{trf('{0} mới', { 0: sheet.newCount })}</Badge>
          <Badge tone="warning" size="sm" icon={false}>{trf('{0} thay đổi', { 0: sheet.modifiedCount })}</Badge>
          {sheet.errorCount > 0 && <Badge tone="danger" size="sm" icon={false}>{trf('{0} lỗi', { 0: sheet.errorCount })}</Badge>}
        </div>)}
        <div className="space-y-2">
          {rows.slice((page - 1) * 20, page * 20).map((row, index) => <div key={`${row.sheetName}-${row.sourceRowNumber}-${index}`} className="rounded-lg border border-rp-line bg-white p-3 text-xs">
            <div className="flex flex-wrap items-center gap-2"><strong>{row.sheetName} · {row.rowKey}</strong>
              <Badge tone={row.action === 'Error' ? 'danger' : row.action === 'New' ? 'success' : 'neutral'} size="sm" icon={false}>{row.action}</Badge>
            </div>
            {row.errors?.length > 0 && <p className="mt-1 text-rp-danger">{row.errors.join(' · ')}</p>}
          </div>)}
        </div>
        {rows.length > 20 && <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>{tr('Trước')}</Button>
          <Button type="button" variant="secondary" size="sm" disabled={page * 20 >= rows.length} onClick={() => setPage((current) => current + 1)}>{tr('Sau')}</Button>
        </div>}
        {!savedBatchId && <Button type="button" variant="primary" disabled={confirmableCount === 0 || busy}
          loading={saveMutation.isPending} onClick={() => saveMutation.mutate()}>
          {saveMutation.isPending ? trf('Đã lưu {0}/{1} mục', { 0: processed, 1: confirmableCount }) : tr('Lưu bản nháp từ ZIP')}
        </Button>}
        {savedBatchId && <div className="flex flex-wrap items-center gap-2">
          <Badge tone="success" size="sm" icon={false}>{tr('Đã lưu bản nháp')}</Badge>
          {submitted ? <Badge tone="warning" size="sm" icon={false}>{tr('Đang chờ Quản trị viên duyệt')}</Badge>
            : <Button type="button" variant="primary" icon={Send} loading={submitMutation.isPending}
              onClick={() => submitMutation.mutate(savedBatchId)}>{tr('Gửi Quản trị viên duyệt')}</Button>}
        </div>}
      </DataPanel>}
    </div>
  );
}
