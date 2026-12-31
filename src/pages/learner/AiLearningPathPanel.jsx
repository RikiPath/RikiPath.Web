import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, BarChart3, BookOpen, Info, Play, RotateCcw, Sparkles } from 'lucide-react';
import {
  cancelLearningPathPreview,
  completeLearningPathDay,
  confirmLearningPathPreview,
  startLearningPathDay,
} from '@/features/learning-path/api/learningPathApi.js';
import { invalidateLearnerSetupQueries } from '@/features/learning-path/useLearningPathAccess.js';
import {
  readRoadmapView,
  resolveCurrentPosition,
  resolveStageSelection,
  writeRoadmapView,
} from '@/features/learning-path/roadmapNavigationModel.js';
import RoadmapStageTree from '@/features/learning-path/components/RoadmapStageTree.jsx';
import AiStageWorkspace from '@/features/learning-path/components/AiStageWorkspace.jsx';
import AiAnalysisModal from '@/features/learning-path/components/AiAnalysisModal.jsx';
import NextLearningCard from '@/features/learning-journey/components/NextLearningCard.jsx';
import RoadmapProgressCard from '@/features/learning-journey/components/RoadmapProgressCard.jsx';
import { RoadmapOverviewLayout } from '@/features/learning-journey/components/StageDetailLayout.jsx';
import { toAiJourneyStageView } from '@/features/learning-journey/journeyModel.js';
import { lessonPlayerPath } from '@/features/learning-journey/lessonNavigation.js';
import { cleanAiDayTitle, sanitizeLearnerCopy } from '@/features/learning-journey/utils/lessonTextCleaners.js';
import { getStudyStreak } from '@/features/progress/api/analyticsApi.js';
import { formatJlptLevel } from '@/utils/jlptLevel.js';
import { diagnoseLearningRhythm } from '@/utils/diagnostics/roadmapInsightEngine.js';
import {
  Badge,
  Banner,
  Button,
  Card,
  CelebrationScene,
  CompletionSummary,
  confirmAction,
  formatDate,
  notify,
  resolveLessonCelebrationTier,
} from '@/components/ui';
import { useLocale } from '@/locales/locale.js';

function scrollPanelIntoView() {
  window.requestAnimationFrame(() => {
    const panel = document.getElementById('ai-roadmap-panel');
    if (!panel) return;
    if (panel.getBoundingClientRect().top < 0) {
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      panel.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
    }
  });
}

const COMPARISON_SKILL_LABELS = [
  { key: 'vocabulary', label: 'Từ vựng' },
  { key: 'kanji', label: 'Kanji' },
  { key: 'grammar', label: 'Ngữ pháp' },
  { key: 'reading', label: 'Đọc hiểu' },
  { key: 'listening', label: 'Nghe hiểu' },
  { key: 'writing', label: 'Luyện viết' },
  { key: 'speaking', label: 'Luyện nói' },
];

function AiVsSystemComparisonCard({ comparison }) {
  const { tr, trf } = useLocale();
  const [filterMode, setFilterMode] = useState('diff'); // 'diff' | 'all'
  const [expandedAll, setExpandedAll] = useState(false);

  if (!comparison || !Number(comparison.aiTotalLessons)) return null;

  const aiTotal = Number(comparison.aiTotalLessons) || 0;
  const sysTotal = Number(comparison.systemSuggestedLessons) || 0;
  const delta = Number(comparison.lessonDelta) || Math.max(0, aiTotal - sysTotal);
  const aiBySkill = comparison.aiLessonsBySkill || {};
  const sysBySkill = comparison.systemLessonsBySkill || {};
  const activeSkills = COMPARISON_SKILL_LABELS.filter(
    (s) => (Number(aiBySkill[s.key]) || 0) > 0 || (Number(sysBySkill[s.key]) || 0) > 0,
  );
  const allRows = Array.isArray(comparison.lessonComparisons) ? comparison.lessonComparisons : [];
  const diffRows = Array.isArray(comparison.aiExtraLessons) && comparison.aiExtraLessons.length > 0
    ? comparison.aiExtraLessons
    : allRows.filter((row) => !row.inSystemRoadmap);

  const visibleRows = filterMode === 'diff'
    ? diffRows
    : (expandedAll ? allRows : allRows.slice(0, 12));

  return (
    <Card className="space-y-3.5 border-rp-brand-border/60 bg-gradient-to-br from-white via-white to-rp-brand-tint/20 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles aria-hidden="true" className="h-4 w-4 text-rp-brand-strong" />
          <h3 className="text-sm font-bold text-rp-text">
            {tr('So sánh Lộ trình AI vs Lộ trình hệ thống đề xuất')}
          </h3>
        </div>
        {delta > 0 && (
          <Badge tone="brand" size="sm" icon={false}>
            {trf('AI tăng cường +{0} bài', { 0: delta })}
          </Badge>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-rp-input border border-rp-brand-border/70 bg-rp-brand-tint/30 px-3.5 py-2.5">
          <p className="text-xs font-medium text-rp-brand-strong">{tr('Lộ trình cá nhân hóa AI')}</p>
          <p className="mt-1 text-xl font-extrabold tabular-nums text-rp-text">
            {trf('{0} bài học', { 0: aiTotal })}
            {comparison.planDurationDays > 0 && (
              <span className="ml-2 text-xs font-normal text-rp-text-muted">
                · {trf('{0} ngày', { 0: comparison.planDurationDays })}
              </span>
            )}
          </p>
        </div>

        <div className="rounded-rp-input border border-rp-line bg-rp-surface-subtle px-3.5 py-2.5">
          <p className="text-xs font-medium text-rp-text-muted">{tr('Lộ trình hệ thống đề xuất')}</p>
          <p className="mt-1 text-xl font-extrabold tabular-nums text-rp-text">
            {trf('{0} bài học', { 0: sysTotal })}
            {delta > 0 && (
              <span className="ml-2 text-xs font-normal text-rp-text-muted">
                ({trf('ít hơn AI {0} bài', { 0: delta })})
              </span>
            )}
          </p>
        </div>
      </div>

      {activeSkills.length > 0 && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {activeSkills.map(({ key, label }) => {
            const aiVal = Number(aiBySkill[key]) || 0;
            const sysVal = Number(sysBySkill[key]) || 0;
            const diff = aiVal - sysVal;
            return (
              <div key={key} className="rounded-rp-input border border-rp-line/80 bg-white px-2.5 py-2 text-xs">
                <p className="font-semibold text-rp-text">{tr(label)}</p>
                <p className="mt-0.5 tabular-nums text-rp-text-muted">
                  AI <strong className="text-rp-brand-strong">{aiVal}</strong> · {tr('Hệ thống')} <strong className="text-rp-text">{sysVal}</strong>
                  {diff > 0 && <span className="ml-1 font-semibold text-rp-brand-strong">(+{diff})</span>}
                </p>
              </div>
            );
          })}
        </div>
      )}

      {allRows.length > 0 && (
        <div className="space-y-2.5 border-t border-rp-line/70 pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-rp-text">
              {tr('Đối chiếu nội dung bài học giữa Lộ trình AI và Hệ thống đề xuất')}
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant={filterMode === 'diff' ? 'primary' : 'outline'}
                onClick={() => setFilterMode('diff')}
              >
                {trf('Bài AI tăng cường (+{0})', { 0: diffRows.length })}
              </Button>
              <Button
                type="button"
                size="sm"
                variant={filterMode === 'all' ? 'primary' : 'outline'}
                onClick={() => setFilterMode('all')}
              >
                {trf('Tất cả bài học ({0})', { 0: allRows.length })}
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-rp-input border border-rp-line bg-white">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-rp-line bg-rp-surface-subtle text-[11px] font-semibold text-rp-text-muted">
                  <th className="px-3 py-2 whitespace-nowrap">{tr('Ngày')}</th>
                  <th className="px-3 py-2">{tr('Nội dung bài học')}</th>
                  <th className="px-3 py-2 whitespace-nowrap">{tr('Kỹ năng')}</th>
                  <th className="px-3 py-2 text-center whitespace-nowrap">{tr('Lộ trình AI')}</th>
                  <th className="px-3 py-2 text-center whitespace-nowrap">{tr('Hệ thống đề xuất')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rp-line/60">
                {visibleRows.map((row, idx) => {
                  const isExtra = !row.inSystemRoadmap;
                  return (
                    <tr
                      key={`${row.day}-${row.lessonId}-${idx}`}
                      className={isExtra ? 'bg-rp-brand-tint/20' : 'bg-white'}
                    >
                      <td className="px-3 py-2 font-semibold tabular-nums whitespace-nowrap text-rp-text-muted">
                        {trf('Ngày {0}', { 0: row.day })}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex flex-col gap-0.5">
                          {row.lessonId > 0 ? (
                            <Link
                              to={lessonPlayerPath(row.lessonId, { from: 'ai', day: row.day })}
                              className="font-semibold text-rp-text hover:text-rp-brand-strong hover:underline"
                            >
                              {row.title}
                            </Link>
                          ) : (
                            <span className="font-semibold text-rp-text">{row.title}</span>
                          )}
                          {row.differenceNote && (
                            <span className="text-[11px] text-rp-brand-strong">{tr(row.differenceNote)}</span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <Badge tone="neutral" size="sm" icon={false}>{tr(row.skillLabel || 'Từ vựng')}</Badge>
                      </td>
                      <td className="px-3 py-2 text-center whitespace-nowrap">
                        <Badge tone="brand" size="sm" icon={false}>{tr('Có')}</Badge>
                      </td>
                      <td className="px-3 py-2 text-center whitespace-nowrap">
                        {row.inSystemRoadmap ? (
                          <Badge tone="success" size="sm" icon={false}>{tr('Có')}</Badge>
                        ) : (
                          <Badge tone="warning" size="sm" icon={false}>{tr('Không (AI thêm)')}</Badge>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {filterMode === 'all' && allRows.length > 12 && (
            <div className="flex justify-center">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setExpandedAll((prev) => !prev)}
              >
                {expandedAll
                  ? tr('Thu gọn danh sách bài học')
                  : trf('Xem thêm {0} bài học còn lại', { 0: allRows.length - 12 })}
              </Button>
            </div>
          )}
        </div>
      )}

      {comparison.comparisonSummary && (
        <p className="text-xs leading-5 text-rp-text-muted">{tr(comparison.comparisonSummary)}</p>
      )}
    </Card>
  );
}

/** "Hôm nay nên học gì?" for the AI roadmap: the current plan day, its stage progress and start / continue. */
function AiTodayCard({
  tree,
  position,
  isDraftPreview,
  onOpenDay,
  onStartDay,
  startingDay,
  targetLevelLabel,
  streakData = null,
}) {
  const { tr, trf } = useLocale();
  const navigate = useNavigate();
  const [nowMs] = useState(() => Date.now());
  const stage = tree.branches.find((branch) => branch.id === position?.stageId) || null;
  const day = stage?.days.find((item) => Number(item.day) === Number(position?.dayNumber)) || null;

  if (tree.goal.isCompleted) {
    return (
      <NextLearningCard
        step={{ kind: 'checkpoint', title: tr('Bạn đã hoàn thành toàn bộ lộ trình học!'), meta: [tr('Đã về đích')] }}
        actions={(
          <Button as={Link} to="/mock-tests/" variant="primary" size="md" iconRight={ArrowRight}>
            {targetLevelLabel ? trf('Làm đề thi thử JLPT {0}', { 0: formatJlptLevel(targetLevelLabel) }) : tr('Làm đề thi thử JLPT')}
          </Button>
        )}
      />
    );
  }

  const firstLesson = day ? (day.normalizedLessons || []).find((lesson) => lesson.lessonId != null) || null : null;
  const lessonTo = firstLesson ? lessonPlayerPath(firstLesson.lessonId, { from: 'ai', stageId: stage.id, day: day.day }) : null;
  const minutes = Number(day?.coreStudyMinutes) || 0;
  const lessonCount = (day?.normalizedLessons || []).length;
  const stageTotal = stage?.days.length || 0;
  const stageDone = stage ? stage.days.filter((item) => item.status === 'completed').length : 0;

  const handleStart = async () => {
    try {
      await onStartDay(day.day);
    } catch {
      return;
    }
    if (lessonTo) navigate(lessonTo);
    else onOpenDay(stage.id, day.day);
  };

  const primaryAction = !day || isDraftPreview ? null
    : day.status === 'ready' ? (
      <Button variant="primary" size="md" icon={Play} loading={startingDay === day.day} onClick={handleStart}>
        {tr('Bắt đầu học')}
      </Button>
    ) : day.status === 'active' && lessonTo ? (
      <Button as={Link} to={lessonTo} variant="primary" size="md" icon={Play}>
        {tr('Tiếp tục học')}
      </Button>
    ) : null;

  const rawFocus = day?.focus && !/deterministic|test-only/i.test(String(day.focus)) ? sanitizeLearnerCopy(day.focus) : '';
  const recentSkillCodes = [];
  for (const b of tree.branches || []) {
    for (const d of b.days || []) {
      if (d.status === 'completed') {
        for (const l of d.normalizedLessons || []) {
          recentSkillCodes.push(l.skillName || l.title || '');
        }
      }
    }
  }
  const lastActMs = streakData?.lastActivityDate ? Date.parse(streakData.lastActivityDate) : NaN;
  const daysSinceLastActivity = Number.isFinite(lastActMs)
    ? Math.max(0, Math.floor((nowMs - lastActMs) / 86400000))
    : null;
  const rhythm = diagnoseLearningRhythm(
    {
      completedCount: tree.stats?.completedDays ?? 0,
      streakDays: streakData?.currentStreakDays ?? 0,
      daysSinceLastActivity,
      stageIndex: (stage?.index ?? 0) + 1,
      totalStages: tree.branches?.length || 3,
      stageCompletedCount: stageDone,
      stageTotalCount: stageTotal,
      remainingLessonsInStage: Math.max(1, stageTotal - stageDone),
      recentSkillCodes: recentSkillCodes.slice(-5),
      nextSkillCode: firstLesson?.skillName || firstLesson?.title,
    },
    { tr, trf },
  );
  const sanitizedReason = rawFocus || rhythm.message;
  const displayDayTitle = day
    ? cleanAiDayTitle(
      lessonCount === 1 ? firstLesson?.title : day.title,
      firstLesson?.title,
      trf('Ngày {0}', { 0: day.day }),
    )
    : null;

  return (
    <NextLearningCard
      step={day ? {
        kind: lessonCount > 1 ? 'day' : 'lesson',
        title: displayDayTitle,
        meta: [
          trf('Chặng {0} · Ngày {1}', { 0: stage.index + 1, 1: day.day }),
          lessonCount > 1 ? trf('{0} bài học', { 0: lessonCount }) : null,
          minutes > 0 ? trf('{0} phút', { 0: minutes }) : null,
        ],
        rhythmBadge: { label: rhythm.badgeLabel, tone: rhythm.tone },
        reason: sanitizedReason,
      } : null}
      emptyMessage={tr('Lộ trình này chưa có chặng học nào.')}
      progress={stageTotal > 0 ? {
        label: tr('Tiến độ chặng'),
        completed: stageDone,
        total: stageTotal,
        valueLabel: trf('{0}/{1} ngày', { 0: stageDone, 1: stageTotal }),
      } : null}
      actions={primaryAction}
    />
  );
}

/**
 * AI personalised roadmap: Overview (stage tree, then "Tiến độ của tôi" | "Hôm nay nên học gì?") ↔ Stage view
 * (week → day → lesson). The view lives in the URL (`?stage=phase-N&day=D`), so reload, browser back
 * and returning from the Lesson Player all land on the same stage and day; switching stage, week or day
 * never refetches — the whole plan is already in the query cache.
 */
export default function AiLearningPathPanel({
  path,
  tree,
  targetLevelLabel,
  setLatestPath,
  refetchPath,
  onUpdateAi,
  updatingAi = false,
  onShowUpdateProgress,
  aiCost = 1,
  aiUsesRemaining,
}) {
  const { tr, trf } = useLocale();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [analysisOpen, setAnalysisOpen] = useState(false);
  const [dayCelebration, setDayCelebration] = useState(null);

  const position = useMemo(() => resolveCurrentPosition(tree), [tree]);
  const view = readRoadmapView(searchParams);
  const selection = view.stageId ? resolveStageSelection(tree, view) : null;
  const isDraftPreview = String(path?.status ?? '').toUpperCase() === 'DRAFT';

  const streakQuery = useQuery({
    queryKey: ['learner', 'study-streak'],
    queryFn: getStudyStreak,
    enabled: Boolean(path?.pathId || dayCelebration),
    staleTime: 60_000,
    retry: false,
  });

  const applyUpdatedPath = (updated) => {
    if (updated?.pathId) setLatestPath?.(updated);
    else void refetchPath?.();
  };

  const confirmMutation = useMutation({
    mutationFn: (pathId) => confirmLearningPathPreview(pathId),
    onSuccess: (confirmed) => {
      setLatestPath?.(confirmed);
      void invalidateLearnerSetupQueries(queryClient);
      notify.success(tr('Đã áp dụng lộ trình học mới!'), '', { key: 'ai-path-confirm' });
    },
    onError: (err) => notify.apiError(err, tr('Chưa áp dụng được lộ trình mới'), { key: 'ai-path-confirm' }),
  });

  const cancelPreviewMutation = useMutation({
    mutationFn: (previewId) => cancelLearningPathPreview(previewId),
    onSuccess: () => {
      void refetchPath?.();
      notify.info(tr('Đã giữ nguyên lộ trình hiện tại.'), '', { key: 'ai-path-cancel' });
    },
    onError: (err) => notify.apiError(err, tr('Không hủy được bản xem trước'), { key: 'ai-path-cancel' }),
  });

  const startDayMutation = useMutation({
    mutationFn: (day) => startLearningPathDay(day),
    onSuccess: applyUpdatedPath,
    onError: (err) => notify.apiError(err, tr('Chưa bắt đầu được ngày học'), { key: 'ai-day-start' }),
  });

  const completeDayMutation = useMutation({
    mutationFn: (day) => completeLearningPathDay(day),
    onSuccess: (updated, day) => {
      const nextPath = updated?.pathId ? updated : path;
      applyUpdatedPath(updated);
      void queryClient.invalidateQueries({ queryKey: ['learner', 'study-streak'] });
      const schedules = nextPath?.dailySchedules || [];
      const phases = nextPath?.phases || [];
      const completedCount = schedules.filter((d) => d.isCompleted).length;
      const totalCount = schedules.length || nextPath?.totalStudyDays || 0;
      const finishedPhase = phases.find((p) => Number(p.endDay) === Number(day));
      setDayCelebration({
        tier: resolveLessonCelebrationTier({ completedLessons: completedCount, totalLessons: totalCount, stageCompleted: Boolean(finishedPhase) }),
        phaseTitle: finishedPhase?.title || null,
        completedCount,
        totalCount,
      });
    },
    // Silent: the day simply stays open until every lesson of it has passed its Quick Check.
    onError: () => {},
  });

  // A started day completes on its own once every lesson in it has passed its Quick Check (the Backend
  // verifies this) — there is no manual "complete day" confirmation. Tried once per day per visit.
  const autoCompleteTried = useRef(new Set());
  const { mutate: completeDay, isPending: completingAnyDay } = completeDayMutation;
  useEffect(() => {
    if (!path?.pathId || isDraftPreview || completingAnyDay) return;
    const due = (path.dailySchedules || []).find((d) => d.isStarted && !d.isCompleted && d.canStart);
    if (!due) return;
    const key = `${path.pathId}:${due.day}`;
    if (autoCompleteTried.current.has(key)) return;
    autoCompleteTried.current.add(key);
    completeDay(due.day);
  }, [path, isDraftPreview, completingAnyDay, completeDay]);

  const startDay = (day) => startDayMutation.mutateAsync(day);
  const startingDay = startDayMutation.isPending ? startDayMutation.variables : null;

  // Stage changes are history entries (browser back returns to the overview); day/week moves replace.
  const openStage = (stageId, dayNumber = null) => {
    setSearchParams(writeRoadmapView(searchParams, { stageId, dayNumber }));
    scrollPanelIntoView();
  };
  const selectDay = (dayNumber) => {
    setSearchParams(writeRoadmapView(searchParams, { stageId: selection?.stage.id, dayNumber }), { replace: true });
  };
  const backToOverview = () => {
    setSearchParams(writeRoadmapView(searchParams, {}));
    scrollPanelIntoView();
  };

  const handleUpdateAi = async () => {
    if (updatingAi) {
      onShowUpdateProgress?.();
      return;
    }
    const ok = await confirmAction({
      title: tr('Cập nhật lộ trình AI?'),
      description: trf(
        'Riki sẽ tạo một bản lộ trình mới từ kết quả đánh giá gần nhất và dùng {0} lượt AI. Lộ trình hiện tại vẫn được giữ cho đến khi bạn xác nhận áp dụng bản mới.',
        { 0: aiCost },
      ),
      confirmLabel: tr('Cập nhật lộ trình'),
      cancelLabel: tr('Để sau'),
    });
    if (ok) onUpdateAi?.();
  };

  if (!path) return null;

  const stageViews = tree.branches.map((branch) => ({
    ...toAiJourneyStageView(branch, { levelCode: targetLevelLabel }),
    rangeLabel: branch.startDay != null && branch.endDay != null
      ? trf('Ngày {0}–{1}', { 0: branch.startDay, 1: branch.endDay })
      : null,
    onSelect: () => openStage(branch.id),
  }));
  const currentStage = tree.branches.find((branch) => branch.id === position?.stageId) || null;
  const firstDate = tree.branches[0]?.days?.[0]?.date || null;
  const dailyMinutes = Number(path.dailyStudyMinutes) || 0;
  const examLine = path.isAlternativePlan && path.planningExamDate
    ? trf('Ngày thi đề xuất: {0}', { 0: formatDate(path.planningExamDate) })
    : path.targetExamDate
      ? trf('Ngày thi: {0}', { 0: formatDate(path.targetExamDate) })
      : null;
  const examRow = path.isAlternativePlan && path.planningExamDate
    ? { label: tr('Ngày thi đề xuất'), value: formatDate(path.planningExamDate) }
    : path.targetExamDate
      ? { label: tr('Ngày thi'), value: formatDate(path.targetExamDate) }
      : null;
  const remaining = Number(aiUsesRemaining);
  const canAfford = !Number.isFinite(remaining) || remaining >= aiCost;

  return (
    <div id="ai-roadmap-panel" className="mb-5 scroll-mt-4 space-y-4" data-roadmap-type="ai">
      {isDraftPreview && (
        <Banner
          tone="info"
          title={tr('Bản xem trước lộ trình AI mới')}
          actions={(
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" size="sm" loading={confirmMutation.isPending} onClick={() => confirmMutation.mutate(path.pathId)}>
                {tr('Áp dụng lộ trình này')}
              </Button>
              <Button variant="secondary" size="sm" loading={cancelPreviewMutation.isPending} onClick={() => cancelPreviewMutation.mutate(path.pathId)}>
                {tr('Giữ lộ trình hiện tại')}
              </Button>
            </div>
          )}
        >
          {tr('Xem các chặng và lịch học mới bên dưới. Lộ trình hiện tại chỉ thay đổi khi bạn chọn áp dụng.')}
        </Banner>
      )}

      {selection ? (
        <AiStageWorkspace
          tree={tree}
          selection={selection}
          targetLevelLabel={targetLevelLabel}
          isDraftPreview={isDraftPreview}
          onBack={backToOverview}
          onSelectStage={(stageId) => openStage(stageId)}
          onSelectDay={selectDay}
          onStartDay={startDay}
          startingDay={startingDay}
        />
      ) : (
        <div className="space-y-4" data-roadmap-view="overview">
          {stageViews.length > 0 && (
            <RoadmapStageTree
              variant="ai"
              title={tr('Các chặng của lộ trình AI')}
              description={tr('Chọn một chặng để xem lịch học theo tuần và từng ngày.')}
              stages={stageViews}
              currentKey={position?.finished ? null : position?.stageId}
              actions={isDraftPreview ? null : (
                <>
                  {!path.isTestFixture && (
                    <Button variant="secondary" size="sm" icon={BarChart3} onClick={() => setAnalysisOpen(true)}>
                      {tr('Xem phân tích AI')}
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={updatingAi ? RotateCcw : Sparkles}
                    disabled={!updatingAi && !canAfford}
                    onClick={handleUpdateAi}
                    title={Number.isFinite(remaining) ? trf('Còn {0} lượt AI', { 0: remaining }) : undefined}
                  >
                    {updatingAi
                      ? tr('Xem tiến trình cập nhật')
                      : trf('Cập nhật lộ trình AI · {0} lượt', { 0: aiCost })}
                  </Button>
                </>
              )}
              goal={{
                reached: tree.goal.isCompleted,
                title: targetLevelLabel ? trf('JLPT {0}', { 0: formatJlptLevel(targetLevelLabel) }) : tr('Mục tiêu JLPT'),
                lines: [
                  tree.stats.totalDays > 0 ? trf('{0} ngày học', { 0: tree.stats.totalDays }) : null,
                  examLine,
                ],
                action: { to: '/mock-tests/', label: 'Làm đề thi thử JLPT' },
              }}
            />
          )}

          {tree.branches.length > 0 && (
            <RoadmapOverviewLayout
              progress={(
                <RoadmapProgressCard
                  completed={tree.stats.completedDays}
                  total={tree.stats.totalDays}
                  countLabel={tree.stats.totalDays > 0 ? trf('{0}/{1} ngày học', { 0: tree.stats.completedDays, 1: tree.stats.totalDays }) : null}
                  positionLabel={tree.goal.isCompleted
                    ? tr('Đã hoàn thành lộ trình')
                    : currentStage ? trf('Đang ở chặng {0}', { 0: currentStage.index + 1 }) : null}
                  rows={[
                    { label: tr('Mục tiêu'), value: targetLevelLabel ? `JLPT ${formatJlptLevel(targetLevelLabel)}` : null },
                    { label: tr('Số chặng'), value: tree.branches.length || null },
                    { label: tr('Nhịp học'), value: dailyMinutes > 0 ? trf('{0} phút/ngày', { 0: dailyMinutes }) : null },
                    { label: tr('Bắt đầu'), value: firstDate ? formatDate(firstDate) : null },
                    examRow,
                  ]}
                  footnote={!isDraftPreview && !canAfford && !updatingAi ? (
                    <p className="flex flex-wrap items-center gap-1.5 text-rp-text-muted">
                      <Info aria-hidden="true" className="h-3.5 w-3.5" />
                      {tr('Bạn đã dùng hết lượt AI của gói hiện tại.')}
                      <Link to="/plans/" className="rp-link font-semibold">{tr('Xem gói học')}</Link>
                    </p>
                  ) : null}
                />
              )}
              today={(
                <AiTodayCard
                  tree={tree}
                  position={position}
                  isDraftPreview={isDraftPreview}
                  onOpenDay={(stageId, dayNumber) => openStage(stageId, dayNumber)}
                  onStartDay={startDay}
                  startingDay={startingDay}
                  targetLevelLabel={targetLevelLabel}
                  streakData={streakQuery.data ?? null}
                />
              )}
            />
          )}

          {path?.systemRoadmapComparison && (
            <AiVsSystemComparisonCard comparison={path.systemRoadmapComparison} />
          )}

          {tree.branches.length === 0 && (
            <p className="flex items-center gap-2 rounded-rp-card border border-rp-line bg-rp-surface p-4 text-[13px] text-rp-text-muted">
              <BookOpen aria-hidden="true" className="h-4 w-4" />
              {tr('Lộ trình này chưa có chặng học nào.')}
            </p>
          )}
        </div>
      )}

      <AiAnalysisModal open={analysisOpen} onClose={() => setAnalysisOpen(false)} path={path} targetLevelLabel={targetLevelLabel} />

      <CelebrationScene
        open={Boolean(dayCelebration)}
        variant={dayCelebration?.tier === 'milestone' ? 'fullscreen' : 'overlay'}
        tier={dayCelebration?.tier || 'lesson'}
        badge={
          dayCelebration?.tier === 'milestone'
            ? tr('Hoàn thành lộ trình')
            : dayCelebration?.tier === 'stage'
              ? tr('Hoàn thành chặng học')
              : tr('Hoàn thành ngày học')
        }
        title={
          dayCelebration?.tier === 'milestone'
            ? tr('Bạn đã hoàn thành toàn bộ lộ trình học!')
            : dayCelebration?.tier === 'stage'
              ? tr('Một chặng đường nữa đã hoàn thành!')
              : tr('Bạn làm tốt lắm! Thêm một bước tiến rồi!')
        }
        description={
          sanitizeLearnerCopy(dayCelebration?.phaseTitle)
            ? trf('Bạn đã khép lại chặng “{0}”. Sẵn sàng cho chặng tiếp theo!', { 0: sanitizeLearnerCopy(dayCelebration.phaseTitle) })
            : tr('Tiến độ của bạn đã được ghi nhận.')
        }
        onClose={() => setDayCelebration(null)}
        actions={(
          <Button variant="primary" size="md" onClick={() => setDayCelebration(null)}>
            {tr('Tiếp tục hành trình')}
          </Button>
        )}
      >
        {dayCelebration && (
          <CompletionSummary
            completedCount={dayCelebration.completedCount}
            totalCount={dayCelebration.totalCount}
            streakDays={Number(streakQuery.data?.currentStreakDays) || 0}
            levelLabel={targetLevelLabel ? formatJlptLevel(targetLevelLabel) : undefined}
          />
        )}
      </CelebrationScene>
    </div>
  );
}
