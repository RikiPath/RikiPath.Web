import { useCallback, useMemo, useState } from 'react';

function readStorage(key) {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return null;
    const raw = window.sessionStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeStorage(key, value) {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    window.sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota or storage restriction failures cleanly.
  }
}

function removeStorage(key) {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    window.sessionStorage.removeItem(key);
  } catch {
    // Ignore storage removal errors.
  }
}

/**
 * Per-account browser-session autosave protection for Content Author forms and long editors.
 * Keeps temporary in-progress edits in sessionStorage strictly isolated by userId + scopeKey,
 * never creating blank backend draft records until the author explicitly submits.
 */
export function useAuthorSessionDraft({ userId, scopeKey, enabled = true }) {
  const storageKey = useMemo(() => {
    const safeUser = userId ? String(userId) : 'anon';
    const safeScope = String(scopeKey || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
    return `rp.author.temp.${safeUser}.${safeScope}`;
  }, [scopeKey, userId]);

  const [savedAt, setSavedAt] = useState(() => {
    if (!enabled) return null;
    const existing = readStorage(storageKey);
    return existing?.savedAt || null;
  });

  const saveSnapshot = useCallback(
    (payload) => {
      if (!enabled || !payload) return;
      const now = Date.now();
      writeStorage(storageKey, { savedAt: now, payload });
      setSavedAt(now);
    },
    [enabled, storageKey],
  );

  const restoreSnapshot = useCallback(() => {
    if (!enabled) return null;
    const existing = readStorage(storageKey);
    return existing?.payload ?? null;
  }, [enabled, storageKey]);

  const clearSnapshot = useCallback(() => {
    removeStorage(storageKey);
    setSavedAt(null);
  }, [storageKey]);

  const hasRestorable = useMemo(() => {
    if (!enabled) return false;
    void savedAt;
    const existing = readStorage(storageKey);
    return Boolean(existing?.payload);
  }, [enabled, savedAt, storageKey]);

  return {
    savedAt,
    hasRestorable,
    saveStatusLabel: savedAt ? 'Đã lưu tạm' : '',
    saveSnapshot,
    restoreSnapshot,
    clearSnapshot,
  };
}
