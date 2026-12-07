import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarCheck, ClipboardCheck, Clock3, MessageSquareText, Star, Timer } from 'lucide-react';
import { Badge, Button, Card, CardHeader, ContextualEmptyState, Modal, ProgressBar, RatingStars } from '@/components/ui';
import { AdminBarChart, AdminDonutChart } from '@/features/admin/components/AdminCharts.jsx';
import { AdminStatCard } from '@/features/admin/components/AdminPrimitives.jsx';
import { CHART_PALETTE } from '@/features/admin/components/chartPalette.js';
import { useLocale } from '@/locales/locale.js';
import {
  KPI_ROW_LABELS,
  KPI_STATUS_META,
  formatBusinessDate,
  formatDayMonth,
  formatMinutes,
  formatPercent,
  formatRating,
  metricByKey,
} from '../mentorKpiModel.js';

const SAKURA = CHART_PALETTE[0];
const BLUE = CHART_PALETTE[1];
const GREEN = CHART_PALETTE[2];
const AMBER = CHART_PALETTE[3];
const SLATE = CHART_PALETTE[5];
const RED = '#DC2626';

/** Same card anatomy as the Admin overview: Card p-4 + CardHeader (title, short description, status on the right). */
export function KpiChartCard({ title, description, status, children, footer, className = '' }) {
  const { tr } = useLocale();
  return (
    <Card className={`flex flex-col p-4 ${className}`}>
      <CardHeader title={tr(title)} description={description} actions={status} />
      <div className="flex-1">{children}</div>
      {footer && <div className="mt-4 border-t border-rp-line/70 pt-3">{footer}</div>}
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

/* ------------------------------------------------------------------ 0. KPI stat tiles */

const STATUS_TILE_TONE = { Met: 'success', NotMet: 'danger', PendingConfirmation: 'warning' };
const tileTone = (metric) => STATUS_TILE_TONE[metric?.status] || 'neutral';

/** One row of headline KPIs (Admin overview stat-card pattern); the detail lives in the chart cards below. */
export function KpiStatTiles({ data }) {
  const { tr, trf, fmt } = useLocale();
  const tag = fmt?.tag;
  const t = data.teaching;
  const h = data.homework;
  const r = data.response;
  const rating = data.rating;
  const teaching = metricByKey(data.metrics, 'teaching');
  const grading = metricByKey(data.metrics, 'grading');
  const onTime = metricByKey(data.metrics, 'onTime');
  const avg = metricByKey(data.metrics, 'averageRating');
  return (
    <section aria-label={tr('Kết quả KPI')} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
      <AdminStatCard
        icon={CalendarCheck}
        tone={tileTone(teaching)}
        label={tr(KPI_ROW_LABELS.teaching)}
        value={formatPercent(teaching?.actualValue, tag)}
        subtext={trf('{0}/{1} buổi', { 0: t.taughtSessions, 1: t.requiredSessions })}
        badge={<KpiStatusBadge metric={teaching} />}
      />
      <AdminStatCard
        icon={Clock3}
        tone="brand"
        label={tr('Giờ giảng dạy')}
        value={formatMinutes(t.confirmedMinutes, tr, trf)}
        subtext={`${tr('Chưa đến lịch / đang giảng dạy')}: ${t.upcomingSessions} / ${t.inProgressSessions}`}
      />
      <AdminStatCard
        icon={ClipboardCheck}
        tone={tileTone(grading)}
        label={tr(KPI_ROW_LABELS.grading)}
        value={formatPercent(grading?.actualValue, tag)}
        subtext={trf('{0}/{1} bài làm', { 0: h.gradedSubmissions, 1: h.receivedSubmissions })}
        badge={<KpiStatusBadge metric={grading} />}
      />
      <AdminStatCard
        icon={Timer}
        tone={tileTone(onTime)}
        label={tr(KPI_ROW_LABELS.onTime)}
        value={formatPercent(onTime?.actualValue, tag)}
        subtext={trf('Trung bình {0}', { 0: formatMinutes(r.averageMinutes, tr, trf) })}
        badge={<KpiStatusBadge metric={onTime} />}
      />
      <AdminStatCard
        icon={Star}
        tone={tileTone(avg)}
        label={tr(KPI_ROW_LABELS.averageRating)}
        value={rating.totalReviews > 0 ? `${formatRating(rating.averageRating, tag)}/5` : '—'}
        subtext={trf('{0} lượt đánh giá', { 0: rating.totalReviews })}
        badge={<KpiStatusBadge metric={avg} />}
      />
    </section>
  );
}

/* ------------------------------------------------------------------ 1. Teaching donut */

export function TeachingDonutCard({ data, className }) {
  const { tr, trf, fmt } = useLocale();
  const t = data.teaching;
  const metric = metricByKey(data.metrics, 'teaching');
  const fmtMin = (v) => formatMinutes(v, tr, trf);
  return (
    <KpiChartCard
      className={className}
      title="Chấm công giảng dạy"
      description={trf('{0}/{1} buổi', { 0: t.taughtSessions, 1: t.requiredSessions })}
      status={<KpiStatusBadge metric={metric} />}
      footer={(
        <div className="space-y-1.5">
          <StatLine label={tr('Giờ giảng dạy')} value={fmtMin(t.confirmedMinutes)} tone="text-rp-brand-strong" />
          <StatLine label={tr('Chưa đến lịch / đang giảng dạy')} value={`${t.upcomingSessions} / ${t.inProgressSessions}`} />
          {t.cancelledSessions > 0 && <StatLine label={tr('Đã hủy (không tính)')} value={t.cancelledSessions} />}
        </div>
      )}
    >
      {t.requiredSessions === 0 ? (
        <ContextualEmptyState variant="compact" illustration="calendar" title={tr('Chưa có buổi giảng dạy cần chấm công trong tháng.')} />
      ) : (
        <AdminDonutChart
          centerValue={formatPercent(metric?.actualValue, fmt?.tag)}
          centerLabel={trf('{0}/{1} buổi', { 0: t.taughtSessions, 1: t.requiredSessions })}
          segments={[
            { label: 'Đã giảng dạy', value: t.taughtSessions, color: GREEN },
            { label: 'Chờ xác nhận', value: t.pendingSessions, color: AMBER },
            { label: 'Vắng mặt', value: t.absentSessions, color: RED },
          ]}
        />
      )}
    </KpiChartCard>
  );
}

/* ------------------------------------------------------------------ 2. Rating distribution */

export function RatingCard({ data, className }) {
  const { tr, trf, fmt } = useLocale();
  const [open, setOpen] = useState(false);
  const r = data.rating;
  const avg = metricByKey(data.metrics, 'averageRating');
  const positive = metricByKey(data.metrics, 'positive');
  const max = Math.max(1, ...[1, 2, 3, 4, 5].map((s) => r.distribution?.[s] ?? 0));
  return (
    <KpiChartCard
      className={className}
      title="Đánh giá học viên"
      description={trf('{0} lượt đánh giá', { 0: r.totalReviews })}
      status={<KpiStatusBadge metric={avg} />}
      footer={r.totalReviews > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[12.5px] text-rp-text-2">
            {tr('Đánh giá tích cực')}: <strong className="tabular-nums text-rp-text">{formatPercent(positive?.actualValue, fmt?.tag)}</strong>
            <span className="text-rp-text-muted"> ({trf('{0}/{1} lượt', { 0: r.positiveReviews, 1: r.totalReviews })})</span>
          </span>
          <Button variant="ghost" size="xs" icon={MessageSquareText} onClick={() => setOpen(true)}>{tr('Xem nhận xét')}</Button>
        </div>
      ) : null}
    >
      {r.totalReviews === 0 ? (
        <ContextualEmptyState variant="compact" illustration="review" title={tr('Chưa có đánh giá')} />
      ) : (
        <div className="grid items-center gap-5 sm:grid-cols-[auto_1fr]">
          <div className="text-center sm:px-2">
            <p className="m-0 text-[32px] font-bold leading-none tabular-nums text-rp-text">{formatRating(r.averageRating, fmt?.tag)}</p>
            <RatingStars rating={r.averageRating} size="sm" className="mt-2 justify-center" />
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

export function HomeworkCard({ data, homeworkLink, className }) {
  const { tr, trf, fmt } = useLocale();
  const h = data.homework;
  const grading = metricByKey(data.metrics, 'grading');
  const hwMetric = metricByKey(data.metrics, 'homework');
  const policy = data.policy;
  const bars = [
    { label: tr('Đã giao'), value: h.assignedHomework, color: SAKURA },
    ...(hwMetric?.status === 'NotApplicable' ? [] : [{ label: tr('Mục tiêu'), value: h.requiredHomework, color: SLATE }]),
    { label: tr('Đã nộp'), value: h.receivedSubmissions, color: BLUE },
    { label: tr('Đã chấm'), value: h.gradedSubmissions, color: GREEN },
    { label: tr('Chờ chấm'), value: h.pendingSubmissions, color: AMBER },
  ];
  return (
    <KpiChartCard
      className={className}
      title="Giao bài & chấm bài"
      description={trf('Mục tiêu: {0} bài / {1} buổi đã giảng dạy, tính riêng từng lớp', { 0: policy.homeworkMinimumCount, 1: policy.homeworkPerSessionCount })}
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
              <Button as={Link} to={homeworkLink} variant="ghost" size="xs" iconRight={ArrowRight}>{tr('Bài tập & chấm điểm')}</Button>
            )}
          </div>
        </div>
      )}
    >
      <AdminBarChart data={bars} height={200} className="mx-auto max-w-[560px]" emptyText={tr('Chưa giao bài tập hoặc nhận bài làm trong tháng.')} />
    </KpiChartCard>
  );
}

/* ------------------------------------------------------------------ 4. Response time */

function ResponseLine({ points }) {
  const { tr, trf } = useLocale();
  const [hover, setHover] = useState(null);
  // Same drawing scale as AdminLineAreaChart, so axis text stays the same size as the Admin overview charts.
  const width = 620;
  const height = 220;
  const padL = 44;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const plotH = height - padT - padB;
  const hours = points.map((p) => (p.averageMinutes ?? 0) / 60);
  const slaMax = Math.max(0, ...points.map((p) => p.slaHours || 0));
  const max = Math.max(1, slaMax * 1.15, ...hours.map((v) => v * 1.15));
  const xFor = (i) => (points.length === 1 ? (padL + width - padR) / 2 : padL + (i * (width - padL - padR)) / (points.length - 1));
  const yFor = (v) => padT + plotH * (1 - v / max);
  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${xFor(i)},${yFor(hours[i])}`).join(' ');
  const ticks = [0, max / 2, max].map((v) => Math.round(v));
  const label = (p) => `${formatDayMonth(p.from)}–${formatDayMonth(p.to)}`;
  return (
    <div className="relative w-full select-none">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full overflow-visible" role="img" aria-label={tr('Biểu đồ thời gian phản hồi theo tuần')}>
        {ticks.map((t, i) => (
          <g key={t}>
            <line x1={padL} x2={width - padR} y1={yFor(t)} y2={yFor(t)} stroke="#EFE9EC" strokeDasharray={i === 0 ? undefined : '3 3'} />
            <text x={padL - 8} y={yFor(t) + 3.5} textAnchor="end" className="fill-[#7D7175] text-[10px] font-medium">{t}h</text>
          </g>
        ))}
        {slaMax > 0 && (
          <g>
            <line x1={padL} x2={width - padR} y1={yFor(slaMax)} y2={yFor(slaMax)} stroke={AMBER} strokeWidth="1.5" strokeDasharray="6 4" />
            <text x={width - padR} y={yFor(slaMax) - 5} textAnchor="end" className="text-[10px] font-semibold" fill={AMBER}>{trf('SLA {0} giờ', { 0: slaMax })}</text>
          </g>
        )}
        {points.length > 1 && <path d={path} fill="none" stroke={SAKURA} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />}
        {points.map((p, i) => (
          <g key={p.from} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} tabIndex={0} className="cursor-pointer outline-none">
            <circle cx={xFor(i)} cy={yFor(hours[i])} r={hover === i ? 5.5 : 3.5} fill={hover === i ? SAKURA : '#fff'} stroke={SAKURA} strokeWidth="2.2" />
            <circle cx={xFor(i)} cy={yFor(hours[i])} r="14" fill="transparent" />
            <text x={xFor(i)} y={height - 8} textAnchor="middle" className="fill-[#7D7175] text-[10px] font-medium">{label(p)}</text>
          </g>
        ))}
      </svg>
      {hover !== null && points[hover] && (
        <div className="pointer-events-none absolute right-2 top-2 rounded-lg border border-rp-line bg-rp-text px-2.5 py-1.5 text-xs text-white shadow-rp-pop">
          <p className="m-0 font-semibold">{label(points[hover])}</p>
          <p className="m-0 tabular-nums text-[#FDECF1]">{trf('Trung bình {0}', { 0: formatMinutes(points[hover].averageMinutes, tr, trf) })}</p>
          <p className="m-0 text-[11px] text-white/75">{trf('{0} bài · {1} đúng hạn', { 0: points[hover].samples, 1: points[hover].onTime })}</p>
        </div>
      )}
    </div>
  );
}

export function ResponseCard({ data, className }) {
  const { tr, trf, fmt } = useLocale();
  const r = data.response;
  const onTime = metricByKey(data.metrics, 'onTime');
  const weekly = r.weekly || [];
  return (
    <KpiChartCard
      className={className}
      title="Tốc độ phản hồi"
      description={trf('Trung bình {0}', { 0: formatMinutes(r.averageMinutes, tr, trf) })}
      status={<KpiStatusBadge metric={onTime} />}
      footer={(
        <div className="grid gap-x-6 gap-y-1.5 sm:grid-cols-3">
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
