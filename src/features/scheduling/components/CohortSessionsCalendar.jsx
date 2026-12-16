import { useMemo, useState } from 'react';
import SakuraCalendar from './SakuraCalendar.jsx';
import { toVnDateKey, toVnTimeParts } from '@/features/scheduling/utils/calendarGeometry.js';
import {
  isPreEnrollmentCloseLifecycle,
  resolveClassSessionsStepByStep,
} from '@/features/scheduling/utils/teachingLifecycleModel.js';
import { parseUtcDate, sessionStatusLabel } from '@/utils/vnDateTime.js';
import { useLocale } from '@/locales/locale.js';

function resolveRoomId(session, cohort) {
  if (session?.meetingUrl && /\/meeting-room\/([0-9a-f-]+)/i.test(session.meetingUrl)) {
    return session.meetingUrl.match(/\/meeting-room\/([0-9a-f-]+)/i)[1];
  }
  const match = cohort?.sessions?.find((item) => (
    (session?.id != null && String(item.id) === String(session.id))
    || (session?.classSessionId != null && String(item.id) === String(session.classSessionId))
    || (Number(item.number) === Number(session?.number))
  ));
  return match?.roomId || session?.roomId || null;
}

function classifyCohortSession(s, {
  stepMeta,
}) {
  const status = String(s?.status || 'Scheduled');
  if (stepMeta?.isTentative) {
    return {
      tone: 'tentative',
      label: 'Lịch dự kiến',
      hideStatusPill: true,
    };
  }

  if (stepMeta?.id === 'cancelled') {
    return {
      tone: 'workCancelled',
      label: status === 'Scheduled' ? 'Đã hủy' : sessionStatusLabel(s),
      hideStatusPill: false,
    };
  }

  if (stepMeta?.id === 'completed') {
    return {
      tone: 'workCompleted',
      label: status === 'Scheduled' || status === 'Completed' ? 'Đã hoàn thành' : sessionStatusLabel(s),
      hideStatusPill: false,
    };
  }

  if (stepMeta?.id === 'rescheduled') {
    return {
      tone: 'workRescheduled',
      label: 'Đã đổi lịch',
      hideStatusPill: false,
    };
  }

  if (stepMeta?.id === 'live') {
    return {
      tone: 'workLive',
      label: 'Đang mở',
      hideStatusPill: false,
    };
  }

  if (stepMeta?.id === 'overdue_unhandled') {
    return {
      tone: 'pending',
      label: 'Chờ xác nhận',
      hideStatusPill: false,
    };
  }

  if (stepMeta?.id === 'upcoming') {
    return {
      tone: 'workUpcoming',
      label: 'Sắp diễn ra',
      hideStatusPill: false,
    };
  }

  return {
    tone: 'notStarted',
    label: 'Chưa đến lịch',
    hideStatusPill: false,
  };
}

/**
 * Shared class calendar using SakuraCalendar's single unified toolbar
 * (Hôm nay, prev/next, Ngày/Tuần/Tháng, Lịch/Danh sách, and optional header actions).
 */
export default function CohortSessionsCalendar({
  course = null,
  cohort = null,
  sessions = null,
  lifecycleId = null,
  headerTopRight = null,
  audience = null,
  onRefresh = null,
  refreshing = false,
  defaultView = 'month',
}) {
  const { tr, trf } = useLocale();
  const [renderedAt] = useState(() => Date.now());
  const resolvedAudience = audience ?? (course && !sessions ? 'learner' : 'mentor');
  const isTentativeCalendar = isPreEnrollmentCloseLifecycle(lifecycleId);

  const { events, firstKey } = useMemo(() => {
    const minutes = Number(cohort?.sessionMinutes ?? course?.sessionMinutes) || 90;
    const rawList = Array.isArray(sessions) && sessions.length > 0
      ? sessions
      : Array.isArray(course?.sessions) && course.sessions.length > 0
        ? course.sessions
        : (cohort?.sessions || []);

    const cohortStatus = cohort?.status || course?.status || '';
    const cohortTitle = cohort?.name || course?.cohortName || course?.name || tr('Lớp học JLPT');
    const mentorDisplay = cohort?.mentorName || course?.mentorName || '';

    const stepProgression = resolveClassSessionsStepByStep({
      sessions: rawList,
      cohortStatus,
      lifecycleId,
      sessionMinutes: minutes,
      nowMs: renderedAt,
      requireRoomStartForLive: false,
    });

    const mapped = rawList
      .map((s) => {
        const startIso = s.scheduledAt || s.startTime;
        if (!startIso) return null;
        const startDate = parseUtcDate(startIso);
        const explicitEnd = s.endTime ? parseUtcDate(s.endTime) : null;
        const endDate = explicitEnd || (startDate ? new Date(startDate.getTime() + minutes * 60_000) : null);
        const dk = toVnDateKey(startIso);
        const start = toVnTimeParts(startIso);
        const end = endDate
          ? toVnTimeParts(endDate)
          : { hour: start.hour + Math.floor((start.minute + minutes) / 60), minute: (start.minute + minutes) % 60 };
        const roomId = resolveRoomId(s, cohort);
        const meta = classifyCohortSession(s, {
          stepMeta: stepProgression.getMeta(s),
        });

        const shortSessionTitle = trf('Buổi {0}', { 0: s.number });

        return {
          id: `cohort-${cohort?.id || course?.id || 'cls'}-s-${s.id || s.number}`,
          eventType: 'session',
          cohortId: cohort?.id ?? course?.cohortId ?? null,
          classSessionId: s.classSessionId ?? null,
          sessionId: s.classSessionId ?? s.id ?? null,
          sessionNumber: Number(s.number),
          cohortName: cohortTitle,
          session: s,
          dayKey: dk,
          startHour: start.hour,
          startMinute: start.minute,
          endHour: end.hour,
          endMinute: end.minute,
          scheduledAt: startDate?.toISOString() || startIso,
          endTime: endDate?.toISOString() || s.endTime || null,
          sessionMinutes: minutes,
          cancellationReason: s.cancellationReason || cohort?.cancellationReason || course?.cancellationReason || '',
          title: shortSessionTitle,
          fullTitle: trf('{0} · Buổi {1}', { 0: cohortTitle, 1: s.number }),
          detail: s.note || (meta.hideStatusPill ? '' : tr(meta.label)),
          statusLabel: meta.label,
          hideStatusPill: meta.hideStatusPill,
          tone: meta.tone,
          lifecycleStatus: s.lifecycleStatus ?? s.status ?? null,
          // Room authorization is decided by the Backend. Keep it independent
          // of local lifecycle labels and device time used for calendar display.
          canJoinRoom: s.canJoinRoom === true,
          roomId,
          roomHref: roomId ? `/meeting-room/${roomId}` : null,
          // No "Xem chi tiết buổi học" link: this calendar already lives inside the class workspace
          // (a self-link was redundant); session details open via "Xem".
          metaRows: [
            { label: tr('Lớp học'), value: cohortTitle },
            course?.learnerName && { label: tr('Học viên'), value: course.learnerName },
            mentorDisplay && { label: tr('Giáo viên'), value: mentorDisplay },
            s.note && { label: tr('Ghi chú'), value: s.note },
          ].filter(Boolean),
        };
      })
      .filter(Boolean);

    const todayKey = toVnDateKey(new Date());
    const upcoming = mapped.find((e) => e.dayKey >= todayKey);
    return {
      events: mapped,
      firstKey: upcoming?.dayKey || mapped[0]?.dayKey || todayKey,
    };
  }, [sessions, course, cohort, lifecycleId, renderedAt, tr, trf]);

  const scopeKey = `${cohort?.id ?? course?.id ?? 'cls'}:${firstKey}`;
  const [anchorOverride, setAnchorOverride] = useState({ scopeKey: null, key: null });
  const anchorKey = anchorOverride.scopeKey === scopeKey && anchorOverride.key ? anchorOverride.key : firstKey;

  return (
    <SakuraCalendar
      events={events}
      audience={resolvedAudience}
      sessionDetailSource="workspace"
      anchorKey={anchorKey}
      onAnchorChange={(nextKey) => setAnchorOverride({ scopeKey, key: nextKey })}
      defaultView={defaultView}
      showToneFilter={!isTentativeCalendar}
      toneFilterLabel="Trạng thái buổi học"
      belowToolbar={isTentativeCalendar ? (
        <div className="flex items-center gap-2 border-b border-rp-line bg-[#FAFAFB] px-4 py-1.5 text-[11.5px] font-medium text-rp-text-2">
          <span className="h-2 w-2 shrink-0 rounded-full border border-dashed border-[#94A3B8] bg-white" aria-hidden="true" />
          <span>
            {resolvedAudience === 'mentor'
              ? tr('Lịch giảng dạy dự kiến — trạng thái từng buổi học sẽ kích hoạt sau khi khóa tuyển sinh.')
              : tr('Lịch học dự kiến — trạng thái từng buổi học sẽ kích hoạt sau khi khóa tuyển sinh.')}
          </span>
        </div>
      ) : null}
      headerTopRight={headerTopRight}
      onRefresh={onRefresh}
      refreshing={refreshing}
      agendaShowAllDates
      emptyTitle={tr('Chưa có buổi học nào trong khoảng thời gian này.')}
      emptyDescription={tr('Chuyển sang Danh sách hoặc chọn tuần/tháng khác để xem đủ lịch trình toàn khóa.')}
    />
  );
}
