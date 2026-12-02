// Shared model helpers for Content Author forms (statuses as returned by the API,
// PascalCase → camelCase normalisation with stable row ids for editable lists).
import { AUTHOR_STATUS_META } from './authorStatus.js';

export const ORDERING_TYPE = 'Ordering';

export const statuses = {
  Draft: AUTHOR_STATUS_META.Draft,
  PendingReview: AUTHOR_STATUS_META.PendingReview,
  Approved: AUTHOR_STATUS_META.Approved,
  Rejected: AUTHOR_STATUS_META.Rejected,
  ChangesRequested: AUTHOR_STATUS_META.ChangesRequested,
  Published: AUTHOR_STATUS_META.Published,
};

export function normalizeKeys(value) {
  if (Array.isArray(value)) return value.map(withRowId);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([key, child]) => {
    const name = key.charAt(0).toLowerCase() + key.slice(1);
    return [name, name === 'interactionData' || name === 'answerKey' ? child : normalizeKeys(child)];
  }));
}

export function withRowId(row) {
  const item = { ...normalizeKeys(row), uiId: crypto.randomUUID() };
  if (item.questionType?.toLowerCase() === 'ordering') {
    item.questionType = ORDERING_TYPE;
    if (Array.isArray(item.answerKey) && item.answerKey.every(token => typeof token === 'string')) {
      item.orderingParts = item.answerKey.map(text => ({ text, uiId: crypto.randomUUID() }));
    }
  }
  return item;
}

export function newQuestion() {
  return { questionType: 'SingleChoice', options: [{ isCorrect: true }, { isCorrect: false }] };
}

export function newMockSection() {
  return { questions: [newQuestion()] };
}
