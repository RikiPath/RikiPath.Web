// AI learning-path generation: shared model for the Riki generation dialog, its hook and the
// shell-level watcher. Every stage and count shown to the learner comes from
// GET /LearningPath/generation-status; nothing here simulates progress on a timer.

export const GENERATION_STATUS_QUERY_KEY = ['ai-learning-path', 'generation-status'];

/** Poll cadence while the dialog shows a running generation. */
export const GENERATION_POLL_MS = 1500;
/** Slower cadence for the shell watcher after the learner minimised the dialog. */
export const GENERATION_WATCH_POLL_MS = 4000;

/** Real server stages, in execution order (LearningPathGenerationStages on the backend). */
export const GENERATION_STAGES = [
  { key: 'preparing', label: 'Kiểm tra mục tiêu và kết quả đánh giá' },
  { key: 'analyzing', label: 'Phân tích năng lực bốn kỹ năng' },
  { key: 'designing', label: 'Thiết kế lịch học theo từng đợt 30 ngày' },
  { key: 'saving', label: 'Lưu lộ trình của bạn' },
];

export function stageIndex(stage) {
  const index = GENERATION_STAGES.findIndex((item) => item.key === stage);
  return index < 0 ? 0 : index;
}

// ---------------------------------------------------------------- minimise watch flag

const WATCH_STORAGE_KEY = 'rp:learning-path-generation-watch';
export const GENERATION_WATCH_EVENT = 'rikipath:learning-path-generation-watch';

/** Remember the server run (by its startedAt) the learner minimised, so the shell can announce its outcome. */
export function markGenerationWatched(startedAt) {
  try {
    sessionStorage.setItem(WATCH_STORAGE_KEY, JSON.stringify({ startedAt: startedAt || null }));
  } catch {
    // storage unavailable: the watcher simply stays idle
  }
  window.dispatchEvent(new Event(GENERATION_WATCH_EVENT));
}

export function readWatchedGeneration() {
  try {
    const raw = sessionStorage.getItem(WATCH_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function clearWatchedGeneration() {
  try {
    sessionStorage.removeItem(WATCH_STORAGE_KEY);
  } catch {
    // ignore
  }
  window.dispatchEvent(new Event(GENERATION_WATCH_EVENT));
}

// ---------------------------------------------------------------- failure copy

/**
 * Plain-language reason + next step per backend error code. `action`:
 * retry | plans | goal | placement | reload | null. Source strings are translated at render with tr().
 */
const FAILURE_COPY = {
  LEARNING_PATH_AI_PROVIDER_ERROR: {
    message: 'Dịch vụ AI đang tạm thời gián đoạn nên Riki chưa thể thiết kế lộ trình. Lộ trình chưa được lưu. Bạn hãy thử lại sau ít phút nhé.',
    action: 'retry',
  },
  LEARNING_PATH_AI_CONNECTION_ERROR: {
    message: 'Riki chưa kết nối được tới dịch vụ AI. Lộ trình chưa được lưu. Bạn hãy thử lại sau ít phút nhé.',
    action: 'retry',
  },
  LEARNING_PATH_AI_TIMEOUT: {
    message: 'Riki cần nhiều thời gian hơn dự kiến nên đã dừng lần tạo này. Lộ trình chưa được lưu. Bạn hãy thử lại sau ít phút nhé.',
    action: 'retry',
  },
  LEARNING_PATH_AI_QUOTA: {
    message: 'Dịch vụ AI đang quá tải. Bạn hãy thử lại sau ít phút nhé.',
    action: 'retry',
  },
  LEARNING_PATH_AI_INVALID_OUTPUT: {
    message: 'Kết quả AI chưa đạt yêu cầu nên Riki không lưu lộ trình dở dang. Bạn hãy thử lại nhé.',
    action: 'retry',
  },
  LEARNING_PATH_AI_PROCESSING_ERROR: {
    message: 'Kết quả AI chưa đạt yêu cầu nên Riki không lưu lộ trình dở dang. Bạn hãy thử lại nhé.',
    action: 'retry',
  },
  AI_CREDIT_REQUIRED: {
    message: 'Bạn đã dùng hết lượt AI để tạo lộ trình. Hãy bổ sung lượt AI để Riki thiết kế lộ trình cho bạn.',
    action: 'plans',
  },
  FEATURE_PLAN_REQUIRED: {
    message: 'Lộ trình cá nhân hóa AI cần gói học phù hợp. Hãy xem các gói học để mở khóa tính năng này.',
    action: 'plans',
  },
  FEATURE_DISABLED: {
    message: 'Tính năng tạo lộ trình AI đang tạm ngưng. Bạn hãy quay lại sau nhé.',
    action: null,
  },
  LEARNING_PATH_MISSING_INPUTS: {
    message: 'Do thiếu dữ liệu đầu vào cần thiết nên AI không thể tạo lộ trình.',
    action: 'goal',
  },
  LEARNING_PATH_CRITERIA_NOT_CONFIGURED: {
    message: 'Do thiếu cấu hình tiêu chí mục tiêu lộ trình từ Quản trị viên nên AI không thể tạo lộ trình.',
    action: null,
  },
  INVALID_JLPT_EXAM_MONTH: {
    message: 'Do thiếu ngày dự định thi thuộc kỳ thi JLPT hợp lệ (tháng 7 hoặc tháng 12) nên AI không thể tạo lộ trình.',
    action: 'goal',
  },
  LEARNING_PATH_GOAL_REQUIRED: {
    message: 'Do thiếu mục tiêu học tập JLPT nên AI không thể tạo lộ trình.',
    action: 'goal',
  },
  LEARNING_PATH_PLACEMENT_REQUIRED: {
    message: 'Do thiếu kết quả bài đánh giá năng lực hợp lệ nên AI không thể tạo lộ trình.',
    action: 'placement',
  },
  PLACEMENT_INSUFFICIENT_FOR_TARGET: {
    message: 'Do thiếu dữ liệu bài đánh giá năng lực đủ cho cấp độ mục tiêu nên AI không thể tạo lộ trình.',
    action: 'placement',
  },
  LEARNING_PATH_EXAM_TOO_SOON: {
    message: 'Do thiếu đủ số ngày ôn tập trước 3 ngày nghỉ sát kỳ thi nên AI không thể tạo lộ trình.',
    action: 'goal',
  },
  LEARNING_PATH_PLAN_TOO_LONG: {
    message: 'Do thiếu ngày dự định thi trong giới hạn tối đa 730 ngày nên AI không thể tạo lộ trình.',
    action: 'goal',
  },
  LEARNING_PATH_NO_ELIGIBLE_LESSONS: {
    message: 'Do thiếu bài học phù hợp chưa hoàn thành cho mục tiêu này nên AI không thể tạo lộ trình.',
    action: null,
  },
  LEARNING_PATH_LEVEL_UNSUPPORTED: {
    message: 'Do thiếu cặp cấp độ bắt đầu và mục tiêu JLPT được hệ thống hỗ trợ nên AI không thể tạo lộ trình.',
    action: 'goal',
  },
  PATH_PREVIEW_REQUIRED: {
    message: 'Bạn đã có lộ trình đang hoạt động. Hãy tải lại trang để xem lộ trình hiện tại.',
    action: 'reload',
  },
  LEARNING_PATH_GENERATION_IN_PROGRESS: {
    message: 'Riki đang tạo một lộ trình khác cho bạn. Hãy đợi lần tạo hiện tại hoàn tất.',
    action: 'reload',
  },
  LEARNING_PATH_CANCELLED: {
    message: 'Lần tạo đã dừng vì bạn rời trang. Lộ trình chưa được lưu.',
    action: 'retry',
  },
  NETWORK: {
    message: 'Mất kết nối với máy chủ nên Riki chưa biết kết quả. Hãy kiểm tra mạng rồi thử lại.',
    action: 'retry',
  },
  TRACKING_LOST: {
    message: 'Riki không còn theo dõi được lần tạo này (máy chủ có thể vừa khởi động lại). Nếu chưa thấy lộ trình trên trang, hãy thử lại.',
    action: 'retry',
  },
};

const INPUT_VALIDATION_CODES = new Set([
  'LEARNING_PATH_MISSING_INPUTS',
  'LEARNING_PATH_CRITERIA_NOT_CONFIGURED',
  'LEARNING_PATH_GOAL_REQUIRED',
  'LEARNING_PATH_PLACEMENT_REQUIRED',
  'PLACEMENT_INSUFFICIENT_FOR_TARGET',
  'LEARNING_PATH_EXAM_TOO_SOON',
  'LEARNING_PATH_PLAN_TOO_LONG',
  'LEARNING_PATH_NO_ELIGIBLE_LESSONS',
  'LEARNING_PATH_LEVEL_UNSUPPORTED',
  'INVALID_JLPT_EXAM_MONTH',
]);

const FALLBACK_FAILURE = {
  message: 'Đã xảy ra lỗi ngoài dự kiến khi tạo lộ trình. Bạn hãy thử lại sau nhé.',
  action: 'retry',
};

export function describeGenerationFailure(code, serverMessage = '') {
  const base = FAILURE_COPY[code] || FALLBACK_FAILURE;
  const trimmed = typeof serverMessage === 'string' ? serverMessage.trim() : '';
  if (trimmed && (INPUT_VALIDATION_CODES.has(code) || trimmed.startsWith('Do thiếu'))) {
    return {
      ...base,
      message: trimmed,
      isServerMessage: true,
    };
  }
  return { ...base, isServerMessage: false };
}
