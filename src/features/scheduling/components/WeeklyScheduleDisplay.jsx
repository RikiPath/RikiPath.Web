import { useMemo, useState } from 'react';
import { CalendarDays, Clock } from 'lucide-react';
import { Popover, Tooltip } from '@/components/ui';
import { cx } from '@/components/ui/cx.js';
import { useLocale } from '@/locales/locale.js';
import {
  groupWeeklyScheduleByDayPattern,
  normalizeWeeklyScheduleEntries,
} from '@/features/scheduling/utils/weeklyScheduleGrouping.js';

const MAX_CARD_PREVIEW_SLOTS_PER_ROW = 4;

/**
 * Shared weekly recurring schedule presenter across Admin, Mentor, and Learner workspaces.
 * - 'compact': dense table cells (1+ representative rows, inline toggle or '...' ellipsis)
 * - 'standard': adaptive shared card schedule grouped by weekday pattern with horizontal wrapping
 *   neutral pills and Popover overflow when a schedule exceeds preview capacity
 * - 'detailed' / 'summary-rows': full modal/detail grouped schedule inside a white bordered card
 */
export default function WeeklyScheduleDisplay({
  schedulePattern = null,
  weeklySessions = null,
  sessions = null,
  sessionDurationMinutes = 90,
  variant = 'standard',
  align = 'auto',
  maxVisibleGroups,
  overflowMode = 'toggle',
  title = null,
  showSlotCount = false,
  embedded = false,
  emptyText = 'Chưa có lịch học hằng tuần',
  className = '',
}) {
  const { tr, trf } = useLocale();
  const [expanded, setExpanded] = useState(false);

  const normalized = useMemo(
    () => normalizeWeeklyScheduleEntries({
      schedulePattern,
      weeklySessions,
      sessions,
      sessionDurationMinutes,
      translateFn: tr,
    }),
    [schedulePattern, weeklySessions, sessions, sessionDurationMinutes, tr],
  );

  const isGroupedDetailVariant = variant === 'detailed' || variant === 'summary-rows';
  const isCompactVariant = variant === 'compact';

  const dayPatternGroups = useMemo(
    () => groupWeeklyScheduleByDayPattern(normalized, { translateFn: tr }),
    [normalized, tr],
  );

  // Use day-pattern grouping across all variants so same-weekday multi-slot schedules
  // (e.g. Thứ 2 | 07:30–09:00, 10:15–11:45) never repeat the weekday label on separate lines.
  const activeGroups = dayPatternGroups;

  if (activeGroups.length === 0) {
    return (
      <span className={cx('text-[12.5px] leading-5 text-rp-text-muted', className)}>
        {tr(emptyText)}
      </span>
    );
  }

  const totalWeeklySessions = normalized.length;
  const effectiveLimit = maxVisibleGroups != null
    ? maxVisibleGroups
    : isCompactVariant
      ? 2
      : variant === 'standard'
        ? 2
        : Infinity;

  const isEllipsisOverflow = overflowMode === 'ellipsis';
  const isPopoverOverflow = overflowMode === 'popover';
  const hasGroupOverflow = Number.isFinite(effectiveLimit) && activeGroups.length > effectiveLimit;
  const visibleGroups = hasGroupOverflow && (!expanded || isEllipsisOverflow || isPopoverOverflow)
    ? activeGroups.slice(0, effectiveLimit)
    : activeGroups;
  const hiddenGroupSessions = hasGroupOverflow
    ? activeGroups.slice(effectiveLimit).reduce((sum, g) => sum + (g.sessionCount || g.slots?.length || 1), 0)
    : 0;

  let hiddenRowSlotSessions = 0;
  const standardPreviewGroups = (!isCompactVariant && !isGroupedDetailVariant)
    ? visibleGroups.map((group) => {
      const capSlots = isPopoverOverflow && !expanded && group.slots.length > MAX_CARD_PREVIEW_SLOTS_PER_ROW;
      if (!capSlots) return group;
      hiddenRowSlotSessions += (group.slots.length - MAX_CARD_PREVIEW_SLOTS_PER_ROW) * Math.max(1, group.weekdays.length);
      return {
        ...group,
        slots: group.slots.slice(0, MAX_CARD_PREVIEW_SLOTS_PER_ROW),
      };
    })
    : visibleGroups;

  const totalHiddenSessions = hiddenGroupSessions + hiddenRowSlotSessions;
  const hasOverflow = hasGroupOverflow || hiddenRowSlotSessions > 0;
  const hiddenCount = hasGroupOverflow ? activeGroups.length - effectiveLimit : hiddenRowSlotSessions;

  const renderToggle = () => {
    if (!hasOverflow || isEllipsisOverflow || isPopoverOverflow) return null;
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setExpanded((prev) => !prev);
        }}
        className="rp-focus inline-flex items-center rounded-md px-1.5 py-0.5 text-[12px] font-semibold text-rp-brand-strong transition-colors hover:bg-rp-brand-soft/60 hover:text-rp-brand-deep"
      >
        {expanded
          ? tr('Thu gọn')
          : trf('+ {0} khung giờ', { 0: hiddenCount })}
      </button>
    );
  };

  const showHeaderBar = Boolean(title) || (showSlotCount && totalWeeklySessions > 0);
  const renderHeaderBar = () => (
    showHeaderBar ? (
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        {title ? (
          <div className="flex min-w-0 items-center gap-1.5 text-[12.5px] font-bold leading-5 text-rp-text">
            <CalendarDays className="h-3.5 w-3.5 shrink-0 text-rp-brand" aria-hidden="true" />
            <span>{tr(title)}</span>
          </div>
        ) : (
          <span />
        )}
        {showSlotCount && totalWeeklySessions > 0 && (
          <span className="ml-auto inline-flex items-center whitespace-nowrap rounded-full border border-rp-line-strong/75 bg-rp-bg px-2.5 py-0.5 text-[11.5px] font-semibold leading-4 tabular-nums text-rp-text-2">
            {trf('{0} buổi/tuần', { 0: totalWeeklySessions })}
          </span>
        )}
      </div>
    ) : null
  );

  const renderDayPatternList = (groupsList) => (
    <div className="divide-y divide-rp-line/65 rounded-xl border border-rp-line/80 bg-rp-surface">
      {groupsList.map((group) => (
        <div
          key={group.key}
          className="flex items-start justify-between gap-x-3 gap-y-1.5 px-3 py-2 text-[12.5px]"
        >
          <span className="shrink-0 pt-0.5 font-semibold leading-4 text-rp-text">
            {group.fullDaysText}
          </span>
          <div className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-1.5">
            {group.slots.map((slot) => (
              <span
                key={slot.key}
                className="inline-flex items-center whitespace-nowrap rounded-md border border-rp-line/85 bg-rp-bg-2/75 px-2 py-0.5 text-[12px] font-medium leading-4 tabular-nums text-rp-text"
              >
                {slot.timeRange}
              </span>
            ))}
          </div>
        </div>
      ))}
    </div>
  );

  if (isGroupedDetailVariant) {
    return (
      <div className={cx(embedded ? 'space-y-0' : 'space-y-2.5', className)}>
        {showHeaderBar && (
          <div
            className={cx(
              'flex flex-wrap items-center justify-between gap-3',
              embedded && 'border-b border-[var(--rp-drawer-inset-border,var(--color-rp-line))]/80 pb-3',
            )}
          >
            {title ? (
              <div className="flex min-w-0 items-center gap-2 text-sm font-bold leading-5 text-[color:var(--rp-heading,var(--rp-drawer-title,var(--color-rp-text)))]">
                <CalendarDays className="h-4 w-4 shrink-0 text-rp-brand" aria-hidden="true" />
                <span>{tr(title)}</span>
              </div>
            ) : (
              <span />
            )}
            {showSlotCount && totalWeeklySessions > 0 && (
              <span className="ml-auto inline-flex items-center whitespace-nowrap rounded-full border border-[var(--rp-drawer-inset-border,var(--color-rp-line-strong))] bg-[var(--rp-drawer-inset-bg,var(--color-rp-bg))] px-2.5 py-0.5 text-[12px] font-semibold leading-4 tabular-nums text-rp-text-2">
                {trf('{0} buổi/tuần', { 0: totalWeeklySessions })}
              </span>
            )}
          </div>
        )}
        <div
          className={cx(
            'divide-y divide-[var(--rp-drawer-inset-border,var(--color-rp-line))]/80',
            !embedded && 'overflow-hidden rounded-xl border border-[var(--rp-drawer-inset-border,var(--color-rp-line))] bg-[var(--rp-drawer-card-bg,var(--color-rp-surface))]',
          )}
        >
          {visibleGroups.map((group) => (
            <div
              key={group.key}
              className={cx(
                'flex min-h-[48px] flex-col justify-center gap-2 py-3 text-[13px] sm:flex-row sm:items-center sm:justify-between sm:gap-x-4',
                embedded ? 'px-0 last:pb-0' : 'px-4 py-2.5',
              )}
            >
              <span className="shrink-0 font-semibold leading-6 text-[color:var(--rp-heading,var(--color-rp-text))] sm:min-w-[80px]">
                {group.fullDaysText}
              </span>
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 sm:justify-end">
                {group.slots.map((slot) => (
                  <span
                    key={slot.key}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-rp-brand-border bg-rp-brand-soft/80 px-2.5 py-1 text-[12.5px] font-semibold leading-4 tabular-nums text-rp-brand-deep shadow-[0_1px_2px_rgba(181,61,92,0.08)]"
                  >
                    <Clock className="h-3.5 w-3.5 shrink-0 text-rp-brand-pressed" aria-hidden="true" />
                    <span>{slot.timeRange}</span>
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
        {hasOverflow && <div className={embedded ? 'pt-2' : undefined}>{renderToggle()}</div>}
      </div>
    );
  }

  if (variant === 'compact') {
    const isCentered = align === 'center';
    const isLeft = align === 'left';
    const containerCls = isCentered
      ? 'mx-auto flex w-fit max-w-full min-w-0 flex-col items-center gap-1 text-center'
      : isLeft
        ? 'flex min-w-0 flex-col items-start gap-1 text-left'
        : 'inline-flex min-w-0 max-w-full flex-col gap-1 align-top';
    const rowCls = isCentered
      ? 'flex flex-wrap items-baseline justify-center gap-x-1.5 gap-y-0.5 text-[13px] leading-5'
      : 'flex flex-wrap items-baseline justify-start gap-x-1.5 gap-y-0.5 text-[13px] leading-5';

    const fullScheduleTooltip = hasOverflow && isEllipsisOverflow
      ? activeGroups.map((g) => `${g.fullDaysText} | ${g.timeRangesText || g.timeRange}`).join(' · ')
      : undefined;

    const compactNode = (
      <div className={cx(containerCls, className)}>
        {visibleGroups.map((group, idx) => {
          const isLastVisibleWithEllipsis = hasOverflow && isEllipsisOverflow && idx === visibleGroups.length - 1;
          const timeText = group.timeRangesText || group.timeRange || '';
          return (
            <div
              key={group.key}
              className={rowCls}
            >
              <span className="shrink-0 font-semibold text-rp-text">{group.fullDaysText}</span>
              <span aria-hidden="true" className="text-rp-text-muted">|</span>
              <span className="font-medium tabular-nums text-rp-text-2">
                {timeText}
                {isLastVisibleWithEllipsis && (
                  <span aria-hidden="true" className="ml-1 font-semibold text-rp-text-muted">…</span>
                )}
              </span>
            </div>
          );
        })}
        {hasOverflow && !isEllipsisOverflow && (
          <div className={cx('pt-0.5', isCentered && 'flex justify-center')}>{renderToggle()}</div>
        )}
      </div>
    );

    if (fullScheduleTooltip) {
      return <Tooltip content={fullScheduleTooltip}>{compactNode}</Tooltip>;
    }
    return compactNode;
  }

  return (
    <div className={cx('flex min-w-0 flex-col gap-2', className)}>
      {renderHeaderBar()}
      {renderDayPatternList(standardPreviewGroups)}
      {hasOverflow && (
        isPopoverOverflow ? (
          <div className="flex items-center">
            <Popover
              align="start"
              label={tr(title || 'Lịch học hằng tuần')}
              panelClassName="w-[min(400px,calc(100vw-24px))] p-3.5"
              trigger={
                <button
                  type="button"
                  onClick={(e) => e.stopPropagation()}
                  className="rp-focus inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[12px] font-semibold text-rp-brand-strong transition-colors hover:bg-rp-brand-tint/75 hover:text-rp-brand-deep"
                >
                  <span>
                    {totalHiddenSessions > 0
                      ? trf('Xem đầy đủ lịch học (+{0} buổi)', { 0: totalHiddenSessions })
                      : tr('Xem đầy đủ lịch học')}
                  </span>
                </button>
              }
            >
              <div className="space-y-2.5">
                {renderHeaderBar()}
                {renderDayPatternList(activeGroups)}
              </div>
            </Popover>
          </div>
        ) : (
          <div>{renderToggle()}</div>
        )
      )}
    </div>
  );
}
