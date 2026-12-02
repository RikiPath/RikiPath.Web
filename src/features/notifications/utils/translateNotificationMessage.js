// Translate system-authored notification templates while preserving the class name.
const CLASS_PREFIX = /^Lớp\s+/iu;

const TEMPLATES = [
  ['cohortopened', /^(.+) \((N[1-5])\) đã được chốt với (\d+) học viên\. Hãy chuẩn bị cho buổi dạy đầu tiên\.$/u,
    '{0} ({1}) đã được chốt với {2} học viên. Hãy chuẩn bị cho buổi dạy đầu tiên.'],
  ['cohortopened', /^(.+) \((N[1-5])\) đã sẵn sàng\. Hãy xem lịch học và chuẩn bị cho buổi học đầu tiên\.$/u,
    '{0} ({1}) đã sẵn sàng. Hãy xem lịch học và chuẩn bị cho buổi học đầu tiên.'],
  ['cohortcompleted', /^(.+) đã hoàn thành toàn bộ buổi học; bạn có thể làm bài đánh giá cuối khóa và đánh giá Giáo viên\.$/u,
    '{0} đã hoàn thành toàn bộ buổi học; bạn có thể làm bài đánh giá cuối khóa và đánh giá Giáo viên.'],
  ['cohortcompleted', /^(.+) đã hoàn thành toàn bộ buổi học; bạn có thể đánh giá Giáo viên\.$/u,
    '{0} đã hoàn thành toàn bộ buổi học; bạn có thể đánh giá Giáo viên.'],
  ['cohortcompleted', /^(.+) đã hoàn thành toàn bộ buổi học\.$/u,
    '{0} đã hoàn thành toàn bộ buổi học.'],
  ['cohortcompleted', /^Khóa học (.+) đã hoàn thành; bạn có thể đánh giá Giáo viên\.$/u,
    'Khóa học {0} đã hoàn thành; bạn có thể đánh giá Giáo viên.'],
  ['attendancepending', /^(.+) — buổi (\d+) còn (\d+) học viên chưa được điểm danh\.$/u,
    '{0} — buổi {1} còn {2} học viên chưa được điểm danh.'],
];

export function translateNotificationMessage(message, type, tr, trf, locale) {
  if (!message) return '';
  const eventType = String(type || '').trim().toLowerCase();
  if (eventType === 'homework') {
    // The Backend supplies the assignment title and a localized, 24-hour deadline.
    // Keep the learner-authored/dynamic title intact and translate only the label.
    if (locale === 'ja') {
      const deadline = message.match(/^(.*?)\s+·\s+Hạn nộp:\s*(.+)$/u);
      if (deadline) return `${deadline[1]} · ${trf('Hạn nộp: {0}', { 0: deadline[2] })}`;
    }
    return message;
  }
  if (locale !== 'ja') return tr(message);

  for (const [matchingType, pattern, template] of TEMPLATES) {
    if (eventType !== matchingType) continue;
    const match = message.match(pattern);
    if (!match) continue;
    const className = match[1].replace(CLASS_PREFIX, '');
    return trf(template, { 0: className, 1: match[2], 2: match[3] });
  }
  return tr(message);
}
