# API request governance

This document owns Web request timing, query keys, invalidation, and polling. It complements the UI standards without changing business rules or authorization. The Backend remains authoritative for payments, entitlements, submissions, and other mutations.

## Request contract

1. Give each read one stable TanStack Query key containing the resource, authenticated user, role where relevant, and all server-side filter parameters. Components that read the same response should share the key and query function.
2. Use `enabled` for closed panels, unavailable roles, unresolved authentication, and missing identifiers. Cancel obsolete requests with the query `signal` where the API function supports it.
3. Set a resource-specific `staleTime`: static catalogs at least 10 minutes; ordinary workspace data 1–5 minutes; dynamic counters 30–120 seconds or pushed updates; critical data is verified at the action boundary. Never give an active exam, payment reconciliation, upload, or meeting heartbeat a generic cache policy.
4. A successful mutation updates only the affected keys. Prefer `setQueryData` when the response is complete; otherwise invalidate the smallest key prefix. Do not call `invalidateQueries()` without filters. An invalidation helper must not silently invalidate another domain.
5. A realtime event invalidates the recipient's affected resource only. Count events patch cached counts. The notification list is fetched when opened and on a bounded resync, not on every sidebar event. Event handlers must not parse query parameters as a changed resource.
6. Poll only when a business lifecycle requires it or realtime is unavailable. Stop background polling in hidden or offline tabs, remove timers on unmount, and bound retry. The single shared QueryClient is in `src/api/queryClient.js`; account changes clear its cache in `src/app/auth/AuthContext.jsx`.
7. Record request counts and transfer size from sanitized HAR for the same account, route, actions, and 5/15-minute duration before claiming a performance gain. A source scan is not a network measurement.

## Homework notification lifecycle

- The Backend owns the Learner assignment notice title and body. Its link carries `cohortId` plus the assignment group key; published-result notices carry the exact `assignmentId`. The Learner hub resolves that identity to the corresponding assignment before opening it.
- Assignment, deadline, submission, and published-result wording uses the shared `Homework` notification type. The Web translates fixed notification labels while retaining the assignment title from the Backend. Vietnamese notification timestamps use the business timezone and 24-hour time.
- Read state and business action state are independent. The Backend resolves `ActionStatus` from the Learner's live assignment row. Submitting updates the actionable count and active notification list through the targeted homework sync; the notification row remains in history and its read state is unchanged.
- A submission can produce both a `SidebarCountersChanged(homework_submitted)` event and a successful mutation response. Web coalesces those two signals and invalidates only the active notification list and actionable count; it does not refresh unread count or unrelated calendar/workspace queries.

Sidebar badges use one `GET /api/me/sidebar-counters` baseline per signed-in user and role. The Backend sends `{ reason, snapshot }` on `SidebarCountersChanged` after affected data changes; Web applies the snapshot to its scoped cache without another HTTP request. Local mutation fallbacks and Learner SRS due-time boundaries request `RequestSidebarCounters` through the existing notification hub. A reconnect also requests one hub snapshot. The Backend derives the hub user's identity and role from authenticated claims.

## Mutation → query dependency matrix

The keys below describe the current contracts at the 2026-11-30 audit. They are exact key prefixes unless `items` is noted as a predicate. A recipient's realtime event performs its own invalidation; the actor's mutation refreshes local data. New mutations must add a row before merging.

| Mutation / actor | Changed data | Actor query refresh | Recipient / counter | Unrelated reads to leave alone |
|---|---|---|---|---|
| Create, submit, grade Homework / Mentor or Learner | Homework assignments, submission, grades | Homework hub `items` only; learner workspace `homeworks`; calendar `homeworks` or `mentor-homework`; mentor overview Homework; learner analytics Homework | Homework notification and sidebar counter for affected accounts | Courses, cohorts, complaints, unrelated calendar requests |
| Review SRS or edit cards / Learner | Review queue, SRS summary, library, progress | `srs-*` and learner daily review/streak keys | Sidebar due counter | Calendar courses, Homework, notification list |
| Complete lesson / Learner | Roadmap, completion and streak, possibly SRS | `assessment-roadmap`, lesson/catalog and learner progress keys; relevant SRS keys only when cards change | Learner progress surfaces | Payments, cohorts, Mentor scheduling |
| Open enrollment / Mentor | Proposal, new class and schedule | Teaching proposal context, cohort/course schedule keys, calendar courses/cohorts | Mentor/Admin counters and targeted notifications | SRS, Homework, content catalog |
| Approve Mentor verification / Admin | Verification and Mentor profile | `admin-mentor-verifications`, selected verification detail, Mentor profile | Mentor result notification and admin counter | All learners' progress and unrelated calendar data |
| Payment reconcile / Learner | Enrollment, subscription, entitlements | Learner course/cohort keys, subscription and entitlement keys as required by response | Enrollment/payment notification and counters | SRS card library, content editor |
| Publish content / Content Author or Admin | Content item and review queue | Content item/list, approval queue, author/admin content summaries | Review notification and counter | Class schedule, Homework, payment history |
| End class session / Mentor | Session, attendance capability and class summary | Learner class workspace/courses, Mentor cohorts/overview, calendar courses/cohorts, session capability | Class lifecycle event and sidebar counter | Global query cache, SRS, purchases |

## Audit evidence and remaining measurement

Static inventory on 2026-11-30: 607 JS/JSX/TS/TSX source files, 228 `useQuery(` call sites, 171 `useMutation(` call sites, and 480 `api.get/post/put/patch/delete(` call sites. These are syntax counts, not unique endpoints or verified live requests. There is one QueryClient. The 32 interval/refetch sites include UI clocks and active-session timers as well as API polling.

Confirmed request amplification in source: Mentor Homework mutations previously called `loadAll()` (courses, cohorts, complaints), followed by Homework refresh, sidebar invalidation, notification invalidation, and realtime refresh. Notification routing also treated `?cohortId=` as a changed cohort. Class session end invalidated the whole query cache. The actor and realtime paths have been narrowed in source. Learner home now reuses fresh cached metrics on remount/prefetch. Admin Mentor verification uses realtime with a visible, online fallback poll.

The local Backend outbox dispatcher checks PostgreSQL every 2 seconds when idle; this is a background DB query, not an HTTP request. Its delivery latency contract needs separate profiling before changing the interval. Other active-session and payment-reconciliation polls also require their own business review.

No sanitized before/after HAR or equal-duration 5/15-minute captures for all roles are attached to this audit. Do not infer reduction percentages or a whole-system pass from the static changes. Capture per-role evidence and compare endpoint frequency, bytes, duplicates, retry source, and cross-role freshness before sign-off.

Verification on 2026-11-30: `npm run lint`, `npm run build`, `node scripts/check-locales.mjs --strict`, and the isolated Backend solution build succeeded. Backend reported 0 errors and 1,078 existing analyzer/compiler warnings. `npm run check:ui` still fails two existing checks: available enrollment tone and recruiting/discovery resolver wiring. Local Web `/app` and Backend `/health/live` + `/health/ready` returned HTTP 200. A new per-role Network capture is still pending; the currently visible browser sessions are Mentor, Admin, and Content Author, and DevTools is not open in those windows.
