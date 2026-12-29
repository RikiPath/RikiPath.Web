import { hasKanaStrokeData } from './kanaCharData.js';

function isKanjiChar(ch) {
  const code = ch.charCodeAt(0);
  return (code >= 0x4e00 && code <= 0x9fff) || (code >= 0x3400 && code <= 0x4dbf);
}

function isKanaChar(ch) {
  const code = ch.charCodeAt(0);
  return (code >= 0x3040 && code <= 0x309f) || (code >= 0x30a0 && code <= 0x30ff);
}

/**
 * Splits a Japanese vocabulary word into writable character steps (Kanji + Kana with stroke data).
 * Preserves order so learners practice each character pair / sequence in exact word order.
 */
export function extractWritableWordChars(word = '') {
  const chars = Array.from(String(word || '').trim());
  const out = [];
  for (const ch of chars) {
    if (isKanjiChar(ch)) {
      out.push({ char: ch, script: 'kanji' });
    } else if (isKanaChar(ch) && hasKanaStrokeData(ch)) {
      out.push({ char: ch, script: 'kana' });
    }
  }
  return out;
}
