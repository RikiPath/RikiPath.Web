import { useEffect, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getSession } from '@/app/auth/session.js';
import { courseGet, getCohortMentorInvitations, getCohorts } from '@/features/cohorts/api/cohortApi.js';
import {
  createMyAvailabilityBatch,
  createMyAvailabilitySlots,
  deleteMyAvailabilitySlot,
  getMentorCalendarStatus,
  getMyAvailabilitySlots,
  getMyMentorSchedule,
  movePendingAvailabilitySlot,
  requestCancelAvailabilitySlots,
  requestChangeAvailabilitySlot,
} from '@/features/scheduling/api/mentorScheduleManageApi.js';
import { resolveSchedulePolicy } from '@/features/scheduling/utils/slotPlannerModel.js';
import { buildMentorWorkScheduleSessions } from '@/features/scheduling/utils/teachingLifecycleModel.js';
import { backendUtcDate } from '@/utils/mentorSchedule.js';
import { useNow } from '@/hooks/useNow.js';

/**
 * Shared React Query workspace loader + normalized Cohort Session + GroupPolicy resolver
 * shared across MentorShiftSchedule, MentorAvailability, and WorkSchedule.
 */
export function useMentorScheduleWorkspace({
  includeCalendarStatus = false,
  includeAvailability = true,
  includeHistoricalWorkStatuses = false,
  enabled = true,
  refetchSlotsMs = 90_000,
} = {}) {
  const queryClient = useQueryClient();
  const currentTimeMs = useNow();
  const uid = getSession()?.userId ?? 'anon';
  const scheduleKey = ['my-mentor-schedule', uid];
  const slotsKey = ['my-availability-slots', uid];

  const scheduleQuery = useQuery({
    queryKey: scheduleKey,
    queryFn: getMyMentorSchedule,
    enabled,
    retry: (count, err) => err?.status !== 404 && err?.status !== 403 && count < 1,
  });

  const availabilityQuery = useQuery({
    queryKey: slotsKey,
    queryFn: getMyAvailabilitySlots,
    enabled: enabled && includeAvailability,
    staleTime: 60_000,
    refetchInterval: enabled && includeAvailability ? refetchSlotsMs : false,
  });

  const cohortsQuery = useQuery({
    queryKey: ['mentor-scheduling-cohorts', uid],
    queryFn: () => getCohorts(),
    enabled,
    staleTime: 60_000,
    refetchInterval: enabled ? 90_000 : false,
  });

  const coursesQuery = useQuery({
    queryKey: ['mentor-scheduling-courses', uid],
    queryFn: () => courseGet(),
    enabled,
    staleTime: 60_000,
    refetchInterval: enabled ? 90_000 : false,
  });

  const invitationsQuery = useQuery({
    queryKey: ['mentor-scheduling-invitations', uid],
    queryFn: async () => {
      try {
        return await getCohortMentorInvitations();
      } catch (err) {
        if (err?.status === 403 || err?.status === 404) return [];
        throw err;
      }
    },
    enabled,
    staleTime: 60_000,
    refetchInterval: enabled ? 90_000 : false,
  });

  const plansQuery = useQuery({
    queryKey: ['mentor-scheduling-plans', uid],
    queryFn: () => courseGet('/plans'),
    enabled,
    staleTime: 60000,
    retry: (count, err) => err?.status !== 403 && count < 1,
  });

  const calendarQuery = useQuery({
    queryKey: ['mentor-calendar-status', uid],
    queryFn: getMentorCalendarStatus,
    enabled: enabled && includeCalendarStatus,
    retry: false,
  });

  const slots = useMemo(
    () => (Array.isArray(availabilityQuery.data) ? availabilityQuery.data : []),
    [availabilityQuery.data]
  );
  const cohorts = useMemo(
    () => (Array.isArray(cohortsQuery.data) ? cohortsQuery.data : []),
    [cohortsQuery.data]
  );
  const plans = useMemo(
    () => (Array.isArray(plansQuery.data) ? plansQuery.data : []),
    [plansQuery.data]
  );

  const policy = useMemo(
    () => resolveSchedulePolicy({
      schedule: scheduleQuery.data,
      plans,
      cohorts,
      slots,
    }),
    [scheduleQuery.data, plans, cohorts, slots]
  );

  // Merge active cohort sessions (from study-courses & cohorts) with authoritative cohort capacity, active enrollment count, and attendance lifecycle
  const cohortSessions = useMemo(() => {
    const cohortById = new Map();
    cohorts.forEach((c) => {
      if (c?.id) cohortById.set(c.id, c);
    });

    const merged = new Map();
    const rawCourses = Array.isArray(coursesQuery.data) ? coursesQuery.data : [];
    const nowMs = currentTimeMs;
    const reservesSeat = (c) => {
      if (!c) return false;
      if ((c.paymentStatus === 'Paid' || c.paymentStatus === 'PartiallyRefunded') && !['PaymentReview', 'Cancelled', 'Transferred'].includes(c.status)) return true;
      if (c.paymentStatus === 'Pending' && c.paymentExpiresAt) {
        const exp = backendUtcDate(c.paymentExpiresAt)?.getTime() || 0;
        return exp > nowMs;
      }
      return false;
    };

    rawCourses
      .filter((c) => c && c.status !== 'Cancelled' && c.status !== 'Transferred')
      .forEach((c) => {
        const cohort = c.cohortId ? cohortById.get(c.cohortId) : null;
        if (cohort?.status === 'Cancelled') return;
        const mins = Number(c.sessionMinutes) || Number(cohort?.sessionMinutes) || policy.sessionMinutes || 90;
        const capacity = Number(cohort?.capacitySnapshot ?? cohort?.capacity ?? c.capacity ?? 0) || null;
        const isValidLearner = reservesSeat(c) || c.status === 'Completed';

        (c.sessions || []).forEach((s) => {
          const parsed = backendUtcDate(s.scheduledAt);
          const endIso = parsed ? new Date(parsed.getTime() + mins * 60000).toISOString() : null;
          const key = s.availabilityId
            ? `av-${s.availabilityId}`
            : c.cohortId
              ? `cohort-${c.cohortId}-s${s.number}`
              : `${c.id}-${s.id}`;
          const existing = merged.get(key) || {
            id: key,
            availabilityId: s.availabilityId || null,
            cohortId: c.cohortId,
            cohortName: cohort?.name || c.cohortName || c.name || 'Lớp nhóm',
            cohortStatus: cohort?.status || null,
            level: cohort?.level || c.level || null,
            sessionNumber: s.number,
            sessionId: s.classSessionId ?? s.sessionId ?? s.id ?? null,
            lifecycleStatus: s.lifecycleStatus ?? s.status ?? null,
            canJoinRoom: s.canJoinRoom === true,
            roomId: s.roomId ?? null,
            totalSessions: Number(cohort?.totalSessions ?? c.totalSessions ?? 0) || null,
            capacity,
            enrolledCount: cohort?.enrolledCount != null ? Number(cohort.enrolledCount) : null,
            learnerNames: [],
            scheduledAt: s.scheduledAt,
            endsAt: endIso,
            sessionMinutes: mins,
            meetingUrl: s.meetingUrl || null,
            status: s.status,
            statuses: [],
            attendanceSummary: {
              presentCount: 0,
              absentCount: 0,
              excusedCount: 0,
              cancelledCount: 0,
              scheduledCount: 0,
              confirmedCount: 0,
              totalRecords: 0,
            },
            sessionCompleted: cohort?.status === 'Completed',
          };

          if (isValidLearner && c.learnerName && !existing.learnerNames.includes(c.learnerName)) {
            existing.learnerNames.push(c.learnerName);
          }
          if (!existing.meetingUrl && s.meetingUrl) existing.meetingUrl = s.meetingUrl;
          if (existing.sessionId == null) existing.sessionId = s.classSessionId ?? s.sessionId ?? s.id ?? null;
          if (!existing.lifecycleStatus && (s.lifecycleStatus || s.status)) existing.lifecycleStatus = s.lifecycleStatus ?? s.status;
          if (s.canJoinRoom === true) existing.canJoinRoom = true;
          if (!existing.roomId && s.roomId) existing.roomId = s.roomId;

          if (isValidLearner && s.status) {
            existing.statuses.push(s.status);
            existing.attendanceSummary.totalRecords += 1;
            if (s.status === 'Present') {
              existing.attendanceSummary.presentCount += 1;
              existing.attendanceSummary.confirmedCount += 1;
            } else if (s.status === 'Absent') {
              existing.attendanceSummary.absentCount += 1;
              existing.attendanceSummary.confirmedCount += 1;
            } else if (s.status === 'ExcusedAbsent') {
              existing.attendanceSummary.excusedCount += 1;
              existing.attendanceSummary.confirmedCount += 1;
            } else if (s.status === 'CancelledByMentor') {
              existing.attendanceSummary.cancelledCount += 1;
            } else {
              existing.attendanceSummary.scheduledCount += 1;
            }
          }

          if (existing.attendanceSummary.confirmedCount > 0 && existing.attendanceSummary.scheduledCount === 0) {
            existing.sessionCompleted = true;
            existing.status = 'Completed';
          } else if (existing.attendanceSummary.cancelledCount > 0
            && existing.attendanceSummary.cancelledCount === existing.attendanceSummary.totalRecords) {
            existing.status = 'CancelledByMentor';
          }

          merged.set(key, existing);
        });
      });

    // Also include sessions from active/published/completed cohorts even when 0 learners are enrolled yet
    cohorts
      .filter((c) => c && c.status !== 'Cancelled')
      .forEach((c) => {
        const mins = Number(c.sessionMinutes) || policy.sessionMinutes || 90;
        const capacity = Number(c.capacitySnapshot ?? c.capacity ?? 0) || null;
        const enrolledCount = Number(c.enrolledCount ?? 0);
        const totalSessions = Number(c.totalSessions ?? c.sessions?.length ?? 0) || null;
        (c.sessions || []).forEach((s) => {
          const key = s.availabilityId ? `av-${s.availabilityId}` : `cohort-${c.id}-s${s.number}`;
          const existing = merged.get(key);
          if (existing) {
            if (existing.enrolledCount == null) existing.enrolledCount = enrolledCount;
            if (existing.capacity == null) existing.capacity = capacity;
            if (existing.totalSessions == null) existing.totalSessions = totalSessions;
            if (!existing.cohortStatus) existing.cohortStatus = c.status;
            return;
          }
          const completed = c.status === 'Completed';
          merged.set(key, {
            id: key,
            availabilityId: s.availabilityId || null,
            cohortId: c.id,
            cohortName: c.name || 'Lớp nhóm',
            cohortStatus: c.status,
            level: c.level || null,
            sessionNumber: s.number,
            sessionId: s.classSessionId ?? s.sessionId ?? s.id ?? null,
            lifecycleStatus: s.lifecycleStatus ?? s.status ?? null,
            canJoinRoom: s.canJoinRoom === true,
            roomId: s.roomId ?? null,
            totalSessions,
            capacity,
            enrolledCount,
            learnerNames: [],
            scheduledAt: s.startTime,
            endsAt: s.endTime,
            sessionMinutes: mins,
            meetingUrl: s.roomId ? `/meeting-room/${s.roomId}` : null,
            status: completed ? 'Completed' : 'Scheduled',
            attendanceSummary: null,
            sessionCompleted: completed,
          });
        });
      });

    return [...merged.values()].map((item) => ({
      ...item,
      enrolledCount: item.enrolledCount != null ? item.enrolledCount : item.learnerNames.length,
    }));
  }, [cohorts, coursesQuery.data, policy.sessionMinutes, currentTimeMs]);

  const invitations = useMemo(
    () => (Array.isArray(invitationsQuery.data) ? invitationsQuery.data : []),
    [invitationsQuery.data]
  );

  const workScheduleSessions = useMemo(
    () => buildMentorWorkScheduleSessions({
      cohorts,
      courses: Array.isArray(coursesQuery.data) ? coursesQuery.data : [],
      invitations,
      defaultSessionMinutes: policy.sessionMinutes,
      mentorId: uid,
      nowMs: currentTimeMs,
      includeHistoricalStatuses: includeHistoricalWorkStatuses,
    }),
    [cohorts, coursesQuery.data, invitations, policy.sessionMinutes, uid, currentTimeMs, includeHistoricalWorkStatuses],
  );

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return undefined;
    let timer = null;
    const onScheduleSyncEvent = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ['mentor-scheduling-cohorts', uid] });
        queryClient.invalidateQueries({ queryKey: ['mentor-scheduling-courses', uid] });
        queryClient.invalidateQueries({ queryKey: ['mentor-scheduling-invitations', uid] });
        queryClient.invalidateQueries({ queryKey: ['workspace-calendar', 'courses'] });
        queryClient.invalidateQueries({ queryKey: ['workspace-calendar', 'mentor-cohorts'] });
        queryClient.invalidateQueries({ queryKey: ['workspace-calendar', 'mentor-invitations'] });
      }, 200);
    };
    window.addEventListener('rikipath:payment-updated', onScheduleSyncEvent);
    window.addEventListener('rikipath:schedule-updated', onScheduleSyncEvent);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener('rikipath:payment-updated', onScheduleSyncEvent);
      window.removeEventListener('rikipath:schedule-updated', onScheduleSyncEvent);
    };
  }, [enabled, queryClient, uid]);

  const externalBusyEvents = useMemo(
    () => (Array.isArray(calendarQuery.data?.busyEvents) ? calendarQuery.data.busyEvents : []),
    [calendarQuery.data]
  );

  const invalidateScheduling = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: slotsKey }),
      queryClient.invalidateQueries({ queryKey: scheduleKey }),
      queryClient.invalidateQueries({ queryKey: ['mentor-assigned-slots', uid] }),
      queryClient.invalidateQueries({ queryKey: ['mentor-scheduling-courses', uid] }),
      queryClient.invalidateQueries({ queryKey: ['mentor-scheduling-cohorts', uid] }),
      queryClient.invalidateQueries({ queryKey: ['mentor-scheduling-invitations', uid] }),
      queryClient.invalidateQueries({ queryKey: ['mentor-work-schedule-courses', uid] }),
      queryClient.invalidateQueries({ queryKey: ['mentor-work-schedule-cohorts', uid] }),
    ]);
  };

  return {
    uid,
    scheduleKey,
    slotsKey,
    scheduleQuery,
    availabilityQuery,
    cohortsQuery,
    coursesQuery,
    invitationsQuery,
    calendarQuery,
    slots,
    cohorts,
    cohortSessions,
    workScheduleSessions,
    externalBusyEvents,
    policy,
    invalidateScheduling,
    createAvailability: createMyAvailabilitySlots,
    createAvailabilityBatch: createMyAvailabilityBatch,
    movePendingSlot: ({ slot, startUtcIso, endUtcIso }) =>
      movePendingAvailabilitySlot({
        slot,
        targetStartUtcIso: startUtcIso,
        targetEndUtcIso: endUtcIso,
        restMinutes: policy.restMinutes,
      }),
    deletePendingSlot: deleteMyAvailabilitySlot,
    requestCancelSlot: (slotId, reason) => requestCancelAvailabilitySlots([slotId], reason),
    requestChangeSlot: (slotId, reason) => requestChangeAvailabilitySlot(slotId, reason),
  };
}
