import { isJlptExamDate } from '@/features/learning-path/utils/learningGoal.js';

export function normalizeCertificateKind(certName) {
  const upper = String(certName ?? '').trim().toUpperCase();
  if (upper === 'JLPT') return 'JLPT';
  if (upper === 'KANKEN') return 'KANKEN';
  if (upper === 'JSST') return 'JSST';
  return 'OTHER';
}

export function getCertificateScheduleBadge(certName) {
  const kind = normalizeCertificateKind(certName);
  if (kind === 'JLPT') return '2 kỳ/năm · Tháng 7 & 12';
  if (kind === 'KANKEN') return '3 kỳ thi giấy/năm · CBT quanh năm';
  if (kind === 'JSST') return 'Linh hoạt quanh năm · Tự đặt lịch';
  return null;
}

/**
 * Lịch thi giấy công khai (公開会場) cố định 3 lần/năm của Kanken (日本漢字能力検定).
 */
export const KANKEN_PUBLIC_SESSIONS = [
  {
    id: 'kanken-2026-3',
    label: 'Đợt 3 năm 2026',
    date: '2027-02-14',
    weekdayLabel: 'Chủ nhật',
    registrationNote: 'Đang nhận đăng ký đến hết 10/01/2027',
  },
  {
    id: 'kanken-2027-1',
    label: 'Đợt 1 năm 2027',
    date: '2027-06-20',
    weekdayLabel: 'Chủ nhật',
    registrationNote: 'Dự kiến mở đăng ký: 16/04 – 16/05/2027',
  },
  {
    id: 'kanken-2027-2',
    label: 'Đợt 2 năm 2027',
    date: '2027-10-17',
    weekdayLabel: 'Chủ nhật',
    registrationNote: 'Dự kiến mở đăng ký: 06/08 – 08/09/2027',
  },
  {
    id: 'kanken-2027-3',
    label: 'Đợt 3 năm 2027',
    date: '2028-02-13',
    weekdayLabel: 'Chủ nhật',
    registrationNote: 'Dự kiến mở đăng ký: tháng 12/2027 – 01/2028',
  },
];

export function findKankenPublicSession(isoDate) {
  if (!isoDate) return null;
  return KANKEN_PUBLIC_SESSIONS.find((s) => s.date === isoDate) || null;
}

export function diffDaysIso(fromIso, toIso) {
  const fromMs = Date.parse(`${fromIso}T00:00:00Z`);
  const toMs = Date.parse(`${toIso}T00:00:00Z`);
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs)) return null;
  return Math.round((toMs - fromMs) / (1000 * 60 * 60 * 24));
}

export function addDaysIso(baseIso, days) {
  const ms = Date.parse(`${baseIso}T00:00:00Z`);
  if (!Number.isFinite(ms)) return '';
  const next = new Date(ms + days * 24 * 60 * 60 * 1000);
  return next.toISOString().slice(0, 10);
}

export function formatIsoDateVn(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return '';
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

export function formatCertificateExamHeadline(examDate, certName) {
  if (!examDate || !/^\d{4}-\d{2}-\d{2}$/.test(examDate)) return null;
  const [year, month, day] = examDate.split('-');
  const dateText = `${day}/${month}/${year}`;
  const kind = normalizeCertificateKind(certName);

  if (kind === 'JLPT' && isJlptExamDate(examDate) && (month === '07' || month === '12')) {
    return {
      monthKey: month === '07' ? 'Tháng 7' : 'Tháng 12',
      year,
      dateText,
      sessionLabel: null,
      subLabel: `Chủ nhật · ${dateText}`,
      isJlptSession: true,
    };
  }

  if (kind === 'KANKEN') {
    const kankenSession = findKankenPublicSession(examDate);
    if (kankenSession) {
      return {
        monthKey: null,
        year,
        dateText,
        sessionLabel: kankenSession.label,
        subLabel: `Thi giấy công khai · ${dateText}`,
        isJlptSession: false,
      };
    }
    return {
      monthKey: null,
      year,
      dateText,
      sessionLabel: null,
      subLabel: 'Thi máy tính CBT (lịch linh hoạt)',
      isJlptSession: false,
    };
  }

  if (kind === 'JSST') {
    return {
      monthKey: null,
      year,
      dateText,
      sessionLabel: null,
      subLabel: 'Tự đặt lịch thi JSST quanh năm',
      isJlptSession: false,
    };
  }

  return {
    monthKey: null,
    year,
    dateText,
    sessionLabel: null,
    subLabel: `Dự kiến ${dateText}`,
    isJlptSession: false,
  };
}
