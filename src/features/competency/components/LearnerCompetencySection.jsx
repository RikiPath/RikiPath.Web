import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, ClipboardList, PlayCircle } from 'lucide-react';
import { Badge, Banner, Button, Card, ContextualErrorState, SakuraLoader, Skeleton, cx } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import { formatSkillLabel } from '@/features/cohorts/utils/skillLabels.js';
import { formatJlptLevel } from '@/utils/jlptLevel.js';
import {
  competencyKeys,
  getCourseFinalAssessment,
  getLearnerCourseCompetency,
} from '../competencyApi.js';
import { resolveCompetencyTab } from '../competencyModel.js';
import CompetencyProfileView from './CompetencyProfileView.jsx';
import { quizResultPath } from '@/features/class-quiz/classQuizModel.js';
import { finalAssessmentPath, isActionableFinalAvailability } from '@/features/cohorts/utils/courseLifecycleState.js';

const FINAL_STATE_META = Object.freeze({
  Available: { tone: 'warning', label: 'Chưa làm', cta: 'Bắt đầu làm bài ngay', icon: ArrowRight },
  InProgress: { tone: 'warning', label: 'Đang làm dở', cta: 'Tiếp tục làm bài', icon: PlayCircle },
  PendingSubmission: { tone: 'warning', label: 'Đã hết giờ', cta: 'Nộp bài và xem kết quả', icon: ArrowRight },
});

/** End-of-course assessment card for the Learner (status + one CTA). Hidden once the result is available. */
function FinalAssessmentCard({ enrollmentId, status, featured = false }) {
  const { tr, trf } = useLocale();
  const navigate = useNavigate();
  if (!status) return null;
  if (status.availability === 'NotOpen') {
    return <Banner tone="info">{tr('Bài kiểm tra năng lực cuối khóa sẽ mở ngay sau khi hoàn thành buổi học cuối.')}</Banner>;
  }
  if (status.availability === 'NotEligible') {
    return <Banner tone="warning">{tr('Ghi danh của bạn không còn hiệu lực để thực hiện bài kiểm tra năng lực cuối khóa.')}</Banner>;
  }
  const meta = FINAL_STATE_META[status.availability];
  if (!meta) return null;
  const Icon = meta.icon;
  const skills = (status.plannedSkillCodes || []).map((c) => formatSkillLabel(c, tr)).join(' · ');
  return (
    <Card className={cx('flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5', featured && 'border-rp-brand-border bg-gradient-to-br from-rp-brand-tint/60 via-rp-surface to-rp-surface')}>
      <div className="flex min-w-0 items-start gap-3">
        <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-rp-brand-soft bg-rp-brand-tint text-rp-brand-strong">
          <ClipboardList className="h-5 w-5" />
        </span>
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[15px] font-bold text-rp-text">{tr('Kiểm tra năng lực cuối khóa')}</h2>
            <Badge tone={meta.tone} size="sm" icon={false}>{tr(meta.label)}</Badge>
          </div>
          <p className="text-[13px] text-rp-text-2">
            {[
              status.plannedLevelCodes?.length ? status.plannedLevelCodes.map((c) => formatJlptLevel(c)).join('–') : null,
              status.plannedQuestionCount ? trf('{0} câu', { 0: status.plannedQuestionCount }) : null,
              status.timeLimitMinutes ? trf('{0} phút', { 0: status.timeLimitMinutes }) : null,
              trf('{0} lượt làm bài', { 0: status.attemptLimit }),
            ].filter(Boolean).join(' · ')}
          </p>
          {skills && <p className="text-[12px] text-rp-text-muted">{skills}</p>}
          {featured && (
            <p className="text-[12.5px] text-rp-text-2">{tr('Lớp học đã hoàn thành. Làm bài để so sánh năng lực cuối khóa với đầu vào.')}</p>
          )}
        </div>
      </div>
      <Button variant="primary" size={featured ? 'lg' : 'md'} iconRight={Icon} className="max-sm:w-full" onClick={() => navigate(finalAssessmentPath(enrollmentId))}>
        {tr(meta.cta)}
      </Button>
    </Card>
  );
}

/**
 * Class Workspace › Năng lực for the Learner. Same profile payload and components as the Mentor view,
 * scoped by the Backend to the learner's own enrollment.
 */
export default function LearnerCompetencySection({ enrollmentId }) {
  const { tr } = useLocale();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = resolveCompetencyTab(searchParams.get('tab'));

  const profileQuery = useQuery({
    queryKey: competencyKeys.learner(enrollmentId),
    queryFn: () => getLearnerCourseCompetency(enrollmentId),
    enabled: Boolean(enrollmentId),
    staleTime: 30_000,
    retry: (count, err) => err?.status !== 403 && err?.status !== 404 && count < 1,
  });
  const finalQuery = useQuery({
    queryKey: competencyKeys.final(enrollmentId),
    queryFn: () => getCourseFinalAssessment(enrollmentId),
    enabled: Boolean(enrollmentId),
    staleTime: 15_000,
    retry: false,
  });

  function handleTabChange(next) {
    setSearchParams((prev) => {
      const params = new URLSearchParams(prev);
      if (next === 'baseline') params.delete('tab');
      else params.set('tab', next);
      return params;
    }, { replace: true });
  }

  if (profileQuery.isError) {
    return (
      <Card>
        <ContextualErrorState
          error={profileQuery.error}
          title={tr('Không thể tải hồ sơ năng lực')}
          onRetry={() => profileQuery.refetch()}
          retrying={profileQuery.isFetching}
        />
      </Card>
    );
  }
  if (profileQuery.isLoading || !profileQuery.data) {
    return (
      <Card className="p-8">
        <SakuraLoader variant="section" context="cohort" label={tr('Đang tải hồ sơ năng lực...')} />
      </Card>
    );
  }

  const finalStatus = finalQuery.data || null;
  // Class completed and the test can still be taken: pin the invitation above every competency sub-tab.
  const pinnedInvite = Boolean(finalStatus && isActionableFinalAvailability(finalStatus.availability));
  const finalAction = finalQuery.isLoading
    ? <Skeleton className="h-[88px] w-full" rounded="rounded-rp-card" />
    : pinnedInvite
      ? <Banner tone="info">{tr('Hoàn thành bài kiểm tra năng lực cuối khóa ở phía trên để xem mức tiến bộ so với đầu vào.')}</Banner>
      : finalStatus && finalStatus.availability !== 'Completed'
        ? <FinalAssessmentCard enrollmentId={enrollmentId} status={finalStatus} />
        : null;

  return (
    <div className="space-y-4">
      {pinnedInvite && <FinalAssessmentCard enrollmentId={enrollmentId} status={finalStatus} featured />}
      <CompetencyProfileView
        profile={profileQuery.data}
        role="learner"
        tab={activeTab}
        onTabChange={handleTabChange}
        finalAction={finalAction}
        quizLink={(r) => quizResultPath(r.assignmentId)}
      />
    </div>
  );
}
