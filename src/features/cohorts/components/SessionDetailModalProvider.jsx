import { useCallback, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, Clock, Timer, Video } from 'lucide-react';
import { Button, Modal } from '@/components/ui';
import { courseGet, getCohorts, getCohortSessionLessons } from '@/features/cohorts/api/cohortApi.js';
import CohortSessionLessons from '@/features/cohorts/components/CohortSessionLessons.jsx';
import { checkRoomAccess } from '@/features/mentor/api/mentorProfileApi.js';
import { getSession } from '@/app/auth/session.js';
import SessionStatusBadge from '@/features/cohorts/components/SessionStatusBadge.jsx';
import { parseUtcDate, sessionStatusLabel } from '@/utils/vnDateTime.js';
import { useLocale } from '@/locales/locale.js';
import { SessionDetailModalContext } from './sessionDetailModalContext.js';


function resolveRoomHref(event, session) {
  const supplied = session?.roomHref || event?.roomHref;
  if (typeof supplied === 'string' && /^\/meeting-room\/[0-9a-f-]+$/i.test(supplied)) return supplied;
  const roomId = session?.roomId || event?.roomId;
  if (typeof roomId === 'string' && /^[0-9a-f-]{16,}$/i.test(roomId)) return `/meeting-room/${roomId}`;
  const meetingUrl = event?.meetingUrl || session?.meetingUrl;
  const match = typeof meetingUrl === 'string' ? meetingUrl.match(/\/meeting-room\/([0-9a-f-]+)/i) : null;
  return match ? `/meeting-room/${match[1]}` : null;
}

function resolveStatusTone(event, session) {
  const status = String(session?.lifecycleStatus || session?.status || event?.lifecycleStatus || '').toLowerCase();
  const eventTone = String(event?.tone || '').toLowerCase();
  if (['cancelled', 'cancelledbymentor', 'cancelledbylearner', 'transferredout'].includes(status) || eventTone === 'workcancelled') return 'danger';
  if (['completed', 'present', 'absent', 'excusedabsent'].includes(status) || eventTone === 'workcompleted') return 'success';
  if (status === 'inprogress' || eventTone === 'worklive') return 'warning';
  if (status === 'rescheduled' || eventTone === 'workrescheduled') return 'info';
  if (eventTone === 'workupcoming') return 'brand';
  if (eventTone === 'pending') return 'warning';
  if (['success', 'danger', 'warning', 'info', 'brand', 'neutral'].includes(eventTone)) return eventTone;
  return 'neutral';
}

export default function SessionDetailModalProvider({ children }) {
  const { tr, trf, fmt } = useLocale();
  const navigate = useNavigate();
  const [selection, setSelection] = useState(null);
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState(false);
  // Fixed-footer slot that receives the Mentor's "Lưu bài học" action from CohortSessionLessons.
  const [lessonActionsEl, setLessonActionsEl] = useState(null);
  const [lessonHeaderEl, setLessonHeaderEl] = useState(null);
  const requestVersion = useRef(0);
  const close = useCallback(() => { requestVersion.current += 1; setSelection(null); setJoinError(false); }, []);
  const openSessionDetail = useCallback((event, source = 'workspace') => {
    requestVersion.current += 1;
    setJoinError(false);
    const session = event?.sourceSession || event?.session || event;
    const cohortId = event?.cohortId ?? session?.cohortId;
    const sessionId = event?.sessionId ?? session?.classSessionId ?? session?.id;
    if (!['session', 'cohort-session'].includes(String(event?.eventType || 'session')) || cohortId == null || sessionId == null) return false;
    const hasEventCapability = typeof event?.canJoinRoom === 'boolean';
    const hasSessionCapability = typeof session?.canJoinRoom === 'boolean';
    const scheduledAt = event?.scheduledAt || event?.startTime || session?.scheduledAt || session?.startTime || null;
    const sessionMinutes = Number(event?.sessionMinutes ?? session?.sessionMinutes) || 90;
    const parsedStart = scheduledAt ? parseUtcDate(scheduledAt) : null;
    const endTime = event?.endTime || session?.endTime || (
      parsedStart && !Number.isNaN(parsedStart.getTime())
        ? new Date(parsedStart.getTime() + sessionMinutes * 60_000).toISOString()
        : null
    );

    setSelection({
      event,
      session,
      source,
      cohortId,
      courseId: event?.courseId ?? session?.courseId ?? null,
      sessionId,
      sessionNumber: event?.sessionNumber ?? event?.number ?? session?.number ?? session?.sessionNumber,
      cohortName: event?.cohortName || event?.courseTitle || event?.className || session?.cohortName || session?.className || '',
      scheduledAt,
      endTime,
      sessionMinutes,
      // Unknown status → no badge (a "đang cập nhật" placeholder says nothing useful in the dialog header).
      statusLabel: event?.statusLabel || session?.statusLabel || sessionStatusLabel(session, { fallback: null }),
      statusTone: resolveStatusTone(event, session),
      cancellationReason: event?.cancellationReason || session?.cancellationReason || '',
      replacementScheduledAt: event?.replacementScheduledAt || session?.replacementScheduledAt || session?.replacementStartTime || null,
      replacementEndTime: event?.replacementEndTime || session?.replacementEndTime || session?.replacementEndTimeUtc || null,
      // Room access is a server decision. Do not infer it from calendar tone or client time.
      // Preserve the capability already returned by the Backend-backed schedule.
      // The fresh list query below can confirm or revoke it, but a transient list
      // refresh must not make an authorized meeting action disappear silently.
      hasServerCapability: hasEventCapability || hasSessionCapability,
      canJoinRoom: hasEventCapability ? event.canJoinRoom === true : session?.canJoinRoom === true,
      roomHref: resolveRoomHref(event, session),
    });
    return true;
  }, []);
  const contextValue = useMemo(() => ({ openSessionDetail }), [openSessionDetail]);
  const isMentor = String(getSession()?.role || '').toLowerCase() === 'mentor';
  const materialsQuery = useQuery({
    queryKey: ['cohort-session-lessons', selection?.cohortId, selection?.sessionId],
    queryFn: () => getCohortSessionLessons(selection.cohortId, selection.sessionId),
    enabled: Boolean(selection && isMentor),
    staleTime: 30_000,
    retry: false,
  });
  // Learners' active/completed classes are absent from the public cohort discovery list.
  // Refresh their owned course detail instead; Mentor/Admin can use their cohort list.
  // An enrollment session ID is not a class-session ID: match availability first.
  const accessQuery = useQuery({
    queryKey: ['session-detail-capability', selection?.cohortId, selection?.courseId, selection?.sessionId],
    enabled: Boolean(selection),
    staleTime: 0,
    retry: false,
    queryFn: async () => {
      const isLearner = String(getSession()?.role || '').toLowerCase() === 'learner';
      let sessions;
      if (isLearner) {
        if (!selection.courseId) throw new Error('SESSION_COURSE_UNAVAILABLE');
        const course = await courseGet(`/${selection.courseId}`);
        if (String(course?.cohortId) !== String(selection.cohortId)) throw new Error('SESSION_COHORT_MISMATCH');
        sessions = course.sessions;
      } else {
        const cohorts = await getCohorts();
        sessions = cohorts.find((item) => String(item.id) === String(selection.cohortId))?.sessions;
      }
      const availabilityId = selection.session?.availabilityId ?? selection.event?.availabilityId;
      const session = sessions?.find((item) => availabilityId != null
        ? String(item.availabilityId) === String(availabilityId)
        : String(item.classSessionId ?? item.id) === String(selection.session?.classSessionId ?? selection.sessionId));
      if (!session || typeof session.canJoinRoom !== 'boolean') throw new Error('SESSION_CAPABILITY_UNAVAILABLE');
      const roomHref = resolveRoomHref({}, session);
      if (session.canJoinRoom && !roomHref) throw new Error('SESSION_ROOM_UNAVAILABLE');
      return { canJoin: session.canJoinRoom, roomHref };
    },
  });
  const hasResolvedCapability = typeof accessQuery.data?.canJoin === 'boolean';
  const sessionStatus = String(selection?.session?.lifecycleStatus || selection?.session?.status || '').toLowerCase();
  const terminalSession = ['completed', 'cancelled', 'cancelledbymentor', 'cancelledbylearner', 'rescheduled', 'transferredout'].includes(sessionStatus);
  const serverCapability = selection?.hasServerCapability === true
    && selection?.canJoinRoom === true
    && Boolean(selection?.roomHref)
    && !terminalSession;
  // A refreshed Backend decision takes precedence. While it is loading or has
  // failed, retain only an explicit server capability carried by the clicked
  // schedule item; checkRoomAccess remains mandatory before navigation.
  const canJoin = !terminalSession && (accessQuery.isFetching || accessQuery.isError || !hasResolvedCapability
    ? serverCapability
    : accessQuery.data.canJoin === true && Boolean(accessQuery.data.roomHref));
  const readyToJoin = !isMentor || materialsQuery.data?.isPrepared === true
    || Boolean(selection?.session?.actualStartedAtUtc)
    || (sessionStatus === 'inprogress' && materialsQuery.data?.canEdit === false);
  const joinRoom = async () => {
    if (!canJoin || !readyToJoin || joining) return;
    setJoining(true);
    setJoinError(false);
    const version = requestVersion.current;
    try {
      const roomHref = accessQuery.data?.roomHref || selection?.roomHref;
      if (!roomHref) throw new Error('SESSION_ROOM_UNAVAILABLE');
      const access = await checkRoomAccess(roomHref.split('/').pop());
      if (version !== requestVersion.current) return;
      if (!access?.canAccess) throw new Error('ROOM_ACCESS_DENIED');
      navigate(roomHref);
      close();
    } catch {
      if (version === requestVersion.current) setJoinError(true);
    } finally {
      setJoining(false);
    }
  };

  return (
    <SessionDetailModalContext.Provider value={contextValue}>
      {children}
      <Modal
        open={Boolean(selection)}
        onClose={close}
        title={selection?.sessionNumber != null
          ? <span className="inline-flex items-center gap-2"><CalendarDays aria-hidden="true" className="h-4 w-4 text-rp-brand" />{trf('Buổi học {0}', { 0: selection.sessionNumber })}</span>
          : <span className="inline-flex items-center gap-2"><CalendarDays aria-hidden="true" className="h-4 w-4 text-rp-brand" />{tr('Chi tiết buổi học')}</span>}
        titleBadge={selection?.statusLabel
          ? <SessionStatusBadge tone={selection.statusTone} label={tr(selection.statusLabel)} className="shrink-0" />
          : null}
        size="lg"
        surface="white"
        headerClassName="py-2"
        bodyClassName="!flex-initial space-y-2.5"
        // Pinned band: date · time · duration, then the lesson heading + search; only the lesson list scrolls.
        subheader={(
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-rp-text">
              <div className="flex min-w-0 items-center gap-2">
                <CalendarDays aria-hidden="true" className="h-4 w-4 shrink-0 text-rp-brand" />
                <span className="min-w-0 break-words">{selection?.scheduledAt
                  ? `${fmt.weekday(selection.scheduledAt, 'long')}, ${fmt.date(selection.scheduledAt)}`
                  : tr('Chưa có lịch học')}</span>
              </div>
              <div className="flex min-w-0 items-center gap-2">
                <Clock aria-hidden="true" className="h-4 w-4 shrink-0 text-rp-brand" />
                <span>{selection?.scheduledAt ? `${fmt.time(selection.scheduledAt)}${selection.endTime ? `–${fmt.time(selection.endTime)}` : ''}` : '—'}</span>
              </div>
              <div className="flex min-w-0 items-center gap-2">
                <Timer aria-hidden="true" className="h-4 w-4 shrink-0 text-rp-brand" />
                <span className="min-w-0 break-words">{trf('Thời lượng: {0} phút', { 0: selection?.sessionMinutes || 90 })}</span>
              </div>
            </div>
            <div ref={setLessonHeaderEl} className="border-t border-rp-line pt-3 empty:hidden" />
          </div>
        )}
        // Fixed footer: the lesson list scrolls, "Lưu bài học" and "Tham gia buổi học" stay in view.
        footer={isMentor || canJoin ? (
          <div className="w-full space-y-2">
            {canJoin && isMentor && !readyToJoin && <p className="m-0 text-xs text-rp-text-2">{tr('Chọn và lưu bài học trước khi bắt đầu buổi học.')}</p>}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div ref={setLessonActionsEl} className="min-w-0 empty:hidden" />
              {canJoin && (
                <Button onClick={joinRoom} loading={joining} disabled={!readyToJoin} variant="primary" icon={Video} className="ml-auto">
                  {tr('Tham gia buổi học')}
                </Button>
              )}
            </div>
          </div>
        ) : null}
      >
        <CohortSessionLessons cohortId={selection?.cohortId} sessionId={selection?.sessionId} mentor={isMentor} actionsTarget={lessonActionsEl} headerTarget={lessonHeaderEl} />
        {accessQuery.isFetching && (
          <p role="status" className="m-0 text-sm leading-5 text-rp-text-muted">
            {tr('Đang kiểm tra quyền vào phòng học')}
          </p>
        )}
        {(accessQuery.isError || joinError) && (
          <div role="alert" className="space-y-2">
            <p className="m-0 text-sm text-rp-danger">{tr('Không thể xác minh quyền tham gia buổi học. Vui lòng thử lại.')}</p>
            <Button variant="secondary" size="sm" onClick={() => { setJoinError(false); accessQuery.refetch(); }}>{tr('Thử lại')}</Button>
          </div>
        )}
      </Modal>
    </SessionDetailModalContext.Provider>
  );
}
