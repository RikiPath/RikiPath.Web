# Semantic Status Color Matrix (`RikiPath.Web`)

**Mandatory Rule:** Color MUST be derived from an explicit domain status code / enum — **never** by string-matching display labels, and **never** by substituting one state domain (e.g., payment, entitlement, notification read state) for another.

---

## 1. Six Independent State Dimensions

Never merge or conflate these distinct fields:
1. **Class presentation (`StudyCohort.Status` + actual enrollment closure / workspace flags); internal phases are separate**
2. **Mentor Schedule & Teaching Proposal Workflow (`Availability` / `MentorTeachingProposal.Status`)**
3. **Learner Enrollment & Seat Hold (`StudyCourse.Status`)**
4. **Payment / Order (`PaymentStatus` / `PaymentState`)**
5. **Feature Entitlement / Gate (`StudyAccess` / `resolveFeatureLock`)**
6. **Learning Progress (`Lesson` / `Roadmap` completion & attendance)**

---

## 2. Canonical Status Mapping Tables

### 2.1 Semantic Tone Tokens (`tokens.css` & `AdminPrimitives.jsx`)

| Semantic Tone | `StatusBadge` / `Badge` Meaning | Text Token | Background Token | Border Token | Dot Token |
|---|---|---|---|---|---|
| `success` | Approved, Completed, Enrolled, Present, Usable | `--color-rp-success` (`#0D7A42`) | `#ECF8F0` | `#BBE5C8` | `#16A34A` |
| `warning` | Pending Review, Changes Requested (or Orange), Seat Hold, Live / In Progress | `--color-rp-warning` (`#8C4D0C`) | `#FFF9EB` | `#F5DC9C` | `#D97706` / `#E4A020` |
| `danger` | Rejected, Cancelled, Conflict, Expired, Failed, Error | `--color-rp-danger` (`#C22A2A`) | `#FEF1F1` | `#F3C4C4` | `#DC2626` / `#DC3545` |
| `info` | Recruiting / Opened Notice, Rescheduled / Informational | `--color-rp-info` (`#2563A6`) | `#EAF5FF` | `#BFDEFA` | `#2563A6` |
| `brand` | JLPT Level pill (`N5`–`N1`), Current Roadmap Step, Sakura Highlight | `--color-rp-brand-strong` (`#B53D5C`) | `#FFF4F7` | `#FCEAEF` / `#F2CCD7` | `#E05A7A` |
| `neutral` | Not Started, Closed Enrollment, Withdrawn, Locked, Disabled | `--color-rp-text-2` (`#5F5559`) | `#F5F2F3` | `#E8E8ED` | `#776C70` / `#8B8B97` |

### 2.2 Class Lifecycle (`teachingLifecycleModel.js` & `ClassStatusBadge.jsx`)

**Decision 2026-12-04 supersedes the previous `Chờ mở lớp` / `Lớp đang mở` class-badge rules.**
`resolveClassStatusPresentation` is the single business-state presentation source for confirmed operational classes. Role-specific badge
visibility is owned by `resolveContextualClassBadge`; hiding a badge never changes lifecycle or access.
Pending, declined, or cancelled teacher assignment offers (`Status == "Draft"`) are managed exclusively in
Admin `/admin/cohorts/create/` and Mentor `/mentor/cohort-invitations/` (`INVITATION_STATUS_META`), never in operational class lists.
When a Mentor accepts an invitation, the class transitions directly to `Published` (`Đang tuyển sinh`).
Operational class priority: `Completed` → `Cancelled` → `Upcoming` / `Teaching` (open workspace before vs. after first session starts) → `Full` → `Recruiting`.

| Lifecycle ID | Label (VI) | `StatusBadge` Tone (Current Code) | Context Rules |
|---|---|---|---|
| `Recruiting` | `Đang tuyển sinh` | `info` | Management & Discovery (`teachingLifecycleModel`, `cohortCardModel`). |
| `Full` | `Đã đủ sĩ số` | `warning` | Recruitment phase reached `capacity`; still pre-start until enrollment closes. |
| `Upcoming` | `Sắp khai giảng` | `warning` | Open workspace with confirmed enrollment before the first valid session starts. |
| `Teaching` | `Đang giảng dạy` | `brand` | Open workspace once teaching has started (live session, completed session, or first session started). |
| `Completed` | `Đã hoàn thành` | `success` | Verified Backend course completion. |
| `Cancelled` | `Đã hủy lớp` | `danger` | Confirmed class cancelled (`Status == "Cancelled"`). |

**Role-based visibility:**

| Context | Recruiting / Full | Upcoming / Teaching | Completed | Cancelled |
|---|---|---|---|---|
| Mentor/Admin management tables, drawers, filters and dashboards | Separate Recruiting/info and Full/warning | Separate Upcoming/warning and Teaching/brand | Completed/success | Cancelled/danger |
| Learner discovery cards (`cohortCardModel`) | `Đang tuyển sinh`/info and `Đã đủ sĩ số`/warning | — | — | — |
| Learner enrolled class card (`learner-enrolled`) | `Đang tuyển sinh`/info (`Recruiting` & `Full`) | No class badge (keep `Recruiting`/`Upcoming`/`Teaching` pill omitted) | `Đã hoàn thành`/success | `Đã hủy lớp`/danger |

Learner `/my-courses/`: before workspace opening, show neutral `Đang chờ chốt lớp` left and `Xem chi tiết`
right; hide course progress. Once open, show actual teaching progress and `Mở không gian lớp`, with no
session badges, reminders, or direct meeting shortcut on the outer class card. Sessions remain inside
the workspace. Completed cards keep `Mở không gian lớp` for review and use a green completion bar;
teaching completion never implies homework completion or full learner attendance. Preserve current
white surfaces, shadows and responsive card sizing. Payment/hold badges remain a separate domain.

`Draft` and `Transferred` records are excluded from operational class tables/drawers/filters (`resolveClassStatusPresentation` returns `null`).
Do not show a class badge in the Mentor/Learner workspace header. Management drawers retain the class badge.

Group class session status (decision 2026-11-29, supersedes the former `Sắp diễn ra` / `Đang diễn ra` pair) is
independent and comes only from the Backend lifecycle: `notStarted` → Chưa đến lịch / neutral; `live` (lifecycle
`InProgress`, opened by the system) → **Đang mở** / brand (Sakura; calendar tone `workLive`); `completed` → Đã hoàn
thành / success; `cancelled` → Đã hủy / danger; `rescheduled` → Đã đổi lịch / info. A class session with a known
lifecycle is never promoted by the device clock (no `Sắp diễn ra`, no overdue state). At most one session per class is
`Đang mở`. Opening a session never changes the class badge (`Lớp đang mở`). Session cards follow the badge with the
same emphasis: `Đang mở` → Sakura pastel background + Sakura border + Sakura dot; `Đã hoàn thành` → success pastel
background + success border + green dot; `Chưa đến lịch` → white card, neutral border, gray badge. Consultation bookings keep their own
statuses and are not affected.

### 2.3 Mentor Proposals & Calendar Schedule (`proposalValidation.js` & `calendarGeometry.js`)

| Domain State | Code / Key | Canonical Color / Tone | Source Registry |
|---|---|---|---|
| Local Unsubmitted Selection | `Draft` / `selected` | Light Green `#22C55E` (`#F3FEF6` dashed `#4ADE80`) | `PROPOSAL_STATUS_META.Draft` / `CALENDAR_TONES.selected` |
| Waiting Admin Approval | `PendingReview` / `pending` | Amber `#E4A020` (`warning`) | `PROPOSAL_STATUS_META.PendingReview` / `CALENDAR_TONES.pending` |
| Revision Needed | `ChangesRequested` / `needsRevision` | Orange `#EA580C` (`#FFF7ED` `#FDBA74`) | `PROPOSAL_STATUS_META.ChangesRequested` / `CALENDAR_TONES.needsRevision` |
| Approved by Admin (Unassigned / Ready) | `Approved` / `approved` | Green `#16A34A` (`success`); distinct from scheduled class events | `PROPOSAL_STATUS_META.Approved` / `CALENDAR_TONES.approved` |
| Opened Cohort from Proposal | `OpenedClass` | Sky Blue `#2563EB` (`info`) | `PROPOSAL_STATUS_META.OpenedClass` |
| Assigned Group Session | `session` / `booked` | Sakura `#CE476D` (`session` event category); not an approval or completion signal | `CALENDAR_TONES.session` / `CALENDAR_TONES.booked` |
| Rejected / Schedule Conflict | `Rejected` / `conflict` | Red `#DC3545` (`danger`) | `PROPOSAL_STATUS_META.Rejected` / `CALENDAR_TONES.conflict` |
| Withdrawn / Cancelled | `Withdrawn` / `cancelled` | Neutral Slate `#8B8B97` (`neutral`) in Proposal pills; `workCancelled` Red `#DC2626` on work calendar | `proposalValidation.js` / `calendarGeometry.js` |

### 2.4 Enrollment, Payment, Entitlement & Learning Progress

| Domain | Status / State | Tone | UI Copy Example |
|---|---|---|---|
| Enrollment (`cohortCardModel`) | `Enrolled` | `success` | `Đã đăng ký` |
| Payment (`cohortCardModel`) | `PendingPayment` / `AwaitingPayment` | `warning` | `Chờ thanh toán` + `HoldCountdown` |
| Payment (`AdminPaymentsWorkspace`) | `Paid` / `PaidUnderReview` / `Failed` / `Expired` / `Refunded` | `success` / `warning` / `danger` / `neutral` / `info` | Never show gateway secrets; use explicit localized labels |
| Entitlement / Lock | `Locked` (`Chưa mở khóa` / `Chưa có gói` / `Hết lượt AI`) | `neutral` (Lock badge/tile) or `warning` | Distinct from `Learning Progress`; always explain what unlocks it |
| Roadmap / Lesson (`journeyModel.js`, `LessonTimeline.jsx`) | `Completed` / `Current` / `NeedsReview` / `Locked` | `success` (Emerald) / `brand` (Sakura) / `warning` / `neutral` | Progress reflects verified mastery (`LessonProgress`), never UI unlock alone |
| JLPT Certificate Level | `N5` · `N4` · `N3` · `N2` · `N1` | `brand` (Sakura `Badge tone="brand" icon={false}`) | Always `Trình độ JLPT {level}` or `{level}`; fetched dynamically from API |

#### 2.4.1 Class Attendance Status (`AttendanceStatusBadge.jsx` · `resolveAttendanceDisplay`)

| Status | Tone | VI copy | Rule |
|---|---|---|---|
| `Present` | `success` (green) | `Có mặt` | Mentor choice; counts toward participation only after the session is `Completed` (locked). |
| `Absent` | `danger` (red) | `Vắng mặt` | Mentor choice. |
| `Unmarked` (system, learner-session `Scheduled` on an `InProgress`/`Completed` class session) | `neutral` (grey) | `Chưa điểm danh` | System state — never a third mentor option, never counted as absent. |
| `AwaitingSupplement` (learner view of a completed, unmarked session) | `neutral` | `Chờ Giáo viên bổ sung` | Not a learner fault; never equated with `Vắng mặt`. |
| Upcoming (session not started) | — | `—` | Plain dash, no badge. |
| Legacy `ExcusedAbsent` / `Late` | `warning` | `Vắng có phép` / `Đi muộn` | Display-only history compatibility; never offered for new records, never auto-converted. |

- The edit control is `AttendanceChoice` (two-option radiogroup: Có mặt green / Vắng mặt red, nothing pre-selected). No dropdown, no note column, no row tinting.
- Primary actions `Điểm danh` / `Cập nhật điểm danh` / `Điểm danh bổ sung` / `Lưu điểm danh` use Sakura `primary`; `Hủy` is `secondary` (neutral).
- Participation progress (`ParticipationProgressCell`): Sakura fill, green at 100%; locked `Present` ÷ valid required class sessions (cancelled and rescheduled slots excluded). Never meeting-join counts, homework completion or JLPT competency.
- The Mentor **Học viên** tab's red `CountBadge` counts only completed sessions still needing `Điểm danh bổ sung` (server `canSupplementAttendance`). Learner totals, session counts and ratios never use red count badges.

#### 2.4.2 Homework (`features/homework/utils/homeworkModel.js`)

Exactly four per-learner statuses, identical for Learner, Mentor and Admin (badges, status filter tabs, calendar
`homeworkStatusMeta`). Presentation-only mapping over the existing Backend `HomeworkAssignment.Status`
(`Assigned` / `Submitted` / `Graded`), `Submission`, `DueAt` and `PublishedGrade`; no new enum. There is no
"Chờ chấm", "Yêu cầu làm lại", "Nộp muộn" or draft-assignment state.

| Status (`SUBMISSION_STATUS_META`) | Tone | Rule |
|---|---|---|
| `Chưa nộp` | `neutral` (grey) | No submission and the deadline has not passed. Never shown as score `0`. |
| `Đã nộp` | `warning` (yellow) | Submission exists, no published grade. Stays `Đã nộp` after the deadline until graded. AI drafts never change it. |
| `Đã chấm` | `success` (pastel green) | Only after the Mentor publishes (`publishedGrade`). |
| `Quá hạn` | `danger` (red) | Deadline passed and the learner never submitted. |

- Deadline rule (Backend `HOMEWORK_DEADLINE_PASSED`): no submission or edit after `DueAt`, including attached practice
  attempts; Mentor grading and publishing stay allowed after the deadline. Time Skip never changes `DueAt`.
- Learner CTA: `Chưa nộp` → Làm bài; `Đã nộp` → Xem bài đã nộp (edit only before the deadline);
  `Đã chấm` → Xem kết quả; `Quá hạn` → Xem đề bài (read-only).
- Đáp án / hướng dẫn chấm attachments (`AnswerKey`) are Mentor/Admin-only and never change any status.
- Official score is shown on **0–10** everywhere (stored 0–100 = score × 10, so older grades and reports stay valid).
  No Đạt/Chưa đạt for class homework; manual and AI-assisted grading are indistinguishable for learners.

| Overall giao bài status, Mentor/Admin table (`ASSIGNMENT_STATUS_META`) | Tone | Rule |
|---|---|---|
| `Đang mở` | `brand` (Sakura) | Before the deadline and not completed. |
| `Đã hết hạn` | `danger` (red) | Past the deadline with submissions still to publish, or nobody submitted. |
| `Đã hoàn thành` | `success` (pastel green) | Everyone submitted and all published; or past the deadline, ≥1 submission and all submissions published. Wins over the others. |

This status never replaces the per-learner status, and the submitted ratio stays visible next to it.
- "Đã nộp" progress cell uses `ProgressBar` Sakura (`brand`) until all recipients submitted, then `success`.
- "Đã chấm" counts published results only — never AI drafts or unsaved grading input.
- AI states (generating, unavailable reason, suggestion) are Mentor-internal and never reach Learner payloads or badges.

#### 2.4.3 In-class Quiz (`features/class-quiz/classQuizModel.js`)

Per-learner status (`QUIZ_STATUS_META`), identical for Learner and Mentor; derived by the Backend from the
assignment, its attempt, `DueAtUtc` and the class lifecycle (no client clock):

| Status | Tone | Rule |
|---|---|---|
| `Chưa làm` | `neutral` | No attempt and the deadline has not passed. |
| `Đang làm` | `brand` (Sakura) | Attempt started, not submitted, before deadline/time limit. |
| `Đã hoàn thành` | `success` | Attempt graded (submitted or finalized by the server at expiry). |
| `Quá hạn` | `danger` | Deadline passed with no attempt, or the class is completed before the learner finished. |

Overall quiz status for the Mentor list (`QUIZ_LIST_STATUS_META`): `Đang mở` → `brand`; `Đã đóng` → `neutral`
(deadline passed or class completed). `CountBadge` never counts completed, overdue or closed quizzes.

#### 2.4.4 Completed class ⇒ read-only learning records

When `StudyCohort.Status = Completed`, homework, quiz, attendance, schedule and in-course competency records are
view-only for every role (Backend `CLASS_COMPLETED_READ_ONLY`, 409). Edit CTAs (`Sửa kết quả`, `Chấm bài`,
`Giao bài tập`, `Giao bài kiểm tra`, attendance supplements) are hidden; status colors are unchanged.

#### 2.4.5 Competency profile — "Trong khóa học" tab (scoped exception)

Inside the in-course competency tab only (`InClassPanel.jsx`), summary progress bars (attendance, homework,
quizzes) stay Sakura (`brand`) **including at 100%**; they show participation, not a pass/fail result. This does
not change the Completion rule in §2.6 or the homework/attendance progress cells elsewhere. Skill-delta values use
`+40%` / `−10%` / `0%` with numeric text, and baseline/final comparison keeps green (baseline) vs Sakura (final).

#### 2.4.6 JLPT retake support (`features/cohorts/utils/retakeSupportModel.js`)

Eligibility is computed only by the Backend (`CourseRetakePolicy`, exact numerator/denominator, always `>=`) from the
class policy version pinned to the enrollment. UI never derives it from rounded percentages.

| Criterion state | Tone | Rule |
|---|---|---|
| `Đạt` | `success` | Rate ≥ policy threshold. |
| `Chưa đạt` | `danger` | All data recorded and rate < threshold. |
| `Chưa xác định` | `neutral` | No homework assigned, or unmarked sessions could still change the result — never shown as "not met". |

| Request status | Tone |
|---|---|
| `Chờ xét duyệt` | `warning` |
| `Đã phê duyệt` | `success` (only after Admin approval) |
| `Từ chối` | `danger` |

Thresholds are displayed as `≥ 90%`. Approval never creates a class, sessions or payments; the Mentor publishes a
"Kế hoạch ôn lại". Star ratings (`RatingStars`, `StarRatingInput`) use amber/yellow fill only.

#### 2.4.7 Chấm công & KPI Giáo viên (`features/mentor-kpi/mentorKpiModel.js`)

Timesheet status of a class session (Backend `MentorKpiDashboardService`, never derived from learner attendance):

| Status | Tone | Rule |
|---|---|---|
| `Chưa đến lịch` | `neutral` | Scheduled, not started. Not an obligation yet. |
| `Đang giảng dạy` | `brand` | Session open (InProgress). |
| `Đã giảng dạy` | `success` | Completed with Mentor + ≥1 learner in the room (scheduled minutes, covers Time Skip), or presence ≥ policy minimum (min(presence, scheduled)), or Admin reconciliation. |
| `Chờ xác nhận` | `warning` | Ended/overdue without enough evidence — never shown as absence. |
| `Vắng mặt` | `danger` | Only after Admin reconciliation with a reason. |
| `Đã hủy` | `neutral` | Cancelled or rescheduled slot; not counted. |

KPI result badges: `Đạt` success, `Chưa đạt` danger, `Chờ xác nhận` warning, `Chưa có dữ liệu` / `Không áp dụng`
neutral; an unfinished month adds "· tạm tính". Missing data is never rendered as 0% or 100%. Charts use the shared
`CHART_PALETTE` (Sakura primary); star ratings are amber.

### 2.5 Notifications & Role Badges

- **Notifications (`notificationModel.js` `NOTIFICATION_CATEGORY_STYLES`):** 6 dedicated CSS variable categories (`success`, `warning`, `sakura`, `info`, `danger`, `neutral`), decoupled from read/unread state (unread adds semantic row tint + dot indicator; read stays clean white/neutral hover).
- Structured `CohortOpened` notices and upcoming session/class reminder types use `sakura`, including legacy
  info/neutral metadata. Missing/unavailable entities and resolved action states keep their existing handling.
- **Role Badges (`AdminRoleBadge` in `AdminPrimitives.jsx`):** `Admin` (Red), `Learner` (Sakura `#E05A7A`), `ContentAuthor` (Amber/Yellow), `Mentor` / `Giáo viên` (Sky/Blue).

### 2.6 Numeric metric presentation

`src/utils/metricPresentation.js` owns presentation metadata; Backend/domain policy owns the actual value and any custom thresholds. Missing, loading, error, and insufficient data never become `0`.

| Metric | Mapping | Important distinction |
|---|---|---|
| Performance, higher is better | `<25%` danger, `<50%` orange, `<70%` warning, `<85%` info, otherwise success | These are default presentation bands, not pass/fail rules. Lower-is-better metrics invert the quality percentage. |
| Completion | `not-started` neutral, `in-progress` Sakura, `completed` success | Progress is not a test score. |
| Capacity | Continuous occupancy: green → yellow → orange → red at 100%; semantic capacity metrics use danger at 100% | Independent from the class Full badge (warning) and Open badge (Sakura). Counts and capacity are unchanged. |
| Remaining quota | More than 20% neutral, 1–20% warning, depleted danger | Remaining credits are not accuracy. |

Orange performance tokens and the progress track are defined only in `src/styles/tokens.css`, including Dark Mode. A score must retain its numeric text so color is never the sole signal.

---

## 3. Count Badge vs Status Badge Separation Rules

| Rule | `CountBadge` / `SidebarBadge` / `HeaderIconBadge` | `Badge` / `StatusBadge` |
|---|---|---|
| **Purpose** | Actionable numeric counters (unread notifications/messages, overdue or pending review queue, homework to complete, due SRS) — NEVER ordinary totals or active owned plans | Domain status, role, or JLPT level tag |
| **Visual Style** | Solid `#D63F30` + crisp white text (`#FFFFFF`), NO white border on light UI; auto-inverts to white bg + strong text inside `[data-solid-surface]`; optical `Ox/Oy` centering via `.rp-count-badge` | Soft pastel fill + semantic dark text + matching hairline border + optional dot/icon |
| **Zero (`0`) Policy** | Hidden (`return null`) for bell, calendar, and sidebar counters; optional `showZero` renders **neutral** (`--rp-count-badge-neutral-bg`) on filter tabs when appropriate | Always shows explicit semantic label (e.g. `Chưa bắt đầu`, `Không hoạt động`) |
| **Animation** | Finite 2-beat attention pop (`rp-sidebar-badge[data-attention="pop"]`) ONLY on genuine realtime count increments; zero infinite pulsing | Static unless live session dot |

---

## 4. Reconciled Status Decisions

- Recruiting is informational (`info`); enrollment and verified completion remain success states.
- Calendar proposal approval (`approved`) remains success; a scheduled class (`session`/`booked`) is a Sakura event category, and verified completion (`present`) remains success. These are distinct domain keys and are never inferred from labels.

### Class quality workflows

`CohortLearningFeedback`: `AwaitingResponse` → warning (yellow), `Responded` → success.
`CohortComplaint`: `Open` → warning, `UnderReview` → info, `NeedsInformation` → orange, `Resolved` → success, `Rejected` → danger, `Withdrawn` → neutral.
Feedback is private and independent of official star ratings; complaint states do not automatically change ratings, enrollment or payment. Review controls open only after verified class and enrollment completion. Runtime/browser acceptance is still required for the workflow additions; static review is not visual verification.
