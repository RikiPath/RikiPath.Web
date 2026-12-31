import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Gauge, KeyRound, Languages, Plus, RotateCcw, Save, ShieldCheck, Sparkles, Trash2, Wand2 } from 'lucide-react';
import {
  Badge,
  Banner,
  Button,
  Card,
  ContextualErrorState,
  CustomSelect,
  Field,
  Input,
  SakuraLoader,
  Switch,
  Tabs,
  Textarea,
  confirmAction,
  notify,
  useUnsavedGuard,
} from '@/components/ui';
import AdminPageHeader from '@/features/admin/components/AdminPageHeader.jsx';
import { AdminWorkspace } from '@/features/admin/components/AdminPrimitives.jsx';
import { ADMIN_KEYS } from '@/features/admin/api/adminQueryKeys.js';
import {
  getAdminAiConfiguration,
  getAdminCertificateLevels,
  getAdminCertificateTypes,
  getAdminLanguageSkills,
  getCertificateSections,
  updateAdminAiConfiguration,
} from '@/features/admin/api/adminApi.js';
import { AdminShell } from '@/layouts';
import AdminAiPromptsPanel from '@/features/admin/components/AdminAiPromptsPanel.jsx';
import AdminAiVerificationPanel from '@/features/admin/components/AdminAiVerificationPanel.jsx';
import { useLocale } from '@/locales/locale.js';
import { formatVnDateTime } from '@/utils/vnDateTime.js';

const EMPTY_KEYS = { openAi: '', openRouter: '', gemini: ['', ''] };
const EMPTY_CLEAR_FLAGS = { openAi: false, openRouter: false, gemini: false };
const FALLBACK_GOAL_LEVELS_BY_CERT = {
  JLPT: ['N5', 'N4', 'N3', 'N2'],
  KANKEN: ['10-KYU', '9-KYU', '8-KYU', '7-KYU', '6-KYU', '5-KYU'],
  JSST: ['LV1-3', 'LV4-6', 'LV7-8', 'LV9-10'],
};
const CRITERIA_CERT_OPTIONS = [
  { code: 'JLPT', label: 'JLPT (N5 – N2)' },
  { code: 'KANKEN', label: 'Kanken (10-kyu – 5-kyu)' },
  { code: 'JSST', label: 'JSST (LV1-3 – LV9-10)' },
];
const CRITERIA_LEVEL_META = {
  PRE_N5: { cert: 'JLPT', rank: 0 },
  N5: { cert: 'JLPT', rank: 1 },
  N4: { cert: 'JLPT', rank: 2 },
  N3: { cert: 'JLPT', rank: 3 },
  N2: { cert: 'JLPT', rank: 4 },
  '10-KYU': { cert: 'KANKEN', rank: 1 },
  '9-KYU': { cert: 'KANKEN', rank: 2 },
  '8-KYU': { cert: 'KANKEN', rank: 3 },
  '7-KYU': { cert: 'KANKEN', rank: 4 },
  '6-KYU': { cert: 'KANKEN', rank: 5 },
  '5-KYU': { cert: 'KANKEN', rank: 6 },
  'LV1-3': { cert: 'JSST', rank: 1 },
  'LV4-6': { cert: 'JSST', rank: 2 },
  'LV7-8': { cert: 'JSST', rank: 3 },
  'LV9-10': { cert: 'JSST', rank: 4 },
};
function criteriaLevelCert(code) {
  return CRITERIA_LEVEL_META[String(code || '').trim().toUpperCase()]?.cert || 'JLPT';
}
function criteriaLevelRank(code) {
  return CRITERIA_LEVEL_META[String(code || '').trim().toUpperCase()]?.rank ?? -1;
}
function formatCriteriaLevelLabel(code, tr) {
  const upper = String(code || '').trim().toUpperCase();
  if (upper === 'PRE_N5') return tr('Nhập môn tiếng Nhật');
  const cert = criteriaLevelCert(upper);
  if (cert === 'KANKEN') return `Kanken ${upper.toLowerCase()}`;
  if (cert === 'JSST') return `JSST ${upper}`;
  return `JLPT ${upper}`;
}

const NUMBER_RULES = {
  'OpenAI.learningPathMaxOutputTokens': [1, 100000],
  'OpenAI.timeoutSeconds': [1, 600],
  'OpenAI.maxOutputTokens': [1, 100000],
  'openRouter.timeoutSeconds': [1, 120],
  'openRouter.maxOutputTokens': [1, 100000],
  'gemini.timeoutSeconds': [1, 120],
  'translation.maxTextLength': [1, 10000],
  'translation.dailyRequestsPerUser': [1, 10000],
  'translation.dailyTokensPerUser': [1, 10000000],
  'translation.cacheHours': [1, 168],
  'translation.providerTimeoutSeconds': [1, 120],
  'ai.rateLimit.maxRequestsPerUserPerDay': [1, 10000],
  'ai.rateLimit.maxTokensPerUserPerDay': [1, 10000000],
};

const MODEL_PATHS = [
  'OpenAI.learningPathModel',
  'OpenAI.contentModel',
  'OpenAI.reviewModel',
  'OpenAI.gradingModel',
  'OpenAI.speakingAudioModel',
  'OpenAI.ocrModel',
  'OpenAI.transcriptionModel',
  'openRouter.model',
];

function firstDefined(...values) {
  return values.find((value) => value !== undefined && value !== null);
}

function numberString(value) {
  return value === undefined || value === null ? '' : String(value);
}

function readPath(value, path) {
  return path.split('.').reduce((current, key) => current?.[key], value);
}

function writePath(value, path, nextValue) {
  const [head, ...tail] = path.split('.');
  if (tail.length === 0) return { ...value, [head]: nextValue };
  return {
    ...value,
    [head]: writePath(value?.[head] || {}, tail.join('.'), nextValue),
  };
}

function listFromText(value) {
  return String(value || '')
    .split(/[\n,;]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function linesFromText(value) {
  return String(value || '').split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
}

function normalizeSectionSkillCriteria(rule = {}) {
  const source = rule || {};
  const value = (camel, pascal, fallback) => firstDefined(source[camel], source[pascal], fallback);
  const goalCriteria = value('goalCriteria', 'GoalCriteria', []);
  return {
    certificateSectionCode: value('certificateSectionCode', 'CertificateSectionCode', ''),
    languageSkillCode: value('languageSkillCode', 'LanguageSkillCode', ''),
    targetPlacementScorePercent: numberString(value('targetPlacementScorePercent', 'TargetPlacementScorePercent', '')),
    goalCriteria: Array.isArray(goalCriteria) ? [...goalCriteria] : [],
  };
}

function normalizeCriteriaSet(criteria = {}) {
  const source = criteria || {};
  const value = (camel, pascal, fallback) => firstDefined(source[camel], source[pascal], fallback);
  const goalCriteria = value('goalCriteria', 'GoalCriteria', []);
  const sectionSkillCriteria = value('sectionSkillCriteria', 'SectionSkillCriteria', []);
  return {
    startingLevelCode: value('startingLevelCode', 'StartingLevelCode', ''),
    goalLevelCode: value('goalLevelCode', 'GoalLevelCode', ''),
    goalDescription: value('goalDescription', 'GoalDescription', ''),
    goalCriteria: Array.isArray(goalCriteria) ? [...goalCriteria] : [],
    sectionSkillCriteria: Array.isArray(sectionSkillCriteria) ? sectionSkillCriteria.map(normalizeSectionSkillCriteria) : [],
    adminSkillWeightInfluencePercent: value('adminSkillWeightInfluencePercent', 'AdminSkillWeightInfluencePercent', 30),
    vocabularyWeightPercent: value('vocabularyWeightPercent', 'VocabularyWeightPercent', 25),
    kanjiWeightPercent: value('kanjiWeightPercent', 'KanjiWeightPercent', 0),
    grammarWeightPercent: value('grammarWeightPercent', 'GrammarWeightPercent', 25),
    readingWeightPercent: value('readingWeightPercent', 'ReadingWeightPercent', 25),
    listeningWeightPercent: value('listeningWeightPercent', 'ListeningWeightPercent', 25),
    writingWeightPercent: value('writingWeightPercent', 'WritingWeightPercent', 0),
    speakingWeightPercent: value('speakingWeightPercent', 'SpeakingWeightPercent', 0),
    focusTopics: [...value('focusTopics', 'FocusTopics', [])],
    avoidTopics: [...value('avoidTopics', 'AvoidTopics', [])],
    additionalInstructions: value('additionalInstructions', 'AdditionalInstructions', ''),
  };
}

function newCriteriaSet(startingLevelCode, goalLevelCode) {
  const cert = criteriaLevelCert(goalLevelCode || startingLevelCode);
  if (cert === 'KANKEN') {
    return normalizeCriteriaSet({
      startingLevelCode,
      goalLevelCode,
      vocabularyWeightPercent: 0,
      kanjiWeightPercent: 50,
      grammarWeightPercent: 0,
      readingWeightPercent: 0,
      listeningWeightPercent: 0,
      writingWeightPercent: 50,
      speakingWeightPercent: 0,
    });
  }
  if (cert === 'JSST') {
    return normalizeCriteriaSet({
      startingLevelCode,
      goalLevelCode,
      vocabularyWeightPercent: 0,
      kanjiWeightPercent: 0,
      grammarWeightPercent: 0,
      readingWeightPercent: 0,
      listeningWeightPercent: 40,
      writingWeightPercent: 0,
      speakingWeightPercent: 60,
    });
  }
  return normalizeCriteriaSet({
    startingLevelCode,
    goalLevelCode,
    vocabularyWeightPercent: 20,
    kanjiWeightPercent: 20,
    grammarWeightPercent: 20,
    readingWeightPercent: 20,
    listeningWeightPercent: 20,
    writingWeightPercent: 0,
    speakingWeightPercent: 0,
  });
}

function hasControlCharacters(value, allowLineBreaks = false) {
  return [...String(value || '')].some((character) => {
    const code = character.charCodeAt(0);
    const allowedLineBreak = allowLineBreaks && (character === '\r' || character === '\n' || character === '\t');
    return (code < 32 || code === 127) && !allowedLineBreak;
  });
}

function formFromResponse(response) {
  const settings = response?.settings ?? response?.Settings ?? {};
  const openAi = firstDefined(settings.OpenAI, settings.openAI, settings.openAi, {});
  const openRouter = firstDefined(settings.openRouter, settings.OpenRouter, {});
  const gemini = firstDefined(settings.gemini, settings.Gemini, {});
  const translation = firstDefined(settings.translation, settings.Translation, {});
  const ai = firstDefined(settings.ai, settings.Ai, {});
  const criteriaSets = firstDefined(settings.learningPathCriteria, settings.LearningPathCriteria, []);
  const prompts = firstDefined(settings.prompts, settings.Prompts, {});
  const evaluationGuardrails = firstDefined(settings.evaluationGuardrails, settings.EvaluationGuardrails, {});
  const rateLimit = firstDefined(ai.rateLimit, ai.RateLimit, {});
  const unlimitedUserEmails = firstDefined(rateLimit.unlimitedUserEmails, rateLimit.UnlimitedUserEmails, []);
  const rateLimitSettings = { ...rateLimit };
  delete rateLimitSettings.unlimitedUserEmails;
  delete rateLimitSettings.UnlimitedUserEmails;

  const normalized = {
    OpenAI: { ...openAi, apiKey: '' },
    openRouter: { ...openRouter, apiKey: '' },
    gemini: { ...gemini, apiKey: [] },
    translation: { ...translation },
    ai: {
      ...ai,
      rateLimit: {
        ...rateLimitSettings,
        unlimitedUserEmailsText: Array.isArray(unlimitedUserEmails) ? unlimitedUserEmails.join('\n') : '',
      },
    },
    learningPathCriteria: Array.isArray(criteriaSets) ? criteriaSets.map(normalizeCriteriaSet) : [],
    prompts: {
      learningPathSystemPrompt: firstDefined(prompts.learningPathSystemPrompt, prompts.LearningPathSystemPrompt, ''),
      essayGradingSystemPrompt: firstDefined(prompts.essayGradingSystemPrompt, prompts.EssayGradingSystemPrompt, ''),
      speakingTranscriptSystemPrompt: firstDefined(prompts.speakingTranscriptSystemPrompt, prompts.SpeakingTranscriptSystemPrompt, ''),
      speakingAudioSystemPrompt: firstDefined(prompts.speakingAudioSystemPrompt, prompts.SpeakingAudioSystemPrompt, ''),
      homeworkGradingSystemPrompt: firstDefined(prompts.homeworkGradingSystemPrompt, prompts.HomeworkGradingSystemPrompt, ''),
      mockTestExplanationSystemPrompt: firstDefined(prompts.mockTestExplanationSystemPrompt, prompts.MockTestExplanationSystemPrompt, ''),
      contentReviewSystemPrompt: firstDefined(prompts.contentReviewSystemPrompt, prompts.ContentReviewSystemPrompt, ''),
      ocrHandwritingSystemPrompt: firstDefined(prompts.ocrHandwritingSystemPrompt, prompts.OcrHandwritingSystemPrompt, ''),
      homeworkLevelRubrics: { ...(firstDefined(prompts.homeworkLevelRubrics, prompts.HomeworkLevelRubrics, {}) || {}) },
      writingReferenceStandard: firstDefined(prompts.writingReferenceStandard, prompts.WritingReferenceStandard, ''),
      essayScoringCriteria: (firstDefined(prompts.essayScoringCriteria, prompts.EssayScoringCriteria, []) || []).map((c) => ({
        name: firstDefined(c.name, c.Name, ''),
        description: firstDefined(c.description, c.Description, ''),
        maxScore: numberString(firstDefined(c.maxScore, c.MaxScore, 10)),
        weightPercent: numberString(firstDefined(c.weightPercent, c.WeightPercent, 25)),
      })),
      writingScoringBands: (firstDefined(prompts.writingScoringBands, prompts.WritingScoringBands, []) || []).map((b) => ({
        code: firstDefined(b.code, b.Code, ''),
        label: firstDefined(b.label, b.Label, ''),
        minScore: numberString(firstDefined(b.minScore, b.MinScore, 0)),
        maxScore: numberString(firstDefined(b.maxScore, b.MaxScore, 100)),
        descriptor: firstDefined(b.descriptor, b.Descriptor, ''),
      })),
      speakingReferenceStandard: firstDefined(prompts.speakingReferenceStandard, prompts.SpeakingReferenceStandard, ''),
      speakingScoringCriteria: (firstDefined(prompts.speakingScoringCriteria, prompts.SpeakingScoringCriteria, []) || []).map((c) => ({
        name: firstDefined(c.name, c.Name, ''),
        description: firstDefined(c.description, c.Description, ''),
        maxScore: numberString(firstDefined(c.maxScore, c.MaxScore, 10)),
        weightPercent: numberString(firstDefined(c.weightPercent, c.WeightPercent, 20)),
        evaluationSource: firstDefined(c.evaluationSource, c.EvaluationSource, 'Transcript'),
      })),
      speakingScoringBands: (firstDefined(prompts.speakingScoringBands, prompts.SpeakingScoringBands, []) || []).map((b) => ({
        code: firstDefined(b.code, b.Code, ''),
        label: firstDefined(b.label, b.Label, ''),
        minScore: numberString(firstDefined(b.minScore, b.MinScore, 0)),
        maxScore: numberString(firstDefined(b.maxScore, b.MaxScore, 100)),
        descriptor: firstDefined(b.descriptor, b.Descriptor, ''),
      })),
    },
    evaluationGuardrails: {
      learningPathPlanDays: numberString(firstDefined(evaluationGuardrails.learningPathPlanDays, evaluationGuardrails.LearningPathPlanDays, 7)),
      maxAiRetryAttempts: numberString(firstDefined(evaluationGuardrails.maxAiRetryAttempts, evaluationGuardrails.MaxAiRetryAttempts, 2)),
      maxSubmissionTextLength: numberString(firstDefined(evaluationGuardrails.maxSubmissionTextLength, evaluationGuardrails.MaxSubmissionTextLength, 4000)),
      shortPathMaxOutputTokens: numberString(firstDefined(evaluationGuardrails.shortPathMaxOutputTokens, evaluationGuardrails.ShortPathMaxOutputTokens, 6000)),
      speakingAudioMaxOutputTokens: numberString(firstDefined(evaluationGuardrails.speakingAudioMaxOutputTokens, evaluationGuardrails.SpeakingAudioMaxOutputTokens, 600)),
      mockTestExplanationMaxOutputTokens: numberString(firstDefined(evaluationGuardrails.mockTestExplanationMaxOutputTokens, evaluationGuardrails.MockTestExplanationMaxOutputTokens, 2800)),
      planningSkillPassThresholdPercent: numberString(firstDefined(evaluationGuardrails.planningSkillPassThresholdPercent, evaluationGuardrails.PlanningSkillPassThresholdPercent, 80)),
      enforceCorrectionGrounding: Boolean(firstDefined(evaluationGuardrails.enforceCorrectionGrounding, evaluationGuardrails.EnforceCorrectionGrounding, true)),
      maxScoreFormulaDeviationPoints: numberString(firstDefined(evaluationGuardrails.maxScoreFormulaDeviationPoints, evaluationGuardrails.MaxScoreFormulaDeviationPoints, 5)),
      enableEssayCrossCheck: Boolean(firstDefined(evaluationGuardrails.enableEssayCrossCheck, evaluationGuardrails.EnableEssayCrossCheck, false)),
      crossCheckModel: firstDefined(evaluationGuardrails.crossCheckModel, evaluationGuardrails.CrossCheckModel, ''),
      crossCheckMaxDiffPoints: numberString(firstDefined(evaluationGuardrails.crossCheckMaxDiffPoints, evaluationGuardrails.CrossCheckMaxDiffPoints, 15)),
      benchmarkPassTolerancePoints: numberString(firstDefined(evaluationGuardrails.benchmarkPassTolerancePoints, evaluationGuardrails.BenchmarkPassTolerancePoints, 10)),
      benchmarkCases: (firstDefined(evaluationGuardrails.benchmarkCases, evaluationGuardrails.BenchmarkCases, []) || []).map((b) => ({
        id: firstDefined(b.id, b.Id, ''),
        name: firstDefined(b.name, b.Name, ''),
        levelCode: firstDefined(b.levelCode, b.LevelCode, 'N5'),
        topic: firstDefined(b.topic, b.Topic, ''),
        sampleText: firstDefined(b.sampleText, b.SampleText, ''),
        expectedMinScore: numberString(firstDefined(b.expectedMinScore, b.ExpectedMinScore, 60)),
        expectedMaxScore: numberString(firstDefined(b.expectedMaxScore, b.ExpectedMaxScore, 85)),
        expectedErrorKeywords: [...(firstDefined(b.expectedErrorKeywords, b.ExpectedErrorKeywords, []) || [])],
        notes: firstDefined(b.notes, b.Notes, ''),
      })),
    },
  };

  settings.prompts = {
    ...(settings.prompts || {}),
    writingReferenceStandard: String(settings.prompts?.writingReferenceStandard || '').trim(),
    essayScoringCriteria: (settings.prompts?.essayScoringCriteria || []).map((c) => ({
      name: String(c.name || '').trim(),
      description: String(c.description || '').trim(),
      maxScore: Number(c.maxScore),
      weightPercent: Number(c.weightPercent),
    })),
    writingScoringBands: (settings.prompts?.writingScoringBands || []).map((b) => ({
      code: String(b.code || '').trim(),
      label: String(b.label || '').trim(),
      minScore: Number(b.minScore),
      maxScore: Number(b.maxScore),
      descriptor: String(b.descriptor || '').trim(),
    })),
    speakingReferenceStandard: String(settings.prompts?.speakingReferenceStandard || '').trim(),
    speakingScoringCriteria: (settings.prompts?.speakingScoringCriteria || []).map((c) => ({
      name: String(c.name || '').trim(),
      description: String(c.description || '').trim(),
      maxScore: Number(c.maxScore),
      weightPercent: Number(c.weightPercent),
      evaluationSource: String(c.evaluationSource || 'Transcript').trim(),
    })),
    speakingScoringBands: (settings.prompts?.speakingScoringBands || []).map((b) => ({
      code: String(b.code || '').trim(),
      label: String(b.label || '').trim(),
      minScore: Number(b.minScore),
      maxScore: Number(b.maxScore),
      descriptor: String(b.descriptor || '').trim(),
    })),
  };
  settings.evaluationGuardrails = {
    ...(settings.evaluationGuardrails || {}),
    learningPathPlanDays: Number(settings.evaluationGuardrails?.learningPathPlanDays ?? 7),
    maxAiRetryAttempts: Number(settings.evaluationGuardrails?.maxAiRetryAttempts ?? 2),
    maxSubmissionTextLength: Number(settings.evaluationGuardrails?.maxSubmissionTextLength ?? 4000),
    shortPathMaxOutputTokens: Number(settings.evaluationGuardrails?.shortPathMaxOutputTokens ?? 6000),
    speakingAudioMaxOutputTokens: Number(settings.evaluationGuardrails?.speakingAudioMaxOutputTokens ?? 600),
    mockTestExplanationMaxOutputTokens: Number(settings.evaluationGuardrails?.mockTestExplanationMaxOutputTokens ?? 2800),
    planningSkillPassThresholdPercent: Number(settings.evaluationGuardrails?.planningSkillPassThresholdPercent ?? 80),
    enforceCorrectionGrounding: Boolean(settings.evaluationGuardrails?.enforceCorrectionGrounding),
    maxScoreFormulaDeviationPoints: Number(settings.evaluationGuardrails?.maxScoreFormulaDeviationPoints ?? 5),
    enableEssayCrossCheck: Boolean(settings.evaluationGuardrails?.enableEssayCrossCheck),
    crossCheckModel: String(settings.evaluationGuardrails?.crossCheckModel || '').trim(),
    crossCheckMaxDiffPoints: Number(settings.evaluationGuardrails?.crossCheckMaxDiffPoints ?? 15),
    benchmarkPassTolerancePoints: Number(settings.evaluationGuardrails?.benchmarkPassTolerancePoints ?? 10),
    benchmarkCases: (settings.evaluationGuardrails?.benchmarkCases || []).map((b, idx) => ({
      id: String(b.id || `case-${idx + 1}`).trim(),
      name: String(b.name || '').trim(),
      levelCode: String(b.levelCode || 'N5').trim().toUpperCase(),
      topic: String(b.topic || '').trim(),
      sampleText: String(b.sampleText || '').trim(),
      expectedMinScore: Number(b.expectedMinScore ?? 0),
      expectedMaxScore: Number(b.expectedMaxScore ?? 100),
      expectedErrorKeywords: Array.isArray(b.expectedErrorKeywords) ? b.expectedErrorKeywords : [],
      notes: String(b.notes || '').trim(),
    })),
  };

  for (const path of Object.keys(NUMBER_RULES)) {
    normalized[path.split('.')[0]] = writePath(
      normalized[path.split('.')[0]],
      path.split('.').slice(1).join('.'),
      numberString(readPath(normalized, path)),
    );
  }

  return {
    settings: normalized,
    revision: Number(firstDefined(response?.revision, response?.Revision, 0)) || 0,
    source: firstDefined(response?.source, response?.Source, 'appsettings'),
    updatedAtUtc: firstDefined(response?.updatedAtUtc, response?.UpdatedAtUtc, null),
    openAiKeyConfigured: Boolean(firstDefined(response?.openAiKeyConfigured, response?.OpenAiKeyConfigured, false)),
    openRouterKeyConfigured: Boolean(firstDefined(response?.openRouterKeyConfigured, response?.OpenRouterKeyConfigured, false)),
    geminiKeyCount: Number(firstDefined(response?.geminiKeyCount, response?.GeminiKeyCount, 0)) || 0,
  };
}

function isOfficialEndpoint(value, host, path, prefix = false) {
  try {
    const url = new URL(value);
    const expectedPath = url.pathname.replace(/\/$/, '');
    const pathIsValid = prefix ? url.pathname.startsWith(path) : expectedPath === path.replace(/\/$/, '');
    return url.protocol === 'https:'
      && url.hostname.toLowerCase() === host
      && (!url.port || url.port === '443')
      && !url.username
      && !url.password
      && !url.search
      && !url.hash
      && pathIsValid;
  } catch {
    return false;
  }
}

function validateConfiguration(draft, keys, clearFlags, tr, trf) {
  const errors = {};
  const settings = draft?.settings;
  if (!settings) return errors;

  if (!isOfficialEndpoint(settings.OpenAI.baseUrl, 'api.openai.com', '/v1')) {
    errors['OpenAI.baseUrl'] = tr('Dùng endpoint HTTPS chính thức của OpenAI: https://api.openai.com/v1/.');
  }
  if (!isOfficialEndpoint(settings.openRouter.baseUrl, 'openrouter.ai', '/api/v1')) {
    errors['openRouter.baseUrl'] = tr('Dùng endpoint HTTPS chính thức của OpenRouter: https://openrouter.ai/api/v1.');
  }
  if (!isOfficialEndpoint(settings.gemini.baseUrl, 'generativelanguage.googleapis.com', '/v1beta/models/', true)) {
    errors['gemini.baseUrl'] = tr('Endpoint Gemini phải thuộc generativelanguage.googleapis.com/v1beta/models/.');
  }

  for (const path of MODEL_PATHS) {
    const value = String(readPath(settings, path) || '').trim();
    if (!value || value.length > 150) errors[path] = tr('Tên model bắt buộc và không vượt quá 150 ký tự.');
  }

  for (const [path, [min, max]] of Object.entries(NUMBER_RULES)) {
    const raw = readPath(settings, path);
    const number = Number(raw);
    if (raw === '' || !Number.isInteger(number) || number < min || number > max) {
      errors[path] = trf('Nhập số nguyên từ {0} đến {1}.', { 0: min, 1: max });
    }
  }

  const emails = listFromText(settings.ai.rateLimit.unlimitedUserEmailsText);
  if (emails.length > 50 || emails.some((email) => email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    errors['ai.rateLimit.unlimitedUserEmailsText'] = tr('Nhập tối đa 50 địa chỉ email hợp lệ.');
  }

  if (!clearFlags.openAi && keys.openAi.trim().length > 4096) {
    errors['keys.openAi'] = tr('Khóa API không vượt quá 4096 ký tự.');
  }
  if (!clearFlags.openRouter && keys.openRouter.trim().length > 4096) {
    errors['keys.openRouter'] = tr('Khóa API không vượt quá 4096 ký tự.');
  }
  if (!clearFlags.gemini && keys.gemini.some((key) => key.trim().length > 4096)) {
    errors['keys.gemini'] = tr('Mỗi khóa API không vượt quá 4096 ký tự.');
  }

  const criteriaSets = settings.learningPathCriteria;
  if (!Array.isArray(criteriaSets) || criteriaSets.length > 40) {
    errors.learningPathCriteria = tr('Danh sách tiêu chí lộ trình không hợp lệ.');
  } else {
    const pairs = new Set();
    criteriaSets.forEach((criteria, index) => {
      const prefix = `learningPathCriteria.${index}`;
      const starting = String(criteria.startingLevelCode || '').trim().toUpperCase();
      const goal = String(criteria.goalLevelCode || '').trim().toUpperCase();
      const startMeta = CRITERIA_LEVEL_META[starting];
      const goalMeta = CRITERIA_LEVEL_META[goal];
      const isPreN5Start = starting === 'PRE_N5';
      if (!startMeta || !goalMeta || startMeta.cert !== goalMeta.cert || goalMeta.rank < 1
        || (isPreN5Start && goal !== 'N5') || (!isPreN5Start && startMeta.rank > goalMeta.rank)) {
        errors[`${prefix}.levels`] = tr('Cấp độ bắt đầu phải thuộc cùng chứng chỉ và thấp hơn hoặc bằng cấp độ mục tiêu.');
      }
      const pairKey = `${starting}:${goal}`;
      if (pairs.has(pairKey)) errors[`${prefix}.levels`] = tr('Mỗi cặp cấp độ chỉ được có một bộ tiêu chí.');
      pairs.add(pairKey);

      const weightFields = [
        'vocabularyWeightPercent',
        'kanjiWeightPercent',
        'grammarWeightPercent',
        'readingWeightPercent',
        'listeningWeightPercent',
        'writingWeightPercent',
        'speakingWeightPercent',
      ];
      const weights = weightFields.map((field) => Number(criteria[field] ?? 0));
      weightFields.forEach((field, weightIndex) => {
        if (String(criteria[field] ?? 0).trim() === ''
          || !Number.isInteger(weights[weightIndex]) || weights[weightIndex] < 0 || weights[weightIndex] > 100) {
          errors[`${prefix}.${field}`] = tr('Nhập số nguyên từ 0 đến 100.');
        }
      });
      if (weights.every((weight) => Number.isInteger(weight) && weight >= 0 && weight <= 100)
        && weights.reduce((total, weight) => total + weight, 0) !== 100) {
        errors[`${prefix}.weights`] = tr('Tổng tỷ trọng các kỹ năng phải bằng 100%.');
      }

      const influence = Number(criteria.adminSkillWeightInfluencePercent);
      if (String(criteria.adminSkillWeightInfluencePercent ?? '').trim() === ''
        || !Number.isInteger(influence) || influence < 0 || influence > 50) {
        errors[`${prefix}.adminSkillWeightInfluencePercent`] = tr('Nhập số nguyên từ 0 đến 50.');
      }
      if (String(criteria.goalDescription || '').length > 500) {
        errors[`${prefix}.goalDescription`] = tr('Mô tả mục tiêu không vượt quá 500 ký tự.');
      }
      if (hasControlCharacters(criteria.goalDescription)) {
        errors[`${prefix}.goalDescription`] = tr('Mô tả mục tiêu chứa ký tự không hợp lệ.');
      }
      const goalCriteria = criteria.goalCriteria;
      const uniqueGoalCriteria = new Set((goalCriteria || []).map((item) => String(item).trim().toLowerCase()));
      if (!Array.isArray(goalCriteria) || goalCriteria.length < 1 || goalCriteria.length > 12 || goalCriteria.some((item) => (
        String(item).trim().length < 8 || String(item).trim().length > 250 || hasControlCharacters(item)
      )) || uniqueGoalCriteria.size !== goalCriteria.length) {
        errors[`${prefix}.goalCriteria`] = tr('Nhập 1–12 tiêu chí mục tiêu, mỗi tiêu chí từ 8 đến 250 ký tự và không trùng nhau.');
      }
      const sectionSkillCriteria = criteria.sectionSkillCriteria;
      if (!Array.isArray(sectionSkillCriteria) || sectionSkillCriteria.length > 60) {
        errors[`${prefix}.sectionSkillCriteria`] = tr('Danh sách quy tắc phần thi và kỹ năng không hợp lệ.');
      } else {
        const uniqueSectionSkillPairs = new Set();
        sectionSkillCriteria.forEach((rule, ruleIndex) => {
          const rulePrefix = `${prefix}.sectionSkillCriteria.${ruleIndex}`;
          const sectionCode = String(rule.certificateSectionCode || '').trim();
          const skillCode = String(rule.languageSkillCode || '').trim();
          const pairKey = `${sectionCode.toUpperCase()}:${skillCode.toUpperCase()}`;
          if (!sectionCode || sectionCode.length > 50 || hasControlCharacters(sectionCode)
            || !skillCode || skillCode.length > 30 || hasControlCharacters(skillCode)) {
            errors[`${rulePrefix}.codes`] = tr('Chọn một phần thi và một kỹ năng còn hoạt động.');
          }
          if (sectionCode && skillCode && uniqueSectionSkillPairs.has(pairKey)) {
            errors[`${rulePrefix}.codes`] = tr('Mỗi cặp phần thi và kỹ năng chỉ được cấu hình một lần.');
          }
          if (sectionCode && skillCode) uniqueSectionSkillPairs.add(pairKey);

          const scoreText = String(rule.targetPlacementScorePercent ?? '').trim();
          const score = Number(scoreText);
          if (scoreText && (!Number.isInteger(score) || score < 1 || score > 100)) {
            errors[`${rulePrefix}.targetPlacementScorePercent`] = tr('Ngưỡng Placement phải là số nguyên từ 1 đến 100%.');
          }
          const ruleCriteria = rule.goalCriteria;
          const uniqueRuleCriteria = new Set((ruleCriteria || []).map((item) => String(item).trim().toLowerCase()));
          if (!Array.isArray(ruleCriteria) || ruleCriteria.length > 8 || ruleCriteria.some((item) => (
            String(item).trim().length < 8 || String(item).trim().length > 250 || hasControlCharacters(item)
          )) || uniqueRuleCriteria.size !== ruleCriteria.length) {
            errors[`${rulePrefix}.goalCriteria`] = tr('Nhập tối đa 8 tiêu chí, mỗi tiêu chí từ 8 đến 250 ký tự và không trùng nhau.');
          }
          if (!scoreText && Array.isArray(ruleCriteria) && ruleCriteria.length === 0) {
            errors[`${rulePrefix}.evidence`] = tr('Mỗi quy tắc cần có ngưỡng Placement hoặc ít nhất một tiêu chí đạt.');
          }
        });
      }
      if (String(criteria.additionalInstructions || '').length > 1500 || hasControlCharacters(criteria.additionalInstructions, true)) {
        errors[`${prefix}.additionalInstructions`] = tr('Hướng dẫn bổ sung vượt giới hạn hoặc chứa ký tự không hợp lệ.');
      }
      ['focusTopics', 'avoidTopics'].forEach((field) => {
        const topics = criteria[field];
        const unique = new Set((topics || []).map((topic) => String(topic).trim().toLowerCase()));
        if (!Array.isArray(topics) || topics.length > 12 || topics.some((topic) => (
          !String(topic).trim() || String(topic).length > 120 || hasControlCharacters(topic)
        )) || unique.size !== topics.length) {
          errors[`${prefix}.${field}`] = tr('Nhập tối đa 12 chủ đề, mỗi chủ đề không quá 120 ký tự và không trùng nhau.');
        }
      });
    });
  }

  const prompts = settings.prompts || {};
  const promptKeys = [
    'learningPathSystemPrompt',
    'essayGradingSystemPrompt',
    'speakingTranscriptSystemPrompt',
    'speakingAudioSystemPrompt',
    'homeworkGradingSystemPrompt',
    'mockTestExplanationSystemPrompt',
    'contentReviewSystemPrompt',
    'ocrHandwritingSystemPrompt',
  ];
  promptKeys.forEach((key) => {
    const text = String(prompts[key] || '').trim();
    if (!text || text.length > 12000) {
      errors[`prompts.${key}`] = tr('Prompt bắt buộc và tối đa 12.000 ký tự.');
    }
  });
  if (String(prompts.writingReferenceStandard || '').trim().length > 150) {
    errors['prompts.writingReferenceStandard'] = tr('Tên khung tham chiếu tối đa 150 ký tự.');
  }
  if (String(prompts.speakingReferenceStandard || '').trim().length > 150) {
    errors['prompts.speakingReferenceStandard'] = tr('Tên khung tham chiếu tối đa 150 ký tự.');
  }

  const validateBandsList = (bands, errorKey, skillLabel) => {
    if (!Array.isArray(bands) || bands.length < 1 || bands.length > 15) {
      errors[errorKey] = trf('Cần từ 1 đến 15 mức band cho {0}.', { 0: skillLabel });
      return;
    }
    const codes = new Set();
    const parsedBands = [];
    for (const b of bands) {
      const code = String(b?.code || '').trim();
      const label = String(b?.label || '').trim();
      const descriptor = String(b?.descriptor || '').trim();
      const minScore = Number(b?.minScore);
      const maxScore = Number(b?.maxScore);
      if (!code || code.length > 40 || codes.has(code.toLowerCase())
        || !label || label.length > 100 || descriptor.length > 500
        || String(b?.minScore ?? '').trim() === '' || String(b?.maxScore ?? '').trim() === ''
        || !Number.isFinite(minScore) || !Number.isFinite(maxScore)
        || minScore < 0 || maxScore > 100 || minScore > maxScore) {
        errors[errorKey] = tr('Mỗi mức band cần mã duy nhất, tên hiển thị và khoảng điểm hợp lệ trong 0–100 (min <= max).');
        return;
      }
      codes.add(code.toLowerCase());
      parsedBands.push({ label, minScore, maxScore });
    }
    parsedBands.sort((a, b) => a.minScore - b.minScore);
    for (let i = 1; i < parsedBands.length; i += 1) {
      if (parsedBands[i].minScore <= parsedBands[i - 1].maxScore) {
        errors[errorKey] = trf('Khoảng điểm giữa "{0}" và "{1}" bị chồng lấn.', {
          0: parsedBands[i - 1].label,
          1: parsedBands[i].label,
        });
        return;
      }
    }
  };

  const essayCriteria = Array.isArray(prompts.essayScoringCriteria) ? prompts.essayScoringCriteria : [];
  if (essayCriteria.length < 1 || essayCriteria.length > 10) {
    errors['prompts.essayScoringCriteria'] = tr('Cần từ 1 đến 10 tiêu chí chấm bài viết.');
  } else {
    const names = new Set();
    let weightSum = 0;
    for (const c of essayCriteria) {
      const name = String(c?.name || '').trim();
      const desc = String(c?.description || '').trim();
      const maxScore = Number(c?.maxScore);
      const weight = Number(c?.weightPercent);
      if (!name || name.length > 100 || desc.length > 500 || names.has(name.toLowerCase())
        || !Number.isFinite(maxScore) || maxScore <= 0 || maxScore > 100
        || !Number.isInteger(weight) || weight < 1 || weight > 100) {
        errors['prompts.essayScoringCriteria'] = tr('Mỗi tiêu chí cần tên duy nhất, điểm tối đa (1–100), trọng số (1–100%) và mô tả tối đa 500 ký tự.');
        break;
      }
      names.add(name.toLowerCase());
      weightSum += weight;
    }
    if (!errors['prompts.essayScoringCriteria'] && weightSum !== 100) {
      errors['prompts.essayScoringCriteria'] = trf('Tổng trọng số các tiêu chí chấm viết phải bằng 100% (hiện tại là {0}%).', { 0: weightSum });
    }
  }
  validateBandsList(prompts.writingScoringBands, 'prompts.writingScoringBands', tr('bài viết'));

  const speakingCriteria = Array.isArray(prompts.speakingScoringCriteria) ? prompts.speakingScoringCriteria : [];
  if (speakingCriteria.length < 1 || speakingCriteria.length > 10) {
    errors['prompts.speakingScoringCriteria'] = tr('Cần từ 1 đến 10 tiêu chí chấm bài nói.');
  } else {
    const names = new Set();
    let weightSum = 0;
    for (const c of speakingCriteria) {
      const name = String(c?.name || '').trim();
      const desc = String(c?.description || '').trim();
      const maxScore = Number(c?.maxScore);
      const weight = Number(c?.weightPercent);
      const source = String(c?.evaluationSource || '').trim();
      if (!name || name.length > 100 || desc.length > 500 || names.has(name.toLowerCase())
        || !Number.isFinite(maxScore) || maxScore <= 0 || maxScore > 100
        || !Number.isInteger(weight) || weight < 1 || weight > 100
        || (source !== 'Transcript' && source !== 'Audio')) {
        errors['prompts.speakingScoringCriteria'] = tr('Mỗi tiêu chí bài nói cần tên duy nhất, nguồn đánh giá hợp lệ, điểm tối đa (1–100) và trọng số (1–100%).');
        break;
      }
      names.add(name.toLowerCase());
      weightSum += weight;
    }
    if (!errors['prompts.speakingScoringCriteria'] && weightSum !== 100) {
      errors['prompts.speakingScoringCriteria'] = trf('Tổng trọng số các tiêu chí chấm nói phải bằng 100% (hiện tại là {0}%).', { 0: weightSum });
    }
  }
  validateBandsList(prompts.speakingScoringBands, 'prompts.speakingScoringBands', tr('bài nói'));
  ['N5', 'N4', 'N3', 'N2'].forEach((lv) => {
    const rubric = String(prompts.homeworkLevelRubrics?.[lv] || '').trim();
    if (!rubric || rubric.length > 2000) {
      errors[`prompts.homeworkLevelRubrics.${lv}`] = tr('Rubric không được để trống và tối đa 2.000 ký tự.');
    }
  });

  const guardrails = settings.evaluationGuardrails || {};
  const guardrailRangeChecks = [
    ['learningPathPlanDays', 1, 90, true],
    ['maxAiRetryAttempts', 1, 5, true],
    ['maxSubmissionTextLength', 200, 20000, true],
    ['shortPathMaxOutputTokens', 500, 100000, true],
    ['speakingAudioMaxOutputTokens', 100, 4000, true],
    ['mockTestExplanationMaxOutputTokens', 200, 8000, true],
    ['planningSkillPassThresholdPercent', 40, 100, false],
    ['maxScoreFormulaDeviationPoints', 0, 30, false],
    ['crossCheckMaxDiffPoints', 1, 50, false],
    ['benchmarkPassTolerancePoints', 0, 30, false],
  ];
  guardrailRangeChecks.forEach(([key, min, max, isInt]) => {
    const raw = guardrails[key];
    const num = Number(raw);
    if (String(raw ?? '').trim() === '' || !Number.isFinite(num) || (isInt && !Number.isInteger(num)) || num < min || num > max) {
      errors[`evaluationGuardrails.${key}`] = trf('Nhập giá trị từ {0} đến {1}.', { 0: min, 1: max });
    }
  });
  if (String(guardrails.crossCheckModel || '').length > 150) {
    errors['evaluationGuardrails.crossCheckModel'] = tr('Tên model tối đa 150 ký tự.');
  }

  return errors;
}

const VALIDATION_FIELD_LABELS = {
  learningPathCriteria: 'Danh sách tiêu chí lộ trình',
  'OpenAI.baseUrl': 'Endpoint OpenAI',
  'OpenAI.learningPathModel': 'Model tạo lộ trình',
  'OpenAI.contentModel': 'Model nội dung',
  'OpenAI.reviewModel': 'Model duyệt bài',
  'OpenAI.gradingModel': 'Model chấm bài',
  'OpenAI.speakingAudioModel': 'Model nghe và góp ý bài nói',
  'OpenAI.ocrModel': 'Model OCR',
  'OpenAI.transcriptionModel': 'Model phiên âm',
  'OpenAI.timeoutSeconds': 'Timeout OpenAI (giây)',
  'OpenAI.maxOutputTokens': 'Token đầu ra tối đa',
  'openRouter.baseUrl': 'Endpoint OpenRouter',
  'openRouter.model': 'Model OpenRouter',
  'openRouter.timeoutSeconds': 'Timeout OpenRouter (giây)',
  'openRouter.maxOutputTokens': 'Token đầu ra OpenRouter',
  'gemini.baseUrl': 'Endpoint Gemini',
  'gemini.timeoutSeconds': 'Timeout Gemini (giây)',
  'translation.maxTextLength': 'Độ dài văn bản tối đa',
  'translation.dailyRequestsPerUser': 'Lượt dịch mỗi ngày / người dùng',
  'translation.dailyTokensPerUser': 'Token dịch mỗi ngày / người dùng',
  'translation.cacheHours': 'Thời gian lưu cache (giờ)',
  'translation.providerTimeoutSeconds': 'Thời gian chờ dịch thuật (giây)',
  'ai.rateLimit.maxRequestsPerUserPerDay': 'Lượt gọi mỗi ngày / người dùng',
  'ai.rateLimit.maxTokensPerUserPerDay': 'Token mỗi ngày / người dùng',
  'ai.rateLimit.unlimitedUserEmailsText': 'Danh sách email không giới hạn',
  'keys.openAi': 'Khóa OpenAI',
  'keys.openRouter': 'Khóa OpenRouter',
  'keys.gemini': 'Khóa Gemini',
  'prompts.writingReferenceStandard': 'Khung tiêu chí tham chiếu (Writing)',
  'prompts.essayScoringCriteria': 'Tiêu chí chấm bài luyện viết',
  'prompts.writingScoringBands': 'Thang Band bài luyện viết',
  'prompts.speakingReferenceStandard': 'Khung tiêu chí tham chiếu (Speaking)',
  'prompts.speakingScoringCriteria': 'Tiêu chí chấm bài luyện nói',
  'prompts.speakingScoringBands': 'Thang Band bài luyện nói',
  'evaluationGuardrails.learningPathPlanDays': 'Số ngày tạo lộ trình ôn luyện AI',
};

const CRITERIA_VALIDATION_FIELD_LABELS = {
  levels: 'Cấp độ bắt đầu / mục tiêu',
  weights: 'Tổng tỷ trọng kỹ năng',
  vocabularyWeightPercent: 'Từ vựng (%)',
  kanjiWeightPercent: 'Kanji (%)',
  grammarWeightPercent: 'Ngữ pháp (%)',
  readingWeightPercent: 'Đọc hiểu (%)',
  listeningWeightPercent: 'Nghe hiểu (%)',
  writingWeightPercent: 'Luyện viết (%)',
  speakingWeightPercent: 'Luyện nói (%)',
  adminSkillWeightInfluencePercent: 'Mức ảnh hưởng tỷ trọng kỹ năng (%)',
  goalDescription: 'Mô tả mục tiêu',
  goalCriteria: 'Điều kiện đạt mục tiêu',
  sectionSkillCriteria: 'Tiêu chí theo phần thi và kỹ năng',
  additionalInstructions: 'Hướng dẫn bổ sung cho AI',
  focusTopics: 'Chủ đề ưu tiên',
  avoidTopics: 'Chủ đề cần tránh',
};

const SECTION_RULE_VALIDATION_FIELD_LABELS = {
  codes: 'Phần thi và kỹ năng',
  targetPlacementScorePercent: 'Ngưỡng đạt Placement (%)',
  goalCriteria: 'Tiêu chí đạt riêng',
  evidence: 'Ngưỡng Placement hoặc tiêu chí đạt',
};

function validationFieldLabel(path, criteriaSets, tr, trf) {
  const criteriaMatch = path.match(/^learningPathCriteria\.(\d+)\.(.+)$/);
  if (criteriaMatch) {
    const criteriaIndex = Number(criteriaMatch[1]);
    const criteria = criteriaSets?.[criteriaIndex];
    const starting = String(criteria?.startingLevelCode || '').toUpperCase();
    const goal = String(criteria?.goalLevelCode || '').toUpperCase();
    const pairLabel = starting && goal
      ? trf('Tiêu chí: {0} → {1}', { 0: formatCriteriaLevelLabel(starting, tr), 1: formatCriteriaLevelLabel(goal, tr) })
      : trf('Bộ tiêu chí {0}', { 0: criteriaIndex + 1 });
    const ruleMatch = criteriaMatch[2].match(/^sectionSkillCriteria\.(\d+)\.(.+)$/);
    if (ruleMatch) {
      const field = SECTION_RULE_VALIDATION_FIELD_LABELS[ruleMatch[2]] || ruleMatch[2];
      return `${pairLabel} · ${trf('Quy tắc {0}', { 0: Number(ruleMatch[1]) + 1 })} · ${tr(field)}`;
    }
    const field = CRITERIA_VALIDATION_FIELD_LABELS[criteriaMatch[2]] || criteriaMatch[2];
    return `${pairLabel} · ${tr(field)}`;
  }

  if (VALIDATION_FIELD_LABELS[path]) return tr(VALIDATION_FIELD_LABELS[path]);
  return path.split('.').map((segment) => segment.replace(/([a-z0-9])([A-Z])/g, '$1 $2')).join(' · ');
}

function payloadFromDraft(draft, keys, clearFlags) {
  const settings = structuredClone(draft.settings);
  delete settings.ai.rateLimit.unlimitedUserEmailsText;
  settings.ai.rateLimit.unlimitedUserEmails = listFromText(draft.settings.ai.rateLimit.unlimitedUserEmailsText);
  settings.OpenAI.apiKey = '';
  settings.openRouter.apiKey = '';
  settings.gemini.apiKey = [];
  settings.learningPathCriteria = (settings.learningPathCriteria || []).map((criteria) => ({
    ...criteria,
    adminSkillWeightInfluencePercent: Number(criteria.adminSkillWeightInfluencePercent),
    vocabularyWeightPercent: Number(criteria.vocabularyWeightPercent),
    kanjiWeightPercent: Number(criteria.kanjiWeightPercent),
    grammarWeightPercent: Number(criteria.grammarWeightPercent),
    readingWeightPercent: Number(criteria.readingWeightPercent ?? 0),
    listeningWeightPercent: Number(criteria.listeningWeightPercent ?? 0),
    writingWeightPercent: Number(criteria.writingWeightPercent ?? 0),
    speakingWeightPercent: Number(criteria.speakingWeightPercent ?? 0),
    goalCriteria: [...criteria.goalCriteria],
    sectionSkillCriteria: (criteria.sectionSkillCriteria || []).map((rule) => ({
      ...rule,
      targetPlacementScorePercent: String(rule.targetPlacementScorePercent ?? '').trim() === ''
        ? null
        : Number(rule.targetPlacementScorePercent),
      goalCriteria: [...rule.goalCriteria],
    })),
    focusTopics: [...criteria.focusTopics],
    avoidTopics: [...criteria.avoidTopics],
  }));

  settings.prompts = {
    ...(settings.prompts || {}),
    writingReferenceStandard: String(settings.prompts?.writingReferenceStandard || '').trim(),
    essayScoringCriteria: (settings.prompts?.essayScoringCriteria || []).map((c) => ({
      name: String(c.name || '').trim(),
      description: String(c.description || '').trim(),
      maxScore: Number(c.maxScore),
      weightPercent: Number(c.weightPercent),
    })),
    writingScoringBands: (settings.prompts?.writingScoringBands || []).map((b) => ({
      code: String(b.code || '').trim(),
      label: String(b.label || '').trim(),
      minScore: Number(b.minScore),
      maxScore: Number(b.maxScore),
      descriptor: String(b.descriptor || '').trim(),
    })),
    speakingReferenceStandard: String(settings.prompts?.speakingReferenceStandard || '').trim(),
    speakingScoringCriteria: (settings.prompts?.speakingScoringCriteria || []).map((c) => ({
      name: String(c.name || '').trim(),
      description: String(c.description || '').trim(),
      maxScore: Number(c.maxScore),
      weightPercent: Number(c.weightPercent),
      evaluationSource: String(c.evaluationSource || 'Transcript').trim(),
    })),
    speakingScoringBands: (settings.prompts?.speakingScoringBands || []).map((b) => ({
      code: String(b.code || '').trim(),
      label: String(b.label || '').trim(),
      minScore: Number(b.minScore),
      maxScore: Number(b.maxScore),
      descriptor: String(b.descriptor || '').trim(),
    })),
  };
  settings.evaluationGuardrails = {
    ...(settings.evaluationGuardrails || {}),
    learningPathPlanDays: Number(settings.evaluationGuardrails?.learningPathPlanDays ?? 7),
    maxAiRetryAttempts: Number(settings.evaluationGuardrails?.maxAiRetryAttempts ?? 2),
    maxSubmissionTextLength: Number(settings.evaluationGuardrails?.maxSubmissionTextLength ?? 4000),
    shortPathMaxOutputTokens: Number(settings.evaluationGuardrails?.shortPathMaxOutputTokens ?? 6000),
    speakingAudioMaxOutputTokens: Number(settings.evaluationGuardrails?.speakingAudioMaxOutputTokens ?? 600),
    mockTestExplanationMaxOutputTokens: Number(settings.evaluationGuardrails?.mockTestExplanationMaxOutputTokens ?? 2800),
    planningSkillPassThresholdPercent: Number(settings.evaluationGuardrails?.planningSkillPassThresholdPercent ?? 80),
    enforceCorrectionGrounding: Boolean(settings.evaluationGuardrails?.enforceCorrectionGrounding),
    maxScoreFormulaDeviationPoints: Number(settings.evaluationGuardrails?.maxScoreFormulaDeviationPoints ?? 5),
    enableEssayCrossCheck: Boolean(settings.evaluationGuardrails?.enableEssayCrossCheck),
    crossCheckModel: String(settings.evaluationGuardrails?.crossCheckModel || '').trim(),
    crossCheckMaxDiffPoints: Number(settings.evaluationGuardrails?.crossCheckMaxDiffPoints ?? 15),
    benchmarkPassTolerancePoints: Number(settings.evaluationGuardrails?.benchmarkPassTolerancePoints ?? 10),
    benchmarkCases: (settings.evaluationGuardrails?.benchmarkCases || []).map((b, idx) => ({
      id: String(b.id || `case-${idx + 1}`).trim(),
      name: String(b.name || '').trim(),
      levelCode: String(b.levelCode || 'N5').trim().toUpperCase(),
      topic: String(b.topic || '').trim(),
      sampleText: String(b.sampleText || '').trim(),
      expectedMinScore: Number(b.expectedMinScore ?? 0),
      expectedMaxScore: Number(b.expectedMaxScore ?? 100),
      expectedErrorKeywords: Array.isArray(b.expectedErrorKeywords) ? b.expectedErrorKeywords : [],
      notes: String(b.notes || '').trim(),
    })),
  };

  for (const path of Object.keys(NUMBER_RULES)) {
    settings[path.split('.')[0]] = writePath(
      settings[path.split('.')[0]],
      path.split('.').slice(1).join('.'),
      Number(readPath(settings, path)),
    );
  }

  const geminiKeys = keys.gemini.map((key) => key.trim()).filter(Boolean);
  return {
    settings,
    expectedRevision: draft.revision,
    ...(keys.openAi.trim() && !clearFlags.openAi ? { openAiApiKey: keys.openAi.trim() } : {}),
    clearOpenAiApiKey: Boolean(clearFlags.openAi),
    ...(keys.openRouter.trim() && !clearFlags.openRouter ? { openRouterApiKey: keys.openRouter.trim() } : {}),
    clearOpenRouterApiKey: Boolean(clearFlags.openRouter),
    ...(!clearFlags.gemini && geminiKeys.length ? { geminiApiKeys: geminiKeys } : {}),
    clearGeminiApiKeys: Boolean(clearFlags.gemini),
  };
}

function SettingField({ label, hint, value, onChange, error, type = 'text', placeholder, min, max, autoComplete }) {
  return (
    <Field label={label} hint={hint} error={error}>
      {({ id, describedBy }) => (
        <Input
          id={id}
          aria-describedby={describedBy}
          type={type}
          value={value ?? ''}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          min={min}
          max={max}
          autoComplete={autoComplete}
        />
      )}
    </Field>
  );
}

function ListSettingField({ label, hint, value, onChange, error, rows = 4 }) {
  return (
    <Field label={label} hint={hint} error={error}>
      {({ id, describedBy }) => (
        <Textarea
          id={id}
          aria-describedby={describedBy}
          rows={rows}
          value={value ?? ''}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </Field>
  );
}

function ConfigSection({ title, description, icon: Icon, children }) {
  const { tr } = useLocale();
  return (
    <Card className="space-y-4">
      <div className="flex items-start gap-3 border-b border-rp-line pb-3">
        <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rp-line bg-rp-bg-2 text-rp-text-2">
          <Icon className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <h2 className="text-base font-bold text-rp-text">{tr(title)}</h2>
          <p className="mt-0.5 text-sm text-rp-text-muted">{tr(description)}</p>
        </div>
      </div>
      {children}
    </Card>
  );
}

function ProviderKey({ title, configured, count, value, onChange, clear, onClearChange, error, hint }) {
  const { tr, trf } = useLocale();
  const configuredLabel = count == null
    ? (configured ? tr('Đã có khóa') : tr('Chưa cấu hình khóa'))
    : trf('Đã cấu hình {0} khóa', { 0: count });

  return (
    <div className="space-y-3 rounded-rp-input border border-rp-line bg-rp-bg-2/60 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-rp-text">{tr(title)}</h3>
        <Badge tone={(count == null ? configured : count > 0) ? 'success' : 'neutral'} size="sm" icon={false}>
          {configuredLabel}
        </Badge>
      </div>
      {count == null ? (
        <Field label={tr('Khóa API mới')} hint={hint} error={error}>
          {({ id, describedBy }) => (
            <Input
              id={id}
              aria-describedby={describedBy}
              type="password"
              autoComplete="new-password"
              value={value}
              disabled={clear}
              placeholder={tr('Để trống để giữ khóa hiện tại')}
              onChange={(event) => onChange(event.target.value)}
            />
          )}
        </Field>
      ) : (
        <>
          <p className="text-xs leading-5 text-rp-text-muted">{tr(hint)}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {value.map((key, index) => (
              <Field key={index} label={trf('Khóa thay thế {0}', { 0: index + 1 })} error={error}>
                {({ id, describedBy }) => (
                  <Input
                    id={id}
                    aria-describedby={describedBy}
                    type="password"
                    autoComplete="new-password"
                    value={key}
                    disabled={clear}
                    placeholder={tr('Để trống để giữ danh sách hiện tại')}
                    onChange={(event) => onChange(index, event.target.value)}
                  />
                )}
              </Field>
            ))}
          </div>
        </>
      )}
      <Switch
        checked={clear}
        onCheckedChange={onClearChange}
        label={tr('Xóa khóa đang lưu khi lưu cấu hình')}
        description={tr('Dịch vụ AI tương ứng sẽ không thể hoạt động cho đến khi có khóa hợp lệ.')}
      />
    </div>
  );
}

export default function AdminAiConfiguration() {
  const { tr, trf } = useLocale();
  const queryClient = useQueryClient();
  const [editor, setEditor] = useState(null);
  const [revisionConflictBaseline, setRevisionConflictBaseline] = useState(null);
  const [activeTab, setActiveTab] = useState('openai');
  const [selectedCriteriaCert, setSelectedCriteriaCert] = useState('JLPT');
  const [selectedStartingLevel, setSelectedStartingLevel] = useState('N5');
  const [selectedGoalLevel, setSelectedGoalLevel] = useState('N5');

  const configurationQuery = useQuery({
    queryKey: ADMIN_KEYS.aiConfiguration,
    queryFn: getAdminAiConfiguration,
    refetchOnWindowFocus: false,
    retry: false,
  });

  const roadmapCatalogQuery = useQuery({
    queryKey: ['admin-ai-roadmap-catalog'],
    queryFn: async () => {
      const [types, levels, skills, sections] = await Promise.all([
        getAdminCertificateTypes({ includeArchived: true }),
        getAdminCertificateLevels({ includeArchived: true }),
        getAdminLanguageSkills({ includeArchived: true }),
        getCertificateSections({ includeArchived: true }),
      ]);
      return { types, levels, skills, sections };
    },
    enabled: activeTab === 'criteria',
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    retry: false,
  });

  const baseline = useMemo(
    () => (configurationQuery.data ? formFromResponse(configurationQuery.data) : null),
    [configurationQuery.data],
  );
  const editorIsCurrent = Boolean(baseline && editor?.baseline === baseline);
  const draft = editorIsCurrent ? editor.draft : baseline;
  const keys = editorIsCurrent ? editor.keys : EMPTY_KEYS;
  const clearFlags = editorIsCurrent ? editor.clearFlags : EMPTY_CLEAR_FLAGS;
  const revisionConflict = Boolean(baseline && revisionConflictBaseline === baseline);
  const roadmapCatalog = roadmapCatalogQuery.data || { types: [], levels: [], skills: [], sections: [] };
  const activeSelectedCertTypeIds = useMemo(() => new Set((roadmapCatalog.types || [])
    .filter((type) => {
      const code = String(type.code || type.name || '').trim().toUpperCase();
      return code === selectedCriteriaCert && type.isActive && !type.isArchived;
    })
    .map((type) => Number(type.id))), [roadmapCatalog.types, selectedCriteriaCert]);
  const criteriaGoalLevels = useMemo(() => {
    const activeCodes = Array.from(new Set(
      (roadmapCatalog.levels || [])
        .filter((level) => !level.isArchived && activeSelectedCertTypeIds.has(Number(level.certificateTypeId)))
        .map((level) => String(level.code || '').trim().toUpperCase())
        .filter((code) => criteriaLevelCert(code) === selectedCriteriaCert && criteriaLevelRank(code) >= 1),
    )).sort((a, b) => criteriaLevelRank(a) - criteriaLevelRank(b));
    return activeCodes.length > 0 ? activeCodes : (FALLBACK_GOAL_LEVELS_BY_CERT[selectedCriteriaCert] || FALLBACK_GOAL_LEVELS_BY_CERT.JLPT);
  }, [roadmapCatalog.levels, activeSelectedCertTypeIds, selectedCriteriaCert]);
  const criteriaStartLevels = useMemo(
    () => (selectedCriteriaCert === 'JLPT' && criteriaGoalLevels.includes('N5') ? ['PRE_N5', ...criteriaGoalLevels] : criteriaGoalLevels),
    [selectedCriteriaCert, criteriaGoalLevels],
  );
  const maxConfigurableCriteriaPairs = useMemo(
    () => criteriaStartLevels.reduce(
      (total, starting) => total + criteriaGoalLevels.filter(
        (goal) => criteriaLevelRank(goal) >= criteriaLevelRank(starting) && (starting !== 'PRE_N5' || goal === 'N5'),
      ).length,
      0,
    ),
    [criteriaStartLevels, criteriaGoalLevels],
  );
  const criteriaSets = draft?.settings.learningPathCriteria || [];
  const visibleCriteriaCount = criteriaSets.filter((criteria) => (
    criteriaStartLevels.includes(String(criteria.startingLevelCode).toUpperCase())
    && criteriaGoalLevels.includes(String(criteria.goalLevelCode).toUpperCase())
  )).length;
  const availableGoalLevels = criteriaGoalLevels.filter(
    (level) => criteriaLevelRank(level) >= criteriaLevelRank(selectedStartingLevel)
      && (selectedStartingLevel !== 'PRE_N5' || level === 'N5'),
  );
  const selectedCriteriaIndex = criteriaSets.findIndex((criteria) => (
    String(criteria.startingLevelCode).toUpperCase() === selectedStartingLevel
    && String(criteria.goalLevelCode).toUpperCase() === selectedGoalLevel
  ));
  const selectedCriteria = selectedCriteriaIndex >= 0 ? criteriaSets[selectedCriteriaIndex] : null;
  const selectedCriteriaPrefix = `learningPathCriteria.${selectedCriteriaIndex}`;
  const matchingGoalCatalogLevels = (roadmapCatalog.levels || []).filter((level) => (
    String(level.code || '').trim().toUpperCase() === selectedGoalLevel
    && activeSelectedCertTypeIds.has(Number(level.certificateTypeId))
  ));
  const selectedGoalCatalogLevel = matchingGoalCatalogLevels.find((level) => !level.isArchived)
    || matchingGoalCatalogLevels[0];
  const sectionsForGoal = (roadmapCatalog.sections || []).filter((section) => (
    selectedGoalCatalogLevel && Number(section.certificateLevelId) === Number(selectedGoalCatalogLevel.id)
  ));
  const sectionOptions = sectionsForGoal.map((section) => {
    const code = String(section.code || '').trim();
    const archived = Boolean(section.isArchived);
    const missingCode = !code;
    const status = archived ? tr('Đã lưu trữ') : missingCode ? tr('Thiếu mã phần thi') : '';
    return {
      value: code || `__missing-code-section-${section.id}`,
      label: `${section.name || code || tr('Phần thi chưa có mã')} (${code || tr('Chưa có mã')})${status ? ` · ${status}` : ''}`,
      disabled: archived || missingCode,
    };
  });
  const skillOptions = (roadmapCatalog.skills || []).map((skill) => {
    const code = String(skill.code || '').trim();
    const archived = Boolean(skill.isArchived);
    const missingCode = !code;
    const status = archived ? tr('Đã lưu trữ') : missingCode ? tr('Thiếu mã kỹ năng') : '';
    return {
      value: code || `__missing-code-${skill.id}`,
      label: `${skill.name || code || tr('Kỹ năng chưa có mã')} (${code || tr('Chưa có mã')})${status ? ` · ${status}` : ''}`,
      disabled: archived || missingCode,
    };
  });
  const hasUsableSection = sectionOptions.some((option) => !option.disabled);
  const hasUsableSkill = skillOptions.some((option) => !option.disabled);
  const canAddSectionSkillRule = hasUsableSection && hasUsableSkill;
  const sectionSkillRuleCount = selectedCriteria?.sectionSkillCriteria?.length || 0;
  let sectionSkillRuleBlockReason = '';
  if (sectionSkillRuleCount >= 60) {
    sectionSkillRuleBlockReason = tr('Đã đạt giới hạn 60 quy tắc cho cặp cấp độ này.');
  } else if (!selectedGoalCatalogLevel) {
    sectionSkillRuleBlockReason = trf('Không tìm thấy cấp JLPT {0} thuộc chứng chỉ JLPT đang hoạt động trong danh mục Chứng chỉ & cấp độ.', { 0: selectedGoalLevel });
  } else if (selectedGoalCatalogLevel.isArchived) {
    sectionSkillRuleBlockReason = trf('Cấp JLPT {0} đã lưu trữ. Hãy khôi phục cấp này trong Chứng chỉ & cấp độ trước khi thêm quy tắc.', { 0: selectedGoalLevel });
  } else if (sectionsForGoal.length === 0) {
    sectionSkillRuleBlockReason = trf('JLPT {0} chưa có phần thi. Hãy thêm phần thi cho cấp này trong Cấu trúc đề thi.', { 0: selectedGoalLevel });
  } else if (!hasUsableSection) {
    sectionSkillRuleBlockReason = trf('Các phần thi của JLPT {0} đều đã lưu trữ hoặc thiếu mã. Hãy khôi phục phần thi và bổ sung mã trong Cấu trúc đề thi.', { 0: selectedGoalLevel });
  } else if (!hasUsableSkill) {
    sectionSkillRuleBlockReason = skillOptions.length === 0
      ? tr('Danh mục kỹ năng chưa có kỹ năng nào. Hãy thêm kỹ năng trong Chứng chỉ & cấp độ.')
      : tr('Không có kỹ năng đang hoạt động có mã. Hãy khôi phục kỹ năng hoặc bổ sung mã trong Chứng chỉ & cấp độ.');
  }

  const isDirty = Boolean(draft && baseline && (
    JSON.stringify(draft) !== JSON.stringify(baseline)
    || Boolean(keys.openAi.trim() || keys.openRouter.trim() || keys.gemini.some((key) => key.trim()))
    || Object.values(clearFlags).some(Boolean)
  ));
  const { confirmLeave } = useUnsavedGuard(isDirty, {
    title: 'Bỏ thay đổi chưa lưu?',
    description: 'Cấu hình AI bạn đang chỉnh sửa chưa được lưu lại.',
    confirmLabel: 'Bỏ thay đổi',
    cancelLabel: 'Tiếp tục chỉnh sửa',
  });
  const validationErrors = useMemo(
    () => validateConfiguration(draft, keys, clearFlags, tr, trf),
    [draft, keys, clearFlags, tr, trf],
  );
  const errorCountFor = (prefixes) => Object.keys(validationErrors)
    .filter((path) => prefixes.some((prefix) => path.startsWith(prefix))).length;

  const saveMutation = useMutation({
    mutationFn: updateAdminAiConfiguration,
    onSuccess: (response) => {
      queryClient.setQueryData(ADMIN_KEYS.aiConfiguration, response);
      setRevisionConflictBaseline(null);
      notify.success(tr('Đã lưu cấu hình AI.'), { key: 'admin-ai-config-saved' });
    },
    onError: (error) => {
      if (error?.errorCode === 'AI_CONFIG_REVISION_CONFLICT') {
        setRevisionConflictBaseline(baseline);
        return;
      }
      notify.apiError(error, tr('Chưa lưu được cấu hình AI.'), { key: 'admin-ai-config-save-error' });
    },
  });

  function updateEditor(update) {
    setEditor((current) => {
      const active = current?.baseline === baseline
        ? current
        : { baseline, draft: baseline, keys: EMPTY_KEYS, clearFlags: EMPTY_CLEAR_FLAGS };
      return update(active);
    });
  }

  function updateSetting(path, value) {
    updateEditor((current) => ({
      ...current,
      draft: {
        ...current.draft,
        settings: writePath(current.draft.settings, path, value),
      },
    }));
  }

  function selectCriteriaCert(certCode) {
    setSelectedCriteriaCert(certCode);
    const defaultLevels = FALLBACK_GOAL_LEVELS_BY_CERT[certCode] || FALLBACK_GOAL_LEVELS_BY_CERT.JLPT;
    const first = defaultLevels[0];
    setSelectedStartingLevel(first);
    setSelectedGoalLevel(first);
  }

  function selectStartingLevel(level) {
    setSelectedStartingLevel(level);
    if (level === 'PRE_N5') {
      setSelectedGoalLevel('N5');
    } else if (criteriaLevelCert(selectedGoalLevel) !== criteriaLevelCert(level) || criteriaLevelRank(selectedGoalLevel) < criteriaLevelRank(level)) {
      setSelectedGoalLevel(level);
    }
  }

  function addCriteriaForSelectedPair() {
    if (criteriaSets.length >= 40 || selectedCriteriaIndex >= 0) return;
    updateSetting('learningPathCriteria', [
      ...criteriaSets,
      newCriteriaSet(selectedStartingLevel, selectedGoalLevel),
    ]);
  }

  function updateSelectedCriteria(field, value) {
    if (selectedCriteriaIndex < 0) return;
    const next = criteriaSets.map((criteria, index) => {
      if (index !== selectedCriteriaIndex) return criteria;
      if (field === 'focusTopics' || field === 'avoidTopics' || field === 'goalCriteria') {
        return { ...criteria, [field]: linesFromText(value) };
      }
      return { ...criteria, [field]: value };
    });
    updateSetting('learningPathCriteria', next);
  }

  function updateSectionSkillRule(ruleIndex, field, value) {
    if (!selectedCriteria) return;
    const rules = (selectedCriteria.sectionSkillCriteria || []).map((rule, index) => (
      index === ruleIndex
        ? { ...rule, [field]: field === 'goalCriteria' ? linesFromText(value) : value }
        : rule
    ));
    updateSelectedCriteria('sectionSkillCriteria', rules);
  }

  function addSectionSkillRule() {
    if (!selectedCriteria || !canAddSectionSkillRule || selectedCriteria.sectionSkillCriteria.length >= 60) return;
    updateSelectedCriteria('sectionSkillCriteria', [
      ...selectedCriteria.sectionSkillCriteria,
      { certificateSectionCode: '', languageSkillCode: '', targetPlacementScorePercent: '', goalCriteria: [] },
    ]);
  }

  function removeSectionSkillRule(ruleIndex) {
    if (!selectedCriteria) return;
    updateSelectedCriteria(
      'sectionSkillCriteria',
      selectedCriteria.sectionSkillCriteria.filter((_, index) => index !== ruleIndex),
    );
  }

  function removeSelectedCriteria() {
    if (selectedCriteriaIndex < 0) return;
    updateSetting('learningPathCriteria', criteriaSets.filter((_, index) => index !== selectedCriteriaIndex));
  }

  function updateKey(provider, value, index) {
    updateEditor((current) => ({
      ...current,
      keys: provider === 'gemini'
        ? { ...current.keys, gemini: current.keys.gemini.map((key, itemIndex) => itemIndex === index ? value : key) }
        : { ...current.keys, [provider]: value },
    }));
  }

  function toggleClear(provider, checked) {
    updateEditor((current) => ({
      ...current,
      clearFlags: { ...current.clearFlags, [provider]: checked },
      keys: checked
        ? provider === 'gemini'
          ? { ...current.keys, gemini: ['', ''] }
          : { ...current.keys, [provider]: '' }
        : current.keys,
    }));
  }

  async function reloadConfiguration() {
    if (isDirty && !(await confirmLeave())) return;
    await configurationQuery.refetch();
  }

  async function saveConfiguration(event) {
    event.preventDefault();
    if (Object.keys(validationErrors).length > 0 || !draft) return;

    const clearingKeys = Object.values(clearFlags).some(Boolean);
    if (clearingKeys) {
      const confirmed = await confirmAction({
        tone: 'danger',
        title: tr('Xác nhận xóa khóa AI'),
        description: tr('Provider bị xóa khóa sẽ không thể gọi AI cho đến khi được cấu hình khóa mới.'),
        confirmLabel: tr('Xóa khóa và lưu'),
        cancelLabel: tr('Tiếp tục chỉnh sửa'),
      });
      if (!confirmed) return;
    }

    saveMutation.mutate(payloadFromDraft(draft, keys, clearFlags));
  }

  const sourceLabel = baseline?.source === 'database'
    ? tr('Cấu hình đang lưu trong hệ thống')
    : tr('Đang dùng cấu hình mặc định của máy chủ');
  const revisionLabel = baseline ? trf('Phiên bản {0}', { 0: baseline.revision }) : '';
  const metaBadge = baseline ? (
    <div className="flex flex-wrap items-center gap-2">
      <Badge tone={baseline.source === 'database' ? 'success' : 'info'} size="sm" icon={false}>{sourceLabel}</Badge>
      <span className="text-xs font-medium tabular-nums text-rp-text-muted">{revisionLabel}</span>
      {baseline.updatedAtUtc && (
        <span className="text-xs text-rp-text-muted">
          {trf('Cập nhật lúc {0}', { 0: formatVnDateTime(baseline.updatedAtUtc) })}
        </span>
      )}
    </div>
  ) : null;

  return (
    <AdminShell breadcrumb={tr('Cấu hình AI')}>
      <AdminWorkspace page="AdminAiConfiguration">
        <AdminPageHeader
          icon={Wand2}
          title="Cấu hình AI"
          badge={metaBadge}
          className="mb-0 shrink-0"
          actions={(
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                icon={RotateCcw}
                onClick={() => void reloadConfiguration()}
                loading={configurationQuery.isFetching}
              >
                {tr('Tải lại cấu hình')}
              </Button>
              <Button
                type="submit"
                form="admin-ai-configuration-form"
                variant="primary"
                size="sm"
                icon={Save}
                loading={saveMutation.isPending}
                disabled={!isDirty || Object.keys(validationErrors).length > 0 || revisionConflict}
              >
                {tr('Lưu cấu hình')}
              </Button>
            </>
          )}
        />

        {revisionConflict && (
          <Banner
            tone="warning"
            title={tr('Cấu hình AI vừa được quản trị viên khác cập nhật.')}
            actions={(
              <Button type="button" variant="secondary" size="sm" onClick={() => void reloadConfiguration()}>
                {tr('Tải bản mới và bỏ thay đổi này')}
              </Button>
            )}
          >
            {tr('Tải cấu hình mới nhất trước khi tiếp tục. Các thay đổi đang nhập sẽ được giữ cho đến khi bạn xác nhận tải lại.')}
          </Banner>
        )}

        {configurationQuery.isError && configurationQuery.data && (
          <ContextualErrorState
            variant="inline"
            error={configurationQuery.error}
            title={tr('Chưa làm mới được cấu hình AI')}
            onRetry={() => configurationQuery.refetch()}
            retrying={configurationQuery.isFetching}
          />
        )}

        {configurationQuery.isPending && !draft && (
          <SakuraLoader variant="section" context="admin" delay={160} />
        )}

        {configurationQuery.isError && !configurationQuery.data && (
          <Card>
            <ContextualErrorState
              error={configurationQuery.error}
              title={tr('Chưa tải được cấu hình AI')}
              onRetry={() => configurationQuery.refetch()}
              retrying={configurationQuery.isFetching}
            />
          </Card>
        )}

        {draft && (
          <form id="admin-ai-configuration-form" className="space-y-4" onSubmit={saveConfiguration}>
            <Card className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-rp-text">{tr('Trạng thái nhà cung cấp AI')}</h2>
                  <p className="mt-0.5 text-sm text-rp-text-muted">{tr('Chọn một nhóm bên dưới để chỉnh model, khóa và hạn mức.')}</p>
                </div>
                {isDirty && <Badge tone="warning" size="sm" icon={false}>{tr('Có thay đổi chưa lưu')}</Badge>}
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                {[
                  { name: 'OpenAI', configured: baseline.openAiKeyConfigured },
                  { name: 'OpenRouter', configured: baseline.openRouterKeyConfigured },
                  { name: 'Gemini', configured: baseline.geminiKeyCount > 0 },
                ].map((provider) => <div key={provider.name} className="flex flex-wrap items-center justify-between gap-2 rounded-rp-input border border-rp-line bg-rp-bg-2 p-3">
                  <span className="text-sm font-semibold text-rp-text">{tr(provider.name)}</span>
                  <Badge tone={provider.configured ? 'success' : 'neutral'} size="sm" icon={false}>
                    {provider.configured ? tr('Đã có khóa') : tr('Chưa cấu hình khóa')}
                  </Badge>
                </div>)}
              </div>
            </Card>
            <Tabs
              variant="pill"
              value={activeTab}
              onChange={setActiveTab}
              label={tr('Nhóm cấu hình AI')}
              tabs={[
                { value: 'openai', label: 'OpenAI', count: errorCountFor(['OpenAI.', 'keys.openAi']) || undefined },
                { value: 'providers', label: tr('OpenRouter & Gemini'), count: errorCountFor(['openRouter.', 'gemini.', 'keys.openRouter', 'keys.gemini']) || undefined },
                { value: 'limits', label: tr('Hạn mức sử dụng'), count: errorCountFor(['translation.', 'ai.']) || undefined },
                { value: 'criteria', label: tr('Tiêu chí lộ trình'), count: errorCountFor(['learningPathCriteria', 'evaluationGuardrails.learningPathPlanDays']) || undefined },
                { value: 'prompts', label: tr('Prompt & Rubric AI'), count: errorCountFor(['prompts.']) || undefined },
                { value: 'verification', label: tr('Kiểm chứng & Kiểm định AI'), count: errorCountFor(['evaluationGuardrails.']) || undefined },
              ]}
            />
            {activeTab === 'openai' && (
            <ConfigSection
              title="OpenAI"
              description="Model OpenAI được dùng cho lộ trình, nội dung, duyệt bài, chấm bài, OCR và chuyển giọng nói thành văn bản."
              icon={Sparkles}
            >
              <ProviderKey
                title="Khóa OpenAI"
                configured={baseline.openAiKeyConfigured}
                value={keys.openAi}
                onChange={(value) => updateKey('openAi', value)}
                clear={clearFlags.openAi}
                onClearChange={(checked) => toggleClear('openAi', checked)}
                error={validationErrors['keys.openAi']}
                hint="Nhập khóa mới nếu cần thay thế. Khóa đã lưu không thể xem lại trên trang này."
              />
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                <SettingField label="Endpoint OpenAI" hint="Chỉ chấp nhận api.openai.com/v1/ qua HTTPS." value={draft.settings.OpenAI.baseUrl} error={validationErrors['OpenAI.baseUrl']} onChange={(value) => updateSetting('OpenAI.baseUrl', value)} />
                <SettingField label="Model tạo lộ trình" value={draft.settings.OpenAI.learningPathModel} error={validationErrors['OpenAI.learningPathModel']} onChange={(value) => updateSetting('OpenAI.learningPathModel', value)} />
                <SettingField label="Mức suy luận lộ trình" hint="Giá trị do model hỗ trợ, ví dụ low, medium hoặc high." value={draft.settings.OpenAI.learningPathReasoningEffort} onChange={(value) => updateSetting('OpenAI.learningPathReasoningEffort', value)} />
                <SettingField label="Token đầu ra lộ trình" type="number" min={1} max={100000} value={draft.settings.OpenAI.learningPathMaxOutputTokens} error={validationErrors['OpenAI.learningPathMaxOutputTokens']} onChange={(value) => updateSetting('OpenAI.learningPathMaxOutputTokens', value)} />
                <SettingField label="Model nội dung" value={draft.settings.OpenAI.contentModel} error={validationErrors['OpenAI.contentModel']} onChange={(value) => updateSetting('OpenAI.contentModel', value)} />
                <SettingField label="Model duyệt bài" value={draft.settings.OpenAI.reviewModel} error={validationErrors['OpenAI.reviewModel']} onChange={(value) => updateSetting('OpenAI.reviewModel', value)} />
                <SettingField label="Model chấm bài" value={draft.settings.OpenAI.gradingModel} error={validationErrors['OpenAI.gradingModel']} onChange={(value) => updateSetting('OpenAI.gradingModel', value)} />
                <SettingField label={tr('Model nghe và góp ý bài nói')} hint={tr('Model nhận âm thanh, ví dụ gpt-audio-1.5; dùng để góp ý ngữ điệu định tính.')} value={draft.settings.OpenAI.speakingAudioModel} error={validationErrors['OpenAI.speakingAudioModel']} onChange={(value) => updateSetting('OpenAI.speakingAudioModel', value)} />
                <SettingField label="Model OCR" value={draft.settings.OpenAI.ocrModel} error={validationErrors['OpenAI.ocrModel']} onChange={(value) => updateSetting('OpenAI.ocrModel', value)} />
                <SettingField label="Model phiên âm" value={draft.settings.OpenAI.transcriptionModel} error={validationErrors['OpenAI.transcriptionModel']} onChange={(value) => updateSetting('OpenAI.transcriptionModel', value)} />
                <SettingField label="Timeout OpenAI (giây)" type="number" min={1} max={600} value={draft.settings.OpenAI.timeoutSeconds} error={validationErrors['OpenAI.timeoutSeconds']} onChange={(value) => updateSetting('OpenAI.timeoutSeconds', value)} />
                <SettingField label="Token đầu ra tối đa" type="number" min={1} max={100000} value={draft.settings.OpenAI.maxOutputTokens} error={validationErrors['OpenAI.maxOutputTokens']} onChange={(value) => updateSetting('OpenAI.maxOutputTokens', value)} />
              </div>
            </ConfigSection>
            )}

            {activeTab === 'providers' && <div className="grid items-start gap-4 xl:grid-cols-2">
            <ConfigSection
              title="OpenRouter"
              description="Cấu hình dịch vụ AI và model dự phòng được dùng bởi các chức năng hỗ trợ."
              icon={KeyRound}
            >
              <ProviderKey
                title="Khóa OpenRouter"
                configured={baseline.openRouterKeyConfigured}
                value={keys.openRouter}
                onChange={(value) => updateKey('openRouter', value)}
                clear={clearFlags.openRouter}
                onClearChange={(checked) => toggleClear('openRouter', checked)}
                error={validationErrors['keys.openRouter']}
                hint="Nhập khóa mới nếu cần thay thế. Khóa đã lưu không thể xem lại trên trang này."
              />
              <div className="grid gap-4 md:grid-cols-2">
                <SettingField label="Endpoint OpenRouter" hint="Chỉ chấp nhận openrouter.ai/api/v1 qua HTTPS." value={draft.settings.openRouter.baseUrl} error={validationErrors['openRouter.baseUrl']} onChange={(value) => updateSetting('openRouter.baseUrl', value)} />
                <SettingField label="Model OpenRouter" value={draft.settings.openRouter.model} error={validationErrors['openRouter.model']} onChange={(value) => updateSetting('openRouter.model', value)} />
                <SettingField label="Timeout OpenRouter (giây)" type="number" min={1} max={120} value={draft.settings.openRouter.timeoutSeconds} error={validationErrors['openRouter.timeoutSeconds']} onChange={(value) => updateSetting('openRouter.timeoutSeconds', value)} />
                <SettingField label="Token đầu ra OpenRouter" type="number" min={1} max={100000} value={draft.settings.openRouter.maxOutputTokens} error={validationErrors['openRouter.maxOutputTokens']} onChange={(value) => updateSetting('openRouter.maxOutputTokens', value)} />
              </div>
            </ConfigSection>

            <ConfigSection
              title="Gemini"
              description="Nhập khóa thay thế theo thứ tự ưu tiên. Có thể lưu tối đa hai khóa Gemini."
              icon={KeyRound}
            >
              <ProviderKey
                title="Khóa Gemini"
                count={baseline.geminiKeyCount}
                value={keys.gemini}
                onChange={(index, value) => updateKey('gemini', value, index)}
                clear={clearFlags.gemini}
                onClearChange={(checked) => toggleClear('gemini', checked)}
                error={validationErrors['keys.gemini']}
                hint="Để trống cả hai ô để giữ danh sách khóa hiện tại. Khi nhập khóa, danh sách sẽ được thay bằng các khóa mới đã nhập."
              />
              <SettingField label="Endpoint Gemini" hint="URL phải thuộc generativelanguage.googleapis.com/v1beta/models/." value={draft.settings.gemini.baseUrl} error={validationErrors['gemini.baseUrl']} onChange={(value) => updateSetting('gemini.baseUrl', value)} />
              <div className="max-w-sm">
                <SettingField label="Timeout Gemini (giây)" type="number" min={1} max={120} value={draft.settings.gemini.timeoutSeconds} error={validationErrors['gemini.timeoutSeconds']} onChange={(value) => updateSetting('gemini.timeoutSeconds', value)} />
              </div>
            </ConfigSection>
            </div>}

            {activeTab === 'limits' && <div className="grid items-start gap-4 xl:grid-cols-2">
            <ConfigSection
              title="Hạn mức dịch thuật"
              description="Các giới hạn áp dụng theo từng người dùng cho dịch thuật và bộ nhớ đệm bản dịch."
              icon={Languages}
            >
              <div className="grid gap-4 md:grid-cols-2">
                <SettingField label="Độ dài văn bản tối đa" type="number" min={1} max={10000} value={draft.settings.translation.maxTextLength} error={validationErrors['translation.maxTextLength']} onChange={(value) => updateSetting('translation.maxTextLength', value)} />
                <SettingField label="Lượt dịch mỗi ngày / người dùng" type="number" min={1} max={10000} value={draft.settings.translation.dailyRequestsPerUser} error={validationErrors['translation.dailyRequestsPerUser']} onChange={(value) => updateSetting('translation.dailyRequestsPerUser', value)} />
                <SettingField label="Token dịch mỗi ngày / người dùng" type="number" min={1} max={10000000} value={draft.settings.translation.dailyTokensPerUser} error={validationErrors['translation.dailyTokensPerUser']} onChange={(value) => updateSetting('translation.dailyTokensPerUser', value)} />
                <SettingField label="Thời gian lưu cache (giờ)" type="number" min={1} max={168} value={draft.settings.translation.cacheHours} error={validationErrors['translation.cacheHours']} onChange={(value) => updateSetting('translation.cacheHours', value)} />
                <SettingField label="Thời gian chờ dịch thuật (giây)" type="number" min={1} max={120} value={draft.settings.translation.providerTimeoutSeconds} error={validationErrors['translation.providerTimeoutSeconds']} onChange={(value) => updateSetting('translation.providerTimeoutSeconds', value)} />
              </div>
            </ConfigSection>

            <ConfigSection
              title="Hạn mức AI dùng chung"
              description="Giới hạn ứng dụng AI theo ngày. Quyền lợi và hạn mức trong gói học vẫn được kiểm tra riêng."
              icon={Gauge}
            >
              <div className="grid gap-4 md:grid-cols-2">
                <SettingField label="Lượt gọi mỗi ngày / người dùng" type="number" min={1} max={10000} value={draft.settings.ai.rateLimit.maxRequestsPerUserPerDay} error={validationErrors['ai.rateLimit.maxRequestsPerUserPerDay']} onChange={(value) => updateSetting('ai.rateLimit.maxRequestsPerUserPerDay', value)} />
                <SettingField label="Token mỗi ngày / người dùng" type="number" min={1} max={10000000} value={draft.settings.ai.rateLimit.maxTokensPerUserPerDay} error={validationErrors['ai.rateLimit.maxTokensPerUserPerDay']} onChange={(value) => updateSetting('ai.rateLimit.maxTokensPerUserPerDay', value)} />
              </div>
              <ListSettingField
                label="Email không áp dụng hạn mức AI chung"
                hint="Mỗi dòng một email, tối đa 50 email. Hạn mức quyền lợi trong gói học vẫn áp dụng."
                value={draft.settings.ai.rateLimit.unlimitedUserEmailsText}
                error={validationErrors['ai.rateLimit.unlimitedUserEmailsText']}
                onChange={(value) => updateSetting('ai.rateLimit.unlimitedUserEmailsText', value)}
              />
              <Banner tone="info" title={tr('Lưu ý về hạn mức')}>
                {tr('Danh sách email chỉ bỏ qua giới hạn AI dùng chung ở cấp ứng dụng; giới hạn lượt AI theo quyền lợi gói học không thay đổi.')}
              </Banner>
            </ConfigSection>
            </div>}

            {activeTab === 'criteria' && (
              <ConfigSection
                title="Tiêu chí lộ trình AI"
                description="Mỗi cặp cấp độ bắt đầu và mục tiêu có bộ tiêu chí riêng để AI cá nhân hóa lộ trình."
                icon={Wand2}
              >
                <div className="space-y-4">
                  <Banner tone="info" title={tr('AI tạo lộ trình dựa trên')}>
                    <ul className="list-inside list-disc space-y-1">
                      <li>{tr('Hồ sơ năng lực từ Placement và các bài đánh giá trong quá trình học, tách theo từng kỹ năng.')}</li>
                      <li>{tr('Mục tiêu, ngày thi, thời lượng học và bộ rule riêng của cặp cấp độ bắt đầu → mục tiêu.')}</li>
                      <li>{tr('Các bài học đã duyệt trong kho nội dung, được gắn đúng cấp độ và kỹ năng.')}</li>
                    </ul>
                  </Banner>
                  <Card className="space-y-3 p-4">
                    <div className="grid gap-4 sm:grid-cols-2 sm:items-start">
                      <Field
                        label={tr('Số ngày tạo lộ trình ôn luyện AI')}
                        hint={tr('Mặc định 7 ngày (cho phép từ 1 đến 90 ngày). Nếu ngày thi còn ít hơn, lộ trình tự rút theo số ngày còn lại trước kỳ thi.')}
                        error={validationErrors['evaluationGuardrails.learningPathPlanDays']}
                      >
                        <Input
                          type="number"
                          min={1}
                          max={90}
                          step={1}
                          value={draft.settings.evaluationGuardrails?.learningPathPlanDays ?? 7}
                          onChange={(e) => updateSetting('evaluationGuardrails', {
                            ...(draft.settings.evaluationGuardrails || {}),
                            learningPathPlanDays: e.target.value,
                          })}
                        />
                      </Field>
                      <div className="space-y-1.5 pt-0.5 text-xs leading-relaxed text-rp-text-muted">
                        <p className="m-0 font-semibold text-rp-text">{tr('Cách áp dụng số ngày cho lộ trình AI')}</p>
                        <p className="m-0">{tr('Mỗi đợt gọi AI lập tối đa 7 ngày để giữ JSON gọn và ổn định. Nếu bạn đặt trên 7 ngày (ví dụ 14 hoặc 30 ngày), hệ thống tự chia nhiều đợt nối tiếp và cân bằng tỷ trọng 5 kỹ năng.')}</p>
                      </div>
                    </div>
                  </Card>
                  <div className="space-y-2">
                    <div>
                      <h3 className="text-sm font-semibold text-rp-text">{tr('Chứng chỉ áp dụng')}</h3>
                      <p className="mt-1 text-xs text-rp-text-muted">{tr('Chọn chứng chỉ để xem và cấu hình tiêu chí lộ trình AI tương ứng.')}</p>
                    </div>
                    <div className="flex flex-wrap gap-2" role="group" aria-label={tr('Chứng chỉ áp dụng')}>
                      {CRITERIA_CERT_OPTIONS.map((cert) => (
                        <Button
                          key={cert.code}
                          type="button"
                          size="sm"
                          variant={selectedCriteriaCert === cert.code ? 'primary' : 'outline'}
                          aria-pressed={selectedCriteriaCert === cert.code}
                          onClick={() => selectCriteriaCert(cert.code)}
                        >
                          {cert.label}
                        </Button>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-rp-text">{tr('Cấp độ bắt đầu')}</h3>
                      <p className="mt-1 text-xs text-rp-text-muted">{tr('Chọn cấp độ hiện tại của người học.')}</p>
                    </div>
                    <span className="text-xs tabular-nums text-rp-text-muted">{trf('{0} / {1} cặp đã thiết lập', { 0: visibleCriteriaCount, 1: maxConfigurableCriteriaPairs })}</span>
                  </div>
                  <div className="flex flex-wrap gap-2" role="group" aria-label={tr('Cấp độ bắt đầu')}>
                    {criteriaStartLevels.map((level) => (
                      <Button
                        key={level}
                        type="button"
                        size="sm"
                        variant={selectedStartingLevel === level ? 'primary' : 'outline'}
                        aria-pressed={selectedStartingLevel === level}
                        onClick={() => selectStartingLevel(level)}
                      >
                        {formatCriteriaLevelLabel(level, tr)}
                      </Button>
                    ))}
                  </div>

                  {selectedCriteriaCert === 'JLPT' && (
                    <p className="text-xs text-rp-text-muted">
                      {trf('Nhập môn tiếng Nhật là trạng thái học nội bộ, không phải cấp hoặc chứng chỉ JLPT. Hệ thống dùng khi đủ mẫu Placement N5 nhưng kết quả dưới ngưỡng đạt {0}%.', {
                        0: Number(draft?.settings?.evaluationGuardrails?.planningSkillPassThresholdPercent) || 80,
                      })}
                    </p>
                  )}

                  <div className="space-y-2">
                    <div>
                      <h3 className="text-sm font-semibold text-rp-text">{tr('Mục tiêu cần cấu hình')}</h3>
                      <p className="mt-1 text-xs text-rp-text-muted">{tr('Chỉ chọn mục tiêu bằng hoặc cao hơn cấp độ bắt đầu.')}</p>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {availableGoalLevels.map((level) => {
                        const isSelected = selectedGoalLevel === level;
                        const isConfigured = criteriaSets.some((criteria) => (
                          String(criteria.startingLevelCode).toUpperCase() === selectedStartingLevel
                          && String(criteria.goalLevelCode).toUpperCase() === level
                        ));
                        return (
                          <Button
                            key={level}
                            type="button"
                            size="md"
                            variant={isSelected ? 'primary' : 'outline'}
                            className="flex min-h-16 w-full items-center justify-between gap-3 whitespace-normal text-left"
                            aria-pressed={isSelected}
                            onClick={() => setSelectedGoalLevel(level)}
                          >
                            <span className="font-semibold">{formatCriteriaLevelLabel(level, tr)}</span>
                            <Badge tone={isConfigured ? 'success' : 'neutral'} size="sm" icon={false}>
                              {isConfigured ? tr('Đã thiết lập') : tr('Chưa thiết lập')}
                            </Badge>
                          </Button>
                        );
                      })}
                    </div>
                  </div>

                  {selectedCriteria ? (
                    <Card className="space-y-4 bg-rp-bg-2/60">
                      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-rp-line pb-3">
                        <div>
                          <h3 className="text-base font-bold text-rp-text">
                            {trf('Tiêu chí: {0} → {1}', {
                              0: formatCriteriaLevelLabel(selectedStartingLevel, tr),
                              1: formatCriteriaLevelLabel(selectedGoalLevel, tr),
                            })}
                          </h3>
                          <p className="mt-1 text-xs text-rp-text-muted">{tr('Các tiêu chí này chỉ áp dụng cho đúng cặp cấp độ đang chọn.')}</p>
                        </div>
                        <Button type="button" variant="outline" size="sm" icon={Trash2} onClick={removeSelectedCriteria}>
                          {tr('Xóa bộ tiêu chí')}
                        </Button>
                      </div>

                      <div className="grid gap-4 md:grid-cols-2">
                        <SettingField
                          label="Mô tả mục tiêu"
                          hint="Mô tả ngắn mục tiêu học tập cho cặp cấp độ này."
                          value={selectedCriteria.goalDescription}
                          error={validationErrors[`${selectedCriteriaPrefix}.goalDescription`]}
                          onChange={(value) => updateSelectedCriteria('goalDescription', value)}
                        />
                        <SettingField
                          label="Mức ảnh hưởng tỷ trọng kỹ năng (%)"
                          hint="Từ 0 đến 50%; phần còn lại dựa trên kết quả đánh giá đầu vào."
                          type="number"
                          min={0}
                          max={50}
                          value={selectedCriteria.adminSkillWeightInfluencePercent}
                          error={validationErrors[`${selectedCriteriaPrefix}.adminSkillWeightInfluencePercent`]}
                          onChange={(value) => updateSelectedCriteria('adminSkillWeightInfluencePercent', value)}
                        />
                      </div>

                      <div className="space-y-2">
                        <div>
                          <h4 className="text-sm font-semibold text-rp-text">{tr('Tỷ trọng kỹ năng')}</h4>
                          <p className="mt-1 text-xs text-rp-text-muted">{tr('Tổng tỷ trọng các kỹ năng áp dụng phải bằng 100%.')}</p>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
                          {(selectedCriteriaCert === 'KANKEN'
                            ? [
                              ['kanjiWeightPercent', 'Kanji (%)'],
                              ['writingWeightPercent', 'Luyện viết (%)'],
                            ]
                            : selectedCriteriaCert === 'JSST'
                              ? [
                                ['listeningWeightPercent', 'Nghe hiểu (%)'],
                                ['speakingWeightPercent', 'Luyện nói (%)'],
                              ]
                              : [
                                ['vocabularyWeightPercent', 'Từ vựng (%)'],
                                ['kanjiWeightPercent', 'Kanji (%)'],
                                ['grammarWeightPercent', 'Ngữ pháp (%)'],
                                ['readingWeightPercent', 'Đọc hiểu (%)'],
                                ['listeningWeightPercent', 'Nghe hiểu (%)'],
                              ]
                          ).map(([field, label]) => (
                            <SettingField
                              key={field}
                              label={label}
                              type="number"
                              min={0}
                              max={100}
                              value={selectedCriteria[field] ?? 0}
                              error={validationErrors[`${selectedCriteriaPrefix}.${field}`]}
                              onChange={(value) => updateSelectedCriteria(field, value)}
                            />
                          ))}
                        </div>
                        {validationErrors[`${selectedCriteriaPrefix}.weights`] && (
                          <p role="alert" className="text-xs font-medium text-rp-danger">
                            {validationErrors[`${selectedCriteriaPrefix}.weights`]}
                          </p>
                        )}
                      </div>

                      <div className="space-y-2 rounded-rp-input border border-rp-line bg-rp-bg-2/50 p-4">
                        <div>
                          <h4 className="text-sm font-semibold text-rp-text">{tr('Tiêu chí đạt mục tiêu')}</h4>
                          <p className="mt-1 text-xs text-rp-text-muted">{tr('Mỗi dòng là một điều kiện đo được, dài từ 8 đến 250 ký tự.')}</p>
                        </div>
                        <ListSettingField
                          label="Điều kiện đạt mục tiêu"
                          hint="Nhập 1–12 điều kiện để AI biết thế nào là hoàn thành mục tiêu cấp độ."
                          rows={4}
                          value={selectedCriteria.goalCriteria.join('\n')}
                          error={validationErrors[selectedCriteriaPrefix + '.goalCriteria']}
                          onChange={(value) => updateSelectedCriteria('goalCriteria', value)}
                        />
                      </div>

                      <div className="space-y-3 rounded-rp-input border border-rp-line bg-rp-bg-2/50 p-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <h4 className="text-sm font-semibold text-rp-text">{tr('Tiêu chí theo phần thi và kỹ năng')}</h4>
                            <p className="mt-1 text-xs leading-5 text-rp-text-muted">{tr('Tạo quy tắc riêng cho từng tổ hợp phần thi và kỹ năng trong cấp độ mục tiêu.')}</p>
                            <p className="mt-1 text-xs leading-5 text-rp-text-muted">{tr('Danh sách kỹ năng lấy từ danh mục quản trị; kỹ năng lưu trữ hoặc chưa có mã sẽ bị khóa.')}</p>
                          </div>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            icon={Plus}
                            disabled={!canAddSectionSkillRule || (selectedCriteria.sectionSkillCriteria || []).length >= 60}
                            onClick={addSectionSkillRule}
                          >
                            {tr('Thêm quy tắc')}
                          </Button>
                        </div>
                        <p className="text-xs text-rp-text-muted">{tr('Ngưỡng Placement là tỷ lệ câu đúng trong bài đánh giá năng lực, không phải điểm JLPT.')}</p>
                        {roadmapCatalogQuery.isError && (
                          <Banner tone="warning" title={tr('Chưa tải được danh mục phần thi và kỹ năng.')}>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span>{tr('Hãy tải lại danh mục để chọn đúng phần thi và kỹ năng đang hoạt động.')}</span>
                              <Button type="button" size="sm" variant="outline" loading={roadmapCatalogQuery.isFetching} onClick={() => roadmapCatalogQuery.refetch()}>
                                {tr('Tải lại danh mục')}
                              </Button>
                            </div>
                          </Banner>
                        )}
                        {roadmapCatalogQuery.isLoading && (
                          <p className="text-xs text-rp-text-muted">{tr('Đang tải danh mục phần thi và kỹ năng…')}</p>
                        )}
                        {!roadmapCatalogQuery.isLoading && !roadmapCatalogQuery.isError && sectionSkillRuleBlockReason && (
                          <p role="status" className="rounded-rp-input border border-rp-line px-3 py-2 text-xs leading-5 text-rp-text-muted">{sectionSkillRuleBlockReason}</p>
                        )}
                        {validationErrors[selectedCriteriaPrefix + '.sectionSkillCriteria'] && (
                          <p role="alert" className="text-xs font-medium text-rp-danger">{validationErrors[selectedCriteriaPrefix + '.sectionSkillCriteria']}</p>
                        )}
                        {(selectedCriteria.sectionSkillCriteria || []).length === 0 ? (
                          <p className="rounded-rp-input border border-dashed border-rp-line px-3 py-3 text-xs text-rp-text-muted">{tr('Chưa có quy tắc riêng cho phần thi và kỹ năng.')}</p>
                        ) : (
                          <div className="space-y-3">
                            {selectedCriteria.sectionSkillCriteria.map((rule, ruleIndex) => {
                              const rulePrefix = selectedCriteriaPrefix + '.sectionSkillCriteria.' + ruleIndex;
                              return (
                                <Card key={ruleIndex} className="space-y-3 bg-rp-bg">
                                  <div className="flex items-center justify-between gap-2">
                                    <h5 className="text-sm font-semibold text-rp-text">{trf('Quy tắc {0}', { 0: ruleIndex + 1 })}</h5>
                                    <Button type="button" size="sm" variant="ghost" icon={Trash2} onClick={() => removeSectionSkillRule(ruleIndex)}>
                                      {tr('Xóa quy tắc')}
                                    </Button>
                                  </div>
                                  <div className="grid gap-3 md:grid-cols-2">
                                    <Field label={tr('Phần thi')} error={validationErrors[rulePrefix + '.codes']}>
                                      {({ id, describedBy }) => (
                                        <CustomSelect
                                          id={id}
                                          aria-describedby={describedBy}
                                          value={rule.certificateSectionCode}
                                          options={sectionOptions}
                                          placeholder={tr('Chọn phần thi')}
                                          searchable
                                          loading={roadmapCatalogQuery.isLoading}
                                          disabled={roadmapCatalogQuery.isError}
                                          onChange={(value) => updateSectionSkillRule(ruleIndex, 'certificateSectionCode', value)}
                                        />
                                      )}
                                    </Field>
                                    <Field label={tr('Kỹ năng')} error={validationErrors[rulePrefix + '.codes']}>
                                      {({ id, describedBy }) => (
                                        <CustomSelect
                                          id={id}
                                          aria-describedby={describedBy}
                                          value={rule.languageSkillCode}
                                          options={skillOptions}
                                          placeholder={tr('Chọn kỹ năng')}
                                          searchable
                                          loading={roadmapCatalogQuery.isLoading}
                                          disabled={roadmapCatalogQuery.isError}
                                          onChange={(value) => updateSectionSkillRule(ruleIndex, 'languageSkillCode', value)}
                                        />
                                      )}
                                    </Field>
                                  </div>
                                  <div className="grid gap-3 md:grid-cols-2">
                                    <SettingField
                                      label="Ngưỡng đạt Placement (%)"
                                      hint="Để trống nếu chỉ dùng điều kiện đạt bằng mô tả."
                                      type="number"
                                      min={1}
                                      max={100}
                                      value={rule.targetPlacementScorePercent}
                                      error={validationErrors[rulePrefix + '.targetPlacementScorePercent']}
                                      onChange={(value) => updateSectionSkillRule(ruleIndex, 'targetPlacementScorePercent', value)}
                                    />
                                    <ListSettingField
                                      label="Tiêu chí đạt riêng"
                                      hint="Tùy chọn khi đã có ngưỡng; tối đa 8 dòng, mỗi dòng 8–250 ký tự."
                                      rows={3}
                                      value={(rule.goalCriteria || []).join('\n')}
                                      error={validationErrors[rulePrefix + '.goalCriteria'] || validationErrors[rulePrefix + '.evidence']}
                                      onChange={(value) => updateSectionSkillRule(ruleIndex, 'goalCriteria', value)}
                                    />
                                  </div>
                                </Card>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      <div className="grid gap-4 md:grid-cols-2">
                        <ListSettingField
                          label="Chủ đề ưu tiên"
                          hint="Mỗi dòng một chủ đề, tối đa 12 chủ đề; mỗi chủ đề tối đa 120 ký tự."
                          rows={3}
                          value={selectedCriteria.focusTopics.join('\n')}
                          error={validationErrors[`${selectedCriteriaPrefix}.focusTopics`]}
                          onChange={(value) => updateSelectedCriteria('focusTopics', value)}
                        />
                        <ListSettingField
                          label="Chủ đề cần tránh"
                          hint="Liệt kê nội dung AI không nên đưa vào lộ trình của cặp cấp độ này."
                          rows={3}
                          value={selectedCriteria.avoidTopics.join('\n')}
                          error={validationErrors[`${selectedCriteriaPrefix}.avoidTopics`]}
                          onChange={(value) => updateSelectedCriteria('avoidTopics', value)}
                        />
                      </div>
                      <ListSettingField
                        label="Hướng dẫn bổ sung cho AI"
                        hint="Tối đa 1500 ký tự. AI sẽ áp dụng nội dung này khi gợi ý lộ trình cho cặp cấp độ đã chọn."
                        rows={4}
                        value={selectedCriteria.additionalInstructions}
                        error={validationErrors[`${selectedCriteriaPrefix}.additionalInstructions`]}
                        onChange={(value) => updateSelectedCriteria('additionalInstructions', value)}
                      />
                    </Card>
                  ) : (
                    <Card className="flex flex-wrap items-center justify-between gap-3 bg-rp-bg-2/60">
                      <div>
                        <h3 className="text-sm font-semibold text-rp-text">{tr('Cặp cấp độ này chưa có tiêu chí.')}</h3>
                        <p className="mt-1 text-xs text-rp-text-muted">{tr('Thiết lập bộ tiêu chí riêng để AI dùng khi gợi ý mục tiêu này.')}</p>
                      </div>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        icon={Plus}
                        disabled={criteriaSets.length >= 16}
                        onClick={addCriteriaForSelectedPair}
                      >
                        {tr('Thiết lập tiêu chí')}
                      </Button>
                    </Card>
                  )}
                  {validationErrors.learningPathCriteria && (
                    <p role="alert" className="text-sm font-medium text-rp-danger">{validationErrors.learningPathCriteria}</p>
                  )}
                </div>
              </ConfigSection>
            )}

            {activeTab === 'prompts' && (
              <AdminAiPromptsPanel
                prompts={draft.settings.prompts}
                validationErrors={validationErrors}
                onChangePrompts={(nextPrompts) => updateSetting('prompts', nextPrompts)}
              />
            )}

            {activeTab === 'verification' && (
              <AdminAiVerificationPanel
                guardrails={draft.settings.evaluationGuardrails}
                validationErrors={validationErrors}
                isDirty={isDirty}
                onChangeGuardrails={(nextGuardrails) => updateSetting('evaluationGuardrails', nextGuardrails)}
              />
            )}

            {isDirty && Object.keys(validationErrors).length > 0 && (
              <Banner tone="warning" role="alert" title={tr('Cần sửa các trường chưa hợp lệ trước khi lưu.')}>
                <div className="space-y-2">
                  <p>{tr('Các giới hạn ở đây được kiểm tra giống với máy chủ để tránh lưu cấu hình không được chấp nhận.')}</p>
                  <p className="font-semibold">{trf('Số trường cần sửa: {0}', { 0: Object.keys(validationErrors).length })}</p>
                  <ul className="max-h-56 list-inside list-disc space-y-1 overflow-y-auto pr-2">
                    {Object.entries(validationErrors).map(([path, message]) => (
                      <li key={path}>
                        <span className="font-semibold">{validationFieldLabel(path, criteriaSets, tr, trf)}:</span> {message}
                      </li>
                    ))}
                  </ul>
                </div>
              </Banner>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pb-2">
              <div className="flex items-center gap-2 text-xs text-rp-text-muted">
                <ShieldCheck aria-hidden="true" className="h-4 w-4 text-rp-success" />
                <span>{tr('Khóa API được lưu an toàn và không hiển thị lại sau khi lưu.')}</span>
              </div>
              <Button
                type="submit"
                variant="primary"
                size="md"
                icon={Save}
                loading={saveMutation.isPending}
                disabled={!isDirty || Object.keys(validationErrors).length > 0 || revisionConflict}
              >
                {tr('Lưu cấu hình AI')}
              </Button>
            </div>
          </form>
        )}
      </AdminWorkspace>
    </AdminShell>
  );
}
