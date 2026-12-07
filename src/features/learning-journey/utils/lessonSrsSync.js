import { batchEnrollSrsCards } from '@/features/srs/api/reviewApi.js';

/**
 * Lesson → SRS (opt-in). Nothing is sent during the lesson: the player only collects candidates, and the learner
 * picks what to keep in the end-of-lesson picker (`LessonSrsSelectionModal`). Only ticked cards are sent.
 *
 * Priority candidates (pre-ticked):
 * - "Chưa nhớ" flashcards (vocabulary / kanji ids) → canonical entity cards.
 * - (optional `reviewWords`) vocabulary the server linked to wrong answers → entity cards.
 * - First-attempt wrong quiz questions, every skill (incl. Đọc hiểu & Nghe hiểu) → personal "Custom" cards:
 *   front = question, back = correct answer, note = explanation, context = passage excerpt.
 * They carry `prioritizeReview`: the Backend creates them due today or, when the card already exists, pulls its next
 * review back to tomorrow. Dedup is server-side (entity id / normalized front+back key): no duplicate cards, ever.
 *
 * Other lesson knowledge comes from `GET /LessonProgress/lessons/{id}/srs-suggestions` inside the picker (unticked).
 */

const LIMITS = Object.freeze({ front: 500, back: 1000, meaning: 500, note: 1000, context: 1000, label: 300 });
const MAX_CARDS_PER_BATCH = 100;

function clip(value, max) {
  const text = String(value ?? '').replace(/\s+\n/g, '\n').trim();
  if (!text) return '';
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/** Builds the enroll payload. Pure (no I/O) so it can be reasoned about in isolation. */
export function buildLessonSrsCards({
  lessonId,
  lessonTitle = '',
  mistakeQuestions = [],
  firstTryResults = {},
  struggledCards = [],
  passageTextFor = () => '',
} = {}) {
  const cards = [];
  const seen = new Set();
  const sourceLabel = clip(lessonTitle, LIMITS.label) || undefined;

  for (const card of struggledCards) {
    const entityId = Number(card?.entityId);
    if (!Number.isFinite(entityId) || entityId <= 0) continue;
    const isKanji = card.kind === 'kanji';
    const key = `${isKanji ? 'k' : 'v'}:${entityId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    cards.push({
      ...(isKanji ? { kanjiId: entityId } : { vocabularyId: entityId }),
      lessonId,
      sourceType: 'Lesson',
      sourceLabel,
      prioritizeReview: true,
    });
  }

  for (const question of mistakeQuestions) {
    const result = firstTryResults?.[question?.questionId];
    const front = clip(question?.questionText, LIMITS.front);
    const back = clip(result?.correctOptionText, LIMITS.back);
    if (!front || !back) continue;
    const key = `q:${question.questionId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    cards.push({
      cardType: 'Custom',
      sourceType: 'Lesson',
      sourceLabel,
      lessonId,
      frontText: front,
      backText: back,
      meaning: clip(result?.correctOptionText, LIMITS.meaning),
      personalNote: clip(result?.explanation, LIMITS.note) || undefined,
      contextSnippet: clip(passageTextFor(question) || result?.passageText, LIMITS.context) || undefined,
      prioritizeReview: true,
    });
  }

  return cards;
}

/** Sums batch outcomes; `added` = brand-new cards, `updated` = existing cards re-linked, reactivated or rescheduled. */
export function summarizeSrsOutcome(responses = []) {
  return responses.reduce(
    (acc, res) => ({
      added: acc.added + Number(res?.createdCount || 0),
      updated: acc.updated
        + Number(res?.rescheduledCount || 0)
        + Number(res?.reactivatedCount || 0)
        + Number(res?.linkedCount || 0),
      unchanged: acc.unchanged + Number(res?.skippedCount || 0),
    }),
    { added: 0, updated: 0, unchanged: 0 },
  );
}

/** Sends the cards (≤100 per request, as the Backend requires) and returns the combined counts. */
export async function syncLessonSrsCards(cards) {
  if (!cards.length) return { added: 0, updated: 0, unchanged: 0 };
  const responses = [];
  for (let i = 0; i < cards.length; i += MAX_CARDS_PER_BATCH) {
    responses.push(await batchEnrollSrsCards(cards.slice(i, i + MAX_CARDS_PER_BATCH)));
  }
  return summarizeSrsOutcome(responses);
}

/** Stable picker key for an entity-backed card, shared with the lesson srs-suggestions response. */
export function srsEntityKey({ vocabularyId, kanjiId, grammarPatternId, srsCardTemplateId } = {}) {
  if (vocabularyId) return `vocabulary:${vocabularyId}`;
  if (kanjiId) return `kanji:${kanjiId}`;
  if (grammarPatternId) return `grammar:${grammarPatternId}`;
  if (srsCardTemplateId) return `template:${srsCardTemplateId}`;
  return null;
}

/**
 * Pre-ticked picker rows from what the learner struggled with in this lesson session.
 * Row: { key, kind, reason, front, reading, meaning, card } — `card` is the enroll payload.
 */
export function buildLessonSrsCandidates({
  lessonId,
  lessonTitle = '',
  struggledCards = [],
  reviewWords = [],
  mistakeQuestions = [],
  firstTryResults = {},
  passageTextFor = () => '',
} = {}) {
  const rows = [];
  const seen = new Set();
  const push = (row) => {
    if (!row.key || seen.has(row.key)) return;
    seen.add(row.key);
    rows.push(row);
  };

  for (const card of struggledCards) {
    const [payload] = buildLessonSrsCards({ lessonId, lessonTitle, struggledCards: [card] });
    if (!payload) continue;
    push({
      key: srsEntityKey(payload),
      kind: card.kind === 'kanji' ? 'kanji' : 'vocab',
      reason: 'Chưa nhớ',
      front: card.frontPrimary,
      reading: card.backReading || '',
      meaning: card.backPrimary || '',
      card: payload,
    });
  }

  for (const word of reviewWords) {
    const vocabularyId = Number(word?.vocabularyId);
    if (!Number.isFinite(vocabularyId) || vocabularyId <= 0) continue;
    push({
      key: srsEntityKey({ vocabularyId }),
      kind: 'vocab',
      reason: 'Vừa nhầm',
      front: word.frontText,
      reading: word.reading || '',
      meaning: word.meaning || word.backText || '',
      card: {
        vocabularyId,
        cardType: 'Vocabulary',
        lessonId: word.lessonId || lessonId || undefined,
        sourceType: word.sourceType || 'Lesson',
        sourceId: word.sourceId || lessonId || undefined,
        sourceLabel: clip(word.sourceLabel || lessonTitle, LIMITS.label) || undefined,
        jlptLevel: word.jlptLevel || undefined,
        frontText: word.frontText,
        backText: word.backText,
        reading: word.reading || undefined,
        meaning: word.meaning || undefined,
        exampleSentence: word.exampleSentence || undefined,
        exampleMeaning: word.exampleMeaning || undefined,
        audioUrl: word.audioUrl || undefined,
        prioritizeReview: true,
      },
    });
  }

  for (const question of mistakeQuestions) {
    const [payload] = buildLessonSrsCards({
      lessonId,
      lessonTitle,
      mistakeQuestions: [question],
      firstTryResults,
      passageTextFor,
    });
    if (!payload) continue;
    push({
      key: `question:${question.questionId}`,
      kind: 'question',
      reason: 'Vừa nhầm',
      front: payload.frontText,
      reading: '',
      meaning: payload.backText,
      card: payload,
    });
  }

  return rows;
}

/** Picker rows for the rest of the lesson knowledge (from the srs-suggestions endpoint). */
export function suggestionToCandidate(suggestion) {
  const key = srsEntityKey(suggestion);
  if (!key) return null;
  const kind = suggestion.kanjiId ? 'kanji' : suggestion.grammarPatternId ? 'grammar' : 'vocab';
  return {
    key,
    kind,
    reason: null,
    front: suggestion.frontText,
    reading: suggestion.reading || '',
    meaning: suggestion.meaning || suggestion.backText || '',
    alreadyEnrolled: Boolean(suggestion.alreadyEnrolled),
    card: {
      vocabularyId: suggestion.vocabularyId || undefined,
      kanjiId: suggestion.kanjiId || undefined,
      grammarPatternId: suggestion.grammarPatternId || undefined,
      srsCardTemplateId: suggestion.srsCardTemplateId || undefined,
      cardType: suggestion.cardType || undefined,
      lessonId: suggestion.lessonId || undefined,
      sourceType: suggestion.sourceType || 'Lesson',
      sourceId: suggestion.sourceId || undefined,
      sourceLabel: clip(suggestion.sourceLabel, LIMITS.label) || undefined,
      jlptLevel: suggestion.jlptLevel || undefined,
      frontText: suggestion.frontText,
      backText: suggestion.backText,
      reading: suggestion.reading || undefined,
      meaning: suggestion.meaning || undefined,
      exampleSentence: suggestion.exampleSentence || undefined,
      exampleMeaning: suggestion.exampleMeaning || undefined,
      audioUrl: suggestion.audioUrl || undefined,
    },
  };
}
