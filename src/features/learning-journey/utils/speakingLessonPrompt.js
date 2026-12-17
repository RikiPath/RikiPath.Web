import { parseSpeakingDialogue } from '@/features/speaking/utils/speakingDialogueRoles.js';
import { cleanLessonTitle, sanitizeLearnerCopy } from './lessonTextCleaners.js';

const HAS_JAPANESE = /[\u3040-\u30ff\u3400-\u9fff]/;
const ROLE_LINE = /^(?:(?:vai\s*)?[ABabＡＢ])\s*[:：.．]\s*.+/u;

/**
 * Build the `topicPractice` payload that SpeakingPracticePage already accepts via location.state.
 * Prefer A/B dialogue lines from the lesson body; fall back to Japanese samples / objectives.
 */
export function buildSpeakingTopicPractice(detail) {
  if (!detail) return null;

  const title = cleanLessonTitle(detail.title, detail.levelCode) || String(detail.title || '').trim();
  const content = sanitizeLearnerCopy(detail.content) || '';
  const objectives = sanitizeLearnerCopy(detail.learningObjectives) || '';
  const lines = content.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);

  const roleLines = lines.filter((line) => ROLE_LINE.test(line));
  const dialogue = parseSpeakingDialogue(roleLines.join('\n'));
  const japaneseLines = lines.filter((line) => HAS_JAPANESE.test(line));
  const tipLines = lines.filter((line) => (
    !HAS_JAPANESE.test(line)
    && !ROLE_LINE.test(line)
    && !/^(hội thoại mẫu|mẹo luyện nói|mục tiêu giao tiếp)\b/i.test(line)
  ));

  const text = dialogue?.fullText
    || roleLines.slice(0, 8).join('\n')
    || japaneseLines.slice(0, 8).join('\n')
    || objectives
    || content.slice(0, 480)
    || title;

  const meaning = tipLines.slice(0, 4).join('\n')
    || objectives
    || '';

  return {
    title,
    text,
    reading: '',
    meaning,
    level: detail.levelCode || null,
    lessonId: detail.lessonId ?? null,
  };
}

export function hasSpeakingStudyAids(detail) {
  if (!detail) return false;
  return Boolean(
    sanitizeLearnerCopy(detail.content)
    || (detail.vocabularies?.length ?? 0) > 0
    || (detail.grammars?.length ?? 0) > 0
    || (detail.kanjis?.length ?? 0) > 0,
  );
}
