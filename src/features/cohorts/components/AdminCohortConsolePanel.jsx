import { useEffect, useMemo, useRef, useState } from 'react';
import { FileArchive, X } from 'lucide-react';
import {
  Button,
  ContextualEmptyState,
  CustomSelect,
  SearchInput,
  UserAvatar,
} from '@/components/ui';
import {
  AdminDataTable,
  AdminIconAction,
  AdminRowActions,
  AdminToolbar,
} from '@/features/admin/components/AdminPrimitives.jsx';
import { cohortWeeksOf, schedulePatternText } from '@/features/cohorts/utils/cohortCardModel.js';
import AdminLearnerProfileModal from './AdminLearnerProfileModal.jsx';
import CohortDetailDrawer from './CohortDetailDrawer.jsx';
import CohortPreparationMaterialsModal from './CohortPreparationMaterialsModal.jsx';
import { EnrollmentCapacityCell } from './OccupancyProgressBar.jsx';
import ClassStatusBadge from './ClassStatusBadge.jsx';
import { formatTuitionVnd } from '@/features/scheduling/utils/proposalValidation.js';
import { formatJlptLevel } from '@/utils/jlptLevel.js';
import {
  CLASS_LIFECYCLE_STATUSES,
  computeClassProgress,
  isConfirmedClassEnrollment,
  isPreEnrollmentCloseLifecycle,
  resolveClassLifecycleStatus,
} from '@/features/scheduling/utils/teachingLifecycleModel.js';
import { formatDate } from '@/utils/dateTimeFormat.js';
import { parseUtcDate } from '@/utils/vnDateTime.js';
import { useLocale } from '@/locales/locale.js';

const fmtDateOnly = (v) => (v ? formatDate(v, '—') : '—');

function isActivePaymentHold(course, nowMs = Date.now()) {
  if (!course) return false;
  if (course.paymentStatus !== 'Pending' || course.status !== 'PendingPayment') return false;
  if (!course.paymentExpiresAt) return false;
  const expiresMs = parseUtcDate(course.paymentExpiresAt)?.getTime() ?? 0;
  return expiresMs > nowMs;
}

function buildCleanCohortRoster(cohortCourses = [], nowMs = Date.now()) {
  const byLearner = new Map();
  for (const course of cohortCourses) {
    if (!course) continue;
    const confirmed = isConfirmedClassEnrollment(course);
    const pendingHold = !confirmed && isActivePaymentHold(course, nowMs);
    if (!confirmed && !pendingHold) continue;

    const tier = confirmed ? 0 : 1;
    const key = course.learnerId ?? `course-${course.id}`;
    const existing = byLearner.get(key);
    if (!existing) {
      byLearner.set(key, { course, tier });
      continue;
    }

    if (tier < existing.tier || (tier === existing.tier && Number(course.id) > Number(existing.course.id))) {
      byLearner.set(key, { course, tier });
    }
  }

  return [...byLearner.values()]
    .sort((a, b) => a.tier - b.tier || Number(b.course.id) - Number(a.course.id))
    .map((entry) => entry.course);
}

function mergeCohortSessions(cohort, enrolledCourses = []) {
  const repCourse = enrolledCourses.find((c) => Array.isArray(c.sessions) && c.sessions.length > 0) || null;
  const repByNumber = new Map(
    (repCourse?.sessions || []).map((s) => [Number(s.number), s]),
  );

  return [...(cohort.sessions || [])]
    .sort((a, b) => Number(a.number) - Number(b.number))
    .map((s) => {
      const rep = repByNumber.get(Number(s.number));
      const status = rep?.status || (cohort.status === 'Cancelled' ? 'Cancelled' : 'Scheduled');
      return {
        ...s,
        scheduledAt: s.startTime || rep?.scheduledAt,
        status,
        sessionCompleted: cohort.status === 'Completed'
          || Boolean(s.sessionCompleted)
          || Boolean(rep?.confirmedAt)
          || status === 'Completed'
          || status === 'Present'
          || status === 'Absent'
          || status === 'ExcusedAbsent',
      };
    });
}

function enrichCohortRow(cohort, allCourses = [], nowMs = Date.now()) {
  const cohortCourses = allCourses.filter((c) => Number(c.cohortId) === Number(cohort.id));
  const rosterCourses = buildCleanCohortRoster(cohortCourses, nowMs);
  const confirmedCourses = rosterCourses.filter(isConfirmedClassEnrollment);
  const activeHoldCourses = rosterCourses.filter((c) => !isConfirmedClassEnrollment(c));

  // Authoritative net tuition collection strictly from paid monetary orders (never seats * price or holds).
  const monetaryOrders = cohortCourses.filter(
    (c) => Number(c.amount || 0) > 0 && !c.retakeOfId && !c.transferredFromCourseId,
  );
  const settledOrders = monetaryOrders.filter(
    (c) => c.status !== 'PaymentReview'
      && (c.paymentStatus === 'Paid' || c.paymentStatus === 'PartiallyRefunded' || c.paymentStatus === 'Refunded'),
  );
  const fallbackGrossCollected = settledOrders.reduce((sum, c) => sum + Number(c.amount || 0), 0);
  const fallbackTotalRefunded = settledOrders.reduce((sum, c) => {
    const amt = Number(c.amount || 0);
    const refunded = Number(c.refundedAmount || 0);
    if (c.paymentStatus === 'Refunded') return sum + (refunded > 0 ? Math.min(refunded, amt) : amt);
    if (c.paymentStatus === 'PartiallyRefunded') return sum + Math.max(0, Math.min(refunded, amt));
    return sum;
  }, 0);
  const fallbackNetCollected = Math.max(0, fallbackGrossCollected - fallbackTotalRefunded);

  const mergedSessions = mergeCohortSessions(cohort, confirmedCourses);
  const confirmedCount = cohort.confirmedEnrolledCount ?? confirmedCourses.length;
  const pendingHolds = activeHoldCourses.length;
  const progress = computeClassProgress(mergedSessions, cohort.totalSessions || mergedSessions.length);
  const lifecycle = resolveClassLifecycleStatus({
    cohortStatus: cohort.status,
    confirmedEnrolledCount: confirmedCount,
    enrolledCount: cohort.enrolledCount ?? confirmedCount,
    capacity: cohort.capacitySnapshot || cohort.capacity,
    maxLearners: cohort.capacitySnapshot || cohort.capacity || cohort.maxLearners,
    startsAt: cohort.startsAt,
    enrollmentClosesAtUtc: cohort.enrollmentClosesAtUtc ?? null,
    enrollmentClosedAtUtc: cohort.enrollmentClosedAtUtc ?? null,
    isEnrollmentWindowOpen: cohort.isEnrollmentWindowOpen,
    isWorkScheduleEligible: cohort.isWorkScheduleEligible,
    isWorkspaceOpen: cohort.isWorkspaceOpen,
    totalSessions: cohort.totalSessions || mergedSessions.length,
    sessions: mergedSessions,
    enrolledCourses: confirmedCourses,
    nowMs,
  });

  return {
    ...cohort,
    lifecycle,
    progress,
    mergedSessions,
    cohortCourses,
    rosterCourses,
    confirmedCourses,
    activeHoldCourses,
    confirmedCount,
    pendingHolds,
    tuitionPerLearner: cohort.tuitionPerLearner ?? cohort.price ?? 0,
    totalCollectedAmount: cohort.totalCollectedAmount ?? fallbackNetCollected,
    grossCollectedAmount: cohort.grossCollectedAmount ?? fallbackGrossCollected,
    totalRefundedAmount: cohort.totalRefundedAmount ?? fallbackTotalRefunded,
    scheduleSummary: schedulePatternText(cohort.schedulePattern, cohort.sessions),
  };
}

export default function AdminCohortConsolePanel({
  cohorts = [],
  courses = [],
  initialCohortId = null,
  groupPolicy = null,
  toolbarTabs = null,
  onRefresh = null,
  refreshing = false,
  busy = false,
  fillHeight = false,
}) {
  const { tr, trf } = useLocale();

  const [cohortSearch, setCohortSearch] = useState('');
  const [lifecycleFilter, setLifecycleFilter] = useState('ALL');
  const [levelFilter, setLevelFilter] = useState('ALL');
  const [mentorFilter, setMentorFilter] = useState('ALL');
  const [detailCohortId, setDetailCohortId] = useState(null);
  const [materialsCohort, setMaterialsCohort] = useState(null);
  const [selectedLearnerCourse, setSelectedLearnerCourse] = useState(null);
  const [appliedInitialCohortId, setAppliedInitialCohortId] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const expiredSyncedIdsRef = useRef(new Set());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  // Tự động loại bỏ giữ chỗ hết hạn đúng thời điểm trên UI và làm mới dữ liệu từ máy chủ không cần F5.
  useEffect(() => {
    const now = Date.now();
    let hasNewlyExpired = false;
    let earliestExpiryMs = Infinity;

    for (const c of courses) {
      if (!c || c.paymentStatus !== 'Pending' || !c.paymentExpiresAt) continue;
      const expMs = parseUtcDate(c.paymentExpiresAt)?.getTime();
      if (!Number.isFinite(expMs)) continue;
      if (expMs <= now) {
        if (!expiredSyncedIdsRef.current.has(c.id)) {
          expiredSyncedIdsRef.current.add(c.id);
          hasNewlyExpired = true;
        }
      } else if (expMs < earliestExpiryMs) {
        earliestExpiryMs = expMs;
      }
    }

    if (hasNewlyExpired && onRefresh) {
      onRefresh();
    }

    if (!Number.isFinite(earliestExpiryMs)) return undefined;
    const delayMs = Math.max(150, earliestExpiryMs - now + 200);
    const timeoutId = setTimeout(() => {
      setNowMs(Date.now());
      onRefresh?.();
    }, delayMs);
    return () => clearTimeout(timeoutId);
  }, [courses, nowMs, onRefresh]);

  const enrichedCohorts = useMemo(
    () => cohorts
      .filter((c) => c && c.status !== 'Draft')
      .map((c) => enrichCohortRow(c, courses, nowMs)),
    [cohorts, courses, nowMs],
  );

  useEffect(() => {
    if (!initialCohortId || appliedInitialCohortId || cohorts.length === 0) return undefined;
    const match = cohorts.find((c) => String(c.id) === String(initialCohortId));
    if (!match) return undefined;
    let alive = true;
    Promise.resolve().then(() => {
      if (!alive) return;
      setAppliedInitialCohortId(true);
      setDetailCohortId(match.id);
    });
    return () => {
      alive = false;
    };
  }, [initialCohortId, appliedInitialCohortId, cohorts]);

  const detailCohort = useMemo(
    () => (detailCohortId != null ? enrichedCohorts.find((c) => c.id === detailCohortId) || null : null),
    [enrichedCohorts, detailCohortId],
  );

  const levelOptions = useMemo(() => {
    const levels = [...new Set(cohorts.map((c) => String(c.level || '').trim()).filter(Boolean))].sort();
    return [
      { value: 'ALL', label: tr('Tất cả') },
      ...levels.map((lvl) => ({ value: lvl, label: formatJlptLevel(lvl) })),
    ];
  }, [cohorts, tr]);

  const mentorOptions = useMemo(() => {
    const byId = new Map();
    for (const c of cohorts) {
      if (!c.mentorId) continue;
      const key = String(c.mentorId);
      if (!byId.has(key)) {
        byId.set(key, c.mentorName || tr('Giáo viên'));
      }
    }
    const sorted = [...byId.entries()]
      .sort((a, b) => String(a[1]).localeCompare(String(b[1]), 'vi'))
      .map(([value, label]) => ({ value, label }));
    return [
      { value: 'ALL', label: tr('Tất cả') },
      ...sorted,
    ];
  }, [cohorts, tr]);

  const filteredCohorts = useMemo(() => {
    const q = cohortSearch.trim().toLowerCase();
    return enrichedCohorts.filter((c) => {
      if (lifecycleFilter !== 'ALL' && c.lifecycle?.displayId !== lifecycleFilter) return false;
      if (levelFilter !== 'ALL' && String(c.level || '').trim().toUpperCase() !== levelFilter.toUpperCase()) return false;
      if (mentorFilter !== 'ALL' && String(c.mentorId || '') !== String(mentorFilter)) return false;
      if (!q) return true;
      return (
        String(c.name || '').toLowerCase().includes(q)
        || String(c.level || '').toLowerCase().includes(q)
        || String(c.mentorName || '').toLowerCase().includes(q)
        || String(c.scheduleSummary || '').toLowerCase().includes(q)
      );
    });
  }, [enrichedCohorts, cohortSearch, lifecycleFilter, levelFilter, mentorFilter]);

  const columns = [
    {
      key: 'name',
      header: tr('Lớp học'),
      alignment: 'left',
      preferredWidth: '24%',
      minWidth: '210px',
      maxWidth: '320px',
      truncate: 2,
      sortValue: (row) => row.name || '',
      render: (row) => (
        <button
          type="button"
          onClick={() => setDetailCohortId(row.id)}
          title={row.name}
          className="rp-focus block w-full rounded text-left text-[14px] font-semibold leading-5 text-rp-text transition-colors hover:text-[#C84666]"
        >
          {row.name}
        </button>
      ),
    },
    {
      key: 'level',
      header: tr('Cấp độ'),
      alignment: 'center',
      compact: true,
      flexWeight: 0.7,
      minWidth: '78px',
      maxWidth: '110px',
      sortValue: (row) => formatJlptLevel(row.level) || row.level || '',
      render: (row) => {
        const levelLabel = formatJlptLevel(row.level) || row.level;
        return levelLabel
          ? <span className="whitespace-nowrap text-[13.5px] font-medium text-rp-text">{levelLabel}</span>
          : <span className="text-[13px] text-rp-text-muted">—</span>;
      },
    },
    {
      key: 'mentorName',
      header: tr('Giáo viên'),
      alignment: 'left',
      flexWeight: 1.4,
      minWidth: '160px',
      maxWidth: '235px',
      truncate: true,
      sortValue: (row) => row.mentorName || '',
      render: (row) => (
        <div className="flex min-w-0 items-center gap-2">
          <UserAvatar src={row.mentorAvatarUrl || undefined} name={row.mentorName} size={26} />
          <span
            className="min-w-0 truncate text-sm font-medium text-rp-text-2"
            title={row.mentorName || tr('Giáo viên')}
          >
            {row.mentorName || tr('Giáo viên')}
          </span>
        </div>
      ),
    },
    {
      key: 'duration',
      header: tr('Thời gian học'),
      alignment: 'left',
      compact: true,
      flexWeight: 1.5,
      minWidth: '185px',
      maxWidth: '240px',
      sortValue: (row) => parseUtcDate(row.startsAt)?.getTime() ?? 0,
      render: (row) => {
        const totalSessions = Number(row.progress?.totalSessions || row.totalSessions || 0);
        const weeks = cohortWeeksOf({ ...row, totalSessions });
        const metaParts = [
          weeks > 0 ? trf('{0} tuần', { 0: weeks }) : null,
          totalSessions > 0 ? trf('{0} buổi', { 0: totalSessions }) : null,
        ].filter(Boolean);
        return (
          <div className="space-y-0.5">
            <div className="whitespace-nowrap text-[13.5px] font-medium leading-5 tabular-nums text-rp-text">
              {fmtDateOnly(row.startsAt)} – {fmtDateOnly(row.endsAt)}
            </div>
            <div className="whitespace-nowrap text-[12.5px] leading-4 tabular-nums text-rp-text-muted">
              {metaParts.length > 0 ? metaParts.join(' · ') : '—'}
            </div>
          </div>
        );
      },
    },
    {
      key: 'capacity',
      header: tr('Sĩ số'),
      alignment: 'center',
      compact: true,
      flexWeight: 1.05,
      minWidth: '112px',
      maxWidth: '155px',
      sortValue: (row) => Number(row.confirmedCount || 0),
      render: (row) => {
        const cap = Number(row.capacitySnapshot || row.capacity || groupPolicy?.maxLearners || 0);
        return (
          <EnrollmentCapacityCell
            confirmedCount={row.confirmedCount}
            capacity={cap}
            holdCount={row.pendingHolds}
            holdLabel={trf('+{0} giữ chỗ', { 0: row.pendingHolds })}
            progressLabel={trf('Đã ghi danh: {0}/{1} học viên', { 0: row.confirmedCount, 1: cap })}
          />
        );
      },
    },
    {
      key: 'progress',
      header: tr('Tiến trình'),
      alignment: 'center',
      compact: true,
      flexWeight: 1.0,
      minWidth: '108px',
      maxWidth: '150px',
      sortValue: (row) => {
        const isUnopened = isPreEnrollmentCloseLifecycle(row.lifecycle?.id)
          || (typeof row.isWorkspaceOpen === 'boolean'
            && !row.isWorkspaceOpen
            && row.lifecycle?.id !== 'Cancelled'
            && row.lifecycle?.id !== 'Completed');
        return isUnopened ? -1 : Number(row.progress.completedSessions || 0);
      },
      render: (row) => {
        const isUnopened = isPreEnrollmentCloseLifecycle(row.lifecycle?.id)
          || (typeof row.isWorkspaceOpen === 'boolean'
            && !row.isWorkspaceOpen
            && row.lifecycle?.id !== 'Cancelled'
            && row.lifecycle?.id !== 'Completed');
        if (isUnopened) {
          return (
            <span className="whitespace-nowrap text-[12.5px] font-medium text-rp-text-muted">
              {tr('Chưa khai giảng')}
            </span>
          );
        }
        if (row.lifecycle?.id === 'Cancelled' && Number(row.progress.completedSessions || 0) === 0) {
          return <span className="whitespace-nowrap text-[12.5px] text-rp-text-muted">—</span>;
        }
        return (
          <span className="whitespace-nowrap tabular-nums text-[13px] font-medium text-rp-text-2">
            {row.progress.completedSessions}/{row.progress.totalSessions || 0} {tr('buổi')}
          </span>
        );
      },
    },
    {
      key: 'price',
      header: tr('Học phí'),
      alignment: 'right',
      compact: true,
      flexWeight: 1.05,
      minWidth: '110px',
      maxWidth: '150px',
      sortValue: (row) => Number(row.price || 0),
      render: (row) => (
        <span className="whitespace-nowrap tabular-nums text-sm font-semibold text-rp-text">
          {formatTuitionVnd(row.price)}
        </span>
      ),
    },
    {
      key: 'status',
      header: tr('Trạng thái'),
      alignment: 'center',
      compact: true,
      flexWeight: 1.2,
      minWidth: '140px',
      maxWidth: '190px',
      sortValue: (row) => row.lifecycle?.label || '',
      render: (row) => (row.lifecycle?.label ? <ClassStatusBadge lifecycle={row.lifecycle} /> : '—'),
    },
  ];

  const hasFilters =
    cohortSearch.trim() !== ''
    || lifecycleFilter !== 'ALL'
    || levelFilter !== 'ALL'
    || mentorFilter !== 'ALL';
  const hasAnyCohorts = cohorts.length > 0;
  const resetFilters = () => {
    setCohortSearch('');
    setLifecycleFilter('ALL');
    setLevelFilter('ALL');
    setMentorFilter('ALL');
  };

  return (
    <div className={fillHeight ? 'flex min-h-0 flex-1 flex-col gap-4' : 'space-y-4'}>
      {(
        <AdminToolbar
          tabs={toolbarTabs}
          refresh={
            onRefresh
              ? {
                  when: hasAnyCohorts,
                  onRefresh,
                  refreshing,
                  disabled: busy,
                }
              : undefined
          }
        >
          {hasAnyCohorts && (
            <>
              <SearchInput
                value={cohortSearch}
                onChange={(e) => setCohortSearch(e.target.value)}
                onClear={() => setCohortSearch('')}
                placeholder="Tìm lớp, cấp độ, Giáo viên…"
                aria-label={tr('Tìm lớp học')}
                className="w-full sm:min-w-[260px] sm:flex-1 sm:max-w-[360px]"
              />

              <CustomSelect
                fitContent
                value={levelFilter}
                label={tr('Cấp độ')}
                aria-label={tr('Cấp độ')}
                onChange={setLevelFilter}
                options={levelOptions}
              />

              <CustomSelect
                fitContent
                value={mentorFilter}
                label={tr('Giáo viên')}
                aria-label={tr('Giáo viên')}
                onChange={setMentorFilter}
                options={mentorOptions}
              />

              <CustomSelect
                fitContent
                value={lifecycleFilter}
                label={tr('Trạng thái lớp')}
                aria-label={tr('Trạng thái lớp')}
                onChange={setLifecycleFilter}
                options={[
                  { value: 'ALL', label: tr('Tất cả') },
                  ...CLASS_LIFECYCLE_STATUSES.map((st) => ({
                    value: st.id,
                    label: tr(st.label),
                    dotClass: st.dotClass,
                  })),
                ]}
              />

              {hasFilters && (
                <Button
                  variant="ghost"
                  size="md"
                  icon={X}
                  onClick={resetFilters}
                >
                  {tr('Xóa bộ lọc')}
                </Button>
              )}
            </>
          )}
        </AdminToolbar>
      )}

      {filteredCohorts.length === 0 ? (
        <ContextualEmptyState
          variant={hasAnyCohorts && hasFilters ? 'search' : 'default'}
          illustration={hasAnyCohorts && hasFilters ? 'search' : 'classroom'}
          title={hasAnyCohorts && hasFilters ? tr('Không có lớp học nào khớp bộ lọc') : tr('Chưa có lớp học nào')}
          description={
            hasAnyCohorts && hasFilters
              ? tr('Thử thay đổi bộ lọc cấp độ, giáo viên, trạng thái hoặc xóa từ khóa tìm kiếm.')
              : tr('Các lớp học nhóm sau khi tạo và phân công Giáo viên sẽ hiển thị tại đây.')
          }
          action={
            hasAnyCohorts && hasFilters ? (
              <Button
                variant="outline"
                size="sm"
                onClick={resetFilters}
              >
                {tr('Xóa bộ lọc')}
              </Button>
            ) : null
          }
        />
      ) : (
        <AdminDataTable
          columns={columns}
          rows={filteredCohorts}
          rowKey={(r) => r.id}
          itemLabel="lớp học"
          minTableWidth="min-w-[840px]"
          fillHeight={fillHeight}
          rowActions={(row) => (
            <AdminRowActions>
              <AdminIconAction
                kind="view"
                tone="brand"
                tooltip="Xem chi tiết lớp"
                onClick={() => setDetailCohortId(row.id)}
              />
              {row.status !== 'Cancelled' && row.status !== 'Completed' && (
                <AdminIconAction
                  icon={FileArchive}
                  tone="neutral"
                  tooltip="Quản lý tài liệu chuẩn bị"
                  onClick={() => setMaterialsCohort(row)}
                />
              )}
            </AdminRowActions>
          )}
        />
      )}

      {/* Read-only Right-Side Class & Enrollment Monitoring Drawer (synchronized with Mentor) */}
      <CohortDetailDrawer
        mode="admin"
        presentation="drawer"
        cohort={detailCohort}
        nowMs={nowMs}
        onClose={() => {
          setDetailCohortId(null);
          setSelectedLearnerCourse(null);
        }}
        onSelectLearner={(course) => setSelectedLearnerCourse(course)}
      />

      <CohortPreparationMaterialsModal
        open={Boolean(materialsCohort)}
        onClose={() => setMaterialsCohort(null)}
        cohortId={materialsCohort?.id}
        cohortName={materialsCohort?.name}
        level={materialsCohort?.level}
      />

      <AdminLearnerProfileModal
        open={Boolean(selectedLearnerCourse)}
        course={selectedLearnerCourse}
        cohort={detailCohort}
        allCourses={courses}
        onClose={() => setSelectedLearnerCourse(null)}
      />
    </div>
  );
}
