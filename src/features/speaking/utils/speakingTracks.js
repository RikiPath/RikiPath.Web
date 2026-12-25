const WORKPLACE_PATTERN =
  /công việc|công sở|phỏng vấn|horenso|báo cáo|cuộc họp|đàm phán|cấp trên|khách hàng|kính ngữ|sự cố|敬語|ビジネス|面接|報連相|会議|電話対応|交渉/i;

const DAILY_PATTERN =
  /hằng ngày|đời sống|chào hỏi|giới thiệu bản thân|gọi món|mua sắm|hỏi đường|hẹn gặp|rủ bạn|nhờ giúp đỡ|xin phép|trải nghiệm|bạn bè|タメ口/i;

export const SPEAKING_TRACKS = [
  { id: 'all', label: 'Tất cả' },
  { id: 'daily', label: 'Giao tiếp hằng ngày' },
  { id: 'workplace', label: 'Giao tiếp công việc (nâng cao)' },
];

export function normalizeSpeakingTrack(value) {
  const normalized = String(value ?? '').trim().toLowerCase();
  if (normalized === 'daily' || normalized === 'workplace') return normalized;
  return 'all';
}

export function classifySpeakingTrack(item) {
  const text = `${item?.title ?? ''} ${item?.description ?? ''} ${item?.topicTitle ?? ''}`;
  const level = String(item?.levelCode ?? item?.level ?? '').trim().toUpperCase();

  // Bài chuyển đổi 3 cấp độ có cả "bạn bè" và "kính ngữ với cấp trên" -> ưu tiên xếp vào công việc / nâng cao.
  if (WORKPLACE_PATTERN.test(text)) return 'workplace';
  if (DAILY_PATTERN.test(text)) return 'daily';
  if (level === 'N3' || level === 'N2' || level === 'N1') return 'workplace';
  return 'daily';
}

export function getSpeakingTrackMeta(track) {
  if (track === 'workplace') {
    return {
      id: 'workplace',
      label: 'Giao tiếp công việc',
      longLabel: 'Giao tiếp công việc (nâng cao)',
      tone: 'brand',
    };
  }
  return {
    id: 'daily',
    label: 'Giao tiếp hằng ngày',
    longLabel: 'Giao tiếp hằng ngày',
    tone: 'info',
  };
}
