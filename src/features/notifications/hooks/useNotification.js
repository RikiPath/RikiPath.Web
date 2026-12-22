import { useEffect, useSyncExternalStore } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import * as signalR from '@microsoft/signalr';
import { getSession } from '@/app/auth/session.js';
import { normalizeRole } from '@/app/auth/jwt.js';
import { hubEndpoint } from '@/config/backend.js';
import {
    getActionableNotificationCount,
    getNotifications,
    getUnreadNotificationCount,
    markAllNotificationsAsRead,
    markNotificationAsRead,
    markNotificationAsUnread,
} from '@/features/notifications/api/notificationApi.js';
import { queryClient } from '@/api/queryClient.js';
import { createNotificationDeduper, normalizeRealtimeNotification } from '@/features/notifications/utils/notificationDedupe.js';
import { isRetiredSessionNotification, resolveInvalidationKeysForNotification } from '@/features/notifications/utils/notificationModel.js';
import {
    SIDEBAR_COUNTER_SYNC_EVENT,
    applySidebarCounterSnapshot,
    scheduleDebouncedSidebarCounterRefresh,
} from '@/features/sidebar-counters/api/sidebarCountersApi.js';

export const notificationKeys = {
    all: ['notifications'],
    list: (params) => ['notifications', 'list', params],
    unreadCount: ['notifications', 'unread-count'],
    actionableCount: ['notifications', 'actionable-count'],
};

const actionableCountRevisions = new Map();

function actionableCountQueryKey(session) {
    return [...notificationKeys.actionableCount, session?.userId ?? 'anon', session?.role ?? 'Learner'];
}

function actionableCountRevisionKey(queryKey) {
    return JSON.stringify(queryKey);
}

function recordActionableCountUpdate(queryKey) {
    const key = actionableCountRevisionKey(queryKey);
    const revision = (actionableCountRevisions.get(key) ?? 0) + 1;
    actionableCountRevisions.set(key, revision);
}

async function fetchActionableCount({ queryKey, signal }) {
    const key = actionableCountRevisionKey(queryKey);
    const revision = actionableCountRevisions.get(key) ?? 0;
    const count = await getActionableNotificationCount({ signal });
    // Keep an older in-flight response from replacing a newer hub update.
    if (revision !== (actionableCountRevisions.get(key) ?? 0)) {
        const realtimeCount = queryClient.getQueryData(queryKey);
        if (realtimeCount !== undefined) return realtimeCount;
    }
    return count;
}

export const NOTIFICATION_EVENT = 'rikipath:notification';
const NOTIFICATION_SYNC_CHANNEL = 'rikipath:notifications:sync';
const NOTIFICATION_SYNC_STORAGE_KEY = 'rikipath:notifications:sync:event';

function broadcastNotificationSync(action, payload = {}) {
    if (typeof window === 'undefined') return;
    const userId = getSession()?.userId ?? null;
    if (!userId) return;
    const msg = { action, userId: String(userId), at: Date.now(), ...payload };
    if (typeof BroadcastChannel !== 'undefined') {
        try {
            const ch = new BroadcastChannel(NOTIFICATION_SYNC_CHANNEL);
            ch.postMessage(msg);
            ch.close();
            return;
        } catch {
            // Fall back to storage event below
        }
    }
    try {
        window.localStorage.setItem(NOTIFICATION_SYNC_STORAGE_KEY, JSON.stringify(msg));
    } catch {
        // Ignore storage errors in private mode
    }
}

function patchCachedLists(updater) {
    queryClient.setQueriesData({ queryKey: ['notifications', 'list'] }, (old) => {
        if (!old) return old;
        if (Array.isArray(old)) return updater(old);
        if (Array.isArray(old.items)) {
            return { ...old, items: updater(old.items) };
        }
        return old;
    });
}

function patchCachedUnreadCount(updater) {
    queryClient.setQueriesData({ queryKey: notificationKeys.unreadCount }, (old) => {
        const current = typeof old === 'number' ? old : (old?.count ?? old?.unreadCount ?? 0);
        const next = Math.max(0, updater(current));
        if (typeof old === 'number') return next;
        return { ...(old || {}), count: next, unreadCount: next };
    });
}

function patchCachedActionableCount(queryKey, updater) {
    queryClient.setQueryData(queryKey, (old) => {
        const current = typeof old === 'number' ? old : (old?.count ?? 0);
        const next = Math.max(0, updater(current));
        if (typeof old === 'number' || old == null) return next;
        return { ...old, count: next };
    });
}

export function useNotificationsQuery(params = { page: 1, pageSize: 20, onlyUnread: false }, options = {}) {
    const session = getSession();
    const enabled = options.enabled !== undefined ? options.enabled : true;
    return useQuery({
        queryKey: [...notificationKeys.list(params), session?.userId ?? 'anon', session?.role ?? 'Learner'],
        queryFn: session?.isPreview ? () => ({ items: [], totalCount: 0 }) : ({ signal }) => getNotifications(params, { signal }),
        staleTime: 60_000,
        ...options,
        enabled: Boolean(enabled && session?.accessToken),
    });
}

export function useUnreadCountQuery() {
    const session = getSession();
    return useQuery({
        queryKey: [...notificationKeys.unreadCount, session?.userId ?? 'anon', session?.role ?? 'Learner'],
        queryFn: session?.isPreview ? () => ({ unreadCount: 0, count: 0 }) : getUnreadNotificationCount,
        enabled: Boolean(session?.accessToken),
        staleTime: Infinity,
        refetchOnReconnect: false,
    });
}

export function useActionableCountQuery() {
    const session = getSession();
    return useQuery({
        queryKey: actionableCountQueryKey(session),
        queryFn: session?.isPreview ? () => 0 : fetchActionableCount,
        enabled: Boolean(session?.accessToken),
        staleTime: Infinity,
        refetchOnReconnect: false,
    });
}

export function useMarkAsReadMutation() {
    return useMutation({
        mutationFn: markNotificationAsRead,
        onMutate: async (notificationId) => {
            await queryClient.cancelQueries({ queryKey: notificationKeys.all });
            const prevLists = queryClient.getQueriesData({ queryKey: ['notifications', 'list'] });
            const prevUnread = queryClient.getQueriesData({ queryKey: notificationKeys.unreadCount });

            let wasUnread = false;
            patchCachedLists((items) =>
                items.map((item) => {
                    if (Number(item.id) === Number(notificationId)) {
                        if (!item.isRead) wasUnread = true;
                        return { ...item, isRead: true };
                    }
                    return item;
                }),
            );
            if (wasUnread) {
                patchCachedUnreadCount((c) => c - 1);
            }
            return { prevLists, prevUnread };
        },
        onError: (_err, _id, ctx) => {
            if (ctx?.prevLists) ctx.prevLists.forEach(([key, data]) => queryClient.setQueryData(key, data));
            if (ctx?.prevUnread) ctx.prevUnread.forEach(([key, data]) => queryClient.setQueryData(key, data));
        },
        onSuccess: (_res, notificationId) => {
            broadcastNotificationSync('read', { notificationId });
        },
        onSettled: () => {
            queryClient.invalidateQueries({ queryKey: ['notifications', 'list'] });
            if (shared?.connection?.state !== signalR.HubConnectionState.Connected) {
                queryClient.invalidateQueries({ queryKey: notificationKeys.unreadCount });
            }
        },
    });
}

export function useMarkAsUnreadMutation() {
    return useMutation({
        mutationFn: markNotificationAsUnread,
        onMutate: async (notificationId) => {
            await queryClient.cancelQueries({ queryKey: notificationKeys.all });
            const prevLists = queryClient.getQueriesData({ queryKey: ['notifications', 'list'] });
            const prevUnread = queryClient.getQueriesData({ queryKey: notificationKeys.unreadCount });

            let wasRead = false;
            patchCachedLists((items) =>
                items.map((item) => {
                    if (Number(item.id) === Number(notificationId)) {
                        if (item.isRead) wasRead = true;
                        return { ...item, isRead: false };
                    }
                    return item;
                }),
            );
            if (wasRead) {
                patchCachedUnreadCount((c) => c + 1);
            }
            return { prevLists, prevUnread };
        },
        onError: (_err, _id, ctx) => {
            if (ctx?.prevLists) ctx.prevLists.forEach(([key, data]) => queryClient.setQueryData(key, data));
            if (ctx?.prevUnread) ctx.prevUnread.forEach(([key, data]) => queryClient.setQueryData(key, data));
        },
        onSuccess: (_res, notificationId) => {
            broadcastNotificationSync('unread', { notificationId });
        },
        onSettled: () => {
            queryClient.invalidateQueries({ queryKey: ['notifications', 'list'] });
            if (shared?.connection?.state !== signalR.HubConnectionState.Connected) {
                queryClient.invalidateQueries({ queryKey: notificationKeys.unreadCount });
            }
        },
    });
}

export function useMarkAllAsReadMutation() {
    return useMutation({
        mutationFn: markAllNotificationsAsRead,
        onMutate: async () => {
            await queryClient.cancelQueries({ queryKey: notificationKeys.all });
            const prevLists = queryClient.getQueriesData({ queryKey: ['notifications', 'list'] });
            const prevUnread = queryClient.getQueriesData({ queryKey: notificationKeys.unreadCount });
            patchCachedLists((items) => items.map((item) => ({ ...item, isRead: true })));
            patchCachedUnreadCount(() => 0);
            return { prevLists, prevUnread };
        },
        onError: (_err, _vars, ctx) => {
            if (ctx?.prevLists) ctx.prevLists.forEach(([key, data]) => queryClient.setQueryData(key, data));
            if (ctx?.prevUnread) ctx.prevUnread.forEach(([key, data]) => queryClient.setQueryData(key, data));
        },
        onSuccess: () => {
            broadcastNotificationSync('mark-all-read');
        },
        onSettled: () => {
            queryClient.invalidateQueries({ queryKey: ['notifications', 'list'] });
            if (shared?.connection?.state !== signalR.HubConnectionState.Connected) {
                queryClient.invalidateQueries({ queryKey: notificationKeys.unreadCount });
            }
        },
    });
}

// ---------------------------------------------------------------------------
// Single shared SignalR hub + cross-tab sync manager keyed by authenticated user.
// Automatically tears down and resets deduper on logout, account switch, or
// role switch so a previous account can never receive stale notifications.
// ---------------------------------------------------------------------------
let shared = null;
let shouldSurface = createNotificationDeduper();
const statusListeners = new Set();
let currentConnectionStatus = 'idle';

function setConnectionStatus(next) {
    if (currentConnectionStatus === next) return;
    currentConnectionStatus = next;
    for (const fn of statusListeners) fn(next);
}

function refreshLists() {
    queryClient.invalidateQueries({ queryKey: ['notifications', 'list'], refetchType: 'active' });
}

let lastHomeworkNotificationSync = { ownerKey: null, at: 0 };

/** Refresh only the homework action state after a successful submission.
 * The realtime event and mutation response can arrive close together, so coalesce them.
 */
export function syncHomeworkNotificationState() {
    const session = getSession();
    const ownerKey = `${session?.userId ?? 'anon'}:${session?.role ?? 'Learner'}`;
    const now = Date.now();
    if (lastHomeworkNotificationSync.ownerKey === ownerKey && now - lastHomeworkNotificationSync.at < 1500) return;
    lastHomeworkNotificationSync = { ownerKey, at: now };
    queryClient.invalidateQueries({ queryKey: ['notifications', 'list'], refetchType: 'active' });
    queryClient.invalidateQueries({ queryKey: notificationKeys.actionableCount });
}

function surface(raw) {
    const item = normalizeRealtimeNotification(raw);
    if (!item || !shouldSurface(item)) return;
    // The backend follows NotificationReceived with authoritative count events.
    refreshLists();
    scheduleDebouncedSidebarCounterRefresh(queryClient);

    // Selectively invalidate affected domain caches so business screens & Global Calendar update live.
    const domainKeys = resolveInvalidationKeysForNotification(item);
    for (const key of domainKeys) {
        if (key[0] === 'homework-hub') {
            queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] === 'homework-hub' && query.queryKey[3] === 'items' });
            continue;
        }
        queryClient.invalidateQueries({ queryKey: key });
    }

    // Legacy realtime lifecycle events still refresh business data, without a notification toast.
    if (isRetiredSessionNotification(item)) return;

    if (item.type === 'MentorVerification') {
        window.dispatchEvent(new CustomEvent('rikipath:mentor-verification', { detail: raw }));
    }

    window.dispatchEvent(new CustomEvent(NOTIFICATION_EVENT, { detail: item }));
}

function teardownShared(state) {
    if (!state) return;
    state.closed = true;
    if (state.retryTimer) window.clearTimeout(state.retryTimer);
    if (state.channel) {
        try { state.channel.close(); } catch { /* ignore */ }
    }
    if (state.onStorage) window.removeEventListener('storage', state.onStorage);
    if (state.onOnline) window.removeEventListener('online', state.onOnline);
    if (state.onOffline) window.removeEventListener('offline', state.onOffline);
    if (state.onSidebarSyncRequest) window.removeEventListener(SIDEBAR_COUNTER_SYNC_EVENT, state.onSidebarSyncRequest);
    if (state.onVisibility) document.removeEventListener('visibilitychange', state.onVisibility);
    if (state.startPromise) {
        state.startPromise.finally(() => state.connection.stop().catch(() => {}));
    } else {
        state.connection.stop().catch(() => {});
    }
}

function acquireConnection(ownerKey) {
    if (shared && shared.ownerKey === ownerKey) {
        shared.refs += 1;
        return shared;
    }

    // Account or token changed: tear down the previous user's connection & clear deduper immediately.
    if (shared && shared.ownerKey !== ownerKey) {
        const previous = shared;
        shared = null;
        shouldSurface = createNotificationDeduper();
        teardownShared(previous);
    }

    const connection = new signalR.HubConnectionBuilder()
        .withUrl(hubEndpoint('/hubs/notification'), {
            accessTokenFactory: () => getSession()?.accessToken || '',
            transport: signalR.HttpTransportType.WebSockets,
        })
        .withAutomaticReconnect([0, 2000, 5000, 10000, 30000])
        .configureLogging(signalR.LogLevel.Warning)
        .build();
    let state = null;

    function scheduleReconnect() {
        if (!state || state.closed || state.retryTimer || navigator.onLine === false) return;
        const delay = Math.min(1000 * 2 ** state.retryAttempt, 30_000);
        state.retryAttempt = Math.min(state.retryAttempt + 1, 5);
        state.retryTimer = window.setTimeout(() => {
            state.retryTimer = null;
            startConnection();
        }, delay);
    }

    function startConnection() {
        if (!state || state.closed || state.startPromise
            || connection.state !== signalR.HubConnectionState.Disconnected
            || navigator.onLine === false) return;
        setConnectionStatus('reconnecting');
        state.startPromise = connection.start()
            .then(() => {
                if (state.closed) return;
                if (state.hasConnected) {
                    connection.invoke('RequestSidebarCounters').catch(() => {});
                }
                state.hasConnected = true;
                state.retryAttempt = 0;
                setConnectionStatus('connected');
            })
            .catch(() => {
                if (state.closed) return;
                setConnectionStatus(navigator.onLine === false ? 'offline' : 'reconnecting');
                scheduleReconnect();
            })
            .finally(() => { state.startPromise = null; });
    }
    let unreadCountRevision = 0;
    const actionableCountKey = actionableCountQueryKey(getSession());

    // New notifications (two event names exist on the Backend) → deduplicated surface.
    connection.on('ReceiveNotification', surface);
    connection.on('NotificationReceived', surface);

    // Read/unread state sync across tabs and devices (never re-toasts).
    connection.on('NotificationRead', refreshLists);
    connection.on('NotificationUnread', refreshLists);
    connection.on('NotificationsMarkedAllRead', refreshLists);
    connection.on('UnreadCountChanged', (nextCount) => {
        if (typeof nextCount === 'number' && Number.isFinite(nextCount)) {
            const revision = ++unreadCountRevision;
            // An initial HTTP response must not overwrite a newer hub count.
            queryClient.cancelQueries({ queryKey: notificationKeys.unreadCount })
                .then(() => { if (!state?.closed && revision === unreadCountRevision) patchCachedUnreadCount(() => nextCount); })
                .catch(() => {});
        }
    });

    connection.on('ActionableCountChanged', (nextCount) => {
        if (typeof nextCount === 'number' && Number.isFinite(nextCount)) {
            if (state?.closed) return;
            recordActionableCountUpdate(actionableCountKey);
            patchCachedActionableCount(actionableCountKey, () => nextCount);
        }
    });

    // Authoritative sidebar counter & workflow lifecycle sync signal from backend.
    // Immediately reconciles actionable notifications, counts, and open admin/mentor queues across all tabs & admins.
    connection.on('SidebarCountersChanged', (payload) => {
        const session = getSession();
        if (payload?.snapshot && session?.userId && session?.role) {
            applySidebarCounterSnapshot(queryClient, session.userId, normalizeRole(session.role), payload.snapshot);
        }
        // NotificationReceived and the pushed count events reconcile notification data.
        // A sidebar-only change must not refetch the notification list and both counters.
        // Session start/end no longer creates a notification, so use the existing
        // lifecycle sync event to refresh the same class and schedule queries.
        const reason = String(payload?.reason ?? payload?.Reason ?? '').toLowerCase();
        if (reason === 'homework_submitted'
            && String(getSession()?.role || '').toLowerCase() === 'learner') {
            syncHomeworkNotificationState();
        }
        if (reason === 'class_session_lifecycle') {
            for (const key of resolveInvalidationKeysForNotification({ type: 'CohortLifecycle', linkUrl: '/my-courses' })) {
                queryClient.invalidateQueries({ queryKey: key });
            }
            queryClient.invalidateQueries({ queryKey: ['session-detail-capability'] });
            queryClient.invalidateQueries({ queryKey: ['mentor-overview-cohorts'] });
        }
    });
    // The sidebar snapshot is applied directly above; no HTTP refetch is needed.

    connection.onreconnecting(() => {
        if (state?.closed) return;
        setConnectionStatus(typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'reconnecting');
    });

    connection.onclose(() => {
        if (state?.closed) return;
        setConnectionStatus(typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'reconnecting');
        scheduleReconnect();
    });

    // The hub pushes authoritative counts in OnConnectedAsync after every reconnect.
    connection.onreconnected(() => {
        if (state?.closed) return;
        setConnectionStatus('connected');
        refreshLists();
        connection.invoke('RequestSidebarCounters').catch(() => {});
    });

    // Multi-tab BroadcastChannel + storage fallback listener
    const handleCrossTab = (msg) => {
        const curUserId = getSession()?.userId;
        if (!msg || !curUserId || String(msg.userId) !== String(curUserId)) return;
        refreshLists();
        if (connection.state !== signalR.HubConnectionState.Connected) {
            queryClient.invalidateQueries({ queryKey: notificationKeys.unreadCount });
            queryClient.invalidateQueries({ queryKey: notificationKeys.actionableCount });
        }
    };

    let channel = null;
    if (typeof BroadcastChannel !== 'undefined') {
        try {
            channel = new BroadcastChannel(NOTIFICATION_SYNC_CHANNEL);
            channel.onmessage = (event) => handleCrossTab(event.data);
        } catch {
            channel = null;
        }
    }

    const onStorage = (event) => {
        if (event.key !== NOTIFICATION_SYNC_STORAGE_KEY || !event.newValue) return;
        try {
            handleCrossTab(JSON.parse(event.newValue));
        } catch {
            // ignore malformed payload
        }
    };

    const onOffline = () => {
        if (state?.retryTimer) window.clearTimeout(state.retryTimer);
        if (state) state.retryTimer = null;
        setConnectionStatus('offline');
    };
    const onOnline = () => {
        if (state?.closed) return;
        if (connection.state === signalR.HubConnectionState.Disconnected) {
            if (state.retryTimer) window.clearTimeout(state.retryTimer);
            state.retryTimer = null;
            startConnection();
        } else if (connection.state === signalR.HubConnectionState.Connected) {
            setConnectionStatus('connected');
            connection.invoke('RequestSync').catch(() => {});
            connection.invoke('RequestSidebarCounters').catch(() => {});
        }
    };

    const onSidebarSyncRequest = () => {
        if (!state?.closed && connection.state === signalR.HubConnectionState.Connected) {
            connection.invoke('RequestSidebarCounters').catch(() => {});
        }
    };

    // A visible tab reconnects promptly; active notification lists reconcile on return.
    let lastVisibleSyncAt = Date.now();
    const onVisibility = () => {
        if (document.visibilityState !== 'visible' || state?.closed) return;
        if (connection.state === signalR.HubConnectionState.Disconnected) {
            if (state.retryTimer) window.clearTimeout(state.retryTimer);
            state.retryTimer = null;
            startConnection();
        }
        if (Date.now() - lastVisibleSyncAt >= 30_000) {
            lastVisibleSyncAt = Date.now();
            refreshLists();
        }
    };

    window.addEventListener('storage', onStorage);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener(SIDEBAR_COUNTER_SYNC_EVENT, onSidebarSyncRequest);
    document.addEventListener('visibilitychange', onVisibility);

    state = {
        ownerKey,
        connection,
        refs: 1,
        retryTimer: null,
        retryAttempt: 0,
        hasConnected: false,
        startPromise: null,
        closed: false,
        channel,
        onStorage,
        onOnline,
        onOffline,
        onSidebarSyncRequest,
        onVisibility,
    };

    setConnectionStatus(typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'reconnecting');
    shared = state;
    startConnection();
    return state;
}

function releaseConnection(state) {
    if (!state || shared !== state) return;
    state.refs -= 1;
    if (state.refs > 0) return;
    shared = null;
    setConnectionStatus('idle');
    teardownShared(state);
}

function subscribeConnectionStatus(listener) {
    statusListeners.add(listener);
    return () => { statusListeners.delete(listener); };
}

function getConnectionStatusSnapshot() {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'offline';
    return currentConnectionStatus;
}

export function useNotificationConnectionStatus() {
    return useSyncExternalStore(
        subscribeConnectionStatus,
        getConnectionStatusSnapshot,
        () => 'idle',
    );
}

export function useNotificationSignalR() {
    const session = getSession();
    const userId = session?.userId ?? null;
    const role = session?.role ?? '';
    const token = session?.accessToken ?? '';
    const isPreview = Boolean(session?.isPreview);

    useEffect(() => {
        if (!token || isPreview || !userId) {
            // Ensure previous user's connection is cleaned up on logout
            if (shared) {
                const previous = shared;
                shared = null;
                shouldSurface = createNotificationDeduper();
                setConnectionStatus('idle');
                teardownShared(previous);
            }
            return undefined;
        }
        const ownerKey = `${userId}:${role}:${token.slice(-12)}`;
        const state = acquireConnection(ownerKey);
        return () => releaseConnection(state);
    }, [isPreview, role, token, userId]);
}
