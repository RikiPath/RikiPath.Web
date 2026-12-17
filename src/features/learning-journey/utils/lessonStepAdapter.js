// Transforms existing lesson detail + practice attempt DTOs into a unified, Duolingo-inspired
// step pipeline tailored to each skill (vocab, kanji, grammar, listening, reading).
// Zero Backend API contracts are changed.

import { chunkItems, isSummaryOnlyBody } from '../lessonContentModel.js';
import { cleanLessonTitle, sanitizeLearnerCopy } from './lessonTextCleaners.js';

export const STEP_TYPES = Object.freeze({
  LESSON_MEDIA: 'lesson_media',
  VOCAB_LIST: 'vocab_list',
  KANJI_INTRO: 'kanji_intro',
  GRAMMAR_CARD: 'grammar_card',
  FLASHCARD_DRILL: 'flashcard_drill',
  MICRO_CHECK: 'micro_check',
  PRE_LISTENING: 'pre_listening',
  READING_PASSAGE: 'reading_passage',
  SPEAKING_PRACTICE: 'speaking_practice',
  WRITING_PRACTICE: 'writing_practice',
  TRANSITION_INTERSTITIAL: 'transition_interstitial',
  INTERACTIVE_QUIZ: 'interactive_quiz',
  MISTAKE_REVIEW_INTRO: 'mistake_review_intro',
  MISTAKE_REVIEW: 'mistake_review',
  LESSON_SUMMARY: 'lesson_summary',
});

/** Resolves normalized skill key ('vocab' | 'kanji' | 'grammar' | 'listening' | 'reading' | 'speaking' | 'writing'). */
export function resolveLessonSkillKind(skillName, detail = null, context = null) {
  const lower = String(skillName || detail?.languageSkillName || '').trim().toLowerCase();
  if (lower.includes('speak') || lower.includes('nói')) return 'speaking';
  if (lower.includes('writ') || lower.includes('viết')) return 'writing';
  if (lower.includes('vocab') || lower.includes('từ vựng')) return 'vocab';
  if (lower.includes('kanji') || lower.includes('hán tự')) return 'kanji';
  if (lower.includes('grammar') || lower.includes('ngữ pháp')) return 'grammar';
  if (lower.includes('listen') || lower.includes('nghe')) return 'listening';
  if (lower.includes('read') || lower.includes('đọc')) return 'reading';

  const contextHints = [context?.category, context?.section, context?.skill]
    .map((v) => String(v ?? '').trim().toLowerCase())
    .filter(Boolean);
  for (const hint of contextHints) {
    if (hint === 'speaking' || hint.includes('speak') || hint.includes('nói')) return 'speaking';
    if (hint === 'writing' || hint.includes('writ') || hint.includes('viết')) return 'writing';
    if (hint === 'reading' || hint.includes('read') || hint.includes('đọc')) return 'reading';
    if (hint === 'listening' || hint.includes('listen') || hint.includes('nghe')) return 'listening';
    if (hint === 'grammar' || hint.includes('grammar') || hint.includes('ngữ pháp')) return 'grammar';
    if (hint === 'kanji' || hint.includes('kanji') || hint.includes('hán tự')) return 'kanji';
    if (hint === 'vocabulary' || hint === 'vocab' || hint.includes('từ vựng')) return 'vocab';
  }

  const rawTitle = String(detail?.title || '');
  if (/^\s*(?:\[[^\]]+\]\s*)?(?:đọc\s+hiểu|đọc\s+và\s+nghe)\b/iu.test(rawTitle)) return 'reading';
  if (/^\s*(?:\[[^\]]+\]\s*)?nghe\s+hiểu\b/iu.test(rawTitle)) return 'listening';

  const rawContent = String(detail?.content || '');
  if (/[—–-]\s*(?:Bản\s+)?Dịch\s*[—–-]/iu.test(rawContent)
    && !(detail?.vocabularies?.length || detail?.kanjis?.length || detail?.grammars?.length)) {
    return detail?.audioUrl ? 'listening' : 'reading';
  }

  if (detail?.audioUrl && !(detail?.vocabularies?.length || detail?.kanjis?.length || detail?.grammars?.length)) {
    return 'listening';
  }
  if ((detail?.grammars?.length ?? 0) > 0 && (detail?.vocabularies?.length ?? 0) === 0) return 'grammar';
  if ((detail?.kanjis?.length ?? 0) > (detail?.vocabularies?.length ?? 0)) return 'kanji';
  if ((detail?.vocabularies?.length ?? 0) > 0) return 'vocab';
  if ((detail?.content?.trim().length ?? 0) > 150) return 'reading';
  return 'vocab';
}

function mapVocabCards(vocabularies = []) {
  return vocabularies.map((item, idx) => ({
    id: `vocab-${item.vocabularyId ?? idx}`,
    kind: 'vocab',
    entityId: item.vocabularyId ?? null,
    frontPrimary: item.word,
    frontSecondary: null,
    backPrimary: item.meaning,
    backReading: item.reading && item.reading !== item.word ? item.reading : null,
    example: item.exampleSentence || null,
    exampleMeaning: item.exampleSentenceMeaning || null,
    audioUrl: item.audioUrl || null,
    speakText: item.word,
  }));
}

function mapKanjiCards(kanjis = [], vocabularies = []) {
  return kanjis.map((item, idx) => {
    const compounds = vocabularies
      .filter((v) => v?.word && item?.character && String(v.word).includes(item.character))
      .slice(0, 3);
    const readingsLine = [
      item.onYomi && `On: ${item.onYomi}`,
      item.kunYomi && `Kun: ${item.kunYomi}`,
    ].filter(Boolean).join(' · ');
    return {
      id: `kanji-${item.kanjiId ?? idx}`,
      kind: 'kanji',
      entityId: item.kanjiId ?? null,
      frontPrimary: item.character,
      frontSecondary: item.strokeCount > 0 ? `${item.strokeCount} nét` : null,
      backPrimary: item.meaning,
      backBadge: item.sinoVietnamese || null,
      backReading: readingsLine || null,
      compounds,
      audioUrl: item.audioUrl || null,
      speakText: item.character,
    };
  });
}

function extractDistinctReadingPassages(detail, passages = []) {
  const collected = [];
  const seenTexts = new Set();

  const detailText = sanitizeLearnerCopy(detail?.content);
  for (const p of passages) {
    const text = sanitizeLearnerCopy(p?.passageText);
    if (!text && !p?.imageUrl) continue;
    const norm = text ? text.replace(/\s+/g, ' ').trim() : `img:${p.imageUrl}`;
    if (seenTexts.has(norm)) continue;
    seenTexts.add(norm);
    collected.push({
      passageCode: p.passageCode || `P${collected.length + 1}`,
      title: sanitizeLearnerCopy(p.title) || null,
      passageText: text,
      instructions: sanitizeLearnerCopy(p.instructions) || null,
      imageUrl: p.imageUrl || null,
    });
  }

  if (detailText) {
    const normDetail = detailText.replace(/\s+/g, ' ').trim();
    if (!seenTexts.has(normDetail) && (collected.length === 0 || !isSummaryOnlyBody(detail))) {
      collected.unshift({
        passageCode: 'LESSON_BODY',
        title: cleanLessonTitle(detail?.title, detail?.levelCode),
        passageText: detailText,
        instructions: null,
        imageUrl: detail?.imageUrl || null,
      });
    }
  }

  return collected;
}

/**
 * Builds the unified base step list before dynamic mistake review / completion state.
 * Note: interactive_quiz steps carry `progressWeight = step.questions.length` so the
 * top shell progress bar advances smoothly on every individual question.
 */
export function buildLessonSteps({
  detail,
  skillName,
  context = null,
  questions = [],
  passages = [],
  hasPractice = false,
  practiceLoading = false,
  /** Desktop-only Speaking/Writing practice-first launch. Mobile keeps the classic learn → quiz path. */
  practiceFirst = true,
}) {
  if (!detail) return [];

  let skillKind = resolveLessonSkillKind(skillName, detail, context);
  const vocabularies = Array.isArray(detail.vocabularies) ? detail.vocabularies : [];
  const kanjis = Array.isArray(detail.kanjis) ? detail.kanjis : [];
  const grammars = Array.isArray(detail.grammars) ? detail.grammars : [];
  const safeQuestions = Array.isArray(questions) ? questions : [];
  const safePassages = Array.isArray(passages) ? passages : [];
  const hasQuizStage = safeQuestions.length > 0 || hasPractice;

  // Mobile: do not use the new Speaking/Writing studio launch — fall back to classic vocab/grammar steps.
  if (!practiceFirst && (skillKind === 'speaking' || skillKind === 'writing')) {
    skillKind = grammars.length > 0 && vocabularies.length === 0 ? 'grammar' : 'vocab';
  }

  const steps = [];

  // Speaking / Writing (desktop): practice-first — theory stays collapsed; quick-check MCQ is optional.
  if (practiceFirst && (skillKind === 'speaking' || skillKind === 'writing')) {
    const practiceType = skillKind === 'speaking'
      ? STEP_TYPES.SPEAKING_PRACTICE
      : STEP_TYPES.WRITING_PRACTICE;
    steps.push({
      id: `${skillKind}-practice`,
      type: practiceType,
      skillKind,
      hasQuiz: hasQuizStage,
      questionCount: safeQuestions.length,
      practiceLoading,
      progressWeight: 1,
    });
    if (hasQuizStage) {
      steps.push({
        id: `transition-${skillKind}-quiz`,
        type: STEP_TYPES.TRANSITION_INTERSTITIAL,
        variant: 'quiz_intro',
        skillKind,
        questionCount: safeQuestions.length,
        isQuizOnlyStart: true,
        practiceLoading,
        progressWeight: 1,
      });
      steps.push({
        id: 'quiz-main',
        type: STEP_TYPES.INTERACTIVE_QUIZ,
        skillKind,
        questions: safeQuestions,
        passages: safePassages,
        readingPassages: [],
        lessonAudioUrl: detail.audioUrl || null,
        lessonTranscript: sanitizeLearnerCopy(detail.content) || '',
        progressWeight: Math.max(1, safeQuestions.length),
      });
    }
    return steps;
  }

  if (skillKind === 'listening') {
    const summaryText = sanitizeLearnerCopy(detail.content) || '';
    if (hasQuizStage) {
      steps.push({
        id: 'quiz-main',
        type: STEP_TYPES.INTERACTIVE_QUIZ,
        skillKind,
        questions: safeQuestions,
        passages: safePassages,
        readingPassages: [],
        lessonAudioUrl: detail.audioUrl || null,
        lessonTranscript: summaryText,
        progressWeight: Math.max(1, safeQuestions.length),
      });
    } else {
      steps.push({
        id: 'pre-listening',
        type: STEP_TYPES.PRE_LISTENING,
        skillKind,
        title: cleanLessonTitle(detail.title, detail.levelCode),
        description: summaryText,
        vocabularies: vocabularies.slice(0, 8),
        lessonAudioUrl: detail.audioUrl || null,
        videoUrl: detail.videoUrl || null,
        imageUrl: detail.imageUrl || null,
        questionCount: safeQuestions.length,
        practiceLoading,
        progressWeight: 1,
      });
    }
  } else if (skillKind === 'reading') {
    const readingPassages = extractDistinctReadingPassages(detail, safePassages);
    const lessonTranscript = sanitizeLearnerCopy(detail.content) || '';
    if (hasQuizStage) {
      steps.push({
        id: 'quiz-main',
        type: STEP_TYPES.INTERACTIVE_QUIZ,
        skillKind,
        questions: safeQuestions,
        passages: safePassages,
        readingPassages,
        lessonAudioUrl: detail.audioUrl || null,
        lessonTranscript,
        progressWeight: Math.max(1, safeQuestions.length),
      });
    } else if (readingPassages.length > 0 || vocabularies.length > 0 || grammars.length > 0 || practiceLoading) {
      steps.push({
        id: 'reading-passage',
        type: STEP_TYPES.READING_PASSAGE,
        skillKind,
        passages: readingPassages,
        vocabularies,
        grammars,
        practiceLoading,
        progressWeight: 1,
      });
    }
  } else if (skillKind === 'grammar') {
    const grammarChunks = chunkItems(grammars, grammars.length <= 3 ? 1 : 2);
    const hasSubstantiveMedia = Boolean(
      detail.videoUrl || detail.audioUrl || detail.imageUrl || detail.attachmentUrl
      || (detail.content?.trim() && !isSummaryOnlyBody(detail)),
    );
    if (hasSubstantiveMedia) {
      steps.push({
        id: 'lesson-media',
        type: STEP_TYPES.LESSON_MEDIA,
        skillKind,
        progressWeight: 1,
      });
    }

    // Interleave quick 1-question micro-checks between early grammar groups when multiple groups & questions exist.
    const maxMicroChecks = grammarChunks.length >= 2 && safeQuestions.length >= 2
      ? Math.min(grammarChunks.length - 1, Math.floor(safeQuestions.length / 2))
      : 0;

    let microQuestionCursor = 0;
    grammarChunks.forEach((items, idx) => {
      steps.push({
        id: `grammar-${idx}`,
        type: STEP_TYPES.GRAMMAR_CARD,
        skillKind,
        items,
        chunkIndex: idx,
        chunkCount: grammarChunks.length,
        progressWeight: 1,
      });
      if (idx < maxMicroChecks && safeQuestions[microQuestionCursor]) {
        const microQuestion = safeQuestions[microQuestionCursor];
        steps.push({
          id: `micro-check-${microQuestion.questionId}`,
          type: STEP_TYPES.MICRO_CHECK,
          skillKind,
          question: microQuestion,
          passages: safePassages,
          progressWeight: 1,
        });
        microQuestionCursor += 1;
      }
    });

    if (vocabularies.length > 0) {
      chunkItems(vocabularies, 6).forEach((items, idx, all) => {
        steps.push({
          id: `vocab-${idx}`,
          type: STEP_TYPES.VOCAB_LIST,
          skillKind,
          items,
          chunkIndex: idx,
          chunkCount: all.length,
          progressWeight: 1,
        });
      });
    }

    const remainingQuestions = safeQuestions.slice(microQuestionCursor);
    if (hasQuizStage && (remainingQuestions.length > 0 || safeQuestions.length === 0)) {
      steps.push({
        id: 'transition-grammar',
        type: STEP_TYPES.TRANSITION_INTERSTITIAL,
        variant: 'quiz_intro',
        skillKind,
        questionCount: remainingQuestions.length || safeQuestions.length,
        isQuizOnlyStart: grammars.length === 0 && !hasSubstantiveMedia,
        practiceLoading,
        progressWeight: 1,
      });
      steps.push({
        id: 'quiz-main',
        type: STEP_TYPES.INTERACTIVE_QUIZ,
        skillKind,
        questions: remainingQuestions,
        passages: safePassages,
        progressWeight: Math.max(1, remainingQuestions.length),
      });
    }
  } else if (skillKind === 'kanji') {
    const hasSubstantiveMedia = Boolean(
      detail.videoUrl || detail.audioUrl || detail.imageUrl || detail.attachmentUrl
      || (detail.content?.trim() && !isSummaryOnlyBody(detail)),
    );
    if (hasSubstantiveMedia) {
      steps.push({ id: 'lesson-media', type: STEP_TYPES.LESSON_MEDIA, skillKind, progressWeight: 1 });
    }

    const kanjiChunks = chunkItems(kanjis, 4);
    kanjiChunks.forEach((items, idx) => {
      steps.push({
        id: `kanji-${idx}`,
        type: STEP_TYPES.KANJI_INTRO,
        skillKind,
        items,
        vocabularies,
        chunkIndex: idx,
        chunkCount: kanjiChunks.length,
        progressWeight: 1,
      });
    });

    if (kanjis.length > 0) {
      steps.push({
        id: 'flashcard-kanji',
        type: STEP_TYPES.FLASHCARD_DRILL,
        skillKind,
        cardKind: 'kanji',
        cards: mapKanjiCards(kanjis, vocabularies),
        progressWeight: 1,
      });
    }

    if (vocabularies.length > 0) {
      chunkItems(vocabularies, 6).forEach((items, idx, all) => {
        steps.push({
          id: `vocab-${idx}`,
          type: STEP_TYPES.VOCAB_LIST,
          skillKind,
          items,
          chunkIndex: idx,
          chunkCount: all.length,
          progressWeight: 1,
        });
      });
    }

    if (hasQuizStage) {
      steps.push({
        id: 'transition-kanji',
        type: STEP_TYPES.TRANSITION_INTERSTITIAL,
        variant: 'quiz_intro',
        skillKind,
        questionCount: safeQuestions.length,
        isQuizOnlyStart: kanjis.length === 0 && vocabularies.length === 0 && !hasSubstantiveMedia,
        practiceLoading,
        progressWeight: 1,
      });
      steps.push({
        id: 'quiz-main',
        type: STEP_TYPES.INTERACTIVE_QUIZ,
        skillKind,
        questions: safeQuestions,
        passages: safePassages,
        progressWeight: Math.max(1, safeQuestions.length),
      });
    }
  } else {
    // Vocabulary (default)
    const hasSubstantiveMedia = Boolean(
      detail.videoUrl || detail.audioUrl || detail.imageUrl || detail.attachmentUrl
      || (detail.content?.trim() && !isSummaryOnlyBody(detail)),
    );
    if (hasSubstantiveMedia) {
      steps.push({ id: 'lesson-media', type: STEP_TYPES.LESSON_MEDIA, skillKind, progressWeight: 1 });
    }

    const vocabChunks = chunkItems(vocabularies, 7);
    vocabChunks.forEach((items, idx) => {
      steps.push({
        id: `vocab-${idx}`,
        type: STEP_TYPES.VOCAB_LIST,
        skillKind,
        items,
        chunkIndex: idx,
        chunkCount: vocabChunks.length,
        progressWeight: 1,
      });
    });

    if (vocabularies.length > 0) {
      steps.push({
        id: 'flashcard-vocab',
        type: STEP_TYPES.FLASHCARD_DRILL,
        skillKind,
        cardKind: 'vocab',
        cards: mapVocabCards(vocabularies),
        progressWeight: 1,
      });
    }

    if (kanjis.length > 0) {
      chunkItems(kanjis, 4).forEach((items, idx, all) => {
        steps.push({
          id: `kanji-${idx}`,
          type: STEP_TYPES.KANJI_INTRO,
          skillKind,
          items,
          vocabularies,
          chunkIndex: idx,
          chunkCount: all.length,
          progressWeight: 1,
        });
      });
    }

    if (grammars.length > 0) {
      chunkItems(grammars, 2).forEach((items, idx, all) => {
        steps.push({
          id: `grammar-${idx}`,
          type: STEP_TYPES.GRAMMAR_CARD,
          skillKind,
          items,
          chunkIndex: idx,
          chunkCount: all.length,
          progressWeight: 1,
        });
      });
    }

    if (hasQuizStage) {
      steps.push({
        id: 'transition-vocab',
        type: STEP_TYPES.TRANSITION_INTERSTITIAL,
        variant: 'quiz_intro',
        skillKind,
        questionCount: safeQuestions.length,
        isQuizOnlyStart: vocabularies.length === 0 && kanjis.length === 0 && grammars.length === 0 && !hasSubstantiveMedia,
        practiceLoading,
        progressWeight: 1,
      });
      steps.push({
        id: 'quiz-main',
        type: STEP_TYPES.INTERACTIVE_QUIZ,
        skillKind,
        questions: safeQuestions,
        passages: safePassages,
        progressWeight: Math.max(1, safeQuestions.length),
      });
    }
  }

  // Fallback if an API lesson has neither knowledge nor quiz items
  if (steps.length === 0 && hasQuizStage) {
    if (skillKind !== 'reading' && skillKind !== 'listening') {
      steps.push({
        id: 'transition-fallback',
        type: STEP_TYPES.TRANSITION_INTERSTITIAL,
        variant: 'quiz_intro',
        skillKind,
        questionCount: safeQuestions.length,
        isQuizOnlyStart: true,
        practiceLoading,
        progressWeight: 1,
      });
    }
    steps.push({
      id: 'quiz-main',
      type: STEP_TYPES.INTERACTIVE_QUIZ,
      skillKind,
      questions: safeQuestions,
      passages: safePassages,
      readingPassages: [],
      lessonAudioUrl: detail.audioUrl || null,
      lessonTranscript: sanitizeLearnerCopy(detail.content) || '',
      progressWeight: Math.max(1, safeQuestions.length),
    });
  }

  return steps;
}
