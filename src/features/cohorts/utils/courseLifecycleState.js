/**
 * Learner-side course lifecycle used by the class workspace and "Lớp của tôi" cards.
 *
 * - `active`: the class is upcoming or still running (full operational workspace).
 * - `completed_pending_final`: the class is completed and the learner can still take (or resume / submit)
 *   the end-of-course competency assessment.
 * - `completed_finalized`: the class is completed and there is nothing left to take: the assessment is
 *   done (`Completed`) or the enrollment is no longer eligible (`NotEligible`).
 *
 * "Completed" comes from the class lifecycle (`resolveCourseLifecycle(...).id === 'Completed'`) or from the
 * Backend final-assessment status (`isClassCompleted`). Session progress alone never completes a class:
 * the Backend only opens the final assessment once the class itself is completed.
 */
export const COURSE_LIFECYCLE_STATES = Object.freeze({
  ACTIVE: 'active',
  COMPLETED_PENDING_FINAL: 'completed_pending_final',
  COMPLETED_FINALIZED: 'completed_finalized',
});

/** Final-assessment availabilities the learner can still act on. */
export const ACTIONABLE_FINAL_AVAILABILITIES = Object.freeze(['Available', 'InProgress', 'PendingSubmission']);

export function isActionableFinalAvailability(availability) {
  return ACTIONABLE_FINAL_AVAILABILITIES.includes(availability);
}

/**
 * @param {{ lifecycleId?: string, finalStatus?: { availability?: string, isClassCompleted?: boolean } | null }} input
 * @returns {'active' | 'completed_pending_final' | 'completed_finalized'}
 */
export function getCourseLifecycleState({ lifecycleId, finalStatus = null } = {}) {
  const completed = lifecycleId === 'Completed' || finalStatus?.isClassCompleted === true;
  if (!completed) return COURSE_LIFECYCLE_STATES.ACTIVE;
  const availability = finalStatus?.availability;
  if (availability === 'Completed' || availability === 'NotEligible') return COURSE_LIFECYCLE_STATES.COMPLETED_FINALIZED;
  // The Backend is the source of truth for the assessment: while it still reports NotOpen the class is not
  // closed on its side yet, so keep the operational workspace instead of inviting to a test that cannot start.
  if (availability === 'NotOpen' && finalStatus?.isClassCompleted !== true) return COURSE_LIFECYCLE_STATES.ACTIVE;
  // Actionable, or status not loaded yet: invite the learner (the assessment page re-checks before starting).
  return COURSE_LIFECYCLE_STATES.COMPLETED_PENDING_FINAL;
}

export function isCompletedLifecycleState(state) {
  return state === COURSE_LIFECYCLE_STATES.COMPLETED_PENDING_FINAL || state === COURSE_LIFECYCLE_STATES.COMPLETED_FINALIZED;
}

export function finalAssessmentPath(enrollmentId) {
  return `/my-courses/${enrollmentId}/final-assessment`;
}
