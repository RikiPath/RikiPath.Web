import { useCallback, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Banner, Button, Card, Field, Modal, SakuraLoader, Textarea, confirmAction, notify } from '@/components/ui';
import {
  acceptCohortMentorInvitation,
  declineCohortMentorInvitation,
  getCohortMentorInvitations,
} from '@/features/cohorts/api/cohortApi.js';
import { NOTIFICATION_EVENT } from '@/features/notifications/hooks/useNotification.js';
import { invalidateSidebarCounters } from '@/features/sidebar-counters/api/sidebarCountersApi.js';
import {
  formatDateTime24,
  formatSessionRow24,
  summarizeInvitationSessions,
} from '@/features/cohorts/utils/cohortAssignmentModel.js';
import { useLocale } from '@/locales/locale.js';

export default function MentorCohortInvitationPanel({ onChanged, showEmpty = false }) {
  const { tr, trf } = useLocale();
  const queryClient = useQueryClient();
  const [invitations, setInvitations] = useState([]);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [declining, setDeclining] = useState(null);
  const [reason, setReason] = useState('');
  const [initialLoading, setInitialLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const rows = await getCohortMentorInvitations();
      setInvitations((Array.isArray(rows) ? rows : []).filter((item) => item.status === 'Pending'));
      setError('');
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setInitialLoading(false);
    }
  }, []);

  useEffect(() => {
    const initialLoad = window.setTimeout(refresh, 0);
    const onFocus = () => {
      if (document.visibilityState !== 'hidden') refresh();
    };
    window.addEventListener(NOTIFICATION_EVENT, refresh);
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearTimeout(initialLoad);
      window.removeEventListener(NOTIFICATION_EVENT, refresh);
      window.removeEventListener('focus', onFocus);
    };
  }, [refresh]);

  const respond = async (invitation, declineReason = null) => {
    if (!invitation) return;
    if (declineReason === null) {
      const schedule = summarizeInvitationSessions(invitation.sessions);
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
    }

    setBusyId(invitation.id);
    let changed = false;
    try {
      if (declineReason === null) await acceptCohortMentorInvitation(invitation.id);
      else await declineCohortMentorInvitation(invitation.id, declineReason);
      changed = true;
      setDeclining(null);
      setReason('');
      notify.success(tr(declineReason === null ? 'Đã nhận lớp học thành công.' : 'Đã từ chối lời mời dạy lớp.'));
    } catch (responseError) {
      notify.apiError(responseError, tr('Chưa phản hồi được lời mời'));
    } finally {
      setBusyId(null);
    }
    if (changed) {
      await refresh();
      await invalidateSidebarCounters(queryClient, { broadcast: true });
      try {
        await onChanged?.();
      } catch {
        /* The response was already saved. */
      }
    }
  };

  if (initialLoading) return showEmpty ? <SakuraLoader variant="section" context="cohort" /> : null;
  if (!error && invitations.length === 0 && !declining && !showEmpty) return null;

  return (
    <>
      {error && (
        <Banner tone="warning">
          {tr('Chưa tải được lời mời dạy lớp.')}{' '}
          <Button variant="outline" size="sm" onClick={refresh}>{tr('Thử lại')}</Button>
        </Banner>
      )}
      {!error && showEmpty && invitations.length === 0 && (
        <Card className="p-5 text-sm text-rp-text-muted">{tr('Không có lời mời đang chờ.')}</Card>
      )}
      {invitations.map((invitation) => {
        const schedule = summarizeInvitationSessions(invitation.sessions);
        return (
          <Card key={invitation.id} className="space-y-3 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-semibold text-rp-text">
                  {tr('Lời mời dạy lớp')}: {invitation.cohortName}
                </h2>
                <p className="mt-0.5 text-sm text-rp-text-muted">
                  {invitation.level} · {schedule.weekdaysText} ({schedule.timeRange}) ·{' '}
                  {trf('{0} buổi', { 0: invitation.sessions.length })} ·{' '}
                  {trf('{0} tuần', { 0: invitation.courseDurationWeeks })} ·{' '}
                  {trf('Tối đa {0} học viên', { 0: invitation.capacity })}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => respond(invitation)} disabled={busyId !== null}>
                  {tr('Đồng ý dạy')}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setDeclining(invitation);
                    setReason('');
                  }}
                  disabled={busyId !== null}
                >
                  {tr('Từ chối')}
                </Button>
              </div>
            </div>
            <div className="max-h-40 overflow-y-auto rounded-lg border border-rp-line p-3 text-xs tabular-nums">
              {invitation.sessions.map((session, idx) => {
                const info = formatSessionRow24(session, idx);
                return (
                  <p key={session.number ?? idx} className="py-0.5 text-rp-text-2">
                    <span className="font-semibold text-rp-text">{trf('Buổi {0}', { 0: info.number })}</span>
                    : {info.weekdayLabel}, {info.dateText} · {info.timeRange}
                  </p>
                );
              })}
            </div>
          </Card>
        );
      })}
      <Modal
        variant="form"
        open={Boolean(declining)}
        onClose={() => busyId === null && setDeclining(null)}
        title={tr('Từ chối lời mời dạy lớp')}
        footer={(
          <>
            <Button variant="ghost" onClick={() => setDeclining(null)} disabled={busyId !== null}>
              {tr('Hủy')}
            </Button>
            <Button
              variant="danger"
              onClick={() => respond(declining, reason.trim())}
              disabled={busyId !== null || reason.trim().length < 3}
            >
              {tr('Xác nhận từ chối')}
            </Button>
          </>
        )}
      >
        <Field label={tr('Lý do từ chối')} required counter={`${reason.trim().length} / 1000`}>
          <Textarea
            value={reason}
            minLength={3}
            maxLength={1000}
            rows={3}
            onChange={(event) => setReason(event.target.value)}
          />
        </Field>
      </Modal>
    </>
  );
}
