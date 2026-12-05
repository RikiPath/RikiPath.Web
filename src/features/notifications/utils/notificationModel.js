// Pure semantic classification, actionability, echo suppression, and centralized
// smart deep-link resolution for RikiPath Global Notification System (unit-tested in Node).

import { notificationDestination } from './notificationDedupe.js';

const ROLE_HOMES = Object.freeze({
  Admin: '/admin/dashboard/',
  Mentor: '/mentor-overview/',
  ContentAuthor: '/author-dashboard/',
  Learner: '/app/',
});

const ROLE_PREFIXES = Object.freeze({
  Admin: ['/admin/'],
  Mentor: ['/mentor-', '/mentor/', '/work-schedule', '/meeting/'],
  ContentAuthor: ['/author-', '/cms-studio', '/lesson-cms', '/vocabulary-editor', '/kanji-editor', '/manual-content', '/bulk-import', '/content-', '/exam-builder', '/question-bank', '/srs-templates'],
  Learner: ['/app', '/dashboard', '/daily-srs', '/homework', '/my-courses', '/cohorts', '/study-courses', '/calendar', '/mock-test', '/practice-sets', '/roadmap', '/lesson', '/kanji', '/notebook', '/profile', '/account-profile', '/payment', '/meeting/'],
});

const SHARED_ROUTES = ['/profile', '/account-profile', '/settings', '/notifications', '/meeting/', '/meeting-room', '/consultation-room'];

function normalizeRoleKey(role) {
  const raw = String(role || '').trim().toLowerCase();
  if (raw === 'admin' || raw === 'administrator') return 'Admin';
  if (raw === 'mentor' || raw === 'consultant' || raw === 'teacher') return 'Mentor';
  if (raw === 'contentauthor' || raw === 'content_author' || raw === 'author' || raw === 'contentmanager') return 'ContentAuthor';
  return 'Learner';
}

export function roleHomeFor(role) {
  return ROLE_HOMES[normalizeRoleKey(role)] || '/dashboard/';
}

/**
 * Canonical 7-color semantic style registry aligned with Sakura Design System (Light + Dark tokens).
 * Keeps notification title & body neutral for readability while synchronizing icon, icon frame,
 * unread row tint, hover state, badge, and unread dot indicator.
 */
export const NOTIFICATION_CATEGORY_STYLES = Object.freeze({
  success: {
    category: 'success',
    iconName: 'check-circle',
    label: 'Thành công',
    toastTone: 'success',
    iconBoxClass:
      'border-[var(--rp-notif-success-icon-border)] bg-[var(--rp-notif-success-icon-bg)] text-[var(--rp-notif-success-icon-fg)]',
    badgeClass:
      'border-[var(--rp-notif-success-badge-border)] bg-[var(--rp-notif-success-badge-bg)] text-[var(--rp-notif-success-badge-fg)]',
    dotClass: 'bg-[var(--rp-notif-success-dot)]',
    unreadBgClass:
      'bg-[var(--rp-notif-success-bg)] hover:bg-[var(--rp-notif-success-hover)]',
    readHoverClass: 'hover:bg-[var(--rp-notif-success-hover)]/55',
  },
  warning: {
    category: 'warning',
    iconName: 'alert-triangle',
    label: 'Cần xử lý',
    toastTone: 'warning',
    iconBoxClass:
      'border-[var(--rp-notif-warning-icon-border)] bg-[var(--rp-notif-warning-icon-bg)] text-[var(--rp-notif-warning-icon-fg)]',
    badgeClass:
      'border-[var(--rp-notif-warning-badge-border)] bg-[var(--rp-notif-warning-badge-bg)] text-[var(--rp-notif-warning-badge-fg)]',
    dotClass: 'bg-[var(--rp-notif-warning-dot)]',
    unreadBgClass:
      'bg-[var(--rp-notif-warning-bg)] hover:bg-[var(--rp-notif-warning-hover)]',
    readHoverClass: 'hover:bg-[var(--rp-notif-warning-hover)]/55',
  },
  changes: {
    category: 'changes',
    iconName: 'alert-triangle',
    label: 'Cần bổ sung',
    toastTone: 'warning',
    iconBoxClass:
      'border-[var(--rp-notif-changes-icon-border)] bg-[var(--rp-notif-changes-icon-bg)] text-[var(--rp-notif-changes-icon-fg)]',
    badgeClass:
      'border-[var(--rp-notif-changes-badge-border)] bg-[var(--rp-notif-changes-badge-bg)] text-[var(--rp-notif-changes-badge-fg)]',
    dotClass: 'bg-[var(--rp-notif-changes-dot)]',
    unreadBgClass:
      'bg-[var(--rp-notif-changes-bg)] hover:bg-[var(--rp-notif-changes-hover)]',
    readHoverClass: 'hover:bg-[var(--rp-notif-changes-hover)]/55',
  },
  sakura: {
    category: 'sakura',
    iconName: 'calendar-clock',
    label: 'Lịch học sắp tới',
    toastTone: 'info',
    iconBoxClass:
      'border-[var(--rp-notif-sakura-icon-border)] bg-[var(--rp-notif-sakura-icon-bg)] text-[var(--rp-notif-sakura-icon-fg)]',
    badgeClass:
      'border-[var(--rp-notif-sakura-badge-border)] bg-[var(--rp-notif-sakura-badge-bg)] text-[var(--rp-notif-sakura-badge-fg)]',
    dotClass: 'bg-[var(--rp-notif-sakura-dot)]',
    unreadBgClass:
      'bg-[var(--rp-notif-sakura-bg)] hover:bg-[var(--rp-notif-sakura-hover)]',
    readHoverClass: 'hover:bg-[var(--rp-notif-sakura-hover)]/55',
  },
  info: {
    category: 'info',
    iconName: 'info',
    label: 'Cập nhật',
    toastTone: 'info',
    iconBoxClass:
      'border-[var(--rp-notif-info-icon-border)] bg-[var(--rp-notif-info-icon-bg)] text-[var(--rp-notif-info-icon-fg)]',
    badgeClass:
      'border-[var(--rp-notif-info-badge-border)] bg-[var(--rp-notif-info-badge-bg)] text-[var(--rp-notif-info-badge-fg)]',
    dotClass: 'bg-[var(--rp-notif-info-dot)]',
    unreadBgClass:
      'bg-[var(--rp-notif-info-bg)] hover:bg-[var(--rp-notif-info-hover)]',
    readHoverClass: 'hover:bg-[var(--rp-notif-info-hover)]/55',
  },
  danger: {
    category: 'danger',
    iconName: 'x-circle',
    label: 'Từ chối / Hủy',
    toastTone: 'error',
    iconBoxClass:
      'border-[var(--rp-notif-danger-icon-border)] bg-[var(--rp-notif-danger-icon-bg)] text-[var(--rp-notif-danger-icon-fg)]',
    badgeClass:
      'border-[var(--rp-notif-danger-badge-border)] bg-[var(--rp-notif-danger-badge-bg)] text-[var(--rp-notif-danger-badge-fg)]',
    dotClass: 'bg-[var(--rp-notif-danger-dot)]',
    unreadBgClass:
      'bg-[var(--rp-notif-danger-bg)] hover:bg-[var(--rp-notif-danger-hover)]',
    readHoverClass: 'hover:bg-[var(--rp-notif-danger-hover)]/55',
  },
  neutral: {
    category: 'neutral',
    iconName: 'bell',
    label: 'Thông báo',
    toastTone: 'info',
    iconBoxClass:
      'border-[var(--rp-notif-neutral-icon-border)] bg-[var(--rp-notif-neutral-icon-bg)] text-[var(--rp-notif-neutral-icon-fg)]',
    badgeClass:
      'border-[var(--rp-notif-neutral-badge-border)] bg-[var(--rp-notif-neutral-badge-bg)] text-[var(--rp-notif-neutral-badge-fg)]',
    dotClass: 'bg-[var(--rp-notif-neutral-dot)]',
    unreadBgClass:
      'bg-[var(--rp-notif-neutral-bg)] hover:bg-[var(--rp-notif-neutral-hover)]',
    readHoverClass: 'hover:bg-[var(--rp-notif-neutral-hover)]/55',
  },
});

function normalizeCategoryKey(raw) {
  const key = String(raw || '').trim().toLowerCase();
  if (key === 'error') return 'danger';
  if (key === 'orange') return 'changes';
  if (key in NOTIFICATION_CATEGORY_STYLES) return key;
  return '';
}

function buildClassifiedMeta(categoryKey, actionRequired, iconOverride = null, statusBadge = null) {
  const base = NOTIFICATION_CATEGORY_STYLES[categoryKey] || NOTIFICATION_CATEGORY_STYLES.info;
  return {
    ...base,
    iconName: iconOverride || base.iconName,
    actionRequired: Boolean(actionRequired),
    statusBadge,
  };
}

function buildStatusBadge(actionStatus, entityStatusLabel, categoryKey) {
  const normalizedAction = String(actionStatus || '').trim().toLowerCase();
  if (!normalizedAction || normalizedAction === 'none') return null;

  const style = NOTIFICATION_CATEGORY_STYLES[categoryKey] || NOTIFICATION_CATEGORY_STYLES.neutral;
  const fallbackLabel =
    normalizedAction === 'pending'
      ? 'Chờ xử lý'
      : normalizedAction === 'unavailable'
        ? 'Không còn khả dụng'
        : 'Đã xử lý';

  return {
    label: entityStatusLabel || fallbackLabel,
    category: style.category,
    badgeClass: style.badgeClass,
    actionStatus: normalizedAction,
  };
}

function resolveWarningIcon(type, link, text) {
  if (
    type === 'content_approval_pending'
    || link.startsWith('/admin/mentor-schedules')
    || link.startsWith('/admin/mentor-verifications')
    || link.startsWith('/admin/content-review')
    || link.startsWith('/admin/mentor-requests')
    || /chờ xét duyệt|chờ duyệt|cần xem xét|cần kiểm duyệt|yêu cầu duyệt/.test(text)
  ) {
    return 'clipboard-list';
  }
  return 'alert-triangle';
}

/** Retired per-session notices remain in audit history but never enter the center. */
export function isRetiredSessionNotification(item) {
  const type = String(item?.type || '').trim().toLowerCase();
  const title = String(item?.title || '').trim().toLowerCase();
  return ['sessionstarted', 'sessioncompleted', 'nextsessionopened'].includes(type)
    || ['buổi học đã bắt đầu', 'buổi học đã hoàn thành', 'buổi học tiếp theo đã mở']
      .some((prefix) => title.startsWith(prefix));
}

function isHomeworkAssignmentNotice(item) {
  if (String(item?.type || '').trim().toLowerCase() !== 'homework') return false;
  const entityStatus = String(item?.entityStatus || '').trim().toLowerCase();
  const link = String(item?.linkUrl || '').trim();
  return entityStatus === 'assigned' || /[?&]assignmentGroupKey=/i.test(link);
}

/**
 * Classifies any notification into the 7 standardized semantic categories:
 * - success (emerald — approved, enrolled, opened enrollment, completed)
 * - warning (amber yellow — pending review, homework to grade/submit, SRS due)
 * - changes (orange — needs revision / additional info, partial rework, operational blocker)
 * - sakura (sakura pink — opened class workspace, upcoming class/teaching reminders)
 * - info (sky blue — system info, operational updates, rescheduled)
 * - danger (red — rejected, cancelled, failed, critical security alert)
 * - neutral (slate gray — resolved work items, unavailable targets, neutral system notifications)
 *
 * Prioritizes authoritative Backend semanticCategory + actionRequired when present,
 * falling back cleanly to structured Type/LinkUrl/context classification.
 */
export function classifyNotification(item) {
  const type = String(item?.type || '').trim().toLowerCase();
  const title = String(item?.title || '').trim().toLowerCase();
  const message = String(item?.message || '').trim().toLowerCase();
  const link = String(item?.linkUrl || '').trim().toLowerCase();
  const text = `${title} ${message}`;

  // Transfer workflow notifications are historical records; the workflow is retired.
  if (type === 'cohorttransfer') {
    return buildClassifiedMeta('neutral', false, 'bell', buildStatusBadge('unavailable', 'Không còn khả dụng', 'neutral'));
  }

  const rawActionStatus = String(item?.actionStatus || '').trim().toLowerCase();
  const isUnavailable = item?.entityExists === false || rawActionStatus === 'unavailable';
  if (isUnavailable) {
    const statusBadge = buildStatusBadge('unavailable', item?.entityStatusLabel || 'Không còn khả dụng', 'neutral');
    return buildClassifiedMeta('neutral', false, 'bell', statusBadge);
  }

  // Homework assignment notices always represent work the learner may need to do.
  // Keep that meaning even when an older API response still carries success styling.
  if (isHomeworkAssignmentNotice(item)) {
    const pending = rawActionStatus !== 'resolved';
    const category = pending ? 'sakura' : 'neutral';
    const statusBadge = buildStatusBadge(
      pending ? 'pending' : 'resolved',
      item?.entityStatusLabel || (pending ? 'Cần nộp bài' : 'Đã xử lý'),
      category,
    );
    return buildClassifiedMeta(category, pending, 'clipboard-list', statusBadge);
  }

  // New in-class quiz: Sakura "work to do" presentation (never success green); it is informational and is
  // not counted as an actionable task (completed/overdue quizzes must never inflate the badge).
  if (type === 'classquiz') {
    return buildClassifiedMeta('sakura', false, 'clipboard-check');
  }

  // JLPT retake support: green only once approved, red when rejected; plan notices are Sakura info.
  if (type === 'retakesupportapproved') return buildClassifiedMeta('success', false, 'clipboard-check');
  if (type === 'retakesupportrejected') return buildClassifiedMeta('danger', false, 'clipboard-check');
  if (type === 'retakesupportplanrequired') return buildClassifiedMeta('sakura', true, 'clipboard-list');
  if (type === 'retakesupportplanpublished') return buildClassifiedMeta('sakura', false, 'clipboard-list');

  // Open-class and upcoming-session notices share Sakura presentation, including
  // legacy servers that still send an info/neutral semantic category.
  const isSakuraClassNotice = ['cohortopened', 'sessionreminder', 'classreminder',
    'teachingreminder', 'schedulereminder', 'coursesessionreminder'].includes(type);
  const serverCategory = normalizeCategoryKey(item?.semanticCategory);
  const backendCategory = isSakuraClassNotice && rawActionStatus !== 'resolved'
    ? 'sakura' : serverCategory;
  if (backendCategory) {
    const hasBackendActionFlag = typeof item?.actionRequired === 'boolean';
    const actionRequired = hasBackendActionFlag
      ? item.actionRequired
      : (serverCategory === 'warning' || serverCategory === 'changes');
    // Never render amber/orange warning styling for already-resolved work items.
    const effectiveCategory = rawActionStatus === 'resolved' && (backendCategory === 'warning' || backendCategory === 'changes')
      ? 'neutral'
      : backendCategory;
    const iconOverride = effectiveCategory === 'warning' ? resolveWarningIcon(type, link, text) : null;
    const statusBadge = buildStatusBadge(rawActionStatus, item?.entityStatusLabel, effectiveCategory);
    return buildClassifiedMeta(effectiveCategory, actionRequired, iconOverride, statusBadge);
  }

  // Fallback classification when backend metadata is absent (legacy / synthetic items)
  // 1. Self-action echoes
  if (isSelfActionEchoNotification(item)) {
    return buildClassifiedMeta('info', false);
  }

  // 2. Upcoming class / teaching schedule reminders -> Sakura Pink
  if (
    type === 'sessionreminder'
    || type === 'classreminder'
    || type === 'teachingreminder'
    || type === 'schedulereminder'
    || type === 'coursesessionreminder'
    || /buổi học sắp diễn ra|lịch dạy sắp diễn ra|sắp bắt đầu buổi học/.test(title)
    || (type === 'mentorbooking' && title.includes('lịch tư vấn mới'))
  ) {
    return buildClassifiedMeta('sakura', false);
  }

  // 3. Revision / Additional info / Operational blocker -> Orange Changes
  if (
    type.includes('changesrequested')
    || type === 'cohortpaymentreconciliation'
    || (type === 'content_rejected_partial' && !message.includes('đã duyệt 0/'))
    || /cần bổ sung|yêu cầu bổ sung|cần đối soát|cần chỉnh sửa/.test(text)
  ) {
    return buildClassifiedMeta('changes', true);
  }

  // 4. Error / Rejected / Cancelled / Security Warning -> Danger Red
  if (
    type.includes('reject')
    || type.includes('fail')
    || type.includes('cancel')
    || type === 'content_rejected_partial'
    || (type === 'cohortlifecycle' && /hủy|thất bại/.test(title))
    || /bị từ chối|chưa được phê duyệt|từ chối|đã hủy|hủy tự động|thất bại|không được chấp thuận|chưa được chấp thuận|bác bỏ|cảnh báo nghiêm trọng/.test(text)
  ) {
    return buildClassifiedMeta('danger', false);
  }

  // 5. Success -> Emerald (enrollment confirmed, approved, graded, completed, refunded)
  if (
    type === 'content_approved_all'
    || type === 'courseenrollment'
    || type === 'cohortenrollment'
    || type === 'enrollment'
    || type === 'paymentrefund'
    || type.includes('approved')
    || type.includes('payment_success')
    || type.includes('completed')
    || (type === 'cohortlifecycle' && /mở tuyển sinh|hoàn thành|hoàn tất/.test(title) && !link.startsWith('/admin/'))
    || /lớp học của bạn đã mở|lớp của bạn đã sẵn sàng|đã được phê duyệt|đã được duyệt|phê duyệt thành công|mở tuyển sinh|ghi danh thành công|đặt lịch tư vấn thành công|thanh toán thành công|đã chấm bài|đã hoàn thành|xác minh thành công|đăng ký lớp thành công/.test(text)
  ) {
    return buildClassifiedMeta('success', false);
  }

  // 6. Waiting / Actionable / Deadline / SRS / Complaints -> Warning Amber
  if (
    type === 'srsreminder'
    || type === 'content_approval_pending'
    || type === 'cohortcomplaint'
    || type === 'paymentreview'
    || type.includes('reminder')
    || (type === 'mentorverification' && /chờ duyệt|chờ xét duyệt|gửi lại xét duyệt/.test(text))
    || (type === 'mentorschedule' && link.startsWith('/admin/'))
    || (type === 'cohortschedulerequest' && link.startsWith('/admin/') && !/đã dời lịch|đã được hủy/.test(title))
    || (type === 'courseschedulerequest' && link.startsWith('/admin/'))
    || /sắp đến hạn|đến hạn|chờ xét duyệt|chờ duyệt|cần xem xét|cần kiểm duyệt|khiếu nại|yêu cầu điều chỉnh/.test(text)
  ) {
    return buildClassifiedMeta('warning', true, resolveWarningIcon(type, link, text));
  }

  // 7. Neutral general system messages -> Neutral Gray
  if (type === 'systemneutral' || type === 'general' || type === 'system') {
    return buildClassifiedMeta('neutral', false);
  }

  // 8. Operational updates / rescheduled / system info -> Sky Info
  return buildClassifiedMeta('info', false);
}

/**
 * Determines whether a notification belongs in the "Cần xử lý" filter tab.
 * Intentionally independent of `item.isRead`:
 * - Marking read / "Đọc tất cả" does NOT resolve open work items.
 * - Resolved DB items disappear from "Cần xử lý" even if still unread.
 */
export function isNotificationActionable(item) {
  if (!item || isRetiredSessionNotification(item)) return false;
  if (String(item.type || '').trim().toLowerCase() === 'cohorttransfer') return false;
  if (isHomeworkAssignmentNotice(item)) {
    return classifyNotification(item).actionRequired;
  }
  if (typeof item.actionRequired === 'boolean') return item.actionRequired;
  const cls = classifyNotification(item);
  return Boolean(cls.actionRequired);
}

/**
 * Identifies self-action echo notifications that merely repeat an action just performed
 * by the current user (preventing duplicate toasts or misclassified warnings).
 */
export function isSelfActionEchoNotification(item) {
  const title = String(item?.title || '').trim().toLowerCase();
  return (
    title === 'đã gửi đề xuất mở lớp jlpt'
    || title.startsWith('đã gửi đề xuất mở lớp')
    || title.startsWith('đã gửi lại đề xuất mở lớp')
    || title === 'hồ sơ giáo viên đã được xử lý'
    || title === 'hồ sơ cố vấn đã được xử lý'
  );
}

/**
 * Centralized Smart Notification Navigation Resolver.
 * Validates internal-only routing (anti open-redirect), normalizes legacy paths & query params,
 * enforces role authorization, and returns structured deep-link metadata + safe fallback.
 */
export function resolveNotificationNavigation(item, currentRole = null) {
  const roleKey = normalizeRoleKey(currentRole);
  const fallbackUrl = roleHomeFor(roleKey);
  const rawUrl = String(item?.linkUrl || '').trim();

  if (String(item?.type || '').trim().toLowerCase() === 'cohorttransfer') {
    const url = roleKey === 'Admin'
      ? '/admin/study-courses/?section=cohorts'
      : roleKey === 'Mentor'
        ? '/mentor-study-courses/'
        : '/my-courses/';
    return {
      url,
      allowed: true,
      unavailable: false,
      fallbackUrl,
      entityType: 'CohortTransfer',
      entityId: item?.entityId != null ? String(item.entityId) : null,
      reason: '',
    };
  }

  const rawActionStatus = String(item?.actionStatus || '').trim().toLowerCase();
  if (item?.entityExists === false || rawActionStatus === 'unavailable') {
    return {
      url: '',
      allowed: false,
      unavailable: true,
      fallbackUrl,
      entityType: item?.entityType ?? null,
      entityId: item?.entityId != null ? String(item.entityId) : null,
      reason: 'Đối tượng của thông báo này không còn tồn tại hoặc đã bị gỡ.',
    };
  }

  if (!rawUrl) {
    return {
      url: '',
      allowed: false,
      fallbackUrl,
      entityType: null,
      entityId: null,
      reason: '',
    };
  }

  // Strictly block external URLs, protocol-relative URLs, javascript:, data:, etc.
  if (!rawUrl.startsWith('/') || rawUrl.startsWith('//') || /^[a-z]+:/i.test(rawUrl)) {
    return {
      url: '',
      allowed: false,
      fallbackUrl,
      entityType: null,
      entityId: null,
      reason: 'Liên kết thông báo không hợp lệ.',
    };
  }

  let resolved = notificationDestination(rawUrl);
  if (!resolved) {
    return {
      url: '',
      allowed: false,
      fallbackUrl,
      entityType: null,
      entityId: null,
      reason: 'Thông tin này không còn khả dụng hoặc đã được cập nhật.',
    };
  }

  // Canonicalize Admin Mentor Schedules deep link to cohort assignment
  const [rawPath, rawQuery = ''] = resolved.split('?');
  let normalizedPath = rawPath.endsWith('/') ? rawPath : `${rawPath}/`;
  const params = new URLSearchParams(rawQuery);
  if (normalizedPath === '/admin/mentor-schedules/' || normalizedPath === '/admin/mentor-template/') {
    normalizedPath = '/admin/cohorts/create/';
    params.delete('tab');
  } else if (normalizedPath === '/admin/slot-review/') {
    normalizedPath = '/admin/schedule-requests/';
  } else if (normalizedPath === '/mentor-shift-schedule/' || normalizedPath === '/mentor-availability/') {
    normalizedPath = '/work-schedule/';
  }

  // Normalize query string cleanly
  const qs = params.toString();
  resolved = qs ? `${normalizedPath}?${qs}` : normalizedPath;

  // Enforce role access boundary (never redirect cross-role into forbidden pages)
  if (currentRole) {
    const isShared = SHARED_ROUTES.some((prefix) => normalizedPath.startsWith(prefix));
    const isAdminRoute = normalizedPath.startsWith('/admin/');
    const isAuthorRoute = ROLE_PREFIXES.ContentAuthor.some((prefix) => normalizedPath.startsWith(prefix));
    const isMentorOnlyRoute = normalizedPath.startsWith('/mentor-')
      || normalizedPath.startsWith('/mentor/')
      || normalizedPath.startsWith('/work-schedule');

    if (isAdminRoute && roleKey !== 'Admin') {
      return {
        url: '',
        allowed: false,
        fallbackUrl,
        entityType: null,
        entityId: null,
        reason: 'Thông tin này không thuộc quyền truy cập của tài khoản hiện tại.',
      };
    }
    if (isAuthorRoute && roleKey !== 'ContentAuthor' && roleKey !== 'Admin' && !isShared) {
      return {
        url: '',
        allowed: false,
        fallbackUrl,
        entityType: null,
        entityId: null,
        reason: 'Thông tin này không thuộc quyền truy cập của tài khoản hiện tại.',
      };
    }
    if (isMentorOnlyRoute && roleKey !== 'Mentor' && roleKey !== 'Admin' && !isShared) {
      return {
        url: '',
        allowed: false,
        fallbackUrl,
        entityType: null,
        entityId: null,
        reason: 'Thông tin này không thuộc quyền truy cập của tài khoản hiện tại.',
      };
    }
  }

  // Extract structured entity metadata for highlighting / analytics
  let entityType = null;
  let entityId = null;
  if (params.get('proposalId')) {
    entityType = 'TeachingProposal';
    entityId = params.get('proposalId');
  } else if (params.get('mentorId')) {
    entityType = 'MentorVerification';
    entityId = params.get('mentorId');
  } else if (params.get('cohortId')) {
    entityType = 'Cohort';
    entityId = params.get('cohortId');
  } else if (params.get('complaintId')) {
    entityType = 'Complaint';
    entityId = params.get('complaintId');
  } else {
    const cohortMatch = normalizedPath.match(/^\/(?:mentor-study-courses|study-courses|my-courses)\/(\d+)\/$/);
    if (cohortMatch) {
      entityType = 'Cohort';
      entityId = cohortMatch[1];
    }
  }

  return {
    url: resolved,
    allowed: true,
    unavailable: false,
    isResolved: rawActionStatus === 'resolved',
    actionStatus: rawActionStatus || null,
    fallbackUrl,
    entityType: item?.entityType || entityType,
    entityId: item?.entityId != null ? String(item.entityId) : entityId,
    reason: '',
  };
}

/**
 * Returns selective TanStack Query keys to invalidate for a given incoming realtime notification
 * so business screens, Global Calendar, and queues update in real time without refetching the entire app.
 */
export function resolveInvalidationKeysForNotification(item) {
  const type = String(item?.type || '').trim().toLowerCase();
  // Query parameters such as ?cohortId=5 describe navigation, not a cohort mutation.
  const path = String(item?.linkUrl || '').trim().toLowerCase().split(/[?#]/, 1)[0];
  const keys = [];

  if (type === 'classquiz') {
    return [['class-quiz'], ['course-competency'], ['learner-cohort-workspace', 'homeworks']];
  }

  if (type.startsWith('retakesupport')) {
    return [['learner-cohort-workspace'], ['mentor-class-workspace'], ['admin-retake-support']];
  }

  if (type === 'homework' || path.startsWith('/homework') || path.startsWith('/mentor-homework')
    || path.startsWith('/mentor-grading')) {
    return [
      ['homework-hub'], ['learner-cohort-workspace', 'homeworks'],
      ['mentor-overview-homework'], ['learner', 'analytics-feed', 'homework'],
      ['workspace-calendar', 'homeworks'], ['workspace-calendar', 'mentor-homework'],
      ['course-competency'],
    ];
  }

  if (type === 'cohortcomplaint' || type === 'cohortcomplaintdecision' || path.includes('complaints')) {
    return [['admin-cohort-complaints'], ['mentor-complaints'], ['learner-complaints']];
  }

  if (
    type === 'mentorschedule'
    || type.includes('attendance')
    || type.includes('meeting')
    || path.includes('mentor-schedules')
    || path.includes('mentor-shift-schedule')
    || path.includes('mentor-proposal-history')
    || path.includes('mentor-requests')
    || path.includes('work-schedule')
  ) {
    keys.push(
      ['workspace-calendar', 'courses'],
      ['workspace-calendar', 'mentor-cohorts'],
      ['admin-dashboard'],
      ['mentor-teaching-proposals-context'],
      ['my-mentor-schedule'],
      ['my-availability-slots'],
      ['mentor-scheduling-cohorts'],
      ['mentor-scheduling-courses'],
      ['mentor-work-schedule-cohorts'],
      ['mentor-work-schedule-courses'],
      ['admin-teaching-proposals'],
      ['admin-pending-slots'],
      ['admin-mentor-slots'],
      ['admin-mentor-calendar'],
      ['course-competency'],
    );
  }

  if (type === 'mentorverification' || type === 'mentorverificationresult' || path.includes('mentor-verifications') || path.includes('mentor-profile')) {
    keys.push(['admin-mentor-verifications'], ['admin-mentors'], ['mentor-profile'], ['admin-dashboard']);
  }

  if (type === 'cohortschedulerequest' || type === 'courseschedulerequest' || path.includes('schedule-requests')) {
    keys.push(['admin-cohort-schedule-requests'], ['admin-course-schedule-requests'], ['admin-cohorts'], ['workspace-calendar', 'change-requests']);
  }

  if (type === 'paymentreview' || type === 'cohortpaymentreconciliation' || path.includes('/admin/payments')) {
    keys.push(['admin-payments'], ['admin-cohorts'], ['admin-dashboard']);
  }

  if (type === 'srsreminder' || path.startsWith('/daily-srs')) {
    keys.push(['srs-summary'], ['srs-queue'], ['srs-calendar']);
  }

  if (type.startsWith('content_') || path.includes('content-review') || path.includes('author-dashboard')) {
    keys.push(['content-approvals'], ['author-dashboard'], ['admin-dashboard']);
  }

  if (
    path.includes('study-courses')
    || path.includes('my-courses')
    || path.includes('/cohorts')
    || type === 'cohortlifecycle'
    || type.includes('enrollment')
    || type === 'cohortpayment'
  ) {
    keys.push(
      ['learner-cohort-workspace'],
      ['admin-cohorts'],
      ['mentor-cohorts'],
      ['learner-courses-summary'],
      ['workspace-calendar', 'courses'],
      ['workspace-calendar', 'mentor-cohorts'],
      ['course-competency'],
    );
  }

  return [...new Map(keys.map((key) => [JSON.stringify(key), key])).values()];
}
