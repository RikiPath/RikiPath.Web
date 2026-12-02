import { useMemo, useState } from 'react';
import { cx } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import { formatPercent, formatSkillLabel } from '@/features/cohorts/utils/skillLabels.js';
import { formatDate } from '@/utils/dateTimeFormat.js';
import { SKILL_CHART_COLORS } from '../competencyModel.js';

const W = 640;
const H = 212;
const PAD = { top: 14, right: 18, bottom: 30, left: 40 };
const TICKS = [0, 20, 40, 60, 80, 100];

/**
 * In-course skill development across completed quizzes (0–100% correct per skill, one line per skill).
 * A quiz that did not test a skill leaves a gap for that skill (never drawn as 0%).
 */
export default function SkillTrendChart({ results = [], className }) {
  const { tr } = useLocale();
  const [active, setActive] = useState(null);
  const [hidden, setHidden] = useState({});

  const model = useMemo(() => {
    const innerW = W - PAD.left - PAD.right;
    const innerH = H - PAD.top - PAD.bottom;
    const n = results.length;
    const x = (i) => PAD.left + (n <= 1 ? innerW / 2 : (innerW * i) / (n - 1));
    const y = (v) => PAD.top + innerH - (innerH * Math.max(0, Math.min(100, v))) / 100;
    const skills = Object.keys(SKILL_CHART_COLORS).filter((code) => results.some((r) => r.skills?.some((s) => s.skillCode === code)));
    const series = skills.map((code) => ({
      code,
      color: SKILL_CHART_COLORS[code],
      points: results.map((r, i) => {
        const s = r.skills?.find((k) => k.skillCode === code);
        return s ? { i, x: x(i), y: y(s.scorePercent), value: s.scorePercent, correct: s.correctCount, total: s.totalCount } : null;
      }),
    }));
    return { series, x, y, innerH };
  }, [results]);

  const segments = (points) => {
    const runs = [];
    let run = [];
    for (const p of points) {
      if (p) run.push(p);
      else if (run.length) { runs.push(run); run = []; }
    }
    if (run.length) runs.push(run);
    return runs;
  };

  const activeQuiz = active != null ? results[active] : null;

  return (
    <div className={cx('relative', className)}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={tr('Biểu đồ phát triển kỹ năng qua các bài kiểm tra')} className="block h-auto w-full select-none">
        {TICKS.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={W - PAD.right} y1={model.y(t)} y2={model.y(t)} stroke="var(--color-rp-line)" strokeDasharray={t === 0 ? undefined : '2 4'} />
            <text x={PAD.left - 8} y={model.y(t) + 3.5} textAnchor="end" fontSize="10.5" fill="var(--color-rp-text-muted)">{t}%</text>
          </g>
        ))}
        {results.map((r, i) => (
          <text key={r.assignmentId ?? i} x={model.x(i)} y={H - PAD.bottom + 17} textAnchor="middle" fontSize="10.5" fill="var(--color-rp-text-muted)">
            {i + 1}
          </text>
        ))}
        {active != null && (
          <line x1={model.x(active)} x2={model.x(active)} y1={PAD.top} y2={PAD.top + model.innerH} stroke="var(--color-rp-line-strong)" />
        )}
        {model.series.filter((s) => !hidden[s.code]).map((s) => (
          <g key={s.code} className="rp-radar-reveal motion-reduce:animate-none">
            {segments(s.points).map((run) => (
              run.length > 1 ? (
                <polyline
                  key={`${s.code}-${run[0].i}`}
                  points={run.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
                  fill="none"
                  stroke={s.color}
                  strokeWidth="2.4"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              ) : null
            ))}
            {s.points.filter(Boolean).map((p) => (
              <circle
                key={`${s.code}-pt-${p.i}`}
                cx={p.x}
                cy={p.y}
                r={active === p.i ? 5 : 4}
                fill={active === p.i ? s.color : 'var(--color-rp-surface)'}
                stroke={s.color}
                strokeWidth="2.2"
              />
            ))}
          </g>
        ))}
        {results.map((r, i) => {
          const left = i === 0 ? PAD.left : (model.x(i - 1) + model.x(i)) / 2;
          const right = i === results.length - 1 ? W - PAD.right : (model.x(i) + model.x(i + 1)) / 2;
          return (
            <rect
              key={`hit-${r.assignmentId ?? i}`}
              x={left}
              y={PAD.top}
              width={Math.max(right - left, 1)}
              height={model.innerH}
              fill="transparent"
              tabIndex={0}
              role="button"
              aria-label={`${r.title}: ${formatPercent(r.scorePercent)}`}
              className="cursor-pointer focus:outline-none"
              onMouseEnter={() => setActive(i)}
              onMouseLeave={() => setActive(null)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
            />
          );
        })}
      </svg>

      <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
        {model.series.map((s) => (
          <button
            key={s.code}
            type="button"
            aria-pressed={!hidden[s.code]}
            onClick={() => setHidden((prev) => {
              const next = { ...prev, [s.code]: !prev[s.code] };
              return model.series.every((x) => next[x.code]) ? prev : next;
            })}
            className={cx(
              'rp-focus inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold transition-opacity duration-150',
              hidden[s.code] ? 'border-rp-line text-rp-text-muted opacity-55' : 'border-rp-line bg-rp-surface text-rp-text',
            )}
          >
            <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} />
            {formatSkillLabel(s.code, tr)}
          </button>
        ))}
      </div>

      {activeQuiz && (
        <div role="status" className="rp-anim-fade pointer-events-none absolute right-2 top-1 z-10 w-60 rounded-xl border border-rp-line-strong bg-rp-surface/95 p-3 text-xs shadow-rp-pop backdrop-blur-sm">
          <p className="line-clamp-2 font-semibold text-rp-text">{activeQuiz.title}</p>
          <p className="mt-0.5 tabular-nums text-rp-text-muted">{formatDate(activeQuiz.completedAtUtc, '—')}</p>
          <div className="mt-1.5 space-y-1">
            {model.series.filter((s) => !hidden[s.code]).map((s) => {
              const p = s.points[active];
              if (!p) return null;
              return (
                <div key={s.code} className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-rp-text-2">
                    <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} />
                    {formatSkillLabel(s.code, tr)}
                  </span>
                  <span className="tabular-nums text-rp-text">
                    <strong>{formatPercent(p.value)}</strong>
                    <span className="ml-1 text-rp-text-muted">({p.correct}/{p.total})</span>
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
