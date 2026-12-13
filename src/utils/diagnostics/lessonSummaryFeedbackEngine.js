// Pure contextual feedback engine for Lesson Player Summary screen (L01–L05).
// Zero React/JSX/@ alias imports so Node (`node --test`) can execute directly.

const defaultTr = (s) => s;
const defaultTrf = (tpl, vars = {}) => String(tpl ?? '').replace(/\{(\d+)\}/g, (_, k) => String(vars[k] ?? ''));

function roundInt(n) {
  return Math.round(Number(n) || 0);
}

/**
 * Diagnose learner performance at end of a Lesson Player session (L01–L05).
 */
export function diagnoseLessonSummary(input = {}, options = {}) {
  const tr = options?.tr || defaultTr;
  const trf = options?.trf || defaultTrf;

  const skillKind = String(input?.skillKind ?? '').trim().toLowerCase();
  const totalQuestions = Math.max(0, Number(input?.totalQuestions ?? 0));
  const firstTryMistakeCount = Math.max(0, Number(input?.firstTryMistakeCount ?? 0));
  const struggledCardCount = Math.max(0, Number(input?.struggledCardCount ?? 0));
  const usedTranslation = Boolean(input?.usedTranslation);
  const maxCombo = Math.max(0, Number(input?.maxCombo ?? 0));

  const errorRate =
    totalQuestions > 0 ? roundInt((firstTryMistakeCount * 100) / totalQuestions) : 0;
  const accuracyPercent =
    totalQuestions > 0 ? Math.max(0, 100 - errorRate) : 100;
  const isComprehension = skillKind === 'reading' || skillKind === 'listening';

  const comboHighlight =
    maxCombo >= 5
      ? {
          code: 'L05',
          badgeLabel: trf('Chuỗi đúng {0} câu liên tiếp', { 0: maxCombo }),
          count: maxCombo,
        }
      : null;

  // L03: High first-try mistake rate (>= 40%) -> schedule review
  if (totalQuestions > 0 && errorRate >= 40) {
    return {
      code: 'L03',
      id: 'needs_spaced_review',
      tone: 'warning',
      badgeLabel: tr('Cần ôn củng cố thêm'),
      title: tr('Hoàn thành bài — nên ôn lại trước khi sang bài mới'),
      message: trf(
        'Lượt đầu bạn còn vướng {0}/{1} câu ({2}%). Trước khi bước sang bài nâng cao hơn, bạn nên ôn lại các nội dung vừa sửa để nắm chắc kiến thức.',
        { 0: firstTryMistakeCount, 1: totalQuestions, 2: errorRate },
      ),
      nextActionHint: tr('Mẹo: lưu các mục vừa làm sai vào Sổ tay cá nhân để luyện lại qua lật thẻ và Ôn tập SRS.'),
      accuracyPercent,
      errorRate,
      shouldFlagForTomorrowReview: true,
      comboHighlight,
    };
  }

  // L04: Independent reading / listening comprehension without translation (>= 70% accuracy)
  if (isComprehension && !usedTranslation && totalQuestions > 0 && accuracyPercent >= 70) {
    return {
      code: 'L04',
      id: 'independent_comprehension',
      tone: 'success',
      badgeLabel: tr('Hiểu độc lập không cần dịch'),
      title:
        skillKind === 'reading'
          ? tr('Đọc hiểu độc lập rất ấn tượng!')
          : tr('Nghe hiểu độc lập rất ấn tượng!'),
      message: trf(
        'Bạn đạt {0}% câu trả lời đúng ngay lượt đầu mà không cần mở bản dịch tiếng Việt — khả năng tự nắm mạch ý trực tiếp bằng tiếng Nhật đang tiến bộ rất rõ.',
        { 0: accuracyPercent },
      ),
      nextActionHint: tr('Tiếp tục giữ thói quen xử lý trọn vẹn đoạn/hội thoại trước khi kiểm tra bản dịch.'),
      accuracyPercent,
      errorRate,
      shouldFlagForTomorrowReview: false,
      comboHighlight,
    };
  }

  // L05 primary when maxCombo >= 5 and did not trigger L03/L04, if user had no errors -> L01 first!
  // L01: 100% first-try flawless
  if (firstTryMistakeCount === 0 && struggledCardCount === 0) {
    return {
      code: 'L01',
      id: 'flawless',
      tone: 'success',
      badgeLabel: tr('Hoàn hảo 100% lượt đầu'),
      title: tr('Xuất sắc — làm chủ trọn vẹn ngay lượt đầu!'),
      message:
        totalQuestions > 0
          ? trf('Bạn trả lời đúng {0}/{0} câu hỏi ngay lần thử đầu tiên và nắm chắc toàn bộ thẻ kiến thức.', {
              0: totalQuestions,
            })
          : tr('Bạn đã nắm vững toàn bộ nội dung kiến thức của bài học hôm nay.'),
      nextActionHint: tr('Sẵn sàng mở tiếp bài kế tiếp trong lộ trình ngay bây giờ.'),
      accuracyPercent,
      errorRate,
      shouldFlagForTomorrowReview: false,
      comboHighlight,
    };
  }

  // L05 primary highlight when maxCombo >= 5 and there were minor mistakes
  if (maxCombo >= 5) {
    return {
      code: 'L05',
      id: 'combo_streak',
      tone: 'success',
      badgeLabel: trf('Chuỗi đúng {0} câu liên tiếp', { 0: maxCombo }),
      title: trf('Phản xạ bứt tốc — đạt chuỗi {0} câu đúng liên tiếp!', { 0: maxCombo }),
      message: trf(
        'Dù có {0} câu cần sửa lại ở lượt ôn, bạn đã giữ được nhịp trả lời đúng {1} câu liên tục với tỷ lệ chính xác {2}%.',
        { 0: firstTryMistakeCount, 1: maxCombo, 2: accuracyPercent },
      ),
      nextActionHint: tr('Lưu lại các câu vừa sửa vào Sổ tay để chuỗi phản xạ ở bài sau còn cao hơn nữa.'),
      accuracyPercent,
      errorRate,
      shouldFlagForTomorrowReview: false,
      comboHighlight,
    };
  }

  // L02: Resilient recovery (1–3 mistakes or struggled flashcards conquered)
  return {
    code: 'L02',
    id: 'resilient_recovery',
    tone: 'brand',
    badgeLabel: tr('Vượt khó thành công'),
    title: tr('Sai để nhớ lâu hơn — đã sửa trọn vẹn lỗi sai!'),
    message: trf(
      'Bạn vướng {0} điểm ở lượt đầu nhưng đã tự chinh phục lại hết trong vòng sửa lỗi. Những câu từng làm sai rồi sửa đúng thường là phần bạn nhớ bền nhất.',
      { 0: Math.max(firstTryMistakeCount, struggledCardCount) },
    ),
    nextActionHint: tr('Gợi ý: hãy ghim từ vựng hoặc mẫu câu bạn vừa sửa vào Sổ tay cá nhân để không quên lại.'),
    accuracyPercent,
    errorRate,
    shouldFlagForTomorrowReview: false,
    comboHighlight,
  };
}
