import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Award, BookOpen, GraduationCap, History, UserRound } from 'lucide-react';
import { useAuth } from '@/app/auth/authContext.js';
import {
  Banner,
  ProgressBar,
  SakuraLoader,
} from '@/components/ui';
import {
  AdminAccountIdentityHeader,
  AdminStatusBadge,
  DetailModal,
} from '@/features/admin/components/AdminPrimitives.jsx';
import {
  getAdminUser,
  unwrapApiResult,
} from '@/features/admin/api/adminApi.js';
import { ADMIN_KEYS } from '@/features/admin/api/adminQueryKeys.js';
import { normalizeAdminRole } from '@/features/admin/utils/adminRoles.js';
import { getMentorLearnerSkillProfile } from '@/features/cohorts/api/cohortApi.js';
import { formatPercent, formatSkillLabel, sortSkillsCanonical } from '@/features/cohorts/utils/skillLabels.js';
import {
  computeClassProgress,
  computeLearnerAttendance,
  isClassOperationalForTeaching,
  isConfirmedClassEnrollment,
  resolveCourseLifecycle,
} from '@/features/scheduling/utils/teachingLifecycleModel.js';
import { describeApiError } from '@/api/apiErrors.js';
import { formatDate } from '@/utils/dateTimeFormat.js';
import { formatJlptLevel } from '@/utils/jlptLevel.js';
import { formatVnDateTime } from '@/utils/vnDateTime.js';
import { useLocale } from '@/locales/locale.js';

const fmtDateOnly = (v) => (v ? formatDate(v, '—') : '—');
const fmtDateTime = (v) => (v ? formatVnDateTime(v, '—') : '—');

/**
 * Read-only Admin Learner Profile Modal focused on learner identity, personal profile,
 * real JLPT goal & competency assessment (reusing the Learner Competency Profile API),
 * current class context, and other confirmed enrollments — strictly separated from payment records.
 */
export default function AdminLearnerProfileModal({
  open,
  audience = 'admin',
  course = null,
  cohort = null,
  allCourses = [],
  onClose,
}) {
  const { tr, trf } = useLocale();
  const [renderedAt] = useState(() => Date.now());
  const { user: currentUser, primaryRole } = useAuth();
  const normalizedRole = normalizeAdminRole(primaryRole || currentUser?.role);
  const isAdmin = normalizedRole === 'Admin';
  const isMentor = normalizedRole === 'Mentor';
  const isMentorAudience = audience === 'mentor';
  const canView = isMentorAudience ? (isAdmin || isMentor) : isAdmin;

  const learnerId = Number(course?.learnerId || 0);
  const courseId = Number(course?.id || 0);
  const cohortId = Number(cohort?.id || course?.cohortId || 0);
  const isConfirmed = isConfirmedClassEnrollment(course);

  const userQuery = useQuery({
    queryKey: ADMIN_KEYS.userDetail(learnerId),
    queryFn: async () => {
      const res = await getAdminUser(learnerId);
      const raw = unwrapApiResult(res);
      if (!raw) return null;
      const fullName = raw.fullName || [raw.firstName, raw.lastName].filter(Boolean).join(' ').trim();
      return {
        ...raw,
        id: raw.id ?? learnerId,
        name: fullName || raw.name || raw.email || course?.learnerName || tr('Học viên'),
        email: raw.email || '',
        avatarUrl: raw.avatarUrl || course?.learnerAvatarUrl || null,
        isActive: raw.isActive !== false && !raw.isDeleted,
      };
    },
    enabled: Boolean(open && !isMentorAudience && isAdmin && learnerId > 0),
    retry: 1,
  });

  const skillProfileQuery = useQuery({
    queryKey: [isMentorAudience ? 'mentor-learner-skill-profile-preview' : 'admin-learner-skill-profile', learnerId, cohortId || null],
    queryFn: () => getMentorLearnerSkillProfile(learnerId, cohortId || undefined),
    enabled: Boolean(open && canView && learnerId > 0 && isConfirmed),
    retry: false,
  });

  const account = !isMentorAudience ? (userQuery.data || null) : null;
  const skillProfile = skillProfileQuery.data || null;
  const baseline = skillProfile?.baselinePlacement || null;
  const inClass = skillProfile?.inClassCompetency || null;

  const displayName = account?.name || skillProfile?.learnerName || course?.learnerName || tr('Học viên');
  const displayEmail = !isMentorAudience ? (account?.email || '') : '';
  const displayAvatar = account?.avatarUrl || skillProfile?.cohortContext?.learnerAvatarUrl || course?.learnerAvatarUrl || null;

  // Strictly separate: (1) Learner's personal JLPT goal, (2) Learner's assessed current level, (3) Class level.
  // NEVER fall back to class level as the learner's assessed JLPT level.
  const targetJlptCode = formatJlptLevel(account?.targetJlptLevel || skillProfile?.targetJlptLevel || baseline?.targetLevelCode);
  const targetExamDateValue = account?.targetExamDate || skillProfile?.targetExamDate || null;
  const assessedCurrentLevelLabel = useMemo(() => {
    if (baseline?.assessedLevelStatus === 'Assessed' && baseline?.assessedJlptLevel) {
      return formatJlptLevel(baseline.assessedJlptLevel);
    }
    if (baseline?.assessedLevelStatus === 'BelowTestedLevel') {
      return baseline.testedLevelScope
        ? trf('Chưa đạt ngưỡng {0}', { 0: baseline.testedLevelScope })
        : tr('Chưa đạt ngưỡng kiểm tra');
    }
    if (baseline?.assessedLevelStatus === 'InsufficientData') {
      return tr('Chưa đủ dữ liệu đánh giá');
    }
    const directAssessed = formatJlptLevel(skillProfile?.assessedJlptLevel || account?.assessedJlptLevel);
    if (directAssessed) return directAssessed;
    return tr('Chưa có đánh giá');
  }, [baseline, skillProfile?.assessedJlptLevel, account?.assessedJlptLevel, tr, trf]);

  const classLevelCode = formatJlptLevel(cohort?.level || course?.level);
  const classLifecycle = useMemo(() => {
    if (cohort?.lifecycle) return cohort.lifecycle;
    return resolveCourseLifecycle(course, renderedAt, cohort);
  }, [cohort, course, renderedAt]);

  const isClassOperational = Boolean(
    isClassOperationalForTeaching(classLifecycle?.id) || inClass?.hasClassStarted,
  );

  const progress = useMemo(
    () => computeClassProgress(course?.sessions || [], cohort?.totalSessions || course?.totalSessions || 0),
    [course?.sessions, course?.totalSessions, cohort?.totalSessions],
  );
  const attendance = useMemo(
    () => computeLearnerAttendance(course?.sessions || []),
    [course?.sessions],
  );

  // Extract only real assessed skills (never fake 0% or fabricated skill rows)
  const assessedSkills = useMemo(() => {
    if (inClass?.hasData && Array.isArray(inClass.skills) && inClass.skills.length > 0) {
      return sortSkillsCanonical(inClass.skills, (s) => s.skillCode)
        .filter((s) => s.averageScorePercent != null)
        .map((s) => ({
          code: s.skillCode,
          label: formatSkillLabel(s.skillLabel || s.skillCode, tr),
          score: Math.round(Number(s.averageScorePercent)),
          detail: s.sampleCount ? trf('{0} lượt đánh giá', { 0: s.sampleCount }) : null,
        }));
    }
    if (Array.isArray(baseline?.skills) && baseline.skills.length > 0) {
      return sortSkillsCanonical(baseline.skills, (s) => s.skillCode)
        .filter((s) => s.status !== 'Unassessed' && s.scorePercent != null)
        .map((s) => ({
          code: s.skillCode,
          label: formatSkillLabel(s.skillLabel || s.skillCode, tr),
          score: Math.round(Number(s.scorePercent)),
          detail: s.totalCount > 0 ? `${s.correctCount}/${s.totalCount} ${tr('câu')}` : null,
        }));
    }
    if (Array.isArray(skillProfile?.skills) && skillProfile.skills.length > 0) {
      return skillProfile.skills
        .filter((s) => s.sampleCount > 0 && s.averageScorePercent != null)
        .map((s) => ({
          code: s.skill,
          label: formatSkillLabel(s.skillLabel || s.skill, tr),
          score: Math.round(Number(s.averageScorePercent)),
          detail: trf('{0} lượt', { 0: s.sampleCount }),
        }));
    }
    return [];
  }, [inClass, baseline, skillProfile, tr, trf]);

  // Enrollment history excluding the current class and excluding financial/payment records
  const otherEnrollments = useMemo(() => {
    if (!learnerId || !Array.isArray(allCourses)) return [];
    return allCourses
      .filter((c) => c && Number(c.learnerId) === learnerId && Number(c.id) !== courseId && isConfirmedClassEnrollment(c))
      .sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
  }, [allCourses, learnerId, courseId]);

  const currentClassName = cohort?.name || course?.cohortName || course?.name || tr('Lớp học nhóm');

  return (
    <DetailModal
      open={Boolean(open && course)}
      onClose={onClose}
      title={tr('Hồ sơ học viên')}
      size="lg"
      identity={
        course && (
          <AdminAccountIdentityHeader
            name={displayName}
            email={displayEmail}
            avatarUrl={displayAvatar}
            isActive={
              !isMentorAudience
                ? (typeof account?.isActive === 'boolean'
                    ? account.isActive
                    : (typeof course?.learnerIsActive === 'boolean' ? course.learnerIsActive : undefined))
                : undefined
            }
          />
        )
      }
    >
      {course && (
        <div className="space-y-4 text-sm">
          {!canView ? (
            <Banner tone="danger">
              {tr('Bạn không có quyền xem chi tiết hồ sơ học viên.')}
            </Banner>
          ) : (
            <>
              {/* 1. Thông tin cá nhân (chỉ Admin được xem chi tiết tài khoản/SĐT/Email) */}
              {!isMentorAudience && (
                <section className="rp-overlay-card space-y-2.5 p-4">
                <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.04em] text-rp-text-2">
                  <UserRound className="h-3.5 w-3.5 text-rp-brand" aria-hidden="true" />
                  <span>{tr('Thông tin cá nhân')}</span>
                </h4>

                {userQuery.isPending && !account ? (
                  <div className="py-3">
                    <SakuraLoader size="sm" label={tr('Đang tải thông tin học viên...')} />
                  </div>
                ) : userQuery.isError && !account ? (
                  <Banner tone="warning">
                    {describeApiError(userQuery.error)?.message || tr('Không tải được thông tin chi tiết tài khoản lúc này.')}
                  </Banner>
                ) : account ? (
                  <dl className="grid grid-cols-1 gap-2.5 text-[13px] sm:grid-cols-3">
                    <div className="rp-overlay-inset px-3 py-2">
                      <dt className="text-xs text-rp-text-muted">{tr('Số điện thoại')}</dt>
                      <dd className="mt-0.5 font-semibold tabular-nums text-rp-text">
                        {account.phoneNumber || tr('Chưa cập nhật')}
                      </dd>
                    </div>
                    <div className="rp-overlay-inset px-3 py-2">
                      <dt className="text-xs text-rp-text-muted">{tr('Ngày tham gia')}</dt>
                      <dd className="mt-0.5 font-semibold tabular-nums text-rp-text">
                        {account.createdDate ? fmtDateOnly(account.createdDate) : '—'}
                      </dd>
                    </div>
                    {typeof account.isEmailVerified === 'boolean' && (
                      <div className="rp-overlay-inset px-3 py-2">
                        <dt className="text-xs text-rp-text-muted">{tr('Xác thực email')}</dt>
                        <dd className="mt-1">
                          <AdminStatusBadge
                            tone={account.isEmailVerified ? 'success' : 'danger'}
                            label={account.isEmailVerified ? 'Đã xác thực' : 'Chưa xác thực'}
                          />
                        </dd>
                      </div>
                    )}
                  </dl>
                ) : (
                  <p className="text-xs text-rp-text-muted">{tr('Chưa có dữ liệu tài khoản.')}</p>
                )}
              </section>
              )}

              {/* 2. Mục tiêu & năng lực tiếng Nhật (tái sử dụng dữ liệu đánh giá thực tế) */}
              <section className="rp-overlay-card space-y-3 p-4">
                <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.04em] text-rp-text-2">
                  <Award className="h-3.5 w-3.5 text-rp-brand" aria-hidden="true" />
                  <span>{tr('Mục tiêu & năng lực tiếng Nhật')}</span>
                </h4>

                {skillProfileQuery.isPending && !skillProfile && isConfirmed ? (
                  <div className="py-3">
                    <SakuraLoader size="sm" label={tr('Đang tải hồ sơ năng lực...')} />
                  </div>
                ) : (
                  <>
                    <dl className="grid grid-cols-1 gap-2.5 text-[13px] sm:grid-cols-2">
                      <div className="rp-overlay-inset px-3 py-2">
                        <dt className="text-xs text-rp-text-muted">{tr('Mục tiêu JLPT')}</dt>
                        <dd className="mt-0.5 font-semibold text-rp-text">
                          {targetJlptCode || tr('Chưa thiết lập')}
                        </dd>
                      </div>
                      <div className="rp-overlay-inset px-3 py-2">
                        <dt className="text-xs text-rp-text-muted">{tr('Trình độ hiện tại (đã đánh giá)')}</dt>
                        <dd className="mt-0.5 font-semibold text-rp-text">
                          {assessedCurrentLevelLabel}
                        </dd>
                      </div>
                      <div className="rp-overlay-inset px-3 py-2">
                        <dt className="text-xs text-rp-text-muted">{tr('Ngày thi dự kiến')}</dt>
                        <dd className="mt-0.5 font-semibold tabular-nums text-rp-text">
                          {targetExamDateValue ? fmtDateOnly(targetExamDateValue) : tr('Chưa thiết lập')}
                        </dd>
                      </div>
                      <div className="rp-overlay-inset px-3 py-2">
                        <dt className="text-xs text-rp-text-muted">{tr('Đánh giá đầu vào gần nhất')}</dt>
                        <dd className="mt-0.5 font-semibold tabular-nums text-rp-text">
                          {baseline?.assessedAtUtc
                            ? `${fmtDateOnly(baseline.assessedAtUtc)}${baseline.overallScorePercent != null ? ` · ${formatPercent(baseline.overallScorePercent)}` : ''}`
                            : tr('Chưa có đánh giá')}
                        </dd>
                      </div>
                    </dl>

                    {assessedSkills.length > 0 ? (
                      <div className="space-y-2 border-t border-rp-line/70 pt-2.5">
                        <p className="text-xs font-semibold text-rp-text-muted">
                          {inClass?.hasData
                            ? tr('Năng lực các kỹ năng trong khóa')
                            : tr('Năng lực các kỹ năng đã đánh giá')}
                        </p>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {assessedSkills.map((sk) => (
                            <div
                              key={sk.code}
                              className="rp-overlay-inset space-y-1.5 px-3 py-2 text-xs"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-rp-text">{sk.label}</span>
                                <span className="font-bold tabular-nums text-rp-text">
                                  {sk.score}%
                                  {sk.detail && (
                                    <span className="ml-1 font-normal text-rp-text-muted">({sk.detail})</span>
                                  )}
                                </span>
                              </div>
                              <ProgressBar
                                value={sk.score}
                                max={100}
                                tone={sk.score >= 70 ? 'success' : 'brand'}
                                size="sm"
                                label={`${sk.label}: ${sk.score}%`}
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <p className="rp-overlay-inset m-0 px-3 py-2 text-xs text-rp-text-muted">
                        {tr('Chưa có dữ liệu đánh giá chi tiết từng kỹ năng.')}
                      </p>
                    )}
                  </>
                )}
              </section>

              {/* 3. Thông tin lớp học hiện tại (tách biệt rõ cấp độ lớp với trình độ hiện tại của học viên) */}
              <section className="rp-overlay-card space-y-2.5 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.04em] text-rp-text-2">
                    <GraduationCap className="h-3.5 w-3.5 text-rp-brand" aria-hidden="true" />
                    <span>{tr('Thông tin lớp học hiện tại')}</span>
                  </h4>
                  {!isConfirmed && (
                    <AdminStatusBadge tone="warning" label={tr('Đang giữ chỗ')} />
                  )}
                </div>

                <dl className="grid grid-cols-1 gap-2.5 text-[13px] sm:grid-cols-3">
                  <div className="rp-overlay-inset px-3 py-2 sm:col-span-2">
                    <dt className="text-xs text-rp-text-muted">{tr('Lớp học')}</dt>
                    <dd className="mt-0.5 truncate font-semibold text-rp-text" title={currentClassName}>
                      {currentClassName}
                    </dd>
                  </div>
                  <div className="rp-overlay-inset px-3 py-2">
                    <dt className="text-xs text-rp-text-muted">{tr('Cấp độ lớp học')}</dt>
                    <dd className="mt-0.5 font-semibold text-rp-text">
                      {classLevelCode || '—'}
                    </dd>
                  </div>

                  <div className="rp-overlay-inset px-3 py-2">
                    <dt className="text-xs text-rp-text-muted">
                      {isConfirmed ? tr('Thời điểm ghi danh') : tr('Hết hạn giữ chỗ')}
                    </dt>
                    <dd className="mt-0.5 font-semibold tabular-nums text-rp-text">
                      {isConfirmed ? fmtDateTime(course.enrolledAtUtc) : fmtDateTime(course.paymentExpiresAt)}
                    </dd>
                  </div>

                  {isConfirmed && isClassOperational ? (
                    <>
                      <div className="rp-overlay-inset px-3 py-2">
                        <dt className="text-xs text-rp-text-muted">{tr('Tiến trình khóa học')}</dt>
                        <dd className="mt-0.5 font-semibold tabular-nums text-rp-text">
                          {progress.totalSessions > 0
                            ? `${progress.completedSessions}/${progress.totalSessions} ${tr('buổi')} (${progress.percent}%)`
                            : '—'}
                        </dd>
                      </div>
                      <div className="rp-overlay-inset px-3 py-2">
                        <dt className="text-xs text-rp-text-muted">{tr('Chuyên cần cá nhân')}</dt>
                        <dd className="mt-0.5 font-semibold tabular-nums text-rp-text">
                          {attendance.markedCount > 0
                            ? `${attendance.presentCount}/${attendance.markedCount} ${tr('có mặt')} (${attendance.percent}%)`
                            : tr('Chưa có điểm danh')}
                        </dd>
                      </div>
                    </>
                  ) : (
                    <div className="rp-overlay-inset px-3 py-2 sm:col-span-2">
                      <dt className="text-xs text-rp-text-muted">{tr('Tình trạng học tập')}</dt>
                      <dd className="mt-0.5 text-xs font-medium text-rp-text-2">
                        {isConfirmed
                          ? tr('Lớp học chưa bắt đầu. Tiến độ và chuyên cần sẽ cập nhật khi buổi học đầu tiên diễn ra.')
                          : tr('Học viên đang giữ chỗ và chưa hoàn tất ghi danh chính thức.')}
                      </dd>
                    </div>
                  )}
                </dl>
              </section>

              {/* 4. Các lớp học khác đã tham gia (không lặp lại lớp hiện tại, không kèm học phí/thanh toán) */}
              {!isMentorAudience && otherEnrollments.length > 0 && (
                <section className="rp-overlay-card space-y-2.5 p-4">
                  <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.04em] text-rp-text-2">
                    <History className="h-3.5 w-3.5 text-rp-brand" aria-hidden="true" />
                    <span>{trf('Lớp học khác đã ghi danh ({0})', { 0: otherEnrollments.length })}</span>
                  </h4>

                  <div className="space-y-2">
                    {otherEnrollments.map((item) => {
                      const itemLevel = formatJlptLevel(item.level);
                      const itemLifecycle = resolveCourseLifecycle(item, renderedAt);
                      return (
                        <div
                          key={item.id}
                          className="rp-overlay-inset flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <BookOpen className="h-3.5 w-3.5 shrink-0 text-rp-brand" aria-hidden="true" />
                              <span className="truncate text-[13px] font-semibold text-rp-text">
                                {item.cohortName || item.name || tr('Lớp học nhóm')}
                              </span>
                            </div>
                            <p className="text-[11.5px] tabular-nums text-rp-text-muted">
                              {itemLevel ? `${trf('Cấp độ: {0}', { 0: itemLevel })} · ` : ''}
                              {tr('Ghi danh')}: {fmtDateOnly(item.enrolledAtUtc)}
                            </p>
                          </div>

                          <div className="flex shrink-0 items-center">
                            <AdminStatusBadge tone={itemLifecycle.tone} label={tr(itemLifecycle.label)} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      )}
    </DetailModal>
  );
}
