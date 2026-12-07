import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { ArrowLeft, ClipboardCheck, ListChecks, RotateCcw, Target, Trophy } from 'lucide-react';
import { LearnerShell } from '@/layouts';
import {
  AlertDialog, Badge, Banner, Button, ContextualErrorState, EmptyState, SakuraLoader,
} from '@/components/ui';
import { notify } from '@/components/ui/feedbackStore.js';
import { useLocale } from '@/locales/locale.js';
import { formatJlptLevel } from '@/utils/jlptLevel.js';
import QuizStepper from '@/features/learning-journey/components/QuizStepper.jsx';
import PracticeResultReview from '@/features/practice/components/PracticeResultReview.jsx';
import RoadmapMilestoneDialog from '@/features/learning-journey/components/RoadmapMilestoneDialog.jsx';
import { startCheckpointAttempt, submitCheckpointAttempt } from '@/features/practice/api/practiceExerciseApi.js';
import { formatCheckpointScopeLabel } from '@/features/learning-path/adaptiveRoadmapModel.js';
import { useJourneyRoadmap } from '@/features/learning-journey/useJourneyRoadmap.js';
import { checkpointId, findStageByKey, stageCheckpoints, stageDisplayTitle } from '@/features/learning-journey/journeyModel.js';
import { stageDetailPath } from '@/features/learning-journey/lessonNavigation.js';

const MILESTONES = ['STAGE_COMPLETED', 'ROADMAP_COMPLETED', 'STAGE_CHECKPOINT_UNLOCKED'];

/** Stage checkpoint (end-of-stage quiz or level assessment) on its own page: intro → attempt → result. */
export default function RoadmapCheckpointPage() {
  const { tr, trf } = useLocale();
  const navigate = useNavigate();
  const { stageId: rawStageId, checkpointId: rawCheckpointId } = useParams();
  const stageId = decodeURIComponent(rawStageId ?? '');
  const journey = useJourneyRoadmap({ enabled: Boolean(stageId) });
  const stage = findStageByKey(journey.overview.stages, stageId);
  const checkpoint = stageCheckpoints(stage).find((cp) => String(checkpointId(cp)) === String(rawCheckpointId)) ?? null;
  const exerciseId = checkpointId(checkpoint);
  const backTo = stageDetailPath(stageId);

  const [attempt, setAttempt] = useState(null);
  const [answers, setAnswers] = useState({});
  const [result, setResult] = useState(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [milestone, setMilestone] = useState(null);

  const start = useMutation({
    mutationFn: () => startCheckpointAttempt(exerciseId),
    onMutate: () => {
      setAttempt(null);
      setAnswers({});
      setResult(null);
    },
    onSuccess: (data) => setAttempt(data),
    onError: (err) => notify.apiError(err, tr('Không mở được bài kiểm tra chặng'), { key: 'checkpoint-start-err' }),
  });

  const submit = useMutation({
    mutationFn: () => submitCheckpointAttempt(
      attempt.attemptId,
      attempt.questions.map((q) => ({ questionId: q.questionId, selectedOptionId: answers[q.questionId] ?? null })),
    ),
    onSuccess: async (data) => {
      setResult(data);
      setAttempt(null);
      // Completion does not depend on the score; a low score only suggests reviewing.
      notify.success(tr('Đã hoàn thành bài kiểm tra chặng!'), '', { key: 'checkpoint-submit' });
      await journey.refresh();
      const progression = data?.progression;
      if (progression && MILESTONES.includes(progression.milestone)) {
        setMilestone({ progression, scorePercent: data.scorePercent, passingScorePercent: data.minimumPassingScorePercent });
      }
    },
    onError: (err) => notify.apiError(err, tr('Chưa nộp được bài kiểm tra'), { key: 'checkpoint-submit-err' }),
  });

  const leave = () => {
    if (attempt && Object.keys(answers).length > 0) setConfirmLeave(true);
    else navigate(backTo);
  };

  const scopeLabel = formatCheckpointScopeLabel(checkpoint?.scope);
  const levelCode = checkpoint?.levelCode || stage?.levelCode;
  let content;
  if (journey.roadmapQuery?.isPending) {
    content = <SakuraLoader variant="section" label={tr('Đang tải bài kiểm tra…')} />;
  } else if (journey.roadmapQuery?.isError) {
    content = (
      <ContextualErrorState
        className="rounded-rp-card border border-rp-line bg-white px-5"
        compact
        error={journey.roadmapQuery.error}
        title={tr('Chưa tải được bài kiểm tra')}
        onRetry={() => journey.refresh()}
      />
    );
  } else if (!checkpoint || !exerciseId) {
    content = (
      <EmptyState
        variant="card"
        illustration="book"
        title={tr('Không tìm thấy bài kiểm tra')}
        description={tr('Bài kiểm tra này không còn trong chặng của bạn.')}
        action={<Button variant="primary" size="sm" onClick={() => navigate(backTo)}>{tr('Quay lại chặng')}</Button>}
      />
    );
  } else if (checkpoint.isUnlocked === false) {
    content = (
      <EmptyState
        variant="card"
        illustration="book"
        title={tr('Bài kiểm tra chưa mở')}
        description={tr(checkpoint.lockReason || 'Hoàn thành các bài cần thiết để mở bài kiểm tra cuối chặng.')}
        action={<Button variant="primary" size="sm" onClick={() => navigate(backTo)}>{tr('Quay lại chặng')}</Button>}
      />
    );
  } else {
    const passed = Boolean(checkpoint.isCompleted || checkpoint.isPassed);
    content = (
      <>
        <header className="rounded-rp-card border border-rp-line bg-white px-4 py-4 sm:px-5">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] font-medium text-rp-brand-strong">
            {levelCode && <span>{formatJlptLevel(levelCode)}</span>}
            {stage?.title && <span className="text-rp-text-muted">· {tr(stageDisplayTitle(stage.title))}</span>}
            <span className="text-rp-text-muted">· {tr(scopeLabel)}</span>
          </p>
          <div className="mt-1 flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
            <h1 className="min-w-0 flex-1 text-[22px] font-bold leading-tight text-rp-text sm:text-[24px]">{tr(checkpoint.title || scopeLabel)}</h1>
            {(passed || result) && <Badge tone="success" size="sm">{tr('Đã hoàn thành')}</Badge>}
          </div>
        </header>

        {!attempt && !result && (
          <section className="rp-anim-fade space-y-4 rounded-rp-card border border-rp-line bg-white p-4 sm:p-5" aria-label={tr('Thông tin bài kiểm tra')}>
            <dl className="grid gap-3 sm:grid-cols-3">
              <InfoItem icon={ListChecks} label={tr('Số câu hỏi')} value={checkpoint.questionCount > 0 ? trf('{0} câu', { 0: checkpoint.questionCount }) : '—'} />
              <InfoItem icon={ClipboardCheck} label={tr('Phạm vi')} value={tr(scopeLabel)} />
              <InfoItem
                icon={Trophy}
                label={tr('Điểm cao nhất')}
                value={checkpoint.bestScorePercent != null ? `${Math.round(checkpoint.bestScorePercent)}%` : tr('Chưa làm')}
              />
            </dl>
            <p className="flex items-start gap-2 text-[13px] leading-relaxed text-rp-text-muted">
              <Target className="mt-0.5 h-4 w-4 shrink-0 text-rp-brand-strong" aria-hidden="true" />
              {tr('Làm lần lượt từng câu, có thể quay lại câu trước. Bài chỉ được chấm khi bạn bấm Nộp bài kiểm tra.')}
            </p>
            {start.isError && (
              <Banner tone="danger">{tr(start.error?.message || 'Không tải được đề kiểm tra.')}</Banner>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="primary" size="md" loading={start.isPending} onClick={() => start.mutate()}>
                {passed ? tr('Làm lại bài kiểm tra') : tr('Bắt đầu làm bài')}
              </Button>
            </div>
          </section>
        )}

        {attempt && (
          <section
            data-exam-attempt-active="true"
            className="rp-anim-fade rounded-rp-card border border-rp-line bg-white p-4 sm:p-5"
            aria-label={tr('Làm bài kiểm tra')}
          >
            <QuizStepper
              name={`checkpoint-${attempt.attemptId}`}
              questions={attempt.questions ?? []}
              passages={attempt.passages ?? []}
              answers={answers}
              submitting={submit.isPending}
              submitLabel="Nộp bài kiểm tra"
              onAnswer={(questionId, optionId) => setAnswers((prev) => ({ ...prev, [questionId]: optionId }))}
              onSubmit={() => submit.mutate()}
            />
          </section>
        )}

        {result && (
          <section className="rp-anim-fade space-y-4 rounded-rp-card border border-rp-line bg-white p-4 sm:p-5" aria-label={tr('Kết quả bài kiểm tra')}>
            <PracticeResultReview
              result={result}
              sourceTitle={checkpoint.title || scopeLabel}
              contentPrefix={`checkpoint-${exerciseId}`}
            />
            <div className="flex flex-wrap justify-end gap-2 border-t border-rp-line pt-3">
              <Button variant="secondary" size="md" icon={RotateCcw} loading={start.isPending} onClick={() => start.mutate()}>
                {tr('Làm lại bài kiểm tra')}
              </Button>
              <Button variant="primary" size="md" onClick={() => navigate(backTo)}>{tr('Quay lại chặng')}</Button>
            </div>
          </section>
        )}
      </>
    );
  }

  return (
    <LearnerShell breadcrumb={tr('Bài kiểm tra')}>
      <main data-page="RoadmapCheckpoint" className="mx-auto w-full max-w-[1040px] space-y-3 px-4 py-[var(--rp-space-page-y)] text-rp-text sm:px-6">
        <button type="button" onClick={leave} className="rp-link inline-flex items-center gap-1 text-[13px] font-medium">
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          {tr('Quay lại chặng')}
        </button>
        {content}
      </main>
      <AlertDialog
        open={confirmLeave}
        tone="warning"
        title="Rời bài kiểm tra?"
        description="Các câu trả lời chưa nộp sẽ không được lưu."
        confirmLabel="Rời bài"
        cancelLabel="Tiếp tục làm bài"
        onConfirm={() => {
          setConfirmLeave(false);
          navigate(backTo);
        }}
        onCancel={() => setConfirmLeave(false)}
        onClose={() => setConfirmLeave(false)}
      />
      <RoadmapMilestoneDialog milestone={milestone} onClose={() => setMilestone(null)} />
    </LearnerShell>
  );
}

function InfoItem({ icon: Icon, label, value }) {
  return (
    <div className="flex items-center gap-3 rounded-rp-input border border-rp-line bg-rp-surface-subtle px-3 py-2.5">
      <Icon className="h-4 w-4 shrink-0 text-rp-brand-strong" aria-hidden="true" />
      <div className="min-w-0">
        <dt className="text-[11.5px] font-medium text-rp-text-muted">{label}</dt>
        <dd className="truncate text-[14px] font-semibold text-rp-text">{value}</dd>
      </div>
    </div>
  );
}
