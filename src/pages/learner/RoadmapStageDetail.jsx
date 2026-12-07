import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { LearnerShell } from '@/layouts';
import { formatJlptLevel } from '@/utils/jlptLevel.js';
import {
  BackButton, Banner, Button, Card, ContextualErrorState, EmptyState, SakuraLoader,
} from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import RoadmapCheckpointModal from '@/features/learning-path/components/RoadmapCheckpointModal.jsx';
import { RoadmapSetupState } from '@/features/learning-path/components/RoadmapSetupState.jsx';
import { useLearningPathAccess } from '@/features/learning-path/useLearningPathAccess.js';
import { useJourneyRoadmap } from '@/features/learning-journey/useJourneyRoadmap.js';
import {
  STAGE_STATE_META,
  checkpointId,
  findNextLesson,
  findStageByKey,
  resolveStageState,
  stageCheckpoints,
  stageKey,
  stageMinutes,
  stageDisplayTitle,
  stageProgress,
} from '@/features/learning-journey/journeyModel.js';
import { lessonPlayerPath, stageDetailPath } from '@/features/learning-journey/lessonNavigation.js';
import LessonTimeline from '@/features/learning-journey/components/LessonTimeline.jsx';
import RoadmapMilestoneDialog from '@/features/learning-journey/components/RoadmapMilestoneDialog.jsx';
import {
  StageDetailLayout,
  StageHeaderCard,
  StageNavigation,
  StageNextStepCard,
  StagePositionCard,
  StageTimelineCard,
} from '@/features/learning-journey/components/StageDetailLayout.jsx';

/** Tier 2 — one stage of the Standard roadmap: lessons in Backend order, then its checkpoint. */
export default function RoadmapStageDetail() {
  const { tr, trf } = useLocale();
  const { stageId: rawStageId } = useParams();
  const stageId = decodeURIComponent(rawStageId ?? '');
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const roadmapAccess = useLearningPathAccess();
  const journey = useJourneyRoadmap({ enabled: !roadmapAccess.isPending && roadmapAccess.standardRoadmapEligible });
  const { roadmapQuery, roadmap, overview, requiresPlan, subscriptionQuery, refresh, errorCode, isPreview } = journey;
  const [activeCheckpoint, setActiveCheckpoint] = useState(null);
  const [milestone, setMilestone] = useState(null);

  const stages = overview.stages;
  const stage = findStageByKey(stages, stageId);
  const stageIndex = stage ? stages.indexOf(stage) : -1;
  const prevStage = stageIndex > 0 ? stages[stageIndex - 1] : null;
  const nextStage = stageIndex >= 0 && stageIndex < stages.length - 1 ? stages[stageIndex + 1] : null;
  const checkpoints = stageCheckpoints(stage);
  const requestedCheckpoint = searchParams.get('checkpoint');

  // Deep link from "Tiếp tục học" (?checkpoint=ID) opens the recommended checkpoint when the Backend reports it unlocked.
  const [dismissedDeepLink, setDismissedDeepLink] = useState(null);
  const deepLinked = requestedCheckpoint && requestedCheckpoint !== dismissedDeepLink && !requiresPlan
    ? checkpoints.find((cp) => String(checkpointId(cp)) === requestedCheckpoint && cp.isUnlocked !== false) ?? null
    : null;
  const shownCheckpoint = activeCheckpoint ?? deepLinked;
  const closeCheckpoint = () => {
    setActiveCheckpoint(null);
    if (requestedCheckpoint) {
      setDismissedDeepLink(requestedCheckpoint);
      const next = new URLSearchParams(searchParams);
      next.delete('checkpoint');
      setSearchParams(next, { replace: true });
    }
  };

  const breadcrumb = tr('Chi tiết chặng');
  const backLink = (
    <BackButton fallbackTo="/roadmap/" label="Về lộ trình của tôi" restoreListKey="/roadmap" variant="ghost" />
  );

  let body;
  if (isPreview) {
    body = <Card><p className="text-sm text-rp-text-muted">{tr('Lộ trình thích ứng theo năng lực hiển thị khi đăng nhập bằng tài khoản học viên.')}</p></Card>;
  } else if ((roadmapAccess.isPending && roadmapAccess.enabled) || (roadmapQuery.isPending && journey.enabled)) {
    body = <Card><SakuraLoader variant="section" context="roadmap" label={tr('Đang tải chặng học')} delay={160} /></Card>;
  } else if (
    !roadmapAccess.standardRoadmapEligible ||
    errorCode === 'STANDARD_ROADMAP_PLACEMENT_REQUIRED' ||
    errorCode === 'PLACEMENT_IN_PROGRESS' ||
    errorCode === 'PLACEMENT_PENDING_SUBMISSION' ||
    errorCode === 'STUDY_LEVEL_REQUIRED'
  ) {
    body = (
      <RoadmapSetupState
        variant="page"
        flow={roadmapAccess}
        targetLevelName={roadmapAccess.profile?.targetJlptLevelName}
      />
    );
  } else if (roadmapQuery.isError) {
    body = (
      <Card>
        <ContextualErrorState
          compact
          error={roadmapQuery.error}
          title={tr('Chưa tải được chặng học')}
          onRetry={() => roadmapQuery.refetch()}
          retrying={roadmapQuery.isFetching}
        />
      </Card>
    );
  } else if (!stage) {
    body = (
      <Card>
        <EmptyState
          variant="compact"
          illustration="book"
          title={tr('Không tìm thấy chặng học này')}
          description={tr('Chặng có thể đã thay đổi sau khi bạn đổi mục tiêu hoặc lộ trình được cập nhật.')}
          action={<Button as={Link} to="/roadmap/" variant="primary" size="sm">{tr('Về lộ trình của tôi')}</Button>}
        />
      </Card>
    );
  } else {
    const lessons = stage.lessons ?? [];
    const progress = stageProgress(stage);
    const state = resolveStageState(stage);
    const meta = STAGE_STATE_META[state];
    const minutes = stageMinutes(stage);
    const nextLesson = findNextLesson([stage]);
    const key = stageKey(stage);
    const lockedCheckpoint = checkpoints.find((cp) => cp.isUnlocked === false);
    const buildLessonHref = (lesson, step) => lessonPlayerPath(lesson.lessonId, { from: 'roadmap', stageId: key, step });

    const nextCheckpoint = checkpoints.find((cp) => cp.isUnlocked !== false && !cp.isCompleted && !cp.isPassed) ?? null;
    let nextStep;
    if (nextLesson) {
      nextStep = {
        title: tr(nextLesson.title),
        action: requiresPlan ? null : (
          <Button as={Link} to={buildLessonHref(nextLesson, null)} variant="primary" size="md" className="w-full" iconRight={ArrowRight}>
            {nextLesson.isStudied || progress.completed > 0 ? tr('Tiếp tục học') : tr('Bắt đầu học')}
          </Button>
        ),
      };
    } else if (nextCheckpoint) {
      nextStep = {
        message: tr('Bạn đã học xong các bài của chặng. Hãy làm bài kiểm tra cuối chặng.'),
        action: requiresPlan ? null : (
          <Button variant="primary" size="md" className="w-full" onClick={() => setActiveCheckpoint(nextCheckpoint)}>
            {tr('Làm bài kiểm tra')}
          </Button>
        ),
      };
    } else if (state === 'completed') {
      nextStep = {
        message: tr('Bạn đã hoàn thành chặng này.'),
        action: nextStage ? (
          <Button variant="primary" size="md" className="w-full" iconRight={ArrowRight} onClick={() => navigate(stageDetailPath(stageKey(nextStage)))}>
            {tr('Sang chặng tiếp theo')}
          </Button>
        ) : null,
      };
    } else {
      nextStep = { message: tr('Chưa có bài nào đang mở trong chặng này.') };
    }

    body = (
      <StageDetailLayout
        main={(
          <>
            <StageHeaderCard
              eyebrow={stage.levelCode
                ? trf('Chặng {0} · {1}', { 0: stageIndex + 1, 1: formatJlptLevel(stage.levelCode) })
                : trf('Chặng {0}', { 0: stageIndex + 1 })}
              badges={[
                stage.isBridgeStage ? { tone: 'warning', label: tr('Chặng bổ trợ nền tảng') } : null,
                { tone: meta.tone, label: tr(meta.label) },
              ]}
              title={tr(stageDisplayTitle(stage.title))}
              description={stage.learningObjectives || stage.description ? tr(stage.learningObjectives || stage.description) : null}
              progress={{
                value: progress.completed,
                max: progress.total,
                tone: state === 'completed' ? 'success' : 'brand',
                label: trf('{0}/{1} bài hoàn thành', { 0: progress.completed, 1: progress.total }),
              }}
              minutes={minutes}
              footnote={lockedCheckpoint ? tr('Hoàn thành các bài cần thiết để mở bài kiểm tra cuối chặng.') : null}
            />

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

            <StageTimelineCard title={tr('Sơ đồ bài học')} titleId="stage-lessons-title">
              {lessons.length === 0 ? (
                <EmptyState
                  variant="compact"
                  illustration="book"
                  title={tr('Chặng này chưa có bài học được công bố')}
                  description={tr('Nội dung sẽ xuất hiện khi bài học được duyệt và công bố.')}
                />
              ) : (
                <LessonTimeline
                  lessons={lessons}
                  checkpoints={checkpoints}
                  currentLessonId={nextLesson?.lessonId}
                  stages={stages}
                  requiresPlan={requiresPlan}
                  buildLessonHref={buildLessonHref}
                  onOpenCheckpoint={setActiveCheckpoint}
                />
              )}
            </StageTimelineCard>
          </>
        )}
        aside={(
          <>
            <StageNextStepCard {...nextStep} />
            <StageNavigation
              onPrevious={prevStage ? () => navigate(stageDetailPath(stageKey(prevStage))) : null}
              onNext={nextStage ? () => navigate(stageDetailPath(stageKey(nextStage))) : null}
            />
            <StagePositionCard index={stageIndex} total={stages.length} targetLevel={roadmap?.targetJlptLevelName} />
          </>
        )}
      />
    );
  }

  return (
    <LearnerShell breadcrumb={breadcrumb}>
      <main data-page="RoadmapStageDetail" className="rp-container rp-cq space-y-3 py-[var(--rp-space-page-y)] text-rp-text">
        {backLink}
        {body}
      </main>
      <RoadmapCheckpointModal
        open={Boolean(shownCheckpoint)}
        checkpoint={shownCheckpoint}
        onClose={closeCheckpoint}
        onCompleted={async (data) => {
          await refresh();
          const progression = data?.progression;
          // Stage / roadmap completion: close the attempt dialog first so two modals never stack.
          if (progression && ['STAGE_COMPLETED', 'ROADMAP_COMPLETED', 'STAGE_CHECKPOINT_UNLOCKED'].includes(progression.milestone)) {
            closeCheckpoint();
            setMilestone({ progression, scorePercent: data.scorePercent, passingScorePercent: data.minimumPassingScorePercent });
          }
        }}
      />
      <RoadmapMilestoneDialog milestone={milestone} onClose={() => setMilestone(null)} />
    </LearnerShell>
  );
}
