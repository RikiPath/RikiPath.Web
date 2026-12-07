// Pure parsing, bilingual "— Dịch —" splitting, evidence highlighting, and font-size
// persistence helpers for the Split-Screen Lesson Player workspace.
// Kept JSX-free and @/-alias-free so both browser components and Node tests can import it.

import { sanitizeLearnerCopy } from './lessonTextCleaners.js';

export const READING_FONT_SIZE_KEY = 'rikipath:reading-font-size';
export const MIN_READING_FONT_SIZE = 15;
export const MAX_READING_FONT_SIZE = 24;
export const DEFAULT_READING_FONT_SIZE = 18;

const MONDAI_HEADER_RE = /^(?:Listening\s+)?Mondai\s+\d+(?:\s*\([^)]*\))?\s*\n+/iu;
const TRANSLATION_SPLIT_RE = /\n\s*(?:[—–-]{1,3}\s*(?:Bản\s+)?Dịch(?:\s+nghĩa)?\s*[—–-]{0,3}\s*(?:\n+|$)|(?:(?:Bản\s+)?Dịch(?:\s+nghĩa)?|Translation)\s*[:：]\s*)/iu;
const LEADING_TRANSLATION_ONLY_RE = /^\s*(?:[—–-]{1,3}\s*(?:Bản\s+)?Dịch(?:\s+nghĩa)?\s*[—–-]{0,3}\s*\n+|(?:(?:Bản\s+)?Dịch(?:\s+nghĩa)?|Translation)\s*[:：]\s*)/iu;
const SECTION_DIVIDER_RE = /\n\s*[─━—–\-_=]{3,}\s*\n/u;
const BRACKET_HEADING_RE = /^【([^】]+)】\s*\n+/u;
const SECTION_LABEL_HEADING_RE = /^Đoạn(?:\s+\S+)?\s*\d+\b/iu;
const JP_CHAR_RE = /[\u3040-\u30ff\u4e00-\u9faf]/u;

export function clampReadingFontSize(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return DEFAULT_READING_FONT_SIZE;
  return Math.max(MIN_READING_FONT_SIZE, Math.min(MAX_READING_FONT_SIZE, Math.round(num)));
}

export function readStoredReadingFontSize() {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(READING_FONT_SIZE_KEY) : null;
    if (raw == null) return DEFAULT_READING_FONT_SIZE;
    return clampReadingFontSize(raw);
  } catch {
    return DEFAULT_READING_FONT_SIZE;
  }
}

export function writeStoredReadingFontSize(value) {
  const clamped = clampReadingFontSize(value);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(READING_FONT_SIZE_KEY, String(clamped));
    }
  } catch {
    // Ignore storage write errors in restricted browsing modes.
  }
  return clamped;
}

function normalizeText(value) {
  return String(value ?? '').replace(/\s+/g, '').trim();
}

/**
 * Splits a single passage/transcript chunk into clean Japanese paragraphs and optional Vietnamese translation.
 */
export function splitBilingualPassage(rawText) {
  const normalized = String(rawText ?? '').replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    return { heading: null, japaneseText: '', paragraphs: [], translationText: null };
  }

  let working = normalized.replace(MONDAI_HEADER_RE, '').trim();
  let japanesePart = working;
  let translationPart = '';

  const markerMatch = TRANSLATION_SPLIT_RE.exec(working);
  if (markerMatch) {
    japanesePart = working.slice(0, markerMatch.index).trim();
    translationPart = working.slice(markerMatch.index + markerMatch[0].length).trim();
  } else if (LEADING_TRANSLATION_ONLY_RE.test(working)) {
    japanesePart = '';
    translationPart = working.replace(LEADING_TRANSLATION_ONLY_RE, '').trim();
  }

  let heading = null;
  if (japanesePart) {
    const headingMatch = japanesePart.match(BRACKET_HEADING_RE);
    if (headingMatch) {
      const rest = japanesePart.slice(headingMatch[0].length).trim();
      if (rest) {
        heading = headingMatch[1].trim() || null;
        japanesePart = rest;
      }
    }
  }

  const paragraphs = japanesePart
    ? japanesePart.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
    : [];

  return {
    heading,
    japaneseText: japanesePart,
    paragraphs,
    translationText: translationPart || null,
  };
}

/**
 * Splits multi-section passage text (separated by divider lines such as ────────) into structured blocks.
 */
export function parsePassageSections(rawText) {
  const normalized = String(rawText ?? '').replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  return normalized
    .split(SECTION_DIVIDER_RE)
    .map((chunk) => splitBilingualPassage(chunk.trim()))
    .filter((sec) => Boolean(sec.japaneseText || sec.translationText));
}

function findMatchingReference(sec, refSections) {
  const target = normalizeText(sec?.japaneseText);
  if (target.length < 8) return null;
  return refSections.find((ref) => {
    const refNorm = normalizeText(ref?.japaneseText);
    if (refNorm.length < 8) return false;
    return refNorm.includes(target) || target.includes(refNorm);
  }) ?? null;
}

/**
 * Resolves the active passage blocks for the Split-Screen Left Column and enriches missing translations/headings
 * by cross-matching against the lesson's full bilingual content.
 */
export function resolveSplitPassageBlocks({
  currentPassage = null,
  attemptPassages = [],
  readingPassages = [],
  lessonTranscript = '',
  skillKind = 'reading',
} = {}) {
  const refSections = [];
  for (const rp of readingPassages ?? []) {
    if (rp?.passageText) refSections.push(...parsePassageSections(rp.passageText));
  }
  if (lessonTranscript) {
    refSections.push(...parsePassageSections(lessonTranscript));
  }

  const enrichSection = (sec, fallbackHeading = null) => {
    const matched = (!sec.translationText || !sec.heading) ? findMatchingReference(sec, refSections) : null;
    return {
      ...sec,
      heading: sec.heading || matched?.heading || fallbackHeading || null,
      translationText: sec.translationText || matched?.translationText || null,
    };
  };

  let blocks = [];
  if (currentPassage?.passageText) {
    const safeTitle = sanitizeLearnerCopy(currentPassage.title);
    blocks = parsePassageSections(currentPassage.passageText).map((sec, idx) =>
      enrichSection(sec, idx === 0 ? safeTitle : null),
    );
  } else if (skillKind !== 'listening') {
    const activeAttemptPassages = (attemptPassages ?? []).filter((p) => Boolean(p?.passageText));
    if (activeAttemptPassages.length === 1) {
      const safeTitle = sanitizeLearnerCopy(activeAttemptPassages[0].title);
      blocks = parsePassageSections(activeAttemptPassages[0].passageText).map((sec, idx) =>
        enrichSection(sec, idx === 0 ? safeTitle : null),
      );
    } else {
      const preferredSources = (readingPassages ?? []).filter((p) => Boolean(p?.passageText));
      const lessonBody = preferredSources.find((p) => p.passageCode === 'LESSON_BODY');
      const sourceList = lessonBody ? [lessonBody] : preferredSources;
      const seen = new Set();
      for (const rp of sourceList) {
        const parsed = parsePassageSections(rp.passageText);
        for (let idx = 0; idx < parsed.length; idx += 1) {
          const enriched = enrichSection(parsed[idx], null);
          const normKey = normalizeText(enriched.japaneseText) || `tr:${normalizeText(enriched.translationText)}`;
          if (!normKey || seen.has(normKey)) continue;
          seen.add(normKey);
          blocks.push(enriched);
        }
      }
      if (blocks.length === 0 && lessonTranscript) {
        blocks = parsePassageSections(lessonTranscript).map((sec) => enrichSection(sec, null));
      }
    }
  } else {
    return {
      blocks: [],
      labelParagraphs: false,
      hasJapanesePassage: false,
      hasTranslation: false,
      fullJapaneseText: '',
    };
  }

  const labeledBlocks = blocks.map((block, index) => {
    const showIndexLabel = blocks.length > 1 && !(block.heading && SECTION_LABEL_HEADING_RE.test(block.heading));
    return {
      ...block,
      sectionIndex: showIndexLabel ? index + 1 : null,
    };
  });

  const labelParagraphs = labeledBlocks.length === 1 && labeledBlocks[0].paragraphs.length > 1;
  const fullJapaneseText = labeledBlocks.map((b) => b.japaneseText).filter(Boolean).join('\n\n');
  const hasJapanesePassage = labeledBlocks.some((b) => b.paragraphs.length > 0);
  const hasTranslation = labeledBlocks.some((b) => Boolean(b.translationText));

  return {
    blocks: labeledBlocks,
    labelParagraphs,
    hasJapanesePassage,
    hasTranslation,
    fullJapaneseText,
  };
}

/**
 * Resolves and splits Listening transcript into Japanese dialogue lines + Vietnamese translation
 * so pure Listening keeps the dialogue hidden until Check and reveals both cleanly afterward.
 */
export function resolveListeningTranscriptParsed({
  checkResult = null,
  currentPassage = null,
  attemptPassages = [],
  lessonTranscript = '',
} = {}) {
  const safeLessonFallback =
    (attemptPassages ?? []).length <= 1 && JP_CHAR_RE.test(String(lessonTranscript || ''))
      ? lessonTranscript
      : '';
  const raw = String(
    checkResult?.audioTranscript || currentPassage?.audioTranscript || safeLessonFallback || '',
  ).trim();
  if (!raw) return null;

  const parsed = splitBilingualPassage(raw);
  if (!parsed.japaneseText) return null;

  if (!parsed.translationText && lessonTranscript) {
    const refs = parsePassageSections(lessonTranscript);
    const match = findMatchingReference(parsed, refs);
    if (match?.translationText) {
      return { ...parsed, translationText: match.translationText };
    }
  }

  return parsed;
}

/**
 * Extracts quoted Japanese evidence snippets from feedback explanations that appear verbatim in the passage.
 */
export function extractEvidenceQuotes(explanationText, fullJapaneseText) {
  const exp = String(explanationText ?? '');
  const passage = String(fullJapaneseText ?? '');
  if (!exp || !passage) return [];

  const found = [];
  const quotePatterns = [
    /「([^」]{3,})」/gu,
    /『([^』]{3,})』/gu,
    /"([^"]{3,})"/gu,
    /“([^”]{3,})”/gu,
    /\(([^)]{3,})\)/gu,
  ];

  for (const pattern of quotePatterns) {
    for (const match of exp.matchAll(pattern)) {
      const candidate = String(match[1] ?? '').trim();
      if (candidate.length >= 3 && JP_CHAR_RE.test(candidate) && passage.includes(candidate)) {
        found.push(candidate);
      }
    }
  }

  if (found.length === 0) {
    const spanRe = /[\u3040-\u30ff\u4e00-\u9fafー、]{5,}/gu;
    for (const match of exp.matchAll(spanRe)) {
      const candidate = String(match[0] ?? '').trim();
      if (candidate.length >= 5 && passage.includes(candidate)) {
        found.push(candidate);
      }
    }
  }

  return [...new Set(found)].sort((a, b) => b.length - a.length).slice(0, 3);
}

/**
 * Splits a Japanese paragraph into plain and evidence-highlighted segments without dangerouslySetInnerHTML.
 */
export function splitTextByEvidence(paragraphText, quotes = []) {
  const text = String(paragraphText ?? '');
  if (!text) return [];
  const valid = (quotes ?? []).filter((q) => q && text.includes(q));
  if (valid.length === 0) return [{ text, highlight: false }];

  const matches = [];
  for (const quote of valid) {
    let idx = text.indexOf(quote);
    while (idx !== -1) {
      matches.push({ start: idx, end: idx + quote.length });
      idx = text.indexOf(quote, idx + quote.length);
    }
  }
  matches.sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start));

  const merged = [];
  for (const m of matches) {
    const last = merged[merged.length - 1];
    if (!last || m.start >= last.end) merged.push({ ...m });
    else if (m.end > last.end) last.end = m.end;
  }

  const parts = [];
  let cursor = 0;
  for (const m of merged) {
    if (m.start > cursor) parts.push({ text: text.slice(cursor, m.start), highlight: false });
    parts.push({ text: text.slice(m.start, m.end), highlight: true });
    cursor = m.end;
  }
  if (cursor < text.length) parts.push({ text: text.slice(cursor), highlight: false });
  return parts;
}
