import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { CalendarClock, CircleCheck, ClipboardList, ExternalLink, Eye, FileCheck2, FileText, GraduationCap, PenLine } from 'lucide-react';
import {
  Badge,
  Banner,
  Button,
  Card,
  Field,
  FileUpload,
  Modal,
  OverlayCard,
  OverlayCardHeader,
  ProgressBar,
  Radio,
  SegmentedControl,
  Textarea,
  cx,
} from '@/components/ui';
import {
  fetchHomeworkAttachmentBlob,
  fetchHomeworkAttachmentPreview,
  fetchHomeworkScanBlob,
  fetchHomeworkSubmissionFileBlob,
  submitHomeworkAnswers,
  submitHomeworkAudio,
  submitHomeworkFiles,
  submitHomeworkText,
} from '@/features/cohorts/api/cohortApi';
import HomeworkFileList from '@/features/homework/components/HomeworkFileList.jsx';
import HomeworkSubmissionView from '@/features/homework/components/HomeworkSubmissionView.jsx';
import HomeworkQuestionReviews from '@/features/homework/components/HomeworkQuestionReviews.jsx';
import { invalidateSidebarCounters } from '@/features/sidebar-counters/api/sidebarCountersApi.js';
import { syncHomeworkNotificationState } from '@/features/notifications/hooks/useNotification.js';
import {
  HOMEWORK_AUDIO_MAX_BYTES,
  HOMEWORK_AUDIO_TYPES,
  HOMEWORK_FILE_MAX_BYTES,
  HOMEWORK_FILE_TYPES,
  HOMEWORK_SUBMISSION_MAX_FILES,
  SUBMISSION_STATUS_META,
  canLearnerSubmitHomework,
  filesFromClipboard,
  formatHomeworkScore,
  isLegacyQuizHomework,
  isLegacySpeakingHomework,
  scoreTo10,
  submissionFilesOf,
  submissionStatusOf,
} from '@/features/homework/utils/homeworkModel';
import { formatVnDateTime } from '@/utils/vnDateTime.js';
import { formatDate, formatTime24 } from '@/utils/dateTimeFormat.js';
import { useNow } from '@/hooks/useNow.js';
import { useLocale } from '@/locales/locale.js';

const fmt = (v) => (v ? formatVnDateTime(v, '—') : '—');
// Cards use the 24-hour business format HH:mm - dd/MM/yyyy (Vietnam time).
const fmt24 = (v) => (v && formatDate(v) ? `${formatTime24(v)} - ${formatDate(v)}` : '—');
const ANSWER_MODES = [
  { value: 'text', label: 'Nhập bài làm' },
  { value: 'files', label: 'Tải ảnh / tệp' },
];

/** Private blob of one submitted file (multi-file submissions or the legacy single scan). */
const fetchWorkFile = (item, file, download) => (file.legacy
  ? fetchHomeworkScanBlob(item.id, { download })
  : fetchHomeworkSubmissionFileBlob(item.id, file.key, { download }));

/**
 * Learner homework (Sidebar › Bài tập về nhà and Class Workspace › Bài tập share it; only the scope differs).
 * One detail modal: Đề bài + Bài làm của bạn (typed answer or photos/files). Only published results are shown.
 */
export default function LearnerHomeworkList({ items = [], showCohortName = false, cohortMap = null, busy = false, onRun, onOpenPreview,
  focusAssignmentId = null, focusAssignmentGroupKey = null, dense = false }) {
  const { tr, trf } = useLocale();
  const nowMs = useNow();
  const queryClient = useQueryClient();
  const focusKey = focusAssignmentId
    ? `id:${focusAssignmentId}`
    : focusAssignmentGroupKey ? `group:${focusAssignmentGroupKey}` : null;
  const [activeId, setActiveId] = useState(null);
  const [dismissedFocusKey, setDismissedFocusKey] = useState(null);
  const [editing, setEditing] = useState(false);
  const [drafts, setDrafts] = useState({});
  const [progress, setProgress] = useState(null);
  const deepLinkedItem = focusKey && dismissedFocusKey !== focusKey
    ? items.find((item) => focusAssignmentId
      ? Number(item.id) === Number(focusAssignmentId)
      : String(item.cohortAssignmentGroupKey || '').toLowerCase() === String(focusAssignmentGroupKey).toLowerCase()) || null
    : null;
  const activeItem = activeId != null
    ? items.find((item) => Number(item.id) === Number(activeId)) || null
    : deepLinkedItem;
  const statusId = activeItem ? submissionStatusOf(activeItem, nowMs) : null;
  const canSubmit = canLearnerSubmitHomework(activeItem, nowMs);
  const isQuiz = isLegacyQuizHomework(activeItem);
  const isSpeaking = isLegacySpeakingHomework(activeItem);
  const questions = isQuiz ? activeItem.questions : [];
  const existingFiles = activeItem?.submission?.files || [];
  const draft = (activeItem && drafts[activeItem.id]) || {
    mode: existingFiles.length || activeItem?.submission?.hasScan ? 'files' : 'text',
    text: activeItem?.submission?.textContent || '',
    files: [],
    audio: [],
    answers: activeItem?.submission?.selectedOptions || [],
    keepKeys: existingFiles.map((f) => f.key),
  };
  const setDraft = (patch) => activeItem && setDrafts((cur) => ({ ...cur, [activeItem.id]: { ...draft, ...patch } }));
  const keptFiles = existingFiles.filter((f) => draft.keepKeys.includes(f.key));
  const fileSlots = Math.max(0, HOMEWORK_SUBMISSION_MAX_FILES - keptFiles.length);
  const hasAttachedExercises = (activeItem?.exercises?.length || 0) > 0;
  const hasPayload = isQuiz
    ? questions.every((_, i) => Number.isInteger(draft.answers?.[i]))
    : isSpeaking
      ? draft.audio.length > 0
      : Boolean(draft.text.trim() || draft.files.length || keptFiles.length || activeItem?.submission?.hasScan || hasAttachedExercises);
  // Show the editor for a new submission, or when the learner chose to edit before the deadline.
  const showEditor = canSubmit && (!activeItem?.submission || editing);

  const open = (item) => {
    setActiveId(item.id);
    setEditing(false);
  };
  const close = () => {
    if (busy) return;
    setActiveId(null);
    setDismissedFocusKey(focusKey);
    setEditing(false);
    setProgress(null);
  };

  const onPasteFiles = (event) => {
    const pasted = filesFromClipboard(event);
    if (!pasted.length) return;
    event.preventDefault();
    setDraft({ mode: 'files', files: [...draft.files, ...pasted].slice(0, fileSlots) });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!activeItem || !canSubmit || !hasPayload || busy) return;
    const target = activeItem;
    try {
      await onRun(async () => {
        if (isQuiz) {
          await submitHomeworkAnswers(target.id, draft.answers);
        } else if (isSpeaking) {
          setProgress(0);
          await submitHomeworkAudio(target.id, draft.audio[0], { onProgress: setProgress });
        } else {
          // Both answer modes are kept: typed text and files are submitted together if the learner used both.
          if (draft.files.length) setProgress(0);
          if (!draft.text.trim() && !draft.files.length && !keptFiles.length) {
            await submitHomeworkText(target.id, { textContent: null, fileUrl: null });
          } else {
            await submitHomeworkFiles(target.id, {
              files: draft.files,
              textContent: draft.text.trim(),
              keepFileKeys: draft.keepKeys,
            }, { onProgress: setProgress });
          }
        }
        await invalidateSidebarCounters(queryClient);
        syncHomeworkNotificationState();
        // Only after the Backend confirmed: drop the local draft and show the saved submission.
        setDrafts((cur) => {
          const copy = { ...cur };
          delete copy[target.id];
          return copy;
        });
        setEditing(false);
      }, target.submission ? 'Đã cập nhật bài nộp.' : 'Đã nộp bài thành công.');
    } catch {
      // Toast/banner already shown by onRun; text and files stay so the learner can retry.
    } finally {
      setProgress(null);
    }
  };

  const grade = activeItem?.publishedGrade;
  const promptFiles = activeItem?.attachments || [];
  const hasPrompt = Boolean(activeItem?.instructions || promptFiles.length || activeItem?.lessons?.length || activeItem?.exercises?.length);

  return (
    <>
      {/* Card grid: 1 / 2 / 3 columns by the real workspace width (container query, follows the sidebar), never one
          card stretched across the whole row. Footers line up because every card is a full-height flex column. */}
      <div className="@container">
        <ul className="m-0 grid list-none grid-cols-1 content-start items-stretch gap-3 p-0 @[640px]:grid-cols-2 @[980px]:grid-cols-3">
          {items.map((item) => {
            const itemStatus = submissionStatusOf(item, nowMs);
            const meta = SUBMISSION_STATUS_META[itemStatus];
            const cohortMeta = item.cohortId && cohortMap ? cohortMap.get(item.cohortId) : null;
            const cohortName = cohortMeta?.name || item.cohortName;
            const courseId = item.studyCourseId || cohortMeta?.courseId;
            const graded = itemStatus === 'graded';
            // Learner payloads never contain answer keys; only đề bài documents are linked on the card.
            const prompt = (Array.isArray(item.attachments) ? item.attachments : []).filter((f) => f.kind !== 'AnswerKey');
            const work = submissionFilesOf(item);
            const score10 = graded ? scoreTo10(item.publishedGrade?.score) : null;
            const cta = {
              notSubmitted: item.classCompleted
                ? { label: 'Xem đề bài', variant: 'outline', icon: Eye }
                : { label: 'Làm bài', variant: 'primary', icon: PenLine },
              submitted: { label: 'Xem bài đã nộp', variant: 'outline', icon: Eye },
              graded: { label: 'Xem chi tiết', variant: 'outline', icon: Eye },
              overdue: { label: 'Xem đề bài', variant: 'outline', icon: Eye },
            }[itemStatus];
            const ctaButton = (
              <Button variant={cta.variant} size="sm" icon={cta.icon} disabled={busy} onClick={() => open(item)}>
                {tr(cta.label)}
              </Button>
            );
            return (
              <li key={item.id} className="rp-anim-fade min-w-0">
                <Card
                  density={dense ? 'compact' : undefined}
                  className={cx(
                    'flex h-full flex-col transition-[box-shadow,border-color] duration-200 hover:border-rp-brand-border/70 hover:shadow-rp-sm motion-reduce:transition-none',
                    dense ? 'gap-3' : 'gap-4',
                  )}
                >
                  {/* Icon + title on one row, status badge on the right. */}
                  <div className="flex items-start gap-3">
                    <span aria-hidden="true" className={cx('flex shrink-0 items-center justify-center rounded-xl bg-rp-brand-tint text-rp-brand-strong', dense ? 'h-9 w-9' : 'h-10 w-10')}>
                      <ClipboardList className={dense ? 'h-[18px] w-[18px]' : 'h-5 w-5'} />
                    </span>
                    <h3 className={cx('m-0 min-w-0 flex-1 self-center break-words font-semibold leading-snug text-rp-text', dense ? 'line-clamp-1 text-[15px]' : 'line-clamp-2 text-base')} title={item.title}>
                      {item.title}
                    </h3>
                    <Badge tone={meta.tone} size="sm" icon={false} className="shrink-0">{tr(meta.label)}</Badge>
                  </div>
                  <div className={cx('min-w-0 flex-1', dense ? 'space-y-2' : 'space-y-3')}>
                    {showCohortName && cohortName && (
                      <p className="m-0 flex min-w-0 items-center gap-2 text-sm font-medium text-rp-text">
                        <GraduationCap aria-hidden="true" className="h-4 w-4 shrink-0 text-rp-text-muted" />
                        {courseId ? (
                          <Link to={`/my-courses/${courseId}?section=homework`} className="rp-focus min-w-0 truncate rounded hover:text-rp-brand-strong" title={cohortName}>
                            {cohortName}
                          </Link>
                        ) : <span className="min-w-0 truncate" title={cohortName}>{cohortName}</span>}
                      </p>
                    )}
                    {/* Đề bài document: the first file opens the shared preview; "+n" opens the detail with every file. */}
                    {prompt.length > 0 && (
                      <p className="m-0 flex min-w-0 items-center gap-2 text-[13.5px]">
                        <FileText aria-hidden="true" className="h-4 w-4 shrink-0 text-rp-brand" />
                        <button
                          type="button"
                          title={prompt[0].fileName}
                          className="rp-link rp-focus min-w-0 truncate text-left font-semibold"
                          onClick={() => onOpenPreview?.({
                            key: `hwa:${item.id}:${prompt[0].key}`,
                            name: prompt[0].fileName,
                            contentType: prompt[0].contentType,
                            fetchBlob: () => fetchHomeworkAttachmentBlob(item.id, prompt[0].key, { download: false }),
                            fetchDownloadBlob: () => fetchHomeworkAttachmentBlob(item.id, prompt[0].key, { download: true }),
                          })}
                        >
                          {prompt[0].fileName}
                        </button>
                        {prompt.length > 1 && (
                          <button
                            type="button"
                            className="rp-focus shrink-0 rounded-full border border-rp-line px-2 text-[11.5px] font-semibold tabular-nums text-rp-text-2 transition-colors hover:border-rp-brand-border hover:text-rp-brand-strong"
                            aria-label={trf('Xem {0} tài liệu bài tập', { 0: prompt.length })}
                            onClick={() => open(item)}
                          >
                            +{prompt.length - 1}
                          </button>
                        )}
                      </p>
                    )}
                    {/* The learner's own submitted work (Đã nộp / Đã chấm): first file opens the preview, "+n" or typed
                        work opens the detail modal. */}
                    {item.submission && (
                      <p className="m-0 flex min-w-0 items-center gap-2 text-[13.5px]">
                        <FileCheck2 aria-hidden="true" className="h-4 w-4 shrink-0 text-rp-success" />
                        {work.length > 0 ? (
                          <>
                            <button
                              type="button"
                              title={work[0].fileName}
                              className="rp-link rp-focus min-w-0 truncate text-left font-semibold"
                              onClick={() => onOpenPreview?.({
                                key: `hws:${item.id}:${work[0].key}`,
                                name: work[0].fileName,
                                contentType: work[0].contentType,
                                fetchBlob: () => fetchWorkFile(item, work[0], false),
                                fetchDownloadBlob: () => fetchWorkFile(item, work[0], true),
                              })}
                            >
                              {work[0].fileName}
                            </button>
                            {work.length > 1 && (
                              <button
                                type="button"
                                className="rp-focus shrink-0 rounded-full border border-rp-line px-2 text-[11.5px] font-semibold tabular-nums text-rp-text-2 transition-colors hover:border-rp-brand-border hover:text-rp-brand-strong"
                                aria-label={trf('Xem {0} tệp bài làm', { 0: work.length })}
                                onClick={() => open(item)}
                              >
                                +{work.length - 1}
                              </button>
                            )}
                          </>
                        ) : (
                          <button type="button" className="rp-link rp-focus min-w-0 truncate text-left font-semibold" onClick={() => open(item)}>
                            {tr('Xem bài làm của bạn')}
                          </button>
                        )}
                      </p>
                    )}
                    <div className="space-y-1.5">
                      <p className={cx('m-0 flex items-center gap-2 text-[13.5px] tabular-nums text-rp-text-2', itemStatus === 'overdue' && 'font-semibold text-rp-danger')}>
                        <CalendarClock aria-hidden="true" className="h-4 w-4 shrink-0 text-rp-text-muted" />
                        {trf('Hạn nộp: {0}', { 0: fmt24(item.dueAt) })}
                      </p>
                      {item.submission && (
                        <p className="m-0 flex items-center gap-2 text-[13.5px] tabular-nums text-rp-text-2">
                          <CircleCheck aria-hidden="true" className="h-4 w-4 shrink-0 text-rp-text-muted" />
                          {trf('Đã nộp: {0}', { 0: fmt24(item.submission.submittedAt) })}
                        </p>
                      )}
                    </div>
                  </div>
                  {/* Graded: "Xem chi tiết" left, official score right. Other statuses: only their CTA on the right. */}
                  <div className={cx('flex min-h-[44px] items-center gap-3 border-t border-rp-line', dense ? 'pt-3' : 'pt-4', graded ? 'justify-between' : 'justify-end')}>
                    {ctaButton}
                    {graded && (
                      score10 != null ? (
                        <span className="inline-flex items-baseline gap-1 tabular-nums">
                          <span className={cx('font-bold leading-none text-rp-brand-strong', dense ? 'text-2xl' : 'text-[28px]')}>{Number(score10.toFixed(2))}</span>
                          <span className="text-sm font-semibold text-rp-text-muted">{tr('/10 điểm')}</span>
                        </span>
                      ) : (
                        <Badge tone="info" size="sm" icon={false}>{tr('Không chấm điểm')}</Badge>
                      )
                    )}
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      </div>

      <Modal
        open={Boolean(activeItem)}
        onClose={close}
        size="lg"
        dismissible={!busy}
        title={activeItem?.title || ''}
        titleBadge={statusId ? <Badge tone={SUBMISSION_STATUS_META[statusId].tone} size="sm">{tr(SUBMISSION_STATUS_META[statusId].label)}</Badge> : null}
        description={activeItem ? [
          showCohortName ? (cohortMap?.get(activeItem.cohortId)?.name || activeItem.cohortName) : null,
          trf('Hạn nộp: {0}', { 0: fmt(activeItem.dueAt) }),
        ].filter(Boolean).join(' · ') : ''}
        footer={activeItem && (showEditor || (canSubmit && activeItem.submission)) ? (
          showEditor ? (
            <>
              <Button variant="secondary" onClick={activeItem.submission ? () => setEditing(false) : close} disabled={busy}>
                {tr('Hủy')}
              </Button>
              <Button type="submit" form="learner-submit-homework-form" variant="primary" loading={busy} disabled={!hasPayload}>
                {activeItem.submission ? tr('Cập nhật bài nộp') : tr('Nộp bài')}
              </Button>
            </>
          ) : (
            <Button variant="outline" icon={PenLine} onClick={() => setEditing(true)} disabled={busy}>
              {tr('Chỉnh sửa bài làm')}
            </Button>
          )
        ) : null}
      >
        {activeItem && (
          <div className="space-y-4">
            {activeItem.classCompleted && (
              <Banner tone="info" title={tr('Lớp học đã hoàn thành')}>
                {tr('Lớp học đã hoàn thành. Bạn chỉ có thể xem đề bài, bài đã nộp và kết quả.')}
              </Banner>
            )}
            {grade && (
              <OverlayCard className="rp-anim-fade space-y-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <OverlayCardHeader title="Kết quả" description={trf('Chấm lúc {0}', { 0: fmt(grade.publishedAtUtc) })} />
                  {grade.score != null ? (
                    <span className="text-2xl font-bold tabular-nums text-rp-text">{formatHomeworkScore(grade.score)}</span>
                  ) : (
                    <Badge tone="info" size="sm" icon={false}>{tr('Chỉ nhận xét (không chấm điểm)')}</Badge>
                  )}
                </div>
                <p className="m-0 whitespace-pre-wrap text-[13.5px] leading-6 text-rp-text-2" lang="ja">{grade.feedback}</p>
                <HomeworkQuestionReviews reviews={activeItem.submission?.grade?.questionReviews} />
              </OverlayCard>
            )}

            {hasPrompt && (
              <OverlayCard className="space-y-2.5">
                <OverlayCardHeader title="Đề bài" />
                {activeItem.instructions && (
                  <p className="m-0 whitespace-pre-wrap text-[13px] leading-6 text-rp-text-2" lang="ja">{activeItem.instructions}</p>
                )}
                <HomeworkFileList
                  files={promptFiles}
                  fetchBlob={(file, options) => fetchHomeworkAttachmentBlob(activeItem.id, file.key, options)}
                  fetchPreview={(file) => fetchHomeworkAttachmentPreview(activeItem.id, file.key)}
                  onOpenPreview={onOpenPreview}
                />
                {(activeItem.lessons?.length > 0 || activeItem.exercises?.length > 0) && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {(activeItem.lessons || []).map((lesson) => (
                      <Link key={`l${lesson.id}`} to={`/lesson-practice?lessonId=${lesson.id}`} className="rp-focus rounded-full">
                        <Badge tone="brand" size="sm" icon={ExternalLink}>{lesson.title}</Badge>
                      </Link>
                    ))}
                    {(activeItem.exercises || []).map((ex) => {
                      const score = ex.scorePercent ?? ex.bestScorePercent;
                      return (
                        <Badge key={`e${ex.id}`} tone={score != null || ex.completed ? 'success' : 'neutral'} size="sm">
                          {ex.title}{score != null ? ` · ${score}%` : ''}
                        </Badge>
                      );
                    })}
                  </div>
                )}
              </OverlayCard>
            )}

            {statusId === 'overdue' && (
              <Banner tone="danger">{tr('Đã hết hạn nộp bài. Không thể nộp hoặc chỉnh sửa bài làm.')}</Banner>
            )}

            {showEditor ? (
              <form id="learner-submit-homework-form" onSubmit={handleSubmit} className="space-y-3" onPaste={!isQuiz && !isSpeaking ? onPasteFiles : undefined}>
                <OverlayCard className="space-y-3">
                  <OverlayCardHeader title="Bài làm của bạn" />
                  {isQuiz ? (
                    <ol className="m-0 list-none space-y-3 p-0">
                      {questions.map((q, index) => (
                        <li key={index} className="rp-overlay-inset space-y-2 p-3">
                          <p className="m-0 text-[13px] font-semibold text-rp-text" lang="ja">{index + 1}. {q.question}</p>
                          <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label={`${tr('Câu')} ${index + 1}`}>
                            {(q.options || []).map((option, optionIndex) => (
                              <Radio
                                key={optionIndex}
                                name={`hw-${activeItem.id}-q-${index}`}
                                checked={draft.answers?.[index] === optionIndex}
                                disabled={busy}
                                onChange={() => {
                                  const next = [...(draft.answers || [])];
                                  while (next.length < questions.length) next.push(null);
                                  next[index] = optionIndex;
                                  setDraft({ answers: next });
                                }}
                                label={`${String.fromCharCode(65 + optionIndex)}. ${option}`}
                              />
                            ))}
                          </div>
                        </li>
                      ))}
                    </ol>
                  ) : isSpeaking ? (
                    <FileUpload
                      compact
                      label="Chọn tệp ghi âm"
                      hint={tr('WAV, MP3, M4A hoặc WEBM · tối đa 5 MB')}
                      accept={HOMEWORK_AUDIO_TYPES}
                      maxBytes={HOMEWORK_AUDIO_MAX_BYTES}
                      files={draft.audio}
                      disabled={busy}
                      onChange={(files) => setDraft({ audio: files })}
                    />
                  ) : (
                    <>
                      <SegmentedControl
                        label={tr('Cách nộp bài')}
                        options={ANSWER_MODES}
                        value={draft.mode}
                        onChange={(mode) => setDraft({ mode })}
                        size="sm"
                      />
                      {/* Both panels stay mounted (only hidden), so switching never loses typed text or chosen files. */}
                      <div key={draft.mode} className="rp-anim-fade">
                        <div hidden={draft.mode !== 'text'}>
                          <Field counter={`${draft.text.length} / 20000`}>
                            {({ id }) => (
                              <Textarea
                                id={id}
                                rows={8}
                                lang="ja"
                                disabled={busy}
                                maxLength={20000}
                                aria-label={tr('Nội dung bài làm')}
                                value={draft.text}
                                onChange={(e) => setDraft({ text: e.target.value })}
                                placeholder={tr('Ghi theo thứ tự câu, ví dụ: Câu 1: … / Câu 2: …')}
                              />
                            )}
                          </Field>
                        </div>
                        <div hidden={draft.mode !== 'files'} className="space-y-2">
                          <HomeworkFileList
                            files={keptFiles}
                            fetchBlob={(file, options) => fetchHomeworkSubmissionFileBlob(activeItem.id, file.key, options)}
                            onOpenPreview={onOpenPreview}
                            onRemove={(file) => setDraft({ keepKeys: draft.keepKeys.filter((key) => key !== file.key) })}
                            disabled={busy}
                          />
                          {fileSlots > 0 && (
                            <FileUpload
                              compact
                              multiple
                              label="Kéo thả, chọn hoặc dán ảnh / tệp bài làm"
                              hint={trf('Ảnh chụp, bản scan, PDF hoặc Word · mỗi tệp tối đa 10 MB · tối đa {0} tệp, theo thứ tự trang.', { 0: HOMEWORK_SUBMISSION_MAX_FILES })}
                              accept={HOMEWORK_FILE_TYPES}
                              maxBytes={HOMEWORK_FILE_MAX_BYTES}
                              files={draft.files}
                              disabled={busy}
                              onChange={(files) => setDraft({ files: files.slice(0, fileSlots) })}
                            />
                          )}
                        </div>
                      </div>
                    </>
                  )}
                </OverlayCard>

                {progress != null && (
                  <div className="rp-anim-fade space-y-1" role="status" aria-live="polite">
                    <p className="m-0 text-xs font-semibold text-rp-text-2">{trf('Đang tải lên… {0}%', { 0: progress })}</p>
                    <ProgressBar value={progress} max={100} size="sm" tone={progress >= 100 ? 'success' : 'brand'} label={tr('Tiến độ tải lên')} />
                  </div>
                )}
              </form>
            ) : activeItem.submission ? (
              <OverlayCard className="space-y-3">
                <OverlayCardHeader title="Bài làm của bạn" />
                <HomeworkSubmissionView item={activeItem} fileDisplay="list" onOpenPreview={onOpenPreview} onRun={onRun} />
              </OverlayCard>
            ) : null}
          </div>
        )}
      </Modal>
    </>
  );
}
