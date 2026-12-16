import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BellRing, CalendarDays, Clock, RefreshCw, Video } from 'lucide-react';
import { Button, Card, ContextualEmptyState, cx } from '@/components/ui';
import SessionStatusBadge from '@/features/cohorts/components/SessionStatusBadge.jsx';
import {
  isPreEnrollmentCloseLifecycle,
  resolveClassSessionsStepByStep,
} from '@/features/scheduling/utils/teachingLifecycleModel.js';
import {
  formatDayMonth,
  groupOccurrencesByTeachingWeek,
  mapCohortSessionsToOccurrences,
} from '@/features/scheduling/utils/proposalScheduleFormatters.js';
import { weekdayLabelVn } from '@/features/scheduling/utils/proposalValidation.js';
import { formatDate, formatTimeRange } from '@/utils/dateTimeFormat.js';
import { parseUtcDate } from '@/utils/vnDateTime.js';
import { useLocale } from '@/locales/locale.js';
import { useSessionDetailModal } from '@/features/cohorts/components/sessionDetailModalContext.js';

/**
 * Picks balanced responsive grid columns for a week's session count
 * using CSS container queries so e.g. 5 sessions fit cleanly in 1 row
 * when the overview container is wide without hardcoding 5 sessions/week.
 */
function getBalancedWeekGridClass(count) {
  const n = Math.max(1, Number(count) || 1);
  if (n === 1) return 'grid-cols-1 max-w-xs';
  if (n === 2) return 'grid-cols-1 @[420px]:grid-cols-2';
  if (n === 3) return 'grid-cols-1 @[420px]:grid-cols-2 @[640px]:grid-cols-3';
  if (n === 4) return 'grid-cols-1 @[420px]:grid-cols-2 @[720px]:grid-cols-4';
  if (n === 5) return 'grid-cols-1 @[420px]:grid-cols-2 @[620px]:grid-cols-3 @[780px]:grid-cols-5';
  if (n === 6) return 'grid-cols-1 @[420px]:grid-cols-2 @[640px]:grid-cols-3';
  return 'grid-cols-1 @[420px]:grid-cols-2 @[640px]:grid-cols-3 @[780px]:grid-cols-4';
}

/**
 * Shared Learner Detailed Course Schedule section used in Tab "Tổng quan" of CohortWorkspacePage.
 * Reuses `resolveClassSessionsStepByStep` & `proposalScheduleFormatters.js`:
 * - Pre-enrollment close: neutral dashed cards (`Lịch học dự kiến`), no operational badges or reminders.
 * - Official schedule: Step-by-Step progression (`Đang diễn ra` yellow, max 1 `Sắp diễn ra` Sakura Pink, remaining `Chưa đến lịch` grey).
 * - Deduplicates rescheduled attempts and renders balanced responsive rows per week.
 */
export default function LearnerDetailedScheduleSection({
  sessions = [],
  totalSessions = 0,
  sessionMinutes = 90,
  cohortStatus = '',
  lifecycleId = '',
  cancellationReason = '',
  reminder = null,
  nextSession = null,
  nextJoinState = null,
  audience = 'learner',
  cohortId = null,
  courseId = null,
  cohortName = '',
  nowMs: nowMsProp,
  embedded = false,
  listClassName = '',
}) {
  const { tr, trf } = useLocale();
  const { openSessionDetail } = useSessionDetailModal();
  const [initialNowMs] = useState(Date.now);
  const nowMs = nowMsProp ?? initialNowMs;
  const isPreEnrollmentClose = isPreEnrollmentCloseLifecycle(lifecycleId);

  const { weeklyGroups, officialCount, previousByKey, nextSessionKey, nextOccurrence, firstStartDateStr } = useMemo(() => {
    const rawList = Array.isArray(sessions) ? sessions.filter(Boolean) : [];
    if (rawList.length === 0) {
      return {
        weeklyGroups: [],
        officialCount: totalSessions || 0,
        previousByKey: new Map(),
        nextSessionKey: null,
        nextOccurrence: null,
        firstStartDateStr: null,
      };
    }

    // Group by logical session number so rescheduled attempts never inflate count or duplicate cards
    const byLogicalNumber = new Map();
    rawList.forEach((s, idx) => {
      const num = Number(s.number ?? s.sessionNumber ?? 0);
      const groupKey = Number.isFinite(num) && num > 0 ? `num:${num}` : `id:${s.id ?? idx}`;
      if (!byLogicalNumber.has(groupKey)) byLogicalNumber.set(groupKey, []);
      byLogicalNumber.get(groupKey).push(s);
    });

    const canonicalSessions = [];
    const prevLookup = new Map();

    for (const attempts of byLogicalNumber.values()) {
      const sortedAttempts = [...attempts].sort(
        (a, b) => Number(a.attempt || 1) - Number(b.attempt || 1)
          || (parseUtcDate(a.scheduledAt || a.startTime)?.getTime() ?? 0) - (parseUtcDate(b.scheduledAt || b.startTime)?.getTime() ?? 0),
      );
      const latest = sortedAttempts[sortedAttempts.length - 1];
      const wasRescheduled = sortedAttempts.length > 1 || Number(latest.attempt || 1) > 1;
      const latestKey = latest.availabilityId || latest.id || `${latest.number}-${latest.scheduledAt}`;

      if (wasRescheduled) {
        const earlier = sortedAttempts.length > 1 ? sortedAttempts[sortedAttempts.length - 2] : null;
        if (earlier?.scheduledAt || earlier?.startTime) {
          const prevStart = parseUtcDate(earlier.scheduledAt || earlier.startTime);
          const prevEnd = prevStart ? new Date(prevStart.getTime() + (Number(sessionMinutes) || 90) * 60_000) : null;
          if (prevStart) {
            prevLookup.set(latestKey, `${formatDate(prevStart, '—')} · ${formatTimeRange(prevStart, prevEnd, '—')}`);
          }
        }
      }
      canonicalSessions.push(wasRescheduled ? { ...latest, wasRescheduled: true } : latest);
    }

    const stepProgression = resolveClassSessionsStepByStep({
      sessions: canonicalSessions,
      cohortStatus,
      lifecycleId,
      sessionMinutes: sessionMinutes || 90,
      nowMs,
      requireRoomStartForLive: false,
    });

    const mapped = mapCohortSessionsToOccurrences(canonicalSessions, {
      fallbackDurationMinutes: sessionMinutes || 90,
      resolveStatus: (s) => {
        const meta = stepProgression.getMeta(s);
        return {
          id: meta.id,
          label: meta.isTentative ? '' : meta.label,
          tone: meta.tone,
        };
      },
    });

    const resolvedActiveOrNext = !isPreEnrollmentClose
      ? (stepProgression.activeOrNextSession || nextSession)
      : null;
    const targetNextKey = resolvedActiveOrNext
      ? (resolvedActiveOrNext.availabilityId || resolvedActiveOrNext.id || `${resolvedActiveOrNext.number}-${resolvedActiveOrNext.scheduledAt}`)
      : null;
    const nextOccurrence = targetNextKey ? mapped.find((occ) => occ.key === targetNextKey) || null : null;
    const earliestOcc = mapped[0] || null;

    return {
      weeklyGroups: groupOccurrencesByTeachingWeek(mapped),
      officialCount: totalSessions > 0 ? totalSessions : canonicalSessions.length,
      previousByKey: prevLookup,
      nextSessionKey: targetNextKey,
      nextOccurrence,
      firstStartDateStr: earliestOcc?.localDate ? formatDate(earliestOcc.localDate, formatDayMonth(earliestOcc.localDate)) : null,
    };
  }, [sessions, totalSessions, sessionMinutes, cohortStatus, lifecycleId, isPreEnrollmentClose, nextSession, nowMs]);

  const nextSessionSummary = useMemo(() => {
    if (isPreEnrollmentClose || !nextOccurrence || lifecycleId === 'Cancelled' || lifecycleId === 'Completed') return null;
    return {
      num: nextOccurrence.sessionNumber,
      weekday: weekdayLabelVn(nextOccurrence.weekday),
      dateStr: formatDate(nextOccurrence.localDate, formatDayMonth(nextOccurrence.localDate)),
      rangeStr: `${nextOccurrence.localStart}–${nextOccurrence.localEnd}`,
    };
  }, [isPreEnrollmentClose, nextOccurrence, lifecycleId]);

  const content = (
    <>
      {/* Header row: Title + Reminder badge + Optional live join CTA */}
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="m-0 flex items-center gap-2 text-[15.5px] font-bold leading-6 text-rp-text">
              <CalendarDays aria-hidden="true" className="h-4.5 w-4.5 shrink-0 text-rp-brand" />
              <span>
                {audience === 'mentor'
                  ? (isPreEnrollmentClose
                      ? (officialCount > 0
                          ? trf('Lịch giảng dạy dự kiến ({0} buổi)', { 0: officialCount })
                          : tr('Lịch giảng dạy dự kiến'))
                      : (officialCount > 0
                          ? trf('Lịch giảng dạy chi tiết ({0} buổi)', { 0: officialCount })
                          : tr('Lịch giảng dạy chi tiết')))
                  : (isPreEnrollmentClose
                      ? (officialCount > 0
                          ? trf('Lịch học dự kiến ({0} buổi)', { 0: officialCount })
                          : tr('Lịch học dự kiến'))
                      : (officialCount > 0
                          ? trf('Lịch học chính thức ({0} buổi)', { 0: officialCount })
                          : tr('Lịch học chi tiết')))}
              </span>
            </h2>

            {/* The open session is already marked "Đang mở" on its card; no extra "đang diễn ra" badge here. */}
            {!isPreEnrollmentClose && reminder && reminder.kind !== 'live' && (
              <span
                className="inline-flex items-center gap-1.5 rounded-full border border-rp-brand-border bg-rp-brand-tint px-2.5 py-0.5 text-[11.5px] font-semibold leading-4 text-rp-brand-strong"
              >
                <BellRing aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                <span>{tr(reminder.label)}</span>
              </span>
            )}
          </div>

          {nextJoinState?.canJoin && nextJoinState.roomHref && (
            audience === 'mentor' ? (
              <Button variant="primary" size="sm" icon={Video} onClick={() => {
                if (!nextSession) return;
                openSessionDetail({
                  eventType: 'session', cohortId,
                  sessionId: nextSession.classSessionId ?? nextSession.id,
                  sessionNumber: nextSession.number,
                  cohortName, sessionMinutes,
                  scheduledAt: nextSession.scheduledAt || nextSession.startTime,
                  lifecycleStatus: nextSession.lifecycleStatus,
                  canJoinRoom: nextSession.canJoinRoom === true,
                  roomId: nextSession.roomId,
                  sourceSession: nextSession,
                }, 'workspace');
              }}>
                {tr('Chuẩn bị và vào buổi học')}
              </Button>
            ) : (
              <Button as={Link} to={nextJoinState.roomHref} variant="primary" size="sm" icon={Video}>
                {tr('Tham gia buổi học')}
              </Button>
            )
          )}
        </div>

        {isPreEnrollmentClose && firstStartDateStr && (
          <p className="m-0 text-[13px] leading-5 text-rp-text-2">
            {trf('Khóa học dự kiến bắt đầu vào ngày {0}.', { 0: firstStartDateStr })}
          </p>
        )}

        {!isPreEnrollmentClose && nextSessionSummary && (
          <p className="m-0 text-[13px] leading-5 text-rp-text-2">
            {nextOccurrence?.statusId === 'live' || reminder?.kind === 'live'
              ? trf('Buổi {0} đang mở · {1}.', {
                  0: nextSessionSummary.num,
                  1: nextSessionSummary.rangeStr,
                })
              : trf('Buổi {0} sẽ diễn ra vào {1}, {2} lúc {3}.', {
                  0: nextSessionSummary.num,
                  1: tr(nextSessionSummary.weekday),
                  2: nextSessionSummary.dateStr,
                  3: nextSessionSummary.rangeStr,
                })}
          </p>
        )}

        {lifecycleId === 'Cancelled' && (
          <div className="mt-2 rounded-xl border border-rp-danger-line bg-rp-danger-bg/50 px-3.5 py-2.5 text-xs text-rp-danger">
            <span className="font-semibold">{tr('Lớp học này đã bị hủy.')}</span>
            {cancellationReason && <span> {tr('Lý do')}: {cancellationReason}</span>}
          </div>
        )}
      </div>

      {/* Grouped weekly schedule list — natural scroll, balanced cards per row */}
      {weeklyGroups.length === 0 ? (
        <ContextualEmptyState
          variant="compact"
          illustration="calendar"
          title={tr('Chưa có lịch học chi tiết')}
          description={tr('Danh sách từng buổi học sẽ hiển thị tại đây ngay khi lịch chính thức được thiết lập.')}
        />
      ) : (
        <div className={cx('space-y-4', listClassName)}>
          {weeklyGroups.map((week) => (
            <section key={week.weekKey} className="@container space-y-2.5">
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-rp-line bg-rp-surface px-3.5 py-2 text-[13px] font-bold text-rp-text shadow-rp-xs">
                <CalendarDays aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-rp-text" />
                <span>{trf('Tuần {0}', { 0: week.weekNumber })}</span>
                <span aria-hidden="true" className="text-rp-brand-strong/50">·</span>
                <span className="tabular-nums">{week.rangeLabel}</span>
              </div>

              <div className={cx('grid gap-2', getBalancedWeekGridClass(week.sessions.length))}>
                {week.sessions.map((occ) => {
                  const isLiveCard = !isPreEnrollmentClose && occ.statusId === 'live';
                  const isUpcomingCard = !isPreEnrollmentClose && occ.statusId === 'upcoming';
                  const isRescheduledCard = !isPreEnrollmentClose && occ.statusId === 'rescheduled';
                  const isCancelledCard = !isPreEnrollmentClose && occ.statusId === 'cancelled';
                  const isCompletedCard = !isPreEnrollmentClose && occ.statusId === 'completed';
                  // "Chưa đến lịch" stays a plain white card; only the open session carries the Sakura emphasis.
                  const isNextHighlight = Boolean(
                    !isPreEnrollmentClose
                    && (isUpcomingCard || isLiveCard || (nextSessionKey && occ.key === nextSessionKey))
                    && occ.statusId !== 'notStarted'
                    && occ.statusTone !== 'danger'
                    && occ.statusTone !== 'success',
                  );
                  const previousLabel = previousByKey.get(occ.key);
                  const dateDisplay = formatDate(occ.localDate, formatDayMonth(occ.localDate));

                  return (
                    <article
                      key={occ.key}
                      role="button"
                      tabIndex={0}
                      onClick={() => openSessionDetail({
                        eventType: 'session',
                        cohortId,
                        courseId,
                        classSessionId: occ.sourceSession?.classSessionId ?? null,
                        sessionId: occ.sourceSession?.classSessionId ?? occ.sourceSession?.id,
                        cohortIsWorkspaceOpen: !isPreEnrollmentClose,
                        sessionNumber: occ.sessionNumber,
                        cohortName,
                        scheduledAt: occ.sourceSession?.scheduledAt || occ.sourceSession?.startTime,
                        endTime: occ.sourceSession?.endTime,
                        sessionMinutes,
                        statusLabel: occ.statusLabel,
                        lifecycleStatus: occ.sourceSession?.lifecycleStatus ?? occ.sourceSession?.status,
                        canJoinRoom: occ.sourceSession?.canJoinRoom === true,
                        tone: occ.statusTone,
                        roomId: occ.sourceSession?.roomId,
                        meetingUrl: occ.sourceSession?.meetingUrl,
                        sourceSession: occ.sourceSession,
                      }, 'workspace')}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          event.currentTarget.click();
                        }
                      }}
                      className={cx(
                        'rp-focus rp-session-card-hover flex min-w-0 cursor-pointer flex-col justify-between gap-2 rounded-xl border p-2.5 text-left motion-reduce:transform-none motion-reduce:transition-none',
                        isPreEnrollmentClose
                          ? 'border-dashed border-[#D1D5DB] bg-[#FAFAFB]'
                          : isLiveCard
                            ? 'border-rp-brand-border bg-rp-brand-tint/60 shadow-[0_1px_4px_rgba(204,75,107,0.08)]'
                            : isCompletedCard
                              // Same emphasis as the open card, in the success palette (pastel green).
                              ? 'border-rp-success-line bg-rp-success-bg/60 shadow-[0_1px_4px_rgba(22,163,74,0.07)]'
                            : isRescheduledCard
                              ? 'border-dashed border-[#93C5FD] bg-[#EFF6FF]/45'
                              : isCancelledCard
                                ? 'border-rp-danger-line/80 bg-rp-danger-bg/25'
                                : isNextHighlight
                                  ? 'border-rp-brand-border bg-rp-brand-tint/35 shadow-[0_1px_4px_rgba(204,75,107,0.08)]'
                                  : 'border-rp-line bg-rp-surface',
                      )}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className={cx('text-[13px] font-bold tabular-nums text-rp-text', isCancelledCard && 'line-through opacity-75')}>
                            {trf('Buổi {0}', { 0: occ.sessionNumber })}
                          </span>
                          {isRescheduledCard ? (
                            <RefreshCw className="h-3 w-3 shrink-0 text-[#2563EB]" aria-hidden="true" />
                          ) : isLiveCard ? (
                            <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-rp-brand motion-reduce:animate-none" aria-hidden="true" />
                          ) : isCompletedCard ? (
                            <span className="h-2 w-2 shrink-0 rounded-full bg-rp-success" aria-hidden="true" />
                          ) : isNextHighlight ? (
                            <span className="h-2 w-2 shrink-0 rounded-full bg-rp-brand" aria-hidden="true" />
                          ) : null}
                        </div>

                        <div className="space-y-1 text-[11.5px] text-rp-text-2">
                          <div className="flex items-center gap-1.5">
                            <CalendarDays aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-rp-text-muted" />
                            <span className="truncate tabular-nums">
                              {tr(weekdayLabelVn(occ.weekday))}, {dateDisplay}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Clock aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-rp-text-muted" />
                            <span className="truncate font-medium tabular-nums text-rp-text">
                              {occ.localStart}–{occ.localEnd}
                            </span>
                          </div>
                        </div>

                        {previousLabel && (
                          <p className="m-0 text-[11px] leading-4 tabular-nums text-rp-text-muted line-through">
                            {tr('Lịch cũ')}: {previousLabel}
                          </p>
                        )}
                      </div>

                      {!isPreEnrollmentClose && (occ.statusLabel || occ.sourceSession?.substituteRequestPending || occ.sourceSession?.isSubstituted) && (
                        <div className="flex flex-wrap items-center gap-1 pt-0.5">
                          {occ.statusLabel && (
                            <SessionStatusBadge tone={occ.statusTone || 'neutral'} label={tr(occ.statusLabel)} />
                          )}
                          {occ.sourceSession?.substituteRequestPending && (
                            <SessionStatusBadge tone="warning" label={tr('Chờ bố trí dạy thay')} />
                          )}
                          {occ.sourceSession?.isSubstituted && (
                            <SessionStatusBadge
                              tone="info"
                              label={trf('Dạy thay: {0}', { 0: occ.sourceSession.sessionMentorName || tr('Giáo viên khác') })}
                            />
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </>
  );

  if (embedded) {
    return <div className="space-y-3">{content}</div>;
  }

  return (
    <Card className="space-y-4 p-4 sm:p-5">
      {content}
    </Card>
  );
}
