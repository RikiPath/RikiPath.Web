import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, X, XCircle } from 'lucide-react';
import {
  Badge,
  Button,
  ContextualEmptyState,
  CustomSelect,
  DataRefreshBoundary,
  Field,
  Modal,
  Textarea,
  Tooltip,
  confirmAction,
  notify,
} from '@/components/ui';
import {
  AdminDataTable,
  AdminRowActions,
  AdminStatusBadge,
  AdminToolbar,
} from '@/features/admin/components/AdminPrimitives.jsx';
import {
  acceptCohortMentorInvitation,
  declineCohortMentorInvitation,
  getCohortMentorInvitations,
} from '@/features/cohorts/api/cohortApi.js';
import { NOTIFICATION_EVENT } from '@/features/notifications/hooks/useNotification.js';
import { invalidateSidebarCounters } from '@/features/sidebar-counters/api/sidebarCountersApi.js';
import { formatDate, formatTime24, parseBusinessDate } from '@/utils/dateTimeFormat.js';
import { useLocale } from '@/locales/locale.js';
import {
  INVITATION_STATUS_META,
  formatDateTime24,
  summarizeInvitationSessions,
} from '@/features/cohorts/utils/cohortAssignmentModel.js';
import MentorCohortInvitationDetailModal from './MentorCohortInvitationDetailModal.jsx';

const INVITATION_FILTER_KEYS = ['Pending', 'Accepted', 'Declined', 'Cancelled'];

export default function MentorCohortInvitationsWorkspace() {
  const { tr, trf } = useLocale();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();

  const [invitations, setInvitations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [hasLoaded, setHasLoaded] = useState(false);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [detailTarget, setDetailTarget] = useState(null);
  const [declineTarget, setDeclineTarget] = useState(null);
  const [declineReason, setDeclineReason] = useState('');
  const [declineTouched, setDeclineTouched] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const refreshSeqRef = useRef(0);

  const fetchList = useCallback(async ({ initial = false } = {}) => {
    const seq = ++refreshSeqRef.current;
    if (initial) setLoading(true);
    else setRefreshing(true);
    try {
      const rows = await getCohortMentorInvitations();
      if (seq !== refreshSeqRef.current) return;
      setNowMs(Date.now());
      setInvitations(Array.isArray(rows) ? rows : []);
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
        setNowMs(Date.now());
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
    return () => {
      alive = false;
      refreshSeqRef.current += 1;
    };
  }, []);

  const refreshLatestRef = useRef(fetchList);
  useEffect(() => {
    refreshLatestRef.current = fetchList;
  });

  useEffect(() => {
    let timerId = null;
    const scheduleRefresh = () => {
      if (timerId) window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        timerId = null;
        refreshLatestRef.current?.({ initial: false });
      }, 450);
    };
    const onFocus = () => {
      if (document.visibilityState !== 'hidden') {
        scheduleRefresh();
      }
    };
    window.addEventListener(NOTIFICATION_EVENT, scheduleRefresh);
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener(NOTIFICATION_EVENT, scheduleRefresh);
      window.removeEventListener('focus', onFocus);
      if (timerId) window.clearTimeout(timerId);
    };
  }, []);

  const rows = useMemo(() => [...(Array.isArray(invitations) ? invitations : [])]
    .sort((a, b) => Number(b?.id || 0) - Number(a?.id || 0))
    .map((inv) => {
      const sessions = Array.isArray(inv?.sessions) ? inv.sessions : [];
      const scheduleSummary = summarizeInvitationSessions(sessions);
      const allSessionsFuture = sessions.length > 0
        && sessions.every((s) => (parseBusinessDate(s.startsAtUtc)?.getTime() ?? 0) > nowMs);
      return {
        ...inv,
        sessions,
        scheduleSummary,
        allSessionsFuture,
        isPending: inv.status === 'Pending',
        canAccept: inv.status === 'Pending' && allSessionsFuture && inv.cohortStatus !== 'Cancelled',
      };
    }), [invitations, nowMs]);

  const urlInvitationId = Number(searchParams.get('invitationId') || 0);
  const syncedDetailTarget = useMemo(() => {
    if (detailTarget) {
      return rows.find((item) => item.id === detailTarget.id) || detailTarget;
    }
    if (Number.isInteger(urlInvitationId) && urlInvitationId > 0) {
      return rows.find((item) => item.id === urlInvitationId) || null;
    }
    return null;
  }, [rows, detailTarget, urlInvitationId]);

  const closeDetailModal = useCallback(() => {
    setDetailTarget(null);
    if (searchParams.has('invitationId')) {
      const next = new URLSearchParams(searchParams);
      next.delete('invitationId');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const invalidateOperationalCaches = useCallback(async () => {
    await invalidateSidebarCounters(queryClient, { broadcast: true });
    await Promise.allSettled([
      queryClient.invalidateQueries({ queryKey: ['cohorts'] }),
      queryClient.invalidateQueries({ queryKey: ['courses'] }),
      queryClient.invalidateQueries({ queryKey: ['mentor-work-schedule-cohorts'] }),
      queryClient.invalidateQueries({ queryKey: ['mentor-work-schedule-courses'] }),
      queryClient.invalidateQueries({ queryKey: ['mentor-scheduling-cohorts'] }),
      queryClient.invalidateQueries({ queryKey: ['mentor-scheduling-courses'] }),
      queryClient.invalidateQueries({ queryKey: ['my-mentor-schedule'] }),
      queryClient.invalidateQueries({ queryKey: ['my-availability-slots'] }),
      queryClient.invalidateQueries({ queryKey: ['workspace-calendar'] }),
      queryClient.invalidateQueries({ queryKey: ['mentor-overview-cohorts'] }),
      queryClient.invalidateQueries({ queryKey: ['mentor-overview-courses'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] }),
    ]);
  }, [queryClient]);

  const statusOptions = useMemo(() => {
    const presentExtra = rows
      .map((r) => r?.status)
      .filter((key) => key && !INVITATION_FILTER_KEYS.includes(key) && INVITATION_STATUS_META[key]);
    const keys = [...INVITATION_FILTER_KEYS, ...Array.from(new Set(presentExtra))];
    return [
      { value: 'ALL', label: tr('Tất cả') },
      ...keys.map((key) => {
        const meta = INVITATION_STATUS_META[key];
        return { value: key, label: tr(meta.label), dotClass: meta.dotClass };
      }),
    ];
  }, [rows, tr]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (statusFilter !== 'ALL' && row.status !== statusFilter) return false;
      if (q) {
        const hay = `${row.cohortName || ''} ${row.level || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, search, statusFilter]);

  const hasAnyRows = rows.length > 0;
  const hasFilters = search.trim() !== '' || statusFilter !== 'ALL';
  const resetFilters = () => {
    setSearch('');
    setStatusFilter('ALL');
  };

  const handleAccept = useCallback(async (invitation) => {
    if (!invitation || actionBusy || !invitation.canAccept) return;
    const schedule = invitation.scheduleSummary || summarizeInvitationSessions(invitation.sessions);
    const confirmed = await confirmAction({
      title: tr('Xác nhận đồng ý dạy lớp?'),
      description: trf(
        'Bạn sẽ phụ trách lớp "{0}" ({1}) · {2} · bắt đầu {3}. Sau khi xác nhận, lớp học sẽ mở đăng ký cho học viên.',
        {
          0: invitation.cohortName,
          1: invitation.level,
          2: `${schedule.weekdaysText} · ${schedule.timeRange}`,
          3: schedule.firstStartUtc ? formatDateTime24(schedule.firstStartUtc) : '—',
        },
      ),
      confirmLabel: tr('Đồng ý dạy'),
      cancelLabel: tr('Quay lại'),
      tone: 'brand',
    });
    if (!confirmed) return;

    setActionBusy(true);
    try {
      await acceptCohortMentorInvitation(invitation.id);
      notify.success(tr('Đã nhận lớp học thành công.'));
      closeDetailModal();
      await fetchList({ initial: false });
      await invalidateOperationalCaches();
    } catch (error) {
      notify.apiError(error, tr('Chưa xác nhận được lời mời'));
      if (error?.status === 409) {
        await fetchList({ initial: false });
        await invalidateOperationalCaches();
      }
    } finally {
      setActionBusy(false);
    }
  }, [actionBusy, closeDetailModal, fetchList, invalidateOperationalCaches, tr, trf]);

  const openDeclineModal = useCallback((invitation) => {
    if (!invitation || actionBusy) return;
    setDeclineTarget(invitation);
    setDeclineReason('');
    setDeclineTouched(false);
  }, [actionBusy]);

  const trimmedDeclineReason = declineReason.trim();
  const declineReasonValid = trimmedDeclineReason.length >= 3 && trimmedDeclineReason.length <= 1000;
  const declineReasonError = declineTouched && !declineReasonValid
    ? tr('Nhập lý do từ chối từ 3 đến 1000 ký tự.')
    : '';

  const submitDecline = async (e) => {
    e?.preventDefault();
    if (!declineTarget || actionBusy) return;
    setDeclineTouched(true);
    if (!declineReasonValid) return;

    setActionBusy(true);
    try {
      await declineCohortMentorInvitation(declineTarget.id, trimmedDeclineReason);
      notify.success(tr('Đã từ chối lời mời dạy lớp.'));
      setDeclineTarget(null);
      setDeclineReason('');
      closeDetailModal();
      await fetchList({ initial: false });
      await invalidateOperationalCaches();
    } catch (error) {
      notify.apiError(error, tr('Chưa từ chối được lời mời'));
      if (error?.status === 409) {
        await fetchList({ initial: false });
        await invalidateOperationalCaches();
      }
    } finally {
      setActionBusy(false);
    }
  };

  const columns = useMemo(() => [
    {
      key: 'cohortName',
      header: tr('Lớp học'),
      alignment: 'left',
      flexWeight: 1.9,
      minWidth: '185px',
      maxWidth: '300px',
      truncate: true,
      sortValue: (row) => row.cohortName || '',
      render: (row) => (
        <Tooltip block content={row.cohortName} side="top">
          <span className="block truncate text-sm font-semibold text-rp-text">
            {row.cohortName || '—'}
          </span>
        </Tooltip>
      ),
    },
    {
      key: 'level',
      header: tr('Cấp độ'),
      alignment: 'center',
      compact: true,
      flexWeight: 0.65,
      minWidth: '78px',
      maxWidth: '105px',
      sortValue: (row) => row.level || '',
      render: (row) => (
        row.level
          ? <Badge tone="brand" size="sm" icon={false}>{row.level}</Badge>
          : <span className="text-xs text-rp-text-muted">—</span>
      ),
    },
    {
      key: 'weeklySchedule',
      header: tr('Lịch giảng dạy'),
      alignment: 'left',
      flexWeight: 1.5,
      minWidth: '175px',
      maxWidth: '245px',
      sortValue: (row) => row.scheduleSummary?.weekdaysText || '',
      render: (row) => {
        const s = row.scheduleSummary || {};
        return (
          <div className="min-w-0 truncate text-[13.5px] font-medium text-rp-text">
            {s.weekdaysText} · <span className="tabular-nums whitespace-nowrap">{s.timeRange}</span>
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
      minWidth: '132px',
      maxWidth: '170px',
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
      key: 'sessions',
      header: tr('Số buổi'),
      alignment: 'center',
      compact: true,
      flexWeight: 0.85,
      minWidth: '96px',
      maxWidth: '135px',
      sortValue: (row) => Number(row.scheduleSummary?.sessionCount || 0),
      render: (row) => (
        <div className="space-y-0.5 whitespace-nowrap tabular-nums">
          <div className="text-[13.5px] font-semibold leading-5 text-rp-text">
            {trf('{0} buổi', { 0: row.scheduleSummary?.sessionCount || 0 })}
          </div>
          <div className="text-[12px] leading-4 text-rp-text-muted">
            {trf('{0} tuần', { 0: row.courseDurationWeeks || 0 })}
          </div>
        </div>
      ),
    },
    {
      key: 'capacity',
      header: tr('Sĩ số tối đa'),
      alignment: 'center',
      compact: true,
      flexWeight: 0.85,
      minWidth: '104px',
      maxWidth: '136px',
      sortValue: (row) => Number(row.capacity || 0),
      render: (row) => (
        <span className="whitespace-nowrap text-[13.5px] font-semibold tabular-nums text-rp-text">
          {row.capacity} <span className="font-normal text-rp-text-muted">{tr('học viên')}</span>
        </span>
      ),
    },
    {
      key: 'status',
      header: tr('Trạng thái'),
      alignment: 'center',
      compact: true,
      flexWeight: 1.1,
      minWidth: '138px',
      maxWidth: '185px',
      sortValue: (row) => INVITATION_STATUS_META[row.status]?.label || row.status || '',
      render: (row) => {
        const meta = INVITATION_STATUS_META[row.status] || { label: row.status, tone: 'neutral' };
        return <AdminStatusBadge tone={meta.tone} label={meta.label} />;
      },
    },
  ], [tr, trf]);

  const resetPageKey = `${search}|${statusFilter}`;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <AdminToolbar
        ariaLabel="Bộ lọc lời mời dạy lớp"
        search={hasAnyRows ? {
          value: search,
          onChange: (e) => setSearch(e.target.value),
          onClear: () => setSearch(''),
          placeholder: 'Tìm tên lớp hoặc cấp độ…',
          ariaLabel: 'Tìm tên lớp hoặc cấp độ',
          className: 'sm:w-[260px] sm:max-w-[320px]',
        } : undefined}
        filters={hasAnyRows ? (
          <>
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
      />

      <DataRefreshBoundary
        fillHeight
        loading={loading}
        refreshing={refreshing}
        error={loadError}
        hasData={hasLoaded}
        isEmpty={false}
        loadingContext="cohort"
        loadingLabel={tr('Đang tải danh sách lời mời dạy lớp')}
        loadingDelay={150}
        errorTitle={tr('Chưa tải được lời mời dạy lớp')}
        onRetry={() => fetchList({ initial: !hasLoaded })}
      >
        {hasLoaded && (
          filteredRows.length === 0 ? (
            <ContextualEmptyState
              variant={hasAnyRows && hasFilters ? 'search' : 'default'}
              illustration={hasAnyRows && hasFilters ? 'search' : 'classroom'}
              title={hasAnyRows && hasFilters ? tr('Không có lời mời nào khớp bộ lọc') : tr('Chưa có lời mời dạy lớp nào')}
              description={
                hasAnyRows && hasFilters
                  ? tr('Thử thay đổi trạng thái hoặc từ khóa tìm kiếm để xem các lời mời khác.')
                  : tr('Khi Quản trị viên mời bạn phụ trách lớp học mới, lời mời và lịch giảng dạy chi tiết sẽ hiển thị tại đây.')
              }
              action={
                hasAnyRows && hasFilters ? (
                  <Button variant="outline" size="sm" onClick={resetFilters}>
                    {tr('Xóa bộ lọc')}
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <AdminDataTable
              fillHeight
              stickyHeader
              columns={columns}
              rows={filteredRows}
              rowKey={(row) => row.id}
              itemLabel="lời mời"
              minTableWidth="min-w-[940px]"
              resetPageKey={resetPageKey}
              onRowClick={(row) => setDetailTarget(row)}
              rowActions={(row) => (
                <AdminRowActions
                  items={[
                    {
                      key: 'view',
                      kind: 'view',
                      tone: 'neutral',
                      tooltip: 'Xem chi tiết',
                      onClick: () => setDetailTarget(row),
                    },
                    {
                      key: 'accept',
                      icon: CheckCircle2,
                      tone: 'brand',
                      tooltip: row.allSessionsFuture
                        ? 'Đồng ý dạy'
                        : 'Lịch dạy đã qua thời điểm bắt đầu',
                      hidden: !row.isPending,
                      disabled: actionBusy || !row.canAccept,
                      onClick: () => handleAccept(row),
                    },
                    {
                      key: 'decline',
                      icon: XCircle,
                      tone: 'danger',
                      tooltip: 'Từ chối',
                      hidden: !row.isPending,
                      disabled: actionBusy,
                      onClick: () => openDeclineModal(row),
                    },
                  ]}
                />
              )}
            />
          )
        )}
      </DataRefreshBoundary>

      <MentorCohortInvitationDetailModal
        open={Boolean(syncedDetailTarget)}
        onClose={closeDetailModal}
        invitation={syncedDetailTarget}
        busy={actionBusy}
        onAccept={handleAccept}
        onDecline={(inv) => openDeclineModal(inv)}
      />

      <Modal
        variant="form"
        size="md"
        open={Boolean(declineTarget)}
        onClose={() => !actionBusy && setDeclineTarget(null)}
        dismissible={!actionBusy}
        title={tr('Từ chối lời mời dạy lớp')}
        description={declineTarget ? trf('{0} ({1})', { 0: declineTarget.cohortName, 1: declineTarget.level }) : undefined}
        footer={(
          <>
            <Button variant="ghost" disabled={actionBusy} onClick={() => setDeclineTarget(null)}>
              {tr('Hủy')}
            </Button>
            <Button
              variant="danger"
              icon={XCircle}
              loading={actionBusy}
              disabled={actionBusy || !declineReasonValid}
              onClick={submitDecline}
            >
              {tr('Xác nhận từ chối')}
            </Button>
          </>
        )}
      >
        <form onSubmit={submitDecline} className="space-y-3.5">
          {declineTarget && (
            <div className="rounded-rp-input border border-rp-line bg-rp-bg-2/75 px-3.5 py-2.5 text-xs text-rp-text-2">
              <span className="font-semibold text-rp-text">{tr('Lịch dự kiến')}:</span>{' '}
              {declineTarget.scheduleSummary?.weekdaysText} ·{' '}
              <span className="tabular-nums">{declineTarget.scheduleSummary?.timeRange}</span>
              {' · '}
              {tr('Bắt đầu')}{' '}
              <span className="tabular-nums">
                {declineTarget.scheduleSummary?.firstStartUtc
                  ? formatDateTime24(declineTarget.scheduleSummary.firstStartUtc)
                  : '—'}
              </span>
            </div>
          )}

          <Field
            label={tr('Lý do từ chối')}
            required
            hint={tr('Nêu rõ lý do để Quản trị viên điều phối Giáo viên khác hoặc sắp xếp lại lịch phù hợp.')}
            counter={`${trimmedDeclineReason.length} / 1000`}
            error={declineReasonError}
          >
            <Textarea
              rows={3}
              maxLength={1000}
              disabled={actionBusy}
              value={declineReason}
              placeholder={tr('Nhập lý do từ chối lời mời dạy lớp (tối thiểu 3 ký tự)…')}
              onBlur={() => setDeclineTouched(true)}
              onChange={(event) => setDeclineReason(event.target.value)}
            />
          </Field>
        </form>
      </Modal>
    </div>
  );
}
