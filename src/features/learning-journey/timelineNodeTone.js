// Node fill per learning state. Every tone sets its own background: a shared `bg-white` base used to win
// over `bg-rp-success`, leaving completed nodes as empty rings with an invisible white check.
export const TIMELINE_NODE_TONE = Object.freeze({
  completed: 'border-rp-success bg-rp-success text-white',
  current: 'border-rp-brand-pressed bg-rp-brand-pressed text-white ring-4 ring-rp-brand-tint',
  review: 'border-rp-warning-line bg-rp-warning-bg text-rp-warning',
  locked: 'border-rp-line bg-rp-surface text-rp-text-muted',
  ready: 'border-rp-brand-border bg-rp-surface text-rp-brand-strong',
});
