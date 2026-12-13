import { useEffect, useId, useMemo, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  CopyCheck,
  FilePlus2,
  Plus,
  Send,
  Sparkles,
  Upload,
} from 'lucide-react';
import {
  checkQuestionDuplicatesV2,
  createQuestionNewVersionV2,
  savePassageGroupDraftV2,
  saveQuestionDraftV2,
  submitPassageGroupV2,
  submitQuestionV2,
  uploadAuthorMedia,
} from '@/features/content-author/api/contentAuthoringV2Api.js';
import { InlineAiAssistantPanel } from './InlineAiAssistantDrawer.jsx';
import {
  SKILL_TEMPLATES,
  blankOption,
  createBlankCanonicalQuestion,
  createBlankPassageGroup,
} from '@/features/content-author/utils/canonicalQuestionTemplates.js';
import { AdminStatusBadge } from '@/features/admin/components/AdminPrimitives.jsx';
import { getAuthorStatusMeta } from '@/features/content-author/utils/authorStatus.js';
import {
  Badge,
  Banner,
  Button,
  Card,
  Checkbox,
  CustomSelect,
  IconActionButton,
  IconButton,
  Input,
  Radio,
  Textarea,
  cx,
  notify,
} from '@/components/ui';
import { useLocale } from '@/locales/locale.js';

export default function SkillQuestionEditor({
  initialQuestion = null,
  initialPassageGroup = null,
  mode = 'question',
  onSaved,
  onSubmitted,
  onDirtyChange,
  onApplyLocal = null,
  onSubmitDirect = null,
  submittingDirect = false,
  embedded = false,
  hideFooter = false,
  formId,
  lockSkill = false,
}) {
  const { tr, trf } = useLocale();
  const radioBaseId = useId();
  const [editorMode, setEditorMode] = useState(mode);
  const [question, setQuestion] = useState(() => initialQuestion || createBlankCanonicalQuestion());
  const [group, setGroup] = useState(() => initialPassageGroup || createBlankPassageGroup(mode === 'passage' ? 'Reading' : 'Listening'));
  const [aiOpen, setAiOpen] = useState(false);
  const [duplicates, setDuplicates] = useState(null);
  const [activeGroupQuestionIdx, setActiveGroupQuestionIdx] = useState(0);
  const [collapsedGroupQuestions, setCollapsedGroupQuestions] = useState(() => ({}));

  const [baselineSnapshot, setBaselineSnapshot] = useState(() =>
    JSON.stringify({
      mode,
      question: initialQuestion || createBlankCanonicalQuestion(),
      group: initialPassageGroup || createBlankPassageGroup(mode === 'passage' ? 'Reading' : 'Listening'),
    }),
  );

  const isPassageMode = editorMode === 'passage' || question.skillName === 'Reading' || question.skillName === 'Listening';
  const activeLevel = isPassageMode ? group.passage.certificateLevelCode : question.certificateLevelCode;
  const activeSkill = isPassageMode ? group.passage.skillName : question.skillName;
  const activeStatus = isPassageMode
    ? (group.passage.publishStatus || 'Draft')
    : (question.publishStatus || 'Draft');
  const statusMeta = getAuthorStatusMeta(activeStatus);
  const isPublishedLocked = activeStatus === 'Published' || activeStatus === 'Approved';

  const currentSnapshot = useMemo(
    () => JSON.stringify({ mode: editorMode, question, group }),
    [editorMode, question, group],
  );
  const isDirty = !isPublishedLocked && currentSnapshot !== baselineSnapshot;

  useEffect(() => {
    onDirtyChange?.(isDirty);
    return () => onDirtyChange?.(false);
  }, [isDirty, onDirtyChange]);

  const currentAiTarget = useMemo(() => {
    if (isPassageMode) return group.questions[activeGroupQuestionIdx] || group.questions[0];
    return question;
  }, [isPassageMode, group.questions, activeGroupQuestionIdx, question]);

  const setQuestionField = (patch) => setQuestion((prev) => ({ ...prev, ...patch }));
  const setMetaField = (patch) =>
    setQuestion((prev) => ({ ...prev, skillMetadata: { ...(prev.skillMetadata || {}), ...patch } }));

  const setGroupPassageField = (patch) =>
    setGroup((prev) => ({ ...prev, passage: { ...prev.passage, ...patch } }));

  const updateGroupQuestion = (idx, patch) =>
    setGroup((prev) => ({
      ...prev,
      questions: prev.questions.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
    }));

  const createVersion = useMutation({
    mutationFn: () => createQuestionNewVersionV2(question.id, { ...question, id: null }),
    onSuccess: (created) => {
      setQuestion(created);
      setBaselineSnapshot(JSON.stringify({ mode: editorMode, question: created, group }));
      notify.success(tr('Đã tạo bản chỉnh sửa nháp mới.'), '', { key: 'qb-ver-ok' });
      onSaved?.(created);
    },
    onError: (err) => notify.apiError(err, tr('Không tạo được bản chỉnh sửa mới'), { key: 'qb-ver-err' }),
  });

  const submitQuestion = useMutation({
    mutationFn: async () => {
      const saved = await saveQuestionDraftV2(question);
      return submitQuestionV2(saved.id);
    },
    onSuccess: (submitted) => {
      setQuestion(submitted);
      setBaselineSnapshot(JSON.stringify({ mode: editorMode, question: submitted, group }));
      onDirtyChange?.(false);
      notify.success(tr('Đã gửi câu hỏi cho Quản trị viên xét duyệt.'), '', { key: 'qb-sub-ok' });
      onSubmitted?.(submitted);
    },
    onError: (err) => notify.apiError(err, tr('Chưa thể gửi duyệt câu hỏi'), { key: 'qb-sub-err' }),
  });

  const submitGroup = useMutation({
    mutationFn: async () => {
      const saved = await savePassageGroupDraftV2(group);
      return submitPassageGroupV2(saved.passage.id);
    },
    onSuccess: (submitted) => {
      setGroup(submitted);
      setBaselineSnapshot(JSON.stringify({ mode: editorMode, question, group: submitted }));
      onDirtyChange?.(false);
      notify.success(tr('Đã gửi nhóm câu hỏi cho Quản trị viên xét duyệt.'), '', { key: 'pg-sub-ok' });
      onSubmitted?.(submitted);
    },
    onError: (err) => notify.apiError(err, tr('Chưa thể gửi duyệt nhóm câu hỏi'), { key: 'pg-sub-err' }),
  });

  const dupCheck = useMutation({
    mutationFn: () => checkQuestionDuplicatesV2(currentAiTarget, currentAiTarget?.id),
    onSuccess: (res) => {
      setDuplicates(res);
      if (res?.matches?.length) {
        notify.info(trf('Phát hiện {0} câu hỏi tương tự trong ngân hàng.', { 0: res.matches.length }), '', { key: 'dup-hit' });
      } else {
        notify.success(tr('Không phát hiện trùng lặp câu hỏi.'), '', { key: 'dup-clear' });
      }
    },
    onError: (err) => notify.apiError(err, tr('Không kiểm tra trùng lặp được'), { key: 'dup-err' }),
  });

  const mediaUpload = useMutation({
    mutationFn: ({ file, folder }) => uploadAuthorMedia(file, folder),
    onError: (err) => notify.apiError(err, tr('Không tải lên được tệp phương tiện'), { key: 'media-up-err' }),
  });

  const handleUploadGroupAudio = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const uploaded = await mediaUpload.mutateAsync({ file, folder: 'jlpt-listening' });
    if (uploaded?.url) {
      setGroupPassageField({ audioUrl: uploaded.url });
      notify.success(tr('Đã tải tệp âm thanh lên.'), '', { key: 'audio-up-ok' });
    }
  };

  const handleUploadGroupImage = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const uploaded = await mediaUpload.mutateAsync({ file, folder: 'jlpt-images' });
    if (uploaded?.url) {
      setGroupPassageField({ imageUrl: uploaded.url });
      notify.success(tr('Đã tải ảnh minh họa thành công.'), '', { key: 'img-up-ok' });
    }
  };

  const handleApplyAiSuggestions = (pickedList, actionName) => {
    if (!pickedList?.length) return;
    if (isPassageMode) {
      if (actionName === 'GenerateQuestions' || actionName === 'SuggestReadingQuestionsFromPassage' || actionName === 'SuggestListeningQuestionsFromTranscript') {
        setGroup((prev) => ({
          ...prev,
          questions: [
            ...prev.questions.filter((q) => q.questionText.trim().length > 0),
            ...pickedList.map((p) => ({ ...createBlankCanonicalQuestion(activeSkill, activeLevel), ...p })),
          ],
        }));
      } else {
        const first = pickedList[0];
        updateGroupQuestion(activeGroupQuestionIdx, {
          ...group.questions[activeGroupQuestionIdx],
          ...first,
          id: group.questions[activeGroupQuestionIdx]?.id ?? null,
        });
      }
      return;
    }

    const first = pickedList[0];
    setQuestion((prev) => ({
      ...prev,
      ...first,
      id: prev.id,
      version: prev.version,
      skillMetadata: { ...(prev.skillMetadata || {}), ...(first.skillMetadata || {}) },
    }));
  };

  const renderSingleQuestionFields = (qObj, onChangeQ, onChangeMeta, { showTopicField = true, groupKey = 'single' } = {}) => {
    const isSingleChoice = qObj.questionType === 'SingleChoice' || qObj.questionType === 'VisualMultipleChoice';
    return (
      <div className="space-y-4">
        <div className={cx('grid gap-3 pt-1', showTopicField ? 'sm:grid-cols-3' : 'sm:grid-cols-2')}>
          <CustomSelect
            size="sm"
            label={tr('Mẫu kỹ năng')}
            value={qObj.templateKind}
            onChange={(v) => onChangeQ({ templateKind: v })}
            options={(SKILL_TEMPLATES[qObj.skillName] || SKILL_TEMPLATES.Vocabulary).map((t) => ({ value: t.value, label: tr(t.label) }))}
          />

          <CustomSelect
            size="sm"
            label={tr('Dạng câu hỏi')}
            value={qObj.questionType}
            onChange={(v) => {
              const patch = { questionType: v };
              if ((v === 'SingleChoice' || v === 'VisualMultipleChoice') && Array.isArray(qObj.options) && qObj.options.length > 0) {
                const firstCorrect = qObj.options.findIndex((o) => o.isCorrect);
                const keepIdx = firstCorrect >= 0 ? firstCorrect : 0;
                patch.options = qObj.options.map((o, idx) => ({ ...o, isCorrect: idx === keepIdx }));
              }
              onChangeQ(patch);
            }}
            options={[
              { value: 'SingleChoice', label: tr('Trắc nghiệm 1 đáp án') },
              { value: 'MultipleChoice', label: tr('Trắc nghiệm nhiều đáp án') },
              ...(qObj.skillName === 'Vocabulary' || qObj.skillName === 'Grammar'
                ? [{ value: 'FillBlank', label: tr('Điền vào chỗ trống') }]
                : []),
              ...(qObj.skillName === 'Grammar'
                ? [{ value: 'Ordering', label: tr('Sắp xếp thứ tự câu') }]
                : []),
              ...(qObj.skillName === 'Listening'
                ? [{ value: 'VisualMultipleChoice', label: tr('Trắc nghiệm hình ảnh') }]
                : []),
            ]}
          />

          {showTopicField && (
            <Input
              size="sm"
              label={tr('Chủ đề')}
              value={qObj.topic || ''}
              onChange={(e) => onChangeQ({ topic: e.target.value })}
              placeholder={tr('VD: Đời sống, Công sở…')}
            />
          )}
        </div>

      {/* Skill-specific fields */}
      {qObj.skillName === 'Vocabulary' && (
        <div className="grid gap-3 rounded-xl border border-rp-line bg-rp-bg-2/60 p-3.5 sm:grid-cols-3">
          <Input size="sm" label={tr('Từ / Cụm từ')} value={qObj.skillMetadata?.word || ''} onChange={(e) => onChangeMeta({ word: e.target.value })} placeholder="図書館" />
          <Input size="sm" label={tr('Cách đọc (Kana)')} value={qObj.skillMetadata?.reading || ''} onChange={(e) => onChangeMeta({ reading: e.target.value })} placeholder="としょかん" />
          <Input size="sm" label={tr('Nghĩa')} value={qObj.skillMetadata?.meaning || ''} onChange={(e) => onChangeMeta({ meaning: e.target.value })} placeholder={tr('Thư viện')} />
          <Input size="sm" label={tr('Câu ví dụ')} className="sm:col-span-3" value={qObj.skillMetadata?.exampleSentence || ''} onChange={(e) => onChangeMeta({ exampleSentence: e.target.value })} placeholder="毎日図書館で勉強します。" />
        </div>
      )}

      {qObj.skillName === 'Kanji' && (
        <div className="grid gap-3 rounded-xl border border-rp-line bg-rp-bg-2/60 p-3.5 sm:grid-cols-5">
          <Input size="sm" label={tr('Hán tự')} value={qObj.skillMetadata?.kanjiCharacter || ''} onChange={(e) => onChangeMeta({ kanjiCharacter: e.target.value })} placeholder="休" />
          <Input size="sm" label={tr('Nghĩa')} value={qObj.skillMetadata?.meaning || ''} onChange={(e) => onChangeMeta({ meaning: e.target.value })} placeholder={tr('Nghỉ ngơi')} />
          <Input size="sm" label={tr('Âm On')} value={qObj.skillMetadata?.onYomi || ''} onChange={(e) => onChangeMeta({ onYomi: e.target.value })} placeholder="キュウ" />
          <Input size="sm" label={tr('Âm Kun')} value={qObj.skillMetadata?.kunYomi || ''} onChange={(e) => onChangeMeta({ kunYomi: e.target.value })} placeholder="やす.む" />
          <Input
            size="sm"
            label={tr('Số nét')}
            type="number"
            min={1}
            max={40}
            value={qObj.skillMetadata?.strokeCount ?? ''}
            onChange={(e) => onChangeMeta({ strokeCount: e.target.value ? Number(e.target.value) : null })}
          />
        </div>
      )}

      {qObj.skillName === 'Grammar' && (
        <div className="grid gap-3 rounded-xl border border-rp-line bg-rp-bg-2/60 p-3.5 sm:grid-cols-2">
          <Input size="sm" label={tr('Mẫu ngữ pháp')} value={qObj.skillMetadata?.grammarPattern || ''} onChange={(e) => onChangeMeta({ grammarPattern: e.target.value })} placeholder="～てみる" />
          <Input size="sm" label={tr('Cấu trúc')} value={qObj.skillMetadata?.structure || ''} onChange={(e) => onChangeMeta({ structure: e.target.value })} placeholder="Vて + みる" />
          <Input size="sm" label={tr('Giải thích cách dùng')} className="sm:col-span-2" value={qObj.skillMetadata?.usageExplanation || ''} onChange={(e) => onChangeMeta({ usageExplanation: e.target.value })} />
        </div>
      )}

      <Textarea
        rows={3}
        label={tr('Nội dung câu hỏi')}
        value={qObj.questionText}
        onChange={(e) => onChangeQ({ questionText: e.target.value })}
        placeholder={tr('Nhập đề bài tiếng Nhật hoặc hướng dẫn trả lời…')}
      />

      {qObj.questionType === 'FillBlank' && (
        <div className="space-y-2 rounded-xl border border-rp-line p-3">
          <span className="text-xs font-semibold text-rp-text">{tr('Danh sách đáp án đúng được chấp nhận (phân cách bằng dấu |)')}</span>
          <Input
            size="sm"
            value={(qObj.skillMetadata?.acceptedAnswers || []).join(' | ')}
            onChange={(e) =>
              onChangeMeta({
                acceptedAnswers: e.target.value.split('|').map((s) => s.trim()),
              })
            }
            placeholder="なり | 成り"
          />
        </div>
      )}

      {qObj.questionType === 'Ordering' && (
        <div className="grid gap-3 rounded-xl border border-rp-line p-3.5 sm:grid-cols-2">
          <Input
            size="sm"
            label={tr('Các cụm từ cho sẵn (phân cách bằng dấu |)')}
            value={(qObj.skillMetadata?.orderingTokens || []).join(' | ')}
            onChange={(e) => onChangeMeta({ orderingTokens: e.target.value.split('|').map((s) => s.trim()) })}
            placeholder="この料理 | 食べて | おいしそう | みませんか"
          />
          <Input
            size="sm"
            label={tr('Thứ tự đáp án đúng (phân cách bằng dấu |)')}
            value={(qObj.skillMetadata?.orderingAnswer || []).join(' | ')}
            onChange={(e) => onChangeMeta({ orderingAnswer: e.target.value.split('|').map((s) => s.trim()) })}
            placeholder="おいしそう | この料理 | 食べて | みませんか"
          />
        </div>
      )}

      {(qObj.questionType === 'SingleChoice' || qObj.questionType === 'MultipleChoice' || qObj.questionType === 'VisualMultipleChoice') && (
        <div className="space-y-2 rounded-xl border border-rp-line p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-rp-text">{tr('Các phương án trả lời')}</span>
              <span className="text-[11px] text-rp-text-muted">
                {isSingleChoice ? tr('(Chọn 1 đáp án đúng)') : tr('(Có thể chọn nhiều đáp án đúng)')}
              </span>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              icon={Plus}
              onClick={() => onChangeQ({ options: [...(qObj.options || []), blankOption((qObj.options?.length || 0) + 1, false)] })}
            >
              {tr('Thêm phương án')}
            </Button>
          </div>
          {(qObj.options || []).map((opt, idx) => (
            <div
              key={idx}
              className={cx(
                'flex flex-wrap items-center gap-2.5 rounded-xl border px-3 py-2 transition-colors',
                opt.isCorrect
                  ? 'border-rp-success-line bg-rp-success-bg/55'
                  : 'border-rp-line/80 bg-rp-surface',
              )}
            >
              {isSingleChoice ? (
                <Radio
                  name={`${radioBaseId}-${groupKey}`}
                  checked={Boolean(opt.isCorrect)}
                  onChange={() => {
                    onChangeQ({
                      options: qObj.options.map((o, oIdx) => ({
                        ...o,
                        isCorrect: oIdx === idx,
                      })),
                    });
                  }}
                  label={String.fromCharCode(65 + idx)}
                />
              ) : (
                <Checkbox
                  checked={Boolean(opt.isCorrect)}
                  onChange={() => {
                    onChangeQ({
                      options: qObj.options.map((o, oIdx) => ({
                        ...o,
                        isCorrect: oIdx === idx ? !o.isCorrect : o.isCorrect,
                      })),
                    });
                  }}
                  label={String.fromCharCode(65 + idx)}
                />
              )}
              <div className="min-w-[200px] flex-1">
                <Input
                  size="sm"
                  value={opt.optionText}
                  onChange={(e) =>
                    onChangeQ({
                      options: qObj.options.map((o, oIdx) => (oIdx === idx ? { ...o, optionText: e.target.value } : o)),
                    })
                  }
                  placeholder={trf('Phương án {0}', { 0: idx + 1 })}
                />
              </div>
              {qObj.questionType === 'VisualMultipleChoice' && (
                <div className="w-56">
                  <Input
                    size="sm"
                    value={opt.imageUrl || ''}
                    onChange={(e) =>
                      onChangeQ({
                        options: qObj.options.map((o, oIdx) => (oIdx === idx ? { ...o, imageUrl: e.target.value } : o)),
                      })
                    }
                    placeholder={tr('Đường dẫn hình ảnh phương án')}
                  />
                </div>
              )}
              {qObj.options.length > 2 && (
                <IconActionButton
                  kind="delete"
                  tone="danger"
                  tooltip="Xóa phương án"
                  onClick={() => onChangeQ({ options: qObj.options.filter((_, oIdx) => oIdx !== idx) })}
                />
              )}
            </div>
          ))}
        </div>
      )}

      <div className="grid gap-3 pt-1 sm:grid-cols-2">
        <Textarea
          rows={2}
          label={tr('Giải thích đáp án (tiếng Việt + tiếng Nhật)')}
          className="sm:col-span-2"
          value={qObj.explanation || ''}
          onChange={(e) => onChangeQ({ explanation: e.target.value })}
          placeholder={tr('Giải thích ngắn gọn, rõ ràng tại sao đáp án đúng và các phương án còn lại sai…')}
        />
        <Input size="sm" label={tr('Nguồn tham khảo')} value={qObj.sourceReference || ''} onChange={(e) => onChangeQ({ sourceReference: e.target.value })} placeholder={tr('VD: Biên soạn nội bộ')} />
        <CustomSelect
          size="sm"
          label={tr('Tình trạng bản quyền')}
          value={qObj.rightsStatus || 'Owned'}
          onChange={(v) => onChangeQ({ rightsStatus: v })}
          options={[
            { value: 'Owned', label: tr('Tự biên soạn / Sở hữu') },
            { value: 'Licensed', label: tr('Có bản quyền sử dụng') },
            { value: 'PublicDomain', label: tr('Nguồn mở hợp lệ') },
          ]}
        />
      </div>
    </div>
    );
  };

  const validateAndEmit = (handler) => {
    if (isPassageMode) {
      const hasContent = Boolean(
        group.passage?.title?.trim() ||
          group.passage?.passageText?.trim() ||
          group.passage?.audioUrl?.trim(),
      );
      if (!hasContent) {
        notify.error(tr('Vui lòng nhập tiêu đề hoặc nội dung đoạn đọc / âm thanh.'));
        return;
      }
      if (activeSkill === 'Listening' && !group.passage?.audioUrl?.trim()) {
        notify.error(tr('Bài nghe cần có tệp âm thanh MP3 trước khi gửi duyệt.'));
        return;
      }
      const invalidQ = (group.questions || []).find((q) => !String(q.questionText || '').trim());
      if (!group.questions?.length || invalidQ) {
        notify.error(tr('Mỗi câu hỏi trong nhóm cần có nội dung câu hỏi.'));
        return;
      }
      handler({ mode: 'passage', group });
      return;
    }
    if (!String(question.questionText || '').trim()) {
      notify.error(tr('Vui lòng nhập nội dung câu hỏi.'));
      return;
    }
    handler({ mode: 'question', question });
  };

  const handleFormSubmit = (e) => {
    e?.preventDefault?.();
    if (onApplyLocal) {
      validateAndEmit(onApplyLocal);
    } else if (onSubmitDirect) {
      validateAndEmit(onSubmitDirect);
    } else if (isPassageMode) {
      submitGroup.mutate();
    } else {
      submitQuestion.mutate();
    }
  };

  const editorBody = (
    <div className="space-y-4">
      {/* Classification + Quick Assist Header */}
      <div className="grid gap-3 border-b border-rp-line pb-3.5 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.35fr)_minmax(88px,0.55fr)_minmax(0,1fr)_auto] lg:items-end">
        <CustomSelect
          size="sm"
          label={tr('Kỹ năng')}
          disabled={lockSkill}
          value={activeSkill}
          onChange={(nextSkill) => {
            if (nextSkill === 'Reading' || nextSkill === 'Listening') {
              setEditorMode('passage');
              setGroup(createBlankPassageGroup(nextSkill, activeLevel));
            } else {
              setEditorMode('question');
              setQuestion(createBlankCanonicalQuestion(nextSkill, activeLevel));
            }
          }}
          options={[
            { value: 'Vocabulary', label: tr('Từ vựng') },
            { value: 'Kanji', label: tr('Hán tự') },
            { value: 'Grammar', label: tr('Ngữ pháp') },
            { value: 'Reading', label: tr('Đọc hiểu (theo đoạn văn)') },
            { value: 'Listening', label: tr('Nghe hiểu (theo tệp âm thanh)') },
          ]}
        />
        <CustomSelect
          size="sm"
          label={tr('Cấp độ')}
          value={activeLevel}
          onChange={(lvl) => {
            if (isPassageMode) setGroupPassageField({ certificateLevelCode: lvl });
            else setQuestionField({ certificateLevelCode: lvl });
          }}
          options={['N5', 'N4', 'N3', 'N2'].map((c) => ({ value: c, label: c }))}
        />
        <Input
          size="sm"
          label={isPassageMode && activeSkill === 'Listening' ? tr('Mục đề Nghe hiểu') : tr('Chủ đề')}
          value={
            isPassageMode
              ? activeSkill === 'Listening'
                ? group.passage.listeningSection || ''
                : group.passage.topic || ''
              : question.topic || ''
          }
          onChange={(e) => {
            if (isPassageMode) {
              setGroupPassageField(
                activeSkill === 'Listening'
                  ? { listeningSection: e.target.value }
                  : { topic: e.target.value },
              );
            } else {
              setQuestionField({ topic: e.target.value });
            }
          }}
          placeholder={isPassageMode && activeSkill === 'Listening' ? 'Mondai 1' : tr('VD: Đời sống, Công sở…')}
        />
        <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-1 lg:flex-nowrap lg:justify-end">
          {!embedded && <AdminStatusBadge tone={statusMeta.tone} label={statusMeta.label} />}
          <Button
            type="button"
            variant="secondary"
            size="sm"
            icon={CopyCheck}
            className="h-9 whitespace-nowrap"
            loading={dupCheck.isPending}
            onClick={() => dupCheck.mutate()}
          >
            {tr('Kiểm tra trùng lặp')}
          </Button>
          <Button
            type="button"
            variant={aiOpen ? 'primary' : 'secondary'}
            size="sm"
            icon={Sparkles}
            className="h-9 whitespace-nowrap"
            onClick={() => setAiOpen((v) => !v)}
          >
            {tr('AI hỗ trợ biên soạn')}
          </Button>
        </div>
      </div>

      {aiOpen && (
        <InlineAiAssistantPanel
          embedded
          onClose={() => setAiOpen(false)}
          levelCode={activeLevel}
          skillName={activeSkill}
          templateKind={currentAiTarget?.templateKind}
          questionType={currentAiTarget?.questionType}
          currentQuestion={currentAiTarget}
          passageTitle={isPassageMode ? group.passage.title : ''}
          passageText={isPassageMode ? group.passage.passageText : ''}
          listeningTranscript={isPassageMode ? group.passage.audioTranscript : question.audioTranscript}
          onApplySuggestions={handleApplyAiSuggestions}
        />
      )}

        {isPublishedLocked && (
          <Banner
            tone="warning"
            title={tr('Nội dung đã xuất bản đang được khóa')}
            actions={
              !isPassageMode ? (
                <Button type="button" size="sm" icon={FilePlus2} loading={createVersion.isPending} onClick={() => createVersion.mutate()}>
                  {tr('Tạo bản chỉnh sửa')}
                </Button>
              ) : null
            }
          >
            {tr('Để bảo toàn các lượt làm bài của học viên trước đây, hãy tạo bản chỉnh sửa nháp trước khi cập nhật.')}
          </Banner>
        )}

        {duplicates?.matches?.length > 0 && (
          <Banner tone="warning" title={trf('Phát hiện {0} câu hỏi tương tự trong ngân hàng', { 0: duplicates.matches.length })}>
            <ul className="space-y-1 text-xs">
              {duplicates.matches.slice(0, 4).map((m) => (
                <li key={m.questionId}>
                  <strong>{m.levelCode} · {Math.round(m.similarityScore * 100)}%:</strong> {m.questionText}
                </li>
              ))}
            </ul>
          </Banner>
        )}

        {/* Single Skill Mode: Vocabulary / Kanji / Grammar */}
        {!isPassageMode && renderSingleQuestionFields(question, setQuestionField, setMetaField, { showTopicField: false, groupKey: 'single' })}

        {/* Group Mode: Reading Passage OR Listening Audio + Linked Questions */}
        {isPassageMode && (
          <div className="space-y-4">
            <div className="space-y-3 rounded-xl border border-rp-line bg-rp-bg-2/50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-rp-text">
                  {activeSkill === 'Reading' ? tr('1. Đoạn văn Đọc hiểu dùng chung') : tr('1. Tệp âm thanh và cài đặt phát Nghe hiểu')}
                </h4>
                {activeSkill === 'Listening' && !group.passage.audioUrl && (
                  <Badge tone="warning" size="sm" icon={AlertTriangle}>
                    {tr('Cần tệp âm thanh MP3 trước khi gửi duyệt')}
                  </Badge>
                )}
              </div>

              <div className="pt-1">
                <Input size="sm" label={tr('Tiêu đề đoạn / bài nghe')} value={group.passage.title} onChange={(e) => setGroupPassageField({ title: e.target.value })} placeholder={tr('VD: Thông báo nhà ga N4')} />
              </div>

              {activeSkill === 'Reading' ? (
                <>
                  <Textarea
                    rows={6}
                    className="min-h-[140px]"
                    label={tr('Toàn văn đoạn đọc (dùng chung cho nhóm câu hỏi)')}
                    value={group.passage.passageText || ''}
                    onChange={(e) => setGroupPassageField({ passageText: e.target.value })}
                    placeholder={tr('Nhập hoặc dán đoạn văn tiếng Nhật…')}
                  />
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="rp-focus inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-rp-line bg-rp-surface px-3 py-1.5 text-xs font-medium text-rp-text hover:bg-rp-brand-tint/40">
                      <Upload className="h-3.5 w-3.5" />
                      {tr('Tải ảnh minh họa đoạn đọc')}
                      <input type="file" accept="image/*" className="hidden" onChange={handleUploadGroupImage} />
                    </label>
                    {group.passage.imageUrl && (
                      <span className="text-xs text-rp-success">{tr('Đã đính kèm ảnh')}</span>
                    )}
                  </div>
                </>
              ) : (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="rp-focus inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-rp-line bg-rp-surface px-3 py-1.5 text-xs font-medium text-rp-text hover:bg-rp-brand-tint/40">
                      <Upload className="h-3.5 w-3.5" />
                      {tr('Tải tệp âm thanh (.mp3, .wav, .m4a)')}
                      <input type="file" accept="audio/*" className="hidden" onChange={handleUploadGroupAudio} />
                    </label>
                    <div className="min-w-[220px] flex-1">
                      <Input
                        size="sm"
                        value={group.passage.audioUrl || ''}
                        onChange={(e) => setGroupPassageField({ audioUrl: e.target.value })}
                        placeholder={tr('Hoặc dán đường dẫn tệp âm thanh…')}
                      />
                    </div>
                  </div>

                  {group.passage.audioUrl && (
                    <audio controls preload="none" src={group.passage.audioUrl} className="w-full" />
                  )}

                  <div className="grid gap-3 sm:grid-cols-3">
                    <Input
                      size="sm"
                      label={tr('Số lần nghe tối đa')}
                      type="number"
                      min={1}
                      max={10}
                      value={group.passage.playbackPolicy?.maxReplays ?? 2}
                      onChange={(e) =>
                        setGroupPassageField({
                          playbackPolicy: {
                            ...(group.passage.playbackPolicy || {}),
                            maxReplays: e.target.value ? Number(e.target.value) : null,
                          },
                        })
                      }
                    />
                    <div className="flex items-end pb-1.5">
                      <Checkbox
                        checked={group.passage.playbackPolicy?.allowPause !== false}
                        onChange={(e) =>
                          setGroupPassageField({
                            playbackPolicy: { ...(group.passage.playbackPolicy || {}), allowPause: e.target.checked },
                          })
                        }
                        label={tr('Cho phép tạm dừng')}
                      />
                    </div>
                    <div className="flex items-end pb-1.5">
                      <Checkbox
                        checked={group.passage.playbackPolicy?.showTranscriptAfterSubmit !== false}
                        onChange={(e) =>
                          setGroupPassageField({
                            playbackPolicy: { ...(group.passage.playbackPolicy || {}), showTranscriptAfterSubmit: e.target.checked },
                          })
                        }
                        label={tr('Hiển thị lời thoại sau khi nộp bài')}
                      />
                    </div>
                  </div>

                  <Textarea
                    rows={3}
                    label={tr('Nội dung nghe (ẩn khỏi học viên khi làm bài)')}
                    value={group.passage.audioTranscript || ''}
                    onChange={(e) => setGroupPassageField({ audioTranscript: e.target.value })}
                    placeholder={tr('Lời thoại hội thoại Nghe hiểu (dùng cho Quản trị viên duyệt và Trợ lý AI gợi ý câu hỏi)…')}
                  />
                </div>
              )}
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-rp-text">
                  {trf('2. Các câu hỏi gắn với đoạn/bài này ({0})', { 0: group.questions.length })}
                </h4>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  icon={Plus}
                  onClick={() => {
                    const nextIdx = group.questions.length;
                    setGroup((prev) => ({
                      ...prev,
                      questions: [...prev.questions, createBlankCanonicalQuestion(activeSkill, activeLevel)],
                    }));
                    setActiveGroupQuestionIdx(nextIdx);
                    setCollapsedGroupQuestions((prev) => ({ ...prev, [nextIdx]: false }));
                  }}
                >
                  {tr('Thêm câu hỏi trong nhóm')}
                </Button>
              </div>

              {group.questions.map((gq, qIdx) => {
                const isCollapsed = Boolean(collapsedGroupQuestions[qIdx]);
                return (
                  <div
                    key={qIdx}
                    onClick={() => setActiveGroupQuestionIdx(qIdx)}
                    className={cx(
                      'rounded-xl border p-3.5 transition-colors',
                      activeGroupQuestionIdx === qIdx
                        ? 'border-rp-brand-border bg-rp-surface'
                        : 'border-rp-line bg-rp-bg-2/50',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveGroupQuestionIdx(qIdx);
                          setCollapsedGroupQuestions((prev) => ({ ...prev, [qIdx]: !prev[qIdx] }));
                        }}
                        className="rp-focus flex min-w-0 flex-1 items-center gap-2 rounded-lg text-left"
                      >
                        <span className="shrink-0 text-xs font-bold text-rp-brand-strong">
                          {trf('Câu hỏi {0}', { 0: qIdx + 1 })}
                        </span>
                        {isCollapsed && (
                          <span className="rp-jp truncate text-xs text-rp-text-muted">
                            {gq.questionText?.trim() || tr('Chưa nhập nội dung câu hỏi')}
                          </span>
                        )}
                      </button>
                      <div className="flex shrink-0 items-center gap-1" onClick={(e) => e.stopPropagation()}>
                        <IconButton
                          icon={isCollapsed ? ChevronDown : ChevronUp}
                          size="xs"
                          variant="ghost"
                          label={isCollapsed ? tr('Mở rộng câu hỏi') : tr('Thu gọn câu hỏi')}
                          onClick={() => {
                            setActiveGroupQuestionIdx(qIdx);
                            setCollapsedGroupQuestions((prev) => ({ ...prev, [qIdx]: !prev[qIdx] }));
                          }}
                        />
                        {group.questions.length > 1 && (
                          <IconActionButton
                            kind="delete"
                            tone="danger"
                            tooltip="Xóa câu hỏi"
                            onClick={() =>
                              setGroup((prev) => ({ ...prev, questions: prev.questions.filter((_, i) => i !== qIdx) }))
                            }
                          />
                        )}
                      </div>
                    </div>
                    {!isCollapsed && (
                      <div className="mt-3">
                        {renderSingleQuestionFields(
                          gq,
                          (patch) => updateGroupQuestion(qIdx, patch),
                          (metaPatch) => updateGroupQuestion(qIdx, { skillMetadata: { ...(gq.skillMetadata || {}), ...metaPatch } }),
                          { showTopicField: true, groupKey: `grp-${qIdx}` },
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Footer Actions */}
        {!hideFooter && !isPublishedLocked && (
          <div className="flex flex-wrap justify-end gap-2 border-t border-rp-line pt-3">
            {onApplyLocal ? (
              <Button
                type="button"
                variant="primary"
                icon={Plus}
                onClick={() => validateAndEmit(onApplyLocal)}
              >
                {tr('Thêm vào phần thi')}
              </Button>
            ) : (
              <Button
                type="submit"
                variant="primary"
                icon={Send}
                loading={submittingDirect || submitGroup.isPending || submitQuestion.isPending}
              >
                {tr('Gửi duyệt')}
              </Button>
            )}
          </div>
        )}
      </div>
  );

  if (embedded) {
    return (
      <form id={formId} onSubmit={handleFormSubmit}>
        {editorBody}
      </form>
    );
  }

  return (
    <form id={formId} onSubmit={handleFormSubmit} className="space-y-4">
      <Card className="space-y-4">
        {editorBody}
      </Card>
    </form>
  );
}
