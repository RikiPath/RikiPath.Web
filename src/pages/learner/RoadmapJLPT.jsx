import { useLocale } from '@/locales/locale.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { LockKeyhole } from 'lucide-react';

import { LearnerShell } from '@/layouts';
import { useStudyAccess } from '@/features/entitlements/useStudyAccess.js';
import { resolveFeatureAiQuota } from '@/features/checkout/planGroups.js';
import { LearningPathUnlockGuide } from '@/features/learning-path/components/LearningPathUnlockGuide.jsx';
import { LockedAiRoadmapCard, RoadmapSetupState } from '@/features/learning-path/components/RoadmapSetupState.jsx';
import RikiGenerationDialog from '@/features/learning-path/components/RikiGenerationDialog.jsx';
import { useLearningPathGeneration } from '@/features/learning-path/hooks/useLearningPathGeneration.js';
import { setRoadmapMode } from '@/features/profile/api/profileApi.js';
import { normalizeRoadmapMode } from '@/features/learning-path/adaptiveRoadmapModel.js';
import { invalidateLearnerSetupQueries, useLearningPathAccess } from '@/features/learning-path/useLearningPathAccess.js';
import { readRoadmapView, writeRoadmapView } from '@/features/learning-path/roadmapNavigationModel.js';
import { buildAiRoadmapTree } from '@/features/learning-path/roadmapTreeModel.js';
import { useLearnerProfile } from '@/features/dashboard/hooks/useLearnerHome.js';
import { IllustratedPageHeader } from '@/features/learner-ui';
import AiLearningPathPanel from './AiLearningPathPanel.jsx';
import StandardAssessmentRoadmap from './StandardAssessmentRoadmap.jsx';
import { Badge, Banner, Button, Card, ContextualErrorState, SakuraLoader, StaleDataBar, Tabs, notify } from '@/components/ui';
import Icon from '@/components/ui/Icon.jsx';

export default function RoadmapJLPT() {
  const { trf, tr } = useLocale();
  const location = useLocation();
  const { pathname } = location;
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { data: profile, isError: profileError, isFetching: profileFetching, refetch: retryProfile } = useLearnerProfile();
  const roadmapAccess = useLearningPathAccess();
  const studyAccess = useStudyAccess();
  const preferredLevel = profile?.targetJlptLevelName || roadmapAccess.setupState?.targetJlptLevelName || null;
  const certName = (
    profile?.targetCertificateTypeName
    || roadmapAccess.setupState?.certificateTypeCode
    || 'JLPT'
  ).trim();
  const [selectedMode, setSelectedMode] = useState(null);
  const autoTriggeredRef = useRef(false);
  const triggerGenerate = searchParams.get('generateAi') === '1';
  const replaceGoal = searchParams.get('replaceGoal') === '1';

  const setupPending = roadmapAccess.enabled && roadmapAccess.isPending && !profile;
  const setupError = roadmapAccess.enabled && roadmapAccess.isError && !profile;
  const hasConfirmedGoal = roadmapAccess.hasConfirmedGoal;
  const standardEligible = roadmapAccess.standardRoadmapEligible;
  const aiEligible = roadmapAccess.aiRoadmapEligible;
  const setupIncomplete = !hasConfirmedGoal || !standardEligible || !roadmapAccess.hasInitializedRoadmap;

  const defaultMode = aiEligible
    ? (triggerGenerate ? 'AI_PERSONALIZED' : normalizeRoadmapMode(profile?.learningMode))
    : 'STANDARD';
  const activeMode = selectedMode ?? defaultMode;

  const modeMutation = useMutation({
    mutationFn: (nextMode) => setRoadmapMode(nextMode),
    onSuccess: async (updatedProfile, nextMode) => {
      setSelectedMode(nextMode);
      if (updatedProfile) {
        notify.success(
          nextMode === 'AI_PERSONALIZED'
            ? tr('Đã chuyển sang Lộ trình cá nhân hóa AI')
            : tr('Đã chuyển sang Lộ trình hệ thống đề xuất'),
          '',
          { key: 'roadmap-mode-switch', replace: true },
        );
      }
      await Promise.allSettled([invalidateLearnerSetupQueries(queryClient)]);
    },
    onError: (err) => {
      setSelectedMode(null);
      notify.apiError(err, tr('Không thể chuyển chế độ lộ trình'), { key: 'roadmap-mode-switch' });
    },
  });

  function clearRoadmapView() {
    if (!searchParams.has('stage') && !searchParams.has('day')) return;
    setSearchParams(writeRoadmapView(searchParams, {}), { replace: true });
  }

  function handleModeChange(nextMode) {
    const normalized = normalizeRoadmapMode(nextMode);
    // Switching tabs only changes which roadmap is shown: never generates a path or spends AI credits.
    clearRoadmapView();
    if (normalized === 'AI_PERSONALIZED' && !aiEligible) {
      // State C: allow viewing the locked AI explanation tab without mutating server mode or generating AI.
      setSelectedMode('AI_PERSONALIZED');
      return;
    }
    setSelectedMode(normalized);
    if (profile && !modeMutation.isPending) {
      modeMutation.mutate(normalized);
    }
  }

  async function handleActivateStandard() {
    try {
      await roadmapAccess.activateStandardRoadmap();
      setSelectedMode('STANDARD');
      notify.success(
        tr('Lộ trình tiêu chuẩn đã sẵn sàng!'),
        '',
        { key: 'roadmap-activate-standard' },
      );
    } catch (err) {
      notify.apiError(err, tr('Chưa tạo được lộ trình. Vui lòng thử lại.'), { key: 'roadmap-activate-standard' });
    }
  }

  // Generation outcome (success, failure, credits) is shown inside the Riki dialog from real server status.
  const { setLatestPath } = roadmapAccess;
  const handleGenerationSucceeded = useCallback((path) => {
    if (path) setLatestPath(path);
    setSelectedMode('AI_PERSONALIZED');
  }, [setLatestPath]);
  const generation = useLearningPathGeneration({
    enabled: roadmapAccess.enabled,
    onSucceeded: handleGenerationSucceeded,
  });

  function handleExploreGeneratedPath() {
    generation.dismiss();
    setSelectedMode('AI_PERSONALIZED');
    clearRoadmapView();
    window.requestAnimationFrame(() => {
      document.getElementById('ai-roadmap-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  useEffect(() => {
    if (
      !triggerGenerate ||
      !roadmapAccess.enabled ||
      roadmapAccess.isPending ||
      autoTriggeredRef.current ||
      generation.isRunning
    ) {
      return;
    }
    // Always strip the query param so reloads don't re-trigger; only call AI generation when eligible.
    autoTriggeredRef.current = true;
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('generateAi');
    nextParams.delete('replaceGoal');
    setSearchParams(nextParams, { replace: true });

    const matchesCurrentGoal = Boolean(roadmapAccess.setupState?.activeAiRoadmapMatchesGoal);
    if (aiEligible && (!roadmapAccess.hasActiveAiPath || replaceGoal || !matchesCurrentGoal)) {
      generation.start();
    }
  }, [
    triggerGenerate,
    replaceGoal,
    roadmapAccess.enabled,
    roadmapAccess.isPending,
    roadmapAccess.hasActiveAiPath,
    roadmapAccess.setupState?.activeAiRoadmapMatchesGoal,
    aiEligible,
    searchParams,
    setSearchParams,
    generation,
  ]);

  useEffect(() => {
    if (!roadmapAccess.hasActiveAiPath) return;
    if (location.hash === '#self-study-roadmap-title' || location.hash === '#ai-roadmap-title' || location.hash === '#ai-roadmap-panel') {
      document.getElementById('ai-roadmap-panel')?.scrollIntoView({ block: 'start' });
    }
  }, [location.hash, roadmapAccess.hasActiveAiPath]);

  const roadmapQuotaInfo = resolveFeatureAiQuota(studyAccess?.data, 'AI_LEARNING_PATH', 'learning_path');
  const aiUsesRemaining = roadmapQuotaInfo?.remaining;
  const aiRoadmapCost = roadmapQuotaInfo?.cost ?? 1;
  const aiPath = roadmapAccess.hasActiveAiPath || roadmapAccess.hasDraftAiPreview ? roadmapAccess.latestPath : null;
  const aiPathMismatchesCurrentGoal = Boolean(
    aiPath
    && String(aiPath.status || '').toUpperCase() === 'ACTIVE'
    && roadmapAccess.setupState?.activeAiRoadmapMatchesGoal === false
    && aiEligible,
  );
  const aiPathOldCertLabel = aiPath?.certificateTypeName ? String(aiPath.certificateTypeName).trim() : 'JLPT';
  const aiTree = useMemo(
    () => (aiPath ? buildAiRoadmapTree(aiPath, { targetLevelLabel: preferredLevel }) : null),
    [aiPath, preferredLevel],
  );
  // AI Stage Detail (?stage=phase-N): like /roadmap/stages/:id it replaces the page header and tabs.
  const aiStageId = readRoadmapView(searchParams).stageId;
  const aiStageView = activeMode === 'AI_PERSONALIZED' && aiEligible && !setupIncomplete
    && Boolean(aiStageId && aiTree?.branches.some((branch) => branch.id === aiStageId));
  const aiPanel = aiPath ? (
    <AiLearningPathPanel
      path={aiPath}
      tree={aiTree}
      targetLevelLabel={preferredLevel}
      setLatestPath={setLatestPath}
      refetchPath={roadmapAccess.refetch}
      onUpdateAi={generation.start}
      updatingAi={generation.isRunning}
      onShowUpdateProgress={generation.reopen}
      aiCost={aiRoadmapCost}
      aiUsesRemaining={aiUsesRemaining}
    />
  ) : null;

  return (
    <LearnerShell pathname={pathname} breadcrumb={aiStageView ? tr('Chi tiết chặng') : tr('Lộ trình của tôi')}>
      <main
        data-page="RoadmapJLPT"
        data-setup-stage={roadmapAccess.setupStage}
        className="rp-container rp-cq py-[var(--rp-space-page-y)] text-rp-text"
      >
        {setupPending ? (
          <Card className="p-6">
            <SakuraLoader variant="section" context="roadmap" label={tr('Đang kiểm tra trạng thái lộ trình của bạn')} delay={120} />
          </Card>
        ) : setupError ? (
          <Card className="p-6">
            <ContextualErrorState
              compact
              error={roadmapAccess.error}
              title={tr('Chưa kiểm tra được trạng thái lộ trình')}
              onRetry={() => roadmapAccess.refetch()}
              retrying={roadmapAccess.isFetching}
            />
          </Card>
        ) : aiStageView ? (
          aiPanel
        ) : setupIncomplete ? (
          <>
            <IllustratedPageHeader
              icon="roadmap"
              tone="sakura"
              compact
              className="mb-4"
              eyebrow={trf('Lộ trình {0}', { 0: certName })}
              title={tr('Lộ trình học của tôi')}
              description={
                hasConfirmedGoal
                  ? tr('Hoàn tất đánh giá năng lực hoặc chọn lộ trình tiêu chuẩn để bắt đầu học.')
                  : tr('Đặt mục tiêu và đánh giá năng lực để nhận lộ trình học phù hợp với bạn.')
              }
              badges={
                hasConfirmedGoal && preferredLevel ? (
                  <Badge tone="brand" size="sm" icon={false}>
                    {trf('Mục tiêu {0} {1}', { 0: certName, 1: preferredLevel })}
                  </Badge>
                ) : null
              }
              actions={
                hasConfirmedGoal ? (
                  <Link
                    to="/onboarding"
                    className="rp-focus rp-press inline-flex h-10 items-center gap-2 rounded-xl border border-rp-line bg-white px-4 text-sm font-semibold text-rp-brand-strong shadow-rp-xs hover:border-rp-brand-border hover:bg-rp-brand-tint"
                  >
                    <Icon name="flag" className="text-[18px]" />
                    {tr('Đổi mục tiêu')}
                  </Link>
                ) : null
              }
            />

            <RoadmapSetupState
              variant="page"
              flow={roadmapAccess}
              targetLevelName={preferredLevel}
              certificateTypeName={certName}
              onActivateStandard={standardEligible ? handleActivateStandard : undefined}
              activatingStandard={roadmapAccess.activatingStandardRoadmap}
              activateStandardError={roadmapAccess.activateStandardError}
              onGenerateAi={aiEligible ? generation.start : undefined}
              generatingAi={generation.isRunning}
              aiQuota={roadmapQuotaInfo}
            />
          </>
        ) : (
          <>
            <IllustratedPageHeader
              icon="roadmap"
              tone="sakura"
              compact
              className="mb-4"
              eyebrow={trf('Lộ trình {0}', { 0: certName })}
              title={tr('Lộ trình học của tôi')}
              description={tr('Biết mình đang ở chặng nào, đã hoàn thành bao nhiêu và nên học gì tiếp theo.')}
              badges={
                <>
                  {preferredLevel && (
                    <Badge tone="brand" size="sm" icon={false}>
                      {trf('Mục tiêu {0} {1}', { 0: certName, 1: preferredLevel })}
                    </Badge>
                  )}
                </>
              }
              actions={
                <Link
                  to="/onboarding"
                  className="rp-focus rp-press inline-flex h-10 items-center gap-2 rounded-xl border border-rp-line bg-white px-4 text-sm font-semibold text-rp-brand-strong shadow-rp-xs hover:border-rp-brand-border hover:bg-rp-brand-tint"
                >
                  <Icon name="flag" className="text-[18px]" />
                  {tr('Đổi mục tiêu')}
                </Link>
              }
            />

            {profileError && (
              <StaleDataBar
                className="mb-4"
                label={tr('Chưa tải được mục tiêu JLPT cá nhân — đang hiển thị lộ trình tham khảo.')}
                onRetry={() => retryProfile()}
                retrying={profileFetching}
              />
            )}

            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <Tabs
                variant="pill"
                size="md"
                fullWidthOnMobile
                className="max-sm:[&_button]:px-2 max-sm:[&_button]:text-xs"
                label={tr('Chế độ lộ trình')}
                value={activeMode}
                onChange={handleModeChange}
                tabs={[
                  { value: 'STANDARD', label: tr('Lộ trình hệ thống đề xuất') },
                  {
                    value: 'AI_PERSONALIZED',
                    label: tr('Lộ trình cá nhân hóa AI'),
                    icon: !aiEligible ? LockKeyhole : undefined,
                  },
                ]}
              />
              {modeMutation.isPending && (
                <span className="text-xs text-rp-text-muted">{tr('Đang lưu chế độ lộ trình…')}</span>
              )}
            </div>

            {activeMode === 'AI_PERSONALIZED' ? (
              !aiEligible ? (
                <LockedAiRoadmapCard
                  targetLevelName={preferredLevel}
                  certificateTypeName={certName}
                  onBackToStandard={() => setSelectedMode('STANDARD')}
                />
              ) : roadmapAccess.isPending && !generation.isRunning ? (
                <Card className="mb-5">
                  <SakuraLoader variant="section" context="roadmap" label={tr('Đang kiểm tra lộ trình AI của bạn')} delay={120} />
                </Card>
              ) : roadmapAccess.isError && !roadmapAccess.latestPath ? (
                <Card className="mb-5">
                  <ContextualErrorState
                    compact
                    error={roadmapAccess.error}
                    title={tr('Chưa kiểm tra được trạng thái lộ trình')}
                    onRetry={() => roadmapAccess.refetch()}
                    retrying={roadmapAccess.isFetching}
                  />
                </Card>
              ) : !roadmapAccess.hasActiveAiPath && !roadmapAccess.hasDraftAiPreview ? (
                <Card className="mb-5 p-5 sm:p-7" data-gate="ai-learning-path-required">
                  <LearningPathUnlockGuide
                    flow={roadmapAccess}
                    targetLevelName={preferredLevel}
                    latestAttemptId={roadmapAccess.placementStatus?.latestCompletedAttemptId}
                    generating={generation.isRunning}
                    onGenerateAi={generation.start}
                    onShowProgress={generation.isRunning && !generation.dialogOpen ? generation.reopen : undefined}
                    aiQuota={roadmapQuotaInfo}
                    headingAs="h2"
                  />
                </Card>
              ) : (
                <>
                  {aiPathMismatchesCurrentGoal && (
                    <Banner
                      tone="info"
                      className="mb-4"
                      title={trf('Bạn đang giữ lộ trình cũ ({0})', { 0: aiPathOldCertLabel })}
                      actions={(
                        <Button
                          variant="primary"
                          size="sm"
                          loading={generation.isRunning}
                          disabled={generation.isRunning}
                          onClick={generation.start}
                        >
                          {trf('Tạo lộ trình mới cho {0} {1} (-{2} lượt AI)', {
                            0: certName,
                            1: preferredLevel || '',
                            2: aiRoadmapCost,
                          })}
                        </Button>
                      )}
                    >
                      {trf('Lộ trình AI hiện tại thuộc mục tiêu trước đó. Bạn có thể tiếp tục học lộ trình cũ hoặc tạo lộ trình mới phù hợp với {0} {1} (trừ {2} lượt dùng AI).', {
                        0: certName,
                        1: preferredLevel || '',
                        2: aiRoadmapCost,
                      })}
                    </Banner>
                  )}
                  {aiPanel}
                </>
              )
            ) : (
              <StandardAssessmentRoadmap />
            )}
          </>
        )}
      </main>
      <RikiGenerationDialog
        open={generation.dialogOpen && generation.phase !== 'idle'}
        phase={generation.phase}
        status={generation.status}
        failure={generation.failure}
        isPreview={generation.isPreview}
        planDays={generation.result?.planDurationDays ?? generation.status?.planDurationDays}
        targetLevelName={preferredLevel}
        canMinimize={generation.canMinimize}
        onMinimize={generation.minimize}
        onRetry={generation.start}
        onExplore={handleExploreGeneratedPath}
        onDismiss={generation.dismiss}
      />
    </LearnerShell>
  );
}
