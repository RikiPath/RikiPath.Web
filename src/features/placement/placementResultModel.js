import { formatJlptLevel } from '@/utils/jlptLevel.js';
import {
  classifyExamSkill,
  examSkills,
  isValidSkillScore,
  resolveChartSkills,
  splitPlacementScores,
  summarizeSkills,
} from '@/features/mock-test/utils/examSkillScores.js';

/**
 * One data source for every Placement result view (summary, level results, radar, table, insights, suggestions,
 * comparison). Analysis uses only GRADED questions: a listening section without audio is "Chưa đánh giá" — never 0%
 * and never part of a denominator. The stored attempt score is not recalculated.
 */

const num = (v) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v));
const pct = (correct, count) => (count > 0 ? (correct * 100) / count : null);

/** Graded scope of one attempt (Backend Evaluated* fields; section-based fallback for legacy results). */
export function gradedSummary(result) {
  if (!result) return null;
  const total = num(result.totalQuestions) ?? 0;
  let evaluated = num(result.evaluatedQuestionCount);
  let correct = num(result.evaluatedCorrectCount);
  let blank = num(result.evaluatedBlankCount);
  if (evaluated === null || correct === null) {
    const scores = Object.values(summarizeSkills(result.sections, result.skillAssessments));
    evaluated = scores.reduce((s, x) => s + Number(x.count), 0);
    correct = scores.reduce((s, x) => s + Number(x.correct), 0);
    blank = null;
  }
  const unevaluated = num(result.unevaluatedQuestionCount) ?? Math.max(0, total - evaluated);
  const wrong = blank === null ? null : Math.max(0, evaluated - correct - blank);
  return { total, evaluated, correct, wrong, blank, unevaluated, percent: pct(correct, evaluated) };
}

/** { N5: { vocabulary: {correct,count}, … }, N4: … } — graded skills only (lower level first). */
export function scoresByLevel(result) {
  return splitPlacementScores(result);
}

/** Level result rows computed from the same graded skills (not from a different denominator). */
export function levelResults(result) {
  return Object.entries(scoresByLevel(result)).map(([level, scores]) => {
    const valid = Object.values(scores).filter(isValidSkillScore);
    const correct = valid.reduce((s, x) => s + Number(x.correct), 0);
    const count = valid.reduce((s, x) => s + Number(x.count), 0);
    return { level, correct, count, percent: pct(correct, count) };
  });
}

/** Skills the attempt planned but could not grade (shown as "Chưa đánh giá", no reason text). */
export function unevaluatedSkills(result) {
  const graded = new Set(Object.values(scoresByLevel(result)).flatMap((s) => Object.keys(s)));
  const { skills } = resolveChartSkills(result?.chartConfig);
  const planned = new Set((result?.skillAssessments || []).map((a) => a.skillCode).filter(Boolean));
  (result?.sections || []).forEach((s) => {
    const code = classifyExamSkill(s.languageSkillCode, skills)
      || classifyExamSkill(s.languageSkillName, skills)
      || classifyExamSkill(s.sectionTitle, skills);
    if (code) planned.add(code);
  });
  return skills.filter((k) => planned.has(k.code) && !graded.has(k.code)).map((k) => k.code);
}

const PRIORITY_ORDER = { high: 0, needs_assessment: 1, medium: 2, low: 3, maintenance: 4 };
const NEXT_JLPT_LEVEL = Object.freeze({ N5: 'N4', N4: 'N3', N3: 'N2', N2: 'N1' });

/**
 * Study suggestions from the graded skill assessments, weakest first. Each item carries structured evidence
 * (study level, target level, breakdowns, score) so UI renders concrete, non-generic guidance.
 */
export function studySuggestions(result) {
  return (result?.skillAssessments || [])
    .filter((a) => a?.hasData !== false && Number(a?.totalCount) > 0)
    .map((a) => {
      const score = num(a.scorePercent) ?? pct(Number(a.correctCount), Number(a.totalCount));
      const rawPriority = String(a.priority || '').toLowerCase();
      const priority = PRIORITY_ORDER[rawPriority] !== undefined
        ? rawPriority
        : (score < 50 ? 'high' : score < 80 ? 'medium' : 'low');
      const breakdowns = Array.isArray(a.levelBreakdowns) ? a.levelBreakdowns : [];
      const weakestBreakdown = breakdowns.find((b) => b && !b.meetsPlanningThreshold) || null;
      return {
        skillCode: a.skillCode,
        studyLevel: a.recommendedStudyLevelCode || a.estimatedLevelCode || weakestBreakdown?.levelCode || a.targetLevelCode || null,
        targetLevel: a.targetLevelCode || null,
        estimatedLevel: a.estimatedLevelCode || null,
        estimatedBand: a.estimatedLevelBand || null,
        highestTestedLevel: a.highestTestedLevelCode || null,
        weakestLevel: weakestBreakdown?.levelCode || null,
        hasSufficientEvidence: a.hasSufficientEvidence !== false,
        score,
        correct: Number(a.correctCount) || 0,
        count: Number(a.totalCount) || 0,
        priority,
        comment: a.comment || '',
        recommendation: a.recommendation || '',
      };
    })
    .sort((x, y) => (PRIORITY_ORDER[x.priority] ?? 2) - (PRIORITY_ORDER[y.priority] ?? 2) || (x.score ?? 0) - (y.score ?? 0));
}

/**
 * Builds localized, evidence-aware study guidance weaving the recommended JLPT level, concrete knowledge focus,
 * study method, and next progression target directly into the paragraph (never hardcoded to N5).
 */
export function formatStudySuggestionGuidance(suggestion, tr, trf) {
  const s = suggestion || {};
  const skill = classifyExamSkill(s.skillCode) || 'vocabulary';
  const rawStudy = s.studyLevel || s.weakestLevel || s.estimatedLevel || s.targetLevel || s.highestTestedLevel || null;
  const studyCode = rawStudy ? String(rawStudy).toUpperCase() : null;
  const targetCode = s.targetLevel ? String(s.targetLevel).toUpperCase() : null;
  const studyLabel = studyCode ? formatJlptLevel(studyCode) : tr('trình độ mục tiêu');
  const roundedScore = s.score != null ? Math.round(s.score) : 0;

  let tier = 'mid';
  if (!s.hasSufficientEvidence || s.priority === 'needs_assessment') tier = 'assess';
  else if (s.priority === 'maintenance' || s.priority === 'low' || (s.score != null && s.score >= 80)) tier = 'strong';
  else if (s.score != null && s.score < 50) tier = 'weak';

  let nextLabel;
  if (tier === 'strong') {
    const stepCode = targetCode && studyCode && targetCode !== studyCode
      ? targetCode
      : (studyCode ? NEXT_JLPT_LEVEL[studyCode] : null);
    nextLabel = stepCode ? formatJlptLevel(stepCode) : tr('nội dung nâng cao');
  } else if (targetCode && studyCode && targetCode !== studyCode) {
    nextLabel = trf('trình độ {0}', { 0: formatJlptLevel(targetCode) });
  } else if (studyCode) {
    nextLabel = trf('dạng đề tổng hợp {0}', { 0: formatJlptLevel(studyCode) });
  } else {
    nextLabel = tr('bước luyện đề tiếp theo');
  }

  const vars = { 0: studyLabel, 1: nextLabel, 2: roundedScore };

  if (skill === 'vocabulary') {
    if (tier === 'weak') return trf('Cần củng cố từ vựng nền tảng ở mức {0}, trọng tâm là nghĩa cốt lõi và cách đọc Kanji thông dụng theo chủ đề. Ôn theo cụm từ kèm ví dụ ngắn và thẻ lặp lại ngắt quãng trước khi mở rộng lên {1}.', vars);
    if (tier === 'mid') return trf('Đã nắm phần từ vựng cơ bản nhưng vẫn dễ nhầm ở cấp độ {0}, đặc biệt là từ ghép Kanji và cách dùng theo ngữ cảnh. Nên luyện theo nhóm từ đồng nghĩa – trái nghĩa kết hợp đặt câu để sớm chạm ngưỡng {1}.', vars);
    if (tier === 'strong') return trf('Vốn từ ở mức {0} đã khá vững ({2}% câu đúng). Hãy duy trì bằng cách mở rộng cụm từ kết hợp tự nhiên và sắc thái dùng trong đọc – nghe để sẵn sàng bước lên {1}.', vars);
    return trf('Dữ liệu câu hỏi cho từ vựng ở mức {0} còn mỏng nên chưa chốt chắc ngưỡng hiện tại. Hãy ôn đều từ vựng cốt lõi kèm âm đọc Hán tự theo chủ đề và làm thêm bài kiểm tra ngắn trước khi chuyển lên {1}.', vars);
  }

  if (skill === 'grammar') {
    if (tier === 'weak') return trf('Cần hệ thống lại ngữ pháp nền từ mức {0}, nhất là trợ từ, cách chia động từ – tính từ và các mẫu câu cơ bản. Luyện tách cấu trúc câu ngắn và đối chiếu nghĩa tương phản trước khi bước vào {1}.', vars);
    if (tier === 'mid') return trf('Nền ngữ pháp bước đầu ổn nhưng còn vướng các mẫu dễ nhầm ở cấp độ {0} và dạng sắp xếp trật tự câu. Hãy ôn theo cặp cấu trúc cùng chức năng và luyện đọc trong đoạn ngắn để tiến chắc lên {1}.', vars);
    if (tier === 'strong') return trf('Khả năng vận dụng ngữ pháp mức {0} đang giữ ổn định ({2}% câu đúng). Nên duy trì qua bài tập phân biệt sắc thái tinh tế trong ngữ cảnh dài để làm bàn đạp lên {1}.', vars);
    return trf('Chưa đủ dữ liệu để xác định vững chắc trình độ ngữ pháp ở mức {0}. Hãy rà lại các mẫu câu trọng tâm theo chức năng diễn đạt, kết hợp bài sắp xếp câu và kiểm tra lại trước khi lên {1}.', vars);
  }

  if (skill === 'reading') {
    if (tier === 'weak') return trf('Kỹ năng đọc ở mức {0} còn chậm khi nắm mạch ý câu dài và xác định từ khóa trọng tâm. Hãy bắt đầu từ đoạn văn ngắn, luyện ngắt cụm chủ – vị và tóm tắt ý từng đoạn trước khi chuyển lên {1}.', vars);
    if (tier === 'mid') return trf('Đã theo được ý chính ở mức cơ bản nhưng cần tăng độ chính xác với dạng suy luận và tìm chi tiết cấp độ {0}. Nên luyện đọc quét từ khóa theo mốc thời gian rồi đối chiếu bẫy diễn giải để bứt lên {1}.', vars);
    if (tier === 'strong') return trf('Tốc độ và độ chuẩn xác khi đọc hiểu ở mức {0} đạt kết quả tốt ({2}% câu đúng). Tiếp tục luyện văn bản dài hơn với câu hỏi lập luận và thái độ tác giả để sẵn sàng cho {1}.', vars);
    return trf('Số câu đọc hiểu ở mức {0} chưa đủ để phản ánh đầy đủ tốc độ xử lý văn bản. Hãy luyện đọc các đoạn văn ngắn theo lộ trình, xác định ý chính và kiểm tra độ chính xác trước khi nâng lên {1}.', vars);
  }

  if (skill === 'listening') {
    if (tier === 'weak') return trf('Cần rèn lại khả năng bắt âm và từ khóa hành động ở tốc độ chuẩn của mức {0}. Nghe các đoạn hội thoại ngắn 2–3 lượt, ghi chú nhanh rồi đối chiếu bản lời thoại để sửa lỗi nghe nhầm trước khi lên {1}.', vars);
    if (tier === 'mid') return trf('Đã nắm được ý khái quát nhưng dễ mất điểm ở chi tiết điều kiện và phản hồi nhanh trong bài nghe {0}. Nên tập trung dạng nghe nhiệm vụ kết hợp chép lại cụm chuyển ý rồi nâng dần lên {1}.', vars);
    if (tier === 'strong') return trf('Khả năng nghe hiểu ở mức {0} đang rất ổn định ({2}% câu đúng). Hãy luyện thêm hội thoại tự nhiên chứa hàm ý đổi ý hoặc từ chối gián tiếp để làm quen sớm với độ khó {1}.', vars);
    return trf('Chưa có đủ dữ liệu câu nghe chuẩn để kết luận trọn vẹn năng lực ở mức {0}. Bạn nên luyện nghe đều theo chủ đề quen thuộc, đối chiếu bản lời thoại sau mỗi lượt và đánh giá lại trước khi tiến lên {1}.', vars);
  }

  if (tier === 'weak') return trf('Cần củng cố Hán tự nền tảng từ mức {0}, ưu tiên bộ thủ, nét viết chuẩn và âm đọc phổ biến. Ôn qua từ ghép thông dụng kèm thẻ nhớ ngắt quãng trước khi mở rộng lên {1}.', vars);
  if (tier === 'mid') return trf('Đã nhận diện được mặt chữ quen nhưng còn nhầm âm On – Kun của Kanji ở mức {0}. Nên học theo nhóm chữ gần tự dạng và đặt trong từ ghép ngữ cảnh để vươn lên {1}.', vars);
  if (tier === 'strong') return trf('Nền tảng Kanji ở mức {0} rất tốt ({2}% câu đúng). Tiếp tục đọc chữ Hán trực tiếp trong ngữ cảnh câu dài để tăng phản xạ nhận diện khi bước sang {1}.', vars);
  return trf('Chưa đủ dữ liệu đánh giá sâu về Hán tự ở mức {0}. Nên ôn đều mặt chữ, âm đọc trong từ ghép cốt lõi và kiểm tra lại trước khi chuyển lên {1}.', vars);
}

/**
 * Comparison of two attempts. Only (level, skill) pairs graded in BOTH attempts are compared; a skill that appears
 * in one attempt only is listed as a gap (never "+x from 0%"). Levels are never mixed with each other.
 */
export function compareAttempts(first, second) {
  const a = scoresByLevel(first);
  const b = scoresByLevel(second);
  const levels = Object.keys(a).filter((lvl) => b[lvl]);
  const perLevel = {};
  let c1 = 0; let n1 = 0; let c2 = 0; let n2 = 0;
  const skillAgg = {};
  const { skills: configuredSkills } = resolveChartSkills(second?.chartConfig || first?.chartConfig);
  const compareSkills = configuredSkills.length > 0 ? configuredSkills : examSkills;
  levels.forEach((lvl) => {
    const rows = [];
    const gaps = [];
    compareSkills.forEach(({ code }) => {
      const s1 = a[lvl][code];
      const s2 = b[lvl][code];
      const v1 = isValidSkillScore(s1);
      const v2 = isValidSkillScore(s2);
      if (v1 && v2) {
        const p1 = pct(Number(s1.correct), Number(s1.count));
        const p2 = pct(Number(s2.correct), Number(s2.count));
        rows.push({
          skillCode: code,
          baselineScorePercent: p1, baselineCorrectCount: Number(s1.correct), baselineTotalCount: Number(s1.count),
          currentScorePercent: p2, currentCorrectCount: Number(s2.correct), currentTotalCount: Number(s2.count),
          deltaPercent: p2 - p1,
        });
        c1 += Number(s1.correct); n1 += Number(s1.count); c2 += Number(s2.correct); n2 += Number(s2.count);
        const agg = skillAgg[code] || { c1: 0, n1: 0, c2: 0, n2: 0 };
        agg.c1 += Number(s1.correct); agg.n1 += Number(s1.count); agg.c2 += Number(s2.correct); agg.n2 += Number(s2.count);
        skillAgg[code] = agg;
      } else if (v1 || v2) {
        gaps.push({ skillCode: code, note: v1 ? 'Lần 2 chưa đánh giá' : 'Lần 1 chưa đánh giá' });
      }
    });
    perLevel[lvl] = { rows, gaps, series: [{ label: 'Lần 1', scores: a[lvl] }, { label: 'Lần 2', scores: b[lvl] }] };
  });
  const p1 = pct(c1, n1);
  const p2 = pct(c2, n2);
  const skills = Object.entries(skillAgg).map(([code, s]) => ({ skillCode: code, delta: pct(s.c2, s.n2) - pct(s.c1, s.n1) }));
  const improved = skills.filter((s) => s.delta > 0).sort((x, y) => y.delta - x.delta);
  const declined = skills.filter((s) => s.delta < 0).sort((x, y) => x.delta - y.delta);
  return {
    levels,
    perLevel,
    comparable: levels.length > 0 && n1 > 0 && n2 > 0,
    first: { correct: c1, count: n1, percent: p1 },
    second: { correct: c2, count: n2, percent: p2 },
    delta: p1 !== null && p2 !== null ? p2 - p1 : null,
    mostImproved: improved[0] || null,
    declined,
    unchanged: skills.filter((s) => s.delta === 0),
    onlyFirstLevels: Object.keys(a).filter((lvl) => !b[lvl]),
    onlySecondLevels: Object.keys(b).filter((lvl) => !a[lvl]),
  };
}

export function formatPct(value, intlTag) {
  const v = num(value);
  if (v === null) return '—';
  return `${(Math.round(v * 10) / 10).toLocaleString(intlTag, { maximumFractionDigits: 1 })}%`;
}

/** "14 phút 05 giây" style duration from seconds. */
export function formatDuration(seconds, trf) {
  const s = num(seconds);
  if (s === null || s <= 0) return '—';
  const m = Math.floor(s / 60);
  const r = Math.round(s % 60);
  if (m === 0) return trf('{0} giây', { 0: r });
  return r === 0 ? trf('{0} phút', { 0: m }) : trf('{0} phút {1} giây', { 0: m, 1: String(r).padStart(2, '0') });
}

/** "16:09 · 21/11/2026" in business time (24-hour clock). */
export function formatDateTime24(iso) {
  if (!iso) return '';
  const d = new Date(new Date(iso).getTime() + 7 * 3600 * 1000);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getUTCHours())}:${p(d.getUTCMinutes())} · ${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
}
