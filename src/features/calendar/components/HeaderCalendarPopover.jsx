import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BellRing,
  BookCheck,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Layers3,
  RefreshCw,
} from 'lucide-react';
import { CountBadge, Drawer, IconButton, Popover, RefreshButton, SakuraLoader, cx } from '@/components/ui';
import { SpotArt } from '@/assets/illustrations/SpotArt.jsx';
import {
  CALENDAR_CATEGORIES,
  CALENDAR_CATEGORY_ORDER,
  buildMonthMatrix,
  getToneMeta,
  toVnDateKey,
  toVnTimeParts,
} from '@/features/scheduling/utils/calendarGeometry.js';
import { classifyNotification } from '@/features/notifications/utils/notificationModel.js';
import { notificationDestination } from '@/features/notifications/utils/notificationDedupe.js';
import { normalizeLegacyNotificationText } from '@/features/notifications/utils/normalizeLegacyNotification.js';
import { currentIntlTag, useLocale } from '@/locales/locale.js';
import { formatDate, formatTime24 } from '@/utils/dateTimeFormat.js';
import { useWorkspaceCalendar } from '../hooks/useWorkspaceCalendar.js';
import { useSessionDetailModal } from '@/features/cohorts/components/sessionDetailModalContext.js';

const MINI_WEEKDAYS = {
  vi: ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'],
  ja: ['月', '火', '水', '木', '金', '土', '日'],
};

const QUICK_EVENT_CATEGORIES = {
  session: { icon: CalendarDays, meta: CALENDAR_CATEGORIES.class, label: 'Lớp học', border: 'border-l-rp-cal-class' },
  homework: { icon: BookCheck, meta: CALENDAR_CATEGORIES.homework, label: 'Bài tập', border: 'border-l-rp-cal-homework' },
  srs: { icon: Layers3, meta: CALENDAR_CATEGORIES.srs, label: 'Ôn tập', border: 'border-l-rp-cal-srs' },
  reminder: { icon: BellRing, meta: CALENDAR_CATEGORIES.reminder, label: 'Nhắc nhở', border: 'border-l-rp-cal-reminder' },
};

function compactEventTitle(event) {
  const full = normalizeLegacyNotificationText(event?.title || '');
  return full.replace(/Lớp cấp tốc ôn thi lấy chứng chỉ\s+(N[1-5])/iu, 'Lớp cấp tốc JLPT $1');
}

function compactEventTime(value) {
  const time = formatTime24(value);
  const date = formatDate(value);
  return [time, date].filter(Boolean).join(' · ');
}

function QuickEventCard({ event, onClose, onOpenSession, tr, status, subtitle }) {
  const category = QUICK_EVENT_CATEGORIES[event.eventType] || QUICK_EVENT_CATEGORIES.session;
  const Icon = category.icon;
  const isSession = event.eventType === 'session' && event.cohortId != null && event.sessionId != null;
  const Action = isSession ? 'button' : Link;
  const props = isSession
    ? { type: 'button', onClick: () => onOpenSession(event) }
    : { to: event.href || '/calendar', onClick: onClose };
  const fullTitle = normalizeLegacyNotificationText(event.title || '');
  return (
    <Action
      {...props}
      data-testid={event.eventType === 'srs' ? 'popover-srs-due-link' : undefined}
      title={fullTitle}
      className={cx('group rp-focus flex w-full min-w-0 items-center gap-2.5 overflow-hidden rounded-xl border border-rp-line border-l-[3px] bg-rp-surface px-2.5 py-2 text-left transition-colors hover:bg-rp-bg-2', category.border)}
    >
      <Icon aria-hidden="true" className={cx('h-4 w-4 shrink-0', category.meta.iconText)} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[12px] font-semibold text-rp-text">{compactEventTitle(event)}</span>
        <span className="block truncate text-[11px] tabular-nums text-rp-text-muted">
          {subtitle || compactEventTime(event.scheduledAt)}{status ? ` · ${tr(status)}` : ''}
        </span>
      </span>
      <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-rp-text-muted group-hover:text-rp-brand-strong" />
    </Action>
  );
}

function useNarrowHeaderViewport() {
  const [narrow, setNarrow] = useState(
    () => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(max-width: 639px)').matches),
  );
  useEffect(() => {
    const mq = window.matchMedia?.('(max-width: 639px)');
    if (!mq) return undefined;
    const onChange = () => setNarrow(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return narrow;
}

function shiftMonthKey(monthAnchorKey, delta) {
  const [y, m] = String(monthAnchorKey).split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 15));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`;
}

function MiniCalendarGrid({ monthAnchorKey, selectedDayKey, todayKey, dayTonesMap, onChangeMonth, onSelectDay, tr, locale, roleKey }) {
  const { cells } = useMemo(() => buildMonthMatrix(monthAnchorKey, todayKey), [monthAnchorKey, todayKey]);
  const [year, month] = monthAnchorKey.split('-').map(Number);
  const monthLabel = new Date(Date.UTC(year, month - 1, 15)).toLocaleDateString(currentIntlTag(), {
    timeZone: 'Asia/Ho_Chi_Minh',
    month: 'long',
    year: 'numeric',
  });
  const weekdays = MINI_WEEKDAYS[locale] || MINI_WEEKDAYS.vi;

  return (
    <div className="border-b border-rp-line bg-rp-bg-2/50 px-3 py-2">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <p className="text-[13px] font-bold capitalize text-rp-text">{monthLabel}</p>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => {
              onChangeMonth(todayKey);
              onSelectDay(todayKey);
            }}
            className="rp-focus inline-flex h-7 items-center rounded-lg px-2 text-[11.5px] font-semibold text-rp-brand-strong hover:bg-rp-brand-tint"
          >
            {tr('Hôm nay')}
          </button>
          <button
            type="button"
            onClick={() => onChangeMonth(shiftMonthKey(monthAnchorKey, -1))}
            aria-label={tr('Tháng trước')}
            className="rp-focus inline-flex h-7 w-7 items-center justify-center rounded-lg text-rp-text-muted hover:bg-rp-muted hover:text-rp-text"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onChangeMonth(shiftMonthKey(monthAnchorKey, 1))}
            aria-label={tr('Tháng sau')}
            className="rp-focus inline-flex h-7 w-7 items-center justify-center rounded-lg text-rp-text-muted hover:bg-rp-muted hover:text-rp-text"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-0.5 text-center text-[10.5px] font-semibold text-rp-text-muted">
        {weekdays.map((d) => (
          <span key={d} className="py-0.5">{d}</span>
        ))}
      </div>
      <div className="mt-0.5 grid grid-cols-7 gap-0.5">
        {cells.map((cell) => {
          const tones = dayTonesMap.get(cell.key);
          const isToday = cell.key === todayKey;
          const isSelected = cell.key === selectedDayKey;
          return (
            <button
              key={cell.key}
              type="button"
              onClick={() => {
                if (cell.key.slice(0, 7) !== monthAnchorKey.slice(0, 7)) onChangeMonth(`${cell.key.slice(0, 7)}-01`);
                onSelectDay(cell.key);
              }}
              className={cx(
                'rp-focus flex h-[30px] flex-col items-center justify-center rounded-lg text-[11.5px] transition-colors',
                !cell.inCurrentMonth && 'opacity-40',
                isSelected && isToday
                  ? 'bg-rp-brand-pressed font-bold text-white shadow-rp-xs ring-2 ring-rp-brand-border/70'
                  : isSelected
                    ? 'bg-rp-brand-pressed font-bold text-white shadow-rp-xs'
                    : isToday
                      ? 'bg-rp-brand-tint font-bold text-rp-brand-strong ring-1 ring-inset ring-rp-brand-border'
                      : 'font-medium text-rp-text hover:bg-rp-muted/80',
              )}
            >
              <span className="leading-none tabular-nums">{cell.dateNum}</span>
              <span className="mt-px flex h-1 items-center gap-0.5">
                {tones && [...tones]
                  .sort((a, b) => CALENDAR_CATEGORY_ORDER.indexOf(a) - CALENDAR_CATEGORY_ORDER.indexOf(b))
                  .slice(0, 4)
                  .map((tone) => (
                    <span
                      key={tone}
                      className={cx(
                        'h-1 w-1 rounded-full',
                        isSelected ? 'bg-white' : getToneMeta(tone).dot,
                      )}
                    />
                  ))}
              </span>
            </button>
          );
        })}
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-rp-line/60 pt-1.5 text-[10px] font-semibold text-rp-text-2">
        {(roleKey === 'Mentor' ? ['session'] : ['session', 'homework', 'srs', 'reminder']).map((key) => {
          const category = QUICK_EVENT_CATEGORIES[key];
          return (
            <span key={key} className="inline-flex items-center gap-1 whitespace-nowrap">
              <span className={cx('h-1.5 w-1.5 rounded-full', category.meta.dot)} />
              {tr(category.label)}
            </span>
          );
        })}
      </div>
    </div>
  );
}

function roleCalendarTitle(roleKey) {
  if (roleKey === 'Mentor') return 'Lịch giảng dạy';
  if (roleKey === 'Admin') return 'Điều phối lịch & yêu cầu';
  if (roleKey === 'ContentAuthor') return 'Tiến độ học liệu';
  return 'Lịch học thông minh';
}

const SNIPPET_TONE_STYLES = {
  warning: {
    card: 'border border-[var(--rp-notif-warning-icon-border)] bg-[var(--rp-notif-warning-bg)]',
    hoverCard: 'hover:bg-[var(--rp-notif-warning-hover)] transition-colors',
    iconText: 'text-[var(--rp-notif-warning-icon-fg)]',
    arrowChip: 'text-[var(--rp-notif-warning-icon-fg)]',
  },
  success: {
    card: 'border border-[var(--rp-notif-success-icon-border)] bg-[var(--rp-notif-success-bg)]',
    hoverCard: 'hover:bg-[var(--rp-notif-success-hover)] transition-colors',
    iconText: 'text-[var(--rp-notif-success-icon-fg)]',
    arrowChip: 'text-[var(--rp-notif-success-icon-fg)]',
  },
  sakura: {
    card: 'border border-[var(--rp-notif-sakura-icon-border)] bg-[var(--rp-notif-sakura-bg)]',
    hoverCard: 'hover:bg-[var(--rp-notif-sakura-hover)] transition-colors',
    iconText: 'text-[var(--rp-notif-sakura-icon-fg)]',
    arrowChip: 'text-[var(--rp-notif-sakura-icon-fg)]',
  },
  danger: {
    card: 'border border-[var(--rp-notif-danger-icon-border)] bg-[var(--rp-notif-danger-bg)]',
    hoverCard: 'hover:bg-[var(--rp-notif-danger-hover)] transition-colors',
    iconText: 'text-[var(--rp-notif-danger-icon-fg)]',
    arrowChip: 'text-[var(--rp-notif-danger-icon-fg)]',
  },
  neutral: {
    card: 'border border-[var(--rp-notif-neutral-icon-border)] bg-[var(--rp-notif-neutral-bg)]',
    hoverCard: 'hover:bg-[var(--rp-notif-neutral-hover)] transition-colors',
    iconText: 'text-[var(--rp-notif-neutral-icon-fg)]',
    arrowChip: 'text-[var(--rp-notif-neutral-icon-fg)]',
  },
  info: {
    card: 'border border-[var(--rp-notif-info-icon-border)] bg-[var(--rp-notif-info-bg)]',
    hoverCard: 'hover:bg-[var(--rp-notif-info-hover)] transition-colors',
    iconText: 'text-[var(--rp-notif-info-icon-fg)]',
    arrowChip: 'text-[var(--rp-notif-info-icon-fg)]',
  },
};

function NotificationSnippetList({ title, items, onClose, fallbackHref, tr }) {
  if (!Array.isArray(items) || items.length === 0) return null;
  return (
    <section className="space-y-1.5">
      <h3 className="text-[11px] font-bold uppercase tracking-wide text-rp-text-muted">
        {tr(title)}
      </h3>
      <ul className="space-y-1">
        {items.map((n) => {
          const dest = notificationDestination(n.linkUrl) || fallbackHref || '';
          const category = classifyNotification(n)?.category || 'info';
          const tone = SNIPPET_TONE_STYLES[category] || SNIPPET_TONE_STYLES.info;
          const inner = (
            <>
              <BellRing className={cx('mt-0.5 h-3.5 w-3.5 shrink-0', tone.iconText)} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-rp-text" title={normalizeLegacyNotificationText(n.title)}>{tr(normalizeLegacyNotificationText(n.title))}</p>
                {n.message && <p className="truncate text-rp-text-2" title={normalizeLegacyNotificationText(n.message)}>{tr(normalizeLegacyNotificationText(n.message))}</p>}
              </div>
            </>
          );
          return (
            <li key={n.id}>
              {dest ? (
                <Link
                  to={dest}
                  onClick={onClose}
                  className={cx(
                    'group rp-focus flex items-center gap-2.5 rounded-xl px-3 py-2 text-[11.5px]',
                    'border border-rp-line bg-rp-surface transition-colors hover:bg-rp-bg-2',
                  )}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-2">{inner}</div>
                  <span aria-hidden="true" className={tone.arrowChip}>
                    <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
                  </span>
                </Link>
              ) : (
                <div className="flex min-w-0 items-start gap-2 overflow-hidden rounded-xl border border-rp-line bg-rp-surface px-3 py-2 text-[11.5px]">
                  {inner}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function isImportantScheduleNotice(notification) {
  const type = String(notification?.type || '').toLowerCase();
  const title = String(notification?.title || '').toLowerCase();
  return /resched|cancel|schedulechange|schedulerequest|attendance/.test(type)
    || /đổi lịch|dời lịch|thay đổi lịch|hủy lịch|bị hủy|cần xác nhận|điểm danh còn thiếu/.test(title);
}

function CalendarPopoverBody({
  calendar,
  monthAnchorKey,
  onChangeMonthAnchor,
  onClose,
}) {
  const { locale, tr, trf } = useLocale();
  const { openSessionDetail } = useSessionDetailModal();
  const {
    roleKey,
    nowMs,
    events,
    summary,
    srsState,
    srsDueCount,
    adminCohortRequests,
    adminPendingSlots = [],
    pendingScheduleChanges,
    mentorPendingGrading = [],
    partialErrors,
    hardError,
    isLoading,
    isFetching,
    refetchAll,
  } = calendar;

  const { todayKey, liveSessions, upcomingSessions, pendingHomeworks, scheduleNotifications, dayTonesMap } = summary;
  const importantScheduleNotifications = scheduleNotifications.filter(isImportantScheduleNotice);
  const [selectedDayKey, setSelectedDayKey] = useState(todayKey);
  const [trackedTodayKey, setTrackedTodayKey] = useState(todayKey);
  if (todayKey && todayKey !== trackedTodayKey) {
    setTrackedTodayKey(todayKey);
    if (selectedDayKey === trackedTodayKey) setSelectedDayKey(todayKey);
    if (monthAnchorKey === trackedTodayKey) onChangeMonthAnchor(todayKey);
  }

  const selectedDayEvents = useMemo(
    () => events.filter((ev) => ev.dayKey === selectedDayKey
      && ev.eventType !== 'reminder' && !ev.isCompleted && !ev.isCancelled
      && ev.homeworkStatusKind !== 'submitted' && ev.homeworkStatusKind !== 'graded'
      && (ev.eventType !== 'srs' || ev.canReviewNow || ev.srsState === 'due_later_today' || ev.srsState === 'scheduled_future')),
    [events, selectedDayKey],
  );
  const isViewingOtherDay = selectedDayKey !== todayKey;

  const todayFormatted = useMemo(
    () => new Date(nowMs).toLocaleDateString(currentIntlTag(), {
      timeZone: 'Asia/Ho_Chi_Minh',
      weekday: 'long',
      day: '2-digit',
      month: '2-digit',
    }),
    [nowMs],
  );

  const fullCalendarRoute = roleKey === 'Learner'
    ? '/calendar'
    : roleKey === 'Mentor'
      ? '/work-schedule'
      : roleKey === 'Admin'
        ? '/admin/mentor-schedules'
        : '/author-dashboard';

  const openCalendarSession = (event) => {
    onClose();
    openSessionDetail(event, 'calendar');
  };

  const hasActiveSrsSession = Boolean(srsState?.hasActiveSession && (srsState?.activeSessionPendingCount || 0) > 0);
  const hasSrsDigest = roleKey === 'Learner' && Boolean(
    hasActiveSrsSession
    || srsDueCount > 0
    || (srsState?.dueLaterTodayCount || 0) > 0,
  );

  const quickSessions = [...liveSessions, ...upcomingSessions.filter((ev) => !liveSessions.some((live) => live.id === ev.id))];
  const adminQuickActions = [
    { count: adminPendingSlots.length, label: 'Khung giờ Giáo viên chờ duyệt', href: '/admin/mentor-schedules' },
    { count: adminCohortRequests.length, label: 'Yêu cầu dời buổi lớp', href: '/admin/study-courses?section=requests' },
    { count: pendingScheduleChanges.length, label: 'Yêu cầu đổi lịch học viên', href: '/admin/study-courses?section=requests' },
  ].filter((item) => item.count > 0);
  const hasAnyUpcoming = roleKey === 'Admin'
    ? adminQuickActions.length > 0 || importantScheduleNotifications.length > 0
    : roleKey === 'ContentAuthor'
      ? false
      : quickSessions.length > 0 || pendingHomeworks.length > 0 || hasSrsDigest
        || calendar.mentorPendingGrading?.length > 0 || importantScheduleNotifications.length > 0;

  return (
    <div className="flex max-h-[min(82dvh,760px)] w-full min-w-0 flex-col overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-rp-line px-3.5 py-2.5">
        <div className="min-w-0">
          <p className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-rp-brand-strong">
            {tr(roleCalendarTitle(roleKey))}
          </p>
          <p className="truncate text-[13.5px] font-bold capitalize text-rp-text">{todayFormatted}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {!isLoading && !hardError && (roleKey === 'Admin' || roleKey === 'ContentAuthor' ? hasAnyUpcoming : true) && (
            <RefreshButton
              iconOnly
              size="sm"
              onRefresh={refetchAll}
              refreshing={isFetching}
              tooltip={tr('Làm mới lịch')}
              aria-label={tr('Làm mới lịch')}
              className="!h-7 !w-7 rounded-full border-transparent bg-transparent hover:border-rp-brand-border"
            />
          )}
        </div>
      </div>

      {/* Mini Calendar */}
      {roleKey !== 'Admin' && roleKey !== 'ContentAuthor' && (
        <MiniCalendarGrid
          monthAnchorKey={monthAnchorKey}
          selectedDayKey={selectedDayKey}
          todayKey={todayKey}
          dayTonesMap={dayTonesMap}
          onChangeMonth={onChangeMonthAnchor}
          onSelectDay={setSelectedDayKey}
          tr={tr}
          locale={locale}
          roleKey={roleKey}
        />
      )}

      {/* Body */}
      <div className="min-h-0 min-w-0 flex-1 space-y-2 overflow-x-hidden overflow-y-auto px-3.5 py-2.5 text-[12.5px]">
        {isLoading ? (
          <div className="flex min-h-[96px] items-center justify-center">
            <SakuraLoader variant="inline" size={24} context="data" />
          </div>
        ) : hardError ? (
          <div className="flex items-center justify-between gap-2.5 rounded-xl border border-rp-danger-line bg-rp-danger-bg/60 px-3 py-2">
            <p className="min-w-0 text-xs font-semibold leading-4 text-rp-danger">{tr('Chưa tải được lịch học lúc này.')}</p>
            <button
              type="button"
              onClick={refetchAll}
              className="rp-focus inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-rp-line bg-rp-surface px-2.5 text-xs font-semibold text-rp-text shadow-rp-xs transition-colors hover:border-rp-brand-border hover:text-rp-brand-strong"
            >
              <RefreshCw className="h-3 w-3" /> {tr('Thử lại')}
            </button>
          </div>
        ) : (
          <>
            {partialErrors.length > 0 && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-rp-warning/30 bg-rp-warning-bg/50 px-3 py-2 text-[11.5px] text-rp-warning">
                <span className="truncate">{tr('Một phần dữ liệu lịch chưa tải xong.')}</span>
                <button
                  type="button"
                  onClick={partialErrors[0].retry}
                  className="rp-link shrink-0 font-bold"
                >
                  {tr('Thử lại')}
                </button>
              </div>
            )}

            {/* Selected Specific Day View */}
            {roleKey !== 'Admin' && roleKey !== 'ContentAuthor' && isViewingOtherDay ? (
              <section className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-rp-text-muted">
                    {trf('Lịch ngày {0}', { 0: selectedDayKey.split('-').reverse().join('/') })}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setSelectedDayKey(todayKey)}
                    className="rp-focus rp-link rounded text-[11.5px] font-semibold"
                  >
                    {tr('Về lịch sắp tới')}
                  </button>
                </div>
                {selectedDayEvents.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-rp-line px-3 py-3 text-xs text-rp-text-muted">
                    {tr('Không có lịch trong ngày này.')}
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {selectedDayEvents.slice(0, 3).map((ev) => (
                      <li key={ev.id}>
                        <QuickEventCard event={ev} onClose={onClose} onOpenSession={openCalendarSession} tr={tr}
                          status={ev.eventType === 'session' && liveSessions.some((live) => live.id === ev.id) ? 'Đang diễn ra' : ''} />
                      </li>
                    ))}
                  </ul>
                )}
                {selectedDayEvents.length > 3 && (
                  <Link to={fullCalendarRoute} onClick={onClose} className="rp-link text-xs font-semibold">
                    {trf('Xem thêm ({0})', { 0: selectedDayEvents.length - 3 })}
                  </Link>
                )}
              </section>
            ) : roleKey === 'Admin' ? (
              <div className="space-y-2">
                {adminQuickActions.length > 0 ? <section className="space-y-1.5">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-rp-text-muted">{tr('Điều phối lịch đang chờ')}</p>
                  {adminQuickActions.map((item) => (
                    <Link key={item.label} to={item.href} onClick={onClose}
                      className="rp-focus flex min-w-0 items-center gap-2 rounded-xl border border-rp-line bg-rp-surface px-3 py-2 text-xs hover:bg-rp-bg-2">
                      <CalendarDays aria-hidden="true" className="h-4 w-4 shrink-0 text-rp-cal-class" />
                      <span className="min-w-0 flex-1 truncate font-semibold">{tr(item.label)}</span>
                      <span className="shrink-0 tabular-nums text-rp-text-muted">{item.count}</span>
                      <ChevronRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-rp-text-muted" />
                    </Link>
                  ))}
                </section> : importantScheduleNotifications.length === 0 && (
                  <p className="rounded-xl border border-dashed border-rp-line px-3 py-3 text-xs text-rp-text-muted">{tr('Bạn không có lịch sắp tới.')}</p>
                )}
                <NotificationSnippetList
                  title="Thông báo điều phối"
                  items={importantScheduleNotifications.slice(0, 2)}
                  onClose={onClose}
                  tr={tr}
                />
              </div>
            ) : roleKey === 'ContentAuthor' ? (
              <p className="rounded-xl border border-dashed border-rp-line px-3 py-3 text-xs text-rp-text-muted">
                {tr('Chưa có công việc theo lịch.')}
              </p>
            ) : !hasAnyUpcoming ? (
              <div className="rounded-xl border border-dashed border-rp-line bg-rp-bg-2/60 px-4 py-5 text-center">
                <SpotArt name="calendar" size={88} className="mx-auto" />
                <p className="mt-2 font-semibold text-rp-text">
                  {roleKey === 'Mentor' ? tr('Chưa có lịch giảng dạy.') : tr('Bạn chưa có lịch học sắp tới.')}
                </p>
                {roleKey === 'Learner' && (
                  <Link
                    to="/cohorts"
                    onClick={onClose}
                    className="mt-2.5 inline-flex items-center gap-1 rounded-full bg-rp-brand-tint px-3 py-1 text-xs font-semibold text-rp-brand-strong hover:bg-rp-brand-tint-2"
                  >
                    {tr('Khám phá lớp học')} <ArrowRight className="h-3 w-3" />
                  </Link>
                )}
              </div>
            ) : (
              <>
                {/* Upcoming Sessions */}
                {quickSessions.length > 0 && (
                  <section className="space-y-1.5">
                    <h3 className="text-[11px] font-bold uppercase tracking-wide text-rp-text-muted">
                      {roleKey === 'Mentor' ? tr('Lịch dạy') : tr('Buổi học sắp tới')}
                    </h3>
                    <ul className="space-y-1.5">
                      {quickSessions.slice(0, 2).map((ev) => (
                        <li key={ev.id}>
                          <QuickEventCard event={ev} onClose={onClose} onOpenSession={openCalendarSession} tr={tr}
                            status={liveSessions.some((live) => live.id === ev.id) ? 'Đang diễn ra' : ''} />
                        </li>
                      ))}
                    </ul>
                    {quickSessions.length > 2 && (
                      <Link to={fullCalendarRoute} onClick={onClose} className="rp-link text-xs font-semibold">
                        {trf('Xem thêm ({0})', { 0: quickSessions.length - 2 })}
                      </Link>
                    )}
                  </section>
                )}

                {/* Pending Homeworks (Learner) */}
                {roleKey === 'Learner' && pendingHomeworks.length > 0 && (
                  <section className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-[11px] font-bold uppercase tracking-wide text-rp-text-muted">
                        {tr('Bài tập sắp đến hạn')}
                      </h3>
                      <Link
                        to="/homework"
                        onClick={onClose}
                        className="rp-focus rp-link rounded text-[11.5px] font-semibold"
                      >
                        {tr('Tất cả')} ({pendingHomeworks.length})
                      </Link>
                    </div>
                    <ul className="space-y-1.5">
                      {pendingHomeworks.slice(0, 2).map((hw) => (
                        <li key={hw.id}>
                          <QuickEventCard
                            event={{ ...hw, eventType: 'homework', scheduledAt: hw.dueAt,
                              href: hw.cohortId ? `/homework/?cohortId=${hw.cohortId}` : '/homework' }}
                            onClose={onClose}
                            tr={tr}
                            subtitle={hw.dueAt ? `${tr('Hạn nộp')}: ${compactEventTime(hw.dueAt)}` : tr('Chưa đặt hạn')}
                          />
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                {roleKey === 'Mentor' && mentorPendingGrading.length > 0 && (
                  <section className="space-y-1.5">
                    <h3 className="text-[11px] font-bold uppercase tracking-wide text-rp-text-muted">{tr('Bài tập cần chấm')}</h3>
                    <ul className="space-y-1.5">
                      {mentorPendingGrading.slice(0, 2).map((group) => (
                        <li key={group.key}>
                          <QuickEventCard
                            event={{ id: group.key, eventType: 'homework', title: group.title,
                              href: group.cohortId ? `/mentor-study-courses/${group.cohortId}/?section=homework` : '/mentor-study-courses/' }}
                            onClose={onClose}
                            tr={tr}
                            subtitle={trf('{0} bài chưa chấm', { 0: group.pendingGrade })}
                          />
                        </li>
                      ))}
                    </ul>
                    {mentorPendingGrading.length > 2 && (
                      <Link to="/mentor-study-courses/" onClick={onClose} className="rp-link text-xs font-semibold">
                        {trf('Xem thêm ({0})', { 0: mentorPendingGrading.length - 2 })}
                      </Link>
                    )}
                  </section>
                )}

                {/* Today SRS Review Digest (Learner) — Priority 1: Active Session > Priority 2: Due Now > Priority 3: Hidden */}
                {roleKey === 'Learner' && hasSrsDigest && (
                  <section className="space-y-1.5">
                    <h3 className="text-[11px] font-bold uppercase tracking-wide text-rp-text-muted">
                      {tr('Ôn tập')}
                    </h3>
                    <QuickEventCard
                      event={{
                        id: 'srs-digest', eventType: 'srs',
                        title: tr(hasActiveSrsSession ? 'Tiếp tục ôn tập' : 'Ôn tập SRS'),
                        href: hasActiveSrsSession || srsDueCount > 0
                          ? (srsState?.reviewHref || '/daily-srs')
                          : (srsState?.libraryHref || '/daily-srs/library/'),
                      }}
                      onClose={onClose}
                      tr={tr}
                      subtitle={hasActiveSrsSession
                        ? trf('Còn {0} thẻ chưa hoàn thành', { 0: srsState.activeSessionPendingCount })
                        : srsDueCount > 0
                          ? trf('{0} thẻ cần ôn', { 0: srsDueCount })
                          : srsState.nextDueAtUtc
                            ? trf('Ôn tiếp lúc {0}', { 0: toVnTimeParts(srsState.nextDueAtUtc).hhmm })
                            : tr('Dự kiến đến hạn hôm nay')}
                    />
                  </section>
                )}

                {/* Schedule Notifications */}
                <NotificationSnippetList
                  title="Thông báo lịch học"
                  items={importantScheduleNotifications.slice(0, 2)}
                  onClose={onClose}
                  tr={tr}
                />
              </>
            )}
          </>
        )}
      </div>

      {/* Footer */}
      <div className="flex min-w-0 items-center justify-between gap-2 border-t border-rp-line bg-rp-bg-2/70 px-3.5 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        {roleKey === 'Learner' ? (
          <Link
            to="/homework"
            onClick={onClose}
            className="min-w-0 truncate text-xs font-semibold text-rp-text-2 hover:text-rp-brand-strong"
          >
            {tr('Bài tập về nhà')}
          </Link>
        ) : roleKey === 'Mentor' && mentorPendingGrading.length > 0 ? (
          <Link
            to="/mentor-study-courses/"
            onClick={onClose}
            className="min-w-0 truncate text-xs font-semibold text-rp-text-2 hover:text-rp-brand-strong"
          >
            {tr('Chấm bài')}
          </Link>
        ) : roleKey === 'Admin' && pendingScheduleChanges.length > 0 ? (
          <Link
            to="/admin/slot-review"
            onClick={onClose}
            className="min-w-0 truncate text-xs font-semibold text-rp-text-2 hover:text-rp-brand-strong"
          >
            {tr('Yêu cầu đổi/hủy lịch')}
          </Link>
        ) : <span />}
        <Link
          to={fullCalendarRoute}
          onClick={onClose}
          className="rp-focus inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[10px] bg-rp-brand-pressed px-3 text-xs font-semibold text-white transition-colors hover:bg-rp-brand-strong"
        >
          {roleKey === 'Learner'
            ? tr('Xem lịch đầy đủ')
            : roleKey === 'ContentAuthor'
              ? tr('Công việc của tôi')
              : tr('Xem lịch đầy đủ')}
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  );
}

export default function HeaderCalendarPopover({ roleKey }) {
  const { tr } = useLocale();
  const narrow = useNarrowHeaderViewport();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [monthAnchorKey, setMonthAnchorKey] = useState(() => toVnDateKey(new Date()));
  const calendar = useWorkspaceCalendar({ roleKey, anchorKey: monthAnchorKey, enabled: narrow ? drawerOpen : popoverOpen });

  const todayCount = calendar.summary.todayActionCount ?? calendar.summary.todayEvents.length;
  const hasLive = (roleKey === 'Learner' || roleKey === 'Mentor') && calendar.summary.liveSessions.length > 0;
  const badgeCount = roleKey === 'Admin'
    ? (calendar.adminPendingSlots?.length || 0) + (calendar.adminCohortRequests?.length || 0) + (calendar.pendingScheduleChanges?.length || 0)
    : roleKey === 'ContentAuthor'
      ? 0
      : (hasLive ? Math.max(todayCount, calendar.summary.liveSessions.length) : todayCount);

  const baseTitle = tr(roleCalendarTitle(roleKey));
  const triggerAriaLabel = badgeCount > 0 ? `${baseTitle} (${badgeCount})` : baseTitle;

  const triggerBadge = badgeCount > 0 ? (
    <CountBadge
      count={badgeCount}
      size="xs"
      max={99}
      className="pointer-events-none absolute -right-0.5 -top-0.5"
    />
  ) : null;

  if (narrow) {
    return (
      <>
        <IconButton
          icon={CalendarDays}
          label={triggerAriaLabel}
          onClick={() => setDrawerOpen(true)}
          variant="outline"
          className="rp-hc shadow-rp-xs"
          badge={triggerBadge}
        />
        <Drawer
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          title={baseTitle}
          side="right"
          padded={false}
        >
          <CalendarPopoverBody
            calendar={calendar}
            monthAnchorKey={monthAnchorKey}
            onChangeMonthAnchor={setMonthAnchorKey}
            onClose={() => setDrawerOpen(false)}
          />
        </Drawer>
      </>
    );
  }

  return (
    <Popover
      label={baseTitle}
      align="end"
      onOpenChange={setPopoverOpen}
      panelClassName="w-[328px] sm:w-[340px] max-w-[calc(100vw-24px)] overflow-hidden p-0"
      trigger={({ toggle, props }) => (
        <IconButton
          {...props}
          icon={CalendarDays}
          label={triggerAriaLabel}
          onClick={toggle}
          variant="outline"
          className="rp-hc shadow-rp-xs"
          badge={triggerBadge}
        />
      )}
    >
      {({ close }) => (
        <CalendarPopoverBody
          calendar={calendar}
          monthAnchorKey={monthAnchorKey}
          onChangeMonthAnchor={setMonthAnchorKey}
          onClose={close}
        />
      )}
    </Popover>
  );
}
