// Pure display-cleaning helpers for Learner UI titles, stage names, and AI roadmap copy.
// Keeps internal IDs, test selectors, and API contracts intact while hiding curriculum codes
// (e.g. "[N4-7] ... N4") and M4E2E English test-stub strings from learners.

const BRACKET_LESSON_CODE_RE = /^\s*[[(]\s*(?:JLPT\s*)?(N[1-5])\s*[-–—._:]\s*(\d+)\s*[\])]\s*[-–—:·]?\s*/iu;
const SIMPLE_LEVEL_BRACKET_RE = /^\s*[[(]\s*(?:JLPT\s*)?(N[1-5])\s*[\])]\s*[-–—:·]?\s*/iu;
const QUICK_CHECK_PREFIX_RE = /^\s*Kiểm\s+tra\s+nhanh\s*[:：\-–—]?\s*/iu;
const TRAILING_LEVEL_RE = /\s+(?:[-–—·]\s*)?(?:\(\s*)?(?:JLPT\s+)?(N[1-5])(?:\s*\))?\s*$/iu;
const STAGE_LEVEL_PREFIX_RE = /^\s*(?:JLPT\s*)?(N[1-5])\s+(?=Chặng\s*\d+)/iu;

const TECHNICAL_STUB_PATTERNS = [
  /deterministic\s+(?:test-only|integration-test)\s+response/i,
  /not\s+a\s+real\s+ai\s+recommendation/i,
  /test-only\s+deterministic\s+response/i,
  /not\s+assessed\s+by\s+an\s+ai\s+model/i,
  /no\s+model\s+was\s+called/i,
  /^m4e2e\b/i,
  /\bm4e2e\s+(?:test|deterministic|fixture)/i,
  /dữ\s+liệu\s+mô\s+phỏng,\s*không\s+phải\s+nhận\s+xét\s+ai\s+thật/i,
  /^chỉ\s+dùng\s+để\s+kiểm\s+thử\.?$/i,
];

/** Returns true when `text` is an automated E2E/test-stub English placeholder that must not appear in Learner UI. */
export function isTechnicalStubText(text) {
  const value = String(text ?? '').trim();
  if (!value) return false;
  return TECHNICAL_STUB_PATTERNS.some((pattern) => pattern.test(value));
}

/** Returns clean text or null if empty / internal test-stub copy. */
export function sanitizeLearnerCopy(text) {
  const value = String(text ?? '').trim();
  if (!value || isTechnicalStubText(value)) return null;
  return value;
}

/**
 * Extracts structured code & clean title from strings like "[N4-7] Thể bị động, sai khiến và kính ngữ N4".
 * @returns {{ cleanTitle: string, levelCode: string|null, lessonNumber: string|null }}
 */
export function parseLessonDisplayTitle(
  rawTitle,
  fallbackLevel = null,
  { stripQuickCheckPrefix = false } = {},
) {
  const original = String(rawTitle ?? '').trim();
  const normFallbackLevel = fallbackLevel ? String(fallbackLevel).trim().toUpperCase() : null;
  if (!original) {
    return { cleanTitle: '', levelCode: normFallbackLevel, lessonNumber: null };
  }

  let working = original;
  if (stripQuickCheckPrefix) {
    working = working.replace(QUICK_CHECK_PREFIX_RE, '').trim();
  }

  let extractedLevel = null;
  let lessonNumber = null;
  const codeMatch = working.match(BRACKET_LESSON_CODE_RE);
  if (codeMatch) {
    extractedLevel = codeMatch[1].toUpperCase();
    lessonNumber = codeMatch[2];
    working = working.slice(codeMatch[0].length).trim();
  } else {
    const simpleMatch = working.match(SIMPLE_LEVEL_BRACKET_RE);
    if (simpleMatch) {
      extractedLevel = simpleMatch[1].toUpperCase();
      working = working.slice(simpleMatch[0].length).trim();
    }
  }

  const trailingMatch = working.match(TRAILING_LEVEL_RE);
  if (trailingMatch) {
    const trailingLevel = trailingMatch[1].toUpperCase();
    const beforeTrailing = working.slice(0, trailingMatch.index).trim();
    const endsWithExplicitJlptPhrase = /(?:JLPT|trình\s+độ|cấp\s+độ|lộ\s+trình|mục\s+tiêu|thi\s+thử)$/iu.test(beforeTrailing);
    const shouldStripTrailing =
      beforeTrailing.length >= 6 &&
      !endsWithExplicitJlptPhrase &&
      (Boolean(codeMatch) || trailingLevel === extractedLevel || trailingLevel === normFallbackLevel || beforeTrailing.length >= 14);
    if (shouldStripTrailing) {
      if (!extractedLevel) extractedLevel = trailingLevel;
      working = beforeTrailing;
    }
  }

  return {
    cleanTitle: working || original,
    levelCode: extractedLevel || normFallbackLevel || null,
    lessonNumber,
  };
}

/** Convenience helper returning only the cleaned lesson title string. */
export function cleanLessonTitle(rawTitle, fallbackLevel = null, options = {}) {
  return parseLessonDisplayTitle(rawTitle, fallbackLevel, options).cleanTitle;
}

/** Removes duplicate leading "N4 " before "Chặng 2: ..." when the level is already displayed separately. */
export function cleanStageTitleLabel(rawStageTitle) {
  const original = String(rawStageTitle ?? '').trim();
  if (!original) return '';
  const cleaned = original.replace(STAGE_LEVEL_PREFIX_RE, '').trim();
  return cleaned || original;
}

/** Cleans an AI day card title, hiding English M4E2E fixture titles in favor of real lesson or day labels. */
export function cleanAiDayTitle(rawDayTitle, firstLessonTitle = null, fallbackLabel = '') {
  const cleanFirst = firstLessonTitle ? cleanLessonTitle(firstLessonTitle) : '';
  const safeDayTitle = sanitizeLearnerCopy(rawDayTitle);
  if (cleanFirst && !safeDayTitle) return cleanFirst;
  if (safeDayTitle) return cleanLessonTitle(safeDayTitle);
  return cleanFirst || fallbackLabel;
}
