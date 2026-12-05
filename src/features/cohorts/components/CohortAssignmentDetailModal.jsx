import {
  BookOpen,
  CalendarDays,
  Clock,
  UserPlus,
  UsersRound,
  XCircle,
} from 'lucide-react';
import {
  Badge,
  Banner,
  Button,
  Modal,
  OverlayCard,
  OverlayCardHeader,
  Tooltip,
  UserAvatar,
} from '@/components/ui';
import { AdminStatusBadge } from '@/features/admin/components/AdminPrimitives.jsx';
import CohortPreparationMaterialsReadonlyList from './CohortPreparationMaterialsReadonlyList.jsx';
import { formatTuitionVnd } from '@/features/scheduling/utils/proposalValidation.js';
import { useLocale } from '@/locales/locale.js';
import {
  INVITATION_STATUS_META,
  formatDateTime24,
  formatDurationLabel,
  formatSessionRow24,
} from '@/features/cohorts/utils/cohortAssignmentModel.js';

export default function CohortAssignmentDetailModal({
  open,
  onClose,
  row,
  onCancelOffer,
  onOpenReassign,
  busy = false,
}) {
  const { tr, trf } = useLocale();
  const cohortId = row?.cohortId || null;

  if (!row) {
    return <Modal open={false} onClose={onClose} title={tr('Chi tiết phân công lớp học')} />;
  }

  const statusMeta = INVITATION_STATUS_META[row.status] || { label: row.status, tone: 'neutral' };
  const schedule = row.scheduleSummary || {};
  const isAccepted = row.status === 'Accepted';
  const mentorRoleLabel = isAccepted ? 'Giáo viên phụ trách' : 'Giáo viên được mời';
  const dateRangeText = schedule.firstDateText && schedule.lastDateText && schedule.firstDateText !== '—'
    ? (schedule.firstDateText === schedule.lastDateText
      ? schedule.firstDateText
      : `${schedule.firstDateText} – ${schedule.lastDateText}`)
    : '—';
  const tuitionText = Number(row.price) > 0 ? formatTuitionVnd(row.price) : '—';
  const durationText = schedule.durationMinutes ? formatDurationLabel(schedule.durationMinutes) : '—';
  const canSubmitReassign = Boolean(row.canReassign && row.allSessionsFuture);

  return (
    <Modal
      open={open}
      onClose={onClose}
      variant="detail"
      size="lg"
      dismissible={!busy}
      title={row.cohortName}
      titleBadge={<AdminStatusBadge tone={statusMeta.tone} label={statusMeta.label} />}
      description={trf('Cấp độ {0} · Sĩ số tối đa {1} học viên', { 0: row.level, 1: row.capacity })}
      footer={(
        <>
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            {tr('Đóng')}
          </Button>
          {row.canCancel && (
            <Button
              variant="danger-soft"
              icon={XCircle}
              disabled={busy}
              onClick={() => onCancelOffer?.(row)}
            >
              {tr('Hủy lời mời')}
            </Button>
          )}
          {row.canReassign && (
            <Tooltip
              content={
                row.allSessionsFuture
                  ? tr('Chọn Giáo viên khác cho lớp học này')
                  : tr('Lịch học dự kiến đã qua thời điểm bắt đầu nên không thể phân công lại')
              }
            >
              <span>
                <Button
                  variant="primary"
                  icon={UserPlus}
                  disabled={busy || !canSubmitReassign}
                  onClick={() => onOpenReassign?.(row)}
                >
                  {tr('Phân công lại giáo viên')}
                </Button>
              </span>
            </Tooltip>
          )}
        </>
      )}
    >
      <div className="space-y-4">
        <OverlayCard className="space-y-3.5">
          <OverlayCardHeader
            icon={BookOpen}
            title="Thông tin lớp & lịch học"
            badge={(
              <Badge tone="brand" size="sm" icon={false}>
                {row.level}
              </Badge>
            )}
          />

          <dl className="grid grid-cols-1 gap-x-5 gap-y-3 text-sm sm:grid-cols-12">
            <div className="sm:col-span-6">
              <dt className="text-xs text-rp-text-muted">{tr('Tên lớp học')}</dt>
              <dd className="mt-0.5 font-semibold text-rp-text">{row.cohortName || '—'}</dd>
            </div>
            <div className="sm:col-span-3">
              <dt className="text-xs text-rp-text-muted">{tr('Sĩ số tối đa')}</dt>
              <dd className="mt-0.5 whitespace-nowrap font-semibold tabular-nums text-rp-text">
                {trf('{0} học viên', { 0: row.capacity })}
              </dd>
            </div>
            <div className="sm:col-span-3">
              <dt className="text-xs text-rp-text-muted">{tr('Học phí')}</dt>
              <dd className="mt-0.5 whitespace-nowrap font-semibold tabular-nums text-rp-text">
                {tuitionText}
              </dd>
            </div>

            <div className="sm:col-span-5">
              <dt className="text-xs text-rp-text-muted">{tr('Lịch học hằng tuần')}</dt>
              <dd className="mt-0.5 font-semibold text-rp-text">
                {schedule.weekdaysText} · <span className="tabular-nums whitespace-nowrap">{schedule.timeRange}</span>
              </dd>
            </div>
            <div className="sm:col-span-4">
              <dt className="text-xs text-rp-text-muted">{tr('Số tuần & tổng số buổi')}</dt>
              <dd className="mt-0.5 whitespace-nowrap font-semibold tabular-nums text-rp-text">
                {trf('{0} tuần · {1} buổi', { 0: row.courseDurationWeeks || 0, 1: schedule.sessionCount || 0 })}
              </dd>
            </div>
            <div className="sm:col-span-3">
              <dt className="text-xs text-rp-text-muted">{tr('Thời lượng mỗi buổi')}</dt>
              <dd className="mt-0.5 whitespace-nowrap font-semibold tabular-nums text-rp-text">
                {durationText}
              </dd>
            </div>

            <div className="sm:col-span-5">
              <dt className="text-xs text-rp-text-muted">{tr('Thời gian bắt đầu')}</dt>
              <dd className="mt-0.5 whitespace-nowrap font-semibold tabular-nums text-rp-text">
                {schedule.firstStartUtc ? formatDateTime24(schedule.firstStartUtc) : '—'}
              </dd>
            </div>
            <div className="sm:col-span-7">
              <dt className="text-xs text-rp-text-muted">{tr('Khoảng thời gian dự kiến')}</dt>
              <dd className="mt-0.5 whitespace-nowrap font-semibold tabular-nums text-rp-text">
                {dateRangeText}
              </dd>
            </div>
          </dl>

          {row.sessions?.length > 0 && (
            <div className="space-y-2 border-t border-rp-line pt-3">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-rp-text-muted">
                <CalendarDays aria-hidden="true" className="h-3.5 w-3.5 text-rp-brand" />
                <span>{tr('Lịch các buổi tuần đầu tiên')}</span>
              </p>
              <div className="flex flex-wrap gap-1.5">
                {row.sessions.slice(0, 7).map((session, idx) => {
                  const info = formatSessionRow24(session, idx);
                  return (
                    <span
                      key={session.number ?? session.startsAtUtc}
                      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-rp-line bg-rp-bg-2 px-2.5 py-1 text-xs font-medium tabular-nums text-rp-text-2"
                    >
                      <Clock aria-hidden="true" className="h-3 w-3 shrink-0 text-rp-brand" />
                      <span>{info.weekdayLabel}, {info.dateText} · {info.timeRange}</span>
                    </span>
                  );
                })}
              </div>
            </div>
          )}
        </OverlayCard>

        <OverlayCard className="space-y-3.5">
          <OverlayCardHeader
            icon={UsersRound}
            title={isAccepted ? 'Giáo viên phụ trách & lịch sử lời mời' : 'Giáo viên được mời & lịch sử lời mời'}
          />

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-rp-input border border-rp-line bg-rp-bg-2/70 px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-3">
              <UserAvatar src={row.mentorAvatarUrl || undefined} name={row.mentorName} size={38} />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate text-sm font-bold text-rp-text">{row.mentorName || '—'}</p>
                  <span className="text-[11.5px] font-medium text-rp-text-muted">
                    · {tr(mentorRoleLabel)}
                  </span>
                </div>
                <p className="mt-0.5 text-xs tabular-nums text-rp-text-muted">
                  {tr('Gửi lời mời lúc')}: {formatDateTime24(row.createdAtUtc)}
                  {row.respondedAtUtc ? ` · ${tr('Phản hồi')}: ${formatDateTime24(row.respondedAtUtc)}` : ''}
                </p>
              </div>
            </div>
            <AdminStatusBadge tone={statusMeta.tone} label={statusMeta.label} />
          </div>

          {row.assignmentReason && (
            <p className="rounded-rp-input border border-rp-line bg-rp-bg-2/50 px-3 py-2 text-xs text-rp-text-2">
              <span className="font-semibold text-rp-text">{tr('Lý do phân công')}:</span> {row.assignmentReason}
            </p>
          )}
          {row.declineReason && (
            <Banner tone="danger">
              <span className="font-semibold">{tr('Lý do từ chối')}:</span> {row.declineReason}
            </Banner>
          )}
          {row.changeReason && (
            <Banner tone="warning">
              <span className="font-semibold">{tr('Lý do yêu cầu đổi lịch')}:</span> {row.changeReason}
            </Banner>
          )}

          {row.history?.length > 1 && (
            <div className="space-y-2 border-t border-rp-line pt-3">
              <p className="text-xs font-semibold text-rp-text-muted">
                {trf('Lịch sử gửi lời mời ({0})', { 0: row.history.length })}
              </p>
              <ul className="space-y-1.5">
                {row.history.map((item) => {
                  const meta = INVITATION_STATUS_META[item.status] || { label: item.status, tone: 'neutral' };
                  return (
                    <li
                      key={item.id}
                      className="rounded-lg border border-rp-line bg-rp-surface px-3 py-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <UserAvatar src={item.mentorAvatarUrl || undefined} name={item.mentorName} size={24} />
                          <span className="truncate font-semibold text-rp-text">{item.mentorName}</span>
                          <span className="whitespace-nowrap tabular-nums text-rp-text-muted">
                            {formatDateTime24(item.createdAtUtc)}
                          </span>
                        </div>
                        <AdminStatusBadge tone={meta.tone} label={meta.label} />
                      </div>
                      {item.declineReason && (
                        <p className="mt-1 pl-8 text-[11.5px] text-rp-danger">
                          {tr('Lý do từ chối')}: {item.declineReason}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </OverlayCard>

        <CohortPreparationMaterialsReadonlyList
          cohortId={cohortId}
          enabled={Boolean(open && cohortId)}
        />
      </div>
    </Modal>
  );
}
