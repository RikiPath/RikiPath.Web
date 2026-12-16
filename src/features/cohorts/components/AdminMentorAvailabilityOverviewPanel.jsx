import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Filter,
  RotateCcw,
  X,
} from 'lucide-react';
import {
  Badge,
  Banner,
  Button,
  ContextualEmptyState,
  CustomSelect,
  DataRefreshBoundary,
  Modal,
  Tooltip,
  UserAvatar,
  cx,
} from '@/components/ui';
import {
  AdminDataTable,
  AdminToolbar,
} from '@/features/admin/components/AdminPrimitives.jsx';
import { getAdminMentorAvailabilityOverview } from '@/features/cohorts/api/cohortApi.js';
import {
  shiftDateKey,
  toVnDateKey,
} from '@/features/scheduling/utils/calendarGeometry.js';
import { useLocale } from '@/locales/locale.js';

const LEVEL_CODES = ['N5', 'N4', 'N3', 'N2'];

const DAYPARTS = Object.freeze([
  { value: 'ALL', label: 'Tất cả khung giờ', startMinute: 7 * 60, endMinute: 22 * 60 },
  { value: 'MORNING', label: 'Sáng (07:00–11:00)', startMinute: 7 * 60, endMinute: 11 * 60 },
  { value: 'NOON', label: 'Trưa (11:00–13:00)', startMinute: 11 * 60, endMinute: 13 * 60 },
  { value: 'AFTERNOON', label: 'Chiều (13:00–18:00)', startMinute: 13 * 60, endMinute: 18 * 60 },
  { value: 'EVENING', label: 'Tối (18:00–22:00)', startMinute: 18 * 60, endMinute: 22 * 60 },
]);

const SHORT_WEEKDAY_LABEL = Object.freeze({
  1: 'T2',
  2: 'T3',
  3: 'T4',
  4: 'T5',
  5: 'T6',
  6: 'T7',
  0: 'CN',
});

function getVnMondayKey(dateLike = new Date()) {
  const key = toVnDateKey(dateLike);
  const dt = new Date(`${key}T12:00:00+07:00`);
  const dow = dt.getUTCDay(); // safe because 12:00+07:00 is 05:00 UTC on same calendar date
  const offset = (dow + 6) % 7;
  return shiftDateKey(key, -offset);
}

function formatDayMonth(dateKey) {
  if (!dateKey || typeof dateKey !== 'string') return '';
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  return `${parts[2]}/${parts[1]}`;
}

function formatDateKeyFull(dateKey) {
  if (!dateKey || typeof dateKey !== 'string') return '—';
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function overlapMinutes(aStart, aEnd, bStart, bEnd) {
  return Math.max(0, Math.min(aEnd, bEnd) - Math.max(aStart, bStart));
}

function hasFreeFitInDaypart(dayObj, daypartObj, minMinutes = 90) {
  if (!dayObj || !daypartObj) return false;
  const freeWindows = Array.isArray(dayObj.freeWindows) ? dayObj.freeWindows : [];
  return freeWindows.some(
    (w) => overlapMinutes(w.startMinute, w.endMinute, daypartObj.startMinute, daypartObj.endMinute) >= minMinutes,
  );
}

function busyKindBadgeLabel(kind, isSubstitute, tr) {
  if (isSubstitute) return tr('Dạy thay');
  if (kind === 'PendingInvitation') return tr('Chờ nhận lớp');
  if (kind === 'Proposal') return tr('Đề xuất duyệt');
  return tr('Đang dạy');
}

export default function AdminMentorAvailabilityOverviewPanel() {
  const { tr, trf } = useLocale();

  const [weekMondayKey, setWeekMondayKey] = useState(() => getVnMondayKey(new Date()));
  const [levelFilter, setLevelFilter] = useState('ALL');
  const [daypartFilter, setDaypartFilter] = useState('ALL');
  const [dayKeyFilter, setDayKeyFilter] = useState('ALL');
  const [onlyFreeInFilter, setOnlyFreeInFilter] = useState(false);
  const [search, setSearch] = useState('');

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [selectedMentor, setSelectedMentor] = useState(null);

  const reqSeqRef = useRef(0);
  const weekEndKey = useMemo(() => shiftDateKey(weekMondayKey, 6), [weekMondayKey]);
  const fromUtc = useMemo(() => new Date(`${weekMondayKey}T00:00:00+07:00`).toISOString(), [weekMondayKey]);
  const toUtc = useMemo(
    () => new Date(`${shiftDateKey(weekMondayKey, 7)}T00:00:00+07:00`).toISOString(),
    [weekMondayKey],
  );

  const fetchOverview = useCallback(async ({ initial = false } = {}) => {
    const seq = ++reqSeqRef.current;
    if (initial) setLoading(true);
    else setRefreshing(true);
    try {
      const res = await getAdminMentorAvailabilityOverview({
        fromUtc,
        toUtc,
        level: levelFilter !== 'ALL' ? levelFilter : undefined,
      });
      if (seq !== reqSeqRef.current) return;
      setData(res || null);
      setLoadError(null);
      setHasLoaded(true);
    } catch (error) {
      if (seq !== reqSeqRef.current) return;
      setLoadError(error);
    } finally {
      if (seq === reqSeqRef.current) {
        if (initial) setLoading(false);
        else setRefreshing(false);
      }
    }
  }, [fromUtc, toUtc, levelFilter]);

  useEffect(() => {
    let alive = true;
    const timer = window.setTimeout(() => {
      if (!alive) return;
      fetchOverview({ initial: !hasLoaded });
    }, 0);
    return () => {
      alive = false;
      window.clearTimeout(timer);
      reqSeqRef.current += 1;
    };
  }, [fetchOverview, hasLoaded]);

  const activeDaypart = useMemo(
    () => DAYPARTS.find((d) => d.value === daypartFilter) || DAYPARTS[0],
    [daypartFilter],
  );

  const days = useMemo(() => (Array.isArray(data?.days) ? data.days : []), [data]);
  const allMentors = useMemo(() => (Array.isArray(data?.mentors) ? data.mentors : []), [data]);
  const effectiveDayKeyFilter = useMemo(
    () => (dayKeyFilter !== 'ALL' && days.some((d) => d.dateKey === dayKeyFilter) ? dayKeyFilter : 'ALL'),
    [dayKeyFilter, days],
  );

  const filteredMentors = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allMentors.filter((mentor) => {
      if (q) {
        const busyNames = (mentor.days || [])
          .flatMap((d) => (d.busySessions || []).map((s) => s.cohortName || ''))
          .join(' ');
        const hay = `${mentor.name || ''} ${mentor.email || ''} ${(mentor.teachingLevels || []).join(' ')} ${busyNames}`
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      if (onlyFreeInFilter) {
        const mentorDays = Array.isArray(mentor.days) ? mentor.days : [];
        const targetDays = effectiveDayKeyFilter !== 'ALL'
          ? mentorDays.filter((d) => d.dateKey === effectiveDayKeyFilter)
          : mentorDays;
        const anyFree = targetDays.some((d) => hasFreeFitInDaypart(d, activeDaypart, 90));
        if (!anyFree) return false;
      }

      return true;
    });
  }, [allMentors, search, onlyFreeInFilter, effectiveDayKeyFilter, activeDaypart]);

  const visibleDays = useMemo(() => {
    if (effectiveDayKeyFilter === 'ALL') return days;
    return days.filter((d) => d.dateKey === effectiveDayKeyFilter);
  }, [days, effectiveDayKeyFilter]);

  const hasFilters = search.trim() !== ''
    || levelFilter !== 'ALL'
    || daypartFilter !== 'ALL'
    || effectiveDayKeyFilter !== 'ALL'
    || onlyFreeInFilter;

  const resetFilters = () => {
    setSearch('');
    setLevelFilter('ALL');
    setDaypartFilter('ALL');
    setDayKeyFilter('ALL');
    setOnlyFreeInFilter(false);
  };

  const todayKey = toVnDateKey(new Date());
  const thisMondayKey = getVnMondayKey(new Date());

  const columns = useMemo(() => {
    const mentorCol = {
      key: 'mentor',
      header: tr('Giáo viên'),
      alignment: 'left',
      flexWeight: 1.8,
      minWidth: '215px',
      maxWidth: '280px',
      sortValue: (row) => row.name || '',
      render: (row) => (
        <div className="flex min-w-0 items-start gap-2.5 py-0.5">
          <UserAvatar src={row.avatarUrl || undefined} name={row.name} size={32} />
          <div className="min-w-0 flex-1 space-y-1">
            <p className="m-0 truncate text-sm font-semibold text-rp-text" title={row.name || ''}>
              {row.name || '—'}
            </p>
            <div className="flex flex-wrap items-center gap-1">
              {(row.teachingLevels || []).map((lv) => (
                <Badge key={lv} tone="brand" size="sm" icon={false}>
                  {lv}
                </Badge>
              ))}
              {(!row.teachingLevels || row.teachingLevels.length === 0) && row.jlptLevel && (
                <Badge tone="neutral" size="sm" icon={false}>
                  {row.jlptLevel}
                </Badge>
              )}
            </div>
            <p className="m-0 text-xs text-rp-text-muted tabular-nums">
              {trf('{0} buổi dạy · {1}h trống', {
                0: row.busySessionCount ?? 0,
                1: row.totalFreeHours ?? 0,
              })}
            </p>
          </div>
        </div>
      ),
    };

    const dayCols = visibleDays.map((day) => {
      const isToday = day.dateKey === todayKey;
      const shortDay = SHORT_WEEKDAY_LABEL[day.weekday] || day.weekdayLabel;
      return {
        key: `day-${day.dateKey}`,
        header: `${shortDay} · ${formatDayMonth(day.dateKey)}`,
        alignment: 'left',
        flexWeight: 1.15,
        minWidth: '150px',
        maxWidth: '220px',
        render: (row) => {
          const dayData = (row.days || []).find((d) => d.dateKey === day.dateKey);
          if (!dayData) return <span className="text-xs text-rp-text-muted">—</span>;

          const freeWindows = Array.isArray(dayData.freeWindows) ? dayData.freeWindows : [];
          const busySessions = Array.isArray(dayData.busySessions) ? dayData.busySessions : [];
          const hasDaypartFilter = daypartFilter !== 'ALL';
          const fitsDaypart = hasFreeFitInDaypart(dayData, activeDaypart, 90);

          return (
            <div
              className={cx(
                'space-y-1.5 rounded-lg p-1.5',
                isToday && 'bg-rp-brand-tint/25 ring-1 ring-rp-brand-border/50',
              )}
            >
              {hasDaypartFilter && (
                <div>
                  <Badge tone={fitsDaypart ? 'success' : 'warning'} size="sm" icon={false}>
                    {fitsDaypart ? tr('Trống khung lọc') : tr('Bận khung lọc')}
                  </Badge>
                </div>
              )}

              {dayData.isFullDayFree ? (
                <div className="rounded-md border border-rp-success-line bg-rp-success-bg/70 px-2 py-1 text-xs font-medium text-rp-success">
                  <div>{tr('Trống cả ngày')}</div>
                  <div className="tabular-nums opacity-85">
                    {data?.dayStartTime || '07:00'}–{data?.dayEndTime || '22:00'}
                  </div>
                </div>
              ) : (
                <>
                  {freeWindows.length > 0 ? (
                    <div className="space-y-1">
                      {freeWindows.map((w, idx) => (
                        <div
                          key={`${w.startLocal}-${w.endLocal}-${idx}`}
                          className="flex items-center justify-between gap-1 rounded-md border border-rp-success-line/80 bg-rp-success-bg/60 px-2 py-0.5 text-xs text-rp-success tabular-nums"
                        >
                          <span className="font-medium">
                            {w.startLocal}–{w.endLocal}
                          </span>
                          {w.canFit90Min && (
                            <span className="text-xs opacity-80">{tr('Trống')}</span>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-md border border-rp-line bg-rp-bg-2 px-2 py-0.5 text-xs text-rp-text-muted">
                      {tr('Kín lịch trong ngày')}
                    </div>
                  )}

                  {busySessions.length > 0 && (
                    <div className="space-y-1 pt-0.5">
                      {busySessions.map((b, idx) => {
                        const tooltipText = [
                          `${b.startLocal}–${b.endLocal}`,
                          b.cohortName,
                          b.level ? `(${b.level})` : '',
                          b.sessionNumber ? trf('Buổi {0}', { 0: b.sessionNumber }) : '',
                          b.isSubstitute ? tr('Dạy thay') : '',
                          b.kind === 'PendingInvitation' ? tr('Chờ nhận lớp') : '',
                        ]
                          .filter(Boolean)
                          .join(' · ');

                        return (
                          <Tooltip key={`${b.sessionId || idx}-${b.startLocal}`} block content={tooltipText} side="top">
                            <div
                              className={cx(
                                'truncate rounded-md border px-2 py-0.5 text-xs tabular-nums',
                                b.kind === 'PendingInvitation'
                                  ? 'border-rp-warning-line bg-rp-warning-bg/70 text-rp-warning'
                                  : 'border-rp-brand-border/70 bg-rp-brand-tint/50 text-rp-brand-strong',
                              )}
                            >
                              <span className="font-semibold">{b.startLocal}–{b.endLocal}</span>
                              {' · '}
                              <span>{b.cohortName}</span>
                            </div>
                          </Tooltip>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>
          );
        },
      };
    });

    return [mentorCol, ...dayCols];
  }, [visibleDays, todayKey, daypartFilter, activeDaypart, data?.dayStartTime, data?.dayEndTime, tr, trf]);

  const dayFilterOptions = useMemo(() => [
    { value: 'ALL', label: tr('Cả tuần') },
    ...days.map((d) => ({
      value: d.dateKey,
      label: `${tr(d.weekdayLabel)} (${formatDayMonth(d.dateKey)})`,
    })),
  ], [days, tr]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <AdminToolbar
        ariaLabel="Bộ lọc lịch trống Giáo viên"
        search={{
          value: search,
          onChange: (e) => setSearch(e.target.value),
          onClear: () => setSearch(''),
          placeholder: 'Tìm Giáo viên hoặc tên lớp…',
          ariaLabel: 'Tìm Giáo viên theo tên hoặc lớp',
          className: 'sm:w-64',
        }}
        filters={(
          <>
            <CustomSelect
              fitContent
              value={levelFilter}
              label={tr('Cấp độ')}
              aria-label={tr('Cấp độ')}
              onChange={setLevelFilter}
              options={[
                { value: 'ALL', label: tr('Tất cả') },
                ...LEVEL_CODES.map((code) => ({ value: code, label: code })),
              ]}
            />
            <CustomSelect
              fitContent
              value={daypartFilter}
              label={tr('Khung giờ')}
              aria-label={tr('Khung giờ')}
              onChange={setDaypartFilter}
              options={DAYPARTS.map((d) => ({ value: d.value, label: tr(d.label) }))}
            />
            {days.length > 0 && (
              <CustomSelect
                fitContent
                value={effectiveDayKeyFilter}
                label={tr('Ngày')}
                aria-label={tr('Ngày')}
                onChange={setDayKeyFilter}
                options={dayFilterOptions}
              />
            )}
            <Button
              variant={onlyFreeInFilter ? 'primary' : 'outline'}
              size="md"
              icon={Filter}
              onClick={() => setOnlyFreeInFilter((prev) => !prev)}
            >
              {tr('Chỉ GV còn trống')}
            </Button>
            {hasFilters && (
              <Button variant="ghost" size="md" icon={X} onClick={resetFilters}>
                {tr('Xóa bộ lọc')}
              </Button>
            )}
          </>
        )}
        refresh={{
          onRefresh: () => fetchOverview({ initial: false }),
          refreshing,
          disabled: loading,
        }}
        actions={(
          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              icon={ChevronLeft}
              aria-label={tr('Tuần trước')}
              disabled={loading || refreshing}
              onClick={() => setWeekMondayKey((prev) => shiftDateKey(prev, -7))}
            />
            <Button
              variant={weekMondayKey === thisMondayKey ? 'secondary' : 'outline'}
              size="sm"
              icon={RotateCcw}
              disabled={loading || refreshing}
              onClick={() => setWeekMondayKey(thisMondayKey)}
            >
              {tr('Tuần này')}
            </Button>
            <Button
              variant="outline"
              size="sm"
              icon={ChevronRight}
              aria-label={tr('Tuần sau')}
              disabled={loading || refreshing}
              onClick={() => setWeekMondayKey((prev) => shiftDateKey(prev, 7))}
            />
          </div>
        )}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-rp-card border border-rp-line bg-rp-surface px-4 py-2.5 text-xs text-rp-text-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="inline-flex items-center gap-1.5 font-semibold text-rp-text tabular-nums">
            <CalendarDays aria-hidden="true" className="h-4 w-4 text-rp-brand" />
            {trf('Tuần {0} – {1}', {
              0: formatDateKeyFull(weekMondayKey),
              1: formatDateKeyFull(weekEndKey),
            })}
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">
            {trf('{0} Giáo viên hiển thị', { 0: filteredMentors.length })}
          </span>
          {data?.summary && (
            <>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {trf('{0} buổi đã xếp lịch', { 0: data.summary.totalBusySessions ?? 0 })}
              </span>
            </>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-rp-text-muted">
          <span className="inline-flex items-center gap-1 tabular-nums">
            <Clock aria-hidden="true" className="h-3.5 w-3.5" />
            {trf('Khung giờ {0}–{1} · Nghỉ giữa ca {2} phút', {
              0: data?.dayStartTime || '07:00',
              1: data?.dayEndTime || '22:00',
              2: data?.restMinutes ?? 15,
            })}
          </span>
        </div>
      </div>

      <DataRefreshBoundary
        fillHeight
        loading={loading}
        refreshing={refreshing}
        error={loadError}
        hasData={hasLoaded}
        isEmpty={false}
        loadingContext="cohort"
        loadingLabel={tr('Đang tải lịch trống của các Giáo viên')}
        loadingDelay={150}
        errorTitle={tr('Chưa tải được lịch trống Giáo viên')}
        onRetry={() => fetchOverview({ initial: !hasLoaded })}
      >
        {hasLoaded && (
          filteredMentors.length === 0 ? (
            <ContextualEmptyState
              variant={hasFilters ? 'search' : 'default'}
              illustration={hasFilters ? 'search' : 'calendar'}
              title={hasFilters
                ? tr('Không có Giáo viên nào khớp điều kiện lọc')
                : tr('Chưa có Giáo viên đã duyệt hồ sơ trong hệ thống')}
              description={hasFilters
                ? tr('Thử đổi cấp độ, khung giờ hoặc tắt bộ lọc "Chỉ GV còn trống".')
                : tr('Khi Giáo viên được phê duyệt hồ sơ, lịch trống theo tuần sẽ hiển thị tại đây.')}
              action={hasFilters ? (
                <Button variant="outline" size="sm" onClick={resetFilters}>
                  {tr('Xóa bộ lọc')}
                </Button>
              ) : undefined}
            />
          ) : (
            <AdminDataTable
              fillHeight
              stickyHeader
              columns={columns}
              rows={filteredMentors}
              rowKey={(row) => row.mentorId}
              itemLabel="Giáo viên"
              minTableWidth={effectiveDayKeyFilter === 'ALL' ? 'min-w-[1280px]' : 'min-w-[540px]'}
              resetPageKey={`${weekMondayKey}|${levelFilter}|${daypartFilter}|${effectiveDayKeyFilter}|${onlyFreeInFilter}|${search}`}
              onRowClick={(row) => setSelectedMentor(row)}
            />
          )
        )}
      </DataRefreshBoundary>

      <Modal
        open={Boolean(selectedMentor)}
        onClose={() => setSelectedMentor(null)}
        size="lg"
        title={selectedMentor
          ? trf('Lịch trống tuần · {0}', { 0: selectedMentor.name })
          : tr('Chi tiết lịch trống Giáo viên')}
        description={trf('Tuần {0} – {1} (Giờ Việt Nam)', {
          0: formatDateKeyFull(weekMondayKey),
          1: formatDateKeyFull(weekEndKey),
        })}
        footer={(
          <Button variant="secondary" onClick={() => setSelectedMentor(null)}>
            {tr('Đóng')}
          </Button>
        )}
      >
        {selectedMentor && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-rp-card border border-rp-line bg-rp-bg-2/75 p-3.5">
              <div className="flex items-center gap-3">
                <UserAvatar src={selectedMentor.avatarUrl || undefined} name={selectedMentor.name} size={40} />
                <div>
                  <p className="m-0 text-sm font-bold text-rp-text">{selectedMentor.name}</p>
                  <p className="m-0 text-xs text-rp-text-muted">{selectedMentor.email || '—'}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(selectedMentor.teachingLevels || []).map((lv) => (
                  <Badge key={lv} tone="brand" size="sm" icon={false}>{lv}</Badge>
                ))}
                <Badge tone="success" size="sm" icon={false}>
                  {trf('{0}h trống trong tuần', { 0: selectedMentor.totalFreeHours ?? 0 })}
                </Badge>
              </div>
            </div>

            <Banner tone="info">
              {trf('Khung giờ trống đã tự động trừ thời gian nghỉ tối thiểu {0} phút trước và sau mỗi buổi dạy đã xếp.', {
                0: data?.restMinutes ?? 15,
              })}
            </Banner>

            <div className="space-y-2.5">
              {(selectedMentor.days || []).map((day) => (
                <div
                  key={day.dateKey}
                  className="space-y-2 rounded-rp-card border border-rp-line bg-rp-surface p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-bold text-rp-text tabular-nums">
                      {tr(day.weekdayLabel)}, {formatDateKeyFull(day.dateKey)}
                    </span>
                    {day.isFullDayFree ? (
                      <Badge tone="success" size="sm" icon={false}>{tr('Trống cả ngày')}</Badge>
                    ) : (
                      <Badge tone="neutral" size="sm" icon={false}>
                        {trf('{0} buổi đã xếp', { 0: (day.busySessions || []).length })}
                      </Badge>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <p className="m-0 text-xs font-semibold text-rp-success">{tr('Khung giờ trống')}</p>
                    {Array.isArray(day.freeWindows) && day.freeWindows.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {day.freeWindows.map((w, idx) => (
                          <span
                            key={`${w.startLocal}-${w.endLocal}-${idx}`}
                            className="inline-flex items-center gap-1.5 rounded-full border border-rp-success-line bg-rp-success-bg px-2.5 py-0.5 text-xs font-medium text-rp-success tabular-nums"
                          >
                            <span>{w.startLocal}–{w.endLocal}</span>
                            {w.canFit120Min ? (
                              <span className="opacity-80">({tr('đủ 90/120p')})</span>
                            ) : w.canFit90Min ? (
                              <span className="opacity-80">({tr('đủ 90p')})</span>
                            ) : null}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="m-0 text-xs text-rp-text-muted">{tr('Không còn khung giờ trống đủ tối thiểu 30 phút.')}</p>
                    )}
                  </div>

                  {Array.isArray(day.busySessions) && day.busySessions.length > 0 && (
                    <div className="space-y-1.5 border-t border-rp-line pt-2">
                      <p className="m-0 text-xs font-semibold text-rp-text-2">{tr('Lịch đã xếp / chờ xác nhận')}</p>
                      <div className="space-y-1">
                        {day.busySessions.map((b, idx) => (
                          <div
                            key={`${b.sessionId || idx}-${b.startLocal}`}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rp-line bg-rp-bg-2/60 px-2.5 py-1.5 text-xs"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold tabular-nums text-rp-text">
                                {b.startLocal}–{b.endLocal}
                              </span>
                              <span className="font-medium text-rp-text">{b.cohortName}</span>
                              {b.level && <Badge tone="brand" size="sm" icon={false}>{b.level}</Badge>}
                              {b.sessionNumber && (
                                <span className="text-rp-text-muted tabular-nums">
                                  {trf('Buổi {0}', { 0: b.sessionNumber })}
                                </span>
                              )}
                            </div>
                            <Badge
                              tone={b.kind === 'PendingInvitation' ? 'warning' : b.isSubstitute ? 'info' : 'neutral'}
                              size="sm"
                              icon={false}
                            >
                              {busyKindBadgeLabel(b.kind, b.isSubstitute, tr)}
                            </Badge>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
