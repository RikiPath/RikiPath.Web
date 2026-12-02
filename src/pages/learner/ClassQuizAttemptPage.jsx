import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ClipboardCheck, PlayCircle } from 'lucide-react';
import { LearnerShell } from '@/layouts';
import { BackButton, Badge, Banner, Button, Card, PageContainer, SakuraLoader } from '@/components/ui';
import { notify } from '@/components/ui/feedbackStore.js';
import { useLocale } from '@/locales/locale.js';
import { formatJlptLevel } from '@/utils/jlptLevel.js';
import { formatSkillLabel } from '@/features/cohorts/utils/skillLabels.js';
import { submitPlacementAttempt } from '@/features/placement/api/placementApi.js';
import AssessmentAttemptForm from '@/features/placement/components/AssessmentAttemptForm.jsx';
import { classQuizKeys, getLearnerQuizzes, startClassQuiz } from '@/features/class-quiz/classQuizApi.js';
import { formatQuizDateTime, quizResultPath, quizStatusMeta } from '@/features/class-quiz/classQuizModel.js';
import { competencyKeys } from '@/features/competency/competencyApi.js';
import { invalidateSidebarCounters } from '@/features/sidebar-counters/api/sidebarCountersApi.js';

/**
 * Online in-class quiz on the shared exam workspace (navigator, timer, audio, passage, autosave, submit confirm).
 * One attempt; the server deadline is authoritative (refresh/sign-in never resets the clock); no answers are shown.
 */
export default function ClassQuizAttemptPage() {
  const { tr, trf } = useLocale();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { assignmentId } = useParams();
  const id = Number(assignmentId);
  const listQuery = useQuery({ queryKey: classQuizKeys.learnerList(null), queryFn: () => getLearnerQuizzes(null), staleTime: 0 });
  const card = useMemo(() => (listQuery.data || []).find((q) => q.assignmentId === id) || null, [listQuery.data, id]);
  const [attempt, setAttempt] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);
  const resumed = useRef(false);
  const backTo = card ? `/my-courses/${card.enrollmentId}/?section=homework&hwTab=quiz` : '/homework/?hwTab=quiz';

  const start = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError('');
    try {
      setAttempt(await startClassQuiz(id));
    } catch (err) {
      setError(err?.message || tr('Không thể bắt đầu bài kiểm tra.'));
      void queryClient.invalidateQueries({ queryKey: classQuizKeys.all });
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }, [id, queryClient, tr]);

  // An attempt already running resumes directly (same server deadline).
  useEffect(() => {
    if (resumed.current || attempt || card?.status !== 'InProgress') return;
    resumed.current = true;
    Promise.resolve().then(() => start());
  }, [attempt, card?.status, start]);

  const syncAttempt = useCallback(() => startClassQuiz(id), [id]);

  async function submit(attemptId, saved, answers) {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError('');
    try {
      await saved;
      await submitPlacementAttempt(attemptId, answers);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: classQuizKeys.all }),
        queryClient.invalidateQueries({ queryKey: competencyKeys.all }),
      ]);
      invalidateSidebarCounters(queryClient);
      notify.success(tr('Đã nộp bài kiểm tra.'), '', { key: `class-quiz-${id}` });
      navigate(quizResultPath(id), { replace: true });
    } catch (err) {
      setError(err?.message || tr('Chưa nộp được bài kiểm tra. Vui lòng thử lại.'));
      notify.apiError(err, tr('Chưa nộp được bài kiểm tra'), { key: `class-quiz-${id}` });
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  if (!Number.isInteger(id) || id <= 0) return <Navigate to="/homework/" replace />;
  if (card?.status === 'Completed') return <Navigate to={quizResultPath(id)} replace />;

  const meta = card ? quizStatusMeta(card.status) : null;
  const canStart = card && (card.status === 'NotStarted' || card.status === 'InProgress');

  return (
    <LearnerShell breadcrumb={card ? `${card.cohortName} / ${card.title}` : tr('Bài kiểm tra')}>
      <PageContainer width="default" density="comfortable" className="space-y-4 text-rp-text">
        {!attempt && <BackButton variant="link" to={backTo} fallbackTo={backTo} label="Quay lại lớp học" defaultOriginLabel="Quay lại lớp học" />}
        {error && <Banner tone="danger">{error}</Banner>}
        {listQuery.isLoading || (pending && !attempt) ? (
          <Card className="p-8"><SakuraLoader variant="section" context="assessment" label={tr('Đang chuẩn bị bài kiểm tra')} delay={160} /></Card>
        ) : attempt ? (
          <AssessmentAttemptForm
            key={attempt.attemptId}
            attempt={attempt}
            pending={pending}
            onSubmit={submit}
            reportError={setError}
            syncAttempt={syncAttempt}
            title={card?.title || tr('Bài kiểm tra')}
          />
        ) : !card ? (
          <Banner tone="warning">{tr('Không tìm thấy bài kiểm tra của bạn.')}</Banner>
        ) : (
          <Card className="space-y-4 p-5">
            <div className="flex items-start gap-3">
              <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rp-brand-tint text-rp-brand-strong">
                <ClipboardCheck className="h-5 w-5" />
              </span>
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-lg font-bold text-rp-text">{card.title}</h1>
                  <Badge tone={meta.tone} size="sm" icon={false}>{tr(meta.label)}</Badge>
                </div>
                <p className="text-[13.5px] text-rp-text-2">{card.cohortName} · {formatJlptLevel(card.levelCode)}</p>
              </div>
            </div>
            <dl className="grid gap-2.5 sm:grid-cols-3">
              <div className="rounded-xl border border-rp-line bg-rp-bg-2/60 px-3 py-2.5">
                <dt className="text-[12px] font-semibold text-rp-text-muted">{tr('Số câu · thời gian')}</dt>
                <dd className="mt-0.5 text-sm font-bold tabular-nums">{trf('{0} câu · {1} phút', { 0: card.questionCount, 1: card.timeLimitMinutes })}</dd>
              </div>
              <div className="rounded-xl border border-rp-line bg-rp-bg-2/60 px-3 py-2.5">
                <dt className="text-[12px] font-semibold text-rp-text-muted">{tr('Hạn làm bài')}</dt>
                <dd className="mt-0.5 text-sm font-bold tabular-nums">{formatQuizDateTime(card.dueAtUtc)}</dd>
              </div>
              <div className="rounded-xl border border-rp-line bg-rp-bg-2/60 px-3 py-2.5">
                <dt className="text-[12px] font-semibold text-rp-text-muted">{tr('Kỹ năng')}</dt>
                <dd className="mt-0.5 text-sm font-bold">{(card.skills || []).map((s) => formatSkillLabel(s.skillCode, tr)).join(' · ')}</dd>
              </div>
            </dl>
            <p className="text-[12.5px] text-rp-text-muted">{tr('Một lượt làm bài. Đồng hồ bắt đầu khi bạn nhấn Bắt đầu và không dừng khi tải lại trang.')}</p>
            <div className="flex flex-wrap gap-2">
              {canStart && (
                <Button variant="primary" icon={PlayCircle} loading={pending} disabled={pending} onClick={start}>
                  {tr(card.status === 'InProgress' ? 'Tiếp tục' : 'Bắt đầu')}
                </Button>
              )}
              <Button variant="ghost" onClick={() => navigate(backTo)}>{tr('Quay lại lớp học')}</Button>
            </div>
          </Card>
        )}
      </PageContainer>
    </LearnerShell>
  );
}
