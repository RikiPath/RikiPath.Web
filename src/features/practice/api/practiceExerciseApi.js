import { api } from '@/api/client.js';

const result = (data) => data?.result ?? data;

export function getLessonExercises(lessonId) {
  return api.get(`/PracticeExercise/lesson/${lessonId}`).then(result);
}

export function getSkillExercises(languageSkillId, certificateLevelId) {
  return api.get('/PracticeExercise/skill', { params: { languageSkillId, certificateLevelId } }).then(result);
}

export function getSelfPracticeCatalog(params = {}) {
  const query = {};
  if (params?.certificateLevelId) query.certificateLevelId = params.certificateLevelId;
  return api.get('/PracticeExercise/self-practice', Object.keys(query).length ? { params: query } : undefined).then(result);
}

export function startLessonExercise(practiceExerciseId) {
  return api.post(`/PracticeExercise/${practiceExerciseId}/start`).then(result);
}

export function submitLessonExercise(attemptId, answers) {
  return api.post(`/PracticeExercise/attempt/${attemptId}/submit`, { answers }).then(result);
}

export function getPracticeAttemptResult(attemptId) {
  return api.get(`/PracticeExercise/attempt/${attemptId}`).then(result);
}

export function getQuizExercises(lessonId) {
  return api.get(`/practice-exercises/lessons/${lessonId}`).then(result);
}

export function startQuizExercise(practiceExerciseId) {
  return api.post(`/practice-exercises/${practiceExerciseId}/attempts`).then(result);
}

export function submitQuizExercise(attemptId, answers) {
  return api.post(`/practice-exercises/attempts/${attemptId}/submit`, {
    answers: answers.map((item) => ({
      questionId: item.questionId,
      selectedOptionId: item.selectedOptionId ?? null,
    })),
  }).then(result);
}

export function getRoadmapCheckpoints(params = {}) {
  return api.get('/practice-exercises/checkpoints', { params }).then(result);
}

export function startCheckpointAttempt(practiceExerciseId) {
  return api.post(`/practice-exercises/checkpoints/${practiceExerciseId}/attempts`).then(result);
}

export function submitCheckpointAttempt(attemptId, answers) {
  return api.post(`/practice-exercises/checkpoints/attempts/${attemptId}/submit`, {
    answers: answers.map((item) => ({
      questionId: item.questionId,
      selectedOptionId: item.selectedOptionId ?? null,
    })),
  }).then(result);
}
