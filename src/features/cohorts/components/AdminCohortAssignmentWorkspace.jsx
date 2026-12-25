import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { CalendarDays, CalendarPlus, Repeat2, UserPlus, X, XCircle } from 'lucide-react';
import {
  Badge,
  Button,
  ContextualEmptyState,
  CustomSelect,
  DataRefreshBoundary,
  Tabs,
  Tooltip,
  UserAvatar,
  confirmAction,
  notify,
} from '@/components/ui';
import {
  AdminDataTable,
  AdminRowActions,
  AdminStatusBadge,
  AdminToolbar,
} from '@/features/admin/components/AdminPrimitives.jsx';
import { NOTIFICATION_EVENT } from '@/features/notifications/hooks/useNotification.js';
import { invalidateSidebarCounters } from '@/features/sidebar-counters/api/sidebarCountersApi.js';
import {
  cancelCohortMentorInvitation,
  courseGet,
  getCohortMentorInvitations,
  getSessionSubstituteRequests,
} from '@/features/cohorts/api/cohortApi.js';
import { formatDate, formatTime24, parseBusinessDate } from '@/utils/dateTimeFormat.js';
import { formatCohortSkillFocus, cohortSkillFocusTone } from '@/features/cohorts/utils/cohortSkillFocus.js';
import { useLocale } from '@/locales/locale.js';
import {
  INVITATION_STATUS_META,
  groupInvitationsByCohort,
} from '@/features/cohorts/utils/cohortAssignmentModel.js';
import CohortCreateWizardModal from './CohortCreateWizardModal.jsx';
import CohortAssignmentDetailModal from './CohortAssignmentDetailModal.jsx';
import CohortAssignMentorModal from './CohortAssignMentorModal.jsx';
import AdminSessionSubstitutePanel from './AdminSessionSubstitutePanel.jsx';
import AdminMentorAvailabilityOverviewPanel from './AdminMentorAvailabilityOverviewPanel.jsx';

const ASSIGNMENT_STATUS_KEYS = ['Pending', 'Accepted', 'Declined', 'Cancelled'];

export default function AdminCohortAssignmentWorkspace() {
  const { tr, trf } = useLocale();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();

  const [invitations, setInvitations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [hasLoaded, setHasLoaded] = useState(false);

  const [search, setSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState('ALL');
  const [catalogLevels, setCatalogLevels] = useState([]);
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [createOpen, setCreateOpen] = useState(false);
  const [detailCohortId, setDetailCohortId] = useState(null);
  const [assignTarget, setAssignTarget] = useState(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [pendingSubstituteCount, setPendingSubstituteCount] = useState(0);

  const rawTab = searchParams.get('tab');
  const activeTab = rawTab === 'substitutes'
    ? 'substitutes'
    : rawTab === 'availability'
      ? 'availability'
      : 'assignments';
  const switchTab = useCallback((nextTab) => {
    const next = new URLSearchParams(searchParams);
    if (nextTab === 'substitutes' || nextTab === 'availability') next.set('tab', nextTab);
    else next.delete('tab');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  const refreshSeqRef = useRef(0);

  const fetchList = useCallback(async ({ initial = false } = {}) => {
    const seq = ++refreshSeqRef.current;
    if (initial) setLoading(true);
    else setRefreshing(true);
    try {
      const [rows, catRows] = await Promise.all([
        getCohortMentorInvitations(),
        courseGet('/catalog').catch(() => []),
      ]);
      if (seq !== refreshSeqRef.current) return;
      setInvitations(Array.isArray(rows) ? rows : []);
      if (Array.isArray(catRows)) setCatalogLevels(catRows);
      setLoadError(null);
      setHasLoaded(true);
    } catch (error) {
      if (seq !== refreshSeqRef.current) return;
      setLoadError(error);
    } finally {
      if (seq === refreshSeqRef.current) {
        if (initial) setLoading(false);
        else setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    const seq = ++refreshSeqRef.current;
    let alive = true;
    getCohortMentorInvitations()
      .then((rows) => {
        if (!alive || seq !== refreshSeqRef.current) return;
        setInvitations(Array.isArray(rows) ? rows : []);
        setLoadError(null);
        setHasLoaded(true);
      })
      .catch((error) => {
        if (!alive || seq !== refreshSeqRef.current) return;
        setLoadError(error);
      })
      .finally(() => {
        if (alive && seq === refreshSeqRef.current) {
          setLoading(false);
        }
      });
    getSessionSubstituteRequests('Pending')
      .then((list) => {
        if (!alive) return;
        setPendingSubstituteCount(Array.isArray(list) ? list.length : 0);
      })
      .catch(() => {});
    return () => {
      alive = false;
      refreshSeqRef.current += 1;
    };
  }, []);

  const refreshLatestRef = useRef(fetchList);
  useEffect(() => {
    refreshLatestRef.current = fetchList;
  });

  const invalidateAssignmentCaches = useCallback(async () => {
    await invalidateSidebarCounters(queryClient, { broadcast: true });
    await Promise.allSettled([
      queryClient.invalidateQueries({ queryKey: ['cohorts'] }),
      queryClient.invalidateQueries({ queryKey: ['courses'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] }),
      queryClient.invalidateQueries({ queryKey: ['workspace-calendar'] }),
      queryClient.invalidateQueries({ queryKey: ['mentor-work-schedule-cohorts'] }),
      queryClient.invalidateQueries({ queryKey: ['mentor-scheduling-cohorts'] }),
      queryClient.invalidateQueries({ queryKey: ['mentor-overview-cohorts'] }),
    ]);
  }, [queryClient]);

  useEffect(() => {
    let timerId = null;
    const scheduleRefresh = () => {
      if (timerId) window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        timerId = null;
        refreshLatestRef.current?.({ initial: false });
      }, 450);
    };
    const onNotification = (event) => {
      const detail = event?.detail;
      const hay = `${detail?.type || ''} ${detail?.linkUrl || ''} ${detail?.link || ''}`.toLowerCase();
      if (!hay.trim() || hay.includes('cohort') || hay.includes('invitation')) {
        scheduleRefresh();
      }
      if (!hay.trim() || hay.includes('substitute')) {
        getSessionSubstituteRequests('Pending')
          .then((list) => setPendingSubstituteCount(Array.isArray(list) ? list.length : 0))
          .catch(() => {});
      }
    };
    window.addEventListener(NOTIFICATION_EVENT, onNotification);
    return () => {
      window.removeEventListener(NOTIFICATION_EVENT, onNotification);
      if (timerId) window.clearTimeout(timerId);
    };
  }, []);

  const rows = useMemo(() => groupInvitationsByCohort(invitations), [invitations]);

  const urlCohortId = Number(searchParams.get('cohortId') || 0);
  const activeCohortId = detailCohortId ?? (Number.isInteger(urlCohortId) && urlCohortId > 0 ? urlCohortId : null);

  const closeDetailModal = useCallback(() => {
    setDetailCohortId(null);
    if (searchParams.has('cohortId') || searchParams.has('invitationId')) {
      const next = new URLSearchParams(searchParams);
      next.delete('cohortId');
      next.delete('invitationId');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const statusOptions = useMemo(() => {
    const presentExtra = rows
      .map((r) => r?.status)
      .filter((key) => key && !ASSIGNMENT_STATUS_KEYS.includes(key) && INVITATION_STATUS_META[key]);
    const keys = [...ASSIGNMENT_STATUS_KEYS, ...Array.from(new Set(presentExtra))];
    return [
      { value: 'ALL', label: tr('Tất cả') },
      ...keys.map((key) => {
        const meta = INVITATION_STATUS_META[key];
        return { value: key, label: tr(meta.label), dotClass: meta.dotClass };
      }),
    ];
  }, [rows, tr]);

  const detailRow = useMemo(
    () => (activeCohortId != null ? rows.find((r) => r.cohortId === activeCohortId) || null : null),
    [rows, activeCohortId],
  );

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (levelFilter !== 'ALL' && String(row.level || '').toUpperCase() !== levelFilter) return false;
      if (statusFilter !== 'ALL' && row.status !== statusFilter) return false;
      if (q) {
        const hay = `${row.cohortName || ''} ${row.mentorName || ''} ${row.level || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, search, levelFilter, statusFilter]);

  const hasAnyRows = rows.length > 0;
  const hasFilters = search.trim() !== '' || levelFilter !== 'ALL' || statusFilter !== 'ALL';
  const resetFilters = () => {
    setSearch('');
    setLevelFilter('ALL');
    setStatusFilter('ALL');
  };

  const handleCancelOffer = useCallback(async (row) => {
    if (!row || actionBusy) return;
    const confirmed = await confirmAction({
      title: tr('Hủy lời mời dạy lớp'),
      description: tr('Giáo viên sẽ không thể nhận lời mời này. Bạn có thể chọn Giáo viên khác sau khi hủy.'),
      confirmLabel: tr('Hủy lời mời'),
      cancelLabel: tr('Quay lại'),
      tone: 'danger',
    });
    if (!confirmed) return;

    setActionBusy(true);
    try {
      await cancelCohortMentorInvitation(row.id);
      notify.success(tr('Đã hủy lời mời.'));
      await fetchList({ initial: false });
      await invalidateAssignmentCaches();
    } catch (error) {
      notify.apiError(error, tr('Chưa hủy được lời mời'));
    } finally {
      setActionBusy(false);
    }
  }, [actionBusy, fetchList, invalidateAssignmentCaches, tr]);

  const columns = useMemo(() => [
    {
      key: 'cohortName',
      header: tr('Lớp học'),
      alignment: 'left',
      flexWeight: 2.0,
      minWidth: '210px',
      maxWidth: '340px',
      truncate: true,
      sortValue: (row) => row.cohortName || '',
      render: (row) => (
        <div className="flex min-w-0 items-center gap-2">
          <div className="min-w-0 flex-1">
            <Tooltip block content={row.cohortName} side="top">
              <span className="block truncate text-sm font-semibold text-rp-text">
                {row.cohortName}
              </span>
            </Tooltip>
          </div>
          {row.level && (
            <Badge tone="brand" size="sm" icon={false} className="shrink-0">
              {row.level}
            </Badge>
          )}
          <Badge tone={cohortSkillFocusTone(row.skillFocus)} size="sm" icon={false} className="shrink-0">
            {formatCohortSkillFocus(row.skillFocus, tr)}
          </Badge>
        </div>
      ),
    },
    {
      key: 'capacity',
      header: tr('Sĩ số tối đa'),
      alignment: 'center',
      compact: true,
      flexWeight: 0.75,
      minWidth: '104px',
      maxWidth: '132px',
      sortValue: (row) => Number(row.capacity || 0),
      render: (row) => (
        <span className="whitespace-nowrap text-[13.5px] font-semibold tabular-nums text-rp-text">
          {row.capacity} <span className="font-normal text-rp-text-muted">{tr('học viên')}</span>
        </span>
      ),
    },
    {
      key: 'weeklySchedule',
      header: tr('Lịch học hằng tuần'),
      alignment: 'left',
      flexWeight: 1.55,
      minWidth: '180px',
      maxWidth: '260px',
      sortValue: (row) => row.scheduleSummary?.weekdaysText || '',
      render: (row) => {
        const s = row.scheduleSummary || {};
        return (
          <div className="min-w-0 space-y-0.5">
            <div className="truncate text-[13.5px] font-medium leading-5 text-rp-text">
              {s.weekdaysText} · <span className="tabular-nums">{s.timeRange}</span>
            </div>
            <div className="truncate text-[12px] leading-4 tabular-nums text-rp-text-muted">
              {trf('{0} buổi · {1} tuần', { 0: s.sessionCount || 0, 1: row.courseDurationWeeks })}
            </div>
          </div>
        );
      },
    },
    {
      key: 'firstStart',
      header: tr('Thời gian bắt đầu'),
      alignment: 'left',
      compact: true,
      flexWeight: 1.05,
      minWidth: '136px',
      maxWidth: '175px',
      sortValue: (row) => parseBusinessDate(row.scheduleSummary?.firstStartUtc)?.getTime() ?? 0,
      render: (row) => {
        const startIso = row.scheduleSummary?.firstStartUtc;
        if (!startIso) return <span className="text-xs text-rp-text-muted">—</span>;
        return (
          <div className="space-y-0.5 whitespace-nowrap tabular-nums">
            <div className="text-[13.5px] font-medium leading-5 text-rp-text">{formatDate(startIso, '—')}</div>
            <div className="text-[12px] leading-4 text-rp-text-muted">{formatTime24(startIso, '—')}</div>
          </div>
        );
      },
    },
    {
      key: 'mentorName',
      header: tr('Giáo viên'),
      alignment: 'left',
      flexWeight: 1.4,
      minWidth: '165px',
      maxWidth: '240px',
      truncate: true,
      sortValue: (row) => row.mentorName || '',
      render: (row) => (
        <div className="flex min-w-0 items-center gap-2.5">
          <UserAvatar src={row.mentorAvatarUrl || undefined} name={row.mentorName} size={28} />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-rp-text" title={row.mentorName || ''}>
              {row.mentorName || '—'}
            </p>
            <p className="truncate text-[11.5px] leading-4 text-rp-text-muted">
              {row.status === 'Accepted' ? tr('Phụ trách') : tr('Được mời')}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: 'status',
      header: tr('Trạng thái phân công'),
      alignment: 'center',
      compact: true,
      flexWeight: 1.15,
      minWidth: '140px',
      maxWidth: '185px',
      sortValue: (row) => INVITATION_STATUS_META[row.status]?.label || row.status || '',
      render: (row) => {
        const meta = INVITATION_STATUS_META[row.status] || { label: row.status, tone: 'neutral' };
        return <AdminStatusBadge tone={meta.tone} label={meta.label} />;
      },
    },
  ], [tr, trf]);

  const resetPageKey = `${search}|${levelFilter}|${statusFilter}`;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          tabs={[
            { id: 'assignments', label: tr('Phân công lớp học'), icon: CalendarPlus },
            {
              id: 'substitutes',
              label: tr('Yêu cầu dạy thay buổi học'),
              icon: Repeat2,
              count: pendingSubstituteCount > 0 ? pendingSubstituteCount : undefined,
            },
            { id: 'availability', label: tr('Lịch trống Giáo viên'), icon: CalendarDays },
          ]}
          value={activeTab}
          onChange={switchTab}
          label={tr('Điều hướng phân công lớp học')}
          variant="pill"
        />
      </div>

      {activeTab === 'substitutes' ? (
        <AdminSessionSubstitutePanel
          onPendingCountChange={setPendingSubstituteCount}
          onChanged={async () => {
            await invalidateAssignmentCaches();
          }}
        />
      ) : activeTab === 'availability' ? (
        <AdminMentorAvailabilityOverviewPanel />
      ) : (
        <>
      <AdminToolbar
        ariaLabel="Bộ lọc phân công lớp học"
        search={hasAnyRows ? {
          value: search,
          onChange: (e) => setSearch(e.target.value),
          onClear: () => setSearch(''),
          placeholder: 'Tìm lớp học hoặc Giáo viên…',
          ariaLabel: 'Tìm lớp học hoặc Giáo viên',
          className: 'sm:w-[260px] sm:max-w-[320px]',
        } : undefined}
        filters={hasAnyRows ? (
          <>
            <CustomSelect
              fitContent
              value={levelFilter}
              label={tr('Cấp độ')}
              aria-label={tr('Cấp độ')}
              onChange={setLevelFilter}
              options={[
                { value: 'ALL', label: tr('Tất cả') },
                ...(() => {
                  const seen = new Set();
                  const out = [];
                  for (const item of catalogLevels) {
                    const code = String(item?.code || '').toUpperCase();
                    if (!code || seen.has(code)) continue;
                    seen.add(code);
                    out.push({ value: code, label: item?.certificateType ? `${item.certificateType} ${code}` : code });
                  }
                  for (const row of invitations) {
                    const code = String(row?.level || '').toUpperCase();
                    if (!code || seen.has(code)) continue;
                    seen.add(code);
                    out.push({ value: code, label: code });
                  }
                  return out;
                })(),
              ]}
            />
            <CustomSelect
              fitContent
              value={statusFilter}
              label={tr('Trạng thái')}
              aria-label={tr('Trạng thái')}
              onChange={setStatusFilter}
              options={statusOptions}
            />
            {hasFilters && (
              <Button variant="ghost" size="md" icon={X} onClick={resetFilters}>
                {tr('Xóa bộ lọc')}
              </Button>
            )}
          </>
        ) : undefined}
        refresh={{
          onRefresh: () => fetchList({ initial: false }),
          refreshing,
          disabled: actionBusy || loading,
        }}
        actions={(
          <Button
            variant="primary"
            size="md"
            icon={CalendarPlus}
            disabled={actionBusy}
            onClick={() => setCreateOpen(true)}
          >
            {tr('Tạo lớp học')}
          </Button>
        )}
      />

      <DataRefreshBoundary
        fillHeight
        loading={loading}
        refreshing={refreshing}
        error={loadError}
        hasData={hasLoaded}
        isEmpty={false}
        loadingContext="cohort"
        loadingLabel={tr('Đang tải danh sách phân công lớp học')}
        loadingDelay={150}
        errorTitle={tr('Chưa tải được danh sách phân công lớp học')}
        onRetry={() => fetchList({ initial: !hasLoaded })}
      >
        {hasLoaded && (
          filteredRows.length === 0 ? (
            <ContextualEmptyState
              variant={hasAnyRows && hasFilters ? 'search' : 'default'}
              illustration={hasAnyRows && hasFilters ? 'search' : 'classroom'}
              title={hasAnyRows && hasFilters ? tr('Không có lớp học nào khớp bộ lọc') : tr('Chưa có lớp học nào được phân công')}
              description={
                hasAnyRows && hasFilters
                  ? tr('Thử thay đổi cấp độ, trạng thái phân công hoặc xóa từ khóa tìm kiếm.')
                  : tr('Nhấn "Tạo lớp học" để thiết lập lịch học và gửi lời mời cho Giáo viên phù hợp.')
              }
              action={
                hasAnyRows && hasFilters ? (
                  <Button variant="outline" size="sm" onClick={resetFilters}>
                    {tr('Xóa bộ lọc')}
                  </Button>
                ) : (
                  <Button variant="primary" size="sm" icon={CalendarPlus} onClick={() => setCreateOpen(true)}>
                    {tr('Tạo lớp học')}
                  </Button>
                )
              }
            />
          ) : (
            <AdminDataTable
              fillHeight
              stickyHeader
              columns={columns}
              rows={filteredRows}
              rowKey={(row) => row.cohortId}
              itemLabel="lớp học"
              minTableWidth="min-w-[920px]"
              resetPageKey={resetPageKey}
              onRowClick={(row) => setDetailCohortId(row.cohortId)}
              rowActions={(row) => (
                <AdminRowActions
                  items={[
                    {
                      key: 'view',
                      kind: 'view',
                      tone: 'neutral',
                      tooltip: 'Xem chi tiết',
                      onClick: () => setDetailCohortId(row.cohortId),
                    },
                    {
                      key: 'assign',
                      icon: UserPlus,
                      tone: 'brand',
                      tooltip: row.allSessionsFuture ? 'Phân công lại giáo viên' : 'Lịch học đã qua thời điểm bắt đầu',
                      hidden: !row.canReassign,
                      disabled: actionBusy || !row.allSessionsFuture,
                      onClick: () => setAssignTarget(row),
                    },
                    {
                      key: 'cancel',
                      icon: XCircle,
                      tone: 'danger',
                      tooltip: 'Hủy lời mời',
                      hidden: !row.canCancel,
                      disabled: actionBusy,
                      onClick: () => handleCancelOffer(row),
                    },
                  ]}
                />
              )}
            />
          )
        )}
      </DataRefreshBoundary>

      <CohortCreateWizardModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={async () => {
          await fetchList({ initial: false });
          await invalidateAssignmentCaches();
        }}
      />

      <CohortAssignmentDetailModal
        open={Boolean(detailRow)}
        onClose={closeDetailModal}
        row={detailRow}
        busy={actionBusy}
        onCancelOffer={handleCancelOffer}
        onOpenReassign={(row) => {
          closeDetailModal();
          setAssignTarget(row);
        }}
      />

      <CohortAssignMentorModal
        open={Boolean(assignTarget)}
        onClose={() => setAssignTarget(null)}
        row={assignTarget}
        onAssigned={async () => {
          await fetchList({ initial: false });
          await invalidateAssignmentCaches();
        }}
      />
        </>
      )}
    </div>
  );
}
