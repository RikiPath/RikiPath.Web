/**
 * Same-origin cross-tab signals for the class attendance / Meeting Room flow.
 *
 * These messages are ONLY "please re-check" signals. Receivers must refetch the official state from the Backend
 * (attendance counts, capabilities, session status) and never trust counts or statuses carried by another tab.
 * BroadcastChannel is preferred; the `storage` event is the fallback for browsers without it.
 *
 * Message types:
 * - `attendance-saved` { cohortId, sessionId }: a class attendance save succeeded in some tab.
 * - `session-ended`    { cohortId, sessionId }: the Backend confirmed the class session has ended.
 */
const CHANNEL_NAME = 'rikipath:class-attendance';
const STORAGE_KEY = 'rikipath:class-attendance-signal';

let channel = null;
function getChannel() {
  if (typeof window === 'undefined' || typeof window.BroadcastChannel !== 'function') return null;
  if (!channel) {
    try {
      channel = new window.BroadcastChannel(CHANNEL_NAME);
    } catch {
      channel = null;
    }
  }
  return channel;
}

function normalize(message) {
  if (!message || typeof message !== 'object') return null;
  const type = String(message.type || '');
  if (type !== 'attendance-saved' && type !== 'session-ended') return null;
  const cohortId = Number(message.cohortId);
  const sessionId = Number(message.sessionId);
  if (!Number.isFinite(cohortId) || !Number.isFinite(sessionId)) return null;
  return { type, cohortId, sessionId };
}

export function publishAttendanceSignal(message) {
  const clean = normalize(message);
  if (!clean) return;
  const bc = getChannel();
  if (bc) {
    try {
      bc.postMessage(clean);
      return;
    } catch {
      // Fall through to the storage fallback.
    }
  }
  try {
    // A unique stamp makes every write fire `storage` in other tabs; nothing durable is kept here.
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...clean, at: Date.now() }));
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage unavailable (private mode / quota): other tabs re-check on focus instead.
  }
}

export function subscribeAttendanceSignals(handler) {
  if (typeof window === 'undefined' || typeof handler !== 'function') return () => {};
  const bc = getChannel();
  const onMessage = (event) => {
    const clean = normalize(event?.data);
    if (clean) handler(clean);
  };
  const onStorage = (event) => {
    if (event.key !== STORAGE_KEY || !event.newValue) return;
    try {
      const clean = normalize(JSON.parse(event.newValue));
      if (clean) handler(clean);
    } catch {
      // Ignore malformed values.
    }
  };
  if (bc) bc.addEventListener('message', onMessage);
  window.addEventListener('storage', onStorage);
  return () => {
    if (bc) bc.removeEventListener('message', onMessage);
    window.removeEventListener('storage', onStorage);
  };
}
