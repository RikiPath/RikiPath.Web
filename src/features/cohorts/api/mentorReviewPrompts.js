import { api } from '@/api/client.js';

/** Completed classes where the Learner may still rate their Mentor (Backend rule; optional CTA, never a blocker). */
export const mentorReviewPromptKeys = {
  all: ['mentor-review-prompts'],
};

export const getMentorReviewPrompts = async () =>
  (await api.get('/study-courses/mentor-review-prompts')).result || [];
