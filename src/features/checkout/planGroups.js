/**
 * Study plan catalog → dynamic product groups, categories, wallet items, and subscription lifecycle helpers.
 *
 * Grouping logic:
 * - Backend `kind` (`PlanCategory`) defines functional capability: `self_study`, `speaking`, `writing`,
 *   `ai_grading`, `learning_path`, `combo` (or any future category added via Admin).
 * - Within a category, plans that share the same base product family name (e.g. "Tự học tiếng Nhật - 1 tuần / 1 tháng")
 *   collapse cleanly into one multi-variant Product Card with duration/tier chips, while distinct product lines
 *   in the same category render as independent cards in the Dynamic Product Grid.
 * - Names are never parsed to override Backend prices/categories; every number comes straight from the DTO.
 */

import { currentIntlTag } from '@/locales/locale.js';
import { formatDate, formatDateTime, formatTime } from '@/utils/dateTimeFormat.js';
import { parseUtcDate } from '@/utils/vnDateTime.js';

export function formatVnd(value) {
  return new Intl.NumberFormat(currentIntlTag(), { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(Number(value) || 0);
}

const FEATURE_DISPLAY_NAMES = {
  PERSONAL_NOTEBOOK: 'Sổ tay cá nhân',
};

export function featureDisplayName(feature) {
  if (!feature) return '';
  if (typeof feature !== 'object') return String(feature);
  const code = String(feature.code || '').toUpperCase();
  return FEATURE_DISPLAY_NAMES[code] || feature.name || '';
}

/** Features every account already gets for free (Kana/Kanji/Grammar library, practice sets, mock tests, …). */
export function isFreeForAllFeature(feature) {
  return typeof feature === 'object' && String(feature?.accessMode || '').toUpperCase() === 'FREE';
}

/** Features never listed as plan benefits (AI question explanations are a mock-test add-on, not a plan perk). */
const HIDDEN_BENEFIT_CODES = new Set(['AI_MOCK_EXPLANATION']);

/** Topic learning (`/learning-topics`) is unlocked together with the JLPT lesson library; it has no feature row of its own. */
const TOPIC_LEARNING_BENEFIT = {
  id: 'topic-learning',
  code: 'TOPIC_LEARNING',
  name: 'Học theo chủ đề',
  description: 'Tìm chủ đề như du lịch, công việc hoặc đời sống để học bài liên quan cùng từ vựng, ngữ pháp và Kanji.',
  category: 'self_study',
  accessMode: 'PLAN_REQUIRED',
};

/** What a plan actually unlocks: named features that are not already free for everyone. */
export function planBenefitFeatures(features) {
  const benefits = (Array.isArray(features) ? features : []).filter(
    (f) =>
      featureDisplayName(f) &&
      !isFreeForAllFeature(f) &&
      !HIDDEN_BENEFIT_CODES.has(String(f?.code || '').toUpperCase()),
  );
  const lessonsIndex = benefits.findIndex((f) => String(f?.code || '').toUpperCase() === 'LESSONS_CONTENT');
  if (lessonsIndex >= 0 && !benefits.some((f) => String(f?.code || '').toUpperCase() === 'TOPIC_LEARNING')) {
    benefits.splice(lessonsIndex + 1, 0, TOPIC_LEARNING_BENEFIT);
  }
  return benefits;
}

export const CANONICAL_PLAN_KINDS = ['self_study', 'ai_pack', 'combo'];
export const LEGACY_AI_KINDS = new Set(['speaking', 'writing', 'ai_grading', 'learning_path']);
export const PLAN_GROUP_ORDER = CANONICAL_PLAN_KINDS;

export const SECTION_ORDER = CANONICAL_PLAN_KINDS;

export const SECTION_META = {
  self_study: {
    key: 'self_study',
    tabLabel: 'Gói tự học JLPT',
    title: 'Gói tự học JLPT',
    description: 'Mở khóa thư viện bài học JLPT và lộ trình tự học tiêu chuẩn theo thời hạn.',
  },
  ai_pack: {
    key: 'ai_pack',
    tabLabel: 'Gói AI',
    title: 'Gói AI',
    description: 'Một ví lượt AI dùng chung cho luyện nói, luyện viết, chấm bài và tạo lộ trình cá nhân hóa.',
  },
  combo: {
    key: 'combo',
    tabLabel: 'Gói kết hợp toàn diện',
    title: 'Gói kết hợp toàn diện',
    description: 'Kết hợp toàn bộ quyền lợi tự học JLPT cùng số lượt AI dùng chung.',
  },
};

export const CANONICAL_GROUP_META = {
  self_study: {
    title: 'Gói tự học JLPT',
    eyebrow: 'Tự học JLPT',
    description: 'Mở khóa thư viện bài học JLPT và nội dung tự học theo thời hạn gói.',
    icon: 'study',
    section: 'self_study',
  },
  ai_pack: {
    title: 'Gói AI',
    eyebrow: 'Trợ lý AI',
    description: 'Dùng chung lượt AI cho luyện nói, luyện viết, chấm điểm và tạo lộ trình cá nhân hóa.',
    icon: 'ai',
    section: 'ai_pack',
  },
  combo: {
    title: 'Gói kết hợp toàn diện',
    eyebrow: 'Toàn diện',
    description: 'Kết hợp đầy đủ quyền lợi tự học JLPT và lượt sử dụng công cụ AI đi kèm.',
    icon: 'combo',
    section: 'combo',
  },
};

export const LEGACY_PLAN_GROUP_META = {
  speaking: {
    title: 'Luyện nói với AI',
    eyebrow: 'Gói AI cũ',
    description: 'Gói luyện nói AI trước đây (vẫn bảo toàn quyền lợi cho đơn đã mua).',
    icon: 'speaking',
    section: 'legacy',
  },
  writing: {
    title: 'Luyện viết với AI',
    eyebrow: 'Gói AI cũ',
    description: 'Gói luyện viết AI trước đây (vẫn bảo toàn quyền lợi cho đơn đã mua).',
    icon: 'writing',
    section: 'legacy',
  },
  ai_grading: {
    title: 'Lượt chấm AI nói/viết',
    eyebrow: 'Gói AI cũ',
    description: 'Gói lượt chấm AI trước đây (vẫn bảo toàn quyền lợi cho đơn đã mua).',
    icon: 'credit',
    section: 'legacy',
  },
  learning_path: {
    title: 'Lượt tạo lộ trình AI',
    eyebrow: 'Gói AI cũ',
    description: 'Gói tạo lộ trình AI trước đây (vẫn bảo toàn quyền lợi cho đơn đã mua).',
    icon: 'path',
    section: 'legacy',
  },
};

export const PLAN_GROUP_META = {
  ...CANONICAL_GROUP_META,
  ...LEGACY_PLAN_GROUP_META,
};

export function resolvePlanGroupMeta(kind) {
  const normalized = String(kind || '').trim().toLowerCase();
  return PLAN_GROUP_META[normalized] ?? null;
}

export function isAiPackKind(kind) {
  return String(kind || '').trim().toLowerCase() === 'ai_pack';
}

export function isLegacyAiKind(kind) {
  return LEGACY_AI_KINDS.has(String(kind || '').trim().toLowerCase());
}

/** Unified Soft Sakura accents across all product kinds (clean white card canvas, brand-consistent tokens). */
export const SAKURA_PRODUCT_ACCENT = {
  iconTile: 'bg-rp-brand-tint text-rp-brand-strong border-rp-brand-border/80',
  eyebrow: 'text-rp-brand-strong',
  hoverBorder: 'hover:border-rp-brand-border',
  chipSelected: 'border-rp-brand-strong bg-rp-brand-tint text-rp-brand-strong',
  walletCard: 'border-rp-brand-border/75 bg-rp-brand-tint/35',
  walletValue: 'text-rp-brand-strong',
};

export const PRODUCT_ACCENTS = {
  self_study: SAKURA_PRODUCT_ACCENT,
  ai_pack: SAKURA_PRODUCT_ACCENT,
  combo: SAKURA_PRODUCT_ACCENT,
  speaking: SAKURA_PRODUCT_ACCENT,
  writing: SAKURA_PRODUCT_ACCENT,
  ai_grading: SAKURA_PRODUCT_ACCENT,
  learning_path: SAKURA_PRODUCT_ACCENT,
};

export function productAccentOf(kind) {
  return PRODUCT_ACCENTS[planKind({ kind })] ?? SAKURA_PRODUCT_ACCENT;
}

const EXCLUDED_KINDS = new Set(['mentor', 'mentor_legacy', ...LEGACY_AI_KINDS]);

export function planKind(plan) {
  return String(plan?.kind ?? plan?.planCategory ?? '').trim().toLowerCase() || 'other';
}

export function sectionOfKind(kind) {
  const normalized = String(kind || '').trim().toLowerCase();
  return PLAN_GROUP_META[normalized]?.section || normalized || 'other';
}

/** Plans whose access is counted in uses rather than days, or AI packs configured by credit count. */
export function isUsageBased(plan) {
  return isAiPackKind(planKind(plan)) || Number(plan?.durationDays || 0) <= 0;
}

function compareVariants(a, b) {
  if (isAiPackKind(planKind(a)) && isAiPackKind(planKind(b))) {
    return (Number(a.aiUses) || 0) - (Number(b.aiUses) || 0)
      || (Number(a.durationDays) || 0) - (Number(b.durationDays) || 0)
      || (Number(a.price) || 0) - (Number(b.price) || 0)
      || a.id - b.id;
  }
  return (Number(a.durationDays) || 0) - (Number(b.durationDays) || 0)
    || (Number(a.aiUses) || 0) - (Number(b.aiUses) || 0)
    || (Number(a.price) || 0) - (Number(b.price) || 0)
    || a.id - b.id;
}

/**
 * Group live sellable plans strictly into the 3 canonical product groups (`self_study`, `ai_pack`, `combo`),
 * filtering out legacy AI/mentor categories so Learner sees at most 3 cards regardless of option naming.
 */
export function groupStudyPlans(plans) {
  const byKind = new Map();
  const seenIds = new Set();

  for (const plan of Array.isArray(plans) ? plans : []) {
    if (!plan || !Number.isInteger(plan.id) || seenIds.has(plan.id)) continue;
    const kind = planKind(plan);
    if (EXCLUDED_KINDS.has(kind)) continue;
    seenIds.add(plan.id);
    if (!byKind.has(kind)) byKind.set(kind, []);
    byKind.get(kind).push(plan);
  }

  const rankKind = (kind) => {
    const index = PLAN_GROUP_ORDER.indexOf(kind);
    return index < 0 ? PLAN_GROUP_ORDER.length : index;
  };

  const groups = [];
  for (const [kind, kindPlans] of [...byKind.entries()].sort(([a], [b]) => rankKind(a) - rankKind(b) || a.localeCompare(b))) {
    const variants = [...kindPlans].sort(compareVariants);
    const meta = CANONICAL_GROUP_META[kind] ?? PLAN_GROUP_META[kind] ?? null;
    const defaultPlanId = (variants.find((v) => v.isPopular) ?? variants[0]).id;
    const prices = variants.map((v) => Number(v.price) || 0);
    const durations = variants.map((v) => Number(v.durationDays) || 0);
    const sortValues = variants.map((v) => Number(v.sortOrder) || 999);

    groups.push({
      key: kind,
      kind,
      sectionKey: sectionOfKind(kind),
      meta,
      title: meta ? meta.title : (variants[0]?.name || kind),
      customTitle: !meta,
      variants,
      defaultPlanId,
      sortOrder: Math.min(...sortValues, (rankKind(kind) + 1) * 100),
      minPrice: Math.min(...prices),
      maxPrice: Math.max(...prices),
      maxDurationDays: Math.max(...durations),
      isPopular: variants.some((v) => v.isPopular),
    });
  }

  return groups;
}

/**
 * Organizes groups into dynamic ordered product sections (never creating empty sections).
 */
export function buildProductCatalogSections(groups, { search = '', sortBy = 'default', selectedSection = 'all' } = {}) {
  const q = String(search || '').trim().toLowerCase();

  const matchesSearch = (group) => {
    if (!q) return true;
    const hay = [
      group.title,
      group.meta?.title,
      group.meta?.description,
      ...group.variants.map((v) => `${v.name || ''} ${v.description || ''}`),
      ...group.variants.flatMap((v) => (v.features || []).map((f) => featureDisplayName(f))),
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  };

  // Discover all live sections from unfiltered groups first so filter tabs only contain non-empty real categories
  const liveSectionKeys = [];
  const countBySection = new Map();
  for (const g of groups) {
    if (!countBySection.has(g.sectionKey)) {
      countBySection.set(g.sectionKey, 0);
      liveSectionKeys.push(g.sectionKey);
    }
    countBySection.set(g.sectionKey, countBySection.get(g.sectionKey) + 1);
  }

  liveSectionKeys.sort((a, b) => {
    const ia = SECTION_ORDER.indexOf(a);
    const ib = SECTION_ORDER.indexOf(b);
    return (ia < 0 ? SECTION_ORDER.length : ia) - (ib < 0 ? SECTION_ORDER.length : ib) || a.localeCompare(b);
  });

  const tabs = [
    { value: 'all', label: 'Tất cả', count: groups.length },
    ...liveSectionKeys.map((key) => ({
      value: key,
      label: SECTION_META[key]?.tabLabel || groups.find((g) => g.sectionKey === key)?.title || key,
      count: countBySection.get(key) || 0,
    })),
  ];

  const sortGroups = (list) => {
    const copy = [...list];
    if (sortBy === 'price_asc') return copy.sort((a, b) => a.minPrice - b.minPrice || a.key.localeCompare(b.key));
    if (sortBy === 'price_desc') return copy.sort((a, b) => b.maxPrice - a.maxPrice || a.key.localeCompare(b.key));
    if (sortBy === 'duration_desc') return copy.sort((a, b) => b.maxDurationDays - a.maxDurationDays || a.minPrice - b.minPrice);
    if (sortBy === 'popular') return copy.sort((a, b) => Number(b.isPopular) - Number(a.isPopular) || a.sortOrder - b.sortOrder);
    return copy;
  };

  const filtered = groups.filter((g) => (selectedSection === 'all' || g.sectionKey === selectedSection) && matchesSearch(g));
  const sectionsMap = new Map();
  for (const g of sortGroups(filtered)) {
    if (!sectionsMap.has(g.sectionKey)) sectionsMap.set(g.sectionKey, []);
    sectionsMap.get(g.sectionKey).push(g);
  }

  const sections = [...sectionsMap.entries()]
    .sort(([a], [b]) => {
      const ia = SECTION_ORDER.indexOf(a);
      const ib = SECTION_ORDER.indexOf(b);
      return (ia < 0 ? SECTION_ORDER.length : ia) - (ib < 0 ? SECTION_ORDER.length : ib) || a.localeCompare(b);
    })
    .map(([key, items]) => ({
      key,
      meta: SECTION_META[key] ?? {
        key,
        tabLabel: items[0]?.title || key,
        title: items[0]?.title || key,
        description: '',
      },
      items,
      // Single multi-variant self_study flagship renders horizontally on desktop; multiple self_study products become a dynamic grid.
      useFeaturedLayout: key === 'self_study' && items.length === 1 && items[0].variants.length > 1,
    }));

  return { tabs, sections, totalFilteredCount: filtered.length };
}

export const DURATION_FILTER_OPTIONS = [
  { value: 'ALL', label: 'Tất cả' },
  { value: 'WEEKLY', label: 'Theo tuần (7–21 ngày)' },
  { value: 'MONTHLY', label: '1 tháng (30 ngày)' },
  { value: 'LONG', label: 'Dài hạn (Từ 3 tháng)' },
  { value: 'USAGE', label: 'Theo lượt sử dụng' },
];

export function durationBucketOfPlan(plan) {
  const days = Number(plan?.durationDays || 0);
  if (days <= 0) return 'USAGE';
  if (days < 30) return 'WEEKLY';
  if (days < 90) return 'MONTHLY';
  return 'LONG';
}

export function matchesDurationBucket(plan, bucket) {
  if (!bucket || bucket === 'ALL') return true;
  return durationBucketOfPlan(plan) === bucket;
}

/**
 * Organizes groups into one unified flat dynamic product grid + non-empty category tabs + dynamic duration options.
 */
export function buildUnifiedProductCatalog(
  groups,
  { search = '', sortBy = 'default', selectedSection = 'all', durationFilter = 'ALL' } = {},
) {
  const q = String(search || '').trim().toLowerCase();

  const matchesSearch = (group) => {
    if (!q) return true;
    const hay = [
      group.title,
      group.meta?.title,
      group.meta?.eyebrow,
      group.meta?.description,
      ...group.variants.map((v) => `${v.name || ''} ${v.description || ''}`),
      ...group.variants.flatMap((v) => (v.features || []).map((f) => featureDisplayName(f))),
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  };

  const liveSectionKeys = [];
  const countBySection = new Map();
  const liveDurationBuckets = new Set();
  for (const g of groups) {
    if (!countBySection.has(g.sectionKey)) {
      countBySection.set(g.sectionKey, 0);
      liveSectionKeys.push(g.sectionKey);
    }
    countBySection.set(g.sectionKey, countBySection.get(g.sectionKey) + 1);
    for (const v of g.variants) liveDurationBuckets.add(durationBucketOfPlan(v));
  }

  liveSectionKeys.sort((a, b) => {
    const ia = SECTION_ORDER.indexOf(a);
    const ib = SECTION_ORDER.indexOf(b);
    return (ia < 0 ? SECTION_ORDER.length : ia) - (ib < 0 ? SECTION_ORDER.length : ib) || a.localeCompare(b);
  });

  const tabs = [
    { value: 'all', label: 'Tất cả', count: groups.length },
    ...liveSectionKeys.map((key) => ({
      value: key,
      label: SECTION_META[key]?.tabLabel || groups.find((g) => g.sectionKey === key)?.title || key,
      count: countBySection.get(key) || 0,
    })),
  ];

  const durationOptions = DURATION_FILTER_OPTIONS.filter(
    (opt) => opt.value === 'ALL' || liveDurationBuckets.has(opt.value),
  );

  const rankKind = (kind) => {
    const idx = PLAN_GROUP_ORDER.indexOf(kind);
    return idx < 0 ? PLAN_GROUP_ORDER.length : idx;
  };

  const sortGroups = (list) => {
    const copy = [...list];
    if (sortBy === 'price_asc') return copy.sort((a, b) => a.minPrice - b.minPrice || a.key.localeCompare(b.key));
    if (sortBy === 'price_desc') return copy.sort((a, b) => b.maxPrice - a.maxPrice || a.key.localeCompare(b.key));
    if (sortBy === 'popular') return copy.sort((a, b) => Number(b.isPopular) - Number(a.isPopular) || rankKind(a.kind) - rankKind(b.kind) || a.sortOrder - b.sortOrder);
    return copy.sort((a, b) => rankKind(a.kind) - rankKind(b.kind) || a.sortOrder - b.sortOrder || a.key.localeCompare(b.key));
  };

  const filtered = groups.filter((g) => {
    if (selectedSection !== 'all' && g.sectionKey !== selectedSection) return false;
    if (durationFilter && durationFilter !== 'ALL' && !g.variants.some((v) => matchesDurationBucket(v, durationFilter))) return false;
    return matchesSearch(g);
  });

  return {
    tabs,
    durationOptions,
    items: sortGroups(filtered),
    totalCatalogCount: groups.length,
    totalFilteredCount: filtered.length,
  };
}

export function findGroupOfPlan(groups, planId) {
  return groups.find((group) => group.variants.some((variant) => variant.id === planId)) ?? null;
}

export function durationLabelOnly(days, { tr, trf }) {
  const num = Number(days) || 0;
  if (num <= 0) return tr('Không giới hạn ngày');
  if (num % 30 === 0) return trf('{0} tháng', { 0: num / 30 });
  if (num % 7 === 0 && num < 30) return trf('{0} tuần', { 0: num / 7 });
  return num === 1 ? tr('1 ngày') : trf('{0} ngày', { 0: num });
}

export function variantDurationLabel(plan, { tr, trf }) {
  const kind = planKind(plan);
  const days = Number(plan?.durationDays) || 0;
  const uses = Math.max(0, Number(plan?.aiUses ?? plan?.aiGradingQuota) || 0);
  if (isAiPackKind(kind) || days <= 0) {
    return trf('{0} lượt AI', { 0: Math.max(1, uses || 1) });
  }
  return durationLabelOnly(days, { tr, trf });
}

export function variantLabels(variants, i18n) {
  const base = variants.map((variant) => variantDurationLabel(variant, i18n));
  return variants.map((variant, index) => {
    const clashes = base.filter((label) => label === base[index]).length > 1;
    if (!clashes) return base[index];
    if (isAiPackKind(planKind(variant)) && Number(variant.durationDays) > 0) {
      return `${base[index]} · ${durationLabelOnly(variant.durationDays, i18n)}`;
    }
    return Number(variant.aiUses ?? variant.aiGradingQuota) > 0
      ? i18n.trf('{0} · {1} lượt AI', { 0: base[index], 1: variant.aiUses ?? variant.aiGradingQuota })
      : `${base[index]} · #${variant.id}`;
  });
}

export function planCommercialSnapshot(plan) {
  if (!plan) return null;
  return {
    id: plan.id,
    price: Number(plan.price) || 0,
    durationDays: Number(plan.durationDays) || 0,
    aiUses: Number(plan.aiUses) || 0,
    kind: planKind(plan),
  };
}

export function sameCommercialTerms(a, b) {
  return Boolean(a && b)
    && a.id === b.id && a.price === b.price && a.durationDays === b.durationDays && a.aiUses === b.aiUses && a.kind === b.kind;
}

const TRUSTED_CHECKOUT_HOSTS = new Set(['pay.payos.vn']);

export function isTrustedCheckoutUrl(value) {
  try {
    const url = new URL(String(value || ''));
    return url.protocol === 'https:' && TRUSTED_CHECKOUT_HOSTS.has(url.hostname) && !url.username && !url.password && !url.port;
  } catch {
    return false;
  }
}

export const CHECKOUT_PLAN_PARAM = 'checkoutPlan';

export function parsePlanIdParam(value) {
  const text = String(value ?? '').trim();
  if (!/^[1-9][0-9]{0,8}$/.test(text)) return null;
  return Number(text);
}

/** Detect sentinel unlimited expiry dates (year >= 2099) or null unlimited grants without altering DB data. */
export function isUnlimitedSubscription(expiresAt, daysRemaining) {
  if (daysRemaining === null) return true;
  if (!expiresAt) return false;
  const parsed = parseUtcDate(expiresAt);
  return Boolean(parsed && parsed.getUTCFullYear() >= 2099);
}

export function computeRemainingDays(expiresAt, nowMs = Date.now()) {
  if (!expiresAt) return null;
  const parsed = parseUtcDate(expiresAt);
  if (!parsed || Number.isNaN(parsed.getTime())) return null;
  if (parsed.getUTCFullYear() >= 2099) return null;
  return Math.ceil((parsed.getTime() - nowMs) / 86_400_000);
}

/** Classify learner subscriptions across all lifecycle states cleanly. */
export function summarizeSubscriptions(access, nowMs = Date.now()) {
  const purchases = Array.isArray(access?.purchases) ? access.purchases : [];
  const activeOrders = purchases.filter((p) => {
    if (!p?.active) return false;
    if (String(p.paymentStatus || '').toLowerCase() !== 'paid') return false;
    // Credit-only orders with 0 remaining credits shouldn't show as active subscription cards
    const k = String(p.kind || '').toLowerCase();
    if (!p.endDate && Number(p.aiUsesRemaining || 0) <= 0 && (k === 'ai_pack' || k === 'ai_grading' || k === 'learning_path')) {
      return false;
    }
    return true;
  });

  const upcomingOrders = purchases.filter((p) => {
    if (p?.active || String(p?.paymentStatus || '').toLowerCase() !== 'paid') return false;
    const startMs = parseUtcDate(p?.startDate)?.getTime();
    return Boolean(startMs && startMs > nowMs);
  });

  const expiredOrders = purchases.filter((p) => !p?.active && String(p?.paymentStatus || '').toLowerCase() === 'paid' && !upcomingOrders.includes(p));

  const expiringSoon = activeOrders.some((p) => {
    const rem = computeRemainingDays(p.endDate, nowMs);
    return rem !== null && rem >= 0 && rem <= 7;
  });

  let lifecycle = 'none';
  if (activeOrders.length > 0) {
    if (expiringSoon) lifecycle = 'expiring_soon';
    else if (activeOrders.every((p) => isUnlimitedSubscription(p.endDate, undefined))) lifecycle = 'unlimited';
    else lifecycle = 'active';
  } else if (upcomingOrders.length > 0) {
    lifecycle = 'upcoming';
  } else if (expiredOrders.length > 0) {
    lifecycle = 'expired';
  }

  return {
    lifecycle,
    activeOrders,
    upcomingOrders,
    expiredOrders,
    purchases,
    hasMultipleActive: activeOrders.length > 1,
    activeCategories: new Set(activeOrders.map((p) => String(p.kind || '').toLowerCase()).filter(Boolean)),
  };
}

/**
 * Unified AI Wallet resolver: exposes one unified `unifiedRemaining` balance for the 3-group model,
 * separate legacy scoped balances (never mechanically converted), and per-feature available/cost metadata.
 */
export function resolveUnifiedAiWallet(access) {
  if (!access) {
    return {
      unifiedRemaining: 0,
      legacyBalances: [],
      legacyTotal: 0,
      costs: { speaking: 1, writing: 1, learning_path: 1, mock_test_explanation: 1 },
    };
  }

  const hasUnifiedField = Number.isFinite(Number(access.unifiedAiUsesRemaining));
  const unifiedRemaining = hasUnifiedField
    ? Math.max(0, Number(access.unifiedAiUsesRemaining))
    : Math.max(0, Number(access.aiGradingUsesRemaining ?? 0));

  let legacyBalances = [];
  if (Array.isArray(access.legacyAiBalances)) {
    legacyBalances = access.legacyAiBalances
      .filter((item) => Number(item?.remaining ?? 0) > 0)
      .map((item) => ({
        category: String(item.category || '').toLowerCase(),
        label: item.label || item.category || 'Gói AI cũ',
        remaining: Math.max(0, Number(item.remaining ?? 0)),
        earliestExpiryUtc: item.earliestExpiryUtc ?? null,
      }));
  } else {
    const legacyFallbacks = [
      { key: 'speakingUsesRemaining', category: 'speaking', label: 'Luyện nói AI (gói cũ)' },
      { key: 'writingUsesRemaining', category: 'writing', label: 'Luyện viết AI (gói cũ)' },
      { key: 'learningPathUsesRemaining', category: 'learning_path', label: 'Tạo lộ trình AI (gói cũ)' },
    ];
    for (const item of legacyFallbacks) {
      const val = Math.max(0, Number(access[item.key] ?? 0));
      if (val > 0) {
        legacyBalances.push({
          category: item.category,
          label: item.label,
          remaining: val,
          earliestExpiryUtc: null,
        });
      }
    }
  }

  const legacyTotal = legacyBalances.reduce((sum, b) => sum + b.remaining, 0);
  const costs = {
    speaking: Number(access.aiFeatureCosts?.speaking ?? 1) || 1,
    writing: Number(access.aiFeatureCosts?.writing ?? 1) || 1,
    learning_path: Number(access.aiFeatureCosts?.learning_path ?? 1) || 1,
    mock_test_explanation: Number(access.aiFeatureCosts?.mock_test_explanation ?? 1) || 1,
  };

  return {
    unifiedRemaining,
    legacyBalances,
    legacyTotal,
    costs,
  };
}

export function resolveFeatureAiQuota(access, featureCode, fallbackCreditKey = null) {
  if (!access) return null;
  const feature = Array.isArray(access.features)
    ? access.features.find((f) => String(f?.code || '').toUpperCase() === featureCode)
    : null;
  const wallet = resolveUnifiedAiWallet(access);
  if (feature) {
    const remaining = Number.isFinite(Number(feature.creditsRemaining))
      ? Math.max(0, Number(feature.creditsRemaining))
      : wallet.unifiedRemaining;
    const cost = Number(feature.creditCost) > 0
      ? Number(feature.creditCost)
      : (fallbackCreditKey ? wallet.costs[fallbackCreditKey] : 1);
    return { remaining, cost, allowed: Boolean(feature.allowed) };
  }
  const cost = fallbackCreditKey ? (wallet.costs[fallbackCreditKey] ?? 1) : 1;
  return { remaining: wallet.unifiedRemaining, cost, allowed: wallet.unifiedRemaining >= cost };
}

/**
 * Legacy helper retained for backward-compatible callers; returns unified AI wallet entry plus optional legacy scoped entries.
 */
export function buildAiWalletItems(access) {
  const wallet = resolveUnifiedAiWallet(access);
  const items = [
    {
      key: 'unifiedAiUsesRemaining',
      kind: 'ai_pack',
      label: 'Lượt AI còn lại',
      unit: 'lượt AI',
      hint: 'Dùng chung cho luyện nói, luyện viết, chấm điểm và tạo lộ trình AI',
      icon: 'ai',
      remaining: wallet.unifiedRemaining,
      expiresAt: null,
      accent: productAccentOf('ai_pack'),
    },
  ];
  return items;
}

export function formatPlanDate(value) {
  return formatDate(value, '—');
}

export function formatPlanTime(value) {
  return formatTime(value, '');
}

export function formatPlanDateTime(value) {
  return formatDateTime(value, '—');
}

export function orderDurationLabel(order, { tr, trf }) {
  const days = Number(order?.durationDays) || 0;
  const uses = Number(order?.aiUsesGranted || order?.aiUsesRemaining || 0);
  if (days <= 0) {
    return uses > 0 ? trf('{0} lượt', { 0: uses }) : tr('Theo lượt');
  }
  return variantDurationLabel({ durationDays: days, aiUses: uses }, { tr, trf });
}

/** Concise purchased quantity label for Purchase History ("3 tháng" vs "5 lượt AI"). */
export function orderQuantityLabel(order, { tr, trf }) {
  const days = Number(order?.durationDays) || 0;
  const uses = Number(order?.aiUsesGranted || order?.aiUsesRemaining || 0);
  if (days <= 0) {
    return uses > 0 ? trf('{0} lượt AI', { 0: uses }) : tr('Theo lượt AI');
  }
  return variantDurationLabel({ durationDays: days, aiUses: uses }, { tr, trf });
}

/** Payment status ONLY (never mixes Payment Status with Entitlement/Validity Status). */
export function paymentStatusMeta(order, { tr }) {
  const payStatus = String(order?.paymentStatus || 'Paid').toLowerCase();
  if (payStatus === 'pending') return { label: tr('Đang xử lý'), tone: 'warning' };
  if (payStatus === 'cancelled') return { label: tr('Đã hủy'), tone: 'danger' };
  if (payStatus === 'expired') return { label: tr('Hết hạn thanh toán'), tone: 'neutral' };
  if (payStatus === 'failed') return { label: tr('Thất bại'), tone: 'danger' };
  if (payStatus === 'refunded') return { label: tr('Đã hoàn tiền'), tone: 'info' };
  return { label: tr('Thành công'), tone: 'success' };
}

/**
 * Authoritative validity presentation for Purchase History Column 3 ("Hiệu lực sử dụng").
 * - Never fabricates an expiry date from purchasedAt + durationDays.
 * - Never labels unactivated / failed / cancelled orders as unlimited.
 * - Clearly distinguishes "Không giới hạn thời gian" from unlimited AI uses.
 */
export function purchaseValidityLines(order, { tr, trf }) {
  const payStatus = String(order?.paymentStatus || 'Paid').toLowerCase();
  if (payStatus === 'pending') {
    return { primary: tr('Chưa kích hoạt'), secondary: null, muted: true };
  }
  if (payStatus !== 'paid') {
    return { primary: '—', secondary: null, muted: true };
  }

  const kind = String(order?.kind || '').toLowerCase();
  const days = Number(order?.durationDays) || 0;
  const isCreditOrder = days <= 0 || kind === 'ai_pack' || kind === 'ai_grading' || kind === 'learning_path';
  const startRaw = order?.startDate || (isCreditOrder ? order?.purchasedAt : null);
  const startText = startRaw ? formatDate(startRaw, '') : '';
  const hasEnd = Boolean(order?.endDate);
  const sentinelUnlimited = hasEnd && isUnlimitedSubscription(order.endDate, undefined);

  if (hasEnd && !sentinelUnlimited) {
    const endText = formatDate(order.endDate, '');
    if (startText && endText) {
      return { primary: startText, secondary: trf('Đến {0}', { 0: endText }), muted: false };
    }
    if (endText) {
      return { primary: trf('Đến {0}', { 0: endText }), secondary: null, muted: false };
    }
  }

  if ((!hasEnd && isCreditOrder) || sentinelUnlimited) {
    return {
      primary: startText ? trf('Từ {0}', { 0: startText }) : tr('Không giới hạn thời gian'),
      secondary: startText ? tr('Không giới hạn thời gian') : null,
      muted: false,
    };
  }

  if (startText) {
    return { primary: trf('Từ {0}', { 0: startText }), secondary: null, muted: false };
  }

  return { primary: '—', secondary: null, muted: true };
}

/** Distinguish Payment Status from Plan Validity Status cleanly so Failed/Cancelled are never mislabeled as Expired. */
export function purchaseStatusMeta(order, { tr }) {
  const payStatus = String(order?.paymentStatus || 'Paid').toLowerCase();
  if (payStatus === 'pending') {
    return { label: tr('Đang chờ thanh toán'), tone: 'warning', validityLabel: null, validityTone: null };
  }
  if (payStatus === 'cancelled') {
    return { label: tr('Đã hủy'), tone: 'neutral', validityLabel: null, validityTone: null };
  }
  if (payStatus === 'expired') {
    return { label: tr('Hết hạn thanh toán'), tone: 'neutral', validityLabel: null, validityTone: null };
  }
  if (payStatus === 'failed') {
    return { label: tr('Thanh toán thất bại'), tone: 'danger', validityLabel: null, validityTone: null };
  }
  if (payStatus === 'refunded') {
    return { label: tr('Đã hoàn tiền'), tone: 'info', validityLabel: null, validityTone: null };
  }

  // Payment succeeded ('paid')
  const nowMs = Date.now();
  const startMs = parseUtcDate(order?.startDate)?.getTime();
  if (!order?.active && startMs && startMs > nowMs) {
    return { label: tr('Thành công'), tone: 'success', validityLabel: tr('Chờ kích hoạt'), validityTone: 'info' };
  }
  if (order?.active) {
    const unlimited = isUnlimitedSubscription(order?.endDate, undefined);
    if (unlimited) {
      return { label: tr('Thành công'), tone: 'success', validityLabel: tr('Không giới hạn'), validityTone: 'brand' };
    }
    const rem = computeRemainingDays(order?.endDate, nowMs);
    if (rem !== null && rem <= 7) {
      return { label: tr('Thành công'), tone: 'success', validityLabel: tr('Sắp hết hạn'), validityTone: 'warning' };
    }
    return { label: tr('Thành công'), tone: 'success', validityLabel: tr('Đang hiệu lực'), validityTone: 'success' };
  }
  return { label: tr('Thành công'), tone: 'success', validityLabel: tr('Hết hiệu lực gói'), validityTone: 'neutral' };
}
