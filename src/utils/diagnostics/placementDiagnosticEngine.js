// Pure multi-dimensional diagnostic engine for JLPT Placement Test results & comparisons.
// Zero React/JSX/@ alias imports so Node (`node --test`) can execute directly.

export const JLPT_LEVEL_ORDER = Object.freeze(['N5', 'N4', 'N3', 'N2', 'N1']);
export const CORE_SKILL_ORDER = Object.freeze(['vocabulary', 'grammar', 'reading', 'listening']);

const SKILL_CATEGORIES = Object.freeze({
  vocabulary: 'vocabulary',
  grammar: 'grammar',
  reading: 'reading',
  listening: 'listening',
});

const NEXT_LEVEL_MAP = Object.freeze({
  N5: 'N4',
  N4: 'N3',
  N3: 'N2',
  N2: 'N1',
});

const defaultTr = (s) => s;
const defaultTrf = (tpl, vars = {}) => String(tpl ?? '').replace(/\{(\d+)\}/g, (_, k) => String(vars[k] ?? ''));

function round1(num) {
  return Math.round(num * 10) / 10;
}

function roundInt(num) {
  return Math.round(num);
}

function formatPctNumber(value) {
  if (value == null || !Number.isFinite(Number(value))) return '0%';
  const n = Math.round(Number(value) * 10) / 10;
  return `${Number.isInteger(n) ? n : n.toFixed(1)}%`;
}

function normalizeLevelCode(rawLevel) {
  const match = String(rawLevel ?? '').trim().toUpperCase().match(/^N[1-5]$/);
  return match ? match[0] : null;
}

function sortJlptLevels(levels) {
  return [...levels].sort((a, b) => JLPT_LEVEL_ORDER.indexOf(a) - JLPT_LEVEL_ORDER.indexOf(b));
}

function skillCodeFromName(rawName) {
  const s = String(rawName ?? '').trim().toLowerCase();
  if (!s) return null;
  if (/nghe|listening/.test(s)) return 'listening';
  if (/đọc|reading/.test(s)) return 'reading';
  if (/ngữ\s*pháp|grammar/.test(s)) return 'grammar';
  if (/từ\s*vựng|vocab|kanji|hán\s*tự/.test(s)) return 'vocabulary';
  return null;
}

function getSkillLabel(code, tr = defaultTr) {
  if (code === 'vocabulary') return tr('Từ vựng');
  if (code === 'grammar') return tr('Ngữ pháp');
  if (code === 'reading') return tr('Đọc hiểu');
  if (code === 'listening') return tr('Nghe hiểu');
  return tr('Kỹ năng');
}

function pickNumber(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * 6-tier diagnostic status mapping for a single skill across (basePct, targetPct).
 * Tier 0: Chưa kiểm tra (neutral)
 * Tier 1: Cần xây lại gốc (danger)
 * Tier 2: Cần củng cố nền (orange)
 * Tier 3: Đang chuyển cấp (warning)
 * Tier 4: Khá ổn định (info)
 * Tier 5: Vững vàng (success)
 */
export function resolveSkillDiagnosticTier(
  { basePct = null, targetPct = null, evaluated = true } = {},
  i18n = {},
) {
  const tr = i18n?.tr || defaultTr;
  const base = pickNumber(basePct);
  const target = pickNumber(targetPct);

  if (!evaluated || (base == null && target == null)) {
    return { tier: 0, key: 'untested', tone: 'neutral', label: tr('Chưa kiểm tra') };
  }

  // Single-level assessment fallback
  if (base == null && target != null) {
    if (target >= 75) return { tier: 5, key: 'mastered', tone: 'success', label: tr('Vững vàng') };
    if (target >= 50) return { tier: 4, key: 'steady', tone: 'info', label: tr('Khá ổn định') };
    if (target >= 40) return { tier: 2, key: 'strengthen_base', tone: 'orange', label: tr('Cần củng cố nền') };
    return { tier: 1, key: 'rebuild_root', tone: 'danger', label: tr('Cần xây lại gốc') };
  }

  // Dual-level matrix
  if (target != null && target >= 75 && base >= 50) {
    return { tier: 5, key: 'mastered', tone: 'success', label: tr('Vững vàng') };
  }
  if (base < 40) {
    return { tier: 1, key: 'rebuild_root', tone: 'danger', label: tr('Cần xây lại gốc') };
  }
  if (base >= 40 && base < 70 && (target == null || target < 50)) {
    return { tier: 2, key: 'strengthen_base', tone: 'orange', label: tr('Cần củng cố nền') };
  }
  if (base >= 70 && (target == null || target < 50)) {
    return { tier: 3, key: 'transitioning', tone: 'warning', label: tr('Đang chuyển cấp') };
  }
  return { tier: 4, key: 'steady', tone: 'info', label: tr('Khá ổn định') };
}

function collectLevels(raw, options) {
  const set = new Set();
  const add = (lvl) => {
    const c = normalizeLevelCode(lvl);
    if (c) set.add(c);
  };
  add(raw?.baseLevel);
  add(raw?.targetLevel);
  if (Array.isArray(raw?.sections)) {
    raw.sections.forEach((s) => add(s?.jlptLevelName));
  }
  if (Array.isArray(raw?.levelBreakdowns)) {
    raw.levelBreakdowns.forEach((l) => add(l?.jlptLevelName));
  }
  if (Array.isArray(raw?.skillAssessments)) {
    raw.skillAssessments.forEach((sa) => {
      if (Array.isArray(sa?.levelBreakdowns)) {
        sa.levelBreakdowns.forEach((lb) => add(lb?.levelCode));
      }
    });
  }
  if (set.size === 0) {
    add(options?.targetLevel || raw?.recommendedTargetJlptLevelName || raw?.screeningLevelName);
  }
  return sortJlptLevels(set);
}

function emptySkillRecord(code, tr = defaultTr) {
  return {
    skillKey: code,
    skillLabel: getSkillLabel(code, tr),
    evaluated: false,
    basePct: null,
    targetPct: null,
    overallPct: null,
    correctCount: 0,
    totalCount: 0,
    byLevel: {},
    tierInfo: resolveSkillDiagnosticTier({ evaluated: false }, { tr }),
  };
}

function buildSkillsFromCleanInput(rawSkills, baseLevel, targetLevel, unevaluatedCount, tr) {
  const skills = {};
  for (const code of CORE_SKILL_ORDER) {
    const src = rawSkills?.[code];
    if (!src) {
      skills[code] = emptySkillRecord(code, tr);
      continue;
    }
    const basePct = pickNumber(src.basePct);
    const targetPct = pickNumber(src.targetPct);
    const rawOverall = pickNumber(src.overallPct);
    const correctCount = pickNumber(src.correctCount) ?? 0;
    const totalCount = pickNumber(src.totalCount) ?? 0;
    const explicitEvaluated = src.evaluated;
    const isEvaluated =
      explicitEvaluated === false
        ? false
        : basePct != null || targetPct != null || rawOverall != null || totalCount > 0;

    if (!isEvaluated) {
      skills[code] = emptySkillRecord(code, tr);
      continue;
    }

    let overallPct = rawOverall;
    if (overallPct == null) {
      if (totalCount > 0) {
        overallPct = round1((correctCount * 100) / totalCount);
      } else if (basePct != null && targetPct != null) {
        overallPct = round1((basePct + targetPct) / 2);
      } else {
        overallPct = targetPct ?? basePct ?? 0;
      }
    }

    const byLevel = {};
    if (baseLevel && basePct != null) byLevel[baseLevel] = basePct;
    if (targetLevel && targetPct != null) byLevel[targetLevel] = targetPct;

    const effectiveBasePct = baseLevel ? basePct : null;
    const effectiveTargetPct = baseLevel ? targetPct : targetPct ?? overallPct;

    skills[code] = {
      skillKey: code,
      skillLabel: getSkillLabel(code, tr),
      evaluated: true,
      basePct: effectiveBasePct,
      targetPct: effectiveTargetPct,
      overallPct,
      correctCount,
      totalCount,
      byLevel,
      tierInfo: resolveSkillDiagnosticTier(
        { basePct: effectiveBasePct, targetPct: effectiveTargetPct, evaluated: true },
        { tr },
      ),
    };
  }

  // If unit test omitted listening while signaling unevaluated questions, ensure listening is tracked
  if (unevaluatedCount > 0 && !rawSkills?.listening) {
    skills.listening = emptySkillRecord('listening', tr);
  }
  return skills;
}

function buildSkillsFromBackendDto(raw, baseLevel, targetLevel, tr) {
  const skills = {};
  const sections = Array.isArray(raw?.sections) ? raw.sections : [];
  const assessments = Array.isArray(raw?.skillAssessments) ? raw.skillAssessments : [];

  for (const code of CORE_SKILL_ORDER) {
    const matchedSections = sections.filter(
      (s) => skillCodeFromName(s?.languageSkillName || s?.sectionTitle) === code,
    );
    const matchedAssessment = assessments.find((sa) => skillCodeFromName(sa?.skillCode) === code);

    // Filter to actually evaluated sections (Listening without audio evidence or hasData=false is unevaluated!)
    const validSections = matchedSections.filter((s) => {
      const total = Number(s?.totalCount ?? 0);
      if (total <= 0) return false;
      if (code === 'listening' && (s?.hasAudioEvidence === false || matchedAssessment?.hasData === false)) return false;
      return true;
    });

    if (validSections.length === 0) {
      if (matchedSections.length > 0 || matchedAssessment) {
        skills[code] = emptySkillRecord(code, tr);
      } else {
        skills[code] = emptySkillRecord(code, tr);
      }
      continue;
    }

    const levelBuckets = {};
    let totalCorrect = 0;
    let totalCount = 0;

    for (const sec of validSections) {
      const lvl = normalizeLevelCode(sec?.jlptLevelName) || targetLevel || baseLevel;
      const c = Number(sec?.correctCount ?? 0);
      const t = Number(sec?.totalCount ?? 0);
      totalCorrect += c;
      totalCount += t;
      if (lvl) {
        if (!levelBuckets[lvl]) levelBuckets[lvl] = { correct: 0, total: 0, fallbackPct: null };
        levelBuckets[lvl].correct += c;
        levelBuckets[lvl].total += t;
        const pctField = pickNumber(sec?.scorePercent ?? sec?.score);
        if (pctField != null) levelBuckets[lvl].fallbackPct = pctField;
      }
    }

    const byLevel = {};
    for (const [lvl, b] of Object.entries(levelBuckets)) {
      byLevel[lvl] = b.total > 0 ? round1((b.correct * 100) / b.total) : b.fallbackPct ?? 0;
    }

    const basePct = baseLevel && byLevel[baseLevel] != null ? byLevel[baseLevel] : null;
    const targetPct = targetLevel && byLevel[targetLevel] != null ? byLevel[targetLevel] : null;
    const overallPct =
      totalCount > 0
        ? round1((totalCorrect * 100) / totalCount)
        : matchedAssessment?.scorePercent ?? targetPct ?? basePct ?? 0;

    skills[code] = {
      skillKey: code,
      skillLabel: getSkillLabel(code, tr),
      evaluated: true,
      basePct,
      targetPct: baseLevel ? targetPct : targetPct ?? overallPct,
      overallPct,
      correctCount: totalCorrect,
      totalCount,
      byLevel,
      tierInfo: resolveSkillDiagnosticTier(
        {
          basePct,
          targetPct: baseLevel ? targetPct : targetPct ?? overallPct,
          evaluated: true,
        },
        { tr },
      ),
    };
  }

  return skills;
}

/**
 * Normalize either clean unit-test inputs OR real Backend PlacementAttemptResultResponse DTOs.
 */
export function normalizePlacementInput(raw = {}, options = {}) {
  const tr = options?.tr || defaultTr;
  const src = raw || {};
  const levels = collectLevels(src, options);

  let baseLevel = normalizeLevelCode(src.baseLevel);
  let targetLevel = normalizeLevelCode(src.targetLevel) || normalizeLevelCode(options?.targetLevel);

  if (!targetLevel) {
    targetLevel = levels.length > 0 ? levels[levels.length - 1] : 'N4';
  }
  if (!baseLevel && levels.length >= 2) {
    baseLevel = levels[0] !== targetLevel ? levels[0] : null;
  }

  const effectiveLevels = sortJlptLevels(new Set([baseLevel, targetLevel, ...levels].filter(Boolean)));

  const rawUneval = pickNumber(src.unevaluatedCount ?? src.unevaluatedQuestionCount);
  const rawEval = pickNumber(src.evaluatedCount ?? src.evaluatedQuestionCount);
  const rawTotal = pickNumber(src.totalCount ?? src.totalQuestions);

  let unevaluatedCount = rawUneval ?? 0;
  if (rawUneval == null && rawTotal != null && rawEval != null) {
    unevaluatedCount = Math.max(0, rawTotal - rawEval);
  }

  let skills;
  if (src.skills && typeof src.skills === 'object') {
    skills = buildSkillsFromCleanInput(src.skills, baseLevel, targetLevel, unevaluatedCount, tr);
  } else {
    skills = buildSkillsFromBackendDto(src, baseLevel, targetLevel, tr);
  }

  // Respect explicit missingSkills override when supplied
  if (Array.isArray(src.missingSkills)) {
    for (const missingName of src.missingSkills) {
      const code = skillCodeFromName(missingName) || missingName;
      if (skills[code]) {
        skills[code] = emptySkillRecord(code, tr);
      }
    }
  }

  const evaluatedSkills = CORE_SKILL_ORDER.map((k) => skills[k]).filter((s) => s.evaluated);
  const missingSkills = CORE_SKILL_ORDER.map((k) => skills[k]).filter((s) => !s.evaluated);

  const skillTotalSum = evaluatedSkills.reduce((sum, s) => sum + (s.totalCount || 0), 0);
  const skillCorrectSum = evaluatedSkills.reduce((sum, s) => sum + (s.correctCount || 0), 0);

  let evaluatedCount =
    rawEval ??
    (rawTotal != null ? Math.max(0, rawTotal - unevaluatedCount) : skillTotalSum);
  if (rawTotal != null && unevaluatedCount > 0 && evaluatedCount >= rawTotal && skillTotalSum > 0 && skillTotalSum < rawTotal) {
    evaluatedCount = skillTotalSum;
  }
  if (evaluatedCount === 0 && skillTotalSum > 0) {
    evaluatedCount = skillTotalSum;
  }

  const totalCount = rawTotal ?? (evaluatedCount + unevaluatedCount);
  const correctCount =
    pickNumber(src.correctCount ?? src.evaluatedCorrectCount) ?? skillCorrectSum;

  const evaluatedAccuracy =
    evaluatedCount > 0 ? round1((correctCount * 100) / evaluatedCount) : null;
  const overallAccuracy =
    totalCount > 0 ? round1((correctCount * 100) / totalCount) : evaluatedAccuracy;

  const durationSeconds = pickNumber(src.durationSeconds);
  const timeSpentMinutes =
    pickNumber(src.timeSpentMinutes) ??
    (durationSeconds != null && durationSeconds > 0 ? round1(durationSeconds / 60) : null);

  const rawTimeLimit = pickNumber(src.timeLimitMinutes);
  const expectedMinutes =
    pickNumber(src.expectedMinutes) ??
    (rawTimeLimit != null && rawTimeLimit > 0 ? rawTimeLimit : Math.max(15, Math.round((evaluatedCount || totalCount || 30) * 1.5)));

  return {
    baseLevel,
    targetLevel,
    levels: effectiveLevels,
    skills,
    evaluatedSkills,
    missingSkills,
    correctCount,
    evaluatedCount,
    totalCount,
    unevaluatedCount,
    evaluatedAccuracy,
    overallAccuracy,
    timeSpentMinutes,
    expectedMinutes,
  };
}

function buildPartialNotice(input, options = {}) {
  const tr = options?.tr || defaultTr;
  const trf = options?.trf || defaultTrf;
  const { unevaluatedCount, missingSkills, evaluatedCount, evaluatedAccuracy } = input;
  if (unevaluatedCount <= 0 && missingSkills.length === 0) return null;

  const missingSkillCodes = missingSkills.map((s) => s.skillKey);
  const missingSkillLabels = missingSkills.map((s) => s.skillLabel);
  const primarySkillLabel = missingSkillLabels[0] || tr('Nghe hiểu');
  const joinedSkills = missingSkillLabels.join(', ') || primarySkillLabel;
  const evalAccStr = formatPctNumber(evaluatedAccuracy ?? 0);

  let scopeSummary;
  if (unevaluatedCount > 0 && evaluatedCount > 0 && evaluatedAccuracy != null) {
    scopeSummary = trf(
      'Tỷ lệ đúng trên phần đã đánh giá: {0} ({1}/{2} câu đã đánh giá) · Còn {3} câu {4} chưa đánh giá.',
      { 0: evalAccStr, 1: input.correctCount, 2: evaluatedCount, 3: unevaluatedCount, 4: joinedSkills },
    );
  } else if (evaluatedCount > 0 && evaluatedAccuracy != null) {
    scopeSummary = trf(
      'Tỷ lệ đúng trên phần đã đánh giá: {0} ({1}/{2} câu đã đánh giá) · Phần {3} chưa có dữ liệu đánh giá.',
      { 0: evalAccStr, 1: input.correctCount, 2: evaluatedCount, 3: joinedSkills },
    );
  } else {
    scopeSummary = trf(
      'Kết quả hiện tại phản ánh trên {0} kỹ năng đã hoàn thành · Phần {1} chưa đánh giá.',
      { 0: input.evaluatedSkills.length, 1: joinedSkills },
    );
  }

  let message;
  if (unevaluatedCount > 0 && evaluatedCount > 0 && evaluatedAccuracy != null) {
    message = trf(
      'Tỷ lệ đúng trên phần đã đánh giá là {0} ({1}/{2} câu đã đánh giá). Còn {3} câu {4} chưa đánh giá — hãy hoàn tất để hệ thống đánh giá đầy đủ 4 kỹ năng.',
      { 0: evalAccStr, 1: input.correctCount, 2: evaluatedCount, 3: unevaluatedCount, 4: joinedSkills },
    );
  } else if (unevaluatedCount > 0) {
    message = trf(
      'Bạn còn {0} câu {1} chưa đánh giá — tỷ lệ đúng trên các phần đã đánh giá là {2}. Hãy hoàn tất để hệ thống đánh giá đầy đủ 4 kỹ năng.',
      { 0: unevaluatedCount, 1: joinedSkills, 2: evalAccStr },
    );
  } else {
    message = trf(
      'Kỹ năng {0} chưa có dữ liệu đánh giá — kết quả hiện tại phản ánh trên {1} kỹ năng đã hoàn thành ({2}).',
      { 0: joinedSkills, 1: input.evaluatedSkills.length, 2: evalAccStr },
    );
  }

  const ctaLabel =
    unevaluatedCount > 0
      ? trf('Hoàn tất phần {0} ({1} câu)', {
          0: primarySkillLabel,
          1: unevaluatedCount,
        })
      : trf('Kiểm tra bổ sung phần {0}', { 0: primarySkillLabel });

  return {
    unevaluatedCount,
    missingSkillCodes,
    missingSkillLabels,
    evaluatedAccuracy,
    overallAccuracy: input.overallAccuracy,
    correctCount: input.correctCount,
    evaluatedCount,
    totalCount: input.totalCount,
    scopeSummary,
    message,
    ctaLabel,
  };
}

function detectGradedArchetype(input, i18n) {
  const { tr, trf } = i18n;
  const { baseLevel, targetLevel, evaluatedSkills } = input;
  if (evaluatedSkills.length === 0) {
    return {
      code: 'P02',
      id: 'foundation_gap',
      tone: 'danger',
      label: tr('Chưa có dữ liệu làm bài'),
      title: tr('Chưa đủ dữ liệu phân tích'),
      summary: tr('Chưa ghi nhận câu trả lời hợp lệ nào để chẩn đoán năng lực chi tiết.'),
      recommendation: tr('Hãy hoàn thành ít nhất một phần kiểm tra để hệ thống định vị trình độ của bạn.'),
      recommendUpgradeLevel: null,
    };
  }

  const dualLevel = baseLevel != null;
  const baseValues = evaluatedSkills.map((s) => s.basePct).filter((v) => v != null);
  const targetValues = evaluatedSkills.map((s) => s.targetPct ?? s.overallPct).filter((v) => v != null);
  const overallValues = evaluatedSkills.map((s) => s.overallPct ?? s.targetPct ?? s.basePct ?? 0);

  const avgBasePct = baseValues.length > 0 ? roundInt(baseValues.reduce((a, b) => a + b, 0) / baseValues.length) : null;
  const avgTargetPct = targetValues.length > 0 ? roundInt(targetValues.reduce((a, b) => a + b, 0) / targetValues.length) : 0;
  const avgOverallPct = roundInt(overallValues.reduce((a, b) => a + b, 0) / overallValues.length);
  const effectiveBase = avgBasePct ?? avgTargetPct;

  const sortedByScore = [...evaluatedSkills].sort(
    (a, b) => (b.overallPct ?? 0) - (a.overallPct ?? 0),
  );
  const strongest = sortedByScore[0];
  const weakest = sortedByScore[sortedByScore.length - 1];
  const maxSkillPct = strongest.overallPct ?? 0;
  const minSkillPct = weakest.overallPct ?? 0;
  const spread = roundInt(maxSkillPct - minSkillPct);

  const baseLvlText = baseLevel || tr('nền tảng');
  const targetLvlText = targetLevel || 'N4';

  // P09: Anomalous inversion (Target >> Base by >= 20 points)
  const hasInversion =
    dualLevel &&
    ((avgBasePct != null && avgTargetPct - avgBasePct >= 20) ||
      evaluatedSkills.some(
        (s) => s.basePct != null && s.targetPct != null && s.targetPct - s.basePct >= 20,
      ));
  if (hasInversion) {
    return {
      code: 'P09',
      id: 'anomalous_inversion',
      tone: 'warning',
      label: tr('Chênh lệch ngược giữa hai cấp độ'),
      title: trf('Kết quả {0} cao hơn cấp nền {1} — cần rà soát độ ổn định nền tảng', { 0: targetLvlText, 1: baseLvlText }),
      summary: trf(
        'Tỷ lệ đúng ở {0} ({1}%) hiện cao hơn mức nền {2} ({3}%), cho thấy kiến thức nền tảng {2} chưa đồng đều giữa các nhóm câu hỏi.',
        { 0: targetLvlText, 1: avgTargetPct, 2: baseLvlText, 3: avgBasePct ?? 0 },
      ),
      recommendation: trf(
        'Rà soát lại các chủ điểm bị sai ở {0} trên Lộ trình học trước khi tập trung sâu vào nội dung {1}.',
        { 0: baseLvlText, 1: targetLvlText },
      ),
      recommendUpgradeLevel: null,
    };
  }

  // P08: Exceeding target (>= 85% on all evaluated skills)
  const allExceedTarget = evaluatedSkills.every(
    (s) => (s.targetPct ?? s.overallPct ?? 0) >= 85,
  );
  if (allExceedTarget) {
    const nextLevel = NEXT_LEVEL_MAP[targetLevel] || null;
    return {
      code: 'P08',
      id: 'exceeding_target',
      tone: 'success',
      label: tr('Vượt cấp mục tiêu'),
      title: trf('Đã vượt ngưỡng làm chủ {0}', { 0: targetLvlText }),
      summary: trf(
        'Tất cả kỹ năng đã đánh giá đều đạt từ 85% trở lên ở cấp {0} (trung bình {1}%).',
        { 0: targetLvlText, 1: avgTargetPct },
      ),
      recommendation: nextLevel
        ? trf(
            'Bạn có thể cân nhắc nâng mục tiêu từ {0} lên {1} để nội dung học bám sát năng lực hiện tại.',
            { 0: targetLvlText, 1: nextLevel },
          )
        : tr('Bạn đã nắm vững cấp độ này — hãy chuyển sang luyện đề tổng hợp nâng cao.'),
      recommendUpgradeLevel: nextLevel,
    };
  }

  // P07: Near target (Base >= 80%, Target 70–84%)
  if (effectiveBase >= 80 && avgTargetPct >= 70 && avgTargetPct < 85) {
    return {
      code: 'P07',
      id: 'near_target',
      tone: 'success',
      label: tr('Tiệm cận đỗ JLPT'),
      title: trf('Rất gần ngưỡng đạt chuẩn {0}', { 0: targetLvlText }),
      summary: trf(
        'Nền {0} rất chắc ({1}%) và phần {2} đã đạt {3}%, chỉ còn cách ngưỡng 85% một khoảng nhỏ.',
        { 0: baseLvlText, 1: effectiveBase, 2: targetLvlText, 3: avgTargetPct },
      ),
      recommendation: trf(
        'Có thể rút ngắn giai đoạn ôn nền, chuyển sang Thi thử JLPT {0} và củng cố kỹ năng {1} ({2}%).',
        { 0: targetLvlText, 1: weakest.skillLabel, 2: roundInt(minSkillPct) },
      ),
      recommendUpgradeLevel: null,
    };
  }

  // P03: Level-up bottleneck (Dual-level: Base >= 70%, Target < 40%)
  if (dualLevel && avgBasePct != null && avgBasePct >= 70 && avgTargetPct < 40) {
    return {
      code: 'P03',
      id: 'level_up_bottleneck',
      tone: 'warning',
      label: tr('Tường chặn chuyển cấp'),
      title: trf('Vững {0} nhưng đang hụt nhịp khi lên {1}', { 0: baseLvlText, 1: targetLvlText }),
      summary: trf(
        'Bạn đạt {0}% ở nền {1} nhưng mới đạt {2}% ở {3} — rào cản nằm ở độ dài câu, tốc độ xử lý và sắc thái nghĩa nâng cao của cấp mới.',
        { 0: avgBasePct, 1: baseLvlText, 2: avgTargetPct, 3: targetLvlText },
      ),
      recommendation: trf(
        'Không cần ôn lại từ đầu {0}; hãy bắt đầu ngay giai đoạn chuyển tiếp trên Lộ trình học để làm quen cấu trúc ghép câu {1}.',
        { 0: baseLvlText, 1: targetLvlText },
      ),
      recommendUpgradeLevel: null,
    };
  }

  // Severe overall foundation gap check BEFORE spiky when EVERY skill is below 60%
  if (effectiveBase < 45 && avgTargetPct < 30 && maxSkillPct < 60) {
    return {
      code: 'P02',
      id: 'foundation_gap',
      tone: 'danger',
      label: tr('Hổng nền toàn diện'),
      title: trf('Cần ưu tiên củng cố nền {0} trước khi lên {1}', { 0: baseLvlText, 1: targetLvlText }),
      summary: dualLevel
        ? trf(
            'Điểm nền {0} hiện đạt {1}% và cấp {2} đạt {3}% — nếu chuyển thẳng lên {2} lúc này bạn sẽ dễ gặp khó khăn khi theo bài nâng cao do thiếu nền tảng câu cơ bản.',
            { 0: baseLvlText, 1: effectiveBase, 2: targetLvlText, 3: avgTargetPct },
          )
        : trf(
            'Mức nắm bắt kiến thức {0} hiện đạt {1}% — nền tảng cốt lõi chưa đủ vững để luyện bài tổng hợp.',
            { 0: targetLvlText, 1: avgTargetPct },
          ),
      recommendation: trf(
        'Ưu tiên hoàn thành Chặng 1 củng cố nền {0} trên Lộ trình học trước khi mở rộng sang {1}.',
        { 0: baseLvlText, 1: targetLvlText },
      ),
      recommendUpgradeLevel: null,
    };
  }

  // P04: Spiky profile (Max - Min >= 40 across >= 2 evaluated skills)
  if (evaluatedSkills.length >= 2 && spread >= 40) {
    return {
      code: 'P04',
      id: 'spiky_profile',
      tone: 'orange',
      label: tr('Lệch pha kỹ năng'),
      title: trf('Chênh lệch {0}% giữa kỹ năng mạnh và yếu', { 0: spread }),
      summary: trf(
        '{0} đạt {1}% trong khi {2} chỉ mới ở mức {3}% — kỹ năng yếu hơn đang kéo tụt nguy cơ dính điểm liệt JLPT.',
        { 0: strongest.skillLabel, 1: roundInt(maxSkillPct), 2: weakest.skillLabel, 3: roundInt(minSkillPct) },
      ),
      recommendation: trf(
        'Ưu tiên tập trung ôn tập {0} ({1}%) trong mục Khám phá bài học để kéo mặt bằng chung lên cân bằng.',
        { 0: weakest.skillLabel, 1: roundInt(minSkillPct) },
      ),
      recommendUpgradeLevel: null,
    };
  }

  // P06: Solid mid (Base >= 65%, Target 50–69%)
  if (effectiveBase >= 65 && avgTargetPct >= 50 && avgTargetPct < 70) {
    return {
      code: 'P06',
      id: 'solid_mid',
      tone: 'info',
      label: tr('Trung bình khá ổn định'),
      title: trf('Sẵn sàng tăng tốc trong giai đoạn {0}', { 0: targetLvlText }),
      summary: trf(
        'Kiến thức nền khá đều ({0}%) và cấp {1} đạt {2}%, các kỹ năng chưa bị lệch quá sâu.',
        { 0: effectiveBase, 1: targetLvlText, 2: avgTargetPct },
      ),
      recommendation: trf(
        'Ưu tiên nâng độ chính xác ở nhóm câu phân loại {0} trong mục Bộ đề luyện tập và rèn đọc/nghe không mở bản dịch.',
        { 0: targetLvlText },
      ),
      recommendUpgradeLevel: null,
    };
  }

  // P05: Flat early (spread < 20 and skills in 35..55%)
  if (evaluatedSkills.length >= 2 && spread < 20 && minSkillPct >= 35 && maxSkillPct <= 55) {
    return {
      code: 'P05',
      id: 'flat_early',
      tone: 'warning',
      label: tr('Đều nhưng cần đào sâu'),
      title: tr('Đã nắm kiến thức cơ bản nhưng độ chính xác chưa đồng đều'),
      summary: trf(
        'Các kỹ năng đều quanh mức {0}%–{1}% (chênh lệch chỉ {2}%), cho thấy bạn đã nhận ra khái niệm cơ bản nhưng cần luyện sâu hơn theo ngữ cảnh.',
        { 0: roundInt(minSkillPct), 1: roundInt(maxSkillPct), 2: spread },
      ),
      recommendation: trf(
        'Chuyển từ học lẻ từng mục sang luyện bài vận dụng theo cụm câu thực tế ở cấp {0} trên Lộ trình học.',
        { 0: baseLevel && avgBasePct < 60 ? baseLvlText : targetLvlText },
      ),
      recommendUpgradeLevel: null,
    };
  }

  // P02 fallback for low overall scores
  if ((effectiveBase < 45 && avgTargetPct < 30) || avgOverallPct < 45) {
    return {
      code: 'P02',
      id: 'foundation_gap',
      tone: 'danger',
      label: tr('Hổng nền toàn diện'),
      title: trf('Cần ưu tiên củng cố nền {0} trước khi lên {1}', { 0: baseLvlText, 1: targetLvlText }),
      summary: trf(
        'Tỷ lệ đúng tổng hợp trên phần đã đánh giá hiện ở mức {0}% ({1} đạt {2}%, {3} đạt {4}%).',
        { 0: avgOverallPct, 1: baseLvlText, 2: effectiveBase, 3: targetLvlText, 4: avgTargetPct },
      ),
      recommendation: trf(
        'Ưu tiên hoàn thành Chặng 1 củng cố gốc {0} trên Lộ trình học trước khi mở khóa kiến thức {1}.',
        { 0: baseLvlText, 1: targetLvlText },
      ),
      recommendUpgradeLevel: null,
    };
  }

  // Intermediate steady fallback (45–64%)
  if (avgOverallPct >= 60) {
    return {
      code: 'P06',
      id: 'solid_mid',
      tone: 'info',
      label: tr('Trung bình khá ổn định'),
      title: trf('Nền khá tốt — tiếp tục củng cố độ chắc ở {0}', { 0: targetLvlText }),
      summary: trf(
        'Tỷ lệ đúng trung bình trên các kỹ năng đã chấm đạt {0}%, đang chuyển dần sang mức ổn định.',
        { 0: avgOverallPct },
      ),
      recommendation: trf(
        'Ưu tiên cải thiện kỹ năng thấp nhất là {0} ({1}%) lên ngang mặt bằng chung.',
        { 0: weakest.skillLabel, 1: roundInt(minSkillPct) },
      ),
      recommendUpgradeLevel: null,
    };
  }

  return {
    code: 'P05',
    id: 'flat_early',
    tone: 'warning',
    label: tr('Đều nhưng cần đào sâu'),
    title: tr('Cần tăng chiều sâu vận dụng câu thực tế'),
    summary: trf(
      'Kết quả trung bình {0}% cho thấy bạn đã nắm phần cơ bản nhưng còn lúng túng khi câu hỏi đổi ngữ cảnh.',
      { 0: avgOverallPct },
    ),
    recommendation: trf(
      'Tập trung củng cố chắc các cấu trúc cốt lõi trên Lộ trình học trước khi luyện đề {0}.',
      { 0: targetLvlText },
    ),
    recommendUpgradeLevel: null,
  };
}

function buildCrossSkillDiagnosis(input, i18n) {
  const { tr, trf } = i18n;
  const { vocabulary: vocab, grammar, reading, listening } = input.skills;

  const vScore = vocab.basePct ?? vocab.overallPct ?? 0;
  const gScore = grammar.basePct ?? grammar.overallPct ?? 0;
  const vEffective = Math.min(vocab.overallPct ?? 100, vocab.basePct ?? vocab.overallPct ?? 100);
  const rScore = reading.overallPct ?? 0;
  const lScore = listening.overallPct ?? 0;

  // Rule 1: Vocab OK (>= 55%) + Grammar low (<= 35%) + Reading low (<= 35%)
  if (
    vocab.evaluated &&
    vScore >= 55 &&
    grammar.evaluated &&
    (grammar.overallPct <= 35 || gScore <= 35) &&
    reading.evaluated &&
    rScore <= 35
  ) {
    return {
      ruleId: 'vocab_ok_grammar_reading_low',
      title: tr('Biết từ rời nhưng thiếu khung ngữ pháp để nối mạch câu'),
      diagnosis: trf(
        'Từ vựng nền đạt {0}% nhưng Ngữ pháp ({1}%) và Đọc hiểu ({2}%) còn thấp — bạn nhận được mặt chữ rời rạc nhưng thiếu trợ từ và chia thể nên chưa ghép được thành ý hoàn chỉnh khi đọc đoạn văn.',
        { 0: roundInt(vScore), 1: roundInt(gScore), 2: roundInt(rScore) },
      ),
      actionPlan: tr('Duy trì ôn từ vựng qua hoạt động lật thẻ và Ôn tập SRS, đồng thời ưu tiên dựng lại khung ngữ pháp câu ngắn trong mục Khám phá bài học trước khi luyện đọc đoạn văn.'),
      focusSkill: 'grammar',
    };
  }

  // Rule 2: Grammar OK (>= 60%) + Vocab low (<= 35%) + Reading low (<= 35%)
  if (
    grammar.evaluated &&
    gScore >= 60 &&
    vocab.evaluated &&
    (vocab.overallPct <= 35 || vEffective <= 35) &&
    reading.evaluated &&
    rScore <= 35
  ) {
    return {
      ruleId: 'grammar_ok_vocab_reading_low',
      title: tr('Nắm cấu trúc câu nhưng hạn chế vốn từ và Hán tự khi đọc văn bản'),
      diagnosis: trf(
        'Ngữ pháp đạt {0}% nhưng Từ vựng ({1}%) và Đọc hiểu ({2}%) thấp hơn rõ rệt — bạn hiểu khung câu nhưng thiếu vốn từ cốt lõi và mặt chữ Kanji nên gặp khó ở bài đọc.',
        { 0: roundInt(gScore), 1: roundInt(vocab.overallPct ?? 0), 2: roundInt(rScore) },
      ),
      actionPlan: tr('Ưu tiên học từ vựng và Hán tự theo chủ đề trên Lộ trình học, lưu từ khó vào Sổ tay cá nhân và kết hợp Ôn tập SRS trước khi làm bài đọc dài.'),
      focusSkill: 'vocabulary',
    };
  }

  // Rule 3: Foundation (Vocab & Grammar >= 60%) OK BUT Reading low (<= 40%)
  if (
    vocab.evaluated &&
    grammar.evaluated &&
    vScore >= 60 &&
    gScore >= 60 &&
    reading.evaluated &&
    (reading.targetPct ?? rScore) <= 40
  ) {
    return {
      ruleId: 'foundation_ok_reading_low',
      title: tr('Kiến thức nền ổn nhưng thiếu chiến thuật đọc câu dài'),
      diagnosis: trf(
        'Từ vựng ({0}%) và Ngữ pháp ({1}%) đã đủ dùng, nhưng Đọc hiểu mới đạt {2}% — điểm nghẽn nằm ở kỹ năng tìm từ khóa chủ – vị và phân biệt các từ nối / phủ định.',
        { 0: roundInt(vScore), 1: roundInt(gScore), 2: roundInt(reading.targetPct ?? rScore) },
      ),
      actionPlan: tr('Thực hành các bài đọc chia đôi màn hình trong mục Khám phá bài học, tập đánh dấu từ nối và đối chiếu trực tiếp câu dẫn chứng.'),
      focusSkill: 'reading',
    };
  }

  // Rule 4: Reading OK (>= 65%) + Listening low (<= 35%)
  if (
    reading.evaluated &&
    (rScore >= 65 || (reading.basePct ?? 0) >= 65) &&
    listening.evaluated &&
    lScore <= 35
  ) {
    return {
      ruleId: 'reading_ok_listening_low',
      title: tr('Đọc hiểu ổn định hơn Nghe hiểu — cần rèn phản xạ âm thanh'),
      diagnosis: trf(
        'Đọc hiểu đạt {0}% nhưng Nghe hiểu mới ở mức {1}% — bạn quen nhận diện qua mặt chữ nhưng tai chưa kịp xử lý tốc độ nói tự nhiên và hiện tượng nối âm.',
        { 0: roundInt(Math.max(rScore, reading.basePct ?? 0)), 1: roundInt(lScore) },
      ),
      actionPlan: tr('Luyện nghe các bài hội thoại ngắn trong mục Khám phá bài học, tập bắt từ khóa thời gian, địa điểm, hành động và đối chiếu lời thoại sau mỗi câu.'),
      focusSkill: 'listening',
    };
  }

  // Rule 5: Listening OK (>= 65%) + Reading/Vocab low (<= 35%)
  if (
    listening.evaluated &&
    (lScore >= 65 || (listening.basePct ?? 0) >= 65) &&
    ((reading.evaluated && rScore <= 35) || (vocab.evaluated && (vocab.overallPct ?? 0) <= 35))
  ) {
    return {
      ruleId: 'listening_ok_reading_low',
      title: tr('Nghe hiểu tốt nhưng hạn chế mặt chữ Hán và văn viết'),
      diagnosis: trf(
        'Nghe hiểu đạt {0}% cho thấy khả năng tiếp nhận âm thanh rất ổn, nhưng kỹ năng chữ viết (Từ vựng {1}% · Đọc hiểu {2}%) lại thấp — bạn hiểu ngữ âm nhưng gặp Kanji và văn viết bị chững lại.',
        { 0: roundInt(Math.max(lScore, listening.basePct ?? 0)), 1: roundInt(vocab.overallPct ?? 0), 2: roundInt(rScore) },
      ),
      actionPlan: tr('Ghép từ đã quen âm thanh với mặt chữ Kanji tương ứng qua lật thẻ và thực hành đọc dạng thông báo, thư ngắn với bố cục chia đôi màn hình.'),
      focusSkill: vocab.evaluated && (vocab.overallPct ?? 0) <= 35 ? 'vocabulary' : 'reading',
    };
  }

  // Rule 6: Balanced progression along JLPT priority order
  const priorityChain = CORE_SKILL_ORDER.map((k) => input.skills[k])
    .filter((s) => s.evaluated)
    .map((s) => trf('{0} ({1}%)', { 0: s.skillLabel, 1: roundInt(s.overallPct ?? 0) }))
    .join(' → ');

  const firstLagging =
    CORE_SKILL_ORDER.map((k) => input.skills[k]).find((s) => s.evaluated && (s.overallPct ?? 0) < 70) ||
    input.evaluatedSkills[0];

  return {
    ruleId: 'balanced_progression',
    title: tr('Tiến độ đồng đều — đi theo thứ tự ưu tiên chuẩn JLPT'),
    diagnosis: trf(
      'Bức tranh kỹ năng hiện tại: {0}. Không có chênh lệch đơn lẻ quá lớn giữa các kỹ năng đã đánh giá.',
      { 0: priorityChain || tr('Đang thu thập dữ liệu') },
    ),
    actionPlan: firstLagging
      ? trf('Mở rộng theo trục Từ vựng/Kanji → Ngữ pháp → Đọc hiểu → Nghe hiểu trên Lộ trình học, ưu tiên cải thiện {0} trước.', {
          0: firstLagging.skillLabel,
        })
      : tr('Tiếp tục bám sát Lộ trình học để phát triển đồng đều các kỹ năng.'),
    focusSkill: firstLagging?.skillKey || 'vocabulary',
  };
}

function buildPacingDiagnosis(input, i18n) {
  const { tr, trf } = i18n;
  const { timeSpentMinutes, expectedMinutes, evaluatedAccuracy } = input;
  if (timeSpentMinutes == null || !(timeSpentMinutes > 0) || !(expectedMinutes > 0) || evaluatedAccuracy == null) {
    return null;
  }

  const ratio = timeSpentMinutes / expectedMinutes;
  const spentLabel = round1(timeSpentMinutes);
  const ratioPct = Math.round(ratio * 100);
  const accNum = round1(evaluatedAccuracy);

  if (ratio < 0.35 && evaluatedAccuracy < 45) {
    return {
      code: 'T01',
      id: 'rushing',
      tone: 'warning',
      label: tr('Hoàn thành nhanh, độ chính xác thấp'),
      timeSpentMinutes: spentLabel,
      expectedMinutes,
      ratioPct,
      detail: trf(
        'Bạn hoàn thành bài trong {0} phút ({1}% thời gian quy định) với tỷ lệ đúng trên phần đã đánh giá đạt {2}% — nên dành thêm thời gian đọc kỹ yêu cầu câu hỏi và đối chiếu đầy đủ các phương án trước khi chọn.',
        { 0: spentLabel, 1: ratioPct, 2: accNum },
      ),
    };
  }

  if (ratio >= 0.8 && evaluatedAccuracy < 40) {
    const usedAllTime = ratio >= 0.98;
    return {
      code: 'T02',
      id: 'bottlenecked',
      tone: 'orange',
      label: tr('Cần phân bổ lại thời gian'),
      timeSpentMinutes: spentLabel,
      expectedMinutes,
      ratioPct,
      detail: usedAllTime
        ? trf(
            'Bạn đã sử dụng toàn bộ thời gian làm bài ({0} phút) nhưng tỷ lệ đúng trên phần đã đánh giá còn thấp ({1}%) — ưu tiên củng cố kiến thức nền và phân bổ thời gian hợp lý hơn giữa các câu dễ và câu khó.',
            { 0: spentLabel, 1: accNum },
          )
        : trf(
            'Bạn đã sử dụng {0} phút ({1}% thời gian quy định) nhưng tỷ lệ đúng trên phần đã đánh giá còn thấp ({2}%) — ưu tiên củng cố kiến thức nền và phân bổ thời gian hợp lý hơn giữa các câu dễ và câu khó.',
            { 0: spentLabel, 1: ratioPct, 2: accNum },
          ),
    };
  }

  if (ratio >= 0.8 && evaluatedAccuracy >= 75) {
    return {
      code: 'T03',
      id: 'careful_accurate',
      tone: 'info',
      label: tr('Độ chính xác tốt, dùng sát thời gian'),
      timeSpentMinutes: spentLabel,
      expectedMinutes,
      ratioPct,
      detail: trf(
        'Bạn sử dụng {0} phút ({1}% thời gian quy định) và đạt tỷ lệ đúng {2}% trên phần đã đánh giá — mức độ nắm bài tốt, có thể rèn thêm tốc độ xử lý trong Bộ đề luyện tập.',
        { 0: spentLabel, 1: ratioPct, 2: accNum },
      ),
    };
  }

  if (ratio <= 0.65 && evaluatedAccuracy >= 80) {
    return {
      code: 'T04',
      id: 'high_fluency',
      tone: 'success',
      label: tr('Tốc độ và độ chính xác tốt'),
      timeSpentMinutes: spentLabel,
      expectedMinutes,
      ratioPct,
      detail: trf(
        'Bạn hoàn thành bài trong {0} phút ({1}% thời gian quy định) với tỷ lệ đúng {2}% trên phần đã đánh giá — tốc độ xử lý và mức độ nắm kiến thức đều ổn định.',
        { 0: spentLabel, 1: ratioPct, 2: accNum },
      ),
    };
  }

  return {
    code: 'T05',
    id: 'balanced',
    tone: 'neutral',
    label: tr('Phân bổ thời gian hợp lý'),
    timeSpentMinutes: spentLabel,
    expectedMinutes,
    ratioPct,
    detail: trf(
      'Thời gian làm bài {0} phút phù hợp với cấu trúc đề — bạn có thể tập trung củng cố các kỹ năng còn yếu theo bảng phân tích chi tiết.',
      { 0: spentLabel },
    ),
  };
}

function buildScoreSummaryText(skill, baseLevel, targetLevel, tr) {
  if (!skill.evaluated) return tr('Chưa kiểm tra');
  if (baseLevel && skill.basePct != null && targetLevel && skill.targetPct != null) {
    return `${baseLevel} ${roundInt(skill.basePct)}% · ${targetLevel} ${roundInt(skill.targetPct)}%`;
  }
  const lvl = targetLevel || baseLevel || '';
  return lvl ? `${lvl} ${roundInt(skill.overallPct ?? 0)}%` : `${roundInt(skill.overallPct ?? 0)}%`;
}

function buildSkillDiagnosticCard(skill, input, partialNotice, options = {}) {
  const tr = options?.tr || defaultTr;
  const trf = options?.trf || defaultTrf;
  const canSupplement = Boolean(options?.canSupplement);
  const { baseLevel, targetLevel, evaluatedSkills } = input;
  const code = skill.skillKey;
  const tier = skill.tierInfo.tier;
  const baseLvl = baseLevel || targetLevel || 'N5';
  const targetLvl = targetLevel || 'N4';
  const bPct = roundInt(skill.basePct ?? skill.overallPct ?? 0);
  const tPct = roundInt(skill.targetPct ?? skill.overallPct ?? 0);
  const oPct = roundInt(skill.overallPct ?? 0);
  const dual = baseLevel != null && skill.basePct != null;

  const evaluatedBaseValues = (evaluatedSkills || []).map((s) => s.basePct).filter((v) => v != null);
  const avgEvaluatedBase =
    evaluatedBaseValues.length > 0
      ? evaluatedBaseValues.reduce((acc, v) => acc + v, 0) / evaluatedBaseValues.length
      : null;

  let studyLevel = targetLvl;
  if (tier === 0 && baseLevel) {
    studyLevel = avgEvaluatedBase == null || avgEvaluatedBase < 70 ? baseLevel : targetLvl;
  } else if (tier <= 2 && baseLevel) {
    studyLevel = baseLevel;
  }

  const category = SKILL_CATEGORIES[code] || code;
  const actionUrl = `/lessons/?category=${encodeURIComponent(category)}&level=${encodeURIComponent(studyLevel)}`;

  let diagnosis;
  let sevenDayFocus;
  let actionLabel = trf('Luyện {0} {1} ngay', { 0: skill.skillLabel, 1: studyLevel });

  if (code === 'vocabulary') {
    if (tier === 0) {
      diagnosis = tr('Phần Từ vựng & Hán tự chưa có dữ liệu đánh giá — hệ thống chưa ghi nhận mức độ nắm từ hiện tại.');
      sevenDayFocus = [
        tr('Hoàn tất bài đánh giá để hệ thống xác định chính xác vốn từ và điều chỉnh lộ trình học phù hợp.'),
        trf('Có thể tham khảo trước các bài Từ vựng cấp {0} trong mục Khám phá bài học.', { 0: studyLevel }),
      ];
    } else if (tier === 1) {
      diagnosis = dual
        ? trf('Từ vựng nền {0} còn ở mức thấp ({1}%) và {2} đạt {3}% — cần củng cố lại nhóm từ cốt lõi và mặt chữ Hán cơ bản.', { 0: baseLvl, 1: bPct, 2: targetLvl, 3: tPct })
        : trf('Vốn từ vựng {0} hiện đạt {1}% — cần củng cố lại từ gốc trước khi chuyển sang bài đọc dài.', { 0: targetLvl, 1: oPct });
      sevenDayFocus = [
        trf('Học từ cốt lõi theo chủ đề cấp {0} qua bài học và hoạt động lật thẻ trên Lộ trình học.', { 0: baseLvl }),
        trf('Ôn mặt chữ và âm đọc Hán tự cơ bản {0} qua Ôn tập SRS để ghi nhớ bền vững.', { 0: baseLvl }),
      ];
    } else if (tier === 2) {
      diagnosis = dual
        ? trf('Từ vựng nền {0} đạt {1}%, nhưng sang {2} mới đạt {3}% — cần củng cố vững nền tảng {0} trước khi mở rộng sang từ vựng cấp cao hơn.', { 0: baseLvl, 1: bPct, 2: targetLvl, 3: tPct })
        : trf('Từ vựng {0} đạt {1}% — nhận diện được từ quen thuộc nhưng còn nhầm cách đọc Hán tự và từ gần nghĩa.', { 0: targetLvl, 1: oPct });
      sevenDayFocus = [
        trf('Ôn tập nhóm động từ và tính từ dễ nhầm ở {0} bằng hoạt động lật thẻ và Ôn tập SRS.', { 0: baseLvl }),
        tr('Kết hợp học từ kèm câu ví dụ ngắn trong bài học để nắm rõ cách đi với trợ từ.'),
      ];
    } else if (tier === 3) {
      diagnosis = trf('Nền từ vựng {0} đã vững ({1}%), đang chuyển sang vốn từ trừu tượng và từ Hán ghép của {2} ({3}%).', { 0: baseLvl, 1: bPct, 2: targetLvl, 3: tPct });
      sevenDayFocus = [
        trf('Tập trung học từ ghép Hán tự và phó từ trọng tâm cấp {0} trên Lộ trình học.', { 0: targetLvl }),
        tr('Lưu các từ dễ nhầm mặt chữ vào Sổ tay cá nhân để hệ thống nhắc ôn tập.'),
      ];
    } else if (tier === 4) {
      diagnosis = trf('Từ vựng {0} đạt mức khá ({1}%), cần rèn thêm độ chính xác với nhóm từ đa nghĩa và cách dùng theo ngữ cảnh.', { 0: targetLvl, 1: dual ? tPct : oPct });
      sevenDayFocus = [
        trf('Luyện dạng bài chọn từ đúng ngữ cảnh cấp {0} trong mục Bộ đề luyện tập.', { 0: targetLvl }),
        tr('Sử dụng lật thẻ và Ôn tập SRS để củng cố nhóm từ còn trả lời sai.'),
      ];
    } else {
      diagnosis = trf('Vốn từ vựng {0} đạt mức tốt ({1}%) — tạo nền tảng thuận lợi cho kỹ năng Đọc hiểu và Nghe hiểu.', { 0: targetLvl, 1: dual ? tPct : oPct });
      sevenDayFocus = [
        tr('Duy trì Ôn tập SRS định kỳ để bảo toàn vốn từ đã tích lũy.'),
        trf('Vận dụng vốn từ hiện có vào các bài Đọc hiểu và Nghe hiểu tổng hợp cấp {0}.', { 0: targetLvl }),
      ];
    }
  } else if (code === 'grammar') {
    if (tier === 0) {
      diagnosis = tr('Phần Ngữ pháp chưa có dữ liệu đánh giá — hệ thống chưa xác định được mức độ nắm cấu trúc câu của bạn.');
      sevenDayFocus = [
        tr('Hoàn tất phần Ngữ pháp trong bài đánh giá để hệ thống xây dựng lộ trình sát thực lực.'),
        trf('Có thể xem trước hệ thống mẫu câu {0} trong mục Khám phá bài học.', { 0: studyLevel }),
      ];
    } else if (tier === 1) {
      diagnosis = dual
        ? trf('Ngữ pháp nền {0} mới đạt {1}% ({2} đạt {3}%) — đây là điểm nghẽn chính khiến việc ghép và hiểu câu dài gặp khó khăn.', { 0: baseLvl, 1: bPct, 2: targetLvl, 3: tPct })
        : trf('Ngữ pháp {0} hiện đạt {1}% — cần củng cố lại trợ từ và cách chia thể cơ bản.', { 0: targetLvl, 1: oPct });
      sevenDayFocus = [
        trf('Ôn tập kỹ hệ thống trợ từ cơ bản (は/が/を/に/で) và cách chia thể động từ, tính từ cấp {0} trong mục Khám phá bài học.', { 0: baseLvl }),
        tr('Thực hành nhận diện cấu trúc chủ ngữ – vị ngữ qua các bài luyện câu ngắn trên lộ trình.'),
      ];
    } else if (tier === 2) {
      diagnosis = dual
        ? trf('Khung câu {0} ({1}%) đã nhận diện được nhưng chưa ổn định khi sang cấu trúc ghép {2} ({3}%).', { 0: baseLvl, 1: bPct, 2: targetLvl, 3: tPct })
        : trf('Ngữ pháp {0} ({1}%) còn lúng túng ở dạng chia thể và lựa chọn trợ từ.', { 0: targetLvl, 1: oPct });
      sevenDayFocus = [
        trf('Đối chiếu các cặp cấu trúc dễ nhầm của {0} (vd: ～てみる / ～ておく / ～てしまう).', { 0: studyLevel }),
        tr('Xem kỹ giải thích chi tiết sau mỗi câu trắc nghiệm sai để phân biệt các mẫu câu gần nghĩa.'),
      ];
    } else if (tier === 3) {
      diagnosis = trf('Nền ngữ pháp {0} đã vững ({1}%), đang cần tập trung vào câu ghép, kính ngữ và thể bị động/sai khiến của {2} ({3}%).', { 0: baseLvl, 1: bPct, 2: targetLvl, 3: tPct });
      sevenDayFocus = [
        trf('Học theo từng nhóm mẫu ngữ pháp {0} gắn với ngữ cảnh hội thoại trong Lộ trình học.', { 0: targetLvl }),
        tr('Rèn kỹ năng tách mệnh đề bổ nghĩa cho danh từ khi làm bài tập ngữ pháp và đọc ngắn.'),
      ];
    } else if (tier === 4) {
      diagnosis = trf('Ngữ pháp {0} đạt mức khá ({1}%), cần rèn thêm dạng bài sắp xếp câu và ngữ pháp trong đoạn văn.', { 0: targetLvl, 1: dual ? tPct : oPct });
      sevenDayFocus = [
        trf('Luyện chuyên sâu dạng bài sắp xếp thứ tự câu (★) và điền ngữ pháp đoạn văn cấp {0} trong Bộ đề luyện tập.', { 0: targetLvl }),
        tr('Lưu các cặp cấu trúc dễ nhầm sắc thái vào Sổ tay cá nhân để đối chiếu khi ôn tập.'),
      ];
    } else {
      diagnosis = trf('Ngữ pháp {0} đạt {1}% — bạn nắm vững cấu trúc nối câu và sắc thái ở cấp mục tiêu.', { 0: targetLvl, 1: dual ? tPct : oPct });
      sevenDayFocus = [
        trf('Kết hợp vận dụng ngữ pháp vào các bài Đọc hiểu trung và dài cấp {0}.', { 0: targetLvl }),
        tr('Duy trì Ôn tập SRS định kỳ để giữ độ chính xác với các cấu trúc ít gặp.'),
      ];
    }
  } else if (code === 'reading') {
    if (tier === 0) {
      diagnosis = tr('Phần Đọc hiểu chưa có dữ liệu đánh giá — cần bổ sung kết quả để xác định khả năng xử lý văn bản.');
      sevenDayFocus = [
        tr('Hoàn tất phần Đọc hiểu trong bài đánh giá để hệ thống cập nhật biểu đồ năng lực đầy đủ.'),
        trf('Luyện đọc đoạn văn ngắn cấp {0} với bố cục chia đôi màn hình trong mục Khám phá bài học.', { 0: studyLevel }),
      ];
    } else if (tier === 1) {
      diagnosis = dual
        ? trf('Đọc hiểu {0} ({1}%) và {2} ({3}%) còn ở mức thấp, chủ yếu do thiếu khung ngữ pháp nối câu và vốn từ nền để nắm mạch văn.', { 0: baseLvl, 1: bPct, 2: targetLvl, 3: tPct })
        : trf('Đọc hiểu {0} hiện đạt {1}% — cần bắt đầu từ các đoạn văn ngắn để rèn kỹ năng nắm ý chính.', { 0: targetLvl, 1: oPct });
      sevenDayFocus = [
        trf('Bắt đầu từ các bài đọc đoạn ngắn cấp {0} với giao diện chia đôi màn hình để dễ đối chiếu câu hỏi và văn bản.', { 0: baseLvl }),
        tr('Tập xác định chủ ngữ, trợ từ nối câu và động từ cuối câu cho từng câu trước khi chọn đáp án.'),
      ];
    } else if (tier === 2) {
      diagnosis = dual
        ? trf('Đọc hiểu nền {0} đạt {1}% nhưng sang {2} mới đạt {3}% — đọc được câu đơn nhưng dễ mất mạch khi gặp đoạn văn nhiều thông tin.', { 0: baseLvl, 1: bPct, 2: targetLvl, 3: tPct })
        : trf('Đọc hiểu {0} đạt {1}% — nắm được ý bề mặt nhưng dễ nhầm lẫn ở các câu hỏi chi tiết.', { 0: targetLvl, 1: oPct });
      sevenDayFocus = [
        tr('Đọc câu hỏi trước rồi đối chiếu trực tiếp sang khung đoạn văn bên trái ở giao diện chia đôi màn hình.'),
        tr('Đánh dấu kỹ các từ chuyển ý như しかし, ところが, だから để bắt đúng quan điểm tác giả.'),
      ];
    } else if (tier === 3) {
      diagnosis = trf('Đọc câu nền {0} ổn ({1}%), đang chuyển cấp lên đoạn văn {2} ({3}%) với nhiều mệnh đề bổ nghĩa.', { 0: baseLvl, 1: bPct, 2: targetLvl, 3: tPct });
      sevenDayFocus = [
        trf('Tăng dần độ dài văn bản với các bài Đọc hiểu {0} theo chủ đề trên Lộ trình học.', { 0: targetLvl }),
        tr('Tập rút gọn cụm bổ nghĩa dài thành khung chính chủ ngữ – vị ngữ khi đọc câu phức.'),
      ];
    } else if (tier === 4) {
      diagnosis = trf('Kỹ năng Đọc hiểu {0} khá ổn định ({1}%), cần rèn thêm độ chính xác ở các câu hỏi suy luận ý chính.', { 0: targetLvl, 1: dual ? tPct : oPct });
      sevenDayFocus = [
        trf('Thực hành các bài đọc có giới hạn thời gian cấp {0} trong mục Bộ đề luyện tập.', { 0: targetLvl }),
        tr('Kiểm tra kỹ bằng chứng trong đoạn văn đối với câu phủ định kép hoặc điều kiện ngoại lệ trước khi chốt đáp án.'),
      ];
    } else {
      diagnosis = trf('Đọc hiểu {0} đạt {1}% — khả năng đọc nắm mạch và đối chiếu dẫn chứng vững vàng.', { 0: targetLvl, 1: dual ? tPct : oPct });
      sevenDayFocus = [
        trf('Thử sức với phần Đọc hiểu trong các đề Thi thử JLPT {0} để rèn khả năng phân bổ thời gian.', { 0: targetLvl }),
        tr('Kết hợp ghi nhận các từ vựng mới gặp trong văn bản vào Sổ tay cá nhân.'),
      ];
    }
  } else {
    // listening
    if (tier === 0) {
      const unevalCount = partialNotice?.unevaluatedCount > 0 ? partialNotice.unevaluatedCount : 0;
      diagnosis =
        unevalCount > 0
          ? trf(
              'Phần Nghe hiểu chưa có dữ liệu đánh giá ({0} câu chưa kiểm tra) — kết quả hiện tại chỉ phản ánh các kỹ năng đã chấm.',
              { 0: unevalCount },
            )
          : tr('Phần Nghe hiểu chưa có dữ liệu đánh giá — kết quả hiện tại chỉ phản ánh các kỹ năng đã chấm.');
      sevenDayFocus = [
        tr('Hoàn tất phần Nghe hiểu để hệ thống đánh giá đầy đủ 4 kỹ năng và điều chỉnh lộ trình phù hợp với trình độ thực tế.'),
        tr('Trong khi chưa có dữ liệu Nghe hiểu, hãy ưu tiên ôn tập theo trình độ thực tế của các kỹ năng đã đánh giá trên Lộ trình học.'),
      ];
      if (canSupplement) {
        actionLabel = tr('Làm bài Nghe hiểu bổ sung');
      }
    } else if (tier === 1) {
      diagnosis = dual
        ? trf('Nghe hiểu nền {0} còn ở mức thấp ({1}%) và {2} đạt {3}% — cần rèn lại khả năng nhận diện âm cơ bản và từ khóa câu ngắn.', { 0: baseLvl, 1: bPct, 2: targetLvl, 3: tPct })
        : trf('Nghe hiểu {0} hiện đạt {1}% — cần bắt đầu từ các hội thoại ngắn để làm quen tốc độ phát âm.', { 0: targetLvl, 1: oPct });
      sevenDayFocus = [
        trf('Luyện các bài Nghe hiểu cơ bản cấp {0} trong mục Khám phá bài học, tập bắt từ khóa thời gian, địa điểm và hành động.', { 0: baseLvl }),
        tr('Nghe lại kèm đối chiếu lời thoại sau khi trả lời để nhận biết các âm nối và biến âm.'),
      ];
    } else if (tier === 2) {
      diagnosis = dual
        ? trf('Nghe nền {0} đạt {1}% nhưng lên {2} mới đạt {3}% — dễ bỏ sót thông tin khi câu thoại dài hoặc tốc độ nhanh hơn.', { 0: baseLvl, 1: bPct, 2: targetLvl, 3: tPct })
        : trf('Nghe hiểu {0} đạt {1}% — nắm được chủ đề chung nhưng dễ nhầm chi tiết được chốt ở cuối hội thoại.', { 0: targetLvl, 1: oPct });
      sevenDayFocus = [
        tr('Tập ghi chú nhanh từ khóa chính trong lúc nghe (ai – làm gì – lúc nào).'),
        tr('Chú ý phần đính chính thông tin ở nửa sau câu thoại (あ、やっぱり… / でも…).'),
      ];
    } else if (tier === 3) {
      diagnosis = trf('Nghe nền {0} đã vững ({1}%), đang chuyển sang hội thoại {2} ({3}%) với nhiều cách diễn đạt gián tiếp hơn.', { 0: baseLvl, 1: bPct, 2: targetLvl, 3: tPct });
      sevenDayFocus = [
        trf('Luyện dạng câu hỏi phản hồi nhanh và nắm ý chính ở cấp {0} trên Lộ trình học.', { 0: targetLvl }),
        tr('Nghe trọn lượt không xem lời thoại trước, chỉ mở lời thoại kiểm tra lại ở các câu sai.'),
      ];
    } else if (tier === 4) {
      diagnosis = trf('Nghe hiểu {0} khá ổn định ({1}%), cần rèn thêm độ nhạy với các cách từ chối gián tiếp và câu hỏi suy luận.', { 0: targetLvl, 1: dual ? tPct : oPct });
      sevenDayFocus = [
        trf('Làm các bài luyện Nghe hiểu liền mạch cấp {0} trong Bộ đề luyện tập để quen nhịp đề thi.', { 0: targetLvl }),
        tr('Tập trung vào các mẫu biểu thị lý do, nhường nhịn và thay đổi quyết định trong hội thoại.'),
      ];
    } else {
      diagnosis = trf('Nghe hiểu {0} đạt {1}% — khả năng bắt ý chính và chi tiết hội thoại đều ổn định.', { 0: targetLvl, 1: dual ? tPct : oPct });
      sevenDayFocus = [
        trf('Duy trì phản xạ qua phần Nghe hiểu trong các đề Thi thử JLPT {0}.', { 0: targetLvl }),
        tr('Kết hợp rèn ngữ điệu và phát âm trong mục Luyện nói để tăng độ nhạy ngôn ngữ.'),
      ];
    }
  }

  return {
    skillKey: code,
    skillLabel: skill.skillLabel,
    tier,
    tierKey: skill.tierInfo.key,
    tone: skill.tierInfo.tone,
    statusLabel: skill.tierInfo.label,
    evaluated: skill.evaluated,
    baseLevel,
    targetLevel: targetLvl,
    basePct: skill.basePct,
    targetPct: skill.targetPct,
    overallPct: skill.overallPct,
    scoreSummary: buildScoreSummaryText(skill, baseLevel, targetLevel, tr),
    diagnosis,
    sevenDayFocus,
    priorityFocus: sevenDayFocus,
    isSupplementTrigger: tier === 0 && code === 'listening' && canSupplement,
    action: {
      label: actionLabel,
      to: actionUrl,
    },
  };
}

const TIER_PRIORITY_ORDER = Object.freeze({ 1: 0, 2: 1, 3: 2, 4: 3, 0: 4, 5: 5 });

/**
 * Full multi-dimensional diagnostic report for a single Placement Test attempt.
 */
export function diagnosePlacement(raw = {}, options = {}) {
  const tr = options?.tr || defaultTr;
  const trf = options?.trf || defaultTrf;
  const i18n = { tr, trf };

  const input = normalizePlacementInput(raw, { ...options, tr, trf });
  const partialNotice = buildPartialNotice(input, i18n);
  const gradedArchetype = detectGradedArchetype(input, i18n);

  const archetype = partialNotice
    ? {
        code: 'P01',
        id: 'partial_assessment',
        tone: 'warning',
        label: tr('Đánh giá chưa trọn vẹn'),
        title: trf('Hoàn tất {0} kỹ năng — còn {1} chưa đánh giá', {
          0: input.evaluatedSkills.length,
          1: partialNotice.missingSkillLabels.join(', ') || tr('Nghe hiểu'),
        }),
        summary: gradedArchetype.summary,
        recommendation: gradedArchetype.recommendation,
        recommendUpgradeLevel: gradedArchetype.recommendUpgradeLevel,
      }
    : gradedArchetype;

  const crossSkill = buildCrossSkillDiagnosis(input, i18n);
  const pacing = buildPacingDiagnosis(input, i18n);

  const skillDiagnostics = CORE_SKILL_ORDER.map((k) => input.skills[k])
    .filter((s) => s.evaluated || s.skillKey === 'listening' || partialNotice?.missingSkillCodes.includes(s.skillKey))
    .map((s) => buildSkillDiagnosticCard(s, input, partialNotice, { ...options, tr, trf }))
    .sort((a, b) => {
      const pa = TIER_PRIORITY_ORDER[a.tier] ?? 9;
      const pb = TIER_PRIORITY_ORDER[b.tier] ?? 9;
      if (pa !== pb) return pa - pb;
      return (a.overallPct ?? 999) - (b.overallPct ?? 999);
    });

  return {
    input,
    partialNotice,
    archetype,
    gradedArchetype,
    crossSkill,
    pacing,
    skillDiagnostics,
  };
}

/**
 * Compare two placement attempts across all 6 diagnostic cases (C01–C06).
 */
export function comparePlacementDiagnostics(firstRaw = {}, secondRaw = {}, options = {}) {
  const tr = options?.tr || defaultTr;
  const trf = options?.trf || defaultTrf;

  const first = normalizePlacementInput(firstRaw, { ...options, tr, trf });
  const second = normalizePlacementInput(secondRaw, { ...options, tr, trf });

  const firstLevelsKey = first.levels.join('|');
  const secondLevelsKey = second.levels.join('|');
  const overlappingLevels = first.levels.filter((l) => second.levels.includes(l));
  const levelsDisjoint =
    first.levels.length > 0 && second.levels.length > 0 && overlappingLevels.length === 0;

  const firstEvalKeys = first.evaluatedSkills.map((s) => s.skillKey);
  const secondEvalKeys = second.evaluatedSkills.map((s) => s.skillKey);
  const commonSkillKeys = firstEvalKeys.filter((k) => secondEvalKeys.includes(k));

  const hasScopeDifference =
    firstLevelsKey !== secondLevelsKey ||
    firstEvalKeys.join('|') !== secondEvalKeys.join('|');

  if (commonSkillKeys.length === 0 || levelsDisjoint) {
    const scopeNotice = tr(
      'Kết quả hai lần thi có phạm vi cấp độ hoặc nhóm kỹ năng khác nhau — không thể đối chiếu trực tiếp tỷ lệ đúng tổng.',
    );
    return {
      code: 'C06',
      id: 'different_scope',
      tone: 'warning',
      badgeLabel: tr('Khác hệ quy chiếu'),
      hasScopeDifference: true,
      scopeNotice,
      overallDelta: null,
      commonSkills: [],
      weakestFirstSkill: null,
      mostImprovedSkill: null,
      mostDeclinedSkill: null,
      headline: trf('Hai lần đánh giá khác phạm vi ({0} vs {1})', {
        0: first.targetLevel || tr('Lần 1'),
        1: second.targetLevel || tr('Lần 2'),
      }),
      detail: scopeNotice,
      recommendation: tr(
        'Hãy lấy kết quả lần gần nhất làm chuẩn chính cho lộ trình hiện tại, hoặc thực hiện bài đánh giá bổ sung cùng cấp độ để so sánh chính xác.',
      ),
    };
  }

  // Compare on overlapping levels when available (so adding a new level or missing a skill compares fairly!)
  const commonSkills = commonSkillKeys.map((k) => {
    const s1 = first.skills[k];
    const s2 = second.skills[k];
    const sharedSkillLevels = overlappingLevels.filter(
      (lvl) => s1.byLevel[lvl] != null && s2.byLevel[lvl] != null,
    );

    let firstPct;
    let secondPct;
    if (sharedSkillLevels.length > 0) {
      firstPct = round1(
        sharedSkillLevels.reduce((acc, lvl) => acc + s1.byLevel[lvl], 0) / sharedSkillLevels.length,
      );
      secondPct = round1(
        sharedSkillLevels.reduce((acc, lvl) => acc + s2.byLevel[lvl], 0) / sharedSkillLevels.length,
      );
    } else {
      firstPct = s1.overallPct ?? 0;
      secondPct = s2.overallPct ?? 0;
    }
    return {
      skillKey: k,
      skillLabel: s2.skillLabel,
      firstPct,
      secondPct,
      delta: round1(secondPct - firstPct),
    };
  });

  const avgFirst = commonSkills.reduce((sum, c) => sum + c.firstPct, 0) / commonSkills.length;
  const avgSecond = commonSkills.reduce((sum, c) => sum + c.secondPct, 0) / commonSkills.length;
  const overallDelta = round1(avgSecond - avgFirst);

  const sortedByDeltaDesc = [...commonSkills].sort((a, b) => b.delta - a.delta);
  const sortedByFirstAsc = [...commonSkills].sort((a, b) => a.firstPct - b.firstPct);

  const mostImprovedSkill = sortedByDeltaDesc[0];
  const mostDeclinedSkill = sortedByDeltaDesc[sortedByDeltaDesc.length - 1];
  const weakestFirstSkill = sortedByFirstAsc[0];

  const scopeNotice = hasScopeDifference
    ? tr(
        'Kết quả hai lần có khác biệt về phạm vi câu hỏi/cấp độ — bảng phân tích dưới đây chỉ so sánh trực tiếp trên các kỹ năng trùng khớp.',
      )
    : null;

  const hasBigGain = commonSkills.some((c) => c.delta >= 15);
  const hasBigDrop = commonSkills.some((c) => c.delta <= -10);

  // C03: Skill trade-off
  if (hasBigGain && hasBigDrop) {
    return {
      code: 'C03',
      id: 'skill_tradeoff',
      tone: 'warning',
      badgeLabel: tr('Đánh đổi kỹ năng'),
      hasScopeDifference,
      scopeNotice,
      overallDelta,
      commonSkills,
      weakestFirstSkill,
      mostImprovedSkill,
      mostDeclinedSkill,
      headline: trf('{0} tăng +{1}% nhưng {2} giảm {3}%', {
        0: mostImprovedSkill.skillLabel,
        1: roundInt(mostImprovedSkill.delta),
        2: mostDeclinedSkill.skillLabel,
        3: roundInt(mostDeclinedSkill.delta),
      }),
      detail: trf(
        'Bạn đã dồn lực rất tốt để kéo {0} lên {1}%, nhưng đồng thời {2} tụt xuống còn {3}% do thiếu thời gian ôn lặp lại.',
        {
          0: mostImprovedSkill.skillLabel,
          1: roundInt(mostImprovedSkill.secondPct),
          2: mostDeclinedSkill.skillLabel,
          3: roundInt(mostDeclinedSkill.secondPct),
        },
      ),
      recommendation: trf(
        'Kết hợp ôn duy trì kỹ năng {0} qua Ôn tập SRS song song với kỹ năng đang tập trung để tránh quên kiến thức cũ.',
        { 0: mostDeclinedSkill.skillLabel },
      ),
    };
  }

  // C01: Breakthrough across majority of common skills (>= half gained >= 15, none <= -10)
  const improvedCount = commonSkills.filter((c) => c.delta >= 15).length;
  if (improvedCount >= Math.ceil(commonSkills.length / 2) && !hasBigDrop) {
    return {
      code: 'C01',
      id: 'breakthrough',
      tone: 'success',
      badgeLabel: tr('Bứt phá toàn diện'),
      hasScopeDifference,
      scopeNotice,
      overallDelta,
      commonSkills,
      weakestFirstSkill,
      mostImprovedSkill,
      mostDeclinedSkill,
      headline: trf('{0} tăng +{1}%, tiến bộ vượt bậc', {
        0: mostImprovedSkill.skillLabel,
        1: roundInt(mostImprovedSkill.delta),
      }),
      detail: trf(
        'Trên các kỹ năng trùng khớp, điểm trung bình tăng +{0}% — phần lớn các mảng đều bật rõ rệt so với lần đầu.',
        { 0: roundInt(overallDelta) },
      ),
      recommendation: tr(
        'Phương pháp ôn hiện tại đang phát huy hiệu quả cao — hãy tiếp tục giữ nhịp học và mở khóa nội dung nâng cao hơn.',
      ),
    };
  }

  // C02: Weakest skill from attempt 1 improved >= 15%
  if (weakestFirstSkill && weakestFirstSkill.firstPct < 60 && weakestFirstSkill.delta >= 15) {
    return {
      code: 'C02',
      id: 'weakness_fixed',
      tone: 'success',
      badgeLabel: tr('Cải thiện đúng điểm yếu'),
      hasScopeDifference,
      scopeNotice,
      overallDelta,
      commonSkills,
      weakestFirstSkill,
      mostImprovedSkill,
      mostDeclinedSkill,
      headline: trf('{0} bật từ {1}% lên {2}% (+{3}%)', {
        0: weakestFirstSkill.skillLabel,
        1: roundInt(weakestFirstSkill.firstPct),
        2: roundInt(weakestFirstSkill.secondPct),
        3: roundInt(weakestFirstSkill.delta),
      }),
      detail: trf(
        'Kỹ năng yếu nhất ở lần 1 ({0}) đã cải thiện đáng kể +{1}%, khẳng định chiến lược tập trung vá lỗ hổng đang đi đúng hướng.',
        { 0: weakestFirstSkill.skillLabel, 1: roundInt(weakestFirstSkill.delta) },
      ),
      recommendation: tr(
        'Tiếp tục củng cố vững kỹ năng này trên Lộ trình học trước khi phân bổ đều sang các kỹ năng còn lại.',
      ),
    };
  }

  // C05: Regression (overall <= -10 or any skill <= -10)
  if (overallDelta <= -10 || (mostDeclinedSkill && mostDeclinedSkill.delta <= -10)) {
    const timeDroppedSignificantly =
      first.timeSpentMinutes > 0 &&
      second.timeSpentMinutes > 0 &&
      second.timeSpentMinutes < first.timeSpentMinutes * 0.65;

    return {
      code: 'C05',
      id: 'regression',
      tone: 'danger',
      badgeLabel: tr('Có dấu hiệu giảm phong độ'),
      hasScopeDifference,
      scopeNotice,
      overallDelta,
      commonSkills,
      weakestFirstSkill,
      mostImprovedSkill,
      mostDeclinedSkill,
      headline: trf('{0} giảm {1}% so với lần trước', {
        0: mostDeclinedSkill.skillLabel,
        1: roundInt(Math.abs(mostDeclinedSkill.delta)),
      }),
      detail: timeDroppedSignificantly
        ? trf(
            'Điểm giảm ở {0} đi kèm thời gian làm bài ngắn hơn ({1} phút so với {2} phút ở lần 1) — cần lưu ý phân bổ đủ thời gian đọc kỹ đề và rà soát lại kiến thức.',
            { 0: mostDeclinedSkill.skillLabel, 1: second.timeSpentMinutes, 2: first.timeSpentMinutes },
          )
        : trf(
            'Tỷ lệ đúng ở {0} giảm từ {1}% xuống {2}% — cần rà soát lại các chủ điểm nền tảng bị sai và tăng cường ôn tập lặp lại.',
            { 0: mostDeclinedSkill.skillLabel, 1: roundInt(mostDeclinedSkill.firstPct), 2: roundInt(mostDeclinedSkill.secondPct) },
          ),
      recommendation: tr(
        'Ưu tiên duy trì Ôn tập SRS và xem lại kỹ các nhóm câu sai trước khi thực hiện lượt đánh giá tiếp theo.',
      ),
    };
  }

  // C04: Plateau / modest change
  const isFlatBand = Math.abs(overallDelta) <= 5;
  return {
    code: 'C04',
    id: 'plateau',
    tone: 'info',
    badgeLabel: isFlatBand ? tr('Đang chững nhịp') : tr('Tiến triển nhẹ'),
    hasScopeDifference,
    scopeNotice,
    overallDelta,
    commonSkills,
    weakestFirstSkill,
    mostImprovedSkill,
    mostDeclinedSkill,
    headline: isFlatBand
      ? trf('Mặt bằng điểm giữ quanh mức cũ ({0}%)', {
          0: overallDelta > 0 ? `+${roundInt(overallDelta)}` : roundInt(overallDelta),
        })
      : trf('Tăng nhẹ +{0}% trên các kỹ năng trùng khớp', { 0: roundInt(overallDelta) }),
    detail: isFlatBand
      ? tr('Kết quả hai lần nằm sát nhau trong biên độ [-5%, +5%] — kiến thức giữ ổn định nhưng chưa có cú bật rõ rệt.')
      : trf('{0} nhích thêm +{1}%, cho thấy tiến bộ ổn định nhưng cần tăng cường độ thực hành ngữ cảnh để bứt phá mạnh hơn.', {
          0: mostImprovedSkill.skillLabel,
          1: roundInt(mostImprovedSkill.delta),
        }),
    recommendation: tr(
      'Thử đổi phương pháp học: tăng bài Đọc/Nghe thực tế kết hợp lưu các câu hay sai vào Sổ tay cá nhân.',
    ),
  };
}
