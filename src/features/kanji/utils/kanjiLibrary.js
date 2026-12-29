export const JLPT_LEVEL_CODES = ['N5', 'N4', 'N3', 'N2', 'N1'];

const LEVEL_SORT_ORDER = new Map([
  ['N5', 10],
  ['N4', 11],
  ['N3', 12],
  ['N2', 13],
  ['N1', 14],
  ['10-KYU', 20],
  ['9-KYU', 21],
  ['8-KYU', 22],
  ['7-KYU', 23],
  ['6-KYU', 24],
  ['5-KYU', 25],
  ['4-KYU', 26],
  ['3-KYU', 27],
  ['PRE-2-KYU', 28],
  ['2-KYU', 29],
  ['PRE-1-KYU', 30],
  ['1-KYU', 31],
  ['LV1-3', 40],
  ['LV4-6', 41],
  ['LV7-8', 42],
  ['LV9-10', 43],
]);

export function levelSortRank(code) {
  return LEVEL_SORT_ORDER.get(String(code || '').trim().toUpperCase()) ?? 99;
}

function formatCanonicalLevelCode(token) {
  const clean = String(token || '').trim();
  if (!clean) return '';
  const upper = clean.toUpperCase();
  if (/^N[1-5]$/.test(upper)) return upper;
  if (/^LV\d/.test(upper)) return upper;
  if (/KYU$/i.test(clean)) return clean.toLowerCase();
  return clean;
}

function katakanaToHiragana(text) {
  return text.replace(/[\u30a1-\u30f6]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0x60));
}

export function normalizeKanjiSearch(value = '') {
  const nfd = String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
  return katakanaToHiragana(nfd).normalize('NFC').toLowerCase().trim();
}

export function filterKanjiLibrary(items, keyword) {
  const query = normalizeKanjiSearch(keyword);
  return items.filter(
    (item) =>
      !query ||
      [item.character, item.sinoVietnamese, item.meaning, item.onYomi, item.kunYomi].some((value) =>
        normalizeKanjiSearch(value).includes(query),
      ),
  );
}

export function matchRecognizedKanji(items, characters) {
  return [...new Set(characters)].flatMap((character) => items.filter((item) => item.character === character));
}

export function parseJlptLevels(raw) {
  if (!raw) return [];
  const tokens = Array.isArray(raw) ? raw : String(raw).split(/[,/|;\s]+/);
  const byUpper = new Map();
  for (const token of tokens) {
    const formatted = formatCanonicalLevelCode(token);
    if (!formatted) continue;
    const key = formatted.toUpperCase();
    if (!byUpper.has(key)) byUpper.set(key, formatted);
  }
  return [...byUpper.values()].sort(
    (a, b) => levelSortRank(a) - levelSortRank(b) || a.localeCompare(b),
  );
}

function primaryLevelRank(levels) {
  if (!levels.length) return 99;
  return Math.min(...levels.map((code) => levelSortRank(code)));
}

export function mergeKanjiLibrary(catalogItems = []) {
  const byId = new Map();

  for (const raw of Array.isArray(catalogItems) ? catalogItems : []) {
    if (!raw || !raw.character) continue;
    const kanjiId = Number(raw.kanjiId ?? raw.id);
    if (!(kanjiId > 0)) continue;

    const existing = byId.get(kanjiId);
    const mergedLevels = parseJlptLevels([
      ...(Array.isArray(raw.jlptLevels) ? raw.jlptLevels : []),
      ...parseJlptLevels(raw.jlptLevelName || raw.levelCode),
      ...(existing?.jlptLevels || []),
    ]);
    const strokeCount = Number(raw.strokeCount ?? existing?.strokeCount ?? 0) || 0;

    byId.set(kanjiId, {
      id: kanjiId,
      kanjiId,
      character: raw.character || existing?.character || '',
      meaning: raw.meaning || existing?.meaning || '',
      sinoVietnamese: raw.sinoVietnamese || existing?.sinoVietnamese || '',
      onYomi: raw.onYomi || existing?.onYomi || '',
      kunYomi: raw.kunYomi || existing?.kunYomi || '',
      strokeCount,
      strokeOrderUrl: raw.strokeOrderUrl || raw.strokeOrderImageUrl || existing?.strokeOrderUrl || null,
      audioUrl: raw.audioUrl || existing?.audioUrl || null,
      jlptLevelName: mergedLevels.join(', '),
      jlptLevels: mergedLevels,
    });
  }

  return [...byId.values()].sort(
    (a, b) =>
      primaryLevelRank(a.jlptLevels) - primaryLevelRank(b.jlptLevels) ||
      (a.strokeCount || 999) - (b.strokeCount || 999) ||
      a.kanjiId - b.kanjiId,
  );
}

export function filterKanjiCatalog(items = [], { keyword = '', level = 'ALL', allowedLevelCodes = null } = {}) {
  const targetLevelUpper = level && level !== 'ALL' ? String(level).trim().toUpperCase() : '';
  const allowedSet = Array.isArray(allowedLevelCodes) && allowedLevelCodes.length > 0
    ? new Set(allowedLevelCodes.map((c) => String(c || '').trim().toUpperCase()).filter(Boolean))
    : null;

  const byLevel = (Array.isArray(items) ? items : []).filter((item) => {
    const levels = (item.jlptLevels?.length ? item.jlptLevels : parseJlptLevels(item.jlptLevelName))
      .map((c) => String(c).toUpperCase());
    if (targetLevelUpper) {
      return levels.includes(targetLevelUpper);
    }
    if (allowedSet) {
      return levels.some((code) => allowedSet.has(code));
    }
    return true;
  });
  return filterKanjiLibrary(byLevel, keyword);
}

export function summarizeKanjiCatalog(items = [], jlptCatalog = []) {
  const list = Array.isArray(items) ? items : [];
  const counts = new Map();

  for (const item of list) {
    const levels = item.jlptLevels?.length ? item.jlptLevels : parseJlptLevels(item.jlptLevelName);
    for (const code of levels) {
      const key = code.toUpperCase();
      counts.set(key, (counts.get(key) || 0) + 1);
    }
  }

  const catalogByCode = new Map();
  for (const row of Array.isArray(jlptCatalog) ? jlptCatalog : []) {
    const code = formatCanonicalLevelCode(row?.code);
    if (code) catalogByCode.set(code.toUpperCase(), { ...row, code });
  }

  const allUpperKeys = [...new Set([...JLPT_LEVEL_CODES.filter((c) => catalogByCode.has(c) || counts.has(c)), ...counts.keys()])]
    .sort((a, b) => levelSortRank(a) - levelSortRank(b) || a.localeCompare(b));

  const levels = allUpperKeys.map((upper) => ({
    code: catalogByCode.get(upper)?.code || formatCanonicalLevelCode(upper),
    id: catalogByCode.get(upper)?.id ?? null,
    description: catalogByCode.get(upper)?.description ?? '',
    count: counts.get(upper) || 0,
  }));

  return {
    total: list.length,
    levels,
  };
}
