import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  PencilLine,
  School,
  Send,
  Sparkles,
  TriangleAlert,
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import {
  Badge,
  Banner,
  Button,
  Card,
  Collapsible,
  ContextualEmptyState,
  Field,
  Input,
  OverlayCardHeader,
  SegmentedControl,
  Textarea,
  UserAvatar,
  confirmAction,
  useUnsavedGuard,
} from '@/components/ui';
import { fetchHomeworkAttachmentBlob, fetchHomeworkAttachmentPreview, generateHomeworkAiDraft, gradeHomeworkAssignment } from '@/features/cohorts/api/cohortApi';
import { invalidateSidebarCounters } from '@/features/sidebar-counters/api/sidebarCountersApi.js';
import HomeworkSubmissionView from '@/features/homework/components/HomeworkSubmissionView.jsx';
import HomeworkFileList from '@/features/homework/components/HomeworkFileList.jsx';
import HomeworkQuestionReviews from '@/features/homework/components/HomeworkQuestionReviews.jsx';
import {
  HOMEWORK_FEEDBACK_MAX,
  HOMEWORK_SCORE_MAX,
  aiDraftNotice,
  buildGradePayload,
  formatHomeworkScore,
  gradingQueueOf,
  scoreTo10,
  submissionStatusMeta,
} from '@/features/homework/utils/homeworkModel';
import { formatVnDateTime } from '@/utils/vnDateTime.js';
import { useLocale } from '@/locales/locale.js';

const GRADING_MODES = [
  { value: 'scored', label: 'Chấm điểm' },
  { value: 'feedbackOnly', label: 'Không chấm điểm' },
];

const initialDraftOf = (item) => ({
  includeScore: item?.publishedGrade ? item.publishedGrade.score != null : true,
  score: item?.publishedGrade?.score != null ? String(scoreTo10(item.publishedGrade.score)) : '',
  feedback: item?.publishedGrade?.feedback ?? '',
});

const sameDraft = (a, b) => Boolean(a?.includeScore ?? true) === Boolean(b?.includeScore ?? true)
  && String(a?.score ?? '') === String(b?.score ?? '')
  && String(a?.feedback ?? '') === String(b?.feedback ?? '');

/** Feedback text built from an AI suggestion: general comment + the detected errors with fixes. */
function feedbackFromSuggestion(suggestion, tr) {
  const lines = [String(suggestion.feedback || '').trim()];
  const corrections = Array.isArray(suggestion.corrections) ? suggestion.corrections : [];
  if (corrections.length) {
    lines.push('', tr('Lỗi cần sửa:'));
    corrections.forEach((c) => lines.push(`- ${c.original} → ${c.correction}${c.reason ? ` (${c.reason})` : ''}`));
  }
  return lines.join('\n').trim();
}

/**
 * Full-page grading workspace (Mentor). Only learners with a real submission are in the queue; pending ones first.
 * Left ≈60%: tài liệu bài tập (đề, đáp án nội bộ) + the learner's work (inline viewer for the selected file only).
 * Right ≈40%: one form for manual and AI-assisted grading — AI runs only on click, never overwrites without
 * confirmation and never publishes. Publishing moves on to the next learner still waiting for a result.
 */
export default function HomeworkGradingWorkspace({
  group,
  readOnly = false,
  activeItemId,
  onSelectItem,
  onBack,
  backLabel = 'Quay lại',
  jlptLevel,
  busy = false,
  onRun,
  onOpenPreview,
}) {
  const { tr, trf } = useLocale();
  const isLocked = Boolean(readOnly || group?.classCompleted);
  const queryClient = useQueryClient();
  const queue = useMemo(() => gradingQueueOf(group), [group]);
  const index = queue.findIndex((row) => Number(row.id) === Number(activeItemId));
  const item = index >= 0 ? queue[index] : null;
  const [drafts, setDrafts] = useState({});
  const [aiResults, setAiResults] = useState({});
  const [aiLoadingKey, setAiLoadingKey] = useState(null);
  // Graded submissions open read-only; the Mentor can explicitly reopen one to correct the published result.
  const [editingGraded, setEditingGraded] = useState({});
  // Revision the Mentor actually reviewed; publishing is rejected by Backend if the learner edited afterwards.
  const [seenRevision, setSeenRevision] = useState({});
  const [error, setError] = useState('');

  const baseline = initialDraftOf(item);
  const draft = (item && drafts[item.id]) || baseline;
  const isDirty = (row) => Boolean(drafts[row.id] && !sameDraft(drafts[row.id], initialDraftOf(row)));
  const anyDirty = queue.some(isDirty);
  const dirty = Boolean(item && isDirty(item));
  const { confirmLeave } = useUnsavedGuard(anyDirty, {
    title: 'Bỏ kết quả chấm chưa công bố?',
    description: 'Điểm và nhận xét bạn đang nhập chưa được công bố cho học viên.',
    confirmLabel: 'Bỏ thay đổi',
  });

  const currentRevision = item?.submission?.revisionCount ?? null;
  // Adjust state while rendering (no effect): remember the first revision seen per learner and clear the error
  // when the Mentor moves to another learner.
  const [errorItemId, setErrorItemId] = useState(null);
  if ((item?.id ?? null) !== errorItemId) {
    setErrorItemId(item?.id ?? null);
    setError('');
  }
  if (item && seenRevision[item.id] == null && currentRevision != null) {
    setSeenRevision((cur) => ({ ...cur, [item.id]: currentRevision }));
  }
  const reviewedRevision = item ? (seenRevision[item.id] ?? currentRevision) : null;
  const submissionChanged = Boolean(item && currentRevision != null && reviewedRevision != null && currentRevision !== reviewedRevision);
  const readOnlyResult = Boolean(item?.publishedGrade && !editingGraded[item.id]);

  const setDraft = (patch) => item && setDrafts((cur) => ({ ...cur, [item.id]: { ...draft, ...patch } }));
  const discardDraft = (rowId) => setDrafts((cur) => {
    const copy = { ...cur };
    delete copy[rowId];
    return copy;
  });

  // Switching learner never silently drops what the Mentor typed for the current one.
  const goTo = async (nextIndex) => {
    const next = queue[nextIndex];
    if (!next || busy) return;
    if (dirty) {
      const ok = await confirmAction({
        title: 'Chuyển học viên khi chưa công bố?',
        description: 'Điểm và nhận xét đang nhập cho học viên này sẽ bị bỏ.',
        confirmLabel: 'Bỏ và chuyển',
        tone: 'warning',
      });
      if (!ok) return;
      discardDraft(item.id);
    }
    onSelectItem?.(next.id);
  };

  const back = async () => {
    if (busy) return;
    if (anyDirty && !(await confirmLeave())) return;
    setDrafts({});
    onBack?.();
  };

  // AI runs only on this explicit click. Results are bound to learner + submission revision, so a slow response
  // can never be shown for (or applied to) another learner or a newer version of the work.
  const aiKey = item ? `${item.id}:${currentRevision}` : '';
  const ai = aiResults[aiKey] || null;
  const aiQuestionReviews = Array.isArray(ai?.questionReviews) ? ai.questionReviews : [];
  const aiLoading = Boolean(aiKey) && aiLoadingKey === aiKey;
  const runAi = () => {
    if (!item || aiLoadingKey) return;
    const targetKey = aiKey;
    const targetId = item.id;
    const includeScore = draft.includeScore !== false;
    setAiLoadingKey(targetKey);
    onRun(async () => {
      const result = await generateHomeworkAiDraft(targetId, { jlptLevel, includeScore });
      setAiResults((cur) => ({ ...cur, [targetKey]: result }));
      return result;
    }, aiDraftNotice)
      .catch(() => {
        // Toast already shown; manual grading is unaffected.
      })
      .finally(() => setAiLoadingKey(null));
  };

  const applySuggestion = async () => {
    if (!ai?.available) return;
    const includeScore = draft.includeScore !== false;
    const hasInput = (includeScore && String(draft.score ?? '').trim() !== '') || String(draft.feedback ?? '').trim() !== '';
    if (hasInput) {
      const ok = await confirmAction({
        title: 'Thay nội dung đang nhập bằng gợi ý AI?',
        description: includeScore
          ? 'Điểm và nhận xét hiện tại sẽ được thay bằng gợi ý. Bạn vẫn có thể chỉnh sửa trước khi công bố.'
          : 'Nhận xét hiện tại sẽ được thay bằng gợi ý. Bạn vẫn có thể chỉnh sửa trước khi công bố.',
        confirmLabel: 'Áp dụng gợi ý',
        tone: 'warning',
      });
      if (!ok) return;
    }
    setDraft({
      score: includeScore && ai.score != null ? String(scoreTo10(ai.score)) : draft.score,
      feedback: feedbackFromSuggestion(ai, tr).slice(0, HOMEWORK_FEEDBACK_MAX),
    });
  };

  const publish = async (event) => {
    event.preventDefault();
    if (!item || busy) return;
    if (submissionChanged) {
      setError('Học viên vừa cập nhật bài làm. Hãy xem lại bài làm mới trước khi công bố.');
      return;
    }
    const questionReviews = ai?.available && aiQuestionReviews.length > 0
      ? aiQuestionReviews : item.submission?.grade?.questionReviews;
    const corrections = ai?.available && Array.isArray(ai?.corrections) && ai.corrections.length > 0
      ? ai.corrections : item.submission?.grade?.corrections;
    const check = buildGradePayload(draft, { expectedRevision: reviewedRevision, questionReviews, corrections });
    if (check.error) {
      setError(check.error);
      return;
    }
    if (item.publishedGrade) {
      const ok = await confirmAction({
        title: 'Cập nhật kết quả đã công bố?',
        description: 'Học viên sẽ thấy điểm và nhận xét mới thay cho kết quả trước đó.',
        confirmLabel: 'Cập nhật kết quả',
        tone: 'warning',
      });
      if (!ok) return;
    }
    setError('');
    const publishedId = item.id;
    const nextPending = queue.slice(index + 1).find((row) => !row.publishedGrade)
      || queue.slice(0, index).find((row) => !row.publishedGrade);
    await onRun(async () => {
      await gradeHomeworkAssignment(publishedId, check.payload);
      await invalidateSidebarCounters(queryClient);
      discardDraft(publishedId);
      setEditingGraded((cur) => ({ ...cur, [publishedId]: false }));
      // Continue with the next learner still waiting for a result (no round-trip to the list).
      if (nextPending) onSelectItem?.(nextPending.id);
    }, 'Đã công bố kết quả cho học viên.').catch(() => {
      // Toast already shown; the typed score and feedback stay so the Mentor can retry.
    });
  };

  const attachments = Array.isArray(group?.attachments) ? group.attachments : [];
  const promptFiles = attachments.filter((a) => a.kind !== 'AnswerKey');
  const answerKeyFiles = attachments.filter((a) => a.kind === 'AnswerKey');
  const fetchAttachment = (file, options) => fetchHomeworkAttachmentBlob(group.id, file.key, options);
  const hasPrompt = Boolean(group?.instructions || promptFiles.length);
  const hasAnswer = Boolean(group?.answerGuide || answerKeyFiles.length);
  const pendingCount = queue.filter((row) => !row.publishedGrade).length;
  const status = item ? submissionStatusMeta(item) : null;

  const header = (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <Button variant="ghost" size="sm" icon={ArrowLeft} aria-label={tr(backLabel)} title={tr(backLabel)} onClick={back} className="shrink-0" />
          <div className="min-w-0 space-y-1.5">
            <h1 className="m-0 break-words text-lg font-bold leading-7 tracking-[-0.015em] text-rp-text sm:text-xl">{group?.title}</h1>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12.5px] text-rp-text-2">
              {item && (
                <span className="inline-flex min-w-0 items-center gap-2">
                  <UserAvatar src={item.learnerAvatarUrl} name={item.learnerName} size={24} decorative />
                  <span className="truncate font-semibold text-rp-text">{item.learnerName || tr('Học viên')}</span>
                </span>
              )}
              {group?.cohortName && (
                <span className="inline-flex items-center gap-1.5">
                  <School aria-hidden="true" className="h-3.5 w-3.5 text-rp-text-muted" />
                  {group.cohortName}
                </span>
              )}
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <CalendarClock aria-hidden="true" className="h-3.5 w-3.5 text-rp-text-muted" />
                {trf('Hạn nộp: {0}', { 0: formatVnDateTime(group?.dueAt, '—') })}
              </span>
              {status && <Badge tone={status.tone} size="sm" icon={false}>{tr(status.label)}</Badge>}
            </div>
          </div>
        </div>
        {queue.length > 0 && (
          <nav className="flex shrink-0 items-center gap-2" aria-label={tr('Điều hướng học viên')}>
            <Button variant="outline" size="sm" icon={ChevronLeft} disabled={busy || index <= 0} onClick={() => goTo(index - 1)}>
              {tr('Học viên trước')}
            </Button>
            <span className="min-w-[88px] text-center text-[12.5px] font-semibold tabular-nums text-rp-text-2" aria-live="polite">
              {trf('Học viên {0}/{1}', { 0: Math.max(index + 1, 1), 1: queue.length })}
            </span>
            <Button variant="outline" size="sm" iconRight={ChevronRight} disabled={busy || index < 0 || index >= queue.length - 1} onClick={() => goTo(index + 1)}>
              {tr('Học viên tiếp theo')}
            </Button>
          </nav>
        )}
      </div>
      {isLocked && (
        <Banner tone="info" title={tr('Lớp học đã hoàn thành')}>
          {tr('Lớp học đã hoàn thành. Bài làm và kết quả chấm chỉ còn chế độ xem.')}
        </Banner>
      )}
      {queue.length > 0 && pendingCount === 0 && !isLocked && (
        <Banner tone="success" title={tr('Đã chấm xong các bài đã nộp')}>
          {tr('Kết quả đã được công bố cho học viên. Học viên khác vẫn có thể nộp bài nếu còn trong hạn.')}
        </Banner>
      )}
    </Card>
  );

  if (!item) {
    return (
      <div className="space-y-4">
        {header}
        <Card>
          <ContextualEmptyState
            variant="compact"
            illustration="homework"
            title="Chưa có bài làm để chấm"
            description="Bài làm sẽ xuất hiện tại đây khi học viên nộp bài."
            action={<Button variant="outline" size="sm" icon={ArrowLeft} onClick={back}>{tr(backLabel)}</Button>}
          />
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {header}
      <div key={item.id} className="rp-anim-fade grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(320px,1fr)] lg:items-start">
        {/* Vùng trái — tài liệu bài tập và bài làm */}
        <div className="min-w-0 space-y-4">
          {(hasPrompt || hasAnswer) && (
            <Card className="space-y-3">
              <OverlayCardHeader title="Tài liệu bài tập" />
              {group.instructions && (
                <p className="m-0 whitespace-pre-wrap text-[13px] leading-6 text-rp-text-2" lang="ja">{group.instructions}</p>
              )}
              <HomeworkFileList files={promptFiles} fetchBlob={fetchAttachment} fetchPreview={(file) => fetchHomeworkAttachmentPreview(group.id, file.key)} onOpenPreview={onOpenPreview} />
              {hasAnswer && (
                <div className="space-y-2 border-t border-rp-line pt-3">
                  <p className="m-0 text-xs font-semibold text-rp-text-2">{tr('Đáp án / hướng dẫn chấm (chỉ Giáo viên xem)')}</p>
                  {group.answerGuide && (
                    <p className="rp-overlay-inset m-0 whitespace-pre-wrap p-2.5 text-[13px] leading-6 text-rp-text" lang="ja">{group.answerGuide}</p>
                  )}
                  <HomeworkFileList files={answerKeyFiles} fetchBlob={fetchAttachment} fetchPreview={(file) => fetchHomeworkAttachmentPreview(group.id, file.key)} onOpenPreview={onOpenPreview} />
                </div>
              )}
            </Card>
          )}
          <Card className="space-y-3">
            <OverlayCardHeader title="Bài làm của học viên" />
            {submissionChanged && (
              <Banner
                tone="warning"
                title={tr('Học viên vừa cập nhật bài làm')}
                actions={(
                  <Button variant="secondary" size="sm" onClick={() => setSeenRevision((cur) => ({ ...cur, [item.id]: currentRevision }))}>
                    {tr('Đã xem bản mới')}
                  </Button>
                )}
              >
                {tr('Hãy kiểm tra lại bài làm mới trước khi công bố kết quả.')}
              </Banner>
            )}
            <HomeworkSubmissionView item={item} showAnswerKey onOpenPreview={onOpenPreview} onRun={onRun} />
          </Card>
        </div>

        {/* Vùng phải — chấm bài */}
        <div className="min-w-0 lg:sticky lg:top-4">
          <Card>
            {readOnlyResult || isLocked ? (
              item.publishedGrade ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <OverlayCardHeader icon={ClipboardCheck} title="Kết quả đã công bố" />
                    {!busy && !isLocked && (
                      <Button variant="ghost" size="sm" icon={PencilLine} onClick={() => setEditingGraded((cur) => ({ ...cur, [item.id]: true }))}>
                        {tr('Sửa kết quả')}
                      </Button>
                    )}
                  </div>
                  {item.publishedGrade.score != null ? (
                    <p className="m-0 text-2xl font-bold tabular-nums text-rp-text">{formatHomeworkScore(item.publishedGrade.score)}</p>
                  ) : (
                    <Badge tone="info" size="sm" icon={false}>{tr('Chỉ nhận xét (không chấm điểm)')}</Badge>
                  )}
                  <p className="m-0 whitespace-pre-wrap text-[13px] leading-6 text-rp-text-2" lang="ja">{item.publishedGrade.feedback}</p>
                  <HomeworkQuestionReviews reviews={item.submission?.grade?.questionReviews} />
                  <p className="m-0 text-[11.5px] text-rp-text-muted">
                    {trf('Đã công bố lúc {0}', { 0: formatVnDateTime(item.publishedGrade.publishedAtUtc, '—') })}
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  <OverlayCardHeader icon={ClipboardCheck} title="Chưa công bố kết quả" />
                  <p className="m-0 text-xs leading-relaxed text-rp-text-muted">
                    {tr('Lớp học đã hoàn thành nên không thể chấm mới hoặc chỉnh sửa điểm.')}
                  </p>
                </div>
              )
            ) : (
              <form onSubmit={publish} className="space-y-4" noValidate>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <OverlayCardHeader icon={ClipboardCheck} title="Chấm bài" />
                  <Button variant="soft" size="sm" icon={Sparkles} loading={aiLoading} disabled={busy || Boolean(aiLoadingKey)} onClick={runAi}>
                    {aiLoading ? tr('AI đang phân tích…') : tr('AI hỗ trợ chấm')}
                  </Button>
                </div>

                <div className="space-y-1.5">
                  <p className="m-0 text-xs font-semibold text-rp-text-2">{tr('Hình thức đánh giá')}</p>
                  <SegmentedControl
                    label={tr('Hình thức đánh giá')}
                    options={GRADING_MODES}
                    value={draft.includeScore !== false ? 'scored' : 'feedbackOnly'}
                    onChange={(mode) => {
                      const nextIncludeScore = mode === 'scored';
                      setDraft({ includeScore: nextIncludeScore });
                      if (!nextIncludeScore && error) setError('');
                    }}
                    size="sm"
                    fullWidth
                  />
                  <p className="m-0 text-[11.5px] leading-relaxed text-rp-text-muted">
                    {draft.includeScore !== false
                      ? tr('Gửi điểm số (0–10), đánh giá, nhận xét bài làm và giải thích các câu hỏi cho học viên.')
                      : tr('Không chấm điểm số — vẫn gửi đầy đủ đánh giá, nhận xét bài làm và giải thích các câu hỏi cho học viên.')}
                  </p>
                </div>

                <Collapsible open={Boolean(ai)}>
                  {ai && (
                    <div className="rp-overlay-inset space-y-2 p-3 text-xs text-rp-text-2" aria-live="polite">
                      {ai.available === false ? (
                        <p className="m-0 flex items-start gap-1.5 text-rp-warning">
                          <TriangleAlert aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span>{ai.reason || tr('AI chưa tạo được gợi ý. Bạn vẫn chấm trực tiếp bình thường.')}</span>
                        </p>
                      ) : (
                        <>
                          <p className="m-0 font-semibold text-rp-text">
                            {draft.includeScore === false
                              ? tr('Chế độ không chấm điểm — AI tạo đánh giá, nhận xét và giải thích câu hỏi.')
                              : ai.score != null
                                ? trf('Điểm tham khảo: {0}/10', { 0: scoreTo10(ai.score) })
                                : tr('AI chưa đủ căn cứ để đề xuất điểm.')}
                          </p>
                          {ai.feedback && (
                            <p className="m-0 whitespace-pre-wrap leading-relaxed">{ai.feedback}</p>
                          )}
                          {Array.isArray(ai.corrections) && ai.corrections.length > 0 && (
                            <ul className="m-0 space-y-1.5 pl-4">
                              {ai.corrections.map((c, i) => (
                                <li key={i}>
                                  <span className="font-semibold">{c.category}:</span>{' '}
                                  <span lang="ja" className="line-through decoration-rp-danger/60">{c.original}</span>{' → '}
                                  <span lang="ja" className="font-semibold text-rp-success">{c.correction}</span>
                                  <span className="block text-rp-text-muted">{c.reason}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                          <HomeworkQuestionReviews reviews={aiQuestionReviews} />
                          {aiQuestionReviews.length > 0 && (
                            <p className="m-0 text-xs leading-relaxed text-rp-text-muted">
                              {draft.includeScore !== false
                                ? tr('Lời giải từng câu sẽ được gửi cho học viên khi Giáo viên công bố điểm và nhận xét.')
                                : tr('Lời giải từng câu sẽ được gửi cho học viên khi Giáo viên công bố nhận xét.')}
                            </p>
                          )}
                          {Array.isArray(ai.warnings) && ai.warnings.length > 0 && (
                            <ul className="m-0 space-y-1 border-t border-[var(--rp-drawer-inset-border)] pl-4 pt-2 text-rp-warning">
                              {ai.warnings.map((w, i) => <li key={i}>{w}</li>)}
                            </ul>
                          )}
                          {(ai.feedback || (draft.includeScore !== false && ai.score != null)) && (
                            <Button variant="outline" size="sm" onClick={applySuggestion} disabled={busy}>
                              {tr('Áp dụng gợi ý')}
                            </Button>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </Collapsible>

                {error && <Banner tone="danger">{tr(error)}</Banner>}
                {draft.includeScore !== false && (
                  <Field label={trf('Điểm số (0–{0})', { 0: HOMEWORK_SCORE_MAX })} required>
                    {({ id }) => (
                      <Input
                        id={id}
                        type="number"
                        inputMode="decimal"
                        min={0}
                        max={HOMEWORK_SCORE_MAX}
                        step="0.25"
                        disabled={busy}
                        value={draft.score}
                        onChange={(e) => setDraft({ score: e.target.value })}
                        placeholder={tr('Ví dụ: 8.5')}
                      />
                    )}
                  </Field>
                )}
                <Field
                  label="Nhận xét của Giáo viên"
                  required
                  counter={`${String(draft.feedback || '').trim().length} / ${HOMEWORK_FEEDBACK_MAX}`}
                >
                  {({ id }) => (
                    <Textarea
                      id={id}
                      rows={8}
                      lang="ja"
                      disabled={busy}
                      maxLength={HOMEWORK_FEEDBACK_MAX}
                      value={draft.feedback}
                      onChange={(e) => setDraft({ feedback: e.target.value })}
                      placeholder={tr('Điểm mạnh, lỗi sai và hướng sửa…')}
                    />
                  )}
                </Field>
                {dirty && (
                  <p className="m-0 text-[11.5px] text-rp-text-muted" role="status">
                    {tr('Có thay đổi chưa công bố. Học viên chưa thấy nội dung này.')}
                  </p>
                )}
                <div className="flex flex-wrap justify-end gap-2 border-t border-rp-line pt-3">
                  {item.publishedGrade && (
                    <Button
                      variant="ghost"
                      disabled={busy}
                      onClick={() => {
                        discardDraft(item.id);
                        setEditingGraded((cur) => ({ ...cur, [item.id]: false }));
                      }}
                    >
                      {tr('Hủy')}
                    </Button>
                  )}
                  <Button type="submit" variant="primary" icon={Send} loading={busy && !aiLoading} disabled={busy}>
                    {item.publishedGrade ? tr('Cập nhật kết quả') : tr('Công bố kết quả')}
                  </Button>
                </div>
              </form>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
