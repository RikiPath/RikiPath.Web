import { cleanLessonTitle, sanitizeLearnerCopy } from './lessonTextCleaners.js';

const HAS_JAPANESE = /[\u3040-\u30ff\u3400-\u9fff]/;
const SAMPLE_MARKER = /bài viết mẫu\s*:/iu;
const TIPS_MARKER = /(?:lưu ý trình bày|mẹo luyện viết|lưu ý)\s*:/iu;
const GOAL_MARKER = /mục tiêu(?: kỹ năng viết)?\s*:/iu;
const SENTENCE_RANGE = /(\d+)\s*[–\-〜~]\s*(\d+)\s*câu/iu;
const SENTENCE_MIN = /(?:ít nhất|tối thiểu|khoảng)?\s*(\d+)\s*câu/iu;

function sliceSection(text, startRe, endRes = []) {
  const source = String(text ?? '');
  const start = startRe.exec(source);
  if (!start || start.index == null) return '';
  const from = start.index + start[0].length;
  let to = source.length;
  for (const endRe of endRes) {
    endRe.lastIndex = 0;
    const rest = source.slice(from);
    const end = endRe.exec(rest);
    if (end?.index != null) to = Math.min(to, from + end.index);
  }
  return source.slice(from, to).trim();
}

function parseSentenceTarget(text) {
  const source = String(text ?? '');
  const range = SENTENCE_RANGE.exec(source);
  if (range) {
    const min = Number(range[1]);
    const max = Number(range[2]);
    if (Number.isFinite(min) && Number.isFinite(max) && min > 0 && max >= min) {
      return { min, max, label: `${min}–${max} câu` };
    }
  }
  const single = SENTENCE_MIN.exec(source);
  if (single) {
    const min = Number(single[1]);
    if (Number.isFinite(min) && min > 0) {
      return { min, max: min, label: `${min} câu` };
    }
  }
  return null;
}

function parseChecklist(tips) {
  return String(tips ?? '')
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-•*]\s*/, '').trim())
    .filter(Boolean)
    .slice(0, 6);
}

function buildOutline(prompt) {
  const lower = String(prompt ?? '').toLowerCase();
  if (lower.includes('nhật ký') || lower.includes('一日') || lower.includes('日記')) {
    return [
      { title: 'Mở đầu ngày', hint: 'Nêu ngày / khung giờ bắt đầu.' },
      { title: 'Hoạt động chính', hint: 'Viết 2–3 việc theo trình tự (に / で / それから).' },
      { title: 'Cảm nhận kết', hint: 'Kết bằng cảm xúc hoặc dự định ngắn.' },
    ];
  }
  if (lower.includes('email') || lower.includes('メール') || lower.includes('thư')) {
    return [
      { title: 'Lời chào & tự giới thiệu', hint: 'Chào đúng ngữ cảnh, nêu tên/bộ phận nếu cần.' },
      { title: 'Phần nội dung thư', hint: 'Nêu mục đích + thông tin cần truyền đạt.' },
      { title: 'Lời kết lịch sự', hint: 'Cảm ơn / nhờ hỗ trợ và kết thư.' },
    ];
  }
  if (lower.includes('tin nhắn') || lower.includes('メッセージ')) {
    return [
      { title: 'Mở lời ngắn', hint: 'Gọi tên / xin lỗi làm phiền nếu cần.' },
      { title: 'Nêu việc cần nói', hint: 'Một ý chính, rõ ràng.' },
      { title: 'Đề nghị / kết', hint: 'Hẹn giờ, xin xác nhận hoặc cảm ơn.' },
    ];
  }
  return [
    { title: 'Câu mở', hint: 'Giới thiệu chủ đề hoặc lời chào.' },
    { title: 'Thân bài', hint: 'Phát triển ý chính rõ ràng, đủ số câu mục tiêu.' },
    { title: 'Câu kết', hint: 'Tóm tắt hoặc lời chào kết lịch sự.' },
  ];
}

/**
 * Build writing studio payload: task prompt + practice scaffolding (outline, checklist, hints).
 */
export function buildWritingTopicPractice(detail) {
  if (!detail) return null;

  const title = cleanLessonTitle(detail.title, detail.levelCode) || String(detail.title || '').trim();
  const content = sanitizeLearnerCopy(detail.content) || '';
  const objectives = sanitizeLearnerCopy(detail.learningObjectives) || '';

  const sample = sliceSection(content, SAMPLE_MARKER, [TIPS_MARKER, GOAL_MARKER])
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => HAS_JAPANESE.test(line))
    .join('\n');

  const tips = sliceSection(content, TIPS_MARKER, [SAMPLE_MARKER, GOAL_MARKER])
    || content
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !HAS_JAPANESE.test(line) && !GOAL_MARKER.test(line) && !SAMPLE_MARKER.test(line) && !TIPS_MARKER.test(line))
      .slice(0, 6)
      .join('\n');

  const goalFromBody = sliceSection(content, GOAL_MARKER, [SAMPLE_MARKER, TIPS_MARKER]);
  const prompt = objectives || goalFromBody || title;
  const sentenceTarget = parseSentenceTarget(`${objectives}\n${prompt}\n${content}`);
  const checklist = parseChecklist(tips);
  const outline = buildOutline(`${title}\n${prompt}`);

  const vocabHints = (Array.isArray(detail.vocabularies) ? detail.vocabularies : [])
    .slice(0, 6)
    .map((item) => ({
      word: item.word || '',
      reading: item.reading || '',
      meaning: item.meaning || '',
      example: item.exampleSentence || '',
    }))
    .filter((item) => item.word);

  const grammarHints = (Array.isArray(detail.grammars) ? detail.grammars : [])
    .slice(0, 4)
    .map((item) => ({
      title: item.title || '',
      structure: item.structure || '',
      example: item.exampleSentence || '',
      exampleMeaning: item.exampleSentenceMeaning || '',
    }))
    .filter((item) => item.title || item.structure);

  return {
    title,
    prompt,
    sample: sample || '',
    tips: tips || '',
    checklist,
    outline,
    sentenceTarget,
    vocabHints,
    grammarHints,
    estimatedMinutes: detail.estimatedMinutes || detail.durationMinutes || null,
    level: detail.levelCode || null,
    lessonId: detail.lessonId ?? null,
  };
}

export function hasWritingStudyAids(detail) {
  if (!detail) return false;
  return Boolean(
    sanitizeLearnerCopy(detail.content)
    || (detail.vocabularies?.length ?? 0) > 0
    || (detail.grammars?.length ?? 0) > 0
    || (detail.kanjis?.length ?? 0) > 0,
  );
}
