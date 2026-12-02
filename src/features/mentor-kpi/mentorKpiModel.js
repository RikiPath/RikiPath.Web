import { currentIntlTag } from '@/locales/locale.js';

/**
 * Presentation helpers for Chấm công & KPI. Every value, target and status comes from the Backend; nothing here
 * computes KPI or holds a threshold.
 */

/** KPI evaluation status → Badge tone + label (green only when met). */
export const KPI_STATUS_META = Object.freeze({
  Met: { label: 'Đạt', tone: 'success' },
  NotMet: { label: 'Chưa đạt', tone: 'danger' },
  PendingConfirmation: { label: 'Chờ xác nhận', tone: 'warning' },
  NoData: { label: 'Chưa có dữ liệu', tone: 'neutral' },
  NotApplicable: { label: 'Không áp dụng', tone: 'neutral' },
});

/** Timesheet (chấm công) status of a session. */
export const TIMESHEET_STATUS_META = Object.freeze({
  Upcoming: { label: 'Chưa đến lịch', tone: 'neutral' },
  InProgress: { label: 'Đang giảng dạy', tone: 'brand' },
  Taught: { label: 'Đã giảng dạy', tone: 'success' },
  Pending: { label: 'Chờ xác nhận', tone: 'warning' },
  Absent: { label: 'Vắng mặt', tone: 'danger' },
  Cancelled: { label: 'Đã hủy', tone: 'neutral' },
});

export const TIMESHEET_SOURCE_LABELS = Object.freeze({
  CompletionFlow: 'Hoàn thành buổi học (Giáo viên và học viên đã vào phòng)',
  Presence: 'Thời lượng hiện diện của Giáo viên',
  AdminAdjustment: 'Quản trị viên đối soát',
});

export const TIMESHEET_REASON_LABELS = Object.freeze({
  NoPresenceData: 'Chưa có dữ liệu hiện diện của Giáo viên trong phòng học.',
  NoLearnerJoined: 'Không có học viên vào phòng và thời lượng hiện diện chưa đạt mức tối thiểu.',
  PresenceBelowMinimum: 'Thời lượng hiện diện chưa đạt mức tối thiểu của chính sách.',
  NotCompleted: 'Buổi học đã qua giờ nhưng chưa được kết thúc theo quy trình.',
  Cancelled: 'Buổi học đã hủy.',
  Rescheduled: 'Buổi học đã được đổi lịch.',
});

export const KPI_ROW_LABELS = Object.freeze({
  teaching: 'Hoàn thành giảng dạy',
  homework: 'Giao bài tập',
  grading: 'Hoàn thành chấm bài',
  onTime: 'Phản hồi đúng hạn',
  averageRating: 'Điểm đánh giá trung bình',
  positive: 'Đánh giá tích cực',
});

const num = (v) => (v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v));

/** 808 → "13 giờ 28 phút"; 45 → "45 phút"; 0 → "0 phút". */
export function formatMinutes(minutes, _tr, trf = (s, p) => s.replace('{0}', p[0]).replace('{1}', p[1])) {
  const m = num(minutes);
  if (m === null) return '—';
  const total = Math.max(0, Math.round(m));
  const h = Math.floor(total / 60);
  const rest = total % 60;
  if (h === 0) return trf('{0} phút', { 0: rest });
  if (rest === 0) return trf('{0} giờ', { 0: h });
  return trf('{0} giờ {1} phút', { 0: h, 1: rest });
}

/** Percent with up to 1 decimal, never rounding a below-target value up to look "met" (display only). */
export function formatPercent(value, intlTag = currentIntlTag()) {
  const v = num(value);
  if (v === null) return '—';
  const floored = Math.floor(v * 10) / 10;
  return `${floored.toLocaleString(intlTag, { maximumFractionDigits: 1 })}%`;
}

export function formatRating(value, intlTag = currentIntlTag()) {
  const v = num(value);
  if (v === null) return '—';
  return (Math.floor(v * 10) / 10).toLocaleString(intlTag, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

export const metricByKey = (metrics = [], key) => metrics.find((m) => m.key === key) || null;

/** yyyy-MM of a Date in the business time zone (Asia/Ho_Chi_Minh, UTC+7). */
export function businessMonth(date = new Date()) {
  const local = new Date(date.getTime() + 7 * 3600 * 1000);
  return `${local.getUTCFullYear()}-${String(local.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** Month options: 12 months back to 3 months ahead of the current business month (newest first). */
export function monthOptions(_tr, trf = (s, p) => s.replace('{0}', p[0]).replace('{1}', p[1])) {
  const [y, m] = businessMonth().split('-').map(Number);
  const out = [];
  for (let offset = 3; offset >= -12; offset -= 1) {
    const d = new Date(Date.UTC(y, m - 1 + offset, 1));
    const value = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    out.push({ value, label: trf('Tháng {0}/{1}', { 0: String(d.getUTCMonth() + 1).padStart(2, '0'), 1: d.getUTCFullYear() }) });
  }
  return out;
}

const pad = (n) => String(n).padStart(2, '0');
const toLocal = (iso) => (iso ? new Date(new Date(iso).getTime() + 7 * 3600 * 1000) : null);

/** dd/MM/yyyy in business time. */
export function formatBusinessDate(iso) {
  const d = toLocal(iso);
  return d ? `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}` : '—';
}

/** dd/MM of a yyyy-MM-dd business date (week labels). */
export function formatDayMonth(dateOnly) {
  if (!dateOnly) return '—';
  const [, m, d] = String(dateOnly).slice(0, 10).split('-');
  return `${d}/${m}`;
}

/** HH:mm–HH:mm in business time. */
export function formatBusinessTimeRange(startIso, endIso) {
  const s = toLocal(startIso);
  const e = toLocal(endIso);
  if (!s || !e) return '—';
  return `${pad(s.getUTCHours())}:${pad(s.getUTCMinutes())}–${pad(e.getUTCHours())}:${pad(e.getUTCMinutes())}`;
}

/** Read filters from URL search params (shared by Mentor page and Admin detail page). */
export function readKpiFilters(searchParams) {
  const month = searchParams.get('month') || businessMonth();
  const level = searchParams.get('level') || '';
  const cohortId = searchParams.get('cohortId') || '';
  return { month, level, cohortId: cohortId ? Number(cohortId) : '' };
}
