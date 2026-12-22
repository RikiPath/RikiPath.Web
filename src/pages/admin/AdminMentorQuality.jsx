import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { CalendarCheck, ChartNoAxesCombined, Clock3, Star, Users } from 'lucide-react';
import { AdminShell } from '@/layouts';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  ContextualErrorState,
  CustomSelect,
  RatingStars,
  SakuraLoader,
  SearchInput,
  UserAvatar,
} from '@/components/ui';
import AdminPageHeader from '@/features/admin/components/AdminPageHeader.jsx';
import {
  AdminDataTable,
  AdminIconAction,
  AdminStatCard,
  AdminToolbar,
  AdminWorkspace,
} from '@/features/admin/components/AdminPrimitives.jsx';
import { CHART_PALETTE } from '@/features/admin/components/chartPalette.js';
import { getKpiOverview, mentorKpiKeys } from '@/features/mentor-kpi/mentorKpiApi.js';
import { KpiStatusBadge } from '@/features/mentor-kpi/components/KpiChartCards.jsx';
import {
  KPI_ROW_LABELS,
  businessMonth,
  formatMinutes,
  formatPercent,
  formatRating,
  monthOptions,
} from '@/features/mentor-kpi/mentorKpiModel.js';
import { useLocale } from '@/locales/locale.js';

const PERCENT_KEYS = ['teaching', 'homework', 'grading', 'onTime', 'positive'];
const Y_TICKS = [100, 50, 0];

const clampPercent = (value) => Math.min(100, Math.max(0, Number(value) || 0));

/** Centre-wide grouped bars: actual vs policy target per criterion (fixed compact height, crisp HTML typography). */
function CentreKpiChart({ metrics }) {
  const { tr, fmt } = useLocale();
  const [hoverKey, setHoverKey] = useState(null);
  const items = PERCENT_KEYS.map((k) => metrics.find((m) => m.key === k)).filter(Boolean);
  const hasAnyActual = items.some((m) => m.actualValue != null);
  const hovered = items.find((m) => m.key === hoverKey) || null;

  if (!hasAnyActual) {
    return (
      <div className="space-y-3">
        <div className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-rp-line bg-rp-bg-2/50 px-4 py-6 text-center">
          <span
            aria-hidden="true"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-rp-line bg-rp-surface text-rp-text-muted"
          >
            <ChartNoAxesCombined className="h-4 w-4" />
          </span>
          <p className="m-0 text-[13px] font-semibold text-rp-text">
            {tr('Chưa có dữ liệu hiệu suất trong kỳ này.')}
          </p>
        </div>

        {items.length > 0 && (
          <div className="space-y-2">
            <p className="m-0 text-[11.5px] font-medium text-rp-text-muted">
              {tr('Ngưỡng mục tiêu đang áp dụng')}
            </p>
            <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
              {items.map((m) => (
                <div
                  key={m.key}
                  className="flex items-center justify-between gap-2 rounded-xl border border-rp-line/80 bg-rp-bg-2/45 px-3 py-2 lg:flex-col lg:items-start lg:gap-0.5"
                >
                  <span className="text-[12px] leading-4 text-rp-text-2">
                    {tr(KPI_ROW_LABELS[m.key])}
                  </span>
                  <span className="shrink-0 text-[13px] font-bold tabular-nums text-rp-text">
                    {m.targetValue != null ? `≥ ${formatPercent(m.targetValue, fmt?.tag)}` : '—'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="relative" role="img" aria-label={tr('Hiệu suất toàn trung tâm so với mục tiêu')}>
      <div className="overflow-x-auto pb-1">
        <div className="min-w-[540px]">
          <div className="flex items-stretch gap-3 pt-5">
            {/* Y-axis labels */}
            <div className="relative h-[180px] w-9 shrink-0 select-none" aria-hidden="true">
              {Y_TICKS.map((tick) => (
                <span
                  key={tick}
                  style={{ bottom: `${tick}%` }}
                  className="absolute right-0 translate-y-1/2 text-[11px] font-medium tabular-nums text-rp-text-muted"
                >
                  {tick}%
                </span>
              ))}
            </div>

            {/* Plot area */}
            <div className="relative flex-1">
              {/* Gridlines */}
              <div className="pointer-events-none absolute inset-0" aria-hidden="true">
                {Y_TICKS.map((tick) => (
                  <div
                    key={tick}
                    style={{ bottom: `${tick}%` }}
                    className={`absolute inset-x-0 border-t ${
                      tick === 0 ? 'border-rp-line' : 'border-dashed border-rp-line/80'
                    }`}
                  />
                ))}
              </div>

              {/* Grouped bar columns */}
              <div className="relative grid h-[180px] grid-cols-5 gap-2 sm:gap-4">
                {items.map((m) => {
                  const actual = m.actualValue;
                  const target = m.targetValue;
                  const actualPct = actual != null ? clampPercent(actual) : 0;
                  const targetPct = target != null ? clampPercent(target) : 0;
                  const isActive = hoverKey === m.key;

                  return (
                    <div
                      key={m.key}
                      tabIndex={0}
                      onMouseEnter={() => setHoverKey(m.key)}
                      onMouseLeave={() => setHoverKey(null)}
                      onFocus={() => setHoverKey(m.key)}
                      onBlur={() => setHoverKey(null)}
                      className={`rp-focus relative flex h-full cursor-pointer items-end justify-center gap-1.5 rounded-t-xl px-1 transition-colors sm:gap-2 ${
                        isActive ? 'bg-rp-bg-2/70' : 'hover:bg-rp-bg-2/40'
                      }`}
                    >
                      {/* Actual bar */}
                      <div className="relative h-full w-6 sm:w-8">
                        {actual != null ? (
                          <>
                            <span
                              style={{ bottom: `calc(${actualPct}% + 4px)` }}
                              className="pointer-events-none absolute left-1/2 -translate-x-1/2 whitespace-nowrap text-[11px] font-bold tabular-nums text-rp-text"
                            >
                              {formatPercent(actual, fmt?.tag)}
                            </span>
                            <div
                              style={{
                                height: `${actualPct}%`,
                                minHeight: actual > 0 ? 4 : 2,
                                backgroundColor: CHART_PALETTE[0],
                              }}
                              className="absolute inset-x-0 bottom-0 rounded-t-[6px] transition-[height,opacity] duration-200 motion-reduce:transition-none"
                            />
                          </>
                        ) : (
                          <>
                            <span className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 text-[11px] font-medium text-rp-text-muted">
                              —
                            </span>
                            <div className="absolute inset-x-0 bottom-0 h-[3px] rounded-full bg-rp-line" />
                          </>
                        )}
                      </div>

                      {/* Target bar */}
                      <div className="relative h-full w-6 sm:w-8">
                        {target != null && (
                          <>
                            <span
                              style={{ bottom: `calc(${targetPct}% + 4px)` }}
                              className="pointer-events-none absolute left-1/2 -translate-x-1/2 whitespace-nowrap text-[10.5px] font-medium tabular-nums text-rp-text-muted"
                            >
                              {formatPercent(target, fmt?.tag)}
                            </span>
                            <div
                              style={{
                                height: `${targetPct}%`,
                                minHeight: target > 0 ? 4 : 2,
                                backgroundColor: CHART_PALETTE[5],
                                opacity: isActive ? 0.45 : 0.3,
                              }}
                              className="absolute inset-x-0 bottom-0 rounded-t-[6px] transition-[height,opacity] duration-200 motion-reduce:transition-none"
                            />
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* X-axis labels */}
          <div className="mt-2.5 flex gap-3">
            <div className="w-9 shrink-0" aria-hidden="true" />
            <div className="grid flex-1 grid-cols-5 gap-2 sm:gap-4">
              {items.map((m) => (
                <p
                  key={m.key}
                  className={`m-0 px-1 text-center text-[12px] leading-4 transition-colors ${
                    hoverKey === m.key ? 'font-semibold text-rp-text' : 'font-medium text-rp-text-2'
                  }`}
                >
                  {tr(KPI_ROW_LABELS[m.key])}
                </p>
              ))}
            </div>
          </div>
        </div>
      </div>

      {hovered && (
        <div className="pointer-events-none absolute right-2 top-0 z-10 rounded-lg border border-rp-line bg-rp-text px-3 py-2 text-xs text-white shadow-rp-pop">
          <p className="m-0 font-semibold">{tr(KPI_ROW_LABELS[hovered.key])}</p>
          <p className="m-0 mt-0.5 tabular-nums text-rp-brand-tint">
            {hovered.actualValue != null
              ? `${formatPercent(hovered.actualValue, fmt?.tag)} (${hovered.numerator}/${hovered.denominator})`
              : tr('Chưa có dữ liệu')}
          </p>
          {hovered.targetValue != null && (
            <p className="m-0 text-[11px] tabular-nums text-white/75">
              {tr('Mục tiêu')}: ≥ {formatPercent(hovered.targetValue, fmt?.tag)}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/** Admin "Chấm công & KPI Giáo viên": centre stats + performance chart + Giáo viên list (no ranking, no composite score). */
export default function AdminMentorQuality() {
  const { tr, trf, fmt } = useLocale();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const month = searchParams.get('month') || businessMonth();
  const level = searchParams.get('level') || '';
  const search = searchParams.get('q') || '';
  const page = Number(searchParams.get('page') || 1);

  const query = useQuery({
    queryKey: mentorKpiKeys.overview({ month, level }),
    queryFn: () => getKpiOverview({ month, level }),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
  const data = query.data || null;
  const setParam = (patch) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(patch).forEach(([k, v]) => (v === '' || v == null ? next.delete(k) : next.set(k, String(v))));
    setSearchParams(next, { replace: true });
  };

  const totalMentors = (data?.mentors || []).length;

  // Search filters the table only; the centre chart keeps the month/level scope.
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.mentors || []).filter((m) => !q || m.mentorName.toLowerCase().includes(q));
  }, [data?.mentors, search]);

  const hasChartData = useMemo(
    () => (data?.metrics || []).some((m) => PERCENT_KEYS.includes(m.key) && m.actualValue != null),
    [data?.metrics],
  );

  const openMentor = (m) => {
    const p = new URLSearchParams({ month });
    if (level) p.set('level', level);
    navigate(`/admin/mentor-quality/${m.mentorId}?${p.toString()}`);
  };

  return (
    <AdminShell breadcrumb={tr('Chấm công & KPI Giáo viên')}>
      <AdminWorkspace>
        <AdminPageHeader icon={ChartNoAxesCombined} title="Chấm công & KPI Giáo viên" />
        <AdminToolbar
          ariaLabel="Bộ lọc Chấm công & KPI"
          divider={false}
          refresh={{ onRefresh: () => query.refetch(), refreshing: query.isFetching && !query.isPending }}
          left={(
            <div className="flex flex-wrap items-center gap-2">
              <CustomSelect
                fitContent
                value={month}
                onChange={(v) => setParam({ month: v, page: '' })}
                options={monthOptions(tr, (s, p) => s.replace('{0}', p[0]).replace('{1}', p[1]))}
                aria-label={tr('Tháng thống kê')}
              />
              <CustomSelect
                fitContent
                value={level}
                onChange={(v) => setParam({ level: v, page: '' })}
                options={[{ value: '', label: tr('Tất cả') }, ...(data?.levelOptions || []).map((l) => ({ value: l, label: l }))]}
                aria-label={tr('Cấp độ')}
              />
            </div>
          )}
        />

        {query.isError && !data ? (
          <Card><ContextualErrorState error={query.error} onRetry={() => query.refetch()} retrying={query.isFetching} /></Card>
        ) : !data ? (
          <Card className="p-8"><SakuraLoader variant="section" context="data" label={tr('Đang tải Chấm công & KPI')} delay={160} /></Card>
        ) : (
          <div className={`space-y-4 transition-opacity duration-200 motion-reduce:transition-none ${query.isPlaceholderData ? 'opacity-60' : ''}`}>
            {/* 1. Centre KPI summary tiles (aligned with AdminDashboard & MentorKpiWorkspace) */}
            <section aria-label={tr('Hiệu suất toàn trung tâm')} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <AdminStatCard
                icon={Users}
                tone="brand"
                label="Giáo viên có hoạt động"
                value={data.activeMentors}
                subtext={totalMentors > 0 ? trf('Trên tổng {0} Giáo viên', { 0: totalMentors }) : undefined}
              />
              <AdminStatCard
                icon={CalendarCheck}
                tone="success"
                label="Buổi đã giảng dạy"
                value={data.taughtSessions}
              />
              <AdminStatCard
                icon={Clock3}
                tone="info"
                label="Giờ giảng dạy"
                value={formatMinutes(data.confirmedMinutes, tr, trf)}
              />
              <AdminStatCard
                icon={Star}
                tone="warning"
                label="Đánh giá trung bình"
                value={data.totalReviews > 0 ? `${formatRating(data.averageRating, fmt?.tag)}/5` : '—'}
                subtext={trf('{0} lượt đánh giá', { 0: data.totalReviews })}
                badge={data.totalReviews > 0 ? <RatingStars rating={data.averageRating} size="sm" /> : null}
              />
            </section>

            {/* 2. Centre performance vs policy target */}
            <Card className="space-y-4 p-4 sm:p-5">
              <CardHeader
                className="mb-0"
                title="Hiệu suất toàn trung tâm"
                description={`${tr('Chính sách KPI')} v${data.policy.version}${data.periodEnded ? '' : ` · ${tr('tạm tính')}`}`}
                actions={hasChartData ? (
                  <ul className="m-0 flex list-none flex-wrap items-center gap-3.5 p-0 text-[12px] text-rp-text-2">
                    <li className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: CHART_PALETTE[0] }} />
                      {tr('Thực tế')}
                    </li>
                    <li className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm opacity-35" style={{ backgroundColor: CHART_PALETTE[5] }} />
                      {tr('Mục tiêu')}
                    </li>
                  </ul>
                ) : null}
              />
              <CentreKpiChart metrics={data.metrics} />
            </Card>

            {/* 3. Giáo viên listing table */}
            <Card className="space-y-3 p-4 sm:p-5">
              <CardHeader
                className="mb-0"
                title="Giáo viên"
                description={trf('{0} Giáo viên', { 0: rows.length })}
                actions={(
                  <SearchInput
                    value={search}
                    onChange={(e) => setParam({ q: e.target.value, page: '' })}
                    onClear={() => setParam({ q: '', page: '' })}
                    placeholder={tr('Tìm Giáo viên…')}
                    aria-label={tr('Tìm Giáo viên')}
                    className="w-full sm:w-[240px]"
                  />
                )}
              />
              <AdminDataTable
                rows={rows}
                rowKey={(r) => r.mentorId}
                page={page}
                onPageChange={(p) => setParam({ page: p > 1 ? p : '' })}
                resetPageKey={`${month}|${level}|${search}`}
                pageSize={10}
                itemLabel="Giáo viên"
                onRowClick={openMentor}
                empty={search.trim() ? {
                  title: tr('Không tìm thấy kết quả phù hợp.'),
                  action: (
                    <Button variant="secondary" size="sm" onClick={() => setParam({ q: '', page: '' })}>
                      {tr('Xóa tìm kiếm')}
                    </Button>
                  ),
                } : {
                  title: tr('Chưa có Giáo viên phù hợp.'),
                }}
                columns={[
                  {
                    key: 'name',
                    header: tr('Giáo viên'),
                    align: 'left',
                    flexWeight: 2,
                    minWidth: '200px',
                    sortValue: (r) => r.mentorName,
                    render: (r) => (
                      <span className="flex items-center gap-2.5">
                        <UserAvatar src={r.avatarUrl} name={r.mentorName} size={30} />
                        <span className="truncate font-semibold text-rp-text">{r.mentorName}</span>
                        {!r.hasActivity && <Badge tone="neutral" icon={false} size="sm">{tr('Chưa có hoạt động')}</Badge>}
                      </span>
                    ),
                  },
                  {
                    key: 'levels',
                    header: tr('Cấp độ giảng dạy'),
                    align: 'left',
                    sortable: false,
                    render: (r) => (r.activeLevels.length ? (
                      <span className="flex flex-wrap gap-1">
                        {r.activeLevels.map((lvl) => (
                          <Badge key={lvl} tone="brand" icon={false} size="sm">{lvl}</Badge>
                        ))}
                      </span>
                    ) : <span className="text-rp-text-muted">—</span>),
                  },
                  {
                    key: 'sessions',
                    header: tr('Buổi dạy'),
                    align: 'right',
                    sortValue: (r) => r.taughtSessions,
                    render: (r) => (
                      <span className="whitespace-nowrap tabular-nums">
                        {r.requiredSessions ? `${r.taughtSessions}/${r.requiredSessions}` : '—'}
                      </span>
                    ),
                  },
                  {
                    key: 'minutes',
                    header: tr('Giờ dạy'),
                    align: 'right',
                    sortValue: (r) => r.confirmedMinutes,
                    render: (r) => <span className="whitespace-nowrap tabular-nums">{formatMinutes(r.confirmedMinutes, tr, trf)}</span>,
                  },
                  {
                    key: 'rating',
                    header: tr('Đánh giá'),
                    align: 'right',
                    sortValue: (r) => r.averageRating ?? -1,
                    render: (r) => (r.totalReviews ? (
                      <span className="whitespace-nowrap tabular-nums">
                        {formatRating(r.averageRating, fmt?.tag)}/5 <span className="text-rp-text-muted">({r.totalReviews})</span>
                      </span>
                    ) : <span className="text-rp-text-muted">—</span>),
                  },
                  {
                    key: 'grading',
                    header: tr('Chấm bài'),
                    align: 'center',
                    sortValue: (r) => r.gradingCompletion.actualValue ?? -1,
                    render: (r) => (
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap tabular-nums">
                        {formatPercent(r.gradingCompletion.actualValue, fmt?.tag)}
                        <KpiStatusBadge metric={r.gradingCompletion} />
                      </span>
                    ),
                  },
                  {
                    key: 'onTime',
                    header: tr('Phản hồi đúng hạn'),
                    align: 'center',
                    sortValue: (r) => r.onTimeResponse.actualValue ?? -1,
                    render: (r) => (
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap tabular-nums">
                        {formatPercent(r.onTimeResponse.actualValue, fmt?.tag)}
                        <KpiStatusBadge metric={r.onTimeResponse} />
                      </span>
                    ),
                  },
                  {
                    key: 'view',
                    header: tr('Thao tác'),
                    align: 'center',
                    sortable: false,
                    render: (r) => (
                      <AdminIconAction
                        kind="view"
                        tone="brand"
                        tooltip={trf('Xem Chấm công & KPI của {0}', { 0: r.mentorName })}
                        onClick={(e) => { e?.stopPropagation?.(); openMentor(r); }}
                      />
                    ),
                  },
                ]}
              />
            </Card>
          </div>
        )}
      </AdminWorkspace>
    </AdminShell>
  );
}
