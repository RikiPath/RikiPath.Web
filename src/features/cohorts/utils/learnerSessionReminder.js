import { parseUtcDate } from '@/utils/vnDateTime.js';

const CANCELLED_SESSION_STATUSES = new Set([
  'Cancelled',
  'CancelledByMentor',
  'CancelledByLearner',
  'TransferredOut',
]);

const COMPLETED_SESSION_STATUSES = new Set([
  'Completed',
  'Present',
  'Absent',
  'ExcusedAbsent',
]);

const JOIN_EARLY_MS = 15 * 60_000;
const REMINDER_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * Resolves a real-time upcoming/live session reminder for Learner class cards and overview headers.
 * - Never fires for Recruiting, Completed, Cancelled, or unconfirmed/unscheduled classes.
 * - Fires "Buổi học đang diễn ra" strictly while an official non-cancelled session is live.
 * - Fires "Buổi học đầu tiên sắp diễn ra" / "Buổi học sắp diễn ra" within 24 hours before start.
 */
export function resolveLearnerSessionReminder({
  sessions = [],
  lifecycleId = '',
  sessionMinutes = 90,
  nowMs = Date.now(),
} = {}) {
  if (lifecycleId !== 'Upcoming' && lifecycleId !== 'Teaching') {
    return null;
  }

  const list = Array.isArray(sessions) ? sessions : [];
  if (list.length === 0) return null;

  const durationMs = Math.max(15, Number(sessionMinutes) || 90) * 60_000;

  // Deduplicate by logical session number keeping highest attempt so cancelled original attempts never trigger reminders
  const latestByNumber = new Map();
  list.forEach((s, idx) => {
    if (!s) return;
    const num = Number(s.number ?? s.sessionNumber ?? 0);
    const key = Number.isFinite(num) && num > 0 ? `num:${num}` : `id:${s.id ?? idx}`;
    const attempt = Number(s.attempt || 1);
    const prev = latestByNumber.get(key);
    if (!prev || attempt >= Number(prev.attempt || 1)) {
      latestByNumber.set(key, s);
    }
  });

  const activeSessions = [...latestByNumber.values()]
    .filter((s) => s && !CANCELLED_SESSION_STATUSES.has(String(s.status || '').trim()))
    .map((s) => {
      const startDate = parseUtcDate(s.scheduledAt || s.startTime);
      const startMs = startDate ? startDate.getTime() : NaN;
      const explicitEnd = parseUtcDate(s.endTime);
      const endMs = explicitEnd && Number.isFinite(explicitEnd.getTime())
        ? explicitEnd.getTime()
        : (Number.isFinite(startMs) ? startMs + durationMs : NaN);
      const status = String(s.lifecycleStatus || s.status || '').trim();
      const isCompleted = s.lifecycleStatus != null ? status === 'Completed' : (s.sessionCompleted === true || COMPLETED_SESSION_STATUSES.has(status));
      return { session: s, startMs, endMs, isCompleted, status };
    })
    .filter((entry) => Number.isFinite(entry.startMs))
    .sort((a, b) => a.startMs - b.startMs);

  if (activeSessions.length === 0) return null;

  const anyCompleted = activeSessions.some((entry) => entry.isCompleted);

  // 1. Live session currently in progress (within [-15m, endMs] or flagged live within window)
  const liveEntry = activeSessions.find((entry) => {
    if (entry.isCompleted) return false;
    if (entry.session.lifecycleStatus != null) return entry.status === 'InProgress';
    if (entry.status !== 'Scheduled') return false;
    const withinWindow = nowMs >= entry.startMs - JOIN_EARLY_MS && nowMs <= entry.endMs;
    if (!withinWindow) return false;
    return entry.session.isSessionLive === true || nowMs >= entry.startMs;
  });

  if (liveEntry) {
    return {
      kind: 'live',
      label: 'Buổi học đang diễn ra',
      tone: 'warning',
      session: liveEntry.session,
      startMs: liveEntry.startMs,
      endMs: liveEntry.endMs,
    };
  }

  // 2. Earliest future official scheduled session within 24 hours
  const nextEntry = activeSessions.find((entry) => !entry.isCompleted && entry.status === 'Scheduled' && entry.startMs > nowMs);
  if (!nextEntry) return null;

  const msUntilStart = nextEntry.startMs - nowMs;
  if (msUntilStart > REMINDER_WINDOW_MS) {
    return null;
  }

  const isFirstSession = !anyCompleted && (
    Number(nextEntry.session.number ?? nextEntry.session.sessionNumber ?? 0) === 1
    || activeSessions[0]?.session === nextEntry.session
  );

  return {
    kind: isFirstSession ? 'first_upcoming' : 'upcoming',
    label: isFirstSession ? 'Buổi học đầu tiên sắp diễn ra' : 'Buổi học sắp diễn ra',
    tone: 'brand',
    session: nextEntry.session,
    startMs: nextEntry.startMs,
    endMs: nextEntry.endMs,
  };
}
