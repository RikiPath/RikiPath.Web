# UI Review Checklist & Governance Gate (`RikiPath.Web`)

Every developer and AI coding agent MUST complete this checklist for any UI change before reporting completion.

---

## 1. Agent Execution Workflow

**READ → AUDIT → REUSE → PLAN → IMPLEMENT → VERIFY → DOCUMENT**

1. **READ:** [`RIKIPATH_UI_GOVERNANCE.md`](./RIKIPATH_UI_GOVERNANCE.md), [`COMPONENT_REGISTRY.md`](./COMPONENT_REGISTRY.md), [`STATUS_COLOR_MATRIX.md`](./STATUS_COLOR_MATRIX.md), plus role standard (`MANAGEMENT_UI_SYSTEM.md` / `WORKSPACE_ARCHITECTURE.md`).
2. **AUDIT:** Inspect target route(s), nested modals/drawers/popovers, and all sibling screens sharing any modified component.
3. **REUSE:** Pick existing `@/components/ui` and `AdminPrimitives` components before writing JSX/CSS.
4. **IMPLEMENT:** Keep local visual fixes strictly local; keep business/RBAC/API rules intact; localize all strings via `tr`/`trf` (`ja/*`).
5. **VERIFY & DOCUMENT:** Run checks below and update docs if any contract changed.

---

## 2. Mandatory 9-Point UI Governance Gate

Answer **YES / PASS** to every question before finishing any UI task:

1. **Shared Primitives:** Did I reuse `Button`, `Input`, `CustomSelect`, `Modal`, `Drawer`, `DataTable`, `UnifiedToolbar`, `CountBadge`, `StatusBadge`, `Collapsible`, and `SmartDataBoundary` from `@/components/ui` instead of building local copies?
2. **No Hardcoded Visuals:** Did I avoid arbitrary hex colors, random pixel font sizes (`14.5px`, `15.5px`), and duplicate CSS rules outside `tokens.css` / `design-system.css`?
3. **Token Integrity:** Did I avoid altering global tokens or shared component defaults to hack around a single screen's layout?
4. **Cross-Screen Regression Check:** If I modified a shared component or token, did I inspect all other screens/roles that consume it?
5. **Semantic Status Accuracy:** Are all status pills, dots, and `CountBadge`s driven strictly by domain status enums (`STATUS_COLOR_MATRIX.md`), distinguishing business status, payment, enrollment, entitlement, and learning progress?
6. **Control Alignment & Density:** Do all controls sharing a toolbar or form row share unified height (`40px` `md`, `32px` `sm`), appropriate density (`compact` for management tables, `comfortable` for learner cards), and content-fit button widths?
7. **Responsive & Scroll Ownership:** Does the UI pass at `375px / 390px` (Mobile), `768px / 1024px` (Tablet), and `1366px / 1440px / 1920px` (Desktop) with zero horizontal overflow and only one scroll owner per region?
8. **Accessibility & Motion:** Are keyboard navigation, `:focus-visible`, ARIA attributes, Light/Dark & Dynamic Sky contrast, semantic red `*` required stars, and `prefers-reduced-motion` preserved?
9. **i18n & Business Integrity:** Are all new strings localized (`tr`/`trf` + JA dictionary without duplicate keys), abbreviations (`BTVN`, `HV`) and tech jargon (`API`, `cohort id`, `Mentor` in UI text) avoided, and business/authorization logic untouched?

---

## 3. Detailed Acceptance Review Checklist

### Static Check Boundary
- `npm run check:ui` parses source and CSS structure to validate documented tokens, shared tone registries, known semantic mappings, banned source patterns, and exact native-table exception scope.
- It does not evaluate the browser cascade, computed styles, responsive rendering, color contrast, keyboard focus behavior, screen-reader output, network/API outcomes, or authenticated business workflows. Those results remain **Runtime Unverified** until manual/browser QA records observed behavior and evidence.
- Token definitions in `@theme` may mirror runtime custom properties in `:root`; scoped Dark Mode and responsive `:root` overrides are intentional when explicitly declared. Static conflict warnings identify scopes to review; they are not automatic proof of a visual defect.

### Layout, Surfaces & Cards
- [ ] Primary workspace content is visible above the fold without decorative spacer banners (`Primary Content First`).
- [ ] Only one primary representation (`Lịch | Danh sách`) shows at once for the same dataset.
- [ ] Cards use canonical `Card` / `OverlayCard` tokens, size naturally to content, and avoid large artificial empty voids.

### Tables & Schedules
- [ ] CRUD lists use `DataTable` / `AdminDataTable` + `computeAdaptiveColumnPlan` (`Fixed First | Adaptive Middle | Fixed Last Actions`) and `AdminWorkspace viewportLocked` + `DataRefreshBoundary fillHeight`.
- [ ] Header and body align inside one `stickyHeader` scroll area without `overflow-hidden` breaking sticky headers.
- [ ] Pagination hides when total items fit page 1, passes `resetPageKey`, and uses real counts.
- [ ] Long text clamps cleanly with full detail reachable in Drawer/Modal/`title`; weekly schedules use `WeeklyScheduleDisplay` / `ProposalDetailedScheduleCard`.

### Overlays, Forms & States
- [ ] `Modal` / `SideDrawer` uses clean white header/footer, `.rp-neutral-scroll` body, focus trap, Escape, loading lock, and dirty-state `AlertDialog`.
- [ ] Every dropdown uses `CustomSelect` / `StatusDotListbox` (zero raw `<select>`), conditional sections use `Collapsible`, dates/times use `DatePicker` / `TimeInput` (`Asia/Ho_Chi_Minh`).
- [ ] Empty dataset hides search/filter/sort/pagination (`EmptyState` / `ContextualEmptyState` + primary CTA); filtered 0-result keeps filters visible with reset action; Calendar empty state still renders the full interactive grid.

### Automated Verification Commands (`RikiPath.Web`)

Run honestly and report exact command results (never claim PASS without running):

```powershell
cd RikiPath.Web
npm run check:ui                    # UI Governance drift guardrails (tokens, primitives, anti-patterns, doc links)
npm run lint                        # ESLint across JS/JSX
node scripts/check-locales.mjs --strict   # VI/JA dictionary parity & duplicate check
npm run build                       # Production Vite bundle verification
```
