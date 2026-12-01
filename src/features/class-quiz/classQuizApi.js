import { api } from '@/api/client.js';

const result = (response) => response?.result ?? null;

/** Query keys; invalidating `classQuizKeys.all` refreshes lists, drawer and competency profiles. */
export const classQuizKeys = Object.freeze({
  all: ['class-quiz'],
  mentorList: (cohortId) => ['class-quiz', 'mentor', cohortId ?? 'all'],
  mentorDetail: (quizId) => ['class-quiz', 'mentor-detail', Number(quizId)],
  bank: (cohortId) => ['class-quiz', 'bank', Number(cohortId)],
  learnerList: (cohortId) => ['class-quiz', 'learner', cohortId ?? 'all'],
  learnerResult: (assignmentId) => ['class-quiz', 'learner-result', Number(assignmentId)],
  mentorResult: (assignmentId) => ['class-quiz', 'mentor-result', Number(assignmentId)],
});

export const getMentorQuizzes = async (cohortId) =>
  result(await api.get('/mentor/class-quizzes', { params: cohortId ? { cohortId } : undefined })) || [];

export const getMentorQuizDetail = async (quizId) => result(await api.get(`/mentor/class-quizzes/${quizId}`));

export const getQuizBank = async (cohortId) => result(await api.get('/mentor/class-quizzes/bank', { params: { cohortId } }));

export const createClassQuiz = async (cohortId, body) =>
  result(await api.post('/mentor/class-quizzes', body, { params: { cohortId } }));

export const getMentorQuizLearnerResult = async (assignmentId) =>
  result(await api.get(`/mentor/class-quizzes/assignments/${assignmentId}/result`));

export const getLearnerQuizzes = async (cohortId) =>
  result(await api.get('/class-quizzes', { params: cohortId ? { cohortId } : undefined })) || [];

export const getLearnerQuizResult = async (assignmentId) =>
  result(await api.get(`/class-quizzes/assignments/${assignmentId}/result`));

function withLocalDeadline(attempt) {
  if (!attempt) return attempt;
  const remaining = Date.parse(attempt.expiresAt) - Date.parse(attempt.serverNow);
  const duration = Math.max(0, Number.isFinite(remaining) ? remaining : 0);
  return { ...attempt, localDeadline: Date.now() + duration, monotonicDeadline: performance.now() + duration };
}

/** Starts or resumes the attempt; autosave/submit reuse the assessment engine attempt endpoints. */
export const startClassQuiz = async (assignmentId) =>
  withLocalDeadline(result(await api.post(`/class-quizzes/assignments/${assignmentId}/start`)));
