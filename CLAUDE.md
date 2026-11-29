# RikiPath.Web — rules for every change

**ONE DESIGN SYSTEM. ONE SOURCE OF TRUTH. ALL ROLES. ALL SCREENS.**

Follow the canonical governance & standards in `docs/standards/` (single source; do not restate them elsewhere):

- [`docs/standards/README.md`](./docs/standards/README.md) — standards directory index, precedence hierarchy, Conflict Matrix, and change control (`Global change ≠ Local visual fix`).
- [`docs/standards/RIKIPATH_UI_GOVERNANCE.md`](./docs/standards/RIKIPATH_UI_GOVERNANCE.md) — **Binding UI/UX Governance V3.1** (philosophy, tokens, typography, sizing/density, tables, cards, overlays, forms, shells, Dynamic Sky, a11y, responsive).
- [`docs/standards/COMPONENT_REGISTRY.md`](./docs/standards/COMPONENT_REGISTRY.md) — **Mandatory Reuse Registry** (`@/components/ui` + `AdminPrimitives.jsx`).
- [`docs/standards/STATUS_COLOR_MATRIX.md`](./docs/standards/STATUS_COLOR_MATRIX.md) — enum-based semantic colors & `CountBadge` vs `StatusBadge` separation.
- [`docs/standards/UI_REVIEW_CHECKLIST.md`](./docs/standards/UI_REVIEW_CHECKLIST.md) — mandatory **9-Point UI Governance Gate**.
- `PRODUCT_TERMINOLOGY.md` — VI/JA product vocabulary and business facts copy must respect.
- `UX_WRITING_AND_I18N.md` — `tr` / `trf` / `fmt`, error mapping, UI states, writing voice.
- `UI_DESIGN_SYSTEM.md` — visual tokens & component sizing quick reference.
- `INTERACTION_AND_MOTION.md` — durations, transform/opacity only, reduced motion, no needless WebGL.
- `WORKSPACE_ARCHITECTURE.md` — multi-role workspace navigation, sidebar hierarchy, and route contracts.
- `WORKSPACE_LAYOUT_AND_INTERACTION_STANDARDS.md` — mandatory 12 rules for compact workspaces, one-primary-view-at-a-time (`Lịch | Danh sách`), modal/drawer/popover selection, multi-select calendar UX, and user-first terminology.
- `MANAGEMENT_UI_SYSTEM.md` — Admin / Mentor / Content Author shell, scroll ownership, neutral sidebar, data-listing template, table + pagination contract, empty states, modal/drawer/wizard layout.
- `AUTHENTICATION_FLOW.md` — Login, registration OTP, recovery, Google identity, and anti-abuse boundaries.

## AI Coding Agent Workflow (Mandatory)

Execute every UI task in order: **`READ → AUDIT → REUSE → PLAN → IMPLEMENT → VERIFY → DOCUMENT`**

1. **Before coding:** Read `RIKIPATH_UI_GOVERNANCE.md`, `COMPONENT_REGISTRY.md`, `STATUS_COLOR_MATRIX.md`, and the role spec; audit sibling screens sharing any modified primitive.
2. **During coding:** Always reuse `@/components/ui`; never hardcode arbitrary hexes, font sizes, `<select>`, `window.alert/confirm`, or unlocalized copy; never mutate global tokens/primitives for a single screen fix without auditing blast radius.
3. **After coding:** Pass all 9 items in `UI_REVIEW_CHECKLIST.md` (Governance Gate), update `docs/standards/*` if any token/contract changed, and report only verified outputs from:
   - `npm run check:ui`
   - `npm run lint`
   - `node scripts/check-locales.mjs --strict`
   - `npm run build`
   - Manual browser inspection for affected roles, viewport sizes, accessibility, console errors, and API interactions when an appropriate environment is available. Do not create or run automated test files in this repository.

Note for cross-repo tasks: `RikiPath.Backend` enforces a permanent **No Backend Tests** rule (`RikiPath.Backend/CLAUDE.md`) — never create `.NET` test files or run `dotnet test` in `RikiPath.Backend`.
