const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Splits a single-{0} localized template into prefix/suffix parts so dates can be rendered bold in JSX.
 */
export function splitSingleDateTemplate(template) {
  const raw = String(template || '');
  const idx = raw.indexOf('{0}');
  if (idx === -1) return { prefix: raw, hasPlaceholder: false, suffix: '' };
  return {
    prefix: raw.slice(0, idx),
    hasPlaceholder: true,
    suffix: raw.slice(idx + 3),
  };
}

/**
 * Computes the sanitized schedule-adjustment warning state from live Backend preview data.
 * Ensures no stale warnings show while loading/invalid, and hides the apply CTA whenever
 * the suggested deadline is missing, invalid, below minimum policy days, or already selected.
 */
export function resolveEnrollmentScheduleWarningState({
  preview,
  deadlineDate = '',
  minDeadlineDate = '',
  loadingPreview = false,
  previewError = '',
} = {}) {
  const visible = Boolean(
    !loadingPreview
    && !previewError
    && preview?.canApprove
    && preview?.wasShiftedDueToConflict,
  );

  if (!visible) {
    return {
      visible: false,
      newStartDateIso: '',
      suggestedDeadlineIso: '',
      canApplySuggestedDeadline: false,
      conflictDetails: [],
    };
  }

  const rawStartDate = String(preview?.startDate || '').trim();
  const newStartDateIso = ISO_DATE_RE.test(rawStartDate) ? rawStartDate : '';

  const rawSuggested = String(preview?.suggestedEnrollmentDeadlineDate || '').trim();
  const suggestedValidFormat = ISO_DATE_RE.test(rawSuggested);
  const meetsMinDays = !minDeadlineDate || rawSuggested >= minDeadlineDate;
  const differsFromCurrent = rawSuggested !== String(deadlineDate || '').trim();
  const canApplySuggestedDeadline = Boolean(
    suggestedValidFormat && meetsMinDays && differsFromCurrent,
  );

  const conflictMessages = Array.isArray(preview?.conflicts)
    ? preview.conflicts.map((c) => String(c?.message || '').trim()).filter(Boolean)
    : [];
  const fallbackReason = String(preview?.conflictShiftReason || '').trim();
  const conflictDetails = conflictMessages.length > 0
    ? [...new Set(conflictMessages)]
    : (fallbackReason ? [fallbackReason] : []);

  return {
    visible: true,
    newStartDateIso,
    suggestedDeadlineIso: canApplySuggestedDeadline ? rawSuggested : '',
    canApplySuggestedDeadline,
    conflictDetails,
  };
}
