import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { MentorShell } from '@/layouts';
import {
  BackButton,
  Button,
  Card,
  ContextualErrorState,
  PageContainer,
  RefreshButton,
  SakuraLoader,
  UserAvatar,
} from '@/components/ui';
import { AdminStatusBadge } from '@/features/admin/components/AdminPrimitives.jsx';
import { competencyKeys, getMentorLearnerCompetency } from '@/features/competency/competencyApi.js';
import CompetencyProfileView from '@/features/competency/components/CompetencyProfileView.jsx';
import { resolveCompetencyTab } from '@/features/competency/competencyModel.js';
import { formatDate } from '@/utils/dateTimeFormat.js';
import { formatJlptLevel } from '@/utils/jlptLevel.js';
import { useLocale } from '@/locales/locale.js';

/** Learning status from the enrollment + class lifecycle (never from the device clock). */
function resolveLearnerStatus(enrollmentStatus, cohortStatus, hasClassStarted) {
  if (enrollmentStatus === 'Completed' || cohortStatus === 'Completed') return { tone: 'success', label: 'Đã hoàn thành khóa học' };
  if (cohortStatus === 'Cancelled') return { tone: 'danger', label: 'Lớp đã hủy' };
  if (!hasClassStarted) return { tone: 'info', label: 'Đã ghi danh' };
  return { tone: 'brand', label: 'Đang học' };
}

export default function MentorLearnerCompetencyPage() {
  const { tr, trf } = useLocale();
  const navigate = useNavigate();
  const { cohortId, learnerId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();

  const numericCohortId = Number(cohortId);
  const numericLearnerId = Number(learnerId);
  const validParams = Number.isInteger(numericCohortId) && numericCohortId > 0
    && Number.isInteger(numericLearnerId) && numericLearnerId > 0;
  const activeTab = resolveCompetencyTab(searchParams.get('tab'));

  const query = useQuery({
    queryKey: competencyKeys.mentor(numericCohortId, numericLearnerId),
    queryFn: () => getMentorLearnerCompetency(numericLearnerId, numericCohortId),
    enabled: validParams,
    staleTime: 30_000,
    retry: (count, err) => err?.status !== 403 && err?.status !== 404 && count < 1,
  });
  const profile = query.data || null;

  function handleTabChange(next) {
    const params = new URLSearchParams(searchParams);
    if (next === 'baseline') params.delete('tab');
    else params.set('tab', next);
    setSearchParams(params, { replace: true });
  }

  const backUrl = validParams ? `/mentor-study-courses/${numericCohortId}/?section=learners` : '/mentor-study-courses/';
  const ctx = profile?.cohortContext || null;
  const learnerName = profile?.learnerName || tr('Học viên');
  const cohortName = ctx?.cohortName || tr('Lớp học JLPT');
  const levelCode = ctx?.targetLevelCode || profile?.baselinePlacement?.targetLevelCode || null;
  const status = resolveLearnerStatus(ctx?.enrollmentStatus, ctx?.cohortStatus, Boolean(profile?.inClassCompetency?.hasClassStarted));

  return (
    <MentorShell breadcrumb={profile ? `${cohortName} / ${learnerName}` : tr('Hồ sơ năng lực học viên')}>
      <PageContainer width="wide" density="comfortable" className="space-y-4 text-rp-text">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <BackButton
            variant="link"
            to={backUrl}
            fallbackTo={backUrl}
            label="Quay lại danh sách học viên"
            defaultOriginLabel="Quay lại danh sách học viên"
            restoreListKey="/mentor-study-courses"
          />
          {validParams && <RefreshButton onRefresh={() => query.refetch()} refreshing={query.isFetching && !query.isLoading} />}
        </div>

        {!validParams || query.isError ? (
          <Card>
            <ContextualErrorState
              error={query.error || { message: tr('Đường dẫn hồ sơ năng lực không hợp lệ.') }}
              title={tr('Không thể mở hồ sơ năng lực học viên')}
              onRetry={validParams ? () => query.refetch() : undefined}
              retrying={query.isFetching}
              action={(
                <Button variant="secondary" size="sm" onClick={() => navigate('/mentor-study-courses/')}>
                  {tr('Về danh sách lớp')}
                </Button>
              )}
            />
          </Card>
        ) : query.isLoading || !profile ? (
          <Card className="p-8">
            <SakuraLoader variant="section" context="cohort" label={tr('Đang tải hồ sơ năng lực học viên...')} />
          </Card>
        ) : (
          <>
            <Card className="flex flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-5">
              <div className="flex min-w-0 items-center gap-3.5">
                <UserAvatar src={ctx?.learnerAvatarUrl} name={learnerName} size={52} />
                <div className="min-w-0 space-y-1">
                  <h1 className="truncate text-[20px] font-bold leading-7 tracking-[-0.015em] text-rp-text">{learnerName}</h1>
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] text-rp-text-2">
                    <span className="font-semibold text-rp-text">{cohortName}</span>
                    {levelCode && (
                      <>
                        <span aria-hidden="true" className="text-rp-text-muted">·</span>
                        <span>{trf('Cấp độ {0}', { 0: formatJlptLevel(levelCode) })}</span>
                      </>
                    )}
                    {ctx?.enrolledAtUtc && (
                      <>
                        <span aria-hidden="true" className="text-rp-text-muted">·</span>
                        <span className="tabular-nums">{trf('Ghi danh {0}', { 0: formatDate(ctx.enrolledAtUtc, '—') })}</span>
                      </>
                    )}
                  </p>
                </div>
              </div>
              <AdminStatusBadge tone={status.tone} label={tr(status.label)} />
            </Card>

            <CompetencyProfileView
              profile={profile}
              role="mentor"
              tab={activeTab}
              onTabChange={handleTabChange}
              quizLink={(r) => `/mentor-study-courses/${numericCohortId}/?section=homework&hwTab=quiz&quizId=${r.quizId}`}
            />
          </>
        )}
      </PageContainer>
    </MentorShell>
  );
}
