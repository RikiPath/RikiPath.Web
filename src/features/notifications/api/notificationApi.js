import { api } from '@/api/client.js';

export async function getNotifications(params, { signal } = {}) {
    const res = await api.get('/Notification', { params, signal });
    return res?.result ?? res;
}

export async function getUnreadNotificationCount({ signal } = {}) {
    const res = await api.get('/Notification/unread-count', { signal });
    return res?.result ?? res;
}

export async function getActionableNotificationCount({ signal } = {}) {
    const res = await api.get('/Notification/actionable-count', { signal });
    return res?.result ?? res;
}

export async function markNotificationAsRead(id) {
    const res = await api.patch(`/Notification/${id}/read`);
    return res?.result ?? res;
}

export async function markNotificationAsUnread(id) {
    const res = await api.patch(`/Notification/${id}/unread`);
    return res?.result ?? res;
}

export async function markAllNotificationsAsRead() {
    const res = await api.patch('/Notification/mark-all-read');
    return res?.result ?? res;
}
