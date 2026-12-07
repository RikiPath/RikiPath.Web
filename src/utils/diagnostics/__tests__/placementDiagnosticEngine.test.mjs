import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  resolveSkillDiagnosticTier,
  normalizePlacementInput,
  diagnosePlacement,
  comparePlacementDiagnostics,
  diagnoseLearningRhythm,
  diagnoseLessonSummary,
  diagnoseMockExamResult,
  diagnoseCourseFinalAssessment,
  diagnosePreFinalReadiness,
} from '../index.js';

describe('placementDiagnosticEngine', () => {
  it('diagnoses exact screenshot case (dual accuracy 25% vs 16.7%, P01+P02, vocab_ok_grammar_reading_low, T02, distinct 6-tier badges)', () => {
    const diag = diagnosePlacement({
      baseLevel: 'N5',
      targetLevel: 'N4',
      correctCount: 5,
      evaluatedCount: 20,
      totalCount: 30,
      unevaluatedCount: 10,
      timeSpentMinutes: 45,
      expectedMinutes: 30,
      skills: {
        vocabulary: { basePct: 60, targetPct: 20 },
        grammar: { basePct: 20, targetPct: 0 },
        reading: { basePct: 0, targetPct: 0 },
        listening: { evaluated: false },
      },
    });

    assert.equal(diag.input.evaluatedAccuracy, 25);
    assert.equal(diag.input.overallAccuracy, 16.7);
    assert.ok(diag.partialNotice);
    assert.equal(diag.partialNotice.unevaluatedCount, 10);
    assert.equal(diag.archetype.code, 'P01');
    assert.equal(diag.gradedArchetype.code, 'P02');
    assert.equal(diag.crossSkill.ruleId, 'vocab_ok_grammar_reading_low');
    assert.equal(diag.pacing.code, 'T02');

    const byKey = Object.fromEntries(diag.skillDiagnostics.map((s) => [s.skillKey, s]));
    assert.equal(byKey.vocabulary.tier, 2);
    assert.equal(byKey.vocabulary.tone, 'orange');
    assert.equal(byKey.vocabulary.statusLabel, 'Cần củng cố nền');
    assert.equal(byKey.grammar.tier, 1);
    assert.equal(byKey.grammar.tone, 'danger');
    assert.equal(byKey.reading.tier, 1);
    assert.equal(byKey.listening.tier, 0);
    assert.equal(byKey.listening.tone, 'neutral');
    assert.ok(byKey.grammar.sevenDayFocus.length === 2);
    assert.match(byKey.grammar.action.to, /^\/lessons\/\?category=grammar/);
  });

  it('normalizes real Backend PlacementAttemptResultResponse DTO with hasAudioEvidence=false on Listening', () => {
    const dto = {
      attemptId: 5,
      totalQuestions: 40,
      evaluatedQuestionCount: 30,
      evaluatedCorrectCount: 5,
      unevaluatedQuestionCount: 10,
      durationSeconds: 2700,
      timeLimitMinutes: null,
      screeningLevelName: 'N4',
      recommendedTargetJlptLevelName: 'N4',
      sections: [
        { languageSkillName: 'Vocabulary', jlptLevelName: 'N5', hasAudioEvidence: false, correctCount: 3, totalCount: 5, scorePercent: 60 },
        { languageSkillName: 'Vocabulary', jlptLevelName: 'N4', hasAudioEvidence: false, correctCount: 1, totalCount: 5, scorePercent: 20 },
        { languageSkillName: 'Grammar', jlptLevelName: 'N5', hasAudioEvidence: false, correctCount: 1, totalCount: 5, scorePercent: 20 },
        { languageSkillName: 'Grammar', jlptLevelName: 'N4', hasAudioEvidence: false, correctCount: 0, totalCount: 5, scorePercent: 0 },
        { languageSkillName: 'Reading', jlptLevelName: 'N5', hasAudioEvidence: false, correctCount: 0, totalCount: 5, scorePercent: 0 },
        { languageSkillName: 'Reading', jlptLevelName: 'N4', hasAudioEvidence: false, correctCount: 0, totalCount: 5, scorePercent: 0 },
        { languageSkillName: 'Listening', jlptLevelName: 'N5', hasAudioEvidence: false, correctCount: 0, totalCount: 5, scorePercent: 0 },
        { languageSkillName: 'Listening', jlptLevelName: 'N4', hasAudioEvidence: false, correctCount: 0, totalCount: 5, scorePercent: 0 },
      ],
    };

    const diag = diagnosePlacement(dto);
    assert.equal(diag.input.baseLevel, 'N5');
    assert.equal(diag.input.targetLevel, 'N4');
    assert.equal(diag.input.evaluatedAccuracy, 16.7);
    assert.equal(diag.input.overallAccuracy, 12.5);
    assert.equal(diag.input.skills.listening.evaluated, false);
    assert.equal(diag.gradedArchetype.code, 'P02');
    assert.equal(diag.crossSkill.ruleId, 'vocab_ok_grammar_reading_low');
    assert.equal(diag.pacing.code, 'T02');
  });

  it('maps all 6 skill diagnostic tiers accurately', () => {
    assert.equal(resolveSkillDiagnosticTier({ evaluated: false }).tier, 0);
    assert.equal(resolveSkillDiagnosticTier({ basePct: 25, targetPct: 10 }).tier, 1);
    assert.equal(resolveSkillDiagnosticTier({ basePct: 60, targetPct: 20 }).tier, 2);
    assert.equal(resolveSkillDiagnosticTier({ basePct: 80, targetPct: 35 }).tier, 3);
    assert.equal(resolveSkillDiagnosticTier({ basePct: 75, targetPct: 60 }).tier, 4);
    assert.equal(resolveSkillDiagnosticTier({ basePct: 85, targetPct: 85 }).tier, 5);
  });

  it('classifies archetypes P03, P04, P05, P06, P07, P08, P09', () => {
    // P03: Level-up bottleneck
    const p03 = diagnosePlacement({
      baseLevel: 'N5',
      targetLevel: 'N4',
      skills: {
        vocabulary: { basePct: 80, targetPct: 30 },
        grammar: { basePct: 75, targetPct: 25 },
        reading: { basePct: 70, targetPct: 20 },
        listening: { basePct: 80, targetPct: 30 },
      },
    });
    assert.equal(p03.archetype.code, 'P03');

    // P04: Spiky profile
    const p04 = diagnosePlacement({
      targetLevel: 'N4',
      skills: {
        vocabulary: { targetPct: 85 },
        grammar: { targetPct: 75 },
        reading: { targetPct: 70 },
        listening: { targetPct: 20 },
      },
    });
    assert.equal(p04.archetype.code, 'P04');

    // P05: Flat early
    const p05 = diagnosePlacement({
      targetLevel: 'N4',
      skills: {
        vocabulary: { targetPct: 48 },
        grammar: { targetPct: 42 },
        reading: { targetPct: 40 },
        listening: { targetPct: 50 },
      },
    });
    assert.equal(p05.archetype.code, 'P05');

    // P06: Solid mid
    const p06 = diagnosePlacement({
      baseLevel: 'N5',
      targetLevel: 'N4',
      skills: {
        vocabulary: { basePct: 75, targetPct: 60 },
        grammar: { basePct: 70, targetPct: 55 },
        reading: { basePct: 68, targetPct: 52 },
        listening: { basePct: 72, targetPct: 58 },
      },
    });
    assert.equal(p06.archetype.code, 'P06');

    // P07: Near target
    const p07 = diagnosePlacement({
      baseLevel: 'N5',
      targetLevel: 'N4',
      skills: {
        vocabulary: { basePct: 85, targetPct: 78 },
        grammar: { basePct: 82, targetPct: 75 },
        reading: { basePct: 80, targetPct: 72 },
        listening: { basePct: 85, targetPct: 74 },
      },
    });
    assert.equal(p07.archetype.code, 'P07');

    // P08: Exceeding target -> recommends upgrade
    const p08 = diagnosePlacement({
      baseLevel: 'N5',
      targetLevel: 'N4',
      skills: {
        vocabulary: { basePct: 95, targetPct: 90 },
        grammar: { basePct: 90, targetPct: 88 },
        reading: { basePct: 88, targetPct: 86 },
        listening: { basePct: 92, targetPct: 90 },
      },
    });
    assert.equal(p08.archetype.code, 'P08');
    assert.equal(p08.archetype.recommendUpgradeLevel, 'N3');

    // P09: Anomalous inversion (Target higher than Base by >= 20%)
    const p09 = diagnosePlacement({
      baseLevel: 'N5',
      targetLevel: 'N4',
      skills: {
        vocabulary: { basePct: 25, targetPct: 65 },
        grammar: { basePct: 30, targetPct: 55 },
        reading: { basePct: 40, targetPct: 60 },
        listening: { basePct: 35, targetPct: 60 },
      },
    });
    assert.equal(p09.archetype.code, 'P09');
  });

  it('triggers remaining 5 cross-skill root cause rules cleanly', () => {
    const grammarStrong = diagnosePlacement({
      targetLevel: 'N4',
      skills: {
        vocabulary: { targetPct: 25 },
        grammar: { targetPct: 70 },
        reading: { targetPct: 30 },
        listening: { targetPct: 50 },
      },
    });
    assert.equal(grammarStrong.crossSkill.ruleId, 'grammar_ok_vocab_reading_low');

    const readingBottleneck = diagnosePlacement({
      targetLevel: 'N4',
      skills: {
        vocabulary: { targetPct: 75 },
        grammar: { targetPct: 70 },
        reading: { targetPct: 30 },
        listening: { targetPct: 60 },
      },
    });
    assert.equal(readingBottleneck.crossSkill.ruleId, 'foundation_ok_reading_low');

    const readingOverListening = diagnosePlacement({
      targetLevel: 'N4',
      skills: {
        vocabulary: { targetPct: 75 },
        grammar: { targetPct: 70 },
        reading: { targetPct: 75 },
        listening: { targetPct: 25 },
      },
    });
    assert.equal(readingOverListening.crossSkill.ruleId, 'reading_ok_listening_low');

    const listeningOverReading = diagnosePlacement({
      targetLevel: 'N4',
      skills: {
        vocabulary: { targetPct: 30 },
        grammar: { targetPct: 55 },
        reading: { targetPct: 30 },
        listening: { targetPct: 80 },
      },
    });
    assert.equal(listeningOverReading.crossSkill.ruleId, 'listening_ok_reading_low');

    const balanced = diagnosePlacement({
      targetLevel: 'N4',
      skills: {
        vocabulary: { targetPct: 70 },
        grammar: { targetPct: 65 },
        reading: { targetPct: 68 },
        listening: { targetPct: 72 },
      },
    });
    assert.equal(balanced.crossSkill.ruleId, 'balanced_progression');
  });

  it('detects all 5 pacing profiles T01–T05', () => {
    const baseSkills = { vocabulary: { targetPct: 30 }, grammar: { targetPct: 30 }, reading: { targetPct: 30 }, listening: { targetPct: 30 } };
    const highSkills = { vocabulary: { targetPct: 85 }, grammar: { targetPct: 85 }, reading: { targetPct: 85 }, listening: { targetPct: 85 } };

    assert.equal(diagnosePlacement({ skills: baseSkills, correctCount: 6, evaluatedCount: 20, totalCount: 20, timeSpentMinutes: 8, expectedMinutes: 40 }).pacing.code, 'T01');
    assert.equal(diagnosePlacement({ skills: baseSkills, correctCount: 6, evaluatedCount: 20, totalCount: 20, timeSpentMinutes: 36, expectedMinutes: 40 }).pacing.code, 'T02');
    assert.equal(diagnosePlacement({ skills: highSkills, correctCount: 16, evaluatedCount: 20, totalCount: 20, timeSpentMinutes: 36, expectedMinutes: 40 }).pacing.code, 'T03');
    assert.equal(diagnosePlacement({ skills: highSkills, correctCount: 18, evaluatedCount: 20, totalCount: 20, timeSpentMinutes: 20, expectedMinutes: 40 }).pacing.code, 'T04');
    assert.equal(diagnosePlacement({ skills: { vocabulary: { targetPct: 60 }, grammar: { targetPct: 60 }, reading: { targetPct: 60 }, listening: { targetPct: 60 } }, correctCount: 12, evaluatedCount: 20, totalCount: 20, timeSpentMinutes: 28, expectedMinutes: 40 }).pacing.code, 'T05');
  });

  it('diagnoses all 6 comparison scenarios C01–C06', () => {
    const mk = (v, g, r, l, lvl = 'N4') => ({
      targetLevel: lvl,
      skills: { vocabulary: { targetPct: v }, grammar: { targetPct: g }, reading: { targetPct: r }, listening: { targetPct: l } },
    });

    assert.equal(comparePlacementDiagnostics(mk(40, 40, 40, 40), mk(75, 65, 60, 60)).code, 'C01');
    assert.equal(comparePlacementDiagnostics(mk(65, 65, 25, 65), mk(65, 68, 50, 65)).code, 'C02');
    assert.equal(comparePlacementDiagnostics(mk(40, 70, 50, 50), mk(75, 50, 50, 50)).code, 'C03');
    assert.equal(comparePlacementDiagnostics(mk(50, 50, 50, 50), mk(52, 48, 53, 50)).code, 'C04');
    assert.equal(comparePlacementDiagnostics(mk(65, 65, 65, 65), mk(50, 50, 50, 50)).code, 'C05');
    assert.equal(comparePlacementDiagnostics(mk(70, 70, 70, 70, 'N5'), mk(60, 60, 60, 60, 'N4')).code, 'C06');

    // Partial skill difference on same level attaches scopeNotice while comparing common skills
    const partialCmp = comparePlacementDiagnostics(
      { targetLevel: 'N4', skills: { vocabulary: { targetPct: 40 }, grammar: { targetPct: 30 }, reading: { targetPct: 30 }, listening: { evaluated: false } } },
      mk(60, 55, 50, 60, 'N4'),
    );
    assert.equal(partialCmp.hasScopeDifference, true);
    assert.ok(partialCmp.scopeNotice);
    assert.equal(partialCmp.code, 'C01');
  });
});

describe('roadmapInsightEngine, lessonSummaryFeedbackEngine, mockExamDiagnosticEngine', () => {
  it('detects learning rhythm cases R01–R06', () => {
    assert.equal(diagnoseLearningRhythm({ completedCount: 0 }).code, 'R01');
    assert.equal(diagnoseLearningRhythm({ completedCount: 5, daysSinceLastActivity: 4 }).code, 'R03');
    assert.equal(diagnoseLearningRhythm({ completedCount: 40, stageIndex: 3, totalStages: 3, stageCompletedCount: 4, stageTotalCount: 10 }).code, 'R06');
    assert.equal(diagnoseLearningRhythm({ completedCount: 18, stageIndex: 1, totalStages: 3, stageCompletedCount: 9, stageTotalCount: 10 }).code, 'R05');
    assert.equal(diagnoseLearningRhythm({ completedCount: 6, recentSkillCodes: ['vocab', 'grammar', 'vocab', 'kanji', 'grammar'] }).code, 'R04');
    assert.equal(diagnoseLearningRhythm({ completedCount: 10, streakDays: 6, stageIndex: 1, totalStages: 3, stageCompletedCount: 5, stageTotalCount: 15 }).code, 'R02');
  });

  it('detects lesson summary scenarios L01–L05', () => {
    assert.equal(diagnoseLessonSummary({ skillKind: 'vocab', totalQuestions: 10, firstTryMistakeCount: 0, struggledCardCount: 0 }).code, 'L01');
    assert.equal(diagnoseLessonSummary({ skillKind: 'grammar', totalQuestions: 10, firstTryMistakeCount: 2, maxCombo: 3 }).code, 'L02');
    assert.equal(diagnoseLessonSummary({ skillKind: 'vocab', totalQuestions: 10, firstTryMistakeCount: 5 }).code, 'L03');
    assert.equal(diagnoseLessonSummary({ skillKind: 'reading', totalQuestions: 6, firstTryMistakeCount: 1, usedTranslation: false }).code, 'L04');
    const l05 = diagnoseLessonSummary({ skillKind: 'grammar', totalQuestions: 10, firstTryMistakeCount: 1, maxCombo: 7 });
    assert.equal(l05.code, 'L05');
    assert.equal(l05.comboHighlight.count, 7);
  });

  it('detects mock exam & practice set diagnostic scenarios E01–E04', () => {
    const secsOk = [
      { name: 'Kiến thức ngôn ngữ', score: 42, passingScore: 19, maxScore: 60, isPassed: true },
      { name: 'Đọc hiểu', score: 35, passingScore: 19, maxScore: 60, isPassed: true },
      { name: 'Nghe hiểu', score: 40, passingScore: 19, maxScore: 60, isPassed: true },
    ];
    assert.equal(diagnoseMockExamResult({ mode: 'mock', score180: 117, passingScore: 90, simulatedPassed: true, sections: secsOk }).code, 'E01');

    const secsCutoff = [
      { name: 'Kiến thức ngôn ngữ', score: 52, passingScore: 19, maxScore: 60, isPassed: true },
      { name: 'Đọc hiểu', score: 15, passingScore: 19, maxScore: 60, isPassed: false },
      { name: 'Nghe hiểu', score: 40, passingScore: 19, maxScore: 60, isPassed: true },
    ];
    assert.equal(diagnoseMockExamResult({ mode: 'mock', score180: 107, passingScore: 90, simulatedPassed: false, sections: secsCutoff }).code, 'E02');

    assert.equal(diagnoseMockExamResult({ mode: 'mock', score180: 82, passingScore: 90, sections: secsOk }).code, 'E03');
    assert.equal(diagnoseMockExamResult({ mode: 'mock', score180: 55, passingScore: 90, sections: secsOk }).code, 'E04');
    assert.equal(diagnoseMockExamResult({ mode: 'practice', accuracyPct: 50 }).code, 'E04');
  });
});

describe('courseFinalDiagnosticEngine', () => {
  it('diagnoses F02 breakthrough growth (30% -> 70%) paired with high attendance & homework progression', () => {
    const report = diagnoseCourseFinalAssessment({
      cohortContext: { targetLevelCode: 'N5' },
      finalAssessment: {
        availability: 'Completed',
        levelCode: 'N5',
        overallScorePercent: 70,
        passThresholdPercent: 60,
        skills: [
          { skillCode: 'vocabulary', scorePercent: 80, correctCount: 4, totalCount: 5 },
          { skillCode: 'grammar', scorePercent: 70, correctCount: 7, totalCount: 10 },
          { skillCode: 'reading', scorePercent: 65, correctCount: 3, totalCount: 5 },
          { skillCode: 'listening', scorePercent: 65, correctCount: 3, totalCount: 5 },
        ],
      },
      comparison: {
        isComparable: true,
        baselineOverallPercent: 30,
        currentOverallPercent: 70,
        overallDeltaPercent: 40,
        mostImprovedSkill: 'vocabulary',
        mostImprovedDeltaPercent: 40,
        skillComparisons: [
          { skillCode: 'vocabulary', baselineScorePercent: 40, currentScorePercent: 80, deltaPercent: 40, status: 'Improved' },
          { skillCode: 'grammar', baselineScorePercent: 30, currentScorePercent: 70, deltaPercent: 40, status: 'Improved' },
          { skillCode: 'reading', baselineScorePercent: 20, currentScorePercent: 65, deltaPercent: 45, status: 'Improved' },
          { skillCode: 'listening', baselineScorePercent: 30, currentScorePercent: 65, deltaPercent: 35, status: 'Improved' },
        ],
      },
      inClassCompetency: {
        hasClassStarted: true,
        attendancePresentCount: 9,
        attendanceMarkedCount: 10,
        attendanceRatePercent: 90,
        averageHomeworkScore10: 7.4,
        homeworkStats: { assignedCount: 10, submittedCount: 10 },
        homeworkScoreTimeline: [
          { title: 'Bài 1', score10: 5.5 },
          { title: 'Bài 10', score10: 9.0 },
        ],
      },
    });

    assert.equal(report.outcome.code, 'F02');
    assert.equal(report.processCorrelation.patternId, 'consistent_growth');
    assert.equal(report.skillDiagnostics.length, 4);
    assert.ok(report.skillDiagnostics[0].focusBullets.length === 2);
  });

  it('diagnoses F01 mastery, F03 single bottleneck, F04 tradeoff, F05 effort gap, and F07 standalone final', () => {
    const f01 = diagnoseCourseFinalAssessment({
      cohortContext: { targetLevelCode: 'N5' },
      finalAssessment: {
        availability: 'Completed',
        levelCode: 'N5',
        overallScorePercent: 86,
        passThresholdPercent: 60,
        skills: [
          { skillCode: 'vocabulary', scorePercent: 90, correctCount: 9, totalCount: 10 },
          { skillCode: 'grammar', scorePercent: 85, correctCount: 8, totalCount: 10 },
          { skillCode: 'reading', scorePercent: 80, correctCount: 8, totalCount: 10 },
          { skillCode: 'listening', scorePercent: 88, correctCount: 9, totalCount: 10 },
        ],
      },
      comparison: {
        isComparable: true,
        baselineOverallPercent: 60,
        currentOverallPercent: 86,
        overallDeltaPercent: 26,
        skillComparisons: [
          { skillCode: 'vocabulary', baselineScorePercent: 65, currentScorePercent: 90, deltaPercent: 25 },
          { skillCode: 'grammar', baselineScorePercent: 60, currentScorePercent: 85, deltaPercent: 25 },
          { skillCode: 'reading', baselineScorePercent: 55, currentScorePercent: 80, deltaPercent: 25 },
          { skillCode: 'listening', baselineScorePercent: 60, currentScorePercent: 88, deltaPercent: 28 },
        ],
      },
    });
    assert.equal(f01.outcome.code, 'F01');
    assert.equal(f01.outcome.recommendNextLevel, 'N4');

    const f03 = diagnoseCourseFinalAssessment({
      cohortContext: { targetLevelCode: 'N4' },
      finalAssessment: {
        availability: 'Completed',
        overallScorePercent: 65,
        passThresholdPercent: 60,
        skills: [
          { skillCode: 'vocabulary', scorePercent: 75 },
          { skillCode: 'grammar', scorePercent: 70 },
          { skillCode: 'reading', scorePercent: 40 },
          { skillCode: 'listening', scorePercent: 70 },
        ],
      },
      comparison: {
        isComparable: true,
        baselineOverallPercent: 55,
        currentOverallPercent: 65,
        overallDeltaPercent: 10,
        skillComparisons: [
          { skillCode: 'vocabulary', baselineScorePercent: 65, currentScorePercent: 75, deltaPercent: 10 },
          { skillCode: 'grammar', baselineScorePercent: 60, currentScorePercent: 70, deltaPercent: 10 },
          { skillCode: 'reading', baselineScorePercent: 35, currentScorePercent: 40, deltaPercent: 5 },
          { skillCode: 'listening', baselineScorePercent: 60, currentScorePercent: 70, deltaPercent: 10 },
        ],
      },
    });
    assert.equal(f03.outcome.code, 'F03');
    assert.equal(f03.crossSkill.ruleId, 'foundation_ok_reading_low');

    const f04 = diagnoseCourseFinalAssessment({
      cohortContext: { targetLevelCode: 'N5' },
      finalAssessment: { availability: 'Completed', overallScorePercent: 60, passThresholdPercent: 60, skills: [] },
      comparison: {
        isComparable: true,
        baselineOverallPercent: 55,
        currentOverallPercent: 60,
        overallDeltaPercent: 5,
        skillComparisons: [
          { skillCode: 'vocabulary', baselineScorePercent: 50, currentScorePercent: 75, deltaPercent: 25 },
          { skillCode: 'grammar', baselineScorePercent: 65, currentScorePercent: 50, deltaPercent: -15 },
        ],
      },
    });
    assert.equal(f04.outcome.code, 'F04');

    const f05 = diagnoseCourseFinalAssessment({
      cohortContext: { targetLevelCode: 'N5' },
      finalAssessment: {
        availability: 'Completed',
        overallScorePercent: 52,
        passThresholdPercent: 60,
        skills: [
          { skillCode: 'vocabulary', scorePercent: 70 },
          { skillCode: 'grammar', scorePercent: 35 },
          { skillCode: 'reading', scorePercent: 35 },
        ],
      },
      comparison: {
        isComparable: true,
        baselineOverallPercent: 40,
        currentOverallPercent: 52,
        overallDeltaPercent: 12,
        skillComparisons: [
          { skillCode: 'vocabulary', baselineScorePercent: 55, currentScorePercent: 70, deltaPercent: 15 },
          { skillCode: 'grammar', baselineScorePercent: 30, currentScorePercent: 35, deltaPercent: 5 },
          { skillCode: 'reading', baselineScorePercent: 35, currentScorePercent: 35, deltaPercent: 0 },
        ],
      },
      inClassCompetency: { hasClassStarted: true, attendanceRatePercent: 90, averageHomeworkScore10: 8.1 },
      postCourseSupport: { meetsHomeworkThreshold: true },
    });
    assert.equal(f05.outcome.code, 'F05');
    assert.equal(f05.processCorrelation.patternId, 'exam_pressure_gap');

    const f07 = diagnoseCourseFinalAssessment({
      cohortContext: { targetLevelCode: 'N4' },
      finalAssessment: {
        availability: 'Completed',
        overallScorePercent: 68,
        passThresholdPercent: 60,
        skills: [
          { skillCode: 'vocabulary', scorePercent: 75, correctCount: 6, totalCount: 8 },
          { skillCode: 'grammar', scorePercent: 65, correctCount: 5, totalCount: 8 },
        ],
      },
      comparison: { isComparable: false, reasonCode: 'NO_BASELINE' },
    });
    assert.equal(f07.outcome.code, 'F07');

    const f06 = diagnoseCourseFinalAssessment({
      cohortContext: { targetLevelCode: 'N5' },
      finalAssessment: {
        availability: 'Completed',
        overallScorePercent: 38,
        passThresholdPercent: 60,
        skills: [
          { skillCode: 'vocabulary', scorePercent: 45 },
          { skillCode: 'grammar', scorePercent: 30 },
          { skillCode: 'reading', scorePercent: 35 },
          { skillCode: 'listening', scorePercent: 40 },
        ],
      },
      comparison: {
        isComparable: true,
        baselineOverallPercent: 30,
        currentOverallPercent: 38,
        overallDeltaPercent: 8,
        skillComparisons: [
          { skillCode: 'vocabulary', baselineScorePercent: 40, currentScorePercent: 45, deltaPercent: 5 },
          { skillCode: 'grammar', baselineScorePercent: 25, currentScorePercent: 30, deltaPercent: 5 },
          { skillCode: 'reading', baselineScorePercent: 25, currentScorePercent: 35, deltaPercent: 10 },
          { skillCode: 'listening', baselineScorePercent: 30, currentScorePercent: 40, deltaPercent: 10 },
        ],
      },
      inClassCompetency: { hasClassStarted: true, attendanceRatePercent: 50, homeworkStats: { assignedCount: 10, submittedCount: 4 } },
    });
    assert.equal(f06.outcome.code, 'F06');
    assert.equal(f06.processCorrelation.patternId, 'practice_gap_impact');
  });

  it('verifies 24 Skill x Tier diagnostic matrix populates unique diagnosis and 2 bullets for all tiers', () => {
    for (const [basePct, targetPct] of [[undefined, undefined], [20, 10], [60, 20], [80, 35], [75, 60], [85, 85]]) {
      const skills = {};
      for (const k of ['vocabulary', 'grammar', 'reading', 'listening']) {
        skills[k] = basePct == null ? { evaluated: false } : { basePct, targetPct };
      }
      const d = diagnosePlacement({ baseLevel: 'N5', targetLevel: 'N4', skills });
      assert.equal(d.skillDiagnostics.length, 4);
      for (const card of d.skillDiagnostics) {
        assert.ok(card.diagnosis.length > 10);
        assert.equal(card.sevenDayFocus.length, 2);
        assert.ok(card.action.to.startsWith('/lessons/'));
      }
    }
  });

  it('diagnoses pre-final readiness cleanly without inventing scores', () => {
    assert.equal(diagnosePreFinalReadiness({ finalAssessment: { availability: 'NotOpen' } }), null);

    const readinessNotOpen = diagnosePreFinalReadiness({
      cohortContext: { targetLevelCode: 'N5' },
      finalAssessment: { availability: 'NotOpen' },
      baselinePlacement: {
        targetLevelCode: 'N5',
        skills: [
          { skillCode: 'vocabulary', status: 'Assessed', scorePercent: 60, totalCount: 5 },
          { skillCode: 'reading', status: 'Assessed', scorePercent: 20, totalCount: 5 },
        ],
      },
      inClassCompetency: { hasClassStarted: true, averageHomeworkScore10: 8.2, attendanceRatePercent: 90 },
    });
    assert.equal(readinessNotOpen.code, 'strong_momentum');
    assert.match(readinessNotOpen.bottleneckNote, /Đọc hiểu/);

    const readinessOpen = diagnosePreFinalReadiness({
      cohortContext: { targetLevelCode: 'N5' },
      finalAssessment: { availability: 'Available' },
      baselinePlacement: { targetLevelCode: 'N5', skills: [{ skillCode: 'grammar', status: 'Assessed', scorePercent: 40, totalCount: 5 }] },
    });
    assert.equal(readinessOpen.code, 'ready_to_take');
  });

  it('enforces dual evaluated-scope clarity, Listening Tier 0 level alignment, and zero arbitrary time commitments', () => {
    const BANNED_RE = /7 ngày|14 ngày|ngày tới|phút\/ngày|phút\/tuần|mỗi ngày|hằng ngày|mỗi tuần|vượt 75%|mốc 75%|quá 60 giây|sau 24 giờ|ngày mai|sáng mai|chạm đáy|dịch từng chữ|ôm từ vựng|nhanh nản|tắc chữ|cày thêm đề|cày tiếp đề|sập bẫy|nhảy cóc|cảm tính|đọc lướt/i;

    // 1. Evaluated accuracy clarity (5/20 = 25%, 10 unevaluated -> 16.7% must NOT appear as evaluated accuracy)
    const partialDiag = diagnosePlacement({
      baseLevel: 'N5',
      targetLevel: 'N4',
      correctCount: 5,
      evaluatedCount: 20,
      totalCount: 30,
      unevaluatedCount: 10,
      timeSpentMinutes: 45,
      expectedMinutes: 45,
      skills: {
        vocabulary: { basePct: 60, targetPct: 20 },
        grammar: { basePct: 20, targetPct: 0 },
        reading: { basePct: 0, targetPct: 0 },
        listening: { evaluated: false },
      },
    });
    assert.match(partialDiag.partialNotice.scopeSummary, /25%.*5\/20 câu đã đánh giá/);
    assert.match(partialDiag.partialNotice.scopeSummary, /10 câu Nghe hiểu chưa đánh giá/);
    assert.doesNotMatch(partialDiag.partialNotice.scopeSummary, /16\.7%/);
    assert.doesNotMatch(partialDiag.partialNotice.message, /16\.7%/);
    assert.match(partialDiag.pacing.detail, /25%.*toàn bộ thời gian|toàn bộ thời gian.*25%/);

    // 2. Listening Tier 0 aligns with weak base N5 (< 70%) -> no N4 listening advice and CTA points to N5
    const listeningCard = partialDiag.skillDiagnostics.find((s) => s.skillKey === 'listening');
    assert.equal(listeningCard.tier, 0);
    assert.doesNotMatch([listeningCard.diagnosis, ...listeningCard.priorityFocus].join(' '), /N4/);
    assert.match(listeningCard.action.to, /level=N5$/);

    // When N5 base >= 70%, Tier 0 action can point to target N4
    const strongBaseDiag = diagnosePlacement({
      baseLevel: 'N5',
      targetLevel: 'N4',
      skills: {
        vocabulary: { basePct: 80, targetPct: 40 },
        grammar: { basePct: 80, targetPct: 40 },
        reading: { basePct: 75, targetPct: 35 },
        listening: { evaluated: false },
      },
    });
    const strongListening = strongBaseDiag.skillDiagnostics.find((s) => s.skillKey === 'listening');
    assert.match(strongListening.action.to, /level=N4$/);

    // 3. Collect all generated strings across every engine and verify ZERO banned phrases
    const collected = [];
    const collectStrings = (val) => {
      if (typeof val === 'string') collected.push(val);
      else if (Array.isArray(val)) val.forEach(collectStrings);
      else if (val && typeof val === 'object') Object.values(val).forEach(collectStrings);
    };

    collectStrings(partialDiag);
    for (const [b, t] of [[undefined, undefined], [20, 10], [60, 20], [80, 35], [75, 60], [85, 85]]) {
      collectStrings(diagnosePlacement({
        baseLevel: 'N5',
        targetLevel: 'N4',
        timeSpentMinutes: b === 20 ? 5 : 40,
        expectedMinutes: 30,
        skills: {
          vocabulary: b == null ? { evaluated: false } : { basePct: b, targetPct: t },
          grammar: b == null ? { evaluated: false } : { basePct: b, targetPct: t },
          reading: b == null ? { evaluated: false } : { basePct: b, targetPct: t },
          listening: b == null ? { evaluated: false } : { basePct: b, targetPct: t },
        },
      }));
    }
    collectStrings(comparePlacementDiagnostics(
      { targetLevel: 'N4', timeSpentMinutes: 40, skills: { vocabulary: { targetPct: 65 }, grammar: { targetPct: 65 }, reading: { targetPct: 65 }, listening: { targetPct: 65 } } },
      { targetLevel: 'N4', timeSpentMinutes: 15, skills: { vocabulary: { targetPct: 45 }, grammar: { targetPct: 45 }, reading: { targetPct: 45 }, listening: { targetPct: 45 } } },
    ));
    collectStrings(comparePlacementDiagnostics(
      { targetLevel: 'N4', skills: { vocabulary: { targetPct: 40 }, grammar: { targetPct: 70 }, reading: { targetPct: 50 }, listening: { targetPct: 50 } } },
      { targetLevel: 'N4', skills: { vocabulary: { targetPct: 75 }, grammar: { targetPct: 50 }, reading: { targetPct: 50 }, listening: { targetPct: 50 } } },
    ));
    collectStrings(diagnoseLearningRhythm({ completedCount: 0, nextSkillCode: 'grammar' }));
    collectStrings(diagnoseLearningRhythm({ completedCount: 5, daysSinceLastActivity: 4 }));
    collectStrings(diagnoseLearningRhythm({ completedCount: 10, streakDays: 6, stageIndex: 1, totalStages: 3, stageCompletedCount: 5, stageTotalCount: 15 }));
    collectStrings(diagnoseLearningRhythm({ completedCount: 4, streakDays: 2, stageIndex: 1, totalStages: 3, stageCompletedCount: 4, stageTotalCount: 15 }));
    collectStrings(diagnoseLessonSummary({ skillKind: 'grammar', totalQuestions: 10, firstTryMistakeCount: 5 }));
    collectStrings(diagnoseMockExamResult({ mode: 'practice', accuracyPct: 82 }));
    collectStrings(diagnoseMockExamResult({ mode: 'practice', accuracyPct: 65 }));
    collectStrings(diagnoseMockExamResult({ mode: 'practice', accuracyPct: 45 }));
    collectStrings(diagnoseMockExamResult({ mode: 'mock', score180: 60, passingScore: 90, sections: [] }));
    collectStrings(diagnoseCourseFinalAssessment({
      cohortContext: { targetLevelCode: 'N5' },
      finalAssessment: {
        availability: 'Completed',
        levelCode: 'N5',
        overallScorePercent: 40,
        passThresholdPercent: 60,
        skills: [
          { skillCode: 'vocabulary', scorePercent: 30 },
          { skillCode: 'grammar', scorePercent: 50 },
          { skillCode: 'reading', scorePercent: 35 },
          { skillCode: 'listening', scorePercent: 85 },
        ],
      },
      comparison: { isComparable: true, baselineOverallPercent: 35, currentOverallPercent: 40, overallDeltaPercent: 5, skillComparisons: [] },
    }));
    collectStrings(diagnosePreFinalReadiness({
      cohortContext: { targetLevelCode: 'N5' },
      finalAssessment: { availability: 'Available' },
      baselinePlacement: { targetLevelCode: 'N5', skills: [{ skillCode: 'grammar', status: 'Assessed', scorePercent: 40, totalCount: 5 }] },
    }));

    for (const s of collected) {
      assert.equal(BANNED_RE.test(s), false, `Found banned phrase in diagnostic output: "${s}"`);
    }
  });
});
