import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, BookOpen, Check, ChevronDown, ChevronLeft, ChevronRight, Clock, Lock, LocateFixed, Play, RotateCcw } from 'lucide-react';
import { BackButton, Badge, Button, Collapsible, IconButton, Select, cx, formatDate } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import { lessonPlayerPath } from '@/features/learning-journey/lessonNavigation.js';
import { skillNameLabel, stageDisplayTitle } from '@/features/learning-journey/journeyModel.js';
import { TIMELINE_NODE_TONE } from '@/features/learning-journey/timelineNodeTone.js';
import { TimelineList, TimelineNode } from '@/features/learning-journey/components/LessonTimeline.jsx';
import {
  StageDetailLayout,
  StageHeaderCard,
  StageNavigation,
  StageNextStepCard,
  StagePositionCard,
  StageTimelineCard,
} from '@/features/learning-journey/components/StageDetailLayout.jsx';
import { dayForWeek, lockedDayBlocker } from '../roadmapNavigationModel.js';

const STAGE_STATUS_META = {
  completed: { label: 'Hoàn thành', tone: 'success' },
  active: { label: 'Đang học', tone: 'brand' },
  locked: { label: 'Chưa mở', tone: 'neutral' },
};

const DAY_STATUS_META = {
  completed: { label: 'Đã hoàn thành', tone: 'success' },
  active: { label: 'Đang học', tone: 'brand' },
  ready: { label: 'Sẵn sàng', tone: 'brand' },
  locked: { label: 'Chưa mở khóa', tone: 'neutral' },
};

function dayLessons(day) {
  return (day.normalizedLessons || []).filter((lesson) => lesson && (lesson.title || lesson.lessonId != null));
}

/** One AI study day on the shared vertical timeline (same node, rail and card as a standard lesson row). */
function DayRow({ tree, stage, day, current, isDraftPreview, onStartDay, onCompleteDay, startingDay, completingDay }) {
  const { tr, trf } = useLocale();
  const navigate = useNavigate();
  const lessons = dayLessons(day);
  const multi = lessons.length > 1;
  // Only the day to study now opens by default; every other day stays a one-line summary.
  const [expanded, setExpanded] = useState(current && multi);
  const firstLesson = lessons.find((lesson) => lesson.lessonId != null) || null;
  const lessonTo = (lesson) => lessonPlayerPath(lesson.lessonId, { from: 'ai', stageId: stage.id, day: day.day });
  const meta = DAY_STATUS_META[day.status] ?? DAY_STATUS_META.locked;
  const locked = day.status === 'locked';
  const completed = day.status === 'completed';
  const minutes = Number(day.coreStudyMinutes) || 0;
  const skills = (Array.isArray(day.skills) ? day.skills : []).filter(Boolean).map((skill) => tr(skillNameLabel(skill)));
  const blocker = locked ? lockedDayBlocker(tree, day.day) : null;
  const title = !multi && lessons[0]?.title ? lessons[0].title : day.title || trf('Ngày {0}', { 0: day.day });
  const nodeTone = completed
    ? TIMELINE_NODE_TONE.completed
    : locked
      ? TIMELINE_NODE_TONE.locked
      : current
        ? TIMELINE_NODE_TONE.current
        : TIMELINE_NODE_TONE.ready;

  const handleStart = async () => {
    try {
      await onStartDay(day.day);
    } catch {
      return; // the start mutation already reported the error
    }
    if (firstLesson) navigate(lessonTo(firstLesson));
  };

  let action = null;
  if (!isDraftPreview && !locked) {
    if (day.status === 'ready') {
      action = (
        <Button variant={current ? 'primary' : 'soft'} size="sm" icon={Play} loading={startingDay === day.day} onClick={handleStart}>
          {tr('Bắt đầu học')}
        </Button>
      );
    } else if (day.status === 'active' && firstLesson) {
      action = (
        <Button as={Link} to={lessonTo(firstLesson)} variant="primary" size="sm" iconRight={ArrowRight}>
          {tr('Tiếp tục học')}
        </Button>
      );
    } else if (completed && firstLesson) {
      action = (
        <Button as={Link} to={lessonTo(firstLesson)} variant="secondary" size="sm" icon={RotateCcw}>
          {tr('Xem lại')}
        </Button>
      );
    }
  }

  return (
    <li id={`ai-day-${day.day}`} aria-current={current ? 'step' : undefined} className="relative grid scroll-mt-6 grid-cols-[36px_minmax(0,1fr)] gap-x-3">
      <span className="pt-3">
        <TimelineNode tone={nodeTone}>
          {completed ? <Check className="h-4 w-4" strokeWidth={2.6} />
            : locked ? <Lock className="h-3.5 w-3.5" />
              : <span className="rp-num-center text-[11px] leading-none">{day.day}</span>}
        </TimelineNode>
      </span>
      <div
        className={cx(
          'rounded-rp-card border bg-rp-surface px-4 py-3',
          current ? 'border-rp-brand-border shadow-rp-xs' : completed ? 'border-rp-success-line/80' : 'border-rp-line',
          locked && 'bg-rp-bg-2',
        )}
      >
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[11.5px] font-semibold text-rp-text-muted">
              {trf('Ngày {0}', { 0: day.day })}
              {day.date ? <span className="font-normal tabular-nums"> · {formatDate(day.date)}</span> : null}
            </p>
            <h3 className="mt-0.5 text-[14.5px] font-bold leading-snug text-rp-text">{title}</h3>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-rp-text-muted">
              {minutes > 0 && (
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  {trf('{0} phút', { 0: minutes })}
                </span>
              )}
              {skills.length > 0 && <span>{skills.join(' · ')}</span>}
              {multi && <span>{trf('{0} bài học', { 0: lessons.length })}</span>}
            </p>
            {multi && day.focus && <p className="mt-1 text-[12px] text-rp-text-2">{day.focus}</p>}
            {locked && (
              <p className="mt-1.5 text-[12px] text-rp-text-2">
                {blocker ? trf('Hoàn thành Ngày {0} để mở ngày này.', { 0: blocker.day }) : tr('Hoàn thành ngày học trước để mở ngày này.')}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {current && !completed && !locked && <span className="sr-only">{tr('Ngày học hiện tại')}</span>}
            <Badge tone={meta.tone} size="sm" icon={locked ? Lock : completed ? Check : false}>{tr(meta.label)}</Badge>
            {action}
          </div>
        </div>

        {multi && (
          <>
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls={`ai-day-${day.day}-lessons`}
              onClick={() => setExpanded((value) => !value)}
              className="rp-focus mt-2 inline-flex items-center gap-1 rounded-md text-[12.5px] font-semibold text-rp-brand-strong hover:underline dark:text-rp-brand"
            >
              {expanded ? tr('Thu gọn') : trf('Xem {0} bài học', { 0: lessons.length })}
              <ChevronDown aria-hidden="true" className={cx('h-3.5 w-3.5 transition-transform duration-[var(--rp-dur-standard)] motion-reduce:transition-none', expanded && 'rotate-180')} />
            </button>
            <Collapsible open={expanded} id={`ai-day-${day.day}-lessons`}>
              <ol className="mt-2 divide-y divide-rp-line border-t border-rp-line">
                {lessons.map((lesson, index) => {
                  const linkable = lesson.lessonId != null && !isDraftPreview && !locked;
                  const content = (
                    <>
                      <span className="w-5 shrink-0 text-[12px] font-semibold tabular-nums text-rp-text-muted">{index + 1}</span>
                      <BookOpen aria-hidden="true" className="h-4 w-4 shrink-0 text-rp-brand-strong dark:text-rp-brand" />
                      <span className="min-w-0 flex-1 truncate">{lesson.title}</span>
                    </>
                  );
                  return (
                    <li key={`${day.day}-${lesson.lessonId ?? index}`}>
                      {linkable ? (
                        <Link to={lessonTo(lesson)} className="rp-focus flex items-center gap-2 py-2 text-[13px] font-medium text-rp-text hover:text-rp-brand-strong">
                          {content}
                          <ArrowRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-rp-text-muted" />
                        </Link>
                      ) : (
                        <span className="flex items-center gap-2 py-2 text-[13px] text-rp-text-2">{content}</span>
                      )}
                    </li>
                  );
                })}
              </ol>
            </Collapsible>
          </>
        )}

        {!isDraftPreview && day.status === 'active' && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-rp-line pt-2.5">
            <p className="text-[12px] text-rp-text-muted">{tr('Học xong và nộp bài kiểm tra nhanh của từng bài trong ngày, rồi xác nhận để mở ngày tiếp theo.')}</p>
            <Button variant="secondary" size="sm" icon={Check} loading={completingDay === day.day} onClick={() => onCompleteDay(day.day)}>
              {tr('Hoàn thành ngày học')}
            </Button>
          </div>
        )}
      </div>
    </li>
  );
}

/**
 * Stage Detail of the AI roadmap, on the same layout as the Standard roadmap's Stage Detail:
 * header card + one timeline card (week navigator in its header, at most 7 day nodes) and a side
 * column with the next step, previous/next stage and the position in the plan.
 */
export default function AiStageWorkspace({
  tree,
  selection,
  targetLevelLabel,
  isDraftPreview = false,
  onBack,
  onSelectStage,
  onSelectDay,
  onStartDay,
  onCompleteDay,
  startingDay,
  completingDay,
}) {
  const { tr, trf } = useLocale();
  const navigate = useNavigate();
  const { stage, stageIndex, previousStage, nextStage, weeks, selectedWeek, currentWeek, currentDay } = selection;
  const statusMeta = STAGE_STATUS_META[stage.status] ?? STAGE_STATUS_META.locked;
  const weekPosition = selectedWeek ? weeks.indexOf(selectedWeek) : -1;
  const plannedMinutes = stage.days.reduce((sum, day) => sum + (Number(day.coreStudyMinutes) || 0), 0);
  const goToWeek = (week) => {
    const day = dayForWeek(week, currentDay);
    if (day) onSelectDay(day.day);
  };

  // Next step of this stage: its current day; a finished stage points to the next one.
  const nextLessons = currentDay ? dayLessons(currentDay) : [];
  const nextLesson = nextLessons.find((lesson) => lesson.lessonId != null) || null;
  const nextLessonTo = nextLesson ? lessonPlayerPath(nextLesson.lessonId, { from: 'ai', stageId: stage.id, day: currentDay.day }) : null;
  let nextStep;
  if (stage.status === 'completed') {
    nextStep = {
      message: tr('Bạn đã hoàn thành chặng này.'),
      action: nextStage ? (
        <Button variant="primary" size="md" className="w-full" iconRight={ArrowRight} onClick={() => onSelectStage(nextStage.id)}>
          {tr('Sang chặng tiếp theo')}
        </Button>
      ) : null,
    };
  } else if (currentDay && currentDay.status !== 'locked') {
    const startNext = async () => {
      try {
        await onStartDay(currentDay.day);
      } catch {
        return;
      }
      if (nextLessonTo) navigate(nextLessonTo);
    };
    nextStep = {
      title: nextLesson?.title || currentDay.title || trf('Ngày {0}', { 0: currentDay.day }),
      detail: trf('Ngày {0}', { 0: currentDay.day }),
      action: isDraftPreview ? null : currentDay.status === 'ready' ? (
        <Button variant="primary" size="md" className="w-full" iconRight={ArrowRight} loading={startingDay === currentDay.day} onClick={startNext}>
          {tr('Bắt đầu học')}
        </Button>
      ) : nextLessonTo ? (
        <Button as={Link} to={nextLessonTo} variant="primary" size="md" className="w-full" iconRight={ArrowRight}>
          {tr('Tiếp tục học')}
        </Button>
      ) : null,
    };
  } else {
    nextStep = { message: tr('Hoàn thành chặng trước để mở chặng này.') };
  }

  const backLink = (
    <BackButton
      fallbackTo="/roadmap/"
      label="Về lộ trình của tôi"
      variant="ghost"
      onClick={(event) => {
        event.preventDefault();
        onBack();
      }}
    />
  );

  const weekControls = selectedWeek && weeks.length > 0 ? (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <div className="flex items-center gap-1.5">
        <IconButton
          icon={ChevronLeft}
          label={tr('Tuần trước')}
          variant="outline"
          size="sm"
          disabled={weekPosition <= 0}
          onClick={() => goToWeek(weeks[weekPosition - 1])}
        />
        <Select
          size="sm"
          aria-label={tr('Chọn tuần')}
          value={String(selectedWeek.number)}
          onChange={(value) => goToWeek(weeks.find((week) => String(week.number) === String(value)))}
          options={weeks.map((week) => ({
            value: String(week.number),
            label: trf('Tuần {0} · Ngày {1}–{2}', { 0: week.number, 1: week.startDay, 2: week.endDay }),
          }))}
          className="w-52"
        />
        <IconButton
          icon={ChevronRight}
          label={tr('Tuần sau')}
          variant="outline"
          size="sm"
          disabled={weekPosition < 0 || weekPosition >= weeks.length - 1}
          onClick={() => goToWeek(weeks[weekPosition + 1])}
        />
      </div>
      <span className="text-[12.5px] tabular-nums text-rp-text-muted">
        {trf('{0}/{1} ngày hoàn thành', { 0: selectedWeek.completedCount, 1: selectedWeek.days.length })}
      </span>
      {currentWeek && currentWeek.number !== selectedWeek.number && (
        <Button variant="ghost" size="sm" icon={LocateFixed} onClick={() => goToWeek(currentWeek)}>
          {tr('Về tuần hiện tại')}
        </Button>
      )}
    </div>
  ) : null;

  return (
    <div className="space-y-3" data-roadmap-view="stage">
      {backLink}
      <StageDetailLayout
        main={(
          <>
            <StageHeaderCard
              eyebrow={trf('Chặng {0}', { 0: stageIndex + 1 })}
              badges={[{ tone: statusMeta.tone, label: tr(statusMeta.label) }]}
              title={stageDisplayTitle(stage.title)}
              description={stage.focus || null}
              progress={{
                value: stage.completedCount,
                max: stage.totalCount,
                tone: stage.status === 'completed' ? 'success' : 'brand',
                label: trf('{0}/{1} ngày hoàn thành', { 0: stage.completedCount, 1: stage.totalCount }),
              }}
              minutes={plannedMinutes}
              meta={[
                stage.startDay != null && stage.endDay != null ? trf('Ngày {0}–{1}', { 0: stage.startDay, 1: stage.endDay }) : null,
                stage.startDate && stage.endDate ? `${formatDate(stage.startDate)} – ${formatDate(stage.endDate)}` : null,
              ]}
              footnote={isDraftPreview ? tr('Áp dụng lộ trình này để bắt đầu học theo từng ngày.') : null}
            />

            <StageTimelineCard title={tr('Lịch học của chặng')} titleId="ai-stage-days-title" controls={weekControls}>
              {selectedWeek ? (
                <TimelineList key={selectedWeek.number}>
                  {selectedWeek.days.map((day) => (
                    <DayRow
                      key={day.day}
                      tree={tree}
                      stage={stage}
                      day={day}
                      current={Number(day.day) === Number(currentDay?.day)}
                      isDraftPreview={isDraftPreview}
                      onStartDay={onStartDay}
                      onCompleteDay={onCompleteDay}
                      startingDay={startingDay}
                      completingDay={completingDay}
                    />
                  ))}
                </TimelineList>
              ) : (
                <p className="text-[13px] text-rp-text-muted">{tr('Chặng này chưa có lịch học theo ngày.')}</p>
              )}
            </StageTimelineCard>
          </>
        )}
        aside={(
          <>
            <StageNextStepCard {...nextStep} />
            <StageNavigation
              onPrevious={previousStage ? () => onSelectStage(previousStage.id) : null}
              onNext={nextStage ? () => onSelectStage(nextStage.id) : null}
            />
            <StagePositionCard index={stageIndex} total={tree.branches.length} targetLevel={targetLevelLabel} />
          </>
        )}
      />
    </div>
  );
}
