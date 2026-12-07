// Pure contextual learning-rhythm diagnostic engine for Learner Dashboard & Roadmap (R01–R06).
// Zero React/JSX/@ alias imports so Node (`node --test`) can execute directly.

const defaultTr = (s) => s;
const defaultTrf = (tpl, vars = {}) => String(tpl ?? '').replace(/\{(\d+)\}/g, (_, k) => String(vars[k] ?? ''));

function hasComprehensionSkill(skillCodes = []) {
  return skillCodes.some((raw) => {
    const s = String(raw ?? '').trim().toLowerCase();
    return /đọc|reading|nghe|listening/.test(s);
  });
}

function formatSkillName(rawSkill, tr = defaultTr) {
  const s = String(rawSkill ?? '').trim().toLowerCase();
  if (!s) return null;
  if (/nghe|listening/.test(s)) return tr('Nghe hiểu');
  if (/đọc|reading/.test(s)) return tr('Đọc hiểu');
  if (/ngữ\s*pháp|grammar/.test(s)) return tr('Ngữ pháp');
  if (/từ\s*vựng|vocab|kanji|hán\s*tự/.test(s)) return tr('Từ vựng');
  return tr(String(rawSkill));
}

/**
 * Diagnose learner rhythm on Dashboard (/app) & Roadmap (/roadmap).
 * Cases R01–R06: kickoff, comeback, final_sprint, stage_milestone_near, skill_imbalance, in_groove.
 */
export function diagnoseLearningRhythm(input = {}, options = {}) {
  const tr = options?.tr || defaultTr;
  const trf = options?.trf || defaultTrf;

  const completedCount = Number(input?.completedCount ?? 0);
  const streakDays = Number(input?.streakDays ?? 0);
  const rawDaysSince = input?.daysSinceLastActivity;
  const daysSinceLastActivity =
    rawDaysSince != null && Number.isFinite(Number(rawDaysSince)) ? Number(rawDaysSince) : null;
  const stageIndex = Number(input?.stageIndex ?? 1);
  const totalStages = Number(input?.totalStages ?? 3);
  const stageCompletedCount = Number(input?.stageCompletedCount ?? 0);
  const stageTotalCount = Number(input?.stageTotalCount ?? 0);
  const recentSkillCodes = Array.isArray(input?.recentSkillCodes) ? input.recentSkillCodes : [];
  const nextSkillLabel = formatSkillName(input?.nextSkillCode, tr);

  const stagePct =
    stageTotalCount > 0 ? Math.round((stageCompletedCount * 100) / stageTotalCount) : 0;
  const remainingInStage =
    input?.remainingLessonsInStage != null && Number.isFinite(Number(input.remainingLessonsInStage))
      ? Math.max(1, Number(input.remainingLessonsInStage))
      : Math.max(1, stageTotalCount - stageCompletedCount);

  // R01: Day 0 kickoff
  if (completedCount <= 0) {
    return {
      code: 'R01',
      id: 'kickoff',
      tone: 'brand',
      badgeLabel: tr('Ngày đầu khởi động'),
      headline: tr('Bắt đầu bài đầu tiên để mở chuỗi học tập'),
      message: nextSkillLabel
        ? trf(
            'Chào mừng bạn bắt đầu lộ trình! Hoàn thành bài {0} đầu tiên để mở chuỗi học tập và kích hoạt Ôn tập SRS.',
            { 0: nextSkillLabel },
          )
        : tr(
            'Chào mừng bạn bắt đầu lộ trình! Hoàn thành bài học đầu tiên để mở chuỗi học tập và kích hoạt Ôn tập SRS.',
          ),
    };
  }

  // R03: Comeback after >= 3 inactive days
  if (daysSinceLastActivity != null && daysSinceLastActivity >= 3) {
    return {
      code: 'R03',
      id: 'comeback',
      tone: 'info',
      badgeLabel: tr('Chào mừng trở lại'),
      headline: trf('Quay lại nhẹ nhàng sau {0} ngày nghỉ', { 0: daysSinceLastActivity }),
      message: trf(
        'Bạn vừa tạm nghỉ {0} ngày — hãy hoàn thành một bài học ngắn hoặc lượt Ôn tập SRS để lấy lại nhịp trên lộ trình.',
        { 0: daysSinceLastActivity },
      ),
    };
  }

  // R06: Stage 3 / Final exam sprint
  if (totalStages >= 3 && stageIndex >= totalStages) {
    return {
      code: 'R06',
      id: 'final_sprint',
      tone: 'orange',
      badgeLabel: tr('Giai đoạn tổng ôn'),
      headline: trf('Chặng {0}: Tổng ôn & luyện đề mục tiêu', { 0: stageIndex }),
      message:
        stageTotalCount > 0
          ? trf(
              'Bạn đang ở chặng cuối ({0}% chặng {1}). Hãy ưu tiên làm bài trong Bộ đề luyện tập hoặc Thi thử JLPT và rà lại các câu sai.',
              { 0: stagePct, 1: stageIndex },
            )
          : tr(
              'Bạn đã bước vào chặng tổng ôn — hãy ưu tiên làm đề tổng hợp và rà soát các kỹ năng còn yếu.',
            ),
    };
  }

  // R05: Near stage milestone (85%–99%)
  if (stageTotalCount > 0 && stagePct >= 85 && stagePct < 100) {
    return {
      code: 'R05',
      id: 'stage_milestone_near',
      tone: 'success',
      badgeLabel: tr('Sắp chuyển chặng'),
      headline: trf('Đã hoàn thành {0}% Chặng {1}', { 0: stagePct, 1: stageIndex }),
      message: trf(
        'Chỉ còn {0} phần nữa là bạn hoàn tất để chuyển sang Chặng {1} — tiếp tục hoàn thành bài kế tiếp để mở khóa nội dung mới!',
        { 0: remainingInStage, 1: stageIndex + 1 },
      ),
    };
  }

  // R04: Skill imbalance (>= 5 recent lessons without Reading or Listening)
  if (recentSkillCodes.length >= 5 && !hasComprehensionSkill(recentSkillCodes.slice(0, 5))) {
    return {
      code: 'R04',
      id: 'skill_imbalance',
      tone: 'warning',
      badgeLabel: tr('Cân bằng kỹ năng'),
      headline: tr('Nên xen kẽ bài Đọc hiểu hoặc Nghe hiểu'),
      message: trf(
        'Bạn đã hoàn thành {0} bài liên tiếp thiên về Từ vựng/Ngữ pháp — hãy kết hợp thêm bài Đọc hiểu hoặc Nghe hiểu để rèn khả năng vận dụng.',
        { 0: recentSkillCodes.length },
      ),
    };
  }

  // R02: Strong streak (>= 4 days)
  if (streakDays >= 4) {
    return {
      code: 'R02',
      id: 'in_groove',
      tone: 'success',
      badgeLabel: trf('Chuỗi {0} ngày', { 0: streakDays }),
      headline: trf('Đang giữ nhịp tốt ({0} ngày liên tiếp)', { 0: streakDays }),
      message:
        stageTotalCount > 0
          ? trf(
              'Bạn đang duy trì chuỗi {0} ngày liên tiếp và còn {1} phần nữa để hoàn tất Chặng {2}. Tiếp tục bám sát lộ trình học tập!',
              { 0: streakDays, 1: remainingInStage, 2: stageIndex },
            )
          : trf(
              'Bạn đã duy trì chuỗi {0} ngày liên tiếp — duy trì đều đặn cùng Ôn tập SRS để ghi nhớ bền vững.',
              { 0: streakDays },
            ),
    };
  }

  // Active early fallback (1..3 streak days)
  return {
    code: 'R02_EARLY',
    id: 'building_habit',
    tone: 'info',
    badgeLabel: streakDays > 0 ? trf('Chuỗi {0} ngày', { 0: streakDays }) : tr('Đang giữ nhịp'),
    headline: nextSkillLabel
      ? trf('Tiếp tục bài {0} trên lộ trình học', { 0: nextSkillLabel })
      : tr('Tiếp tục bài học kế tiếp trên lộ trình'),
    message:
      stageTotalCount > 0
        ? trf(
            'Bạn đã hoàn thành {0}/{1} phần của Chặng {2}. Hoàn thành bài tiếp theo để duy trì tiến độ của chặng.',
            { 0: stageCompletedCount, 1: stageTotalCount, 2: stageIndex },
          )
        : nextSkillLabel
          ? trf('Tiếp tục hoàn thành bài {0} để củng cố kiến thức trên lộ trình.', {
              0: nextSkillLabel,
            })
          : tr('Tiếp tục hoàn thành bài học kế tiếp để củng cố kiến thức trên lộ trình.'),
  };
}
