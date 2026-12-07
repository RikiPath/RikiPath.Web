// Multi-dimensional diagnostic engine for Learner Course Competency & End-of-Course Final Assessment.
// Consumes MentorLearnerSkillProfileResponse without inventing missing data or mixing homework 0–10 with exam 0–100%.
// Zero React/JSX/@ alias imports so Node (`node --test`) can execute directly.

import {
  CORE_SKILL_ORDER,
  diagnosePlacement,
  resolveSkillDiagnosticTier,
} from './placementDiagnosticEngine.js';

const NEXT_LEVEL_MAP = Object.freeze({
  N5: 'N4',
  N4: 'N3',
  N3: 'N2',
  N2: 'N1',
});

const defaultTr = (s) => s;
const defaultTrf = (tpl, vars = {}) => String(tpl ?? '').replace(/\{(\d+)\}/g, (_, k) => String(vars[k] ?? ''));

function roundInt(n) {
  return Math.round(Number(n) || 0);
}

function pickNum(v) {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function normalizeLevel(raw) {
  const m = String(raw ?? '').trim().toUpperCase().match(/^N[1-5]$/);
  return m ? m[0] : null;
}

function getSkillLabel(code, tr = defaultTr) {
  const c = String(code ?? '').trim().toLowerCase();
  if (c === 'vocabulary') return tr('Từ vựng');
  if (c === 'grammar') return tr('Ngữ pháp');
  if (c === 'reading') return tr('Đọc hiểu');
  if (c === 'listening') return tr('Nghe hiểu');
  return tr('Kỹ năng');
}

function buildFinalSkillAction(skillCode, levelCode, tier, i18n = {}) {
  const tr = i18n?.tr || defaultTr;
  const trf = i18n?.trf || defaultTrf;
  const c = String(skillCode ?? '').trim().toLowerCase();
  const lvl = levelCode || 'N5';
  const category = CORE_SKILL_ORDER.includes(c) ? c : 'vocabulary';
  if (tier >= 5) {
    return {
      label: trf('Thử sức luyện đề {0}', { 0: lvl }),
      to: '/practice-sets/',
    };
  }
  return {
    label: trf('Ôn {0} {1} ngay', { 0: getSkillLabel(c, tr), 1: lvl }),
    to: `/lessons/?category=${encodeURIComponent(category)}&level=${encodeURIComponent(lvl)}`,
  };
}

function buildPostCourseSkillCard(row, levelCode, isComparable, i18n) {
  const { tr, trf } = i18n;
  const code = row.skillCode;
  const label = getSkillLabel(code, tr);
  const currentPct = row.currentScorePercent;
  const baselinePct = row.baselineScorePercent;
  const deltaPct = row.deltaPercent;
  const assessed = currentPct != null;

  const tierInfo = resolveSkillDiagnosticTier(
    { targetPct: currentPct, evaluated: assessed },
    { tr },
  );
  const cPct = roundInt(currentPct ?? 0);
  const bPct = roundInt(baselinePct ?? 0);
  const dPct = roundInt(deltaPct ?? 0);
  const lvl = levelCode || 'N5';

  let scoreSummary;
  if (!assessed) {
    scoreSummary = tr('Chưa đánh giá');
  } else if (isComparable && baselinePct != null && deltaPct != null) {
    const sign = dPct > 0 ? `+${dPct}%` : `${dPct}%`;
    scoreSummary = `${bPct}% → ${cPct}% (${sign})`;
  } else if (row.currentTotalCount > 0) {
    scoreSummary = `${cPct}% (${row.currentCorrectCount}/${row.currentTotalCount})`;
  } else {
    scoreSummary = `${cPct}%`;
  }

  let diagnosis;
  let focusBullets;

  if (!assessed) {
    diagnosis = trf('Chưa có đủ dữ liệu câu hỏi {0} trong bài cuối khóa để đánh giá chính xác.', { 0: label });
    focusBullets = [
      trf('Thực hành thêm bài luyện {0} trình độ {1} trong mục Khám phá bài học để tự kiểm tra kiến thức.', { 0: label, 1: lvl }),
      tr('Kiểm tra lại mục ghi chú kiến thức còn thiếu của kỹ năng này trên lớp.'),
    ];
  } else if (tierInfo.tier <= 1) {
    diagnosis = isComparable && deltaPct != null && deltaPct < 0
      ? trf('{0} cuối khóa đạt {1}% (giảm {2}% so với đầu vào) — cần củng cố lại nền tảng {3} trước khi kết thúc ôn tập.', {
          0: label,
          1: cPct,
          2: Math.abs(dPct),
          3: lvl,
        })
      : trf('{0} mới đạt {1}% ở bài cuối khóa {2} — còn thấp hơn ngưỡng an toàn 60%, dễ ảnh hưởng kết quả JLPT.', {
          0: label,
          1: cPct,
          2: lvl,
        });
    focusBullets =
      code === 'vocabulary'
        ? [
            trf('Ôn lại toàn bộ từ cốt lõi và Hán tự trọng tâm của khóa {0} qua hoạt động lật thẻ và Ôn tập SRS.', { 0: lvl }),
            tr('Nhóm các từ vừa làm sai vào Sổ tay cá nhân để ưu tiên ôn tập lặp lại.'),
          ]
        : code === 'grammar'
          ? [
              trf('Hệ thống lại nhóm trợ từ, chia thể và các mẫu câu lõi của lớp {0}.', { 0: lvl }),
              tr('Đọc kỹ nhận xét bài tập về nhà của giáo viên để sửa các lỗi nối câu hay lặp.'),
            ]
          : code === 'reading'
            ? [
                trf('Bắt đầu lại với các đoạn văn ngắn cấp {0} ở giao diện chia đôi màn hình, tập tách cụm chủ – vị trước khi chọn đáp án.', { 0: lvl }),
                tr('Rèn kỹ năng tìm dẫn chứng trực tiếp trên đoạn văn để tránh suy diễn ngoài bài.'),
              ]
            : [
                trf('Nghe lại các đoạn hội thoại ngắn của khóa {0} và đối chiếu bản lời thoại.', { 0: lvl }),
                tr('Luyện nắm bắt các từ khóa chính (ai – làm gì – lúc nào) trước khi chọn đáp án.'),
              ];
  } else if (tierInfo.tier <= 2) {
    diagnosis = isComparable && deltaPct != null && deltaPct >= 10
      ? trf('{0} đã tăng +{1}% lên {2}%, có tiến bộ rõ nhưng vẫn cần đẩy qua mốc 60% để yên tâm trước kỳ thi.', {
          0: label,
          1: dPct,
          2: cPct,
        })
      : trf('{0} đang đạt {1}% ở cuối khóa {2} — nắm được phần quen thuộc nhưng dễ nhầm ở câu hỏi chi tiết và phân loại.', {
          0: label,
          1: cPct,
          2: lvl,
        });
    focusBullets =
      code === 'vocabulary'
        ? [
            trf('Ôn chắc nhóm từ đồng nghĩa và dễ nhầm nghĩa trong giáo trình {0}.', { 0: lvl }),
            tr('Học từ đi kèm theo cụm từ và trợ từ tự nhiên thay vì học từ đơn lẻ.'),
          ]
        : code === 'grammar'
          ? [
              trf('Làm bài tập chọn mẫu câu phù hợp ngữ cảnh và sắp xếp trật tự câu ở trình độ {0}.', { 0: lvl }),
              tr('Lưu các cấu trúc dễ nhầm sau khóa học vào Sổ tay cá nhân để ôn tập lại.'),
            ]
          : code === 'reading'
            ? [
                trf('Thực hành bài đọc hiểu chia đôi màn hình và hạn chế dùng bản dịch ở mức {0}.', { 0: lvl }),
                tr('Chú ý từ nối chuyển ý và câu phủ định cuối đoạn để không mất điểm đáng tiếc.'),
              ]
            : [
                trf('Nghe tốc độ chuẩn các bài hội thoại tình huống thực tế của cấp {0}.', { 0: lvl }),
                tr('Tập trung nghe kỹ phần đính chính thông tin ở nửa sau hội thoại.'),
              ];
  } else if (tierInfo.tier === 4) {
    diagnosis = isComparable && deltaPct != null && deltaPct >= 15
      ? trf('{0} tăng +{1}% từ {2}% lên {3}% sau khóa học — đã vượt mốc đạt ngưỡng một cách thuyết phục.', {
          0: label,
          1: dPct,
          2: bPct,
          3: cPct,
        })
      : trf('{0} đạt {1}% — nền sau khóa học đã qua ngưỡng 60%, có thể tiếp tục nâng lên mức 80%+ qua Bộ đề luyện tập.', {
          0: label,
          1: cPct,
        });
    focusBullets = [
      trf('Thực hành các đề {0} theo kỹ năng {1} có giới hạn thời gian trong Bộ đề luyện tập để hướng tới mốc 80%.', { 0: lvl, 1: label }),
      tr('Rà lại riêng các câu còn phân vân giữa các phương án gần giống nhau.'),
    ];
  } else {
    diagnosis = isComparable && deltaPct != null
      ? trf('{0} đạt mức vững vàng {1}% ({2}{3}% so với đầu vào) — kỹ năng nổi bật sau khóa học.', {
          0: label,
          1: cPct,
          2: dPct > 0 ? '+' : '',
          3: dPct,
        })
      : trf('{0} đạt mức vững vàng {1}% sau khóa học — giữ phong độ ổn định.', { 0: label, 1: cPct });
    focusBullets = [
      tr('Duy trì Ôn tập SRS định kỳ để giữ độ chính xác cho kỳ thi thật.'),
      trf('Dành thêm sự ưu tiên cho các kỹ năng còn thấp hơn ở cấp {0}.', { 0: lvl }),
    ];
  }

  return {
    skillKey: code,
    skillLabel: label,
    tier: tierInfo.tier,
    tierKey: tierInfo.key,
    tone: tierInfo.tone,
    statusLabel: tierInfo.label,
    scoreSummary,
    currentPct,
    baselinePct,
    deltaPct,
    diagnosis,
    focusBullets,
    action: buildFinalSkillAction(code, lvl, tierInfo.tier, i18n),
  };
}

function buildProcessCorrelation(profile, finalOverall, passThreshold, inClass, postCourseSupport, i18n) {
  const { tr, trf } = i18n;
  const hasStarted = Boolean(inClass?.hasClassStarted);
  const marked = Number(inClass?.attendanceMarkedCount ?? 0);
  const present = Number(inClass?.attendancePresentCount ?? 0);
  const attendanceRate = pickNum(inClass?.attendanceRatePercent) ?? (marked > 0 ? roundInt((present * 100) / marked) : null);

  const assignedHw = Number(inClass?.homeworkStats?.assignedCount ?? postCourseSupport?.assignedHomeworkCount ?? 0);
  const submittedHw = Number(inClass?.homeworkStats?.submittedCount ?? postCourseSupport?.submittedHomeworkCount ?? 0);
  const hwSubmitRate =
    pickNum(postCourseSupport?.submittedHomeworkPercent) ??
    (assignedHw > 0 ? roundInt((submittedHw * 100) / assignedHw) : null);
  const hwAvg10 = pickNum(inClass?.averageHomeworkScore10);
  const timeline = Array.isArray(inClass?.homeworkScoreTimeline)
    ? inClass.homeworkScoreTimeline.filter((p) => pickNum(p?.score10) != null)
    : [];
  const firstHw = timeline.length >= 2 ? Number(timeline[0].score10) : null;
  const lastHw = timeline.length >= 2 ? Number(timeline[timeline.length - 1].score10) : null;

  const quizzes = inClass?.quizzes || null;
  const quizResults = Array.isArray(quizzes?.results) ? quizzes.results : [];
  const quizAvgPct = pickNum(quizzes?.averageScorePercent);

  if (!hasStarted && marked === 0 && assignedHw === 0 && quizResults.length === 0) {
    return null;
  }

  const metricsParts = [];
  if (marked > 0 && attendanceRate != null) {
    metricsParts.push(trf('Chuyên cần {0}/{1} buổi ({2}%)', { 0: present, 1: marked, 2: roundInt(attendanceRate) }));
  }
  if (assignedHw > 0) {
    metricsParts.push(trf('Bài tập {0}/{1} bài', { 0: submittedHw, 1: assignedHw }));
  }
  if (hwAvg10 != null) {
    metricsParts.push(
      firstHw != null && lastHw != null && lastHw - firstHw >= 1.0
        ? trf('Điểm bài tập {0} → {1}/10 (TB {2}/10)', { 0: firstHw.toFixed(1), 1: lastHw.toFixed(1), 2: hwAvg10.toFixed(1) })
        : trf('Điểm bài tập TB {0}/10', { 0: hwAvg10.toFixed(1) }),
    );
  }
  if (quizAvgPct != null) {
    metricsParts.push(trf('Kiểm tra trong lớp TB {0}%', { 0: roundInt(quizAvgPct) }));
  }

  const summaryLine = metricsParts.join(' · ');
  const highEffort =
    (attendanceRate != null && attendanceRate >= 80) ||
    (hwSubmitRate != null && hwSubmitRate >= 80) ||
    postCourseSupport?.meetsHomeworkThreshold === true ||
    (hwAvg10 != null && hwAvg10 >= 7.0);

  // Rule 1: High effort in-class yet Final < passThreshold (or far below quiz avg)
  if (
    finalOverall != null &&
    (finalOverall < passThreshold || (quizAvgPct != null && quizAvgPct - finalOverall >= 15)) &&
    highEffort
  ) {
    return {
      patternId: 'exam_pressure_gap',
      tone: 'orange',
      title: tr('Làm bài tập đều nhưng bị giảm hiệu quả khi ghép đề cuối khóa'),
      metricsSummary: summaryLine,
      explanation: tr(
        'Quá trình học trên lớp của bạn rất tích cực, nhưng điểm cuối khóa chưa phản ánh hết công sức bỏ ra — thường do bài tập theo từng buổi chỉ kiểm tra từng chủ điểm riêng lẻ, còn đề cuối khóa trộn nhiều kỹ năng dưới áp lực thời gian.',
      ),
      advice: tr('Giai đoạn sau khóa nên chuyển từ ôn lẻ từng bài sang luyện các đề hỗn hợp bấm giờ để giữ nhịp xử lý câu hỏi.'),
    };
  }

  // Rule 2: Weakest in-class quiz skill recovered on final assessment
  if (quizResults.length > 0 && Array.isArray(profile?.finalAssessment?.skills)) {
    const latestQuiz = quizResults[quizResults.length - 1];
    const weakestQuizSkill = [...(latestQuiz?.skills || [])].sort(
      (a, b) => Number(a.scorePercent ?? 100) - Number(b.scorePercent ?? 100),
    )[0];
    if (weakestQuizSkill && Number(weakestQuizSkill.scorePercent) < 60) {
      const matchingFinal = profile.finalAssessment.skills.find(
        (fs) => String(fs.skillCode).toLowerCase() === String(weakestQuizSkill.skillCode).toLowerCase(),
      );
      if (matchingFinal && Number(matchingFinal.scorePercent) >= 65) {
        return {
          patternId: 'quiz_weakness_resolved',
          tone: 'success',
          title: tr('Kịp thời khắc phục điểm yếu từng lộ ra trong khóa học'),
          metricsSummary: summaryLine,
          explanation: trf(
            '{0} từng chỉ đạt {1}% ở bài kiểm tra trong lớp nhưng đã bật lên {2}% ở bài đánh giá cuối khóa — cho thấy việc tập trung ôn phần yếu ở cuối khóa đã phát huy tác dụng.',
            {
              0: getSkillLabel(matchingFinal.skillCode, tr),
              1: roundInt(weakestQuizSkill.scorePercent),
              2: roundInt(matchingFinal.scorePercent),
            },
          ),
          advice: tr('Tiếp tục áp dụng cách ôn khoanh vùng từng điểm yếu như vừa rồi khi luyện đề JLPT.'),
        };
      }
    }
  }

  // Rule 3: Consistent effort + positive final >= passThreshold
  if (finalOverall != null && finalOverall >= passThreshold && highEffort) {
    return {
      patternId: 'consistent_growth',
      tone: 'success',
      title: tr('Kỷ luật học trên lớp chuyển hóa thành kết quả thực tế'),
      metricsSummary: summaryLine,
      explanation:
        firstHw != null && lastHw != null && lastHw - firstHw >= 1.0
          ? trf(
              'Sự chuyên cần và đà tiến bộ rõ qua các bài tập về nhà ({0} → {1}/10) đã phản ánh trực tiếp vào kết quả đạt chuẩn ở bài đánh giá cuối khóa.',
              { 0: firstHw.toFixed(1), 1: lastHw.toFixed(1) },
            )
          : tr('Việc đi học đều và hoàn thành tốt bài tập trong khóa giúp nền kiến thức của bạn chuyển hóa chắc chắn sang kết quả cuối khóa.'),
      advice: tr('Giữ thói quen học tập đều đặn trên Lộ trình học ở chặng ôn thi tiếp theo.'),
    };
  }

  // Rule 4: Incomplete attendance / homework alongside weak final
  if (
    finalOverall != null &&
    finalOverall < passThreshold &&
    ((hwSubmitRate != null && hwSubmitRate < 70) || (attendanceRate != null && attendanceRate < 75))
  ) {
    return {
      patternId: 'practice_gap_impact',
      tone: 'warning',
      title: tr('Khoảng trống luyện tập trong khóa ảnh hưởng trực tiếp tới kết quả cuối'),
      metricsSummary: summaryLine,
      explanation: tr(
        'Tỷ lệ tham gia buổi học hoặc hoàn thành bài tập chưa cao khiến một số điểm kiến thức chưa được rèn qua thực hành trước khi làm bài đánh giá cuối khóa.',
      ),
      advice: tr('Hãy hoàn thành bù các phần bài tập trọng tâm và xem lại nhận xét của giáo viên ở tab "Trong khóa học".'),
    };
  }

  return {
    patternId: 'steady_process',
    tone: 'info',
    title: tr('Đối chiếu dữ liệu quá trình học trên lớp'),
    metricsSummary: summaryLine,
    explanation: tr('Các số liệu chuyên cần, bài tập về nhà và kiểm tra định kỳ được tổng hợp tách biệt với thang điểm cuối khóa để bạn theo dõi đúng tiến độ thực.'),
    advice: tr('Kết hợp xem lại nhận xét chi tiết của giáo viên ở từng bài tập để rút kinh nghiệm cho giai đoạn ôn tập tiếp theo.'),
  };
}

/**
 * Full multi-dimensional diagnostic report for Learner's Completed End-of-Course Final Assessment.
 * Returns null if the final assessment is not completed yet.
 */
export function diagnoseCourseFinalAssessment(profile = {}, options = {}) {
  const tr = options?.tr || defaultTr;
  const trf = options?.trf || defaultTrf;
  const i18n = { tr, trf };

  const finalAssessment = profile?.finalAssessment || null;
  const comparison = profile?.comparison || null;
  if (!finalAssessment || finalAssessment.availability !== 'Completed') {
    return null;
  }

  const levelCode =
    normalizeLevel(finalAssessment.levelCode) ||
    normalizeLevel(profile?.cohortContext?.targetLevelCode) ||
    normalizeLevel(comparison?.targetLevelCode) ||
    normalizeLevel(profile?.baselinePlacement?.targetLevelCode) ||
    'N5';
  const passThreshold = pickNum(finalAssessment.passThresholdPercent) ?? 60;
  const isComparable = Boolean(comparison?.isComparable);

  const finalOverallPct =
    pickNum(finalAssessment.overallScorePercent) ??
    (isComparable ? pickNum(comparison?.currentOverallPercent) : null);
  const baselineOverallPct = isComparable ? pickNum(comparison?.baselineOverallPercent) : null;
  const overallDeltaPct = isComparable ? pickNum(comparison?.overallDeltaPercent) : null;

  // Build canonical skill list across Final & Comparison
  const compBySkill = new Map(
    (comparison?.skillComparisons || []).map((s) => [String(s.skillCode).toLowerCase(), s]),
  );
  const finalBySkill = new Map(
    (finalAssessment.skills || []).map((s) => [String(s.skillCode).toLowerCase(), s]),
  );

  const rows = [];
  for (const code of CORE_SKILL_ORDER) {
    const f = finalBySkill.get(code);
    const c = compBySkill.get(code);
    if (!f && !c) continue;
    const currentScorePercent = pickNum(c?.currentScorePercent ?? f?.scorePercent);
    const baselineScorePercent = isComparable ? pickNum(c?.baselineScorePercent) : null;
    const deltaPercent = isComparable ? pickNum(c?.deltaPercent) : null;
    rows.push({
      skillCode: code,
      currentScorePercent,
      baselineScorePercent,
      deltaPercent,
      currentCorrectCount: f?.correctCount ?? c?.currentCorrectCount ?? 0,
      currentTotalCount: f?.totalCount ?? c?.currentTotalCount ?? 0,
      baselineCorrectCount: c?.baselineCorrectCount ?? 0,
      baselineTotalCount: c?.baselineTotalCount ?? 0,
    });
  }

  const assessedRows = rows.filter((r) => r.currentScorePercent != null);
  const laggingBelow60 = assessedRows.filter((r) => r.currentScorePercent < passThreshold);
  const sortedByCurrent = [...assessedRows].sort(
    (a, b) => a.currentScorePercent - b.currentScorePercent,
  );
  const weakestRow = sortedByCurrent[0] || null;

  const inClass = profile?.inClassCompetency || null;
  const postCourseSupport = profile?.postCourseSupport || null;
  const attendanceRate = pickNum(inClass?.attendanceRatePercent);
  const hwSubmitRate =
    pickNum(postCourseSupport?.submittedHomeworkPercent) ??
    (Number(inClass?.homeworkStats?.assignedCount) > 0
      ? roundInt((Number(inClass.homeworkStats.submittedCount) * 100) / Number(inClass.homeworkStats.assignedCount))
      : null);
  const hwAvg10 = pickNum(inClass?.averageHomeworkScore10);
  const highEffort =
    (attendanceRate != null && attendanceRate >= 80) ||
    (hwSubmitRate != null && hwSubmitRate >= 80) ||
    postCourseSupport?.meetsHomeworkThreshold === true ||
    (hwAvg10 != null && hwAvg10 >= 7.0);

  const nextLevel = NEXT_LEVEL_MAP[levelCode] || null;

  // Axis 1: Outcome Archetype (F01–F07)
  let outcome;
  if (!isComparable) {
    const passed = (finalOverallPct ?? 0) >= passThreshold;
    outcome = {
      code: 'F07',
      id: 'standalone_final',
      tone: passed ? 'success' : 'warning',
      badgeLabel: passed ? tr('Đạt chuẩn cuối khóa') : tr('Chưa đạt ngưỡng cuối khóa'),
      headline: trf('Kết quả đánh giá cuối khóa đạt {0}% (cấp {1})', {
        0: roundInt(finalOverallPct ?? 0),
        1: levelCode,
      }),
      summary: passed
        ? trf(
            'Bài cuối khóa đạt {0}% trên ngưỡng {1}% (chưa có bài đầu vào tương đương để so mức tăng, nên hệ thống phân tích trực tiếp theo cấu trúc từng kỹ năng hiện tại).',
            { 0: roundInt(finalOverallPct ?? 0), 1: passThreshold },
          )
        : trf(
            'Bài cuối khóa đạt {0}%, còn dưới mốc {1}%. Trọng tâm ngay lúc này là vá các kỹ năng yếu nhất ở cấp {2}.',
            { 0: roundInt(finalOverallPct ?? 0), 1: passThreshold, 2: levelCode },
          ),
      recommendNextLevel: passed && (finalOverallPct ?? 0) >= 80 ? nextLevel : null,
    };
  } else {
    const hasGain15 = assessedRows.some((r) => (r.deltaPercent ?? 0) >= 15);
    const hasDrop10 = assessedRows.some((r) => (r.deltaPercent ?? 0) <= -10);
    const allAtLeast65 = assessedRows.length > 0 && assessedRows.every((r) => r.currentScorePercent >= 65);
    const mostImproved = comparison?.mostImprovedSkill ? getSkillLabel(comparison.mostImprovedSkill, tr) : null;
    const mostImprovedDelta = pickNum(comparison?.mostImprovedDeltaPercent);

    if ((finalOverallPct ?? 0) >= 80 && allAtLeast65 && !hasDrop10) {
      outcome = {
        code: 'F01',
        id: 'graduated_mastery',
        tone: 'success',
        badgeLabel: tr('Làm chủ xuất sắc mục tiêu khóa học'),
        headline: trf('Đạt {0}% cuối khóa ({1} → {2}%) — sẵn sàng nâng cấp!', {
          0: roundInt(finalOverallPct ?? 0),
          1: roundInt(baselineOverallPct ?? 0),
          2: roundInt(finalOverallPct ?? 0),
        }),
        summary: nextLevel
          ? trf(
              'Bạn đã vượt xa ngưỡng hoàn thành khóa {0} ở tất cả các kỹ năng đều từ 65% trở lên. Đây là thời điểm đẹp để thử sức với đề thi {0} hoặc chuyển tiếp lên {1}.',
              { 0: levelCode, 1: nextLevel },
            )
          : trf('Tất cả kỹ năng cấp {0} đều đạt mức chắc chắn — bạn đã sẵn sàng cho kỳ thi JLPT chính thức.', {
              0: levelCode,
            }),
        recommendNextLevel: nextLevel,
      };
    } else if (hasGain15 && hasDrop10) {
      const gained = [...assessedRows].sort((a, b) => (b.deltaPercent ?? 0) - (a.deltaPercent ?? 0))[0];
      const dropped = [...assessedRows].sort((a, b) => (a.deltaPercent ?? 0) - (b.deltaPercent ?? 0))[0];
      outcome = {
        code: 'F04',
        id: 'skill_tradeoff',
        tone: 'warning',
        badgeLabel: tr('Tiến bộ lệch kỹ năng'),
        headline: trf('{0} bật +{1}% nhưng {2} giảm {3}%', {
          0: getSkillLabel(gained.skillCode, tr),
          1: roundInt(gained.deltaPercent),
          2: getSkillLabel(dropped.skillCode, tr),
          3: roundInt(dropped.deltaPercent),
        }),
        summary: trf(
          'Bạn cải thiện rất rõ ở {0} ({1}%), nhưng do dồn thời gian nhiều cho phần này nên {2} bị hụt lại xuống {3}%. Sau khóa cần ôn bù đúng phần đang sụt.',
          {
            0: getSkillLabel(gained.skillCode, tr),
            1: roundInt(gained.currentScorePercent),
            2: getSkillLabel(dropped.skillCode, tr),
            3: roundInt(dropped.currentScorePercent),
          },
        ),
        recommendNextLevel: null,
      };
    } else if ((finalOverallPct ?? 0) >= passThreshold && laggingBelow60.length > 0 && (overallDeltaPct ?? 0) < 20) {
      const lagNames = laggingBelow60.map((r) => trf('{0} ({1}%)', { 0: getSkillLabel(r.skillCode, tr), 1: roundInt(r.currentScorePercent) })).join(', ');
      outcome = {
        code: 'F03',
        id: 'steady_pass_with_bottleneck',
        tone: 'info',
        badgeLabel: tr('Đạt chuẩn khóa — còn điểm nghẽn đơn lẻ'),
        headline: trf('Đạt tổng {0}% nhưng lưu ý {1} còn dưới 60%', {
          0: roundInt(finalOverallPct ?? 0),
          1: lagNames,
        }),
        summary: trf(
          'Tổng thể bạn đã vượt ngưỡng hoàn thành khóa {0}, nhưng kỹ năng yếu hơn ({1}) nếu đi thi thật có thể kéo tụt điểm thành phần hoặc chạm điểm liệt.',
          { 0: levelCode, 1: lagNames },
        ),
        recommendNextLevel: null,
      };
    } else if ((finalOverallPct ?? 0) >= passThreshold) {
      const deltaStr =
        overallDeltaPct != null
          ? `${overallDeltaPct >= 0 ? '+' : ''}${roundInt(overallDeltaPct)}%`
          : '';
      outcome = {
        code: 'F02',
        id: 'breakthrough_growth',
        tone: 'success',
        badgeLabel: (overallDeltaPct ?? 0) >= 20 ? tr('Bứt phá vượt bậc sau khóa') : tr('Hoàn thành mục tiêu khóa học'),
        headline:
          mostImproved && mostImprovedDelta != null
            ? trf('Tăng {0} ({1}% → {2}%) — nổi bật nhất là {3} (+{4}%)', {
                0: deltaStr,
                1: roundInt(baselineOverallPct ?? 0),
                2: roundInt(finalOverallPct ?? 0),
                3: mostImproved,
                4: roundInt(mostImprovedDelta),
              })
            : trf('Hoàn thành tốt mục tiêu {0} với {1}%', {
                0: levelCode,
                1: roundInt(finalOverallPct ?? 0),
              }),
        summary: weakestRow
          ? trf(
              'Khóa học đã tạo bước nhảy rõ rệt từ {0}% lên {1}%. Giai đoạn kế tiếp, hãy đánh bóng thêm {2} ({3}%) lên trên 80% để vững tâm bước vào kỳ thi.',
              {
                0: roundInt(baselineOverallPct ?? 0),
                1: roundInt(finalOverallPct ?? 0),
                2: getSkillLabel(weakestRow.skillCode, tr),
                3: roundInt(weakestRow.currentScorePercent),
              },
            )
          : tr('Bạn đã hoàn thành tốt chặng học với mức tăng trưởng đồng đều.'),
        recommendNextLevel: null,
      };
    } else if (highEffort) {
      outcome = {
        code: 'F05',
        id: 'effort_vs_exam_gap',
        tone: 'orange',
        badgeLabel: tr('Cần chuyển hóa thực hành thành phản xạ đề'),
        headline: trf('Chuyên cần & bài tập tốt nhưng điểm cuối khóa mới đạt {0}%', {
          0: roundInt(finalOverallPct ?? 0),
        }),
        summary: trf(
          'Nỗ lực bám lớp của bạn rất đáng ghi nhận, nhưng kiến thức từng buổi chưa chuyển kịp thành điểm tổng hợp khi đối mặt đề cuối khóa {0} (còn thiếu {1}% để đạt mốc {2}%).',
          {
            0: levelCode,
            1: roundInt(passThreshold - (finalOverallPct ?? 0)),
            2: passThreshold,
          },
        ),
        recommendNextLevel: null,
      };
    } else {
      outcome = {
        code: 'F06',
        id: 'foundation_unfinished',
        tone: 'danger',
        badgeLabel: tr('Cần lộ trình vá gốc sau khóa học'),
        headline: trf('Kết quả cuối khóa đạt {0}% — cần củng cố cốt lõi {1}', {
          0: roundInt(finalOverallPct ?? 0),
          1: levelCode,
        }),
        summary: weakestRow
          ? trf(
              'Bài đánh giá cuối khóa chỉ ra bạn đang hụt nhiều nhất ở {0} ({1}%). Nên ưu tiên ôn lại đúng các bài nền trong mục Khám phá bài học trước khi chuyển lên cấp độ tiếp theo.',
              { 0: getSkillLabel(weakestRow.skillCode, tr), 1: roundInt(weakestRow.currentScorePercent) },
            )
          : tr('Kết quả hiện chưa đạt ngưỡng 60% — cần ôn hệ thống lại kiến thức cốt lõi trước khi thi thật.'),
        recommendNextLevel: null,
      };
    }
  }

  // Axis 2: Cross-skill root cause analysis via placementDiagnosticEngine
  const placementSkillsInput = {};
  for (const r of rows) {
    if (r.currentScorePercent != null) {
      placementSkillsInput[r.skillCode] = {
        targetPct: r.currentScorePercent,
        overallPct: r.currentScorePercent,
        evaluated: true,
        correctCount: r.currentCorrectCount,
        totalCount: r.currentTotalCount,
      };
    } else {
      placementSkillsInput[r.skillCode] = { evaluated: false };
    }
  }
  const crossSkill = diagnosePlacement(
    { targetLevel: levelCode, skills: placementSkillsInput },
    { tr, trf },
  ).crossSkill;

  // Axis 3: In-course correlation
  const processCorrelation = buildProcessCorrelation(
    profile,
    finalOverallPct,
    passThreshold,
    inClass,
    postCourseSupport,
    i18n,
  );

  // Axis 4: Post-course skill cards
  const unmatchedRows = (comparison?.unmatchedSkills || []).map((gap) => ({
    skillCode: String(gap.skillCode).toLowerCase(),
    currentScorePercent: pickNum(gap.currentScorePercent),
    baselineScorePercent: pickNum(gap.baselineScorePercent),
    deltaPercent: null,
    currentCorrectCount: 0,
    currentTotalCount: 0,
  }));

  const mergedForCards = [...rows];
  for (const u of unmatchedRows) {
    if (!mergedForCards.some((x) => x.skillCode === u.skillCode)) {
      mergedForCards.push(u);
    }
  }

  const TIER_SORT = { 1: 0, 2: 1, 3: 2, 4: 3, 0: 4, 5: 5 };
  const skillDiagnostics = mergedForCards
    .map((r) => buildPostCourseSkillCard(r, levelCode, isComparable, i18n))
    .sort((a, b) => {
      const pa = TIER_SORT[a.tier] ?? 9;
      const pb = TIER_SORT[b.tier] ?? 9;
      if (pa !== pb) return pa - pb;
      return (a.currentPct ?? 999) - (b.currentPct ?? 999);
    });

  return {
    outcome,
    crossSkill,
    processCorrelation,
    skillDiagnostics,
    levelCode,
    finalOverallPct,
    baselineOverallPct,
    overallDeltaPct,
    isComparable,
  };
}

/**
 * Contextual pre-final readiness insight when the final assessment is NOT completed yet
 * (NotOpen, Available, InProgress, PendingSubmission). Never fabricates missing scores.
 */
export function diagnosePreFinalReadiness(profile = {}, options = {}) {
  const tr = options?.tr || defaultTr;
  const trf = options?.trf || defaultTrf;

  const finalAssessment = profile?.finalAssessment || null;
  if (finalAssessment?.availability === 'Completed') {
    return null;
  }

  const baseline = profile?.baselinePlacement || null;
  const inClass = profile?.inClassCompetency || null;
  const hasBaseline = Boolean(baseline && (baseline.skills?.length > 0 || baseline.overallScorePercent != null));
  const hasInClass = Boolean(inClass?.hasClassStarted);

  if (!hasBaseline && !hasInClass) {
    return null;
  }

  const levelCode =
    normalizeLevel(profile?.cohortContext?.targetLevelCode) ||
    normalizeLevel(baseline?.targetLevelCode) ||
    normalizeLevel(finalAssessment?.levelCode) ||
    'N5';

  // Find lowest focus skill from latest quiz or baseline
  const quizResults = Array.isArray(inClass?.quizzes?.results) ? inClass.quizzes.results : [];
  const latestQuiz = quizResults[quizResults.length - 1] || null;
  const weakestQuizSkill = latestQuiz?.skills?.length
    ? [...latestQuiz.skills].sort((a, b) => Number(a.scorePercent) - Number(b.scorePercent))[0]
    : null;

  const assessedBaseline = (baseline?.skills || []).filter(
    (s) => s?.status !== 'Unassessed' && pickNum(s?.scorePercent) != null && Number(s?.totalCount ?? 0) > 0,
  );
  const weakestBaseline = assessedBaseline.length
    ? [...assessedBaseline].sort((a, b) => Number(a.scorePercent) - Number(b.scorePercent))[0]
    : null;

  const focusSkillCode = weakestQuizSkill?.skillCode || weakestBaseline?.skillCode || null;
  const focusSkillScore = weakestQuizSkill?.scorePercent ?? weakestBaseline?.scorePercent ?? null;
  const focusLabel = focusSkillCode ? getSkillLabel(focusSkillCode, tr) : null;

  const quizAvg = pickNum(inClass?.quizzes?.averageScorePercent);
  const hwAvg10 = pickNum(inClass?.averageHomeworkScore10);
  const attendanceRate = pickNum(inClass?.attendanceRatePercent);
  const availability = finalAssessment?.availability || 'NotOpen';

  const bottleneckNote =
    focusLabel && focusSkillScore != null
      ? weakestQuizSkill
        ? trf('Kỹ năng cần lưu ý trước bài cuối khóa: {0} ({1}% ở bài kiểm tra gần nhất).', {
            0: focusLabel,
            1: roundInt(focusSkillScore),
          })
        : trf('Điểm cần bù từ bài đầu vào: {0} ({1}%).', {
            0: focusLabel,
            1: roundInt(focusSkillScore),
          })
      : null;

  if (availability === 'Available' || availability === 'InProgress' || availability === 'PendingSubmission') {
    return {
      code: 'ready_to_take',
      tone: 'brand',
      badgeLabel: tr('Sẵn sàng làm bài cuối khóa'),
      headline: trf('Chuẩn bị bước vào bài đánh giá cuối khóa {0} (mốc đạt 60%)', { 0: levelCode }),
      summary: tr(
        'Bài cuối khóa có cấu trúc tương đồng bài đầu vào để đo mức tiến bộ thực chất của bạn trong suốt lớp học.',
      ),
      bottleneckNote,
      actionBullets: [
        focusLabel
          ? trf('Ôn lại trọng tâm {0} trong Sổ tay cá nhân hoặc bài học liên quan trước khi bắt đầu làm bài.', { 0: focusLabel })
          : trf('Rà lại các mẫu câu và từ vựng cốt lõi của cấp {0} trong Sổ tay cá nhân.', { 0: levelCode }),
        tr('Phân bổ thời gian hợp lý giữa Từ vựng, Ngữ pháp, Đọc hiểu và Nghe hiểu, ưu tiên hoàn thành chắc các câu nền tảng trước khi xử lý câu khó.'),
      ],
    };
  }

  // Class still ongoing (NotOpen) -> summarize current momentum toward the end-of-course threshold
  if ((quizAvg != null && quizAvg >= 70) || (hwAvg10 != null && hwAvg10 >= 7.5 && (attendanceRate ?? 100) >= 80)) {
    return {
      code: 'strong_momentum',
      tone: 'success',
      badgeLabel: tr('Đà tiến bộ tích cực'),
      headline: trf('Đang xây nền thuận lợi cho mốc cuối khóa {0}', { 0: levelCode }),
      summary:
        quizAvg != null
          ? trf(
              'Điểm kiểm tra trong lớp đang đạt trung bình {0}% — giữ phong độ này bạn có nhiều cơ hội vượt xa ngưỡng 60% khi lớp tổng kết.',
              { 0: roundInt(quizAvg) },
            )
          : trf(
              'Điểm bài tập trung bình đạt {0}/10 cùng chuyên cần ổn định — tiếp tục hoàn thành bài từng buổi để tích lũy phản xạ làm đề cuối khóa.',
              { 0: hwAvg10.toFixed(1) },
            ),
      bottleneckNote,
      actionBullets: [
        focusLabel
          ? trf('Ưu tiên giữ nhịp ôn thêm phần {0} để không bị lệch giữa các kỹ năng.', { 0: focusLabel })
          : tr('Hoàn thành bài tập về nhà đúng hạn để giáo viên sửa lỗi kịp thời trước buổi cuối.'),
        tr('Kết hợp thực hành thêm các bài trong Bộ đề luyện tập để làm quen áp lực thời gian trước bài cuối khóa.'),
      ],
    };
  }

  if ((attendanceRate != null && attendanceRate < 75) || (hwAvg10 != null && hwAvg10 < 6) || (quizAvg != null && quizAvg < 55)) {
    return {
      code: 'needs_catchup',
      tone: 'warning',
      badgeLabel: tr('Cần tăng tốc trước khi kết thúc khóa'),
      headline: trf('Nên vá sớm lỗ hổng trước kỳ đánh giá cuối khóa {0}', { 0: levelCode }),
      summary: tr(
        'Một số chỉ số trong khóa hiện còn dưới mức an toàn — nếu xử lý ngay từ bây giờ bạn sẽ kịp kéo điểm vượt ngưỡng 60% khi lớp hoàn thành.',
      ),
      bottleneckNote,
      actionBullets: [
        focusLabel
          ? trf('Tập trung bù ngay kỹ năng {0} qua các bài học nền tương ứng.', { 0: focusLabel })
          : tr('Hoàn thành các bài tập về nhà còn thiếu và đọc kỹ góp ý của giáo viên.'),
        tr('Ôn lại toàn bộ câu sai ở các bài kiểm tra kỹ năng gần nhất.'),
      ],
    };
  }

  return {
    code: 'steady_building',
    tone: 'info',
    badgeLabel: tr('Đang tích lũy trong khóa'),
    headline: trf('Hoàn thành đều các chặng trong lớp để chuẩn bị cuối khóa {0}', { 0: levelCode }),
    summary: hasInClass
      ? tr('Hệ thống đang ghi nhận tiến độ chuyên cần, bài tập và bài kiểm tra của bạn để đối chiếu khi lớp hoàn thành.')
      : trf('Dựa trên bài đầu vào {0}, hãy bám sát các chặng học và bài tập trọng tâm của lớp.', { 0: levelCode }),
    bottleneckNote,
    actionBullets: [
      focusLabel
        ? trf('Dành thêm thời gian thực hành cho kỹ năng {0} song song với bài trên lớp.', { 0: focusLabel })
        : tr('Tham gia đầy đủ các buổi học và hoàn thành bài kiểm tra trong lớp.'),
      tr('Sau khi lớp kết thúc toàn bộ buổi học, bài đánh giá cuối khóa sẽ tự động mở tại đây.'),
    ],
  };
}
