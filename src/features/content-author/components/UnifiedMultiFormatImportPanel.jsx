import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileArchive,
  FileSpreadsheet,
  FileText,
  Sparkles,
  Upload,
} from 'lucide-react';

import {
  confirmUnifiedImport,
  confirmUnifiedZipArchive,
  downloadSkillTemplate,
  previewUnifiedImport,
  triggerBlobDownload,
} from '@/features/content-author/api/contentAuthoringV2Api.js';
import { invalidateSidebarCounters } from '@/features/sidebar-counters/api/sidebarCountersApi.js';
import {
  formatContentTypeLabel,
  formatExamKindLabel,
  formatSkillLabel,
} from '@/features/content-author/utils/authorStatus.js';
import {
  Badge,
  Banner,
  Button,
  Card,
  CustomSelect,
  DataTable,
  notify,
} from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import { formatImportRowStatusLabel } from '@/utils/terminology.js';

const TEMPLATE_ITEMS = [
  { key: 'vocabulary', label: 'Từ vựng', hint: 'Từ mới, cách đọc, nghĩa và câu hỏi minh họa' },
  { key: 'kanji', label: 'Hán tự', hint: 'Chữ Hán, âm On/Kun, âm Hán Việt và ngữ cảnh' },
  { key: 'grammar', label: 'Ngữ pháp', hint: 'Mẫu câu, điền từ và sắp xếp trật tự câu' },
  { key: 'reading', label: 'Đọc hiểu', hint: 'Đoạn văn kèm danh sách câu hỏi đọc hiểu' },
  { key: 'listening', label: 'Nghe hiểu', hint: 'Nội dung nghe kèm danh sách câu hỏi' },
  { key: 'mixed-practice', label: 'Bài tập luyện tập', hint: 'Tổng hợp câu hỏi thuộc nhiều kỹ năng' },
  { key: 'full-mock-test', label: 'Đề thi thử JLPT', hint: 'Đề thi thử hoàn chỉnh theo cấu trúc chuẩn' },
];

const KIND_OPTIONS = [
  { value: 'Auto', label: 'Tự động nhận diện từ tệp' },
  { value: 'Vocabulary', label: 'Từ vựng' },
  { value: 'Kanji', label: 'Hán tự' },
  { value: 'Grammar', label: 'Ngữ pháp' },
  { value: 'Reading', label: 'Đọc hiểu' },
  { value: 'Listening', label: 'Nghe hiểu' },
  { value: 'MixedPractice', label: 'Bài tập luyện tập' },
  { value: 'FullMockTest', label: 'Đề thi thử JLPT' },
];

const ISSUE_FIELD_LABELS = {
  Word: 'Từ vựng',
  Reading: 'Cách đọc',
  Meaning: 'Nghĩa tiếng Việt',
  Kanji: 'Hán tự',
  Character: 'Hán tự',
  Pattern: 'Mẫu ngữ pháp',
  QuestionText: 'Nội dung câu hỏi',
  Prompt: 'Đề bài',
  AudioUrl: 'Tệp âm thanh',
  ImageUrl: 'Hình ảnh',
  Level: 'Cấp độ',
  CertificateLevelCode: 'Cấp độ',
};

const FORMAT_LABELS = {
  XLSX: 'Bảng tính Excel',
  EXCEL: 'Bảng tính Excel',
  ZIP: 'Gói nén kèm tệp phương tiện',
  PDF: 'Tài liệu PDF',
  JSON: 'Tệp dữ liệu có cấu trúc',
};

const WIZARD_PAGE_SIZE = 10;

export default function UnifiedMultiFormatImportPanel({ onConfirmed }) {
  const { tr, trf } = useLocale();
  const queryClient = useQueryClient();
  const [selectedFile, setSelectedFile] = useState(null);
  const [expectedKind, setExpectedKind] = useState('Auto');
  const [preview, setPreview] = useState(null);
  const [confirmResult, setConfirmResult] = useState(null);
  const [downloadedTemplate, setDownloadedTemplate] = useState(false);
  const [rowPage, setRowPage] = useState(1);

  const previewMutation = useMutation({
    mutationFn: ({ file, kind }) => previewUnifiedImport(file, kind),
    onSuccess: (res) => {
      setPreview(res);
      setConfirmResult(null);
      setRowPage(1);
      if (res?.canConfirm) {
        notify.success(tr('Đã phân tích tệp xem trước.'), '', { key: 'uni-prev-ok' });
      } else {
        notify.info(tr('Tệp có dòng cần sửa hoặc kiểm tra lại.'), '', { key: 'uni-prev-warn' });
      }
    },
    onError: (err) => notify.apiError(err, tr('Không thể đọc tệp nhập liệu'), { key: 'uni-prev-err' }),
  });

  const confirmMutation = useMutation({
    mutationFn: () => {
      const idemKey = `ui-${preview.previewId}`;
      if (preview.detectedFormat === 'ZIP' && selectedFile) {
        return confirmUnifiedZipArchive(selectedFile, expectedKind, idemKey, true);
      }
      return confirmUnifiedImport({
        sourceFileName: preview.fileName,
        sourceFormat: preview.detectedFormat,
        idempotencyKey: idemKey,
        submitForReview: true,
        examBlueprint: preview.examBlueprint,
        rows: preview.rows.filter((r) => r.status !== 'Error'),
      });
    },
    onSuccess: (res) => {
      setConfirmResult(res);
      void queryClient.invalidateQueries({ queryKey: ['author-import-batches'] });
      void queryClient.invalidateQueries({ queryKey: ['content-approvals-mine'] });
      void invalidateSidebarCounters(queryClient);
      notify.success(tr('Đã nhập dữ liệu và gửi Quản trị viên xét duyệt.'), '', { key: 'uni-conf-ok' });
      onConfirmed?.(res);
    },
    onError: (err) => notify.apiError(err, tr('Không xác nhận gửi duyệt được'), { key: 'uni-conf-err' }),
  });

  const handleDownloadTemplate = async (kind, fmt) => {
    try {
      const { blob, fileName } = await downloadSkillTemplate(kind, fmt);
      triggerBlobDownload(blob, fileName);
      setDownloadedTemplate(true);
      notify.success(trf('Đã tải mẫu {0}', { 0: fileName }), '', { key: `tpl-${kind}-${fmt}` });
    } catch (err) {
      notify.apiError(err, tr('Không tải được tệp mẫu'));
    }
  };

  const rows = useMemo(() => preview?.rows || [], [preview?.rows]);
  const totalPages = Math.max(1, Math.ceil(rows.length / WIZARD_PAGE_SIZE));
  const safePage = Math.min(rowPage, totalPages);
  const pagedRows = useMemo(
    () => rows.slice((safePage - 1) * WIZARD_PAGE_SIZE, safePage * WIZARD_PAGE_SIZE),
    [rows, safePage],
  );

  const wizardStep = confirmResult ? 4 : preview ? 3 : selectedFile ? 2 : downloadedTemplate ? 2 : 1;
  const steps = [
    { num: 1, title: tr('Chọn mẫu chuẩn') },
    { num: 2, title: tr('Tải tệp lên') },
    { num: 3, title: tr('Xem trước & kiểm tra') },
    { num: 4, title: tr('Gửi duyệt') },
  ];

  const rowColumns = useMemo(
    () => [
      {
        key: 'rowNumber',
        header: tr('Dòng'),
        align: 'center',
        compact: true,
        render: (r) => <span className="font-mono text-xs tabular-nums">{r.rowNumber}</span>,
      },
      {
        key: 'recordType',
        header: tr('Loại'),
        align: 'center',
        compact: true,
        render: (r) => (
          <Badge tone="neutral" size="sm" icon={false}>
            {formatContentTypeLabel(r.recordType, tr) || tr('Học liệu')}
          </Badge>
        ),
      },
      {
        key: 'levelCode',
        header: tr('Cấp độ & Kỹ năng'),
        align: 'center',
        compact: true,
        render: (r) => (
          <span className="text-xs font-medium text-rp-text whitespace-nowrap">
            {[r.levelCode, r.skillName ? formatSkillLabel(r.skillName, tr) : null].filter(Boolean).join(' · ') || '—'}
          </span>
        ),
      },
      {
        key: 'summaryText',
        header: tr('Nội dung'),
        align: 'left',
        render: (r) => (
          <div className="max-w-md space-y-1">
            <div className="line-clamp-2 text-xs font-medium text-rp-text">{r.summaryText || r.rowKey}</div>
            {r.issues?.length > 0 && (
              <ul className="space-y-0.5 text-[11px]">
                {r.issues.map((iss, idx) => {
                  const isWarn = iss.severity === 'Warning';
                  const severityText = isWarn ? tr('Cảnh báo') : tr('Cần sửa');
                  const fieldText = iss.field ? (tr(ISSUE_FIELD_LABELS[iss.field] || iss.field)) : '';
                  return (
                    <li key={idx} className={isWarn ? 'text-amber-700' : 'text-rose-700'}>
                      <span className="font-semibold">{severityText}</span>
                      {fieldText ? ` · ${fieldText}` : ''}: {iss.message}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        ),
      },
      {
        key: 'status',
        header: tr('Trạng thái'),
        align: 'center',
        compact: true,
        render: (r) => {
          const tone = r.status === 'Error' ? 'danger' : r.status === 'Warning' || r.status === 'Duplicate' ? 'warning' : 'success';
          return (
            <div className="flex flex-wrap justify-center gap-1">
              <Badge tone={tone} size="sm" icon={false}>{formatImportRowStatusLabel(r.status, tr)}</Badge>
              {r.incompleteMedia && <Badge tone="warning" size="sm" icon={AlertTriangle}>{tr('Thiếu âm thanh')}</Badge>}
            </div>
          );
        },
      },
    ],
    [tr],
  );

  const detectedFormatKey = String(preview?.detectedFormat || '').toUpperCase();
  const formatDisplay = tr(FORMAT_LABELS[detectedFormatKey] || preview?.detectedFormat || 'Tệp nhập liệu');

  return (
    <div className="space-y-4">
      <Card padding="sm" className="border border-rp-line bg-white">
        <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label={tr('Quy trình nhập học liệu')}>
          {steps.map((step) => {
            const done = wizardStep > step.num || (step.num === 4 && Boolean(confirmResult));
            const active = wizardStep === step.num && !done;
            return (
              <li
                key={step.num}
                className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 text-xs transition ${
                  active
                    ? 'border-rp-brand-border bg-rp-brand-tint/40 font-semibold text-rp-text'
                    : done
                      ? 'border-emerald-200 bg-emerald-50/70 font-medium text-emerald-900'
                      : 'border-rp-line bg-rp-surface-subtle text-rp-text-muted'
                }`}
              >
                <span
                  className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                    active
                      ? 'bg-rp-brand-strong text-white'
                      : done
                        ? 'bg-emerald-600 text-white'
                        : 'bg-white text-rp-text-muted border border-rp-line'
                  }`}
                >
                  {done ? '✓' : step.num}
                </span>
                <span className="truncate">{step.title}</span>
              </li>
            );
          })}
        </ol>
      </Card>

      {/* Bước 1: Chọn & tải mẫu chuẩn */}
      <Card className="space-y-3">
        <div>
          <h3 className="text-sm font-bold text-rp-text">{tr('Bước 1 · Chọn và tải tệp mẫu theo loại học liệu')}</h3>
          <p className="text-xs text-rp-text-muted">
            {tr('Mỗi tệp mẫu đã có sẵn cột thông tin bắt buộc, quy tắc kiểm tra và trang tính ví dụ.')}
          </p>
        </div>
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {TEMPLATE_ITEMS.map((item) => (
            <div key={item.key} className="flex flex-col justify-between rounded-xl border border-rp-line bg-rp-surface-subtle p-3">
              <div>
                <div className="text-xs font-bold text-rp-text">{tr(item.label)}</div>
                <div className="mt-0.5 text-[11px] text-rp-text-muted">{tr(item.hint)}</div>
              </div>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                <Button type="button" variant="secondary" size="sm" icon={Download} onClick={() => handleDownloadTemplate(item.key, 'xlsx')}>
                  {tr('Bảng tính Excel')}
                </Button>
                <Button type="button" variant="ghost" size="sm" icon={FileText} onClick={() => handleDownloadTemplate(item.key, 'json')}>
                  {tr('Tệp dữ liệu (JSON)')}
                </Button>
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* Bước 2 & 3: Tải tệp lên & xem trước kiểm tra */}
      <Card className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-rp-text">{tr('Bước 2 & 3 · Tải tệp lên và kiểm tra dữ liệu trước khi lưu')}</h3>
            <p className="text-xs text-rp-text-muted">
              {tr('Hỗ trợ bảng tính Excel, tệp dữ liệu có cấu trúc, gói nén kèm phương tiện và tài liệu PDF.')}
            </p>
          </div>
          <div className="w-64 max-w-full">
            <CustomSelect
              size="sm"
              label={tr('Loại học liệu')}
              value={expectedKind}
              onChange={(value) => { setExpectedKind(value); setPreview(null); setConfirmResult(null); setRowPage(1); }}
              options={KIND_OPTIONS.map((o) => ({ value: o.value, label: tr(o.label) }))}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-rp-brand-border bg-rp-brand-tint/20 p-4">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-rp-line bg-white px-4 py-2 text-xs font-semibold text-rp-text shadow-rp-xs hover:bg-rp-brand-tint/40">
            <Upload className="h-4 w-4 text-rp-brand-strong" />
            {selectedFile ? selectedFile.name : tr('Chọn tệp tải lên')}
            <input
              type="file"
              accept=".xlsx,.json,.zip,.pdf"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setSelectedFile(file);
                setPreview(null);
                setConfirmResult(null);
                setRowPage(1);
                previewMutation.mutate({ file, kind: expectedKind });
              }}
            />
          </label>

          {selectedFile && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={previewMutation.isPending}
              onClick={() => previewMutation.mutate({ file: selectedFile, kind: expectedKind })}
            >
              {tr('Kiểm tra lại tệp')}
            </Button>
          )}
        </div>

        {preview && (
          <div className="space-y-3 border-t border-rp-line pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge tone="neutral" icon={preview.detectedFormat === 'ZIP' ? FileArchive : preview.detectedFormat === 'PDF' ? FileText : FileSpreadsheet}>
                  {`${formatDisplay} · ${formatSkillLabel(preview.detectedKind, tr)}`}
                </Badge>
                <Badge tone="success" icon={CheckCircle2}>{trf('{0} hợp lệ', { 0: preview.validCount })}</Badge>
                {preview.warningCount > 0 && <Badge tone="warning" icon={AlertTriangle}>{trf('{0} cảnh báo', { 0: preview.warningCount })}</Badge>}
                {preview.duplicateCount > 0 && <Badge tone="warning" icon={false}>{trf('{0} trùng', { 0: preview.duplicateCount })}</Badge>}
                {preview.errorCount > 0 && <Badge tone="danger" icon={AlertTriangle}>{trf('{0} lỗi', { 0: preview.errorCount })}</Badge>}
              </div>

              <Button
                type="button"
                variant="primary"
                size="sm"
                icon={Sparkles}
                disabled={!preview.canConfirm || Boolean(confirmResult) || previewMutation.isPending}
                loading={confirmMutation.isPending}
                onClick={() => confirmMutation.mutate()}
              >
                {tr('Xác nhận & gửi duyệt')}
              </Button>
            </div>

            {preview.fileErrors?.length > 0 && (
              <Banner tone="danger" title={tr('Không thể tiếp tục nhập tệp')}>
                <ul className="list-disc pl-4 text-xs">
                  {preview.fileErrors.map((e, i) => <li key={i}>{e}</li>)}
                </ul>
              </Banner>
            )}

            {preview.fileWarnings?.length > 0 && (
              <Banner tone="warning" title={tr('Lưu ý khi phân tích tệp')}>
                <ul className="list-disc pl-4 text-xs">
                  {preview.fileWarnings.map((w, i) => <li key={i}>{w}</li>)}
                </ul>
              </Banner>
            )}

            {preview.mediaAssets?.length > 0 && (
              <Banner tone="info" title={trf('Tìm thấy {0} tệp phương tiện trong gói nén (sẽ tải lên khi xác nhận)', { 0: preview.mediaAssets.length })}>
                <div className="flex flex-wrap gap-1.5 text-xs">
                  {preview.mediaAssets.map((m) => (
                    <Badge key={m.archivePath} tone="neutral" size="sm" icon={false}>
                      {`${m.archivePath} (${Math.max(1, Math.round(m.sizeBytes / 1024))} KB)`}
                    </Badge>
                  ))}
                </div>
              </Banner>
            )}

            {preview.examBlueprint && (
              <div className="rounded-xl border border-rp-brand-border bg-rp-brand-tint/25 p-3 text-xs">
                <div className="font-bold text-rp-text">
                  {`${formatExamKindLabel(preview.examBlueprint.examKind, tr)}: ${preview.examBlueprint.title} (${preview.examBlueprint.certificateLevelCode} · ${preview.examBlueprint.timeLimitMinutes} ${tr('phút')})`}
                </div>
                <div className="mt-1 text-rp-text-2">
                  {trf('{0} phần thi cấu trúc sẵn sàng gửi duyệt.', { 0: preview.examBlueprint.sections?.length || 0 })}
                </div>
              </div>
            )}

            {confirmResult && (
              <Banner tone="success" title={tr('Bước 4 · Đã nhập và gửi duyệt thành công')}>
                <p className="text-xs">
                  {trf('Đã tạo {0} bài đọc hoặc bài nghe và {1} câu hỏi vào hệ thống.', {
                    0: confirmResult.passagesDrafted,
                    1: confirmResult.questionsDrafted,
                  })}
                  {confirmResult.examDraftId ? ` ${tr('Đề thi đã được gửi Quản trị viên xét duyệt.')}` : ''}
                </p>
              </Banner>
            )}

            {rows.length > 0 && (
              <DataTable
                rows={pagedRows}
                columns={rowColumns}
                actionsHeader={false}
                stickyHeader
                showTotal={false}
                showPageJump={false}
                empty={{ title: tr('Không có dòng dữ liệu') }}
                page={rows.length > WIZARD_PAGE_SIZE ? safePage : undefined}
                pageSize={WIZARD_PAGE_SIZE}
                total={rows.length > WIZARD_PAGE_SIZE ? rows.length : undefined}
                onPageChange={rows.length > WIZARD_PAGE_SIZE ? setRowPage : undefined}
              />
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
