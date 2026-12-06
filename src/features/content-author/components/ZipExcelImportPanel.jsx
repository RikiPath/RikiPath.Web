import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Archive, Download, FileSpreadsheet, Send, ShieldCheck, Upload } from 'lucide-react';
import { Badge, Banner, Button, Card, DataPanel, notify } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import {
  confirmContentImport,
  previewExcelWorkbook,
  retryAudioTranscript,
  submitAuthorImportBatch,
} from '@/features/content-author/api/contentImportApi.js';
import {
  getZipExcelTranscripts,
  checkZipExcelImport,
  prepareZipExcelImport,
  workbookFileFromBase64,
} from '@/features/content-author/api/zipExcelImportApi.js';
import { invalidateSidebarCounters } from '@/features/sidebar-counters/api/sidebarCountersApi.js';
import WorkbookPreview from '@/pages/content-author/WorkbookPreview.jsx';

const CONFIRM_CHUNK_SIZE = 20;
const ACTIONABLE_REVIEW_DECISIONS = new Set(['Ready', 'New', 'Updated', 'Modified']);
const ACTIONABLE_CONTENT_ACTIONS = new Set(['New', 'Modified']);

function getReviewAction(row) {
  const action = row.review?.action ?? row.action;
  if (action === 'New') return 'New';
  if (action === 'Updated' || action === 'Modified' ||
      row.review?.decision === 'Updated' || row.review?.decision === 'Modified') return 'Modified';
  if (row.review?.decision === 'New') return 'New';
  return action;
}

function actionableRows(sheets, reviewRows) {
  const reviewByRow = new Map((reviewRows || []).map((row) =>
    [`${row.entityType}:${row.sheetName}:${row.sourceRowNumber}`, row]));
  return sheets.flatMap((sheet) => (sheet.rows || []).flatMap((row) => {
    const review = reviewByRow.get(`${sheet.entityType}:${sheet.sheetName}:${row.sourceRowNumber}`);
    const action = getReviewAction({ ...row, review });
    if (!review || !ACTIONABLE_REVIEW_DECISIONS.has(review.decision) ||
        !ACTIONABLE_CONTENT_ACTIONS.has(action) || !row.payloadJson) return [];
    return [{
      entityType: sheet.entityType,
      action,
      targetEntityId: row.targetEntityId || 0,
      rowKey: row.rowKey || '',
      sourceRowNumber: row.sourceRowNumber || 0,
      payloadJson: row.payloadJson,
      changedFields: row.changedFields || {},
    }];
  }));
}

function getReviewStatus(row, tr) {
  if (ACTIONABLE_REVIEW_DECISIONS.has(row.review?.decision))
    return tr(getReviewAction(row) === 'Modified' ? 'Cập nhật' : 'Mới');
  if (row.review?.decision === 'Exists' || row.review?.decision === 'Unchanged') return tr('Không thay đổi');
  if (row.review?.decision === 'Pending') return tr('Đang chờ duyệt');
  if (row.review?.decision === 'Draft') return tr('Đã lưu nháp');
  if (row.review?.decision === 'DuplicateInZip') return tr('Trùng trong ZIP');
  if (row.review?.decision === 'Invalid') return tr('Cần sửa');
  return tr('Chưa đủ điều kiện');
}

function getReviewTone(row) {
  if (ACTIONABLE_REVIEW_DECISIONS.has(row.review?.decision))
    return getReviewAction(row) === 'Modified' ? 'warning' : 'success';
  if (row.review?.decision === 'Exists' || row.review?.decision === 'Unchanged') return 'neutral';
  if (row.review?.decision === 'Pending' || row.review?.decision === 'Draft') return 'warning';
  if (row.review?.decision === 'DuplicateInZip' || row.review?.decision === 'Invalid') return 'danger';
  return 'neutral';
}

export default function ZipExcelImportPanel({ active = true }) {
  const { tr, trf } = useLocale();
  const queryClient = useQueryClient();
  const [file, setFile] = useState(null);
  const [prepared, setPrepared] = useState(null);
  const [finalWorkbook, setFinalWorkbook] = useState(null);
  const [preview, setPreview] = useState(null);
  const [review, setReview] = useState(null);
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
      setError('');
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

  const retryMutation = useMutation({
    mutationFn: retryAudioTranscript,
    onSuccess: () => { void transcriptQuery.refetch(); },
    onError: (failure) => setError(failure?.message || tr('Chưa thể nhận dạng lại MP3.')),
  });

  const media = transcriptQuery.data?.media || prepared?.media || [];
  const sheets = preview?.sheets || [];
  const reviewRows = review?.rows || [];
  const reviewByRow = new Map(reviewRows.map((item) =>
    [`${item.entityType}:${item.sheetName}:${item.sourceRowNumber}`, item]));
  const rows = sheets.flatMap((sheet) => (sheet.rows || []).map((row) => ({ ...row, sheetName: sheet.sheetName,
    review: reviewByRow.get(`${sheet.entityType}:${sheet.sheetName}:${row.sourceRowNumber}`),
  })));
  const readyRows = actionableRows(sheets, reviewRows);
  const newCount = readyRows.filter((row) => row.action === 'New').length;
  const updatedCount = readyRows.filter((row) => row.action === 'Modified').length;
  const confirmableCount = readyRows.length;
  const unchangedCount = reviewRows.filter((row) => row.decision === 'Exists' || row.decision === 'Unchanged').length;
  const draftCount = reviewRows.filter((row) => row.decision === 'Draft').length;
  const sentCount = reviewRows.filter((row) => row.decision === 'Pending').length;
  const pendingCount = reviewRows.filter((row) => row.decision === 'Pending' || row.decision === 'Draft').length;
  const blockedCount = reviewRows.filter((row) => row.decision === 'Invalid' || row.decision === 'DuplicateInZip').length;
  const audioPending = media.filter((item) => item.kind === 'audio' &&
    item.transcriptStatus !== 'Completed' && item.transcriptStatus !== 'NotRequired').length;
  const busy = prepareMutation.isPending || finalizeMutation.isPending || checkMutation.isPending ||
    saveMutation.isPending || submitMutation.isPending;

  function selectFile(next) {
    setFile(next);
    setPrepared(null);
    setFinalWorkbook(null);
    setPreview(null);
    setReview(null);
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
        {error && <Banner tone="danger">{error}</Banner>}
        {prepared && transcriptQuery.data?.ready && !finalWorkbook && !finalizeMutation.isPending && error &&
          <Button type="button" variant="secondary" onClick={() => finalizeMutation.mutate(prepared)}>{tr('Thử xem trước lại')}</Button>}
        <Button type="button" variant="primary" icon={Upload} loading={prepareMutation.isPending}
          disabled={!file || busy || Boolean(prepared) || Boolean(error)} onClick={() => prepareMutation.mutate({ file })}>
          {tr('Phân tích file')}
        </Button>
        {prepareMutation.isPending && <p role="status" className="m-0 text-sm text-rp-text-2">
          {tr('Hệ thống đang kiểm tra file, vui lòng chờ…')}
        </p>}
      </Card>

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
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant={review ? 'secondary' : 'primary'} size="sm" icon={ShieldCheck} loading={checkMutation.isPending}
                disabled={busy || Boolean(savedBatchId) || !finalWorkbook || !workbookPreview.data || workbookPreview.data.isTruncated ||
                  sourcePreviews.some((source) => !source.isSuccess || source.data?.isTruncated)}
                onClick={() => checkMutation.mutate(finalWorkbook)}>
                {review ? tr('Kiểm tra lại nội dung') : tr('Kiểm tra nội dung trước khi gửi duyệt')}
              </Button>
              {review && confirmableCount > 0 && !submitted && <Button type="button" variant="primary" size="sm" icon={Send}
                loading={submitMutation.isPending} disabled={busy}
                onClick={() => submitMutation.mutate()}>{tr('Gửi Quản trị viên duyệt')}</Button>}
              {submitted && <Badge tone="warning" size="sm" icon={false}>{tr('Đang chờ Quản trị viên duyệt')}</Badge>}
            </div>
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

      {preview && <DataPanel className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="m-0 flex items-center gap-2 text-sm font-bold text-rp-text"><FileSpreadsheet className="h-4 w-4" />{tr('Kết quả đối chiếu nội dung ZIP')}</h3>
            <p className="mt-1 text-xs text-rp-text-2">{trf('{0} trang tính · {1} mục mới và cập nhật có thể gửi duyệt', { 0: sheets.length, 1: confirmableCount })}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge tone="success" size="sm" icon={false}>{trf('{0} mục mới', { 0: newCount })}</Badge>
          <Badge tone="warning" size="sm" icon={false}>{trf('{0} mục cập nhật', { 0: updatedCount })}</Badge>
          <Badge tone="neutral" size="sm" icon={false}>{trf('{0} mục không thay đổi', { 0: unchangedCount })}</Badge>
          <Badge tone="warning" size="sm" icon={false}>{trf('{0} đã gửi hoặc lưu nháp', { 0: pendingCount })}</Badge>
          <Badge tone="danger" size="sm" icon={false}>{trf('{0} lỗi hoặc trùng trong ZIP', { 0: blockedCount })}</Badge>
        </div>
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
        {confirmableCount > 0 && !submitted && <Banner tone="info">
          {tr('Đã kiểm tra nội dung. Các mục hợp lệ chưa được gửi cho Quản trị viên.')}
        </Banner>}
        {confirmableCount === 0 && draftCount > 0 && <Banner tone="info">
          {tr('Nội dung đã lưu nháp. Mở Lịch sử nhập liệu để gửi Quản trị viên duyệt.')}
          <Button as={Link} to="/bulk-import?view=history" variant="link" size="sm">{tr('Lịch sử nhập liệu')}</Button>
        </Banner>}
        {confirmableCount === 0 && draftCount === 0 && sentCount > 0 && <Banner tone="info">
          {tr('Nội dung này đã được gửi và đang chờ Quản trị viên duyệt.')}
        </Banner>}
        {confirmableCount === 0 && draftCount === 0 && sentCount === 0 && <Banner tone="info">
          {tr('Không có nội dung mới hoặc cập nhật để gửi duyệt. Hãy sửa Excel hoặc chọn gói ZIP khác.')}
        </Banner>}
        {sheets.map((sheet) => <div key={sheet.sheetName} className="flex flex-wrap items-center gap-2 text-xs">
          <strong>{sheet.sheetName}</strong>
          <Badge tone="success" size="sm" icon={false}>{trf('{0} mục mới', { 0: actionableRows([sheet], reviewRows).filter((row) => row.action === 'New').length })}</Badge>
          <Badge tone="warning" size="sm" icon={false}>{trf('{0} mục cập nhật', { 0: actionableRows([sheet], reviewRows).filter((row) => row.action === 'Modified').length })}</Badge>
        </div>)}
        <div className="space-y-2">
          {rows.slice((page - 1) * 20, page * 20).map((row, index) => <div key={`${row.sheetName}-${row.sourceRowNumber}-${index}`} className="rounded-lg border border-rp-line bg-white p-3 text-xs">
            <div className="flex flex-wrap items-center gap-2"><strong>{row.sheetName} · {row.rowKey}</strong>
              <Badge tone={getReviewTone(row)} size="sm" icon={false}>
                {getReviewStatus(row, tr)}
              </Badge>
            </div>
            {row.review?.message && <p className="mt-1 text-rp-text-2">{tr(row.review.message)}</p>}
            {row.errors?.length > 0 && <p className="mt-1 text-rp-danger">{row.errors.join(' · ')}</p>}
          </div>)}
        </div>
        {rows.length > 20 && <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>{tr('Trước')}</Button>
          <Button type="button" variant="secondary" size="sm" disabled={page * 20 >= rows.length} onClick={() => setPage((current) => current + 1)}>{tr('Sau')}</Button>
        </div>}
        {!savedBatchId && <Button type="button" variant="secondary" disabled={confirmableCount === 0 || busy}
          loading={saveMutation.isPending} onClick={() => saveMutation.mutate()}>
          {saveMutation.isPending ? trf('Đã lưu {0}/{1} mục', { 0: processed, 1: confirmableCount }) : tr('Lưu bản nháp từ ZIP')}
        </Button>}
        {savedBatchId && <div className="flex flex-wrap items-center gap-2">
          <Badge tone="success" size="sm" icon={false}>{tr('Đã lưu bản nháp')}</Badge>
          {submitted ? <Badge tone="warning" size="sm" icon={false}>{tr('Đang chờ Quản trị viên duyệt')}</Badge>
            : <Button type="button" variant="primary" icon={Send} loading={submitMutation.isPending} disabled={busy}
              onClick={() => submitMutation.mutate()}>{tr('Gửi Quản trị viên duyệt')}</Button>}
        </div>}
      </DataPanel>}
    </div>
  );
}
