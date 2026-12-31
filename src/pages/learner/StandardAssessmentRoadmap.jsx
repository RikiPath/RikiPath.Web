import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, ClipboardCheck } from 'lucide-react';
import { Banner, Button, Card, ContextualErrorState, EmptyState, SakuraLoader } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import { getStudyStreak } from '@/features/progress/api/analyticsApi.js';
import { diagnoseLearningRhythm } from '@/utils/diagnostics/roadmapInsightEngine.js';
import { RoadmapSetupState } from '@/features/learning-path/components/RoadmapSetupState.jsx';
import { useLearningPathAccess } from '@/features/learning-path/useLearningPathAccess.js';
import { useJourneyRoadmap } from '@/features/learning-journey/useJourneyRoadmap.js';
import {
  resolveNextStep,
  skillNameLabel,
  stageKey,
  stageProgress,
  toJourneyStageView,
} from '@/features/learning-journey/journeyModel.js';
import { stageDetailPath } from '@/features/learning-journey/lessonNavigation.js';
import { cleanLessonTitle, sanitizeLearnerCopy } from '@/features/learning-journey/utils/lessonTextCleaners.js';
import RoadmapStageTree from '@/features/learning-path/components/RoadmapStageTree.jsx';
import NextLearningCard from '@/features/learning-journey/components/NextLearningCard.jsx';
import RoadmapProgressCard from '@/features/learning-journey/components/RoadmapProgressCard.jsx';
import { RoadmapOverviewLayout } from '@/features/learning-journey/components/StageDetailLayout.jsx';

/**
 * Standard (system) roadmap rendered as the Learning Journey Map — Tier 1 of the learning journey.
 * Stages, lessons, locks and recommendations all come from Adaptive Roadmap V2 (`/StandardRoadmap/adaptive`).
 */
export default function StandardAssessmentRoadmap() {
  const { tr, trf } = useLocale();
  const [nowMs] = useState(() => Date.now());
  const roadmapAccess = useLearningPathAccess();
  const journey = useJourneyRoadmap({ enabled: !roadmapAccess.isPending && roadmapAccess.standardRoadmapEligible });
  const { roadmapQuery, roadmap, overview, subscriptionQuery, requiresPlan, errorCode, isPreview } = journey;
  const streakQuery = useQuery({
    queryKey: ['learner', 'study-streak'],
    queryFn: getStudyStreak,
    enabled: Boolean(!isPreview && journey.enabled && roadmap),
    staleTime: 60_000,
    retry: false,
  });

  if (isPreview) {
    return (
      <Card aria-labelledby="self-study-roadmap-title" className="scroll-mt-6">
        <h2 id="self-study-roadmap-title" className="text-[17px] font-semibold text-rp-text">{tr('Lộ trình hệ thống đề xuất')}</h2>
        <p className="mt-2 text-sm text-rp-text-muted">{tr('Lộ trình thích ứng theo năng lực hiển thị khi đăng nhập bằng tài khoản học viên.')}</p>
      </Card>
    );
  }

  if ((roadmapAccess.isPending && roadmapAccess.enabled) || (roadmapQuery.isPending && journey.enabled)) {
    return (
      <Card>
        <SakuraLoader variant="section" context="roadmap" label={tr('Đang tải lộ trình học của bạn')} delay={160} />
      </Card>
    );
  }

  if (
    !roadmapAccess.standardRoadmapEligible ||
    errorCode === 'STANDARD_ROADMAP_PLACEMENT_REQUIRED' ||
    errorCode === 'PLACEMENT_IN_PROGRESS' ||
    errorCode === 'PLACEMENT_PENDING_SUBMISSION' ||
    errorCode === 'STUDY_LEVEL_REQUIRED'
  ) {
    return (
      <RoadmapSetupState
        variant="page"
        flow={roadmapAccess}
        targetLevelName={roadmapAccess.profile?.targetJlptLevelName}
      />
    );
  }

  if (roadmapQuery.isError) {
    return (
      <Card>
        <ContextualErrorState
          compact
          error={roadmapQuery.error}
          title={tr('Chưa tải được lộ trình học')}
          onRetry={() => roadmapQuery.refetch()}
          retrying={roadmapQuery.isFetching}
        />
      </Card>
    );
  }

  if (!roadmap) return null;

  const { stages, totalLessons, completedLessons, currentStage } = overview;
  const certName = (
    roadmapAccess.profile?.targetCertificateTypeName
    || roadmapAccess.setupState?.certificateTypeCode
    || 'JLPT'
  ).trim();
  const certUpper = certName.toUpperCase();
  const finalAction = certUpper === 'KANKEN'
    ? { to: '/kanji/', label: 'Luyện viết & Hán tự Kanji' }
    : certUpper === 'JSST'
      ? { to: '/riki/speaking', label: 'Luyện nói JSST với AI' }
      : { to: '/mock-tests/', label: 'Làm đề thi thử JLPT' };
  const nextStep = resolveNextStep(roadmap, overview);
  const focusStage = nextStep?.stage ?? currentStage;
  const focusIndex = focusStage ? stages.indexOf(focusStage) : -1;
  const stepStageIndex = nextStep?.stage ? stages.indexOf(nextStep.stage) : -1;
  const focusProgress = focusStage ? stageProgress(focusStage) : null;
  const finished = totalLessons > 0 && completedLessons >= totalLessons;
  const levelPath = roadmap.currentStudyLevelName && roadmap.currentStudyLevelName !== roadmap.targetJlptLevelName
    ? `${roadmap.currentStudyLevelName} → ${roadmap.targetJlptLevelName}`
    : roadmap.targetJlptLevelName;
  const recentSkills = [];
  for (const s of stages || []) {
    for (const l of s.lessons || []) {
      if (l.isCompleted) recentSkills.push(l.skillName || l.title || '');
    }
  }
  const lastActMs = streakQuery.data?.lastActivityDate ? Date.parse(streakQuery.data.lastActivityDate) : NaN;
  const daysSinceLastActivity = Number.isFinite(lastActMs)
    ? Math.max(0, Math.floor((nowMs - lastActMs) / 86400000))
    : null;
  const rhythm = diagnoseLearningRhythm(
    {
      completedCount: completedLessons,
      streakDays: streakQuery.data?.currentStreakDays ?? 0,
      daysSinceLastActivity,
      stageIndex: (stepStageIndex >= 0 ? stepStageIndex : Math.max(0, focusIndex)) + 1,
      totalStages: stages.length || 3,
      stageCompletedCount: focusProgress?.completed ?? 0,
      stageTotalCount: focusProgress?.total ?? 0,
      remainingLessonsInStage: Math.max(1, (focusProgress?.total ?? 0) - (focusProgress?.completed ?? 0)),
      recentSkillCodes: recentSkills.slice(-5),
      nextSkillCode: nextStep?.skillName,
    },
    { tr, trf },
  );

  return (
    <div id="self-study-roadmap-title" className="scroll-mt-6 space-y-4" data-roadmap-type="standard">
      {subscriptionQuery.isPending && (
        <SakuraLoader variant="inline" context="payment" label={tr('Đang kiểm tra quyền tự học')} delay={160} />
      )}
      {requiresPlan && (
        <Banner
          tone="warning"
          actions={(
            <>
              <Button as={Link} to="/plans/" variant="primary" size="sm">{tr('Mua gói ngay')}</Button>
              <Button variant="secondary" size="sm" loading={subscriptionQuery.isFetching} onClick={() => subscriptionQuery.refetch()}>
                {tr('Kiểm tra lại quyền')}
              </Button>
            </>
          )}
        >
          {tr('Bạn cần gói tự học đang hiệu lực để mở bài và làm bài luyện tập.')}
        </Banner>
      )}

      {stages.length === 0 ? (
        <Card>
          <EmptyState
            variant="compact"
            illustration="book"
            title={trf('Kho học liệu chưa có bài học {0} {1} khả dụng.', { 0: certName, 1: roadmap.targetJlptLevelName || '' })}
            description={tr('Nội dung sẽ xuất hiện khi bài học được duyệt và công bố.')}
          />
        </Card>
      ) : (
        <RoadmapStageTree
          variant="standard"
          title={tr('Các chặng của lộ trình hệ thống')}
          description={tr('Chọn một chặng để xem bài học và bài kiểm tra cuối chặng.')}
          stages={stages.map((stage) => {
            const view = toJourneyStageView(stage);
            return {
              ...view,
              rangeLabel: [
                view.total > 0 ? trf('{0} bài học', { 0: view.total }) : null,
                view.minutes > 0 ? trf('~{0} phút', { 0: view.minutes }) : null,
                view.checkpoint ? (view.checkpoint.passed ? tr('Đã hoàn thành kiểm tra chặng') : tr('Có kiểm tra cuối chặng')) : null,
              ].filter(Boolean).join(' · '),
            };
          })}
          currentKey={focusStage ? stageKey(focusStage) : null}
          goal={{
            reached: finished,
            title: roadmap.targetJlptLevelName ? `${certName} ${roadmap.targetJlptLevelName}` : trf('Mục tiêu {0}', { 0: certName }),
            lines: [totalLessons > 0 ? trf('{0} bài học', { 0: totalLessons }) : null],
            action: finalAction,
          }}
        />
      )}

      <RoadmapOverviewLayout
        progress={(
          <RoadmapProgressCard
            completed={completedLessons}
            total={totalLessons}
            countLabel={totalLessons > 0 ? trf('{0}/{1} bài', { 0: completedLessons, 1: totalLessons }) : null}
            positionLabel={finished
              ? tr('Đã hoàn thành lộ trình')
              : focusIndex >= 0 ? trf('Đang ở chặng {0}', { 0: focusIndex + 1 }) : null}
            rows={[
              { label: tr('Mục tiêu'), value: roadmap.targetJlptLevelName ? `${certName} ${roadmap.targetJlptLevelName}` : null },
              { label: tr('Lộ trình'), value: levelPath && levelPath !== roadmap.targetJlptLevelName ? levelPath : null },
              { label: tr('Số chặng'), value: stages.length || null },
              { label: tr('Nhịp học'), value: roadmap.dailyStudyMinutes > 0 ? trf('{0} phút/ngày', { 0: roadmap.dailyStudyMinutes }) : null },
            ]}
            actions={roadmap.placementAttemptId ? (
              <Button as={Link} to={`/app/placement-test/?attemptId=${roadmap.placementAttemptId}`} variant="secondary" size="sm" icon={ClipboardCheck}>
                {tr('Xem kết quả đánh giá')}
              </Button>
            ) : (
              <Button as={Link} to="/app/placement-test" variant="secondary" size="sm" icon={ClipboardCheck}>
                {tr('Làm bài đánh giá năng lực')}
              </Button>
            )}
          />
        )}
        today={(
          <NextLearningCard
            step={nextStep ? {
              kind: nextStep.kind,
              title: cleanLessonTitle(nextStep.title, roadmap.targetJlptLevelName),
              meta: [
                stepStageIndex >= 0 ? trf('Chặng {0}', { 0: stepStageIndex + 1 }) : null,
                nextStep.skillName ? tr(skillNameLabel(nextStep.skillName)) : null,
                nextStep.minutes > 0 ? trf('{0} phút', { 0: nextStep.minutes }) : null,
                nextStep.questionCount > 0 ? trf('{0} câu hỏi', { 0: nextStep.questionCount }) : null,
              ],
              rhythmBadge: { label: rhythm.badgeLabel, tone: rhythm.tone },
              reason: (() => {
                const rawReason = sanitizeLearnerCopy(roadmap.nextRecommendationReason);
                const clean = rawReason && !/deterministic|test-only/i.test(rawReason) ? tr(rawReason) : null;
                return clean || rhythm.message;
              })(),
            } : null}
            emptyMessage={tr('Bạn đã hoàn thành các bài đang mở. Hãy xem lại chặng hoặc ôn tập để củng cố kiến thức.')}
            progress={focusProgress && focusProgress.total > 0 ? {
              label: tr('Tiến độ chặng'),
              completed: focusProgress.completed,
              total: focusProgress.total,
              valueLabel: trf('{0}/{1} bài', { 0: focusProgress.completed, 1: focusProgress.total }),
            } : null}
            actions={requiresPlan ? (
              <Button as={Link} to="/plans/" variant="primary" size="md">{tr('Mua gói ngay')}</Button>
            ) : nextStep?.to ? (
              <Button as={Link} to={nextStep.to} variant="primary" size="md" iconRight={ArrowRight}>
                {tr(nextStep.ctaLabel || 'Tiếp tục học')}
              </Button>
            ) : focusStage ? (
              <Button as={Link} to={stageDetailPath(stageKey(focusStage))} variant="secondary" size="md">
                {tr('Xem lại chặng')}
              </Button>
            ) : null}
          />
        )}
      />
    </div>
  );
}
