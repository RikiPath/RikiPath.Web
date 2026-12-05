import {
  BookOpen,
  CalendarDays,
  CheckCircle2,
  MessageSquareText,
  XCircle,
} from 'lucide-react';
import {
  Badge,
  Banner,
  Button,
  Modal,
  OverlayCard,
  OverlayCardHeader,
} from '@/components/ui';
import { AdminStatusBadge } from '@/features/admin/components/AdminPrimitives.jsx';
import CohortPreparationMaterialsReadonlyList from './CohortPreparationMaterialsReadonlyList.jsx';
import { useLocale } from '@/locales/locale.js';
import {
  INVITATION_STATUS_META,
  formatDateTime24,
  formatDurationLabel,
  formatSessionRow24,
  summarizeInvitationSessions,
} from '@/features/cohorts/utils/cohortAssignmentModel.js';

export default function MentorCohortInvitationDetailModal({
  open,
  onClose,
  invitation,
  onAccept,
  onDecline,
  busy = false,
}) {
  const { tr, trf } = useLocale();

  const cohortId = invitation?.cohortId || null;
  const canReadZip = Boolean(
    open
    && cohortId
    && ['Pending', 'Accepted', 'ChangeRequested'].includes(invitation?.status),
  );

  if (!invitation) {
    return <Modal open={false} onClose={onClose} title={tr('Chi tiết lời mời dạy lớp')} />;
  }

  const sessions = Array.isArray(invitation.sessions) ? invitation.sessions : [];
  const schedule = summarizeInvitationSessions(sessions);
  const statusMeta = INVITATION_STATUS_META[invitation.status] || { label: invitation.status, tone: 'neutral' };
  const isPending = invitation.status === 'Pending';
  const allSessionsFuture = invitation.allSessionsFuture !== false && sessions.length > 0;
  const canAccept = typeof invitation.canAccept === 'boolean'
    ? invitation.canAccept
    : (isPending && allSessionsFuture && invitation.cohortStatus !== 'Cancelled');
  const durationText = schedule.durationMinutes ? formatDurationLabel(schedule.durationMinutes) : '—';
  const dateRangeText = schedule.firstDateText && schedule.lastDateText && schedule.firstDateText !== '—'
    ? (schedule.firstDateText === schedule.lastDateText
      ? schedule.firstDateText
      : `${schedule.firstDateText} – ${schedule.lastDateText}`)
    : '—';

  return (
    <Modal
      open={open}
      onClose={onClose}
      variant="detail"
      size="lg"
      dismissible={!busy}
      title={invitation.cohortName}
      titleBadge={<AdminStatusBadge tone={statusMeta.tone} label={statusMeta.label} />}
      description={trf('Cấp độ {0} · Sĩ số tối đa {1} học viên', { 0: invitation.level, 1: invitation.capacity })}
      footer={(
        <>
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            {tr('Đóng')}
          </Button>
          {isPending && (
            <>
              <Button
                variant="outline"
                icon={XCircle}
                disabled={busy}
                onClick={() => onDecline?.(invitation)}
              >
                {tr('Từ chối')}
              </Button>
              <Button
                variant="primary"
                icon={CheckCircle2}
                loading={busy}
                disabled={busy || !canAccept}
                onClick={() => onAccept?.(invitation)}
              >
                {tr('Đồng ý dạy')}
              </Button>
            </>
          )}
        </>
      )}
    >
      <div className="space-y-4">
        {isPending && !allSessionsFuture && (
          <Banner tone="warning">
            {tr('Lịch giảng dạy dự kiến đã qua thời điểm bắt đầu nên không thể xác nhận nhận lớp này.')}
          </Banner>
        )}

        <OverlayCard className="space-y-3.5">
          <OverlayCardHeader
            icon={BookOpen}
            title="Thông tin lớp học"
            badge={(
              <Badge tone="brand" size="sm" icon={false}>
                {invitation.level}
              </Badge>
            )}
          />

          <dl className="grid grid-cols-1 gap-x-5 gap-y-3 text-sm sm:grid-cols-12">
            <div className="sm:col-span-6">
              <dt className="text-xs text-rp-text-muted">{tr('Tên lớp học')}</dt>
              <dd className="mt-0.5 font-semibold text-rp-text">{invitation.cohortName || '—'}</dd>
            </div>
            <div className="sm:col-span-3">
              <dt className="text-xs text-rp-text-muted">{tr('Sĩ số tối đa')}</dt>
              <dd className="mt-0.5 whitespace-nowrap font-semibold tabular-nums text-rp-text">
                {trf('{0} học viên', { 0: invitation.capacity })}
              </dd>
            </div>
            <div className="sm:col-span-3">
              <dt className="text-xs text-rp-text-muted">{tr('Số buổi & thời lượng')}</dt>
              <dd className="mt-0.5 whitespace-nowrap font-semibold tabular-nums text-rp-text">
                {trf('{0} buổi · {1} tuần', { 0: schedule.sessionCount || 0, 1: invitation.courseDurationWeeks || 0 })}
              </dd>
            </div>

            <div className="sm:col-span-5">
              <dt className="text-xs text-rp-text-muted">{tr('Lịch giảng dạy')}</dt>
              <dd className="mt-0.5 font-semibold text-rp-text">
                {schedule.weekdaysText} · <span className="tabular-nums whitespace-nowrap">{schedule.timeRange}</span>
              </dd>
            </div>
            <div className="sm:col-span-3">
              <dt className="text-xs text-rp-text-muted">{tr('Thời lượng mỗi buổi')}</dt>
              <dd className="mt-0.5 whitespace-nowrap font-semibold tabular-nums text-rp-text">
                {durationText}
              </dd>
            </div>
            <div className="sm:col-span-4">
              <dt className="text-xs text-rp-text-muted">{tr('Thời gian bắt đầu')}</dt>
              <dd className="mt-0.5 whitespace-nowrap font-semibold tabular-nums text-rp-text">
                {schedule.firstStartUtc ? formatDateTime24(schedule.firstStartUtc) : '—'}
              </dd>
            </div>

            <div className="sm:col-span-12">
              <dt className="text-xs text-rp-text-muted">{tr('Khoảng thời gian dự kiến')}</dt>
              <dd className="mt-0.5 whitespace-nowrap font-semibold tabular-nums text-rp-text">
                {dateRangeText}
              </dd>
            </div>
          </dl>
        </OverlayCard>

        <OverlayCard className="space-y-3">
          <OverlayCardHeader
            icon={CalendarDays}
            title="Lịch giảng dạy chi tiết"
            badge={(
              <span className="text-xs font-medium tabular-nums text-rp-text-muted">
                {trf('{0} buổi học', { 0: sessions.length })}
              </span>
            )}
          />

          {sessions.length === 0 ? (
            <p className="text-xs text-rp-text-muted">{tr('Chưa có lịch buổi học.')}</p>
          ) : (
            <div className="overflow-hidden rounded-rp-input border border-rp-line">
              <div className="grid grid-cols-[88px_1fr_auto] items-center gap-3 border-b border-rp-line bg-rp-bg-2 px-3 py-2 text-xs font-semibold text-rp-text-muted">
                <span>{tr('Buổi')}</span>
                <span>{tr('Ngày học')}</span>
                <span className="text-right">{tr('Khung giờ')}</span>
              </div>
              <ul className="max-h-60 divide-y divide-rp-line overflow-y-auto bg-rp-surface text-xs rp-table-body-scroll">
                {sessions.map((session, idx) => {
                  const info = formatSessionRow24(session, idx);
                  return (
                    <li
                      key={session.number ?? session.startsAtUtc ?? idx}
                      className="grid grid-cols-[88px_1fr_auto] items-center gap-3 px-3 py-2 hover:bg-rp-row-hover"
                    >
                      <span className="whitespace-nowrap font-semibold tabular-nums text-rp-text">
                        {trf('Buổi {0}', { 0: info.number })}
                      </span>
                      <span className="whitespace-nowrap tabular-nums text-rp-text-2">
                        {info.weekdayLabel}, {info.dateText}
                      </span>
                      <span className="whitespace-nowrap text-right font-semibold tabular-nums text-rp-text">
                        {info.timeRange}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </OverlayCard>

        <CohortPreparationMaterialsReadonlyList
          cohortId={cohortId}
          enabled={canReadZip}
        />

        <OverlayCard className="space-y-3">
          <OverlayCardHeader
            icon={MessageSquareText}
            title="Thông tin lời mời & phản hồi"
          />

          <dl className="grid grid-cols-1 gap-x-5 gap-y-2.5 text-xs sm:grid-cols-2">
            <div>
              <dt className="text-rp-text-muted">{tr('Nhận lời mời lúc')}</dt>
              <dd className="mt-0.5 font-semibold tabular-nums text-rp-text">
                {formatDateTime24(invitation.createdAtUtc)}
              </dd>
            </div>
            <div>
              <dt className="text-rp-text-muted">{tr('Thời gian phản hồi')}</dt>
              <dd className="mt-0.5 font-semibold tabular-nums text-rp-text">
                {invitation.respondedAtUtc ? formatDateTime24(invitation.respondedAtUtc) : tr('Chưa phản hồi')}
              </dd>
            </div>
          </dl>

          {invitation.assignmentReason && (
            <p className="rounded-rp-input border border-rp-line bg-rp-bg-2/50 px-3 py-2 text-xs text-rp-text-2">
              <span className="font-semibold text-rp-text">{tr('Ghi chú phân công')}:</span> {invitation.assignmentReason}
            </p>
          )}
          {invitation.declineReason && (
            <Banner tone="danger">
              <span className="font-semibold">{tr('Lý do từ chối của bạn')}:</span> {invitation.declineReason}
            </Banner>
          )}
          {invitation.changeReason && (
            <Banner tone="warning">
              <span className="font-semibold">{tr('Lý do yêu cầu đổi lịch')}:</span> {invitation.changeReason}
            </Banner>
          )}
        </OverlayCard>
      </div>
    </Modal>
  );
}
