// Parses dense inline grammar conjugation formulas (e.g. "Nhóm 1: ... Nhóm 2: ... Nhóm 3: ... Câu: ...")
// into structured group rows and sentence structure blocks, plus extracts tokens for example highlighting.

const SECTION_MARKER_RE = /(Nhóm\s*[123IⅠⅡⅢ]+|Bất quy tắc|Động từ(?:\s*nhóm\s*\d+)?|Tính từ(?:\s*đuôi)?\s*[いな]?|Danh từ|Cấu trúc(?:\s*câu)?|Mẫu câu|Câu)\s*[:：]/giu;
const SENTENCE_LABEL_RE = /^(?:câu|mẫu câu|cấu trúc(?:\s*câu)?)$/iu;

function resolveGroupTone(label) {
  const lower = String(label || '').toLowerCase();
  if (/nhóm\s*1|nhóm\s*i(?![iⅠ])/.test(lower)) return 'brand';
  if (/nhóm\s*2|nhóm\s*ii/.test(lower)) return 'info';
  if (/nhóm\s*3|bất quy tắc|nhóm\s*iii/.test(lower)) return 'warning';
  return 'neutral';
}

function splitRuleAndExamples(rawBody) {
  const text = String(rawBody ?? '').trim().replace(/[;,\s]+$/, '');
  if (!text) return { ruleText: '', examplesText: '' };

  // Match trailing parenthetical examples like "V-う → V-あれる (書く → 書かれる, 言う → 言われる)"
  const parenMatch = text.match(/^(.*?)\s*\(([^()]{3,})\)\s*$/u);
  if (parenMatch) {
    const prefix = parenMatch[1].trim();
    const inside = parenMatch[2].trim();
    if (prefix && (inside.includes('→') || inside.includes('、') || inside.includes(',') || /[\u3040-\u30ff\u4e00-\u9faf]/.test(inside))) {
      return { ruleText: prefix, examplesText: inside };
    }
  }

  return { ruleText: text, examplesText: '' };
}

/**
 * Splits dense grammar formula/title strings into visual conjugation rows & sentence structures.
 * @returns {{ hasStructuredGroups: boolean, leadText: string, groups: Array, sentencePatterns: Array<string> }}
 */
export function parseGrammarFormula(rawStructure, rawTitle = '') {
  const source = String(rawStructure || rawTitle || '').trim();
  if (!source) {
    return { hasStructuredGroups: false, leadText: '', groups: [], sentencePatterns: [] };
  }

  const matches = [...source.matchAll(SECTION_MARKER_RE)];
  if (matches.length === 0) {
    return { hasStructuredGroups: false, leadText: source, groups: [], sentencePatterns: [] };
  }

  const leadText = source.slice(0, matches[0].index).trim().replace(/[·\-–—:\s]+$/, '');
  const groups = [];
  const sentencePatterns = [];

  for (let i = 0; i < matches.length; i += 1) {
    const current = matches[i];
    const next = matches[i + 1];
    const start = current.index + current[0].length;
    const end = next ? next.index : source.length;
    const label = current[1].replace(/\s+/g, ' ').trim();
    const body = source.slice(start, end).trim();
    if (!body) continue;

    if (SENTENCE_LABEL_RE.test(label)) {
      sentencePatterns.push(body);
    } else {
      const { ruleText, examplesText } = splitRuleAndExamples(body);
      groups.push({
        key: `${i}-${label}`,
        label,
        tone: resolveGroupTone(label),
        ruleText,
        examplesText,
      });
    }
  }

  const hasStructuredGroups = groups.length >= 2 || (groups.length >= 1 && sentencePatterns.length >= 1);
  return {
    hasStructuredGroups,
    leadText,
    groups,
    sentencePatterns,
  };
}

/** Extracts concrete Japanese conjugation/pattern fragments from a grammar item to bold inside examples. */
export function extractGrammarHighlightTokens(item) {
  if (!item) return [];
  const candidates = new Set();
  const sources = [item.title, item.structure].filter(Boolean).join(' ');

  // Conjugated examples right of an arrow: "書く → 書かれる" -> "書かれる"
  for (const m of sources.matchAll(/→\s*([\u3040-\u30ff\u4e00-\u9faf]{2,12})/gu)) {
    candidates.add(m[1]);
  }
  // Pattern suffixes marked with tilde: "〜れる", "〜られる", "〜させる"
  for (const m of sources.matchAll(/[〜～~]\s*([\u3040-\u30ff\u4e00-\u9faf]{2,10})/gu)) {
    candidates.add(m[1]);
  }

  // Sort longest first so specific matches win over shorter tails
  return [...candidates].sort((a, b) => b.length - a.length);
}

/** Splits `text` into [{ text, match }] segments using extracted grammar tokens. */
export function splitGrammarHighlight(text, tokens = []) {
  const input = String(text ?? '');
  if (!input || !Array.isArray(tokens) || tokens.length === 0) {
    return [{ text: input, match: false }];
  }
  const activeTokens = tokens.filter((t) => t && input.includes(t));
  if (activeTokens.length === 0) {
    return [{ text: input, match: false }];
  }
  const escaped = activeTokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(`(${escaped.join('|')})`, 'g');
  return input
    .split(re)
    .filter(Boolean)
    .map((part) => ({ text: part, match: activeTokens.includes(part) }));
}
