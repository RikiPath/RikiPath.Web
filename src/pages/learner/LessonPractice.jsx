import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, BookOpen, CheckCircle2, RotateCcw, Sparkles, XCircle } from 'lucide-react';
import { getSession } from '@/app/auth/session.js';
import { LearnerShell } from '@/layouts';
import { useLocale } from '@/locales/locale.js';
import {
  getLessonExercises,
  getPracticeAttemptResult,
  getQuizExercises,
  getSkillExercises,
  startLessonExercise,
  startQuizExercise,
  submitLessonExercise,
  submitQuizExercise,
} from '@/features/practice/api/practiceExerciseApi.js';
import { describeApiError } from '@/api/apiErrors.js';
import {
  AnimatedScoreReveal,
  BackButton,
  Badge,
  Banner,
  Button,
  Card,
  CelebrationScene,
  ContextualEmptyState,
  ContextualErrorState,
  PageContainer,
  ProgressBar,
  Radio,
  SakuraLoader,
  Textarea,
  notify,
  shouldPlayCelebration,
} from '@/components/ui';
import HighlightableText from '@/features/notebook/components/HighlightableText.jsx';
import { lessonPlayerPath } from '@/features/learning-journey/lessonNavigation.js';

export default function LessonPractice() {
  const { tr } = useLocale();
  const session = getSession();
  const uid = session?.userId ?? 'anon';
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const lessonId = Number(params.get('lessonId')) || 0;
  const exerciseIdFromUrl = Number(params.get('exerciseId')) || 0;
  const attemptIdFromUrl = Number(params.get('attemptId')) || 0;
  const fromPracticeSets = params.get('from') === 'practice-sets';
  const fromExamResult = params.get('from') === 'exam-result';
  const languageSkillId = Number(params.get('languageSkillId')) || 0;
  const certificateLevelId = Number(params.get('certificateLevelId')) || 0;
  const skillNameFromUrl = params.get('skillName') || '';
  const skillLevel = params.get('level') || 'N5';
  const skillMode = !lessonId && languageSkillId > 0 && certificateLevelId > 0;
  const directExerciseMode = exerciseIdFromUrl > 0 && !attemptIdFromUrl;
  const viewAttemptMode = attemptIdFromUrl > 0;
  const autoStartedExerciseRef = useRef(0);
  const skillListHref = fromExamResult
    ? '/exam-result/'
    : fromPracticeSets
      ? '/practice-sets/'
      : `/lessons/?level=${encodeURIComponent(skillLevel)}&languageSkillId=${languageSkillId}`;
  const [attempt, setAttempt] = useState(null);
  const [source, setSource] = useState('lesson');
  const [picks, setPicks] = useState({});
  const [texts, setTexts] = useState({});
  const [result, setResult] = useState(null);
  const [resultFilter, setResultFilter] = useState('ALL');
  const [kanjiLessonTab, setKanjiLessonTab] = useState('WRONG');

  const listQuery = useQuery({
    queryKey: ['lesson-exercises', uid, lessonId],
    queryFn: () => getLessonExercises(lessonId),
    enabled: lessonId > 0,
  });
  const quizQuery = useQuery({
    queryKey: ['lesson-quizzes', uid, lessonId],
    queryFn: () => getQuizExercises(lessonId),
    enabled: lessonId > 0 && listQuery.isSuccess && !(Array.isArray(listQuery.data) ? listQuery.data : []).length,
  });
  const skillQuery = useQuery({
    queryKey: ['skill-practice-exercises', uid, languageSkillId, certificateLevelId],
    queryFn: () => getSkillExercises(languageSkillId, certificateLevelId),
    enabled: skillMode,
    retry: false,
  });
  const historicalResultQuery = useQuery({
    queryKey: ['practice-exercise-attempt-result', uid, attemptIdFromUrl],
    queryFn: () => getPracticeAttemptResult(attemptIdFromUrl),
    enabled: viewAttemptMode && !attempt && !result,
    retry: false,
  });

  const start = useMutation({
    mutationFn: ({ id, kind }) => (kind === 'quiz' ? startQuizExercise(id) : startLessonExercise(id)),
    onSuccess: (data, variables) => {
      const questions = (data.questions || []).map((question) => ({
        ...question,
        id: question.id ?? question.questionId,
        questionText: question.questionText,
        options: (question.options || []).map((option) => ({
          ...option,
          id: option.id ?? option.optionId,
          optionText: option.optionText,
        })),
      }));
      const saved = Object.fromEntries((data.savedAnswers || []).map((item) => [item.questionId, item]));
      setSource(variables.kind);
      setAttempt({ ...data, title: data.title || data.exerciseTitle, questions });
      setResult(null);
      setResultFilter('ALL');
      setKanjiLessonTab('WRONG');
      setPicks(Object.fromEntries(Object.entries(saved).filter(([, item]) => item.selectedOptionId).map(([id, item]) => [id, item.selectedOptionId])));
      setTexts(Object.fromEntries(Object.entries(saved).filter(([, item]) => item.textAnswer).map(([id, item]) => [id, item.textAnswer])));
    },
    onError: (err) => notify.apiError(err, tr('Không mở được bài tập'), { key: 'lesson-ex-start-err' }),
  });

  useEffect(() => {
    if (!directExerciseMode || attempt || start.isPending) return;
    if (autoStartedExerciseRef.current === exerciseIdFromUrl) return;
    autoStartedExerciseRef.current = exerciseIdFromUrl;
    start.mutate({ id: exerciseIdFromUrl, kind: 'lesson' });
  }, [directExerciseMode, exerciseIdFromUrl, attempt, start]);

  const hasAllRequiredAnswers = useMemo(() => {
    const qs = attempt?.questions || [];
    if (qs.length === 0) return false;
    return qs.every((q) => (q.options?.length > 0 ? Boolean(picks[q.id]) : Boolean(texts[q.id]?.trim())));
  }, [attempt, picks, texts]);

  function handleAutoFillMixedAnswers() {
    const qs = attempt?.questions || [];
    if (qs.length === 0) return;
    const nextPicks = {};
    const nextTexts = {};
    qs.forEach((question, index) => {
      const opts = question.options || [];
      if (opts.length > 0) {
        const randomIdx = Math.floor(Math.random() * opts.length);
        nextPicks[question.id] = opts[randomIdx].id;
      } else {
        nextTexts[question.id] = index % 2 === 0 ? 'テスト回答' : 'サンプル回答';
      }
    });
    setPicks(nextPicks);
    setTexts(nextTexts);
    notify.info(
      tr('Đã tự động điền đáp án (có cả đúng và sai)'),
      `${qs.length} ${tr('câu hỏi đã được chọn ngẫu nhiên. Bạn có thể bấm Nộp bài ngay.')}`,
      { key: 'lesson-ex-autofill' },
    );
  }

  const submit = useMutation({
    mutationFn: () => {
      const answers = (attempt.questions || []).map((question) => ({
        questionId: question.id,
        selectedOptionId: picks[question.id] ?? null,
        ...(texts[question.id]?.trim() ? { textAnswer: texts[question.id].trim() } : {}),
      }));
      notify.loading(tr('Đang nộp bài tập…'), '', { key: 'lesson-ex-submit', maxWaitMs: 30000 });
      return source === 'quiz'
        ? submitQuizExercise(attempt.attemptId, answers)
        : submitLessonExercise(attempt.attemptId, answers);
    },
    onSuccess: (value) => {
      notify.success(tr('Đã nộp bài tập!'), '', { key: 'lesson-ex-submit', replace: true });
      setResult(value);
      void queryClient.invalidateQueries({ queryKey: ['assessment-roadmap'] });
      void queryClient.invalidateQueries({ queryKey: ['self-study-catalog'] });
      void queryClient.invalidateQueries({ queryKey: ['learner', 'study-streak'] });
      void queryClient.invalidateQueries({ queryKey: ['learner', 'completion-stats'] });
      void queryClient.invalidateQueries({ queryKey: ['learner-self-practice-exercises'] });
      void queryClient.invalidateQueries({ queryKey: ['mock-test-history'] });
    },
    onError: (err) => notify.apiError(err, tr('Chưa nộp được bài tập'), { key: 'lesson-ex-submit', replace: true }),
  });

  const primary = Array.isArray(listQuery.data) ? listQuery.data : [];
  const quizzes = Array.isArray(quizQuery.data) ? quizQuery.data : [];
  const skillExercises = Array.isArray(skillQuery.data) ? skillQuery.data : [];
  const exercises = skillMode
    ? skillExercises.map((item) => ({ ...item, kind: 'lesson' }))
    : primary.length
      ? primary.map((item) => ({ ...item, kind: 'lesson' }))
      : quizzes.map((item) => ({ ...item, kind: 'quiz' }));
  const activeResult = result || (viewAttemptMode && !attempt ? historicalResultQuery.data || null : null);
  const loadError = viewAttemptMode && !attempt && !result
    ? (historicalResultQuery.isError ? historicalResultQuery.error : null)
    : skillMode
      ? skillQuery.isError ? skillQuery.error : null
      : listQuery.isError ? listQuery.error : quizQuery.isError ? quizQuery.error : null;
  const exerciseListReady = skillMode ? skillQuery.isSuccess : listQuery.isSuccess && !quizQuery.isLoading && !quizQuery.isError;
  const skillName = skillExercises[0]?.languageSkillName || skillNameFromUrl;
  const refetchExercises = () => {
    if (skillMode) return skillQuery.refetch();
    void listQuery.refetch();
    return quizQuery.refetch();
  };
  const actionError = start.error || submit.error;

  const questionLookup = useMemo(() => {
    const map = new Map();
    (attempt?.questions || []).forEach((q, idx) => map.set(q.id, { ...q, number: idx + 1 }));
    return map;
  }, [attempt]);

  return (
    <LearnerShell pathname="/lesson-practice" breadcrumb={tr('Bài tập')}>
      <PageContainer width="reading" density="comfortable" className="text-rp-text space-y-4">
        <div>
          <BackButton
            fallbackTo={fromExamResult ? '/exam-result/' : fromPracticeSets ? '/practice-sets/' : skillMode ? skillListHref : lessonId ? `/lesson-player/?lessonId=${lessonId}` : '/lessons/'}
            label={fromExamResult ? 'Quay lại lịch sử & kết quả' : fromPracticeSets ? 'Quay lại bộ đề luyện tập' : skillMode ? 'Về danh sách bài học' : 'Về bài học'}
            variant="ghost"
          />
          <header className="mt-3">
            <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-rp-brand-strong">
              {viewAttemptMode ? tr('Kết quả bài luyện tập') : skillMode ? tr('Bài tập theo kỹ năng') : tr('Bài tập của bài học')}
            </p>
            <h1 className="mt-1 rp-type-page-title text-rp-text">
              {activeResult?.exerciseTitle
                ? activeResult.exerciseTitle
                : skillMode
                  ? skillName ? `${tr('Luyện tập')} · ${skillName}` : tr('Luyện tập theo kỹ năng')
                  : tr('Làm bài rồi xem đáp án')}
            </h1>
          </header>
        </div>

        {actionError && <Banner tone="danger">{tr(describeApiError(actionError).message)}</Banner>}

        {loadError && (
          <ContextualErrorState
            variant="inline"
            error={loadError}
            title={skillMode ? tr('Chưa tải được bài tập theo kỹ năng') : tr('Chưa tải được bài tập của bài học')}
            onRetry={() => (skillMode ? skillQuery.refetch() : listQuery.isError ? listQuery.refetch() : quizQuery.refetch())}
            retrying={skillMode ? skillQuery.isFetching : listQuery.isFetching || quizQuery.isFetching}
          />
        )}

        {!lessonId && !skillMode && !directExerciseMode && !viewAttemptMode && (
          <Card>
            <ContextualEmptyState
              variant="compact"
              illustration="book"
              title="Chưa chọn bài học"
              description="Vui lòng mở bài tập từ một bài học cụ thể."
              action={<Button as={Link} to="/lessons/" variant="primary" size="sm">{tr('Mở danh sách bài học')}</Button>}
            />
          </Card>
        )}

        {(((skillMode ? skillQuery.isLoading : listQuery.isLoading || quizQuery.isLoading) && (lessonId > 0 || skillMode)) || (directExerciseMode && !attempt && start.isPending) || (viewAttemptMode && !activeResult && historicalResultQuery.isLoading)) && (
          <SakuraLoader variant="section" context="homework" label={tr('Đang tải bài tập…')} delay={160} />
        )}

        {!attempt && !activeResult && exercises.length === 0 && exerciseListReady && (
          <Card>
            <ContextualEmptyState
              variant="compact"
              illustration="homework"
              title={skillMode ? tr('Kỹ năng này chưa có bài luyện tập') : tr('Bài học này chưa có bài tập')}
              description={skillMode
                ? tr('Chưa có Practice Exercise nào được gắn với kỹ năng và cấp độ này.')
                : tr('Bạn có thể quay lại bài học để tiếp tục phần nội dung khác.')}
            />
          </Card>
        )}

        {!attempt && !activeResult && exercises.length > 0 && (
          <ul className="space-y-3">
            {exercises.map((exercise) => (
              <li key={exercise.id}>
                <Card density="compact" className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <Badge tone="brand" icon={false} size="sm">{exercise.languageSkillName || tr('Luyện tập')}</Badge>
                    <h2 className="mt-2 text-base font-semibold text-rp-text">{tr(exercise.title)}</h2>
                    {skillMode && exercise.lessonTitle && (
                      <p className="mt-1 text-xs font-medium text-rp-text-muted">{tr('Bài học')}: {tr(exercise.lessonTitle)}</p>
                    )}
                    {exercise.description && <p className="mt-1 text-[13px] leading-6 text-rp-text-muted">{tr(exercise.description)}</p>}
                    <p className="mt-2 text-xs text-rp-text-muted">
                      {exercise.questionCount} {tr('câu')}
                      {typeof exercise.bestScorePercent === 'number' ? ` · ${tr('Điểm cao nhất')} ${Math.round(exercise.bestScorePercent)}%` : ''}
                    </p>
                  </div>
                  {skillMode && exercise.scope !== 'SelfPractice' && !exercise.lessonStudied ? (
                    <Button
                      as={Link}
                      to={lessonPlayerPath(exercise.lessonId, { from: 'catalog', languageSkillId, level: skillLevel })}
                      variant="secondary"
                      size="sm"
                    >
                      {tr('Học bài trước')}
                    </Button>
                  ) : (
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={start.isPending}
                      onClick={() => start.mutate({ id: exercise.id, kind: exercise.kind })}
                    >
                      {exercise.latestAttempt && !exercise.latestAttempt.isCompleted ? tr('Làm tiếp') : tr('Bắt đầu')}
                    </Button>
                  )}
                </Card>
              </li>
            ))}
          </ul>
        )}

        {attempt && !activeResult && (
          <Card data-notebook-ignore="true" className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rp-line pb-3">
              <h2 className="text-lg font-semibold text-rp-text">{tr(attempt.title)}</h2>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  icon={Sparkles}
                  disabled={submit.isPending}
                  onClick={handleAutoFillMixedAnswers}
                >
                  {tr('Tự động điền đáp án')}
                </Button>
                {hasAllRequiredAnswers && (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    loading={submit.isPending}
                    disabled={submit.isPending}
                    onClick={() => submit.mutate()}
                  >
                    {tr('Nộp bài')}
                  </Button>
                )}
                <Button variant="ghost" size="sm" onClick={() => setAttempt(null)}>{tr('Danh sách')}</Button>
              </div>
            </div>
            <ol className="space-y-5">
              {(attempt.questions || []).map((question, index) => (
                <li key={question.id} className="space-y-2.5">
                  {question.passageCode && (attempt.questions || []).findIndex((item) => item.passageCode === question.passageCode) === index && (() => {
                    const passage = (attempt.passages || []).find((item) => item.passageCode === question.passageCode);
                    if (!passage) return null;
                    return <div className="space-y-3 rounded-xl border border-rp-line bg-rp-bg-2/50 p-4">
                      <h3 className="font-semibold text-rp-text">{passage.title}</h3>
                      {passage.instructions && <p className="text-sm text-rp-text-muted">{passage.instructions}</p>}
                      {passage.passageText && <p className="whitespace-pre-wrap text-sm leading-7 text-rp-text">{passage.passageText}</p>}
                      {passage.imageUrl && <img src={passage.imageUrl} alt={passage.title} className="max-h-72 max-w-full rounded-lg object-contain" />}
                      {passage.audioUrl && <audio controls src={passage.audioUrl} className="w-full" />}
                    </div>;
                  })()}
                  <p className="text-sm font-medium text-rp-text">{index + 1}. {question.questionText}</p>
                  {Number(question.points) > 0 && <p className="text-xs text-rp-text-muted">{tr('Điểm')}: {question.points}</p>}
                  {question.options?.length > 0 ? (
                    <div className="space-y-2">
                      {question.options.map((option) => (
                        <div
                          key={option.id}
                          className={`rounded-xl border px-3 py-2 transition-colors ${
                            picks[question.id] === option.id
                              ? 'border-rp-brand bg-rp-brand-tint/60'
                              : 'border-rp-line hover:bg-rp-brand-tint/30'
                          }`}
                        >
                          <Radio
                            name={`q-${question.id}`}
                            checked={picks[question.id] === option.id}
                            onChange={() => setPicks((prev) => ({ ...prev, [question.id]: option.id }))}
                            label={option.optionText}
                          />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <Textarea
                      value={texts[question.id] || ''}
                      onChange={(event) => setTexts((prev) => ({ ...prev, [question.id]: event.target.value }))}
                      rows={3}
                      placeholder={tr('Nhập câu trả lời của bạn…')}
                    />
                  )}
                </li>
              ))}
            </ol>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rp-line pt-4">
              {!hasAllRequiredAnswers && (
                <span className="text-xs text-rp-text-muted">{tr('Vui lòng hoàn thành tất cả câu hỏi trước khi nộp bài.')}</span>
              )}
              <Button
                variant="primary"
                loading={submit.isPending}
                disabled={submit.isPending || !hasAllRequiredAnswers}
                onClick={() => submit.mutate()}
              >
                {tr('Nộp bài')}
              </Button>
            </div>
          </Card>
        )}

        {activeResult && (
          <div className="space-y-4">
            {activeResult.passed === true && !viewAttemptMode && (
              <CelebrationScene
                variant="inline"
                tier="lesson"
                onceKey={attempt?.attemptId ? `practice-${attempt.attemptId}` : undefined}
                badge={tr('Hoàn thành bài luyện tập')}
                title={tr('Bạn làm tốt lắm! Thêm một bước tiến rồi!')}
                description={tr('Kết quả luyện tập đã được ghi nhận vào tiến độ học tập của bạn.')}
                actions={(
                  <>
                    <Button as={Link} to="/roadmap/" variant="primary" size="sm">
                      {tr('Về lộ trình học')}
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setAttempt(null);
                        setResult(null);
                        refetchExercises();
                      }}
                    >
                      {tr('Chọn bài khác')}
                    </Button>
                  </>
                )}
              />
            )}

            <Card className="space-y-5">
              {(() => {
                const scoreRounded = Math.round(Number(activeResult.scorePercent) || 0);
                const gradedTotal = activeResult.gradedQuestions || activeResult.totalQuestions || 0;
                const correctCount = activeResult.correctCount ?? 0;
                const wrongCount = activeResult.wrongCount ?? Math.max(0, gradedTotal - correctCount);
                const passingMin = Number(activeResult.minimumPassingScorePercent) || 70;
                const isPassed = activeResult.passed ?? (gradedTotal > 0 && scoreRounded >= passingMin);
                const bandTone = activeResult.performanceBand === 'EXCELLENT' || isPassed
                  ? 'success'
                  : activeResult.performanceBand === 'NEEDS_IMPROVEMENT'
                    ? 'warning'
                    : 'danger';
                const allResults = activeResult.results || [];
                const wrongKanjiLessons = activeResult.wrongKanjiLessons || [];
                const correctKanjiLessons = activeResult.correctKanjiLessons || [];
                const wrongUnlinkedKanjis = activeResult.wrongUnlinkedKanjis || [];
                const correctUnlinkedKanjis = activeResult.correctUnlinkedKanjis || [];
                const hasKanjiReviewData =
                  wrongKanjiLessons.length > 0
                  || correctKanjiLessons.length > 0
                  || wrongUnlinkedKanjis.length > 0
                  || correctUnlinkedKanjis.length > 0;
                const activeKanjiLessons = kanjiLessonTab === 'CORRECT' ? correctKanjiLessons : wrongKanjiLessons;
                const activeUnlinkedKanjis = kanjiLessonTab === 'CORRECT' ? correctUnlinkedKanjis : wrongUnlinkedKanjis;
                const retakeExerciseId = attempt?.practiceExerciseId || activeResult.practiceExerciseId || exerciseIdFromUrl;
                const filteredResults = allResults.filter((item) => {
                  if (resultFilter === 'WRONG') return item.isCorrect === false;
                  if (resultFilter === 'CORRECT') return item.isCorrect === true;
                  return true;
                });

                return (
                  <>
                    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-rp-line pb-4">
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-rp-brand">
                            {tr('Đánh giá kết quả bài luyện tập')}
                          </p>
                          <Badge tone={isPassed ? 'success' : 'danger'} size="sm" icon={false}>
                            {isPassed ? tr('Đạt yêu cầu') : tr('Chưa đạt')}
                          </Badge>
                          {activeResult.performanceLabel && (
                            <Badge tone={bandTone} size="sm" icon={false}>
                              {tr(activeResult.performanceLabel)}
                            </Badge>
                          )}
                        </div>
                        <div className="flex items-baseline gap-3">
                          <p className="text-[36px] font-bold leading-none tabular-nums text-rp-brand">
                            <AnimatedScoreReveal
                              key={activeResult.attemptId || attempt?.attemptId || 'practice-res'}
                              value={scoreRounded}
                              animate={
                                !viewAttemptMode && attempt?.attemptId
                                  ? shouldPlayCelebration(`practice-score-${attempt.attemptId}`)
                                  : false
                              }
                            />
                          </p>
                          <span className="text-xs font-medium text-rp-text-muted">
                            {tr('Ngưỡng đạt')}: {Math.round(passingMin)}%
                          </span>
                        </div>
                        <p className="text-xs text-rp-text-muted">
                          {correctCount}/{gradedTotal} {tr('câu đúng')} · {wrongCount} {tr('câu sai')}
                        </p>
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2">
                          <p className="text-[11px] font-medium text-emerald-700">{tr('Đúng')}</p>
                          <p className="mt-0.5 text-lg font-bold tabular-nums text-emerald-700">{correctCount}</p>
                        </div>
                        <div className="rounded-xl border border-rose-200 bg-rose-50/70 px-3 py-2">
                          <p className="text-[11px] font-medium text-rose-700">{tr('Sai')}</p>
                          <p className="mt-0.5 text-lg font-bold tabular-nums text-rose-700">{wrongCount}</p>
                        </div>
                        <div className="rounded-xl border border-rp-line bg-rp-bg-2 px-3 py-2">
                          <p className="text-[11px] font-medium text-rp-text-muted">{tr('Tổng câu')}</p>
                          <p className="mt-0.5 text-lg font-bold tabular-nums text-rp-text">{activeResult.totalQuestions ?? gradedTotal}</p>
                        </div>
                      </div>
                    </div>

                    <ProgressBar value={Number(activeResult.scorePercent) || 0} max={100} label={tr('Kết quả bài tập')} />

                    {(activeResult.evaluationSummary || (activeResult.studyRecommendations || []).length > 0) && (
                      <div className="rounded-xl border border-rp-brand-border/60 bg-rp-brand-tint/25 p-4 space-y-2.5">
                        <h3 className="text-sm font-semibold text-rp-text">{tr('Nhận xét & gợi ý ôn tập')}</h3>
                        {activeResult.evaluationSummary && (
                          <p className="text-[13.5px] leading-6 text-rp-text-2">{activeResult.evaluationSummary}</p>
                        )}
                        {(activeResult.studyRecommendations || []).length > 0 && (
                          <ul className="list-disc space-y-1 pl-5 text-[13px] leading-6 text-rp-text-2">
                            {activeResult.studyRecommendations.map((rec, idx) => (
                              <li key={idx}>{rec}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}

                    {hasKanjiReviewData && (
                      <div className="rounded-xl border border-rp-line bg-white p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <BookOpen className="h-4 w-4 text-rp-brand-strong" />
                            <h3 className="text-sm font-semibold text-rp-text">
                              {tr('Bài học chứa các chữ Kanji trong bài')}
                            </h3>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Button
                              type="button"
                              size="xs"
                              variant={kanjiLessonTab === 'WRONG' ? 'primary' : 'outline'}
                              onClick={() => setKanjiLessonTab('WRONG')}
                            >
                              {tr('Kanji làm sai')} ({wrongKanjiLessons.length} {tr('bài')})
                            </Button>
                            <Button
                              type="button"
                              size="xs"
                              variant={kanjiLessonTab === 'CORRECT' ? 'primary' : 'outline'}
                              onClick={() => setKanjiLessonTab('CORRECT')}
                            >
                              {tr('Kanji làm đúng — ôn thêm')} ({correctKanjiLessons.length} {tr('bài')})
                            </Button>
                          </div>
                        </div>

                        {activeKanjiLessons.length > 0 ? (
                          <ul className="grid gap-2.5 sm:grid-cols-2">
                            {activeKanjiLessons.map((lesson) => (
                              <li
                                key={`${kanjiLessonTab}-${lesson.lessonId}`}
                                className={`flex flex-col justify-between gap-2.5 rounded-xl border p-3 ${
                                  kanjiLessonTab === 'WRONG'
                                    ? 'border-rose-200/80 bg-rose-50/30'
                                    : 'border-emerald-200/80 bg-emerald-50/30'
                                }`}
                              >
                                <div className="space-y-1.5">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {lesson.levelCode && (
                                      <Badge tone="brand" size="sm" icon={false}>{lesson.levelCode}</Badge>
                                    )}
                                    <span className="text-[13px] font-semibold text-rp-text">
                                      {lesson.lessonTitle}
                                    </span>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {(lesson.matchedKanjis || []).map((ch) => (
                                      <Link
                                        key={ch}
                                        to={`/kanji-writing/?char=${encodeURIComponent(ch)}`}
                                        title={tr('Mở phòng luyện viết & tra cứu chữ Kanji này')}
                                        className="inline-flex items-center rounded-md border border-rp-line bg-white px-2 py-0.5 text-sm font-bold text-rp-text hover:border-rp-brand hover:text-rp-brand-strong"
                                      >
                                        {ch}
                                      </Link>
                                    ))}
                                  </div>
                                  {(lesson.questionNumbers || []).length > 0 && (
                                    <p className="text-[11.5px] text-rp-text-muted">
                                      {tr('Xuất hiện ở câu')}: {lesson.questionNumbers.slice(0, 8).join(', ')}
                                      {lesson.questionNumbers.length > 8 ? ` (+${lesson.questionNumbers.length - 8})` : ''}
                                    </p>
                                  )}
                                </div>
                                <div className="flex justify-end">
                                  <Button
                                    as={Link}
                                    to={lessonPlayerPath(lesson.lessonId, { from: 'practice' })}
                                    variant={kanjiLessonTab === 'WRONG' ? 'primary' : 'secondary'}
                                    size="xs"
                                    iconRight={ArrowRight}
                                  >
                                    {kanjiLessonTab === 'WRONG' ? tr('Ôn bài học này') : tr('Xem lại bài học')}
                                  </Button>
                                </div>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-xs text-rp-text-muted">
                            {kanjiLessonTab === 'WRONG'
                              ? tr('Các chữ Kanji làm sai chưa được gắn trực tiếp vào bài học nào — bạn có thể luyện từng chữ bên dưới.')
                              : tr('Chưa có bài học nào gắn trực tiếp với các chữ Kanji làm đúng ở lượt này.')}
                          </p>
                        )}

                        {activeUnlinkedKanjis.length > 0 && (
                          <div className="border-t border-rp-line/70 pt-2.5 space-y-1.5">
                            <p className="text-[11.5px] font-medium text-rp-text-muted">
                              {tr('Chữ Kanji chưa gắn bài học — bấm để tra & luyện viết ngay')}:
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {activeUnlinkedKanjis.map((ch) => (
                                <Link
                                  key={ch}
                                  to={`/kanji-writing/?char=${encodeURIComponent(ch)}`}
                                  className="inline-flex items-center rounded-md border border-rp-line bg-rp-bg-2 px-2 py-0.5 text-sm font-bold text-rp-text hover:border-rp-brand hover:bg-rp-brand-tint/40 hover:text-rp-brand-strong"
                                >
                                  {ch}
                                </Link>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {[
                          { key: 'ALL', label: `${tr('Tất cả')} (${allResults.length})` },
                          { key: 'WRONG', label: `${tr('Câu sai')} (${wrongCount})` },
                          { key: 'CORRECT', label: `${tr('Câu đúng')} (${correctCount})` },
                        ].map((tabItem) => (
                          <Button
                            key={tabItem.key}
                            type="button"
                            size="xs"
                            variant={resultFilter === tabItem.key ? 'primary' : 'outline'}
                            onClick={() => setResultFilter(tabItem.key)}
                          >
                            {tabItem.label}
                          </Button>
                        ))}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {retakeExerciseId > 0 && (
                          <Button
                            type="button"
                            size="sm"
                            variant="primary"
                            icon={RotateCcw}
                            loading={start.isPending}
                            onClick={() => {
                              setResult(null);
                              start.mutate({ id: retakeExerciseId, kind: source });
                            }}
                          >
                            {tr('Làm lại bài này')}
                          </Button>
                        )}
                        <Button
                          as={Link}
                          to="/exam-result/?kind=PRACTICE"
                          variant="outline"
                          size="sm"
                        >
                          {tr('Lịch sử các lần làm')}
                        </Button>
                        {!viewAttemptMode && (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              setAttempt(null);
                              setResult(null);
                              refetchExercises();
                            }}
                          >
                            {tr('Chọn bài khác')}
                          </Button>
                        )}
                      </div>
                    </div>

                    <ul className="space-y-3">
                      {filteredResults.map((item) => {
                        const q = questionLookup.get(item.questionId);
                        const selectedOptText = item.selectedOptionText
                          || q?.options?.find((o) => o.id === (item.selectedOptionId ?? picks[item.questionId]))?.optionText
                          || item.textAnswer
                          || texts[item.questionId];
                        const isCorrect = item.isCorrect === true;
                        const isWrong = item.isCorrect === false;
                        return (
                          <li
                            key={item.questionId}
                            className={`rounded-xl border px-4 py-3 text-[13px] space-y-1.5 ${
                              isCorrect
                                ? 'border-emerald-200/80 bg-emerald-50/35'
                                : isWrong
                                  ? 'border-rose-200/80 bg-rose-50/35'
                                  : 'border-rp-line bg-rp-bg-2'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              {(q?.questionText || item.questionText) && (
                                <p className="font-medium text-rp-text">
                                  {q?.number ?? item.questionNumber}. {q?.questionText || item.questionText}
                                </p>
                              )}
                              <Badge tone={item.isCorrect == null ? 'info' : isCorrect ? 'success' : 'danger'} size="sm">
                                {item.isCorrect == null ? tr('Câu tự luận đã lưu') : isCorrect ? tr('Đúng') : tr('Chưa đúng')}
                              </Badge>
                            </div>
                            {selectedOptText && (
                              <p className={`flex items-center gap-1.5 text-xs ${isCorrect ? 'text-emerald-700' : isWrong ? 'text-rose-700' : 'text-rp-text-2'}`}>
                                {isCorrect && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                                {isWrong && <XCircle className="h-3.5 w-3.5 shrink-0" />}
                                <span>
                                  <span className="font-medium">{tr('Câu trả lời của bạn:')}</span> {selectedOptText}
                                </span>
                              </p>
                            )}
                            {isWrong && item.correctOptionText && (
                              <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                                <span>{tr('Đáp án đúng:')} {item.correctOptionText}</span>
                              </p>
                            )}
                            {item.explanation && (
                              <p className="pt-0.5 leading-6 text-rp-text-2">
                                <span className="font-medium text-rp-text">{tr('Giải thích:')} </span>
                                <HighlightableText
                                  text={item.explanation}
                                  contentId={`practice-exp-${item.questionId}`}
                                  sourceTitle={tr('Giải thích bài tập')}
                                />
                              </p>
                            )}
                            {(item.relatedKanjis || []).length > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5 border-t border-rp-line/60 pt-2">
                                <span className="text-[11.5px] font-medium text-rp-text-muted">
                                  {tr('Ôn Kanji:')}
                                </span>
                                {item.relatedKanjis.map((kr) => (
                                  <span key={kr.character} className="inline-flex flex-wrap items-center gap-1">
                                    <Link
                                      to={`/kanji-writing/?char=${encodeURIComponent(kr.character)}`}
                                      className="inline-flex items-center gap-1 rounded-md border border-rp-line bg-white px-2 py-0.5 text-xs font-semibold text-rp-text hover:border-rp-brand hover:text-rp-brand-strong"
                                    >
                                      <span className="text-sm font-bold">{kr.character}</span>
                                      {(kr.sinoVietnamese || kr.meaning) && (
                                        <span className="font-normal text-rp-text-muted">
                                          · {kr.sinoVietnamese || kr.meaning}
                                        </span>
                                      )}
                                    </Link>
                                    {(kr.lessons || []).map((lsn) => (
                                      <Link
                                        key={`${kr.character}-${lsn.lessonId}`}
                                        to={lessonPlayerPath(lsn.lessonId, { from: 'practice' })}
                                        className="inline-flex items-center gap-1 rounded-md border border-rp-brand-border bg-rp-brand-tint/40 px-2 py-0.5 text-xs font-medium text-rp-brand-strong hover:bg-rp-brand-tint"
                                      >
                                        <BookOpen className="h-3 w-3 shrink-0" />
                                        <span>
                                          {lsn.levelCode ? `[${lsn.levelCode}] ` : ''}
                                          {lsn.lessonTitle}
                                        </span>
                                      </Link>
                                    ))}
                                  </span>
                                ))}
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </>
                );
              })()}
            </Card>
          </div>
        )}
      </PageContainer>
    </LearnerShell>
  );
}
