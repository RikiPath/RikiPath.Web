import { useMemo, useState } from 'react';
import { cx } from '@/components/ui';
import { currentIntlTag, useLocale } from '@/locales/locale.js';
import { formatDate } from '@/utils/dateTimeFormat.js';
import { formatScore10 } from '../competencyModel.js';

const W = 640;
const H = 240;
const PAD = { top: 22, right: 12, bottom: 30, left: 34 };
const TICKS = [0, 2, 4, 6, 8, 10];

/**
 * Published homework scores over time on the 0–10 scale (Sakura bars). Only graded, published results are plotted;
 * ungraded homework is never drawn as 0. It describes homework results, not JLPT competency.
 */
export default function HomeworkScoreChart({ points = [], className }) {
  const { tr } = useLocale();
  const intlTag = currentIntlTag();
  const [activeIndex, setActiveIndex] = useState(null);

  const bars = useMemo(() => {
    const innerW = W - PAD.left - PAD.right;
    const innerH = H - PAD.top - PAD.bottom;
    const n = Math.max(points.length, 1);
    const slot = innerW / n;
    const barW = Math.min(36, slot * 0.56);
    return points.map((p, i) => {
      const numericScore = Number(p.score10);
      if (p.score10 == null || p.score10 === '' || !Number.isFinite(numericScore)) return null;
      const value = Math.max(0, Math.min(10, numericScore));
      const h = (innerH * value) / 10;
      return {
        ...p,
        index: i,
        value,
        x: PAD.left + slot * i + (slot - barW) / 2,
        y: PAD.top + innerH - h,
        w: barW,
        h,
        cx: PAD.left + slot * i + slot / 2,
      };
    }).filter(Boolean);
  }, [points]);

  const active = activeIndex != null ? bars[activeIndex] : null;
  const innerH = H - PAD.top - PAD.bottom;

  return (
    <div className={cx('relative', className)}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={tr('Biểu đồ điểm bài tập đã chấm theo thời gian (thang 10)')}
        className="block h-auto w-full select-none"
      >
        {TICKS.map((t) => {
          const y = PAD.top + innerH - (innerH * t) / 10;
          return (
            <g key={t}>
              <line
                x1={PAD.left}
                x2={W - PAD.right}
                y1={y}
                y2={y}
                stroke="var(--color-rp-line)"
                strokeDasharray={t === 0 ? undefined : '2 4'}
              />
              <text x={PAD.left - 8} y={y + 3.5} textAnchor="end" fontSize="10.5" fill="var(--color-rp-text-muted)">
                {t}
              </text>
            </g>
          );
        })}
        {bars.map((b) => (
          <g key={b.assignmentId ?? b.index}>
            <rect
              x={b.x}
              y={b.y}
              width={b.w}
              height={Math.max(b.h, 1.5)}
              rx="5"
              fill="var(--color-rp-brand)"
              fillOpacity={activeIndex == null || activeIndex === b.index ? 0.92 : 0.45}
              className="rp-bar-grow transition-[fill-opacity] duration-200 motion-reduce:transition-none"
              style={{ transformOrigin: `${b.cx}px ${PAD.top + innerH}px`, animationDelay: `${Math.min(b.index, 12) * 40}ms` }}
            />
            {(bars.length <= 16 || activeIndex === b.index) && (
              <text
                x={b.cx}
                y={Math.max(PAD.top - 6, b.y - 6)}
                textAnchor="middle"
                fontSize="11"
                fontWeight="700"
                fill="var(--color-rp-brand-strong)"
                className="pointer-events-none tabular-nums"
              >
                {new Intl.NumberFormat(intlTag, { maximumFractionDigits: 2 }).format(b.value)}
              </text>
            )}
            <text
              x={b.cx}
              y={H - PAD.bottom + 16}
              textAnchor="middle"
              fontSize="10.5"
              fill="var(--color-rp-text-muted)"
            >
              {b.index + 1}
            </text>
            <rect
              x={b.cx - Math.max(b.w, 22) / 2}
              y={PAD.top}
              width={Math.max(b.w, 22)}
              height={innerH}
              fill="transparent"
              tabIndex={0}
              role="button"
              aria-label={`${b.title}: ${formatScore10(b.score10, intlTag)}`}
              className="cursor-pointer focus:outline-none"
              onMouseEnter={() => setActiveIndex(b.index)}
              onMouseLeave={() => setActiveIndex(null)}
              onFocus={() => setActiveIndex(b.index)}
              onBlur={() => setActiveIndex(null)}
            />
          </g>
        ))}
      </svg>

      {active && (
        <div
          role="status"
          className="pointer-events-none absolute right-2 top-1 z-10 w-56 rounded-xl border border-rp-line-strong bg-rp-surface/95 p-3 text-xs shadow-rp-pop backdrop-blur-sm rp-anim-fade"
        >
          <p className="line-clamp-2 font-semibold text-rp-text">{active.title}</p>
          <p className="mt-1 flex items-center justify-between gap-2">
            <span className="text-rp-text-muted">{tr('Điểm')}</span>
            <strong className="tabular-nums text-rp-brand-strong">{formatScore10(active.score10, intlTag)}</strong>
          </p>
          <p className="mt-0.5 flex items-center justify-between gap-2">
            <span className="text-rp-text-muted">{tr('Ngày chấm')}</span>
            <span className="tabular-nums text-rp-text-2">{formatDate(active.gradedAtUtc, '—')}</span>
          </p>
        </div>
      )}
    </div>
  );
}
