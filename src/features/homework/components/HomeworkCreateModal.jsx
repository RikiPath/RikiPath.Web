import { useMemo, useState } from 'react';
import {
  Banner,
  Button,
  Checkbox,
  Collapsible,
  DatePicker,
  Field,
  FileUpload,
  Input,
  Modal,
  OverlayCard,
  OverlayCardHeader,
  ProgressBar,
  Radio,
  Textarea,
  TimeInput,
  useUnsavedGuard,
} from '@/components/ui';
import { createCohortHomeworkWithFiles } from '@/features/cohorts/api/cohortApi';
import {
  HOMEWORK_ANSWER_GUIDE_MAX,
  HOMEWORK_ATTACHMENT_MAX_FILES,
  HOMEWORK_FILE_MAX_BYTES,
  HOMEWORK_FILE_TYPES,
  HOMEWORK_INSTRUCTIONS_MAX,
  filesFromClipboard,
} from '@/features/homework/utils/homeworkModel';
import { useLocale } from '@/locales/locale.js';

function toIsoWithVnOffset(dateKey, timeClock) {
  if (!dateKey || !/^\d{2}:\d{2}$/.test(timeClock || '')) return null;
  const parsed = new Date(`${dateKey}T${timeClock}:00+07:00`);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

/**
 * Mentor "Giao bài tập" (data-entry modal: white header, light-grey body, white cards, white footer).
 * The class is fixed by the caller. Content can be text, documents, or both. The đáp án is optional and private.
 * Everything is sent in one request, so a failed upload never leaves a half-created homework.
 */
export default function HomeworkCreateModal({
  open,
  onClose,
  cohortId,
  cohortName = '',
  learners = [],
  canAssign = true,
  assignBlockedReason = '',
  busy = false,
  onRun,
  onCreated,
}) {
  const { tr, trf } = useLocale();
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [dueTime, setDueTime] = useState('23:59');
  const [scopeMode, setScopeMode] = useState('common');
  const [selectedLearners, setSelectedLearners] = useState([]);
  const [instructions, setInstructions] = useState('');
  const [promptFiles, setPromptFiles] = useState([]);
  const [withAnswer, setWithAnswer] = useState(false);
  const [answerGuide, setAnswerGuide] = useState('');
  const [answerFiles, setAnswerFiles] = useState([]);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState(null);

  const learnerOptions = useMemo(() => learners.filter((l) => l?.learnerId), [learners]);
  const dirty = Boolean(open && (title.trim() || instructions.trim() || dueDate || selectedLearners.length
    || promptFiles.length || answerGuide.trim() || answerFiles.length));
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
    setInstructions('');
    setPromptFiles([]);
    setWithAnswer(false);
    setAnswerGuide('');
    setAnswerFiles([]);
    setError('');
    setProgress(null);
  };

  const requestClose = async () => {
    if (busy) return;
    if (dirty && !(await confirmLeave())) return;
    reset();
    onClose?.();
  };

  const hasContent = Boolean(instructions.trim() || promptFiles.length);
  const canSubmit = canAssign && title.trim() && dueDate && dueTime && hasContent
    && (scopeMode === 'common' || selectedLearners.length > 0);

  const addPasted = (setter, current) => (event) => {
    const pasted = filesFromClipboard(event);
    if (!pasted.length) return;
    event.preventDefault();
    setter([...current, ...pasted].slice(0, HOMEWORK_ATTACHMENT_MAX_FILES));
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
      const uploading = promptFiles.length + (withAnswer ? answerFiles.length : 0) > 0;
      if (uploading) setProgress(0);
      try {
        await createCohortHomeworkWithFiles(cohortId, {
          title: title.trim(),
          instructions: instructions.trim(),
          dueAt: isoDue,
          targetLearnerIds: scopeMode === 'selected' ? selectedLearners : [],
          answerGuide: withAnswer ? answerGuide.trim() : '',
          promptFiles,
          answerFiles: withAnswer ? answerFiles : [],
        }, { onProgress: uploading ? setProgress : undefined });
      } finally {
        setProgress(null);
      }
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
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_160px]">
            <Field label="Ngày hạn nộp" required>
              {({ id }) => (
                <DatePicker
                  id={id}
                  value={dueDate}
                  onChange={setDueDate}
                  disabled={busy}
                  placeholder={tr('Chọn ngày hạn nộp')}
                  aria-label={tr('Ngày hạn nộp')}
                  fullWidth
                />
              )}
            </Field>
            <Field label="Giờ hạn nộp" required>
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
                onPaste={addPasted(setPromptFiles, promptFiles)}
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
                disabled={busy}
                onPaste={addPasted(setPromptFiles, promptFiles)}
                onChange={(files) => setPromptFiles(files.slice(0, HOMEWORK_ATTACHMENT_MAX_FILES))}
              />
            )}
          </Field>

          <div className="space-y-3 border-t border-[var(--rp-drawer-inset-border)] pt-3">
            <Checkbox
              checked={withAnswer}
              disabled={busy}
              onChange={(e) => setWithAnswer(e.target.checked)}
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
                  disabled={busy}
                  onPaste={addPasted(setAnswerFiles, answerFiles)}
                  onChange={(files) => setAnswerFiles(files.slice(0, HOMEWORK_ATTACHMENT_MAX_FILES))}
                />
              </div>
            </Collapsible>
          </div>
        </OverlayCard>

        {progress != null && (
          <div className="rp-anim-fade space-y-1" role="status" aria-live="polite">
            <p className="m-0 text-xs font-semibold text-rp-text-2">{trf('Đang tải lên… {0}%', { 0: progress })}</p>
            <ProgressBar value={progress} max={100} size="sm" tone={progress >= 100 ? 'success' : 'brand'} label={tr('Tiến độ tải lên')} />
          </div>
        )}
      </form>
    </Modal>
  );
}
