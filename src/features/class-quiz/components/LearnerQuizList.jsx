import { useNavigate } from 'react-router-dom';
import { CalendarClock, ClipboardCheck, Eye, GraduationCap, Layers, PlayCircle, Timer } from 'lucide-react';
import { Badge, Button, Card, cx } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import { formatPercent, formatSkillLabel } from '@/features/cohorts/utils/skillLabels.js';
import { formatQuizDateTime, quizPath, quizResultPath, quizStatusMeta } from '../classQuizModel.js';

/**
 * Learner quiz cards — same responsive card grid and footer rules as the homework cards:
 * completed → "Xem chi tiết" left, result % right; other statuses → their CTA on the right; overdue → no start.
 */
export default function LearnerQuizList({ items = [], showCohortName = false, dense = false, focusAssignmentId = null }) {
  const { tr, trf } = useLocale();
  const navigate = useNavigate();

  return (
    <div className="@container">
      <ul className="m-0 grid list-none grid-cols-1 content-start items-stretch gap-3 p-0 @[640px]:grid-cols-2 @[980px]:grid-cols-3">
        {items.map((item) => {
          const meta = quizStatusMeta(item.status);
          const completed = item.status === 'Completed';
          const cta = {
            NotStarted: { label: 'Làm bài', variant: 'primary', icon: PlayCircle, to: quizPath(item.assignmentId) },
            InProgress: { label: 'Tiếp tục', variant: 'primary', icon: PlayCircle, to: quizPath(item.assignmentId) },
            Completed: { label: 'Xem chi tiết', variant: 'outline', icon: Eye, to: quizResultPath(item.assignmentId) },
          }[item.status];
          const focused = Number(focusAssignmentId) === item.assignmentId;
          return (
            <li key={item.assignmentId} className="rp-anim-fade min-w-0">
              <Card
                density={dense ? 'compact' : undefined}
                className={cx(
                  'flex h-full flex-col transition-[box-shadow,border-color] duration-200 hover:border-rp-brand-border/70 hover:shadow-rp-sm motion-reduce:transition-none',
                  dense ? 'gap-3' : 'gap-4',
                  focused && 'border-rp-brand-border shadow-rp-sm',
                )}
              >
                <div className="flex items-start gap-3">
                  <span aria-hidden="true" className={cx('flex shrink-0 items-center justify-center rounded-xl bg-rp-brand-tint text-rp-brand-strong', dense ? 'h-9 w-9' : 'h-10 w-10')}>
                    <ClipboardCheck className={dense ? 'h-[18px] w-[18px]' : 'h-5 w-5'} />
                  </span>
                  <h3 className={cx('m-0 min-w-0 flex-1 self-center break-words font-semibold leading-snug text-rp-text', dense ? 'line-clamp-1 text-[15px]' : 'line-clamp-2 text-base')} title={item.title}>
                    {item.title}
                  </h3>
                  <Badge tone={meta.tone} size="sm" icon={false} className="shrink-0">{tr(meta.label)}</Badge>
                </div>
                <div className={cx('min-w-0 flex-1', dense ? 'space-y-2' : 'space-y-2.5')}>
                  {showCohortName && item.cohortName && (
                    <p className="m-0 flex min-w-0 items-center gap-2 text-sm font-medium text-rp-text">
                      <GraduationCap aria-hidden="true" className="h-4 w-4 shrink-0 text-rp-text-muted" />
                      <span className="min-w-0 truncate" title={item.cohortName}>{item.cohortName}</span>
                    </p>
                  )}
                  <p className="m-0 flex min-w-0 items-center gap-2 text-[13.5px] text-rp-text-2">
                    <Layers aria-hidden="true" className="h-4 w-4 shrink-0 text-rp-text-muted" />
                    <span className="min-w-0 truncate">{(item.skills || []).map((s) => formatSkillLabel(s.skillCode, tr)).join(' · ')}</span>
                  </p>
                  <p className="m-0 flex items-center gap-2 text-[13.5px] tabular-nums text-rp-text-2">
                    <Timer aria-hidden="true" className="h-4 w-4 shrink-0 text-rp-text-muted" />
                    {trf('{0} câu · {1} phút', { 0: item.questionCount, 1: item.timeLimitMinutes })}
                  </p>
                  <p className={cx('m-0 flex items-center gap-2 text-[13.5px] tabular-nums text-rp-text-2', item.status === 'Overdue' && 'font-semibold text-rp-danger')}>
                    <CalendarClock aria-hidden="true" className="h-4 w-4 shrink-0 text-rp-text-muted" />
                    {trf('Hạn làm bài: {0}', { 0: formatQuizDateTime(item.dueAtUtc) })}
                  </p>
                </div>
                {cta && (
                  <div className={cx('flex min-h-[44px] items-center gap-3 border-t border-rp-line', dense ? 'pt-3' : 'pt-4', completed ? 'justify-between' : 'justify-end')}>
                    <Button variant={cta.variant} size="sm" icon={cta.icon} onClick={() => navigate(cta.to)}>
                      {tr(cta.label)}
                    </Button>
                    {completed && item.scorePercent != null && (
                      <span className={cx('font-bold leading-none tabular-nums text-rp-brand-strong', dense ? 'text-2xl' : 'text-[28px]')}>
                        {formatPercent(item.scorePercent)}
                      </span>
                    )}
                  </div>
                )}
              </Card>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
