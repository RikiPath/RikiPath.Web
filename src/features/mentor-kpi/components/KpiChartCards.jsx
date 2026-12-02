import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, MessageSquareText } from 'lucide-react';
import { Badge, Button, Card, ContextualEmptyState, Modal, ProgressBar, RatingStars } from '@/components/ui';
import { AdminDonutChart } from '@/features/admin/components/AdminCharts.jsx';
import { CHART_PALETTE } from '@/features/admin/components/chartPalette.js';
import { useLocale } from '@/locales/locale.js';
import {
  KPI_STATUS_META,
  formatBusinessDate,
  formatDayMonth,
  formatMinutes,
  formatPercent,
  formatRating,
  metricByKey,
} from '../mentorKpiModel.js';

const SAKURA = CHART_PALETTE[0];
const GREEN = CHART_PALETTE[2];
const AMBER = CHART_PALETTE[3];
const SLATE = CHART_PALETTE[5];
const RED = '#DC2626';

/** White chart card with a fixed header so cards in a row stay aligned. */
export function KpiChartCard({ title, status, children, footer, className = '' }) {
  const { tr } = useLocale();
  return (
    <Card className={`flex flex-col gap-4 p-5 ${className}`}>
      <div className="flex min-h-7 items-center justify-between gap-3">
        <h3 className="rp-type-card m-0 text-rp-text">{tr(title)}</h3>
        {status}
      </div>
      <div className="flex-1">{children}</div>
      {footer && <div className="border-t border-rp-line/70 pt-3">{footer}</div>}
    </Card>
  );
}

export function KpiStatusBadge({ metric }) {
  const { tr } = useLocale();
  if (!metric) return null;
  const meta = KPI_STATUS_META[metric.status] || KPI_STATUS_META.NoData;
  return (
    <Badge tone={meta.tone} size="sm" icon={false}>
      {tr(meta.label)}{metric.provisional && (metric.status === 'Met' || metric.status === 'NotMet') ? ` · ${tr('tạm tính')}` : ''}
    </Badge>
  );
}

function StatLine({ label, value, tone }) {
  return (
    <div className="flex items-center justify-between gap-3 text-[12.5px]">
      <span className="text-rp-text-2">{label}</span>
      <span className={`font-semibold tabular-nums ${tone || 'text-rp-text'}`}>{value}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ 1. Teaching donut */

export function TeachingDonutCard({ data }) {
  const { tr, trf, fmt } = useLocale();
  const t = data.teaching;
  const metric = metricByKey(data.metrics, 'teaching');
  const fmtMin = (v) => formatMinutes(v, tr, trf);
  return (
    <KpiChartCard title="Chấm công giảng dạy" status={<KpiStatusBadge metric={metric} />}>
      {t.requiredSessions === 0 ? (
        <ContextualEmptyState variant="compact" illustration="calendar" title={tr('Chưa có buổi giảng dạy cần chấm công trong tháng.')} />
      ) : (
        <AdminDonutChart
          size={160}
          centerValue={formatPercent(metric?.actualValue, fmt?.tag)}
          centerLabel={trf('{0}/{1} buổi', { 0: t.taughtSessions, 1: t.requiredSessions })}
          segments={[
            { label: 'Đã giảng dạy', value: t.taughtSessions, color: GREEN },
            { label: 'Chờ xác nhận', value: t.pendingSessions, color: AMBER },
            { label: 'Vắng mặt', value: t.absentSessions, color: RED },
          ]}
        />
      )}
      <div className="mt-3 space-y-1.5">
        <StatLine label={tr('Giờ giảng dạy')} value={fmtMin(t.confirmedMinutes)} tone="text-rp-brand-strong" />
        {(t.upcomingSessions > 0 || t.inProgressSessions > 0) && (
          <StatLine label={tr('Chưa đến lịch / đang giảng dạy')} value={`${t.upcomingSessions} / ${t.inProgressSessions}`} />
        )}
        {t.cancelledSessions > 0 && <StatLine label={tr('Đã hủy (không tính)')} value={t.cancelledSessions} />}
      </div>
    </KpiChartCard>
  );
}

/* ------------------------------------------------------------------ 2. Rating distribution */

export function RatingCard({ data }) {
  const { tr, trf, fmt } = useLocale();
  const [open, setOpen] = useState(false);
  const r = data.rating;
  const avg = metricByKey(data.metrics, 'averageRating');
  const positive = metricByKey(data.metrics, 'positive');
  const max = Math.max(1, ...[1, 2, 3, 4, 5].map((s) => r.distribution?.[s] ?? 0));
  return (
    <KpiChartCard
      title="Đánh giá học viên"
      status={<KpiStatusBadge metric={avg} />}
      footer={r.totalReviews > 0 ? (
        <div className="flex items-center justify-between gap-3">
          <span className="text-[12.5px] text-rp-text-2">
            {tr('Đánh giá tích cực')}: <strong className="tabular-nums text-rp-text">{formatPercent(positive?.actualValue, fmt?.tag)}</strong>
            <span className="text-rp-text-muted"> ({trf('{0}/{1} lượt', { 0: r.positiveReviews, 1: r.totalReviews })})</span>
          </span>
          <Button variant="ghost" size="sm" icon={MessageSquareText} onClick={() => setOpen(true)}>{tr('Xem nhận xét')}</Button>
        </div>
      ) : null}
    >
      {r.totalReviews === 0 ? (
        <ContextualEmptyState variant="compact" illustration="review" title={tr('Chưa có đánh giá')} />
      ) : (
        <div className="grid items-center gap-5 sm:grid-cols-[auto_1fr]">
          <div className="text-center">
            <p className="m-0 text-[40px] font-bold leading-none tabular-nums text-rp-text">{formatRating(r.averageRating, fmt?.tag)}</p>
            <RatingStars rating={r.averageRating} size="md" className="mt-2 justify-center" />
            <p className="m-0 mt-1 text-[12px] text-rp-text-muted">{trf('{0} lượt đánh giá', { 0: r.totalReviews })}</p>
          </div>
          <ul className="m-0 list-none space-y-1.5 p-0" aria-label={tr('Phân bố số sao')}>
            {[5, 4, 3, 2, 1].map((star) => {
              const count = r.distribution?.[star] ?? 0;
              return (
                <li key={star} className="grid grid-cols-[28px_1fr_28px] items-center gap-2 text-[12px]">
                  <span className="tabular-nums text-rp-text-2">{star}★</span>
                  <span className="h-2 overflow-hidden rounded-full bg-[var(--rp-progress-track)]">
                    <span className="block h-full rounded-full bg-amber-400 transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${(count / max) * 100}%` }} />
                  </span>
                  <span className="text-right tabular-nums text-rp-text-muted">{count}</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <Modal open={open} onClose={() => setOpen(false)} size="lg" variant="list" title={tr('Nhận xét của học viên')}>
        <ul className="m-0 max-h-[min(62vh,560px)] list-none divide-y divide-rp-line/70 overflow-y-auto p-0 pr-1">
          {(r.reviews || []).map((item) => (
            <li key={item.id} className="space-y-1.5 py-3 first:pt-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <RatingStars rating={item.rating} size="sm" />
                <span className="text-[12px] tabular-nums text-rp-text-muted">{formatBusinessDate(item.createdAtUtc)}{item.cohortName ? ` · ${item.cohortName}` : ''}</span>
              </div>
              <p className="m-0 whitespace-pre-wrap text-[13px] leading-6 text-rp-text-2">{item.comment || tr('Không có nhận xét.')}</p>
            </li>
          ))}
        </ul>
      </Modal>
    </KpiChartCard>
  );
}

/* ------------------------------------------------------------------ 3. Homework & grading */

function GroupedBars({ groups, height = 168 }) {
  const { tr } = useLocale();
  const [hover, setHover] = useState(null);
  const bars = groups.flatMap((g) => g.bars);
  const max = Math.max(1, ...bars.map((b) => b.value ?? 0));
  const barW = 26;
  const gap = 10;
  const groupGap = 36;
  // Precompute positions (pure) so rendering never mutates layout state.
  const layout = [];
  let cursor = 8;
  groups.forEach((g, gi) => {
    const start = cursor;
    const positioned = g.bars.map((b, bi) => ({ ...b, x: start + bi * (barW + gap) }));
    cursor = start + g.bars.length * (barW + gap) - gap;
    layout.push({ label: g.label, bars: positioned, centerX: (start + cursor) / 2 });
    if (gi < groups.length - 1) cursor += groupGap;
  });
  const width = cursor + 8;
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${width} ${height + 34}`} className="h-auto w-full" role="img" aria-label={tr('Biểu đồ giao bài và chấm bài')}>
        <line x1="0" x2={width} y1={height} y2={height} stroke="var(--rp-line, #E7E1DA)" />
        {layout.map((g) => (
          <g key={g.label}>
            {g.bars.map((b) => {
              const h = b.value == null ? 0 : Math.max(2, (b.value / max) * (height - 18));
              return (
                <g key={b.label} onMouseEnter={() => setHover(b)} onMouseLeave={() => setHover(null)}>
                  <rect x={b.x} y={height - h} width={barW} height={h} rx="4" fill={b.color} opacity={b.value == null ? 0.25 : 1} />
                  <text x={b.x + barW / 2} y={height - h - 4} textAnchor="middle" fontSize="11" fontWeight="600" fill="currentColor">{b.value ?? '—'}</text>
                  <title>{`${tr(b.label)}: ${b.value ?? '—'}`}</title>
                </g>
              );
            })}
            <text x={g.centerX} y={height + 22} textAnchor="middle" fontSize="12" fill="var(--rp-text-2, #6B6460)">{tr(g.label)}</text>
          </g>
        ))}
      </svg>
      <ul className="m-0 mt-1 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-[12px] text-rp-text-2">
        {bars.map((b) => (
          <li key={b.label} className={`inline-flex items-center gap-1.5 ${hover && hover.label !== b.label ? 'opacity-60' : ''}`}>
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: b.color }} aria-hidden="true" />{tr(b.label)}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function HomeworkCard({ data, homeworkLink }) {
  const { tr, trf, fmt } = useLocale();
  const h = data.homework;
  const grading = metricByKey(data.metrics, 'grading');
  const hwMetric = metricByKey(data.metrics, 'homework');
  const policy = data.policy;
  return (
    <KpiChartCard
      title="Giao bài & chấm bài"
      status={<KpiStatusBadge metric={grading} />}
      footer={(
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3 text-[12.5px]">
            <span className="text-rp-text-2">{tr('Tỷ lệ chấm bài')}</span>
            <span className="font-semibold tabular-nums text-rp-text">
              {formatPercent(grading?.actualValue, fmt?.tag)}
              <span className="font-normal text-rp-text-muted"> · {trf('{0}/{1} bài làm', { 0: h.gradedSubmissions, 1: h.receivedSubmissions })}</span>
            </span>
          </div>
          <ProgressBar value={grading?.actualValue ?? 0} tone="brand" size="sm" label={tr('Tỷ lệ chấm bài')} />
          <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-rp-text-2">
            <span>
              {trf('Bài kiểm tra đã giao: {0}', { 0: h.quizzesAssigned })}
              {h.overduePendingSubmissions > 0 && <span className="ml-2 font-semibold text-rp-danger">{trf('{0} bài chờ chấm quá hạn', { 0: h.overduePendingSubmissions })}</span>}
              {h.backlogFromEarlierPeriods > 0 && <span className="ml-2 text-rp-text-muted">{trf('{0} bài tồn từ tháng trước', { 0: h.backlogFromEarlierPeriods })}</span>}
            </span>
            {homeworkLink && (
              <Button as={Link} to={homeworkLink} variant="ghost" size="sm" iconRight={ArrowRight}>{tr('Bài tập & chấm điểm')}</Button>
            )}
          </div>
        </div>
      )}
    >
      <GroupedBars
        groups={[
          {
            label: 'Bài tập',
            bars: [
              { label: 'Bài tập đã giao', value: h.assignedHomework, color: SAKURA },
              { label: 'Mục tiêu giao bài', value: hwMetric?.status === 'NotApplicable' ? null : h.requiredHomework, color: SLATE },
            ],
          },
          {
            label: 'Bài làm',
            bars: [
              { label: 'Bài làm đã nhận', value: h.receivedSubmissions, color: CHART_PALETTE[1] },
              { label: 'Bài làm đã chấm', value: h.gradedSubmissions, color: GREEN },
              { label: 'Bài chờ chấm', value: h.pendingSubmissions, color: AMBER },
            ],
          },
        ]}
      />
      <p className="m-0 mt-2 text-[12px] text-rp-text-muted">
        {trf('Mục tiêu: {0} bài / {1} buổi đã giảng dạy, tính riêng từng lớp', { 0: policy.homeworkMinimumCount, 1: policy.homeworkPerSessionCount })}
      </p>
    </KpiChartCard>
  );
}

/* ------------------------------------------------------------------ 4. Response time */

function ResponseLine({ points, height = 170 }) {
  const { tr, trf } = useLocale();
  const [hover, setHover] = useState(null);
  const width = 420;
  const padL = 36;
  const padR = 12;
  const padT = 14;
  const hours = points.map((p) => (p.averageMinutes ?? 0) / 60);
  const slaMax = Math.max(0, ...points.map((p) => p.slaHours || 0));
  const max = Math.max(1, slaMax * 1.15, ...hours.map((h) => h * 1.15));
  const xFor = (i) => (points.length === 1 ? (padL + width - padR) / 2 : padL + (i * (width - padL - padR)) / (points.length - 1));
  const yFor = (v) => padT + (height - padT) * (1 - v / max);
  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${xFor(i)},${yFor(hours[i])}`).join(' ');
  const ticks = [0, max / 2, max].map((v) => Math.round(v));
  const label = (p) => `${formatDayMonth(p.from)}–${formatDayMonth(p.to)}`;
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${width} ${height + 30}`} className="h-auto w-full" role="img" aria-label={tr('Biểu đồ thời gian phản hồi theo tuần')}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={width - padR} y1={yFor(t)} y2={yFor(t)} stroke="var(--rp-line, #E7E1DA)" strokeDasharray="3 4" />
            <text x={padL - 6} y={yFor(t) + 4} textAnchor="end" fontSize="10" fill="var(--rp-text-muted, #8A817B)">{t}h</text>
          </g>
        ))}
        {slaMax > 0 && (
          <g>
            <line x1={padL} x2={width - padR} y1={yFor(slaMax)} y2={yFor(slaMax)} stroke={AMBER} strokeWidth="1.5" strokeDasharray="6 4" />
            <text x={width - padR} y={yFor(slaMax) - 4} textAnchor="end" fontSize="10" fill={AMBER}>{trf('SLA {0} giờ', { 0: slaMax })}</text>
          </g>
        )}
        {points.length > 1 && <path d={path} fill="none" stroke={SAKURA} strokeWidth="2.25" strokeLinejoin="round" />}
        {points.map((p, i) => (
          <g key={p.from} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} tabIndex={0}>
            <circle cx={xFor(i)} cy={yFor(hours[i])} r={hover === i ? 6 : 4.5} fill="#fff" stroke={SAKURA} strokeWidth="2.25" />
            <text x={xFor(i)} y={height + 20} textAnchor="middle" fontSize="10" fill="var(--rp-text-2, #6B6460)">{label(p)}</text>
          </g>
        ))}
      </svg>
      {hover !== null && points[hover] && (
        <div className="pointer-events-none absolute left-1/2 top-0 -translate-x-1/2 rounded-lg border border-rp-line bg-white px-3 py-2 text-[12px] shadow-sm">
          <p className="m-0 font-semibold text-rp-text">{label(points[hover])}</p>
          <p className="m-0 text-rp-text-2">{trf('Trung bình {0}', { 0: formatMinutes(points[hover].averageMinutes, tr, trf) })}</p>
          <p className="m-0 text-rp-text-muted">{trf('{0} bài · {1} đúng hạn', { 0: points[hover].samples, 1: points[hover].onTime })}</p>
        </div>
      )}
    </div>
  );
}

export function ResponseCard({ data }) {
  const { tr, trf, fmt } = useLocale();
  const r = data.response;
  const onTime = metricByKey(data.metrics, 'onTime');
  const weekly = r.weekly || [];
  return (
    <KpiChartCard
      title="Tốc độ phản hồi"
      status={<KpiStatusBadge metric={onTime} />}
      footer={(
        <div className="grid gap-2 sm:grid-cols-3">
          <StatLine label={tr('Trung bình')} value={formatMinutes(r.averageMinutes, tr, trf)} tone="text-rp-brand-strong" />
          <StatLine label={tr('Đúng hạn')} value={`${formatPercent(onTime?.actualValue, fmt?.tag)} (${r.onTime}/${r.eligibleSla})`} />
          <StatLine label={tr('Quá hạn chưa phản hồi')} value={r.overdueUnanswered} tone={r.overdueUnanswered > 0 ? 'text-rp-danger' : undefined} />
        </div>
      )}
    >
      {weekly.length === 0 ? (
        <ContextualEmptyState variant="compact" illustration="homework" title={tr('Chưa có bài làm được phản hồi trong tháng.')} />
      ) : (
        <ResponseLine points={weekly} />
      )}
      {r.slaHoursInUse?.length > 1 && (
        <p className="m-0 mt-2 text-[12px] text-rp-text-muted">{trf('Tháng này áp dụng nhiều thời hạn phản hồi: {0} giờ', { 0: r.slaHoursInUse.join(' / ') })}</p>
      )}
    </KpiChartCard>
  );
}
