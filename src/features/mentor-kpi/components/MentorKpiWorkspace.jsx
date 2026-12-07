import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Badge,
  Banner,
  Button,
  Card,
  CardHeader,
  ContextualErrorState,
  CustomSelect,
  DataTable,
  Field,
  Input,
  Modal,
  NumberInput,
  SakuraLoader,
  SegmentedControl,
  Textarea,
  UnifiedToolbar,
  notify,
  useSubmitGuard,
} from '@/components/ui';
import { AdminIconAction } from '@/features/admin/components/AdminPrimitives.jsx';
import { AdminStackedBar } from '@/features/admin/components/AdminCharts.jsx';
import { errorMessage as formatApiError } from '@/api/apiErrors';
import { useLocale } from '@/locales/locale.js';
import { formatVnDateTime } from '@/utils/vnDateTime.js';
import { getMentorKpiDashboard, getMyKpiDashboard, mentorKpiKeys, reconcileTimesheet } from '../mentorKpiApi.js';
import {
  KPI_ROW_LABELS,
  TIMESHEET_REASON_LABELS,
  TIMESHEET_SOURCE_LABELS,
  TIMESHEET_STATUS_META,
  formatBusinessDate,
  formatBusinessTimeRange,
  formatMinutes,
  formatPercent,
  formatRating,
  monthOptions,
  readKpiFilters,
} from '../mentorKpiModel.js';
import { HomeworkCard, KpiStatTiles, KpiStatusBadge, RatingCard, ResponseCard, TeachingDonutCard } from './KpiChartCards.jsx';

// Timesheet status → stacked-bar colour (same semantic family as the status badges).
const TIMESHEET_STATUS_COLOR = {
  Taught: '#16A34A',
  Pending: '#F59E0B',
  Absent: '#DC2626',
  InProgress: '#E05A7A',
  Upcoming: '#94A3B8',
  Cancelled: '#CBD5E1',
};

const TABS = [
  { value: 'overview', label: 'Tổng quan' },
  { value: 'timesheet', label: 'Lịch sử chấm công' },
];

/* ------------------------------------------------------------------ KPI result table */

function kpiActual(metric, data, tr, trf, tag) {
  if (!metric || metric.actualValue === undefined || metric.actualValue === null) {
    if (metric?.key === 'homework' && metric.status === 'NotApplicable') return trf('{0} bài đã giao', { 0: data.homework.assignedHomework });
    return '—';
  }
  switch (metric.key) {
    case 'homework':
      return trf('{0}/{1} bài · {2}/{3} lớp đạt', {
        0: metric.numerator, 1: metric.denominator, 2: data.homework.classesMeetingTarget, 3: data.homework.classesWithTarget,
      });
    case 'averageRating':
      return trf('{0}/5 ({1} lượt)', { 0: formatRating(metric.actualValue, tag), 1: metric.denominator });
    default:
      return `${formatPercent(metric.actualValue, tag)} (${metric.numerator}/${metric.denominator})`;
  }
}

function kpiTarget(metric, policy, tr, trf, tag) {
  if (!metric) return '—';
  switch (metric.key) {
    case 'homework':
      return metric.status === 'NotApplicable' ? tr('Không áp dụng')
        : trf('{0} bài / {1} buổi', { 0: policy.homeworkMinimumCount, 1: policy.homeworkPerSessionCount });
    case 'averageRating':
      return `≥ ${formatRating(metric.targetValue, tag)}/5`;
    case 'positive':
      return trf('≥ {0} (4–5 sao)', { 0: formatPercent(metric.targetValue, tag) });
    default:
      return `≥ ${formatPercent(metric.targetValue, tag)}`;
  }
}

function KpiResultTable({ data }) {
  const { tr, trf, fmt } = useLocale();
  const rows = data.metrics.map((m) => ({ ...m, id: m.key }));
  return (
    <Card className="p-4">
      <CardHeader
        title={tr('Kết quả KPI')}
        description={data.metrics.some((m) => m.provisional) ? tr('Tháng chưa kết thúc: kết quả là tạm tính.') : null}
      />
      <DataTable
        rows={rows}
        rowKey={(r) => r.key}
        pageSize={10}
        align="left"
        columns={[
          { key: 'label', header: tr('Tiêu chí'), align: 'left', sortable: false, render: (r) => <span className="font-semibold text-rp-text">{tr(KPI_ROW_LABELS[r.key])}</span> },
          { key: 'actual', header: tr('Thực tế'), align: 'left', sortable: false, render: (r) => <span className="tabular-nums">{kpiActual(r, data, tr, trf, fmt?.tag)}</span> },
          { key: 'target', header: tr('Mục tiêu'), align: 'left', sortable: false, render: (r) => <span className="tabular-nums text-rp-text-2">{kpiTarget(r, data.policy, tr, trf, fmt?.tag)}</span> },
          { key: 'status', header: tr('Kết quả'), align: 'center', sortable: false, render: (r) => <KpiStatusBadge metric={r} /> },
        ]}
      />
    </Card>
  );
}

function ClassSummaryTable({ data, onSelectClass }) {
  const { tr, trf } = useLocale();
  if (!data.classes?.length || data.classes.length < 2) return null;
  return (
    <Card className="p-4">
      <CardHeader title={tr('Theo từng lớp')} />
      <DataTable
        rows={data.classes}
        rowKey={(r) => r.cohortId}
        pageSize={10}
        columns={[
          { key: 'name', header: tr('Lớp học'), align: 'left', render: (r) => <span className="block max-w-[280px] truncate font-semibold text-rp-text" title={r.cohortName}>{r.cohortName}</span>, sortValue: (r) => r.cohortName },
          { key: 'level', header: tr('Cấp độ'), render: (r) => r.levelCode ? <Badge tone="brand" icon={false} size="sm">{r.levelCode}</Badge> : '—', sortValue: (r) => r.levelCode || '' },
          { key: 'sessions', header: tr('Buổi đã dạy'), render: (r) => <span className="tabular-nums">{r.taughtSessions}/{r.requiredSessions}</span>, sortValue: (r) => r.taughtSessions },
          { key: 'minutes', header: tr('Giờ dạy'), render: (r) => <span className="tabular-nums">{formatMinutes(r.confirmedMinutes, tr, trf)}</span>, sortValue: (r) => r.confirmedMinutes },
          { key: 'hw', header: tr('Giao bài'), render: (r) => r.requiredHomework > 0 ? <span className="tabular-nums">{r.recognizedHomework}/{r.requiredHomework}</span> : <span className="text-rp-text-muted">—</span>, sortable: false },
          { key: 'go', header: '', sortable: false, render: (r) => <AdminIconAction kind="view" tone="brand" tooltip={trf('Xem lớp {0}', { 0: r.cohortName })} onClick={() => onSelectClass(r.cohortId)} /> },
        ]}
      />
    </Card>
  );
}

/* ------------------------------------------------------------------ Timesheet */

function ReconcileForm({ row, mentorId, onDone }) {
  const { tr, trf } = useLocale();
  const queryClient = useQueryClient();
  const canConfirmTaught = Boolean(row.actualEndedAtUtc);
  const [status, setStatus] = useState(canConfirmTaught ? 'Taught' : 'Absent');
  const [minutes, setMinutes] = useState(row.presenceMinutes && row.presenceMinutes > 0 ? Math.min(row.presenceMinutes, row.scheduledMinutes) : row.scheduledMinutes);
  const [reason, setReason] = useState('');
  const [evidence, setEvidence] = useState('');
  const [error, setError] = useState('');
  const minutesInvalid = status === 'Taught' && (!Number.isInteger(Number(minutes)) || Number(minutes) <= 0 || Number(minutes) > row.scheduledMinutes);
  const [submit, saving] = useSubmitGuard(async () => {
    setError('');
    try {
      await reconcileTimesheet(mentorId, row.sessionId, {
        status, confirmedMinutes: status === 'Taught' ? Number(minutes) : null, reason: reason.trim(), evidence: evidence.trim() || null,
      });
      notify.success(tr('Đã lưu đối soát chấm công.'));
      await queryClient.invalidateQueries({ queryKey: mentorKpiKeys.all });
      onDone?.();
    } catch (err) {
      setError(formatApiError(err, tr('Chưa lưu được đối soát.')));
    }
  });
  return (
    <section className="space-y-3 rounded-xl border border-rp-line bg-rp-bg-2/50 p-4">
      <h4 className="m-0 text-[13px] font-semibold text-rp-text">{tr('Xác nhận chấm công')}</h4>
      <SegmentedControl
        value={status}
        onChange={setStatus}
        options={[
          ...(canConfirmTaught ? [{ value: 'Taught', label: tr('Đã giảng dạy') }] : []),
          { value: 'Absent', label: tr('Vắng mặt') },
        ]}
        label={tr('Kết quả đối soát')}
      />
      {status === 'Taught' && (
        <Field label={tr('Giờ dạy được xác nhận')} error={minutesInvalid ? trf('Từ 1 đến {0} phút.', { 0: row.scheduledMinutes }) : undefined}>
          <NumberInput min={1} max={row.scheduledMinutes} unit="phút" className="w-[140px]" invalid={minutesInvalid} value={minutes} onChange={setMinutes} />
        </Field>
      )}
      <Field label={tr('Lý do đối soát')} required>
        <Textarea rows={2} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
      <Field label={tr('Căn cứ xác nhận')} hint={tr('Không bắt buộc')}>
        <Input maxLength={1000} value={evidence} onChange={(e) => setEvidence(e.target.value)} />
      </Field>
      {error && <Banner tone="danger">{error}</Banner>}
      <div className="flex justify-end">
        <Button variant="primary" size="sm" loading={saving} disabled={saving || !reason.trim() || minutesInvalid} onClick={() => void submit()}>
          {tr('Lưu đối soát')}
        </Button>
      </div>
    </section>
  );
}

function TimesheetDetailModal({ row, data, mentorId, onClose }) {
  const { tr, trf } = useLocale();
  if (!row) return null;
  const meta = TIMESHEET_STATUS_META[row.status] || TIMESHEET_STATUS_META.Upcoming;
  const item = (label, value) => (
    <div><dt className="text-[12px] text-rp-text-muted">{tr(label)}</dt><dd className="m-0 text-[13px] font-semibold tabular-nums text-rp-text">{value}</dd></div>
  );
  return (
    <Modal open onClose={onClose} size="md" variant="info" title={trf('{0} · Buổi {1}', { 0: row.cohortName, 1: row.sessionNumber })} description={data.mentorName}>
      <div className="space-y-4">
        <dl className="m-0 grid grid-cols-2 gap-x-6 gap-y-3">
          {item('Ngày giảng dạy', formatBusinessDate(row.scheduledStartUtc))}
          {item('Khung giờ', formatBusinessTimeRange(row.scheduledStartUtc, row.scheduledEndUtc))}
          {item('Thời lượng theo lịch', formatMinutes(row.scheduledMinutes, tr, trf))}
          {item('Thời lượng hiện diện', row.presenceMinutes == null ? tr('Chưa có dữ liệu') : formatMinutes(row.presenceMinutes, tr, trf))}
          {item('Giờ dạy được xác nhận', formatMinutes(row.confirmedMinutes, tr, trf))}
          <div><dt className="text-[12px] text-rp-text-muted">{tr('Trạng thái')}</dt><dd className="m-0"><Badge tone={meta.tone} size="sm">{tr(meta.label)}</Badge></dd></div>
        </dl>
        {row.source && (
          <p className="m-0 text-[12.5px] text-rp-text-2">{tr('Nguồn xác nhận')}: <strong>{tr(TIMESHEET_SOURCE_LABELS[row.source] || row.source)}</strong></p>
        )}
        {row.reasonCode && <Banner tone={row.status === 'Cancelled' ? 'info' : 'warning'}>{tr(TIMESHEET_REASON_LABELS[row.reasonCode] || row.reasonCode)}</Banner>}
        {row.adjustments?.length > 0 && (
          <section className="space-y-2">
            <h4 className="m-0 text-[13px] font-semibold text-rp-text">{tr('Lịch sử đối soát')}</h4>
            <ul className="m-0 list-none space-y-2 p-0">
              {row.adjustments.map((a) => (
                <li key={a.id} className="rounded-lg border border-rp-line/80 p-3 text-[12.5px]">
                  <p className="m-0 font-semibold text-rp-text">
                    {tr(TIMESHEET_STATUS_META[a.previousStatus]?.label || a.previousStatus)} → {tr(TIMESHEET_STATUS_META[a.newStatus === 'Taught' ? 'Taught' : 'Absent'].label)}
                    <span className="font-normal text-rp-text-muted"> · {formatMinutes(a.previousConfirmedMinutes, tr, trf)} → {formatMinutes(a.newConfirmedMinutes, tr, trf)}</span>
                  </p>
                  <p className="m-0 mt-1 whitespace-pre-wrap text-rp-text-2">{a.reason}</p>
                  {a.evidence && <p className="m-0 mt-1 text-rp-text-muted">{tr('Căn cứ')}: {a.evidence}</p>}
                  <p className="m-0 mt-1 text-[12px] text-rp-text-muted">{a.adminName || tr('Quản trị viên')} · {formatVnDateTime(a.createdAtUtc)}</p>
                </li>
              ))}
            </ul>
          </section>
        )}
        {row.canReconcile && mentorId && <ReconcileForm row={row} mentorId={mentorId} onDone={onClose} />}
      </div>
    </Modal>
  );
}

function TimesheetHistory({ data, mentorId }) {
  const { tr, trf } = useLocale();
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const rows = useMemo(
    () => (data.timesheet || []).filter((r) => !statusFilter || r.status === statusFilter),
    [data.timesheet, statusFilter],
  );
  const selected = (data.timesheet || []).find((r) => r.sessionId === selectedId) || null;
  const statusSegments = Object.entries(TIMESHEET_STATUS_META).map(([status, m]) => ({
    label: m.label,
    value: (data.timesheet || []).filter((r) => r.status === status).length,
    color: TIMESHEET_STATUS_COLOR[status],
  }));
  return (
    <Card className="space-y-4 p-4">
      <CardHeader
        className="mb-0"
        title={tr('Lịch sử chấm công')}
        description={trf('{0} buổi trong tháng', { 0: (data.timesheet || []).length })}
        actions={(
          <CustomSelect
            size="sm"
            fitContent
          value={statusFilter}
          onChange={setStatusFilter}
          aria-label={tr('Lọc trạng thái chấm công')}
            options={[{ value: '', label: tr('Tất cả') }, ...Object.entries(TIMESHEET_STATUS_META).map(([value, m]) => ({ value, label: tr(m.label) }))]}
          />
        )}
      />
      <AdminStackedBar segments={statusSegments} height={10} emptyText={tr('Chưa có buổi giảng dạy trong tháng.')} />
      <DataTable
        rows={rows}
        rowKey={(r) => r.sessionId}
        pageSize={10}
        itemLabel="buổi"
        empty={tr('Chưa có buổi giảng dạy trong tháng.')}
        onRowClick={(r) => setSelectedId(r.sessionId)}
        columns={[
          { key: 'date', header: tr('Ngày giảng dạy'), render: (r) => <span className="whitespace-nowrap tabular-nums">{formatBusinessDate(r.scheduledStartUtc)}</span>, sortValue: (r) => r.scheduledStartUtc },
          { key: 'class', header: tr('Lớp học'), align: 'left', render: (r) => <span className="line-clamp-2 min-w-[150px] max-w-[240px] font-semibold leading-5 text-rp-text" title={r.cohortName}>{r.cohortName}</span>, sortValue: (r) => r.cohortName },
          { key: 'level', header: tr('Cấp độ'), render: (r) => r.levelCode ? <Badge tone="brand" icon={false} size="sm">{r.levelCode}</Badge> : '—', sortable: false },
          { key: 'session', header: tr('Buổi học'), render: (r) => <span className="whitespace-nowrap tabular-nums">{trf('Buổi {0}', { 0: r.sessionNumber })}</span>, sortValue: (r) => r.sessionNumber },
          { key: 'time', header: tr('Khung giờ'), render: (r) => <span className="whitespace-nowrap tabular-nums">{formatBusinessTimeRange(r.scheduledStartUtc, r.scheduledEndUtc)}</span>, sortable: false },
          { key: 'scheduled', header: tr('Theo lịch'), render: (r) => <span className="whitespace-nowrap tabular-nums">{formatMinutes(r.scheduledMinutes, tr, trf)}</span>, sortValue: (r) => r.scheduledMinutes },
          { key: 'confirmed', header: tr('Giờ dạy xác nhận'), render: (r) => <span className="whitespace-nowrap tabular-nums font-semibold">{r.status === 'Taught' ? formatMinutes(r.confirmedMinutes, tr, trf) : '—'}</span>, sortValue: (r) => r.confirmedMinutes },
          { key: 'status', header: tr('Trạng thái'), render: (r) => { const m = TIMESHEET_STATUS_META[r.status]; return <Badge tone={m.tone} size="sm" className="whitespace-nowrap">{tr(m.label)}</Badge>; }, sortable: false },
          { key: 'view', header: '', sortable: false, render: (r) => <AdminIconAction kind="view" tone="brand" tooltip={tr('Xem chi tiết chấm công')} onClick={(e) => { e?.stopPropagation?.(); setSelectedId(r.sessionId); }} /> },
        ]}
      />
      <TimesheetDetailModal row={selected} data={data} mentorId={mentorId} onClose={() => setSelectedId(null)} />
    </Card>
  );
}

/* ------------------------------------------------------------------ Workspace */

/**
 * Chấm công & KPI of ONE Mentor — used by the Mentor (own data) and by Admin (Giáo viên detail page). Same API
 * aggregate, same components: both roles see the same numbers for the same Mentor, month, level and class.
 * Filters live in the URL (?tab, month, level, cohortId) so tabs and refresh keep them.
 */
export default function MentorKpiWorkspace({ mentorId = null, homeworkLink = null, header = null }) {
  const { tr } = useLocale();
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = readKpiFilters(searchParams);
  const tab = searchParams.get('tab') === 'timesheet' ? 'timesheet' : 'overview';
  const isAdminView = Boolean(mentorId);

  const query = useQuery({
    queryKey: isAdminView ? mentorKpiKeys.mentor(mentorId, filters) : mentorKpiKeys.mine(filters),
    queryFn: () => (isAdminView ? getMentorKpiDashboard(mentorId, filters) : getMyKpiDashboard(filters)),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    retry: (count, err) => err?.status !== 403 && err?.status !== 404 && count < 1,
  });
  const data = query.data || null;
  const stale = query.isPlaceholderData;

  const update = (patch) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(patch).forEach(([k, v]) => (v === '' || v === null || v === undefined ? next.delete(k) : next.set(k, String(v))));
    setSearchParams(next, { replace: true });
  };

  const months = monthOptions(tr, (s, p) => s.replace('{0}', p[0]).replace('{1}', p[1]));
  const levelOptions = [{ value: '', label: tr('Tất cả') }, ...(data?.levelOptions || []).map((l) => ({ value: l, label: l }))];
  const classOptions = [{ value: '', label: tr('Tất cả') }, ...(data?.classOptions || []).map((c) => ({ value: String(c.cohortId), label: c.cohortName }))];

  return (
    <div className="space-y-4">
      {typeof header === 'function' ? header(data) : header}

      <UnifiedToolbar
        ariaLabel="Bộ lọc Chấm công & KPI"
        tabs={{
          items: TABS.map((t) => ({ ...t, label: tr(t.label) })),
          value: tab,
          onChange: (v) => update({ tab: v === 'overview' ? '' : v }),
          label: 'Chấm công & KPI',
        }}
        filters={(
          <>
            <CustomSelect fitContent value={filters.month} onChange={(v) => update({ month: v })} options={months} aria-label={tr('Tháng thống kê')} />
            <CustomSelect fitContent value={filters.level} onChange={(v) => update({ level: v, cohortId: '' })} options={levelOptions} aria-label={tr('Cấp độ')} />
            <CustomSelect className="min-w-[180px] max-w-[280px]" value={filters.cohortId ? String(filters.cohortId) : ''} onChange={(v) => update({ cohortId: v })} options={classOptions} aria-label={tr('Lớp học')} />
          </>
        )}
        refresh={{ onRefresh: () => query.refetch(), refreshing: query.isFetching && !query.isLoading }}
      />

      {query.isError && !data ? (
        <Card><ContextualErrorState error={query.error} onRetry={() => query.refetch()} retrying={query.isFetching} /></Card>
      ) : !data ? (
        <Card className="p-8"><SakuraLoader variant="section" context="data" label={tr('Đang tải Chấm công & KPI')} delay={160} /></Card>
      ) : (
        <div className={`space-y-4 transition-opacity duration-200 motion-reduce:transition-none ${stale ? 'pointer-events-none opacity-60' : ''}`} aria-busy={stale}>
          {tab === 'overview' ? (
            <>
              <KpiStatTiles data={data} />
              <section className="grid items-stretch gap-4 lg:grid-cols-12">
                <TeachingDonutCard data={data} className="lg:col-span-5" />
                <ResponseCard data={data} className="lg:col-span-7" />
              </section>
              <section className="grid items-stretch gap-4 lg:grid-cols-12">
                <HomeworkCard data={data} homeworkLink={homeworkLink} className="lg:col-span-7" />
                <RatingCard data={data} className="lg:col-span-5" />
              </section>
              <KpiResultTable data={data} />
              {!filters.cohortId && <ClassSummaryTable data={data} onSelectClass={(id) => update({ cohortId: id })} />}
            </>
          ) : (
            <TimesheetHistory data={data} mentorId={mentorId} />
          )}
          <p className="m-0 text-right text-[11.5px] text-rp-text-muted">
            {tr('Chính sách KPI')} v{data.policy.version} · {tr('Cập nhật')} {formatVnDateTime(data.asOfUtc)}
          </p>
        </div>
      )}
    </div>
  );
}

