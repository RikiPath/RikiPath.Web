import { api } from '@/api/client.js';

const result = (response) => response?.result ?? null;

/**
 * Query keys shared by the Mentor and Learner competency views so one invalidation refreshes both.
 * The Mentor key is per (cohort, learner); the Learner key is per own enrollment.
 */
export const competencyKeys = Object.freeze({
  all: ['course-competency'],
  mentor: (cohortId, learnerId) => ['course-competency', 'mentor', Number(cohortId), Number(learnerId)],
  learner: (enrollmentId) => ['course-competency', 'learner', Number(enrollmentId)],
  final: (enrollmentId) => ['course-competency', 'final', Number(enrollmentId)],
});

export const getMentorLearnerCompetency = async (learnerId, cohortId) =>
  result(await api.get(`/mentor/learners/${learnerId}/skill-profile`, { params: { cohortId } }));

export const getLearnerCourseCompetency = async (enrollmentId) =>
  result(await api.get(`/my-courses/${enrollmentId}/competency`));

export const getCourseFinalAssessment = async (enrollmentId) =>
  result(await api.get(`/my-courses/${enrollmentId}/final-assessment`));

function withLocalDeadline(attempt) {
  if (!attempt) return attempt;
  const remaining = Date.parse(attempt.expiresAt) - Date.parse(attempt.serverNow);
  const duration = Math.max(0, Number.isFinite(remaining) ? remaining : 0);
  return { ...attempt, localDeadline: Date.now() + duration, monotonicDeadline: performance.now() + duration };
}

/** Starts or resumes the end-of-course attempt. Answers, submit and result reuse the Placement attempt endpoints. */
export const startCourseFinalAssessment = async (enrollmentId) =>
  withLocalDeadline(result(await api.post(`/my-courses/${enrollmentId}/final-assessment/start`)));
