// Stage → Week → Day navigation for the AI personalised roadmap (progressive disclosure).
// Pure functions over the tree from `buildAiRoadmapTree`: nothing here invents days, reorders lessons
// or changes unlock rules. Weeks are calendar slices of the plan's own day numbers (Day 1–7 = week 1);
// a stage that starts mid-week simply shows the days it owns.

export const DAYS_PER_WEEK = 7;

/** Plan week (1-based) that a plan day number belongs to. */
export function planWeekOfDay(dayNumber) {
  const day = Number(dayNumber);
  if (!Number.isFinite(day) || day < 1) return 1;
  return Math.floor((day - 1) / DAYS_PER_WEEK) + 1;
}

function weekStatus(days) {
  if (days.length > 0 && days.every((d) => d.status === 'completed')) return 'completed';
  if (days.some((d) => d.status === 'active' || d.status === 'ready')) return 'active';
  if (days.some((d) => d.status === 'completed')) return 'active';
  return 'locked';
}

/**
 * Groups a stage's days (already sorted by day number) into plan weeks, at most 7 days each.
 * No padding days are added: a partial week only lists the days the stage really contains.
 */
export function groupDaysIntoWeeks(days) {
  const weeks = [];
  for (const day of Array.isArray(days) ? days : []) {
    const number = planWeekOfDay(day.day);
    let week = weeks[weeks.length - 1];
    if (!week || week.number !== number) {
      week = { number, days: [] };
      weeks.push(week);
    }
    week.days.push(day);
  }
  return weeks.map((week, index) => {
    const first = week.days[0];
    const last = week.days[week.days.length - 1];
    return {
      ...week,
      index,
      startDay: first?.day ?? null,
      endDay: last?.day ?? null,
      startDate: first?.date || null,
      endDate: last?.date || null,
      completedCount: week.days.filter((d) => d.status === 'completed').length,
      status: weekStatus(week.days),
    };
  });
}

/** The day a learner should act on inside a list: started, then startable, then first unfinished. */
export function currentDayIn(days) {
  if (!Array.isArray(days) || days.length === 0) return null;
  return days.find((d) => d.status === 'active')
    || days.find((d) => d.status === 'ready')
    || days.find((d) => d.status !== 'completed')
    || null;
}

/** Where the learner is in the whole plan: stage, week and day of their next action. */
export function resolveCurrentPosition(tree) {
  const branches = tree?.branches ?? [];
  for (const branch of branches) {
    const day = currentDayIn(branch.days);
    if (day) {
      return { stageId: branch.id, weekNumber: planWeekOfDay(day.day), dayNumber: Number(day.day) };
    }
  }
  const lastBranch = branches[branches.length - 1];
  const lastDay = lastBranch?.days?.[lastBranch.days.length - 1];
  if (lastBranch && lastDay) {
    return { stageId: lastBranch.id, weekNumber: planWeekOfDay(lastDay.day), dayNumber: Number(lastDay.day), finished: true };
  }
  return lastBranch ? { stageId: lastBranch.id, weekNumber: null, dayNumber: null } : null;
}

/**
 * Resolves what the stage view shows from the URL selection (`stage`, `day`), falling back to the
 * learner's current day inside the stage. "Selected" (what is on screen) is kept apart from
 * "current" (the day the plan says to study now).
 */
export function resolveStageSelection(tree, { stageId, dayNumber } = {}) {
  const branches = tree?.branches ?? [];
  const stage = branches.find((b) => b.id === stageId) || null;
  if (!stage) return null;

  const weeks = groupDaysIntoWeeks(stage.days);
  const currentDay = currentDayIn(stage.days);
  const requested = dayNumber != null ? stage.days.find((d) => Number(d.day) === Number(dayNumber)) : null;
  const selectedDay = requested || currentDay || stage.days[0] || null;
  const selectedWeek = selectedDay
    ? weeks.find((w) => w.number === planWeekOfDay(selectedDay.day)) || weeks[0] || null
    : weeks[0] || null;
  const currentWeek = currentDay ? weeks.find((w) => w.number === planWeekOfDay(currentDay.day)) || null : null;

  return {
    stage,
    stageIndex: branches.indexOf(stage),
    previousStage: branches[branches.indexOf(stage) - 1] || null,
    nextStage: branches[branches.indexOf(stage) + 1] || null,
    weeks,
    selectedWeek,
    selectedDay,
    currentWeek,
    currentDay,
  };
}

/** Day to select when the learner moves to another week: the current day if it is there, else its first day. */
export function dayForWeek(week, currentDay) {
  if (!week) return null;
  if (currentDay && week.days.some((d) => Number(d.day) === Number(currentDay.day))) return currentDay;
  return currentDayIn(week.days) || week.days[0] || null;
}

/** Why a locked day cannot start yet — always the earliest unfinished day before it (Backend rule). */
export function lockedDayBlocker(tree, dayNumber) {
  const all = (tree?.branches ?? []).flatMap((b) => b.days);
  return all.find((d) => Number(d.day) < Number(dayNumber) && d.status !== 'completed') || null;
}

/** Read the roadmap view state from the URL; invalid values are ignored. */
export function readRoadmapView(searchParams) {
  const stage = String(searchParams?.get?.('stage') ?? '').trim();
  const day = Number(searchParams?.get?.('day'));
  return {
    stageId: /^phase-\d{1,3}$/.test(stage) ? stage : null,
    dayNumber: Number.isInteger(day) && day > 0 ? day : null,
  };
}

/** Writes the view state into existing search params (other params, e.g. `generateAi`, are kept). */
export function writeRoadmapView(searchParams, { stageId, dayNumber } = {}) {
  const next = new URLSearchParams(searchParams);
  if (stageId) next.set('stage', stageId);
  else next.delete('stage');
  if (stageId && dayNumber) next.set('day', String(dayNumber));
  else next.delete('day');
  return next;
}
