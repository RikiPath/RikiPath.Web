const EMPTY_STATE = Object.freeze({
  status: 'not_started',
  draftText: '',
  submittedText: '',
  checklist: [],
  updatedAt: null,
});

export function createLessonWritingStorageKey(userId, lessonId) {
  const safeLessonId = Number(lessonId);
  if (userId == null || !Number.isInteger(safeLessonId) || safeLessonId <= 0) return null;
  return 'rikipath:lesson-writing:' + encodeURIComponent(String(userId)) + ':' + safeLessonId;
}

export function readLessonWritingState(storageKey) {
  if (!storageKey || typeof window === 'undefined') return { ...EMPTY_STATE };
  try {
    const parsed = JSON.parse(window.localStorage.getItem(storageKey) || 'null');
    if (!parsed || typeof parsed !== 'object') return { ...EMPTY_STATE };
    const submittedText = typeof parsed.submittedText === 'string' ? parsed.submittedText : '';
    const draftText = typeof parsed.draftText === 'string' ? parsed.draftText : submittedText;
    const status = ['not_started', 'draft', 'submitted'].includes(parsed.status)
      ? parsed.status
      : (draftText.trim() ? 'draft' : 'not_started');
    return {
      status,
      draftText,
      submittedText,
      checklist: Array.isArray(parsed.checklist) ? parsed.checklist.map(Boolean) : [],
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null,
    };
  } catch {
    return { ...EMPTY_STATE };
  }
}

export function writeLessonWritingState(storageKey, patch = {}) {
  if (!storageKey || typeof window === 'undefined') return null;
  const current = readLessonWritingState(storageKey);
  const next = {
    ...current,
    ...patch,
    checklist: Array.isArray(patch.checklist) ? patch.checklist.map(Boolean) : current.checklist,
    updatedAt: new Date().toISOString(),
  };
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(next));
    return next;
  } catch {
    return null;
  }
}

