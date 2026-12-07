// Pure multi-dimensional diagnostic engine for JLPT Mock Exams & Practice Sets (E01–E04).
// Zero React/JSX/@ alias imports so Node (`node --test`) can execute directly.

const defaultTr = (s) => s;
const defaultTrf = (tpl, vars = {}) => String(tpl ?? '').replace(/\{(\d+)\}/g, (_, k) => String(vars[k] ?? ''));

function roundInt(n) {
  return Math.round(Number(n) || 0);
}

/**
 * Diagnose Mock Exam (180-pt JLPT scale) or Practice Set (10-pt / % scale).
 * Cases E01–E04: passed_all, sectional_cutoff_fail, near_pass, foundation_rebuild.
 */
export function diagnoseMockExamResult(input = {}, options = {}) {
  const tr = options?.tr || defaultTr;
  const trf = options?.trf || defaultTrf;

  const mode = input?.mode === 'practice' || (input?.score180 == null && input?.accuracyPct != null)
    ? 'practice'
    : 'mock';

  if (mode === 'practice') {
    const accuracyPct = Math.max(0, Number(input?.accuracyPct ?? 0));
    if (accuracyPct >= 75) {
      return {
        code: 'E01',
        id: 'passed_all',
        tone: 'success',
        badgeLabel: tr('Đạt chuẩn luyện tập'),
        headline: trf('Hoàn thành tốt với {0}% câu trả lời đúng', { 0: roundInt(accuracyPct) }),
        detail: tr('Độ chính xác đạt mức tốt — bạn đã kiểm soát ổn định dạng bài của bộ đề luyện tập này.'),
        recommendation: tr('Có thể chuyển sang các bộ đề nâng cao hơn hoặc thử sức ở mục Thi thử JLPT.'),
        action: { label: tr('Thử sức đề thi thử JLPT'), to: '/mock-tests/' },
      };
    }
    if (accuracyPct >= 60) {
      return {
        code: 'E03',
        id: 'near_pass',
        tone: 'warning',
        badgeLabel: tr('Cần nâng độ ổn định'),
        headline: trf('Đạt {0}% — nền tảng khá tốt, cần rà lại các câu sai', { 0: roundInt(accuracyPct) }),
        detail: tr('Bạn đã nắm được khung kiến thức cơ bản nhưng vẫn mất điểm ở một số câu hỏi chi tiết hoặc đọc dài.'),
        recommendation: tr('Xem lại phần giải thích của các câu trả lời sai bên dưới rồi luyện lại để củng cố kiến thức.'),
        action: { label: tr('Xem lại câu làm sai'), to: '#attempt-review' },
      };
    }
    return {
      code: 'E04',
      id: 'foundation_rebuild',
      tone: 'danger',
      badgeLabel: tr('Cần củng cố nền trước khi làm tiếp'),
      headline: trf('Mới đạt {0}% — nên quay về bài học nền trước khi làm tiếp đề', { 0: roundInt(accuracyPct) }),
      detail: tr('Khi độ chính xác còn dưới 60%, việc làm liên tục nhiều đề tổng hợp dễ khiến lỗi sai cũ lặp lại do thiếu kiến thức nền.'),
      recommendation: tr('Quay lại Lộ trình học hoặc mục Khám phá bài học để củng cố cấu trúc cốt lõi trước.'),
      action: { label: tr('Quay lại Lộ trình học'), to: '/roadmap/' },
    };
  }

  // Full JLPT Mock Test (180-pt scale + sectional cutoffs)
  const score180 = Number(input?.score180 ?? 0);
  const passingScore = Number(input?.passingScore ?? 90);
  const sections = Array.isArray(input?.sections) ? input.sections : [];
  const simulatedPassed = input?.simulatedPassed;

  const failedCutoffSections = sections.filter((s) => s?.isPassed === false);
  const sortedByHeadroom = [...sections]
    .filter((s) => Number(s?.maxScore ?? 60) > Number(s?.score ?? 0))
    .sort(
      (a, b) =>
        Number(b.maxScore ?? 60) - Number(b.score ?? 0) - (Number(a.maxScore ?? 60) - Number(a.score ?? 0)),
    );
  const sortedByScoreDesc = [...sections].sort((a, b) => Number(b?.score ?? 0) - Number(a?.score ?? 0));
  const bestHeadroomSection = sortedByHeadroom[0] || null;
  const strongestSection = sortedByScoreDesc[0] || null;

  // E02: Total >= passingScore BUT >= 1 section failed sectional cutoff!
  if (score180 >= passingScore && failedCutoffSections.length > 0) {
    const failedNames = failedCutoffSections.map((s) => tr(s.name || s.label || 'Kỹ năng')).join(', ');
    const primaryFailed = failedCutoffSections[0];
    const cutoffFloor = primaryFailed?.passingScore ?? 19;
    return {
      code: 'E02',
      id: 'sectional_cutoff_fail',
      tone: 'danger',
      badgeLabel: tr('Cảnh báo điểm liệt JLPT'),
      headline: trf('Tổng điểm {0}/{1} đã đủ nhưng dính điểm liệt phần {2}', {
        0: roundInt(score180),
        1: 180,
        2: failedNames,
      }),
      detail: trf(
        'Trong kỳ thi JLPT thực tế, tổng điểm {0} điểm vẫn bị trượt nếu có phần thi dưới điểm liệt ({1}/{2} điểm tối thiểu ở phần {3}).',
        {
          0: roundInt(score180),
          1: roundInt(primaryFailed?.score ?? 0),
          2: cutoffFloor,
          3: tr(primaryFailed?.name || failedNames),
        },
      ),
      recommendation: trf(
        'Ưu tiên cứu ngay phần {0} bằng các bài luyện chuyên đề ngắn trước khi làm thêm đề tổng hợp.',
        { 0: failedNames },
      ),
      action: { label: tr('Luyện lại phần bị điểm liệt'), to: '/practice-sets/' },
    };
  }

  // E01: Passed total & passed all section cutoffs
  if (simulatedPassed === true || (score180 >= passingScore && failedCutoffSections.length === 0)) {
    const pushSection = bestHeadroomSection && bestHeadroomSection !== strongestSection
      ? bestHeadroomSection
      : strongestSection;
    return {
      code: 'E01',
      id: 'passed_all',
      tone: 'success',
      badgeLabel: tr('Đạt ngưỡng đỗ giả định'),
      headline: trf('Tổng điểm {0}/180 vượt ngưỡng đạt ({1}) và không liệt phần nào', {
        0: roundInt(score180),
        1: passingScore,
      }),
      detail: strongestSection
        ? trf(
            'Điểm tựa mạnh nhất của bạn là {0} ({1}/{2} điểm). Các phần thi đều vượt qua mức sàn an toàn.',
            {
              0: tr(strongestSection.name || 'Kiến thức ngôn ngữ'),
              1: roundInt(strongestSection.score ?? 0),
              2: strongestSection.maxScore ?? 60,
            },
          )
        : tr('Bạn đã vượt qua ngưỡng tổng điểm lẫn tất cả ngưỡng điểm liệt thành phần.'),
      recommendation: pushSection
        ? trf(
            'Để tăng biên độ an toàn thêm 10–15 điểm khi đi thi thật, bạn còn nhiều dư địa kéo điểm ở phần {0}.',
            { 0: tr(pushSection.name || 'Đọc hiểu') },
          )
        : tr('Tiếp tục giữ phong độ qua các đề luyện tập có giới hạn thời gian để ổn định tâm lý phòng thi.'),
      action: { label: tr('Luyện bộ đề nâng độ chắc'), to: '/practice-sets/' },
    };
  }

  // E03: Near pass (missing 1..15 points below passingScore)
  const deficit = Math.max(0, passingScore - score180);
  if (deficit > 0 && deficit <= 15) {
    const targetSec = bestHeadroomSection || sections[0];
    const targetName = targetSec ? tr(targetSec.name || 'Đọc hiểu') : tr('kiến thức ngôn ngữ');
    const extraQuestionsNeeded = Math.max(2, Math.ceil(deficit / 3));
    return {
      code: 'E03',
      id: 'near_pass',
      tone: 'warning',
      badgeLabel: tr('Sát nút ngưỡng đỗ'),
      headline: trf('Chỉ còn thiếu {0} điểm để đạt mốc {1}/180', {
        0: roundInt(deficit),
        1: passingScore,
      }),
      detail: failedCutoffSections.length > 0
        ? trf('Lưu ý thêm phần {0} đang chạm ngưỡng liệt — chỉ cần kéo đúng thêm khoảng {1} câu nữa là đủ điểm an toàn.', {
            0: failedCutoffSections.map((s) => tr(s.name)).join(', '),
            1: extraQuestionsNeeded,
          })
        : trf(
            'Khoảng cách hiện rất nhỏ: phần {0} còn {1} điểm dư địa — chỉ cần làm đúng thêm khoảng {2} câu ở phần này là vượt ngưỡng đỗ.',
            {
              0: targetName,
              1: Math.max(0, roundInt((targetSec?.maxScore ?? 60) - (targetSec?.score ?? 0))),
              2: extraQuestionsNeeded,
            },
          ),
      recommendation: trf(
        'Tập trung ôn nhóm câu hay sai ở phần {0} và giữ nhịp phân bổ thời gian chặt chẽ hơn.',
        { 0: targetName },
      ),
      action: { label: tr('Luyện bộ đề kéo điểm ngay'), to: '/practice-sets/' },
    };
  }

  // E04: Deficit > 15 points -> return to structured roadmap stage instead of grinding full mocks
  return {
    code: 'E04',
    id: 'foundation_rebuild',
    tone: 'danger',
    badgeLabel: tr('Cần quay lại củng cố nền'),
    headline: trf('Tổng điểm {0}/180 (còn thiếu {1} điểm so với mốc {2})', {
      0: roundInt(score180),
      1: roundInt(deficit),
      2: passingScore,
    }),
    detail: tr(
      'Khi khoảng cách còn lớn hơn 15 điểm, việc làm liên tục nhiều đề tổng hợp dễ khiến lỗi sai cũ lặp lại do thiếu kiến thức nền.',
    ),
    recommendation: tr(
      'Nên quay về Lộ trình học và mục Khám phá bài học để củng cố từng mảng Từ vựng, Ngữ pháp và Đọc hiểu trước khi thi thử lại.',
    ),
    action: { label: tr('Quay lại Lộ trình củng cố nền'), to: '/roadmap/' },
  };
}
