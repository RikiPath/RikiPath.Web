import { api } from '@/api/client.js';

const root = '/mentor/ai-class-content';

export async function generateMentorClassContent(request) {
  return (await api.post(`${root}/generate`, request, { timeout: 120000 })).result;
}

export async function getMentorLessonNotes(cohortId, sessionId) {
  return (await api.get(`${root}/cohorts/${cohortId}/sessions/${sessionId}/notes`)).result;
}

export async function saveMentorLessonNotes(cohortId, sessionId, content) {
  return (await api.put(`${root}/cohorts/${cohortId}/sessions/${sessionId}/notes`, { content })).result;
}
