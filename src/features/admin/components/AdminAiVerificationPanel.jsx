import { useState } from 'react';
import {
  CheckCircle2,
  FlaskConical,
  Play,
  Plus,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  Badge,
  Banner,
  Button,
  Card,
  CustomSelect,
  Field,
  Input,
  Switch,
  Textarea,
  notify,
} from '@/components/ui';
import {
  getAdminAiConfigurationDefaults,
  runAdminAiBenchmark,
} from '@/features/admin/api/adminApi.js';
import { describeApiError } from '@/api/apiErrors.js';
import { useLocale } from '@/locales/locale.js';

const LEVEL_OPTIONS = ['N5', 'N4', 'N3', 'N2'].map((code) => ({ value: code, label: code }));

export default function AdminAiVerificationPanel({
  guardrails,
  validationErrors = {},
  isDirty = false,
  onChangeGuardrails,
}) {
  const { tr, trf } = useLocale();
  const [running, setRunning] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [report, setReport] = useState(null);
  const [runError, setRunError] = useState('');

  const safe = guardrails || {};
  const cases = Array.isArray(safe.benchmarkCases) ? safe.benchmarkCases : [];

  const updateField = (key, value) => {
    onChangeGuardrails({ ...safe, [key]: value });
  };

  const updateCase = (index, patch) => {
    const next = cases.map((item, i) => (i === index ? { ...item, ...patch } : item));
    onChangeGuardrails({ ...safe, benchmarkCases: next });
  };

  const addCase = () => {
    if (cases.length >= 20) return;
    const id = `custom-case-${Date.now()}`;
    onChangeGuardrails({
      ...safe,
      benchmarkCases: [
        ...cases,
        {
          id,
          name: '',
          levelCode: 'N5',
          topic: '',
          sampleText: '',
          expectedMinScore: 60,
          expectedMaxScore: 85,
          expectedErrorKeywords: [],
          notes: '',
        },
      ],
    });
  };

  const removeCase = (index) => {
    onChangeGuardrails({
      ...safe,
      benchmarkCases: cases.filter((_, i) => i !== index),
    });
  };

  const handleRestoreDefaults = async () => {
    setRestoring(true);
    try {
      const defaults = await getAdminAiConfigurationDefaults();
      if (defaults?.evaluationGuardrails) {
        onChangeGuardrails(defaults.evaluationGuardrails);
        notify.success(tr('Đã khôi phục quy tắc kiểm chứng & bộ mẫu chuẩn mặc định. Nhấn "Lưu cấu hình AI" để áp dụng.'));
      }
    } catch (error) {
      notify.apiError(error, tr('Chưa tải được cấu hình kiểm chứng mặc định'));
    } finally {
      setRestoring(false);
    }
  };

  const handleRunBenchmark = async () => {
    if (running) return;
    setRunning(true);
    setRunError('');
    try {
      const result = await runAdminAiBenchmark();
      setReport(result || null);
      if (result) {
        notify.success(
          trf('Đã hoàn tất kiểm định {0} mẫu chuẩn ({1}% đạt).', {
            0: result.totalCases ?? 0,
            1: result.passRatePercent ?? 0,
          }),
        );
      }
    } catch (error) {
      const msg = describeApiError(error).message;
      setRunError(msg);
      notify.apiError(error, tr('Chạy kiểm định AI thất bại'));
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-4">
      <Banner tone="info" title={tr('Cơ chế kiểm chứng AI đánh giá đúng hay sai (4 lớp)')}>
        <ul className="m-0 list-inside list-disc space-y-1 text-xs">
          <li>{tr('Đánh giá năng lực JLPT cốt lõi (Placement, Mock Test, Kanji, SRS) do Backend chấm tất định từ đáp án chuẩn — không giao cho AI đoán.')}</li>
          <li>{tr('Grounding Check tự động loại bỏ các lỗi AI bịa đặt không xuất hiện trong nguyên văn bài làm.')}</li>
          <li>{tr('Kiểm chứng chéo 2 lượt (Cross-Check) phát hiện điểm bất ổn và tự gắn cờ "Cần rà soát" nếu độ lệch vượt ngưỡng.')}</li>
          <li>{tr('Bộ mẫu kiểm chuẩn (Golden Benchmark) giúp Admin đo trực tiếp Tỷ lệ đạt (%) và Sai số điểm (MAE) mỗi khi đổi Model hoặc sửa Prompt.')}</li>
        </ul>
      </Banner>

      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="m-0 flex items-center gap-2 text-base font-bold text-rp-text">
              <ShieldCheck aria-hidden="true" className="h-4 w-4 text-rp-brand" />
              <span>{tr('Quy tắc kiểm chứng đầu ra AI (Guardrails)')}</span>
            </h2>
            <p className="m-0 text-xs text-rp-text-muted">
              {tr('Mọi ngưỡng kiểm soát chất lượng AI đều do Admin cấu hình trực tiếp tại đây.')}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            icon={RotateCcw}
            loading={restoring}
            onClick={handleRestoreDefaults}
          >
            {tr('Khôi phục mặc định')}
          </Button>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="flex items-start justify-between gap-3 rounded-rp-card border border-rp-line bg-rp-bg-2/50 p-3.5">
            <div className="space-y-1">
              <p className="m-0 text-sm font-semibold text-rp-text">
                {tr('Kiểm tra bám sát nguyên văn (Grounding Check)')}
              </p>
              <p className="m-0 text-xs text-rp-text-muted">
                {tr('Tự động kiểm tra từng câu/cụm lỗi AI chỉ ra có thật sự nằm trong bài làm của học viên hay không để chống AI bịa lỗi.')}
              </p>
            </div>
            <Switch
              checked={Boolean(safe.enforceCorrectionGrounding)}
              onChange={(checked) => updateField('enforceCorrectionGrounding', checked)}
              aria-label={tr('Bật kiểm tra bám sát nguyên văn')}
            />
          </div>

          <div className="flex items-start justify-between gap-3 rounded-rp-card border border-rp-line bg-rp-bg-2/50 p-3.5">
            <div className="space-y-1">
              <p className="m-0 text-sm font-semibold text-rp-text">
                {tr('Bật kiểm chứng chéo 2 lượt cho chấm viết (Cross-Check)')}
              </p>
              <p className="m-0 text-xs text-rp-text-muted">
                {tr('Chấm đối chứng lần 2; nếu chênh lệch vượt ngưỡng sẽ lấy điểm trung bình và gắn cờ "Cần rà soát" cho học viên/Giáo viên.')}
              </p>
            </div>
            <Switch
              checked={Boolean(safe.enableEssayCrossCheck)}
              onChange={(checked) => updateField('enableEssayCrossCheck', checked)}
              aria-label={tr('Bật kiểm chứng chéo 2 lượt')}
            />
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <Field
            label={tr('Ngưỡng đạt kỹ năng lập lộ trình (%)')}
            hint={tr('Tỷ lệ đúng tối thiểu để hệ thống coi kỹ năng đạt cấp độ mục tiêu (40–100%).')}
            error={validationErrors['evaluationGuardrails.planningSkillPassThresholdPercent']}
          >
            <Input
              type="number"
              min={40}
              max={100}
              value={safe.planningSkillPassThresholdPercent ?? 80}
              onChange={(e) => updateField('planningSkillPassThresholdPercent', e.target.value)}
            />
          </Field>

          <Field
            label={tr('Ngưỡng lệch công thức điểm tối đa')}
            hint={tr('Nếu điểm tổng AI báo lệch quá ngưỡng này so với trọng số tiêu chí, hệ thống gắn cảnh báo (0–30).')}
            error={validationErrors['evaluationGuardrails.maxScoreFormulaDeviationPoints']}
          >
            <Input
              type="number"
              min={0}
              max={30}
              value={safe.maxScoreFormulaDeviationPoints ?? 5}
              onChange={(e) => updateField('maxScoreFormulaDeviationPoints', e.target.value)}
            />
          </Field>

          <Field
            label={tr('Ngưỡng lệch tối đa kiểm chứng chéo (điểm)')}
            hint={tr('Chênh lệch giữa lượt 1 và lượt 2 vượt mức này sẽ gắn cờ Cần rà soát (1–50).')}
            error={validationErrors['evaluationGuardrails.crossCheckMaxDiffPoints']}
          >
            <Input
              type="number"
              min={1}
              max={50}
              value={safe.crossCheckMaxDiffPoints ?? 15}
              onChange={(e) => updateField('crossCheckMaxDiffPoints', e.target.value)}
            />
          </Field>

          <Field
            label={tr('Model kiểm chứng chéo (tùy chọn)')}
            hint={tr('Để trống sẽ dùng cùng Model chấm bài hiện tại (vd: gpt-4.1-mini hoặc gpt-4.1).')}
            error={validationErrors['evaluationGuardrails.crossCheckModel']}
          >
            <Input
              maxLength={150}
              value={safe.crossCheckModel ?? ''}
              onChange={(e) => updateField('crossCheckModel', e.target.value)}
              placeholder={tr('Mặc định dùng Model chấm bài')}
            />
          </Field>

          <Field
            label={tr('Số lần AI tự thử lại khi sai định dạng')}
            hint={tr('Từ 1 đến 5 lần.')}
            error={validationErrors['evaluationGuardrails.maxAiRetryAttempts']}
          >
            <Input
              type="number"
              min={1}
              max={5}
              value={safe.maxAiRetryAttempts ?? 2}
              onChange={(e) => updateField('maxAiRetryAttempts', e.target.value)}
            />
          </Field>

          <Field
            label={tr('Độ dài tối đa bài viết / nói gửi AI (ký tự)')}
            hint={tr('Từ 200 đến 20.000 ký tự.')}
            error={validationErrors['evaluationGuardrails.maxSubmissionTextLength']}
          >
            <Input
              type="number"
              min={200}
              max={20000}
              value={safe.maxSubmissionTextLength ?? 4000}
              onChange={(e) => updateField('maxSubmissionTextLength', e.target.value)}
            />
          </Field>

          <Field
            label={tr('Sai số cho phép khi kiểm định mẫu chuẩn (điểm)')}
            hint={tr('Khoảng dung sai ngoài [Min, Max] khi chấm bộ mẫu chuẩn (0–30).')}
            error={validationErrors['evaluationGuardrails.benchmarkPassTolerancePoints']}
          >
            <Input
              type="number"
              min={0}
              max={30}
              value={safe.benchmarkPassTolerancePoints ?? 10}
              onChange={(e) => updateField('benchmarkPassTolerancePoints', e.target.value)}
            />
          </Field>

          <Field
            label={tr('Giới hạn token lộ trình ngắn hạn')}
            hint={tr('Từ 500 đến 100.000 token.')}
            error={validationErrors['evaluationGuardrails.shortPathMaxOutputTokens']}
          >
            <Input
              type="number"
              min={500}
              max={100000}
              value={safe.shortPathMaxOutputTokens ?? 6000}
              onChange={(e) => updateField('shortPathMaxOutputTokens', e.target.value)}
            />
          </Field>

          <Field
            label={tr('Giới hạn token giải thích đề thi thử')}
            hint={tr('Từ 200 đến 8.000 token.')}
            error={validationErrors['evaluationGuardrails.mockTestExplanationMaxOutputTokens']}
          >
            <Input
              type="number"
              min={200}
              max={8000}
              value={safe.mockTestExplanationMaxOutputTokens ?? 2800}
              onChange={(e) => updateField('mockTestExplanationMaxOutputTokens', e.target.value)}
            />
          </Field>
        </div>
      </Card>

      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="m-0 flex items-center gap-2 text-base font-bold text-rp-text">
              <FlaskConical aria-hidden="true" className="h-4 w-4 text-rp-brand" />
              <span>{tr('Bộ mẫu kiểm định chất lượng AI (Golden Benchmark Suite)')}</span>
            </h2>
            <p className="m-0 text-xs text-rp-text-muted">
              {tr('Các bài mẫu đã có đáp án chuẩn của giảng viên. Bấm "Chạy kiểm định AI ngay" để kiểm tra xem cấu hình AI hiện tại đang chấm đúng hay lệch chuẩn.')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              icon={Plus}
              disabled={cases.length >= 20}
              onClick={addCase}
            >
              {tr('Thêm mẫu chuẩn')}
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              icon={Play}
              loading={running}
              disabled={cases.length === 0}
              onClick={handleRunBenchmark}
            >
              {tr('Chạy kiểm định AI ngay')}
            </Button>
          </div>
        </div>

        {isDirty && (
          <Banner tone="warning">
            {tr('Bạn đang có thay đổi chưa lưu. Hãy bấm "Lưu cấu hình AI" ở cuối trang trước khi chạy kiểm định để đo đúng cấu hình mới nhất.')}
          </Banner>
        )}

        {runError && <Banner tone="danger">{runError}</Banner>}

        {report && (
          <div className="space-y-3 rounded-rp-card border border-rp-brand-border bg-rp-brand-tint/25 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold text-rp-text">{tr('Kết quả kiểm định AI mới nhất')}</span>
                <Badge
                  tone={report.passRatePercent >= 80 ? 'success' : report.passRatePercent >= 50 ? 'warning' : 'danger'}
                  size="sm"
                >
                  {tr(report.summaryVerdict || 'Hoàn tất')}
                </Badge>
              </div>
              <span className="text-xs text-rp-text-muted">
                {trf('Model: {0}', { 0: report.modelUsed || '—' })}
                {report.crossCheckEnabled && ` · ${trf('Đối chứng: {0}', { 0: report.crossCheckModel || report.modelUsed })}`}
              </span>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-rp-input border border-rp-line bg-rp-surface p-3">
                <p className="m-0 text-xs text-rp-text-muted">{tr('Tỷ lệ đạt mẫu chuẩn')}</p>
                <p className="m-0 mt-1 text-lg font-bold tabular-nums text-rp-text">
                  {report.passRatePercent}% ({report.passedCases}/{report.totalCases})
                </p>
              </div>
              <div className="rounded-rp-input border border-rp-line bg-rp-surface p-3">
                <p className="m-0 text-xs text-rp-text-muted">{tr('Sai số điểm trung bình (MAE)')}</p>
                <p className="m-0 mt-1 text-lg font-bold tabular-nums text-rp-text">
                  {report.averageAbsoluteScoreError} {tr('điểm')}
                </p>
              </div>
              <div className="rounded-rp-input border border-rp-line bg-rp-surface p-3">
                <p className="m-0 text-xs text-rp-text-muted">{tr('Tỷ lệ bám sát văn bản (Grounding)')}</p>
                <p className="m-0 mt-1 text-lg font-bold tabular-nums text-rp-text">
                  {report.groundingPassRatePercent}%
                </p>
              </div>
            </div>

            <div className="space-y-2">
              {(report.results || []).map((item) => (
                <div
                  key={item.caseId}
                  className="space-y-1.5 rounded-rp-input border border-rp-line bg-rp-surface p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-semibold text-rp-text">
                      {item.passed ? (
                        <CheckCircle2 aria-hidden="true" className="h-4 w-4 text-rp-success" />
                      ) : (
                        <XCircle aria-hidden="true" className="h-4 w-4 text-rp-danger" />
                      )}
                      <span>{item.name}</span>
                      <Badge tone="brand" size="sm" icon={false}>{item.levelCode}</Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 tabular-nums">
                      <Badge tone={item.passed ? 'success' : 'danger'} size="sm" icon={false}>
                        {item.passed ? tr('Đạt chuẩn') : tr('Lệch chuẩn')}
                      </Badge>
                      <span className="font-semibold text-rp-text">
                        {item.actualScore != null
                          ? trf('AI chấm: {0} (Kỳ vọng: {1}–{2})', {
                              0: item.actualScore,
                              1: item.expectedMinScore,
                              2: item.expectedMaxScore,
                            })
                          : tr('AI không trả điểm')}
                      </span>
                      <span className="text-rp-text-muted">{item.latencyMs}ms</span>
                    </div>
                  </div>

                  {item.errorMessage && (
                    <p className="m-0 text-rp-danger">{item.errorMessage}</p>
                  )}

                  {item.missingKeywords?.length > 0 && (
                    <p className="m-0 text-rp-warning">
                      {trf('Lỗi bắt buộc AI bỏ sót: {0}', { 0: item.missingKeywords.join(', ') })}
                    </p>
                  )}

                  {!item.grounded && (
                    <p className="m-0 text-rp-danger">
                      {trf('Phát hiện {0} lỗi AI trích dẫn không có trong bài làm gốc (đã bị Grounding Check chặn).', {
                        0: item.hallucinatedCorrectionsFiltered,
                      })}
                    </p>
                  )}

                  {item.crossCheckScoreDiff != null && (
                    <p className="m-0 text-rp-text-2">
                      {trf('Độ lệch kiểm chứng chéo 2 lượt: {0} điểm.', { 0: item.crossCheckScoreDiff })}
                    </p>
                  )}

                  {item.verificationWarnings?.length > 0 && (
                    <div className="flex items-start gap-1.5 text-rp-warning">
                      <ShieldAlert aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>{item.verificationWarnings.join(' ')}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="space-y-3">
          {cases.map((item, idx) => (
            <div
              key={item.id || idx}
              className="space-y-3 rounded-rp-card border border-rp-line bg-rp-bg-2/40 p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-bold text-rp-text">
                  {trf('Mẫu chuẩn #{0}', { 0: idx + 1 })}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  icon={Trash2}
                  onClick={() => removeCase(idx)}
                >
                  {tr('Xóa mẫu')}
                </Button>
              </div>

              <div className="grid gap-3 md:grid-cols-12">
                <div className="md:col-span-5">
                  <Field label={tr('Tên bài mẫu')} required>
                    <Input
                      value={item.name ?? ''}
                      onChange={(e) => updateCase(idx, { name: e.target.value })}
                      placeholder={tr('Ví dụ: N5 — Sai trợ từ cơ bản')}
                    />
                  </Field>
                </div>
                <div className="md:col-span-2">
                  <Field label={tr('Cấp độ')}>
                    <CustomSelect
                      value={item.levelCode || 'N5'}
                      onChange={(val) => updateCase(idx, { levelCode: val })}
                      options={LEVEL_OPTIONS}
                    />
                  </Field>
                </div>
                <div className="md:col-span-2">
                  <Field label={tr('Điểm tối thiểu')}>
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      value={item.expectedMinScore ?? 0}
                      onChange={(e) => updateCase(idx, { expectedMinScore: e.target.value })}
                    />
                  </Field>
                </div>
                <div className="md:col-span-3">
                  <Field label={tr('Điểm tối đa')}>
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      value={item.expectedMaxScore ?? 100}
                      onChange={(e) => updateCase(idx, { expectedMaxScore: e.target.value })}
                    />
                  </Field>
                </div>
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                <Field label={tr('Đề bài tham chiếu')}>
                  <Input
                    value={item.topic ?? ''}
                    onChange={(e) => updateCase(idx, { topic: e.target.value })}
                    placeholder={tr('Ví dụ: わたしの毎日 (Một ngày của tôi)')}
                  />
                </Field>
                <Field
                  label={tr('Từ khóa lỗi bắt buộc AI phải phát hiện (cách nhau bằng dấu phẩy)')}
                  hint={tr('Để trống nếu là bài mẫu đạt chuẩn không có lỗi bắt buộc.')}
                >
                  <Input
                    value={Array.isArray(item.expectedErrorKeywords) ? item.expectedErrorKeywords.join(', ') : ''}
                    onChange={(e) => updateCase(idx, {
                      expectedErrorKeywords: e.target.value
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean),
                    })}
                    placeholder={tr('Ví dụ: 学校を行きます, 友だちで')}
                  />
                </Field>
              </div>

              <Field label={tr('Nội dung bài làm tiếng Nhật mẫu')} required>
                <Textarea
                  rows={3}
                  maxLength={4000}
                  value={item.sampleText ?? ''}
                  onChange={(e) => updateCase(idx, { sampleText: e.target.value })}
                />
              </Field>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
