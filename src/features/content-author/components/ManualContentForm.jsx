import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useAuth } from '@/app/auth/authContext.js';
import { useAuthorSessionDraft } from '@/features/content-author/hooks/useAuthorSessionDraft.js';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  Pencil,
  Plus,
  Send,
  Upload,
} from 'lucide-react';
import { api } from '@/api/client.js';
import { uploadListeningAudio } from '@/features/content-author/api/contentImportApi.js';
import { describeApiError } from '@/api/apiErrors.js';
import {
  Badge,
  Banner,
  Button,
  Card,
  Checkbox,
  ContextualErrorState,
  CustomSelect,
  Field,
  IconActionButton,
  Input,
  Radio,
  Textarea,
  notify,
} from '@/components/ui';
import { AdminStatusBadge } from '@/features/admin/components/AdminPrimitives.jsx';
import {
  ORDERING_TYPE,
  newMockSection,
  newQuestion,
  withRowId,
} from '@/features/content-author/utils/contentModel.js';
import {
  formatDisplayTitle,
  formatSkillLabel,
  getAuthorStatusMeta,
  isAuthorApprovedStatus,
  isAuthorNeedsRevisionStatus,
} from '@/features/content-author/utils/authorStatus.js';
import { definitions } from '@/features/content-author/utils/contentDefinitions.js';
import { useLocale } from '@/locales/locale.js';

const endpoint = '/content-author/manual';

const orderingType = ORDERING_TYPE;
const emptyOrderingParts = [{ uiId: 'first', text: '' }, { uiId: 'second', text: '' }];
const questionTypes = {
  SingleChoice: 'Một đáp án',
  MultipleChoice: 'Nhiều đáp án',
  Listening: 'Nghe hiểu',
  Reading: 'Đọc hiểu',
  [orderingType]: 'Sắp xếp câu',
  FillBlank: 'Điền chỗ trống',
  Matching: 'Ghép cặp',
  ShortAnswer: 'Trả lời ngắn',
};
const optionTypes = new Set(['SingleChoice', 'MultipleChoice', 'Listening', 'Reading']);

function updateField(data, key, value) {
  return { ...data, [key]: typeof value === 'function' ? value(data[key] ?? []) : value };
}

function isValidHttpUrl(value) {
  if (!value || !String(value).trim()) return true;
  try {
    const parsed = new URL(String(value).trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function DynamicField({ definition, data, change, error }) {
  const { tr } = useLocale();
  const { key, label, kind, required, maxLength } = definition;
  const val = data[key] ?? '';
  const handleChange = (e) => {
    const raw = e.target.value;
    change(key, kind === 'number' ? (raw === '' ? undefined : Number(raw)) : raw);
  };

  return (
    <Field label={tr(label)} required={required} error={error}>
      {kind === 'textarea' ? (
        <Textarea
          rows={3}
          maxLength={maxLength}
          invalid={Boolean(error)}
          value={val}
          onChange={handleChange}
        />
      ) : (
        <Input
          type={kind === 'number' ? 'number' : kind === 'url' ? 'url' : 'text'}
          min={kind === 'number' ? (required ? 1 : 0) : undefined}
          maxLength={maxLength}
          invalid={Boolean(error)}
          value={val}
          onChange={handleChange}
        />
      )}
    </Field>
  );
}

function AudioUploadField({ data, change, error }) {
  const { tr } = useLocale();
  const upload = useMutation({
    mutationFn: (file) => {
      if (file.size > 25 * 1024 * 1024) {
        return Promise.reject(new Error('Tệp âm thanh tối đa 25 MB.'));
      }
      notify.loading('Đang tải tệp âm thanh MP3…', '', { key: 'manual-audio-upload', maxWaitMs: 30000 });
      return uploadListeningAudio(file);
    },
    onSuccess: (result) => {
      change('audioUrl', result.url);
      notify.success('Đã tải tệp âm thanh lên thành công.', '', { key: 'manual-audio-upload', replace: true });
    },
    onError: (err) => notify.apiError(err, 'Tải tệp âm thanh thất bại', { key: 'manual-audio-upload', replace: true }),
  });

  return (
    <div className="space-y-2 rounded-xl border border-rp-line bg-rp-bg-2/50 p-3.5">
      <Field label={tr('Đường dẫn tệp âm thanh (MP3)')} error={error}>
        <Input
          type="url"
          value={data.audioUrl ?? ''}
          invalid={Boolean(error)}
          onChange={(e) => change('audioUrl', e.target.value)}
          placeholder="https://..."
        />
      </Field>
      {data.audioUrl && isValidHttpUrl(data.audioUrl) && (
        <audio controls preload="none" className="h-9 w-full max-w-md" src={data.audioUrl} />
      )}
      <div className="flex flex-wrap items-center gap-3">
        <label className="rp-focus inline-flex cursor-pointer items-center gap-2 rounded-lg border border-rp-line bg-rp-surface px-3 py-1.5 text-xs font-semibold text-rp-brand-strong transition-colors hover:border-rp-brand-border">
          <Upload className="h-3.5 w-3.5" />
          <span>{upload.isPending ? tr('Đang tải MP3…') : tr('Tải tệp MP3 từ máy')}</span>
          <input
            type="file"
            accept=".mp3,audio/mpeg"
            className="sr-only"
            disabled={upload.isPending}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) upload.mutate(file);
              event.target.value = '';
            }}
          />
        </label>
        <span className="text-xs text-rp-text-muted">{tr('Định dạng .mp3, tối đa 25 MB.')}</span>
      </div>
    </div>
  );
}

function RepeaterRows({ rows, onChange, name, create, render, movable = false }) {
  const { tr, trf } = useLocale();
  function move(index, offset) {
    onChange((items) => {
      const next = [...items];
      const target = index + offset;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  return (
    <div className="space-y-3">
      {rows.map((row, index) => (
        <div key={row.uiId} className="space-y-3 rounded-xl border border-rp-line bg-rp-surface p-3.5 shadow-rp-xs">
          <div className="flex items-center justify-between gap-2 border-b border-rp-line/60 pb-2">
            <strong className="text-sm text-rp-text">
              {tr(name)} {index + 1}
            </strong>
            <div className="flex flex-wrap items-center gap-1">
              {movable && (
                <>
                  <IconActionButton
                    kind="move-up"
                    icon={ArrowUp}
                    tooltip={trf('Chuyển {0} {1} lên', { 0: tr(name).toLowerCase(), 1: index + 1 })}
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  />
                  <IconActionButton
                    kind="move-down"
                    icon={ArrowDown}
                    tooltip={trf('Chuyển {0} {1} xuống', { 0: tr(name).toLowerCase(), 1: index + 1 })}
                    disabled={index === rows.length - 1}
                    onClick={() => move(index, 1)}
                  />
                </>
              )}
              <IconActionButton
                kind="delete"
                tone="danger"
                tooltip="Xóa"
                onClick={() => onChange((items) => items.filter((item) => item.uiId !== row.uiId))}
              />
            </div>
          </div>
          {render(row, (key, value) =>
            onChange((items) =>
              items.map((item) => (item.uiId === row.uiId ? updateField(item, key, value) : item)),
            ),
          )}
        </div>
      ))}
      <Button
        size="sm"
        variant="outline"
        icon={Plus}
        onClick={() => {
          const item = withRowId(create());
          onChange((items) => [...items, item]);
        }}
      >
        {trf('Thêm {0}', { 0: tr(name).toLowerCase() })}
      </Button>
    </div>
  );
}

function OrderingFields({ parts, change }) {
  const { tr } = useLocale();
  return (
    <fieldset className="space-y-2 rounded-xl border border-rp-line bg-rp-bg-2/40 p-3">
      <legend className="px-1 text-xs font-semibold text-rp-text">{tr('Các cụm từ theo thứ tự đúng')}</legend>
      <p className="text-xs text-rp-text-muted">
        {tr('Nhập ít nhất 2 cụm từ theo đúng trật tự câu hoàn chỉnh. Hệ thống sẽ tự động xáo trộn khi hiển thị cho học viên.')}
      </p>
      <RepeaterRows
        rows={parts}
        onChange={(update) => change('orderingParts', (current) => update(current))}
        name="Cụm từ"
        create={() => ({ text: '' })}
        movable
        render={(part, update) => (
          <DynamicField
            definition={{ key: 'text', label: 'Nội dung cụm từ', kind: 'text', required: true }}
            data={part}
            change={update}
          />
        )}
      />
    </fieldset>
  );
}

function QuestionsEditor({ rows, onChange, mock, passages = [] }) {
  const { tr } = useLocale();
  return (
    <RepeaterRows
      rows={rows}
      onChange={onChange}
      name="Câu hỏi"
      create={() => ({ ...newQuestion(), ...(!mock ? { points: 1 } : {}) })}
      movable
      render={(question, change) => (
        <div className="space-y-3">
          {mock && (
            <Field label={tr('Dạng câu hỏi')} required>
              <CustomSelect
                value={question.questionType || 'SingleChoice'}
                onChange={(value) => {
                  change('questionType', value);
                  if (value === orderingType && !question.orderingParts) {
                    change('orderingParts', emptyOrderingParts);
                  }
                }}
                options={Object.entries(questionTypes).map(([value, label]) => ({
                  value,
                  label: tr(label),
                }))}
              />
            </Field>
          )}

          {passages.length > 0 && <Field label={tr('Đoạn đọc/nghe liên kết')}>
            <CustomSelect clearable value={question.passageCode || ''}
              onChange={(value) => change('passageCode', value || null)}
              options={passages.filter((passage) => passage.passageCode).map((passage) => ({
                value: passage.passageCode,
                label: `${passage.passageCode} · ${passage.title || tr('Chưa có tiêu đề')}`,
              }))} />
          </Field>}

          <DynamicField
            definition={{ key: 'questionText', label: 'Nội dung câu hỏi', kind: 'textarea', required: !mock || !question.imageUrl }}
            data={question}
            change={change}
          />
          {!mock && <DynamicField definition={{ key: 'points', label: 'Điểm câu hỏi', kind: 'number', required: true }}
            data={question} change={change} />}

          {mock && question.questionType === orderingType ? (
            <OrderingFields parts={question.orderingParts ?? []} change={change} />
          ) : mock && !optionTypes.has(question.questionType || 'SingleChoice') ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {['interactionData', 'answerKey'].map((key, index) => (
                <DynamicField
                  key={key}
                  definition={{
                    key,
                    label: index ? 'Đáp án dạng cấu trúc' : 'Dữ liệu bài tập tương tác',
                    kind: 'textarea',
                    required: true,
                  }}
                  data={{
                    [key]:
                      typeof question[key] === 'string'
                        ? question[key]
                        : JSON.stringify(question[key] ?? {}, null, 2),
                  }}
                  change={change}
                />
              ))}
            </div>
          ) : (
            <div className="space-y-2 rounded-xl border border-rp-line/70 bg-rp-bg-2/40 p-3">
              <p className="text-xs font-semibold text-rp-text-muted">{tr('Các lựa chọn đáp án')}</p>
              <RepeaterRows
                rows={question.options ?? []}
                onChange={(value) => change('options', value)}
                name="Lựa chọn"
                create={() => ({ isCorrect: false })}
                render={(option, update) => (
                  <div className="space-y-2.5">
                    <DynamicField
                      definition={{
                        key: 'optionText',
                        label: 'Nội dung lựa chọn',
                        kind: 'text',
                        required: !mock || !option.imageUrl,
                      }}
                      data={option}
                      change={update}
                    />
                    {mock && option.imageUrl && isValidHttpUrl(option.imageUrl) && (
                      <img
                        loading="lazy"
                        alt={tr('Hình đáp án')}
                        className="max-h-24 max-w-full rounded-lg border border-rp-line object-contain"
                        src={option.imageUrl}
                      />
                    )}
                    {mock && (
                      <DynamicField
                        definition={{ key: 'imageUrl', label: 'Đường dẫn ảnh đáp án (nếu có)', kind: 'url' }}
                        data={option}
                        change={update}
                      />
                    )}
                    <div>
                      {question.questionType === 'MultipleChoice' ? (
                        <Checkbox
                          checked={Boolean(option.isCorrect)}
                          onChange={(e) => update('isCorrect', e.target.checked)}
                          label={tr('Đáp án đúng')}
                        />
                      ) : (
                        <Radio
                          name={`correct-${question.uiId}`}
                          checked={Boolean(option.isCorrect)}
                          onChange={() =>
                            change('options', (options) =>
                              options.map((item) => ({ ...item, isCorrect: item.uiId === option.uiId })),
                            )
                          }
                          label={tr('Đáp án đúng')}
                        />
                      )}
                    </div>
                  </div>
                )}
              />
            </div>
          )}

          {mock && (
            <div className="grid gap-3">
              <AudioUploadField data={question} change={change} />
              <DynamicField
                definition={{ key: 'imageUrl', label: 'Đường dẫn hình minh họa (nếu có)', kind: 'url' }}
                data={question}
                change={change}
              />
              {question.imageUrl && isValidHttpUrl(question.imageUrl) && (
                <img
                  loading="lazy"
                  alt={tr('Hình câu hỏi')}
                  className="max-h-40 max-w-full rounded-lg border border-rp-line object-contain"
                  src={question.imageUrl}
                />
              )}
            </div>
          )}

          <DynamicField
            definition={{ key: 'explanation', label: 'Giải thích đáp án', kind: 'textarea' }}
            data={question}
            change={change}
          />
        </div>
      )}
    />
  );
}

function orderingTokens(answerKey, existingTokens) {
  const sortedAnswer = [...answerKey].sort();
  if (
    Array.isArray(existingTokens)
    && existingTokens.length === answerKey.length
    && existingTokens.every((token) => typeof token === 'string')
    && [...existingTokens].sort().every((token, index) => token === sortedAnswer[index])
    && existingTokens.some((token, index) => token !== answerKey[index])
  ) {
    return existingTokens;
  }

  const tokens = [...answerKey];
  for (let index = tokens.length - 1; index > 0; index -= 1) {
    const other = Math.floor(Math.random() * (index + 1));
    [tokens[index], tokens[other]] = [tokens[other], tokens[index]];
  }
  if (tokens.every((token, index) => token === answerKey[index])) {
    const other = tokens.findIndex((token) => token !== tokens[0]);
    if (other > 0) [tokens[0], tokens[other]] = [tokens[other], tokens[0]];
  }
  return tokens;
}

function serializeForm(type, data) {
  if (type !== 'MockTest') return data;
  return {
    ...data,
    sections: (data.sections ?? []).map((section) => ({
      ...section,
      questions: (section.questions ?? []).map(({ orderingParts, ...question }) => {
        if (question.questionType === orderingType) {
          const answerKey = (orderingParts || []).map((part) => part.text.trim());
          const existing = question.interactionData?.tokens ? question.interactionData : null;
          return {
            ...question,
            options: [],
            answerKey,
            interactionData: { ...existing, tokens: orderingTokens(answerKey, existing?.tokens) },
          };
        }
        if (optionTypes.has(question.questionType || 'SingleChoice')) {
          return { ...question, interactionData: null, answerKey: null };
        }
        return {
          ...question,
          options: [],
          interactionData: typeof question.interactionData === 'string' ? JSON.parse(question.interactionData) : question.interactionData,
          answerKey: typeof question.answerKey === 'string' ? JSON.parse(question.answerKey) : question.answerKey,
        };
      }),
    })),
  };
}

function LessonTopicField({ data, change, topics }) {
  const { tr } = useLocale();
  const [choice, setChoice] = useState(() => (data.topicId ? String(data.topicId) : data.topicTitle ? 'new' : ''));
  const missingTopic = data.topicId && !topics.some((topic) => topic.id === data.topicId);

  const options = [
    { value: 'new', label: tr('+ Tạo chủ đề mới') },
    ...(missingTopic ? [{ value: String(data.topicId), label: `${data.topicTitle ?? tr('Chủ đề đã chọn')} ${tr('(không còn khả dụng)')}` }] : []),
    ...topics.map((topic) => ({ value: String(topic.id), label: tr(topic.title) })),
  ];

  return (
    <div className="space-y-2.5">
      <Field label={tr('Chủ đề bài học')}>
        <CustomSelect
          clearable
          value={String(choice)}
          onChange={(value) => {
            setChoice(value);
            change('topicId', value && value !== 'new' ? Number(value) : null);
            change('topicTitle', value === '' ? '' : null);
          }}
          options={options}
        />
      </Field>
      {choice === 'new' && (
        <Field label={tr('Tên chủ đề mới')} required>
          <Input
            maxLength={300}
            value={data.topicTitle ?? ''}
            onChange={(e) => change('topicTitle', e.target.value)}
            placeholder={tr('Ví dụ: Giao tiếp trong nhà hàng')}
          />
        </Field>
      )}
    </div>
  );
}

export function ContentPreviewPanel({ type, data, lookups = {}, embedded = false }) {
  const { tr } = useLocale();
  const level = lookups.levels?.find((l) => Number(l.id) === Number(data.certificateLevelId));
  const skill = lookups.skills?.find((s) => Number(s.id) === Number(data.languageSkillId));

  const body = (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rp-line pb-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="brand" size="sm" icon={false}>{tr(definitions[type]?.label || type)}</Badge>
            {level && <Badge tone="neutral" size="sm" icon={false}>{level.certificate} · {level.code}</Badge>}
            {skill && <Badge tone="info" size="sm" icon={false}>{formatSkillLabel(skill.name, tr)}</Badge>}
          </div>
          <h3 className="rp-jp text-lg font-bold text-rp-text">
            {formatDisplayTitle(data.title || data.word || data.character || data.structure, tr)}
          </h3>
        </div>
      </div>

      {data.reading && (
        <p className="rp-jp text-sm font-medium text-rp-brand-strong">{data.reading}</p>
      )}
      {data.sinoVietnamese && (
        <p className="text-xs font-medium text-rp-text-2">{tr('Âm Hán Việt')}: {data.sinoVietnamese}</p>
      )}
      {(data.onYomi || data.kunYomi) && (
        <div className="flex flex-wrap gap-3 text-xs text-rp-text-2">
          {data.onYomi && <span className="rp-jp"><strong>{tr('Âm On')}:</strong> {data.onYomi}</span>}
          {data.kunYomi && <span className="rp-jp"><strong>{tr('Âm Kun')}:</strong> {data.kunYomi}</span>}
        </div>
      )}
      {data.structure && (
        <p className="rp-jp rounded-xl bg-rp-bg-2 px-3 py-2 text-sm font-semibold text-rp-text">{data.structure}</p>
      )}
      {(data.meaning || data.description || data.usageNotes) && (
        <p className="whitespace-pre-line text-sm leading-6 text-rp-text-2">{data.meaning || data.description || data.usageNotes}</p>
      )}
      {data.exampleSentence && (
        <div className="rounded-xl border border-rp-line bg-rp-bg-2/50 p-3 text-sm">
          <p className="rp-jp font-medium text-rp-text">{data.exampleSentence}</p>
          {data.exampleSentenceMeaning && <p className="mt-1 text-xs text-rp-text-muted">{data.exampleSentenceMeaning}</p>}
        </div>
      )}
      {data.strokeOrderImageUrl && isValidHttpUrl(data.strokeOrderImageUrl) && (
        <img
          src={data.strokeOrderImageUrl}
          alt={data.character || 'Kanji'}
          className="max-h-36 rounded-xl border border-rp-line bg-rp-surface p-2 object-contain"
        />
      )}
      {data.imageUrl && isValidHttpUrl(data.imageUrl) && <img
        src={data.imageUrl} alt={data.title || data.word || data.character || tr('Hình minh họa')}
        className="max-h-48 max-w-full rounded-xl border border-rp-line object-contain" />}
      {data.audioUrl && isValidHttpUrl(data.audioUrl) && (
        <audio controls preload="none" className="w-full" src={data.audioUrl} />
      )}
      {type === 'Lesson' && [
        ['Từ vựng', data.vocabularies, 'word'],
        ['Hán tự', data.kanjis, 'character'],
        ['Ngữ pháp', data.grammars, 'title'],
      ].some(([, rows]) => rows?.length > 0) && (
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            ['Từ vựng', data.vocabularies, 'word'],
            ['Hán tự', data.kanjis, 'character'],
            ['Ngữ pháp', data.grammars, 'title'],
          ].filter(([, rows]) => rows?.length > 0).map(([label, rows, field]) => (
            <div key={label} className="rounded-xl border border-rp-line p-3">
              <h4 className="mb-2 text-sm font-semibold text-rp-text">{tr(label)}</h4>
              <ul className="space-y-1 text-xs text-rp-text-2">
                {rows.map((row) => <li key={row.vocabularyId || row.kanjiId || row.grammarPatternId}>{row[field]}</li>)}
              </ul>
            </div>
          ))}
        </div>
      )}
      {type === 'PracticeExercise' && (data.questions || []).length > 0 && (
        <div className="space-y-2.5">
          <p className="text-xs text-rp-text-muted">{tr('Điểm đạt (%)')}: {data.passingScorePercent}</p>
          {(data.passages || []).map((passage, index) => <div key={passage.uiId || index}
            className="rounded-xl border border-rp-line bg-rp-bg-2/50 p-3 text-sm">
            <p className="font-semibold text-rp-text">{passage.title}</p>
            {passage.passageText && <p className="mt-1 whitespace-pre-wrap text-rp-text-2">{passage.passageText}</p>}
            {passage.imageUrl && isValidHttpUrl(passage.imageUrl) && <img src={passage.imageUrl} alt={passage.title}
              className="mt-2 max-h-48 max-w-full rounded-lg object-contain" />}
            {passage.audioUrl && isValidHttpUrl(passage.audioUrl) && <audio controls preload="none" className="mt-2 w-full" src={passage.audioUrl} />}
          </div>)}
          {data.questions.map((q, idx) => (
            <div key={q.uiId || idx} className="rounded-xl border border-rp-line p-3 text-sm">
              <p className="font-semibold text-rp-text">
                {idx + 1}. {q.questionText} · {tr('Điểm')}: {q.points || 1}
              </p>
              {q.passageCode && <p className="text-xs text-rp-text-muted">{tr('Đoạn đọc/nghe liên kết')}: {q.passageCode}</p>}
              <ul className="mt-2 space-y-1 text-xs">
                {(q.options || []).map((opt, oi) => (
                  <li key={opt.uiId || oi} className={opt.isCorrect ? 'font-semibold text-rp-success' : 'text-rp-text-2'}>
                    • {opt.optionText} {opt.isCorrect ? `(${tr('Đáp án đúng')})` : ''}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
      {type === 'MockTest' && (data.sections || []).length > 0 && (
        <div className="space-y-3">
          {data.sections.map((sec, si) => (
            <div key={sec.uiId || si} className="space-y-2 rounded-xl border border-rp-line p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-semibold text-rp-text">{sec.title || `${tr('Phần thi')} ${si + 1}`}</h4>
                <Badge tone="neutral" size="sm" icon={false}>{(sec.questions || []).length} {tr('câu')}</Badge>
              </div>
              {(sec.passages || []).map((passage, pi) => (
                <div key={passage.id || passage.uiId || pi} className="rounded-lg border border-rp-line bg-rp-bg-2/50 p-2.5 text-xs">
                  <p className="font-semibold text-rp-text">{passage.title}</p>
                  {passage.passageText && <p className="mt-1 whitespace-pre-line text-rp-text-2">{passage.passageText}</p>}
                  {passage.audioUrl && isValidHttpUrl(passage.audioUrl) && <audio controls preload="none" className="mt-2 w-full" src={passage.audioUrl} />}
                </div>
              ))}
              {(sec.questions || []).map((q, qi) => (
                <div key={q.uiId || qi} className="rounded-lg bg-rp-bg-2/50 p-2.5 text-xs">
                  <p className="font-medium text-rp-text">{qi + 1}. {q.questionText}</p>
                  {(q.options || []).length > 0 && <ul className="mt-1 space-y-0.5">
                    {q.options.map((option, oi) => <li key={option.id || option.uiId || oi}
                      className={option.isCorrect ? 'font-semibold text-rp-success' : 'text-rp-text-2'}>
                      {option.optionText} {option.isCorrect ? `(${tr('Đáp án đúng')})` : ''}
                    </li>)}
                  </ul>}
                  {q.explanation && <p className="mt-1 text-rp-text-muted">{q.explanation}</p>}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </>
  );

  if (embedded) {
    return <div className="space-y-4">{body}</div>;
  }

  return (
    <Card className="space-y-4 border-rp-brand-border p-5">
      {body}
    </Card>
  );
}

export function ContentForm({
  type,
  initial,
  record,
  latestRecord,
  lookups,
  save,
  saveAndSubmit,
  close,
  viewOnly = false,
  onDirtyChange,
  sessionScopeKey = '',
  formId,
  hideFooter = false,
  previewMode: previewModeProp,
  onPreviewModeChange,
  onMetaChange,
  submitLabel,
}) {
  const { trf, tr } = useLocale();
  const { user } = useAuth();
  const userId = user?.userId ?? user?.id;
  const sessionEnabled = Boolean(!viewOnly && !record?.id && sessionScopeKey);
  const {
    hasRestorable,
    saveStatusLabel,
    saveSnapshot,
    restoreSnapshot,
    clearSnapshot,
  } = useAuthorSessionDraft({
    userId,
    scopeKey: sessionScopeKey || `manual-${type}`,
    enabled: sessionEnabled,
  });

  const [data, setData] = useState(initial);
  const [formError, setFormError] = useState('');
  const [internalPreviewMode, setInternalPreviewMode] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [restoreDismissed, setRestoreDismissed] = useState(false);

  const previewMode = previewModeProp ?? internalPreviewMode;
  const setPreviewMode = onPreviewModeChange ?? setInternalPreviewMode;

  const staleStatusConflict = Boolean(
    record?.id && latestRecord?.status && record?.status && latestRecord.status !== record.status,
  );
  const readOnly = viewOnly || record?.status === 'PendingReview' || staleStatusConflict;
  const change = (key, value) => {
    setData((previous) => {
      const next = updateField(previous, key, value);
      if (sessionEnabled && !readOnly) {
        saveSnapshot(next);
      }
      return next;
    });
  };
  const skills = (lookups.skills || []).map((skill) => ({ value: String(skill.id), label: formatSkillLabel(skill.name, tr) }));
  const exercise = type === 'PracticeExercise';
  const exerciseScope = data.scope || 'LessonQuickCheck';

  const lessons = useQuery({
    queryKey: ['manual-content-lessons', data.certificateLevelId],
    queryFn: () => api.get(`${endpoint}/lessons/${data.certificateLevelId}`),
    enabled: exercise && exerciseScope === 'LessonQuickCheck' && Boolean(data.certificateLevelId),
  });

  const levelSections = useMemo(
    () => (lookups.sections || []).filter((item) => Number(item.certificateLevelId) === Number(data.certificateLevelId)),
    [lookups.sections, data.certificateLevelId],
  );

  const isDirty = !readOnly && JSON.stringify(data) !== JSON.stringify(initial);
  useEffect(() => {
    onDirtyChange?.(isDirty);
    return () => onDirtyChange?.(false);
  }, [isDirty, onDirtyChange]);

  const published = isAuthorApprovedStatus(record?.status);
  const needsRevision = isAuthorNeedsRevisionStatus(record?.status);
  const submitActionLabel = published
    ? tr('Gửi đề xuất')
    : needsRevision
      ? tr('Gửi lại')
      : tr('Gửi duyệt');

  const metaRef = useRef(onMetaChange);
  useEffect(() => {
    metaRef.current = onMetaChange;
  });
  useEffect(() => {
    metaRef.current?.({
      isDirty,
      readOnly,
      submitActionLabel,
      saveStatusLabel: sessionEnabled && isDirty && saveStatusLabel ? tr(saveStatusLabel) : '',
      previewMode,
    });
  }, [isDirty, previewMode, readOnly, saveStatusLabel, sessionEnabled, submitActionLabel, tr]);

  const fieldValidationErrors = useMemo(() => {
    const errors = {};
    if (type !== 'Lesson' && !data.certificateLevelId) errors.certificateLevelId = tr('Vui lòng chọn cấp độ.');
    if (exercise && !data.languageSkillId) {
      errors.languageSkillId = tr('Vui lòng chọn kỹ năng.');
    }
    const defs = definitions[type]?.fields || [];
    for (const def of defs) {
      const val = data[def.key];
      if (def.required && (val === undefined || val === null || String(val).trim() === '')) {
        errors[def.key] = trf('Vui lòng nhập {0}.', { 0: tr(def.label).toLowerCase() });
      } else if (def.kind === 'url' && !isValidHttpUrl(val)) {
        errors[def.key] = tr('Đường dẫn phải bắt đầu bằng http:// hoặc https://.');
      } else if (def.kind === 'number' && def.required && (!Number.isFinite(Number(val)) || Number(val) < 1)) {
        errors[def.key] = tr('Giá trị phải lớn hơn 0.');
      }
    }
    if (!isValidHttpUrl(data.audioUrl)) {
      errors.audioUrl = tr('Đường dẫn âm thanh phải hợp lệ (http/https).');
    }
    if (!isValidHttpUrl(data.imageUrl)) {
      errors.imageUrl = tr('Đường dẫn phải bắt đầu bằng http:// hoặc https://.');
    }
    if (exercise && (!Number.isFinite(Number(data.passingScorePercent))
      || Number(data.passingScorePercent) <= 0 || Number(data.passingScorePercent) > 100)) {
      errors.passingScorePercent = tr('Điểm đạt phải từ 1 đến 100%.');
    }
    return errors;
  }, [data, type, exercise, tr, trf]);

  function validateComplexSections() {
    if (type === 'MockTest') {
      if (levelSections.length === 0) {
        return tr('Cấp độ này chưa có Phần thi nào được Quản trị viên cấu hình. Hãy liên hệ Quản trị viên cấu hình Phần thi trước khi tạo đề.');
      }
      if (!data.sections?.length) {
        return tr('Đề thi thử cần ít nhất 1 phần thi.');
      }
      for (let i = 0; i < data.sections.length; i += 1) {
        const sec = data.sections[i];
        if (!String(sec.title || '').trim()) return trf('Phần thi {0}: vui lòng nhập tên phần thi.', { 0: i + 1 });
        if (!sec.certificateSectionCode) return trf('Phần thi {0}: vui lòng chọn mục thi theo cấu hình.', { 0: i + 1 });
        if (!sec.languageSkillId) return trf('Phần thi {0}: vui lòng chọn kỹ năng.', { 0: i + 1 });
        if (!sec.questions?.length) return trf('Phần thi {0}: vui lòng thêm ít nhất 1 câu hỏi.', { 0: i + 1 });
        const passageCodes = new Set();
        for (const passage of sec.passages || []) {
          const code = String(passage.passageCode || '').trim().toLowerCase();
          if (!code || !String(passage.title || '').trim()) {
            return tr('Mỗi đoạn đọc/nghe cần mã và tiêu đề.');
          }
          if (passageCodes.has(code)) return tr('Mã đoạn đọc/nghe không được trùng trong cùng phần thi.');
          if (!isValidHttpUrl(passage.audioUrl) || !isValidHttpUrl(passage.imageUrl)) {
            return tr('Đường dẫn âm thanh hoặc hình ảnh không hợp lệ.');
          }
          passageCodes.add(code);
        }
        for (let qIdx = 0; qIdx < sec.questions.length; qIdx += 1) {
          const q = sec.questions[qIdx];
          if (q.passageCode && !passageCodes.has(String(q.passageCode).trim().toLowerCase())) {
            return tr('Câu hỏi đang liên kết với đoạn đọc/nghe không tồn tại.');
          }
          if (q.questionType === orderingType) {
            if ((q.orderingParts?.length ?? 0) < 2 || q.orderingParts.some((p) => !p.text.trim())) {
              return trf('Phần {0}, câu {1}: hãy nhập ít nhất 2 cụm từ và điền đầy đủ.', { 0: i + 1, 1: qIdx + 1 });
            }
          } else if (optionTypes.has(q.questionType || 'SingleChoice')) {
            if ((q.options?.length ?? 0) < 2 || !q.options.some((o) => o.isCorrect)) {
              return trf('Phần {0}, câu {1}: cần ít nhất 2 lựa chọn và đánh dấu đáp án đúng.', { 0: i + 1, 1: qIdx + 1 });
            }
          }
        }
      }
    }
    if (exercise) {
      if (exerciseScope === 'LessonQuickCheck' && !data.lessonId && !String(data.lessonTitle || '').trim()) {
        return tr('Vui lòng chọn bài học liên kết hoặc nhập tên bài học đang chờ duyệt.');
      }
      if (exerciseScope === 'GroupQuiz' && !data.topicId && !String(data.topicTitle || '').trim()) {
        return tr('Vui lòng chọn chủ đề liên kết hoặc nhập tên chủ đề.');
      }
      if (!data.questions?.length) return tr('Bài luyện tập cần ít nhất 1 câu hỏi.');
      const passageCodes = new Set();
      for (const passage of data.passages || []) {
        const code = String(passage.passageCode || '').trim().toLowerCase();
        if (!code || !String(passage.title || '').trim()) return tr('Mỗi đoạn đọc/nghe cần mã và tiêu đề.');
        if (passageCodes.has(code)) return tr('Mã đoạn đọc/nghe không được trùng trong cùng phần thi.');
        if (!String(passage.passageText || '').trim() && !String(passage.audioUrl || '').trim()
          && !String(passage.imageUrl || '').trim()) return tr('Mỗi đoạn đọc/nghe cần nội dung, âm thanh hoặc hình ảnh.');
        if (!isValidHttpUrl(passage.audioUrl) || !isValidHttpUrl(passage.imageUrl))
          return tr('Đường dẫn âm thanh hoặc hình ảnh không hợp lệ.');
        passageCodes.add(code);
      }
      for (let qIdx = 0; qIdx < data.questions.length; qIdx += 1) {
        const q = data.questions[qIdx];
        if (!Number.isFinite(Number(q.points)) || Number(q.points) <= 0)
          return trf('Câu hỏi {0}: điểm phải lớn hơn 0.', { 0: qIdx + 1 });
        if (q.passageCode && !passageCodes.has(String(q.passageCode).trim().toLowerCase()))
          return tr('Câu hỏi đang liên kết với đoạn đọc/nghe không tồn tại.');
        if (!String(q.questionText || '').trim()) return trf('Câu hỏi {0}: vui lòng nhập nội dung câu hỏi.', { 0: qIdx + 1 });
        if ((q.options?.length ?? 0) < 2 || q.options.filter((o) => o.isCorrect).length !== 1) {
          return trf('Câu hỏi {0}: cần ít nhất 2 lựa chọn và đúng 1 đáp án đúng.', { 0: qIdx + 1 });
        }
      }
    }
    return '';
  }

  function handleSave() {
    if (save.isPending || saveAndSubmit?.isPending || readOnly) return;
    setSubmitted(true);
    setFormError('');

    if (Object.keys(fieldValidationErrors).length > 0) {
      setFormError(tr('Vui lòng kiểm tra các trường được đánh dấu đỏ bên trên.'));
      return;
    }

    const complexErr = validateComplexSections();
    if (complexErr) {
      setFormError(complexErr);
      return;
    }

    try {
      const serialized = serializeForm(type, data);
      const mutation = saveAndSubmit || save;
      mutation.mutate(serialized, {
        onSuccess: () => {
          if (sessionEnabled) clearSnapshot();
        },
      });
    } catch (error) {
      if (error instanceof SyntaxError) {
        setFormError(tr('Vui lòng kiểm tra lại định dạng dữ liệu bài tập và đáp án.'));
      } else {
        throw error;
      }
    }
  }

  const busySaving = save.isPending || Boolean(saveAndSubmit?.isPending);
  const statusMeta = record?.status ? getAuthorStatusMeta(record.status) : null;

  const hasSkillField = type === 'Lesson' || exercise;

  return (
    <form
      id={formId}
      onSubmit={(e) => {
        e.preventDefault();
        handleSave();
      }}
      className="space-y-5"
    >
      {sessionEnabled && hasRestorable && !restoreDismissed && !isDirty && (
        <Banner
          tone="info"
          title={tr('Phát hiện nội dung đang soạn dở ở phiên này')}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="primary"
                onClick={() => {
                  const snap = restoreSnapshot();
                  if (snap) setData(snap);
                  setRestoreDismissed(true);
                }}
              >
                {tr('Khôi phục')}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  clearSnapshot();
                  setRestoreDismissed(true);
                }}
              >
                {tr('Bỏ qua')}
              </Button>
            </div>
          }
        >
          {tr('Bạn có thể tiếp tục phần nội dung đã lưu tạm trước đó hoặc bắt đầu mới.')}
        </Banner>
      )}

      {statusMeta && !hideFooter && (
        <div className="flex flex-wrap items-center gap-2 border-b border-rp-line pb-3">
          <AdminStatusBadge tone={statusMeta.tone} label={statusMeta.label} />
        </div>
      )}

      {needsRevision && record?.reviewNote && (
        <Banner tone="danger" title={tr('Phản hồi từ Quản trị viên')}>
          {record.reviewNote}
        </Banner>
      )}

      {published && !staleStatusConflict && (
        <Banner tone="info" title={tr('Đề xuất chỉnh sửa nội dung đã duyệt')}>
          {tr('Nội dung đang lưu hành vẫn giữ nguyên cho học viên đến khi đề xuất chỉnh sửa này được Quản trị viên phê duyệt.')}
        </Banner>
      )}

      {staleStatusConflict && (
        <Banner tone="warning" title={tr('Trạng thái đã thay đổi')}>
          {trf('Trạng thái học liệu vừa chuyển sang "{0}" từ thao tác khác. Hãy đóng và mở lại để tránh ghi đè dữ liệu mới.', {
            0: tr(getAuthorStatusMeta(latestRecord.status).label),
          })}
        </Banner>
      )}

      {previewMode ? (
        <ContentPreviewPanel type={type} data={data} lookups={lookups} embedded={hideFooter} />
      ) : (
        <fieldset disabled={busySaving || readOnly} className="space-y-5">
          {/* Group 1: Thông tin cơ bản */}
          <section className="space-y-3.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-rp-text-muted">
              {tr('Thông tin cơ bản')}
            </h3>
            <div className="grid gap-3.5 sm:grid-cols-2">
              <Field
                label={tr('Chứng chỉ & Cấp độ')}
                required={type !== 'Lesson'}
                className={!hasSkillField ? 'sm:col-span-2' : ''}
                error={submitted ? fieldValidationErrors.certificateLevelId : undefined}
              >
                <CustomSelect
                  clearable={type === 'Lesson'}
                  value={data.certificateLevelId ? String(data.certificateLevelId) : ''}
                  disabled={readOnly}
                  onChange={(value) =>
                    setData((previous) => ({
                      ...previous,
                      certificateLevelId: value ? Number(value) : null,
                      lessonId: null,
                      lessonTitle: exercise ? '' : previous.lessonTitle,
                    }))
                  }
                  placeholder={type === 'Lesson' ? tr('Không gắn cấp độ') : tr('Chọn cấp độ')}
                  options={(lookups.levels || []).map((level) => ({
                    value: String(level.id),
                    label: `${level.certificate} · ${level.code}`,
                  }))}
                />
              </Field>

              {hasSkillField && (
                <Field
                  label={tr('Kỹ năng')}
                  required={type !== 'Lesson'}
                  error={submitted ? fieldValidationErrors.languageSkillId : undefined}
                >
                  <CustomSelect
                    clearable={type === 'Lesson'}
                    value={data.languageSkillId ? String(data.languageSkillId) : ''}
                    disabled={readOnly}
                    onChange={(value) => change('languageSkillId', value ? Number(value) : null)}
                    placeholder={type === 'Lesson' ? tr('Không gắn kỹ năng') : tr('Chọn kỹ năng')}
                    options={skills}
                  />
                </Field>
              )}

              {(definitions[type]?.fields || []).map((def) => (
                <div
                  key={def.key}
                  className={def.colSpan === 2 || def.kind === 'textarea' || def.kind === 'url' ? 'sm:col-span-2' : ''}
                >
                  <DynamicField
                    definition={def}
                    data={data}
                    change={change}
                    error={submitted ? fieldValidationErrors[def.key] : undefined}
                  />
                </div>
              ))}
              {type !== 'MockTest' && <div className="sm:col-span-2">
                <DynamicField definition={{ key: 'imageUrl', label: 'Đường dẫn hình minh họa', kind: 'url' }}
                  data={data} change={change} error={submitted ? fieldValidationErrors.imageUrl : undefined} />
              </div>}
              {type === 'MockTest' && <div className="sm:col-span-2">
                <Checkbox checked={Boolean(data.isPlacementAssessment)}
                  onChange={(event) => change('isPlacementAssessment', event.target.checked)}
                  label={tr('Bài đánh giá năng lực đầu vào')} />
              </div>}
            </div>
          </section>

          {/* Group 2: Audio / Topic / Linked Lesson */}
          {(type === 'Lesson' || type === 'Vocabulary' || type === 'Kanji' || exercise) && (
            <section className="space-y-3.5 border-t border-rp-line pt-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-rp-text-muted">
                {tr('Chủ đề, liên kết & tài nguyên')}
              </h3>
              {type === 'Lesson' && <LessonTopicField data={data} change={change} topics={lookups.topics ?? []} />}

              {exercise && <Field label={tr('Phạm vi bài luyện tập')} required>
                <CustomSelect value={exerciseScope} disabled={readOnly}
                  onChange={(value) => setData((previous) => ({ ...previous, scope: value,
                    lessonId: null, lessonTitle: '', topicId: null, topicTitle: '' }))}
                  options={[
                    { value: 'LessonQuickCheck', label: tr('Luyện tập theo bài học') },
                    { value: 'GroupQuiz', label: tr('Luyện tập theo chủ đề') },
                    { value: 'StageAssessment', label: tr('Đánh giá theo cấp độ') },
                  ]} />
              </Field>}

              {exercise && exerciseScope === 'LessonQuickCheck' && (
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <Field label={tr('Bài học đã xuất bản')}>
                    <CustomSelect
                      value={data.lessonId ? String(data.lessonId) : ''}
                      disabled={readOnly}
                      onChange={(value) => {
                        const lesson = lessons.data?.find((item) => item.id === Number(value));
                        setData((previous) => ({
                          ...previous,
                          lessonId: lesson?.id ?? null,
                          lessonTitle: lesson?.title ?? previous.lessonTitle,
                        }));
                      }}
                      options={[
                        { value: '', label: tr('Nhập tên bài học đang chờ duyệt') },
                        ...(lessons.data || []).map((l) => ({ value: String(l.id), label: tr(l.title) })),
                      ]}
                    />
                  </Field>
                  {!data.lessonId && (
                    <DynamicField
                      definition={{ key: 'lessonTitle', label: 'Tên bài học đang chờ duyệt', kind: 'text', required: true }}
                      data={data}
                      change={change}
                    />
                  )}
                  {lessons.isError && (
                    <div className="sm:col-span-2">
                      <ContextualErrorState
                        variant="inline"
                        compact
                        error={lessons.error}
                        title={tr('Chưa tải được bài học đã xuất bản')}
                        onRetry={() => lessons.refetch()}
                        retrying={lessons.isFetching}
                      />
                    </div>
                  )}
                </div>
              )}

              {exercise && exerciseScope === 'GroupQuiz' && (
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <Field label={tr('Chủ đề đã có')}>
                    <CustomSelect clearable value={data.topicId ? String(data.topicId) : ''}
                      disabled={readOnly}
                      onChange={(value) => {
                        const topic = (lookups.topics || []).find((item) => item.id === Number(value));
                        setData((previous) => ({ ...previous, topicId: topic?.id ?? null,
                          topicTitle: topic?.title ?? '' }));
                      }}
                      options={(lookups.topics || []).map((topic) => ({ value: String(topic.id), label: topic.title }))} />
                  </Field>
                  {!data.topicId && <DynamicField
                    definition={{ key: 'topicTitle', label: 'Tên chủ đề', kind: 'text', required: true }}
                    data={data} change={change} />}
                </div>
              )}

              {(type === 'Lesson' || type === 'Vocabulary' || type === 'Kanji') && (
                <AudioUploadField data={data} change={change} error={submitted ? fieldValidationErrors.audioUrl : undefined} />
              )}

              {type === 'Kanji' && data.strokeOrderImageUrl && isValidHttpUrl(data.strokeOrderImageUrl) && (
                <div className="pt-1">
                  <p className="mb-1 text-xs font-medium text-rp-text-muted">{tr('Xem trước ảnh thứ tự nét')}</p>
                  <img
                    src={data.strokeOrderImageUrl}
                    alt={data.character || 'Kanji'}
                    className="h-24 rounded-xl border border-rp-line bg-rp-surface p-1.5 object-contain"
                  />
                </div>
              )}
            </section>
          )}

          {/* Group 3: Questions / MockTest Sections */}
          {exercise && (
            <section className="space-y-3 border-t border-rp-line pt-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-rp-text-muted">{tr('Đoạn đọc và nghe')}</h3>
              <RepeaterRows rows={data.passages ?? []} onChange={(value) => change('passages', value)}
                name="Đoạn đọc/nghe" create={() => ({ passageCode: '', title: '' })} movable
                render={(passage, changePassage) => <div className="grid gap-3 sm:grid-cols-2">
                  <DynamicField definition={{ key: 'passageCode', label: 'Mã đoạn đọc/nghe', kind: 'text', required: true }} data={passage} change={changePassage} />
                  <DynamicField definition={{ key: 'title', label: 'Tiêu đề đoạn đọc/nghe', kind: 'text', required: true }} data={passage} change={changePassage} />
                  <div className="sm:col-span-2"><DynamicField definition={{ key: 'passageText', label: 'Nội dung đoạn đọc', kind: 'textarea' }} data={passage} change={changePassage} /></div>
                  <DynamicField definition={{ key: 'audioUrl', label: 'Đường dẫn âm thanh', kind: 'url' }} data={passage} change={changePassage} />
                  <DynamicField definition={{ key: 'imageUrl', label: 'Đường dẫn hình ảnh', kind: 'url' }} data={passage} change={changePassage} />
                  <div className="sm:col-span-2"><DynamicField definition={{ key: 'audioTranscript', label: 'Bản chép lời âm thanh', kind: 'textarea' }} data={passage} change={changePassage} /></div>
                </div>} />
              <h3 className="text-xs font-bold uppercase tracking-wider text-rp-text-muted">
                {tr('Danh sách câu hỏi bài luyện tập')}
              </h3>
              <QuestionsEditor rows={data.questions ?? []} onChange={(value) => change('questions', value)} passages={data.passages ?? []} />
            </section>
          )}

          {type === 'MockTest' && (
            <section className="space-y-4 border-t border-rp-line pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-rp-text-muted">
                  {tr('Cấu trúc phần thi & câu hỏi')}
                </h3>
                {levelSections.length > 0 && (
                  <span className="text-xs text-rp-text-muted">
                    {tr('Cấu hình Quản trị viên')}: {levelSections.map((s) => `${s.name}${s.durationMinutes ? ` (${s.durationMinutes}p)` : ''}`).join(' · ')}
                  </span>
                )}
              </div>

              {data.certificateLevelId && levelSections.length === 0 && (
                <Banner tone="warning" title={tr('Chưa có phần thi cho cấp độ này')}>
                  {tr('Quản trị viên chưa cấu hình Phần thi cho cấp độ đã chọn. Vui lòng chọn cấp độ khác hoặc nhờ Quản trị viên bổ sung Phần thi.')}
                </Banner>
              )}

              <RepeaterRows
                rows={data.sections ?? []}
                onChange={(value) => change('sections', value)}
                name="Phần thi"
                create={newMockSection}
                movable
                render={(section, update) => (
                  <div className="space-y-4">
                    <div className="grid gap-3.5 sm:grid-cols-3">
                      <DynamicField
                        definition={{ key: 'title', label: 'Tên phần thi', kind: 'text', required: true }}
                        data={section}
                        change={update}
                      />
                      <Field label={tr('Phần thi theo cấu hình')} required>
                        <CustomSelect
                          value={section.certificateSectionCode || ''}
                          disabled={readOnly}
                          onChange={(value) => update('certificateSectionCode', value)}
                          placeholder={tr('Chọn phần thi')}
                          options={levelSections.map((item) => ({
                            value: item.code,
                            label: `${item.name} (${item.code})`,
                          }))}
                        />
                      </Field>
                      <Field label={tr('Kỹ năng')} required>
                        <CustomSelect
                          value={section.languageSkillId ? String(section.languageSkillId) : ''}
                          disabled={readOnly}
                          onChange={(value) => update('languageSkillId', Number(value))}
                          placeholder={tr('Chọn kỹ năng')}
                          options={skills}
                        />
                      </Field>
                      <DynamicField definition={{ key: 'durationMinutes', label: 'Thời gian phần thi (phút)', kind: 'number' }}
                        data={section} change={update} />
                    </div>

                    <DynamicField definition={{ key: 'instructions', label: 'Hướng dẫn phần thi', kind: 'textarea' }}
                      data={section} change={update} />

                    <div className="space-y-2 border-t border-rp-line/60 pt-3">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-rp-text-muted">
                        {tr('Đoạn đọc và nghe')}
                      </h4>
                      <RepeaterRows rows={section.passages ?? []}
                        onChange={(value) => update('passages', value)} name="Đoạn đọc/nghe"
                        create={() => ({ passageCode: '', title: '' })} movable
                        render={(passage, changePassage) => <div className="grid gap-3 sm:grid-cols-2">
                          <DynamicField definition={{ key: 'passageCode', label: 'Mã đoạn đọc/nghe', kind: 'text', required: true }}
                            data={passage} change={changePassage} />
                          <DynamicField definition={{ key: 'title', label: 'Tiêu đề đoạn đọc/nghe', kind: 'text', required: true }}
                            data={passage} change={changePassage} />
                          <div className="sm:col-span-2">
                            <DynamicField definition={{ key: 'passageText', label: 'Nội dung đoạn đọc', kind: 'textarea' }}
                              data={passage} change={changePassage} />
                          </div>
                          <DynamicField definition={{ key: 'audioUrl', label: 'Đường dẫn âm thanh', kind: 'url' }}
                            data={passage} change={changePassage} />
                          <DynamicField definition={{ key: 'imageUrl', label: 'Đường dẫn hình ảnh', kind: 'url' }}
                            data={passage} change={changePassage} />
                          <div className="sm:col-span-2">
                            <DynamicField definition={{ key: 'audioTranscript', label: 'Bản chép lời âm thanh', kind: 'textarea' }}
                              data={passage} change={changePassage} />
                          </div>
                        </div>} />
                    </div>

                    <div className="space-y-2 border-t border-rp-line/60 pt-3">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-rp-text-muted">
                        {tr('Câu hỏi trong phần thi')}
                      </h4>
                      <QuestionsEditor
                        rows={section.questions ?? []}
                        onChange={(value) => update('questions', value)}
                        mock
                        passages={section.passages ?? []}
                      />
                    </div>
                  </div>
                )}
              />
            </section>
          )}
        </fieldset>
      )}

      {(formError || save.isError || saveAndSubmit?.isError) && (
        <Banner tone="danger" title={tr('Chưa thể gửi nội dung')}>
          {formError || describeApiError(save.error || saveAndSubmit?.error).message}
        </Banner>
      )}

      {!hideFooter && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-rp-line pt-4">
          <span className="text-xs font-medium text-rp-text-muted">
            {sessionEnabled && isDirty && saveStatusLabel ? tr(saveStatusLabel) : ''}
          </span>
          <div className="flex flex-wrap items-center justify-end gap-2">
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              if (sessionEnabled && !isDirty) clearSnapshot();
              close?.();
            }}
            disabled={busySaving}
          >
            {readOnly ? tr('Đóng') : tr('Hủy')}
          </Button>
          <Button
            type="button"
            variant={previewMode ? 'secondary' : 'outline'}
            icon={previewMode ? Pencil : Eye}
            disabled={busySaving}
            onClick={() => setPreviewMode((v) => !v)}
          >
            {previewMode ? tr('Quay lại chỉnh sửa') : tr('Xem trước')}
          </Button>
          {!readOnly && (
            <Button
              type="submit"
              variant="primary"
              icon={Send}
              loading={busySaving}
              disabled={busySaving}
            >
              {submitLabel ? tr(submitLabel) : submitActionLabel}
            </Button>
          )}
          </div>
        </div>
      )}
    </form>
  );
}
