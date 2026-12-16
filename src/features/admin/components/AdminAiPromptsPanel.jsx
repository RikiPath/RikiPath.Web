import { useState } from 'react';
import { Award, FileText, Mic, Plus, RotateCcw, Sparkles, Trash2 } from 'lucide-react';
import {
  Badge,
  Banner,
  Button,
  Card,
  CustomSelect,
  Field,
  Input,
  Textarea,
  notify,
} from '@/components/ui';
import { getAdminAiConfigurationDefaults } from '@/features/admin/api/adminApi.js';
import { useLocale } from '@/locales/locale.js';

const PROMPT_ITEMS = [
  {
    key: 'essayGradingSystemPrompt',
    label: 'Chấm bài luyện viết (Essay Grading)',
    description: 'Quy tắc chấm bài luận tiếng Nhật theo bộ tiêu chí & thang band Writing ở trên và cấu trúc JSON đầu ra.',
  },
  {
    key: 'learningPathSystemPrompt',
    label: 'Đề xuất lộ trình học cá nhân hóa',
    description: 'Chỉ dẫn AI phân bổ số bài học theo 5 kỹ năng dựa trên kết quả Placement và tiêu chí Admin.',
  },
  {
    key: 'speakingTranscriptSystemPrompt',
    label: 'Chấm điểm & nhận xét luyện nói (Bản chép lời)',
    description: 'Chấm các tiêu chí nguồn Bản chép lời (nội dung, ngữ pháp, từ vựng) theo cấu hình Admin ở trên.',
  },
  {
    key: 'speakingAudioSystemPrompt',
    label: 'Chấm điểm & góp ý phát âm / ngữ điệu (Audio)',
    description: 'Chấm các tiêu chí nguồn Âm thanh (phát âm, độ trôi chảy, ngữ điệu) trực tiếp từ bản thu âm.',
  },
  {
    key: 'homeworkGradingSystemPrompt',
    label: 'Chấm nháp bài tập về nhà (Hỗ trợ Giáo viên)',
    description: 'Tạo gợi ý điểm và nhận xét nháp cho Giáo viên rà soát trước khi chốt điểm.',
  },
  {
    key: 'mockTestExplanationSystemPrompt',
    label: 'Giải thích đáp án đề thi thử JLPT',
    description: 'Giải thích chi tiết từng phương án đúng/sai dựa trên đáp án chuẩn đã chấm.',
  },
  {
    key: 'contentReviewSystemPrompt',
    label: 'Kiểm duyệt học liệu bằng AI',
    description: 'Rà soát chính tả, ngữ pháp và tính nhất quán của nội dung biên soạn.',
  },
  {
    key: 'ocrHandwritingSystemPrompt',
    label: 'Nhận dạng chữ viết tay (OCR)',
    description: 'Đọc trung thực văn bản tiếng Nhật từ ảnh chụp bài viết tay, không tự bịa chữ.',
  },
];

const RUBRIC_LEVELS = ['N5', 'N4', 'N3', 'N2'];

function ScoringBandsEditor({
  title,
  description,
  bands,
  error,
  onChange,
  tr,
  trf,
}) {
  const updateBand = (index, patch) => {
    onChange(bands.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  };

  const addBand = () => {
    if (bands.length >= 15) return;
    const lastMax = bands.length > 0 ? Number(bands[bands.length - 1]?.maxScore) || 0 : -1;
    const nextMin = Math.min(100, Math.max(0, Math.round((lastMax + 0.1) * 10) / 10));
    onChange([
      ...bands,
      {
        code: '',
        label: '',
        minScore: String(nextMin),
        maxScore: '100',
        descriptor: '',
      },
    ]);
  };

  const removeBand = (index) => {
    if (bands.length <= 1) return;
    onChange(bands.filter((_, i) => i !== index));
  };

  return (
    <div className="space-y-3 border-t border-rp-line pt-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h3 className="m-0 flex items-center gap-2 text-sm font-bold text-rp-text">
            <Award aria-hidden="true" className="h-4 w-4 text-rp-brand" />
            <span>{title}</span>
          </h3>
          <p className="m-0 text-xs text-rp-text-muted">{description}</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone="neutral" size="sm" icon={false}>
            {trf('{0} mức band', { 0: bands.length })}
          </Badge>
          <Button
            type="button"
            variant="outline"
            size="sm"
            icon={Plus}
            disabled={bands.length >= 15}
            onClick={addBand}
          >
            {tr('Thêm mức band')}
          </Button>
        </div>
      </div>

      {error && <Banner tone="danger">{error}</Banner>}

      <div className="space-y-2.5">
        {bands.map((band, idx) => (
          <div
            key={`band-${idx}`}
            className="space-y-2.5 rounded-rp-card border border-rp-line bg-rp-bg-2/40 p-3"
          >
            <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-12">
              <div className="sm:col-span-2">
                <Field label={tr('Mã band')} required>
                  <Input
                    value={band.code ?? ''}
                    maxLength={40}
                    onChange={(e) => updateBand(idx, { code: e.target.value })}
                    placeholder={tr('Ví dụ: LV6')}
                  />
                </Field>
              </div>
              <div className="sm:col-span-5">
                <Field label={tr('Tên hiển thị band')} required>
                  <Input
                    value={band.label ?? ''}
                    maxLength={100}
                    onChange={(e) => updateBand(idx, { label: e.target.value })}
                    placeholder={tr('Ví dụ: Hạng B (Cao cấp cơ bản)')}
                  />
                </Field>
              </div>
              <div className="sm:col-span-2">
                <Field label={tr('Điểm từ')} required>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    step="0.1"
                    value={band.minScore ?? ''}
                    onChange={(e) => updateBand(idx, { minScore: e.target.value })}
                  />
                </Field>
              </div>
              <div className="sm:col-span-2">
                <Field label={tr('Điểm đến')} required>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    step="0.1"
                    value={band.maxScore ?? ''}
                    onChange={(e) => updateBand(idx, { maxScore: e.target.value })}
                  />
                </Field>
              </div>
              <div className="flex justify-end sm:col-span-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  icon={Trash2}
                  aria-label={tr('Xóa mức band')}
                  disabled={bands.length <= 1}
                  onClick={() => removeBand(idx)}
                />
              </div>
            </div>
            <Field label={tr('Mô tả năng lực của band')}>
              <Input
                value={band.descriptor ?? ''}
                maxLength={500}
                onChange={(e) => updateBand(idx, { descriptor: e.target.value })}
                placeholder={tr('Mô tả ngắn gọn năng lực tương ứng với khoảng điểm này để bơm vào prompt AI và hiển thị cho học viên')}
              />
            </Field>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function AdminAiPromptsPanel({
  prompts,
  validationErrors = {},
  onChangePrompts,
}) {
  const { tr, trf } = useLocale();
  const [restoring, setRestoring] = useState(false);

  const safePrompts = prompts || {};
  const criteria = Array.isArray(safePrompts.essayScoringCriteria) ? safePrompts.essayScoringCriteria : [];
  const writingBands = Array.isArray(safePrompts.writingScoringBands) ? safePrompts.writingScoringBands : [];
  const speakingCriteria = Array.isArray(safePrompts.speakingScoringCriteria) ? safePrompts.speakingScoringCriteria : [];
  const speakingBands = Array.isArray(safePrompts.speakingScoringBands) ? safePrompts.speakingScoringBands : [];
  const rubrics = safePrompts.homeworkLevelRubrics || {};

  const weightSum = criteria.reduce((sum, item) => sum + (Number(item?.weightPercent) || 0), 0);
  const speakingWeightSum = speakingCriteria.reduce((sum, item) => sum + (Number(item?.weightPercent) || 0), 0);

  const speakingSourceOptions = [
    { value: 'Transcript', label: tr('Bản chép lời (Transcript)') },
    { value: 'Audio', label: tr('Âm thanh (Audio)') },
  ];

  const updateField = (key, value) => {
    onChangePrompts({ ...safePrompts, [key]: value });
  };

  const updateRubric = (level, value) => {
    onChangePrompts({
      ...safePrompts,
      homeworkLevelRubrics: { ...rubrics, [level]: value },
    });
  };

  const updateCriterion = (index, patch) => {
    const next = criteria.map((item, i) => (i === index ? { ...item, ...patch } : item));
    onChangePrompts({ ...safePrompts, essayScoringCriteria: next });
  };

  const addCriterion = () => {
    if (criteria.length >= 10) return;
    onChangePrompts({
      ...safePrompts,
      essayScoringCriteria: [
        ...criteria,
        { name: '', description: '', maxScore: '10', weightPercent: String(Math.max(1, 100 - weightSum)) },
      ],
    });
  };

  const removeCriterion = (index) => {
    if (criteria.length <= 1) return;
    onChangePrompts({
      ...safePrompts,
      essayScoringCriteria: criteria.filter((_, i) => i !== index),
    });
  };

  const updateSpeakingCriterion = (index, patch) => {
    const next = speakingCriteria.map((item, i) => (i === index ? { ...item, ...patch } : item));
    onChangePrompts({ ...safePrompts, speakingScoringCriteria: next });
  };

  const addSpeakingCriterion = () => {
    if (speakingCriteria.length >= 10) return;
    onChangePrompts({
      ...safePrompts,
      speakingScoringCriteria: [
        ...speakingCriteria,
        {
          name: '',
          description: '',
          maxScore: '10',
          weightPercent: String(Math.max(1, 100 - speakingWeightSum)),
          evaluationSource: 'Transcript',
        },
      ],
    });
  };

  const removeSpeakingCriterion = (index) => {
    if (speakingCriteria.length <= 1) return;
    onChangePrompts({
      ...safePrompts,
      speakingScoringCriteria: speakingCriteria.filter((_, i) => i !== index),
    });
  };

  const handleRestoreDefaults = async () => {
    setRestoring(true);
    try {
      const defaults = await getAdminAiConfigurationDefaults();
      if (defaults?.prompts) {
        const p = defaults.prompts;
        onChangePrompts({
          ...p,
          essayScoringCriteria: (p.essayScoringCriteria || []).map((c) => ({
            name: c.name ?? '',
            description: c.description ?? '',
            maxScore: String(c.maxScore ?? 10),
            weightPercent: String(c.weightPercent ?? 25),
          })),
          writingScoringBands: (p.writingScoringBands || []).map((b) => ({
            code: b.code ?? '',
            label: b.label ?? '',
            minScore: String(b.minScore ?? 0),
            maxScore: String(b.maxScore ?? 100),
            descriptor: b.descriptor ?? '',
          })),
          speakingScoringCriteria: (p.speakingScoringCriteria || []).map((c) => ({
            name: c.name ?? '',
            description: c.description ?? '',
            maxScore: String(c.maxScore ?? 10),
            weightPercent: String(c.weightPercent ?? 20),
            evaluationSource: c.evaluationSource ?? 'Transcript',
          })),
          speakingScoringBands: (p.speakingScoringBands || []).map((b) => ({
            code: b.code ?? '',
            label: b.label ?? '',
            minScore: String(b.minScore ?? 0),
            maxScore: String(b.maxScore ?? 100),
            descriptor: b.descriptor ?? '',
          })),
        });
        notify.success(tr('Đã khôi phục Prompt, tiêu chí và thang band Writing (J.Test) / Speaking (JSST) về mặc định chuẩn. Nhấn "Lưu cấu hình AI" để áp dụng.'));
      }
    } catch (error) {
      notify.apiError(error, tr('Chưa tải được Prompt mặc định'));
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="space-y-4">
      <Banner tone="info" title={tr('Không còn Prompt, tiêu chí hay thang Band AI nào bị hardcode')}>
        {tr('Toàn bộ System Prompt, tiêu chí chấm điểm và thang Band cho cả Luyện viết (mặc định tham khảo J.Test) và Luyện nói (mặc định tham khảo JSST) đều do Admin quản lý trực tiếp tại đây và áp dụng tức thì sau khi lưu.')}
      </Banner>

      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="m-0 flex items-center gap-2 text-base font-bold text-rp-text">
              <Sparkles aria-hidden="true" className="h-4 w-4 text-rp-brand" />
              <span>{tr('Tiêu chí & thang Band chấm bài luyện viết (Writing)')}</span>
            </h2>
            <p className="m-0 text-xs text-rp-text-muted">
              {tr('Mặc định khởi tạo theo khung tiêu chí và phân hạng J.Test (G → 特A). Backend tự bơm danh sách tiêu chí này vào prompt AI, tính điểm tổng (0–100) theo trọng số và tự quy đổi mức Band.')}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge tone={weightSum === 100 ? 'success' : 'danger'} size="sm">
              {trf('Tổng trọng số: {0}%', { 0: weightSum })}
            </Badge>
            <Button
              type="button"
              variant="outline"
              size="sm"
              icon={Plus}
              disabled={criteria.length >= 10}
              onClick={addCriterion}
            >
              {tr('Thêm tiêu chí')}
            </Button>
          </div>
        </div>

        <Field
          label={tr('Khung tiêu chí tham chiếu (Writing)')}
          hint={tr('Nhãn hiển thị nguồn tham chiếu tiêu chí chấm bài viết (không tạo thêm chứng chỉ đào tạo).')}
          error={validationErrors['prompts.writingReferenceStandard']}
        >
          <Input
            value={safePrompts.writingReferenceStandard ?? ''}
            maxLength={150}
            onChange={(e) => updateField('writingReferenceStandard', e.target.value)}
            placeholder={tr('Ví dụ: J.Test (実用日本語検定 — 記述・作文)')}
          />
        </Field>

        {validationErrors['prompts.essayScoringCriteria'] && (
          <Banner tone="danger">{validationErrors['prompts.essayScoringCriteria']}</Banner>
        )}

        <div className="space-y-2.5">
          {criteria.map((item, idx) => (
            <div
              key={`criterion-${idx}`}
              className="space-y-2.5 rounded-rp-card border border-rp-line bg-rp-bg-2/50 p-3"
            >
              <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-12">
                <div className="sm:col-span-6">
                  <Field label={trf('Tên tiêu chí {0}', { 0: idx + 1 })} required>
                    <Input
                      value={item.name ?? ''}
                      maxLength={100}
                      onChange={(e) => updateCriterion(idx, { name: e.target.value })}
                      placeholder={tr('Ví dụ: Ngữ pháp & cấu trúc câu')}
                    />
                  </Field>
                </div>
                <div className="sm:col-span-2">
                  <Field label={tr('Điểm tối đa')} required>
                    <Input
                      type="number"
                      min={1}
                      max={100}
                      value={item.maxScore ?? 10}
                      onChange={(e) => updateCriterion(idx, { maxScore: e.target.value })}
                    />
                  </Field>
                </div>
                <div className="sm:col-span-3">
                  <Field label={tr('Trọng số (%)')} required>
                    <Input
                      type="number"
                      min={1}
                      max={100}
                      value={item.weightPercent ?? 25}
                      onChange={(e) => updateCriterion(idx, { weightPercent: e.target.value })}
                    />
                  </Field>
                </div>
                <div className="flex justify-end sm:col-span-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    icon={Trash2}
                    aria-label={tr('Xóa tiêu chí')}
                    disabled={criteria.length <= 1}
                    onClick={() => removeCriterion(idx)}
                  />
                </div>
              </div>
              <Field label={tr('Mô tả hướng dẫn AI chấm tiêu chí này')}>
                <Input
                  value={item.description ?? ''}
                  maxLength={500}
                  onChange={(e) => updateCriterion(idx, { description: e.target.value })}
                  placeholder={tr('Mô tả cụ thể yêu cầu đánh giá cho AI (trợ từ, cấu trúc câu, văn phong, hoàn thành đề...)')}
                />
              </Field>
            </div>
          ))}
        </div>

        <ScoringBandsEditor
          title={tr('Thang Band xếp loại bài luyện viết (0–100 điểm)')}
          description={tr('Mỗi khoảng điểm không chồng lấn; Backend tự tra thang này sau khi tính điểm tổng để gán Band chính xác.')}
          bands={writingBands}
          error={validationErrors['prompts.writingScoringBands']}
          onChange={(next) => updateField('writingScoringBands', next)}
          tr={tr}
          trf={trf}
        />
      </Card>

      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="m-0 flex items-center gap-2 text-base font-bold text-rp-text">
              <Mic aria-hidden="true" className="h-4 w-4 text-rp-brand" />
              <span>{tr('Tiêu chí & thang Band chấm bài luyện nói (Speaking)')}</span>
            </h2>
            <p className="m-0 text-xs text-rp-text-muted">
              {tr('Mặc định khởi tạo theo khung tiêu chí và 10 cấp độ JSST (Level 1 → Level 10). Phân rõ tiêu chí chấm từ Bản chép lời (Transcript) và tiêu chí chấm trực tiếp từ Âm thanh (Audio).')}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge tone={speakingWeightSum === 100 ? 'success' : 'danger'} size="sm">
              {trf('Tổng trọng số: {0}%', { 0: speakingWeightSum })}
            </Badge>
            <Button
              type="button"
              variant="outline"
              size="sm"
              icon={Plus}
              disabled={speakingCriteria.length >= 10}
              onClick={addSpeakingCriterion}
            >
              {tr('Thêm tiêu chí')}
            </Button>
          </div>
        </div>

        <Field
          label={tr('Khung tiêu chí tham chiếu (Speaking)')}
          hint={tr('Nhãn hiển thị nguồn tham chiếu tiêu chí chấm bài nói (không tạo thêm chứng chỉ đào tạo).')}
          error={validationErrors['prompts.speakingReferenceStandard']}
        >
          <Input
            value={safePrompts.speakingReferenceStandard ?? ''}
            maxLength={150}
            onChange={(e) => updateField('speakingReferenceStandard', e.target.value)}
            placeholder={tr('Ví dụ: JSST (Japanese Standard Speaking Test)')}
          />
        </Field>

        {validationErrors['prompts.speakingScoringCriteria'] && (
          <Banner tone="danger">{validationErrors['prompts.speakingScoringCriteria']}</Banner>
        )}

        <div className="space-y-2.5">
          {speakingCriteria.map((item, idx) => (
            <div
              key={`speaking-criterion-${idx}`}
              className="space-y-2.5 rounded-rp-card border border-rp-line bg-rp-bg-2/50 p-3"
            >
              <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-12">
                <div className="sm:col-span-4">
                  <Field label={trf('Tên tiêu chí {0}', { 0: idx + 1 })} required>
                    <Input
                      value={item.name ?? ''}
                      maxLength={100}
                      onChange={(e) => updateSpeakingCriterion(idx, { name: e.target.value })}
                      placeholder={tr('Ví dụ: Phát âm & trường âm / âm ngắt')}
                    />
                  </Field>
                </div>
                <div className="sm:col-span-3">
                  <Field label={tr('Nguồn đánh giá')} required>
                    {({ id, describedBy }) => (
                      <CustomSelect
                        id={id}
                        aria-describedby={describedBy}
                        value={item.evaluationSource || 'Transcript'}
                        options={speakingSourceOptions}
                        onChange={(value) => updateSpeakingCriterion(idx, { evaluationSource: value })}
                      />
                    )}
                  </Field>
                </div>
                <div className="sm:col-span-2">
                  <Field label={tr('Điểm tối đa')} required>
                    <Input
                      type="number"
                      min={1}
                      max={100}
                      value={item.maxScore ?? 10}
                      onChange={(e) => updateSpeakingCriterion(idx, { maxScore: e.target.value })}
                    />
                  </Field>
                </div>
                <div className="sm:col-span-2">
                  <Field label={tr('Trọng số (%)')} required>
                    <Input
                      type="number"
                      min={1}
                      max={100}
                      value={item.weightPercent ?? 20}
                      onChange={(e) => updateSpeakingCriterion(idx, { weightPercent: e.target.value })}
                    />
                  </Field>
                </div>
                <div className="flex justify-end sm:col-span-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    icon={Trash2}
                    aria-label={tr('Xóa tiêu chí')}
                    disabled={speakingCriteria.length <= 1}
                    onClick={() => removeSpeakingCriterion(idx)}
                  />
                </div>
              </div>
              <Field label={tr('Mô tả hướng dẫn AI chấm tiêu chí này')}>
                <Input
                  value={item.description ?? ''}
                  maxLength={500}
                  onChange={(e) => updateSpeakingCriterion(idx, { description: e.target.value })}
                  placeholder={tr('Mô tả cụ thể yêu cầu đánh giá cho AI (nội dung, phản xạ, trường âm/âm ngắt, ngữ điệu...)')}
                />
              </Field>
            </div>
          ))}
        </div>

        <ScoringBandsEditor
          title={tr('Thang Band xếp loại bài luyện nói (0–100 điểm)')}
          description={tr('Mặc định 10 mức Level 1 → Level 10 theo JSST; Admin có thể tùy chỉnh mã, tên, khoảng điểm và mô tả bất kỳ lúc nào.')}
          bands={speakingBands}
          error={validationErrors['prompts.speakingScoringBands']}
          onChange={(next) => updateField('speakingScoringBands', next)}
          tr={tr}
          trf={trf}
        />
      </Card>

      <Card className="space-y-4 p-5">
        <div className="space-y-1">
          <h2 className="m-0 text-base font-bold text-rp-text">
            {tr('Rubric chấm nháp bài tập theo cấp độ JLPT')}
          </h2>
          <p className="m-0 text-xs text-rp-text-muted">
            {tr('Được truyền trực tiếp vào AI khi hỗ trợ Giáo viên tạo nhận xét nháp cho bài tập về nhà.')}
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {RUBRIC_LEVELS.map((level) => (
            <Field
              key={level}
              label={trf('Rubric cấp độ {0}', { 0: level })}
              required
              error={validationErrors[`prompts.homeworkLevelRubrics.${level}`]}
            >
              <Textarea
                rows={3}
                maxLength={2000}
                value={rubrics[level] ?? ''}
                onChange={(e) => updateRubric(level, e.target.value)}
              />
            </Field>
          ))}
        </div>
      </Card>

      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="m-0 flex items-center gap-2 text-base font-bold text-rp-text">
              <FileText aria-hidden="true" className="h-4 w-4 text-rp-brand" />
              <span>{tr('System Prompt các tác vụ AI')}</span>
            </h2>
            <p className="m-0 text-xs text-rp-text-muted">
              {tr('Chỉnh sửa hướng dẫn hệ thống cho từng mô-đun AI. Mỗi thay đổi đều được ghi nhật ký kiểm toán (Audit Log).')}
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

        <div className="space-y-4">
          {PROMPT_ITEMS.map((item) => (
            <Field
              key={item.key}
              label={tr(item.label)}
              hint={tr(item.description)}
              required
              error={validationErrors[`prompts.${item.key}`]}
            >
              <Textarea
                rows={5}
                maxLength={12000}
                value={safePrompts[item.key] ?? ''}
                onChange={(e) => updateField(item.key, e.target.value)}
              />
            </Field>
          ))}
        </div>
      </Card>
    </div>
  );
}
