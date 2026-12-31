export const COHORT_SKILL_FOCUS_OPTIONS = [
  { value: 'JLPT', label: 'Tổng hợp JLPT' },
  { value: 'Kanken', label: 'Chứng chỉ Kanken (Hán tự & Viết)' },
  { value: 'JSST', label: 'Chứng chỉ JSST (Giao tiếp & Nói)' },
];

export function normalizeCohortSkillFocus(value) {
  const raw = String(value || '').trim().toLowerCase();
  if (!raw || raw === 'jlpt' || raw === 'general') return 'JLPT';
  if (raw === 'kanken' || raw === 'writing') return 'Kanken';
  if (raw === 'jsst' || raw === 'speaking') return 'JSST';
  if (
    raw === 'kankenjsst'
    || raw === 'kanken_jsst'
    || raw === 'kanken&jsst'
    || raw === 'jsst_kanken'
    || raw === 'speakingwriting'
    || raw === 'speaking_writing'
    || raw === 'speaking&writing'
  ) {
    return 'KankenJsst';
  }
  return 'JLPT';
}

export function inferCohortFocusFromLevelItem(item) {
  const cert = String(item?.certificateType || '').trim().toLowerCase();
  if (cert.includes('kanken')) return 'Kanken';
  if (cert.includes('jsst')) return 'JSST';
  if (cert.includes('jlpt')) return 'JLPT';
  const code = String(item?.code || item || '').trim().toUpperCase();
  if (code.includes('KYU')) return 'Kanken';
  if (code.startsWith('LV')) return 'JSST';
  return 'JLPT';
}

export function formatCohortSkillFocus(value, tr = (s) => s) {
  const raw = String(value || '').trim();
  if (!raw) return tr('Tổng hợp JLPT');
  const lower = raw.toLowerCase();
  if (lower === 'jlpt' || lower === 'general') return tr('Tổng hợp JLPT');
  if (lower === 'kanken' || lower === 'writing') return tr('Chứng chỉ Kanken');
  if (lower === 'jsst' || lower === 'speaking') return tr('Chứng chỉ JSST');
  if (
    lower === 'kankenjsst'
    || lower === 'kanken_jsst'
    || lower === 'kanken&jsst'
    || lower === 'jsst_kanken'
    || lower === 'speakingwriting'
    || lower === 'speaking_writing'
    || lower === 'speaking&writing'
  ) {
    return tr('Kanken & JSST');
  }
  return raw;
}

export function cohortSkillFocusTone(value) {
  const raw = String(value || '').trim().toLowerCase();
  if (!raw || raw === 'jlpt' || raw === 'general') return 'neutral';
  if (raw === 'kanken' || raw === 'writing') return 'warning';
  if (raw === 'jsst' || raw === 'speaking') return 'info';
  if (
    raw === 'kankenjsst'
    || raw === 'kanken_jsst'
    || raw === 'speakingwriting'
    || raw === 'speaking_writing'
    || raw === 'speaking&writing'
  ) {
    return 'brand';
  }
  return 'info';
}
