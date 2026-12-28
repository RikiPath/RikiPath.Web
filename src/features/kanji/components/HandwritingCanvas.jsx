import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { cx } from '@/components/ui';

const GUIDE_BG = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none">'
  + '<path d="M50 0V100M0 50H100" stroke="#EAE4E6" stroke-width="0.6" stroke-dasharray="2.2 2.2" fill="none" vector-effect="non-scaling-stroke"/>'
  + '<path d="M0 0L100 100M100 0L0 100" stroke="#F3EFF0" stroke-width="0.5" stroke-dasharray="1.5 2.5" fill="none" vector-effect="non-scaling-stroke"/>'
  + '</svg>',
)}")`;

const STROKE_COLOR = '#231B20';
const STROKE_WIDTH_PX = 8.5;

function configureContext(ctx, dpr) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.strokeStyle = STROKE_COLOR;
  ctx.lineWidth = STROKE_WIDTH_PX;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
}

function drawStrokePolyline(ctx, pts) {
  if (!pts.length) return;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  if (pts.length === 1) {
    ctx.lineTo(pts[0][0] + 0.01, pts[0][1] + 0.01);
  } else {
    for (let i = 1; i < pts.length; i += 1) {
      ctx.lineTo(pts[i][0], pts[i][1]);
    }
  }
  ctx.stroke();
}

/**
 * Shared HiDPI Pointer-Events drawing canvas for mouse, touch, and stylus input.
 * Captures vector stroke polylines in CSS pixel coordinates without firing React updates per move.
 */
const HandwritingCanvas = forwardRef(function HandwritingCanvas(
  {
    maxSize = 300,
    minSize = 220,
    onChange,
    ariaLabel,
    disabled = false,
    className,
  },
  ref,
) {
  const containerRef = useRef(null);
  const canvasRef = useRef(null);
  const strokesRef = useRef([]);
  const activeStrokeRef = useRef(null);
  const activePointerIdRef = useRef(null);
  const [cssSize, setCssSize] = useState(maxSize);
  const onChangeRef = useRef(onChange);

  useLayoutEffect(() => {
    onChangeRef.current = onChange;
  });

  const redrawAll = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
    const width = cssSize;
    const height = cssSize;
    const targetW = Math.round(width * dpr);
    const targetH = Math.round(height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, targetW, targetH);
    configureContext(ctx, dpr);
    for (const stroke of strokesRef.current) {
      drawStrokePolyline(ctx, stroke);
    }
    if (activeStrokeRef.current) {
      drawStrokePolyline(ctx, activeStrokeRef.current);
    }
  }, [cssSize]);

  useEffect(() => {
    const host = containerRef.current;
    if (!host || typeof window === 'undefined') return undefined;
    const measure = () => {
      const avail = Math.floor(host.clientWidth || maxSize);
      const next = Math.max(minSize, Math.min(maxSize, avail));
      setCssSize((prev) => (prev === next ? prev : next));
    };
    measure();
    if (typeof ResizeObserver !== 'function') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    return () => observer.disconnect();
  }, [maxSize, minSize]);

  useLayoutEffect(() => {
    redrawAll();
  }, [redrawAll]);

  useEffect(() => () => {
    activeStrokeRef.current = null;
    activePointerIdRef.current = null;
  }, []);

  const notifyChange = useCallback(() => {
    onChangeRef.current?.(strokesRef.current, cssSize);
  }, [cssSize]);

  useImperativeHandle(
    ref,
    () => ({
      undo() {
        if (!strokesRef.current.length) return [];
        strokesRef.current = strokesRef.current.slice(0, -1);
        activeStrokeRef.current = null;
        activePointerIdRef.current = null;
        redrawAll();
        notifyChange();
        return strokesRef.current;
      },
      clear() {
        strokesRef.current = [];
        activeStrokeRef.current = null;
        activePointerIdRef.current = null;
        redrawAll();
        notifyChange();
      },
      getStrokes() {
        return strokesRef.current;
      },
      getCanvasSize() {
        return cssSize;
      },
    }),
    [cssSize, notifyChange, redrawAll],
  );

  const toLocalPoint = (event) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const scaleX = cssSize / rect.width;
    const scaleY = cssSize / rect.height;
    return [
      Math.max(0, Math.min(cssSize, (event.clientX - rect.left) * scaleX)),
      Math.max(0, Math.min(cssSize, (event.clientY - rect.top) * scaleY)),
    ];
  };

  const handlePointerDown = (event) => {
    if (disabled) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (activePointerIdRef.current !== null) return;
    event.preventDefault();
    const pt = toLocalPoint(event);
    if (!pt) return;

    activePointerIdRef.current = event.pointerId;
    activeStrokeRef.current = [pt];
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Ignore synthetic events without active pointer capture support
    }

    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) {
      const dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
      configureContext(ctx, dpr);
      drawStrokePolyline(ctx, activeStrokeRef.current);
    }
  };

  const handlePointerMove = (event) => {
    if (disabled || activePointerIdRef.current !== event.pointerId || !activeStrokeRef.current) return;
    event.preventDefault();

    const coalesced = typeof event.nativeEvent?.getCoalescedEvents === 'function'
      ? event.nativeEvent.getCoalescedEvents()
      : null;
    const samples = coalesced && coalesced.length > 0 ? coalesced : [event];

    const ctx = canvasRef.current?.getContext('2d');
    const dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
    if (ctx) configureContext(ctx, dpr);

    const stroke = activeStrokeRef.current;
    for (const sample of samples) {
      const pt = toLocalPoint(sample);
      if (!pt) continue;
      const last = stroke[stroke.length - 1];
      if (last && Math.hypot(pt[0] - last[0], pt[1] - last[1]) < 1.2) continue;
      stroke.push(pt);
      if (ctx && last) {
        ctx.beginPath();
        ctx.moveTo(last[0], last[1]);
        ctx.lineTo(pt[0], pt[1]);
        ctx.stroke();
      }
    }
  };

  const commitActiveStroke = (event, cancelled = false) => {
    if (activePointerIdRef.current !== event.pointerId) return;
    try {
      if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Ignore release errors
    }

    const stroke = activeStrokeRef.current;
    activePointerIdRef.current = null;
    activeStrokeRef.current = null;

    if (cancelled) {
      redrawAll();
      return;
    }

    if (stroke && stroke.length > 0) {
      strokesRef.current = [...strokesRef.current, stroke];
      notifyChange();
    }
  };

  return (
    <div ref={containerRef} className={cx('flex w-full justify-center', className)}>
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={ariaLabel}
        style={{
          width: `${cssSize}px`,
          height: `${cssSize}px`,
          backgroundImage: GUIDE_BG,
          backgroundSize: '100% 100%',
          touchAction: 'none',
          WebkitUserSelect: 'none',
          WebkitTouchCallout: 'none',
        }}
        className={cx(
          'block touch-none select-none rounded-[24px] border border-rp-line bg-white shadow-rp-xs',
          disabled ? 'cursor-not-allowed opacity-70' : 'cursor-crosshair',
        )}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => commitActiveStroke(e, false)}
        onPointerCancel={(e) => commitActiveStroke(e, true)}
      />
    </div>
  );
});

export default HandwritingCanvas;
