import { ArrowLeft, BookMarked, Flame, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { Badge, IconButton, cx } from '@/components/ui';
import { useOptionalSmartNotebook } from '@/features/notebook/context/smartNotebookState.js';
import { useLocale } from '@/locales/locale.js';
import './lessonPlayerAnimations.css';

function NotebookHeaderButton({ tr, compact = false }) {
  const nb = useOptionalSmartNotebook();
  if (!nb?.isLearner || !nb?.notebookAvailable) return null;
  const open = Boolean(nb.drawerOpen);

  return (
    <button
      type="button"
      data-notebook-trigger="true"
      aria-label={tr('Mở Sổ tay nhanh')}
      aria-expanded={open}
      aria-haspopup="dialog"
      onClick={() => nb.setDrawerOpen(!open)}
      className={cx(
        'rp-focus rp-press inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-colors',
        open
          ? 'border-rp-brand-border bg-rp-brand-tint text-rp-brand-strong'
          : 'border-rp-line bg-rp-bg-2 text-rp-text-2 hover:border-rp-brand-border hover:bg-rp-brand-tint/60 hover:text-rp-brand-strong',
      )}
    >
      <BookMarked className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {!compact && <span className="hidden xl:inline">{tr('Sổ tay')}</span>}
    </button>
  );
}

/**
 * Focus Mode frame for Lesson Player:
 * - Split-Screen mode (`splitScreen=true`): compact edge-to-edge Top Bar with back link, clean title,
 *   centered Progress Bar, A-/A+ font size switcher, Sổ tay trigger, and SFX mute toggle, letting the
 *   2 columns below occupy the full remaining viewport height.
 * - Standard mode (`splitScreen=false`): centered 820px focus card layout with sticky bottom bar.
 */
export default function LessonPlayerShell({
  backLabel = 'Quay lại lộ trình',
  onBack,
  positionText = null,
  positionActions = null,
  metaLabel = null,
  title = '',
  lessonCleared = false,
  needsReview = false,
  progressPercent = 0,
  progressCounterText = '',
  progressPulseKey = 0,
  comboCount = 0,
  muted = false,
  onToggleMute,
  stepKey = 'step-0',
  hideHeaderCard = false,
  splitScreen = false,
  readingFontSize = 18,
  minFontSize = 15,
  maxFontSize = 24,
  onChangeReadingFontSize = null,
  footer = null,
  children,
}) {
  const { tr, trf } = useLocale();
  const safePercent = Math.max(0, Math.min(100, Math.round(Number(progressPercent) || 0)));

  if (splitScreen) {
    return (
      <div className="flex w-full min-w-0 flex-1 flex-col lg:h-full lg:min-h-0 lg:overflow-hidden">
        <header className="sticky top-0 z-20 flex h-16 shrink-0 flex-col justify-center border-b border-rp-line bg-rp-surface/95 px-3 backdrop-blur sm:h-14 sm:px-5 lg:static">
          <div className="flex w-full items-center justify-between gap-2 sm:gap-3">
            {/* Left: Back Action + Clean Lesson Title */}
            <div className="flex min-w-0 items-center gap-2 lg:flex-1">
              <button
                type="button"
                onClick={onBack}
                title={tr(backLabel)}
                aria-label={`${tr('Thoát bài học')} · ${tr(backLabel)}`}
                className="rp-focus rp-press inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-rp-line bg-rp-bg-2 px-2.5 text-xs font-semibold text-rp-text-2 transition-colors hover:border-rp-brand-border hover:bg-rp-brand-tint hover:text-rp-brand-strong"
              >
                <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden max-w-[160px] truncate sm:inline">{tr(backLabel)}</span>
              </button>

              {title && (
                <h1 className="min-w-0 truncate text-sm font-bold text-rp-text sm:text-base">
                  {title}
                </h1>
              )}

              {positionText && (
                <span className="hidden shrink-0 rounded-full border border-rp-line bg-rp-bg-2 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-rp-text-muted md:inline-flex">
                  {positionText}
                </span>
              )}
            </div>

            {/* Center: Progress Bar + Combo */}
            <div className="hidden min-w-[120px] max-w-[300px] flex-1 items-center gap-2 sm:flex">
              <div
                role="progressbar"
                aria-label={tr('Tiến độ bài học')}
                aria-valuenow={safePercent}
                aria-valuemin={0}
                aria-valuemax={100}
                className="relative h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-rp-brand-soft"
              >
                <div
                  key={`fill-${progressPulseKey}`}
                  style={{ width: `${Math.max(4, safePercent)}%` }}
                  className={cx(
                    'relative h-full overflow-hidden rounded-full bg-gradient-to-r from-rp-brand to-rp-brand-pressed transition-[width] duration-300 ease-out motion-reduce:transition-none',
                    progressPulseKey > 0 && 'rp-progress-shimmer',
                  )}
                />
              </div>

              {progressCounterText && (
                <span className="shrink-0 text-xs font-semibold tabular-nums text-rp-text-muted">
                  {progressCounterText}
                </span>
              )}

              {comboCount >= 2 && (
                <span
                  key={`combo-${comboCount}`}
                  role="status"
                  className="rp-check-pop inline-flex shrink-0 items-center gap-1 rounded-full border border-rp-warning-line bg-rp-streak-bg px-2 py-0.5 text-xs font-bold text-rp-streak"
                >
                  <Flame className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  <span className="tabular-nums">{trf('{0} liên tiếp', { 0: comboCount })}</span>
                </span>
              )}
            </div>

            {/* Right: A- / 18px / A+ Font Switcher, Sổ tay, SFX */}
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2 lg:flex-1 lg:justify-end">
              {comboCount >= 2 && (
                <span
                  key={`combo-sm-${comboCount}`}
                  role="status"
                  className="rp-check-pop inline-flex items-center gap-1 rounded-full border border-rp-warning-line bg-rp-streak-bg px-2 py-0.5 text-xs font-bold text-rp-streak sm:hidden"
                >
                  <Flame className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  <span className="tabular-nums">{comboCount}</span>
                </span>
              )}

              {typeof onChangeReadingFontSize === 'function' && (
                <div
                  role="group"
                  aria-label={tr('Cỡ chữ đoạn văn')}
                  className="hidden items-center rounded-xl border border-rp-line bg-rp-bg-2 p-0.5 sm:inline-flex"
                >
                  <button
                    type="button"
                    aria-label={tr('Giảm cỡ chữ')}
                    disabled={readingFontSize <= minFontSize}
                    onClick={() => onChangeReadingFontSize(readingFontSize - 1)}
                    className="rp-focus rp-press inline-flex h-7 items-center justify-center rounded-lg px-2 text-xs font-bold text-rp-text-2 hover:bg-rp-surface hover:text-rp-brand-strong disabled:pointer-events-none disabled:opacity-40"
                  >
                    A-
                  </button>
                  <span className="px-2 text-xs font-semibold tabular-nums text-rp-text-2">
                    {readingFontSize}px
                  </span>
                  <button
                    type="button"
                    aria-label={tr('Tăng cỡ chữ')}
                    disabled={readingFontSize >= maxFontSize}
                    onClick={() => onChangeReadingFontSize(readingFontSize + 1)}
                    className="rp-focus rp-press inline-flex h-7 items-center justify-center rounded-lg px-2 text-xs font-bold text-rp-text-2 hover:bg-rp-surface hover:text-rp-brand-strong disabled:pointer-events-none disabled:opacity-40"
                  >
                    A+
                  </button>
                </div>
              )}

              <NotebookHeaderButton tr={tr} />

              <IconButton
                icon={muted ? VolumeX : Volume2}
                variant="ghost"
                size="sm"
                shape="circle"
                label={muted ? tr('Bật âm thanh hiệu ứng') : tr('Tắt âm thanh hiệu ứng')}
                onClick={onToggleMute}
              />
            </div>
          </div>

          {/* Mobile compact progress strip */}
          <div className="mt-1.5 flex items-center gap-2 sm:hidden">
            <div
              role="progressbar"
              aria-label={tr('Tiến độ bài học')}
              aria-valuenow={safePercent}
              aria-valuemin={0}
              aria-valuemax={100}
              className="relative h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-rp-brand-soft"
            >
              <div
                style={{ width: `${Math.max(4, safePercent)}%` }}
                className="h-full rounded-full bg-gradient-to-r from-rp-brand to-rp-brand-pressed transition-[width] duration-300 ease-out motion-reduce:transition-none"
              />
            </div>
            {progressCounterText && (
              <span className="shrink-0 text-xs font-semibold tabular-nums text-rp-text-muted">
                {progressCounterText}
              </span>
            )}
          </div>
        </header>

        <div key={stepKey} className="rp-lesson-step-enter flex min-h-0 flex-1 flex-col lg:overflow-hidden">
          {children}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[820px] space-y-3 pb-6">
      {/* Compact Top Focus Bar */}
      {/* No backdrop band around the bar: only the white card itself sticks to the top. */}
      <div className="sticky top-2 z-20">
        <div className="rounded-rp-card border border-rp-line bg-rp-surface px-3.5 py-2.5 shadow-rp-xs sm:px-4">
          <div className="flex items-center gap-2.5 sm:gap-3">
            {/* Focus mode: one neutral "exit" action; the destination (day / stage / list) is in the tooltip. */}
            <button
              type="button"
              onClick={onBack}
              title={tr(backLabel)}
              className="rp-focus rp-press inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-2 text-xs font-semibold text-rp-text-2 transition-colors hover:bg-rp-brand-tint hover:text-rp-brand-strong"
              aria-label={`${tr('Thoát bài học')} · ${tr(backLabel)}`}
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{tr('Thoát bài học')}</span>
            </button>

            {/* Smooth Pill Progress Bar */}
            <div className="min-w-0 flex-1">
              <div
                role="progressbar"
                aria-label={tr('Tiến độ bài học')}
                aria-valuenow={safePercent}
                aria-valuemin={0}
                aria-valuemax={100}
                className="relative h-3 w-full overflow-hidden rounded-full bg-rp-brand-soft"
              >
                <div
                  key={`fill-${progressPulseKey}`}
                  style={{ width: `${Math.max(4, safePercent)}%` }}
                  className={cx(
                    'relative h-full overflow-hidden rounded-full bg-gradient-to-r from-rp-brand to-rp-brand-pressed transition-[width] duration-300 ease-out motion-reduce:transition-none',
                    progressPulseKey > 0 && 'rp-progress-shimmer',
                  )}
                />
              </div>
            </div>

            {/* Right metrics: Combo badge, step ratio, Sổ tay, audio SFX toggle */}
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              {comboCount >= 2 && (
                <span
                  key={`combo-${comboCount}`}
                  role="status"
                  className="rp-check-pop inline-flex items-center gap-1 rounded-full border border-rp-warning-line bg-rp-streak-bg px-2.5 py-1 text-xs font-bold text-rp-streak"
                >
                  <Flame className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  <span className="tabular-nums">{trf('{0} liên tiếp', { 0: comboCount })}</span>
                </span>
              )}

              {progressCounterText && (
                <span className="hidden text-xs font-semibold tabular-nums text-rp-text-muted sm:inline">
                  {progressCounterText}
                </span>
              )}

              <NotebookHeaderButton tr={tr} compact />

              <IconButton
                icon={muted ? VolumeX : Volume2}
                variant="ghost"
                size="sm"
                shape="circle"
                label={muted ? tr('Bật âm thanh hiệu ứng') : tr('Tắt âm thanh hiệu ứng')}
                onClick={onToggleMute}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Lesson Identity Card */}
      {!hideHeaderCard && title && (
        <header className="rounded-rp-card border border-rp-line bg-rp-surface px-4 py-3.5 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {metaLabel ? (
              <p className="text-xs font-semibold text-rp-brand-strong">{metaLabel}</p>
            ) : <span />}
            {(positionText || positionActions) && (
              <div className="flex flex-wrap items-center justify-end gap-2">
                {positionText && <span className="text-xs font-semibold tabular-nums text-rp-text-muted">{positionText}</span>}
                {positionActions}
              </div>
            )}
          </div>
          <div className="mt-1 flex flex-wrap items-start justify-between gap-2">
            <h1 className="min-w-0 flex-1 text-lg font-bold leading-snug text-rp-text sm:text-xl">
              {title}
            </h1>
            {(lessonCleared || needsReview) && (
              <div className="flex flex-wrap items-center gap-1.5">
                {lessonCleared && <Badge tone="success" size="sm">{tr('Đã hoàn thành')}</Badge>}
                {needsReview && <Badge tone="warning" size="sm" icon={RotateCcw}>{tr('Cần ôn lại')}</Badge>}
              </div>
            )}
          </div>
        </header>
      )}

      {/* Active Step Viewport */}
      <div key={stepKey} className="rp-lesson-step-enter space-y-3">
        {children}
      </div>

      {/* Sticky Footer Action Bar */}
      {footer && (
        <div className="sticky bottom-2 z-20 rounded-rp-card border border-rp-line bg-rp-surface/95 px-3.5 py-2.5 shadow-rp-card backdrop-blur sm:px-4">
          {footer}
        </div>
      )}
    </div>
  );
}
