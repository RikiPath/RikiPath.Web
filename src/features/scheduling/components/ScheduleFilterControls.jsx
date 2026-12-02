import { useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  Clock,
  GraduationCap,
  Search,
} from 'lucide-react';
import { CustomSelect, SearchInput, TimeInput } from '@/components/ui/core.jsx';
import {
  ActiveFilterBar,
  DatePicker,
  FilterChip,
  FilterPopover,
  FilterPopoverSection,
} from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import {
  LIST_REGISTRATION_STATUS_OPTIONS,
  REGISTRATION_EVENT_TYPE_OPTIONS,
  REGISTRATION_JLPT_FILTER_OPTIONS,
  SCHEDULE_EVENT_TYPE_OPTIONS,
  SCHEDULE_SORT_OPTIONS,
  SCHEDULE_STATUS_OPTIONS,
  clockFromMinutes,
} from '@/features/scheduling/utils/slotPlannerModel.js';
import { formatShortDateVn } from '@/features/scheduling/utils/calendarGeometry.js';
import { formatJlptLevel } from '@/utils/jlptLevel.js';

/**
 * Accessible Custom Listbox for Status Filter with semantic color dots, checkmark,
 * keyboard navigation (ArrowUp/ArrowDown/Home/End/Enter/Escape), and count badges.
 * Built on the unified shared CustomSelect component.
 */
export function StatusDotListbox({
  value = 'ALL',
  onChange,
  options = SCHEDULE_STATUS_OPTIONS,
  countsByStatus = null,
  label = 'Trạng thái',
}) {
  const { tr } = useLocale();

  const formattedOptions = useMemo(
    () =>
      options.map((opt) => ({
        value: opt.id,
        label: opt.label,
        dotClass: opt.dotClass,
        count: countsByStatus ? countsByStatus[opt.id] : null,
      })),
    [options, countsByStatus],
  );

  return (
    <CustomSelect
      fitContent
      value={value}
      onChange={(nextVal) => onChange?.(nextVal)}
      options={formattedOptions}
      label={tr(label)}
      size="sm"
      align="end"
      dataTestId="status-filter-listbox-trigger"
      testIdPrefix="status-filter-option"
      className="shrink-0"
      triggerClassName="max-w-[220px]"
    />
  );
}

/**
 * Compact "Bộ lọc nâng cao" (More Filters) Popover combining:
 * - Date Range preset & custom From/To picker
 * - Time-of-Day preset (Sáng / Trưa / Chiều / Tối from policy.dayparts) & custom Start/End clock
 * - Event Type (Loại lịch: Tất cả / Buổi lớp nhóm / Khung giờ đăng ký / Khung đang chọn)
 * - Smart Sort selector (for Table mode)
 */
export function ScheduleMoreFiltersPopover({
  policy,
  proposalMode = false,
  displayMode = 'calendar',
  statusFilter = 'ALL',
  statusOptions = null,
  onStatusChange = null,
  eventTypeOptions = null,
  jlptLevelFilter = 'ALL',
  onJlptLevelChange = null,
  searchQuery = '',
  onSearchChange = null,
  dateFilterMode = 'view', // 'view' | 'upcoming' | 'past' | 'today' | 'week' | 'month' | 'custom'
  customFromDate = '',
  customToDate = '',
  onDateFilterChange,
  timeFilterCode = 'ALL', // 'ALL' | daypart.code | 'CUSTOM'
  customStartTime = '07:00',
  customEndTime = '22:00',
  showTimeFilter = true,
  onTimeFilterChange,
  eventTypeFilter = 'ALL',
  onEventTypeChange,
  sortBy = 'smart',
  sortDirection = 'asc',
  sortOptions = SCHEDULE_SORT_OPTIONS,
  onSortChange,
  onResetAll,
  activeFilterCount = 0,
}) {
  const { tr } = useLocale();
  const [open, setOpen] = useState(false);

  const resolvedTypeOptions = useMemo(
    () => eventTypeOptions || SCHEDULE_EVENT_TYPE_OPTIONS,
    [eventTypeOptions],
  );
  const useSyncedStatusSection = Boolean(onStatusChange && (proposalMode || statusOptions));
  const hasAnyResettable = activeFilterCount > 0 || (useSyncedStatusSection && statusFilter !== 'ALL');

  const dayparts = useMemo(() => {
    const raw = policy?.dayparts || [
      { code: 'Morning', label: 'Buổi sáng', localStart: '07:00', localEnd: '11:00', startMin: 420, endMin: 660 },
      { code: 'Noon', label: 'Buổi trưa', localStart: '11:00', localEnd: '14:00', startMin: 660, endMin: 840 },
      { code: 'Afternoon', label: 'Buổi chiều', localStart: '13:00', localEnd: '18:00', startMin: 780, endMin: 1080 },
      { code: 'Evening', label: 'Buổi tối', localStart: '18:00', localEnd: '22:00', startMin: 1080, endMin: 1320 },
    ];
    return raw;
  }, [policy?.dayparts]);

  return (
    <FilterPopover
      open={open}
      onOpenChange={setOpen}
      align="end"
      size="sm"
      label="Bộ lọc"
      panelTitle="Bộ lọc & sắp xếp"
      ariaLabel="Bộ lọc & sắp xếp nâng cao"
      activeCount={activeFilterCount}
      hasReset={hasAnyResettable}
      onReset={() => onResetAll?.()}
      resetLabel="Xóa bộ lọc"
      triggerTestId="more-filters-trigger"
      resetTestId="reset-all-filters-btn"
      triggerClassName="!h-9 rounded-xl px-3 text-[12px]"
      panelClassName="w-[330px] max-w-[92vw] p-3.5 text-[12.5px]"
    >
      <div className="space-y-3.5">
        {/* 0. Tìm kiếm tên lớp (List / Proposal mode) */}
        {onSearchChange && (
          <div>
            <SearchInput
              size="sm"
              data-testid="schedule-search-input"
              label={tr('Tìm kiếm lớp học')}
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              onClear={() => onSearchChange('')}
              placeholder={tr('Nhập tên lớp, cấp độ JLPT (VD: N4)…')}
            />
          </div>
        )}

        {/* 1. Loại lịch (legacy mode only; when synced with toolbar StatusDotListbox, status lives outside) */}
        {!useSyncedStatusSection && (
          <FilterPopoverSection label="Loại lịch">
            <div className="grid grid-cols-2 gap-1.5">
              {resolvedTypeOptions.map((opt) => (
                <FilterChip
                  key={opt.id}
                  data-testid={`event-type-filter-${opt.id}`}
                  active={eventTypeFilter === opt.id}
                  dotClass={opt.dotClass}
                  onClick={() => onEventTypeChange?.(opt.id)}
                  className="w-full justify-start py-1.5 text-left text-[11.5px]"
                >
                  {tr(opt.label)}
                </FilterChip>
              ))}
            </div>
          </FilterPopoverSection>
        )}

        {/* 1b. Cấp độ JLPT */}
        {onJlptLevelChange && (
          <FilterPopoverSection label="Cấp độ JLPT" icon={GraduationCap}>
            <div className="flex flex-wrap gap-1.5">
              {REGISTRATION_JLPT_FILTER_OPTIONS.map((opt) => (
                <FilterChip
                  key={opt.id}
                  data-testid={`jlpt-level-filter-${opt.id}`}
                  active={jlptLevelFilter === opt.id}
                  onClick={() => onJlptLevelChange(opt.id)}
                  className="text-[11.5px]"
                >
                  {tr(opt.label)}
                </FilterChip>
              ))}
            </div>
          </FilterPopoverSection>
        )}

        {/* 2. Khoảng ngày (Date Range Filter) */}
        <FilterPopoverSection label="Khoảng ngày" icon={CalendarIcon}>
          <div className="flex flex-wrap gap-1.5">
            {(displayMode === 'list'
              ? [
                { id: 'view', label: 'Toàn bộ thời gian' },
                { id: 'upcoming', label: 'Sắp diễn ra' },
                { id: 'past', label: 'Lịch sử' },
                { id: 'today', label: 'Hôm nay' },
                { id: 'week', label: 'Tuần này' },
                { id: 'month', label: 'Tháng này' },
                { id: 'custom', label: 'Tùy chọn' },
              ]
              : [
                { id: 'view', label: 'Theo khung lịch' },
                { id: 'today', label: 'Hôm nay' },
                { id: 'week', label: 'Tuần này' },
                { id: 'month', label: 'Tháng này' },
                { id: 'custom', label: 'Tùy chọn' },
              ]).map((preset) => (
              <FilterChip
                key={preset.id}
                data-testid={`date-filter-preset-${preset.id}`}
                active={dateFilterMode === preset.id}
                onClick={() => onDateFilterChange?.({ mode: preset.id, from: customFromDate, to: customToDate })}
                className="text-[11.5px]"
              >
                {tr(preset.label)}
              </FilterChip>
            ))}
          </div>
          {dateFilterMode === 'custom' && (
            <div className="mt-2 grid grid-cols-2 gap-2 rounded-xl border border-rp-line bg-rp-bg-2/60 p-2">
              <DatePicker
                size="sm"
                fullWidth
                label={tr('Từ ngày')}
                value={customFromDate}
                max={customToDate || undefined}
                onChange={(iso) => onDateFilterChange?.({ mode: 'custom', from: iso || '', to: customToDate })}
                triggerClassName="bg-rp-surface"
              />
              <DatePicker
                size="sm"
                fullWidth
                label={tr('Đến ngày')}
                min={customFromDate || undefined}
                value={customToDate}
                onChange={(iso) => onDateFilterChange?.({ mode: 'custom', from: customFromDate, to: iso || '' })}
                triggerClassName="bg-rp-surface"
              />
            </div>
          )}
        </FilterPopoverSection>

        {/* 3. Khoảng giờ trong ngày (Time Filter) */}
        {showTimeFilter && (
          <FilterPopoverSection label="Khung giờ trong ngày" icon={Clock}>
            <div className="flex flex-wrap gap-1.5">
              <FilterChip
                data-testid="time-filter-ALL"
                active={timeFilterCode === 'ALL'}
                onClick={() => onTimeFilterChange?.({ code: 'ALL', start: customStartTime, end: customEndTime })}
                className="text-[11.5px]"
              >
                {tr('Tất cả giờ')}
              </FilterChip>
              {dayparts.map((dp) => {
                const startClock = dp.localStart || clockFromMinutes(dp.startMin);
                const endClock = dp.localEnd || clockFromMinutes(dp.endMin);
                return (
                  <FilterChip
                    key={dp.code}
                    data-testid={`time-filter-${dp.code}`}
                    active={timeFilterCode === dp.code}
                    onClick={() => onTimeFilterChange?.({ code: dp.code, start: startClock, end: endClock })}
                    className="text-[11.5px]"
                  >
                    {tr(dp.label)} ({startClock}–{endClock})
                  </FilterChip>
                );
              })}
              <FilterChip
                data-testid="time-filter-CUSTOM"
                active={timeFilterCode === 'CUSTOM'}
                onClick={() => onTimeFilterChange?.({ code: 'CUSTOM', start: customStartTime, end: customEndTime })}
                className="text-[11.5px]"
              >
                {tr('Giờ tùy chọn')}
              </FilterChip>
            </div>
            {timeFilterCode === 'CUSTOM' && (
              <div className="mt-2.5 grid grid-cols-2 gap-2.5 rounded-xl border border-rp-line bg-rp-bg-2/60 p-2.5">
                <TimeInput
                  data-testid="custom-time-start"
                  size="sm"
                  label={tr('Từ giờ')}
                  value={customStartTime}
                  onChange={(e) => onTimeFilterChange?.({ code: 'CUSTOM', start: e.target.value, end: customEndTime })}
                />
                <TimeInput
                  data-testid="custom-time-end"
                  size="sm"
                  label={tr('Đến giờ')}
                  value={customEndTime}
                  onChange={(e) => onTimeFilterChange?.({ code: 'CUSTOM', start: customStartTime, end: e.target.value })}
                />
              </div>
            )}
          </FilterPopoverSection>
        )}

        {/* 4. Sắp xếp thông minh (Smart Sorting) */}
        {onSortChange && (
          <div className="pt-0.5">
            <div className="flex items-center gap-1.5">
              <CustomSelect
                size="sm"
                label={tr('Tiêu chí sắp xếp')}
                dataTestId="schedule-sort-by-select"
                value={sortBy}
                onChange={(val) => onSortChange({ sortBy: val, sortDirection })}
                options={sortOptions.map((opt) => ({ value: opt.id, label: opt.label }))}
                className="flex-1"
              />
              {sortBy !== 'smart' && sortBy !== 'default' && sortBy !== 'newest' && sortBy !== 'oldest' && (
                <button
                  type="button"
                  data-testid="schedule-sort-dir-btn"
                  onClick={() => onSortChange({ sortBy, sortDirection: sortDirection === 'asc' ? 'desc' : 'asc' })}
                  className="inline-flex h-9 items-center rounded-xl border border-rp-line bg-rp-surface px-2.5 text-[11.5px] font-semibold text-rp-text-2 hover:bg-rp-bg-2"
                >
                  {sortDirection === 'asc' ? tr('Tăng dần ↑') : tr('Giảm dần ↓')}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </FilterPopover>
  );
}

/**
 * Compact active filter chips bar rendered below the toolbar ONLY when one or more filters are active.
 */
export function ActiveScheduleFilterBar({
  statusFilter = 'ALL',
  statusOptions = SCHEDULE_STATUS_OPTIONS,
  onClearStatus,
  eventTypeFilter = 'ALL',
  eventTypeOptions = SCHEDULE_EVENT_TYPE_OPTIONS,
  onClearEventType,
  jlptLevelFilter = 'ALL',
  onClearJlptLevel,
  searchQuery = '',
  onClearSearch,
  dateFilterMode = 'view',
  customFromDate = '',
  customToDate = '',
  onClearDate,
  timeFilterCode = 'ALL',
  timeFilterLabel = '',
  onClearTime,
  onResetAll,
  totalFilteredCount = 0,
}) {
  const { tr } = useLocale();
  const trimmedSearch = String(searchQuery || '').trim();

  const statusOpt = statusOptions.find((o) => o.id === statusFilter)
    || LIST_REGISTRATION_STATUS_OPTIONS.find((o) => o.id === statusFilter)
    || SCHEDULE_STATUS_OPTIONS.find((o) => o.id === statusFilter);
  const typeOpt = eventTypeOptions.find((o) => o.id === eventTypeFilter)
    || REGISTRATION_EVENT_TYPE_OPTIONS.find((o) => o.id === eventTypeFilter)
    || SCHEDULE_EVENT_TYPE_OPTIONS.find((o) => o.id === eventTypeFilter);

  const dateChipText =
    dateFilterMode === 'upcoming'
      ? tr('Sắp diễn ra')
      : dateFilterMode === 'past'
        ? tr('Lịch sử')
        : dateFilterMode === 'today'
          ? tr('Hôm nay')
          : dateFilterMode === 'week'
            ? tr('Tuần này')
            : dateFilterMode === 'month'
              ? tr('Tháng này')
              : dateFilterMode === 'custom'
                ? `${customFromDate ? formatShortDateVn(customFromDate) : '…'} – ${customToDate ? formatShortDateVn(customToDate) : '…'}`
                : '';

  const items = [];
  if (trimmedSearch) {
    items.push({ key: 'search', icon: Search, label: trimmedSearch, onClear: onClearSearch, clearLabel: 'Xóa từ khóa tìm kiếm' });
  }
  if (statusFilter !== 'ALL' && statusOpt) {
    items.push({ key: 'status', dotClass: statusOpt.dotClass, label: tr(statusOpt.label), onClear: onClearStatus, clearLabel: 'Bỏ lọc trạng thái' });
  }
  if (eventTypeFilter !== 'ALL' && typeOpt) {
    items.push({ key: 'eventType', dotClass: typeOpt.dotClass, label: tr(typeOpt.label), onClear: onClearEventType, clearLabel: 'Bỏ lọc loại lịch' });
  }
  if (jlptLevelFilter !== 'ALL') {
    items.push({ key: 'jlpt', label: formatJlptLevel(jlptLevelFilter), onClear: onClearJlptLevel, clearLabel: 'Bỏ lọc cấp độ JLPT' });
  }
  if (dateFilterMode !== 'view' && dateChipText) {
    items.push({ key: 'date', label: dateChipText, onClear: onClearDate, clearLabel: 'Bỏ lọc ngày' });
  }
  if (timeFilterCode !== 'ALL' && timeFilterLabel) {
    items.push({ key: 'time', label: timeFilterLabel, onClear: onClearTime, clearLabel: 'Bỏ lọc giờ' });
  }

  return (
    <ActiveFilterBar
      items={items}
      count={totalFilteredCount}
      onResetAll={onResetAll}
      testId="active-schedule-filter-bar"
      clearAllTestId="clear-all-active-filters-btn"
      className="rounded-none border-x-0 border-t-0 border-b border-rp-line bg-rp-row-hover px-4 py-1.5 text-[11.5px]"
    />
  );
}
