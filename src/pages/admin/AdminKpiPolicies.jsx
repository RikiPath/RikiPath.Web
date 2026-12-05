import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Gauge, Plus } from 'lucide-react';
import { AdminShell } from '@/layouts';
import {
  AlertDialog,
  Badge,
  Banner,
  Button,
  Card,
  ContextualErrorState,
  CustomSelect,
  DataTable,
  Field,
  Modal,
  NumberInput,
  OverlayCard,
  SakuraLoader,
  Textarea,
  notify,
} from '@/components/ui';
import AdminPageHeader from '@/features/admin/components/AdminPageHeader.jsx';
import { AdminIconAction, AdminToolbar, AdminWorkspace } from '@/features/admin/components/AdminPrimitives.jsx';
import { deleteKpiPolicy, getKpiPolicyHistory, mentorKpiKeys, publishKpiPolicy } from '@/features/mentor-kpi/mentorKpiApi.js';
import { businessMonth, formatPercent, formatRating } from '@/features/mentor-kpi/mentorKpiModel.js';
import { formatDateTime24 } from '@/features/cohorts/utils/cohortAssignmentModel.js';
import { useLocale } from '@/locales/locale.js';

const GROUPS = {
  teaching: { code: 'A', title: 'Chấm công giảng dạy', fields: ['minimumPresencePercent', 'teachingCompletionTargetPercent'] },
  homework: { code: 'B', title: 'Giao bài & chấm bài', fields: ['homeworkMinimumCount', 'homeworkPerSessionCount', 'gradingCompletionTargetPercent'] },
  response: { code: 'C', title: 'Tốc độ phản hồi', fields: ['responseSlaHours', 'onTimeResponseTargetPercent'] },
  rating: { code: 'D', title: 'Đánh giá học viên', fields: ['averageRatingTarget', 'positiveReviewTargetPercent'] },
};
const ALL_FIELDS = Object.values(GROUPS).flatMap((g) => g.fields);

const FIELD_META = {
  minimumPresencePercent: { label: 'Tỷ lệ hiện diện tối thiểu mỗi buổi', unit: '%', min: 1, max: 100, decimal: true, kind: 'percent' },
  teachingCompletionTargetPercent: { label: 'Tỷ lệ hoàn thành giảng dạy mục tiêu', unit: '%', min: 1, max: 100, decimal: true, kind: 'percent' },
  homeworkMinimumCount: { label: 'Số bài tập tối thiểu', unit: 'bài', min: 0, max: 20, kind: 'int' },
  homeworkPerSessionCount: { label: 'Số buổi giảng dạy tương ứng', unit: 'buổi', min: 1, max: 50, kind: 'int' },
  gradingCompletionTargetPercent: { label: 'Tỷ lệ hoàn thành chấm bài mục tiêu', unit: '%', min: 1, max: 100, decimal: true, kind: 'percent' },
  responseSlaHours: { label: 'Thời hạn phản hồi', unit: 'giờ', min: 1, max: 720, kind: 'int' },
  onTimeResponseTargetPercent: { label: 'Tỷ lệ phản hồi đúng hạn mục tiêu', unit: '%', min: 1, max: 100, decimal: true, kind: 'percent' },
  averageRatingTarget: { label: 'Điểm đánh giá trung bình mục tiêu', unit: '/5', min: 1, max: 5, decimal: true, kind: 'rating' },
  positiveReviewTargetPercent: { label: 'Tỷ lệ đánh giá tích cực mục tiêu', unit: '%', min: 1, max: 100, decimal: true, kind: 'percent' },
};

function fieldInvalid(key, raw) {
  const m = FIELD_META[key];
  if (raw === '' || raw === null || raw === undefined) return true;
  const n = Number(raw);
  if (!Number.isFinite(n)) return true;
  if (m.kind === 'int' && !Number.isInteger(n)) return true;
  if (m.kind === 'percent') return n <= 0 || n > 100;
  return n < m.min || n > m.max;
}

function nextMonths(count = 6) {
  const [y, m] = businessMonth().split('-').map(Number);
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(y, m + i, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  });
}

const monthLabel = (ym) => { const [y, m] = String(ym).slice(0, 7).split('-'); return `${m}/${y}`; };

function displayValue(key, policy, tr, trf, tag) {
  const v = policy[key];
  switch (FIELD_META[key].kind) {
    case 'percent': return `≥ ${formatPercent(v, tag)}`;
    case 'rating': return `≥ ${formatRating(v, tag)}/5`;
    default: return trf(`{0} ${FIELD_META[key].unit}`, { 0: v });
  }
}

function PolicyEditor({ open, onClose, base, groupKey, latestVersion }) {
  const { tr, trf } = useLocale();
  const queryClient = useQueryClient();
  const months = nextMonths();
  const fields = groupKey ? GROUPS[groupKey].fields : ALL_FIELDS;
  const [draft, setDraft] = useState(() => Object.fromEntries(ALL_FIELDS.map((k) => [k, base[k]])));
  const [effective, setEffective] = useState(months[0]);
  const [note, setNote] = useState('');
  const [confirming, setConfirming] = useState(false);
  const invalid = fields.some((k) => fieldInvalid(k, draft[k]));
  const publish = useMutation({
    mutationFn: () => publishKpiPolicy({
      expectedLatestVersion: latestVersion,
      effectiveFromMonth: effective,
      ...Object.fromEntries(ALL_FIELDS.map((k) => [k, Number(draft[k])])),
      note: note.trim() || null,
    }),
    onSuccess: async () => {
      notify.success(tr('Đã ban hành chính sách chấm công & KPI.'));
      await queryClient.invalidateQueries({ queryKey: mentorKpiKeys.all });
      setConfirming(false);
      onClose();
    },
    onError: (err) => { setConfirming(false); notify.apiError(err, tr('Chưa ban hành được chính sách')); },
  });
  const restoreDefaults = () => setDraft((d) => ({ ...d, ...Object.fromEntries(fields.map((k) => [k, base[k]])) }));
  const visibleGroups = groupKey ? [[groupKey, GROUPS[groupKey]]] : Object.entries(GROUPS);
  return (
    <>
      <Modal
        open={open}
        onClose={() => !publish.isPending && onClose()}
        size={groupKey ? 'lg' : 'xl'}
        variant="form"
        title={groupKey ? trf('Chỉnh sửa {0}', { 0: tr(GROUPS[groupKey].title) }) : tr('Ban hành chính sách chấm công & KPI')}
        description={trf('Dựa trên phiên bản v{0}. Phiên bản mới có hiệu lực từ đầu tháng được chọn.', { 0: base.version })}
        footer={(
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <Button variant="ghost" onClick={restoreDefaults} disabled={publish.isPending}>
              {tr('Khôi phục giá trị hiện tại')}
            </Button>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" onClick={onClose} disabled={publish.isPending}>{tr('Hủy')}</Button>
              <Button variant="primary" disabled={invalid || publish.isPending} onClick={() => setConfirming(true)}>
                {tr('Ban hành')}
              </Button>
            </div>
          </div>
        )}
      >
        <div className="space-y-4">
          {visibleGroups.map(([gKey, group]) => (
            <OverlayCard key={gKey} padding="md" className="space-y-3.5">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-5.5 min-w-[22px] items-center justify-center rounded-md border border-rp-brand-border/80 bg-rp-brand-tint/60 px-1.5 text-[11px] font-bold text-rp-brand-strong">
                  {group.code}
                </span>
                <h4 className="m-0 text-[13.5px] font-bold text-rp-brand-strong">{tr(group.title)}</h4>
              </div>

              <div className={group.fields.length === 3 ? 'grid grid-cols-1 gap-4 sm:grid-cols-3' : 'grid grid-cols-1 gap-4 sm:grid-cols-2'}>
                {group.fields.map((key) => {
                  const m = FIELD_META[key];
                  const bad = fieldInvalid(key, draft[key]);
                  return (
                    <Field
                      key={key}
                      label={tr(m.label)}
                      error={bad ? trf('Giá trị từ {0} đến {1}.', { 0: m.kind === 'percent' ? '>0' : m.min, 1: m.max }) : undefined}
                    >
                      <NumberInput
                        fullWidth
                        min={m.min}
                        max={m.max}
                        step={m.kind === 'rating' ? 0.1 : 1}
                        integerOnly={!m.decimal}
                        unit={m.unit}
                        invalid={bad}
                        value={draft[key]}
                        onChange={(val) => setDraft((d) => ({ ...d, [key]: val }))}
                      />
                    </Field>
                  );
                })}
              </div>

              {gKey === 'teaching' && (
                <p className="m-0 rounded-xl border border-rp-brand-border/50 bg-rp-brand-tint/35 px-3 py-2 text-[12px] leading-relaxed text-rp-text-2">
                  {tr('Buổi học hoàn thành khi Giáo viên và ít nhất một học viên đã vào phòng được ghi nhận đủ thời lượng theo lịch; các buổi khác cần đạt tỷ lệ hiện diện tối thiểu.')}
                </p>
              )}
              {gKey === 'rating' && (
                <p className="m-0 rounded-xl border border-rp-brand-border/50 bg-rp-brand-tint/35 px-3 py-2 text-[12px] leading-relaxed text-rp-text-2">
                  {tr('Đánh giá tích cực là đánh giá 4–5 sao. Mọi ngưỡng được xét theo “từ ngưỡng trở lên” (≥).')}
                </p>
              )}
            </OverlayCard>
          ))}

          <OverlayCard padding="md">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label={tr('Có hiệu lực từ')}>
                <CustomSelect
                  value={effective}
                  onChange={setEffective}
                  options={months.map((v) => ({ value: v, label: trf('Tháng {0}', { 0: monthLabel(v) }) }))}
                />
              </Field>
              <Field label={tr('Ghi chú')} hint={tr('Không bắt buộc')}>
                <Textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
              </Field>
            </div>
          </OverlayCard>
        </div>
      </Modal>
      <AlertDialog
        open={confirming}
        onClose={() => !publish.isPending && setConfirming(false)}
        onConfirm={() => publish.mutate()}
        loading={publish.isPending}
        tone="brand"
        title={tr('Ban hành phiên bản chính sách mới?')}
        description={trf('Phiên bản v{0} sẽ áp dụng cho báo cáo từ tháng {1}. Các tháng trước giữ nguyên chính sách cũ.', { 0: latestVersion + 1, 1: monthLabel(effective) })}
        confirmLabel={tr('Ban hành')}
        cancelLabel={tr('Hủy')}
      />
    </>
  );
}

/** Admin › Cấu hình hệ thống › Chính sách chấm công & KPI (independent of Chính sách lớp học). */
export default function AdminKpiPolicies() {
  const { tr, trf, fmt } = useLocale();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: mentorKpiKeys.policies, queryFn: getKpiPolicyHistory, staleTime: 30_000 });
  const history = useMemo(() => query.data || [], [query.data]);
  const current = history.find((p) => p.isCurrent) || null;
  const latest = history[0] || null;
  const [viewedId, setViewedId] = useState(null);
  const viewed = history.find((p) => p.id === viewedId) || current;
  const [editor, setEditor] = useState(null);
  const [toDelete, setToDelete] = useState(null);
  const remove = useMutation({
    mutationFn: (id) => deleteKpiPolicy(id),
    onSuccess: async () => { notify.success(tr('Đã xóa phiên bản chưa có hiệu lực.')); setToDelete(null); await queryClient.invalidateQueries({ queryKey: mentorKpiKeys.all }); },
    onError: (err) => { setToDelete(null); notify.apiError(err, tr('Chưa xóa được phiên bản')); },
  });

  const statusOf = (p) => (p.isCurrent ? { tone: 'success', label: 'Đang áp dụng' }
    : p.effectiveFromMonth > (current?.effectiveFromMonth || '') ? { tone: 'brand', label: 'Sắp áp dụng' } : { tone: 'neutral', label: 'Đã thay thế' });

  return (
    <AdminShell breadcrumb={tr('Chính sách chấm công & KPI')}>
      <AdminWorkspace>
        <AdminPageHeader icon={Gauge} title="Chính sách chấm công & KPI" />
        <AdminToolbar
          left={viewed ? (
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={statusOf(viewed).tone} size="sm">{trf('Phiên bản v{0} · {1}', { 0: viewed.version, 1: tr(statusOf(viewed).label) })}</Badge>
              <span className="text-xs text-rp-text-muted">{trf('Hiệu lực từ tháng {0}', { 0: monthLabel(viewed.effectiveFromMonth) })}</span>
            </div>
          ) : null}
          refresh={{ onRefresh: () => query.refetch(), refreshing: query.isFetching && !query.isPending }}
          actions={(
            <Button size="sm" variant="primary" icon={Plus} disabled={!latest} onClick={() => setEditor({ groupKey: null })}>
              {tr('Ban hành chính sách')}
            </Button>
          )}
        />

        {query.isError ? (
          <Card><ContextualErrorState error={query.error} onRetry={() => query.refetch()} /></Card>
        ) : !viewed ? (
          <Card className="p-8"><SakuraLoader variant="section" context="data" label={tr('Đang tải chính sách…')} delay={160} /></Card>
        ) : (
          <>
            <div className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-2">
              {Object.entries(GROUPS).map(([key, g]) => (
                <Card key={key} padded={false} className="flex h-full flex-col overflow-hidden">
                  <div className="flex items-center justify-between gap-2 border-b border-rp-brand-border/80 bg-rp-table-head px-3.5 py-2">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex h-5.5 min-w-[22px] items-center justify-center rounded-md border border-rp-brand-border/80 bg-white px-1.5 text-[11px] font-bold text-rp-brand-strong">{g.code}</span>
                      <h3 className="m-0 text-[14px] font-bold text-rp-brand-strong">{tr(g.title)}</h3>
                    </div>
                    <AdminIconAction kind="edit" tone="brand" tooltip={trf('Chỉnh sửa {0}', { 0: tr(g.title) })} onClick={() => setEditor({ groupKey: key })} />
                  </div>
                  <dl className="m-0 divide-y divide-rp-line/50 px-3.5 py-1.5">
                    {key === 'teaching' && (
                      <div className="flex items-center justify-between gap-3 py-1">
                        <dt className="text-[12.5px] text-rp-text-2">{tr('Kỳ chấm công')}</dt>
                        <dd className="m-0 text-[12.5px] font-semibold text-rp-text">{tr('Theo tháng')}</dd>
                      </div>
                    )}
                    {g.fields.map((f) => (
                      <div key={f} className="flex items-center justify-between gap-3 py-1">
                        <dt className="text-[12.5px] text-rp-text-2">{tr(FIELD_META[f].label)}</dt>
                        <dd className="m-0 text-right text-[12.5px] font-semibold tabular-nums text-rp-text">{displayValue(f, viewed, tr, trf, fmt?.tag)}</dd>
                      </div>
                    ))}
                    {key === 'rating' && (
                      <div className="flex items-center justify-between gap-3 py-1">
                        <dt className="text-[12.5px] text-rp-text-2">{tr('Đánh giá tích cực')}</dt>
                        <dd className="m-0 text-[12.5px] font-semibold text-rp-text">{tr('4–5 sao')}</dd>
                      </div>
                    )}
                  </dl>
                </Card>
              ))}
            </div>

            <Card className="space-y-3 p-5">
              <h3 className="rp-type-card m-0 text-rp-text">{tr('Lịch sử phiên bản')}</h3>
              <DataTable
                rows={history}
                rowKey={(r) => r.id}
                pageSize={10}
                itemLabel="phiên bản"
                onRowClick={(r) => setViewedId(r.id)}
                rowClassName={(r) => (r.id === viewed.id ? 'cursor-pointer bg-rp-brand-tint/40' : 'cursor-pointer')}
                columns={[
                  { key: 'version', header: tr('Phiên bản'), render: (r) => <span className="font-semibold">v{r.version}</span>, sortValue: (r) => r.version },
                  { key: 'effective', header: tr('Hiệu lực từ'), render: (r) => trf('Tháng {0}', { 0: monthLabel(r.effectiveFromMonth) }), sortValue: (r) => r.effectiveFromMonth },
                  { key: 'by', header: tr('Người ban hành'), render: (r) => r.createdByAdminName || tr('Hệ thống'), sortable: false },
                  { key: 'at', header: tr('Ngày ban hành'), render: (r) => <span className="tabular-nums">{formatDateTime24(r.createdAtUtc, '—')}</span>, sortValue: (r) => r.createdAtUtc },
                  { key: 'status', header: tr('Trạng thái'), sortable: false, render: (r) => { const s = statusOf(r); return <Badge tone={s.tone} size="sm">{tr(s.label)}</Badge>; } },
                  {
                    key: 'actions', header: '', sortable: false,
                    render: (r) => (r.canDelete ? (
                      <AdminIconAction kind="delete" tone="danger" tooltip={tr('Xóa phiên bản chưa có hiệu lực')} onClick={(e) => { e?.stopPropagation?.(); setToDelete(r); }} />
                    ) : null),
                  },
                ]}
              />
            </Card>
          </>
        )}

        {editor && latest && (
          <PolicyEditor open onClose={() => setEditor(null)} base={latest} groupKey={editor.groupKey} latestVersion={latest.version} />
        )}
        <AlertDialog
          open={Boolean(toDelete)}
          onClose={() => !remove.isPending && setToDelete(null)}
          onConfirm={() => toDelete && remove.mutate(toDelete.id)}
          loading={remove.isPending}
          tone="danger"
          title={tr('Xóa phiên bản chưa có hiệu lực?')}
          description={toDelete ? trf('Phiên bản v{0} (hiệu lực từ tháng {1}) sẽ bị gỡ khỏi lịch áp dụng.', { 0: toDelete.version, 1: monthLabel(toDelete.effectiveFromMonth) }) : ''}
          confirmLabel={tr('Xóa phiên bản')}
          cancelLabel={tr('Hủy')}
        />
        {latest && current && latest.id !== current.id && (
          <Banner tone="info">{trf('Phiên bản v{0} sẽ áp dụng từ tháng {1}.', { 0: latest.version, 1: monthLabel(latest.effectiveFromMonth) })}</Banner>
        )}
      </AdminWorkspace>
    </AdminShell>
  );
}
