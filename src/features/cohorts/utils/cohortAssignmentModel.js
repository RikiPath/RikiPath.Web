import {
  BUSINESS_TIMEZONE,
  formatDate,
  formatTime24,
  formatTimeRange,
  parseBusinessDate,
} from '@/utils/dateTimeFormat.js';
import { currentIntlTag } from '@/locales/locale.js';
import { canMentorTeachJlptLevel, getJlptRank } from '@/features/scheduling/utils/proposalValidation.js';

export const SUPPORTED_COHORT_LEVELS = new Set(['N5', 'N4', 'N3', 'N2']);
export const ORDERED_WEEKDAYS = Object.freeze([1, 2, 3, 4, 5, 6, 0]);
export const WEEKDAY_SHORT_LABELS = Object.freeze(['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7']);
export const WEEKDAY_FULL_LABELS = Object.freeze([
  'Chủ nhật',
  'Thứ 2',
  'Thứ 3',
  'Thứ 4',
  'Thứ 5',
  'Thứ 6',
  'Thứ 7',
]);
export const MAX_COHORT_CAPACITY = 50;
export const MAX_COHORT_DURATION_WEEKS = 52;
export const MAX_COHORT_TOTAL_SESSIONS = 500;
export const MAX_COHORT_TUITION_VND = 2147483647;
export const MIN_SESSION_MINUTES = 15;
export const MAX_SESSION_MINUTES = 360;
export const ALLOWED_CLASS_SESSION_MINUTES = Object.freeze([90, 120]);
export const DEFAULT_CLASS_SESSION_MINUTES = 90;
export const MAX_PREPARATION_MATERIAL_BYTES = 100 * 1024 * 1024;
export const MAX_PREPARATION_ZIP_BYTES = MAX_PREPARATION_MATERIAL_BYTES;
export const MAX_COHORT_PREPARATION_FILES = 30;
export const COHORT_PREPARATION_EXTENSIONS = Object.freeze([
  '.zip', '.pdf', '.docx', '.doc', '.pptx', '.ppt', '.xlsx', '.xls',
  '.txt', '.csv', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.mp3', '.wav', '.m4a',
]);
const ALLOWED_COHORT_EXTENSION_SET = new Set(COHORT_PREPARATION_EXTENSIONS);

export const INVITATION_STATUS_META = Object.freeze({
  Pending: { label: 'Chờ phản hồi', tone: 'warning', dotClass: 'bg-rp-warning' },
  Accepted: { label: 'Đã nhận lớp', tone: 'success', dotClass: 'bg-rp-success' },
  Declined: { label: 'Đã từ chối', tone: 'danger', dotClass: 'bg-rp-danger' },
  Cancelled: { label: 'Đã hủy lời mời', tone: 'neutral', dotClass: 'bg-rp-text-muted' },
  ChangeRequested: { label: 'Yêu cầu đổi lịch', tone: 'warning', dotClass: 'bg-rp-warning' },
  Replaced: { label: 'Đã thay thế', tone: 'neutral', dotClass: 'bg-rp-text-muted' },
});

const VN_WEEKDAY_FROM_EN_SHORT = Object.freeze({
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
});

export function todayVnDateKey(nowMs = Date.now()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: BUSINESS_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(nowMs));
  const get = (type) => parts.find((p) => p.type === type)?.value || '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function parseClockMinutes(clock) {
  if (typeof clock !== 'string') return null;
  const match = clock.trim().match(/^(\d{2}):(\d{2})$/);
  if (!match) return null;
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (!Number.isInteger(hh) || !Number.isInteger(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return null;
  }
  return hh * 60 + mm;
}

export function formatClockFromMinutes(totalMinutes) {
  const mins = Number(totalMinutes);
  if (!Number.isInteger(mins) || mins < 0 || mins >= 24 * 60) return '';
  const hh = String(Math.floor(mins / 60)).padStart(2, '0');
  const mm = String(mins % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function computeEndClock(startTime, sessionMinutes) {
  const startMins = parseClockMinutes(startTime);
  const durMins = Number(sessionMinutes);
  if (startMins == null || !Number.isInteger(durMins) || durMins <= 0) {
    return { endTime: '', crossesMidnight: false, endMinutes: null };
  }
  const endMinutes = startMins + durMins;
  if (endMinutes >= 24 * 60) {
    return { endTime: '', crossesMidnight: true, endMinutes };
  }
  return {
    endTime: formatClockFromMinutes(endMinutes),
    crossesMidnight: false,
    endMinutes,
  };
}

export function formatDurationLabel(totalMinutes) {
  const mins = Number(totalMinutes);
  if (!Number.isFinite(mins) || mins <= 0) return '—';
  return `${mins} phút`;
}

export function formatTotalCourseDuration(totalMinutes) {
  const mins = Number(totalMinutes);
  if (!Number.isFinite(mins) || mins <= 0) return '—';
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  if (hours > 0 && rem > 0) return `${hours} giờ ${rem} phút`;
  if (hours > 0) return `${hours} giờ`;
  return `${mins} phút`;
}

export function sanitizePositiveIntDigits(raw) {
  const digits = String(raw ?? '').replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  if (digits === '0') return '';
  return digits;
}

export function formatVndDigits(rawDigits) {
  const clean = sanitizePositiveIntDigits(rawDigits);
  if (!clean) return '';
  return Number(clean).toLocaleString(currentIntlTag());
}

export function makeCohortSessions(firstDate, startTime, endTime, selectedDays, durationWeeks) {
  const weeks = Number(durationWeeks);
  const startMinutes = parseClockMinutes(startTime);
  const endMinutes = parseClockMinutes(endTime);
  const diffMinutes = startMinutes != null && endMinutes != null ? endMinutes - startMinutes : -1;
  if (
    !firstDate
    || !/^\d{4}-\d{2}-\d{2}$/.test(firstDate)
    || !Array.isArray(selectedDays)
    || selectedDays.length === 0
    || !Number.isInteger(weeks)
    || weeks < 1
    || weeks > MAX_COHORT_DURATION_WEEKS
    || diffMinutes < MIN_SESSION_MINUTES
    || diffMinutes > MAX_SESSION_MINUTES
    || weeks * selectedDays.length > MAX_COHORT_TOTAL_SESSIONS
  ) {
    return [];
  }

  const day = new Date(`${firstDate}T00:00:00Z`);
  if (Number.isNaN(day.getTime())) return [];

  const sessions = [];
  for (let offset = 0; offset < weeks * 7; offset += 1) {
    if (selectedDays.includes(day.getUTCDay())) {
      const localDate = day.toISOString().slice(0, 10);
      const start = new Date(`${localDate}T${startTime}:00+07:00`);
      const end = new Date(`${localDate}T${endTime}:00+07:00`);
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return [];
      sessions.push({
        startsAtUtc: start.toISOString(),
        endsAtUtc: end.toISOString(),
      });
    }
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return sessions;
}

export function validatePreparationMaterialFile(file, existingItems = [], { ignoreItemId = null } = {}) {
  if (!file || typeof file.name !== 'string') {
    return 'Chọn tệp tài liệu hợp lệ.';
  }
  const fileName = file.name.trim();
  const extMatch = fileName.toLowerCase().match(/\.[a-z0-9]+$/);
  const ext = extMatch ? extMatch[0] : '';
  if (!ext || !ALLOWED_COHORT_EXTENSION_SET.has(ext)) {
    return `Định dạng tệp "${fileName}" không được hỗ trợ. Chỉ chấp nhận ZIP, PDF, DOCX, PPTX, XLSX và các định dạng học liệu hợp lệ.`;
  }
  if (!(Number(file.size) > 0)) {
    return `Tệp "${fileName}" đang rỗng. Vui lòng chọn tệp có dữ liệu.`;
  }
  if (file.size > MAX_PREPARATION_MATERIAL_BYTES) {
    return `Tệp "${fileName}" vượt quá giới hạn tối đa 100 MB/tệp.`;
  }
  const normalizedName = fileName.toLowerCase();
  const duplicate = (Array.isArray(existingItems) ? existingItems : []).some((item) => {
    if (!item || (ignoreItemId != null && item.id === ignoreItemId)) return false;
    const itemName = String(item.fileName || item.file?.name || '').trim().toLowerCase();
    return itemName === normalizedName && Number(item.sizeBytes ?? item.file?.size ?? 0) === Number(file.size);
  });
  if (duplicate) {
    return `Tệp "${fileName}" đã có trong danh sách tài liệu.`;
  }
  return '';
}

export function validatePreparationMaterialsList(items = [], { required = true } = {}) {
  const list = Array.isArray(items) ? items : [];
  if (required && list.length === 0) {
    return 'Vui lòng tải lên ít nhất 1 tệp tài liệu chuẩn bị hợp lệ.';
  }
  if (list.length > MAX_COHORT_PREPARATION_FILES) {
    return `Mỗi lớp chỉ hỗ trợ tối đa ${MAX_COHORT_PREPARATION_FILES} tệp tài liệu.`;
  }
  if (list.some((item) => item?.status === 'error')) {
    return 'Có tệp tài liệu tải lên bị lỗi. Hãy tải lại hoặc xóa tệp bị lỗi trước khi tiếp tục.';
  }
  if (list.some((item) => item?.status === 'uploading' || item?.status === 'pending' || (required && !item?.draftToken))) {
    return 'Vui lòng chờ tất cả tệp tài liệu tải lên thành công.';
  }
  return '';
}

export function validatePreparationZip(file, { required = false } = {}) {
  if (!file) return required ? 'Vui lòng tải lên tệp ZIP tài liệu chuẩn bị.' : '';
  const name = String(file.name || '').toLowerCase();
  if (!name.endsWith('.zip') || !(Number(file.size) > 0) || file.size > MAX_PREPARATION_MATERIAL_BYTES) {
    return 'Chọn tệp ZIP hợp lệ, dung lượng tối đa 100 MB.';
  }
  return '';
}

export function normalizeSessionTimesToUtcIso(sessions = []) {
  return [...(Array.isArray(sessions) ? sessions : [])]
    .map((s) => {
      const start = parseBusinessDate(s?.startsAtUtc ?? s?.startTime);
      const end = parseBusinessDate(s?.endsAtUtc ?? s?.endTime);
      if (!start || !end) return null;
      return {
        startsAtUtc: start.toISOString(),
        endsAtUtc: end.toISOString(),
        startMs: start.getTime(),
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.startMs - b.startMs)
    .map(({ startsAtUtc, endsAtUtc }) => ({ startsAtUtc, endsAtUtc }));
}

export function formatDateTime24(value, fallback = '—') {
  const dateText = formatDate(value);
  const timeText = formatTime24(value);
  return dateText && timeText ? `${dateText} · ${timeText}` : fallback;
}

function toVnDateKey(value) {
  const dt = parseBusinessDate(value);
  if (!dt) return '';
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: BUSINESS_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(dt);
  const get = (type) => parts.find((p) => p.type === type)?.value || '';
  const year = get('year');
  const month = get('month');
  const day = get('day');
  return year && month && day ? `${year}-${month}-${day}` : '';
}

function addDaysToDateKey(dateKey, days) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey || '')) return '';
  const dt = new Date(`${dateKey}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return '';
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function formatCohortExpectedDateRange({
  firstStartUtc,
  lastEndUtc,
  courseDurationWeeks,
  fallback = '—',
} = {}) {
  const firstKey = toVnDateKey(firstStartUtc);
  if (!firstKey) return fallback;
  const lastKey = toVnDateKey(lastEndUtc) || firstKey;
  const weeks = Number(courseDurationWeeks);
  const spanEndKey = Number.isInteger(weeks) && weeks >= 1
    ? addDaysToDateKey(firstKey, weeks * 7 - 1)
    : '';
  const endKey = spanEndKey && spanEndKey > lastKey ? spanEndKey : lastKey;
  const startText = formatDate(firstKey, fallback);
  const endText = formatDate(endKey, fallback);
  if (!startText || startText === fallback) return fallback;
  if (!endText || endText === fallback || endKey === firstKey) return startText;
  return `${startText} – ${endText}`;
}

export function formatSessionRow24(session, index = 0) {
  const start = parseBusinessDate(session?.startsAtUtc ?? session?.startTime);
  const end = parseBusinessDate(session?.endsAtUtc ?? session?.endTime);
  const weekdayFormatter = new Intl.DateTimeFormat('en-US', {
    timeZone: BUSINESS_TIMEZONE,
    weekday: 'short',
  });
  let weekdayLabel = '—';
  let weekdayFullLabel = '—';
  if (start) {
    const short = weekdayFormatter.format(start);
    if (short in VN_WEEKDAY_FROM_EN_SHORT) {
      const idx = VN_WEEKDAY_FROM_EN_SHORT[short];
      weekdayLabel = WEEKDAY_SHORT_LABELS[idx];
      weekdayFullLabel = WEEKDAY_FULL_LABELS[idx];
    }
  }
  return {
    number: session?.number ?? index + 1,
    weekdayLabel,
    weekdayFullLabel,
    dateText: start ? formatDate(start, '—') : '—',
    timeRange: start && end ? formatTimeRange(start, end, '—') : '—',
  };
}

export function validateCohortStep1(
  {
    name = '',
    level = '',
    capacity = '',
    price = '',
    preparationMaterials = [],
  } = {},
  { maxLearners = MAX_COHORT_CAPACITY, requireMaterials = true } = {},
) {
  const errors = {};
  const effectiveMaxCapacity = Math.max(1, Math.min(MAX_COHORT_CAPACITY, Number(maxLearners) || MAX_COHORT_CAPACITY));
  const trimmedName = String(name || '').trim();
  if (!trimmedName) {
    errors.name = 'Nhập tên lớp học.';
  } else if (trimmedName.length < 3) {
    errors.name = 'Tên lớp cần ít nhất 3 ký tự.';
  } else if (trimmedName.length > 200) {
    errors.name = 'Tên lớp tối đa 200 ký tự.';
  }

  if (!level) {
    errors.level = 'Chọn cấp độ lớp.';
  }

  const capStr = String(capacity ?? '').trim();
  const capNum = Number(capStr);
  if (!capStr) {
    errors.capacity = 'Nhập sĩ số tối đa.';
  } else if (!/^\d+$/.test(capStr) || !Number.isInteger(capNum) || capNum < 1 || capNum > effectiveMaxCapacity) {
    errors.capacity = `Sĩ số tối đa phải là số nguyên từ 1 đến ${effectiveMaxCapacity} học viên.`;
  }

  const priceStr = String(price ?? '').trim();
  const priceNum = Number(priceStr);
  if (!priceStr) {
    errors.price = 'Nhập học phí mỗi học viên.';
  } else if (
    !/^\d+$/.test(priceStr)
    || !Number.isInteger(priceNum)
    || priceNum < 1
    || priceNum > MAX_COHORT_TUITION_VND
  ) {
    errors.price = 'Học phí phải là số nguyên dương trong giới hạn thanh toán.';
  }

  const materialsError = validatePreparationMaterialsList(preparationMaterials, { required: requireMaterials });
  if (materialsError) {
    errors.preparationMaterials = materialsError;
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validateCohortStep2(
  {
    durationWeeks = '',
    firstDate = '',
    selectedDays = [],
    sessionMinutes = DEFAULT_CLASS_SESSION_MINUTES,
    startTime = '',
    endTime = '',
  } = {},
  nowMs = Date.now(),
) {
  const errors = {};
  const todayVn = todayVnDateKey(nowMs);

  const weeksStr = String(durationWeeks ?? '').trim();
  const weeksNum = Number(weeksStr);
  if (!weeksStr) {
    errors.durationWeeks = 'Nhập số tuần học.';
  } else if (!/^\d+$/.test(weeksStr) || !Number.isInteger(weeksNum) || weeksNum < 1 || weeksNum > MAX_COHORT_DURATION_WEEKS) {
    errors.durationWeeks = 'Số tuần học phải từ 1 đến 52 tuần.';
  }

  if (!firstDate) {
    errors.firstDate = 'Chọn ngày bắt đầu.';
  } else if (!/^\d{4}-\d{2}-\d{2}$/.test(firstDate)) {
    errors.firstDate = 'Ngày bắt đầu không hợp lệ.';
  } else if (firstDate < todayVn) {
    errors.firstDate = 'Không thể chọn ngày bắt đầu trong quá khứ.';
  }

  const days = Array.isArray(selectedDays) ? selectedDays : [];
  if (days.length === 0) {
    errors.selectedDays = 'Chọn ít nhất 1 ngày học trong tuần.';
  } else if (Number.isInteger(weeksNum) && weeksNum >= 1 && weeksNum * days.length > MAX_COHORT_TOTAL_SESSIONS) {
    errors.selectedDays = 'Tổng số buổi học không được vượt quá 500 buổi.';
  }

  const durationStr = String(sessionMinutes ?? '').trim();
  const durationNum = Number(durationStr);
  const isValidDuration = /^\d+$/.test(durationStr)
    && Number.isInteger(durationNum)
    && durationNum >= MIN_SESSION_MINUTES
    && durationNum <= MAX_SESSION_MINUTES;
  if (!durationStr) {
    errors.sessionMinutes = 'Nhập thời lượng mỗi buổi.';
  } else if (!isValidDuration) {
    errors.sessionMinutes = `Thời lượng mỗi buổi phải từ ${MIN_SESSION_MINUTES} đến ${MAX_SESSION_MINUTES} phút.`;
  }

  const startMinutes = parseClockMinutes(startTime);
  if (!startTime || startMinutes == null) {
    errors.startTime = 'Chọn giờ bắt đầu.';
  }

  const computed = computeEndClock(startTime, isValidDuration ? durationNum : null);
  const effectiveEndTime = computed.endTime || (endTime && !durationStr ? endTime : '');
  if (startMinutes != null && !errors.sessionMinutes && computed.crossesMidnight) {
    errors.startTime = 'Khung giờ học không được kéo dài sang ngày hôm sau.';
    errors.endTime = 'Giờ kết thúc vượt quá 23:59 trong ngày.';
  }

  const durationMinutes = isValidDuration ? durationNum : null;
  const sessions = !errors.sessionMinutes && !errors.endTime
    ? makeCohortSessions(firstDate, startTime, effectiveEndTime, days, weeksNum)
    : [];
  const expectedCount = Number.isInteger(weeksNum) && weeksNum >= 1 ? weeksNum * days.length : 0;

  if (sessions.length > 0 && !errors.firstDate && !errors.startTime && !errors.endTime && !errors.sessionMinutes) {
    const firstStartMs = new Date(sessions[0].startsAtUtc).getTime();
    if (!Number.isFinite(firstStartMs) || firstStartMs <= nowMs || sessions.some((s) => new Date(s.startsAtUtc).getTime() <= nowMs)) {
      errors.startTime = 'Buổi học đầu tiên phải diễn ra sau thời điểm hiện tại.';
    }
  } else if (
    Object.keys(errors).length === 0
    && (sessions.length === 0 || sessions.length !== expectedCount)
  ) {
    errors.selectedDays = 'Lịch học dự kiến chưa hợp lệ. Hãy kiểm tra lại ngày và khung giờ.';
  }

  return {
    valid: Object.keys(errors).length === 0 && sessions.length > 0 && sessions.length === expectedCount,
    errors,
    sessions,
    durationMinutes,
    computedEndTime: effectiveEndTime,
    totalDurationMinutes: durationMinutes ? sessions.length * durationMinutes : 0,
  };
}

export function validateCohortStep3({ mentorId = '', eligibleCandidates = null } = {}) {
  const errors = {};
  const list = Array.isArray(eligibleCandidates) ? eligibleCandidates : [];
  if (!mentorId) {
    errors.mentorId = 'Chọn Giáo viên phụ trách phù hợp.';
  } else if (!list.some((item) => String(item.mentorId) === String(mentorId))) {
    errors.mentorId = 'Giáo viên đã chọn không còn phù hợp với lịch học hiện tại.';
  }
  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function summarizeInvitationSessions(sessions = []) {
  const ordered = [...(Array.isArray(sessions) ? sessions : [])]
    .filter((s) => s?.startsAtUtc && s?.endsAtUtc)
    .sort((a, b) => new Date(a.startsAtUtc).getTime() - new Date(b.startsAtUtc).getTime());

  if (ordered.length === 0) {
    return {
      weekdayLabels: [],
      weekdaysText: '—',
      timeRange: '—',
      durationMinutes: null,
      firstStartUtc: null,
      lastEndUtc: null,
      sessionCount: 0,
      firstDateText: '—',
      lastDateText: '—',
    };
  }

  const daySet = new Set();
  const weekdayFormatter = new Intl.DateTimeFormat('en-US', {
    timeZone: BUSINESS_TIMEZONE,
    weekday: 'short',
  });

  for (const s of ordered) {
    const dt = parseBusinessDate(s.startsAtUtc);
    if (!dt) continue;
    const short = weekdayFormatter.format(dt);
    if (short in VN_WEEKDAY_FROM_EN_SHORT) {
      daySet.add(VN_WEEKDAY_FROM_EN_SHORT[short]);
    }
  }

  const weekdayLabels = ORDERED_WEEKDAYS
    .filter((wd) => daySet.has(wd))
    .map((wd) => WEEKDAY_SHORT_LABELS[wd]);

  const first = ordered[0];
  const last = ordered[ordered.length - 1];
  const firstStart = parseBusinessDate(first.startsAtUtc);
  const firstEnd = parseBusinessDate(first.endsAtUtc);
  const durationMinutes = firstStart && firstEnd
    ? Math.round((firstEnd.getTime() - firstStart.getTime()) / 60_000)
    : null;

  return {
    weekdayLabels,
    weekdaysText: weekdayLabels.length > 0 ? weekdayLabels.join(', ') : '—',
    timeRange: formatTimeRange(first.startsAtUtc, first.endsAtUtc, '—'),
    startClock: formatTime24(first.startsAtUtc, '—'),
    durationMinutes,
    firstStartUtc: first.startsAtUtc,
    lastEndUtc: last.endsAtUtc,
    sessionCount: ordered.length,
    firstDateText: formatDate(first.startsAtUtc, '—'),
    lastDateText: formatDate(last.endsAtUtc, '—'),
  };
}

export function groupInvitationsByCohort(invitations = []) {
  const sortedAll = [...(Array.isArray(invitations) ? invitations : [])]
    .sort((a, b) => Number(b?.id || 0) - Number(a?.id || 0));

  const byCohort = new Map();
  for (const inv of sortedAll) {
    if (!inv?.cohortId) continue;
    if (!byCohort.has(inv.cohortId)) {
      byCohort.set(inv.cohortId, []);
    }
    byCohort.get(inv.cohortId).push(inv);
  }

  const nowMs = Date.now();
  return [...byCohort.values()].map((history) => {
    const latest = history[0];
    const invitationSessions = Array.isArray(latest.sessions) ? latest.sessions : [];
    const futureSessions = invitationSessions.filter(
      (session) => (parseBusinessDate(session.startsAtUtc)?.getTime() ?? 0) > nowMs,
    );
    const isPublishedReassignment = ['Published', 'Teaching'].includes(latest.cohortStatus)
      && ['Declined', 'Cancelled'].includes(latest.status);
    const sessions = isPublishedReassignment ? futureSessions : invitationSessions;
    const scheduleSummary = summarizeInvitationSessions(sessions);
    const declinedMentorIds = new Set(
      history
        .filter((h) => h.status === 'Declined' && h.mentorId != null)
        .map((h) => Number(h.mentorId)),
    );
    const allSessionsFuture = sessions.length > 0
      && sessions.every((s) => (parseBusinessDate(s.startsAtUtc)?.getTime() ?? 0) > nowMs);
    const canReassign = ['Draft', 'Published', 'Teaching'].includes(latest.cohortStatus)
      && ['Declined', 'Cancelled'].includes(latest.status)
      && sessions.length > 0;

    return {
      ...latest,
      mentorAvatarUrl: latest.mentorAvatarUrl || '',
      price: latest.price ?? null,
      sessions,
      history,
      scheduleSummary,
      declinedMentorIds,
      allSessionsFuture,
      canCancel: latest.status === 'Pending',
      canReassign,
    };
  });
}

function getEquivalentTeachingJlptRank(code) {
  const jlpt = getJlptRank(code);
  if (jlpt > 0) return jlpt;
  switch (String(code || '').trim().toUpperCase()) {
    case '10-KYU':
    case '9-KYU':
    case 'LV1-3':
      return 1;
    case '8-KYU':
    case '7-KYU':
    case 'LV4-6':
      return 2;
    case '6-KYU':
    case '5-KYU':
    case 'LV7-8':
      return 3;
    case '4-KYU':
    case '3-KYU':
    case 'PRE-2-KYU':
    case '2-KYU':
    case 'PRE-1-KYU':
    case '1-KYU':
    case 'LV9-10':
      return 4;
    default:
      return 0;
  }
}

function isMentorQualifiedForLevel(mentor, targetLevel) {
  if (!mentor || (mentor.verificationStatus && mentor.verificationStatus !== 'Approved')) return false;
  if (!targetLevel) return false;
  const code = String(targetLevel).trim().toUpperCase();
  const explicitLevels = Array.isArray(mentor.teachingLevels) ? mentor.teachingLevels : [];
  if (explicitLevels.some((item) => String(item || '').trim().toUpperCase() === code)) {
    return true;
  }
  const highestExplicit = explicitLevels.reduce((best, item) => Math.max(best, getEquivalentTeachingJlptRank(item)), 0);
  const profileRank = getJlptRank(mentor.jlptLevel);
  const targetRank = getEquivalentTeachingJlptRank(code);
  if (profileRank > 0 && targetRank >= 1 && targetRank <= 4 && targetRank <= profileRank) return true;
  if (profileRank > 0 && canMentorTeachJlptLevel(mentor.jlptLevel, code)) return true;
  return targetRank > 0 && highestExplicit >= targetRank;
}

export function classifyMentorsForCohort({
  allMentors = [],
  eligibleCandidates = [],
  level = '',
  declinedMentorIds = new Set(),
} = {}) {
  const eligibleMap = new Map(
    (Array.isArray(eligibleCandidates) ? eligibleCandidates : [])
      .filter((c) => c?.mentorId != null)
      .map((c) => [Number(c.mentorId), c]),
  );

  const byId = new Map();
  for (const mentor of Array.isArray(allMentors) ? allMentors : []) {
    const id = Number(mentor?.id ?? mentor?.mentorId);
    if (!Number.isFinite(id) || id <= 0) continue;
    if (mentor.isActive === false) continue;
    byId.set(id, {
      mentorId: id,
      name: mentor.fullName || mentor.name || mentor.email || '',
      email: mentor.email || '',
      jlptLevel: mentor.jlptLevel || '',
      teachingLevels: Array.isArray(mentor.teachingLevels) ? mentor.teachingLevels : [],
      verificationStatus: mentor.verificationStatus || 'Approved',
      avatarUrl: mentor.avatarUrl || '',
    });
  }

  for (const [id, cand] of eligibleMap.entries()) {
    const existing = byId.get(id);
    const activeCohortCount = cand.activeCohortCount != null ? Number(cand.activeCohortCount) : null;
    if (existing) {
      if (!existing.jlptLevel && cand.level) existing.jlptLevel = cand.level;
      if (!existing.name && cand.name) existing.name = cand.name;
      if (!existing.avatarUrl && cand.avatarUrl) existing.avatarUrl = cand.avatarUrl;
      if (activeCohortCount != null) existing.activeCohortCount = activeCohortCount;
    } else {
      byId.set(id, {
        mentorId: id,
        name: cand.name || '',
        email: '',
        jlptLevel: cand.level || '',
        teachingLevels: [],
        verificationStatus: 'Approved',
        avatarUrl: cand.avatarUrl || '',
        activeCohortCount,
      });
    }
  }

  const orderRank = { eligible: 0, conflict: 1, declined: 2, unqualified: 3 };

  return [...byId.values()]
    .map((mentor) => {
      const id = mentor.mentorId;
      if (declinedMentorIds?.has?.(id)) {
        return {
          ...mentor,
          category: 'declined',
          selectable: false,
          statusLabel: 'Đã từ chối lớp này',
          tone: 'danger',
        };
      }
      if (eligibleMap.has(id)) {
        return {
          ...mentor,
          category: 'eligible',
          selectable: true,
          statusLabel: 'Phù hợp lịch học',
          tone: 'success',
        };
      }
      if (mentor.verificationStatus !== 'Approved') {
        return {
          ...mentor,
          category: 'unqualified',
          selectable: false,
          statusLabel: 'Chưa xác minh hồ sơ',
          tone: 'neutral',
        };
      }
      if (!isMentorQualifiedForLevel(mentor, level)) {
        return {
          ...mentor,
          category: 'unqualified',
          selectable: false,
          statusLabel: 'Chưa đủ điều kiện cấp độ',
          tone: 'neutral',
        };
      }
      return {
        ...mentor,
        category: 'conflict',
        selectable: false,
        statusLabel: 'Trùng lịch dạy',
        tone: 'warning',
      };
    })
    .sort((a, b) => (orderRank[a.category] - orderRank[b.category])
      || String(a.name).localeCompare(String(b.name), 'vi'));
}
