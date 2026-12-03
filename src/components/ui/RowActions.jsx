import { forwardRef } from 'react';
import {
  Archive,
  ArchiveRestore,
  Copy,
  DoorOpen,
  ExternalLink,
  Eye,
  History,
  Lock,
  MessageSquare,
  MoreHorizontal,
  Pencil,
  Send,
  Trash2,
  Unlock,
} from 'lucide-react';
import { IconButton } from './core.jsx';
import { Tooltip } from './overlay.jsx';
import { cx } from './cx.js';
import { useLocale } from '@/locales/locale.js';

const ROW_ACTION_ICONS = Object.freeze({
  view: Eye,
  edit: Pencil,
  propose: Pencil,
  submit: Send,
  resubmit: Send,
  feedback: MessageSquare,
  history: History,
  copy: Copy,
  source: ExternalLink,
  more: MoreHorizontal,
  delete: Trash2,
  openWorkspace: DoorOpen,
  lock: Lock,
  unlock: Unlock,
  archive: Archive,
  restore: ArchiveRestore,
});

const ACTION_TONE_CLASSES = Object.freeze({
  neutral: 'text-rp-text-2 hover:border-rp-line hover:bg-rp-muted hover:text-rp-text',
  brand: 'text-rp-brand-strong hover:border-rp-brand-border hover:bg-rp-brand-tint hover:text-rp-brand-deep',
  danger: 'text-rp-danger hover:border-rp-danger-line hover:bg-rp-danger-bg',
  success: 'text-rp-success hover:border-rp-success-line hover:bg-rp-success-bg',
  warning: 'text-rp-warning hover:border-rp-warning-line hover:bg-rp-warning-bg',
});

/**
 * Icon-only action button backed by shared `IconButton` + portaled `Tooltip`.
 * Never renders visible text or browser native `title` tooltips inside table rows.
 */
export const IconActionButton = forwardRef(function IconActionButton(
  {
    kind,
    icon,
    tooltip,
    label,
    tone = 'neutral',
    size = 'sm',
    side = 'top',
    disabled = false,
    loading = false,
    onClick,
    className,
    testId,
    ...rest
  },
  ref,
) {
  const { tr } = useLocale();
  const Icon = icon || ROW_ACTION_ICONS[kind] || Eye;
  const rawTooltip = tooltip ?? label ?? '';
  const resolvedLabel = typeof rawTooltip === 'string' ? tr(rawTooltip) : rawTooltip;
  const isDisabled = Boolean(disabled || loading);
  const toneCls = ACTION_TONE_CLASSES[tone] || ACTION_TONE_CLASSES.neutral;

  const button = (
    <IconButton
      ref={ref}
      icon={Icon}
      label={resolvedLabel}
      size={size}
      variant="ghost"
      shape="rounded"
      nativeTitle={false}
      loading={loading}
      disabled={isDisabled}
      data-action-kind={kind || undefined}
      data-testid={testId || rest['data-testid']}
      onClick={(e) => {
        e.stopPropagation();
        onClick?.(e);
      }}
      className={cx('border border-transparent', toneCls, className)}
      {...rest}
    />
  );

  if (isDisabled || !resolvedLabel) return button;
  return (
    <Tooltip content={resolvedLabel} side={side}>
      {button}
    </Tooltip>
  );
});

/**
 * Unified row-actions strip for DataTable cells.
 * Accepts either a declarative `items` config array or `children`.
 */
export function RowActions({ items, children, className, onClick }) {
  const visibleItems = Array.isArray(items)
    ? items.filter((item) => item && !item.hidden)
    : null;

  return (
    <div
      onClick={(e) => {
        e.stopPropagation();
        onClick?.(e);
      }}
      className={cx('inline-flex flex-nowrap items-center justify-center gap-1.5 whitespace-nowrap', className)}
    >
      {visibleItems
        ? visibleItems.map((item, idx) => (
            <IconActionButton
              key={item.key || item.kind || idx}
              kind={item.kind}
              icon={item.icon}
              tooltip={item.tooltip ?? item.label}
              tone={item.tone}
              size={item.size || 'sm'}
              side={item.side || 'top'}
              disabled={item.disabled}
              loading={item.loading}
              testId={item.testId}
              aria-label={item.ariaLabel}
              onClick={item.onClick}
            />
          ))
        : children}
    </div>
  );
}

export default RowActions;
