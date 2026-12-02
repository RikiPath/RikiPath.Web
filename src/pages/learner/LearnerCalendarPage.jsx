import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BellRing,
  BookCheck,
  CalendarDays,
  Clock,
  Layers3,
  Video,
} from 'lucide-react';
import { LearnerShell } from '@/layouts';
import SakuraCalendar from '@/features/scheduling/components/SakuraCalendar.jsx';
import { CALENDAR_CATEGORIES, getToneMeta, toVnDateKey } from '@/features/scheduling/utils/calendarGeometry.js';
import { notificationDestination } from '@/features/notifications/utils/notificationDedupe.js';
import { useWorkspaceCalendar } from '@/features/calendar/hooks/useWorkspaceCalendar.js';
import { formatVnDateTime } from '@/utils/vnDateTime.js';
import { useLocale } from '@/locales/locale.js';
import {
  Card,
  ContextualErrorState,
  EmptyState,
  RefreshButton,
  RefreshingIndicator,
  SakuraLoader,
  cx,
} from '@/components/ui';
import { IllustratedPageHeader } from '@/features/learner-ui';

export default function LearnerCalendarPage() {
  const { tr, trf } = useLocale();
  const [anchorKey, setAnchorKey] = useState(() => toVnDateKey(new Date()));

  const calendar = useWorkspaceCalendar({ roleKey: 'Learner', anchorKey });
  const {
    events,
    summary,
    partialErrors,
    hardError,
    isLoading,
    isFetching,
    refetchAll,
  } = calendar;

  const { liveSessions, upcomingSessions, scheduleNotifications = [] } = summary;

  return (
    <LearnerShell breadcrumb={tr('Lịch học')}>
      <div className="rp-container space-y-5 py-6 lg:py-8">
        <IllustratedPageHeader
          icon="calendar"
          tone="sky"
          eyebrow={tr('Học nhóm')}
          title={tr('Lịch học tập trung')}
          description={tr('Theo dõi toàn bộ buổi học lớp nhóm, hạn nộp bài tập và ôn tập SRS.')}
          actions={
            <div className="flex flex-wrap items-center justify-end gap-2">
              <div
                data-testid="calendar-category-legend"
                className="flex flex-wrap items-center gap-1.5 text-xs font-semibold"
              >
                <span className="inline-flex items-center gap-1.5 rounded-full border border-rp-cal-class-border bg-rp-cal-class-bg px-2.5 py-1 text-rp-cal-class-text">
                  <span className="h-2 w-2 rounded-full bg-rp-cal-class" />
                  <CalendarDays className="h-3.5 w-3.5 text-rp-cal-class" />
                  {tr('Lớp học')}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-rp-cal-homework-border bg-rp-cal-homework-bg px-2.5 py-1 text-rp-cal-homework-text">
                  <span className="h-2 w-2 rounded-full bg-rp-cal-homework" />
                  <BookCheck className="h-3.5 w-3.5 text-rp-cal-homework" />
                  {tr('Bài tập về nhà')}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-rp-cal-srs-border bg-rp-cal-srs-bg px-2.5 py-1 text-rp-cal-srs-text">
                  <span className="h-2 w-2 rounded-full bg-rp-cal-srs" />
                  <Layers3 className="h-3.5 w-3.5 text-rp-cal-srs" />
                  {tr('Ôn tập')}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-rp-cal-reminder-border bg-rp-cal-reminder-bg px-2.5 py-1 text-rp-cal-reminder-text">
                  <span className="h-2 w-2 rounded-full bg-rp-cal-reminder" />
                  <BellRing className="h-3.5 w-3.5 text-rp-cal-reminder" />
                  {tr('Nhắc nhở')}
                </span>
              </div>
              {!isLoading && !hardError && events.length > 0 && (
                <RefreshButton
                  size="md"
                  onRefresh={refetchAll}
                  refreshing={isFetching && !isLoading}
                  disabled={isLoading}
                />
              )}
            </div>
          }
        />

        {isFetching && !isLoading && (
          <div className="pointer-events-none sticky top-2 z-20 h-0 overflow-visible">
            <div className="flex justify-end">
              <div className="pointer-events-auto">
                <RefreshingIndicator active delay={60} label={tr('Đang đồng bộ')} />
              </div>
            </div>
          </div>
        )}

        {/* Partial Error Banner */}
        {partialErrors.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rp-warning/35 bg-rp-warning-bg/50 px-4 py-3 text-sm">
            <p className="font-medium text-rp-text">
              {trf('Chưa tải được phần dữ liệu: {0}. Các lịch khác vẫn hiển thị bình thường.', {
                0: partialErrors.map((e) => e.label).join(', '),
              })}
            </p>
            <button
              type="button"
              onClick={() => partialErrors.forEach((p) => p.retry())}
              className="rp-focus rounded-xl bg-rp-surface px-3 py-1.5 text-xs font-semibold text-rp-brand-strong shadow-rp-xs hover:bg-rp-brand-tint"
            >
              {tr('Tải lại phần lỗi')}
            </button>
          </div>
        )}

        {/* Main Workspace Grid */}
        {isLoading ? (
          <Card className="p-8">
            <SakuraLoader context="data" label={tr('Đang tải lịch học thông minh...')} />
          </Card>
        ) : hardError ? (
          <Card className="p-6">
            <ContextualErrorState
              title={tr('Không thể tải lịch học lúc này')}
              description={tr('Kết nối tạm gián đoạn. Vui lòng thử tải lại dữ liệu lịch học.')}
              onRetry={refetchAll}
            />
          </Card>
        ) : (
          <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
            <div className="min-w-0 space-y-2.5">
              <SakuraCalendar
                events={events}
                audience="learner"
                anchorKey={anchorKey}
                onAnchorChange={setAnchorKey}
                defaultView="month"
                emptyTitle={tr('Không có sự kiện nào trong khoảng thời gian này.')}
                emptyDescription={tr('Chọn tuần hoặc tháng khác, hoặc khám phá các lớp ôn luyện JLPT để bắt đầu lịch học của bạn.')}
              />
            </div>

            {/* Right Rail: Selected Day Details + SRS + Upcoming Action Queue */}
            <aside className="space-y-4">
              {liveSessions.length > 0 && (() => {
                const liveEv = liveSessions[0];
                const isActuallyLive = liveEv.tone === 'workLive';
                const liveMeta = getToneMeta(liveEv.tone || 'workLive');
                return (
                  <Card className={cx('p-4', liveMeta.card)}>
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide">
                      <span className={cx('h-2 w-2 rounded-full', liveMeta.dot, isActuallyLive && 'animate-pulse')} />
                      {isActuallyLive ? tr('Đang diễn ra') : tr('Phòng học đang mở')}
                    </div>
                    <p className="mt-1.5 font-bold">{liveEv.title}</p>
                    <p className="mt-0.5 text-xs opacity-85">{liveEv.detail}</p>
                    <Link
                      to={liveEv.roomHref}
                      className={cx(
                        'mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white hover:opacity-95',
                        isActuallyLive ? 'bg-[#D97706]' : 'bg-rp-brand-pressed',
                      )}
                    >
                      <Video className="h-4 w-4" />
                      {tr('Vào phòng học ngay')}
                    </Link>
                  </Card>
                );
              })()}

              <Card className="p-4">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-rp-brand" />
                    <h2 className="text-sm font-bold text-rp-text">{tr('Buổi học sắp diễn ra')}</h2>
                  </div>
                </div>
                {upcomingSessions.length === 0 ? (
                  <EmptyState
                    variant="inline"
                    size="sm"
                    illustration="calendar"
                    title={tr('Không có buổi học nào trong 7 ngày tới.')}
                  />
                ) : (
                  <ul className="space-y-2.5">
                    {upcomingSessions.slice(0, 5).map((ev) => {
                      const toneMeta = getToneMeta(ev.tone);
                      return (
                        <li key={ev.id}>
                          <Link
                            to={ev.secondaryHref || '/my-courses'}
                            className={cx(
                              'group rp-focus flex items-center justify-between gap-2 rounded-xl p-2.5',
                              toneMeta.card,
                              toneMeta.hoverCard,
                            )}
                          >
                            <div className="min-w-0 flex-1">
                              <span className="block truncate text-[13px] font-semibold">
                                {ev.title}
                              </span>
                              <p className="mt-0.5 flex items-center gap-1 text-[11.5px] opacity-85">
                                <Clock className={cx('h-3 w-3 shrink-0', toneMeta.iconText)} />
                                {formatVnDateTime(ev.scheduledAt)} · {ev.statusLabel}
                              </p>
                            </div>
                            <span aria-hidden="true" className={toneMeta.arrowChip}>
                              <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Card>

              {scheduleNotifications.length > 0 && (
                <Card className="p-4">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-rp-cal-reminder" />
                      <h2 className="text-sm font-bold text-rp-text">{tr('Thông báo lịch học')}</h2>
                    </div>
                  </div>
                  <ul className="space-y-2">
                    {scheduleNotifications.slice(0, 3).map((n) => {
                      const dest = notificationDestination(n.linkUrl) || '/calendar';
                      return (
                        <li key={n.id}>
                          <Link
                            to={dest}
                            className={cx(
                              'group rp-focus flex items-start gap-2 rounded-xl p-2.5 text-xs',
                              CALENDAR_CATEGORIES.reminder.card,
                              CALENDAR_CATEGORIES.reminder.hoverCard,
                            )}
                          >
                            <BellRing className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rp-cal-reminder" />
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-semibold">{tr(n.title)}</p>
                              {n.message && <p className="mt-0.5 line-clamp-2 opacity-85">{tr(n.message)}</p>}
                            </div>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </Card>
              )}
            </aside>
          </div>
        )}
      </div>
    </LearnerShell>
  );
}
