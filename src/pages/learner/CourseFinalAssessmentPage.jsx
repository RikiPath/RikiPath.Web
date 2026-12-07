import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, ClipboardList, PlayCircle } from 'lucide-react';
import { LearnerShell } from '@/layouts';
import { BackButton, Badge, Banner, Button, Card, PageContainer, SakuraLoader } from '@/components/ui';
import { notify } from '@/components/ui/feedbackStore.js';
import { useLocale } from '@/locales/locale.js';
import { formatJlptLevel } from '@/utils/jlptLevel.js';
import { formatSkillLabel } from '@/features/cohorts/utils/skillLabels.js';
import { submitPlacementAttempt } from '@/features/placement/api/placementApi.js';
import AssessmentAttemptForm from '@/features/placement/components/AssessmentAttemptForm.jsx';
import {
  competencyKeys,
  getCourseFinalAssessment,
  startCourseFinalAssessment,
} from '@/features/competency/competencyApi.js';

/**
 * End-of-course assessment for one class enrollment. It runs on the existing competency assessment engine
 * (same question bank policy, autosave, timer and scoring as Placement); the result goes back to
 * Class Workspace › Năng lực › Mức tiến bộ.
 */
export default function CourseFinalAssessmentPage() {
  const { tr, trf } = useLocale();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { courseId } = useParams();
  const enrollmentId = Number(courseId);
  const progressUrl = `/my-courses/${enrollmentId}/?section=competency&tab=progress`;

  const statusQuery = useQuery({
    queryKey: competencyKeys.final(enrollmentId),
    queryFn: () => getCourseFinalAssessment(enrollmentId),
    enabled: Number.isInteger(enrollmentId) && enrollmentId > 0,
    staleTime: 0,
    retry: false,
  });
  const status = statusQuery.data || null;
  const [attempt, setAttempt] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);

  const finish = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: competencyKeys.all });
    navigate(progressUrl, { replace: true });
  }, [navigate, progressUrl, queryClient]);

  const run = useCallback(async (action, { successMessage, errorTitle } = {}) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError('');
    try {
      await action();
      if (successMessage) notify.success(tr(successMessage), '', { key: 'course-final-assessment' });
    } catch (err) {
      setError(err?.message || tr('Chưa thực hiện được. Vui lòng thử lại.'));
      notify.apiError(err, tr(errorTitle || 'Chưa thực hiện được'), { key: 'course-final-assessment' });
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }, [tr]);

  const start = useCallback(
    () => run(async () => setAttempt(await startCourseFinalAssessment(enrollmentId)), { errorTitle: 'Không thể bắt đầu bài đánh giá' }),
    [enrollmentId, run],
  );

  const syncAttempt = useCallback(() => startCourseFinalAssessment(enrollmentId), [enrollmentId]);

  // Resume an attempt that is already running instead of showing the start card again.
  const resumedOnce = useRef(false);
  useEffect(() => {
    if (resumedOnce.current || attempt || !status) return;
    if (status.availability === 'InProgress' || location.state?.autoStart) {
      resumedOnce.current = true;
      // Deferred so the resume request starts after this render commits.
      Promise.resolve().then(() => start());
    }
  }, [attempt, status, start, location.state]);

  function submit(id, saved, answers) {
    return run(async () => {
      await saved;
      await submitPlacementAttempt(id, answers);
      await finish();
    }, { successMessage: 'Đã nộp bài đánh giá cuối khóa.', errorTitle: 'Chưa nộp được bài đánh giá' });
  }

  function submitExpired() {
    return run(async () => {
      await submitPlacementAttempt(status.pendingSubmissionAttemptId, []);
      await finish();
    }, { successMessage: 'Đã nộp bài đánh giá cuối khóa.', errorTitle: 'Chưa nộp được bài đánh giá' });
  }

  if (!Number.isInteger(enrollmentId) || enrollmentId <= 0) return <Navigate to="/my-courses" replace />;
  if (status && (status.availability === 'Completed' || status.availability === 'NotOpen' || status.availability === 'NotEligible')) {
    return <Navigate to={progressUrl} replace />;
  }

  const breadcrumb = status?.cohortName ? `${status.cohortName} / ${tr('Đánh giá cuối khóa')}` : tr('Đánh giá cuối khóa');

  return (
    <LearnerShell breadcrumb={breadcrumb}>
      <PageContainer width="default" density="comfortable" className="space-y-4 text-rp-text">
        {!attempt && (
          <BackButton variant="link" fallbackTo={progressUrl} to={progressUrl} label="Quay lại lớp học" defaultOriginLabel="Quay lại lớp học" />
        )}
        {error && <Banner tone="danger">{error}</Banner>}

        {statusQuery.isError ? (
          <Banner tone="danger">{statusQuery.error?.message || tr('Không thể tải bài đánh giá cuối khóa.')}</Banner>
        ) : !status || (pending && !attempt) ? (
          <Card className="p-8">
            <SakuraLoader variant="section" context="assessment" label={tr('Đang chuẩn bị bài đánh giá cuối khóa')} delay={160} />
          </Card>
        ) : attempt ? (
          <AssessmentAttemptForm
            key={attempt.attemptId}
            attempt={attempt}
            pending={pending}
            onSubmit={submit}
            reportError={setError}
            syncAttempt={syncAttempt}
            title={tr('Đánh giá cuối khóa')}
          />
        ) : (
          <Card className="space-y-4 p-5">
            <div className="flex items-start gap-3">
              <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-rp-brand-soft bg-rp-brand-tint text-rp-brand-strong">
                <ClipboardList className="h-5 w-5" />
              </span>
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-lg font-bold text-rp-text">{tr('Đánh giá cuối khóa')}</h1>
                  <Badge tone={status.availability === 'PendingSubmission' ? 'warning' : 'neutral'} size="sm" icon={false}>
                    {status.availability === 'PendingSubmission' ? tr('Đã hết giờ') : tr('Chưa thực hiện')}
                  </Badge>
                </div>
                <p className="text-[13.5px] text-rp-text-2">{status.cohortName}</p>
              </div>
            </div>

            <dl className="grid gap-2.5 sm:grid-cols-3">
              <div className="rounded-xl border border-rp-line bg-rp-bg-2/60 px-3 py-2.5">
                <dt className="text-[12px] font-semibold text-rp-text-muted">{tr('Cấp độ đánh giá')}</dt>
                <dd className="mt-0.5 text-sm font-bold text-rp-text">
                  {(status.plannedLevelCodes || []).map((c) => formatJlptLevel(c)).join('–') || formatJlptLevel(status.levelCode)}
                </dd>
              </div>
              <div className="rounded-xl border border-rp-line bg-rp-bg-2/60 px-3 py-2.5">
                <dt className="text-[12px] font-semibold text-rp-text-muted">{tr('Số câu · thời gian')}</dt>
                <dd className="mt-0.5 text-sm font-bold tabular-nums text-rp-text">
                  {trf('{0} câu · {1} phút', { 0: status.plannedQuestionCount, 1: status.timeLimitMinutes })}
                </dd>
              </div>
              <div className="rounded-xl border border-rp-line bg-rp-bg-2/60 px-3 py-2.5">
                <dt className="text-[12px] font-semibold text-rp-text-muted">{tr('Số lượt làm bài')}</dt>
                <dd className="mt-0.5 text-sm font-bold tabular-nums text-rp-text">{trf('{0} lượt', { 0: status.attemptLimit })}</dd>
              </div>
            </dl>
            <p className="text-[13px] text-rp-text-2">
              {(status.plannedSkillCodes || []).map((c) => formatSkillLabel(c, tr)).join(' · ')}
            </p>
            <p className="text-[12.5px] text-rp-text-muted">
              {tr('Bài đánh giá có cấu trúc giống bài đánh giá đầu vào để so sánh mức tiến bộ. Kết quả là tỷ lệ trả lời đúng của RikiPath, không phải điểm thi JLPT chính thức.')}
            </p>
            {status.plannedQuestionCount > 0 && status.timeLimitMinutes > 0 && (
              <Banner tone="info">
                <div className="space-y-1 text-xs leading-5">
                  <p className="font-semibold text-rp-text">
                    {trf('Chiến thuật phân bổ thời gian: trung bình khoảng {0} giây/câu ({1} câu trong {2} phút).', {
                      0: Math.max(20, Math.round((status.timeLimitMinutes * 60) / status.plannedQuestionCount)),
                      1: status.plannedQuestionCount,
                      2: status.timeLimitMinutes,
                    })}
                  </p>
                  <p className="text-rp-text-2">
                    {tr('Ưu tiên hoàn thành chắc chắn các câu nền tảng trước, tránh dừng quá lâu ở một câu khó để đảm bảo đủ thời gian cho phần Đọc hiểu và Nghe hiểu.')}
                  </p>
                </div>
              </Banner>
            )}

            <div className="flex flex-wrap gap-2">
              {status.availability === 'PendingSubmission' ? (
                <Button variant="primary" icon={ArrowRight} loading={pending} disabled={pending} onClick={submitExpired}>
                  {tr('Nộp bài và xem kết quả')}
                </Button>
              ) : (
                <Button variant="primary" icon={PlayCircle} loading={pending} disabled={pending || !status.canStart} onClick={start}>
                  {tr('Bắt đầu đánh giá')}
                </Button>
              )}
              <Button variant="ghost" onClick={() => navigate(progressUrl)}>{tr('Để sau')}</Button>
            </div>
          </Card>
        )}
      </PageContainer>
    </LearnerShell>
  );
}
