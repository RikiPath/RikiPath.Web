/**
 * Shared Adaptive Column Distribution for RikiPath DataTables and semantic native tables.
 * Enforces the `First Column | Flexible Middle Columns | Last Action Column` rule:
 * - Anchors the first identifying column and trailing action column with content-appropriate bounds.
 * - Distributes remaining table space proportionally across middle columns via `<colgroup>` weights
 *   (no `table-layout: fixed` truncation, no `width: 100% / N`, no `w-[1%]` crushing on middle columns).
 */

const ACTION_COLUMN_KEYS = new Set(['__actions', 'actions', 'action']);
const LEADING_UTILITY_KEYS = new Set(['__select', 'select', 'selection', 'checkbox', 'expand', '__expand']);

const NARROW_BADGE_KEYS = new Set([
  'level', 'jlpt', 'capdo', 'tier', 'type', 'kind', 'role', 'order', 'sortorder',
  'number', 'sessionnumber', 'totalsessions', 'sessions', 'count', 'samplecount',
  'percent', 'score', 'isactive', 'active', 'isverified', 'isemailverified', 'ispublished',
  'published', 'verified', 'attempt',
  'strokecount', 'questioncount', 'jlptlevelname', 'certificatelevelcode', 'cardtype', 'entitytype',
]);

const MEDIUM_STATUS_KEYS = new Set([
  'status', 'state', 'reviewstatus', 'lifecycle', 'progress', 'capacity', 'attendance',
  'homework', 'paymentstatus', 'paymentstate', 'publishstatus',
]);

const NUMERIC_AMOUNT_KEYS = new Set([
  'price', 'amount', 'tuition', 'tuitionperlearner', 'totalamount', 'netamount',
  'revenue', 'fee', 'refunded', 'refundedamount',
]);

const DATE_SCHEDULE_KEYS = new Set([
  'duration', 'date', 'dates', 'time', 'timerange', 'schedule', 'weeklyschedule',
  'createdat', 'createdatutc', 'updatedat', 'lastactivityat', 'startsat', 'endsat',
  'submittedat', 'submittedatutc', 'reviewedat', 'expiresat', 'enrollmentclosesatutc',
  'frequency', 'startdate',
]);

const PERSON_ENTITY_KEYS = new Set([
  'mentor', 'mentorname', 'learner', 'learnername', 'author', 'authorname',
  'user', 'username', 'email', 'certificate', 'plan', 'planname', 'cohort', 'cohortname',
  'skillname', 'templatekind', 'components',
]);

const WIDE_TEXT_KEYS = new Set([
  'name', 'title', 'coursetitle', 'description', 'reason', 'note', 'summary',
  'content', 'feedback', 'comment', 'question', 'stem', 'topic', 'message',
  'word', 'reading', 'meaning', 'structure', 'explanation', 'fronttext', 'questiontext',
  'rowkey', 'mocktesttitle', 'sourcefilename',
]);

export function isActionColumnKey(key) {
  return ACTION_COLUMN_KEYS.has(String(key || '').toLowerCase());
}

export function isLeadingUtilityColumnKey(key) {
  return LEADING_UTILITY_KEYS.has(String(key || '').toLowerCase());
}

function normalizeKey(key) {
  return String(key || '').replace(/[^a-z0-9_]/gi, '').toLowerCase();
}

function defaultSemanticProfile(col, { isAction, isLeadingUtility, isPrimaryAnchor, isTrailingContent }) {
  if (isAction) {
    return {
      minWidth: '112px',
      maxWidth: undefined,
      preferredWidth: '1%',
      flexWeight: 0,
      nowrap: true,
    };
  }
  if (isLeadingUtility) {
    return {
      minWidth: '44px',
      maxWidth: '56px',
      preferredWidth: '48px',
      flexWeight: 0,
      nowrap: true,
    };
  }

  const normKey = normalizeKey(col?.key);
  if (isPrimaryAnchor) {
    return {
      minWidth: '180px',
      maxWidth: undefined,
      preferredWidth: null,
      flexWeight: 0,
      nowrap: false,
    };
  }

  if (NARROW_BADGE_KEYS.has(normKey)) {
    return {
      minWidth: '76px',
      maxWidth: '128px',
      preferredWidth: null,
      flexWeight: 0.65,
      nowrap: true,
    };
  }

  if (NUMERIC_AMOUNT_KEYS.has(normKey)) {
    return {
      minWidth: '108px',
      maxWidth: '165px',
      preferredWidth: null,
      flexWeight: 1.05,
      nowrap: true,
    };
  }

  if (DATE_SCHEDULE_KEYS.has(normKey)) {
    return {
      minWidth: '145px',
      maxWidth: '240px',
      preferredWidth: null,
      flexWeight: 1.25,
      nowrap: true,
    };
  }

  if (MEDIUM_STATUS_KEYS.has(normKey)) {
    return {
      minWidth: '112px',
      maxWidth: '190px',
      preferredWidth: null,
      flexWeight: 1.05,
      nowrap: true,
    };
  }

  if (PERSON_ENTITY_KEYS.has(normKey)) {
    return {
      minWidth: '136px',
      maxWidth: '240px',
      preferredWidth: null,
      flexWeight: 1.35,
      nowrap: false,
    };
  }

  if (WIDE_TEXT_KEYS.has(normKey)) {
    return {
      minWidth: '170px',
      maxWidth: undefined,
      preferredWidth: null,
      flexWeight: 1.75,
      nowrap: false,
    };
  }

  if (col?.compact) {
    return {
      minWidth: isTrailingContent ? '92px' : '96px',
      maxWidth: '180px',
      preferredWidth: null,
      flexWeight: 0.9,
      nowrap: true,
    };
  }

  return {
    minWidth: '120px',
    maxWidth: '260px',
    preferredWidth: null,
    flexWeight: 1.25,
    nowrap: false,
  };
}

export function resolveAlignTextClass(dir) {
  if (dir === 'right') return 'text-right';
  if (dir === 'left') return 'text-left';
  return 'text-center';
}

export function resolveTruncateClass(truncate) {
  if (truncate === 2 || truncate === '2') return 'line-clamp-2 break-words';
  if (truncate === true || truncate === 1 || truncate === '1') return 'truncate';
  return '';
}

export function resolveStickyCellClasses(sticky) {
  if (sticky === 'right') {
    return {
      th: 'sticky right-0 z-20 bg-rp-table-head shadow-[-1px_0_0_var(--color-rp-line)]',
      td: 'sticky right-0 z-[1] bg-rp-surface shadow-[-1px_0_0_var(--color-rp-line)]',
    };
  }
  if (sticky === 'left' || sticky === true) {
    return {
      th: 'sticky left-0 z-20 bg-rp-table-head shadow-[1px_0_0_var(--color-rp-line)]',
      td: 'sticky left-0 z-[1] bg-rp-surface shadow-[1px_0_0_var(--color-rp-line)]',
    };
  }
  return { th: '', td: '' };
}

function getDefaultPrimaryShare(contentColumnCount) {
  if (contentColumnCount <= 2) return 56;
  if (contentColumnCount === 3) return 38;
  if (contentColumnCount === 4) return 30;
  if (contentColumnCount <= 6) return 25;
  return 22;
}

function isCssLengthValue(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || /\bw-\[|\bmin-w-|\bmax-w-/.test(trimmed)) return false;
  return /^(auto|fit-content|min-content|max-content|clamp\(|min\(|max\(|calc\(|\d+(\.\d+)?(%|px|rem|em|ch|vw))/.test(trimmed);
}

/**
 * Computes balanced adaptive `<colgroup>` widths & alignment metadata for a column list.
 * - First primary content column is anchored cleanly at its natural start position.
 * - Trailing action column stays fit-content (`1%`) cleanly at the end.
 * - Middle columns divide residual width proportionally by `flexWeight`.
 */
export function computeAdaptiveColumnPlan(columns = [], { align = 'center' } = {}) {
  const list = Array.isArray(columns) ? columns : [];
  if (list.length === 0) return [];

  const hasTrailingAction = list.length > 1 && isActionColumnKey(list[list.length - 1]?.key);
  const hasLeadingUtility = list.length > 1 && isLeadingUtilityColumnKey(list[0]?.key);
  const primaryAnchorIndex = hasLeadingUtility ? 1 : 0;
  const contentColumnCount = list.filter((c, i) => {
    if (isActionColumnKey(c?.key) && i === list.length - 1) return false;
    if (hasLeadingUtility && i === 0) return false;
    return true;
  }).length;

  const baseSpecs = list.map((col, idx) => {
    const isAction = isActionColumnKey(col?.key);
    const isLeadingUtility = hasLeadingUtility && idx === 0;
    const isPrimaryAnchor = idx === primaryAnchorIndex && !isAction;
    const isTrailingContent = !isAction && idx === (hasTrailingAction ? list.length - 2 : list.length - 1);
    const inferred = defaultSemanticProfile(col, {
      isAction,
      isLeadingUtility,
      isPrimaryAnchor,
      isTrailingContent,
    });

    const alignment = col?.alignment || col?.align || (isAction ? 'center' : isPrimaryAnchor ? 'left' : align);
    const headerAlignment = col?.headerAlignment || col?.headerAlign || alignment;
    const sticky = col?.sticky === true
      ? (isAction || idx === list.length - 1 ? 'right' : 'left')
      : (col?.sticky || false);

    const rawPreferred = col?.preferredWidth ?? (isCssLengthValue(col?.width) ? col.width : null) ?? inferred.preferredWidth;
    const legacyWidthClass = typeof col?.width === 'string' && !isCssLengthValue(col.width) ? col.width : '';

    return {
      col,
      index: idx,
      key: col?.key ?? `col-${idx}`,
      isAction,
      isLeadingUtility,
      isPrimaryAnchor,
      alignment,
      headerAlignment,
      alignmentClass: resolveAlignTextClass(alignment),
      headerAlignmentClass: resolveAlignTextClass(headerAlignment),
      minWidth: col?.minWidth ?? inferred.minWidth,
      maxWidth: col?.maxWidth ?? inferred.maxWidth,
      preferredWidth: rawPreferred,
      legacyWidthClass,
      flexWeight: col?.flexWeight != null ? Number(col.flexWeight) : inferred.flexWeight,
      nowrap: Boolean(col?.compact || inferred.nowrap),
      truncate: col?.truncate ?? false,
      truncateClass: resolveTruncateClass(col?.truncate),
      sticky,
      stickyClasses: resolveStickyCellClasses(sticky),
    };
  });

  // Allocate exact percentage widths to flexible middle columns while preserving first & action anchors.
  const actionCount = baseSpecs.filter((s) => s.isAction).length;
  const utilityCount = baseSpecs.filter((s) => s.isLeadingUtility).length;
  const fixedEdgeReservePct = actionCount * 8 + utilityCount * 4;
  const primarySpec = baseSpecs[primaryAnchorIndex];
  const hasExplicitPrimaryWidth = Boolean(primarySpec?.preferredWidth || primarySpec?.legacyWidthClass);
  const primarySharePct = hasExplicitPrimaryWidth ? 0 : getDefaultPrimaryShare(contentColumnCount);

  const flexibleSpecs = baseSpecs.filter(
    (s) => !s.isAction
      && !s.isLeadingUtility
      && (!s.isPrimaryAnchor || Number(s.flexWeight) > 0)
      && !s.preferredWidth
      && !s.legacyWidthClass,
  );
  const totalFlexWeight = flexibleSpecs.reduce((sum, s) => sum + Math.max(0.25, Number(s.flexWeight) || 1), 0);
  const availableMiddlePct = Math.max(24, 100 - fixedEdgeReservePct - primarySharePct);

  return baseSpecs.map((spec) => {
    let resolvedColWidth = spec.preferredWidth || undefined;

    if (spec.isAction) {
      resolvedColWidth = spec.preferredWidth || '1%';
    } else if (spec.isLeadingUtility) {
      resolvedColWidth = spec.preferredWidth || '48px';
    } else if (!resolvedColWidth && !spec.legacyWidthClass) {
      if (spec.isPrimaryAnchor && !(Number(spec.flexWeight) > 0)) {
        resolvedColWidth = `${primarySharePct}%`;
      } else if (totalFlexWeight > 0) {
        const weight = Math.max(0.25, Number(spec.flexWeight) || 1);
        const share = Math.round((weight / totalFlexWeight) * availableMiddlePct * 10) / 10;
        resolvedColWidth = `${share}%`;
      }
    }

    const colStyle = {};
    if (resolvedColWidth && isCssLengthValue(resolvedColWidth)) {
      colStyle.width = resolvedColWidth;
    }
    if (spec.minWidth) colStyle.minWidth = spec.minWidth;
    if (spec.maxWidth) colStyle.maxWidth = spec.maxWidth;

    const cellStyle = {};
    if (spec.minWidth) cellStyle.minWidth = spec.minWidth;
    if (spec.maxWidth) cellStyle.maxWidth = spec.maxWidth;

    return {
      ...spec,
      widthClass: spec.legacyWidthClass,
      colStyle,
      cellStyle,
    };
  });
}
