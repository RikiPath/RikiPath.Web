import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Archive,
  BookOpen,
  CheckCircle2,
  Eye,
  FileCheck2,
  Layers,
  Send,
  ShieldCheck,
  Sparkles,
  Volume2,
} from 'lucide-react';
import {
  Badge,
  Banner,
  Button,
  Checkbox,
  ContextualEmptyState,
  ContextualErrorState,
  CustomSelect,
  DataPanel,
  SakuraLoader,
  notify,
} from '@/components/ui';
import {
  AdminDataTable,
  AdminStatCard,
  AdminStatusBadge,
} from '@/features/admin/components/AdminPrimitives.jsx';
import {
  confirmCurriculumPackage,
  getCurriculumPackageInventory,
  previewCurriculumPackage,
  submitAuthorImportBatch,
} from '@/features/content-author/api/contentImportApi.js';
import {
  formatEntityTypeLabel,
  getContentStatusMeta,
} from '@/features/content-author/utils/contentStatusModel.js';
import { invalidateSidebarCounters } from '@/features/sidebar-counters/api/sidebarCountersApi.js';
import { useLocale } from '@/locales/locale.js';

const IMPORT_ACTION_META = {
  New: { label: 'Mới', tone: 'success' },
  Modified: { label: 'Bổ sung liên kết', tone: 'warning' },
  Existing: { label: 'Đã có', tone: 'neutral' },
};

function formatFileSizeMb(bytes) {
  if (!bytes || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  return `${mb >= 1 ? mb.toFixed(1) : (bytes / 1024).toFixed(0)} ${mb >= 1 ? 'MB' : 'KB'}`;
}

export default function CurriculumPackageImportPanel({ onBatchChanged }) {
  const { tr, trf } = useLocale();
  const queryClient = useQueryClient();

  const [selectedLevels, setSelectedLevels] = useState(['N5']);
  const [selectedTopicCode, setSelectedTopicCode] = useState('ALL');
  const [includeLessons, setIncludeLessons] = useState(true);
  const [includeVocabKanjiGrammar, setIncludeVocabKanjiGrammar] = useState(true);
  const [includePracticeExercises, setIncludePracticeExercises] = useState(true);
  const [includeSrsTemplates, setIncludeSrsTemplates] = useState(true);
  const [includeMockTests, setIncludeMockTests] = useState(true);
  const [uploadAssets, setUploadAssets] = useState(true);
  const [previewPage, setPreviewPage] = useState(1);
  const previewPageSize = 20;

  const [previewData, setPreviewData] = useState(null);
  const [confirmResult, setConfirmResult] = useState(null);
  const [submittedBatchId, setSubmittedBatchId] = useState(null);

  const inventoryQuery = useQuery({
    queryKey: ['curriculum-package-inventory'],
    queryFn: getCurriculumPackageInventory,
    staleTime: 120_000,
  });

  const inventory = inventoryQuery.data;

  const availableChapters = useMemo(() => {
    const chapters = inventory?.chapters || [];
    return chapters.filter((ch) => selectedLevels.includes(ch.levelCode));
  }, [inventory?.chapters, selectedLevels]);

  const effectiveTopicCodes = useMemo(() => {
    if (selectedTopicCode === 'ALL') return [];
    const exists = availableChapters.some((ch) => ch.topicCode === selectedTopicCode);
    return exists ? [selectedTopicCode] : [];
  }, [availableChapters, selectedTopicCode]);

  const buildPayload = (pageOverride = previewPage) => ({
    levels: selectedLevels,
    topicCodes: effectiveTopicCodes.length ? effectiveTopicCodes : undefined,
    includeLessons,
    includeVocabKanjiGrammar,
    includePracticeExercises,
    includeSrsTemplates,
    includeMockTests,
    uploadAssets,
    page: pageOverride,
    pageSize: previewPageSize,
  });

  const previewMutation = useMutation({
    mutationFn: (pageNum) => previewCurriculumPackage(buildPayload(pageNum ?? 1)),
    onSuccess: (res, pageNum) => {
      setPreviewData(res);
      if (typeof pageNum === 'number') setPreviewPage(pageNum);
      setConfirmResult(null);
      setSubmittedBatchId(null);
      if (!pageNum || pageNum === 1) {
        notify.success(tr('Đã phân tích gói giáo trình chuẩn.'), '', { key: 'cur-pkg-prev-ok' });
      }
    },
    onError: (err) => notify.apiError(err, tr('Không kiểm tra được gói giáo trình'), { key: 'cur-pkg-prev-err' }),
  });

  const confirmMutation = useMutation({
    mutationFn: () => confirmCurriculumPackage(buildPayload(1)),
    onSuccess: (res) => {
      setConfirmResult(res);
      setSubmittedBatchId(null);
      void queryClient.invalidateQueries({ queryKey: ['curriculum-package-inventory'] });
      void queryClient.invalidateQueries({ queryKey: ['author-import-batches'] });
      void queryClient.invalidateQueries({ queryKey: ['manual-content-items'] });
      void queryClient.invalidateQueries({ queryKey: ['content-approvals-mine'] });
      void invalidateSidebarCounters(queryClient);
      onBatchChanged?.(res);
      if (res.draftsCreatedCount > 0) {
        notify.success(trf('Đã lưu {0} bản nháp vào hàng đợi cá nhân.', { 0: res.draftsCreatedCount }), '', { key: 'cur-pkg-conf-ok' });
      } else {
        notify.info(tr('Tất cả mục trong phạm vi này đã tồn tại bản nháp hoặc đã được duyệt.'), '', { key: 'cur-pkg-conf-noop' });
      }
    },
    onError: (err) => notify.apiError(err, tr('Không tạo được lô bản nháp từ gói giáo trình'), { key: 'cur-pkg-conf-err' }),
  });

  const submitBatchMutation = useMutation({
    mutationFn: (batchId) => submitAuthorImportBatch(batchId),
    onSuccess: (_, batchId) => {
      setSubmittedBatchId(batchId);
      void queryClient.invalidateQueries({ queryKey: ['author-import-batches'] });
      void queryClient.invalidateQueries({ queryKey: ['content-approvals-mine'] });
      void queryClient.invalidateQueries({ queryKey: ['curriculum-package-inventory'] });
      void invalidateSidebarCounters(queryClient);
      notify.success(tr('Đã gửi toàn bộ lô giáo trình cho Quản trị viên duyệt.'), '', { key: 'cur-pkg-sub-ok' });
    },
    onError: (err) => notify.apiError(err, tr('Chưa gửi duyệt được lô giáo trình'), { key: 'cur-pkg-sub-err' }),
  });

  const toggleLevel = (code) => {
    setSelectedLevels((prev) => {
      const next = prev.includes(code)
        ? (prev.length > 1 ? prev.filter((x) => x !== code) : prev)
        : [...prev, code];
      return next;
    });
    setSelectedTopicCode('ALL');
  };

  const totals = useMemo(() => {
    const lvls = inventory?.levels || [];
    return lvls.reduce(
      (acc, l) => ({
        topics: acc.topics + l.topicCount,
        lessons: acc.lessons + l.lessonCount,
        knowledge: acc.knowledge + l.vocabularyCount + l.kanjiCount + l.grammarCount,
        practicesAndMocks: acc.practicesAndMocks + l.practiceExerciseCount + l.mockTestCount,
        audio: acc.audio + l.audioCount,
      }),
      { topics: 0, lessons: 0, knowledge: 0, practicesAndMocks: 0, audio: 0 },
    );
  }, [inventory?.levels]);

  const previewColumns = useMemo(
    () => [
      {
        key: 'title',
        header: tr('Mục học liệu'),
        align: 'left',
        render: (row) => (
          <div className="max-w-[380px] space-y-0.5">
            <p className="font-semibold text-rp-text">{row.title}</p>
            <p className="font-mono text-[11px] text-rp-text-muted">
              {row.rowKey}{row.topicCode ? ` · ${row.topicCode}` : ''}
            </p>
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
            {formatEntityTypeLabel(row.entityType, tr)}
          </Badge>
        ),
      },
      {
        key: 'levelCode',
        header: tr('Cấp độ'),
        align: 'center',
        compact: true,
        render: (row) => <Badge tone="neutral" size="sm" icon={false}>{row.levelCode}</Badge>,
      },
      {
        key: 'assets',
        header: tr('Tài nguyên & Câu hỏi'),
        align: 'center',
        compact: true,
        render: (row) => (
          <div className="flex flex-wrap justify-center gap-1 text-xs text-rp-text-2">
            {row.audioAsset && <Badge tone="info" size="sm" icon={Volume2}>{row.audioAsset.split('/').pop()}</Badge>}
            {row.imageAsset && <Badge tone="neutral" size="sm" icon={false}>{row.imageAsset.split('/').pop()}</Badge>}
            {row.childCount > 0 && <span>{trf('{0} câu', { 0: row.childCount })}</span>}
            {!row.audioAsset && !row.imageAsset && row.childCount === 0 && '—'}
          </div>
        ),
      },
      {
        key: 'action',
        header: tr('Phân tích / Trạng thái'),
        align: 'center',
        compact: true,
        render: (row) => {
          const actionMeta = IMPORT_ACTION_META[row.action] || { label: row.action, tone: 'neutral' };
          const statusMeta = getContentStatusMeta(row.status);
          return (
            <div className="flex flex-wrap justify-center gap-1">
              <Badge tone={actionMeta.tone} size="sm" icon={false}>{tr(actionMeta.label)}</Badge>
              <AdminStatusBadge status={row.status} label={tr(statusMeta.label)} tone={statusMeta.tone} />
            </div>
          );
        },
      },
    ],
    [tr, trf],
  );

  if (inventoryQuery.isPending) {
    return (
      <DataPanel>
        <SakuraLoader variant="section" context="data" label={tr('Đang kiểm tra 5 gói dữ liệu giáo trình JLPT N5–N2…')} />
      </DataPanel>
    );
  }

  if (inventoryQuery.isError) {
    return (
      <DataPanel>
        <ContextualErrorState
          error={inventoryQuery.error}
          title={tr('Không đọc được danh mục gói giáo trình')}
          onRetry={() => inventoryQuery.refetch()}
        />
      </DataPanel>
    );
  }

  return (
    <div className="space-y-4">
      {/* KPI Overview */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <AdminStatCard
          icon={Layers}
          tone="brand"
          label={tr('Chương & Bài học nguồn')}
          value={totals.lessons}
          hint={trf('{0} chủ đề chuẩn N5–N2', { 0: totals.topics })}
        />
        <AdminStatCard
          icon={BookOpen}
          tone="info"
          label={tr('Từ vựng · Hán tự · Ngữ pháp')}
          value={totals.knowledge}
          hint={trf('{0} mẫu thẻ SRS toàn cục', { 0: inventory?.totalGlobalSrsTemplates ?? 0 })}
        />
        <AdminStatCard
          icon={FileCheck2}
          tone="success"
          label={tr('Luyện tập & Đề thi thử')}
          value={totals.practicesAndMocks}
          hint={tr('Đáp án chấm thi lưu phía máy chủ')}
        />
        <AdminStatCard
          icon={Volume2}
          tone="warning"
          label={tr('Tệp âm thanh WAV chuẩn')}
          value={totals.audio}
          hint={tr('Tự động tải lên kho khi Xác nhận')}
        />
      </div>

      {/* 5 Archive Integrity Check */}
      <DataPanel className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-rp-text">{tr('1. Kiểm tra tính toàn vẹn 5 gói dữ liệu nén trong hệ thống')}</h2>
            <p className="text-xs text-rp-text-muted">
              {tr('Mọi nội dung nhập từ gói giáo trình được nạp vào trạng thái Bản nháp (Draft, chưa xuất bản) và phải qua phê duyệt Quản trị viên.')}
            </p>
          </div>
          <Badge tone={inventory?.packageRootFound ? 'success' : 'danger'} size="sm" icon={ShieldCheck}>
            {inventory?.packageRootFound ? tr('Kho gói dữ liệu sẵn sàng') : tr('Chưa tìm thấy thư mục resources')}
          </Badge>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          {(inventory?.archives || []).map((arc) => (
            <div key={arc.fileName} className="rounded-xl border border-rp-line bg-rp-surface p-3 text-xs">
              <div className="flex items-center justify-between gap-1">
                <span className="inline-flex items-center gap-1 font-bold text-rp-text">
                  <Archive className="h-3.5 w-3.5 text-rp-brand-strong" />
                  {arc.levelCode || tr('Gói chính')}
                </span>
                <Badge tone={arc.exists && arc.unsafeEntryCount === 0 ? 'success' : 'danger'} size="sm" icon={false}>
                  {arc.exists && arc.unsafeEntryCount === 0 ? tr('An toàn') : tr('Kiểm tra lại')}
                </Badge>
              </div>
              <p className="mt-1 truncate font-mono text-[11px] text-rp-text-muted" title={arc.fileName}>
                {arc.fileName}
              </p>
              <p className="mt-1 text-rp-text-2">
                {formatFileSizeMb(arc.sizeBytes)} · {trf('{0} tệp', { 0: arc.entryCount })}
              </p>
            </div>
          ))}
        </div>
      </DataPanel>

      {/* Scope Selection & Execution */}
      <DataPanel className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-rp-text">{tr('2. Chọn phạm vi nhập liệu & Chạy kiểm thử (Dry-Run)')}</h2>
            <p className="text-xs text-rp-text-muted">
              {tr('Khuyến nghị thử nghiệm trước từng chương (ví dụ N5-CH01) hoặc từng cấp độ để rà soát trước khi gửi Quản trị viên duyệt.')}
            </p>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-2">
            <span className="block text-xs font-semibold text-rp-text-2">{tr('Cấp độ JLPT')}</span>
            <div className="flex flex-wrap gap-2">
              {(inventory?.levels || []).map((lvl) => {
                const active = selectedLevels.includes(lvl.levelCode);
                return (
                  <Button
                    key={lvl.levelCode}
                    type="button"
                    size="sm"
                    variant={active ? 'primary' : 'outline'}
                    onClick={() => toggleLevel(lvl.levelCode)}
                  >
                    {lvl.levelCode} ({lvl.lessonCount} {tr('bài')})
                  </Button>
                );
              })}
            </div>
          </div>

          <div>
            <CustomSelect
              size="md"
              label={tr('Phạm vi chủ đề / chương học')}
              value={selectedTopicCode}
              onChange={(val) => setSelectedTopicCode(val)}
              options={[
                { value: 'ALL', label: tr('Tất cả chương thuộc cấp độ đã chọn') },
                ...availableChapters.map((ch) => ({
                  value: ch.topicCode,
                  label: `${ch.topicCode} — ${ch.titleVi} (${ch.lessonCount} ${tr('bài')})`,
                })),
              ]}
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-4 border-t border-rp-line/70 pt-3">
          <Checkbox label={tr('Bài học & Chủ đề')} checked={includeLessons} onChange={(e) => setIncludeLessons(e.target.checked)} />
          <Checkbox label={tr('Từ vựng, Hán tự & Ngữ pháp')} checked={includeVocabKanjiGrammar} onChange={(e) => setIncludeVocabKanjiGrammar(e.target.checked)} />
          <Checkbox label={tr('Luyện tập nhanh & Kiểm tra chương')} checked={includePracticeExercises} onChange={(e) => setIncludePracticeExercises(e.target.checked)} />
          <Checkbox label={tr('Thẻ mẫu SRS')} checked={includeSrsTemplates} onChange={(e) => setIncludeSrsTemplates(e.target.checked)} />
          <Checkbox label={tr('Đề thi thử JLPT')} checked={includeMockTests} onChange={(e) => setIncludeMockTests(e.target.checked)} />
          <Checkbox label={tr('Tải tệp nghe WAV & ảnh minh họa')} checked={uploadAssets} onChange={(e) => setUploadAssets(e.target.checked)} />
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-rp-line/70 pt-3">
          <Button
            type="button"
            variant="secondary"
            icon={Eye}
            loading={previewMutation.isPending}
            onClick={() => previewMutation.mutate(1)}
          >
            {tr('Chạy kiểm tra & Xem trước (Dry-Run)')}
          </Button>
          {previewData && (
            <Button
              type="button"
              variant="primary"
              icon={Sparkles}
              disabled={!previewData.canConfirm || confirmMutation.isPending}
              loading={confirmMutation.isPending}
              onClick={() => confirmMutation.mutate()}
            >
              {tr('Xác nhận nhập vào Bản nháp (Draft)')}
            </Button>
          )}
        </div>
      </DataPanel>

      {/* Confirm Result Banner */}
      {confirmResult && (
        <Banner
          tone="success"
          title={trf('Lô giáo trình đã được lưu an toàn ở trạng thái Bản nháp (Chưa xuất bản)', {})}
        >
          <div className="space-y-2 text-xs">
            <p>
              {trf('Tạo mới: {0} bản nháp · Bỏ qua đã tồn tại: {1} · Tệp âm thanh WAV đã nạp: {2} · Hình ảnh: {3}.', {
                0: confirmResult.draftsCreatedCount,
                1: confirmResult.skippedExistingCount,
                2: confirmResult.uploadedAudioCount,
                3: confirmResult.uploadedImageCount,
              })}
            </p>
            <p className="text-rp-text-muted">
              {tr('Trạng thái bản quyền: Đang chờ đối soát')} · Batch ID: <span className="font-mono">{confirmResult.batchId}</span>
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {confirmResult.draftsCreatedCount > 0 && submittedBatchId !== confirmResult.batchId && (
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  icon={Send}
                  loading={submitBatchMutation.isPending}
                  onClick={() => submitBatchMutation.mutate(confirmResult.batchId)}
                >
                  {tr('Gửi Quản trị viên duyệt lô này')}
                </Button>
              )}
              {submittedBatchId === confirmResult.batchId && (
                <Badge tone="warning" size="sm" icon={CheckCircle2}>
                  {tr('Đã chuyển sang Chờ duyệt trong hàng đợi Quản trị viên')}
                </Badge>
              )}
              <Link
                to={`/bulk-import/?view=history&batchId=${encodeURIComponent(confirmResult.batchId)}`}
                className="rp-focus inline-flex h-8 items-center rounded-rp-input border border-rp-line bg-white px-3 text-xs font-semibold text-rp-text hover:border-rp-brand-border"
              >
                {tr('Xem chi tiết lô')}
              </Link>
              <Link
                to="/author-dashboard/"
                className="rp-focus inline-flex h-8 items-center rounded-rp-input border border-rp-line bg-white px-3 text-xs font-semibold text-rp-text hover:border-rp-brand-border"
              >
                {tr('Mở Nội dung của tôi')}
              </Link>
            </div>
          </div>
        </Banner>
      )}

      {/* Dry-Run Results & Paginated Table */}
      {previewData && (
        <DataPanel noPadding className="overflow-hidden">
          <div className="space-y-3 border-b border-rp-line p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="neutral" size="sm" icon={false}>{trf('Tổng: {0}', { 0: previewData.totalItems })}</Badge>
              <Badge tone="success" size="sm" icon={CheckCircle2}>{trf('Mới: {0}', { 0: previewData.newCount })}</Badge>
              {previewData.modifiedCount > 0 && (
                <Badge tone="warning" size="sm" icon={false}>{trf('Bổ sung liên kết: {0}', { 0: previewData.modifiedCount })}</Badge>
              )}
              {previewData.existingCount > 0 && (
                <Badge tone="neutral" size="sm" icon={false}>{trf('Đã có: {0}', { 0: previewData.existingCount })}</Badge>
              )}
              {previewData.audioAssetCount > 0 && (
                <Badge tone="info" size="sm" icon={Volume2}>{trf('{0} WAV tham chiếu', { 0: previewData.audioAssetCount })}</Badge>
              )}
              {previewData.errorCount > 0 && (
                <Badge tone="danger" size="sm" icon={AlertTriangle}>{trf('{0} lỗi', { 0: previewData.errorCount })}</Badge>
              )}
            </div>

            {Object.keys(previewData.byEntityType || {}).length > 0 && (
              <div className="flex flex-wrap gap-1.5 text-xs">
                {Object.entries(previewData.byEntityType).map(([entity, count]) => (
                  <Badge key={entity} tone="brand" size="sm" icon={false}>
                    {`${formatEntityTypeLabel(entity, tr)}: ${count}`}
                  </Badge>
                ))}
              </div>
            )}

            {(previewData.issues || []).length > 0 && (
              <Banner
                tone={previewData.errorCount > 0 ? 'danger' : 'warning'}
                title={trf('Ghi chú kiểm tra ({0} mục)', { 0: previewData.issues.length })}
              >
                <ul className="max-h-36 list-disc space-y-0.5 overflow-y-auto pl-4 text-xs">
                  {previewData.issues.slice(0, 20).map((iss, idx) => (
                    <li key={idx}>
                      <strong>{iss.target}:</strong> {iss.message}
                    </li>
                  ))}
                </ul>
              </Banner>
            )}
          </div>

          <AdminDataTable
            columns={previewColumns}
            rows={previewData.items || []}
            keyField={(r, idx) => `${r.entityType}-${r.rowKey}-${idx}`}
            page={previewPage}
            pageSize={previewPageSize}
            total={previewData.totalItems}
            itemLabel={tr('mục học liệu')}
            onPageChange={(nextPage) => previewMutation.mutate(nextPage)}
            empty={
              <ContextualEmptyState
                variant="compact"
                illustration="book"
                title={tr('Không có mục nào trong phạm vi đã chọn')}
                description={tr('Hãy chọn ít nhất một loại nội dung hoặc cấp độ khác.')}
              />
            }
          />
        </DataPanel>
      )}
    </div>
  );
}
