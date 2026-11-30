# RikiPath.Web — Design System & Standards Index

This directory is the **Single Source of Truth** for all UI/UX rules, shared primitives, semantic status mappings, copy standards, and agent contracts in `RikiPath.Web`.

---

## 1. Standards Map (Single Owner per Concern)

| Document | Scope & Ownership |
|---|---|
| **[`RIKIPATH_UI_GOVERNANCE.md`](./RIKIPATH_UI_GOVERNANCE.md)** | **Binding Master Governance (V3.1)** — philosophy, canonical CSS tokens, typography scale, control sizing/density, tables, cards, overlays, shells, Dynamic Sky, accessibility, change control |
| **[`COMPONENT_REGISTRY.md`](./COMPONENT_REGISTRY.md)** | **Shared UI Component Inventory** — all primitives in `src/components/ui` & `AdminPrimitives.jsx`, variants, sizes, props, and banned anti-patterns |
| **[`STATUS_COLOR_MATRIX.md`](./STATUS_COLOR_MATRIX.md)** | **Semantic Status & Badge Registry** — enum-to-color mappings across Class Lifecycle, Proposals, Calendar, Enrollment, Payment, Entitlement, Learning Progress, Notifications, and `CountBadge` |
| **[`UI_REVIEW_CHECKLIST.md`](./UI_REVIEW_CHECKLIST.md)** | **Acceptance & Governance Gate** — mandatory 9-point gate, screen audit checklist, and automated verification commands |
| [`UI_DESIGN_SYSTEM.md`](./UI_DESIGN_SYSTEM.md) | Visual token quick reference, Sakura surfaces, sizing summary, and custom control interaction standards |
| [`MANAGEMENT_UI_SYSTEM.md`](./MANAGEMENT_UI_SYSTEM.md) | Admin, Mentor, and Content Author workspace shell, Template A/B/C/D/E/F contracts, scroll ownership, pagination, and neutral sidebar rules |
| [`WORKSPACE_LAYOUT_AND_INTERACTION_STANDARDS.md`](./WORKSPACE_LAYOUT_AND_INTERACTION_STANDARDS.md) | 12 core layout/interaction rules, Calendar 60fps & grid alignment rules, Admin CRUD integrity rules, and Complete UX Review Standard |
| [`WORKSPACE_ARCHITECTURE.md`](./WORKSPACE_ARCHITECTURE.md) | Role navigation trees (`ROLE_NAV`), Group Learning, Content Author VNext, Admin Control Center, Universal Profile, and notification deep-links |
| [`INTERACTION_AND_MOTION.md`](./INTERACTION_AND_MOTION.md) | Duration/easing tokens, `Collapsible` exception, transform/opacity rules, reduced-motion, and WebGL restraint |
| [`PRODUCT_TERMINOLOGY.md`](./PRODUCT_TERMINOLOGY.md) | Authoritative VI ↔ JA product vocabulary and business copy facts |
| [`UX_WRITING_AND_I18N.md`](./UX_WRITING_AND_I18N.md) | Localization engine (`tr` / `trf` / `t` / `fmt`), error mapping, dictionary tooling, VI & JA tone of voice |
| [`AUTHENTICATION_FLOW.md`](./AUTHENTICATION_FLOW.md) | Login, registration OTP, password recovery, Google identity, and anti-abuse UX boundaries |
| [`API_REQUEST_GOVERNANCE.md`](./API_REQUEST_GOVERNANCE.md) | Query keys, cache policy, targeted invalidation, polling, mutation dependencies, and network evidence |

---

## 2. Historical Design Conflict Audit (2026-11-28)

This table records conflicts found during the audit and their disposition. Resolved rows are history, not active requirements; current standards and source tokens remain authoritative.

Audited on **2026-11-28** across docs, `src/styles/tokens.css`, `src/styles/design-system.css`, `src/components/ui/*`, `src/features/*`, and `src/pages/*`.

| Component / Token | Documented (Prior) | Actual Web Code | Conflict | Resolution / Canonical Truth |
|---|---|---|---|---|
| `--color-rp-admin-bg` | `#F8F6F4` (`UI_DESIGN_SYSTEM.md`) | `#F5F3EF` (`tokens.css:26`) | Hex drift between spec & live CSS | **`#F5F3EF`** (`tokens.css` authoritative; `UI_DESIGN_SYSTEM.md` synced) |
| `--color-rp-table-head` | `#FAF7F8` (`UI_DESIGN_SYSTEM.md`) | `#FFF5F8` (`tokens.css:27`) | Hex drift | **`#FFF5F8`** (`tokens.css` authoritative; `UI_DESIGN_SYSTEM.md` synced) |
| `--color-rp-row-hover` | `#FFF9FA` (`UI_DESIGN_SYSTEM.md`) | `#FCFAFB` (`tokens.css:28`) | Hex drift | **`#FCFAFB`** (`tokens.css` authoritative; `UI_DESIGN_SYSTEM.md` synced) |
| `--color-rp-line` / `--color-rp-line-strong` | `#EAE3E4` / `#DEC9CE` | `#E8E8ED` / `#D9D5DC` (`tokens.css:33–34`) | Hex drift | **`#E8E8ED` / `#D9D5DC`** (`tokens.css` authoritative; `UI_DESIGN_SYSTEM.md` synced) |
| `--color-rp-info[-bg/-line]` | `#1D62AB` / `#EEF5FD` / `#CFE2F8` | `#2563A6` / `#EAF5FF` / `#BFDEFA` (`tokens.css:52–54`; `#1D62AB` is `--color-rp-sky`) | Mixed `--color-rp-info` vs `--color-rp-sky` | Both documented cleanly (`--color-rp-info*` vs `--color-rp-sky*` in `tokens.css`) |
| `Button` sizes (`md` / `lg`) | `h-[38px]` / `h-[42px]` (`UI_DESIGN_SYSTEM.md`) | `xs: h-7 (28px)`, `sm: h-8 (32px)`, `md: h-10 (40px)`, `lg: h-12 (48px)` (`core.jsx:60–65`, `tokens.css:176–178`) | Stale doc heights (`38/42px`) vs `UnifiedToolbar` 40px contract | **`28 / 32 / 40 / 48px`** (`core.jsx` & `tokens.css` authoritative; `UI_DESIGN_SYSTEM.md` synced) |
| JLPT Scope & Cohort Weeks | `N5–N2` only & `10 weeks / 20–40 sessions` (`PRODUCT_TERMINOLOGY.md`, old tests) | Dynamic `N5–N1` & policy-driven weeks/tuition (`WORKSPACE_ARCHITECTURE.md`, `CohortDetailDrawer`, `useAuthorLookups`) | Legacy fixed copy vs dynamic Backend catalog/policy | **Dynamic Backend catalog/policy (`N5–N1` & flexible weeks)** is canonical (`PRODUCT_TERMINOLOGY.md` synced) |
| Calendar `session` & `approved` | Prior docs described conflicting colors | Runtime distinguishes class session (Sakura), approval (success green), and completion (success green) as separate keys | Event category shared a success color with approval | **Resolved 2026-11-28:** class sessions use Sakura; approval/completion remain success; see `STATUS_COLOR_MATRIX.md` |
| Class `Recruiting` Tone | Prior code used success green | Lifecycle and discovery use `info` blue for recruiting; capacity-full remains warning | Recruiting was visually conflated with successful enrollment | **Resolved 2026-11-28:** recruiting is informational; enrollment remains success |
| Public class status and occupancy | Previous phase labels exposed Upcoming/Teaching as different class badges; 100% occupancy stayed orange | Four public statuses: Recruiting/info, Full/warning, Open/brand, Completed/success; occupancy reaches red at 100% | Already-open classes appeared gray before scheduled start; full capacity could mask opening | **Superseded 2026-11-29:** `resolveClassStatusPresentation` uses Backend completion/opening facts; internal phases remain separate. See `STATUS_COLOR_MATRIX.md` |
| Role-specific class badges | Earlier mapping exposed the same four badges to every role | Management retains four; learner-enrolled cards show Recruiting (also Full) and Completed, and omit Open | Learner cards repeated operational state unnecessarily | **Latest decision:** `resolveContextualClassBadge` controls visibility only; access, lifecycle and session states stay independent |
| `CohortDetailModal` link hover | `.rp-underline` is the shared underline treatment | `CohortDetailModal.jsx` (plus `group-hover:underline` in `CohortDiscoveryCard.jsx` & `LearnerMyCoursesPage.jsx`) | Abrupt underline hover utility re-introduced | Logged in Refactor Backlog §4 and checked by guardrails |
| Native `<table>` usage | Use `DataTable` for ordinary entity lists; document narrowly scoped special-purpose exceptions | Governance checker currently recognizes 9 approved native-table scopes; it also reports 2 unreviewed scheduling calendar components (`InteractiveSlotCalendar.jsx`, `SakuraCalendar.jsx`) for manual review | No CRUD-table violation has been confirmed by this static check; the 2 scheduling tables remain unreviewed, not approved exceptions | Exact approved scopes are documented in `COMPONENT_REGISTRY.md`; additional native tables remain warnings (strict-mode failures) until individually reviewed |
| Input focus box shadow | Focus ring should remain visible and consistent with the tokenized design system | `design-system.css:171` uses `box-shadow: inset 0 0 0 0.5px var(--color-rp-brand)` | Visual contrast needs browser review | Tracked in Refactor Backlog §4 |

---

## 3. Governance Change Control Protocol

**Global change ≠ Local visual fix.**

Before modifying any file in `src/styles/*`, `src/components/ui/*`, or `docs/standards/*`:
1. State the problem and verify whether it is screen-local or genuinely cross-cutting.
2. Audit all role consumers (`Learner`, `Mentor`, `ContentAuthor`, `Admin`, `Public`) before touching shared primitives or tokens.
3. Propose backward-compatible migration if changing props, tokens, or semantics.
4. Update the affected standard (`COMPONENT_REGISTRY.md`, `STATUS_COLOR_MATRIX.md`, `UI_DESIGN_SYSTEM.md`, or `RIKIPATH_UI_GOVERNANCE.md`) in the **same change**.
5. Run `npm run check:ui`, `npm run lint`, `node scripts/check-locales.mjs --strict`, and `npm run build`; inspect affected screens in the browser when an appropriate environment is available.

---

## 4. Prioritized Refactor & Hygiene Backlog (Tracked Safely — No Unplanned Mass Refactor)

The Phase 0 audit flagged these concrete areas for scheduled follow-up PRs (each scoped & verified independently):

1. **Resolved lint baseline (historical):** the former 12-error baseline was cleared. The final validation report records current lint status; revisit old issues only if they recur in source.
2. **Legacy Hover/Table/Badge Consolidation:**
   - Replace `hover:underline` / `group-hover:underline` with `.rp-underline` in `CohortDetailModal.jsx`, `CohortDiscoveryCard.jsx`, `LearnerMyCoursesPage.jsx`.
   - Native-table audit (2026-11-28): nine native-table scopes have explicit, component-level exceptions for purpose-specific previews, comparison matrices, an expandable schedule planner, competency reports, or proposal history. `InteractiveSlotCalendar.jsx` and `SakuraCalendar.jsx` are additional unreviewed scheduling-table uses reported by the checker; inspect their accessibility and responsive behavior before documenting any exception. Re-review before adding new native tables or changing approved layouts.
   - Replace legacy `animate-pulse`/`animate-bounce` indicator spans (`ConfirmOpenEnrollmentModal.jsx`, `MeetingRoom.jsx`, `HeaderCalendarPopover.jsx`, `LearnerCalendarPage.jsx`, `LearnerDetailedScheduleSection.jsx`) with tokenized `.rp-skeleton` or subtle CSS state transitions.
3. **Active visual review:** hover underline exceptions and focus-ring contrast still need browser review. Static scans do not establish a visual defect.
4. **Resolved i18n baseline (historical):** the previous missing and duplicate Japanese-key report is stale. Current status comes from the latest strict locale run.
5. **Runtime review:**
   - Inspect focus ring contrast, dynamic JLPT levels, learning moment labels, and modal/date controls in affected browser flows.
