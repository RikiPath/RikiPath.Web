import { api } from '@/api/client.js';
import { getSession } from '@/app/auth/session.js';
import { normalizeRole } from '@/app/auth/jwt.js';
import {
  attachCounterIncreaseMetadata,
  normalizeSidebarCountersResponse,
  shouldAcceptCounterResponse,
} from '../sidebarCounterModel.js';

export const SIDEBAR_COUNTERS_ROOT_KEY = ['sidebar-counters'];
export const SIDEBAR_COUNTER_CHANNEL_NAME = 'rikipath:sidebar-counters';
export const SIDEBAR_COUNTER_STORAGE_KEY = 'rikipath:sidebar-counters:sync';
export const SIDEBAR_COUNTER_SYNC_EVENT = 'rikipath:sidebar-counters:request-sync';

const TAB_INSTANCE_ID = (() => {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // ignore
  }
  return `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
})();

export function getSidebarTabInstanceId() {
  return TAB_INSTANCE_ID;
}

export function sidebarCountersQueryKey(userId, role) {
  return ['sidebar-counters', String(userId || 'anon'), String(role || 'Learner')];
}

// Per-scope high-water cache preventing out-of-order slow responses or transient failures
// from regressing counts, while preserving strict isolation across userId/role switches.
const scopedSnapshotMemory = new Map();
const lastPushedAtByScope = new Map();

export function scopeKeyFor(userId, role) {
  return `${String(userId || 'anon')}:${String(role || 'Learner')}`;
}

export function clearSidebarCounterSnapshots(userId = null) {
  if (userId == null) {
    scopedSnapshotMemory.clear();
    lastPushedAtByScope.clear();
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = null;
    return;
  }
  const prefix = `${String(userId)}:`;
  for (const key of scopedSnapshotMemory.keys()) {
    if (key.startsWith(prefix)) scopedSnapshotMemory.delete(key);
  }
  for (const key of lastPushedAtByScope.keys()) {
    if (key.startsWith(prefix)) lastPushedAtByScope.delete(key);
  }
}

export function getCachedScopedCounters(userId, role) {
  return scopedSnapshotMemory.get(scopeKeyFor(userId, role)) || null;
}

export async function fetchSidebarCountersForScope(userId, role, { signal } = {}) {
  const scopeKey = scopeKeyFor(userId, role);
  const raw = await api.get('/me/sidebar-counters', { signal });
  const normalized = normalizeSidebarCountersResponse(raw);
  const prev = scopedSnapshotMemory.get(scopeKey) || null;
  if (!shouldAcceptCounterResponse(prev, normalized)) {
    return prev;
  }
  const enriched = attachCounterIncreaseMetadata(prev, normalized, Date.now());
  scopedSnapshotMemory.set(scopeKey, enriched);
  return enriched;
}

export function applySidebarCounterSnapshot(queryClient, userId, role, raw) {
  if (!queryClient || !userId || !role) return false;
  const normalized = normalizeSidebarCountersResponse(raw);
  if (normalized.role.toLowerCase() !== String(role).toLowerCase()) return false;
  const scopeKey = scopeKeyFor(userId, role);
  const previous = scopedSnapshotMemory.get(scopeKey)
    || queryClient.getQueryData(sidebarCountersQueryKey(userId, role))
    || null;
  if (!shouldAcceptCounterResponse(previous, normalized)) return false;
  const next = attachCounterIncreaseMetadata(previous, normalized, Date.now());
  scopedSnapshotMemory.set(scopeKey, next);
  lastPushedAtByScope.set(scopeKey, Date.now());
  queryClient.setQueryData(sidebarCountersQueryKey(userId, role), next);
  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  return true;
}

function broadcastInvalidation() {
  if (typeof window === 'undefined') return;
  const userId = getSession()?.userId ?? null;
  if (!userId) return;
  const msg = {
    type: 'invalidate',
    userId: String(userId),
    tabId: TAB_INSTANCE_ID,
    at: Date.now(),
  };

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const ch = new BroadcastChannel(SIDEBAR_COUNTER_CHANNEL_NAME);
      ch.postMessage(msg);
      ch.close();
      return;
    } catch {
      // Fallback to storage event below
    }
  }

  try {
    localStorage.setItem(SIDEBAR_COUNTER_STORAGE_KEY, JSON.stringify(msg));
  } catch {
    // Ignore storage quota / private mode failures
  }
}

export function invalidateSidebarCounters(queryClient, { broadcast = false } = {}) {
  if (broadcast) broadcastInvalidation();
  if (!queryClient) return Promise.resolve();
  scheduleDebouncedSidebarCounterRefresh(queryClient);
  return Promise.resolve();
}

let debounceTimer = null;

/**
 * Coalesces local mutation sync requests into one hub invocation.
 */
export function scheduleDebouncedSidebarCounterRefresh(queryClient, delayMs = 750) {
  if (!queryClient) return;
  const session = getSession();
  const scopeKey = scopeKeyFor(session?.userId, normalizeRole(session?.role));
  if (Date.now() - (lastPushedAtByScope.get(scopeKey) || 0) < 500) return;
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    if (Date.now() - (lastPushedAtByScope.get(scopeKey) || 0) < 500) return;
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(SIDEBAR_COUNTER_SYNC_EVENT));
    }
  }, delayMs);
}
