import { ChevronLeft, ChevronRight, Clock } from 'lucide-react';
import { Badge, Button, ProgressBar } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import { ToriiGlyph } from './JourneyArt.jsx';

// Stage Detail building blocks shared by the Standard roadmap (lessons) and the AI roadmap (days by week).
// Main column: stage header card + one timeline card. Side column: next step, stage navigation, position.

/** Two-column stage workspace: main ≈ 75–80%, side column sticky on desktop, single column below `lg`. */
export function StageDetailLayout({ main, aside }) {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,20rem)]">
      <div className="min-w-0 space-y-4">{main}</div>
      <aside className="order-first space-y-3 lg:sticky lg:top-4 lg:order-none">{aside}</aside>
    </div>
  );
}

/**
 * Roadmap overview row under the stage tree: "Hôm nay nên học gì?" | "Tiến độ của tôi", 50:50 from `lg`.
 * Both cards share the row height on desktop; below `lg` a single column with today's plan first. No inner scroll.
 */
export function RoadmapOverviewLayout({ progress, today }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="flex min-w-0 flex-col [&>*]:flex-1">{today}</div>
      <div className="flex min-w-0 flex-col [&>*]:flex-1">{progress}</div>
    </div>
  );
}

/**
 * Stage header: order + level as an eyebrow, the stage name once, short description, real progress.
 * `badges` = classification/state badges ({ tone, label }); `meta` = small text facts.
 */
export function StageHeaderCard({ eyebrow, badges = [], title, description, progress, meta = [], minutes, footnote }) {
  const { tr, trf } = useLocale();
  return (
    <header className="rounded-rp-card border border-rp-line bg-rp-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        {eyebrow && (
          <span className="text-[12px] font-bold uppercase tracking-[0.08em] text-rp-brand-strong dark:text-rp-brand">{eyebrow}</span>
        )}
        {badges.filter(Boolean).map((badge) => (
          <Badge key={badge.label} tone={badge.tone} size="sm" icon={false}>{badge.label}</Badge>
        ))}
      </div>
      <h1 className="mt-2 text-[22px] font-bold leading-tight text-rp-text">{title}</h1>
      {description && <p className="mt-1.5 max-w-3xl text-[13px] leading-6 text-rp-text-2">{description}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-rp-text-muted">
        {progress && <span className="font-semibold text-rp-text-2">{progress.label}</span>}
        {minutes > 0 && (
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            {trf('Khoảng {0} phút', { 0: minutes })}
          </span>
        )}
        {meta.filter(Boolean).map((item) => <span key={item}>{item}</span>)}
      </div>
      {progress && (
        <ProgressBar
          value={progress.value}
          max={progress.max || 1}
          tone={progress.tone}
          className="mt-2 max-w-md"
          label={tr('Tiến độ chặng')}
        />
      )}
      {footnote && <p className="mt-2 text-[12.5px] text-rp-text-2">{footnote}</p>}
    </header>
  );
}

/** The single timeline card of a stage; `controls` sit in its header (e.g. the week navigator). */
export function StageTimelineCard({ title, titleId, controls, children }) {
  return (
    <section aria-labelledby={titleId} className="rounded-rp-card border border-rp-line bg-rp-surface p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 id={titleId} className="text-[15px] font-bold text-rp-text">{title}</h2>
        {controls}
      </div>
      {children}
    </section>
  );
}

/** "Bước học tiếp theo": one next action of the stage (or a completed / locked message). */
export function StageNextStepCard({ title, detail, message, action }) {
  const { tr } = useLocale();
  return (
    <section className="rounded-rp-card border border-rp-brand-border/80 bg-rp-surface p-4" aria-labelledby="stage-next-title">
      <p id="stage-next-title" className="text-[11px] font-semibold uppercase tracking-[0.12em] text-rp-brand-strong dark:text-rp-brand">
        {tr('Bước học tiếp theo')}
      </p>
      {title && <p className="mt-1.5 text-[14px] font-semibold leading-snug text-rp-text">{title}</p>}
      {detail && <p className="mt-1 text-[12.5px] text-rp-text-muted">{detail}</p>}
      {message && <p className="mt-1.5 text-[13px] text-rp-text-2">{message}</p>}
      {action && <div className="mt-3">{action}</div>}
    </section>
  );
}

/** Previous / next stage buttons. */
export function StageNavigation({ onPrevious, onNext }) {
  const { tr } = useLocale();
  return (
    <nav aria-label={tr('Chuyển chặng')} className="flex items-stretch gap-2">
      <Button variant="secondary" size="sm" className="min-w-0 flex-1" disabled={!onPrevious} icon={ChevronLeft} onClick={onPrevious}>
        {tr('Chặng trước')}
      </Button>
      <Button variant="secondary" size="sm" className="min-w-0 flex-1" disabled={!onNext} iconRight={ChevronRight} onClick={onNext}>
        {tr('Chặng sau')}
      </Button>
    </nav>
  );
}

/** "Chặng 2/4 trên hành trình tới JLPT N4". */
export function StagePositionCard({ index, total, targetLevel }) {
  const { trf } = useLocale();
  if (!targetLevel || !total) return null;
  return (
    <div className="flex items-center gap-2 rounded-rp-card border border-rp-line bg-rp-surface px-3 py-2.5 text-[12.5px] text-rp-text-2">
      <ToriiGlyph className="h-5 w-5 shrink-0 text-rp-brand-strong dark:text-rp-brand" />
      {trf('Chặng {0}/{1} trên hành trình tới JLPT {2}', { 0: index + 1, 1: total, 2: targetLevel })}
    </div>
  );
}
