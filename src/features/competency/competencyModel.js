/**
 * Shared presentation rules for the class competency profile (Mentor and Learner views).
 * All numbers come from the Backend profile; this module only classifies and words them, so both roles
 * read one formula set. Missing data stays missing (never coerced to 0).
 */
import { SUBMISSION_STATUS_META } from '@/features/homework/utils/homeworkModel.js';
import { formatSkillLabel, sortSkillsCanonical } from '@/features/cohorts/utils/skillLabels.js';
import { CHART_PALETTE } from '@/features/admin/components/chartPalette.js';

/** Phase identity colours: green = pre-course baseline, Sakura = in-course / end-of-course. */
export const PHASE_COLORS = Object.freeze({
  baseline: 'var(--color-rp-success)',
  course: 'var(--color-rp-brand)',
});

export const PHASE_PROGRESS_TONE = Object.freeze({ baseline: 'success', course: 'brand' });

/** One stable colour per skill for multi-series charts (shared chart palette). */
export const SKILL_CHART_COLORS = Object.freeze({
  vocabulary: CHART_PALETTE[0],
  kanji: CHART_PALETTE[2],
  grammar: CHART_PALETTE[4],
  reading: CHART_PALETTE[3],
  listening: CHART_PALETTE[1],
});

/** Completion bars: Sakura while in progress, success green once complete (system rule). */
export function completionTone(percent) {
  return isNum(percent) && Number(percent) >= 100 ? 'success' : 'brand';
}

/** JLPT skill groups shown on class competency (aligned with Backend AdaptiveSkillProfile). */
export const ASSESSED_SKILLS = Object.freeze(['vocabulary', 'kanji', 'grammar', 'reading', 'listening']);

export const PASS_THRESHOLD_PERCENT = 60;
export const STRONG_THRESHOLD_PERCENT = 80;
/** Same rule as the Backend: a change below 2 percentage points is "unchanged". */
export const MEANINGFUL_DELTA_POINTS = 2;

export const COMPETENCY_TABS = Object.freeze(['baseline', 'in-class', 'progress']);

export function resolveCompetencyTab(raw) {
  return COMPETENCY_TABS.includes(raw) ? raw : 'baseline';
}

const isNum = (v) => v != null && v !== '' && Number.isFinite(Number(v));
export const hasNumericCompetencyValue = isNum;

/** Trend direction of a percentage-point change: up / down / flat / none (no data). */
export function deltaDirection(delta) {
  if (!isNum(delta)) return 'none';
  const n = Number(delta);
  if (n >= MEANINGFUL_DELTA_POINTS) return 'up';
  if (n <= -MEANINGFUL_DELTA_POINTS) return 'down';
  return 'flat';
}

/** Trend colours are semantic (success / danger / neutral) and independent from the phase colours. */
export const DELTA_TEXT_CLASS = Object.freeze({
  up: 'text-rp-success',
  down: 'text-rp-danger',
  flat: 'text-rp-text-2',
  none: 'text-rp-text-muted',
});

/** Level band of one skill score on the RikiPath assessment (not an official JLPT result). */
export function skillBand(scorePercent, { lowSample = false } = {}) {
  if (!isNum(scorePercent)) return { id: 'unassessed', tone: 'neutral', label: 'Chưa đánh giá' };
  if (lowSample) return { id: 'lowSample', tone: 'neutral', label: 'Chưa đánh giá' };
  const n = Number(scorePercent);
  if (n >= STRONG_THRESHOLD_PERCENT) return { id: 'strong', tone: 'success', label: 'Vững' };
  if (n >= PASS_THRESHOLD_PERCENT) return { id: 'pass', tone: 'info', label: 'Đạt ngưỡng' };
  return { id: 'focus', tone: 'warning', label: 'Cần củng cố' };
}

const SKILL_COMMENT = Object.freeze({
  vocabulary: {
    strong: 'Nắm tốt từ vựng ở phạm vi {1}; duy trì ôn từ mới theo chủ đề.',
    pass: 'Vốn từ {1} ở mức cơ bản; nên mở rộng thêm từ theo chủ đề thường gặp.',
    focus: 'Mới đúng {0} câu từ vựng; cần học lại từ vựng {1} theo chủ đề và ôn thường xuyên.',
  },
  kanji: {
    strong: 'Nhận diện và đọc tốt Hán tự {1} đã kiểm tra; duy trì ôn viết và cách đọc.',
    pass: 'Đã nắm cơ bản Hán tự {1}; nên luyện thêm On/Kun và viết nét thường xuyên.',
    focus: 'Mới đúng {0} câu Hán tự; cần ôn lại mặt chữ, nghĩa và cách đọc trọng tâm {1}.',
  },
  grammar: {
    strong: 'Nắm vững mẫu câu {1} đã kiểm tra; có thể chuyển sang luyện đề.',
    pass: 'Đã dùng được các mẫu câu cơ bản; nên luyện thêm trợ từ và chia động từ.',
    focus: 'Mới đúng {0} câu ngữ pháp; cần củng cố trợ từ và các mẫu câu nền tảng {1}.',
  },
  reading: {
    strong: 'Đọc hiểu tốt đoạn văn {1}; duy trì luyện đọc có giới hạn thời gian.',
    pass: 'Hiểu được ý chính đoạn ngắn; nên luyện thêm câu hỏi chi tiết.',
    focus: 'Mới đúng {0} câu đọc hiểu; nên bắt đầu từ đoạn văn ngắn {1} và tìm ý chính.',
  },
  listening: {
    strong: 'Nghe hiểu tốt hội thoại {1}; duy trì nghe mỗi ngày.',
    pass: 'Nghe được nội dung chính; nên luyện thêm số, thời gian và chi tiết.',
    focus: 'Mới đúng {0} câu nghe hiểu; cần nghe hội thoại ngắn {1} hằng ngày.',
  },
});

/** Short, skill-specific comment built from the actual result (correct count, band and class level). */
export function baselineSkillComment(row, levelCode, tr, trf) {
  if (!row?.assessed || row.band.id === 'unassessed' || row.band.id === 'lowSample') return '—';
  const entry = SKILL_COMMENT[row.code]?.[row.band.id];
  if (!entry) return '—';
  return trf(entry, { 0: `${row.correctCount}/${row.totalCount}`, 1: levelCode || 'JLPT' });
}

/**
 * Baseline skill rows for the radar and the detail table, always the assessed skills in order.
 * A skill without valid questions is kept as "Chưa đánh giá" and excluded from the radar.
 */
export function buildBaselineRows(baseline) {
  const bySkill = new Map((baseline?.skills || []).map((s) => [String(s.skillCode || '').toLowerCase(), s]));
  return ASSESSED_SKILLS
    .map((code) => bySkill.get(code) || { skillCode: code, status: 'Unassessed' })
    .map((s) => {
      const hasTotal = isNum(s.totalCount) && Number(s.totalCount) > 0;
      const assessed = s.status !== 'Unassessed' && isNum(s.scorePercent) && hasTotal;
      const band = skillBand(assessed ? s.scorePercent : null, { lowSample: s.status === 'LowSample' });
      return {
        code: String(s.skillCode).toLowerCase(),
        scorePercent: assessed ? Number(s.scorePercent) : null,
        correctCount: assessed && isNum(s.correctCount) ? Number(s.correctCount) : null,
        totalCount: assessed ? Number(s.totalCount) : null,
        assessed,
        band,
      };
    });
}

export function strengthsAndFocus(rows) {
  const assessed = rows.filter((r) => r.assessed && r.band.id !== 'lowSample');
  return {
    strengths: assessed.filter((r) => r.band.id === 'strong').map((r) => r.code),
    focus: assessed
      .filter((r) => r.band.id === 'focus')
      .sort((a, b) => a.scorePercent - b.scorePercent)
      .map((r) => r.code),
  };
}

/** Radar config for one phase; only skills with real data become axes. */
export function radarFromRows(rows, { key, label, color, dateLabel, sourceLabel }) {
  const plotted = rows.filter((r) => isNum(r.scorePercent));
  const values = {};
  for (const r of plotted) {
    values[r.code] = {
      scorePercent: r.scorePercent,
      correctCount: r.correctCount,
      totalCount: r.totalCount,
      dateLabel,
      sourceLabel,
    };
  }
  return {
    axes: plotted.map((r) => ({ code: r.code, label: r.code })),
    series: [{ key, label, color, values }],
  };
}

/** Maps the Backend homework status to the shared four-state homework badge. */
export function homeworkStatusMeta(status) {
  switch (status) {
    case 'Graded': return SUBMISSION_STATUS_META.graded;
    case 'Submitted': return SUBMISSION_STATUS_META.submitted;
    case 'Overdue': return SUBMISSION_STATUS_META.overdue;
    default: return SUBMISSION_STATUS_META.notSubmitted;
  }
}

export function formatScore10(value, intlTag) {
  if (!isNum(value)) return '—';
  const formatted = new Intl.NumberFormat(intlTag, { maximumFractionDigits: 2 }).format(Number(value));
  return `${formatted}/10`;
}

export function ratioPercent(part, total) {
  return isNum(part) && isNum(total) && Number(total) > 0
    ? (Number(part) * 100) / Number(total)
    : null;
}

/**
 * Factual in-course insight rows (attendance, homework, quizzes, focus skill) built only from recorded data.
 * Never infers Japanese ability from attendance or homework; quiz changes come from comparable quizzes only.
 */
export function buildInClassInsights(inClass, { role, tr, trf, intlTag, formatPercent }) {
  if (!inClass?.hasClassStarted) return [];
  const rows = [];
  const subject = role === 'learner' ? tr('Bạn') : tr('Học viên');
  const marked = Number(inClass.attendanceMarkedCount) || 0;
  const present = Number(inClass.attendancePresentCount) || 0;
  if (marked > 0) {
    rows.push({
      key: 'attendance',
      title: 'Chuyên cần',
      text: present === marked
        ? trf('{0} có mặt đầy đủ {1}/{1} buổi đã điểm danh.', { 0: subject, 1: marked })
        : trf('{0} có mặt {1}/{2} buổi đã điểm danh ({3}).', { 0: subject, 1: present, 2: marked, 3: formatPercent(ratioPercent(present, marked)) }),
    });
  }
  const assigned = Number(inClass.homeworkStats?.assignedCount) || 0;
  const submitted = Number(inClass.homeworkStats?.submittedCount) || 0;
  if (assigned > 0) {
    const avg = isNum(inClass.averageHomeworkScore10) && inClass.gradedHomeworkCount > 0
      ? trf(' Điểm trung bình {0} từ {1} bài đã chấm.', { 0: formatScore10(inClass.averageHomeworkScore10, intlTag), 1: inClass.gradedHomeworkCount })
      : '';
    rows.push({ key: 'homework', title: 'Bài tập về nhà', text: trf('Đã nộp {0}/{1} bài tập.', { 0: submitted, 1: assigned }) + avg });
  }
  const quizzes = inClass.quizzes;
  if (quizzes?.assignedCount > 0) {
    const results = quizzes.results || [];
    const changes = (quizzes.skillChanges || []).filter((c) => isNum(c.deltaPercent));
    let text;
    if (quizzes.isComparable && changes.length > 0) {
      const best = [...changes].sort((a, b) => b.deltaPercent - a.deltaPercent)[0];
      text = best.deltaPercent >= MEANINGFUL_DELTA_POINTS
        ? trf('Qua {0} bài kiểm tra tương đương, {1} cải thiện nhiều nhất ({2} → {3}).', {
          0: results.filter((r) => r.structureKey === quizzes.comparableStructureKey).length,
          1: formatSkillLabel(best.skillCode, tr),
          2: formatPercent(best.firstScorePercent),
          3: formatPercent(best.latestScorePercent),
        })
        : tr('Kết quả các bài kiểm tra tương đương chưa thay đổi đáng kể.');
    } else if (results.length > 0) {
      text = trf('Kết quả bài kiểm tra gần nhất: {0}.', { 0: formatPercent(results[results.length - 1].scorePercent) });
    } else {
      text = trf('Đã hoàn thành {0}/{1} bài kiểm tra.', { 0: quizzes.completedCount, 1: quizzes.assignedCount });
    }
    rows.push({ key: 'quiz', title: 'Kiểm tra kỹ năng', text });
    const latest = results[results.length - 1];
    if (latest?.skills?.length) {
      const weakest = [...latest.skills].sort((a, b) => a.scorePercent - b.scorePercent)[0];
      if (weakest.scorePercent < PASS_THRESHOLD_PERCENT) {
        rows.push({
          key: 'focus',
          title: 'Cần tiếp tục củng cố',
          text: trf('{0} có tỷ lệ đúng thấp nhất ở bài kiểm tra gần nhất ({1}).', { 0: formatSkillLabel(weakest.skillCode, tr), 1: formatPercent(weakest.scorePercent) }),
        });
      }
    }
  }
  return rows;
}

const NEXT_STEP_BY_SKILL = Object.freeze({
  vocabulary: 'Ưu tiên ôn tập Từ vựng cho kỳ thi JLPT {0}.',
  kanji: 'Ưu tiên ôn Hán tự (đọc, viết, nhận diện) cho kỳ thi JLPT {0}.',
  grammar: 'Tập trung củng cố Ngữ pháp trong phạm vi JLPT {0}.',
  reading: 'Đưa Đọc hiểu vào trọng tâm ôn tập cho JLPT {0}.',
  listening: 'Ưu tiên củng cố Nghe hiểu theo cấp JLPT {0}.',
});

const NEXT_STEP_WITHOUT_LEVEL = Object.freeze({
  vocabulary: 'Ưu tiên ôn tập Từ vựng.',
  kanji: 'Ưu tiên ôn Hán tự: đọc On/Kun, viết nét và nhận diện mặt chữ.',
  grammar: 'Tập trung củng cố Ngữ pháp.',
  reading: 'Đưa Đọc hiểu vào trọng tâm ôn tập.',
  listening: 'Ưu tiên củng cố Nghe hiểu.',
});

/**
 * Rule-based end-of-course conclusion. Every sentence is backed by the comparison data:
 * improvements, declines and unchanged skills are stated as they are; no pass prediction.
 */
export function buildProgressConclusion(comparison, { role, levelCode, tr, trf }) {
  if (!comparison?.isComparable) return null;
  const rows = sortSkillsCanonical(comparison.skillComparisons || [], (r) => r.skillCode);
  const subject = role === 'learner' ? tr('Bạn') : tr('Học viên');
  const names = (codes) => codes.map((c) => formatSkillLabel(c, tr)).join(', ');
  const improved = rows.filter((r) => r.status === 'Improved').map((r) => r.skillCode);
  const declined = rows.filter((r) => r.status === 'Declined').map((r) => r.skillCode);
  const stable = rows.filter((r) => r.status === 'Stable').map((r) => r.skillCode);
  const lines = [];

  if (improved.length === rows.length && rows.length > 0) {
    lines.push(rows.length === ASSESSED_SKILLS.length
      ? trf('{0} có kết quả đánh giá cuối khóa tốt hơn đầu vào ở tất cả nhóm kỹ năng được đánh giá.', { 0: subject })
      : trf('{0} có kết quả đánh giá cuối khóa tốt hơn đầu vào ở cả {1} nhóm kỹ năng được so sánh.', { 0: subject, 1: rows.length }));
  } else {
    if (improved.length > 0) lines.push(trf('Kết quả tốt hơn đầu vào: {0}.', { 0: names(improved) }));
    if (declined.length > 0) lines.push(trf('Kết quả giảm so với đầu vào: {0}.', { 0: names(declined) }));
    if (stable.length > 0) lines.push(trf('Chưa thay đổi đáng kể: {0}.', { 0: names(stable) }));
  }

  const focus = (comparison.focusSkills || []).length > 0
    ? comparison.focusSkills
    : comparison.lowestCurrentSkill ? [comparison.lowestCurrentSkill] : [];
  const nextSteps = focus
    .filter((code) => NEXT_STEP_BY_SKILL[code])
    .map((code) => levelCode
      ? trf(NEXT_STEP_BY_SKILL[code], { 0: levelCode })
      : tr(NEXT_STEP_WITHOUT_LEVEL[code]));

  return { lines, improved, declined, stable, focus, nextSteps };
}

/** Short status message for the Progress tab when no comparison is available yet. */
export function comparisonGapMessage(comparison, finalAssessment, { role }) {
  const code = comparison?.reasonCode;
  if (code === 'CLASS_NOT_COMPLETED' || finalAssessment?.availability === 'NotOpen') {
    return role === 'learner'
      ? 'Bài kiểm tra năng lực cuối khóa sẽ mở ngay sau khi hoàn thành buổi học cuối.'
      : 'Bài kiểm tra năng lực cuối khóa sẽ tự động mở sau khi lớp học hoàn thành.';
  }
  if (code === 'FINAL_NOT_COMPLETED') {
    return 'Chưa đánh giá cuối khóa.';
  }
  if (code === 'NO_BASELINE') return 'Chưa đánh giá đầu vào.';
  return 'Chưa đủ dữ liệu để so sánh.';
}

