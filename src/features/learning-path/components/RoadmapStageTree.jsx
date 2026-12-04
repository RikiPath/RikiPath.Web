import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, ChevronLeft, ChevronRight, Flag, Lock, MapPin, RotateCcw, Sparkles, Trophy } from 'lucide-react';
import { Button, IconButton, ProgressBar, cx } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import { STAGE_STATE, STAGE_STATE_META } from '@/features/learning-journey/journeyModel.js';

const NODE_STYLE = {
  [STAGE_STATE.COMPLETED]: 'border-rp-success bg-rp-success text-white',
  [STAGE_STATE.NEEDS_REVIEW]: 'border-rp-warning-line bg-rp-warning-bg text-rp-warning',
  [STAGE_STATE.LOCKED]: 'border-rp-line bg-rp-surface text-rp-text-muted',
  [STAGE_STATE.IN_PROGRESS]: 'border-rp-brand-pressed bg-rp-brand-pressed text-white',
  [STAGE_STATE.READY]: 'border-rp-brand-border bg-rp-surface text-rp-brand-strong',
};

const STATE_TEXT = {
  [STAGE_STATE.COMPLETED]: 'text-rp-success',
  [STAGE_STATE.NEEDS_REVIEW]: 'text-rp-warning',
  [STAGE_STATE.LOCKED]: 'text-rp-text-muted',
  [STAGE_STATE.IN_PROGRESS]: 'text-rp-brand-strong',
  [STAGE_STATE.READY]: 'text-rp-brand-strong',
};

function connectorClass(state) {
  if (state === STAGE_STATE.COMPLETED) return 'bg-rp-success-line';
  if (state === STAGE_STATE.LOCKED) return 'bg-rp-line';
  return 'bg-rp-brand-border';
}

function StageNodeIcon({ state, index }) {
  if (state === STAGE_STATE.COMPLETED) return <Check className="h-4 w-4" strokeWidth={2.6} aria-hidden="true" />;
  if (state === STAGE_STATE.LOCKED) return <Lock className="h-3.5 w-3.5" aria-hidden="true" />;
  if (state === STAGE_STATE.NEEDS_REVIEW) return <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />;
  return <span className="text-xs font-bold tabular-nums leading-none">{String(index + 1).padStart(2, '0')}</span>;
}

function StageCard({ stage, index, current }) {
  const { tr, trf } = useLocale();
  const meta = STAGE_STATE_META[stage.state] ?? STAGE_STATE_META[STAGE_STATE.READY];
  const progressLabel = stage.unit === 'day'
    ? trf('{0}/{1} ngày', { 0: stage.completed, 1: stage.total })
    : trf('{0}/{1} bài học', { 0: stage.completed, 1: stage.total });
  const body = (
    <>
      <span className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-rp-text-muted">
          {trf('Chặng {0}', { 0: String(index + 1).padStart(2, '0') })}
        </span>
        <span className={cx('inline-flex items-center gap-1 text-[11.5px] font-semibold', STATE_TEXT[stage.state])}>
          {current ? <MapPin className="h-3 w-3" aria-hidden="true" /> : null}
          {current ? tr('Bạn đang ở đây') : tr(meta.label)}
        </span>
      </span>
      <span className="mt-1.5 line-clamp-2 text-[14px] font-bold leading-5 text-rp-text" title={stage.title}>
        {tr(stage.title)}
      </span>
      {stage.rangeLabel ? (
        <span className="mt-1 block truncate text-[12px] text-rp-text-muted">{stage.rangeLabel}</span>
      ) : null}
      <span className="mt-auto block pt-3">
        <span className="mb-1.5 flex items-center justify-between gap-2 text-[12px]">
          <span className="font-semibold tabular-nums text-rp-text-2">{progressLabel}</span>
          <span className={cx('inline-flex items-center gap-1 font-semibold', current ? 'text-rp-brand-strong' : 'text-rp-text-2')}>
            {tr('Xem chặng')}
            <ArrowRight aria-hidden="true" className="h-3.5 w-3.5 transition-transform duration-[var(--rp-dur-standard)] group-hover:translate-x-0.5 motion-reduce:transition-none" />
          </span>
        </span>
        <ProgressBar
          value={stage.completed}
          max={stage.total || 1}
          size="sm"
          tone={stage.state === STAGE_STATE.COMPLETED ? 'success' : 'brand'}
          label={progressLabel}
        />
      </span>
    </>
  );
  const className = cx(
    'group rp-focus flex h-full w-full flex-col rounded-rp-card border bg-rp-surface p-3.5 text-left shadow-rp-xs transition-[border-color,box-shadow] duration-[var(--rp-dur-standard)] hover:border-rp-brand-border hover:shadow-rp-card motion-reduce:transition-none',
    current ? 'border-rp-brand-border ring-2 ring-rp-brand-tint' : stage.state === STAGE_STATE.COMPLETED ? 'border-rp-success-line' : 'border-rp-line',
  );
  const label = trf('Chặng {0}: {1}', { 0: index + 1, 1: tr(stage.title) });
  if (stage.to) {
    return <Link to={stage.to} className={className} aria-label={label} aria-current={current ? 'step' : undefined}>{body}</Link>;
  }
  return (
    <button type="button" onClick={stage.onSelect} className={className} aria-label={label} aria-current={current ? 'step' : undefined}>
      {body}
    </button>
  );
}

function EndpointCard({ tone, eyebrow, title, lines = [], action }) {
  const { tr } = useLocale();
  return (
    <div
      className={cx(
        'flex h-full flex-col rounded-rp-card border p-3.5 shadow-rp-xs',
        tone === 'goal-reached' ? 'border-rp-success-line bg-rp-success-bg/40' : 'border-rp-brand-border bg-rp-brand-tint/40',
      )}
    >
      <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-rp-brand-strong dark:text-rp-brand">{eyebrow}</p>
      <p className="mt-1.5 text-[14px] font-bold leading-5 text-rp-text">{title}</p>
      {lines.filter(Boolean).map((line) => (
        <p key={line} className="mt-1 text-[12px] leading-5 text-rp-text-2">{line}</p>
      ))}
      {action ? (
        <div className="mt-auto pt-3">
          <Button as={Link} to={action.to} variant="secondary" size="sm" iconRight={ArrowRight} className="w-full">
            {tr(action.label)}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Overview level of the roadmap: one horizontal tree Stage 1 → … → Goal, shared by the standard
 * and the AI roadmap. `actions` (optional) sit at the right of the header row. Every card has the same structure (title, range, progress), so its height never
 * depends on how many days or lessons a stage holds; details open from the card (stage view / route).
 * Only this row scrolls horizontally, inside the page width.
 */
export default function RoadmapStageTree({ variant = 'standard', title, description, stages = [], currentKey, goal, actions }) {
  const { tr } = useLocale();
  const scrollRef = useRef(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  const syncEdges = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const left = el.scrollLeft > 4;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setEdges((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  }, []);

  // Bring the current stage into view inside the row only (never scrolls the page vertically).
  useLayoutEffect(() => {
    const el = scrollRef.current;
    const node = currentKey ? el?.querySelector(`[data-stage-key="${CSS.escape(String(currentKey))}"]`) : null;
    if (el && node) {
      el.scrollLeft = Math.max(0, node.offsetLeft - (el.clientWidth - node.offsetWidth) / 2);
    }
    syncEdges();
  }, [currentKey, stages.length, syncEdges]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(syncEdges);
    observer.observe(el);
    return () => observer.disconnect();
  }, [syncEdges]);

  const panBy = (direction) => {
    const el = scrollRef.current;
    if (!el) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollBy({ left: direction * Math.max(240, el.clientWidth * 0.7), behavior: reduce ? 'auto' : 'smooth' });
  };

  const goalReached = Boolean(goal?.reached);
  const lastState = stages[stages.length - 1]?.state;

  return (
    <section aria-label={title} className="min-w-0 rounded-rp-card-lg border border-rp-line bg-rp-surface p-4 shadow-rp-card sm:p-5" data-roadmap-tree={variant}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-[16px] font-bold text-rp-text">
            {variant === 'ai' ? (
              <Sparkles aria-hidden="true" className="h-4 w-4 text-rp-brand-strong dark:text-rp-brand" />
            ) : (
              <Flag aria-hidden="true" className="h-4 w-4 text-rp-brand-strong dark:text-rp-brand" />
            )}
            {title}
          </h2>
          {description ? <p className="mt-0.5 text-[12.5px] text-rp-text-muted">{description}</p> : null}
        </div>
        {(actions || edges.left || edges.right) && (
          <div className="flex flex-wrap items-center gap-2">
            {actions}
            {(edges.left || edges.right) && (
              <div className="flex items-center gap-1">
                <IconButton icon={ChevronLeft} label={tr('Xem các chặng trước')} variant="outline" size="sm" disabled={!edges.left} onClick={() => panBy(-1)} />
                <IconButton icon={ChevronRight} label={tr('Xem các chặng sau')} variant="outline" size="sm" disabled={!edges.right} onClick={() => panBy(1)} />
              </div>
            )}
          </div>
        )}
      </div>

      <div
        ref={scrollRef}
        onScroll={syncEdges}
        className="rp-neutral-scroll -mx-1.5 mt-4 overflow-x-auto overscroll-x-contain pb-2"
      >
        {/* Stage 1 is the start of the journey: no separate start node. Cards share the row width
            (each at least 15rem, at most 24rem) and the row scrolls only when they no longer fit. */}
        <ol className="flex w-full items-stretch justify-center-safe">
          {stages.map((stage, index) => {
            const current = stage.key === currentKey;
            return (
              <li key={stage.key} data-stage-key={stage.key} className="flex min-w-60 max-w-sm flex-1 shrink-0 flex-col">
                <div className="flex items-center" aria-hidden="true">
                  <span className={cx('h-0.5 flex-1', index === 0 ? 'bg-transparent' : connectorClass(stage.state))} />
                  <span
                    className={cx(
                      'flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2',
                      NODE_STYLE[stage.state] ?? NODE_STYLE[STAGE_STATE.READY],
                      current && 'ring-4 ring-rp-brand-tint',
                    )}
                  >
                    <StageNodeIcon state={stage.state} index={index} />
                  </span>
                  <span className={cx('h-0.5 flex-1', connectorClass(stages[index + 1]?.state ?? (goalReached ? STAGE_STATE.COMPLETED : lastState === STAGE_STATE.COMPLETED ? STAGE_STATE.READY : STAGE_STATE.LOCKED)))} />
                </div>
                <div className="mt-3 flex-1 px-1.5">
                  <StageCard stage={stage} index={index} current={current} />
                </div>
              </li>
            );
          })}

          <li className="flex min-w-56 max-w-xs flex-1 shrink-0 flex-col">
            <div className="flex items-center" aria-hidden="true">
              <span className={cx('h-0.5 flex-1', connectorClass(goalReached ? STAGE_STATE.COMPLETED : lastState === STAGE_STATE.COMPLETED ? STAGE_STATE.READY : STAGE_STATE.LOCKED))} />
              <span
                className={cx(
                  'flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2',
                  goalReached ? 'border-rp-success bg-rp-success text-white' : 'border-rp-brand-border bg-rp-brand-tint text-rp-brand-strong',
                )}
              >
                <Trophy className="h-4 w-4" />
              </span>
              <span className="h-0.5 flex-1" />
            </div>
            <div className="mt-3 flex-1 px-1.5">
              <EndpointCard
                tone={goalReached ? 'goal-reached' : undefined}
                eyebrow={goalReached ? tr('Đã hoàn thành lộ trình') : tr('Đích đến')}
                title={goal?.title}
                lines={goal?.lines}
                action={goal?.action}
              />
            </div>
          </li>
        </ol>
      </div>
    </section>
  );
}
