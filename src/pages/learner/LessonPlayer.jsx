import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Lock } from 'lucide-react';
import { LearnerShell } from '@/layouts';
import { useAuth } from '@/app/auth/authContext.js';
import { completeLesson, getLessonDetail, updatePlaybackPosition } from '@/features/lessons/api/lessonApi.js';
import {
  checkPracticeExerciseQuestion,
  completeAssessmentRoadmapLesson,
  completeLearningPathDay,
  getAssessmentRoadmapExercises,
  getAssessmentRoadmapLesson,
  getLatestLearningPath,
  getLessonCatalog,
  getLessonPracticeExercises,
  startAssessmentRoadmapPractice,
  startPracticeExercise,
  submitAssessmentRoadmapPractice,
  submitPracticeExerciseAttempt,
} from '@/features/learning-path/api/learningPathApi.js';
import { aiLearningPathQueryKey } from '@/features/learning-path/useLearningPathAccess.js';
import { buildAiRoadmapTree, deriveDayStatus, normalizeDayLessons } from '@/features/learning-path/roadmapTreeModel.js';
import { recordLessonInteraction } from '@/features/srs/api/reviewApi.js';
import { invalidateSrsAndCalendarCaches } from '@/features/srs/utils/srsCacheSync.js';
import { buildLessonSrsCandidates } from '@/features/learning-journey/utils/lessonSrsSync.js';
import LessonSrsSelectionModal from '@/features/learning-journey/components/LessonSrsSelectionModal.jsx';
import {
  AlertDialog,
  Banner,
  Button,
  ContextualErrorState,
  EmptyState,
  SakuraLoader,
  notify,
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
  checkpointPagePath,
  lessonBackTarget,
  lessonPlayerPath,
  readLessonContext,
} from '@/features/learning-journey/lessonNavigation.js';
import { knowledgeSummary } from '@/features/learning-journey/lessonContentModel.js';
import { parseLessonDisplayTitle } from '@/features/learning-journey/utils/lessonTextCleaners.js';
import {
  STEP_TYPES,
  buildLessonSteps,
  resolveLessonSkillKind,
} from '@/features/learning-journey/utils/lessonStepAdapter.js';
import {
  MAX_READING_FONT_SIZE,
  MIN_READING_FONT_SIZE,
  readStoredReadingFontSize,
  writeStoredReadingFontSize,
} from '@/features/learning-journey/utils/passageSplitter.js';
import LessonPlayerShell from '@/features/learning-journey/components/LessonPlayerShell.jsx';
import LessonKnowledgeSections from '@/features/learning-journey/components/LessonKnowledgeSections.jsx';
import FlashcardDrillStep from '@/features/learning-journey/components/FlashcardDrillStep.jsx';
import TransitionInterstitial from '@/features/learning-journey/components/TransitionInterstitial.jsx';
import SpeakingPracticeLaunchStep from '@/features/learning-journey/components/SpeakingPracticeLaunchStep.jsx';
import WritingPracticeLaunchStep from '@/features/learning-journey/components/WritingPracticeLaunchStep.jsx';
import InteractiveQuizStep from '@/features/learning-journey/components/InteractiveQuizStep.jsx';
import LessonSummaryView from '@/features/learning-journey/components/LessonSummaryView.jsx';
import RoadmapMilestoneDialog from '@/features/learning-journey/components/RoadmapMilestoneDialog.jsx';
import {
  isLessonSoundMuted,
  setLessonSoundMuted,
} from '@/features/learning-journey/utils/soundEffects.js';
import {
  createLessonWritingStorageKey,
  readLessonWritingState,
} from '@/features/writing/utils/lessonWritingState.js';
import { claimLearningMoment, learningMomentsKey } from '@/features/learning-moments/learningMomentsApi.js';
import { useDesktopLg } from '@/hooks/useDesktopLg.js';

const CATALOG_SKILL = { listening: 'Listening', reading: 'Reading', writing: 'Writing', speaking: 'Speaking' };

// Stage-level transitions keep their own celebration dialog; a single lesson completion is shown by the
// completion screen below.
const STAGE_MILESTONES = ['STAGE_CHECKPOINT_UNLOCKED', 'STAGE_COMPLETED', 'ROADMAP_COMPLETED'];

/**
 * AI roadmap: first lesson of the next study day that has one (the learner finished the last lesson of `day`).
 * Returns { lesson, day, stageId, locked } or null at the end of the plan.
 */
function findNextAiDayLesson(path, day, currentLessonId) {
  if (!path || day == null) return null;
  const tree = buildAiRoadmapTree(path);
  const days = tree.branches.flatMap((branch) => branch.days.map((item) => ({ item, stageId: branch.id })));
  const startIdx = days.findIndex(({ item }) => Number(item?.day) === Number(day));
  if (startIdx < 0) return null;
  for (const { item, stageId } of days.slice(startIdx + 1)) {
    const lesson = normalizeDayLessons(item).find((entry) => entry.lessonId != null && Number(entry.lessonId) !== Number(currentLessonId));
    if (lesson) return { lesson, day: Number(item.day), stageId, locked: deriveDayStatus(item) === 'locked' };
  }
  return null;
}

/** JLPT roadmap: first open lesson of the next stage (the learner finished the last lesson of `stage`). */
function findNextStageLesson(stages, stage, currentLessonId) {
  if (!stage) return null;
  const ordered = [...(stages ?? [])].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  const idx = ordered.findIndex((item) => stageKey(item) === stageKey(stage));
  if (idx < 0) return null;
  for (const next of ordered.slice(idx + 1)) {
    const lessons = (next.lessons ?? []).filter((item) => Number(item.lessonId) !== Number(currentLessonId));
    const lesson = lessons.find((item) => !item.isCompleted) ?? lessons[0];
    if (lesson) return { lesson, day: undefined, stageId: stageKey(next), locked: Boolean(lesson.isLocked) };
  }
  return null;
}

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
    // Storage may be unavailable; prompt can show again safely.
  }
}

function getPracticeApi(mode, skill, languageSkillId) {
  if (mode === 'roadmap') {
    return {
      list: getAssessmentRoadmapExercises,
      start: (id) => startAssessmentRoadmapPractice(id),
      check: checkPracticeExerciseQuestion,
      submit: submitAssessmentRoadmapPractice,
    };
  }
  return {
    list: (lessonId) => getLessonPracticeExercises(lessonId, languageSkillId),
    start: (id) => startPracticeExercise(id, mode === 'catalog' ? { fromCatalog: true, skill } : undefined),
    check: checkPracticeExerciseQuestion,
    submit: submitPracticeExerciseAttempt,
  };
}

/**
 * Isolated per-lesson active session, remounted cleanly by key when lessonId/mode changes.
 */
function LessonPlayerSession({
  lessonId,
  detail,
  detailKey,
  context,
  mode,
  catalogSkill,
  userId,
  back,
  roadmapLesson,
  catalogLesson,
  catalogPracticeLocked,
  stage,
  positionList,
  positionIndex,
  previousLessonHref,
  nextLesson,
  nextLessonHref,
  nextLessonLocked,
  nextLessonScope,
  refetchRoadmap,
  onSplitModeChange,
}) {
  const { tr, trf } = useLocale();
  const navigate = useNavigate();
  const client = useQueryClient();
  const isDesktop = useDesktopLg();

  const skillName = detail?.languageSkillName || roadmapLesson?.languageSkillName || catalogLesson?.languageSkillName;
  const skillKind = resolveLessonSkillKind(skillName, detail, context);
  const writingStorageKey = createLessonWritingStorageKey(userId, lessonId);
  const writingState = readLessonWritingState(writingStorageKey);
  const writingProgress = writingState.status === 'submitted' ? 1 : writingState.draftText.trim() ? 0.5 : 0;

  const exercisesQuery = useQuery({
    queryKey: ['lesson-quickcheck', userId, lessonId, mode, mode === 'catalog' ? detail?.languageSkillId : null],
    queryFn: () => getPracticeApi(mode, catalogSkill, mode === 'catalog' ? detail?.languageSkillId : null).list(lessonId),
    enabled: Boolean(lessonId && detail),
    retry: false,
  });

  const visibleExercises = useMemo(() => {
    const all = Array.isArray(exercisesQuery.data) ? exercisesQuery.data : [];
    return mode === 'roadmap'
      ? [all.find((ex) => ex.passed) ?? all[0]].filter(Boolean)
      : all;
  }, [exercisesQuery.data, mode]);

  const primaryExercise = visibleExercises[0] ?? null;
  const primaryExerciseId = primaryExercise ? (primaryExercise.practiceExerciseId ?? primaryExercise.id) : null;

  const knownHasPractice = primaryExerciseId != null
    ? true
    : exercisesQuery.isSuccess
      ? false
      : (roadmapLesson?.hasPracticeExercise ?? catalogLesson?.hasPracticeExercise ?? null);
  const practiceDone = Boolean(roadmapLesson?.isCompleted && roadmapLesson?.hasPracticeExercise)
    || Boolean(catalogLesson?.practiceAttempted || catalogLesson?.practicePassed);
  const [markedStudiedLocal, setMarkedStudiedLocal] = useState(false);
  const studied = markedStudiedLocal || Boolean(detail?.isCompleted || roadmapLesson?.isStudied || practiceDone);
  const lessonCleared = mode === 'roadmap'
    ? Boolean(roadmapLesson?.isCompleted)
    : catalogLesson ? isCatalogLessonCleared(catalogLesson) : Boolean(detail?.isCompleted && knownHasPractice === false);
  const needsReview = Boolean(roadmapLesson?.needsReview);

  const [stepIndex, setStepIndex] = useState(() => (context.step === 'practice' ? null : 0));
  const [quizSubProgress, setQuizSubProgress] = useState(0);
  const [attempt, setAttempt] = useState(null);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [usedTranslation, setUsedTranslation] = useState(false);
  const [muted, setMuted] = useState(() => isLessonSoundMuted());
  const [progressPulseKey, setProgressPulseKey] = useState(0);
  const [firstTryAnswers, setFirstTryAnswers] = useState({});
  const [firstTryResults, setFirstTryResults] = useState({});
  const [checkCache, setCheckCache] = useState({});
  const [mistakeQueue, setMistakeQueue] = useState([]);
  const [mistakePhaseUnlocked, setMistakePhaseUnlocked] = useState(false);
  const [struggledCards, setStruggledCards] = useState([]);
  const [summaryActive, setSummaryActive] = useState(false);
  const [lastResult, setLastResult] = useState(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [srsPickerOpen, setSrsPickerOpen] = useState(false);
  const [queuedMilestone, setQueuedMilestone] = useState(null);
  const [milestone, setMilestone] = useState(null);
  const [pendingLeave, setPendingLeave] = useState(null);

  const sessionStartRef = useRef(0);
  const mistakesRef = useRef([]);
  const firstTryAnswersRef = useRef({});
  const interactionLoggedRef = useRef(0);
  const autoStudiedRef = useRef(0);
  const autoStartedAttemptRef = useRef('');
  const lastVideoSentRef = useRef(-1);
  const struggledRef = useRef([]);

  useEffect(() => {
    sessionStartRef.current = Date.now();
  }, []);

  useEffect(() => {
    if (!lessonId || !detail || interactionLoggedRef.current === lessonId) return;
    interactionLoggedRef.current = lessonId;
    void recordLessonInteraction(lessonId).catch(() => {
      interactionLoggedRef.current = 0;
    });
  }, [lessonId, detail]);

  const hasUnsavedQuizProgress = Boolean(attempt) && !summaryActive && Object.keys(firstTryAnswers).length > 0;
  useEffect(() => {
    if (!hasUnsavedQuizProgress) return undefined;
    const warn = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasUnsavedQuizProgress]);

  const syncProgress = useCallback(async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: ['assessment-roadmap'] }),
      client.invalidateQueries({ queryKey: ['self-study-catalog'] }),
      client.invalidateQueries({ queryKey: ['learning-lessons'] }),
      client.invalidateQueries({ queryKey: ['ai-learning-path'] }),
      client.invalidateQueries({ queryKey: ['learner'] }),
      client.invalidateQueries({ queryKey: ['lesson-quickcheck', userId, lessonId, mode] }),
      client.invalidateQueries({ queryKey: learningMomentsKey }),
    ]);
    void invalidateSrsAndCalendarCaches(client);
  }, [client, lessonId, mode, userId]);

  const completeStudyMutation = useMutation({
    mutationFn: () => (mode === 'roadmap' ? completeAssessmentRoadmapLesson(lessonId) : completeLesson(lessonId)),
    onSuccess: (data) => {
      setMarkedStudiedLocal(true);
      if (data) client.setQueryData(detailKey, data);
      if (knownHasPractice === false) {
        void syncProgress();
      }
    },
  });

  const startAttemptMutation = useMutation({
    mutationFn: (exerciseId) => getPracticeApi(mode, catalogSkill).start(exerciseId),
    onSuccess: (value) => {
      setAttempt(value);
    },
  });

  const { mutate: markStudiedMutate, isPending: markStudiedPending } = completeStudyMutation;
  useEffect(() => {
    if (!detail || !primaryExerciseId || catalogPracticeLocked || studied || markStudiedPending) return;
    if (autoStudiedRef.current === lessonId) return;
    autoStudiedRef.current = lessonId;
    markStudiedMutate();
  }, [detail, primaryExerciseId, catalogPracticeLocked, studied, markStudiedPending, lessonId, markStudiedMutate]);

  const { mutate: startAttemptMutate, isPending: startAttemptPending } = startAttemptMutation;
  useEffect(() => {
    if (!studied || !primaryExerciseId || catalogPracticeLocked || attempt || startAttemptPending) return;
    const key = `${lessonId}:${primaryExerciseId}`;
    if (autoStartedAttemptRef.current === key) return;
    autoStartedAttemptRef.current = key;
    startAttemptMutate(primaryExerciseId);
  }, [studied, primaryExerciseId, catalogPracticeLocked, attempt, startAttemptPending, lessonId, startAttemptMutate]);

  const playback = useMutation({
    mutationFn: (body) => updatePlaybackPosition(lessonId, body),
    onSuccess: (data) => {
      if (data?.isCompleted && !detail?.isCompleted) {
        if (data) client.setQueryData(detailKey, data);
        void syncProgress();
      }
    },
  });
  const rememberVideo = (video) => {
    const duration = Math.floor(video.duration || 0);
    const position = Math.floor(video.currentTime || 0);
    if (duration <= 0 || position < 1) return;
    if (lastVideoSentRef.current >= 0 && position - lastVideoSentRef.current < 8) return;
    lastVideoSentRef.current = position;
    playback.mutate({ positionSeconds: position, durationSeconds: duration });
  };
  const videoProps = {
    onLoadedMetadata: (event) => {
      const resume = detail?.resumePositionSeconds || 0;
      if (resume > 0) event.currentTarget.currentTime = resume;
    },
    onTimeUpdate: (event) => rememberVideo(event.currentTarget),
    onPause: (event) => {
      lastVideoSentRef.current = -1;
      rememberVideo(event.currentTarget);
    },
  };

  // Opens the end-of-lesson SRS picker once per finished attempt, only when the learner struggled with something.
  const offerSrsPicker = (attemptId) => {
    const hasPriority = mistakesRef.current.length > 0 || struggledRef.current.length > 0;
    if (!hasPriority) return false;
    const key = attemptId ?? `study-${lessonId}-${sessionStartRef.current}`;
    if (reviewPromptShown(userId, key)) return false;
    markReviewPromptShown(userId, key);
    setSrsPickerOpen(true);
    return true;
  };

  const submitQuizMutation = useMutation({
    mutationFn: async () => {
      if (!attempt?.attemptId) return null;
      const orderedAnswers = (attempt.questions ?? []).map((q) => ({
        questionId: q.questionId,
        selectedOptionId: firstTryAnswersRef.current[q.questionId] ?? null,
      }));
      return getPracticeApi(mode, catalogSkill).submit(attempt.attemptId, orderedAnswers);
    },
    onSuccess: async (result) => {
      setElapsedSeconds(Math.max(1, Math.round((Date.now() - sessionStartRef.current) / 1000)));
      setLastResult(result);
      setSummaryActive(true);
      setProgressPulseKey((k) => k + 1);

      const offerReview = offerSrsPicker(result?.attemptId);

      await syncProgress();
      if (mode === 'roadmap') await refetchRoadmap?.();

      const progression = mode === 'roadmap' ? result?.progression : null;
      if (progression && STAGE_MILESTONES.includes(progression.milestone)) {
        const next = { progression, scorePercent: result.scorePercent };
        if (offerReview) setQueuedMilestone(next); else setMilestone(next);
      } else if (progression?.momentOccurrenceKey) {
        claimLearningMoment(progression.momentOccurrenceKey).catch(() => {});
      }
    },
    onError: (err) => {
      notify.apiError(err, tr('Chưa lưu được kết quả bài học'), { key: 'lesson-quickcheck-submit' });
    },
  });

  const completeWithoutQuiz = async () => {
    setElapsedSeconds(Math.max(1, Math.round((Date.now() - sessionStartRef.current) / 1000)));
    try {
      if (!studied) {
        await completeStudyMutation.mutateAsync();
      }
      if (mode === 'ai' && context.day) {
        await completeLearningPathDay(context.day).catch(() => {});
      }
      await syncProgress();
      if (mode === 'roadmap') await refetchRoadmap?.();
      setSummaryActive(true);
      setProgressPulseKey((k) => k + 1);
      offerSrsPicker(null);
    } catch (err) {
      notify.apiError(err, tr('Chưa lưu tiến độ bài học'), { key: `lesson-complete-err-${lessonId}` });
    }
  };


  const practiceLoading = Boolean(
    detail && (!exercisesQuery.isSuccess || (primaryExerciseId && !catalogPracticeLocked && !attempt && !startAttemptMutation.isError)),
  );

  const attemptQuestions = attempt?.questions;
  const attemptPassages = attempt?.passages;
  const hasQuizForSkill = (skillKind === 'reading' || skillKind === 'listening')
    ? knownHasPractice !== false
    : Boolean(primaryExerciseId || knownHasPractice);
  const baseSteps = useMemo(() => buildLessonSteps({
    detail,
    skillName,
    context,
    questions: attemptQuestions ?? [],
    passages: attemptPassages ?? [],
    hasPractice: hasQuizForSkill,
    practiceLoading,
    practiceFirst: isDesktop,
  }), [detail, skillName, context, attemptQuestions, attemptPassages, hasQuizForSkill, practiceLoading, isDesktop]);

  const steps = useMemo(() => {
    const out = [...baseSteps];
    if (mistakePhaseUnlocked && mistakeQueue.length > 0) {
      // Same stimulus layout as the main quiz: a vocab/kanji/grammar review must not turn split-screen just because a
      // knowledge step (e.g. the lesson description) carries "passages".
      const mainQuiz = baseSteps.find((s) => s.type === STEP_TYPES.INTERACTIVE_QUIZ) ?? null;
      if (['vocab', 'kanji', 'grammar'].includes(skillKind)) {
        out.push({
          id: 'mistake-review-intro',
          type: STEP_TYPES.TRANSITION_INTERSTITIAL,
          variant: 'mistake_review',
          skillKind,
          mistakeCount: mistakeQueue.length,
          progressWeight: 1,
        });
      }
      out.push({
        id: 'mistake-review-quiz',
        type: STEP_TYPES.INTERACTIVE_QUIZ,
        skillKind,
        questions: mistakeQueue,
        passages: mainQuiz?.passages ?? attemptPassages ?? [],
        readingPassages: mainQuiz?.readingPassages
          ?? baseSteps.find((s) => s.type === STEP_TYPES.READING_PASSAGE)?.passages
          ?? [],
        lessonAudioUrl: mainQuiz ? mainQuiz.lessonAudioUrl ?? null : detail?.audioUrl || null,
        lessonTranscript: mainQuiz ? mainQuiz.lessonTranscript ?? '' : detail?.content || '',
        isMistakeReview: true,
        progressWeight: mistakeQueue.length,
      });
    }
    return out;
  }, [baseSteps, mistakePhaseUnlocked, mistakeQueue, skillKind, attemptPassages, detail]);

  // Resolve initial step cleanly during render (supports ?step=practice without setState in useEffect).
  const targetPracticeIdx = (() => {
    const practiceFirstIdx = steps.findIndex((s) => (
      s.type === STEP_TYPES.SPEAKING_PRACTICE || s.type === STEP_TYPES.WRITING_PRACTICE
    ));
    if (practiceFirstIdx >= 0 && context.step !== 'practice') return practiceFirstIdx;
    const introIdx = steps.findIndex((s) => s.type === STEP_TYPES.TRANSITION_INTERSTITIAL);
    const quizIdx = steps.findIndex((s) => s.type === STEP_TYPES.INTERACTIVE_QUIZ);
    return introIdx >= 0 ? introIdx : quizIdx >= 0 ? quizIdx : 0;
  })();
  const resolvedStepIndex = stepIndex === null ? targetPracticeIdx : stepIndex;
  const safeStepIndex = Math.min(resolvedStepIndex, Math.max(steps.length - 1, 0));
  const currentStep = summaryActive ? null : steps[safeStepIndex] ?? null;

  const [readingFontSize, setReadingFontSize] = useState(() => readStoredReadingFontSize());
  const handleChangeReadingFontSize = (next) => {
    setReadingFontSize(writeStoredReadingFontSize(next));
  };

  const isSplitStep = Boolean(
    !summaryActive
    && currentStep?.type === STEP_TYPES.INTERACTIVE_QUIZ
    && (
      skillKind === 'reading'
      || skillKind === 'listening'
      || (currentStep.readingPassages?.length ?? 0) > 0
      || (currentStep.passages ?? []).some((p) => Boolean(p?.passageText || p?.audioUrl))
      || Boolean(currentStep.lessonAudioUrl)
    ),
  );

  useEffect(() => {
    onSplitModeChange?.(isSplitStep);
  }, [isSplitStep, onSplitModeChange]);

  const activeViewKey = summaryActive ? 'summary' : `step-${safeStepIndex}`;
  useEffect(() => {
    const scroller = document.querySelector('.rp-main-scroll');
    if (scroller) scroller.scrollTo({ top: 0, behavior: 'auto' });
    else window.scrollTo({ top: 0, behavior: 'auto' });
  }, [activeViewKey]);

  const { totalWeight, completedWeight } = (() => {
    if (steps.length === 0) return { totalWeight: 1, completedWeight: 0 };
    const total = steps.reduce((sum, s) => sum + (s.progressWeight || 1), 0);
    let done = 0;
    const completedStepCount = summaryActive ? steps.length : safeStepIndex;
    const stepCredit = (step) => (step.type === STEP_TYPES.WRITING_PRACTICE
      ? (step.progressWeight || 1) * writingProgress
      : (step.progressWeight || 1));
    for (let i = 0; i < completedStepCount; i += 1) {
      done += stepCredit(steps[i]);
    }
    if (!summaryActive && currentStep?.type === STEP_TYPES.WRITING_PRACTICE) {
      done += stepCredit(currentStep);
    } else if (!summaryActive && currentStep?.type === STEP_TYPES.INTERACTIVE_QUIZ) {
      done += Math.min(quizSubProgress, currentStep.progressWeight || 1);
    }
    return { totalWeight: Math.max(1, total), completedWeight: Math.min(total, done) };
  })();

  const hasWritingStep = steps.some((step) => step.type === STEP_TYPES.WRITING_PRACTICE);
  const progressPercent = hasWritingStep
    ? Math.min(100, 8 + Math.round((completedWeight / totalWeight) * 92))
    : summaryActive
      ? 100
      : Math.max(8, Math.round((completedWeight / totalWeight) * 100));

  const finishQuizFlow = () => {
    if (mistakesRef.current.length > 0 && !mistakePhaseUnlocked) {
      setMistakePhaseUnlocked(true);
      setProgressPulseKey((k) => k + 1);
      setStepIndex(safeStepIndex + 1);
      return;
    }
    if (attempt?.attemptId) {
      submitQuizMutation.mutate();
    } else {
      void completeWithoutQuiz();
    }
  };

  const finishMistakeReview = () => {
    if (attempt?.attemptId) {
      submitQuizMutation.mutate();
    } else {
      void completeWithoutQuiz();
    }
  };

  const advanceStep = () => {
    setProgressPulseKey((k) => k + 1);
    setQuizSubProgress(0);
    if (safeStepIndex + 1 >= steps.length) {
      if (knownHasPractice === false || !attempt?.attemptId) {
        void completeWithoutQuiz();
      } else {
        finishQuizFlow();
      }
      return;
    }
    setStepIndex(safeStepIndex + 1);
    document.getElementById('lesson-player-top')?.scrollIntoView({ block: 'start' });
  };

  const goPreviousStep = () => {
    if (safeStepIndex <= 0) return;
    setQuizSubProgress(0);
    setStepIndex(safeStepIndex - 1);
    document.getElementById('lesson-player-top')?.scrollIntoView({ block: 'start' });
  };

  const handleCheckQuestion = async (attId, question, selectedOptionId) => {
    const result = await getPracticeApi(mode, catalogSkill).check(attId, {
      questionId: question.questionId,
      selectedOptionId,
    });
    setCheckCache((prev) => ({ ...prev, [question.questionId]: result }));
    return result;
  };

  const handleQuestionOutcome = ({ question, selectedOptionId, result, isMistakeReview }) => {
    if (!isMistakeReview && firstTryAnswersRef.current[question.questionId] == null) {
      firstTryAnswersRef.current = { ...firstTryAnswersRef.current, [question.questionId]: selectedOptionId };
      setFirstTryAnswers(firstTryAnswersRef.current);
      setFirstTryResults((prev) => ({ ...prev, [question.questionId]: result }));

      if (!result.isCorrect) {
        const alreadyQueued = mistakesRef.current.some((q) => q.questionId === question.questionId);
        if (!alreadyQueued) {
          const nextMistakes = [...mistakesRef.current, question];
          mistakesRef.current = nextMistakes;
          setMistakeQueue(nextMistakes);
        }
      }
    }

    if (result.isCorrect) {
      setCombo((c) => {
        const next = c + 1;
        setMaxCombo((m) => Math.max(m, next));
        return next;
      });
      setProgressPulseKey((k) => k + 1);
    } else {
      setCombo(0);
    }
  };

  // "Chưa nhớ" is only remembered here: it becomes a pre-ticked row in the end-of-lesson SRS picker.
  const handleStruggledCard = (card) => {
    if (struggledRef.current.some((c) => c.id === card.id)) return;
    struggledRef.current = [...struggledRef.current, card];
    setStruggledCards(struggledRef.current);
  };

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    setLessonSoundMuted(next);
  };

  const requestLeave = (to) => {
    if (hasUnsavedQuizProgress) setPendingLeave(to);
    else navigate(to);
  };

  const handleReviewKnowledge = () => {
    setSummaryActive(false);
    setStepIndex(0);
    setQuizSubProgress(0);
    setMistakePhaseUnlocked(false);
    document.getElementById('lesson-player-top')?.scrollIntoView({ block: 'start' });
  };

  const handleRetryQuiz = () => {
    setSummaryActive(false);
    setLastResult(null);
    setCombo(0);
    setMaxCombo(0);
    setUsedTranslation(false);
    setFirstTryAnswers({});
    setFirstTryResults({});
    setCheckCache({});
    setMistakeQueue([]);
    setMistakePhaseUnlocked(false);
    firstTryAnswersRef.current = {};
    mistakesRef.current = [];
    sessionStartRef.current = Date.now();
    autoStartedAttemptRef.current = '';
    setAttempt(null);
    const quizIdx = steps.findIndex((s) => s.type === STEP_TYPES.TRANSITION_INTERSTITIAL || s.type === STEP_TYPES.INTERACTIVE_QUIZ);
    setStepIndex(quizIdx >= 0 ? quizIdx : 0);
    if (primaryExerciseId) {
      autoStartedAttemptRef.current = `${lessonId}:${primaryExerciseId}`;
      startAttemptMutate(primaryExerciseId);
    }
    document.getElementById('lesson-player-top')?.scrollIntoView({ block: 'start' });
  };

  const closeSrsPicker = () => {
    setSrsPickerOpen(false);
    if (queuedMilestone) {
      setMilestone(queuedMilestone);
      setQueuedMilestone(null);
    }
  };

  const unlockedCheckpoint = mode === 'roadmap' && lastResult?.progression?.milestone === 'STAGE_CHECKPOINT_UNLOCKED' && stage && lastResult?.progression?.checkpointExerciseId
    ? {
      href: checkpointPagePath(stageKey(stage), lastResult.progression.checkpointExerciseId),
      title: lastResult.progression.checkpointTitle,
    }
    : null;

  const summaryStats = useMemo(() => {
    const totalQ = (attemptQuestions ?? []).length;
    const firstTryCorrect = totalQ > 0
      ? Object.values(firstTryResults).filter((r) => r?.isCorrect).length
      : 0;
    const accuracyPercent = totalQ > 0
      ? Math.round((firstTryCorrect / totalQ) * 100)
      : (lastResult ? Math.round(lastResult.scorePercent ?? 100) : 100);

    const kParts = knowledgeSummary(detail).map((entry) => `${entry.count} ${tr(entry.label).toLowerCase()}`);
    if (totalQ > 0) kParts.push(trf('{0} câu hỏi', { 0: totalQ }));
    const conqueredSummary = kParts.join(' · ') || tr('Hoàn thành bài học');

    const notes = [];
    for (const card of struggledCards) {
      notes.push({
        key: `card-${card.id}`,
        kind: card.kind === 'kanji' ? 'kanji' : 'vocab',
        vocabularyId: card.kind === 'vocab' ? card.entityId : null,
        kanjiId: card.kind === 'kanji' ? card.entityId : null,
        term: card.frontPrimary,
        reading: card.backReading || '',
        meaning: [card.backBadge, card.backPrimary].filter(Boolean).join(' — '),
        example: card.example || '',
        exampleMeaning: card.exampleMeaning || '',
        note: '',
      });
    }
    for (const q of mistakeQueue) {
      const res = firstTryResults[q.questionId];
      notes.push({
        key: `q-${q.questionId}`,
        kind: 'note',
        term: q.questionText,
        meaning: res?.correctOptionText ? `${tr('Đáp án đúng')}: ${res.correctOptionText}` : '',
        note: res?.explanation || '',
      });
    }

    const firstTryMistakeCount = totalQ > 0 ? Math.max(0, totalQ - firstTryCorrect) : mistakeQueue.length;
    return { accuracyPercent, conqueredSummary, mistakeNotes: notes, totalQuestions: totalQ, firstTryMistakeCount };
  }, [attemptQuestions, firstTryResults, lastResult, detail, struggledCards, mistakeQueue, tr, trf]);

  const parsedTitle = parseLessonDisplayTitle(detail.title, detail.levelCode);
  const srsCandidates = buildLessonSrsCandidates({
    lessonId,
    lessonTitle: parsedTitle.cleanTitle || detail.title || '',
    struggledCards,
    mistakeQuestions: mistakeQueue,
    firstTryResults,
    passageTextFor: (question) => {
      const list = attemptPassages ?? [];
      const match = question?.passageCode
        ? list.find((item) => item.passageCode === question.passageCode)
        : (list.length === 1 ? list[0] : null);
      return match?.passageText || '';
    },
  });
  const levelLabel = parsedTitle.levelCode ? formatJlptLevel(parsedTitle.levelCode) : null;
  const skillLabel = skillName ? tr(skillNameLabel(skillName)) : null;
  const lessonNumLabel = parsedTitle.lessonNumber
    ? trf('Bài {0}', { 0: parsedTitle.lessonNumber })
    : positionIndex >= 0
      ? trf('Bài {0}', { 0: positionIndex + 1 })
      : null;
  const metaLabel = [levelLabel, skillLabel, lessonNumLabel].filter(Boolean).join(' · ');
  const positionText = positionIndex >= 0 && positionList.length > 0
    ? trf('Bài {0} / {1}', { 0: positionIndex + 1, 1: positionList.length })
    : null;
  const positionActions = positionText && (previousLessonHref || nextLessonHref) ? (
    <div role="group" aria-label={tr('Điều hướng bài học')} className="flex flex-wrap items-center gap-1.5">
      {previousLessonHref && (
        <Button as={Link} to={previousLessonHref} variant="secondary" size="xs" icon={ArrowLeft}>
          {tr('Bài trước')}
        </Button>
      )}
      {nextLessonHref && !nextLessonLocked && (
        <Button as={Link} to={nextLessonHref} variant="secondary" size="xs" iconRight={ArrowRight}>
          {tr('Bài sau')}
        </Button>
      )}
      {nextLessonHref && nextLessonLocked && (
        <Button type="button" variant="secondary" size="xs" iconRight={ArrowRight} disabled>
          {tr('Bài sau')}
        </Button>
      )}
    </div>
  ) : null;
  const lessonPathHref = lessonPlayerPath(lessonId, context);

  const isKnowledgeStep = currentStep && [
    STEP_TYPES.LESSON_MEDIA,
    STEP_TYPES.VOCAB_LIST,
    STEP_TYPES.KANJI_INTRO,
    STEP_TYPES.GRAMMAR_CARD,
    STEP_TYPES.PRE_LISTENING,
    STEP_TYPES.READING_PASSAGE,
  ].includes(currentStep.type);

  const stepSubtitle = currentStep
    ? currentStep.type === STEP_TYPES.VOCAB_LIST
      ? (currentStep.chunkCount > 1 ? trf('Từ vựng · Nhóm {0}/{1}', { 0: currentStep.chunkIndex + 1, 1: currentStep.chunkCount }) : tr('Từ vựng'))
      : currentStep.type === STEP_TYPES.KANJI_INTRO
        ? (currentStep.chunkCount > 1 ? trf('Hán tự · Nhóm {0}/{1}', { 0: currentStep.chunkIndex + 1, 1: currentStep.chunkCount }) : tr('Hán tự'))
        : currentStep.type === STEP_TYPES.GRAMMAR_CARD
          ? (currentStep.chunkCount > 1 ? trf('Ngữ pháp · Nhóm {0}/{1}', { 0: currentStep.chunkIndex + 1, 1: currentStep.chunkCount }) : tr('Ngữ pháp'))
          : null
    : null;

  const stickyFooter = isKnowledgeStep ? (
    <div className="flex items-center justify-between gap-3">
      <Button
        type="button"
        variant="secondary"
        size="md"
        icon={ArrowLeft}
        disabled={safeStepIndex === 0}
        onClick={goPreviousStep}
      >
        {tr('Trước')}
      </Button>

      <Button
        type="button"
        variant="primary"
        size="md"
        iconRight={ArrowRight}
        loading={completeStudyMutation.isPending && safeStepIndex + 1 >= steps.length}
        onClick={advanceStep}
      >
        {safeStepIndex + 1 >= steps.length && knownHasPractice === false
          ? tr('Hoàn thành bài học')
          : tr('Tiếp tục')}
      </Button>
    </div>
  ) : null;

  return (
    <>
      <LessonPlayerShell
        backLabel={back.label}
        onBack={() => requestLeave(back.to)}
        positionText={positionText}
        positionActions={positionActions}
        metaLabel={metaLabel}
        title={parsedTitle.cleanTitle}
        lessonCleared={lessonCleared || Boolean(lastResult)}
        needsReview={needsReview}
        progressPercent={progressPercent}
        progressCounterText={progressPercent + '%'}
        progressPulseKey={progressPulseKey}
        comboCount={combo}
        muted={muted}
        onToggleMute={handleToggleMute}
        stepKey={summaryActive ? 'summary' : (currentStep?.id || `step-${safeStepIndex}`)}
        hideHeaderCard={summaryActive}
        splitScreen={isSplitStep}
        readingFontSize={readingFontSize}
        minFontSize={MIN_READING_FONT_SIZE}
        maxFontSize={MAX_READING_FONT_SIZE}
        onChangeReadingFontSize={isSplitStep ? handleChangeReadingFontSize : null}
        footer={stickyFooter}
      >
        {summaryActive ? (
          <LessonSummaryView
            lessonTitle={parsedTitle.cleanTitle}
            levelCode={parsedTitle.levelCode}
            lessonPath={lessonPathHref}
            skillKind={skillKind}
            totalQuestions={summaryStats.totalQuestions}
            firstTryMistakeCount={summaryStats.firstTryMistakeCount}
            struggledCardCount={struggledCards.length}
            usedTranslation={usedTranslation}
            maxCombo={maxCombo}
            accuracyPercent={summaryStats.accuracyPercent}
            elapsedSeconds={elapsedSeconds}
            conqueredSummary={summaryStats.conqueredSummary}
            mistakeNotes={summaryStats.mistakeNotes}
            nextLesson={nextLesson}
            nextLessonHref={nextLessonHref}
            nextLessonLocked={nextLessonLocked}
            nextLessonScope={nextLessonScope}
            checkpointHref={unlockedCheckpoint?.href || null}
            checkpointTitle={unlockedCheckpoint?.title || null}
            backTo={back.to}
            hasKnowledge={steps.some((s) => [
              STEP_TYPES.VOCAB_LIST,
              STEP_TYPES.KANJI_INTRO,
              STEP_TYPES.GRAMMAR_CARD,
              STEP_TYPES.READING_PASSAGE,
              STEP_TYPES.LESSON_MEDIA,
            ].includes(s.type))}
            hasPractice={Boolean(primaryExerciseId)}
            onReviewKnowledge={handleReviewKnowledge}
            onRetryQuiz={handleRetryQuiz}
            onNavigateBack={requestLeave}
            lessonMode={mode}
          />
        ) : !currentStep ? (
          <SakuraLoader variant="section" context="lesson" label={tr('Đang chuẩn bị nội dung bài học')} />
        ) : isKnowledgeStep ? (
          <div className="space-y-3">
            {stepSubtitle && (
              <p className="text-xs font-bold uppercase tracking-wider text-rp-text-muted">{stepSubtitle}</p>
            )}
            <LessonKnowledgeSections
              step={currentStep}
              detail={detail}
              skillName={skillName}
              lessonPath={lessonPathHref}
              videoProps={videoProps}
            />
          </div>
        ) : currentStep.type === STEP_TYPES.SPEAKING_PRACTICE ? (
          <SpeakingPracticeLaunchStep
            detail={detail}
            hasQuiz={Boolean(currentStep.hasQuiz)}
            quizLoading={Boolean(currentStep.practiceLoading)}
            onStartQuickCheck={advanceStep}
          />
        ) : currentStep.type === STEP_TYPES.WRITING_PRACTICE ? (
          <WritingPracticeLaunchStep
            detail={detail}
            userId={userId}
            previousLessonHref={previousLessonHref}
            nextLessonHref={nextLessonHref}
            nextLessonLocked={nextLessonLocked}
            positionText={positionText}
            hasQuiz={Boolean(currentStep.hasQuiz)}
            quizLoading={Boolean(currentStep.practiceLoading)}
            onStartQuickCheck={advanceStep}
          />
        ) : currentStep.type === STEP_TYPES.FLASHCARD_DRILL ? (
          <FlashcardDrillStep
            cards={currentStep.cards}
            cardKind={currentStep.cardKind}
            canGoBack={safeStepIndex > 0}
            onPrevious={goPreviousStep}
            onStruggledCard={handleStruggledCard}
            onCompleteStep={advanceStep}
          />
        ) : currentStep.type === STEP_TYPES.TRANSITION_INTERSTITIAL ? (
          startAttemptMutation.isError && currentStep.variant !== 'mistake_review' ? (
            <ContextualErrorState
              compact
              error={startAttemptMutation.error}
              title={tr('Chưa mở được phần ôn tập của bài học')}
              onRetry={() => {
                autoStartedAttemptRef.current = '';
                if (primaryExerciseId) startAttemptMutate(primaryExerciseId);
              }}
              retrying={startAttemptMutation.isPending}
            />
          ) : (
            <TransitionInterstitial
              variant={currentStep.variant}
              skillKind={currentStep.skillKind}
              questionCount={currentStep.questionCount}
              mistakeCount={currentStep.mistakeCount}
              isQuizOnlyStart={currentStep.isQuizOnlyStart}
              loading={currentStep.practiceLoading}
              canGoBack={safeStepIndex > 0 && currentStep.variant !== 'mistake_review'}
              onPrevious={goPreviousStep}
              onContinue={advanceStep}
            />
          )
        ) : currentStep.type === STEP_TYPES.MICRO_CHECK ? (
          <InteractiveQuizStep
            key={currentStep.id}
            questions={[currentStep.question]}
            passages={currentStep.passages}
            skillKind={skillKind}
            lessonTitle={parsedTitle.cleanTitle}
            attemptId={attempt?.attemptId}
            isMicroCheck
            checkCache={checkCache}
            onCheckQuestion={handleCheckQuestion}
            onQuestionOutcome={handleQuestionOutcome}
            onComplete={advanceStep}
          />
        ) : currentStep.type === STEP_TYPES.INTERACTIVE_QUIZ ? (
          startAttemptMutation.isError && !currentStep.isMistakeReview ? (
            <div className={isSplitStep ? 'mx-auto w-full max-w-2xl p-4 sm:p-6' : undefined}>
              <ContextualErrorState
                compact
                error={startAttemptMutation.error}
                title={tr('Chưa tải được bài kiểm tra nhanh')}
                onRetry={() => {
                  autoStartedAttemptRef.current = '';
                  if (primaryExerciseId) startAttemptMutate(primaryExerciseId);
                }}
                retrying={startAttemptMutation.isPending}
              />
            </div>
          ) : isSplitStep ? (
            <InteractiveQuizStep
              key={currentStep.id}
              questions={currentStep.questions}
              passages={currentStep.passages}
              readingPassages={currentStep.readingPassages}
              skillKind={skillKind}
              lessonTitle={parsedTitle.cleanTitle}
              lessonAudioUrl={currentStep.lessonAudioUrl}
              lessonTranscript={currentStep.lessonTranscript}
              attemptId={attempt?.attemptId ?? null}
              isMistakeReview={Boolean(currentStep.isMistakeReview)}
              splitScreen
              readingFontSize={readingFontSize}
              minFontSize={MIN_READING_FONT_SIZE}
              maxFontSize={MAX_READING_FONT_SIZE}
              onChangeReadingFontSize={handleChangeReadingFontSize}
              loadingQuestions={!attempt && !catalogPracticeLocked}
              lockedBannerText={
                catalogPracticeLocked
                  ? tr('Hoàn thành bài kiểm tra nhanh của các bài trước trong danh sách để mở bài kiểm tra này.')
                  : null
              }
              submitting={submitQuizMutation.isPending}
              checkCache={checkCache}
              onCheckQuestion={handleCheckQuestion}
              onQuestionOutcome={handleQuestionOutcome}
              onProgressTick={setQuizSubProgress}
              onRevealTranslation={() => setUsedTranslation(true)}
              onComplete={currentStep.isMistakeReview ? finishMistakeReview : finishQuizFlow}
            />
          ) : catalogPracticeLocked ? (
            <Banner tone="info">
              {tr('Hoàn thành bài kiểm tra nhanh của các bài trước trong danh sách để mở bài kiểm tra này.')}
            </Banner>
          ) : !attempt ? (
            <SakuraLoader variant="section" context="homework" label={tr('Đang tải câu hỏi ôn tập')} />
          ) : (
            <InteractiveQuizStep
              key={currentStep.id}
              questions={currentStep.questions}
              passages={currentStep.passages}
              readingPassages={currentStep.readingPassages}
              skillKind={skillKind}
              lessonTitle={parsedTitle.cleanTitle}
              lessonAudioUrl={currentStep.lessonAudioUrl}
              lessonTranscript={currentStep.lessonTranscript}
              attemptId={attempt.attemptId}
              isMistakeReview={Boolean(currentStep.isMistakeReview)}
              submitting={submitQuizMutation.isPending}
              checkCache={checkCache}
              onCheckQuestion={handleCheckQuestion}
              onQuestionOutcome={handleQuestionOutcome}
              onProgressTick={setQuizSubProgress}
              onRevealTranslation={() => setUsedTranslation(true)}
              onComplete={currentStep.isMistakeReview ? finishMistakeReview : finishQuizFlow}
            />
          )
        ) : null}
      </LessonPlayerShell>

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
          navigate(to);
        }}
        onCancel={() => setPendingLeave(null)}
        onClose={() => setPendingLeave(null)}
      />

      <LessonSrsSelectionModal
        open={srsPickerOpen}
        lessonId={lessonId}
        priorityItems={srsCandidates}
        onClose={closeSrsPicker}
      />

      <RoadmapMilestoneDialog milestone={milestone} onClose={() => setMilestone(null)} />
    </>
  );
}

/**
 * Route wrapper loading Lesson Detail + Roadmap/AI/Catalog navigation context cleanly.
 */
export default function LessonPlayer() {
  const { tr } = useLocale();
  const { user } = useAuth();
  const userId = user?.userId;
  const routeParams = useParams();
  const [searchParams] = useSearchParams();
  const lessonId = Number(routeParams.lessonId ?? searchParams.get('lessonId')) || null;
  const context = readLessonContext(searchParams);
  const mode = context.from;

  const sessionKey = `${lessonId}-${mode}`;
  const [sessionSplitMode, setSessionSplitMode] = useState(null);
  const [prevSessionKey, setPrevSessionKey] = useState(sessionKey);
  if (prevSessionKey !== sessionKey) {
    setPrevSessionKey(sessionKey);
    setSessionSplitMode(null);
  }

  const detailKey = ['lesson-detail', lessonId, mode === 'roadmap' ? 'roadmap' : 'lesson'];
  const detailQuery = useQuery({
    queryKey: detailKey,
    queryFn: () => (mode === 'roadmap' ? getAssessmentRoadmapLesson(lessonId) : getLessonDetail(lessonId)),
    enabled: Boolean(lessonId),
    retry: false,
  });
  const detail = detailQuery.data ?? null;
  const requestedCatalogSkillId = Number(context.languageSkillId) || 0;
  const catalogSkill = requestedCatalogSkillId > 0
    && requestedCatalogSkillId === Number(detail?.languageSkillId)
    ? detail?.languageSkillName ?? null
    : CATALOG_SKILL[context.section];

  const journey = useJourneyRoadmap({ enabled: mode === 'roadmap' && Boolean(lessonId) });
  const stages = journey.overview.stages;
  const keyedStage = mode === 'roadmap' ? findStageByKey(stages, context.stageId) : null;
  const stage = mode === 'roadmap'
    ? (keyedStage && (keyedStage.lessons ?? []).some((item) => Number(item.lessonId) === lessonId)
      ? keyedStage
      : findStageOfLesson(stages, lessonId))
    : null;
  const stageLessons = stage?.lessons ?? [];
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
  const catalogSkillLessons = requestedCatalogSkillId > 0
    ? catalogRawLessons.filter((item) => Number(item.languageSkillId) === requestedCatalogSkillId)
    : catalogSkill ? catalogRawLessons.filter((item) => item.languageSkillName === catalogSkill) : catalogRawLessons;
  const catalogLessons = filterLessonsByCategory(catalogSkillLessons, context.category);
  const catalogLesson = catalogLessons.find((item) => Number(item.lessonId) === lessonId)
    ?? catalogRawLessons.find((item) => Number(item.lessonId) === lessonId)
    ?? null;
  const catalogLockScope = requestedCatalogSkillId > 0
    ? catalogRawLessons.filter((item) => Number(item.languageSkillId) === requestedCatalogSkillId)
    : backendCatalogLockScope(catalogRawLessons, context.category);
  const catalogLocks = catalogPracticeLocks(catalogLockScope);
  const catalogPracticeLocked = mode === 'catalog' && Boolean(catalogLocks.get(lessonId));

  // AI roadmap: the lessons of the plan day the learner opened (same cache as the roadmap page).
  const aiPathQuery = useQuery({
    queryKey: aiLearningPathQueryKey(userId),
    queryFn: async () => {
      try {
        return await getLatestLearningPath();
      } catch (err) {
        if (err?.status === 404) return null;
        throw err;
      }
    },
    enabled: mode === 'ai' && Boolean(lessonId) && Boolean(context.day),
    staleTime: 30_000,
    retry: false,
  });
  const aiDay = mode === 'ai' && context.day
    ? (aiPathQuery.data?.dailySchedules ?? []).find((item) => Number(item?.day) === context.day) ?? null
    : null;
  const aiDayLessons = aiDay ? normalizeDayLessons(aiDay).filter((item) => item.lessonId != null) : [];

  const positionList = mode === 'roadmap' ? stageLessons : mode === 'catalog' ? catalogLessons : aiDayLessons;
  const positionIndex = positionList.findIndex((item) => Number(item.lessonId) === lessonId);

  const previousPositionLesson = positionIndex > 0 ? positionList[positionIndex - 1] : null;
  const previousLessonHref = previousPositionLesson
    ? lessonPlayerPath(previousPositionLesson.lessonId, {
      ...context,
      step: null,
      stageId: mode === 'roadmap' && stage ? stageKey(stage) : context.stageId,
    })
    : null;
  const nextRoadmapLesson = mode === 'roadmap' ? findNextLessonInStage(stage, lessonId) : null;
  const nextCatalogLesson = mode === 'catalog' && positionIndex >= 0 ? catalogLessons[positionIndex + 1] ?? null : null;
  const nextAiLesson = mode === 'ai' && positionIndex >= 0 ? aiDayLessons[positionIndex + 1] ?? null : null;
  // Last lesson of the day / stage: continue with the next part of the same roadmap instead of only going back.
  const nextPart = !nextRoadmapLesson && !nextCatalogLesson && !nextAiLesson
    ? (mode === 'ai'
      ? findNextAiDayLesson(aiPathQuery.data, context.day, lessonId)
      : mode === 'roadmap' ? findNextStageLesson(stages, stage, lessonId) : null)
    : null;
  const nextLesson = nextRoadmapLesson ?? nextCatalogLesson ?? nextAiLesson ?? nextPart?.lesson ?? null;
  const nextLessonHref = nextLesson
    ? lessonPlayerPath(nextLesson.lessonId, {
      ...context,
      step: null,
      day: nextPart?.day ?? context.day,
      stageId: nextPart?.stageId ?? (mode === 'roadmap' && stage ? stageKey(stage) : context.stageId),
    })
    : null;
  const nextLessonLocked = Boolean(nextRoadmapLesson?.isLocked || nextPart?.locked);
  const nextLessonScope = nextPart ? 'next-part' : 'same';

  const errorCode = detailQuery.error?.data?.errorCode;
  let body;

  if (!lessonId) {
    body = (
      <EmptyState
        variant="card"
        illustration="book"
        title={tr('Chọn một bài từ danh sách')}
        description={tr('Mở bài học từ lộ trình hoặc thư viện bài học để bắt đầu.')}
        action={<Button as={Link} to="/lessons/" variant="primary" size="sm">{tr('Khám phá bài học')}</Button>}
      />
    );
  } else if (detailQuery.isPending) {
    body = <SakuraLoader variant="section" context="lesson" label={tr('Đang mở bài học')} delay={140} />;
  } else if (errorCode === 'SELF_STUDY_LESSON_LOCKED') {
    body = (
      <EmptyState
        variant="card"
        illustration="book"
        title={tr('Bài học này đang khóa')}
        description={tr(detailQuery.error?.message || 'Hãy hoàn thành bài tiên quyết trước khi mở bài học này.')}
        action={<Button as={Link} to={back.to} variant="primary" size="sm" icon={Lock}>{tr(back.label)}</Button>}
      />
    );
  } else if (errorCode === 'SELF_STUDY_PACKAGE_REQUIRED') {
    body = (
      <EmptyState
        variant="card"
        illustration="book"
        title={tr('Cần gói tự học để mở bài này')}
        description={tr(detailQuery.error?.message || 'Bạn cần gói tự học đang hiệu lực để mở bài và làm bài luyện tập.')}
        action={<Button as={Link} to="/plans/" variant="primary" size="sm">{tr('Mua gói ngay')}</Button>}
      />
    );
  } else if (detailQuery.isError || !detail) {
    body = (
      <ContextualErrorState
        className="rounded-rp-card border border-rp-line bg-rp-surface px-5"
        compact
        error={detailQuery.error}
        title={tr('Chưa tải được nội dung bài học')}
        onRetry={() => detailQuery.refetch()}
        retrying={detailQuery.isFetching}
      />
    );
  } else {
    body = (
      <LessonPlayerSession
        key={`${lessonId}-${mode}`}
        lessonId={lessonId}
        detail={detail}
        detailKey={detailKey}
        context={context}
        mode={mode}
        catalogSkill={catalogSkill}
        userId={userId}
        back={back}
        roadmapLesson={roadmapLesson}
        catalogLesson={catalogLesson}
        catalogPracticeLocked={catalogPracticeLocked}
        stage={stage}
        positionList={positionList}
        positionIndex={positionIndex}
        previousLessonHref={previousLessonHref}
        nextLesson={nextLesson}
        nextLessonHref={nextLessonHref}
        nextLessonLocked={nextLessonLocked}
        nextLessonScope={nextLessonScope}
        refetchRoadmap={journey.roadmapQuery.refetch}
        onSplitModeChange={setSessionSplitMode}
      />
    );
  }

  const outerSkillKind = detail
    ? resolveLessonSkillKind(
      detail?.languageSkillName || roadmapLesson?.languageSkillName || catalogLesson?.languageSkillName,
      detail,
      context,
    )
    : null;
  const activeSplitScreen = Boolean(
    detail
    && !detailQuery.isError
    && (sessionSplitMode ?? (outerSkillKind === 'reading' || outerSkillKind === 'listening')),
  );

  return (
    <LearnerShell
      breadcrumb={tr('Bài học')}
      lockDesktopScroll={activeSplitScreen}
      hideFloatingNotebook
    >
      <main
        id="lesson-player-top"
        data-page="LessonPlayer"
        className={
          activeSplitScreen
            ? 'flex w-full min-w-0 flex-1 flex-col text-rp-text lg:h-full lg:min-h-0 lg:overflow-hidden'
            : 'mx-auto w-full max-w-[1040px] scroll-mt-4 px-4 py-[var(--rp-space-page-y)] text-rp-text sm:px-6'
        }
      >
        {body}
      </main>
    </LearnerShell>
  );
}
