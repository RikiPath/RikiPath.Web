# RikiPath UI/UX Governance Standard (V3.1)

**Status:** Binding Single Source of Truth for `RikiPath.Web`  
**Scope:** All Web screens, layouts, components, styles, and AI coding agents (`Learner`, `Mentor` / `Giáo viên`, `ContentAuthor`, `Admin`, `Public & Auth`).  
**Design Identity:** **Soft Sakura Rose × Japanese EdTech × Clean Premium UI**

---

## 0. Precedence & Non-Negotiable Principles

**ONE DESIGN SYSTEM. ONE SOURCE OF TRUTH. ALL ROLES. ALL SCREENS.**

When resolving any ambiguity or conflict across documentation, tokens, or legacy code, apply this strict priority order:

1. **Confirmed Product & Authorization Rules** (Backend/domain policy, RBAC, route guards, real data contracts).
2. **Approved Canonical Design Governance** (`RIKIPATH_UI_GOVERNANCE.md`, `STATUS_COLOR_MATRIX.md`, `WORKSPACE_LAYOUT_AND_INTERACTION_STANDARDS.md`).
3. **Standardized Web Implementation Tokens & Shared Primitives** (`src/styles/tokens.css`, `src/styles/design-system.css`, `src/components/ui/*`).
4. **Role-Specific Specifications** (`MANAGEMENT_UI_SYSTEM.md`, `WORKSPACE_ARCHITECTURE.md`, `PRODUCT_TERMINOLOGY.md`, `UX_WRITING_AND_I18N.md`).
5. **Legacy Screen Implementations** (must migrate to match tiers 1–4; never copy legacy exceptions as precedent).

Mandatory prohibitions:
- No arbitrary hex colors, shadows, or typography sizes outside canonical tokens (outside controlled exceptions: SVG/Clay art, `calendarGeometry.js`, Dynamic Sky `atmosphere/engine/*`).
- No duplicate UI primitives (`<button>`, `<select>`, modals, drawers, count badges, local tables) where `@/components/ui` already provides one.
- No semantic status spoofing (never infer completion from time, never use `payment` state as `enrollment` or `entitlement`, never map status color by UI label text).
- No global token/primitive edits to patch a single page bug (**Global change ≠ Local visual fix**).
- No hardcoded copy (`tr` / `trf` / `fmt` required) and no undocumented exceptions.

---

## 1. Design Philosophy

- **Sakura Pink is an accent, never a blanket fill:** Primary actions, active navigation selection, progress, Focus rings, and Today markers use Sakura; large page canvases stay warm ivory (`--color-rp-bg` / `--color-rp-admin-bg`) and cards/tables/calendars stay crisp white (`--color-rp-surface`).
- **Scannable hierarchy & purposeful whitespace:** Primary workspace content stays above the fold (`Primary Content First`), progressive disclosure handles secondary workflows, and zero fake blank spacers or nested scroll traps appear.
- **No dark burgundy / maroon or neon gradients:** Never use `#A1334E`, `#8C2340`, `#AD3155`, `#8E1B36`, or `#681630` in primary controls or event cards.

---

## 2. Global Design Tokens (Web Canonical Source)

Canonical implementation files: [`src/styles/tokens.css`](../../src/styles/tokens.css) and [`src/styles/design-system.css`](../../src/styles/design-system.css).

### 2.1 Color System (Light Foundations — Authoritative CSS Values)

| Role | Token | Canonical Value | Usage |
|---|---|---|---|
| **Brand Accent** | `--color-rp-brand` | `#E05A7A` | Checkboxes, switches, progress fills, focus cues, active bars |
| **Brand CTA Primary** | `--color-rp-brand-pressed` | `#CC4B6B` | Primary CTA buttons, Today badge, selected pills |
| **Brand Hover / Link** | `--color-rp-brand-strong` | `#B53D5C` | Hover CTA, active nav label, readable Sakura text (WCAG AA) |
| **Brand Pressed / Deep** | `--color-rp-brand-deep` | `#9E3350` | Pressed CTA state, deep rose emphasis |
| **Brand Soft Surfaces** | `--color-rp-brand-tint` / `-soft` / `-border` | `#FFF4F7` / `#FCEAEF` / `#F2CCD7` | Active nav row, progress track, soft tags, borders |
| **Page Canvases** | `--color-rp-bg` / `--color-rp-bg-2` / `--color-rp-admin-bg` | `#FAF8F6` / `#FCFBFA` / `#F5F3EF` | Paper canvas, subtle surface, Admin neutral warm canvas |
| **Elevated & Card Surface** | `--color-rp-surface` | `#FFFFFF` | Cards, tables, popovers, drawer cards, calendar grids |
| **Table Header** | `--color-rp-table-head` | `#FFF5F8` | Sticky table headers |
| **Row Hover** | `--color-rp-row-hover` | `#FCFAFB` | Subtle row hover |
| **Active Pill / Muted** | `--color-rp-tab-active-bg` / `--color-rp-muted` / `-strong` | `#FFF0F4` / `#F5F2F3` / `#EDE8EA` | Active segmented tab, neutral fills, disabled track |
| **Borders & Hairlines** | `--color-rp-line` | `#E8E8ED` | Card/table dividers |
| **Strong Hairline** | `--color-rp-line-strong` | `#D9D5DC` | Emphasized input and panel borders |
| **Text Hierarchy** | `--color-rp-text` / `-2` / `-muted` / `-disabled` | `#2D282A` / `#5F5559` / `#776C70` / `#9E9397` | Body ink, secondary copy, WCAG AA captions, placeholders |
| **Semantic Success** | `--color-rp-success[-bg/-line]` | `#0D7A42` / `#ECF8F0` / `#BBE5C8` | Approved, completed, enrolled, verified |
| **Semantic Warning** | `--color-rp-warning[-bg/-line]` | `#8C4D0C` / `#FFF9EB` / `#F5DC9C` | Pending review, hold countdown, pre-open notice |
| **Semantic Danger** | `--color-rp-danger[-bg/-line]` | `#C22A2A` / `#FEF1F1` / `#F3C4C4` | Errors, conflicts, rejected, destructive CTA |
| **Semantic Info** | `--color-rp-info` | `#2563A6` | Informational banners and recruiting/opened indicators |
| **Semantic Sky** | `--color-rp-sky` | `#1D62AB` | Sky visuals and sky-specific controls |
| **Overlay Surfaces (`clean`)** | `--rp-popup-bg` / `--rp-popup-header-bg` / `--rp-overlay-body-bg` / `--rp-drawer-card-bg` | `#FFFFFF` header/footer · clean light neutral body · `#FFFFFF` cards | `Modal`, `SideDrawer`, `DrawerBody`, `OverlayCard` |
| **Dark Mode Overrides** | `[data-theme='dark']` | Defined in `tokens.css` & `index.css` | Automatically inverted surfaces/borders; never hardcode `bg-white` without dark token awareness where dark mode applies |

| Role | Token | Canonical Value | Usage |
|---|---|---|---|
| Machine-checked accent | `--color-rp-brand` | `#E05A7A` | Canonical CSS parity contract |
| Machine-checked primary | `--color-rp-brand-pressed` | `#CC4B6B` | Canonical CSS parity contract |
| Machine-checked strong accent | `--color-rp-brand-strong` | `#B53D5C` | Canonical CSS parity contract |
| Machine-checked admin canvas | `--color-rp-admin-bg` | `#F5F3EF` | Canonical CSS parity contract |
| Machine-checked table header | `--color-rp-table-head` | `#FFF5F8` | Canonical CSS parity contract |
| Machine-checked row hover | `--color-rp-row-hover` | `#FCFAFB` | Canonical CSS parity contract |
| Machine-checked border | `--color-rp-line` | `#E8E8ED` | Canonical CSS parity contract |
| Machine-checked strong border | `--color-rp-line-strong` | `#D9D5DC` | Canonical CSS parity contract |
| Machine-checked info | `--color-rp-info` | `#2563A6` | Canonical CSS parity contract |
| Machine-checked sky | `--color-rp-sky` | `#1D62AB` | Canonical CSS parity contract |
| Machine-checked success | `--color-rp-success` | `#0D7A42` | Canonical CSS parity contract |
| Machine-checked warning | `--color-rp-warning` | `#8C4D0C` | Canonical CSS parity contract |
| Machine-checked danger | `--color-rp-danger` | `#C22A2A` | Canonical CSS parity contract |
### 2.2 Focus Rings, Radius & Elevation

- **Focus:** `:focus-visible` uses `outline: 2px solid var(--rp-accent)` or `--rp-focus` (`0 0 0 3px rgba(224, 90, 122, 0.35)` / `var(--rp-focus-ring)`). Bordered invalid fields use `var(--color-rp-danger)`.
- **Radius:** `--radius-rp-tag` (`6px`), `--radius-rp-sm` (`8px`), `--radius-rp-input` (`12px`), `--radius-rp-card` (`16px`), `--radius-rp-card-lg` (`20px`), `rounded-full` for pill badges/avatars/icon buttons.
- **Shadow:** Neutral soft multi-layer shadows (`--shadow-rp-xs`, `--shadow-rp-card`, `--shadow-rp-pop`); `--shadow-rp-brand` reserved for primary CTA hover/emphasis only.

---

## 3. Typography System

- **Font Stacks (`tokens.css`):**
  - Default VI/UI: `--font-rp` (`"Be Vietnam Pro", "Noto Sans JP", ui-sans-serif, system-ui, sans-serif`)
  - Japanese UI/Content: `--font-rp-jp` (`"Noto Sans JP", "Be Vietnam Pro", sans-serif`, `line-height: 1.7`, `.rp-jp`)
  - Kanji Display: `--font-rp-kanji` (`"Noto Serif JP", "Noto Sans JP", serif`, `.rp-kanji`)
- **Fluid Scale (`tokens.css`):**
  - Display: `--rp-text-display` (`clamp(2rem, 1.3rem + 2.4vw, 3.25rem)`)
  - Page Title: `--rp-text-page-title` (`clamp(1.125rem, 1.04rem + 0.45vw, 1.375rem)`, `font-bold`)
  - Section Title: `--rp-text-section` (`clamp(0.9375rem, 0.9rem + 0.16vw, 1rem)`, `font-bold`)
  - Card Title / Body Default: `--rp-text-card-title` / `--rp-text-body` (`clamp(0.875rem, 0.855rem + 0.12vw, 0.9375rem)`)
  - Secondary / Label / Control: `--rp-text-secondary` / `--rp-text-label` / `--rp-text-button` / `--rp-text-nav` (`clamp(0.8125rem, 0.795rem + 0.08–0.1vw, 0.875rem)`)
  - Caption / Helper / Badge: `--rp-text-caption` (`clamp(0.75rem, 0.73rem + 0.08vw, 0.8125rem)` — count pills `10px–11px`, `AdminStatusBadge` `11.5px`)
  - Table Header: `12px` uppercase bold/semibold (`--color-rp-text-muted` / `#5F5559`), `DataTable` cell `13–14px`
  - Numeric KPI: `--rp-text-kpi` (`.rp-type-kpi`, `tabular-nums`, `tracking-[-0.02em]`)
- **Rules:**
  - Do not invent arbitrary pixel sizes (`14.5px`, `15.5px`, etc.) in new screens; use fluid scale classes or standardized Tailwind text tokens (`text-xs`, `text-sm`, `text-base`).
  - **Optical Number Centering:** Circular number badges and `CountBadge` / `HeaderIconBadge` must use `.rp-count-badge` / `.rp-header-badge` / `.rp-num-center` (`text-box-trim: trim-both; text-box-edge: cap alphabetic;` with `0.08em` fallback and `lining-nums proportional-nums`) so digits in `Be Vietnam Pro` stay centered along both `Ox` and `Oy`. Never apply `cap alphabetic` trim to multi-word Vietnamese text badges with diacritics/descenders.
  - Ensure Japanese text expands/wraps cleanly (`i18n.css` allows wrap in buttons/tabs under `:lang(ja)`).

---

## 4. Sizing, Controls & Density Standards

All controls on the same toolbar/form row MUST share matching heights:

| Control / Element | Standard Height | Source Contract |
|---|---|---|
| Compact Action Button (`size="xs"`) | `28px` (`h-7`) | `Button size="xs"` |
| Toolbar / Row Button (`size="sm"`) | `32px` (`h-8`) | `Button size="sm"`, `AdminIconAction` (`h-8 w-8`), `Pagination` |
| Standard Workspace Control (`size="md"`) | `40px` (`h-10` / `--rp-control-h-md`) | `Button`, `Input`, `NumberInput`, `SearchInput`, `CustomSelect`, `DateInput`, `TimeInput`, `Tabs` (`md`), `UnifiedToolbar` (CSS enforces `40px` across toolbar controls) |
| Primary Auth / Hero CTA (`size="lg"`) | `48px` (`h-12` / `--rp-control-h-lg`) | `Button size="lg"` |
| Textarea | Multi-line `min-h-[88px]+` | `Textarea` |
| Count Badges (`CountBadge`) | `16px` (`xs`), `18px` (`sm`), `20px` (`md`) | Single digit square circle; `>= 2` digits pill `px-1.5` |
| Status Badges (`Badge` / `StatusBadge`) | `~22–26px` (`py-0.5 text-[11.5px]–text-xs`) | Pill with `withDot` / `icon`, single semantic text |
| Topbar / Sidebar Chrome | `--spacing-rp-topbar` (`56–64px`), Sidebar `228–272px` (`252–260px` Admin), Collapsed `76px` | `AppShell.jsx` & `tokens.css` |

- **Width Rule:** Buttons and `fitContent` filters hug their label + icon + padding (`shrink-0`); never stretch buttons full-width unless in a narrow mobile footer or dedicated single-column auth form.
- **Density Variants (`data-density` on `PageContainer` / `DataTable` / `Card`):**
  - `compact`: management tables (`AdminDataTable` default), dense toolbars, tighter cell padding (`--rp-table-cell-y`: `clamp(0.45rem, ..., 0.625rem)`).
  - `comfortable` (default): learner/mentor workspaces, standard cards (`--rp-space-card-pad`: `clamp(0.875rem, ..., 1.25rem)`).
  - `spacious`: marketing/landing bands and airy intro views.

---

## 5. Component Library Contract

Detailed props, sizes, and anti-patterns live in [`COMPONENT_REGISTRY.md`](./COMPONENT_REGISTRY.md).

**Mandatory Reuse Workflow:**
1. Search [`src/components/ui/index.js`](../../src/components/ui/index.js) and [`AdminPrimitives.jsx`](../../src/features/admin/components/AdminPrimitives.jsx) first.
2. Never re-create `Button`, `CustomSelect`/`Select`, `Modal`, `SideDrawer`/`Drawer`, `AlertDialog`, `Popover`, `Tabs`, `DataTable`, `UnifiedToolbar`, `Collapsible`, `CountBadge`, `SmartDataBoundary`, or `UserAvatar`.
3. Adding a new primitive requires: confirming no existing shared component can be cleanly extended via props/variant, using canonical tokens, exporting through `@/components/ui`, documenting in `COMPONENT_REGISTRY.md`, and adding regression verification.

---

## 6. Global Table Standard

Implemented via [`DataTable`](../../src/components/ui/data.jsx), [`AdminDataTable`](../../src/features/admin/components/AdminPrimitives.jsx), and [`computeAdaptiveColumnPlan`](../../src/components/ui/tableLayout.js):

- **Fixed First Column | Adaptive Middle Columns | Fixed Last Column:** Anchor leading identifier/utility column (`preferredWidth` / `48px` checkbox) and trailing `__actions` column (`1%` shrink-to-fit); allocate remaining space proportionally among middle columns via `flexWeight`, `minWidth`, `maxWidth`, `compact`. Never equalize all columns blindly.
- **Sticky & Scroll Ownership:** Use `fillHeight` + `stickyHeader` inside `AdminWorkspace viewportLocked` + `DataRefreshBoundary fillHeight` on management listing pages so ONLY table rows scroll and pagination stays pinned below. Never place `overflow-hidden` directly on the scrolling wrapper (breaks `sticky thead`). Use `sticky: 'left' | 'right'` ONLY when horizontal scroll is genuinely required.
- **Alignment:** Text left; counts/numbers/currency right (`align: 'right'`); status pills center; row actions center (`AdminRowActions` + `AdminIconAction` with `Tooltip`).
- **Long Content & Compact Weekly Schedules:** Use `truncate: 1 | 2` + full value in `title`/drawer; keep timestamps on `tabular-nums nowrap`. For weekly class schedules (`WeeklyScheduleDisplay`), collapse repeating patterns via `groupWeeklyScheduleByDayPattern`, show concise summary in tables (full detail in `Drawer`/`Popover`/`CohortDetailModal`), and allow internal expansion inside cards without stretching table row heights.

---

## 7. Card & Surface System

- **Standard Surfaces:** `Card` (`rounded-rp-card border border-rp-line bg-rp-surface shadow-rp-card`), `AdaptiveCard`, `OverlayCard` (clean white card inside neutral drawer/modal body), `EmptyStateCard`.
- **Interactive Cards:** Add `rp-card-hover` / `hover:border-rp-brand-border/75`; selection cards indicate active state with `border-rp-brand bg-rp-brand-tint/45`.
- **Same-Grid Proportions:** Grids of homogeneous domain cards (e.g. `CohortDiscoveryCard` & `LearnerMyCoursesPage` both use `@container` `grid-cols-1 items-start gap-4 @[940px]:grid-cols-2`, or `FluidGrid` / `DashboardGrid`) align footer CTAs cleanly, size naturally to real content without redundant `min-height`, and avoid huge empty gaps when optional sections are hidden.

---

## 8. Overlay Standards (Modal · Drawer · Popover · Navigation)

- **Selection Matrix (Phase 8 & Rule 05):**
  - **`Modal`:** Confirmations (`AlertDialog` / `ConfirmDialog`), short/medium create-edit forms (`size="sm|md|lg"`), two-column editor + preview (`size="xl"`, form column scrolls while preview stays pinned), wizard steps (`subheader`). White header (`px-5 py-3.5`), neutral body (`bg-[var(--rp-overlay-body-bg)]`, scrolls independently), white footer (`px-5 py-3.5`).
  - **`SideDrawer` / `Drawer`:** Rich entity/detail views (`CohortDetailDrawer`, policy/proposal details, mobile nav) needing parent table/calendar context. Clean elevated layout (`surface="clean"`: white `DrawerHeader`, neutral light-gray `DrawerBody`, white `OverlayCard` sections, fixed `DrawerFooter`).
  - **`Popover` / `FilterPopover`:** Contextual row menus (`...`), `HeaderCalendarPopover` (switches to `Drawer` `< 640px`), `NotificationCenter`, quick date jump, filter popovers. Portaled with collision detection, never clipped by sidebar/table overflow, never hosts multi-step forms.
  - **Page Navigation:** Full multi-view workspaces or long editors (`/content-manual`, `/my-courses/:id`, `/mentor-study-courses/:id`).
- **Action colour (brand vs semantic):** Every main action in a `Modal`, `AlertDialog`, `Drawer`, celebration / Learning Moment / streak / purchase popup is the shared Sakura `Button variant="primary"` (one per popup); the dismiss is `secondary` / `neutral` (forms, confirms) or `ghost` ("Để sau"); the close is the shared `IconButton`. Only destructive actions use `danger`. A module or event colour (amber SRS, gold checkpoint, emerald purchase, orange streak flame) may colour the hero icon, badge and a soft halo — never the CTA, its hover, shadow or edge. `AlertDialog` `tone` colours only the icon. Legacy `Button` variants `success` / `confirm` / `warning` are aliases of `primary`.
- **Safety:** Always include `useFocusTrap`, `Escape` handling, focus return, loading submit lock (`loading`), and `AlertDialog` confirmation for dirty-form discard (`isDirty`) and destructive actions. Never nest `max-h` scrollboxes arbitrarily inside already scrolling small modal bodies unless an intentionally bounded sub-list (`ProposalDetailedScheduleCard` long multi-week preview) requires it.

---

## 9. Forms, Toolbars, Empty/Error States & Notifications

- **Forms:** Every field uses `Field` (or `OutlinedField` floating variant) with label, hint, inline `error`, and red asterisk `<span className="text-rp-danger">*</span>` (never plain black `*`). Native `<select>` is forbidden; use `CustomSelect` / `StatusDotListbox`. Conditional reveals use `Collapsible` (`0fr ↔ 1fr`), never un-animated `{open && ...}` jumps. Date/currency formatting MUST use `fmt` (`src/locales/format.js`) or shared date helpers (`Asia/Ho_Chi_Minh`, `currentIntlTag()`), never hardcoded `toLocaleString('vi-VN')`.
- **Toolbars (`UnifiedToolbar`):** Single-row on `>= lg` (`[Tabs / Left] | [Search] [Filters] [Refresh] [Actions]`), `40px` control heights, hidden when the underlying dataset is truly empty (`Empty Dataset`), kept visible when a filter/search yields 0 matches (`Filtered Empty Result` with `Xóa bộ lọc`).
- **9 Mandatory Data States (`SmartDataBoundary` / `DataRefreshBoundary` / `QueryState`):** Initial Loading (`SakuraLoader` / `Skeleton`), Background Refresh (`RefreshingIndicator`), Empty Dataset (`ContextualEmptyState` / `EmptyState`), Filtered Empty Result (keep toolbar + reset CTA), Error (`ContextualErrorState` / `ErrorState` with retry), Forbidden (`ForbiddenScreen`), Offline (`OfflineBanner`), Partial Success (batch feedback per item), Success (`notify.success`), Disabled/Locked. **Calendar Exception:** empty calendar slots MUST still render the interactive calendar grid.
- **Notifications (`NotificationCenter.jsx`):** White header, clean segmented tabs with `CountBadge` (red `#D63F30` / white, zero `0` hidden on bell/sidebar/actionable badge when empty), semantic 6-category unread row cues (`success | warning | sakura | info | danger | neutral`), neutral body scroll, historical copy distinct from live state.
- **UX Writing & i18n:** Every user-facing string uses `tr()` / `trf()` / `t()` with JA entries verified by `node scripts/check-locales.mjs`. Avoid backend jargon (`API`, `cohort id`, `policy`, `snap`, `#12` synthetic names) and replace internal `Mentor` label with `Giáo viên` in UI copy.

---

## 10. Workspace Shells, Dynamic Sky, Icons & Motion

- **Shell (`AppShell.jsx`, `appNav.js`):**
  - Sidebar width `clamp(228px, 16.5vw, 272px)` (`Admin` `clamp(252px, 17.5vw, 260px)`), collapsed `76px`; max 2 nav levels (`item.children`). Learner uses per-feature tile colors; Admin / Mentor / ContentAuthor use neutral gray tiles (`#f3f4f6`) turning solid Sakura when active.
  - Global header sticky (`--spacing-rp-topbar`), Dynamic Sky + Adaptive Atmospheric Glass (`src/features/atmosphere/engine/*`) separated from interactive control geometry so foreground text/badges maintain WCAG contrast day and night.
  - `SidebarBadge` displays ONLY meaningful actionable counters (overdue/pending queue/due SRS), never raw total table counts, hides when `0` or loading, and uses finite 2-beat attention pop (`rp-sidebar-badge[data-attention="pop"]`) rather than infinite blink.
- **Icons & Illustrations:** UI controls use `lucide-react` (`14–20px`); colorful feature tiles use `FeatureIcon`; 3D illustrations use `StudyIllustration` (`sm 40 / md 72 / lg 120`) and `WebClayIcon`. Never mix flat icons/emojis as "3D".
- **Motion:** Only tokens in `design-system.css` (`140 / 200 / 260ms`, `Collapsible` `240 / 200ms`); transform/opacity only; pause decorative scenes off-screen / hidden tabs; honor `prefers-reduced-motion: reduce`; **zero motion on management tables/forms**.

---

## 11. Domain UI Rules (Summary — Defer to Backend Policy)

- **Mentor Scheduling & Group Learning:** Respect live `MentorGroupPolicy` from Backend (current policy supports 2–4 sessions/week, flexible course weeks & tuition by level; never hardcode fixed week counts or `N5–N2` ceilings when API returns dynamic levels `N5–N1`). Keep `/work-schedule` (official booked sessions only) strictly split from `/mentor-shift-schedule` (2–4 sessions/week draft/availability registration & workflow states). Gate unopened cohort workspaces until enrollment closes cleanly.
- **Learner Flow:** Gate Placement/Roadmap behind onboarding target confirmation cleanly; distinguish Learning Progress (`Chưa học | Đang học | Hoàn thành`) from Feature Entitlement (`Chưa mở khóa | Chưa có gói | Hết lượt AI`) and Checkout (`Giữ chỗ / Chờ thanh toán` vs `Đã ghi danh`).

---

## 12. Responsive, Accessibility & AI Agent Enforcement

- **Breakpoints:** Tailwind CSS v4 standard (`sm: 640px`, `md: 768px`, `lg: 1024px`, `xl: 1280px`, `2xl: 1536px`) + container queries (`@container`, `@[320px]`, `@[400px]`, `@[940px]`, `rp-cq`). Verify `375px / 390px` (Mobile), `768px / 1024px` (Tablet), `1366px / 1440px / 1920px` (Desktop) with zero horizontal overflow and `>= 44px` coarse touch targets.
- **AI Agent Workflow:** `READ → AUDIT → REUSE → PLAN → IMPLEMENT → VERIFY → DOCUMENT`. See [`UI_REVIEW_CHECKLIST.md`](./UI_REVIEW_CHECKLIST.md) for the mandatory 9-point **UI Governance Gate** and quality checks (`npm run check:ui`, `npm run lint`, `npm run build`, `node scripts/check-locales.mjs --strict`, and browser inspection).
- **Change Control:** Changing a global token or shared primitive in `src/components/ui` or `src/styles/` requires documenting rationale, auditing every consumer across roles, updating `docs/standards/*` in the same change, and running UI guardrail tests + visual check before completion.
