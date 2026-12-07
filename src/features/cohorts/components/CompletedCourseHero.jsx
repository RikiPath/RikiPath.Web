import { ArrowRight, Award, CalendarCheck2, ClipboardCheck, MessageSquareHeart, PlayCircle, Send, Trophy } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Badge, Button, Card, ProgressBar, Skeleton, cx } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import { formatJlptLevel } from '@/utils/jlptLevel.js';
import { formatDate } from '@/utils/dateTimeFormat.js';
import { formatPercent, formatPercentagePointDelta } from '@/features/cohorts/utils/skillLabels.js';
import { COURSE_LIFECYCLE_STATES, finalAssessmentPath } from '@/features/cohorts/utils/courseLifecycleState.js';

const PENDING_CTA = Object.freeze({
  Available: { label: 'Làm bài kiểm tra năng lực cuối khóa', icon: ArrowRight },
  InProgress: { label: 'Tiếp tục bài kiểm tra năng lực cuối khóa', icon: PlayCircle },
  PendingSubmission: { label: 'Nộp bài và xem kết quả', icon: Send },
});

function HeroIcon({ icon: Icon, tone = 'brand' }) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        'hidden h-12 w-12 shrink-0 items-center justify-center rounded-2xl border sm:flex',
        tone === 'success'
          ? 'border-rp-success/30 bg-rp-success-bg text-rp-success'
          : 'border-rp-brand-border bg-rp-surface text-rp-brand-strong',
      )}
    >
      <Icon className="h-6 w-6" />
    </span>
  );
}

function ResultStat({ label, value, tone }) {
  return (
    <div className="min-w-0 rounded-xl border border-rp-line bg-rp-surface px-2.5 py-2 sm:px-3.5 sm:py-2.5">
      <dt className="truncate text-[11.5px] font-medium text-rp-text-muted sm:text-[12px]">{label}</dt>
      <dd className={cx('mt-0.5 text-base font-bold tabular-nums sm:text-lg', tone === 'up' ? 'text-rp-success' : tone === 'down' ? 'text-rp-danger' : 'text-rp-text')}>
        {value}
      </dd>
    </div>
  );
}

/**
 * Full-width hero shown at the top of "Tổng quan" once the class is completed.
 * - completed_pending_final: invites the learner to the end-of-course competency assessment (primary CTA of the page).
 * - completed_finalized: course result summary + links to the progress report and to "Nhận xét lớp".
 */
export default function CompletedCourseHero({
  state,
  courseTitle,
  enrollmentId,
  finalStatus = null,
  finalLoading = false,
  profile = null,
  reviewPending = false,
  onOpenProgress,
  onOpenReview,
}) {
  const { tr, trf } = useLocale();
  const navigate = useNavigate();

  if (finalLoading && !finalStatus) {
    return <Skeleton className="h-[168px] w-full" rounded="rounded-rp-card" />;
  }

  if (state === COURSE_LIFECYCLE_STATES.COMPLETED_PENDING_FINAL) {
    const cta = PENDING_CTA[finalStatus?.availability] || PENDING_CTA.Available;
    const meta = [
      finalStatus?.plannedLevelCodes?.length
        ? finalStatus.plannedLevelCodes.map((code) => formatJlptLevel(code)).join('–')
        : formatJlptLevel(finalStatus?.levelCode || ''),
      finalStatus?.plannedQuestionCount ? trf('{0} câu hỏi', { 0: finalStatus.plannedQuestionCount }) : null,
      finalStatus?.timeLimitMinutes ? trf('Khoảng {0} phút', { 0: finalStatus.timeLimitMinutes }) : null,
    ].filter(Boolean);
    return (
      <Card className="relative overflow-hidden border-rp-brand-border bg-gradient-to-br from-rp-brand-tint/70 via-rp-surface to-rp-surface p-5 sm:p-6">
        <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            <HeroIcon icon={Trophy} />
            <div className="min-w-0 space-y-1.5">
              <p className="m-0 text-[12px] font-bold uppercase tracking-[0.06em] text-rp-brand-strong">{tr('Khóa học đã hoàn thành 100%')}</p>
              <h2 className="m-0 text-lg font-bold leading-snug text-rp-text sm:text-xl [overflow-wrap:anywhere]">
                {trf('Chúc mừng bạn đã hoàn thành lớp {0}!', { 0: courseTitle })}
              </h2>
              <p className="m-0 max-w-2xl text-[13.5px] leading-6 text-rp-text-2">
                {tr('Hãy làm bài kiểm tra năng lực cuối khóa để đo lường mức tiến bộ so với đầu vào và mở khóa báo cáo tổng kết cùng giáo viên.')}
              </p>
              {meta.length > 0 && (
                <p className="m-0 flex flex-wrap items-center gap-x-2 text-[12.5px] font-medium tabular-nums text-rp-text-muted">
                  <ClipboardCheck aria-hidden="true" className="h-3.5 w-3.5 text-rp-brand" />
                  {meta.join(' · ')}
                </p>
              )}
            </div>
          </div>
          <Button
            variant="primary"
            size="lg"
            iconRight={cta.icon}
            className="w-full shrink-0 md:w-auto"
            onClick={() => navigate(finalAssessmentPath(enrollmentId))}
          >
            {tr(cta.label)}
          </Button>
        </div>
      </Card>
    );
  }

  const final = profile?.finalAssessment || null;
  const comparison = profile?.comparison || null;
  const finished = finalStatus?.availability === 'Completed' || final?.availability === 'Completed';
  const delta = comparison?.isComparable ? Number(comparison.overallDeltaPercent) : null;
  const hasDelta = Number.isFinite(delta);

  return (
    <Card className="relative overflow-hidden border-rp-success/25 bg-gradient-to-br from-rp-success-bg/70 via-rp-surface to-rp-surface p-5 sm:p-6">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-start gap-4">
          <HeroIcon icon={Award} tone="success" />
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <p className="m-0 text-[12px] font-bold uppercase tracking-[0.06em] text-rp-success">{tr('Khóa học đã hoàn tất')}</p>
              {finished && final?.passed != null && (
                <Badge tone={final.passed ? 'success' : 'warning'} size="sm" icon={false}>
                  {tr(final.passed ? 'Đạt yêu cầu cuối khóa' : 'Chưa đạt yêu cầu cuối khóa')}
                </Badge>
              )}
            </div>
            <h2 className="m-0 text-lg font-bold leading-snug text-rp-text sm:text-xl [overflow-wrap:anywhere]">
              {trf('Tổng kết lớp {0}', { 0: courseTitle })}
            </h2>
            <p className="m-0 max-w-2xl text-[13.5px] leading-6 text-rp-text-2">
              {finished
                ? tr('Bạn đã hoàn thành bài kiểm tra năng lực cuối khóa. Xem báo cáo để biết kỹ năng nào đã tiến bộ và nên ôn tiếp phần nào.')
                : tr('Ghi danh của bạn không còn hiệu lực để thực hiện bài kiểm tra năng lực cuối khóa.')}
            </p>
            {finished && (
              <dl className="m-0 grid max-w-xl grid-cols-3 gap-2 pt-2 sm:gap-2.5">
                <ResultStat
                  label={tr('Điểm cuối khóa')}
                  value={final?.overallScorePercent != null ? formatPercent(final.overallScorePercent) : '—'}
                />
                <ResultStat
                  label={tr('So với đầu vào')}
                  value={hasDelta ? formatPercentagePointDelta(delta) : '—'}
                  tone={hasDelta ? (delta > 0 ? 'up' : delta < 0 ? 'down' : undefined) : undefined}
                />
                {final?.correctCount != null && final?.totalQuestions ? (
                  <ResultStat label={tr('Số câu đúng')} value={`${final.correctCount}/${final.totalQuestions}`} />
                ) : null}
              </dl>
            )}
          </div>
        </div>
        <div className="flex w-full shrink-0 flex-col gap-2.5 sm:w-auto sm:flex-row lg:w-[300px] lg:flex-col">
          {finished && (
            <Button variant="primary" size="lg" iconRight={ArrowRight} className="w-full sm:w-auto lg:w-full" onClick={onOpenProgress}>
              {tr('Xem báo cáo tiến bộ chi tiết')}
            </Button>
          )}
          {reviewPending && (
            <Button variant="secondary" size="lg" icon={MessageSquareHeart} className="w-full sm:w-auto lg:w-full" onClick={onOpenReview}>
              {tr('Gửi nhận xét về lớp học & giáo viên')}
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}

/** Compact replacement for the session list once the class is completed. */
export function CompletedScheduleSummary({ completedSessions, totalSessions, startsAt, endsAt, onOpenHistory }) {
  const { tr, trf } = useLocale();
  const range = [formatDate(startsAt, ''), formatDate(endsAt, '')].filter(Boolean).join(' – ');
  return (
    <Card className="space-y-3 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rp-success-bg text-rp-success">
            <CalendarCheck2 className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h2 className="m-0 text-sm font-bold text-rp-text">{tr('Lịch học chính thức')}</h2>
            <p className="m-0 mt-0.5 text-[13px] tabular-nums text-rp-text-2">
              {trf('Đã hoàn thành {0}/{1} buổi học', { 0: completedSessions, 1: totalSessions })}
              {range ? ` · ${range}` : ''}
            </p>
          </div>
        </div>
        <Button variant="ghost" size="sm" iconRight={ArrowRight} onClick={onOpenHistory}>
          {tr('Xem lịch sử buổi học & điểm danh')}
        </Button>
      </div>
      <ProgressBar
        value={completedSessions}
        max={totalSessions || 1}
        tone="success"
        size="md"
        label={trf('Tiến trình khóa học {0}/{1} buổi', { 0: completedSessions, 1: totalSessions })}
      />
    </Card>
  );
}
