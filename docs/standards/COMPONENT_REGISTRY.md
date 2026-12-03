# Shared UI Component Registry (`RikiPath.Web`)

**Rule:** Always import from `@/components/ui` (`src/components/ui/index.js`) — or role primitives in `@/features/admin/components/AdminPrimitives.jsx` — before creating any new UI component.

---

## 1. Actions & Controls (`src/components/ui/core.jsx`, `RefreshButton.jsx`)

| Component | Import | Variants / Sizes | Key Props & Behavior | Anti-Patterns |
|---|---|---|---|---|
| `Button` | `@/components/ui` | Variants: `primary`, `secondary`, `outline`, `sakura-outline`, `soft`, `ghost`, `link`, `success`, `confirm`, `warning`, `neutral`, `danger`, `danger-soft`<br>Sizes: `xs` (`28px`), `sm` (`32px`), `md` (`40px` default), `lg` (`48px`) | Props: `as`, `loading`, `disabled`, `wrap`, `icon`, `iconRight`, `type='button'`. Sets `data-solid-surface` so nested `CountBadge` inverts to high-contrast white. | Raw `<button>` styled to look like CTA buttons; custom button heights on toolbar rows. |
| `IconButton` | `@/components/ui` | Variants: `ghost`, `soft`, `outline`<br>Sizes: `xs` (`28px`), `sm` (`32px`), `md` (`36px`), `lg` (`44px`); `shape`: `circle` \| `rounded`; `loading`, `nativeTitle` | Requires `label` (`aria-label` + optional `title`). Supports `badge` slot (`CountBadge` / `HeaderIconBadge`). Set `nativeTitle={false}` when wrapping inside portaled `Tooltip`. | Unlabeled `<button><Icon /></button>`; missing `type="button"`. |
| `RefreshButton` | `@/components/ui` | `tone`: `sakura` \| `neutral`; `size`: `sm` \| `md` | Props: `onRefresh`, `refreshing`, `iconOnly`, `tooltip`. Built-in spin (`rp-refresh-spin`). | Hand-rolled refresh icons without spin or busy lock. |
| `IconActionButton` / `RowActions` (`AdminIconAction`, `AdminRowActions`) | `@/components/ui` (`RowActions.jsx`) · `AdminPrimitives.jsx` | `kind`: `view` \| `edit` \| `propose` \| `submit` \| `resubmit` \| `feedback` \| `history` \| `copy` \| `source` \| `more` \| `delete` \| `openWorkspace` \| `lock` \| `unlock` \| `archive` \| `restore`<br>`tone`: `neutral` \| `brand` \| `danger` \| `success` \| `warning`; `size`: `xs` \| `sm` \| `md` | Icon-only table row actions backed by shared `IconButton` (`nativeTitle={false}`) + portaled `Tooltip` (`side="top"`), automatic `e.stopPropagation()`, and loading spinner state. Standard tooltips: `Xem chi tiết`, `Chỉnh sửa`, `Đề xuất chỉnh sửa`, `Gửi duyệt`, `Xóa`, `Xem đề thi gốc`. `AdminIconAction` & `AdminRowActions` delegate directly to `@/components/ui`. | Mixing text buttons and icon buttons inside `DataTable` action cells; using native `title` instead of portaled `Tooltip`. |

---

## 2. Form Inputs & Selection (`core.jsx`, `FloatingField.jsx`, `CalendarDateRangePicker.jsx`)

| Component | Import | Sizes & Modes | Key Props & Behavior | Anti-Patterns |
|---|---|---|---|---|
| `Field` | `@/components/ui` | `outlined` optional floating label | Props: `label`, `hint`, `error`, `required` (auto renders red `<span className="text-rp-danger">*</span>`). Provides context to nested inputs. | Black/unstyled `*` inside labels; manual error paragraph styling drift. |
| `Input` / `NumberInput` / `SearchInput` | `@/components/ui` | Standard `h-10` (`40px`); `fitContent` supported on `SearchInput` (`inline-grid`) | Props: `invalid`, `icon`, `clearable` (`SearchInput` `onClear`), `deferComposition = true` (defers Japanese/IME composition commits until `compositionend` so Kana->Kanji conversion never fires premature searches or corrupts candidates), native props spread (`...rest`). Shares `.rp-control` focus border & danger ring. | Unstyled `<input className="...">` with custom focus border/height; hardcoded `h-12` in filter bars. |
| `Textarea` | `@/components/ui` | Standard multi-line | Props: `invalid`, `rows`, `outlined` floating integration. | Inconsistent border/error states. |
| `CustomSelect` / `Select` / `StatusDotListbox` | `@/components/ui` | `size`: `sm` \| `md`; `fitContent` | ARIA `combobox` + Portaled `listbox` (`ArrowUp/Down`, `Home/End`, `Enter`, `Space`, `Escape`), collision flip, `Check` indicator, option `dotClass`/`count`. `Select` defaults to `CustomSelect` (`native` disabled unless legacy). | Native `<select>` elements in pages/modals; clipped dropdown inside overflow cards. |
| `DatePicker` / `DateRangePicker` / `DateInput` / `TimeInput` | `@/components/ui` | `h-10` (`40px`) standard; `TimeInput` `fitContent` | Calendar popovers + custom 24h Portaled `TimeInput` (`data-rp-floating-portal="true"`). Uses `Asia/Ho_Chi_Minh`. | Raw `<input type="time">` (use `TimeInput`); unformatted date strings. |
| `Checkbox` / `Radio` / `Switch` / `WeekdayPicker` | `@/components/ui` | Native inputs + `.rp-check` / `.rp-radio` / `.rp-switch` tokens | Animated tick (`rp-check-draw`), `Switch` centered on `Oy` without top nudge, `WeekdayPicker` multi-select chips (`aria-pressed`, `data-selected`). | Custom `accent-[#...]` browser checkboxes; manual day toggle arrays with missing ARIA. |

---

## 3. Navigation, Toolbars & Layout (`navigation.jsx`, `UnifiedToolbar.jsx`, `layout.jsx`)

| Component | Import | Variants & Sizes | Key Props & Behavior | Anti-Patterns |
|---|---|---|---|---|
| `UnifiedToolbar` (`AdminToolbar`, `FilterToolbar`) | `@/components/ui` / `AdminPrimitives.jsx` | `surface`: `card` \| `subtle` \| `none` | Props: `tabs`, `left`, `summary` (`{ count, totalCount, label, loading }` neutral `bg-rp-bg-2` `tabular-nums` pill — renders `"…"` when loading), `search`, `filters`, `refresh`, `actions`, `divider`. Enforces `40px` height on all child controls (`rp-unified-toolbar`). Hide toolbar when dataset is empty. | Double cards for toolbar + tabs; mixing 32px and 44px controls in one toolbar row; keeping filter bar when source list is 0 items; passing red `CountBadge` for record totals. |
| `Tabs` / `SegmentedControl` | `@/components/ui` | `variant`: `pill` \| `line`<br>`size`: `xs` \| `sm` \| `md` \| `lg`<br>`tone`: `default` \| `segmented` | Hardware-accelerated sliding active pill (`translate3d`), arrow/Home/End keyboard nav, optional `tab.count` (`CountBadge` red). | Hand-rolled tab underlines/pills without keyboard `role="tablist"`. |
| `Breadcrumb` | `@/components/ui` | — | Synced with `ROLE_NAV` in `AppShell.jsx`. | Duplicating page breadcrumb manually inside content headers. |
| `PageContainer` / `AdminWorkspace` | `@/components/ui` / `AdminPrimitives.jsx` | `width`: `default` \| `wide` \| `reading`<br>`density`: `compact` \| `comfortable` \| `spacious`<br>`AdminWorkspace viewportLocked` | Standardized gutters (`--rp-space-page-x/y`), container query root (`rp-cq`). Management data-listing pages MUST use `AdminWorkspace viewportLocked`. | Arbitrary outer `px-*`/`max-w-*` wrappers breaking gutter alignment. |
| `FluidGrid` / `DashboardGrid` / `ResponsiveSection` / `AdaptiveCard` / `ResponsiveStack` / `DataPanel` | `@/components/ui` | Density-aware | Responsive column grids and section wrappers respecting `data-density`. | Hardcoded desktop-only fixed grid column counts (`grid-cols-4` without mobile breakpoint). |
| `Collapsible` | `@/components/ui` | — | CSS `grid-template-rows: 0fr ↔ 1fr` (`240ms`/`200ms`), keeps collapsed children mounted + `inert`. | Conditional `{open && <div />}` or `max-h` transition hacks on disclosure toggles. |

---

## 4. Data Presentation & Tables (`data.jsx`, `Pagination.jsx`, `tableLayout.js`, `AdminPrimitives.jsx`)

| Component | Import | Options | Key Props & Behavior | Anti-Patterns |
|---|---|---|---|---|
| `DataTable` / `AdminDataTable` | `@/components/ui` / `AdminPrimitives.jsx` | `density`: `compact` \| `comfortable`<br>`fillHeight`, `stickyHeader` | Uses `computeAdaptiveColumnPlan` (`tableLayout.js`: `Fixed First \| Adaptive Middle \| Fixed Last Actions` with uncapped primary/action slots for multi-icon columns), `col.header ?? col.label` translated header fallback, `actionsHeader` (defaults to `Thao tác` when `rowActions` is set), client & server pagination (`10/20/50/100`), `resetPageKey`, sorting (`aria-sort`), loading/empty/error states. | Raw `<table>` for standard entity CRUD lists; putting `overflow-hidden` directly around `thead` (breaks sticky); arbitrary equal-width columns; unlabelled columns with missing headers. |
| `Pagination` | `@/components/ui` | `variant`: `neutral` \| `brand` | Smart page range (`paginationLogic.js`), size selector, zero footer when single page unless `alwaysShowPagination`. | Manual Prev/Next links or showing `"1–0 / 0"`. |
| `WeeklyScheduleDisplay` & `ProposalDetailedScheduleCard` | `@/features/scheduling/components/` | `variant`: `compact` \| `detailed` \| `weekly-grouped` | Groups repeating weekly slots via `groupWeeklyScheduleByDayPattern`, renders internal `.rp-neutral-scroll` body on long multi-week schedules (`ProposalDetailedScheduleCard`). | Repeating per-screen day-time formatting logic or unbounded tall drawers. |
| `CohortDetailModal` & `CohortDetailDrawer` & `CohortDiscoveryCard` | `@/features/cohorts/components/` | Modal modes: `discovery` \| `learner-enrolled` \| `mentor`<br>Drawer: `surface="clean"` | Canonical class detail & card layout (Learner My Courses: 1 column, 2 at container 760px, 3 at 1200px; shared `CohortLevelAndOccupancyBar`, `AdminLearnerProfileModal` `audience='mentor'|'admin'`). Workspace headers omit class badges; enrolled cards use contextual badge visibility. | Forking separate class cards or duplicating learner PII views without `audience` separation. |
| `CohortHeaderFacts` | `@/features/cohorts/components/CohortHeaderFacts.jsx` | `mentorName`, `levelCode` | Shared plain-text teacher/level row beneath class detail drawer/modal titles. Detail KPI grids use actual rendered count and drawer container width; zero holds have no KPI node. | Level badges in detail titles, zero-hold placeholders, projected wording for an opened class. |
| `EnrollmentCapacityCell` & `OccupancyProgressBar` | `@/features/cohorts/components/OccupancyProgressBar.jsx` | Confirmed count, class capacity snapshot, valid hold count | Admin and Mentor tables share confirmed enrollment, conditional warning hold badge, and seat progress. Progress is segmented for capacities 1–4 and continuous above 4; holds never fill the progress bar. | Fixed four-seat UI, counting holds as confirmed learners, or showing zero-hold badges. |
| `AttendanceStatusBadge` | `@/features/cohorts/components/AttendanceStatusBadge.jsx` | `status`: `Present` \| `Absent` \| `Unmarked` \| `AwaitingSupplement` \| legacy `ExcusedAbsent`/`Late` | Canonical attendance result badge (see `STATUS_COLOR_MATRIX.md` §2.4.1); unknown/upcoming renders `—`. Shared by Mentor Attendance tab and Learner attendance history. | Per-screen attendance tone maps, red badges for "Chưa điểm danh", treating unmarked as absent. |
| `AttendanceChoice` | `@/features/cohorts/components/AttendanceChoice.jsx` | `value` (`Present`/`Absent`/`null`), `onChange`, `disabled`, `learnerName`, `className` | Two-option radiogroup rendered only in editable rows of Attendance Mode; nothing pre-selected; selected state eases colour/border only (`rp-attendance-option`); pass `rp-attendance-reveal` for the one-time entrance. | Dropdowns for two options, a third "Chưa điểm danh" choice, bulk auto-select, separate modal/table duplicating the roster. |
| Expandable column (`.rp-expand-col`) | `src/styles/design-system.css` + any `DataTable` column | `preferredWidth: '0%'`, `minWidth: '0px'`, `maxWidth: 'none'`, `className`/`headerClassName: 'px-0!'`, header & cell wrapped in `<div className="rp-expand-col" data-open>` | Keeps one stable table while a column opens/closes smoothly (Mentor Attendance Mode). Collapsed wrapper is `inert` + `aria-hidden`. | Conditional column arrays that remount the table, a second table, `transition-all`, scaling the table. |
| Meeting Room lifecycle UI (`MentorLeaveMenu`, `EndSessionDialog`, `SessionEndedScreen`) | `src/pages/shared/MeetingRoom.jsx` | — | Dark leave menu (`rp-meeting-menu`): `Rời phòng` vs `Kết thúc buổi học` (Mentor of a class session only). End always goes through the shared `Modal` (Sakura when attendance is complete, amber reminder with `Điểm danh ngay` otherwise) and the existing end API. Completion screen replaces any disconnect/retry UI after an official end. | Native `confirm`, ending on first click, re-join of an ended room, a second lifecycle path. |
| `ParticipationProgressCell` | `@/features/cohorts/components/ParticipationProgressCell.jsx` | `attended`, `total`, `percent` (from `computeParticipationProgress`) | Single "Số buổi tham gia" cell: `x/y buổi` + `%` row above a shared `ProgressBar` (Sakura, green at 100%). | Separate count and progress columns, KPI cards, attendance scores, hardcoded totals. |

### Feature components — competency & in-class quiz (reuse, do not fork)

| Component | Location | Use |
|---|---|---|
| `CompetencyProfileView` (+ `BaselinePanel`, `InClassPanel`, `ProgressPanel`) | `src/features/competency/components/` | One profile for Mentor and Learner (3 tabs); `role` only hides Mentor-only support data. |
| `SummaryCard`, `MetricTile`, `SectionCard`, `DeltaValue`, `PhaseBar`, `InfoHint` | `src/features/competency/components/CompetencyParts.jsx` | Competency summary cards / deltas; built on `Card`, `ProgressBar`, `Tooltip`. |
| `HomeworkScoreChart`, `SkillTrendChart` | `src/features/competency/components/` | SVG charts using `chartPalette.js` (`CHART_PALETTE`); never hardcode series colors. |
| `HomeworkRecordModal` | `src/features/competency/components/` | Read-only homework detail (`Modal variant="info"`). |
| `AssessmentAttemptForm` | `src/features/placement/components/` | Shared timed attempt runner for Placement, course final assessment and class quizzes. |
| `ClassQuizPanel`, `MentorQuizBoard`, `QuizComposerModal`, `LearnerQuizList`, `QuizResultView` | `src/features/class-quiz/components/` | "Bài kiểm tra" sub-tab of every homework placement (`hwTab=quiz`). |
| `StarRatingInput` | `src/components/ui/RatingStars.jsx` | Interactive 1–5 star radio group (hover, click, Arrow/Home/End); read-only display stays `RatingStars`. |
| `MentorReviewModal` | `src/features/cohorts/components/` | The one "Đánh giá Giáo viên" modal (Class Workspace review tab and "Lớp của tôi" ClassCard CTA). |
| `TeacherFeedbackCard` | `src/features/cohorts/components/` | "Nhận xét của Giáo viên" summary card + read-only list modal of published homework feedback (scores 0–100 shown /10). |
| `RetakeSupportPanel`, `RetakeSupportToggle`, `CriterionTile`, `RequestSummary` | `src/features/cohorts/components/RetakeSupportPanel.jsx` | Progressive-disclosure JLPT retake support (Learner) and the shared criteria tiles reused by the Admin console. |
| `RetakePlanModal` | `src/features/cohorts/components/` | Mentor "Kế hoạch ôn lại" structured form for an approved request. |
| `MentorKpiWorkspace` | `src/features/mentor-kpi/components/` | One Chấm công & KPI dashboard for a Mentor (Mentor page and Admin › Giáo viên detail); filters in the URL. |
| `PlacementResultView`, `PlacementComparisonView` | `src/features/placement/components/` | Placement workspace: one attempt's result (graded scope only) and Lần 1 vs Lần 2 comparison; data from `placementResultModel.js`. |
| `ExamSkillRadar` (`chartOnly`, distinct level colours, common axes in compare) | `src/features/mock-test/components/` | The one skill radar: 3+ graded skills → radar, 1–2 → bars, none → empty; "Chưa đánh giá" never plotted as 0%. |
| `TeachingDonutCard`, `RatingCard`, `HomeworkCard`, `ResponseCard`, `KpiChartCard`, `KpiStatusBadge` | `src/features/mentor-kpi/components/KpiChartCards.jsx` | KPI chart cards; values/targets/status come only from the Backend aggregate. |

### Approved Special-Purpose Native Tables

Use `DataTable` for ordinary entity management lists. A native semantic `<table>` is approved only for the following reviewed, purpose-specific layouts; keep column headers scoped and provide a bounded horizontal-scroll region where the content requires it.

| File | Component | Count | Approved purpose |
|---|---|---|---|
| `src/features/mock-test/components/ExamSkillRadar.jsx` | `ExamSkillRadar` | 1 | Skill score comparison matrix. |
| `src/features/scheduling/components/ExpandableRegistrationTable.jsx` | `ExpandableRegistrationTable` | 1 | Expandable registration planner with nested weekly patterns and occurrence details. |
| `src/pages/admin/AdminContentReview.jsx` | `DetailPanel` | 1 | Database-versus-import field-diff preview. |
| `src/pages/admin/AdminMentorGroupPolicy.jsx` | `AdminMentorGroupPolicy` | 1 | JLPT-level by session-count tuition comparison matrix. |
| `src/pages/content-author/ContentImportPreviewPage.jsx` | `DiffModal`, `ContentImportPreviewPage` | 2 | Import-row and field-diff previews with row-level review actions. |
| `src/pages/content-author/WorkbookPreview.jsx` | `SheetGrid` | 1 | Spreadsheet-like preview with sticky row and column headers. |
| `src/pages/learner/StudyPlans.jsx` | `StudyPlans` | 1 | Plan-feature comparison matrix. |
| `src/features/competency/components/BaselinePanel.jsx` | `BaselinePanel` | 1 | Pre-course skill result matrix (skill · correct rate bar · questions · level · comment), shared by Mentor and Learner competency profiles. |
| `src/pages/mentor/MentorProposalHistory.jsx` | `MentorProposalHistory` | 1 | Proposal history with a separate responsive mobile-card presentation. |

The UI Governance checker verifies the exact table count and owning component for these nine reviewed exceptions. Any additional table in one of these files is unreviewed. New native tables remain warnings (or strict-mode failures) until their purpose and scope are documented here. Static AST recognition does not verify keyboard behavior, responsive appearance, computed styles, or screen-reader output; those still require browser QA.

---

## 5. Badges, Feedback & Data States (`CountBadge.jsx`, `SidebarBadge.jsx`, `overlay.jsx`, `states.jsx`, `SmartDataBoundary.jsx`)

| Component | Import | Variants / Sizes | Key Props & Behavior | Anti-Patterns |
|---|---|---|---|---|
| `Badge` | `@/components/ui` | `tone`: `success` \| `warning` \| `danger` \| `info` \| `brand` \| `neutral` \| `orange` (performance band only)<br>`size`: `sm` \| `md` | Inline status/tag badge with optional icon (`icon={false}` for JLPT code tags). Not for numeric notification dots. | Hardcoded Tailwind pastel colors (`bg-pink-100 text-pink-700`) instead of semantic tokens. |
| `ProgressBar` | `@/components/ui` | `tone`: `brand` \| `success` \| `warning` \| `orange` \| `danger` \| `info` \| `neutral`; `size`: `sm` \| `md` \| `lg` | Receives an authoritative value and label; explicit semantic tone map. Unknown tones report in development and fall back to neutral. Pair with `resolveMetricPresentation` for performance, completion, capacity, or quota metrics. | Treating missing data as `0`, or coloring occupancy as test performance. |
| `StatusBadge` (`AdminStatusBadge`) / `RoleBadge` / `ClassStatusBadge` | `AdminPrimitives.jsx` / `ClassStatusBadge.jsx` | 7 tones including `orange` + dot (`withDot = true`) | Business state comes from `resolveClassStatusPresentation`. `management` shows Recruiting/info, Full/warning, Open/brand, Completed/success. `learner-enrolled` maps Full to Recruiting and hides Open. Internal phases are not badge states; management filters use `displayId`. | Local `function StatusPill` copies, page-local lifecycle mapping, or deriving access from badge visibility. |
| `CountBadge` / `SidebarBadge` / `HeaderIconBadge` | `@/components/ui` | `CountBadge` sizes: `xs` (`16px`), `sm` (`18px`), `md` (`20px`); `tone`: `auto` \| `danger` \| `inverse` \| `light` \| `neutral` | Uses `.rp-count-badge` optical `Ox/Oy` centering (`text-box-trim` + proportional lining nums), `#D63F30` red/white (no white border on light UI, white inversion on `[data-solid-surface]`). `SidebarBadge` adds finite 2-beat pop on real increments and hides `0`. | Using `<Badge>` for circular counter numbers; white borders on light-surface red notification dots; infinite `animate-pulse`/`bounce` counters. |
| `Modal` / `SideDrawer` / `Drawer` / `AlertDialog` (`ConfirmDialog`) | `@/components/ui` | `Modal` sizes: `sm` (`420px`), `md`, `lg`, `wizard`, `xl`, `2xl`, `3xl`; `surface`: `clean` \| `white`; `variant` (purpose, preferred — see "Modal background by purpose"): `form` \| `confirm` \| `info` \| `list` \| `detail` \| `workspace`<br>`Drawer` sizes: `sm`, `md`, `lg`, `xl`, `2xl` | Focus trap (`useFocusTrap`), Escape, exit transition (`useExitPresence`), fixed header/footer, `.rp-neutral-scroll` body, mobile bottom sheet on `Modal`. Compose drawer contents with `DrawerHeader` + `DrawerBody` + `DrawerFooter` + `OverlayCard` + `OverlayCardHeader`. | Custom `fixed inset-0` overlay divs (except intentional celebration/widget scenes); bloated modal padding (`p-6/p-8` on compact confirms); missing dirty/busy guard. |
| `Popover` / `FilterPopover` / `Tooltip` | `@/components/ui` | `align`: `start` \| `end`; `side`: `top` \| `bottom` | Portal-positioned, ignores clicks inside `[data-rp-floating-portal="true"]` (nested `TimeInput`/`CustomSelect`), accessible ARIA triggers. | Inline unportaled menus clipped inside cards/tables. |
| `SmartDataBoundary` / `DataRefreshBoundary` / `QueryState` / `ContextualEmptyState` / `ContextualErrorState` | `@/components/ui` | Built-in `context`: `groupLearning`, `cohort`, `data`, etc. | Unified handler for initial loading, background refresh (`RefreshingIndicator`), empty vs filtered empty, error retry, forbidden (`403`). | Showing fake `0` metrics while loading, treating `500`/`403` as empty state, or showing large empty card above an interactive calendar. |
| `notify` / `confirmAction` / `Banner` / `SakuraLoader` / `SakuraSpinner` | `@/components/ui` | `Banner` tones: `info` \| `success` \| `warning` \| `danger` | `SakuraToast` rendered via `FeedbackProvider` with automatic `translateText` & icon glyph. | `window.alert` / `window.confirm` dialogs or raw unstyled toast calls. |

### Modal background by purpose (`Modal variant`)

Choose the variant from what the dialog is for; never restyle a body per screen. Omitting `variant` keeps the legacy `surface` behaviour (backward compatible).

| Purpose | `variant` | Body | Content container |
| --- | --- | --- | --- |
| Create / edit / register (multi-field) | `form` | Neutral (`--rp-overlay-body-bg`) | The Modal wraps the whole form in ONE white `rp-overlay-card`. Optional groups (e.g. "Thêm câu ví dụ") expand inside the same card — no nested cream/white boxes. |
| Confirm an action (delete, cancel, submit, approve, leave) | `confirm` | White | None: icon, text, an optional reason field and actions sit directly on white. `AlertDialog` / `confirmAction` already follow this. |
| Short information / notice / unlock guide | `info` | White | None. Keep existing animation; no decorative sections. |
| List / history / day agenda / picker list | `list` | White | Shared `DataTable` or list; a neutral tint only for table header/toolbar. Never one card per row. |
| Complex detail (class, profile, request, plan, result) | `detail` | Neutral | White `OverlayCard`s only per real business group — never one card per field, never card-in-card. |
| Wizard / multi-step | `form` per step, or `detail` | Neutral | One content region per step; stepper goes in `subheader`. |
| Fullscreen editor / workspace / preview | `workspace` (or legacy props) | Neutral | Regions as the tool needs; do not force the form card (e.g. `AdminPlanEditModal`, content-author editors, `AttachmentPreviewModal`). |

A very short form (one or two fields) may use `info` / `confirm` (white, no card). Do not pass `variant="form"` when the children already render their own `OverlayCard` (it would nest cards) — use `detail` instead.

---

## 6. Media, Identity & Illustrations (`UserAvatar.jsx`, `SakuraIcons.js`, `StudyIllustrations.jsx`, `WebClayIcon.jsx`)

| Component | Import | Variants / Sizes | Key Props & Behavior | Anti-Patterns |
|---|---|---|---|---|
| `UserAvatar` (`Avatar`) | `@/components/ui` | Pixel `size` (`20`, `22`, `32`, `40`, etc.) | Safe fallback initials (`getAvatarInitials`), normalized URL, loading skeleton pulse while loading without URL. | Raw `<img>` without broken-image fallback or circular frame. |
| `FeatureIcon` / `StudyIllustration` / `WebClayIcon` / `HaruMascot` / `CelebrationScene` | `@/components/ui` · `@/features/landing/components/` · `@/features/learner-ui/` | `StudyIllustration`: `sm` (`40`), `md` (`72`), `lg` (`120`) | Consistent 2D tinted feature tiles (`FEATURE_TONES`) and 3D Sakura clay illustrations. | Mixing random emojis (`🎉`, `🔥`) or drop-shadowed Lucide icons as "3D illustrations". |

## 7. Feature Surfaces With a Single Owner

| Surface | Import | Consumers | Rule |
|---|---|---|---|
| `CohortHomeworkPanel` (homework, all roles) | `@/features/homework/components/CohortHomeworkPanel.jsx` | Mentor Class Workspace › Bài tập, Sidebar › Bài tập & chấm điểm, Learner Sidebar › Bài tập về nhà, Learner Class Workspace › Bài tập, Admin monitor | Placements pass a different `items` scope only. Mentor/Admin → `MentorHomeworkBoard` (DataTable grouped per giao bài → detail Drawer: info row, submission DataTable with a one-line "Bài làm" cell, ONE sticky footer CTA "Chấm bài (n)" / "Xem kết quả"; no per-row grading buttons) → full-page `HomeworkGradingWorkspace` at `/mentor-homework/cohorts/:cohortId/assignments/:assignmentId/grading?learner=&from=` (queue = submitted learners only, pending first; graded ones read-only until "Sửa kết quả"; auto-advance after publish; Mentor/Admin filters act on the giao bài: Đang mở · Đã hết hạn · Đã hoàn thành + "Cần chấm" queue); Learner → `LearnerHomeworkList` (card grid by container width 1 / 2 / 3 columns, full-height cards with aligned footers; graded footer = "Xem chi tiết" left + Sakura score right, other statuses show only their CTA). Submission rendering is `HomeworkSubmissionView` (`fileDisplay="viewer"` multi-file switcher + inline image/PDF viewer for grading; `fileDisplay="list"` compact file rows that open the preview only on Xem); private files (đề bài, đáp án, bài làm) render through `HomeworkFileList` on the shared `AttachmentItemRow` + one `AttachmentPreviewModal`; status/format mapping lives in `homeworkModel.js`. Do not fork a second homework list or grading form per page. `FileUpload` has a backward-compatible `compact` (single-row zone) + `onPaste` variant used by homework forms; default rendering is unchanged. |
| `ApprovedBankPage` + `ManualContentForm` (`ContentForm`, `ContentPreviewPanel`) + `useAuthorSessionDraft` | `@/pages/content-author/ApprovedBankPage.jsx` · `@/features/content-author/components/ManualContentForm.jsx` · `@/features/content-author/hooks/useAuthorSessionDraft.js` | Vocabulary, Kanji, Grammar, LessonCMS | Single unified `DataTable` (`/api/content-author/manual/unified/{type}/search`, canonical dedup by `EntityId`/`TargetEntityId`), neutral `UnifiedToolbar.summary` + `FilterPopover` (Scope/Status/Level/Skill/Sort), icon-only `RowActions`, ONE in-place `Modal` switching Detail ↔ Create/Edit/Propose/Preview (fixed header/footer + white form card, zero `Drawer`), and per-user session autosave (`rp.author.temp.<userId>.<scope>`). |
| `PassageLibraryWorkspace` & `QuestionBank` | `@/features/content-author/components/PassageLibraryWorkspace.jsx` · `@/pages/content-author/QuestionBank.jsx` | `ReadingPassagesPage`, `ListeningPassagesPage`, `QuestionBank` | Skill-filtered Reading / Listening passages and canonical Questions (`UnifiedToolbar.summary`, IME debounced search, `DataTable` with `RowActions`, `Modal variant="detail"` + standalone Create `Modal` submitting via `saveAndSubmitExamV2`, zero `Drawer`). |
| `ExamWorkspace` & `AuthorDashboard` & `AuthorImportHistory` | `@/features/content-author/components/ExamWorkspace.jsx` · `@/pages/content-author/` | `PracticeSetsPage`, `ExamBuilder`, `AuthorDashboard`, `AuthorImportHistory`, `CMSStudio` | Unified `Modal` (`detail`/`form`, bounded sizes without `fullscreen` or stacked child modals — `ExamWorkspace` swaps `picker` & embedded `SkillQuestionEditor` `compose` views inside the same Modal), `RowActions` only in rows, and `useAuthorSessionDraft` + direct transactional submission. |
