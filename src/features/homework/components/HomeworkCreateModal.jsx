import { useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Banner,
  Button,
  Checkbox,
  Collapsible,
  CustomSelect,
  DatePicker,
  Field,
  FileUpload,
  Input,
  Modal,
  OverlayCard,
  OverlayCardHeader,
  Radio,
  Textarea,
  TimeInput,
  useUnsavedGuard,
} from '@/components/ui';
import {
  createCohortHomeworkWithFiles,
  discardHomeworkDraftFile,
  fetchHomeworkDraftBlob,
  fetchHomeworkDraftPreview,
  getHomeworkCatalog,
  getMentorLearnerSkillProfile,
  uploadHomeworkDraftFile,
} from '@/features/cohorts/api/cohortApi';
import HomeworkFileList from '@/features/homework/components/HomeworkFileList.jsx';
import { formatSkillLabel, normalizeSkillCode } from '@/features/cohorts/utils/skillLabels.js';
import {
  HOMEWORK_ANSWER_GUIDE_MAX,
  HOMEWORK_ATTACHMENT_MAX_FILES,
  HOMEWORK_FILE_MAX_BYTES,
  HOMEWORK_FILE_TYPES,
  HOMEWORK_INSTRUCTIONS_MAX,
  filesFromClipboard,
} from '@/features/homework/utils/homeworkModel';
import { useLocale } from '@/locales/locale.js';
import { toVnDateKey } from '@/features/scheduling/utils/calendarGeometry.js';

function toIsoWithVnOffset(dateKey, timeClock) {
  if (!dateKey || !/^\d{2}:\d{2}$/.test(timeClock || '')) return null;
  const parsed = new Date(`${dateKey}T${timeClock}:00+07:00`);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

/** True when the chosen VN date + time is not at least `bufferMs` after now (past or too soon). */
function isDueTooEarly(dateKey, timeClock, bufferMs = 0) {
  const iso = toIsoWithVnOffset(dateKey, timeClock);
  return Boolean(iso) && new Date(iso).getTime() <= Date.now() + bufferMs;
}

/**
 * Mentor "Giao bài tập" (data-entry modal: white header, light-grey body, white cards, white footer).
 * The class is fixed by the caller. Content can be text, documents, or both. The đáp án is optional and private.
 * Files are uploaded privately before submission so the Mentor can inspect them first.
 */
export default function HomeworkCreateModal({
  open,
  onClose,
  cohortId,
  cohortName = '',
  cohortLevel = '',
  learners = [],
  canAssign = true,
  assignBlockedReason = '',
  busy = false,
  onRun,
  onOpenPreview,
  onCreated,
}) {
  const { tr, trf } = useLocale();
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [dueTime, setDueTime] = useState('23:59');
  const [scopeMode, setScopeMode] = useState('common');
  const [selectedLearners, setSelectedLearners] = useState([]);
  const [selectedSkill, setSelectedSkill] = useState('');
  const [selectedLessonIds, setSelectedLessonIds] = useState([]);
  const [selectedExerciseIds, setSelectedExerciseIds] = useState([]);
  const [catalogPage, setCatalogPage] = useState(1);
  const [instructions, setInstructions] = useState('');
  const [promptFiles, setPromptFiles] = useState([]);
  const [withAnswer, setWithAnswer] = useState(false);
  const [answerGuide, setAnswerGuide] = useState('');
  const [answerFiles, setAnswerFiles] = useState([]);
  const [drafts, setDrafts] = useState([]);
  const [uploadingDrafts, setUploadingDrafts] = useState(false);
  const uploadInProgress = useRef(false);
  const [error, setError] = useState('');

  const learnerOptions = useMemo(() => learners.filter((l) => l?.learnerId), [learners]);
  const profileLearnerId = scopeMode === 'selected' && selectedLearners.length === 1 ? selectedLearners[0] : null;
  const profileQuery = useQuery({
    queryKey: ['homework', 'learner-skill-profile', cohortId, profileLearnerId],
    queryFn: () => getMentorLearnerSkillProfile(profileLearnerId, cohortId),
    enabled: Boolean(open && cohortId && profileLearnerId),
    staleTime: 60_000,
  });
  const skillEvidence = useMemo(() => {
    const profile = profileQuery.data;
    const inClass = profile?.inClassCompetency?.skills || [];
    const baseline = profile?.baselinePlacement?.skills || [];
    const source = inClass.length > 0 ? inClass : baseline.length > 0 ? baseline : profile?.skills || [];
    return source.map((item) => ({
      code: normalizeSkillCode(item.skillCode || item.skill || item.skillLabel),
      label: item.skillLabel || item.skill || item.skillCode,
      score: item.averageScorePercent ?? item.scorePercent ?? null,
      samples: item.sampleCount ?? item.totalCount ?? 0,
    })).filter((item) => item.code && item.score !== null && Number.isFinite(Number(item.score)) && item.samples > 0)
      .sort((a, b) => Number(a.score) - Number(b.score));
  }, [profileQuery.data]);
  const catalogQuery = useQuery({
    queryKey: ['homework', 'catalog', cohortLevel, selectedSkill, catalogPage],
    queryFn: () => getHomeworkCatalog({ level: cohortLevel, skill: selectedSkill || undefined, page: catalogPage }),
    enabled: Boolean(open && cohortLevel),
    staleTime: 60_000,
  });
  const catalogItems = Array.isArray(catalogQuery.data) ? catalogQuery.data : [];
  const toggleId = (setter, id) => setter((current) => current.includes(id)
    ? current.filter((value) => value !== id)
    : current.length < 30 ? [...current, id] : current);
  const dirty = Boolean(open && (title.trim() || instructions.trim() || dueDate || selectedLearners.length
    || selectedLessonIds.length || selectedExerciseIds.length || promptFiles.length || answerGuide.trim() || answerFiles.length));
  const { confirmLeave } = useUnsavedGuard(dirty, {
    title: 'Bỏ bài tập đang soạn?',
    description: 'Nội dung bài tập chưa được giao sẽ không được lưu lại.',
    confirmLabel: 'Bỏ bài tập',
  });

  const reset = () => {
    setTitle('');
    setDueDate('');
    setDueTime('23:59');
    setScopeMode('common');
    setSelectedLearners([]);
    setSelectedSkill('');
    setSelectedLessonIds([]);
    setSelectedExerciseIds([]);
    setCatalogPage(1);
    setInstructions('');
    setPromptFiles([]);
    setWithAnswer(false);
    setAnswerGuide('');
    setAnswerFiles([]);
    setDrafts([]);
    setError('');
  };

  const requestClose = async () => {
    if (busy || uploadingDrafts) return;
    if (dirty && !(await confirmLeave())) return;
    await Promise.allSettled(drafts.map((draft) => discardHomeworkDraftFile(draft.token, draft.kind)));
    reset();
    onClose?.();
  };

  const hasContent = Boolean(instructions.trim() || promptFiles.length || selectedLessonIds.length || selectedExerciseIds.length);
  const allFilesReady = [...promptFiles, ...(withAnswer ? answerFiles : [])]
    .every((file) => drafts.some((draft) => draft.file === file));
  const canSubmit = canAssign && !uploadingDrafts && allFilesReady && title.trim() && dueDate && dueTime && hasContent
    && (scopeMode === 'common' || selectedLearners.length > 0);

  const handleFilesChanged = async (kind, nextFiles) => {
    if (busy || uploadInProgress.current) return;
    const current = kind === 'Prompt' ? promptFiles : answerFiles;
    const setFiles = kind === 'Prompt' ? setPromptFiles : setAnswerFiles;
    const removed = drafts.filter((draft) => draft.kind === kind && !nextFiles.includes(draft.file));
    setFiles(nextFiles);
    if (removed.length) {
      setDrafts((previous) => previous.filter((draft) => !removed.includes(draft)));
      void Promise.allSettled(removed.map((draft) => discardHomeworkDraftFile(draft.token, kind)));
    }
    const added = nextFiles.filter((file) => !current.includes(file));
    if (!added.length) return;
    uploadInProgress.current = true;
    setUploadingDrafts(true);
    setError('');
    try {
      for (const file of added) {
        try {
          const uploaded = await uploadHomeworkDraftFile(file, kind);
          setDrafts((previous) => [...previous, { ...uploaded, file, kind, key: uploaded.token }]);
        } catch (uploadError) {
          setError(uploadError?.message || 'Chưa tải được tài liệu. Hãy thử lại.');
          setFiles((previous) => previous.filter((item) => item !== file));
        }
      }
    } finally {
      uploadInProgress.current = false;
      setUploadingDrafts(false);
    }
  };

  const addPasted = (kind, current) => (event) => {
    const pasted = filesFromClipboard(event);
    if (!pasted.length) return;
    event.preventDefault();
    void handleFilesChanged(kind, [...current, ...pasted].slice(0, HOMEWORK_ATTACHMENT_MAX_FILES));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!canAssign) return setError(assignBlockedReason || 'Chưa đủ điều kiện giao bài tập cho lớp hiện tại.');
    if (!title.trim()) return setError('Hãy nhập tiêu đề bài tập.');
    const isoDue = toIsoWithVnOffset(dueDate, dueTime);
    if (!isoDue) return setError('Hãy chọn ngày và giờ hạn nộp.');
    if (new Date(isoDue).getTime() <= Date.now()) return setError('Hạn nộp phải là thời điểm trong tương lai (giờ Việt Nam UTC+7).');
    if (scopeMode === 'selected' && selectedLearners.length === 0) return setError('Chọn ít nhất một học viên nhận bài.');
    if (!hasContent) return setError('Hãy nhập nội dung đề bài hoặc đính kèm ít nhất một tài liệu.');
    setError('');
    const selectedLearnerName = selectedLearners.length === 1
      ? learnerOptions.find((learner) => learner.learnerId === selectedLearners[0])?.learnerName?.trim()
      : '';
    const successMessage = scopeMode !== 'selected'
      ? tr('Đã giao bài tập cho toàn bộ lớp.')
      : selectedLearners.length === 1
        ? selectedLearnerName
          ? trf('Đã giao bài tập cho học viên {0}.', { 0: selectedLearnerName })
          : tr('Đã giao bài tập cho học viên đã chọn.')
        : trf('Đã giao bài tập cho {0} học viên đã chọn.', { 0: selectedLearners.length });
    await onRun(async () => {
      await createCohortHomeworkWithFiles(cohortId, {
        title: title.trim(),
        instructions: instructions.trim(),
        dueAt: isoDue,
        targetLearnerIds: scopeMode === 'selected' ? selectedLearners : [],
        lessonIds: selectedLessonIds,
        practiceExerciseIds: selectedExerciseIds,
        answerGuide: withAnswer ? answerGuide.trim() : '',
        promptDraftTokens: drafts.filter((draft) => draft.kind === 'Prompt').map((draft) => draft.token),
        answerDraftTokens: withAnswer ? drafts.filter((draft) => draft.kind === 'AnswerKey').map((draft) => draft.token) : [],
      });
      reset();
      onCreated?.();
    }, successMessage).catch((err) => {
      // onRun already showed the toast; also keep the reason inside the modal. The form keeps all text and files for a retry.
      setError(err?.message || 'Chưa giao được bài tập. Hãy thử lại.');
    });
  };

  return (
    <Modal
      open={open}
      onClose={requestClose}
      title="Giao bài tập"
      description={cohortName || ''}
      size="lg"
      footer={(
        <>
          <Button variant="secondary" onClick={requestClose} disabled={busy}>{tr('Hủy')}</Button>
          <Button type="submit" form="mentor-create-homework-form" variant="primary" loading={busy} disabled={!canSubmit}>
            {tr('Giao bài tập')}
          </Button>
        </>
      )}
    >
      <form id="mentor-create-homework-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && <Banner tone="danger">{tr(error)}</Banner>}

        <OverlayCard className="space-y-4">
          <OverlayCardHeader title="Thông tin bài tập" />
          <Field label="Tiêu đề bài tập" required>
            {({ id }) => (
              <Input
                id={id}
                disabled={busy}
                maxLength={300}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={tr('Ví dụ: Luyện viết Kanji bài 5')}
              />
            )}
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Ngày hạn nộp" required>
              {({ id }) => (
                <DatePicker
                  id={id}
                  value={dueDate}
                  onChange={setDueDate}
                  min={toVnDateKey(new Date())}
                  disabled={busy}
                  placeholder={tr('Chọn ngày hạn nộp')}
                  aria-label={tr('Ngày hạn nộp')}
                  fullWidth
                />
              )}
            </Field>
            <Field label="Giờ hạn nộp" required error={isDueTooEarly(dueDate, dueTime) ? 'Giờ này đã qua, hãy chọn giờ muộn hơn.' : undefined}>
              {({ id }) => (
                <TimeInput
                  id={id}
                  value={dueTime}
                  onChange={(e) => setDueTime(e.target.value)}
                  disabled={busy}
                  step={900}
                  aria-label={tr('Giờ hạn nộp')}
                />
              )}
            </Field>
          </div>
          <div className="space-y-2">
            <p className="m-0 pb-1 text-[13px] font-semibold text-rp-text">{tr('Đối tượng nhận bài')}</p>
            <div className="flex flex-wrap gap-x-5 gap-y-2" role="radiogroup" aria-label={tr('Đối tượng nhận bài')}>
              <Radio name="homework-scope" checked={scopeMode === 'common'} onChange={() => setScopeMode('common')} label="Toàn bộ lớp" />
              <Radio
                name="homework-scope"
                checked={scopeMode === 'selected'}
                disabled={learnerOptions.length === 0}
                onChange={() => setScopeMode('selected')}
                label="Học viên được chọn"
              />
            </div>
            <Collapsible open={scopeMode === 'selected'}>
              <div className="rp-overlay-inset mt-1 space-y-2 p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="m-0 text-xs font-semibold text-rp-text-2">
                    {tr('Chọn học viên nhận bài')} · {selectedLearners.length}/{learnerOptions.length}
                  </p>
                  {learnerOptions.length > 1 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setSelectedLearners(selectedLearners.length === learnerOptions.length ? [] : learnerOptions.map((l) => l.learnerId))}
                    >
                      {selectedLearners.length === learnerOptions.length ? tr('Bỏ chọn tất cả') : tr('Chọn tất cả')}
                    </Button>
                  )}
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {learnerOptions.map((l) => (
                    <Checkbox
                      key={l.learnerId}
                      checked={selectedLearners.includes(l.learnerId)}
                      onChange={() => setSelectedLearners((cur) => (cur.includes(l.learnerId) ? cur.filter((x) => x !== l.learnerId) : [...cur, l.learnerId]))}
                      label={l.learnerName || tr('Học viên')}
                    />
                  ))}
                </div>
              </div>
            </Collapsible>
          </div>
        </OverlayCard>

        <OverlayCard className="space-y-3">
          <OverlayCardHeader title={tr('Bài học và bài luyện tập')} description={tr('Chọn nội dung phù hợp với kỹ năng đã đánh giá; Giáo viên có thể kết hợp thêm đề bài riêng.')} />
          {profileLearnerId && profileQuery.isPending && <p className="m-0 text-sm text-rp-text-2" role="status">{tr('Đang tải năng lực của học viên…')}</p>}
          {profileLearnerId && profileQuery.isError && <Banner tone="warning">{tr('Chưa tải được năng lực học viên. Bạn vẫn có thể chọn bài học theo cấp độ lớp.')}</Banner>}
          {profileLearnerId && profileQuery.isSuccess && skillEvidence.length > 0 && (
            <div className="space-y-2">
              <p className="m-0 text-sm font-semibold text-rp-text">{tr('Kỹ năng cần ưu tiên của học viên')}</p>
              <div className="flex flex-wrap gap-2">
                {skillEvidence.map((item) => (
                  <Button
                    key={item.code}
                    type="button"
                    size="sm"
                    variant={selectedSkill === item.code ? 'sakura-outline' : 'outline'}
                    disabled={busy}
                    onClick={() => { setSelectedSkill(item.code); setCatalogPage(1); }}
                  >
                    {formatSkillLabel(item.label, tr)} · {Math.round(Number(item.score))}%
                  </Button>
                ))}
              </div>
              <p className="m-0 text-xs text-rp-text-2">{tr('Điểm thấp hơn được xếp trước. Giáo viên quyết định nội dung giao cho học viên.')}</p>
            </div>
          )}
          {profileLearnerId && profileQuery.isSuccess && skillEvidence.length === 0 && (
            <p className="m-0 text-sm text-rp-text-2">{tr('Chưa có đủ kết quả đánh giá theo kỹ năng; hãy chọn bài học theo cấp độ lớp.')}</p>
          )}
          <Field label={tr('Lọc theo kỹ năng')}>
            <CustomSelect
              value={selectedSkill}
              onChange={(value) => { setSelectedSkill(value); setCatalogPage(1); }}
              options={[
                { value: '', label: tr('Tất cả kỹ năng') },
                ...['vocabulary', 'kanji', 'grammar', 'reading', 'listening', 'writing', 'speaking'].map((code) => ({ value: code, label: formatSkillLabel(code, tr) })),
              ]}
              disabled={busy || !cohortLevel}
            />
          </Field>
          {!cohortLevel && <Banner tone="warning">{tr('Lớp chưa có cấp độ để tìm bài học phù hợp.')}</Banner>}
          {catalogQuery.isPending && cohortLevel && <p className="m-0 text-sm text-rp-text-2" role="status">{tr('Đang tải bài học…')}</p>}
          {catalogQuery.isError && <Banner tone="warning">{tr('Chưa tải được danh sách bài học. Hãy thử lại sau.')}</Banner>}
          {catalogQuery.isSuccess && catalogItems.length === 0 && (
            <p className="m-0 text-sm text-rp-text-2">{tr('Chưa có bài học phù hợp với bộ lọc này.')}</p>
          )}
          {catalogQuery.isSuccess && catalogItems.length > 0 && (
            <div className="max-h-64 space-y-2 overflow-y-auto rounded-rp-input border border-rp-line p-3">
              {catalogItems.map(({ lesson, exercises = [] }) => (
                <div key={lesson.id} className="space-y-2 border-b border-rp-line pb-2 last:border-0 last:pb-0">
                  <Checkbox
                    checked={selectedLessonIds.includes(lesson.id)}
                    disabled={busy}
                    onChange={() => toggleId(setSelectedLessonIds, lesson.id)}
                    label={lesson.title}
                    description={`${formatSkillLabel(lesson.skill, tr)} · ${lesson.level}`}
                  />
                  {exercises.length > 0 && <div className="ml-6 flex flex-wrap gap-2">
                    {exercises.map((exercise) => (
                      <Checkbox
                        key={exercise.id}
                        checked={selectedExerciseIds.includes(exercise.id)}
                        disabled={busy}
                        onChange={() => toggleId(setSelectedExerciseIds, exercise.id)}
                        label={exercise.title}
                      />
                    ))}
                  </div>}
                </div>
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="m-0 text-xs text-rp-text-2">
              {trf('Đã chọn {0} bài học, {1} bài luyện tập.', { 0: selectedLessonIds.length, 1: selectedExerciseIds.length })}
            </p>
            <div className="flex gap-2">
              <Button type="button" variant="ghost" size="sm" disabled={catalogPage <= 1 || busy} onClick={() => setCatalogPage((page) => page - 1)}>{tr('Trước')}</Button>
              <Button type="button" variant="ghost" size="sm" disabled={catalogItems.length < 20 || busy} onClick={() => setCatalogPage((page) => page + 1)}>{tr('Sau')}</Button>
            </div>
          </div>
        </OverlayCard>

        <OverlayCard className="space-y-4">
          <OverlayCardHeader title="Nội dung bài tập" description="Nhập đề bài, đính kèm tài liệu có sẵn hoặc kết hợp cả hai." />
          <Field label="Nội dung và hướng dẫn làm bài" counter={`${instructions.trim().length} / ${HOMEWORK_INSTRUCTIONS_MAX}`}>
            {({ id }) => (
              <Textarea
                id={id}
                rows={3}
                lang="ja"
                disabled={busy}
                maxLength={HOMEWORK_INSTRUCTIONS_MAX}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                onPaste={addPasted('Prompt', promptFiles)}
                placeholder={tr('Nêu yêu cầu, phạm vi kiến thức và cách trình bày bài làm…')}
              />
            )}
          </Field>
          <Field
            label="Tài liệu đề bài"
            hint={trf('PDF, Word (DOCX), JPG hoặc PNG · mỗi tệp tối đa 10 MB · tối đa {0} tệp.', { 0: HOMEWORK_ATTACHMENT_MAX_FILES })}
          >
            {() => (
              <FileUpload
                compact
                multiple
                label="Kéo thả, chọn hoặc dán tài liệu đề bài"
                accept={HOMEWORK_FILE_TYPES}
                maxBytes={HOMEWORK_FILE_MAX_BYTES}
                files={promptFiles}
                disabled={busy || uploadingDrafts}
                onPaste={addPasted('Prompt', promptFiles)}
                onChange={(files) => { void handleFilesChanged('Prompt', files.slice(0, HOMEWORK_ATTACHMENT_MAX_FILES)); }}
              />
            )}
          </Field>
          {drafts.some((draft) => draft.kind === 'Prompt') && (
            <div className="space-y-2">
              <p className="m-0 text-xs font-semibold text-rp-text-2">{tr('Xem lại tài liệu trước khi giao bài')}</p>
              <HomeworkFileList
                files={drafts.filter((draft) => draft.kind === 'Prompt')}
                fetchBlob={(draft) => fetchHomeworkDraftBlob(draft.token, draft.kind)}
                fetchPreview={(draft) => fetchHomeworkDraftPreview(draft.token, draft.kind)}
                onOpenPreview={onOpenPreview}
                onRemove={(draft) => { void handleFilesChanged('Prompt', promptFiles.filter((file) => file !== draft.file)); }}
                disabled={busy || uploadingDrafts}
              />
            </div>
          )}

          <div className="space-y-3 border-t border-[var(--rp-drawer-inset-border)] pt-3">
            <Checkbox
              checked={withAnswer}
              disabled={busy || uploadingDrafts}
              onChange={(e) => {
                setWithAnswer(e.target.checked);
                if (!e.target.checked) void handleFilesChanged('AnswerKey', []);
              }}
              label="Bổ sung đáp án / hướng dẫn chấm"
              description="Chỉ Giáo viên xem khi chấm bài; học viên không bao giờ thấy."
            />
            <Collapsible open={withAnswer}>
              <div className="space-y-3 pt-1">
                <Field label="Đáp án hoặc hướng dẫn chấm" counter={`${answerGuide.trim().length} / ${HOMEWORK_ANSWER_GUIDE_MAX}`}>
                  {({ id }) => (
                    <Textarea
                      id={id}
                      rows={3}
                      lang="ja"
                      disabled={busy}
                      maxLength={HOMEWORK_ANSWER_GUIDE_MAX}
                      value={answerGuide}
                      onChange={(e) => setAnswerGuide(e.target.value)}
                      placeholder={tr('Ví dụ: Câu 1: に · Câu 2: を… hoặc tiêu chí chấm từng phần.')}
                    />
                  )}
                </Field>
                <FileUpload
                  compact
                  multiple
                  label="Kéo thả hoặc chọn tài liệu đáp án"
                  accept={HOMEWORK_FILE_TYPES}
                  maxBytes={HOMEWORK_FILE_MAX_BYTES}
                  files={answerFiles}
                  disabled={busy || uploadingDrafts}
                  onPaste={addPasted('AnswerKey', answerFiles)}
                  onChange={(files) => { void handleFilesChanged('AnswerKey', files.slice(0, HOMEWORK_ATTACHMENT_MAX_FILES)); }}
                />
                {drafts.some((draft) => draft.kind === 'AnswerKey') && (
                  <HomeworkFileList
                    files={drafts.filter((draft) => draft.kind === 'AnswerKey')}
                    fetchBlob={(draft) => fetchHomeworkDraftBlob(draft.token, draft.kind)}
                    fetchPreview={(draft) => fetchHomeworkDraftPreview(draft.token, draft.kind)}
                    onOpenPreview={onOpenPreview}
                    onRemove={(draft) => { void handleFilesChanged('AnswerKey', answerFiles.filter((file) => file !== draft.file)); }}
                    disabled={busy || uploadingDrafts}
                  />
                )}
              </div>
            </Collapsible>
          </div>
        </OverlayCard>

        {uploadingDrafts && <p className="m-0 text-xs text-rp-text-2" role="status">{tr('Đang lưu tài liệu để xem trước…')}</p>}
      </form>
    </Modal>
  );
}
