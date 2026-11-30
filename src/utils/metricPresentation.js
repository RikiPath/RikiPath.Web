/** Presentation only. The caller remains responsible for the authoritative score and thresholds. */
const DEFAULT_THRESHOLDS = Object.freeze([25, 50, 70, 85]);

function validThresholds(thresholds) {
  return Array.isArray(thresholds) && thresholds.length === 4
    && thresholds.every((threshold, index) =>
      typeof threshold === 'number' && Number.isFinite(threshold)
      && threshold > 0 && threshold < 100
      && (index === 0 || threshold > thresholds[index - 1]));
}

export function resolveMetricPresentation({
  type = 'neutral',
  value,
  max,
  direction = 'higher',
  state,
  thresholds = DEFAULT_THRESHOLDS,
} = {}) {
  if (state === 'loading' || state === 'error' || state === 'insufficient' || state === 'unavailable' || state === 'not-assessed') {
    return { available: false, state, tone: 'neutral', percentage: null };
  }

  const numericValue = typeof value === 'number' ? value : NaN;
  const numericMax = max == null ? 100 : max;
  if (type === 'neutral' && Number.isFinite(numericValue) && numericValue >= 0
    && (max == null || (typeof numericMax === 'number' && Number.isFinite(numericMax) && numericMax > 0 && numericValue <= numericMax))) {
    const percentage = max != null ? (numericValue / numericMax) * 100 : null;
    return { available: true, state: 'measured', tone: 'neutral', percentage, value: numericValue };
  }
  if (!Number.isFinite(numericValue) || typeof numericMax !== 'number' || !Number.isFinite(numericMax) || numericMax <= 0 || numericValue < 0 || numericValue > numericMax) {
    return { available: false, state: 'unavailable', tone: 'neutral', percentage: null };
  }

  const percentage = Math.max(0, Math.min(100, (numericValue / numericMax) * 100));
  if (type === 'performance') {
    const quality = direction === 'lower' ? 100 - percentage : percentage;
    const [low, developing, good, excellent] = validThresholds(thresholds) ? thresholds : DEFAULT_THRESHOLDS;
    const tone = quality < low ? 'danger'
      : quality < developing ? 'orange'
        : quality < good ? 'warning'
          : quality < excellent ? 'info' : 'success';
    return { available: true, state: 'assessed', tone, percentage, value: numericValue };
  }
  if (type === 'completion') {
    const completionState = state || (percentage === 0 ? 'not-started' : percentage >= 100 ? 'completed' : 'in-progress');
    const tone = completionState === 'completed' ? 'success' : completionState === 'in-progress' ? 'brand' : 'neutral';
    return { available: true, state: completionState, tone, percentage, value: numericValue };
  }
  if (type === 'capacity') {
    // Occupancy color is independent of the class badge (Full still uses warning).
    return { available: true, state: percentage === 100 ? 'full' : 'measured', tone: percentage === 100 ? 'danger' : percentage >= 85 ? 'warning' : 'neutral', percentage, value: numericValue };
  }
  if (type === 'remaining-quota') {
    return { available: true, state: 'measured', tone: percentage <= 0 ? 'danger' : percentage <= 20 ? 'warning' : 'neutral', percentage, value: numericValue };
  }
  return { available: true, state: 'measured', tone: 'neutral', percentage, value: numericValue };
}
