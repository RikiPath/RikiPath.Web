/**
 * "Ôn lại câu sai" round state. The denominator is the number of UNIQUE first-attempt mistakes and never grows:
 * a question answered wrong again goes back to the end of `pending` instead of being appended as a new item.
 *
 * After `maxRetries` wrong answers in this round the question is "capped": the learner sees the answer and
 * explanation and resolves it with "Đã hiểu, tiếp tục" (it stays a suggestion in the end-of-lesson SRS picker).
 */
export const MISTAKE_REVIEW_MAX_RETRIES = 3;

export function createMistakeReview(questionIds = []) {
  const unique = [...new Set(questionIds.filter((id) => id != null))];
  return {
    totalUnique: unique.length,
    pending: unique,
    resolved: [],
    capped: [],
    retryCounts: {},
  };
}

export function currentMistakeId(state) {
  return state.pending[0] ?? null;
}

export function remainingMistakes(state) {
  return state.pending.length;
}

export function isMistakeReviewDone(state) {
  return state.pending.length === 0;
}

/** Wrong answers so far for one question in this round (the cap triggers at `maxRetries`). */
export function retryCountOf(state, questionId) {
  return state.retryCounts[questionId] ?? 0;
}

/** True once the current question reached the retry cap and must be acknowledged instead of retried. */
export function needsAcknowledgement(state, questionId, maxRetries = MISTAKE_REVIEW_MAX_RETRIES) {
  return retryCountOf(state, questionId) >= maxRetries;
}

/**
 * Records the outcome for the current (front) question and returns the next state.
 * - correct  → resolved, removed from `pending`.
 * - wrong    → retry count +1; moved to the end of `pending` unless the cap is now reached
 *              (then it stays in front until `acknowledgeMistake`).
 */
export function recordMistakeAnswer(state, questionId, isCorrect, maxRetries = MISTAKE_REVIEW_MAX_RETRIES) {
  if (!state.pending.includes(questionId)) return state;
  const rest = state.pending.filter((id) => id !== questionId);
  if (isCorrect) {
    return { ...state, pending: rest, resolved: [...state.resolved, questionId] };
  }
  const count = retryCountOf(state, questionId) + 1;
  const retryCounts = { ...state.retryCounts, [questionId]: count };
  if (count >= maxRetries) {
    return { ...state, retryCounts, pending: [questionId, ...rest] };
  }
  return { ...state, retryCounts, pending: [...rest, questionId] };
}

/** "Đã hiểu, tiếp tục" on a capped question: resolves it and remembers it as capped. */
export function acknowledgeMistake(state, questionId) {
  if (!state.pending.includes(questionId)) return state;
  return {
    ...state,
    pending: state.pending.filter((id) => id !== questionId),
    resolved: [...state.resolved, questionId],
    capped: state.capped.includes(questionId) ? state.capped : [...state.capped, questionId],
  };
}
