import { useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, ChartColumn, Clock3, GraduationCap, Map as MapIcon, PlayCircle, Repeat2, Sparkles, Star } from 'lucide-react';
import { LearnerShell } from '@/layouts';
import { useAuth } from '@/app/auth/authContext.js';
import { getSession } from '@/app/auth/session.js';
import { notify } from '@/components/ui/feedbackStore.js';
import { Banner, Badge, Button, Card, FeatureIcon, Modal, PageContainer, SakuraLoader, SegmentedControl } from '@/components/ui';
import { useStudyAccess } from '@/features/entitlements/useStudyAccess.js';
import { resolveFeatureAiQuota } from '@/features/checkout/planGroups.js';
import {
  getActivePlacementAttempt,
  getPlacementResult,
  getPlacementResultActions,
  getPlacementStatus,
  startPlacementAttempt,
  submitPlacementAttempt,
} from '@/features/placement/api/placementApi.js';
import AssessmentAttemptForm from '@/features/placement/components/AssessmentAttemptForm.jsx';
import PlacementResultView, { ResultCardHeader } from '@/features/placement/components/PlacementResultView.jsx';
import PlacementComparisonView from '@/features/placement/components/PlacementComparisonView.jsx';
import { compareAttempts, formatDateTime24, levelResults } from '@/features/placement/placementResultModel.js';
import { getLatestLearningPath } from '@/features/learning-path/api/learningPathApi.js';
import { useLearnerProfile } from '@/features/dashboard/hooks/useLearnerHome.js';
import { aiLearningPathQueryKey, invalidateLearnerSetupQueries, placementStatusQueryKey } from '@/features/learning-path/useLearningPathAccess.js';
import { IllustratedPageHeader } from '@/features/learner-ui';
import { formatSkillLabel } from '@/features/cohorts/utils/skillLabels.js';
import { useLocale } from '@/locales/locale.js';
import { formatJlptLevel } from '@/utils/jlptLevel.js';
import '@/features/placement/placementSakuraBanner.css';

const resultKey = (userId, attemptId) => ['placement', 'result', userId ?? 'anon', Number(attemptId)];
const activeKey = (userId) => ['placement', 'active-attempt', userId ?? 'anon'];
const ROADMAP_SWITCH_DISMISS_PREFIX = 'rp_placement_roadmap_choice_v1:';

function readDismissedRoadmapChoice(attemptId) {
  if (!attemptId || typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(`${ROADMAP_SWITCH_DISMISS_PREFIX}${attemptId}`) === 'keep';
  } catch {
    return false;
  }
}

function writeDismissedRoadmapChoice(attemptId) {
  if (!attemptId || typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(`${ROADMAP_SWITCH_DISMISS_PREFIX}${attemptId}`, 'keep');
  } catch {
    // Ignore storage quota / privacy errors.
  }
}

/**
 * Đánh giá năng lực JLPT — assessment workspace.
 * Tabs follow the attempts the Backend reports for the current scope:
 *   none completed → "Làm bài đánh giá"; 1 completed + remaining → both tabs; quota used → "Kết quả đánh giá" only
 *   with Lần 1 / Lần 2 / So sánh năng lực. Quota, order and results are never derived from UI state.
 */
export default function ExamN3() {
  const { tr, trf } = useLocale();
  const { pathname, state } = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const session = getSession();
  const userId = user?.userId ?? session?.userId;
  const signedIn = Boolean(session?.accessToken);
  const studyAccess = useStudyAccess();

  // Shared with the shell/setup flow (same key) → no duplicate status request.
  const statusQuery = useQuery({
    queryKey: placementStatusQueryKey(userId),
    queryFn: () => getPlacementStatus(),
    enabled: signedIn,
    staleTime: 15_000,
    retry: (count, err) => err?.status !== 401 && count < 1,
  });
  const status = statusQuery.data || null;
  const profileQuery = useLearnerProfile({ enabled: signedIn });
  const profile = profileQuery.data || null;
  const activeQuery = useQuery({
    queryKey: activeKey(userId),
    queryFn: getActivePlacementAttempt,
    enabled: signedIn && Boolean(status?.hasActiveAttempt),
    staleTime: 0,
    retry: false,
  });
  const pathQuery = useQuery({
    queryKey: aiLearningPathQueryKey(userId),
    queryFn: async () => {
      try { return await getLatestLearningPath(); } catch (err) { if (err?.status === 404) return null; throw err; }
    },
    enabled: signedIn,
    staleTime: 30_000,
    retry: false,
  });

  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [dismissedPromptAttemptId, setDismissedPromptAttemptId] = useState(null);
  const [reopenedPromptAttemptId, setReopenedPromptAttemptId] = useState(null);
  const inFlight = useRef(false);

  const allowance = status?.attemptAllowance ?? null;
  const pendingSubmissionId = allowance?.pendingSubmissionAttemptId ?? null;
  const hasGoal = Boolean(status?.isGoalConfirmed && status?.targetJlptLevelId);
  const target = status?.targetJlptLevelName || null;
  const plannedSkills = status?.plannedSkillCodes || [];
  const certName = profile?.targetCertificateTypeName
    || profile?.setupState?.certificateTypeCode
    || 'JLPT';
  const certUpper = certName.trim().toUpperCase();
  const isJlptGoal = certUpper === 'JLPT';
  const isKankenGoal = certUpper === 'KANKEN';
  const isJsstGoal = certUpper === 'JSST';
  const hasProfileGoal = Boolean(profile?.targetJlptLevelId || profile?.targetJlptLevelName);
  const displayTarget = isJlptGoal
    ? (target ? formatJlptLevel(target) : (profile?.targetJlptLevelName ? formatJlptLevel(profile.targetJlptLevelName) : null))
    : ((target || profile?.targetJlptLevelName) ? `${certName} ${target || profile?.targetJlptLevelName}` : certName);
  const isSupportedAssessmentCert = isJlptGoal || isKankenGoal || isJsstGoal;
  const isNonJlptGoal = !isSupportedAssessmentCert && hasProfileGoal;
  const completed = useMemo(() => {
    const list = Array.isArray(status?.completedAttempts) ? status.completedAttempts : [];
    if (list.length > 0) return list;
    // Result of another scope (e.g. before a goal change) is still viewable, but never compared.
    // Never invent an attempt number: an API without `completedAttempts` (or a result from another scope) shows
    // as "Kết quả gần nhất", with no Lần 2 / comparison.
    const latestId = status?.latestCompletedAttemptId;
    return latestId ? [{ attemptId: latestId, attemptNumber: null, otherScope: true }] : [];
  }, [status]);
  const inScopeCompleted = completed.filter((c) => !c.otherScope);
  const canTake = Boolean(status);

  const mainTabs = [
    canTake && { value: 'take', label: tr('Làm bài đánh giá') },
    completed.length > 0 && { value: 'results', label: tr('Kết quả đánh giá') },
  ].filter(Boolean);
  const requestedTab = searchParams.get('tab');
  const tab = mainTabs.some((t) => t.value === requestedTab)
    ? requestedTab
    : (status?.hasActiveAttempt || pendingSubmissionId || completed.length === 0 ? 'take' : 'results');

  const resultTabs = inScopeCompleted.length >= 2
    ? [...inScopeCompleted.map((c) => ({ value: String(c.attemptNumber), label: trf('Lần {0}', { 0: c.attemptNumber }) })), { value: 'compare', label: tr('So sánh năng lực') }]
    : [];
  const requestedView = searchParams.get('view');
  const view = resultTabs.some((t) => t.value === requestedView) ? requestedView : (resultTabs.length ? String(inScopeCompleted.at(-1).attemptNumber) : null);
  const selectedAttempt = view === 'compare' ? null
    : (view ? completed.find((c) => String(c.attemptNumber) === view) : completed.at(-1)) || null;

  const firstTwo = inScopeCompleted.slice(-2);
  const needed = tab !== 'results' ? []
    : view === 'compare' ? firstTwo.map((c) => c.attemptId)
      : selectedAttempt ? [selectedAttempt.attemptId] : [];
  // Completed results are immutable → cache per attempt; switching Lần 1 / Lần 2 / So sánh never refetches.
  const resultA = useQuery({
    queryKey: resultKey(userId, needed[0]),
    queryFn: () => getPlacementResult(needed[0]),
    enabled: signedIn && Boolean(needed[0]),
    staleTime: Infinity,
  });
  const resultB = useQuery({
    queryKey: resultKey(userId, needed[1]),
    queryFn: () => getPlacementResult(needed[1]),
    enabled: signedIn && Boolean(needed[1]),
    staleTime: Infinity,
  });
  const shownResult = view === 'compare' ? null : resultA.data;
  const { canSupplement, isInsufficientForTarget } = getPlacementResultActions(status, shownResult);

  const setParams = (patch) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(patch).forEach(([k, v]) => (v == null || v === '' ? next.delete(k) : next.set(k, String(v))));
    next.delete('attemptId');
    setSearchParams(next, { replace: true });
  };

  async function run(action, { loading, success, errorTitle, key }) {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError('');
    if (loading) notify.loading(tr(loading), '', { key, maxWaitMs: 30000 });
    try {
      await action();
      if (success) notify.success(tr(success), '', { key, replace: Boolean(loading) });
    } catch (err) {
      setError(err.message || tr('Chưa thực hiện được. Vui lòng thử lại.'));
      notify.apiError(err, tr(errorTitle), { key, replace: Boolean(loading) });
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  const refreshAfterChange = async () => {
    // Targeted: placement status/active attempt + learner setup (roadmap gating) — never the whole cache.
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: placementStatusQueryKey(userId) }),
      queryClient.invalidateQueries({ queryKey: activeKey(userId) }),
      invalidateLearnerSetupQueries(queryClient),
    ]);
  };

  const start = () => run(async () => {
    const next = await startPlacementAttempt({ retakeTargetAssessment: inScopeCompleted.length > 0 });
    queryClient.setQueryData(activeKey(userId), next);
    await queryClient.invalidateQueries({ queryKey: placementStatusQueryKey(userId) });
    setParams({ tab: 'take', view: null });
  }, { errorTitle: 'Không thể bắt đầu bài đánh giá', key: 'placement-start' });

  const finish = (completedResult) => {
    queryClient.setQueryData(resultKey(userId, completedResult.attemptId), completedResult);
    queryClient.setQueryData(activeKey(userId), null);
  };

  const submit = (id, saved, answers) => run(async () => {
    await saved;
    const done = await submitPlacementAttempt(id, answers);
    finish(done);
    setDismissedPromptAttemptId(null);
    setReopenedPromptAttemptId(done.attemptId);
    await refreshAfterChange();
    const fresh = queryClient.getQueryData(placementStatusQueryKey(userId));
    const number = fresh?.completedAttempts?.find((c) => c.attemptId === done.attemptId)?.attemptNumber;
    setParams({ tab: 'results', view: number ? String(number) : null });
  }, { loading: 'Đang nộp bài đánh giá…', success: 'Đã nộp bài đánh giá thành công!', errorTitle: 'Chưa nộp được bài đánh giá', key: `placement-submit-${id}` });

  const submitExpired = () => run(async () => {
    const done = await submitPlacementAttempt(pendingSubmissionId, []);
    finish(done);
    setDismissedPromptAttemptId(null);
    setReopenedPromptAttemptId(done.attemptId);
    await refreshAfterChange();
    setParams({ tab: 'results', view: null });
  }, { loading: 'Đang nộp lượt đã hết giờ…', success: 'Đã hoàn tất lượt đánh giá!', errorTitle: 'Chưa nộp được lượt đánh giá', key: 'placement-submit-expired' });

  if (signedIn && status && !hasGoal && !hasProfileGoal && completed.length === 0 && !status.hasActiveAttempt && !pendingSubmissionId) {
    return <Navigate to="/app/?setupGate=placement" replace />;
  }

  const activeAttempt = status?.hasActiveAttempt ? activeQuery.data : null;
  const existingPath = pathQuery.data || null;
  const hasPath = Boolean(existingPath);
  const existingPathLevelId = existingPath?.targetCertificateLevelId ?? existingPath?.targetJlptLevelId ?? null;
  const currentTargetLevelId = status?.targetJlptLevelId ?? profile?.targetJlptLevelId ?? null;
  const existingPathCertName = (existingPath?.certificateTypeName || 'JLPT').trim();
  const existingPathLevelCode = existingPath?.startingStudyLevelCode && existingPath?.targetJlptLevelId === existingPath?.startingJlptLevelId
    ? existingPath.startingStudyLevelCode
    : null;
  const oldPathLabel = existingPathLevelCode
    ? `${existingPathCertName} ${existingPathLevelCode}`
    : existingPathCertName;
  const hasMismatchedExistingPath = Boolean(
    existingPath
    && String(existingPath.status || '').toUpperCase() === 'ACTIVE'
    && existingPathLevelId
    && currentTargetLevelId
    && Number(existingPathLevelId) !== Number(currentTargetLevelId)
    && status?.placementCompatibilityStatus === 'COMPATIBLE',
  );
  const latestScopeAttemptId = inScopeCompleted.at(-1)?.attemptId ?? status?.latestCompletedAttemptId ?? null;
  const roadmapQuotaInfo = resolveFeatureAiQuota(studyAccess?.data, 'AI_LEARNING_PATH', 'learning_path');
  const aiRoadmapCost = roadmapQuotaInfo?.cost ?? 1;
  const aiRemaining = roadmapQuotaInfo?.remaining;
  const isPromptDismissed = Boolean(
    latestScopeAttemptId
    && reopenedPromptAttemptId !== latestScopeAttemptId
    && (dismissedPromptAttemptId === latestScopeAttemptId || readDismissedRoadmapChoice(latestScopeAttemptId)),
  );
  const showRoadmapSwitchModal = Boolean(
    tab === 'results'
    && hasMismatchedExistingPath
    && latestScopeAttemptId
    && !isPromptDismissed,
  );

  const handleKeepOldRoadmap = () => {
    if (latestScopeAttemptId) {
      writeDismissedRoadmapChoice(latestScopeAttemptId);
      setDismissedPromptAttemptId(latestScopeAttemptId);
      setReopenedPromptAttemptId(null);
    }
    notify.info(
      tr('Đã giữ lại lộ trình cũ'),
      tr('Bạn không bị trừ lượt dùng AI. Bạn vẫn có thể tạo lộ trình mới bất cứ lúc nào.'),
      { key: 'placement-keep-old-roadmap' },
    );
  };

  const handleCreateNewRoadmap = () => {
    if (latestScopeAttemptId) {
      writeDismissedRoadmapChoice(latestScopeAttemptId);
      setDismissedPromptAttemptId(latestScopeAttemptId);
      setReopenedPromptAttemptId(null);
    }
    navigate('/roadmap/?generateAi=1&replaceGoal=1');
  };

  const roadmapCta = completed.length > 0 && hasGoal && status?.placementCompatibilityStatus === 'COMPATIBLE' ? (
    hasMismatchedExistingPath ? (
      <Button
        variant="primary"
        size="sm"
        icon={Sparkles}
        iconRight={ArrowRight}
        onClick={() => setReopenedPromptAttemptId(latestScopeAttemptId)}
      >
        {trf('Tạo lộ trình mới ({0})', { 0: displayTarget || certName })}
      </Button>
    ) : (
      <Button as={Link} to="/roadmap/" variant={hasPath ? 'secondary' : 'primary'} size="sm" icon={hasPath ? MapIcon : Sparkles} iconRight={ArrowRight}>
        {tr(hasPath ? 'Xem lộ trình học' : 'Tạo lộ trình học')}
      </Button>
    )
  ) : null;

  // Lần 1 / Lần 2 / So sánh năng lực stay mounted in one persistent card header so the sliding pill animates smoothly across tabs.
  const subTabs = resultTabs.length > 0
    ? <SegmentedControl size="md" value={view} onChange={(v) => setParams({ view: v })} options={resultTabs} label={tr('Kết quả đánh giá')} />
    : null;
  const isCompareView = view === 'compare';
  const headerLevels = isCompareView
    ? (resultA.data && resultB.data ? compareAttempts(resultA.data, resultB.data).levels : [])
    : (resultA.data ? levelResults(resultA.data).map((l) => l.level) : []);
  const headerScope = headerLevels.map(formatJlptLevel).join(' + ');
  const headerTitle = isCompareView
    ? tr('So sánh năng lực')
    : (selectedAttempt?.attemptNumber ? trf('Kết quả lần {0}', { 0: selectedAttempt.attemptNumber }) : tr('Kết quả gần nhất'));
  const headerDate = !isCompareView
    ? formatDateTime24((resultA.data || selectedAttempt)?.submittedAt || (resultA.data || selectedAttempt)?.startedAt)
    : null;

  return (
    <LearnerShell pathname={pathname} breadcrumb={tr('Đánh giá năng lực')}>
      <PageContainer data-page="PlacementAssessment" width="wide" density="comfortable" className="space-y-3.5 text-rp-text">
        <IllustratedPageHeader
          icon="placement"
          tone="navy"
          eyebrow={isJlptGoal ? 'JLPT N5 – N2' : certName}
          title={isJlptGoal ? tr('Đánh giá năng lực JLPT') : trf('Đánh giá năng lực {0}', { 0: certName })}
          description={displayTarget ? trf('Mục tiêu học tập: {0}', { 0: displayTarget }) : null}
          actions={(
            <>
              {mainTabs.length > 1 && (
                <SegmentedControl value={tab} onChange={(v) => setParams({ tab: v })} options={mainTabs} label={tr('Đánh giá năng lực')} />
              )}
              {signedIn && (
                <Button as={Link} to="/onboarding" variant="secondary" size="sm" icon={Repeat2}>{tr('Đổi chứng chỉ / mục tiêu')}</Button>
              )}
              {roadmapCta}
            </>
          )}
        />

        {!signedIn && (
          <Banner tone="info" actions={<Button as={Link} to="/auth" variant="primary" size="sm">{tr('Đăng nhập để làm bài')}</Button>}>
            {tr('Đăng nhập để bắt đầu hoặc xem lại kết quả đánh giá năng lực JLPT của bạn.')}
          </Banner>
        )}
        {(error || statusQuery.error) && (
          <Banner tone="danger" actions={statusQuery.error ? <Button variant="secondary" size="sm" onClick={() => statusQuery.refetch()}>{tr('Thử tải lại')}</Button> : null}>
            {error || statusQuery.error?.message}
          </Banner>
        )}
        {state?.placementMessage && <Banner tone="info">{state.placementMessage}</Banner>}
        {isInsufficientForTarget && status?.placementCompatibilityReason && (
          <Banner
            tone="warning"
            title={trf('Cần đánh giá bổ sung cho mục tiêu {0}', { 0: displayTarget || target })}
            actions={canSupplement ? <Button variant="primary" size="sm" disabled={pending} onClick={start}>{trf('Đánh giá bổ sung {0}', { 0: target })}</Button> : null}
          >
            {status.placementCompatibilityReason}
          </Banner>
        )}

        {signedIn && statusQuery.isLoading ? (
          <Card><SakuraLoader variant="section" context="assessment" label={tr('Đang kiểm tra trạng thái đánh giá năng lực')} delay={160} /></Card>
        ) : status && tab === 'take' ? (
          <div key="take" className="rp-tab-enter">
            {status.hasActiveAttempt ? (
              activeAttempt ? (
                <AssessmentAttemptForm
                  key={activeAttempt.attemptId}
                  attempt={activeAttempt}
                  pending={pending}
                  onSubmit={submit}
                  reportError={setError}
                  syncAttempt={getActivePlacementAttempt}
                />
              ) : (
                <Card><SakuraLoader variant="section" context="assessment" label={tr('Đang tải bài đánh giá')} delay={160} /></Card>
              )
            ) : (
              <div className="flex flex-col gap-4 sm:gap-5" data-section="PlacementStartCard">
                {pendingSubmissionId && <Banner tone="warning" title={tr('Bài đánh giá đã hết giờ')}>{tr('Hãy nộp bài để xem kết quả.')}</Banner>}
                <dl className="m-0 grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.6fr)_minmax(0,1fr)]">
                  {[
                    {
                      key: 'target',
                      icon: GraduationCap,
                      tone: 'mentor',
                      label: isJlptGoal ? tr('Mục tiêu JLPT') : trf('Mục tiêu {0}', { 0: certName }),
                      value: displayTarget || '—',
                    },
                    {
                      key: 'scope',
                      icon: ChartColumn,
                      tone: 'reading',
                      label: tr('Phạm vi đánh giá'),
                      value: (status.plannedAssessmentLevelCodes || []).map(formatJlptLevel).join(' · ')
                        || (isKankenGoal ? tr('Hán tự & Viết tay Kanken') : isJsstGoal ? tr('Nghe hiểu & Nói phản xạ JSST') : displayTarget || '—'),
                    },
                    {
                      key: 'skills',
                      icon: Star,
                      tone: 'vocabulary',
                      label: tr('Kỹ năng được đánh giá'),
                      value: plannedSkills.map((c) => formatSkillLabel(c, tr)).join(' · ')
                        || (isKankenGoal ? tr('Hán tự (Kanji) · Viết tay Kanji') : isJsstGoal ? tr('Nghe hiểu · Nói phản xạ') : '—'),
                    },
                    { key: 'attempts', icon: Clock3, tone: 'kanji', label: tr('Số lượt đánh giá'), value: tr('Không giới hạn') },
                  ].map((item) => (
                    <div key={item.key} className="flex min-w-0 items-center gap-3 rounded-rp-card border border-rp-line bg-rp-surface p-4 shadow-rp-card">
                      <FeatureIcon feature={item.tone} icon={item.icon} size="lg" interactive={false} className="rounded-full" />
                      <div className="min-w-0">
                        <dt className="text-[12px] font-medium text-rp-text-muted">{item.label}</dt>
                        <dd className="m-0 mt-0.5 text-[15px] font-bold text-rp-text">{item.value}</dd>
                      </div>
                    </div>
                  ))}
                </dl>
                <section className="rp-placement-sakura-banner flex min-h-[320px] flex-col justify-center rounded-rp-card border border-rp-line px-6 py-10 shadow-rp-card sm:px-10 sm:py-12" aria-labelledby="placement-start-title">
                  <div className="max-w-[520px] sm:max-w-[52%] lg:max-w-[46%]">
                    <h2 id="placement-start-title" className="m-0 text-[24px] font-bold leading-tight text-rp-text sm:text-[28px]">
                      {isKankenGoal
                        ? trf('Sẵn sàng đánh giá {0}?', { 0: displayTarget || 'Kanken' })
                        : isJsstGoal
                          ? trf('Sẵn sàng đánh giá {0}?', { 0: displayTarget || 'JSST' })
                          : isNonJlptGoal
                            ? trf('Mục tiêu hiện tại: {0}', { 0: displayTarget })
                            : tr('Sẵn sàng khám phá năng lực?')}
                    </h2>
                    <p className="m-0 mt-3 text-[14.5px] leading-relaxed text-rp-text-2">
                      {isKankenGoal
                        ? tr('Bài đánh giá Kanken kết hợp trắc nghiệm nhận diện Hán tự và bài thực hành vẽ tay Kanji trực tiếp trên bảng viết để đo chính xác nền tảng chữ Hán hiện tại của bạn.')
                        : isJsstGoal
                          ? tr('Bài đánh giá JSST kết hợp phần Nghe hiểu tình huống tiếng Nhật và phần Nói phản xạ qua micro để đo mức độ giao tiếp thực tế của bạn.')
                          : isNonJlptGoal
                            ? tr('Chứng chỉ hiện tại chưa có bài đánh giá đầu vào. Bạn có thể đổi sang chứng chỉ khác bất cứ lúc nào.')
                            : tr('Bắt đầu bài đánh giá để nhận phân tích chi tiết và lộ trình học phù hợp.')}
                    </p>
                    <div className="mt-6 flex flex-wrap items-center gap-2">
                      {pendingSubmissionId ? (
                        <Button variant="primary" size="lg" disabled={pending} onClick={submitExpired}>{tr('Nộp bài đánh giá')}</Button>
                      ) : isNonJlptGoal ? (
                        <Button as={Link} to="/onboarding" variant="secondary" size="lg" icon={Repeat2}>
                          {tr('Đổi chứng chỉ khác')}
                        </Button>
                      ) : !hasGoal ? (
                        <Button as={Link} to="/onboarding" variant="primary" size="lg" icon={Repeat2} iconRight={ArrowRight}>
                          {tr('Chọn chứng chỉ & mục tiêu')}
                        </Button>
                      ) : (
                        <>
                          <Button variant="primary" size="lg" icon={PlayCircle} iconRight={ArrowRight} disabled={pending || !hasGoal || status.canStartNewAttempt === false} onClick={start}>
                            {inScopeCompleted.length > 0 ? trf('Bắt đầu lượt {0}', { 0: (allowance?.started ?? inScopeCompleted.length) + 1 }) : tr('Bắt đầu đánh giá')}
                          </Button>
                          {isKankenGoal && (
                            <Button as={Link} to="/kanji/" variant="secondary" size="lg">
                              {tr('Ôn tập Thư viện Kanji')}
                            </Button>
                          )}
                          {isJsstGoal && (
                            <Button as={Link} to="/riki/speaking" variant="secondary" size="lg">
                              {tr('Luyện nói JSST với AI')}
                            </Button>
                          )}
                        </>
                      )}
                    </div>
                    {!isNonJlptGoal && (
                      <p className="m-0 mt-3 text-[12.5px] text-rp-text-muted">{tr('Số câu và thời gian làm bài hiển thị khi bạn bắt đầu.')}</p>
                    )}
                  </div>
                </section>
              </div>
            )}
          </div>
        ) : status && tab === 'results' ? (
          <div className="space-y-3.5">
            {hasMismatchedExistingPath && (
              <Banner
                tone="info"
                title={trf('Bạn vừa đổi mục tiêu sang {0} và hoàn thành đánh giá năng lực', { 0: displayTarget || certName })}
                actions={(
                  <div className="flex flex-wrap items-center gap-2">
                    <Button variant="primary" size="sm" icon={Sparkles} onClick={handleCreateNewRoadmap}>
                      {trf('Tạo lộ trình mới (-{0} lượt AI)', { 0: aiRoadmapCost })}
                    </Button>
                    <Button as={Link} to="/roadmap/" variant="secondary" size="sm" icon={MapIcon}>
                      {tr('Giữ & xem lộ trình cũ')}
                    </Button>
                  </div>
                )}
              >
                {trf('Hiện bạn vẫn đang giữ lộ trình cũ ({0}). Tạo lộ trình AI mới sẽ phù hợp với {1} và trừ {2} lượt dùng AI.', {
                  0: oldPathLabel,
                  1: displayTarget || certName,
                  2: aiRoadmapCost,
                })}
              </Banner>
            )}
            <Card className="flex flex-col gap-3.5 p-4 sm:p-5">
              <ResultCardHeader
                title={headerTitle}
                chip={headerScope ? <Badge tone="brand" icon={false} size="sm">{headerScope}</Badge> : null}
                aside={subTabs}
                date={headerDate}
              />
              <div key={view || 'single'} className="rp-tab-enter flex flex-col gap-4">
                {view === 'compare' ? (
                  resultA.data && resultB.data ? (
                    <PlacementComparisonView first={resultA.data} second={resultB.data} embedded />
                  ) : resultA.isError || resultB.isError ? (
                    <Banner tone="danger">{tr('Không tải được kết quả đánh giá.')}</Banner>
                  ) : (
                    <SakuraLoader variant="section" context="assessment" label={tr('Đang tải kết quả')} delay={160} />
                  )
                ) : resultA.data ? (
                  <PlacementResultView
                    result={resultA.data}
                    attemptNumber={selectedAttempt?.attemptNumber ?? null}
                    targetLevel={target}
                    canSupplement={canSupplement}
                    onSupplement={start}
                    animate={resultA.isFetchedAfterMount}
                    embedded
                  />
                ) : resultA.isError ? (
                  <Banner tone="danger">{tr('Không tải được kết quả đánh giá.')}</Banner>
                ) : (
                  <SakuraLoader variant="section" context="assessment" label={tr('Đang tải kết quả')} delay={160} />
                )}
              </div>
            </Card>
          </div>
        ) : null}
      </PageContainer>

      <Modal
        variant="confirm"
        open={showRoadmapSwitchModal}
        onClose={handleKeepOldRoadmap}
        title={trf('Tạo lộ trình mới cho {0}?', { 0: displayTarget || certName })}
        description={trf('Bạn vừa đổi chứng chỉ sang {0} và hoàn thành bài đánh giá năng lực.', { 0: displayTarget || certName })}
        size="md"
        footer={(
          <>
            <Button variant="secondary" onClick={handleKeepOldRoadmap}>
              {tr('Giữ lại lộ trình cũ')}
            </Button>
            <Button variant="primary" icon={Sparkles} iconRight={ArrowRight} onClick={handleCreateNewRoadmap}>
              {trf('Tạo lộ trình mới (-{0} lượt AI)', { 0: aiRoadmapCost })}
            </Button>
          </>
        )}
      >
        <div className="space-y-3 text-sm leading-6 text-rp-text-2">
          <p className="m-0">
            {trf('Hệ thống ghi nhận bạn vẫn đang có lộ trình học cũ ({0}). Bạn muốn tạo 1 lộ trình AI mới phù hợp với mục tiêu hiện tại là {1} hay giữ lại lộ trình cũ?', {
              0: oldPathLabel,
              1: displayTarget || certName,
            })}
          </p>
          <div className="rounded-xl border border-rp-brand-border/70 bg-rp-brand-tint/40 px-3.5 py-2.5 text-xs text-rp-text">
            <p className="m-0 font-semibold text-rp-brand-strong">
              {trf('• Tạo lộ trình mới: Trừ {0} lượt dùng AI', { 0: aiRoadmapCost })}
              {aiRemaining != null && Number.isFinite(Number(aiRemaining))
                ? ` (${trf('còn {0} lượt', { 0: aiRemaining })})`
                : ''}
            </p>
            <p className="m-0 mt-1 text-rp-text-2">
              {tr('• Giữ lại lộ trình cũ: Không trừ lượt dùng AI nào, tiến độ cũ vẫn được bảo toàn.')}
            </p>
          </div>
        </div>
      </Modal>
    </LearnerShell>
  );
}
