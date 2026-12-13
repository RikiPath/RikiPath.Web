// Splits Published lesson content (LessonDetailResponse) into short study pages for the Lesson Player.
// Only real data is used — no generated meanings, readings, audio or examples.

export const LEARN_PARTS = Object.freeze({
  content: { label: 'Nội dung bài', key: null, size: 1 },
  vocab: { label: 'Từ vựng', key: 'vocabularies', size: 5 },
  kanji: { label: 'Hán tự', key: 'kanjis', size: 5 },
  grammar: { label: 'Ngữ pháp', key: 'grammars', size: 3 },
});

export function itemKey(part, item) {
  const id = item?.vocabularyId ?? item?.kanjiId ?? item?.grammarPatternId ?? item?.word ?? item?.character ?? item?.title;
  return `${part}:${id}`;
}

export function hasLessonBody(detail) {
  return Boolean(detail?.content?.trim() || detail?.audioUrl || detail?.imageUrl || detail?.videoUrl || detail?.attachmentUrl);
}

/** Balanced chunks: 20 items → 4 × 5, 7 items → 4 + 3 (never one item per page). */
export function chunkItems(items, size) {
  const list = Array.isArray(items) ? items : [];
  if (list.length === 0) return [];
  const count = Math.ceil(list.length / size);
  const per = Math.ceil(list.length / count);
  return Array.from({ length: count }, (_, i) => list.slice(i * per, (i + 1) * per)).filter((chunk) => chunk.length > 0);
}

const SUMMARY_MAX_CHARS = 320;

/**
 * True when the lesson body is only a short text blurb ("20 từ vựng N4 diễn tả…") that merely summarises the
 * vocabulary / Kanji / grammar items. Such a lesson starts straight on its first knowledge page instead.
 */
export function isSummaryOnlyBody(detail) {
  if (!detail || detail.audioUrl || detail.imageUrl || detail.videoUrl || detail.attachmentUrl) return false;
  const hasKnowledge = ['vocab', 'kanji', 'grammar'].some((part) => (detail[LEARN_PARTS[part].key] ?? []).length > 0);
  if (!hasKnowledge) return false;
  const text = String(detail.content ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  return text.length <= SUMMARY_MAX_CHARS;
}

// Listening, Reading, Writing and Speaking lessons are practice lessons: the Quick Check carries
// the exercise, so the player opens them straight on the questions instead of showing material first.
export function isPracticeFirstSkill(skillName) {
  return skillName === 'Listening' || skillName === 'Reading' || skillName === 'Writing' || skillName === 'Speaking';
}

export function buildLearnPages(detail) {
  if (!detail) return [];
  const pages = [];
  if (hasLessonBody(detail) && !isSummaryOnlyBody(detail)) pages.push({ id: 'content', part: 'content', chunk: 0, chunkCount: 1, items: [] });
  for (const part of ['vocab', 'kanji', 'grammar']) {
    const meta = LEARN_PARTS[part];
    const chunks = chunkItems(detail[meta.key], meta.size);
    chunks.forEach((items, chunk) => {
      pages.push({ id: `${part}-${chunk}`, part, chunk, chunkCount: chunks.length, items });
    });
  }
  return pages;
}

export function knowledgeSummary(detail) {
  if (!detail) return [];
  return ['vocab', 'kanji', 'grammar']
    .map((part) => ({ part, label: LEARN_PARTS[part].label, count: (detail[LEARN_PARTS[part].key] ?? []).length }))
    .filter((entry) => entry.count > 0);
}

const TRANSCRIPT_MARKER = /bản chép lời\s*:/iu;

/**
 * Separate a short goal from the passage learners actually study.
 * Some lessons store both in one description: "…ngữ cảnh. Bản chép lời: …".
 * A short Vietnamese line stays the goal. Japanese or a long body is the passage.
 */
export function splitLessonCopy(text) {
  const raw = String(text ?? '').trim();
  if (!raw) return { goal: '', passage: '' };
  const match = TRANSCRIPT_MARKER.exec(raw);
  if (match?.index != null) {
    return {
      goal: raw.slice(0, match.index).trim(),
      passage: raw.slice(match.index + match[0].length).trim(),
    };
  }
  if (/[\u3040-\u30ff]/.test(raw) || raw.length > 280) return { goal: '', passage: raw };
  return { goal: raw, passage: '' };
}

/** Authored objective wins; the lesson body supplies the passage and a fallback goal. */
export function resolveLessonCopy(detail, authoredObjective) {
  const body = splitLessonCopy(detail?.content);
  const authored = splitLessonCopy(authoredObjective);
  const goal = authored.goal || body.goal || '';
  let passage = body.passage || '';
  if (!passage && authored.passage && authored.passage !== goal) passage = authored.passage;
  if (passage && passage === goal) passage = '';
  return { goal, passage };
}

// ── Per-learner "where was I" bookmark (browser only; progress itself is saved by the Backend) ────

function positionKey(userId, lessonId) {
  return `rikipath:lesson-position:${userId ?? 'guest'}:${lessonId}`;
}

export function readLearnPosition(userId, lessonId) {
  try {
    const value = Number(localStorage.getItem(positionKey(userId, lessonId)));
    return Number.isInteger(value) && value >= 0 ? value : 0;
  } catch {
    return 0;
  }
}

export function writeLearnPosition(userId, lessonId, index) {
  try {
    localStorage.setItem(positionKey(userId, lessonId), String(index));
  } catch {
    // Position memory is a convenience; storage may be unavailable.
  }
}
