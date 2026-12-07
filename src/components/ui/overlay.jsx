import { cloneElement, isValidElement, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { Toaster as HotToaster, toast as hotToast } from 'react-hot-toast';
import { ChevronDown, CircleAlert, CircleCheck, Info, SlidersHorizontal, TriangleAlert, X } from 'lucide-react';
import { Button } from './core.jsx';
import CountBadge from './CountBadge.jsx';
import { cx } from './cx.js';
import { useFocusTrap } from './hooks.js';
import SakuraToast from './SakuraToast.jsx';
import {
  consumeFlashToast,
  dismissToast,
  registerToastEngine,
  releaseToast,
  setConfirmHandler,
  unregisterToastEngine,
} from './feedbackStore.js';
import { useLocale } from '@/locales/locale.js';

function Portal({ children }) {
  if (typeof document === 'undefined') return null;
  return createPortal(children, document.body);
}

/* ------------------------------------------------------------------ Modal */

/** Exit window (ms) for dialogs closed through `open={false}`; matches --rp-dur-overlay-out + one frame. */
const DIALOG_EXIT_MS = 180;
const DRAWER_EXIT_MS = 230;

function prefersReducedMotion() {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

/**
 * True for a short moment after `open` turns false, so a dialog can play its exit animation before it unmounts.
 * Dialogs removed from the tree by their parent (`{x && <Modal open />}`) simply unmount as before.
 */
function useExitPresence(open, ms = DIALOG_EXIT_MS) {
  const [closing, setClosing] = useState(false);
  const [prevOpen, setPrevOpen] = useState(open);
  if (prevOpen !== open) {
    setPrevOpen(open);
    setClosing(!open && !prefersReducedMotion());
  }
  useEffect(() => {
    if (!closing) return undefined;
    const timer = setTimeout(() => setClosing(false), prefersReducedMotion() ? 0 : ms);
    return () => clearTimeout(timer);
  }, [closing, ms]);
  return closing;
}

const MODAL_SIZES = {
  sm: 'max-w-[420px]',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  wizard: 'max-w-[840px]',
  xl: 'max-w-4xl',
  '2xl': 'max-w-[1080px]',
  '3xl': 'max-w-[1160px]',
  fullscreen: 'max-w-[calc(100vw-1rem)] sm:max-w-[calc(100vw-2rem)] h-[calc(100dvh-1rem)] sm:h-[calc(100dvh-2rem)] max-h-[calc(100dvh-1rem)] sm:max-h-[calc(100dvh-2rem)]',
};

export function Modal(props) {
  // `bare`: no header bar — a floating close button and the body owns its own heading (guides, illustrations).
  // `surface`: 'clean' (default: White Header + Soft Neutral Gray Body + White Footer) or 'white' (flat pure white body).
  // `variant` (optional, purpose-based — see docs/standards/COMPONENT_REGISTRY.md "Modal background by purpose"):
  //   'form'                     → neutral body, the whole form inside ONE white OverlayCard (no loose fields on gray).
  //   'confirm' | 'info' | 'list'→ flat white body, no intermediate card.
  //   'detail' | 'workspace'     → neutral body; the content groups itself with OverlayCards per real business group.
  // Omitted → legacy behaviour driven by `surface` (backward compatible).
  const { open, onClose, beforeClose, size = 'md', dismissible = true, initialFocusRef, className, bodyClassName, headerClassName, describedBy, bare = false, labelledBy, variant } = props;
  const surface = variant === 'confirm' || variant === 'info' || variant === 'list'
    ? 'white'
    : variant ? 'clean' : (props.surface || 'clean');
  const wrapInFormCard = variant === 'form' && !bare;
  const { tr } = useLocale();
  const handleClose = useCallback(() => {
    if (!beforeClose) {
      onClose?.();
      return;
    }
    Promise.resolve(beforeClose()).then((allowed) => {
      if (allowed !== false) onClose?.();
    });
  }, [beforeClose, onClose]);
  // While the exit animation plays, keep showing what was on screen: parents often clear the data that fed
  // the dialog (selected item, unlock target) in the same tick they close it.
  const [shown, setShown] = useState(props);
  if (open && shown !== props) setShown(props);
  const { title, titleBadge, description, subheader, children, footer } = open ? props : shown;
  const ref = useRef(null);
  const titleId = useId();
  const descId = useId();
  useFocusTrap(ref, { open, onEscape: dismissible ? handleClose : undefined, initialFocusRef });
  const closing = useExitPresence(open);
  if (!open && !closing) return null;
  const useNeutralBody = !bare && surface !== 'white';
  const isFullscreen = size === 'fullscreen';
  return (
    <Portal>
      <div inert={closing || undefined} className={cx('fixed inset-0 z-[100] flex justify-center', isFullscreen ? 'items-center p-2 sm:p-4' : 'items-end p-0 sm:items-center sm:p-4')}>
        <div
          aria-hidden="true"
          className={cx('rp-backdrop absolute inset-0', closing ? 'rp-anim-fade-out' : 'rp-anim-fade')}
          onClick={dismissible && !closing ? handleClose : undefined}
        />
        <div
          ref={ref}
          role="dialog"
          aria-modal="true"
          aria-labelledby={title && !bare ? titleId : labelledBy}
          aria-describedby={description ? descId : describedBy}
          tabIndex={-1}
          className={cx(
            closing ? 'rp-anim-modal-out' : 'rp-anim-modal',
            'relative flex w-full flex-col overflow-hidden bg-[var(--rp-popup-bg)] text-rp-text shadow-[var(--rp-popup-shadow)] ring-1 ring-[var(--rp-popup-border)] outline-none',
            isFullscreen ? 'rounded-rp-card-lg' : 'max-h-[92dvh] rounded-t-rp-card-lg sm:rounded-rp-card-lg',
            MODAL_SIZES[size] || MODAL_SIZES.md,
            className,
          )}
        >
          {bare && dismissible && (
            <button type="button" onClick={handleClose} aria-label={tr('Đóng')} className="rp-focus absolute right-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full text-rp-text-muted transition-colors hover:bg-[var(--rp-popup-hover)] hover:text-rp-brand-strong">
              <X aria-hidden="true" className="h-[18px] w-[18px]" />
            </button>
          )}
          {!bare && (title || dismissible) && (
            <div className={cx('flex shrink-0 items-start justify-between gap-4 border-b border-[var(--rp-popup-divider)] bg-[var(--rp-popup-header-bg)] px-5 sm:px-6', headerClassName || 'py-3.5')}>
              <div className="min-w-0">
                {title && (
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 id={titleId} className="text-base font-bold leading-6 tracking-[-0.015em] text-[color:var(--rp-heading,var(--color-rp-text))] sm:text-[17px]">
                      {typeof title === 'string' ? tr(title) : title}
                    </h2>
                    {titleBadge}
                  </div>
                )}
                {description && (
                  <p id={descId} className="mt-0.5 text-[13px] leading-5 text-rp-text-muted">
                    {typeof description === 'string' ? tr(description) : description}
                  </p>
                )}
              </div>
              {dismissible && (
                <button type="button" onClick={handleClose} aria-label={tr('Đóng')} className="rp-focus -mr-1 inline-flex h-8 w-8 shrink-0 self-center items-center justify-center rounded-full text-rp-text-muted transition-colors hover:bg-[var(--rp-popup-hover)] hover:text-rp-brand-strong">
                  <X aria-hidden="true" className="h-[18px] w-[18px]" />
                </button>
              )}
            </div>
          )}
          {/* Non-scrolling band under the header (wizard steppers, filters): the body scrolls below it, never under it. */}
          {subheader && <div className="shrink-0 border-b border-[var(--rp-popup-divider)] bg-[var(--rp-popup-header-bg)] px-5 py-3 sm:px-6">{subheader}</div>}
          <div className={cx('rp-neutral-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain', useNeutralBody && 'bg-[var(--rp-overlay-body-bg)]', surface === 'white' && 'bg-[var(--rp-popup-header-bg)]', bare ? 'px-6 pb-6 pt-7' : 'px-5 py-4 sm:px-6', bodyClassName)}>
            {wrapInFormCard ? <div data-rp-surface="true" className="rp-overlay-card min-w-0 p-4 sm:p-5">{children}</div> : children}
          </div>
          {footer && <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-[var(--rp-popup-divider)] bg-[var(--rp-popup-footer-bg)] px-5 py-3.5 sm:px-6">{footer}</div>}
        </div>
      </div>
    </Portal>
  );
}

/* ------------------------------------------------------------------ Drawer */

const DRAWER_SIZES = {
  sm: 'w-[min(360px,100vw)]',
  md: 'w-[min(480px,100vw)]',
  lg: 'w-[min(620px,100vw)]',
  xl: 'w-[min(820px,100vw)]',
  '2xl': 'w-full md:w-[min(880px,92vw)] lg:w-[clamp(720px,62vw,920px)]',
};

export function DrawerHeader({ title, titleBadge, subtitle, description, onClose, closeLabel = 'Đóng', titleId, descId, className }) {
  const { tr } = useLocale();
  const sub = subtitle ?? description;
  return (
    <div className={cx('flex shrink-0 items-start justify-between gap-3 border-b border-[var(--rp-popup-divider)] bg-[var(--rp-popup-header-bg)] px-5 py-3.5 sm:px-6', className)}>
      <div className="min-w-0 flex-1">
        {(title || titleBadge) && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
            {title && (
              <h2 id={titleId} className="min-w-0 max-w-full break-words text-base font-bold leading-6 tracking-[-0.015em] text-[color:var(--rp-drawer-title,var(--color-rp-text))] sm:text-[18px]">
                {typeof title === 'string' ? tr(title) : title}
              </h2>
            )}
            {titleBadge && <div className="flex flex-wrap items-center gap-1.5">{titleBadge}</div>}
          </div>
        )}
        {sub && (
          <p id={descId} className="mt-1 break-words text-[12.5px] leading-5 text-rp-text-muted">
            {typeof sub === 'string' ? tr(sub) : sub}
          </p>
        )}
      </div>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label={tr(closeLabel)}
          className="rp-focus -mr-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-rp-text-muted transition-colors hover:bg-[var(--rp-popup-hover)] hover:text-rp-brand-strong"
        >
          <X aria-hidden="true" className="h-[18px] w-[18px]" />
        </button>
      )}
    </div>
  );
}

export function OverlayCard({ as: Tag = 'section', padded = true, className, children, ...rest }) {
  return (
    <Tag
      data-rp-surface="true"
      className={cx('rp-overlay-card min-w-0', padded && 'p-4 sm:p-5', className)}
      {...rest}
    >
      {children}
    </Tag>
  );
}

export function OverlayCardHeader({ icon: Icon, title, description, badge, actions, className }) {
  const { tr } = useLocale();
  const rightContent = actions || badge;
  return (
    <div className={cx('flex flex-wrap items-start justify-between gap-2.5', className)}>
      <div className="flex min-w-0 flex-1 items-start gap-2.5">
        {Icon && (
          isValidElement(Icon)
            ? Icon
            : <Icon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-rp-brand" />
        )}
        <div className="min-w-0 flex-1">
          {title && (
            <h3 className="m-0 text-[14.5px] font-bold leading-5 text-[color:var(--rp-drawer-title,var(--color-rp-heading,var(--color-rp-text)))]">
              {typeof title === 'string' ? tr(title) : title}
            </h3>
          )}
          {description && (
            <p className="m-0 mt-0.5 text-[12.5px] leading-5 text-rp-text-muted">
              {typeof description === 'string' ? tr(description) : description}
            </p>
          )}
        </div>
      </div>
      {rightContent && <div className="flex shrink-0 flex-wrap items-center gap-2">{rightContent}</div>}
    </div>
  );
}

export function DrawerBody({ bodyRef, padded = true, neutralScroll = true, surface = 'clean', className, children }) {
  return (
    <div
      ref={bodyRef}
      className={cx(
        'min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain',
        surface === 'white' ? 'bg-[var(--rp-popup-header-bg)]' : 'bg-[var(--rp-overlay-body-bg)]',
        neutralScroll && 'rp-neutral-scroll',
        padded && 'px-5 py-4 sm:px-6',
        className,
      )}
    >
      {children}
    </div>
  );
}

export function DrawerFooter({ className, children }) {
  return (
    <div className={cx('shrink-0 border-t border-[var(--rp-popup-divider)] bg-[var(--rp-popup-footer-bg)] px-5 py-3.5 sm:px-6', className)}>
      {children}
    </div>
  );
}

export function SideDrawer(props) {
  const {
    open,
    onClose,
    initialFocusRef,
    dismissible = true,
    zIndexClass = 'z-[95]',
  } = props;
  // Keep snapshot of drawer content while exit slide/fade animation plays so closing transitions never blank or crash.
  const [shown, setShown] = useState(props);
  if (open && shown !== props) setShown(props);
  const active = open ? props : shown;
  const {
    title,
    subtitle,
    description,
    side = 'right',
    size = '2xl',
    width,
    surface = 'default',
    labelledBy,
    panelStyle,
    className,
    children,
  } = active;

  const ref = useRef(null);
  const titleId = useId();
  const descId = useId();
  const closing = useExitPresence(open, DRAWER_EXIT_MS);
  useFocusTrap(ref, { open, onEscape: dismissible ? onClose : undefined, initialFocusRef });
  if (!open && !closing) return null;

  const sub = subtitle ?? description;
  const resolvedWidth = side === 'bottom'
    ? 'inset-x-0 bottom-0 max-h-[85dvh] w-full rounded-t-rp-card-lg'
    : cx('inset-y-0', width || DRAWER_SIZES[size] || DRAWER_SIZES.md);
  const sidePos = side === 'bottom' ? '' : side === 'left' ? 'left-0' : 'right-0';
  const motionCls = side === 'bottom'
    ? (closing ? 'rp-drawer-out-bottom' : 'rp-drawer-in-bottom')
    : side === 'left'
      ? (closing ? 'rp-drawer-out-left' : 'rp-drawer-in-left')
      : (closing ? 'rp-drawer-out-right' : 'rp-drawer-in-right');

  return (
    <Portal>
      <div inert={closing || undefined} className={cx('fixed inset-0 overflow-hidden', zIndexClass)}>
        <div
          aria-hidden="true"
          className={cx(
            'rp-backdrop absolute inset-0',
            closing ? 'rp-drawer-backdrop-out' : 'rp-drawer-backdrop-in',
          )}
          onClick={dismissible && !closing ? onClose : undefined}
        />
        <aside
          ref={ref}
          role="dialog"
          aria-modal="true"
          aria-labelledby={labelledBy || (title ? titleId : undefined)}
          aria-describedby={sub ? descId : undefined}
          data-drawer-surface={surface !== 'default' ? surface : undefined}
          tabIndex={-1}
          style={panelStyle}
          className={cx(
            'absolute flex flex-col bg-[var(--rp-popup-bg)] text-rp-text shadow-[var(--rp-popup-shadow)] ring-1 ring-[var(--rp-popup-border)] outline-none',
            sidePos,
            motionCls,
            resolvedWidth,
            className,
          )}
        >
          {typeof children === 'function' ? children({ titleId, descId }) : children}
        </aside>
      </div>
    </Portal>
  );
}

export function Drawer(props) {
  const { open } = props;
  const [shown, setShown] = useState(props);
  if (open && shown !== props) setShown(props);
  const active = open ? props : shown;
  const {
    onClose,
    title,
    titleBadge,
    subtitle,
    description,
    subheader,
    bodyRef,
    side = 'right',
    size,
    width,
    surface = 'clean',
    padded = true,
    dismissible = true,
    initialFocusRef,
    zIndexClass,
    panelStyle,
    className,
    headerClassName,
    bodyClassName,
    children,
    footer,
    labelledBy,
  } = active;

  return (
    <SideDrawer
      open={open}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      description={description}
      side={side}
      size={size || 'md'}
      width={width}
      surface={surface}
      labelledBy={labelledBy}
      dismissible={dismissible}
      initialFocusRef={initialFocusRef}
      zIndexClass={zIndexClass}
      panelStyle={panelStyle}
      className={className}
    >
      {({ titleId, descId }) => (
        <>
          {(title || titleBadge || subtitle || description) && (
            <DrawerHeader
              title={title}
              titleBadge={titleBadge}
              subtitle={subtitle}
              description={description}
              onClose={dismissible ? onClose : undefined}
              titleId={titleId}
              descId={descId}
              className={headerClassName}
            />
          )}
          {subheader && (
            <div className="shrink-0 border-b border-[var(--rp-popup-divider)] bg-[var(--rp-popup-header-bg)] px-5 py-2.5 sm:px-6">
              {subheader}
            </div>
          )}
          <DrawerBody
            bodyRef={bodyRef}
            padded={padded}
            neutralScroll
            surface={surface}
            className={cx(surface === 'clean' && padded && 'py-5 sm:py-6', bodyClassName)}
          >
            {children}
          </DrawerBody>
          {footer && <DrawerFooter>{footer}</DrawerFooter>}
        </>
      )}
    </SideDrawer>
  );
}

export const ConfirmDialog = AlertDialog;

/* ------------------------------------------------------------------ AlertDialog + confirm provider */

export function AlertDialog({
  open,
  title,
  description,
  message,
  confirmLabel = 'Xác nhận',
  cancelLabel = 'Hủy',
  tone = 'danger',
  cancelVariant = 'neutral',
  onConfirm,
  onCancel,
  onClose,
  dismissible = true,
  busy = false,
  loading = false,
  children,
}) {
  const { tr } = useLocale();
  const cancelRef = useRef(null);
  const ref = useRef(null);
  const titleId = useId();
  const descId = useId();
  const resolvedCancel = onCancel || onClose;
  const resolvedDescription = description ?? message;
  const isBusy = Boolean(busy || loading);
  const canDismiss = Boolean(dismissible && !isBusy && typeof resolvedCancel === 'function');
  // Destructive dialogs focus "Hủy" first so Enter never confirms by accident.
  useFocusTrap(ref, { open, onEscape: canDismiss ? resolvedCancel : undefined, initialFocusRef: cancelRef });
  if (!open) return null;
  const resolvedTone = tone === 'confirm' ? 'success' : tone;
  const Icon = resolvedTone === 'danger'
    ? TriangleAlert
    : resolvedTone === 'warning' || resolvedTone === 'brand'
      ? CircleAlert
      : resolvedTone === 'success'
        ? CircleCheck
        : Info;
  // `tone` is semantic: it colours only the icon. The action is always the Sakura primary, except destructive
  // dialogs which use the shared Danger button (RIKIPATH_UI_GOVERNANCE — brand vs semantic colour).
  const iconCls = resolvedTone === 'danger'
    ? 'bg-rp-danger-bg text-rp-danger'
    : resolvedTone === 'warning'
      ? 'bg-rp-warning-bg text-rp-warning'
      : resolvedTone === 'brand'
        ? 'bg-rp-brand-tint text-rp-brand-strong'
        : resolvedTone === 'info'
          ? 'bg-rp-info-bg text-rp-info'
          : 'bg-rp-success-bg text-rp-success';
  const confirmVariant = resolvedTone === 'danger' ? 'danger' : 'primary';
  return (
    <Portal>
      <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
        <div
          aria-hidden="true"
          className="rp-anim-fade rp-backdrop absolute inset-0"
          onClick={canDismiss ? resolvedCancel : undefined}
        />
        <div
          ref={ref}
          role="alertdialog"
          aria-modal="true"
          aria-labelledby={titleId}
          aria-describedby={resolvedDescription ? descId : undefined}
          tabIndex={-1}
          className="rp-anim-pop relative w-full max-w-[440px] rounded-2xl border border-[var(--rp-popup-border)] bg-[var(--rp-popup-bg)] p-5 text-rp-text shadow-[var(--rp-popup-shadow)] outline-none sm:p-6"
        >
          <div className="flex items-center gap-3">
            <span className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-full', iconCls)}>
              <Icon aria-hidden="true" className="h-5 w-5" />
            </span>
            <h2 id={titleId} className="min-w-0 flex-1 text-[16px] font-bold leading-snug tracking-[-0.015em] text-[color:var(--rp-heading,var(--color-rp-text))] [overflow-wrap:break-word]">
              {typeof title === 'string' ? tr(title) : title}
            </h2>
          </div>
          {resolvedDescription && (
            <p id={descId} className="mt-3 text-[13.5px] leading-[1.6] text-rp-text-2 [overflow-wrap:break-word]">
              {typeof resolvedDescription === 'string' ? tr(resolvedDescription) : resolvedDescription}
            </p>
          )}
          {children && <div className="mt-3.5">{children}</div>}
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
            <Button ref={cancelRef} variant={cancelVariant} onClick={resolvedCancel} disabled={isBusy}>
              {typeof cancelLabel === 'string' ? tr(cancelLabel) : cancelLabel}
            </Button>
            <Button variant={confirmVariant} onClick={onConfirm} loading={isBusy}>
              {typeof confirmLabel === 'string' ? tr(confirmLabel) : confirmLabel}
            </Button>
          </div>
        </div>
      </div>
    </Portal>
  );
}

function ConfirmHost() {
  const { tr } = useLocale();
  const [state, setState] = useState(null);
  const resolverRef = useRef(null);

  useEffect(() => setConfirmHandler((options) => new Promise((resolve) => {
    resolverRef.current?.(false);
    resolverRef.current = resolve;
    setState(options || {});
  })), []);

  const settle = useCallback((value) => {
    resolverRef.current?.(value);
    resolverRef.current = null;
    setState(null);
  }, []);

  return (
    <AlertDialog
      open={Boolean(state)}
      title={state?.title || tr('Bạn chắc chắn chứ?')}
      description={state?.description ?? state?.message}
      confirmLabel={state?.confirmLabel ?? state?.confirmText}
      cancelLabel={state?.cancelLabel ?? state?.cancelText}
      tone={state?.tone || (state?.danger ? 'danger' : 'danger')}
      cancelVariant={state?.cancelVariant || 'neutral'}
      onConfirm={() => settle(true)}
      onCancel={() => settle(false)}
    />
  );
}

/* ------------------------------------------------------------------ Toaster (react-hot-toast) */

/** Mount once at the app root: react-hot-toast viewport + promise-based confirm dialog. */
const TOAST_Z = 2147483000;
const NARROW_QUERY = '(max-width: 639px)';

function useNarrowViewport() {
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && Boolean(window.matchMedia?.(NARROW_QUERY).matches));
  useEffect(() => {
    const mq = window.matchMedia?.(NARROW_QUERY);
    if (!mq) return undefined;
    const onChange = () => setNarrow(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return narrow;
}

export function FeedbackProvider({ children }) {
  const narrow = useNarrowViewport();
  useEffect(() => {
    registerToastEngine({
      show: (item) => {
        hotToast.custom(
          (t) => <SakuraToast t={t} item={item} onDismiss={dismissToast} onExpire={releaseToast} />,
          {
            id: item.id,
            duration: item.duration,
          },
        );
      },
      dismiss: (id) => {
        hotToast.dismiss(id);
      },
      dismissAll: () => {
        hotToast.dismiss();
      },
    });
    consumeFlashToast();
    return () => unregisterToastEngine();
  }, []);

  return (
    <>
      {children}
      {/* Single global viewport mounted via Portal directly on document.body so no Drawer/Modal/AppShell stacking context can ever obscure toasts. */}
      <Portal>
        <HotToaster
          position={narrow ? 'top-center' : 'top-right'}
          gutter={10}
          containerClassName="rp-toaster-root"
          containerStyle={narrow ? { top: 12, left: 16, right: 16, zIndex: TOAST_Z } : { top: 20, right: 20, left: 20, zIndex: TOAST_Z }}
        />
      </Portal>
      <ConfirmHost />
    </>
  );
}

/* ------------------------------------------------------------------ Popover + Tooltip */

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export function Popover({ trigger, children, align = 'end', className, panelClassName, label, open: controlledOpen, onOpenChange }) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? Boolean(controlledOpen) : uncontrolledOpen;
  const [panelStyle, setPanelStyle] = useState(null);
  const setOpen = useCallback((nextOrUpdater) => {
    const next = typeof nextOrUpdater === 'function' ? nextOrUpdater(open) : nextOrUpdater;
    if (!isControlled) setUncontrolledOpen(next);
    if (next !== open) onOpenChange?.(next);
  }, [isControlled, open, onOpenChange]);
  const rootRef = useRef(null);
  const panelRef = useRef(null);
  const panelId = useId();

  const updatePanelPosition = useCallback(() => {
    if (!rootRef.current || typeof window === 'undefined') return;
    const rect = rootRef.current.getBoundingClientRect();
    const measuredW = panelRef.current?.offsetWidth || 300;
    const measuredH = panelRef.current?.offsetHeight || 336;
    const width = Math.min(measuredW, window.innerWidth - 24);
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const flip = spaceBelow < measuredH + 16 && spaceAbove > spaceBelow;
    const left = align === 'end'
      ? Math.max(12, Math.min(rect.right - width, window.innerWidth - width - 12))
      : Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
    setPanelStyle({
      position: 'fixed',
      left,
      maxWidth: 'calc(100vw - 24px)',
      zIndex: 130,
      ...(flip ? { bottom: Math.max(12, window.innerHeight - rect.top + 8) } : { top: Math.min(window.innerHeight - 60, rect.bottom + 8) }),
    });
  }, [align]);

  useIsomorphicLayoutEffect(() => {
    if (!open) {
      setPanelStyle(null);
      return undefined;
    }
    updatePanelPosition();
    const raf = window.requestAnimationFrame(updatePanelPosition);
    return () => window.cancelAnimationFrame(raf);
  }, [open, updatePanelPosition]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (event) => {
      if (event.target?.closest?.('[data-rp-floating-portal="true"]')) return;
      if (!rootRef.current?.contains(event.target) && !panelRef.current?.contains(event.target)) {
        setOpen(false);
      }
    };
    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        rootRef.current?.querySelector('[data-popover-trigger]')?.focus();
      }
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', updatePanelPosition);
    window.addEventListener('scroll', updatePanelPosition, true);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', updatePanelPosition);
      window.removeEventListener('scroll', updatePanelPosition, true);
    };
  }, [open, setOpen, updatePanelPosition]);

  const triggerAriaProps = {
    'data-popover-trigger': true,
    'aria-expanded': open,
    'aria-controls': panelId,
    'aria-haspopup': 'dialog',
  };
  const toggleOpen = () => setOpen((v) => !v);
  const renderedTrigger =
    typeof trigger === 'function'
      ? trigger({ open, toggle: toggleOpen, props: triggerAriaProps })
      : isValidElement(trigger)
        ? cloneElement(trigger, {
            ...triggerAriaProps,
            onClick: (e) => {
              trigger.props?.onClick?.(e);
              if (!e.defaultPrevented) toggleOpen();
            },
          })
        : null;
  return (
    <div ref={rootRef} className={cx('relative', className)}>
      {renderedTrigger}
      {open && (
        <Portal>
          <div
            ref={panelRef}
            id={panelId}
            data-rp-floating-portal="true"
            role="dialog"
            aria-label={label}
            style={panelStyle || { position: 'fixed', left: 12, top: 64, zIndex: 130, visibility: 'hidden' }}
            className={cx(
              'rp-anim-pop max-w-[calc(100vw-24px)] rounded-rp-card border border-[var(--rp-popup-border)] bg-[var(--rp-popup-bg)] text-rp-text shadow-rp-pop',
              panelClassName,
            )}
          >
            {typeof children === 'function' ? children({ close: () => setOpen(false) }) : children}
          </div>
        </Portal>
      )}
    </div>
  );
}

/** Uppercase muted section wrapper inside FilterPopover. */
export function FilterPopoverSection({ label, icon: Icon, children, className }) {
  const { tr } = useLocale();
  return (
    <div className={className}>
      {label && (
        <p className="mb-1.5 flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-rp-text-muted">
          {Icon && <Icon aria-hidden="true" className="h-3.5 w-3.5" />}
          <span>{tr(label)}</span>
        </p>
      )}
      {children}
    </div>
  );
}

/** Toggleable chip option inside FilterPopover groups. */
export function FilterChip({ active = false, onClick, children, dotClass, icon: Icon, className, type = 'button', ...rest }) {
  return (
    <button
      type={type}
      aria-pressed={active}
      onClick={onClick}
      className={cx(
        'rp-focus inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors',
        active
          ? 'border-rp-brand-border bg-rp-brand-tint text-rp-brand-strong'
          : 'border-rp-line bg-rp-surface text-rp-text-2 hover:bg-rp-bg-2',
        className,
      )}
      {...rest}
    >
      {dotClass && <span aria-hidden="true" className={cx('h-2 w-2 shrink-0 rounded-full', dotClass)} />}
      {Icon && <Icon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />}
      <span className="truncate">{children}</span>
    </button>
  );
}

/** Compact active filter summary strip with dismissible chips and reset trigger. */
export function ActiveFilterBar({
  items = [],
  count,
  onResetAll,
  resetLabel = 'Xóa bộ lọc',
  className,
  testId,
  clearAllTestId,
}) {
  const { tr, trf } = useLocale();
  if (!Array.isArray(items) || items.length === 0) return null;

  return (
    <div
      data-testid={testId}
      className={cx(
        'flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-rp-input border border-rp-line bg-rp-row-hover px-3.5 py-2 text-xs',
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-semibold text-rp-text-muted">
          {typeof count === 'number'
            ? trf('Đang lọc ({0} kết quả):', { 0: count })
            : tr('Đang lọc:')}
        </span>
        {items.map((item) => {
          const ItemIcon = item.icon;
          return (
            <span
              key={item.key || item.label}
              className="inline-flex items-center gap-1.5 rounded-full border border-rp-brand-border bg-rp-surface px-2.5 py-0.5 font-semibold text-rp-text"
            >
              {item.dotClass && <span aria-hidden="true" className={cx('h-2 w-2 shrink-0 rounded-full', item.dotClass)} />}
              {ItemIcon && <ItemIcon aria-hidden="true" className="h-3 w-3 shrink-0 text-rp-brand-strong" />}
              <span className="max-w-[200px] truncate">{item.label}</span>
              {item.onClear && (
                <button
                  type="button"
                  onClick={item.onClear}
                  aria-label={tr(item.clearLabel || 'Xóa bộ lọc')}
                  className="rp-focus rounded-full text-rp-text-muted transition-colors hover:text-rp-brand-strong"
                >
                  <X aria-hidden="true" className="h-3 w-3" />
                </button>
              )}
            </span>
          );
        })}
      </div>
      {onResetAll && (
        <button
          type="button"
          data-testid={clearAllTestId}
          onClick={onResetAll}
          className="rp-link rp-focus font-semibold text-rp-brand-strong"
        >
          {tr(resetLabel)}
        </button>
      )}
    </div>
  );
}

/** Accessible dropdown action menu built on shared Popover. */
export function ActionMenu({
  label = 'Thao tác',
  icon: Icon,
  chevron = true,
  variant = 'secondary',
  size = 'md',
  align = 'end',
  items = [],
  triggerClassName,
  panelClassName,
  ariaLabel,
  disabled = false,
  testId,
}) {
  const { tr } = useLocale();
  return (
    <Popover
      align={align}
      label={tr(ariaLabel || label || 'Mở menu')}
      panelClassName={cx('w-max min-w-[220px] max-w-[min(320px,calc(100vw-24px))] p-1.5', panelClassName)}
      trigger={({ open, toggle, props }) => (
        <Button
          {...props}
          variant={variant}
          size={size}
          icon={Icon}
          iconRight={chevron ? ChevronDown : undefined}
          disabled={disabled}
          onClick={toggle}
          aria-pressed={open}
          data-testid={testId}
          className={triggerClassName}
        >
          {label ? tr(label) : null}
        </Button>
      )}
    >
      {({ close }) => (
        <div role="menu" aria-label={tr(ariaLabel || label || 'Mở menu')} className="flex flex-col gap-0.5">
          {items.map((item, idx) => {
            if (!item) return null;
            if (item.divider) {
              return <div key={item.key || `div-${idx}`} className="my-1 border-t border-[var(--rp-popup-divider)]" />;
            }
            const ItemIcon = item.icon;
            const itemClass = cx(
              'rp-focus flex w-full items-start gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-colors',
              item.disabled
                ? 'cursor-not-allowed opacity-50'
                : item.tone === 'danger'
                  ? 'text-rp-danger hover:bg-rp-danger-bg/60'
                  : item.active
                    ? 'bg-rp-brand-tint text-rp-brand-strong'
                    : 'text-rp-text hover:bg-[var(--rp-popup-hover)]',
            );
            const content = (
              <>
                {ItemIcon && <ItemIcon aria-hidden="true" className={cx('mt-0.5 h-4 w-4 shrink-0', item.active ? 'text-rp-brand' : 'text-rp-text-muted')} />}
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold leading-5">{typeof item.label === 'string' ? tr(item.label) : item.label}</span>
                  {item.description && (
                    <span className="block text-xs leading-4 text-rp-text-muted">
                      {typeof item.description === 'string' ? tr(item.description) : item.description}
                    </span>
                  )}
                </span>
              </>
            );
            if (item.to && !item.disabled) {
              return (
                <Link
                  key={item.key || item.to}
                  to={item.to}
                  role="menuitem"
                  onClick={() => close()}
                  className={itemClass}
                >
                  {content}
                </Link>
              );
            }
            return (
              <button
                key={item.key || idx}
                type="button"
                role="menuitem"
                aria-current={item.active ? 'page' : undefined}
                disabled={Boolean(item.disabled)}
                onClick={() => {
                  if (item.disabled) return;
                  close();
                  item.onClick?.();
                }}
                className={itemClass}
              >
                {content}
              </button>
            );
          })}
        </div>
      )}
    </Popover>
  );
}

/** Reusable toolbar FilterPopover wrapping Popover with active count badge and reset link. */
export function FilterPopover({
  label = 'Bộ lọc',
  panelTitle = 'Bộ lọc & sắp xếp',
  ariaLabel,
  activeCount = 0,
  hasReset,
  onReset,
  resetLabel = 'Xóa bộ lọc',
  align = 'end',
  size = 'md',
  open,
  onOpenChange,
  triggerClassName,
  triggerTestId,
  resetTestId,
  panelClassName,
  footer,
  children,
}) {
  const { tr } = useLocale();
  const showReset = Boolean(onReset) && (hasReset ?? activeCount > 0);
  return (
    <Popover
      open={open}
      onOpenChange={onOpenChange}
      align={align}
      label={tr(ariaLabel || panelTitle || label)}
      panelClassName={cx('w-[min(340px,calc(100vw-24px))] p-3.5 text-[12.5px] sm:p-4', panelClassName)}
      trigger={({ open: isOpen, toggle, props }) => (
        <Button
          {...props}
          variant={activeCount > 0 ? 'soft' : 'secondary'}
          size={size}
          icon={SlidersHorizontal}
          onClick={toggle}
          aria-pressed={isOpen}
          data-testid={triggerTestId}
          className={triggerClassName}
        >
          <span>{tr(label)}</span>
          {activeCount > 0 && (
            <span className="ml-0.5 text-xs font-semibold tabular-nums text-rp-brand-strong">
              ({activeCount})
            </span>
          )}
        </Button>
      )}
    >
      {({ close }) => (
        <div className="space-y-3.5">
          <div className="flex items-center justify-between border-b border-[var(--rp-popup-divider)] pb-2">
            <p className="font-bold text-rp-text">{tr(panelTitle)}</p>
            {showReset && (
              <button
                type="button"
                data-testid={resetTestId}
                onClick={onReset}
                className="rp-focus inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-semibold text-rp-brand-strong transition-colors hover:bg-rp-brand-tint"
              >
                <X aria-hidden="true" className="h-3 w-3" />
                <span>{tr(resetLabel)}</span>
              </button>
            )}
          </div>
          <div>{typeof children === 'function' ? children({ close }) : children}</div>
          {footer && <div className="border-t border-[var(--rp-popup-divider)] pt-2.5">{footer}</div>}
        </div>
      )}
    </Popover>
  );
}

/** Accessible SegmentedControl backed by sliding-pill Tabs for compact view/filter switchers. */
export function SegmentedControl({
  options = [],
  value,
  onChange,
  label,
  size = 'md',
  fullWidth = false,
  fullWidthOnMobile = false,
  className,
}) {
  const mapped = options.map((opt) =>
    typeof opt === 'object' ? opt : { value: String(opt), label: String(opt) },
  );
  return (
    <Tabs
      variant="pill"
      size={size}
      fullWidth={fullWidth}
      fullWidthOnMobile={fullWidthOnMobile}
      tabs={mapped}
      value={value}
      onChange={onChange}
      label={label}
      className={className}
    />
  );
}

/** Floating tooltip rendered via Portal so scroll containers (sidebar) never overflow horizontally. */
const NO_FIT = Object.freeze({ dx: 0, dy: 0, flipped: false });

export function Tooltip({ content, children, side = 'top', fullWidth = false, block = false, className }) {
  const id = useId();
  const triggerRef = useRef(null);
  const tipRef = useRef(null);
  const [coords, setCoords] = useState(null);
  // Viewport correction measured after the bubble renders: shift (px) and whether the side was flipped.
  const [fit, setFit] = useState(NO_FIT);

  const show = useCallback(() => {
    const el = triggerRef.current;
    if (!el || typeof el.getBoundingClientRect !== 'function') {
      setCoords({ left: 0, top: 0 });
      return;
    }
    const r = el.getBoundingClientRect();
    if (side === 'right') {
      setCoords({ left: r.right + 10, top: r.top + r.height / 2 });
    } else if (side === 'left') {
      setCoords({ left: r.left - 10, top: r.top + r.height / 2 });
    } else if (side === 'bottom') {
      setCoords({ left: r.left + r.width / 2, top: r.bottom + 8 });
    } else {
      setCoords({ left: r.left + r.width / 2, top: r.top - 8 });
    }
  }, [side]);

  const hide = useCallback(() => {
    setCoords(null);
    setFit(NO_FIT);
  }, []);

  // Keep the bubble inside the viewport: flip left/right when it would overflow horizontally, otherwise
  // nudge it along the cross axis (the arrow is moved back so it still points at the trigger).
  useLayoutEffect(() => {
    if (!coords) return;
    const tip = tipRef.current;
    const trigger = triggerRef.current;
    if (!tip || typeof tip.getBoundingClientRect !== 'function' || typeof window === 'undefined') return;
    const margin = 8;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    // Position from the anchor + measured size (not the rendered rect), so a previous correction never compounds.
    const { width: w, height: h } = tip.getBoundingClientRect();
    const baseLeft = side === 'right' ? coords.left : side === 'left' ? coords.left - w : coords.left - w / 2;
    const baseTop = side === 'right' || side === 'left' ? coords.top - h / 2 : side === 'bottom' ? coords.top : coords.top - h;
    let dx = 0;
    let dy = 0;
    let flipped = false;
    if (side === 'right' || side === 'left') {
      const overflow = side === 'right' ? baseLeft + w > vw - margin : baseLeft < margin;
      if (overflow && trigger?.getBoundingClientRect) {
        const r = trigger.getBoundingClientRect();
        flipped = true;
        dx = side === 'right' ? r.left - 10 - w - baseLeft : r.right + 10 - baseLeft;
      }
      if (baseTop < margin) dy = margin - baseTop;
      else if (baseTop + h > vh - margin) dy = vh - margin - (baseTop + h);
    } else {
      if (baseLeft < margin) dx = margin - baseLeft;
      else if (baseLeft + w > vw - margin) dx = vw - margin - (baseLeft + w);
    }
    setFit((prev) => (prev.dx === dx && prev.dy === dy && prev.flipped === flipped ? prev : { dx, dy, flipped }));
  }, [coords, side, content]);

  // Focus only opens the tooltip for keyboard focus. Mouse/touch focus and focus *restored* by a closing dialog
  // (focus trap returning to its trigger) are not :focus-visible, so the tooltip no longer pops up on its own
  // after e.g. "Để sau" in the unlock dialog.
  const onFocus = useCallback((event) => {
    let keyboard;
    try {
      keyboard = event.target.matches(':focus-visible');
    } catch {
      keyboard = true; // very old engines without :focus-visible keep the previous behaviour
    }
    if (keyboard) show();
  }, [show]);

  useEffect(() => {
    if (!coords) return undefined;
    const onScroll = () => setCoords(null);
    const onKey = (e) => {
      if (e.key === 'Escape') setCoords(null);
    };
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [coords]);

  const posClass =
    side === 'right'
      ? '-translate-y-1/2'
      : side === 'left'
        ? '-translate-x-full -translate-y-1/2'
        : side === 'bottom'
          ? '-translate-x-1/2'
          : '-translate-x-1/2 -translate-y-full';
  // Small pointer on the edge facing the trigger (rotated square, same fill as the bubble).
  const arrowSide = fit.flipped ? (side === 'right' ? 'left' : 'right') : side;
  const arrowClass =
    arrowSide === 'right'
      ? 'left-0 top-1/2 -translate-x-1/2 -translate-y-1/2'
      : arrowSide === 'left'
        ? 'right-0 top-1/2 translate-x-1/2 -translate-y-1/2'
        : arrowSide === 'bottom'
          ? 'left-1/2 top-0 -translate-x-1/2 -translate-y-1/2'
          : 'left-1/2 bottom-0 -translate-x-1/2 translate-y-1/2';

  return (
    <span
      ref={triggerRef}
      onMouseEnter={show}
      onMouseLeave={hide}
      onPointerDown={hide}
      onFocus={onFocus}
      onBlur={hide}
      aria-describedby={coords ? id : undefined}
      className={cx(
        block ? 'block w-full min-w-0 max-w-full' : fullWidth ? 'flex w-full justify-center' : 'inline-flex',
        className,
      )}
    >
      {children}
      {coords && (
        <Portal>
          <span
            ref={tipRef}
            id={id}
            role="tooltip"
            style={{ left: `${coords.left + fit.dx}px`, top: `${coords.top + fit.dy}px` }}
            className={cx(
              'rp-anim-fade pointer-events-none fixed z-[140] w-max max-w-[240px] rounded-lg bg-[var(--rp-tooltip-bg)] px-2.5 py-1.5 text-xs font-medium leading-4 text-[var(--rp-tooltip-fg)] shadow-[var(--rp-popup-shadow)]',
              posClass,
            )}
          >
            <span
              aria-hidden="true"
              style={fit.dy || (fit.dx && (side === 'top' || side === 'bottom'))
                ? { marginTop: side === 'left' || side === 'right' ? `${-fit.dy}px` : undefined, marginLeft: side === 'top' || side === 'bottom' ? `${-fit.dx}px` : undefined }
                : undefined}
              className={cx('absolute h-2 w-2 rotate-45 rounded-[1px] bg-[var(--rp-tooltip-bg)]', arrowClass)}
            />
            <span className="relative block">{content}</span>
          </span>
        </Portal>
      )}
    </span>
  );
}

/* ------------------------------------------------------------------ Tabs */

/** Accessible tabs (roving tabindex, ←/→/Home/End). Controlled via value/onChange. */
/**
 * Last active-pill geometry per tab set. Pages that render a different toolbar for each tab (e.g. Lớp học & ghi danh)
 * remount <Tabs> on every switch; without this memory a fresh mount has nothing to slide from and the pill just appears.
 */
const TAB_INDICATOR_MEMORY = new Map();
/**
 * Where the most recent slide of a tab set started. A click first re-renders the outgoing strip (which already moves its
 * pill to the new tab) and only then swaps the panel that owns the toolbar; the remounted strip restarts from this
 * origin so the movement is still visible.
 */
const TAB_SLIDE_ORIGIN = new Map();
const SLIDE_ORIGIN_TTL_MS = 600;

export function Tabs({
  tabs = [],
  value,
  onChange,
  label,
  className,
  variant = 'line',
  tone = 'default',
  size = 'md',
  fullWidth = false,
  fullWidthOnMobile = false,
}) {
  const { tr } = useLocale();
  const listRef = useRef(null);
  const mountedRef = useRef(false);
  // Pending "slide from remembered position" timers: kept outside effect cleanup so a parent re-render (new `tabs`
  // array identity) cannot cancel the slide halfway; cleared only on unmount.
  const slideRef = useRef(null);
  const [indicator, setIndicator] = useState(null);
  const [ready, setReady] = useState(false);
  const memoryKey = `${label || ''}|${tabs.map((t, i) => t.value ?? t.id ?? i).join('|')}`;

  const measureIndicator = useCallback(() => {
    const activeEl = listRef.current?.querySelector('[role="tab"][aria-selected="true"]');
    if (!activeEl) return null;
    return { left: activeEl.offsetLeft, top: activeEl.offsetTop, width: activeEl.offsetWidth, height: activeEl.offsetHeight };
  }, []);

  const updateIndicator = useCallback(() => {
    if (!listRef.current) return;
    const rect = measureIndicator();
    setIndicator(rect);
    if (!rect) return;
    const previous = TAB_INDICATOR_MEMORY.get(memoryKey);
    if (previous && (previous.left !== rect.left || previous.width !== rect.width)) {
      TAB_SLIDE_ORIGIN.set(memoryKey, { rect: previous, at: Date.now() });
    }
    TAB_INDICATOR_MEMORY.set(memoryKey, rect);
  }, [measureIndicator, memoryKey]);

  // First mount of a tab set seen before: start the pill where it was, then slide it to the active tab.
  const startFromRemembered = useCallback(() => {
    const origin = TAB_SLIDE_ORIGIN.get(memoryKey);
    const previous = origin && Date.now() - origin.at < SLIDE_ORIGIN_TTL_MS
      ? origin.rect
      : TAB_INDICATOR_MEMORY.get(memoryKey);
    const next = measureIndicator();
    if (!previous || !next || (previous.left === next.left && previous.width === next.width)) return null;
    setIndicator(previous);
    setReady(true);
    const slide = { first: 0, second: 0, fallback: 0 };
    const finish = () => {
      if (slideRef.current !== slide) return;
      cancelAnimationFrame(slide.first);
      cancelAnimationFrame(slide.second);
      clearTimeout(slide.fallback);
      slideRef.current = null;
      updateIndicator();
    };
    slide.first = requestAnimationFrame(() => {
      slide.second = requestAnimationFrame(finish);
    });
    // Background/hidden documents may not run animation frames: never leave the pill on the previous tab.
    slide.fallback = setTimeout(finish, 120);
    slideRef.current = slide;
    return true;
  }, [measureIndicator, memoryKey, updateIndicator]);

  useEffect(() => () => {
    const slide = slideRef.current;
    if (!slide) return;
    cancelAnimationFrame(slide.first);
    cancelAnimationFrame(slide.second);
    clearTimeout(slide.fallback);
    slideRef.current = null;
  }, []);

  useIsomorphicLayoutEffect(() => {
    const isFirstMount = !mountedRef.current;
    mountedRef.current = true;
    if (isFirstMount && startFromRemembered()) return undefined;
    if (slideRef.current) return undefined; // a slide is in flight; it ends on the active tab
    updateIndicator();
    const activeEl = listRef.current?.querySelector('[role="tab"][aria-selected="true"]');
    const list = listRef.current;
    if (list && activeEl && list.scrollWidth > list.clientWidth) {
      const activeLeft = activeEl.offsetLeft;
      const activeRight = activeLeft + activeEl.offsetWidth;
      if (activeLeft < list.scrollLeft) list.scrollTo({ left: activeLeft, behavior: 'auto' });
      else if (activeRight > list.scrollLeft + list.clientWidth) {
        list.scrollTo({ left: activeRight - list.clientWidth, behavior: 'auto' });
      }
    }
    const raf = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(raf);
  }, [value, tabs, updateIndicator, startFromRemembered]);

  useEffect(() => {
    if (!listRef.current || typeof ResizeObserver === 'undefined') return;
    // ResizeObserver also fires once right after observe(); that initial call would snap a remembered pill to the new
    // tab before the old position is painted (no slide). Only react to real size changes.
    let lastWidth = listRef.current.offsetWidth;
    let lastHeight = listRef.current.offsetHeight;
    const observer = new ResizeObserver(() => {
      const node = listRef.current;
      if (!node || slideRef.current || (node.offsetWidth === lastWidth && node.offsetHeight === lastHeight)) return;
      lastWidth = node.offsetWidth;
      lastHeight = node.offsetHeight;
      updateIndicator();
    });
    observer.observe(listRef.current);
    return () => observer.disconnect();
  }, [updateIndicator]);

  const onKeyDown = (event) => {
    const idx = tabs.findIndex((t, i) => (t.value ?? t.id ?? i) === value);
    let next = null;
    if (event.key === 'ArrowRight') next = (idx + 1) % tabs.length;
    if (event.key === 'ArrowLeft') next = (idx - 1 + tabs.length) % tabs.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = tabs.length - 1;
    if (next == null) return;
    event.preventDefault();
    onChange(tabs[next].value ?? tabs[next].id ?? next);
    listRef.current?.querySelectorAll('[role="tab"]')[next]?.focus();
  };
  return (
    <div
      ref={listRef}
      role="tablist"
      data-rp-tab-size={size}
      data-rp-tab-variant={variant}
      aria-label={label}
      onKeyDown={onKeyDown}
      className={cx(
        'relative hide-scrollbar flex items-center max-w-full gap-1 overflow-x-auto',
        variant === 'line'
          ? 'border-b border-rp-line'
          : size === 'xs' || size === 'sm'
            ? 'w-fit h-8 rounded-xl border border-rp-line bg-rp-surface p-[3px]'
            : size === 'lg'
              ? 'w-fit h-12 rounded-2xl border border-rp-line bg-rp-surface p-1'
              : 'w-fit h-10 rounded-2xl border border-rp-line bg-rp-surface p-[3px]',
        fullWidth && variant !== 'line' && 'w-full!',
        fullWidthOnMobile && variant !== 'line' && 'max-sm:w-full!',
        className,
      )}
    >
      {/* Sliding Active Pill Indicator */}
      {variant === 'pill' && indicator && (
        <span
          aria-hidden="true"
          className={cx(
            'pointer-events-none absolute top-0 left-0 z-0',
            tone === 'segmented'
              ? 'rounded-xl bg-rp-tab-active-bg ring-1 ring-inset ring-rp-brand-border/80'
              : 'rounded-xl bg-rp-tab-active-bg ring-1 ring-inset ring-rp-brand-border/80',
            ready
              ? 'transition-[transform,width] duration-200 motion-reduce:transition-none'
              : 'opacity-0',
          )}
          style={{
            transform: `translate3d(${indicator.left}px, ${indicator.top}px, 0)`,
            width: `${indicator.width}px`,
            height: `${indicator.height}px`,
            transitionTimingFunction: 'var(--rp-ease, cubic-bezier(0.16, 1, 0.3, 1))',
          }}
        />
      )}

      {tabs.map((tab, idx) => {
        const tabValue = tab.value ?? tab.id ?? idx;
        const active = tabValue === value;
        const segmented = tone === 'segmented';
        const isSmall = size === 'xs' || size === 'sm';
        const isLarge = size === 'lg';
        const pillButtonSize = isSmall
          ? 'h-6 rounded-[8px] px-3'
          : isLarge
            ? 'h-[38px] rounded-xl px-5 text-[15px]'
            : 'h-8 rounded-xl px-4';
        return (
          <button
            key={tabValue}
            type="button"
            role="tab"
            id={`tab-${tabValue}`}
            data-testid={tab.testId}
            disabled={Boolean(tab.disabled)}
            title={tab.title ? tr(tab.title) : undefined}
            aria-selected={active}
            aria-controls={tab.panelId}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(tabValue)}
            className={cx(
              'rp-focus relative z-10 inline-flex cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap font-semibold transition-colors duration-200 disabled:pointer-events-none disabled:opacity-45',
              fullWidth && variant !== 'line'
                ? 'min-w-0 flex-1'
                : fullWidthOnMobile && variant !== 'line'
                  ? 'max-sm:min-w-0 max-sm:flex-1 sm:shrink-0'
                  : 'shrink-0',
              isSmall ? 'text-xs' : isLarge ? 'text-[15px]' : 'text-sm',
              variant === 'line'
                ? cx('-mb-px border-b-2 px-3 py-2.5', active ? 'border-rp-brand text-rp-brand-strong' : 'border-transparent text-rp-text-muted hover:text-rp-text')
                : cx(
                    pillButtonSize,
                    active
                      ? (!ready
                          ? (segmented ? 'bg-rp-tab-active-bg text-rp-brand-strong' : 'bg-rp-tab-active-bg text-rp-brand-strong')
                          : 'text-rp-brand-strong')
                      : 'text-rp-text-muted hover:bg-rp-brand-tint/45 hover:text-rp-brand-strong',
                  ),
            )}
          >
            {tab.icon && <tab.icon aria-hidden="true" className={isSmall ? 'h-3.5 w-3.5' : 'h-4 w-4'} />}
            {tr(tab.label)}
            {tab.count != null && (
              <CountBadge
                count={tab.count}
                size="sm"
                showZero={tab.showZero ?? false}
                tone={tab.countTone || 'danger'}
                ariaLabel={tab.countAriaLabel}
              />
            )}
            {/* Optional attention dot (e.g. an action is waiting in this tab); `dotLabel` is read by screen readers. */}
            {tab.dot && (
              <span className="relative -mt-2 inline-flex h-2 w-2 shrink-0">
                <span aria-hidden="true" className={cx('absolute inset-0 rounded-full', tab.dot === 'warning' ? 'bg-rp-warning' : tab.dot === 'brand' ? 'bg-rp-brand' : 'bg-rp-danger')} />
                {tab.dotLabel && <span className="sr-only">{tr(tab.dotLabel)}</span>}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
