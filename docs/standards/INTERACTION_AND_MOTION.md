# Interaction & motion

Motion tokens live in `src/styles/design-system.css` (`--rp-dur-fast` 140ms, `--rp-dur-standard` 200ms,
`--rp-dur-overlay` 260ms, `--rp-dur-expand` 240ms, `--rp-dur-collapse` 200ms, `--rp-dur-overlay-out` 160ms,
`--rp-dur-column` 270ms / `--rp-dur-column-out` 230ms, `--rp-dur-reveal` 170ms, `--rp-ease-out`
`cubic-bezier(0.22, 1, 0.36, 1)`, `--rp-ease`, spring). All of them drop to 0ms under `prefers-reduced-motion`. Use them; do not invent per-screen durations.

| Kind | Duration | Notes |
|---|---|---|
| Press / focus feedback | 120–160ms | scale ≤ 0.98, colour |
| Hover (cards, links, icons) | 180–240ms | lift ≤ 4px, no layout change |
| Dialogs, popovers, drawers | 220–320ms | opacity + transform; `Modal` exit 160ms when closed via `open={false}` |
| Disclosure (accordion, conditional form section) | open 240ms / close 200ms | shared `Collapsible`: grid rows 0fr↔1fr + fade + 8px drop (`rp-collapsible--subtle`: 5px for table toolbars/footers) |
| Expandable table column (Mentor Attendance Mode) | open 270ms / close 230ms | `.rp-expand-col` wrapper: `max-width` + `padding-inline` + opacity; `<col>` stays `0%` |
| Inline control reveal inside an opening column | 170ms (+80ms delay) | `.rp-attendance-reveal`: fade + 4px rise, on mount only (never replayed on selection) |
| Disclosure toggle button | 200ms tint / 240ms chevron | `.rp-disclosure-toggle--active` tint + shared `.rp-disclosure-chevron` 180° rotation |
| Meeting Room leave/end menu | open 200ms / close 200ms | `.rp-meeting-menu`: fade + 4px slide, mounted + `inert` when closed |
| Meeting Room completion screen | 200ms | `rp-anim-pop` on the centred card; media stops before it appears |
| Scene crossfades (sky, slideshow) | 600–1400ms | opacity only |

## Rules

1. Animate `transform` and `opacity` only (paint-only exceptions: `stroke-dashoffset`, `background-size`).
   The one layout exception is the shared `Collapsible` (`grid-template-rows`), so content below a disclosure
   moves with it instead of jumping. Never hand-roll `{open && …}` reveals, fixed `max-height` tricks or
   `display:none` swaps for content that opens and closes; collapsed content stays mounted and `inert`.
2. No React state per animation frame; pointer effects write CSS variables inside `requestAnimationFrame`.
3. Decorative animation pauses when the tab is hidden and when off-screen (IntersectionObserver), and stops
   under `prefers-reduced-motion` (content stays visible and complete).
4. Content must be readable without JavaScript animation: reveal effects are armed by JS (`rp-reveal-on`).
5. Never animate tables, forms or data-heavy workspace views; Mentor/Admin screens favour stillness.
   **Sanctioned exception — expandable column:** a column that is opened on demand (Mentor Học viên →
   Attendance Mode) may animate its own width through the shared `.rp-expand-col` wrapper so the other columns
   redistribute smoothly. The table keeps one stable structure (no remount, no second table, no scaling, no
   `transition-all`), rows never move vertically, and collapsed content stays mounted, `inert` and `aria-hidden`.
6. No WebGL/Three.js for icons or controls. A 3D scene is allowed only when it adds clear value, is lazy-loaded,
   has a static fallback and caps device pixel ratio. (The current landing uses CSS/SVG 2.5D, no WebGL.)
7. Limit particles (≤ ~20 DOM nodes per decorative scene); clean up timers, observers and listeners on unmount.
8. Locale changes must not trigger animation or layout shift.
