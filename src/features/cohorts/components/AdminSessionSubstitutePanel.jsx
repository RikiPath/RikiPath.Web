import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { UserCheck, X, XCircle } from 'lucide-react';
import {
  Badge,
  Button,
  ContextualEmptyState,
  CustomSelect,
  DataRefreshBoundary,
  Tooltip,
  UserAvatar,
} from '@/components/ui';
import {
  AdminDataTable,
  AdminRowActions,
  AdminStatusBadge,
  AdminToolbar,
} from '@/features/admin/components/AdminPrimitives.jsx';
import { NOTIFICATION_EVENT } from '@/features/notifications/hooks/useNotification.js';
import { getSessionSubstituteRequests } from '@/features/cohorts/api/cohortApi.js';
import { formatDate, formatTime24, parseBusinessDate } from '@/utils/dateTimeFormat.js';
import { useLocale } from '@/locales/locale.js';
import AdminSessionSubstituteModal from './AdminSessionSubstituteModal.jsx';

const STATUS_META = Object.freeze({
  Pending: { label: 'Chờ bố trí', tone: 'warning', dotClass: 'bg-rp-warning' },
  Assigned: { label: 'Đã bố trí dạy thay', tone: 'success', dotClass: 'bg-rp-success' },
  Rejected: { label: 'Đã từ chối', tone: 'danger', dotClass: 'bg-rp-danger' },
});

export default function AdminSessionSubstitutePanel({ onChanged, onPendingCountChange }) {
  const { tr, trf } = useLocale();

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [hasLoaded, setHasLoaded] = useState(false);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [modalTarget, setModalTarget] = useState(null);
  const [modalMode, setModalMode] = useState('assign');

  const refreshSeqRef = useRef(0);

  const fetchRequests = useCallback(async ({ initial = false } = {}) => {
    const seq = ++refreshSeqRef.current;
    if (initial) setLoading(true);
    else setRefreshing(true);
    try {
      const list = await getSessionSubstituteRequests();
      if (seq !== refreshSeqRef.current) return;
      const safe = Array.isArray(list) ? list : [];
      setRows(safe);
      onPendingCountChange?.(safe.filter((item) => item.status === 'Pending').length);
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
  }, [onPendingCountChange]);

  useEffect(() => {
    const seq = ++refreshSeqRef.current;
    let alive = true;
    getSessionSubstituteRequests()
      .then((list) => {
        if (!alive || seq !== refreshSeqRef.current) return;
        const safe = Array.isArray(list) ? list : [];
        setRows(safe);
        onPendingCountChange?.(safe.filter((item) => item.status === 'Pending').length);
        setLoadError(null);
        setHasLoaded(true);
      })
      .catch((error) => {
        if (!alive || seq !== refreshSeqRef.current) return;
        setLoadError(error);
      })
      .finally(() => {
        if (alive && seq === refreshSeqRef.current) setLoading(false);
      });
    return () => {
      alive = false;
      refreshSeqRef.current += 1;
    };
  }, [onPendingCountChange]);

  const refreshLatestRef = useRef(fetchRequests);
  useEffect(() => {
    refreshLatestRef.current = fetchRequests;
  });

  useEffect(() => {
    let timerId = null;
    const onNotification = (event) => {
      const detail = event?.detail;
      const hay = `${detail?.type || ''} ${detail?.linkUrl || ''} ${detail?.link || ''}`.toLowerCase();
      if (!hay.trim() || hay.includes('substitute')) {
        if (timerId) window.clearTimeout(timerId);
        timerId = window.setTimeout(() => {
          timerId = null;
          refreshLatestRef.current?.({ initial: false });
        }, 450);
      }
    };
    window.addEventListener(NOTIFICATION_EVENT, onNotification);
    return () => {
      window.removeEventListener(NOTIFICATION_EVENT, onNotification);
      if (timerId) window.clearTimeout(timerId);
    };
  }, []);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (statusFilter !== 'ALL' && row.status !== statusFilter) return false;
      if (q) {
        const hay = `${row.cohortName || ''} ${row.currentMentorName || ''} ${row.primaryMentorName || ''} ${row.reason || ''} ${row.level || ''}`.toLowerCase();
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

  const columns = useMemo(() => [
    {
      key: 'cohortSession',
      header: tr('Lớp học & Buổi'),
      alignment: 'left',
      flexWeight: 1.9,
      minWidth: '210px',
      maxWidth: '320px',
      sortValue: (row) => `${row.cohortName || ''} ${row.sessionNumber || 0}`,
      render: (row) => (
        <div className="min-w-0 space-y-0.5">
          <div className="flex min-w-0 items-center gap-2">
            <Tooltip block content={row.cohortName} side="top">
              <span className="block truncate text-sm font-semibold text-rp-text">
                {row.cohortName}
              </span>
            </Tooltip>
            {row.level && (
              <Badge tone="brand" size="sm" icon={false} className="shrink-0">
                {row.level}
              </Badge>
            )}
          </div>
          <div className="text-xs text-rp-text-muted tabular-nums">
            {trf('Buổi {0}', { 0: row.sessionNumber })}
          </div>
        </div>
      ),
    },
    {
      key: 'slotTime',
      header: tr('Thời gian buổi học'),
      alignment: 'left',
      compact: true,
      flexWeight: 1.15,
      minWidth: '145px',
      maxWidth: '185px',
      sortValue: (row) => parseBusinessDate(row.startTimeUtc)?.getTime() ?? 0,
      render: (row) => (
        <div className="space-y-0.5 whitespace-nowrap tabular-nums">
          <div className="text-sm font-medium leading-5 text-rp-text">
            {formatDate(row.startTimeUtc, '—')}
          </div>
          <div className="text-xs leading-4 text-rp-text-muted">
            {row.startTimeUtc ? `${formatTime24(row.startTimeUtc, '—')}–${formatTime24(row.endTimeUtc, '—')}` : '—'}
          </div>
        </div>
      ),
    },
    {
      key: 'mentor',
      header: tr('Giáo viên buổi học'),
      alignment: 'left',
      flexWeight: 1.45,
      minWidth: '175px',
      maxWidth: '250px',
      sortValue: (row) => row.currentMentorName || '',
      render: (row) => (
        <div className="flex min-w-0 items-center gap-2.5">
          <UserAvatar src={row.currentMentorAvatarUrl || undefined} name={row.currentMentorName} size={28} />
          <div className="min-w-0">
            <p className="m-0 truncate text-sm font-medium text-rp-text" title={row.currentMentorName || ''}>
              {row.currentMentorName || '—'}
            </p>
            <p className="m-0 truncate text-xs text-rp-text-muted">
              {row.isSubstituted
                ? trf('Dạy thay cho {0}', { 0: row.primaryMentorName || '—' })
                : tr('Giáo viên báo bận')}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: 'reason',
      header: tr('Lý do & Kết quả'),
      alignment: 'left',
      flexWeight: 2.0,
      minWidth: '210px',
      maxWidth: '340px',
      sortValue: (row) => row.reason || '',
      render: (row) => (
        <div className="min-w-0 space-y-0.5">
          <Tooltip block content={row.reason || '—'} side="top">
            <p className="m-0 truncate text-sm text-rp-text">{row.reason || '—'}</p>
          </Tooltip>
          {row.resolution && (
            <Tooltip block content={row.resolution} side="top">
              <p className="m-0 truncate text-xs text-rp-text-muted">{row.resolution}</p>
            </Tooltip>
          )}
        </div>
      ),
    },
    {
      key: 'status',
      header: tr('Trạng thái'),
      alignment: 'center',
      compact: true,
      flexWeight: 1.1,
      minWidth: '140px',
      maxWidth: '185px',
      sortValue: (row) => STATUS_META[row.status]?.label || row.status || '',
      render: (row) => {
        const meta = STATUS_META[row.status] || { label: row.status, tone: 'neutral' };
        return <AdminStatusBadge tone={meta.tone} label={meta.label} />;
      },
    },
  ], [tr, trf]);

  const statusOptions = useMemo(() => [
    { value: 'ALL', label: tr('Tất cả') },
    ...Object.entries(STATUS_META).map(([value, meta]) => ({
      value,
      label: tr(meta.label),
      dotClass: meta.dotClass,
    })),
  ], [tr]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <AdminToolbar
        ariaLabel="Bộ lọc yêu cầu dạy thay buổi học"
        search={hasAnyRows ? {
          value: search,
          onChange: (e) => setSearch(e.target.value),
          onClear: () => setSearch(''),
          placeholder: 'Tìm lớp học, Giáo viên hoặc lý do…',
          ariaLabel: 'Tìm yêu cầu dạy thay',
          className: 'sm:w-72',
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
          onRefresh: () => fetchRequests({ initial: false }),
          refreshing,
          disabled: loading,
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
        loadingLabel={tr('Đang tải danh sách yêu cầu dạy thay')}
        loadingDelay={150}
        errorTitle={tr('Chưa tải được danh sách yêu cầu dạy thay')}
        onRetry={() => fetchRequests({ initial: !hasLoaded })}
      >
        {hasLoaded && (
          filteredRows.length === 0 ? (
            <ContextualEmptyState
              variant={hasAnyRows && hasFilters ? 'search' : 'default'}
              illustration={hasAnyRows && hasFilters ? 'search' : 'calendar'}
              title={hasAnyRows && hasFilters
                ? tr('Không có yêu cầu dạy thay nào khớp bộ lọc')
                : tr('Chưa có yêu cầu dạy thay buổi học nào')}
              description={hasAnyRows && hasFilters
                ? tr('Thử thay đổi trạng thái hoặc xóa từ khóa tìm kiếm.')
                : tr('Khi Giáo viên báo bận một buổi học cụ thể, yêu cầu sẽ hiển thị tại đây để bạn kiểm tra Giáo viên trống lịch và phân công dạy thay.')}
              action={hasAnyRows && hasFilters ? (
                <Button variant="outline" size="sm" onClick={resetFilters}>
                  {tr('Xóa bộ lọc')}
                </Button>
              ) : undefined}
            />
          ) : (
            <AdminDataTable
              fillHeight
              stickyHeader
              columns={columns}
              rows={filteredRows}
              rowKey={(row) => `${row.cohortId}-${row.sessionId}`}
              itemLabel="yêu cầu dạy thay"
              minTableWidth="min-w-[880px]"
              resetPageKey={`${search}|${statusFilter}`}
              onRowClick={(row) => {
                if (row.canAssign) {
                  setModalMode('assign');
                  setModalTarget(row);
                }
              }}
              rowActions={(row) => (
                <AdminRowActions
                  items={[
                    {
                      key: 'assign',
                      icon: UserCheck,
                      tone: 'brand',
                      tooltip: row.isPastStart
                        ? 'Buổi học đã qua thời điểm bắt đầu'
                        : 'Tìm Giáo viên trống lịch dạy thay',
                      hidden: row.status !== 'Pending',
                      disabled: !row.canAssign,
                      onClick: () => {
                        setModalMode('assign');
                        setModalTarget(row);
                      },
                    },
                    {
                      key: 'reject',
                      icon: XCircle,
                      tone: 'danger',
                      tooltip: 'Từ chối yêu cầu',
                      hidden: row.status !== 'Pending',
                      disabled: false,
                      onClick: () => {
                        setModalMode('reject');
                        setModalTarget(row);
                      },
                    },
                  ]}
                />
              )}
            />
          )
        )}
      </DataRefreshBoundary>

      <AdminSessionSubstituteModal
        open={Boolean(modalTarget)}
        onClose={() => setModalTarget(null)}
        request={modalTarget}
        initialMode={modalMode}
        onCompleted={async () => {
          await fetchRequests({ initial: false });
          await onChanged?.();
        }}
      />
    </div>
  );
}
