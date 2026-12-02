import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ChartNoAxesCombined } from 'lucide-react';
import { AdminShell } from '@/layouts';
import {
  Badge,
  Card,
  ContextualErrorState,
  CustomSelect,
  DataTable,
  RatingStars,
  SakuraLoader,
  SearchInput,
  UserAvatar,
} from '@/components/ui';
import AdminPageHeader from '@/features/admin/components/AdminPageHeader.jsx';
import { AdminIconAction, AdminToolbar, AdminWorkspace } from '@/features/admin/components/AdminPrimitives.jsx';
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

/** Centre-wide grouped bars: actual vs policy target per criterion (all on the same % axis). */
function CentreKpiChart({ metrics }) {
  const { tr, fmt } = useLocale();
  const [hover, setHover] = useState(null);
  const items = PERCENT_KEYS.map((k) => metrics.find((m) => m.key === k)).filter(Boolean);
  const height = 200;
  const groupW = 96;
  const barW = 26;
  const padL = 34;
  const width = padL + items.length * groupW + 8;
  const y = (v) => 12 + (height - 12) * (1 - Math.min(100, Math.max(0, v)) / 100);
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${width} ${height + 40}`} className="h-auto w-full" role="img" aria-label={tr('Hiệu suất toàn trung tâm so với mục tiêu')}>
        {[0, 50, 100].map((t) => (
          <g key={t}>
            <line x1={padL} x2={width} y1={y(t)} y2={y(t)} stroke="var(--rp-line, #E7E1DA)" strokeDasharray="3 4" />
            <text x={padL - 6} y={y(t) + 4} textAnchor="end" fontSize="10" fill="var(--rp-text-muted, #8A817B)">{t}%</text>
          </g>
        ))}
        {items.map((m, i) => {
          const gx = padL + i * groupW + (groupW - 2 * barW - 6) / 2;
          const actual = m.actualValue;
          const target = m.targetValue;
          return (
            <g key={m.key} onMouseEnter={() => setHover(m)} onMouseLeave={() => setHover(null)} tabIndex={0} onFocus={() => setHover(m)} onBlur={() => setHover(null)}>
              {actual != null && <rect x={gx} y={y(actual)} width={barW} height={height - y(actual)} rx="4" fill={CHART_PALETTE[0]} />}
              {actual == null && <rect x={gx} y={height - 3} width={barW} height={3} rx="1.5" fill="var(--rp-line, #E7E1DA)" />}
              {target != null && <rect x={gx + barW + 6} y={y(target)} width={barW} height={height - y(target)} rx="4" fill={CHART_PALETTE[5]} opacity="0.45" />}
              <text x={gx + barW / 2} y={(actual != null ? y(actual) : height) - 4} textAnchor="middle" fontSize="10.5" fontWeight="600" fill="currentColor">
                {actual != null ? formatPercent(actual, fmt?.tag) : '—'}
              </text>
              <text x={padL + i * groupW + groupW / 2} y={height + 18} textAnchor="middle" fontSize="11" fill="var(--rp-text-2, #6B6460)">
                {tr(KPI_ROW_LABELS[m.key])}
              </text>
            </g>
          );
        })}
      </svg>
      <ul className="m-0 flex list-none flex-wrap gap-4 p-0 text-[12px] text-rp-text-2">
        <li className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: CHART_PALETTE[0] }} />{tr('Thực tế')}</li>
        <li className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm opacity-45" style={{ background: CHART_PALETTE[5] }} />{tr('Mục tiêu')}</li>
      </ul>
      {hover && (
        <div className="pointer-events-none absolute right-2 top-0 rounded-lg border border-rp-line bg-white px-3 py-2 text-[12px] shadow-sm">
          <p className="m-0 font-semibold text-rp-text">{tr(KPI_ROW_LABELS[hover.key])}</p>
          <p className="m-0 text-rp-text-2">
            {hover.actualValue != null ? `${formatPercent(hover.actualValue, fmt?.tag)} (${hover.numerator}/${hover.denominator})` : tr('Chưa có dữ liệu')}
            {hover.targetValue != null ? ` · ≥ ${formatPercent(hover.targetValue, fmt?.tag)}` : ''}
          </p>
        </div>
      )}
    </div>
  );
}

function Fact({ label, value }) {
  return (
    <div className="min-w-0">
      <p className="m-0 text-[12px] text-rp-text-muted">{label}</p>
      <p className="m-0 text-[18px] font-bold tabular-nums text-rp-text">{value}</p>
    </div>
  );
}

/** Admin "Chấm công & KPI Giáo viên": one centre chart + Giáo viên list (no ranking, no composite score). */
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

  // Search filters the table only; the centre chart keeps the month/level scope.
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.mentors || []).filter((m) => !q || m.mentorName.toLowerCase().includes(q));
  }, [data?.mentors, search]);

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
          refresh={{ onRefresh: () => query.refetch(), refreshing: query.isFetching && !query.isPending }}
          left={(
            <div className="flex flex-wrap items-center gap-2">
              <CustomSelect size="sm" fitContent value={month} onChange={(v) => setParam({ month: v, page: '' })}
                options={monthOptions(tr, (s, p) => s.replace('{0}', p[0]).replace('{1}', p[1]))} aria-label={tr('Tháng thống kê')} />
              <CustomSelect size="sm" fitContent value={level} onChange={(v) => setParam({ level: v, page: '' })}
                options={[{ value: '', label: tr('Tất cả cấp độ') }, ...(data?.levelOptions || []).map((l) => ({ value: l, label: l }))]} aria-label={tr('Cấp độ')} />
            </div>
          )}
        />

        {query.isError && !data ? (
          <Card><ContextualErrorState error={query.error} onRetry={() => query.refetch()} retrying={query.isFetching} /></Card>
        ) : !data ? (
          <Card className="p-8"><SakuraLoader variant="section" context="data" label={tr('Đang tải Chấm công & KPI')} delay={160} /></Card>
        ) : (
          <div className={`space-y-4 transition-opacity duration-200 motion-reduce:transition-none ${query.isPlaceholderData ? 'opacity-60' : ''}`}>
            <Card className="space-y-4 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="rp-type-card m-0 text-rp-text">{tr('Hiệu suất toàn trung tâm')}</h3>
                <span className="text-[12px] text-rp-text-muted">
                  {tr('Chính sách KPI')} v{data.policy.version}{data.periodEnded ? '' : ` · ${tr('tạm tính')}`}
                </span>
              </div>
              <div className="grid gap-5 lg:grid-cols-[1fr_220px]">
                <CentreKpiChart metrics={data.metrics} />
                <div className="grid grid-cols-2 gap-4 self-center lg:grid-cols-1">
                  <Fact label={tr('Giáo viên có hoạt động')} value={data.activeMentors} />
                  <Fact label={tr('Buổi đã giảng dạy')} value={data.taughtSessions} />
                  <Fact label={tr('Giờ giảng dạy')} value={formatMinutes(data.confirmedMinutes, tr, trf)} />
                  <div>
                    <p className="m-0 text-[12px] text-rp-text-muted">{tr('Đánh giá trung bình')}</p>
                    <p className="m-0 flex items-center gap-2 text-[18px] font-bold tabular-nums text-rp-text">
                      {data.totalReviews > 0 ? formatRating(data.averageRating, fmt?.tag) : '—'}
                      {data.totalReviews > 0 && <RatingStars rating={data.averageRating} size="sm" />}
                    </p>
                    <p className="m-0 text-[11.5px] text-rp-text-muted">{trf('{0} lượt đánh giá', { 0: data.totalReviews })}</p>
                  </div>
                </div>
              </div>
            </Card>

            <Card className="space-y-3 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="rp-type-card m-0 text-rp-text">{tr('Giáo viên')}</h3>
                <SearchInput
                  value={search}
                  onChange={(e) => setParam({ q: e.target.value, page: '' })}
                  onClear={() => setParam({ q: '', page: '' })}
                  placeholder={tr('Tìm Giáo viên…')}
                  aria-label={tr('Tìm Giáo viên')}
                  className="w-full sm:w-[240px]"
                  inputClassName="h-9"
                />
              </div>
              <DataTable
                rows={rows}
                rowKey={(r) => r.mentorId}
                page={page}
                onPageChange={(p) => setParam({ page: p > 1 ? p : '' })}
                pageSize={10}
                itemLabel="Giáo viên"
                onRowClick={openMentor}
                columns={[
                  {
                    key: 'name', header: tr('Giáo viên'), align: 'left', sortValue: (r) => r.mentorName,
                    render: (r) => (
                      <span className="flex items-center gap-2.5">
                        <UserAvatar src={r.avatarUrl} name={r.mentorName} size={30} />
                        <span className="font-semibold text-rp-text">{r.mentorName}</span>
                        {!r.hasActivity && <Badge tone="neutral" icon={false} size="sm">{tr('Chưa có hoạt động')}</Badge>}
                      </span>
                    ),
                  },
                  { key: 'levels', header: tr('Cấp độ giảng dạy'), sortable: false, render: (r) => (r.activeLevels.length ? r.activeLevels.join(', ') : '—') },
                  { key: 'sessions', header: tr('Buổi dạy'), sortValue: (r) => r.taughtSessions, render: (r) => <span className="tabular-nums">{r.requiredSessions ? `${r.taughtSessions}/${r.requiredSessions}` : '—'}</span> },
                  { key: 'minutes', header: tr('Giờ dạy'), sortValue: (r) => r.confirmedMinutes, render: (r) => <span className="tabular-nums">{formatMinutes(r.confirmedMinutes, tr, trf)}</span> },
                  { key: 'rating', header: tr('Đánh giá'), sortValue: (r) => r.averageRating ?? -1, render: (r) => (r.totalReviews ? <span className="tabular-nums">{formatRating(r.averageRating, fmt?.tag)}/5 <span className="text-rp-text-muted">({r.totalReviews})</span></span> : '—') },
                  { key: 'grading', header: tr('Chấm bài'), sortValue: (r) => r.gradingCompletion.actualValue ?? -1, render: (r) => <span className="inline-flex items-center gap-1.5 tabular-nums">{formatPercent(r.gradingCompletion.actualValue, fmt?.tag)}<KpiStatusBadge metric={r.gradingCompletion} /></span> },
                  { key: 'onTime', header: tr('Phản hồi đúng hạn'), sortValue: (r) => r.onTimeResponse.actualValue ?? -1, render: (r) => <span className="inline-flex items-center gap-1.5 tabular-nums">{formatPercent(r.onTimeResponse.actualValue, fmt?.tag)}<KpiStatusBadge metric={r.onTimeResponse} /></span> },
                  { key: 'view', header: '', sortable: false, render: (r) => <AdminIconAction kind="view" tone="brand" tooltip={trf('Xem Chấm công & KPI của {0}', { 0: r.mentorName })} onClick={(e) => { e?.stopPropagation?.(); openMentor(r); }} /> },
                ]}
              />
            </Card>
          </div>
        )}
      </AdminWorkspace>
    </AdminShell>
  );
}
