#!/usr/bin/env node
/**
 * RikiPath.Web UI Governance & Drift Guardrail Checker.
 *
 * Verifies:
 *   1. Presence & internal markdown link integrity of docs/standards/*.md
 *   2. CSS-scope-aware token parity between tokens.css / core.jsx and governance docs
 *   3. Static source guardrails (dark burgundy, raw <select>, accent-[#], hardcoded vi-VN calls, window.alert/confirm)
 *   4. Optical CountBadge / SidebarBadge / HeaderIconBadge centering contract
 *   5. Shared UI export surface (@/components/ui)
 *   6. Exact component/count scope for approved native tables and tracked refactor backlog telemetry
 *
 * Static boundary: this script does not compute browser cascade/styles, viewport layout,
 * contrast, keyboard/screen-reader behavior, network state, or authenticated workflows.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';
import { parse as parseJavaScript } from '@babel/parser';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STRICT = process.argv.includes('--strict');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function walkFiles(dir, extFilter) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full, extFilter));
    else if (extFilter(entry.name)) out.push(full);
  }
  return out;
}

const errors = [];
const warnings = [];

// 1. Required governance files & relative markdown links
const requiredDocs = [
  'docs/standards/README.md',
  'docs/standards/RIKIPATH_UI_GOVERNANCE.md',
  'docs/standards/COMPONENT_REGISTRY.md',
  'docs/standards/STATUS_COLOR_MATRIX.md',
  'docs/standards/UI_REVIEW_CHECKLIST.md',
  'docs/standards/UI_DESIGN_SYSTEM.md',
  'docs/standards/MANAGEMENT_UI_SYSTEM.md',
  'docs/standards/WORKSPACE_LAYOUT_AND_INTERACTION_STANDARDS.md',
  'docs/standards/WORKSPACE_ARCHITECTURE.md',
  'docs/standards/PRODUCT_TERMINOLOGY.md',
  'docs/standards/UX_WRITING_AND_I18N.md',
  'docs/standards/INTERACTION_AND_MOTION.md',
  'docs/standards/AUTHENTICATION_FLOW.md',
];

for (const rel of requiredDocs) {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) {
    errors.push(`Missing required governance document: ${rel}`);
    continue;
  }
  const md = fs.readFileSync(abs, 'utf8');
  const linkRe = /\[[^\]]+\]\((?!https?:|mailto:|#)([^)#]+)(?:#[^)]+)?\)/g;
  let match;
  while ((match = linkRe.exec(md)) !== null) {
    const targetRel = match[1].trim();
    if (!targetRel) continue;
    const resolved = path.resolve(path.dirname(abs), targetRel);
    if (!fs.existsSync(resolved)) {
      errors.push(`Broken markdown link in ${rel}: (${targetRel}) -> ${path.relative(ROOT, resolved)}`);
    }
  }
}

// 2. CSS token parity and scope audit. PostCSS parses CSS scopes; the checker does not
// compute browser cascade, Tailwind output, inherited custom properties, or computed styles.
const tokensCss = read('src/styles/tokens.css');
const tokenAst = postcss.parse(tokensCss, { from: 'src/styles/tokens.css' });
const govDoc = fs.existsSync(path.join(ROOT, 'docs/standards/RIKIPATH_UI_GOVERNANCE.md'))
  ? read('docs/standards/RIKIPATH_UI_GOVERNANCE.md')
  : '';
const dsDoc = fs.existsSync(path.join(ROOT, 'docs/standards/UI_DESIGN_SYSTEM.md'))
  ? read('docs/standards/UI_DESIGN_SYSTEM.md')
  : '';

const syncedTokenNames = [
  '--color-rp-brand',
  '--color-rp-brand-pressed',
  '--color-rp-brand-strong',
  '--color-rp-admin-bg',
  '--color-rp-table-head',
  '--color-rp-row-hover',
  '--color-rp-line',
  '--color-rp-line-strong',
  '--color-rp-info',
  '--color-rp-sky',
  '--color-rp-success',
  '--color-rp-warning',
  '--color-rp-danger',
];

function declarationsIn(node, token) {
  const out = [];
  node.walkDecls(token, (decl) => out.push({ value: decl.value, line: decl.source?.start?.line }));
  return out;
}

function canonicalHex(token) {
  const themeBlocks = [];
  tokenAst.walkAtRules('theme', (rule) => themeBlocks.push(rule));
  const declarations = themeBlocks.flatMap((block) => declarationsIn(block, token));
  const values = [...new Set(declarations.map(({ value }) => value.toUpperCase()))];
  if (declarations.length > 1) {
    const lines = declarations.map(({ line }) => line).join(', ');
    if (values.length > 1) errors.push(`Conflicting @theme declarations for ${token} at tokens.css lines ${lines}`);
    else warnings.push(`Repeated @theme declaration for ${token} at tokens.css lines ${lines}`);
  }
  return values[0]?.match(/^#[0-9A-F]{6}$/)?.[0] || null;
}

function normalizedScope(decl) {
  const parts = [];
  for (let parent = decl.parent; parent && parent.type !== 'root'; parent = parent.parent) {
    if (parent.type === 'rule') parts.unshift(parent.selector.replace(/\s+/g, ' ').trim());
    else if (parent.type === 'atrule') parts.unshift(`@${parent.name} ${parent.params}`.trim());
  }
  return parts.join(' > ') || '(root)';
}

const tokenScopes = new Map();
tokenAst.walkDecls(/^--(?:color-rp-|rp-(?:metric|progress))/, (decl) => {
  const scope = normalizedScope(decl);
  const key = `${scope} :: ${decl.prop}`;
  const entries = tokenScopes.get(key) || [];
  entries.push({ value: decl.value, line: decl.source?.start?.line });
  tokenScopes.set(key, entries);
});
for (const [key, entries] of tokenScopes) {
  if (entries.length < 2) continue;
  const values = [...new Set(entries.map(({ value }) => value))];
  const lines = entries.map(({ line }) => line).join(', ');
  if (values.length > 1) errors.push(`Conflicting token declarations in the same CSS scope (${key}) at lines ${lines}`);
  else warnings.push(`Duplicate token declaration in the same CSS scope (${key}) at lines ${lines}`);
}

const intentionalOverrideScope = (scope) => /^(?::root|\[data-theme=['\"]dark['\"]\]|@media\s+\(pointer:\s*coarse\)\s*>\s*:root)$/.test(scope);
const declarationsByToken = new Map();
tokenAst.walkDecls(/^--(?:color-rp-|rp-(?:metric|progress))/, (decl) => {
  const values = declarationsByToken.get(decl.prop) || [];
  values.push({ value: decl.value, scope: normalizedScope(decl), line: decl.source?.start?.line });
  declarationsByToken.set(decl.prop, values);
});
for (const [token, declarations] of declarationsByToken) {
  const distinct = new Set(declarations.map(({ value }) => value));
  if (distinct.size < 2) continue;
  const unexpected = declarations.filter(({ scope }) => !intentionalOverrideScope(scope) && scope !== '@theme');
  if (unexpected.length) {
    warnings.push(`Scoped override for ${token} requires cascade/runtime review: ${unexpected.map(({ scope, line }) => `${scope} (line ${line})`).join(', ')}`);
  }
}

function documentedTokenHex(markdown, token) {
  const expectedTokenCell = `\`${token}\``;
  for (const line of markdown.split(/\r?\n/)) {
    if (!line.trimStart().startsWith('|')) continue;
    const cells = line.split('|').slice(1, -1).map((cell) => cell.trim());
    // The canonical tables use Role | Token | Value | Usage. Requiring an exact token cell
    // and reading only the adjacent value cell prevents unrelated hexes elsewhere from passing.
    if (cells[1] !== expectedTokenCell) continue;
    return cells[2]?.match(/`(#[0-9a-f]{6})`/i)?.[1]?.toUpperCase() || null;
  }
  return null;
}

for (const token of syncedTokenNames) {
  const hex = canonicalHex(token);
  if (!hex) {
    errors.push(`Canonical token ${token} missing or not hex in src/styles/tokens.css`);
    continue;
  }
  const govHex = documentedTokenHex(govDoc, token);
  if (govHex !== hex) {
    errors.push(`Token ${token} is ${hex} in tokens.css but ${govHex || 'missing'} in the matching Governance token row`);
  }
  const dsHex = documentedTokenHex(dsDoc, token);
  if (dsHex !== hex) {
    errors.push(`Token ${token} is ${hex} in tokens.css but ${dsHex || 'missing'} in the matching UI_DESIGN_SYSTEM token row`);
  }
}

// Semantic tone contracts are explicit static source checks; this is not a browser/CSS evaluator.
const coreJsx = read('src/components/ui/core.jsx');
const toneRegistry = coreJsx.match(/const STATUS_TONES = \{([\s\S]*?)\n\};/)?.[1] || '';
const registeredTones = [...toneRegistry.matchAll(/^\s{2}([a-z]+):\s*\{/gm)].map((match) => match[1]);
const expectedStatusTones = ['success', 'warning', 'orange', 'danger', 'info', 'brand', 'neutral'];
for (const tone of expectedStatusTones) {
  if (!registeredTones.includes(tone)) errors.push(`Shared Badge/Banner tone '${tone}' is missing from STATUS_TONES`);
}
const progressRegistry = coreJsx.match(/const PROGRESS_TONE_CLASSES = Object\.freeze\(\{([\s\S]*?)\n\}\);/)?.[1] || '';
for (const tone of expectedStatusTones) {
  if (!new RegExp(`\\b${tone}:`).test(progressRegistry)) errors.push(`ProgressBar tone '${tone}' is missing from PROGRESS_TONE_CLASSES`);
}
const countBadgeSource = read('src/components/ui/CountBadge.jsx');
for (const tone of ['auto', 'danger', 'inverse', 'light', 'neutral']) {
  if (!new RegExp(`\\b${tone}:\\s*true`).test(countBadgeSource)) errors.push(`CountBadge tone '${tone}' is missing from its explicit tone contract`);
}
const adminPrimitives = read('src/features/admin/components/AdminPrimitives.jsx');
const adminStatusRegistry = adminPrimitives.match(/const STATUS_DOT_TONES = \{([\s\S]*?)\n\};/)?.[1] || '';
const adminStatRegistry = adminPrimitives.match(/const STAT_TONES = \{([\s\S]*?)\n\};/)?.[1] || '';
for (const tone of ['success', 'warning', 'orange', 'danger', 'info', 'brand', 'neutral']) {
  if (!new RegExp(`\\b${tone}:\\s*\\{`).test(adminStatusRegistry)) errors.push(`AdminStatusBadge tone '${tone}' is missing from STATUS_DOT_TONES`);
}
for (const tone of ['success', 'warning', 'danger', 'info', 'brand', 'neutral']) {
  if (!new RegExp(`\\b${tone}:`).test(adminStatRegistry)) errors.push(`AdminStatCard tone '${tone}' is missing from STAT_TONES`);
}
if (!/Unsupported AdminStatusBadge tone/.test(adminPrimitives) || !/Unsupported AdminStatCard tone/.test(adminPrimitives)) {
  errors.push('Admin shared tone fallbacks must report unsupported variants during development');
}
const lifecycleSource = read('src/features/scheduling/utils/teachingLifecycleModel.js');
const cohortModel = read('src/features/cohorts/utils/cohortCardModel.js');
const calendarGeometry = read('src/features/scheduling/utils/calendarGeometry.js');
const metricPresentation = read('src/utils/metricPresentation.js');
if (!/id:\s*'Recruiting',[^\n]*tone:\s*'info'/.test(lifecycleSource)) errors.push('Recruiting lifecycle must use informational tone');
if (!/key:\s*'Available',[^\n]*tone:\s*'info'/.test(cohortModel)) errors.push('Available enrollment must use informational tone');
if (!/key:\s*'Open',[\s\S]{0,120}tone:\s*'info'/.test(cohortModel)) errors.push('Open cohort discovery status must use informational tone');
const calendarToneObject = calendarGeometry.match(/export const CALENDAR_TONES = Object\.freeze\(\{([\s\S]*?)\n\}\);/)?.[1] || '';
const calendarSessionTone = calendarGeometry.match(/const CALENDAR_SESSION_TONE = Object\.freeze\(\{([\s\S]*?)\n\}\);/)?.[1] || '';
const calendarClassTone = calendarGeometry.match(/class:\s*\{([\s\S]*?)\n\s{2}\},/)?.[1] || '';
if (!/hex:\s*'#CE476D'/.test(calendarSessionTone) || !/session:\s*\{\s*\.\.\.CALENDAR_SESSION_TONE/.test(calendarToneObject)) errors.push('Calendar sessions must retain their distinct Sakura event tone');
if (!/approved:\s*\{[\s\S]{0,220}hex:\s*'#16A34A'/.test(calendarToneObject)) errors.push('Calendar approval must retain its success tone');
if (!/present:\s*\{\s*\.\.\.CALENDAR_CATEGORIES\.class/.test(calendarToneObject) || !/hex:\s*'#2F9B6B'/.test(calendarClassTone)) errors.push('Completed/present calendar state must retain its distinct green success category');
if (!/quality < low \? 'danger'[\s\S]{0,250}quality < excellent \? 'info' : 'success'/.test(metricPresentation)) errors.push('Performance metrics must keep their independent quality-band mapping');
if (!/completionState === 'completed' \? 'success' : completionState === 'in-progress' \? 'brand' : 'neutral'/.test(metricPresentation)) errors.push('Completion progress must keep its state-based mapping independent from performance bands');
if (!/type === 'performance'/.test(metricPresentation) || !/type === 'completion'/.test(metricPresentation)) errors.push('Performance and completion must remain separate metric types');
const classStatusConsumer = read('src/features/cohorts/components/ClassStatusBadge.jsx');
const discoveryStatusConsumer = read('src/features/cohorts/components/LearnerCohortDiscoveryPanel.jsx');
const discoveryCardConsumer = read('src/features/cohorts/components/CohortDiscoveryCard.jsx');
const learnerCalendarConsumer = read('src/pages/learner/LearnerCalendarPage.jsx');
const mentorCalendarConsumer = read('src/features/calendar/components/HeaderCalendarPopover.jsx');
const performanceConsumer = read('src/features/practice/components/GradingFeedback.jsx');
if (!/resolveContextualClassBadge/.test(classStatusConsumer) || !/tone=\{display\.tone\}/.test(classStatusConsumer)) errors.push('Class lifecycle semantic tone is not wired into the shared ClassStatusBadge consumer');
if (!/cohortDiscoveryStatusOf\(/.test(discoveryStatusConsumer) || !/statusInfo=\{statusInfo\}/.test(discoveryStatusConsumer)
  || !/tone=\{statusInfo\.tone\}/.test(discoveryCardConsumer)) errors.push('Recruiting/discovery tone model is not wired from the status resolver to the shared discovery card badge');
if (!/getToneMeta\(/.test(learnerCalendarConsumer) || !/getToneMeta\(/.test(mentorCalendarConsumer)) errors.push('Calendar tone registry is not consumed by both Learner and shared calendar UI');
if (!/resolveMetricPresentation\(\{\s*type:\s*'performance'/.test(performanceConsumer)) errors.push('Performance metric consumer must use resolveMetricPresentation');

// 3. Button height contract parity
for (const [sizeKey, cls] of [['xs', 'h-7'], ['sm', 'h-8'], ['md', 'h-10'], ['lg', 'h-12']]) {
  const re = new RegExp(`\\b${sizeKey}:\\s*['"][^'"]*\\b${cls}\\b`);
  if (!re.test(coreJsx)) {
    errors.push(`BUTTON_SIZES.${sizeKey} in src/components/ui/core.jsx drifted from expected ${cls}`);
  }
}

// 4. Shared UI re-exports contract
const uiIndex = read('src/components/ui/index.js');
const requiredExports = [
  'CountBadge',
  'SidebarBadge',
  'UserAvatar',
  'Pagination',
  'RefreshButton',
  'UnifiedToolbar',
  'RichQuestionText',
];
for (const name of requiredExports) {
  if (!uiIndex.includes(name)) {
    errors.push(`Missing export '${name}' in src/components/ui/index.js`);
  }
}

// 5. Optical CountBadge centering check
const countBadgeJsx = read('src/components/ui/CountBadge.jsx');
if (/\btabular-nums\b/.test(countBadgeJsx)) {
  errors.push('CountBadge.jsx must use proportional lining numerals (no tabular-nums override on circular count badges)');
}
if (!tokensCss.includes('.rp-count-badge') || !tokensCss.includes('text-box-trim: trim-both')) {
  errors.push('tokens.css missing .rp-count-badge optical centering rules (text-box-trim + fallback)');
}

// 6. Codebase-wide anti-pattern scan across src/
const srcFiles = walkFiles(path.join(ROOT, 'src'), (name) => /\.(js|jsx)$/.test(name));
const bannedBurgundyRe = /#(?:A1334E|8C2340|AD3155|8E1B36|681630)\b/i;

let hoverUnderlineFiles = [];
let rawTableFiles = [];
const approvedNativeTableExceptions = new Map([
  ['src/features/mock-test/components/ExamSkillRadar.jsx', { component: 'ExamSkillRadar', count: 1, reason: 'Score-by-skill comparison matrix; not an entity list.' }],
  ['src/features/scheduling/components/ExpandableRegistrationTable.jsx', { component: 'ExpandableRegistrationTable', count: 1, reason: 'Expandable registration planner with nested weekly-pattern and occurrence details.' }],
  ['src/pages/admin/AdminContentReview.jsx', { component: 'DetailPanel', count: 1, reason: 'Database-versus-import field diff preview.' }],
  ['src/pages/admin/AdminMentorGroupPolicy.jsx', { component: 'AdminMentorGroupPolicy', count: 1, reason: 'JLPT-level by session-count tuition comparison matrix.' }],
  ['src/pages/content-author/ContentImportPreviewPage.jsx', { components: ['DiffModal', 'ContentImportPreviewPage'], count: 2, reason: 'Import row and field diff previews with row-level review actions.' }],
  ['src/pages/content-author/WorkbookPreview.jsx', { component: 'SheetGrid', count: 1, reason: 'Spreadsheet-like workbook preview with sticky row/column headers.' }],
  ['src/pages/learner/StudyPlans.jsx', { component: 'StudyPlans', count: 1, reason: 'Plan feature comparison matrix.' }],
  ['src/pages/mentor/MentorLearnerCompetencyPage.jsx', { component: 'MentorLearnerCompetencyPage', count: 3, reason: 'Learner competency and skill-score comparison matrices.' }],
  ['src/pages/mentor/MentorProposalHistory.jsx', { component: 'MentorProposalHistory', count: 1, reason: 'Proposal history view with a separate responsive mobile-card presentation.' }],
]);
const componentRegistryDoc = read('docs/standards/COMPONENT_REGISTRY.md');
const documentedTableRows = new Map(componentRegistryDoc.split(/\r?\n/)
  .filter((line) => line.trimStart().startsWith('| `src/'))
  .map((line) => {
    const cells = line.split('|').slice(1, -1).map((cell) => cell.trim());
    return [cells[0]?.replaceAll('`', ''), cells];
  }));
for (const [rel, exception] of approvedNativeTableExceptions) {
  const cells = documentedTableRows.get(rel);
  const expectedComponents = exception.components || [exception.component];
  const documentedComponents = cells?.[1]?.replaceAll('`', '').split(/,\s*/);
  if (!cells || cells[2] !== String(exception.count)
    || expectedComponents.some((component) => !documentedComponents?.includes(component))) {
    errors.push(`Approved native-table documentation drifted for ${rel}; expected ${expectedComponents.join(', ')} × ${exception.count}`);
  }
}
const approvedNativeTableFiles = [];

function parseSource(source, rel) {
  try {
    return parseJavaScript(source, { sourceType: 'unambiguous', sourceFilename: rel, plugins: ['jsx'] });
  } catch (error) {
    errors.push(`Could not statically parse ${rel}: ${error.message}`);
    return null;
  }
}

function collectJsxTables(ast) {
  const tables = [];
  function visit(node, component = '(module)') {
    if (!node || typeof node !== 'object') return;
    let current = component;
    if (['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression'].includes(node.type)) {
      if (node.id?.name && /^[A-Z]/.test(node.id.name)) current = node.id.name;
    }
    if (node.type === 'VariableDeclarator' && /^[A-Z]/.test(node.id?.name || '')
      && ['ArrowFunctionExpression', 'FunctionExpression'].includes(node.init?.type)) current = node.id.name;
    if (node.type === 'JSXElement' && node.openingElement?.name?.type === 'JSXIdentifier'
      && node.openingElement.name.name.toLowerCase() === 'table') tables.push(current);
    for (const [key, value] of Object.entries(node)) {
      if (['loc', 'start', 'end', 'extra', 'tokens', 'comments'].includes(key)) continue;
      if (Array.isArray(value)) value.forEach((child) => visit(child, current));
      else if (value && typeof value === 'object') visit(value, current);
    }
  }
  visit(ast);
  return tables;
}

function jsxHasRawSelect(ast) {
  let found = false;
  function visit(node) {
    if (!node || typeof node !== 'object' || found) return;
    if (node.type === 'JSXElement' && node.openingElement?.name?.type === 'JSXIdentifier'
      && node.openingElement.name.name === 'select') { found = true; return; }
    for (const [key, value] of Object.entries(node)) {
      if (['loc', 'start', 'end', 'extra', 'tokens', 'comments'].includes(key)) continue;
      if (Array.isArray(value)) value.forEach(visit);
      else if (value && typeof value === 'object') visit(value);
    }
  }
  visit(ast);
  return found;
}

function jsxHasUnstyledRequiredStar(ast) {
  let found = false;
  function visit(node, inLabel = false, inDangerStar = false) {
    if (!node || typeof node !== 'object' || found) return;
    const isElement = node.type === 'JSXElement';
    const tag = isElement && node.openingElement?.name?.type === 'JSXIdentifier'
      ? node.openingElement.name.name : '';
    const label = inLabel || tag === 'label';
    let dangerStar = inDangerStar;
    if (tag === 'span') {
      const classAttr = node.openingElement.attributes.find((attribute) => attribute.type === 'JSXAttribute' && attribute.name?.name === 'className');
      const classValue = classAttr?.value?.type === 'StringLiteral' ? classAttr.value.value : '';
      dangerStar ||= /(?:^|\s)text-rp-danger(?:\s|$)/.test(classValue);
    }
    if (label && !dangerStar && node.type === 'JSXText' && /(?:^|\s)\*(?=\s|$)/.test(node.value)) {
      found = true;
      return;
    }
    for (const [key, value] of Object.entries(node)) {
      if (['loc', 'start', 'end', 'extra', 'tokens', 'comments'].includes(key)) continue;
      if (Array.isArray(value)) value.forEach((child) => visit(child, label, dangerStar));
      else if (value && typeof value === 'object') visit(value, label, dangerStar);
    }
  }
  visit(ast);
  return found;
}

function jsxHasClassPattern(ast, pattern) {
  let found = false;
  function visit(node) {
    if (!node || typeof node !== 'object' || found) return;
    if (node.type === 'JSXAttribute' && node.name?.name === 'className') {
      const strings = [];
      function gather(item) {
        if (!item || typeof item !== 'object') return;
        if (item.type === 'StringLiteral') strings.push(item.value);
        if (item.type === 'TemplateElement') strings.push(item.value?.cooked ?? item.value?.raw ?? '');
        for (const child of Object.values(item)) {
          if (Array.isArray(child)) child.forEach(gather);
          else if (child && typeof child === 'object') gather(child);
        }
      }
      gather(node.value);
      if (strings.some((text) => pattern.test(text))) { found = true; return; }
    }
    for (const [key, value] of Object.entries(node)) {
      if (['loc', 'start', 'end', 'extra', 'tokens', 'comments'].includes(key)) continue;
      if (Array.isArray(value)) value.forEach(visit);
      else if (value && typeof value === 'object') visit(value);
    }
  }
  visit(ast);
  return found;
}

function astHasForbiddenCall(ast, predicate) {
  let found = false;
  function visit(node) {
    if (!node || typeof node !== 'object' || found) return;
    if (node.type === 'CallExpression' && predicate(node)) { found = true; return; }
    for (const [key, value] of Object.entries(node)) {
      if (['loc', 'start', 'end', 'extra', 'tokens', 'comments'].includes(key)) continue;
      if (Array.isArray(value)) value.forEach(visit);
      else if (value && typeof value === 'object') visit(value);
    }
  }
  visit(ast);
  return found;
}

function astHasLiteralPattern(ast, pattern) {
  let found = false;
  function visit(node) {
    if (!node || typeof node !== 'object' || found) return;
    if (node.type === 'StringLiteral' && pattern.test(node.value)) { found = true; return; }
    if (node.type === 'TemplateElement' && pattern.test(node.value?.cooked ?? node.value?.raw ?? '')) { found = true; return; }
    for (const [key, value] of Object.entries(node)) {
      if (['loc', 'start', 'end', 'extra', 'tokens', 'comments'].includes(key)) continue;
      if (Array.isArray(value)) value.forEach(visit);
      else if (value && typeof value === 'object') visit(value);
    }
  }
  visit(ast);
  return found;
}

for (const abs of srcFiles) {
  const rel = path.relative(ROOT, abs).replace(/\\/g, '/');
  if (rel.startsWith('src/locales/')) continue;
  const txt = fs.readFileSync(abs, 'utf8');
  const ast = parseSource(txt, rel);
  if (!ast) continue;

  if (astHasLiteralPattern(ast, bannedBurgundyRe)) {
    errors.push(`Banned burgundy/maroon hex found in ${rel}`);
  }
  if (abs.endsWith('.jsx') && jsxHasRawSelect(ast) && rel !== 'src/components/ui/core.jsx') {
    errors.push(`Raw native <select> found in ${rel}; use CustomSelect/Select from @/components/ui`);
  }
  if (abs.endsWith('.jsx') && jsxHasClassPattern(ast, /accent-\[#/)) {
    errors.push(`Browser default checkbox tint accent-[#...] found in ${rel}`);
  }
  if (abs.endsWith('.jsx') && jsxHasUnstyledRequiredStar(ast)) {
    errors.push(`Unstyled required asterisk (*) found in ${rel}; use a span with text-rp-danger inside the label`);
  }
  if (astHasForbiddenCall(ast, (call) => {
    const callee = call.callee;
    return callee?.type === 'MemberExpression' && callee.property?.type === 'Identifier'
      && /^toLocale(?:Date|Time)?String$/.test(callee.property.name)
      && call.arguments.some((arg) => arg.type === 'StringLiteral' && arg.value === 'vi-VN');
  })) {
    errors.push(`Hardcoded vi-VN display formatter found in ${rel}; use fmt / currentIntlTag()`);
  }
  if (astHasForbiddenCall(ast, (call) => call.callee?.type === 'MemberExpression'
    && call.callee.object?.type === 'Identifier' && call.callee.object.name === 'window'
    && call.callee.property?.type === 'Identifier' && ['alert', 'confirm'].includes(call.callee.property.name))) {
    errors.push(`Raw window.alert/confirm found in ${rel}; use AlertDialog / notify / confirmAction`);
  }
  // Tracked backlog items (warnings unless --strict)
  if (abs.endsWith('.jsx') && jsxHasClassPattern(ast, /(?:^|\s)hover:underline(?:\s|$)/)) {
    hoverUnderlineFiles.push(rel);
  }
  if (abs.endsWith('.jsx') && !rel.startsWith('src/components/ui/')) {
    const tableComponents = collectJsxTables(ast);
    if (tableComponents.length) {
      const exception = approvedNativeTableExceptions.get(rel);
      if (exception) {
        const expectedComponents = exception.components || [exception.component];
        const matches = tableComponents.length === exception.count
          && expectedComponents.every((component) => tableComponents.includes(component));
        if (matches) approvedNativeTableFiles.push({ rel, exceptionReason: `${expectedComponents.join(', ')} × ${exception.count}: ${exception.reason}` });
        else rawTableFiles.push(`${rel} [tables in ${tableComponents.join(', ')}; approved ${expectedComponents.join(', ')} × ${exception.count}]`);
      } else rawTableFiles.push(rel);
    }
  }
}

if (hoverUnderlineFiles.length > 0) {
  const msg = `Tracked UI drift (${hoverUnderlineFiles.length} file(s) still use hover:underline instead of .rp-underline): ${hoverUnderlineFiles.join(', ')}`;
  if (STRICT) errors.push(msg);
  else warnings.push(msg);
}
if (rawTableFiles.length > 0) {
  const msg = `Unreviewed native table usage (${rawTableFiles.length} file(s) contain <table> outside DataTable and lack a documented special-purpose exception): ${rawTableFiles.join(', ')}`;
  if (STRICT) errors.push(msg);
  else warnings.push(msg);
}

console.log(`RikiPath UI Governance Check (${STRICT ? 'STRICT' : 'STANDARD'} mode)`);
console.log(`Checked ${requiredDocs.length} standards docs and ${srcFiles.length} source files.`);
if (approvedNativeTableFiles.length > 0) {
  console.log(`\nApproved special-purpose native tables (${approvedNativeTableFiles.length}):`);
  for (const { rel, exceptionReason } of approvedNativeTableFiles) {
    console.log(`  EXCEPTION  ${rel} — ${exceptionReason}`);
  }
}

if (warnings.length > 0) {
  console.log('\nTracked Drift Warnings:');
  for (const w of warnings) console.log(`  WARN  ${w}`);
}

if (errors.length > 0) {
  console.error('\nGovernance Violations:');
  for (const e of errors) console.error(`  FAIL  ${e}`);
  process.exit(1);
}

console.log('\nPASS: Zero governance violations detected.');
