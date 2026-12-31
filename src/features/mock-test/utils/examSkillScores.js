export const jlptLevels = ['N5', 'N4', 'N3', 'N2', 'N1'];
const EXTRA_CERT_LEVEL_ORDER = ['10-KYU', '9-KYU', '8-KYU', '7-KYU', '6-KYU', '5-KYU', 'LV1-3', 'LV4-6', 'LV7-8', 'LV9-10'];

// Mandatory Comparison Color Convention:
// Series 0 (Before / Baseline) = Green (#16A34A)
// Series 1 (After / Compared)  = Sakura Pink (#E05A7A)
export const COMPARE_SERIES_COLORS = Object.freeze({
  before: '#16A34A',
  after: '#E05A7A',
});

// Single result with several JLPT levels: one clearly distinct colour per level series (radar, legend, level chips).
export const LEVEL_SERIES_COLORS = Object.freeze([COMPARE_SERIES_COLORS.after, '#3B82F6', '#F59E0B', '#8B5CF6']);

export function classifyCompareGroupKey(examKind) {
  const k = String(examKind || '').toLowerCase();
  if (k === 'placement') return 'PLACEMENT';
  if (k === 'practiceset' || k === 'mixedpractice') return 'PRACTICE';
  return 'MOCK';
}
export const examSkills = [
  { code: 'vocabulary', label: 'Từ vựng', aliases: /vocab|tu vung|語彙/ },
  { code: 'kanji', label: 'Kanji', aliases: /kanji|han tu|漢字/ },
  { code: 'grammar', label: 'Ngữ pháp', aliases: /grammar|ngu phap|文法/ },
  { code: 'reading', label: 'Đọc hiểu', aliases: /reading|\bdoc\b|読解/ },
  { code: 'listening', label: 'Nghe hiểu', aliases: /listening|\bnghe\b|聴解/ },
];

const NOT_ASSESSED_PRODUCTIVE_ALIASES = /speaking|writing|\bnoi\b|\bviet\b|会話|作文|表現/;

/**
 * Resolves the active chart skill list and minimum radar axis threshold from Backend `chartConfig`,
 * falling back cleanly to the default 5-skill catalog for legacy results and mock tests.
 */
export function resolveChartSkills(chartConfig = null, showMissingKanjiAsZero = false) {
  const configured = Array.isArray(chartConfig?.skills) ? chartConfig.skills : [];
  const minSkillsForRadar = Math.max(3, Number(chartConfig?.minSkillsForRadarChart) || 3);

  if (configured.length > 0) {
    const skills = [...configured]
      .sort((a, b) => (Number(a?.displayOrder) || 99) - (Number(b?.displayOrder) || 99))
      .map((item) => {
        const rawCode = String(item?.skillCode || '').trim().toLowerCase();
        const builtin = examSkills.find((s) => s.code === rawCode);
        return {
          code: rawCode,
          label: item?.label || builtin?.label || rawCode,
          showAsZeroWhenMissing: Boolean(item?.showAsZeroWhenMissing),
        };
      })
      .filter((item) => Boolean(item.code));

    if (skills.length > 0) {
      return { skills, minSkillsForRadar, fromConfig: true };
    }
  }

  return {
    skills: examSkills.map((skill) => ({
      code: skill.code,
      label: showMissingKanjiAsZero && skill.code === 'kanji' ? 'Kanji (Hán tự)' : skill.label,
      showAsZeroWhenMissing: Boolean(showMissingKanjiAsZero && skill.code === 'kanji'),
    })),
    minSkillsForRadar: 3,
    fromConfig: false,
  };
}

export function classifyExamSkill(rawName, extraSkills = null) {
  const name = String(rawName || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/g, 'd');
  if (!name) return null;

  if (Array.isArray(extraSkills) && extraSkills.length > 0) {
    const customMatch = extraSkills.find((skill) => {
      const code = String(skill?.code || skill?.skillCode || '').trim().toLowerCase();
      const label = String(skill?.label || '')
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .replace(/đ/g, 'd');
      return (code && name === code) || (label && name === label);
    });
    if (customMatch) return String(customMatch.code || customMatch.skillCode).trim().toLowerCase();
  }

  if (NOT_ASSESSED_PRODUCTIVE_ALIASES.test(name)) return null;
  const matches = examSkills.filter((skill) => skill.aliases.test(name));
  return matches.length === 1 ? matches[0].code : null;
}

export function isValidSkillScore(score) {
  return Boolean(
    score &&
      score.count != null &&
      score.correct != null &&
      BigInt(score.count) > 0n &&
      BigInt(score.correct) >= 0n &&
      BigInt(score.correct) <= BigInt(score.count) &&
      score.unevaluated !== true,
  );
}

function buildAssessmentMap(skillAssessments) {
  if (!Array.isArray(skillAssessments)) return null;
  const map = new Map();
  for (const item of skillAssessments) {
    const code = classifyExamSkill(item?.skillCode || item?.skill || item?.sectionTitle);
    if (code) map.set(code, item);
  }
  return map;
}

function hasValidAudioEvidence(section, code, assessmentMap) {
  if (code !== 'listening') return true;
  if (section?.hasAudioEvidence === false) return false;
  if (assessmentMap?.has('listening')) {
    const entry = assessmentMap.get('listening');
    if (entry?.hasData === false) return false;
  }
  return true;
}

export function extractUnevaluatedSkillNotes(sections = [], skillAssessments = null) {
  const notes = {};
  const assessmentMap = buildAssessmentMap(skillAssessments);

  for (const section of sections || []) {
    const code = classifyExamSkill(section?.languageSkillName?.trim())
      || classifyExamSkill(section?.sectionTitle || section?.sectionName);
    if (!code) continue;
    if (code === 'listening' && section?.hasAudioEvidence === false) {
      notes[code] = { reason: 'missing_audio' };
    }
  }

  if (assessmentMap) {
    for (const [code, item] of assessmentMap.entries()) {
      if (item?.hasData === false && !notes[code]) {
        notes[code] = { reason: code === 'listening' ? 'missing_audio' : 'not_tested' };
      }
    }
  }

  return notes;
}

export function summarizeSkills(sections = [], skillAssessments = null, chartConfig = null) {
  const scores = {};
  const extraSkills = Array.isArray(chartConfig?.skills) ? chartConfig.skills : null;
  const assessmentMap = buildAssessmentMap(skillAssessments);

  for (const section of sections || []) {
    const count = section.totalCount ?? section.totalQuestions;
    const correct = section.correctCount;
    if (!Number.isSafeInteger(count) || !Number.isSafeInteger(correct) || count <= 0 || correct < 0 || correct > count) {
      continue;
    }

    const code = classifyExamSkill(section.languageSkillCode?.trim(), extraSkills)
      || classifyExamSkill(section.languageSkillName?.trim(), extraSkills)
      || classifyExamSkill(section.sectionTitle || section.sectionName, extraSkills);
    if (!code) continue;
    if (!hasValidAudioEvidence(section, code, assessmentMap)) continue;

    scores[code] ??= { correct: 0n, count: 0n };
    scores[code].correct += BigInt(correct);
    scores[code].count += BigInt(count);
  }
  return scores;
}

export function splitPlacementScores(result) {
  const sections = result?.sections ?? [];
  const breakdowns = result?.levelBreakdowns ?? [];
  const byId = new Map(
    breakdowns
      .filter((item) => item.jlptLevelId > 0)
      .map((item) => [item.jlptLevelId, item.jlptLevelName]),
  );
  const sectionLevel = (section) => section.jlptLevelName || byId.get(section.jlptLevelId);
  const knownLevels = [
    ...new Set([
      ...breakdowns.map((item) => item.jlptLevelName),
      ...sections.map(sectionLevel),
      result?.screeningLevelName,
    ].filter(Boolean)),
  ];
  const singleLevel = knownLevels.length === 1 ? knownLevels[0] : undefined;
  const normalizedKnown = knownLevels.map((l) => String(l).trim());
  const nonJlptLevels = [
    ...EXTRA_CERT_LEVEL_ORDER.filter((code) => normalizedKnown.some((k) => k.toUpperCase() === code)),
    ...normalizedKnown.filter((k) => !jlptLevels.includes(k.toUpperCase()) && !EXTRA_CERT_LEVEL_ORDER.includes(k.toUpperCase())),
  ];
  const candidateLevels = [...jlptLevels, ...nonJlptLevels];
  return Object.fromEntries(
    candidateLevels
      .map((level) => [
        level,
        summarizeSkills(
          sections.filter((section) => String(sectionLevel(section) ?? singleLevel ?? '').trim().toUpperCase() === level.toUpperCase()),
          result?.skillAssessments ?? null,
          result?.chartConfig ?? null,
        ),
      ])
      .filter(([, scores]) => Object.keys(scores).length),
  );
}

export function getEvaluatedSkills(series = [], skills = examSkills) {
  return skills.filter((skill) => series.some((item) => isValidSkillScore(item?.scores?.[skill.code])));
}

export function getCommonEvaluatedSkills(series = [], skills = examSkills) {
  if (!Array.isArray(series) || series.length < 2) return [];
  return skills.filter((skill) => series.every((item) => isValidSkillScore(item?.scores?.[skill.code])));
}

export function skillPercentNumber(score) {
  if (!isValidSkillScore(score)) return null;
  return (Number(score.correct) * 100) / Number(score.count);
}

export function formatSkillPercentValue(score, maxFractionDigits = 1) {
  const pct = skillPercentNumber(score);
  if (pct == null || !Number.isFinite(pct)) return '—';
  const factor = 10 ** maxFractionDigits;
  const rounded = Math.round(pct * factor) / factor;
  const fixed = rounded.toFixed(maxFractionDigits).replace(/\.?0+$/, '');
  return fixed.replace('.', ',');
}

export function formatSkillPercent(score, maxFractionDigits = 1) {
  const formatted = formatSkillPercentValue(score, maxFractionDigits);
  return formatted === '—' ? '—' : `${formatted}%`;
}

export function formatSkillDiffNumber(diff, signed = true, maxFractionDigits = 1) {
  if (!diff || diff.count == null || BigInt(diff.count) <= 0n) return '—';
  const raw = (Number(diff.correct) * 100) / Number(diff.count);
  if (!Number.isFinite(raw)) return '—';
  const factor = 10 ** maxFractionDigits;
  const rounded = Math.round(raw * factor) / factor;
  if (Object.is(rounded, -0) || rounded === 0) return '0';
  const absText = Math.abs(rounded).toFixed(maxFractionDigits).replace(/\.?0+$/, '').replace('.', ',');
  return rounded < 0 ? `−${absText}` : signed ? `+${absText}` : absText;
}

/**
 * Adaptive chart selector driven strictly by real evaluated skill data:
 * - compare = true:
 *   - >= 3 common skills -> 'radar' (single Radar Chart Overlay, green vs Sakura)
 *   - 2 common skills    -> 'bars-2' (grouped horizontal bars, 2 skills)
 *   - 1 common skill     -> 'bars-1' (compact grouped horizontal bar, 1 skill)
 *   - 0 common skills    -> 'no-common' (explicit message, never fake 0% / fake polygon)
 * - compare = false:
 *   - >= 3 evaluated     -> 'radar'
 *   - 1–2 evaluated      -> 'bars-single'
 *   - 0 evaluated        -> 'empty'
 */
export function resolveComparisonChartMode(series = [], compare = false, skills = examSkills, minSkillsForRadar = 3) {
  const radarThreshold = Math.max(3, Number(minSkillsForRadar) || 3);
  if (compare) {
    const common = getCommonEvaluatedSkills(series, skills);
    if (common.length >= radarThreshold) return 'radar';
    if (common.length === 2) return 'bars-2';
    if (common.length >= 1) return 'bars-1';
    return 'no-common';
  }
  const evaluated = getEvaluatedSkills(series, skills);
  if (evaluated.length >= radarThreshold) return 'radar';
  if (evaluated.length > 0) return 'bars-single';
  return 'empty';
}

export function buildComparisonInsights({
  baselineAttempt,
  comparedAttempt,
  baseScores,
  compScores,
  compatibleScale = false,
  isSwappedOrder = false,
  tr = (s) => s,
  trf = (tpl, vars = {}) => tpl.replace(/\{(\d+)\}/g, (_, k) => String(vars[k] ?? '')),
}) {
  if (!baseScores || !compScores) return [];

  const common = getCommonEvaluatedSkills([{ scores: baseScores }, { scores: compScores }]);
  const missingSkills = examSkills
    .filter((sk) => {
      const aOk = isValidSkillScore(baseScores[sk.code]);
      const bOk = isValidSkillScore(compScores[sk.code]);
      return (aOk && !bOk) || (!aOk && bOk);
    })
    .map((sk) => tr(sk.label));

  if (common.length === 0) {
    return [
      {
        tone: 'warning',
        kind: 'no-common',
        text: tr('Hai lượt làm bài không có kỹ năng chung để đối chiếu. Hãy chọn hai lượt có cùng nhóm kỹ năng.'),
      },
    ];
  }

  const sameExam = Boolean(
    baselineAttempt?.mockTestId
      && comparedAttempt?.mockTestId
      && baselineAttempt.mockTestId === comparedAttempt.mockTestId,
  );
  const items = common.map((sk) => {
    const before = baseScores[sk.code];
    const after = compScores[sk.code];
    const diff = scoreDifference(before, after);
    const beforePct = skillPercentNumber(before) ?? 0;
    const afterPct = skillPercentNumber(after) ?? 0;
    const delta = Math.round((afterPct - beforePct) * 10) / 10;
    return {
      code: sk.code,
      label: tr(sk.label),
      beforePct,
      afterPct,
      delta,
      diffText: formatSkillDiffNumber(diff, false, 1),
      signedDiffText: formatSkillDiffNumber(diff, true, 1),
    };
  });

  const higher = items.filter((i) => i.delta > 0);
  const lower = items.filter((i) => i.delta < 0);
  const equal = items.filter((i) => i.delta === 0);
  const subjectLabel = isSwappedOrder ? tr('Lượt so sánh') : tr('Lượt sau');
  const refLabel = isSwappedOrder ? tr('mốc đối chiếu') : tr('lượt trước');
  const insights = [];

  if (items.length === 1) {
    const only = items[0];
    if (only.delta > 0) {
      insights.push({
        tone: 'success',
        kind: 'up',
        text: trf('Tỷ lệ trả lời đúng {0} tăng {1} điểm phần trăm so với {2}.', {
          0: only.label,
          1: only.diffText,
          2: refLabel,
        }),
      });
    } else if (only.delta < 0) {
      insights.push({
        tone: 'warning',
        kind: 'down',
        text: trf('Tỷ lệ trả lời đúng {0} giảm {1} điểm phần trăm so với {2}. Bạn có thể ôn lại các câu chưa đúng ở phần này.', {
          0: only.label,
          1: only.diffText.replace(/^−/, ''),
          2: refLabel,
        }),
      });
    } else {
      insights.push({
        tone: 'neutral',
        kind: 'equal',
        text: trf('Tỷ lệ trả lời đúng {0} giữ nguyên ở mức {1}% giữa hai lượt làm.', {
          0: only.label,
          1: formatSkillPercentValue(compScores[only.code], 1),
        }),
      });
    }
  } else {
    if (higher.length > 0 && lower.length > 0) {
      insights.push({
        tone: 'success',
        kind: 'mixed',
        text: trf('Kết quả {0} cao hơn ở {1}. Bạn có thể dành thêm thời gian ôn {2}.', {
          0: subjectLabel.toLowerCase(),
          1: higher.map((i) => i.label).join(', '),
          2: lower.map((i) => i.label).join(', '),
        }),
      });
    } else if (higher.length > 0) {
      insights.push({
        tone: 'success',
        kind: 'up',
        text: trf('Kết quả {0} cao hơn ở {1} so với {2}.', {
          0: subjectLabel.toLowerCase(),
          1: higher.map((i) => i.label).join(', '),
          2: refLabel,
        }),
      });
    } else if (lower.length > 0) {
      insights.push({
        tone: 'warning',
        kind: 'down',
        text: trf('Tỷ lệ trả lời đúng ở {0} thấp hơn so với {1}. Bạn có thể tập trung rà soát lại phần này.', {
          0: lower.map((i) => i.label).join(', '),
          1: refLabel,
        }),
      });
    } else if (equal.length > 0) {
      insights.push({
        tone: 'neutral',
        kind: 'equal',
        text: trf('Tỷ lệ trả lời đúng giữ nguyên ở cả {0} kỹ năng chung.', { 0: equal.length }),
      });
    }
  }

  if (!sameExam || !compatibleScale) {
    insights.push({
      tone: 'neutral',
      kind: 'context',
      text: tr('Do hai bài khác bộ đề hoặc cấu trúc đánh giá, chênh lệch chỉ mang tính tham khảo và không phản ánh trực tiếp sự thay đổi năng lực tổng thể.'),
    });
  }

  if (missingSkills.length > 0) {
    insights.push({
      tone: 'neutral',
      kind: 'missing',
      text: trf('Chưa đủ dữ liệu ở cả hai lượt cho kỹ năng: {0}.', { 0: missingSkills.join(', ') }),
    });
  }

  return insights;
}

export function computeSkillInsights(result) {
  const assessments = Array.isArray(result?.skillAssessments) ? result.skillAssessments : [];
  if (assessments.length > 0) {
    const evaluated = assessments.filter((item) => item?.hasData === true && Number.isFinite(Number(item?.scorePercent)));
    const strengths = evaluated.filter((item) => Number(item.scorePercent) >= 80 || item.priority === 'maintenance');
    const improvements = evaluated.filter((item) => Number(item.scorePercent) < 80 || item.priority === 'high');
    const unevaluated = assessments.filter((item) => item?.hasData === false || item?.priority === 'needs_assessment');
    return { evaluated, strengths, improvements, unevaluated };
  }

  const summary = summarizeSkills(result?.sections ?? []);
  const evaluated = examSkills
    .filter((skill) => isValidSkillScore(summary[skill.code]))
    .map((skill) => {
      const score = summary[skill.code];
      const pct = Math.round((Number(score.correct) * 100) / Number(score.count));
      return {
        skillCode: skill.code,
        skill: skill.label,
        scorePercent: pct,
        correctCount: Number(score.correct),
        totalCount: Number(score.count),
        hasData: true,
        priority: pct >= 80 ? 'maintenance' : 'high',
      };
    });
  return {
    evaluated,
    strengths: evaluated.filter((item) => item.scorePercent >= 80),
    improvements: evaluated.filter((item) => item.scorePercent < 80),
    unevaluated: [],
  };
}

export function scoreDifference(before, after) {
  if (!isValidSkillScore(before) || !isValidSkillScore(after)) return null;
  return {
    correct: BigInt(after.correct) * BigInt(before.count) - BigInt(before.correct) * BigInt(after.count),
    count: BigInt(after.count) * BigInt(before.count),
  };
}

export function formatScore({ correct, count }, signed = false) {
  if (correct === 0n) return '0';
  const absolutePercent = (correct < 0n ? -correct : correct) * 100n;
  let scale = 10n ** 12n;
  // Extend the decimal scale if a real difference would disappear at twelve places.
  while (absolutePercent * scale < count) scale *= 10n;
  const rounded = (absolutePercent * scale + count / 2n) / count;
  const fraction = (rounded % scale).toString().padStart(scale.toString().length - 1, '0').replace(/0+$/, '');
  const sign = correct < 0n ? '−' : signed ? '+' : '';
  return sign + (rounded / scale).toString() + (fraction ? ',' + fraction : '');
}

/**
 * Normalizes backend placement/exam sections into balanced cards for the compact 4-col result grid.
 * Preserves level labels (N5/N4/...) and marks missing-audio Listening cleanly as unevaluated.
 */
export function buildCompactSkillCards(result) {
  const sections = Array.isArray(result?.sections) ? result.sections : [];
  if (sections.length > 0) {
    return sections.map((section, index) => {
      const rawTitle = section.languageSkillName?.trim() || section.sectionTitle || section.sectionName || '';
      const skillCode = classifyExamSkill(rawTitle);
      const skillMeta = examSkills.find((s) => s.code === skillCode);
      const totalCount = Number(section.totalQuestions ?? section.totalCount) || 0;
      const correctCount = Number(section.correctCount) || 0;
      const unverifiedAudio = skillCode === 'listening' && section.hasAudioEvidence === false;
      const hasData = !unverifiedAudio && totalCount > 0;
      const scorePercent = hasData ? Math.round((correctCount / totalCount) * 100) : null;

      return {
        id: section.mockTestSectionId ?? `${section.jlptLevelName || 'lvl'}-${skillCode || rawTitle}-${index}`,
        levelName: section.jlptLevelName || null,
        skillCode,
        title: skillMeta?.label || section.sectionTitle || section.sectionName || rawTitle,
        correctCount,
        totalCount,
        scorePercent,
        hasData,
        unverifiedAudio,
      };
    });
  }

  const assessments = Array.isArray(result?.skillAssessments) ? result.skillAssessments : [];
  return assessments.map((item, index) => ({
    id: item.skillCode || `${item.skill}-${index}`,
    levelName: item.jlptLevelName || null,
    skillCode: classifyExamSkill(item.skillCode || item.skill),
    title: item.skill || item.sectionTitle || item.skillCode || '',
    correctCount: Number(item.correctCount) || 0,
    totalCount: Number(item.totalCount) || 0,
    scorePercent: item.hasData && Number.isFinite(Number(item.scorePercent)) ? Math.round(Number(item.scorePercent)) : null,
    hasData: Boolean(item.hasData),
    unverifiedAudio: item.skillCode === 'listening' && !item.hasData,
  }));
}

const SKILL_ORDER = new Map(examSkills.map((skill, index) => [skill.code, index]));

function normalizeSkillName(rawName) {
  return String(rawName || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/g, 'd');
}

function isProductiveSkillLabel(rawName) {
  return NOT_ASSESSED_PRODUCTIVE_ALIASES.test(normalizeSkillName(rawName));
}

function resolveSkillLabel(item) {
  const code = classifyExamSkill(item?.skillCode || item?.skill || item?.title || item?.sectionTitle);
  const meta = examSkills.find((s) => s.code === code);
  return meta?.label || item?.skill || item?.title || item?.skillCode || '';
}

function compareSkillItemsDesc(a, b) {
  const pctDiff = Number(b.scorePercent) - Number(a.scorePercent);
  if (pctDiff !== 0) return pctDiff;
  const totalA = Number(a.totalCount) || 0;
  const totalB = Number(b.totalCount) || 0;
  if (totalA > 0 && totalB > 0) {
    const ratioDiff = Number(b.correctCount) / totalB - Number(a.correctCount) / totalA;
    if (ratioDiff !== 0) return ratioDiff > 0 ? 1 : -1;
  }
  return (SKILL_ORDER.get(classifyExamSkill(a.skillCode || a.skill)) ?? 99) -
    (SKILL_ORDER.get(classifyExamSkill(b.skillCode || b.skill)) ?? 99);
}

/**
 * Groups assessed skills by JLPT level (N5 -> N1) for the unified two-column breakdown panel.
 * Ignores Speaking/Writing MCQ entries and keeps Listening without audio explicitly marked unevaluated.
 */
export function groupSkillCardsByLevel(result) {
  if (!result) return [];
  const rawSections = Array.isArray(result.sections) ? result.sections : [];
  const breakdowns = Array.isArray(result.levelBreakdowns) ? result.levelBreakdowns : [];
  const levelById = new Map(
    breakdowns.filter((b) => b?.jlptLevelId > 0 && b?.jlptLevelName).map((b) => [b.jlptLevelId, b.jlptLevelName]),
  );
  const knownLevels = [
    ...new Set([
      ...breakdowns.map((b) => b?.jlptLevelName),
      ...rawSections.map((s) => s?.jlptLevelName || levelById.get(s?.jlptLevelId)),
      result.screeningLevelName,
    ].filter(Boolean)),
  ];
  const fallbackLevel = knownLevels.length === 1 ? knownLevels[0] : null;
  const notes = extractUnevaluatedSkillNotes(rawSections, result.skillAssessments);

  const cards = buildCompactSkillCards(result)
    .map((card, index) => {
      const source = rawSections[index];
      const rawName = source?.languageSkillName || source?.sectionTitle || source?.sectionName || card.title;
      if (card.skillCode == null && isProductiveSkillLabel(rawName)) {
        return null;
      }
      if (card.totalCount <= 0 && card.skillCode !== 'listening') {
        return null;
      }
      const levelName =
        card.levelName ||
        (source?.jlptLevelId ? levelById.get(source.jlptLevelId) : null) ||
        fallbackLevel ||
        'ALL';
      const unverifiedAudio =
        card.skillCode === 'listening' &&
        (card.unverifiedAudio || !card.hasData || notes.listening?.reason === 'missing_audio');
      const hasData = !unverifiedAudio && card.hasData && card.totalCount > 0 && Number.isFinite(card.scorePercent);
      return {
        ...card,
        title: resolveSkillLabel({ skillCode: card.skillCode, title: card.title }),
        levelName,
        unverifiedAudio,
        hasData,
        scorePercent: hasData ? card.scorePercent : null,
      };
    })
    .filter(Boolean);

  const groups = new Map();
  for (const card of cards) {
    if (!groups.has(card.levelName)) groups.set(card.levelName, []);
    groups.get(card.levelName).push(card);
  }

  const orderedLevels = [...jlptLevels.filter((lvl) => groups.has(lvl)), ...[...groups.keys()].filter((k) => !jlptLevels.includes(k))];
  return orderedLevels.map((levelKey) => {
    const items = [...groups.get(levelKey)].sort(
      (a, b) => (SKILL_ORDER.get(a.skillCode) ?? 99) - (SKILL_ORDER.get(b.skillCode) ?? 99),
    );
    const evaluatedItems = items.filter((item) => item.hasData);
    const evaluatedCorrect = evaluatedItems.reduce((sum, item) => sum + item.correctCount, 0);
    const evaluatedTotal = evaluatedItems.reduce((sum, item) => sum + item.totalCount, 0);
    const scorePercent = evaluatedTotal > 0 ? Math.round((evaluatedCorrect / evaluatedTotal) * 100) : null;
    return {
      key: levelKey,
      levelName: levelKey === 'ALL' ? null : levelKey,
      items,
      evaluatedCorrect,
      evaluatedTotal,
      scorePercent,
      hasData: evaluatedTotal > 0,
    };
  });
}

/**
 * Derives paired real-data strength and improvement summaries for Hàng 3 without fabricating fake strengths.
 */
export function resolveSkillFeedbackSummary(result) {
  const insights = computeSkillInsights(result || {});
  const notes = extractUnevaluatedSkillNotes(result?.sections ?? [], result?.skillAssessments ?? null);
  const evaluated = (insights.evaluated ?? []).map((item) => ({
    ...item,
    skillCode: classifyExamSkill(item.skillCode || item.skill),
    skill: resolveSkillLabel(item),
    scorePercent: Math.round(Number(item.scorePercent) || 0),
    correctCount: Number(item.correctCount) || 0,
    totalCount: Number(item.totalCount) || 0,
  }));

  const unevaluatedMap = new Map();
  for (const item of insights.unevaluated ?? []) {
    const code = classifyExamSkill(item?.skillCode || item?.skill);
    if (code) {
      unevaluatedMap.set(code, {
        skillCode: code,
        skill: resolveSkillLabel(item),
        reason: item?.reason || notes?.[code]?.reason || (code === 'listening' ? 'missing_audio' : 'not_tested'),
      });
    }
  }
  for (const [code, note] of Object.entries(notes)) {
    if (!unevaluatedMap.has(code)) {
      unevaluatedMap.set(code, {
        skillCode: code,
        skill: resolveSkillLabel({ skillCode: code }),
        reason: note.reason || 'missing_audio',
      });
    }
  }
  const unevaluated = [...unevaluatedMap.values()];

  if (evaluated.length === 0) {
    return {
      hasEvaluated: false,
      strengthMode: 'empty',
      focusMode: 'empty',
      topSkills: [],
      focusSkills: [],
      unevaluated,
    };
  }

  const rankedDesc = [...evaluated].sort(compareSkillItemsDesc);
  const rankedAsc = [...rankedDesc].reverse();
  const topScore = rankedDesc[0].scorePercent;

  if (topScore === 0) {
    return {
      hasEvaluated: true,
      strengthMode: 'zero',
      focusMode: 'needs_work',
      topSkills: rankedDesc,
      focusSkills: rankedAsc.slice(0, 2),
      unevaluated,
    };
  }

  const topSkills = rankedDesc.filter((item) => item.scorePercent === topScore).slice(0, 2);
  const strengthMode = topScore >= 80 ? 'strong' : 'relative';

  const topCodes = new Set(topSkills.map((item) => item.skillCode));
  const weakCandidates = rankedAsc.filter((item) => item.scorePercent < 80 && !topCodes.has(item.skillCode));
  const fallbackWeakCandidates = rankedAsc.filter((item) => item.scorePercent < 80);

  let focusSkills;
  let focusMode;
  if (weakCandidates.length > 0) {
    focusSkills = weakCandidates.slice(0, 2);
    focusMode = 'needs_work';
  } else if (fallbackWeakCandidates.length > 0) {
    focusSkills = fallbackWeakCandidates.slice(0, 2);
    focusMode = 'needs_work';
  } else {
    focusSkills = rankedAsc.slice(0, 1);
    focusMode = 'maintain';
  }

  return {
    hasEvaluated: true,
    strengthMode,
    focusMode,
    topSkills,
    focusSkills,
    unevaluated,
  };
}

/**
 * Maps known backend Vietnamese assessment summary templates through `tr`/`trf` so JA/VI switch cleanly.
 */
export function translateBackendAssessmentMessage(message, tr, trf) {
  if (!message) return '';
  const raw = String(message).trim();
  if (raw === 'Bạn có thể bắt đầu lộ trình N5 từ nền tảng, ưu tiên các kỹ năng còn yếu.') {
    return tr('Bạn có thể bắt đầu lộ trình N5 từ nền tảng, ưu tiên các kỹ năng còn yếu.');
  }
  const weakMatch = raw.match(/^Lộ trình ôn (N[1-5]) sẽ ưu tiên củng cố những kỹ năng còn yếu trước khi luyện đề\.$/);
  if (weakMatch) {
    return trf('Lộ trình ôn {0} sẽ ưu tiên củng cố những kỹ năng còn yếu trước khi luyện đề.', { 0: weakMatch[1] });
  }
  const regularMatch = raw.match(/^Bạn có thể lập lộ trình ôn (N[1-5]) theo kết quả từng kỹ năng\.$/);
  if (regularMatch) {
    return trf('Bạn có thể lập lộ trình ôn {0} theo kết quả từng kỹ năng.', { 0: regularMatch[1] });
  }
  return tr(raw);
}

/**
 * Maps known backend Vietnamese skill comment templates through `tr`/`trf` for PlacementGuidance.
 */
export function translateBackendSkillComment(comment, tr, trf) {
  if (!comment) return '';
  const raw = String(comment).trim();
  const inconsistent = raw.match(/^(.+?): kết quả ở (N[1-5]) và (N[1-5]) chưa nhất quán\. Cần thêm dữ liệu để xác nhận cấp độ\.$/);
  if (inconsistent) {
    return trf('{0}: kết quả ở {1} và {2} chưa nhất quán. Cần thêm dữ liệu để xác nhận cấp độ.', {
      0: tr(inconsistent[1]),
      1: inconsistent[2],
      2: inconsistent[3],
    });
  }
  const insufficient = raw.match(/^(.+?): chưa đủ câu hỏi hợp lệ để ước lượng cấp độ\.$/);
  if (insufficient) {
    return trf('{0}: chưa đủ câu hỏi hợp lệ để ước lượng cấp độ.', { 0: tr(insufficient[1]) });
  }
  const bandMatch = raw.match(/^(.+?): đạt ngưỡng ở (N[1-5]) và đang tiến gần (N[1-5])\.$/);
  if (bandMatch) {
    return trf('{0}: đạt ngưỡng ở {1} và đang tiến gần {2}.', {
      0: tr(bandMatch[1]),
      1: bandMatch[2],
      2: bandMatch[3],
    });
  }
  const foundational = raw.match(/^(.+?): chưa đạt ngưỡng ở các cấp đã kiểm tra\. Nên ôn lại kiến thức nền của kỹ năng này\.$/);
  if (foundational) {
    return trf('{0}: chưa đạt ngưỡng ở các cấp đã kiểm tra. Nên ôn lại kiến thức nền của kỹ năng này.', {
      0: tr(foundational[1]),
    });
  }
  const aligned = raw.match(/^(.+?): kết quả phù hợp khoảng (N[1-5]), với mục tiêu ôn (N[1-5])\.$/);
  if (aligned) {
    return trf('{0}: kết quả phù hợp khoảng {1}, với mục tiêu ôn {2}.', {
      0: tr(aligned[1]),
      1: aligned[2],
      2: aligned[3],
    });
  }
  return tr(raw);
}
