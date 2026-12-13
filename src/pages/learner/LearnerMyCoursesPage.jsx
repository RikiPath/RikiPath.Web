import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, BookOpen, CalendarCheck, CalendarDays, CheckCircle2, Clock, Eye, Star } from 'lucide-react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { LearnerShell } from '@/layouts';
import HoldCountdown from '@/features/checkout/components/HoldCountdown.jsx';
import { holdSecondsLeft } from '@/features/checkout/utils/hold.js';
import { recordDiagnostic } from '@/api/diagnostics.js';
import { paymentStateMessage } from '@/api/apiErrors.js';
import { reconcileCoursePayment } from '@/features/cohorts/api/cohortApi';
import { useLearnerCohortWorkspace } from '@/features/cohorts/hooks/useLearnerCohortWorkspace.js';
import { isConfirmedCourseAccess, isPendingPaymentCourse, isVisibleInMyCourses } from '@/features/cohorts/utils/completionHelpers';
import { fmtDate, fmtDateOnly } from '@/features/cohorts/utils/cohortCardModel';
import { displayCourseTitle } from '@/features/calendar/utils/calendarEventsModel.js';
import {
  computeClassProgress,
  isPreEnrollmentCloseLifecycle,
  resolveContextualClassBadge,
  resolveCourseLifecycle,
} from '@/features/scheduling/utils/teachingLifecycleModel.js';
import { formatTuitionVnd } from '@/features/scheduling/utils/proposalValidation.js';
import { formatVnDateTime, parseUtcDate } from '@/utils/vnDateTime.js';
import { formatJlptLevel } from '@/utils/jlptLevel.js';
import { useNow } from '@/hooks/useNow.js';
import { useLocale } from '@/locales/locale.js';
import {
  Banner,
  Button,
  Card,
  ContextualEmptyState,
  ContextualErrorState,
  Modal,
  OverlayCard,
  PageContainer,
  ProgressBar,
  RefreshButton,
  RefreshingIndicator,
  SakuraLoader,
  UserAvatar,
  cx,
  notify,
} from '@/components/ui';
import { StatusBadge } from '@/features/admin/components/AdminPrimitives.jsx';
import ClassStatusBadge from '@/features/cohorts/components/ClassStatusBadge.jsx';
import CohortDetailModal from '@/features/cohorts/components/CohortDetailModal.jsx';
import MentorReviewModal from '@/features/cohorts/components/MentorReviewModal.jsx';
import { getMentorReviewPrompts, mentorReviewPromptKeys } from '@/features/cohorts/api/mentorReviewPrompts.js';
import { IllustratedPageHeader } from '@/features/learner-ui';
import { competencyKeys, getCourseFinalAssessment } from '@/features/competency/competencyApi.js';
import {
  COURSE_LIFECYCLE_STATES,
  finalAssessmentPath,
  getCourseLifecycleState,
} from '@/features/cohorts/utils/courseLifecycleState.js';

const PAYOS_RETURN_KEYS = ['code', 'id', 'cancel', 'status', 'orderCode', 'paymentReturn', 'paymentCancel'];
const COHORT_ORDER_PREFIX = 700_000_000;
const CANCELLED_SESSION_STATUSES = new Set(['Cancelled', 'CancelledByMentor', 'CancelledByLearner', 'TransferredOut']);

function parseReturnedCohortCourseId(params) {
  const raw = params?.get('orderCode') ?? '';
  if (/^[0-9]+$/.test(raw)) {
    const orderCode = Number(raw);
    if (Number.isSafeInteger(orderCode) && orderCode > COHORT_ORDER_PREFIX) {
      return orderCode - COHORT_ORDER_PREFIX;
    }
  }
  const direct = Number(params?.get('courseId') ?? 0);
  return Number.isSafeInteger(direct) && direct > 0 ? direct : 0;
}

function PendingPaymentAction({ checkoutUrl, expiresAt, label }) {
  const now = useNow(1000);
  const left = holdSecondsLeft(expiresAt, now);
  const expired = left !== null && left <= 0;

  if (expired || !checkoutUrl) {
    return null;
  }

  return (
    <a
      href={checkoutUrl}
      className="rp-focus ml-auto inline-flex h-9 items-center justify-center rounded-xl border border-amber-200 bg-amber-100 px-4 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-200/80"
    >
      {label}
    </a>
  );
}

export default function LearnerMyCoursesPage() {
  const { tr, trf } = useLocale();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const nowMs = useNow(1000);

  const tabParam = searchParams.get('tab');
  const mentorIdParam = searchParams.get('mentorId');
  const legacyCourseIdParam = Number(searchParams.get('courseId'));
  const legacyCohortIdParam = Number(searchParams.get('cohortId'));
  const detailCohortIdParam = Number(searchParams.get('detail'));
  const blockedParam = searchParams.get('blocked');
  const hasPayOsCallback = PAYOS_RETURN_KEYS.some((key) => searchParams.has(key));
  const returnedCourseId = parseReturnedCohortCourseId(searchParams);

  const [confirmedEnrollment, setConfirmedEnrollment] = useState(null);
  const [reviewPrompt, setReviewPrompt] = useState(null);
  // Optional "Đánh giá Giáo viên" CTA: Backend lists completed classes the learner may still rate.
  const reviewPromptsQuery = useQuery({
    queryKey: mentorReviewPromptKeys.all,
    queryFn: getMentorReviewPrompts,
    staleTime: 60_000,
  });
  const reviewPromptByCourse = useMemo(
    () => new Map((reviewPromptsQuery.data || []).map((p) => [Number(p.courseId), p])),
    [reviewPromptsQuery.data],
  );
  const [detailCourseId, setDetailCourseId] = useState(null);
  const [handledDetailRequest, setHandledDetailRequest] = useState('');
  const reconcileRanRef = useRef(false);
  const autoReconcileInFlightRef = useRef(false);
  const lastAutoSyncAtRef = useRef(0);
  const expiredReconciledIdsRef = useRef(new Set());
  const blockedHandledRef = useRef('');

  const workspace = useLearnerCohortWorkspace({ includeCohorts: true });
  const {
    courses,
    cohorts,
    coursesQuery,
    actionError,
    actionNotice,
    setActionError,
    setActionNotice,
    invalidateAll,
  } = workspace;

  const cohortById = useMemo(
    () => new Map((cohorts || []).map((c) => [Number(c.id), c])),
    [cohorts],
  );

  const visibleCourses = useMemo(
    () => courses.filter((c) => isVisibleInMyCourses(c, nowMs) || (c.status === 'PaymentReview' && c.paymentStatus === 'Paid')),
    [courses, nowMs],
  );

  // Completed classes only: one final-assessment status per card (shared cache with the class workspace).
  const completedCourseIds = useMemo(
    () => visibleCourses
      .filter((c) => isConfirmedCourseAccess(c)
        && resolveCourseLifecycle(c, nowMs, cohortById.get(Number(c.cohortId)) || null).id === 'Completed')
      .map((c) => Number(c.id)),
    [visibleCourses, nowMs, cohortById],
  );
  const finalStatusQueries = useQueries({
    queries: completedCourseIds.map((id) => ({
      queryKey: competencyKeys.final(id),
      queryFn: () => getCourseFinalAssessment(id),
      staleTime: 30_000,
      retry: false,
    })),
  });
  const finalStatusByCourse = new Map(completedCourseIds.map((id, index) => [id, finalStatusQueries[index]?.data || null]));

  // Khi đồng hồ giữ chỗ vừa về 0, tự động đối soát với Backend để giải phóng chỗ & cập nhật toàn bộ workspace không cần reload.
  useEffect(() => {
    if (hasPayOsCallback || coursesQuery.isPending) return;
    const justExpiredIds = courses
      .filter((c) => {
        if (c.paymentStatus !== 'Pending' || !c.paymentExpiresAt) return false;
        const left = holdSecondsLeft(c.paymentExpiresAt, nowMs);
        return left !== null && left <= 0 && !expiredReconciledIdsRef.current.has(c.id);
      })
      .map((c) => c.id);
    if (justExpiredIds.length === 0) return;

    justExpiredIds.forEach((id) => expiredReconciledIdsRef.current.add(id));
    Promise.all(justExpiredIds.map((id) => reconcileCoursePayment(id).catch(() => null)))
      .finally(() => {
        invalidateAll();
      });
  }, [courses, nowMs, hasPayOsCallback, coursesQuery.isPending, invalidateAll]);

  // Bounded backoff reconciliation when returning from PayOS checkout (never infinite polling).
  useEffect(() => {
    if (!hasPayOsCallback || reconcileRanRef.current || coursesQuery.isPending) return;
    const pendingIds = courses.filter((c) => c.paymentStatus === 'Pending').map((c) => c.id);
    const targetIds = returnedCourseId > 0 ? new Set([returnedCourseId, ...pendingIds]) : new Set(pendingIds);
    reconcileRanRef.current = true;
    if (targetIds.size === 0) return;

    let cancelled = false;
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    async function reconcileOnce(id) {
      return reconcileCoursePayment(id).catch((err) => {
        recordDiagnostic({
          scope: 'payment-reconcile',
          component: 'LearnerMyCoursesPage',
          endpoint: `/study-courses/${id}/payment/reconcile`,
          status: err?.status ?? null,
          code: err?.errorCode ?? null,
          technicalDetail: err?.message,
        });
        return null;
      });
    }

    (async () => {
      const delays = [0, 2000, 4000];
      let latestReturned = null;
      for (const delay of delays) {
        if (cancelled) return;
        if (delay > 0) await sleep(delay);
        const results = await Promise.all([...targetIds].map((id) => reconcileOnce(id)));
        latestReturned = returnedCourseId > 0
          ? results.find((r) => r?.id === returnedCourseId) || results[0]
          : results[0];
        if (!latestReturned) break;
        const settled = latestReturned.paymentState === 'Confirmed'
          || latestReturned.paymentStatus === 'Paid'
          || latestReturned.paymentState === 'Expired'
          || latestReturned.paymentState === 'Failed'
          || latestReturned.paymentState === 'Cancelled'
          || latestReturned.paymentState === 'PaidUnderReview';
        if (settled) break;
      }

      if (cancelled) return;
      await invalidateAll();

      if (latestReturned?.paymentState === 'Confirmed' || latestReturned?.paymentStatus === 'Paid') {
        const matched = courses.find((c) => Number(c.id) === Number(latestReturned.id || returnedCourseId)) || latestReturned;
        setConfirmedEnrollment({
          id: latestReturned.id || matched?.id || returnedCourseId,
          name: displayCourseTitle(matched || latestReturned, tr('Lớp học nhóm')),
          level: matched?.level || latestReturned.level || '',
          mentorName: matched?.mentorName || latestReturned.mentorName || '',
          startsAt: matched?.startsAt || latestReturned.startsAt || null,
          amount: matched?.amount ?? latestReturned.amount ?? 0,
          totalSessions: matched?.totalSessions ?? latestReturned.totalSessions ?? 0,
        });
        const msg = tr('Bạn đã đăng ký lớp học thành công!');
        setActionNotice(msg);
        notify.success(msg, '', { key: 'cohort-payos-return' });
      } else if (latestReturned?.paymentState && paymentStateMessage(latestReturned.paymentState)) {
        const msg = paymentStateMessage(latestReturned.paymentState);
        setActionNotice(msg);
        notify.info(msg, '', { key: 'cohort-payos-return' });
      }

      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          PAYOS_RETURN_KEYS.forEach((k) => next.delete(k));
          if (latestReturned?.paymentState === 'Confirmed' || latestReturned?.paymentStatus === 'Paid') {
            next.delete('courseId');
          }
          return next;
        },
        { replace: true },
      );
    })();

    return () => {
      cancelled = true;
    };
  }, [hasPayOsCallback, courses, coursesQuery.isPending, returnedCourseId, invalidateAll, navigate, setActionNotice, setSearchParams, tr]);

  const pendingCourseIdsKey = useMemo(
    () => courses.filter((c) => isPendingPaymentCourse(c, nowMs)).map((c) => c.id).join(','),
    [courses, nowMs],
  );

  const syncPendingCourses = useCallback(async () => {
    const ids = pendingCourseIdsKey ? pendingCourseIdsKey.split(',').map(Number).filter(Boolean) : [];
    if (ids.length === 0 || autoReconcileInFlightRef.current) return;
    const now = Date.now();
    if (now - lastAutoSyncAtRef.current < 2000) return;

    autoReconcileInFlightRef.current = true;
    lastAutoSyncAtRef.current = now;
    try {
      const results = await Promise.all(
        ids.map((id) => reconcileCoursePayment(id).catch(() => null)),
      );
      const validResults = results.filter(Boolean);
      const settled = validResults.some(
        (res) =>
          res.paymentState === 'Confirmed'
          || res.paymentStatus === 'Paid'
          || (res.paymentStatus && res.paymentStatus !== 'Pending'),
      );
      if (settled) {
        await invalidateAll();
        const confirmed = validResults.find((res) => res.paymentState === 'Confirmed' || res.paymentStatus === 'Paid');
        if (confirmed) {
          const msg = tr('Bạn đã đăng ký lớp học thành công!');
          setActionNotice(msg);
          notify.success(msg, '', { key: 'cohort-auto-reconcile' });
        }
      }
    } finally {
      autoReconcileInFlightRef.current = false;
    }
  }, [pendingCourseIdsKey, invalidateAll, setActionNotice, tr]);

  // Auto-sync pending payment holds on window return / focus and bounded interval while holds exist.
  useEffect(() => {
    if (!pendingCourseIdsKey || hasPayOsCallback || coursesQuery.isPending) return undefined;

    let cancelled = false;
    let ticks = 0;
    const MAX_TICKS = 120;

    const triggerSync = () => {
      if (cancelled || document.visibilityState === 'hidden') return;
      syncPendingCourses();
    };

    window.addEventListener('focus', triggerSync);
    document.addEventListener('visibilitychange', triggerSync);
    const timerId = window.setInterval(() => {
      if (cancelled || document.visibilityState === 'hidden') return;
      ticks += 1;
      if (ticks > MAX_TICKS) {
        window.clearInterval(timerId);
        return;
      }
      syncPendingCourses();
    }, 5000);

    return () => {
      cancelled = true;
      window.removeEventListener('focus', triggerSync);
      document.removeEventListener('visibilitychange', triggerSync);
      window.clearInterval(timerId);
    };
  }, [pendingCourseIdsKey, hasPayOsCallback, coursesQuery.isPending, syncPendingCourses]);

  // Handle ?blocked=workspace, ?detail=X, ?courseId=X, ?cohortId=X without forcing entry into an unopened workspace.
  const requestedDetailCourse = !coursesQuery.isPending && !hasPayOsCallback
    ? ((detailCohortIdParam > 0
      ? visibleCourses.find((course) => Number(course.cohortId) === detailCohortIdParam) : null)
      || (legacyCourseIdParam > 0
        ? visibleCourses.find((course) => Number(course.id) === legacyCourseIdParam) : null)
      || (legacyCohortIdParam > 0
        ? visibleCourses.find((course) => Number(course.cohortId) === legacyCohortIdParam) : null))
    : null;
  const detailRequestKey = requestedDetailCourse && (blockedParam === 'workspace' || detailCohortIdParam > 0 || legacyCourseIdParam > 0)
    ? `${blockedParam || ''}|${detailCohortIdParam}|${legacyCourseIdParam}|${legacyCohortIdParam}|${requestedDetailCourse.id}`
    : '';
  if (detailRequestKey !== handledDetailRequest) {
    setHandledDetailRequest(detailRequestKey);
    if (detailRequestKey) setDetailCourseId(requestedDetailCourse.id);
  }
  useEffect(() => {
    if (coursesQuery.isPending || hasPayOsCallback) return;

    const matchByDetail = detailCohortIdParam > 0
      ? visibleCourses.find((c) => Number(c.cohortId) === detailCohortIdParam)
      : null;
    const matchByCourse = legacyCourseIdParam > 0
      ? visibleCourses.find((c) => Number(c.id) === legacyCourseIdParam)
      : null;
    const matchByCohort = legacyCohortIdParam > 0
      ? visibleCourses.find((c) => Number(c.cohortId) === legacyCohortIdParam)
      : null;
    const targetCourse = matchByDetail || matchByCourse || matchByCohort || null;

    if (blockedParam === 'workspace') {
      const dedupeKey = `${detailCohortIdParam}|${legacyCourseIdParam}`;
      if (blockedHandledRef.current !== dedupeKey) {
        blockedHandledRef.current = dedupeKey;
        notify.info(
          tr('Lớp học chưa mở. Bạn có thể xem thông tin lớp trước nhé.'),
          '',
          { key: 'workspace-locked-redirect' },
        );
      }
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.delete('blocked');
        return next;
      }, { replace: true });
      return;
    }

    if (detailCohortIdParam > 0 && targetCourse) {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.delete('detail');
        return next;
      }, { replace: true });
      return;
    }

    if (legacyCourseIdParam > 0 && targetCourse && isConfirmedCourseAccess(targetCourse)) {
      const matchedCohort = cohortById.get(Number(targetCourse.cohortId)) || null;
      const targetLifecycle = resolveCourseLifecycle(targetCourse, nowMs, matchedCohort);
      if (isPreEnrollmentCloseLifecycle(targetLifecycle.id) || targetCourse.cohortIsWorkspaceOpen === false) {
        setSearchParams((prev) => {
          const next = new URLSearchParams(prev);
          next.delete('courseId');
          return next;
        }, { replace: true });
      }
    }
  }, [
    coursesQuery.isPending,
    hasPayOsCallback,
    detailCohortIdParam,
    legacyCourseIdParam,
    legacyCohortIdParam,
    blockedParam,
    visibleCourses,
    cohortById,
    nowMs,
    setSearchParams,
    tr,
  ]);

  const detailCourse = useMemo(
    () => (detailCourseId ? visibleCourses.find((c) => Number(c.id) === Number(detailCourseId)) || null : null),
    [detailCourseId, visibleCourses],
  );

  const detailModalPayload = useMemo(() => {
    if (!detailCourse) return null;
    const baseCohort = cohortById.get(Number(detailCourse.cohortId)) || null;
    const sessions = (Array.isArray(baseCohort?.sessions) && baseCohort.sessions.length > 0)
      ? baseCohort.sessions
      : (detailCourse.sessions || []);
    const cohort = {
      ...(baseCohort || {}),
      id: detailCourse.cohortId || baseCohort?.id,
      name: displayCourseTitle(detailCourse, baseCohort?.name || tr('Lớp học nhóm')),
      level: detailCourse.level || baseCohort?.level || '',
      mentorId: detailCourse.mentorId || baseCohort?.mentorId || null,
      mentorName: detailCourse.mentorName || baseCohort?.mentorName || tr('Giáo viên lớp nhóm'),
      mentorAvatarUrl: detailCourse.mentorAvatarUrl || baseCohort?.mentorAvatarUrl || null,
      startsAt: baseCohort?.startsAt || detailCourse.startsAt,
      endsAt: baseCohort?.endsAt || detailCourse.endsAt,
      enrollmentClosesAtUtc: baseCohort?.enrollmentClosesAtUtc || detailCourse.cohortEnrollmentClosesAtUtc || null,
      enrollmentClosedAtUtc: baseCohort?.enrollmentClosedAtUtc || detailCourse.cohortEnrollmentClosedAtUtc || null,
      status: baseCohort?.status || detailCourse.cohortStatus || 'Published',
      cancellationReason: baseCohort?.cancellationReason || detailCourse.cohortCancellationReason || null,
      totalSessions: baseCohort?.totalSessions || detailCourse.totalSessions || sessions.length,
      sessionMinutes: baseCohort?.sessionMinutes || detailCourse.sessionMinutes || 90,
      sessionsPerWeek: baseCohort?.sessionsPerWeek || detailCourse.sessionsPerWeek || 0,
      courseDurationWeeks: baseCohort?.courseDurationWeeks || detailCourse.cohortCourseDurationWeeks || null,
      confirmedEnrolledCount: baseCohort?.confirmedEnrolledCount ?? detailCourse.cohortConfirmedEnrolledCount ?? 1,
      capacity: baseCohort?.capacity ?? detailCourse.cohortCapacity ?? null,
      capacitySnapshot: baseCohort?.capacitySnapshot ?? detailCourse.cohortCapacity ?? null,
      isEnrollmentWindowOpen: baseCohort?.isEnrollmentWindowOpen ?? detailCourse.cohortIsEnrollmentWindowOpen,
      isWorkScheduleEligible: baseCohort?.isWorkScheduleEligible ?? detailCourse.cohortIsWorkScheduleEligible,
      isWorkspaceOpen: baseCohort?.isWorkspaceOpen ?? detailCourse.cohortIsWorkspaceOpen,
      schedulePattern: baseCohort?.schedulePattern || null,
      sessions,
      attachments: baseCohort?.attachments || [],
      courseObjective: baseCohort?.courseObjective || null,
      myEnrollmentCourseId: detailCourse.id,
    };
    const lifecycle = resolveCourseLifecycle(detailCourse, nowMs, baseCohort);
    return { cohort, lifecycle, courseId: detailCourse.id };
  }, [detailCourse, cohortById, nowMs, tr]);

  // Preserve deep-link compatibility for legacy /my-courses?tab=cohorts, ?mentorId=X, ?courseId=X, or ?cohortId=X.
  if ((tabParam === 'cohorts' || Boolean(mentorIdParam)) && !hasPayOsCallback) {
    return <Navigate to={mentorIdParam ? `/cohorts?mentorId=${encodeURIComponent(mentorIdParam)}` : '/cohorts'} replace />;
  }
  if (legacyCourseIdParam > 0 && blockedParam !== 'workspace' && !detailCohortIdParam && !hasPayOsCallback && !coursesQuery.isPending) {
    const matched = courses.find((c) => Number(c.id) === legacyCourseIdParam);
    if (matched && isConfirmedCourseAccess(matched)) {
      const matchedCohort = cohortById.get(Number(matched.cohortId)) || null;
      const matchedLifecycle = resolveCourseLifecycle(matched, nowMs, matchedCohort);
      const isOpen = !isPreEnrollmentCloseLifecycle(matchedLifecycle.id)
        && matchedLifecycle.id !== 'Cancelled'
        && matched.cohortIsWorkspaceOpen !== false;
      if (isOpen) {
        return <Navigate to={`/my-courses/${legacyCourseIdParam}`} replace />;
      }
    }
  }
  if (legacyCohortIdParam > 0 && !coursesQuery.isPending && !hasPayOsCallback) {
    const matched = courses.find((c) => Number(c.cohortId) === legacyCohortIdParam);
    if (matched && isConfirmedCourseAccess(matched)) {
      const matchedCohort = cohortById.get(Number(matched.cohortId)) || null;
      const matchedLifecycle = resolveCourseLifecycle(matched, nowMs, matchedCohort);
      const isOpen = !isPreEnrollmentCloseLifecycle(matchedLifecycle.id)
        && matchedLifecycle.id !== 'Cancelled'
        && matched.cohortIsWorkspaceOpen !== false;
      if (isOpen) return <Navigate to={`/my-courses/${matched.id}`} replace />;
    }
    if (!matched) return <Navigate to="/cohorts" replace />;
  }

  return (
    <LearnerShell breadcrumb={tr('Lớp của tôi')}>
      <PageContainer width="wide" className="space-y-4">
        <IllustratedPageHeader
          icon="group"
          tone="sky"
          eyebrow={tr('Học nhóm')}
          title={tr('Lớp học của tôi')}
          description={tr('Mỗi lớp có không gian riêng với lịch học, bài tập, điểm danh và hỗ trợ theo đúng ngữ cảnh.')}
          actions={!coursesQuery.isPending && !coursesQuery.isError && (
            <RefreshButton
              size="md"
              onRefresh={invalidateAll}
              refreshing={coursesQuery.isFetching}
            />
          )}
        />

        {coursesQuery.isFetching && !coursesQuery.isPending && (
          <div className="pointer-events-none sticky top-2 z-20 h-0 overflow-visible">
            <div className="flex justify-end">
              <div className="pointer-events-auto">
                <RefreshingIndicator active delay={60} />
              </div>
            </div>
          </div>
        )}

        {actionError && (
          <Banner tone="danger" title={tr('Chưa thực hiện được')} onDismiss={() => setActionError('')}>
            {actionError}
          </Banner>
        )}
        {actionNotice && (
          <Banner tone="success" title={tr('Thông báo')} onDismiss={() => setActionNotice('')}>
            {actionNotice}
          </Banner>
        )}

        {coursesQuery.isPending ? (
          <Card className="p-8">
            <SakuraLoader context="cohort" label={tr('Đang tải danh sách lớp của bạn...')} />
          </Card>
        ) : coursesQuery.isError ? (
          <Card className="p-6">
            <ContextualErrorState
              error={coursesQuery.error}
              title={tr('Chưa tải được lớp của bạn')}
              onRetry={() => coursesQuery.refetch()}
              retrying={coursesQuery.isFetching}
            />
          </Card>
        ) : visibleCourses.length === 0 ? (
          <Card className="p-6">
            <ContextualEmptyState
              context="groupLearning"
              illustration="classroom"
              title={tr('Bạn chưa có lớp học nào')}
              description={tr('Khám phá các lớp JLPT theo cấp độ phù hợp để học trực tiếp cùng Giáo viên.')}
              action={
                <Button
                  as={Link}
                  to="/cohorts"
                  variant="primary"
                  size="md"
                  iconRight={ArrowRight}
                >
                  {tr('Khám phá lớp học')}
                </Button>
              }
            />
          </Card>
        ) : (
          <div className="@container">
            <div className="grid grid-cols-1 items-start gap-4 @[760px]:grid-cols-2 @[1200px]:grid-cols-3">
              {visibleCourses.map((course) => {
                const matchedCohort = cohortById.get(Number(course.cohortId)) || null;
                const title = displayCourseTitle(course, tr('Lớp học nhóm'));
                const confirmed = isConfirmedCourseAccess(course);
                const pendingPayment = isPendingPaymentCourse(course, nowMs);
                const lifecycle = confirmed
                  ? resolveCourseLifecycle(course, nowMs, matchedCohort)
                  : { id: 'PendingPayment', label: 'Chờ thanh toán', tone: 'warning' };
                const levelCode = formatJlptLevel(course.level);
                const sessions = confirmed && Array.isArray(course.sessions) ? course.sessions : [];
                const sessionMinutes = course.sessionMinutes || 90;
                const sessionsPerWeek = Number(
                  course.sessionsPerWeek
                  || matchedCohort?.sessionsPerWeek
                  || (Array.isArray(matchedCohort?.schedulePattern) ? matchedCohort.schedulePattern.length : 0)
                  || 0,
                );
                const enrollmentClosesAt = course.cohortEnrollmentClosesAtUtc || matchedCohort?.enrollmentClosesAtUtc || null;
                const mentorId = course.mentorId || matchedCohort?.mentorId || null;
                const validSessions = sessions
                  .filter((s) => s && !CANCELLED_SESSION_STATUSES.has(s.status))
                  .sort((a, b) => (parseUtcDate(a.scheduledAt)?.getTime() ?? 0) - (parseUtcDate(b.scheduledAt)?.getTime() ?? 0));
                const isPreEnrollmentClose = confirmed && isPreEnrollmentCloseLifecycle(lifecycle.id);
                const isRecruiting = lifecycle.displayId === 'Recruiting' || lifecycle.displayId === 'Full';
                const showCourseProgress = ['Open', 'Upcoming', 'Teaching', 'Completed'].includes(lifecycle.displayId);
                const canOpenWorkspace = confirmed && !isPreEnrollmentClose && lifecycle.id !== 'Cancelled' && course.cohortIsWorkspaceOpen !== false;
                const rawProgress = computeClassProgress(sessions, course.totalSessions || validSessions.length);
                const totalSessionsCount = rawProgress.totalSessions || course.totalSessions || validSessions.length || 0;
                const progress = isPreEnrollmentClose
                  ? { completedSessions: 0, totalSessions: totalSessionsCount, percent: 0 }
                  : rawProgress;
                const weeksCount = course.cohortCourseDurationWeeks
                  || matchedCohort?.courseDurationWeeks
                  || (totalSessionsCount > 0 && sessionsPerWeek > 0
                    ? Math.max(1, Math.ceil(totalSessionsCount / sessionsPerWeek))
                    : null);
                const operationalBadge = confirmed && lifecycle.id !== 'Transferred'
                  ? resolveContextualClassBadge(lifecycle, { context: 'learner-enrolled' })
                  : confirmed ? null : lifecycle;
                const courseState = confirmed
                  ? getCourseLifecycleState({ lifecycleId: lifecycle.id, finalStatus: finalStatusByCourse.get(Number(course.id)) || null })
                  : COURSE_LIFECYCLE_STATES.ACTIVE;
                const pendingFinal = courseState === COURSE_LIFECYCLE_STATES.COMPLETED_PENDING_FINAL;
                const finalized = courseState === COURSE_LIFECYCLE_STATES.COMPLETED_FINALIZED;

                return (
                  <Card
                    key={course.id}
                    padded={false}
                    className={cx(
                      '@container flex min-w-0 flex-col p-4 sm:p-5 transition-colors hover:border-rp-brand-border/75',
                      confirmed && 'rp-card-hover',
                    )}
                  >
                    {/* 1. Tên lớp + Giáo viên bên trái; Trạng thái bên phải (đồng bộ CohortDiscoveryCard) */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1.5">
                        <h2
                          className="m-0 text-[16.5px] font-bold leading-snug text-rp-text [overflow-wrap:anywhere]"
                          title={title}
                        >
                          {title}
                        </h2>
                        {mentorId ? (
                          <Link
                            to={`/mentors/${mentorId}/`}
                            className="group inline-flex min-w-0 items-center gap-1.5 text-[13px] font-semibold text-rp-text-2 transition-colors hover:text-rp-brand-strong"
                          >
                            <UserAvatar
                              src={course.mentorAvatarUrl}
                              name={course.mentorName || tr('Giáo viên')}
                              size={22}
                            />
                            <span className="rp-underline truncate group-hover:[background-size:100%_1.5px]">
                              {course.mentorName || tr('Chưa phân công')}
                            </span>
                          </Link>
                        ) : (
                          <span className="inline-flex min-w-0 items-center gap-1.5 text-[13px] font-semibold text-rp-text-2">
                            <UserAvatar
                              src={course.mentorAvatarUrl}
                              name={course.mentorName || tr('Giáo viên')}
                              size={22}
                            />
                            <span className="truncate">
                              {course.mentorName || tr('Chưa phân công')}
                            </span>
                          </span>
                        )}
                      </div>

                      {!confirmed && lifecycle.id !== 'Transferred' ? (
                        <StatusBadge tone={lifecycle.tone} label={lifecycle.label} className="shrink-0" />
                      ) : pendingFinal ? (
                        <StatusBadge tone="warning" label="Chờ kiểm tra cuối khóa" className="shrink-0" />
                      ) : finalized ? (
                        <StatusBadge tone="success" label="Đã hoàn thành" className="shrink-0" />
                      ) : operationalBadge ? (
                        <ClassStatusBadge lifecycle={lifecycle} context="learner-enrolled" className="shrink-0" />
                      ) : null}
                    </div>

                    {/* 2. Tần suất, số tuần, tổng số buổi và thời lượng mỗi buổi */}
                    <div className="mt-3 flex flex-wrap items-center gap-x-3.5 gap-y-1.5 border-t border-rp-line/65 pt-2.5 text-[12.5px] font-medium tabular-nums text-rp-text-2">
                      {sessionsPerWeek > 0 && (
                        <span className="inline-flex items-center gap-1 whitespace-nowrap">
                          <CalendarCheck aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-rp-brand" />
                          {trf('{0} buổi/tuần', { 0: sessionsPerWeek })}
                        </span>
                      )}
                      {weeksCount ? (
                        <span className="inline-flex items-center gap-1 whitespace-nowrap">
                          <CalendarDays aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-rp-brand" />
                          {trf('{0} tuần', { 0: weeksCount })}
                        </span>
                      ) : null}
                      <span className="inline-flex items-center gap-1 whitespace-nowrap">
                        <BookOpen aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-rp-brand" />
                        {totalSessionsCount > 0 ? trf('{0} buổi', { 0: totalSessionsCount }) : '—'}
                      </span>
                      {sessionMinutes > 0 && (
                        <span className="inline-flex items-center gap-1 whitespace-nowrap">
                          <Clock aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-rp-brand" />
                          {trf('{0} phút/buổi', { 0: sessionMinutes })}
                        </span>
                      )}
                    </div>

                    {!confirmed ? (
                      <div className="mt-2.5 space-y-2 border-t border-rp-line/65 pt-2.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="text-rp-text-muted">{tr('Trạng thái giữ chỗ')}</span>
                          <span className="font-semibold text-rp-warning">{tr('Chờ hoàn tất thanh toán')}</span>
                        </div>

                        {pendingPayment && course.paymentExpiresAt && (
                          <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2">
                            <HoldCountdown expiresAt={course.paymentExpiresAt} className="text-xs" />
                          </div>
                        )}
                      </div>
                    ) : (
                      <>
                        {/* 3. Các mốc thời gian (trước chốt lớp: 3 cột; sau chốt lớp: 2 cột) */}
                        <div
                          className={cx(
                            'mt-2.5 grid grid-cols-1 divide-y divide-rp-line/60 border-t border-rp-line/65 pt-2.5',
                            isPreEnrollmentClose
                              ? '@[400px]:grid-cols-3 @[400px]:divide-x @[400px]:divide-y-0'
                              : '@[320px]:grid-cols-2 @[320px]:divide-x @[320px]:divide-y-0',
                          )}
                        >
                          {isPreEnrollmentClose && (
                            <div className="flex items-center justify-between gap-2 pb-1.5 @[400px]:flex-col @[400px]:items-start @[400px]:justify-center @[400px]:gap-0.5 @[400px]:pb-0 @[400px]:pr-3">
                              <span className="flex items-center gap-1 text-[11.5px] font-medium text-rp-text-muted">
                                <Clock aria-hidden="true" className="h-3 w-3 shrink-0 text-rp-brand" />
                                <span>{tr('Hạn tuyển sinh')}</span>
                              </span>
                              <strong className="text-[12.5px] font-semibold tabular-nums text-rp-text">
                                {enrollmentClosesAt ? fmtDate(enrollmentClosesAt) : '—'}
                              </strong>
                            </div>
                          )}

                          <div
                            className={cx(
                              'flex items-center justify-between gap-2',
                              isPreEnrollmentClose
                                ? 'py-1.5 @[400px]:flex-col @[400px]:items-start @[400px]:justify-center @[400px]:gap-0.5 @[400px]:px-3 @[400px]:py-0'
                                : 'pb-1.5 @[320px]:flex-col @[320px]:items-start @[320px]:justify-center @[320px]:gap-0.5 @[320px]:pb-0 @[320px]:pr-3',
                            )}
                          >
                            <span className="flex items-center gap-1 text-[11.5px] font-medium text-rp-text-muted">
                              <CalendarDays aria-hidden="true" className="h-3 w-3 shrink-0 text-rp-brand" />
                              <span>{tr('Ngày bắt đầu')}</span>
                            </span>
                            <strong className="text-[12.5px] font-semibold tabular-nums text-rp-text">
                              {course.startsAt ? fmtDateOnly(course.startsAt) : '—'}
                            </strong>
                          </div>

                          <div
                            className={cx(
                              'flex items-center justify-between gap-2 pt-1.5',
                              isPreEnrollmentClose
                                ? '@[400px]:flex-col @[400px]:items-start @[400px]:justify-center @[400px]:gap-0.5 @[400px]:pl-3 @[400px]:pt-0'
                                : '@[320px]:flex-col @[320px]:items-start @[320px]:justify-center @[320px]:gap-0.5 @[320px]:pl-3 @[320px]:pt-0',
                            )}
                          >
                            <span className="flex items-center gap-1 text-[11.5px] font-medium text-rp-text-muted">
                              <CalendarDays aria-hidden="true" className="h-3 w-3 shrink-0 text-rp-brand" />
                              <span>{tr('Ngày kết thúc')}</span>
                            </span>
                            <strong className="text-[12.5px] font-semibold tabular-nums text-rp-text">
                              {course.endsAt ? fmtDateOnly(course.endsAt) : '—'}
                            </strong>
                          </div>
                        </div>

                        {/* 4. Cấp độ & Tiến trình khóa học: dùng cùng trục cột với hàng ngày bắt đầu/kết thúc */}
                        {(levelCode || (showCourseProgress && totalSessionsCount > 0)) && (
                          <div className="mt-2.5 grid grid-cols-1 divide-y divide-rp-line/60 border-t border-rp-line/65 pt-2.5 @[320px]:grid-cols-2 @[320px]:divide-x @[320px]:divide-y-0">
                            {levelCode && (
                              <div
                                className={cx(
                                  'flex flex-wrap items-center gap-2 py-1.5 @[320px]:py-0',
                                  showCourseProgress && totalSessionsCount > 0
                                    ? '@[320px]:pr-3'
                                    : '@[320px]:col-span-2',
                                )}
                              >
                                <span className="text-[12.5px] font-medium text-rp-text-muted">
                                  {tr('Cấp độ')}: <strong className="font-semibold text-rp-text">{levelCode}</strong>
                                </span>
                              </div>
                            )}

                            {showCourseProgress && totalSessionsCount > 0 && (
                              <div
                                className={cx(
                                  'flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 pt-2.5 @[320px]:pt-0',
                                  levelCode ? '@[320px]:pl-3' : '@[320px]:col-span-2',
                                )}
                              >
                                <span className="text-[12.5px] font-semibold tabular-nums text-rp-text">
                                  {tr('Tiến trình')}:{' '}
                                  {trf('{0}/{1} buổi', {
                                    0: progress.completedSessions,
                                    1: totalSessionsCount,
                                  })}{' '}
                                  ({progress.percent}%)
                                </span>
                                <div className="min-w-[96px] max-w-[240px] flex-1">
                                  <ProgressBar
                                    value={progress.completedSessions}
                                    max={totalSessionsCount}
                                    tone={progress.percent >= 100 ? 'success' : 'brand'}
                                    size="sm"
                                    label={trf('Tiến trình khóa học {0}/{1} buổi', {
                                      0: progress.completedSessions,
                                      1: totalSessionsCount,
                                    })}
                                  />
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                      </>
                    )}

                    {/* 5. Footer đồng bộ kích thước nút với CohortDiscoveryCard */}
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2.5 border-t border-rp-line/70 pt-3">
                      {!confirmed ? (
                        pendingPayment ? (
                          <PendingPaymentAction
                            checkoutUrl={course.checkoutUrl}
                            expiresAt={course.paymentExpiresAt}
                            label={tr('Tiếp tục thanh toán')}
                          />
                        ) : null
                      ) : !canOpenWorkspace ? (
                        <>
                          {isRecruiting && (
                            <span className="text-[12.5px] text-rp-text-muted">{tr('Đang chờ chốt lớp')}</span>
                          )}
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            icon={Eye}
                            className="ml-auto shrink-0"
                            onClick={() => setDetailCourseId(course.id)}
                          >
                            {tr('Xem chi tiết')}
                          </Button>
                        </>
                      ) : (
                        <>
                          {reviewPromptByCourse.get(Number(course.id)) && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              icon={Star}
                              className="shrink-0"
                              onClick={() => setReviewPrompt(reviewPromptByCourse.get(Number(course.id)))}
                            >
                              {tr('Đánh giá Giáo viên')}
                            </Button>
                          )}
                          <div className="ml-auto flex shrink-0 flex-wrap items-center gap-2">
                            {pendingFinal ? (
                              <>
                                <Button as={Link} to={`/my-courses/${course.id}`} variant="secondary" size="sm">
                                  {tr('Xem lớp')}
                                </Button>
                                <Button as={Link} to={finalAssessmentPath(course.id)} variant="primary" size="sm" iconRight={ArrowRight}>
                                  {tr('Làm bài cuối khóa')}
                                </Button>
                              </>
                            ) : (
                              <Button
                                as={Link}
                                to={`/my-courses/${course.id}`}
                                variant="primary"
                                size="sm"
                                iconRight={ArrowRight}
                              >
                                {tr(finalized ? 'Xem tổng kết khóa học' : 'Mở không gian lớp')}
                              </Button>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          </div>
        )}
      </PageContainer>

      {reviewPrompt && (
        <MentorReviewModal
          open
          onClose={() => setReviewPrompt(null)}
          courseId={reviewPrompt.courseId}
          mentor={reviewPrompt}
          cohortName={reviewPrompt.cohortName}
          onSaved={() => reviewPromptsQuery.refetch()}
        />
      )}

      <Modal
        open={Boolean(confirmedEnrollment)}
        onClose={() => setConfirmedEnrollment(null)}
        title={tr('Bạn đã đăng ký lớp học thành công')}
        size="md"
        footer={confirmedEnrollment ? (
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setConfirmedEnrollment(null)}
            >
              {tr('Đóng')}
            </Button>
            <Button
              variant="primary"
              size="sm"
              icon={Eye}
              onClick={() => {
                const targetId = confirmedEnrollment.id;
                setConfirmedEnrollment(null);
                if (confirmedEnrollment.isWorkspaceOpen) {
                  navigate(`/my-courses/${targetId}`);
                } else {
                  setDetailCourseId(targetId);
                }
              }}
            >
              {confirmedEnrollment.isWorkspaceOpen ? tr('Mở không gian lớp') : tr('Xem chi tiết lớp')}
            </Button>
          </div>
        ) : undefined}
      >
        {confirmedEnrollment && (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
              <div className="min-w-0 text-sm text-emerald-950">
                <p className="font-semibold">{tr('Thanh toán trọn khóa đã được xác nhận')}</p>
                <p className="mt-0.5 text-xs text-emerald-900/90">
                  {tr('Suất học của bạn đã được kích hoạt chính thức. Bạn có thể xem lịch học chi tiết và chuẩn bị cho buổi học đầu tiên.')}
                </p>
              </div>
            </div>
            <OverlayCard>
              <dl className="m-0 grid gap-2.5 text-sm sm:grid-cols-2">
                <div className="rp-overlay-inset px-3 py-2 sm:col-span-2">
                  <dt className="text-xs text-rp-text-muted">{tr('Lớp học')}</dt>
                  <dd className="mt-0.5 font-bold text-rp-text">
                    {confirmedEnrollment.name}
                    {confirmedEnrollment.level ? ` (${formatJlptLevel(confirmedEnrollment.level)})` : ''}
                  </dd>
                </div>
                <div className="rp-overlay-inset px-3 py-2">
                  <dt className="text-xs text-rp-text-muted">{tr('Giáo viên phụ trách')}</dt>
                  <dd className="mt-0.5 font-medium text-rp-text">{confirmedEnrollment.mentorName || tr('Giáo viên lớp nhóm')}</dd>
                </div>
                <div className="rp-overlay-inset px-3 py-2">
                  <dt className="text-xs text-rp-text-muted">{tr('Ngày bắt đầu')}</dt>
                  <dd className="mt-0.5 font-medium text-rp-text">
                    {confirmedEnrollment.startsAt ? formatVnDateTime(confirmedEnrollment.startsAt) : '—'}
                  </dd>
                </div>
                {Number(confirmedEnrollment.amount) > 0 && (
                  <div className="rp-overlay-inset px-3 py-2">
                    <dt className="text-xs text-rp-text-muted">{tr('Học phí đã thanh toán')}</dt>
                    <dd className="mt-0.5 font-bold tabular-nums text-rp-brand-strong">
                      {formatTuitionVnd(confirmedEnrollment.amount)}
                    </dd>
                  </div>
                )}
                {Number(confirmedEnrollment.totalSessions) > 0 && (
                  <div className="rp-overlay-inset px-3 py-2">
                    <dt className="text-xs text-rp-text-muted">{tr('Thời lượng')}</dt>
                    <dd className="mt-0.5 font-medium text-rp-text">
                      {trf('{0} buổi học', { 0: confirmedEnrollment.totalSessions })}
                    </dd>
                  </div>
                )}
              </dl>
            </OverlayCard>
          </div>
        )}
      </Modal>

      <CohortDetailModal
        mode="learner-enrolled"
        cohort={detailModalPayload?.cohort || null}
        lifecycle={detailModalPayload?.lifecycle || null}
        nowMs={nowMs}
        onClose={() => setDetailCourseId(null)}
        onOpenWorkspace={() => {
          const targetId = detailModalPayload?.courseId;
          setDetailCourseId(null);
          if (targetId) navigate(`/my-courses/${targetId}`);
        }}
      />
    </LearnerShell>
  );
}
