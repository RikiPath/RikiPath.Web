export const COHORT_SKILL_FOCUS_OPTIONS = [
  { value: 'JLPT', label: 'Tổng hợp JLPT' },
  { value: 'Speaking', label: 'Chuyên Speaking' },
  { value: 'Writing', label: 'Chuyên Writing' },
  { value: 'SpeakingWriting', label: 'Speaking & Writing' },
];

export function normalizeCohortSkillFocus(value) {
  const raw = String(value || '').trim().toLowerCase();
  if (!raw || raw === 'jlpt' || raw === 'general') return 'JLPT';
  if (raw === 'speaking') return 'Speaking';
  if (raw === 'writing') return 'Writing';
  if (raw === 'speakingwriting' || raw === 'speaking_writing' || raw === 'speaking&writing') return 'SpeakingWriting';
  return 'JLPT';
}

export function formatCohortSkillFocus(value, tr = (s) => s) {
  const raw = String(value || '').trim();
  if (!raw) return tr('Tổng hợp JLPT');
  const lower = raw.toLowerCase();
  if (lower === 'jlpt' || lower === 'general') return tr('Tổng hợp JLPT');
  if (lower === 'speaking') return tr('Chuyên Speaking');
  if (lower === 'writing') return tr('Chuyên Writing');
  if (lower === 'speakingwriting' || lower === 'speaking_writing' || lower === 'speaking&writing') {
    return tr('Speaking & Writing');
  }
  return raw;
}

export function cohortSkillFocusTone(value) {
  const raw = String(value || '').trim().toLowerCase();
  if (!raw || raw === 'jlpt' || raw === 'general') return 'neutral';
  if (raw === 'speaking') return 'info';
  if (raw === 'writing') return 'warning';
  if (raw === 'speakingwriting' || raw === 'speaking_writing' || raw === 'speaking&writing') return 'brand';
  return 'info';
}
