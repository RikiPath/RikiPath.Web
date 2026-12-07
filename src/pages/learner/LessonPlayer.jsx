import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft, ArrowRight, BookOpen, CheckCircle2, ClipboardCheck, Layers, Lock, RotateCcw, Unlock,
} from 'lucide-react';
import { LearnerShell } from '@/layouts';
import { useAuth } from '@/app/auth/authContext.js';
import { completeLesson, getLessonDetail, updatePlaybackPosition } from '@/features/lessons/api/lessonApi.js';
import {
  completeAssessmentRoadmapLesson,
  getAssessmentRoadmapLesson,
  getLessonCatalog,
} from '@/features/learning-path/api/learningPathApi.js';
import { recordLessonInteraction } from '@/features/srs/api/reviewApi.js';
import { invalidateSrsAndCalendarCaches } from '@/features/srs/utils/srsCacheSync.js';
import LessonSrsSuggestionsModal from '@/features/srs/components/LessonSrsSuggestionsModal.jsx';
import ReviewVocabularyPrompt from '@/features/srs/components/ReviewVocabularyPrompt.jsx';
import { bookmarkGrammar } from '@/features/notebook/api/notebookApi.js';
import PracticeResultReview from '@/features/practice/components/PracticeResultReview.jsx';
import {
  AlertDialog, Badge, Banner, Button, CelebrationScene, ContextualErrorState, EmptyState,
  ProgressBar, SakuraLoader, notify,
} from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import { formatJlptLevel } from '@/utils/jlptLevel.js';
import { useJourneyRoadmap } from '@/features/learning-journey/useJourneyRoadmap.js';
import {
  catalogPracticeLocks,
  findNextLessonInStage,
  findStageByKey,
  findStageOfLesson,
  isCatalogLessonCleared,
  skillNameLabel,
  stageKey,
} from '@/features/learning-journey/journeyModel.js';
import {
  backendCatalogLockScope,
  filterLessonsByCategory,
} from '@/features/learning-journey/lessonCatalogModel.js';
import {
  lessonBackTarget,
  lessonPlayerPath,
  readLessonContext,
} from '@/features/learning-journey/lessonNavigation.js';
import {
  LEARN_PARTS,
  buildLearnPages,
  knowledgeSummary,
  readLearnPosition,
  writeLearnPosition,
} from '@/features/learning-journey/lessonContentModel.js';
import LessonKnowledgeSections from '@/features/learning-journey/components/LessonKnowledgeSections.jsx';
import LessonQuickCheck from '@/features/learning-journey/components/LessonQuickCheck.jsx';
import RoadmapMilestoneDialog from '@/features/learning-journey/components/RoadmapMilestoneDialog.jsx';
import { claimLearningMoment, learningMomentsKey } from '@/features/learning-moments/learningMomentsApi.js';

const CATALOG_SKILL = { listening: 'Listening', reading: 'Reading' };

// Stage-level transitions keep their own celebration dialog; a single lesson completion is shown by the
// completion screen below.
const STAGE_MILESTONES = ['STAGE_CHECKPOINT_UNLOCKED', 'STAGE_COMPLETED', 'ROADMAP_COMPLETED'];

/** The wrong-answer SRS popup is offered once per completed attempt (survives a reload of the result). */
function reviewPromptKey(userId, attemptId) {
  return `rikipath:lesson-review-prompt:${userId ?? 'guest'}:${attemptId}`;
}
function reviewPromptShown(userId, attemptId) {
  try {
    return sessionStorage.getItem(reviewPromptKey(userId, attemptId)) === '1';
  } catch {
    return false;
  }
}
function markReviewPromptShown(userId, attemptId) {
  try {
    sessionStorage.setItem(reviewPromptKey(userId, attemptId), '1');
  } catch {
    // Storage may be unavailable; the popup simply may be offered again.
  }
}

function SummaryStat({ icon: Icon, label, value }) {
  return (
    <div className="flex items-center gap-2.5 rounded-rp-input border border-rp-line bg-rp-bg-2/70 px-3 py-2.5">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rp-brand-tint text-rp-brand-strong">
        <Icon className="h-4 w-4" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="text-[12px] text-rp-text-muted">{label}</p>
        <p className="text-[14.5px] font-semibold tabular-nums text-rp-text">{value}</p>
      </div>
    </div>
  );
}

/**
 * Lesson Player — one linear flow: learn the content page by page (Trước / Tiếp tục) → the lesson's Quick Check
 * opens by itself → completion screen → next lesson. Completion never depends on the score: any submitted Quick
 * Check completes the lesson and opens the next one; a low score only produces review suggestions.
 */
export default function LessonPlayer() {
  const { tr, trf } = useLocale();
  const navigate = useNavigate();
  const client = useQueryClient();
  const { user } = useAuth();
  const userId = user?.userId;
  const routeParams = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const lessonId = Number(routeParams.lessonId ?? searchParams.get('lessonId')) || null;
  const context = readLessonContext(searchParams);
  const mode = context.from;
  const catalogSkill = CATALOG_SKILL[context.section];

  // ── Data ──────────────────────────────────────────────────────────────────────────────────────
  const detailKey = ['lesson-detail', lessonId, mode === 'roadmap' ? 'roadmap' : 'lesson'];
  const detailQuery = useQuery({
    queryKey: detailKey,
    queryFn: () => (mode === 'roadmap' ? getAssessmentRoadmapLesson(lessonId) : getLessonDetail(lessonId)),
    enabled: Boolean(lessonId),
    retry: false,
  });
  const detail = detailQuery.data ?? null;

  const journey = useJourneyRoadmap({ enabled: mode === 'roadmap' && Boolean(lessonId) });
  const stages = journey.overview.stages;
  const keyedStage = mode === 'roadmap' ? findStageByKey(stages, context.stageId) : null;
  // A stale `stage` param (roadmap regenerated) falls back to the stage that really holds the lesson.
  const stage = mode === 'roadmap'
    ? (keyedStage && (keyedStage.lessons ?? []).some((item) => Number(item.lessonId) === lessonId)
      ? keyedStage
      : findStageOfLesson(stages, lessonId))
    : null;
  const stageLessons = stage?.lessons ?? [];
  // Back target: the real stage of the lesson; a direct catalog URL returns to the lesson's own JLPT level.
  const back = lessonBackTarget({
    ...context,
    stageId: stage ? stageKey(stage) : context.stageId,
    level: context.level ?? detail?.levelCode ?? null,
  });
  const roadmapLesson = stageLessons.find((item) => Number(item.lessonId) === lessonId) ?? null;

  const catalogQuery = useQuery({
    queryKey: ['self-study-catalog', userId, detail?.certificateLevelId],
    queryFn: () => getLessonCatalog(detail.certificateLevelId),
    enabled: mode === 'catalog' && Boolean(detail?.certificateLevelId),
    retry: false,
  });
  const catalogRawLessons = catalogQuery.data?.lessons ?? [];
  const catalogLessons = filterLessonsByCategory(
    catalogSkill ? catalogRawLessons.filter((item) => item.languageSkillName === catalogSkill) : catalogRawLessons,
    context.category,
  );
  const catalogLesson = catalogLessons.find((item) => Number(item.lessonId) === lessonId)
    ?? catalogRawLessons.find((item) => Number(item.lessonId) === lessonId)
    ?? null;
  const catalogLocks = catalogPracticeLocks(backendCatalogLockScope(catalogRawLessons, context.category));

  // null = unknown (AI path / direct link): the Quick Check step finds out and completes directly when empty.
  const hasPractice = roadmapLesson?.hasPracticeExercise ?? catalogLesson?.hasPracticeExercise ?? null;
  const practiceDone = Boolean(roadmapLesson?.isCompleted && roadmapLesson?.hasPracticeExercise)
    || Boolean(catalogLesson?.practiceAttempted || catalogLesson?.practicePassed);
  const studied = Boolean(detail?.isCompleted || roadmapLesson?.isStudied || practiceDone);
  const lessonCleared = mode === 'roadmap'
    ? Boolean(roadmapLesson?.isCompleted)
    : catalogLesson ? isCatalogLessonCleared(catalogLesson) : Boolean(detail?.isCompleted && hasPractice === false);
  const needsReview = Boolean(roadmapLesson?.needsReview);
  const positionList = mode === 'roadmap' ? stageLessons : mode === 'catalog' ? catalogLessons : [];
  const positionIndex = positionList.findIndex((item) => Number(item.lessonId) === lessonId);
  const skillName = detail?.languageSkillName || roadmapLesson?.languageSkillName || catalogLesson?.languageSkillName;
  const objective = roadmapLesson?.learningObjectives || roadmapLesson?.description || catalogLesson?.description || null;

  // ── Flow state: learn → practice (Quick Check) → result ─────────────────────────────────────────
  const pages = buildLearnPages(detail);
  const initialStep = (step) => (step === 'practice' || step === 'result' ? step : 'learn');
  const [step, setStepState] = useState(() => initialStep(context.step));
  const [learnIndex, setLearnIndex] = useState(() => (lessonId ? readLearnPosition(userId, lessonId) : 0));
  const [lastResult, setLastResult] = useState(null);
  const [justCompleted, setJustCompleted] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewWords, setReviewWords] = useState([]);
  const [reviewPromptOpen, setReviewPromptOpen] = useState(false);
  // Stage milestone waits until the review popup is closed, so two dialogs never stack.
  const [queuedMilestone, setQueuedMilestone] = useState(null);
  const [milestone, setMilestone] = useState(null);
  const [attemptActive, setAttemptActive] = useState(false);
  const [pendingLeave, setPendingLeave] = useState(null);
  const [srsModalOpen, setSrsModalOpen] = useState(false);
  const [completionPayload, setCompletionPayload] = useState(null);
  const [bookmarkStates, setBookmarkStates] = useState({});
  const interactionLoggedRef = useRef(0);
  const lastSent = useRef(-1);

  // Lesson switch ("Tiếp tục bài tiếp theo") resets the player — state adjusted during render, not in an effect.
  const [activeLessonId, setActiveLessonId] = useState(lessonId);
  if (activeLessonId !== lessonId) {
    setActiveLessonId(lessonId);
    setStepState(initialStep(context.step));
    setLearnIndex(lessonId ? readLearnPosition(userId, lessonId) : 0);
    setLastResult(null);
    setJustCompleted(false);
    setReviewOpen(false);
    setReviewWords([]);
    setReviewPromptOpen(false);
    setQueuedMilestone(null);
    setBookmarkStates({});
    setCompletionPayload(null);
  }

  const safeLearnIndex = Math.min(learnIndex, Math.max(pages.length - 1, 0));
  const page = pages[safeLearnIndex];

  const scrollTop = () => {
    document.getElementById('lesson-player-top')?.scrollIntoView({ block: 'start' });
  };

  const setStep = useCallback((next) => {
    setStepState(next);
    const params = new URLSearchParams(searchParams);
    if (next === 'learn') params.delete('step'); else params.set('step', next);
    setSearchParams(params, { replace: true });
    document.getElementById('lesson-player-top')?.scrollIntoView({ block: 'start' });
  }, [searchParams, setSearchParams]);

  const goLearnPage = (index) => {
    setLearnIndex(index);
    if (lessonId) writeLearnPosition(userId, lessonId, index);
    scrollTop();
  };

  const markInteracted = useCallback(() => {
    if (!lessonId || interactionLoggedRef.current === lessonId) return;
    interactionLoggedRef.current = lessonId;
    void recordLessonInteraction(lessonId).catch(() => {
      interactionLoggedRef.current = 0;
    });
  }, [lessonId]);

  useEffect(() => {
    if (step === 'learn' && detail) markInteracted();
  }, [step, detail, markInteracted]);

  // ── Progress sync ─────────────────────────────────────────────────────────────────────────────────
  const syncProgress = useCallback(async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: ['assessment-roadmap'] }),
      client.invalidateQueries({ queryKey: ['self-study-catalog'] }),
      client.invalidateQueries({ queryKey: ['learning-lessons'] }),
      client.invalidateQueries({ queryKey: ['ai-learning-path'] }),
      client.invalidateQueries({ queryKey: ['learner'] }),
      client.invalidateQueries({ queryKey: learningMomentsKey }),
    ]);
    void invalidateSrsAndCalendarCaches(client);
  }, [client]);

  const applyCompletion = (data) => {
    if (data) client.setQueryData(detailKey, data);
    setCompletionPayload(data);
    void syncProgress();
    // Auto-enroll only happens when the learner turned it on in their SRS settings.
    if (data?.autoEnrolledSrsCount > 0) {
      notify.success(
        tr('Đã lưu tiến độ bài học!'),
        trf('Đã tự động thêm {0} thẻ gợi ý vào SRS theo cài đặt của bạn.', { 0: data.autoEnrolledSrsCount }),
        { key: `lesson-complete-${lessonId}` },
      );
    }
  };

  const finishWithoutQuiz = useCallback(() => {
    setJustCompleted(true);
    setStep('result');
  }, [setStep]);

  const complete = useMutation({
    mutationFn: () => (mode === 'roadmap' ? completeAssessmentRoadmapLesson(lessonId) : completeLesson(lessonId)),
    onSuccess: (data) => {
      applyCompletion(data);
      if (hasPractice === false) finishWithoutQuiz();
      else setStep('practice');
    },
    onError: (err) => notify.apiError(err, tr('Chưa lưu tiến độ bài học'), { key: `lesson-complete-err-${lessonId}` }),
  });

  const playback = useMutation({
    mutationFn: (body) => updatePlaybackPosition(lessonId, body),
    onSuccess: (data) => {
      if (!data?.isCompleted || detail?.isCompleted) return;
      applyCompletion(data);
    },
  });

  const saveGrammar = useMutation({
    mutationFn: ({ id }) => bookmarkGrammar(id),
    onMutate: ({ key }) => setBookmarkStates((cur) => ({ ...cur, [key]: 'saving' })),
    onSuccess: (res, { key }) => {
      setBookmarkStates((cur) => ({ ...cur, [key]: 'saved' }));
      void invalidateSrsAndCalendarCaches(client);
      if (res?.alreadyExists || res?.isExisting) {
        notify.info(tr('Mẫu ngữ pháp đã có trong sổ tay.'), '', { key: 'lesson-grammar-bm-dup' });
      } else {
        notify.success(tr('Đã lưu mẫu ngữ pháp vào sổ tay.'), '', { key: 'lesson-grammar-bm' });
      }
    },
    onError: (err, { key }) => {
      setBookmarkStates((cur) => ({ ...cur, [key]: 'error' }));
      notify.apiError(err, tr('Chưa lưu được mẫu ngữ pháp'), { key: 'lesson-grammar-bm-err' });
    },
  });

  const rememberVideo = (video) => {
    const duration = Math.floor(video.duration || 0);
    const position = Math.floor(video.currentTime || 0);
    if (duration <= 0 || position < 1) return;
    if (lastSent.current >= 0 && position - lastSent.current < 8) return;
    lastSent.current = position;
    playback.mutate({ positionSeconds: position, durationSeconds: duration });
  };
  const videoProps = {
    onLoadedMetadata: (event) => {
      const resume = detail?.resumePositionSeconds || 0;
      if (resume > 0) event.currentTarget.currentTime = resume;
    },
    onTimeUpdate: (event) => rememberVideo(event.currentTarget),
    onPause: (event) => {
      lastSent.current = -1;
      rememberVideo(event.currentTarget);
    },
  };

  const handleResult = async (result) => {
    setLastResult(result);
    setReviewOpen(false);
    setStep('result');

    const words = Array.isArray(result?.reviewVocabularySuggestions) ? result.reviewVocabularySuggestions : [];
    setReviewWords(words);
    const offerReview = words.length > 0 && result?.attemptId && !reviewPromptShown(userId, result.attemptId);
    if (offerReview) {
      markReviewPromptShown(userId, result.attemptId);
      setReviewPromptOpen(true);
    }

    await syncProgress();
    if (mode === 'roadmap') await journey.roadmapQuery.refetch();

    const progression = mode === 'roadmap' ? result?.progression : null;
    if (progression && STAGE_MILESTONES.includes(progression.milestone)) {
      const next = { progression, scorePercent: result.scorePercent };
      if (offerReview) setQueuedMilestone(next); else setMilestone(next);
    } else if (progression?.momentOccurrenceKey) {
      // The completion screen is the presentation of this moment: claim it so the Dashboard does not replay it.
      claimLearningMoment(progression.momentOccurrenceKey).catch(() => {});
    }
  };

  const closeReviewPrompt = () => {
    setReviewPromptOpen(false);
    if (queuedMilestone) {
      setMilestone(queuedMilestone);
      setQueuedMilestone(null);
    }
  };

  // ── Navigation guards ─────────────────────────────────────────────────────────────────────────────
  const requestLeave = (to) => {
    if (attemptActive) setPendingLeave(to);
    else navigate(to);
  };

  // Next lesson (Backend unlock state after the refetch). Completion opens it at any Quick Check score.
  const nextRoadmapLesson = mode === 'roadmap' ? findNextLessonInStage(stage, lessonId) : null;
  const nextCatalogLesson = mode === 'catalog' && positionIndex >= 0 ? catalogLessons[positionIndex + 1] ?? null : null;
  const nextLesson = nextRoadmapLesson ?? nextCatalogLesson;
  const nextLessonHref = nextLesson
    ? lessonPlayerPath(nextLesson.lessonId, {
      ...context,
      step: null,
      stageId: mode === 'roadmap' && stage ? stageKey(stage) : context.stageId,
    })
    : null;
  const nextLessonLocked = Boolean(nextRoadmapLesson?.isLocked);

  // ── Render ───────────────────────────────────────────────────────────────────────────────────────
  const errorCode = detailQuery.error?.data?.errorCode;
  let content;
  if (!lessonId) {
    content = (
      <EmptyState
        variant="card"
        illustration="book"
        title={tr('Chọn một bài từ danh sách')}
        description={tr('Mở bài học từ lộ trình hoặc thư viện bài học để bắt đầu.')}
        action={<Button as={Link} to="/lessons/" variant="primary" size="sm">{tr('Khám phá bài học')}</Button>}
      />
    );
  } else if (detailQuery.isPending) {
    content = <SakuraLoader variant="section" context="lesson" label={tr('Đang mở bài học')} delay={160} />;
  } else if (errorCode === 'SELF_STUDY_LESSON_LOCKED') {
    content = (
      <EmptyState
        variant="card"
        illustration="book"
        title={tr('Bài học này đang khóa')}
        description={tr(detailQuery.error?.message || 'Hãy hoàn thành bài tiên quyết trước khi mở bài học này.')}
        action={<Button as={Link} to={back.to} variant="primary" size="sm" icon={Lock}>{tr(back.label)}</Button>}
      />
    );
  } else if (errorCode === 'SELF_STUDY_PACKAGE_REQUIRED') {
    content = (
      <EmptyState
        variant="card"
        illustration="book"
        title={tr('Cần gói tự học để mở bài này')}
        description={tr(detailQuery.error?.message || 'Bạn cần gói tự học đang hiệu lực để mở bài và làm bài luyện tập.')}
        action={<Button as={Link} to="/plans/" variant="primary" size="sm">{tr('Mua gói ngay')}</Button>}
      />
    );
  } else if (detailQuery.isError || !detail) {
    content = (
      <ContextualErrorState
        className="rounded-rp-card border border-rp-line bg-white px-5"
        compact
        error={detailQuery.error}
        title={tr('Chưa tải được nội dung bài học')}
        onRetry={() => detailQuery.refetch()}
        retrying={detailQuery.isFetching}
      />
    );
  } else {
    const knowledge = knowledgeSummary(detail);
    const practiceAvailable = hasPractice !== false;
    const resultAvailable = Boolean(lastResult) || lessonCleared || justCompleted;
    // A step that is not available for this lesson (stale deep link) falls back to the content.
    const viewStep = (step === 'practice' && !practiceAvailable) || (step === 'result' && !resultAvailable)
      ? 'learn'
      : step;
    // Steps of this lesson: every content page, then the Quick Check (when there is one).
    const totalSteps = Math.max(pages.length, 1) + (practiceAvailable ? 1 : 0);
    const currentStep = viewStep === 'learn' ? safeLearnIndex + 1 : viewStep === 'practice' ? totalSteps : totalSteps;
    const progressValue = viewStep === 'result' ? totalSteps : currentStep;

    // Last content page → save "studied" once, then the Quick Check (or the result when there is none).
    const finishLearn = () => {
      if (!studied) complete.mutate();
      else if (practiceAvailable) setStep('practice');
      else finishWithoutQuiz();
    };
    const goPrevious = () => {
      if (viewStep === 'learn' && safeLearnIndex > 0) goLearnPage(safeLearnIndex - 1);
      else if (viewStep === 'practice' && pages.length > 0) setStep('learn');
    };
    const goNext = () => {
      if (viewStep === 'learn' && safeLearnIndex < pages.length - 1) goLearnPage(safeLearnIndex + 1);
      else finishLearn();
    };
    const reviewKnowledge = () => {
      setReviewOpen(false);
      goLearnPage(0);
      setStep('learn');
    };
    const retryQuiz = () => {
      setReviewOpen(false);
      setStep('practice');
    };

    const pageLabel = page
      ? page.part === 'content'
        ? (skillName === 'Listening' ? tr('Bài nghe') : skillName === 'Reading' ? tr('Bài đọc') : tr('Nội dung bài'))
        : page.chunkCount > 1
          ? trf('{0} · Nhóm {1}/{2}', { 0: tr(LEARN_PARTS[page.part].label), 1: page.chunk + 1, 2: page.chunkCount })
          : tr(LEARN_PARTS[page.part].label)
      : null;

    const learnedLabel = knowledge.length > 0
      ? knowledge.map((entry) => `${entry.count} ${tr(entry.label).toLowerCase()}`).join(' · ')
      : tr('Nội dung bài học');
    const scoreValue = lastResult?.scorePercent ?? roadmapLesson?.bestPracticeScore ?? null;
    const showNext = Boolean(nextLessonHref) && !nextLessonLocked;

    content = (
      <>
        <header className="rounded-rp-card border border-rp-line bg-white px-4 py-4 sm:px-5">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] font-medium text-rp-brand-strong">
            {detail.levelCode && <span>{formatJlptLevel(detail.levelCode)}</span>}
            {stage && <span className="text-rp-text-muted">· {tr(stage.title)}</span>}
            {skillName && <span className="text-rp-text-muted">· {tr(skillNameLabel(skillName))}</span>}
          </p>
          <div className="mt-1 flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
            <h1 className="min-w-0 flex-1 text-[22px] font-bold leading-tight text-rp-text sm:text-[24px]">{tr(detail.title)}</h1>
            {(lessonCleared || justCompleted || lastResult) && (
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone="success" size="sm">{tr('Đã hoàn thành')}</Badge>
                {needsReview && <Badge tone="warning" size="sm" icon={RotateCcw}>{tr('Cần ôn lại')}</Badge>}
              </div>
            )}
          </div>
          {objective && viewStep === 'learn' && safeLearnIndex === 0 && (
            <p className="mt-1.5 line-clamp-2 text-[13px] leading-6 text-rp-text-2">{tr(objective)}</p>
          )}
          <div className="mt-3 flex items-center gap-3">
            <ProgressBar value={progressValue} max={totalSteps} size="sm" className="min-w-0 flex-1" label={tr('Tiến độ bài học')} />
            <span className="shrink-0 text-[12.5px] font-semibold tabular-nums text-rp-text-muted">
              {viewStep === 'result' ? tr('Hoàn thành') : trf('Phần {0}/{1}', { 0: currentStep, 1: totalSteps })}
            </span>
          </div>
        </header>

        {viewStep === 'learn' && (
          <section className="rp-anim-fade space-y-3" aria-label={tr('Học kiến thức')}>
            {page ? (
              <>
                {pageLabel && <p className="text-[12.5px] font-semibold text-rp-text-muted">{pageLabel}</p>}
                <LessonKnowledgeSections
                  page={page}
                  detail={detail}
                  skillName={skillName}
                  bookmarkStates={bookmarkStates}
                  onBookmarkGrammar={(id, key) => saveGrammar.mutate({ id, key })}
                  videoProps={videoProps}
                />
              </>
            ) : (
              <EmptyState
                variant="compact"
                illustration="book"
                title={tr('Bài này chưa có nội dung tự học')}
                description={practiceAvailable ? tr('Bạn có thể chuyển sang bài kiểm tra nhanh.') : tr('Bạn có thể hoàn thành bài và học tiếp.')}
              />
            )}
          </section>
        )}

        {viewStep === 'practice' && practiceAvailable && (
          <section className="rp-anim-fade rounded-rp-card border border-rp-line bg-white p-4 sm:p-5" aria-label={tr('Kiểm tra nhanh')}>
            <LessonQuickCheck
              lessonId={lessonId}
              lessonTitle={detail.title}
              userId={userId}
              mode={mode}
              skill={catalogSkill}
              studied={studied}
              studyPending={complete.isPending}
              onMarkStudied={() => complete.mutate()}
              practiceLock={mode === 'catalog' ? { locked: Boolean(catalogLocks.get(lessonId)) } : null}
              onResult={handleResult}
              onAttemptActiveChange={setAttemptActive}
              onEmpty={finishWithoutQuiz}
              autoStart
            />
          </section>
        )}

        {viewStep === 'result' && (
          <section className="rp-anim-fade space-y-3" aria-label={tr('Hoàn thành bài học')}>
            <CelebrationScene
              variant="inline"
              tier="lesson"
              onceKey={lastResult?.attemptId ? `lesson-quickcheck-${lastResult.attemptId}` : `lesson-complete-${lessonId}`}
              badge={tr('Hoàn thành bài học')}
              title={tr('Bạn làm tốt lắm! Thêm một bước tiến rồi!')}
              description={trf('Bạn đã hoàn thành bài “{0}”.', { 0: tr(detail.title) })}
              actions={(
                <>
                  {showNext ? (
                    <Button as={Link} to={nextLessonHref} variant="primary" size="md" iconRight={ArrowRight}>
                      {tr('Tiếp tục bài tiếp theo')}
                    </Button>
                  ) : (
                    <Button variant="primary" size="md" iconRight={ArrowRight} onClick={() => requestLeave(back.to)}>
                      {tr(back.label)}
                    </Button>
                  )}
                  {lastResult && (
                    <Button variant="secondary" size="md" icon={ClipboardCheck} aria-expanded={reviewOpen} onClick={() => setReviewOpen((open) => !open)}>
                      {tr('Xem lại kết quả')}
                    </Button>
                  )}
                  {pages.length > 0 && (
                    <Button variant="secondary" size="md" icon={BookOpen} onClick={reviewKnowledge}>
                      {tr('Ôn lại kiến thức')}
                    </Button>
                  )}
                </>
              )}
            >
              <div className="grid gap-2 sm:grid-cols-2">
                <SummaryStat icon={Layers} label={tr('Đã học')} value={learnedLabel} />
                {lastResult ? (
                  <SummaryStat
                    icon={CheckCircle2}
                    label={tr('Kiểm tra nhanh')}
                    value={trf('{0}/{1} câu đúng · {2}%', { 0: lastResult.correctCount, 1: lastResult.totalQuestions, 2: Math.round(lastResult.scorePercent) })}
                  />
                ) : scoreValue != null ? (
                  <SummaryStat icon={CheckCircle2} label={tr('Điểm kiểm tra nhanh cao nhất')} value={`${Math.round(scoreValue)}%`} />
                ) : null}
                {reviewWords.length > 0 && (
                  <SummaryStat icon={RotateCcw} label={tr('Cần ôn lại')} value={trf('{0} từ vựng', { 0: reviewWords.length })} />
                )}
                {nextLesson && (
                  <SummaryStat
                    icon={nextLessonLocked ? Lock : Unlock}
                    label={nextLessonLocked ? tr('Bài tiếp theo chưa mở khóa') : tr('Đã mở khóa bài tiếp theo')}
                    value={tr(nextLesson.title)}
                  />
                )}
              </div>
              {lastResult && !lastResult.passed && (
                <p className="mt-3 text-[13px] leading-6 text-rp-text-2">
                  {tr('Gợi ý: xem lại giải thích các câu chưa đúng và ôn lại kiến thức khi có thời gian. Bạn vẫn có thể học tiếp bài sau.')}
                </p>
              )}
            </CelebrationScene>

            {reviewOpen && lastResult && (
              <div className="rp-anim-fade space-y-3 rounded-rp-card border border-rp-line bg-white p-4 sm:p-5">
                <PracticeResultReview result={lastResult} sourceTitle={detail.title} contentPrefix={`lesson-${lessonId}`} />
                <div className="flex flex-wrap items-center gap-2 border-t border-rp-line pt-3">
                  {practiceAvailable && (
                    <Button variant="secondary" size="sm" icon={RotateCcw} onClick={retryQuiz}>{tr('Làm lại bài kiểm tra')}</Button>
                  )}
                  {reviewWords.length > 0 && (
                    <Button variant="soft" size="sm" onClick={() => setReviewPromptOpen(true)}>
                      {trf('Thêm {0} từ cần ôn vào SRS', { 0: reviewWords.length })}
                    </Button>
                  )}
                </div>
              </div>
            )}

            {!lastResult && practiceAvailable && lessonCleared && (
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="ghost" size="sm" icon={RotateCcw} onClick={retryQuiz}>{tr('Làm lại bài kiểm tra')}</Button>
              </div>
            )}
            <button type="button" className="rp-link text-[12.5px] font-semibold" onClick={() => { markInteracted(); setSrsModalOpen(true); }}>
              {tr('Chọn thêm thẻ từ bài học vào SRS')}
            </button>
          </section>
        )}

        {viewStep === 'learn' && (
          <nav
            aria-label={tr('Điều hướng bài học')}
            className="sticky bottom-0 z-10 flex items-center justify-between gap-3 rounded-rp-card border border-rp-line bg-white/95 px-3 py-2.5 shadow-rp-xs backdrop-blur"
          >
            <Button variant="secondary" size="md" icon={ArrowLeft} disabled={safeLearnIndex === 0} onClick={goPrevious}>
              {tr('Trước')}
            </Button>
            <div className="hidden min-w-0 flex-1 px-2 sm:block">
              <ProgressBar value={currentStep} max={totalSteps} size="sm" label={tr('Tiến độ bài học')} />
            </div>
            <Button variant="primary" size="md" iconRight={ArrowRight} loading={complete.isPending} onClick={goNext}>
              {tr('Tiếp tục')}
            </Button>
          </nav>
        )}
        {viewStep === 'practice' && !attemptActive && pages.length > 0 && (
          <nav aria-label={tr('Điều hướng bài học')} className="flex items-center">
            <Button variant="ghost" size="sm" icon={ArrowLeft} onClick={goPrevious}>{tr('Quay lại nội dung bài')}</Button>
          </nav>
        )}
        {complete.isError && <Banner tone="danger">{tr('Chưa lưu tiến độ bài học')}</Banner>}
      </>
    );
  }

  return (
    <LearnerShell breadcrumb={tr('Bài học')}>
      <main id="lesson-player-top" data-page="LessonPlayer" className="mx-auto w-full max-w-[1040px] scroll-mt-4 space-y-3 px-4 py-[var(--rp-space-page-y)] text-rp-text sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button type="button" onClick={() => requestLeave(back.to)} className="rp-link inline-flex items-center gap-1 text-[13px] font-medium">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            {tr(back.label)}
          </button>
          {positionIndex >= 0 && positionList.length > 0 && (
            <span className="text-[12.5px] font-semibold tabular-nums text-rp-text-muted">
              {trf('Bài {0} / {1}', { 0: positionIndex + 1, 1: positionList.length })}
            </span>
          )}
        </div>
        {content}
      </main>

      <AlertDialog
        open={Boolean(pendingLeave)}
        tone="warning"
        title="Rời bài kiểm tra?"
        description="Các câu trả lời chưa nộp sẽ không được lưu."
        confirmLabel="Rời bài"
        cancelLabel="Tiếp tục làm bài"
        onConfirm={() => {
          const to = pendingLeave;
          setPendingLeave(null);
          setAttemptActive(false);
          navigate(to);
        }}
        onCancel={() => setPendingLeave(null)}
        onClose={() => setPendingLeave(null)}
      />

      <ReviewVocabularyPrompt
        open={reviewPromptOpen}
        words={reviewWords}
        lessonId={lessonId}
        lessonTitle={detail?.title}
        onClose={closeReviewPrompt}
      />
      <LessonSrsSuggestionsModal
        open={srsModalOpen}
        onClose={() => setSrsModalOpen(false)}
        lessonId={lessonId}
        initialSuggestions={completionPayload?.suggestedSrsCards || detail?.suggestedSrsCards}
        lessonTitle={detail?.title}
      />
      <RoadmapMilestoneDialog milestone={milestone} onClose={() => setMilestone(null)} />
    </LearnerShell>
  );
}
