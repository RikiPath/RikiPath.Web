import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueries } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  Clock,
  Compass,
  FileCheck2,
  Info,
  Layers,
  Minus,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { getMockTestAttempt } from '@/features/mock-test/api/mockTestApi.js';
import { getPlacementResult } from '@/features/placement/api/placementApi.js';
import {
  COMPARE_SERIES_COLORS,
  buildComparisonInsights,
  classifyCompareGroupKey as classifyGroupKey,
  jlptLevels,
  splitPlacementScores,
  summarizeSkills,
} from '@/features/mock-test/utils/examSkillScores.js';
import {
  formatDurationSeconds,
  formatExamCardTitle,
  formatPercentage,
  formatScaleScore,
  resolveMockResultDisplay,
  resolvePracticeResultDisplay,
} from '@/features/mock-test/utils/practiceStatusHelpers.js';
import { Badge, Button, Card, CustomSelect, EmptyState, SakuraLoader, Tooltip, cx } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import { parseUtcDate } from '@/utils/vnDateTime.js';
import ExamSkillRadar from './ExamSkillRadar.jsx';

function formatAttemptDateTimePrecise(value) {
  const parsed = parseUtcDate(value);
  if (!parsed || Number.isNaN(parsed.getTime())) return '—';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour12: false,
  }).formatToParts(parsed);
  const map = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  return `${map.hour}:${map.minute}:${map.second} · ${map.day}/${map.month}/${map.year}`;
}

function attemptTimestampMs(attempt) {
  return parseUtcDate(attempt?.submittedAt || attempt?.startedAt)?.getTime() || 0;
}

function attemptKindLabel(groupKey, tr) {
  if (groupKey === 'PRACTICE') return tr('Luyện tập');
  if (groupKey === 'PLACEMENT') return tr('Đánh giá năng lực');
  return tr('Thi thử JLPT');
}

function formatAttemptDisplayTitle(attempt, tr) {
  const fullTitle = tr(attempt?.title || '');
  const gKey = classifyGroupKey(attempt?.examKind);
  if (gKey === 'PRACTICE') return formatExamCardTitle(fullTitle, 'practice');
  if (gKey === 'MOCK') return formatExamCardTitle(fullTitle, 'mock');
  return fullTitle;
}

function formatAttemptOptionScore(attempt, tr) {
  const groupKey = classifyGroupKey(attempt?.examKind);
  if (groupKey === 'PRACTICE') {
    const p = resolvePracticeResultDisplay(attempt, tr);
    return p.isValid ? `${formatScaleScore(p.score10)}/10 ${tr('điểm')}` : formatPercentage(p.accuracyPct);
  }
  if (groupKey === 'MOCK') {
    const m = resolveMockResultDisplay(attempt, tr);
    return m.isValid ? `${formatScaleScore(m.score180, 0)}/${m.max180} ${tr('điểm')}` : formatPercentage(m.accuracyPct);
  }
  return `${Math.round(Number(attempt?.totalScore || 0))}%`;
}

function buildAttemptSelectOption(attempt, { tr, includeKind = false }) {
  const gKey = classifyGroupKey(attempt.examKind);
  const fullTitle = tr(attempt.title);
  const shortTitle = formatAttemptDisplayTitle(attempt, tr);
  const timeText = formatAttemptDateTimePrecise(attempt.submittedAt || attempt.startedAt);
  const scoreText = formatAttemptOptionScore(attempt, tr);
  return {
    value: String(attempt.attemptId),
    label: shortTitle,
    tooltip: fullTitle,
    metaLeft: includeKind ? `${attemptKindLabel(gKey, tr)} · ${timeText}` : timeText,
    metaRight: scoreText,
  };
}

/** Shared JLPT Level Select with built-in floating label (zero duplicate outer label). */
export function ExamLevelSelect({ levels, value, onChange, className }) {
  const { tr } = useLocale();
  const options = levels.map((code) => ({ value: code, label: code }));
  return (
    <div className={cx('min-w-[118px]', className)}>
      <CustomSelect
        size="md"
        label={tr('Cấp JLPT')}
        value={value}
        onChange={onChange}
        options={options}
      />
    </div>
  );
}

/** Shared Attempt Select with built-in floating label and clean 2-line options. */
export function MockAttemptSelect({ label, attempts, value, onChange, includeKind = false, className }) {
  const { tr } = useLocale();
  const options = attempts.map((attempt) => buildAttemptSelectOption(attempt, { tr, includeKind }));
  const selectedOpt = options.find((o) => String(o.value) === String(value));
  return (
    <div className={cx('min-w-0 flex-1', className)}>
      <Tooltip block content={selectedOpt?.tooltip || selectedOpt?.label}>
        <CustomSelect
          size="md"
          matchTriggerWidth
          label={tr(label)}
          value={String(value)}
          onChange={(next) => onChange(Number(next))}
          options={options}
        />
      </Tooltip>
    </div>
  );
}

function resolveScoresFromPayload(payload, examKind, levelCode) {
  if (!payload) return null;
  if (String(examKind || '').toLowerCase() === 'placement') {
    const split = splitPlacementScores(payload);
    if (levelCode && split[levelCode]) return split[levelCode];
    const firstKey = Object.keys(split)[0];
    return firstKey ? split[firstKey] : summarizeSkills(payload.sections, payload.skillAssessments);
  }
  return summarizeSkills(payload.sections, payload.skillAssessments);
}

function computeScoreHeadline(attempt, tr) {
  const groupKey = classifyGroupKey(attempt?.examKind);
  if (groupKey === 'PRACTICE') {
    const p = resolvePracticeResultDisplay(attempt, tr);
    return {
      groupKey,
      isValid: p.isValid,
      valueText: p.isValid ? `${formatScaleScore(p.score10)}/10` : formatPercentage(p.accuracyPct),
      unitText: p.isValid ? tr('điểm') : null,
      badge: p.bandLabel ? { tone: p.classes.badgeTone, label: p.bandLabel } : null,
      numeric: p.isValid ? p.score10 : null,
      max: 10,
    };
  }
  if (groupKey === 'MOCK') {
    const m = resolveMockResultDisplay(attempt, tr);
    return {
      groupKey,
      isValid: m.isValid,
      valueText: m.isValid ? `${formatScaleScore(m.score180, 0)}/${m.max180}` : tr('Chưa đủ dữ liệu'),
      unitText: m.isValid ? tr('điểm') : null,
      badge: m.passStatusLabel ? { tone: m.classes.badgeTone, label: m.passStatusLabel } : null,
      numeric: m.isValid ? m.score180 : null,
      max: m.max180,
    };
  }
  const pct = Math.round(Number(attempt?.totalScore || 0));
  return {
    groupKey: 'PLACEMENT',
    isValid: Number.isFinite(pct),
    valueText: `${pct}%`,
    unitText: null,
    badge: attempt?.assessedJlptLevelName ? { tone: 'brand', label: attempt.assessedJlptLevelName } : null,
    numeric: pct,
    max: 100,
  };
}

function ComparisonAttemptCard({
  roleLabel,
  seriesTone = 'before', // 'before' (green) | 'after' (sakura)
  attempt,
  selectorOptions = null,
  selectorLabel = null,
  onSelectAttempt = null,
  tr,
  trf,
}) {
  const isBefore = seriesTone === 'before';
  const accentColor = isBefore ? COMPARE_SERIES_COLORS.before : COMPARE_SERIES_COLORS.after;
  const headline = computeScoreHeadline(attempt, tr);
  const durationStr = formatDurationSeconds(attempt?.durationSeconds, trf);
  const fullTitle = tr(attempt.title);
  const displayTitle = formatAttemptDisplayTitle(attempt, tr);
  const hasSelector = Array.isArray(selectorOptions) && selectorOptions.length > 0 && Boolean(onSelectAttempt);

  return (
    <Card
      data-testid={isBefore ? 'compare-card-before' : 'compare-card-after'}
      className={cx(
        'flex h-full min-w-0 flex-col justify-between gap-3 border bg-rp-surface p-4 shadow-rp-card',
        isBefore ? 'border-emerald-200/90' : 'border-rp-brand-border/90',
      )}
    >
      {/* Top Role Header + Badges */}
      <div className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={cx(
                'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold',
                isBefore
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-rp-brand-border bg-rp-brand-tint text-rp-brand-strong',
              )}
            >
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: accentColor }}
              />
              {tr(roleLabel)}
            </span>
            {attempt.jlptLevelName && (
              <Badge tone="brand" size="sm" icon={false}>{attempt.jlptLevelName}</Badge>
            )}
            <Badge
              tone={headline.groupKey === 'PRACTICE' ? 'info' : headline.groupKey === 'PLACEMENT' ? 'brand' : 'neutral'}
              size="sm"
              icon={false}
            >
              {attemptKindLabel(headline.groupKey, tr)}
            </Badge>
          </div>
          <span className="whitespace-nowrap text-xs tabular-nums text-rp-text-muted">
            {formatAttemptDateTimePrecise(attempt.submittedAt || attempt.startedAt)}
          </span>
        </div>

        {/* Integrated Attempt Selector serves as the primary title display when comparing */}
        {hasSelector ? (
          <Tooltip block content={fullTitle}>
            <CustomSelect
              size="md"
              matchTriggerWidth
              label={tr(selectorLabel || roleLabel)}
              value={String(attempt.attemptId)}
              onChange={(next) => onSelectAttempt(Number(next))}
              options={selectorOptions}
            />
          </Tooltip>
        ) : (
          <Tooltip block content={fullTitle}>
            <h3 className="block w-full truncate text-sm font-bold text-rp-text">
              {displayTitle}
            </h3>
          </Tooltip>
        )}

        {/* Score + Semantic Evaluation Badge */}
        <div className="flex flex-wrap items-baseline gap-2">
          <span
            className="text-2xl font-extrabold leading-none tabular-nums"
            style={{ color: accentColor }}
          >
            {headline.valueText}
            {headline.unitText && (
              <span className="ml-1 text-sm font-semibold text-rp-text-muted">
                {headline.unitText}
              </span>
            )}
          </span>
          {headline.badge && (
            <Badge tone={headline.badge.tone} size="sm" icon={false}>
              {headline.badge.label}
            </Badge>
          )}
        </div>
      </div>

      {/* Footer Breakdown */}
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 border-t border-rp-line/65 pt-2.5 text-xs tabular-nums text-rp-text-2">
        <span className="font-semibold text-emerald-700">
          {tr('Đúng')}: {attempt.correctCount ?? 0}
        </span>
        <span className="font-semibold text-rose-700">
          {tr('Sai')}: {attempt.wrongCount ?? 0}
        </span>
        <span className="text-rp-text-muted">
          {tr('Bỏ trống')}: {attempt.blankCount ?? 0}
        </span>
        {durationStr && durationStr !== '—' && (
          <span className="ml-auto inline-flex items-center gap-1 text-rp-text-muted">
            <Clock aria-hidden="true" className="h-3.5 w-3.5" />
            {durationStr}
          </span>
        )}
      </div>
    </Card>
  );
}

function buildScoreDeltaSummary(baselineAttempt, comparedAttempt, tr, trf) {
  if (!baselineAttempt || !comparedAttempt) return null;
  const h1 = computeScoreHeadline(baselineAttempt, tr);
  const h2 = computeScoreHeadline(comparedAttempt, tr);
  const sameGroup = h1.groupKey === h2.groupKey;
  const sameExam = Boolean(
    baselineAttempt.mockTestId
      && comparedAttempt.mockTestId
      && baselineAttempt.mockTestId === comparedAttempt.mockTestId,
  );

  if (!sameGroup) {
    return {
      compatibleScale: false,
      sameExam: false,
      note: tr('Hai bài thuộc thang điểm khác nhau — chỉ đối chiếu tỷ lệ chính xác ở các kỹ năng chung.'),
      progression: null,
      deltaBadge: null,
    };
  }

  if (h1.groupKey === 'PLACEMENT') {
    const diff = Math.round((h2.numeric ?? 0) - (h1.numeric ?? 0));
    return {
      compatibleScale: true,
      sameExam,
      note: tr('So sánh theo thang tỷ lệ phần trăm đánh giá năng lực (không quy đổi sang thang 10 hoặc 180).'),
      progression: `${h1.valueText} → ${h2.valueText}`,
      deltaBadge: {
        tone: diff > 0 ? 'success' : diff < 0 ? 'danger' : 'neutral',
        text: diff === 0
          ? tr('Không đổi (0 điểm phần trăm)')
          : diff > 0
            ? trf('Tăng {0} điểm phần trăm', { 0: diff })
            : trf('Giảm {0} điểm phần trăm', { 0: Math.abs(diff) }),
      },
    };
  }

  if (!h1.isValid || !h2.isValid || h1.numeric == null || h2.numeric == null) {
    return {
      compatibleScale: false,
      sameExam,
      note: tr('Một trong hai lượt chưa đủ cấu trúc tính điểm chuẩn — chỉ đối chiếu tỷ lệ kỹ năng chung.'),
      progression: null,
      deltaBadge: null,
    };
  }

  const diff = h1.groupKey === 'PRACTICE'
    ? Math.round((h2.numeric - h1.numeric) * 100) / 100
    : Math.round(h2.numeric - h1.numeric);

  const absFormatted = h1.groupKey === 'PRACTICE'
    ? formatScaleScore(Math.abs(diff))
    : formatScaleScore(Math.abs(diff), 0);

  return {
    compatibleScale: true,
    sameExam,
    note: sameExam
      ? tr('Cùng bộ đề và thang điểm — đối chiếu trực tiếp kết quả và kỹ năng chung.')
      : tr('Cùng thang điểm nhưng khác đề thi — chênh lệch điểm chỉ mang tính tham khảo do độ khó có thể khác nhau.'),
    progression: `${h1.valueText} ${tr('điểm')} → ${h2.valueText} ${tr('điểm')}`,
    deltaBadge: {
      tone: diff > 0 ? 'success' : diff < 0 ? 'danger' : 'neutral',
      text: diff === 0
        ? tr('Không đổi (0 điểm)')
        : diff > 0
          ? trf('Tăng {0} điểm', { 0: absFormatted })
          : trf('Giảm {0} điểm', { 0: absFormatted }),
    },
  };
}

function resolveEmptyStateAction(kindMode, level, tr, trf) {
  if (kindMode === 'PRACTICE') {
    return {
      to: '/practice-sets/',
      label: level ? trf('Luyện bộ đề {0}', { 0: level }) : tr('Khám phá bộ đề luyện tập'),
      Icon: Layers,
      kindText: tr('bộ đề luyện tập'),
    };
  }
  if (kindMode === 'PLACEMENT') {
    return {
      to: '/placement/',
      label: tr('Làm bài đánh giá năng lực'),
      Icon: Compass,
      kindText: tr('đánh giá năng lực'),
    };
  }
  if (kindMode === 'MOCK') {
    return {
      to: '/mock-tests/',
      label: level ? trf('Thi thử JLPT {0}', { 0: level }) : tr('Thi thử JLPT'),
      Icon: FileCheck2,
      kindText: tr('thi thử JLPT'),
    };
  }
  return {
    to: '/mock-tests/',
    label: level ? trf('Làm bài cấp {0}', { 0: level }) : tr('Chọn đề thi thử'),
    Icon: FileCheck2,
    kindText: tr('bài kiểm tra'),
  };
}

/**
 * Shared Comparison Analytics View used by both MockTestProgress (ExamResult ?tab=compare)
 * and SkillAssessmentChart (PlacementResult).
 */
export function MockResultComparison({
  userId,
  baseline,
  compared,
  baselineAttempt = null,
  comparedAttempt = null,
  levelCode = null,
  beforeSelector = null,
  afterSelector = null,
  isSwappedOrder = false,
}) {
  const { tr, trf } = useLocale();
  const sources = [baseline, compared];
  const results = useQueries({
    queries: sources.map((source) => {
      const isPlacement = String(source.examKind || '').toLowerCase() === 'placement';
      return {
        queryKey: ['mock-test-progress-result', userId, source.attemptId, isPlacement ? 'placement' : 'mock'],
        queryFn: ({ signal }) => (isPlacement
          ? getPlacementResult(source.attemptId)
          : getMockTestAttempt(source.attemptId, { signal })),
        enabled: source.attemptId != null,
        staleTime: Infinity,
        retry: false,
      };
    }),
  });

  const failedIndices = results
    .map((r, idx) => (r.isError ? idx : -1))
    .filter((idx) => idx >= 0);
  // 404/409/422 = the attempt has no recoverable per-skill data (business state, retry cannot fix it).
  // Anything else (network, 5xx, timeout) is a genuine transient failure that deserves a Retry.
  const isTransientFailure = failedIndices.some((idx) => {
    const status = Number(results[idx].error?.status ?? results[idx].error?.response?.status);
    return !Number.isFinite(status) || ![404, 409, 422].includes(status);
  });
  const isLoading = sources.some((source, index) => source.attemptId != null && results[index].isPending);

  const baseScores = !isLoading && !results[0].isError
    ? (baseline.scores ?? resolveScoresFromPayload(results[0].data, baseline.examKind, levelCode))
    : null;
  const compScores = !isLoading && !results[1].isError
    ? (compared.scores ?? resolveScoresFromPayload(results[1].data, compared.examKind, levelCode))
    : null;

  const deltaSummary = buildScoreDeltaSummary(baselineAttempt, comparedAttempt, tr, trf);

  const insights = baselineAttempt && comparedAttempt && baseScores && compScores
    ? buildComparisonInsights({
      baselineAttempt,
      comparedAttempt,
      baseScores,
      compScores,
      compatibleScale: Boolean(deltaSummary?.compatibleScale),
      isSwappedOrder,
      tr,
      trf,
    })
    : [];

  return (
    <div className="space-y-4">
      {/* 1. Side-by-side Comparison Cards with integrated selectors */}
      {baselineAttempt && comparedAttempt && (
        <>
          {deltaSummary && (
            <div
              data-testid="compare-delta-banner"
              className="flex flex-wrap items-center justify-between gap-2.5 rounded-rp-card border border-rp-line bg-rp-surface px-4 py-2.5 text-xs shadow-rp-card"
            >
              <span className="inline-flex items-center gap-1.5 font-medium text-rp-text-2">
                <Info aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-rp-text-muted" />
                <span>{deltaSummary.note}</span>
              </span>
              {(deltaSummary.progression || deltaSummary.deltaBadge) && (
                <div className="flex flex-wrap items-center gap-2">
                  {deltaSummary.progression && (
                    <span className="font-bold tabular-nums text-rp-text">
                      {deltaSummary.progression}
                    </span>
                  )}
                  {deltaSummary.deltaBadge && (
                    <Badge tone={deltaSummary.deltaBadge.tone} size="sm" icon={false}>
                      {deltaSummary.deltaBadge.text}
                    </Badge>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            <ComparisonAttemptCard
              roleLabel={baseline.label}
              seriesTone="before"
              attempt={baselineAttempt}
              selectorOptions={beforeSelector?.options}
              selectorLabel={beforeSelector?.label}
              onSelectAttempt={beforeSelector?.onChange}
              tr={tr}
              trf={trf}
            />
            <ComparisonAttemptCard
              roleLabel={compared.label}
              seriesTone="after"
              attempt={comparedAttempt}
              selectorOptions={afterSelector?.options}
              selectorLabel={afterSelector?.label}
              onSelectAttempt={afterSelector?.onChange}
              tr={tr}
              trf={trf}
            />
          </div>
        </>
      )}

      {/* 2. Adaptive Chart + Synced Skill Breakdown Table */}
      {failedIndices.length > 0 ? (
        isTransientFailure ? (
          <Card
            data-testid="compare-load-error"
            className="flex flex-wrap items-center justify-between gap-3 border border-rp-line bg-rp-bg-2/60 p-4 shadow-none"
          >
            <p className="text-sm font-medium text-rp-text-2">
              {tr('Chưa thể tải kết quả. Vui lòng thử lại.')}
            </p>
            <Button
              size="sm"
              variant="outline"
              onClick={() => failedIndices.forEach((idx) => results[idx].refetch())}
            >
              {tr('Thử lại')}
            </Button>
          </Card>
        ) : (
          <Card
            data-testid="compare-missing-skill-data"
            className="border border-rp-line bg-rp-bg-2/60 p-4 shadow-none"
          >
            <EmptyState
              variant="inline"
              size="sm"
              illustration="chart"
              title={tr('Chưa đủ dữ liệu theo kỹ năng')}
              description={tr('Bạn vẫn có thể xem điểm số của hai lượt làm. Hãy chọn bài khác để so sánh chi tiết hơn.')}
            />
          </Card>
        )
      ) : isLoading ? (
        <SakuraLoader variant="section" context="mocktest" delay={160} />
      ) : (
        <ExamSkillRadar
          series={[
            { label: baseline.label, scores: baseScores },
            { label: compared.label, scores: compScores },
          ]}
          compare
          hideSummary={Boolean(baselineAttempt && comparedAttempt)}
        />
      )}

      {/* 3. Concise Rule-Based Result Commentary (Zero AI Calls) */}
      {insights.length > 0 && (
        <Card
          data-testid="compare-insights-card"
          className="space-y-2 border border-rp-line bg-rp-bg-2/40 p-4 shadow-none"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-rp-text">{tr('Nhận xét kết quả')}</h3>
            <Button as={Link} to="/lessons/" variant="ghost" size="xs" iconRight={ArrowRight}>
              {tr('Ôn tập bài học')}
            </Button>
          </div>
          <ul className="space-y-1.5 text-xs leading-5 text-rp-text-2">
            {insights.map((item, idx) => {
              const Icon = item.kind === 'up' || item.kind === 'mixed'
                ? TrendingUp
                : item.kind === 'down'
                  ? TrendingDown
                  : item.kind === 'equal'
                    ? Minus
                    : item.kind === 'no-common'
                      ? AlertTriangle
                      : CheckCircle2;
              return (
                <li key={idx} className="flex items-start gap-2">
                  <Icon
                    aria-hidden="true"
                    className={cx(
                      'mt-0.5 h-3.5 w-3.5 shrink-0',
                      item.tone === 'success'
                        ? 'text-emerald-600'
                        : item.tone === 'warning'
                          ? 'text-amber-600'
                          : 'text-rp-text-muted',
                    )}
                  />
                  <span>{item.text}</span>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </div>
  );
}

function CompareAttempts({
  attempts,
  userId,
  initialAttemptId,
  levelCode,
  includeKindInOption = false,
  renderToolbarExtra,
}) {
  const { tr } = useLocale();
  const sortedChronological = useMemo(
    () =>
      [...attempts].sort(
        (a, b) => attemptTimestampMs(a) - attemptTimestampMs(b) || a.attemptId - b.attemptId,
      ),
    [attempts],
  );

  const initialMatchIdx = initialAttemptId
    ? sortedChronological.findIndex((a) => a.attemptId === Number(initialAttemptId))
    : -1;

  const lastIdx = sortedChronological.length - 1;
  const hasDetail = (a) => a.hasSkillBreakdown !== false;
  const validIdxs = sortedChronological.map((a, i) => (hasDetail(a) ? i : -1)).filter((i) => i >= 0);

  // Default pair: prefer the most recent attempts that actually have per-skill data, so the first view is a
  // meaningful comparison. A user-focused attempt (?attemptId=) is always honoured, even if it lacks detail.
  let defaultAfterIdx;
  let defaultBeforeIdx;
  if (initialMatchIdx >= 0) {
    const others = sortedChronological.map((_, i) => i).filter((i) => i !== initialMatchIdx);
    const earlierValid = others.filter((i) => i < initialMatchIdx && hasDetail(sortedChronological[i])).pop();
    const laterValid = others.find((i) => i > initialMatchIdx && hasDetail(sortedChronological[i]));
    const earlierAny = others.filter((i) => i < initialMatchIdx).pop();
    if (earlierValid != null || earlierAny != null) {
      defaultAfterIdx = initialMatchIdx;
      defaultBeforeIdx = earlierValid ?? earlierAny;
    } else {
      defaultBeforeIdx = initialMatchIdx;
      defaultAfterIdx = laterValid ?? others[0] ?? initialMatchIdx;
    }
  } else if (validIdxs.length >= 2) {
    defaultAfterIdx = validIdxs[validIdxs.length - 1];
    defaultBeforeIdx = validIdxs[validIdxs.length - 2];
  } else {
    defaultAfterIdx = lastIdx;
    defaultBeforeIdx = Math.max(0, lastIdx - 1);
  }
  const defaultAfterId = sortedChronological[defaultAfterIdx].attemptId;
  const defaultBeforeId = sortedChronological[defaultBeforeIdx].attemptId;

  const [beforeId, setBeforeId] = useState(defaultBeforeId);
  const [afterId, setAfterId] = useState(defaultAfterId);

  const before = sortedChronological.find((a) => a.attemptId === beforeId) ?? sortedChronological[0];
  const after = sortedChronological.find((a) => a.attemptId === afterId && a.attemptId !== before.attemptId)
    ?? sortedChronological.find((a) => a.attemptId !== before.attemptId)
    ?? sortedChronological[sortedChronological.length - 1];

  const isSwappedOrder = attemptTimestampMs(before) > attemptTimestampMs(after);
  const beforeRoleLabel = isSwappedOrder ? 'Mốc đối chiếu (mới hơn)' : 'Lượt làm trước';
  const afterRoleLabel = isSwappedOrder ? 'Lượt so sánh (cũ hơn)' : 'Lượt làm sau';

  const beforeOptions = useMemo(
    () =>
      sortedChronological
        .filter((a) => a.attemptId !== after.attemptId)
        .map((a) => buildAttemptSelectOption(a, { tr, includeKind: includeKindInOption })),
    [sortedChronological, after.attemptId, tr, includeKindInOption],
  );

  const afterOptions = useMemo(
    () =>
      [...sortedChronological]
        .reverse()
        .filter((a) => a.attemptId !== before.attemptId)
        .map((a) => buildAttemptSelectOption(a, { tr, includeKind: includeKindInOption })),
    [sortedChronological, before.attemptId, tr, includeKindInOption],
  );

  function handleSwap() {
    setBeforeId(after.attemptId);
    setAfterId(before.attemptId);
  }

  return (
    <div className="space-y-4">
      {renderToolbarExtra?.(
        <Button
          type="button"
          variant="outline"
          size="md"
          icon={ArrowLeftRight}
          onClick={handleSwap}
          aria-label={tr('Đổi vị trí hai lượt làm')}
          data-testid="btn-swap-attempts"
          className="shrink-0"
        >
          {tr('Đổi lượt')}
        </Button>,
      )}

      <MockResultComparison
        userId={userId}
        levelCode={levelCode}
        baselineAttempt={before}
        comparedAttempt={after}
        isSwappedOrder={isSwappedOrder}
        baseline={{ label: beforeRoleLabel, attemptId: before.attemptId, examKind: before.examKind }}
        compared={{ label: afterRoleLabel, attemptId: after.attemptId, examKind: after.examKind }}
        beforeSelector={{
          label: isSwappedOrder ? 'Chọn mốc đối chiếu' : 'Chọn lượt làm trước',
          options: beforeOptions,
          onChange: setBeforeId,
        }}
        afterSelector={{
          label: isSwappedOrder ? 'Chọn lượt so sánh' : 'Chọn lượt làm sau',
          options: afterOptions,
          onChange: setAfterId,
        }}
      />
    </div>
  );
}

/**
 * Compact Learning Analytics Dashboard ("So sánh tiến độ" tab inside ExamResult.jsx):
 * - Separates MockTest, PracticeSet, and Placement comparisons by default; supports cross-kind common-skill view.
 * - Pre-selects exact scope, JLPT level, and attempt when opened from Result Detail / History (`?tab=compare&attemptId=...`).
 * - Renders integrated side-by-side comparison cards, adaptive charts (Radar / 2-skill bars / 1-skill bar / No common skills),
 *   synced skill breakdown table, and concise rule-based insights without consuming AI quota.
 */
export default function MockTestProgress({ attempts = [], userId, initialAttemptId = null }) {
  const { tr, trf } = useLocale();
  const completedAttempts = useMemo(
    () =>
      (Array.isArray(attempts) ? attempts : []).filter(
        (a) => (a.attemptStatus === 'completed' || a.attemptStatus === 'expired' || !a.attemptStatus)
          && a.attemptId != null,
      ),
    [attempts],
  );

  const focusedAttempt = useMemo(
    () => (initialAttemptId
      ? completedAttempts.find((a) => a.attemptId === Number(initialAttemptId)) ?? null
      : null),
    [completedAttempts, initialAttemptId],
  );

  const resolveDefaultKindMode = () => {
    if (focusedAttempt) return classifyGroupKey(focusedAttempt.examKind);
    const mockCount = completedAttempts.filter((a) => classifyGroupKey(a.examKind) === 'MOCK').length;
    if (mockCount >= 2) return 'MOCK';
    const practiceCount = completedAttempts.filter((a) => classifyGroupKey(a.examKind) === 'PRACTICE').length;
    if (practiceCount >= 2) return 'PRACTICE';
    const placementCount = completedAttempts.filter((a) => classifyGroupKey(a.examKind) === 'PLACEMENT').length;
    if (placementCount >= 2) return 'PLACEMENT';
    if (mockCount > 0) return 'MOCK';
    if (practiceCount > 0) return 'PRACTICE';
    if (placementCount > 0) return 'PLACEMENT';
    return 'MOCK';
  };

  const [kindMode, setKindMode] = useState(resolveDefaultKindMode);
  const [selectedLevel, setSelectedLevel] = useState(() => focusedAttempt?.jlptLevelName || null);

  const scopedByKind = useMemo(() => {
    if (kindMode === 'ALL') return completedAttempts;
    return completedAttempts.filter((a) => classifyGroupKey(a.examKind) === kindMode);
  }, [completedAttempts, kindMode]);

  const availableLevels = useMemo(
    () => jlptLevels.filter((level) => scopedByKind.some((a) => a.jlptLevelName === level)),
    [scopedByKind],
  );

  const levelsWithPairs = useMemo(
    () => availableLevels.filter((level) => scopedByKind.filter((a) => a.jlptLevelName === level).length >= 2),
    [availableLevels, scopedByKind],
  );

  const effectiveLevel = availableLevels.includes(selectedLevel)
    ? selectedLevel
    : levelsWithPairs[0] ?? availableLevels[0] ?? null;

  const comparable = useMemo(
    () => (effectiveLevel ? scopedByKind.filter((a) => a.jlptLevelName === effectiveLevel) : scopedByKind),
    [scopedByKind, effectiveLevel],
  );

  const kindOptions = useMemo(() => [
    { value: 'MOCK', label: tr('Thi thử JLPT (thang 180)') },
    { value: 'PRACTICE', label: tr('Bộ đề luyện tập (thang 10)') },
    { value: 'PLACEMENT', label: tr('Đánh giá năng lực') },
    { value: 'ALL', label: tr('Đối chiếu kỹ năng khác loại đề') },
  ], [tr]);

  const emptyCta = resolveEmptyStateAction(kindMode, effectiveLevel, tr, trf);

  const renderScopeHeader = (swapAction = null) => (
    <div className="flex flex-col gap-3 rounded-rp-card border border-rp-line bg-rp-surface p-4 shadow-rp-card sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
      <div className="min-w-0">
        <h2 id="mock-test-progress-title" className="text-base font-bold text-rp-text sm:text-[17px]">
          {tr('So sánh tiến độ')}
        </h2>
        <p className="mt-0.5 text-xs text-rp-text-muted">
          {tr('Đối chiếu kết quả và từng kỹ năng giữa hai lượt làm cùng cấp JLPT.')}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <div className="min-w-[225px] flex-1 sm:flex-none">
          <CustomSelect
            size="md"
            label={tr('Phạm vi so sánh')}
            value={kindMode}
            onChange={(val) => {
              setKindMode(val);
              setSelectedLevel(null);
            }}
            options={kindOptions}
          />
        </div>
        {availableLevels.length > 0 && (
          <ExamLevelSelect
            levels={availableLevels}
            value={effectiveLevel}
            onChange={setSelectedLevel}
          />
        )}
        {swapAction}
      </div>
    </div>
  );

  if (comparable.length >= 2) {
    return (
      <section aria-labelledby="mock-test-progress-title" data-testid="progress-comparison-workspace">
        <CompareAttempts
          key={`${kindMode}-${effectiveLevel || 'none'}-${focusedAttempt?.attemptId || ''}`}
          attempts={comparable}
          userId={userId}
          levelCode={effectiveLevel}
          initialAttemptId={focusedAttempt?.attemptId ?? null}
          includeKindInOption={kindMode === 'ALL'}
          renderToolbarExtra={renderScopeHeader}
        />
      </section>
    );
  }

  return (
    <section
      aria-labelledby="mock-test-progress-title"
      data-testid="progress-comparison-workspace"
      className="space-y-4"
    >
      {renderScopeHeader(null)}

      {comparable.length === 1 ? (
        <div className="grid gap-4 md:grid-cols-2">
          <ComparisonAttemptCard
            roleLabel="Lượt làm hiện có"
            seriesTone="after"
            attempt={comparable[0]}
            tr={tr}
            trf={trf}
          />
          <Card className="flex items-center justify-center p-4 shadow-rp-card">
            <EmptyState
              variant="inline"
              size="sm"
              illustration="chart"
              title={tr('Chưa đủ lượt để so sánh')}
              description={tr('Hoàn thành thêm một bài để so sánh kết quả của bạn.')}
              action={
                <Button as={Link} to={emptyCta.to} variant="primary" size="sm" icon={emptyCta.Icon}>
                  {emptyCta.label}
                </Button>
              }
            />
          </Card>
        </div>
      ) : (
        <Card className="p-4 shadow-rp-card">
          <EmptyState
            variant="inline"
            size="sm"
            illustration="chart"
            title={tr('Chưa có kết quả')}
            description={tr('Hãy hoàn thành bài làm đầu tiên để bắt đầu theo dõi kết quả học tập.')}
            action={
              <Button as={Link} to={emptyCta.to} variant="primary" size="sm" icon={emptyCta.Icon}>
                {emptyCta.label}
              </Button>
            }
          />
        </Card>
      )}
    </section>
  );
}
