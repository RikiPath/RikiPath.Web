import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  BookOpen,
  CalendarCheck,
  Check,
  ChevronDown,
  ClipboardCheck,
  Copy,
  Circle,
  CircleStop,
  FileText,
  Hand,
  Layers,
  Loader2,
  LogOut,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  PhoneOff,
  Radio,
  ScreenShare,
  ScreenShareOff,
  Send,
  Shield,
  Users,
  Video,
  VideoOff,
  Wifi,
} from 'lucide-react';
import { useAuth } from '@/app/auth/authContext.js';
import { useLocale } from '@/locales/locale.js';
import { useWebRtcMeeting } from '@/features/meetings/hooks/useWebRtcMeeting.js';
import { useMeetingRecording } from '@/features/meetings/hooks/useMeetingRecording.js';
import { checkRoomAccess, getRoomAttendance, getRoomPresence } from '@/features/mentor/api/mentorProfileApi.js';
import { describeApiError } from '@/api/apiErrors.js';
import { Badge, Banner, Button, ContextualErrorState, Field, Modal, ProgressBar, SakuraLoader, Textarea, notify } from '@/components/ui';
import { coursePost, getCohorts, getSessionRecording } from '@/features/cohorts/api/cohortApi.js';
import CohortSessionLessons from '@/features/cohorts/components/CohortSessionLessons.jsx';
import { publishAttendanceSignal, subscribeAttendanceSignals } from '@/features/cohorts/utils/attendanceSync.js';
import { invalidateSidebarCounters } from '@/features/sidebar-counters/api/sidebarCountersApi.js';
import { queryClient } from '@/api/queryClient.js';
import { SpotArt } from '@/assets/illustrations/SpotArt.jsx';
import BrandMark from '@/components/brand/BrandMark.jsx';

const ROOM_GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SESSION_CHANGE_KEYS = [
  ['learner-cohort-workspace'], ['learner-courses-summary'], ['mentor-cohorts'],
  ['mentor-overview-cohorts'], ['workspace-calendar', 'courses'],
  ['workspace-calendar', 'mentor-cohorts'], ['session-detail-capability'],
];

function refreshClassSessionData() {
  for (const queryKey of SESSION_CHANGE_KEYS) {
    void queryClient.invalidateQueries({ queryKey, refetchType: 'active' });
  }
}

const ROLE_LABELS = {
  mentor: 'Giáo viên',
  consultant: 'Giáo viên',
  learner: 'Học viên',
  admin: 'Quản trị viên',
  contentauthor: 'Quản lý nội dung',
};

function roleLabel(role, tr) {
  const key = String(role || 'learner').toLowerCase();
  return tr(ROLE_LABELS[key] || 'Học viên');
}

function VideoTile({ stream, muted = false, mirrored = false, contain = false, className = '' }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.srcObject = stream || null;
    if (stream) el.play?.().catch(() => {});
  }, [stream]);

  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted={muted}
      className={`${contain ? 'object-contain' : 'object-cover'} ${mirrored ? 'scale-x-[-1]' : ''} ${className}`}
    />
  );
}

function ParticipantTile({
  name,
  role,
  stream,
  isCamOn,
  isMicOn,
  isHandRaised,
  isSelf = false,
  compact = false,
  onMuteParticipant,
  connectionId,
  canMute = false,
}) {
  const { tr } = useLocale();
  const showVideo = Boolean(stream && isCamOn);
  const isMentor = String(role || '').toLowerCase() === 'mentor';

  return (
    <div className="group relative flex h-full w-full items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-[#1E171A] shadow-md">
      {stream && (
        <VideoTile
          stream={stream}
          muted={isSelf}
          mirrored={isSelf}
          className={showVideo ? 'h-full w-full' : 'pointer-events-none absolute inset-0 h-full w-full opacity-0'}
        />
      )}

      {!showVideo && (
        <div className="flex flex-col items-center justify-center gap-2 p-3 text-center">
          <div
            className={`${compact ? 'h-10 w-10 text-sm' : 'h-20 w-20 text-2xl'} flex items-center justify-center rounded-full border-2 border-white/20 bg-gradient-to-tr ${
              isMentor ? 'from-rp-brand to-rp-brand-strong' : 'from-slate-600 to-slate-700'
            } font-bold text-white shadow-xl`}
          >
            {name ? name.charAt(0).toUpperCase() : 'U'}
          </div>
          {!compact && (
            <div>
              <h3 className="flex items-center justify-center gap-1.5 text-sm font-bold text-white">
                {name}
                {isMentor && <Shield aria-hidden="true" className="h-3.5 w-3.5 fill-amber-400/20 text-amber-400" />}
              </h3>
              <p className="text-[11px] text-white/50">{tr('Camera đã tắt')}</p>
            </div>
          )}
        </div>
      )}

      <div className="absolute right-2.5 bottom-2.5 left-2.5 flex items-center justify-between gap-2 rounded-xl bg-black/60 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-md">
        <div className="flex min-w-0 items-center gap-1.5">
          {!isMicOn ? <MicOff className="h-3.5 w-3.5 shrink-0 text-rose-400" /> : <Mic className="h-3.5 w-3.5 shrink-0 text-emerald-400" />}
          <span className="max-w-[120px] truncate sm:max-w-[160px]">
            {name} {isSelf && tr('(Bạn)')}
          </span>
          <span
            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
              isMentor ? 'border border-rp-brand/40 bg-rp-brand/30 text-rp-brand-soft' : 'bg-white/10 text-white/75'
            }`}
          >
            {roleLabel(role, tr)}
          </span>
        </div>

        {canMute && !isSelf && isMicOn && onMuteParticipant && (
          <button
            type="button"
            onClick={() => onMuteParticipant(connectionId)}
            className="hidden cursor-pointer items-center gap-1 rounded bg-rose-600/80 px-2 py-0.5 text-[10px] font-bold text-white transition-all hover:bg-rose-600 group-hover:flex"
            title={tr('Tắt mic học viên này')}
          >
            <MicOff className="h-3 w-3" />
            <span>{tr('Tắt Mic')}</span>
          </button>
        )}
      </div>

      {isHandRaised && (
        <div className="absolute top-2.5 right-2.5 flex animate-bounce items-center gap-1 rounded-full bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-white shadow-lg">
          <Hand className="h-3.5 w-3.5 fill-white" />
          {!compact && <span>{tr('Giơ tay')}</span>}
        </div>
      )}
    </div>
  );
}

/**
 * Mentor-only leave control (dark meeting theme): "Rời phòng" (personal disconnect, session continues) and
 * "Kết thúc buổi học" (ends the session for the whole class — always behind a confirmation dialog).
 */
function MentorLeaveMenu({ onLeave, onEnd }) {
  const { tr } = useLocale();
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    const onKey = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1.5 rounded-full bg-gradient-to-r from-rp-brand to-rp-brand-strong px-4 py-2 text-xs font-bold text-white shadow-md shadow-[#D94B68]/25"
      >
        <PhoneOff aria-hidden="true" className="h-3.5 w-3.5" />
        <span>{tr('Rời phòng')}</span>
        <ChevronDown aria-hidden="true" className="rp-disclosure-chevron h-3.5 w-3.5" data-open={open ? 'true' : 'false'} />
      </button>
      <div
        role="menu"
        aria-label={tr('Thao tác rời phòng')}
        data-open={open ? 'true' : 'false'}
        inert={!open || undefined}
        className="rp-meeting-menu absolute top-full right-0 z-40 mt-2 w-72 overflow-hidden rounded-2xl border border-white/10 bg-[#211A1D] p-1.5 text-left shadow-[0_18px_48px_-18px_rgba(0,0,0,0.7)]"
      >
        <button
          type="button"
          role="menuitem"
          onClick={() => { setOpen(false); onLeave(); }}
          className="flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors duration-150 hover:bg-white/[0.06] focus-visible:bg-white/[0.06] focus-visible:outline-none"
        >
          <LogOut aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-white/70" />
          <span className="min-w-0">
            <span className="block text-[13px] font-semibold text-white">{tr('Rời phòng')}</span>
            <span className="block text-[11.5px] text-white/55">{tr('Buổi học vẫn tiếp tục.')}</span>
          </span>
        </button>
        <div aria-hidden="true" className="mx-2 my-1 h-px bg-white/10" />
        <button
          type="button"
          role="menuitem"
          onClick={() => { setOpen(false); onEnd(); }}
          className="flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors duration-150 hover:bg-rp-brand/15 focus-visible:bg-rp-brand/15 focus-visible:outline-none"
        >
          <CalendarCheck aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-rp-brand-soft" />
          <span className="min-w-0">
            <span className="block text-[13px] font-semibold text-rp-brand-soft">{tr('Kết thúc buổi học')}</span>
            <span className="block text-[11.5px] text-white/55">{tr('Kết thúc phòng học cho tất cả thành viên.')}</span>
          </span>
        </button>
      </div>
    </div>
  );
}

/**
 * Confirmation before ending a class session (never ends on the first click). Reads the official attendance
 * state from the Backend: complete → Sakura confirmation with a short summary; missing results → amber reminder
 * with "Điểm danh ngay" (opens Attendance Mode in a new tab so the meeting connection survives).
 */
function EndSessionDialog({ open, onClose, cohortId, sessionId, sessionNumber, ending, onConfirm, onAttendNow }) {
  const { tr, trf } = useLocale();
  const summaryQuery = useQuery({
    queryKey: ['meeting-end-summary', cohortId, sessionId],
    queryFn: () => getCohorts(),
    enabled: Boolean(open && cohortId && sessionId),
    staleTime: 0,
    retry: false,
  });
  const summary = useMemo(() => {
    const list = Array.isArray(summaryQuery.data) ? summaryQuery.data : [];
    const cohort = list.find((c) => Number(c.id) === Number(cohortId));
    if (!cohort) return null;
    const sessions = (Array.isArray(cohort.sessions) ? cohort.sessions : [])
      .filter((s) => !['Cancelled', 'Rescheduled'].includes(String(s.lifecycleStatus ?? s.status ?? '')))
      .sort((a, b) => Number(a.number) - Number(b.number));
    const current = sessions.find((s) => Number(s.id) === Number(sessionId));
    if (!current) return null;
    const roster = Number(cohort.confirmedEnrolledCount) || 0;
    const pending = Math.max(0, Number(current.pendingAttendanceCount) || 0);
    const completedAfter = sessions.filter((s) => s.status === 'Completed').length + 1;
    const next = sessions.find((s) => Number(s.number) > Number(current.number)
      && (s.status == null || s.status === 'Scheduled'));
    return {
      roster,
      pending,
      marked: Math.max(0, roster - pending),
      completedAfter: Math.min(completedAfter, sessions.length),
      total: sessions.length,
      nextNumber: next ? Number(next.number) : null,
      isLast: !next,
    };
  }, [summaryQuery.data, cohortId, sessionId]);

  const hasPending = Boolean(summary && summary.pending > 0);
  const title = hasPending
    ? tr('Chưa hoàn tất điểm danh')
    : trf('Kết thúc buổi học {0}?', { 0: sessionNumber ?? '' }).trim();
  const TitleIcon = hasPending ? ClipboardCheck : CalendarCheck;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      surface="white"
      title={(
        <span className="inline-flex items-center gap-2">
          <TitleIcon aria-hidden="true" className={hasPending ? 'h-4 w-4 text-rp-warning' : 'h-4 w-4 text-rp-brand'} />
          {title}
        </span>
      )}
      footer={hasPending ? (
        <>
          <Button variant="secondary" disabled={ending} onClick={onAttendNow}>{tr('Điểm danh ngay')}</Button>
          <Button variant="primary" loading={ending} onClick={onConfirm}>{tr('Kết thúc buổi học')}</Button>
        </>
      ) : (
        <>
          <Button variant="secondary" disabled={ending} onClick={onClose}>{tr('Hủy')}</Button>
          <Button variant="primary" loading={ending} disabled={summaryQuery.isFetching && !summary} onClick={onConfirm}>
            {tr('Kết thúc buổi học')}
          </Button>
        </>
      )}
    >
      {summaryQuery.isFetching && !summary ? (
        <p className="m-0 text-sm text-rp-text-muted">{tr('Đang tải thông tin buổi học…')}</p>
      ) : hasPending ? (
        <p className="m-0 text-sm leading-relaxed text-rp-text-2">
          {trf('Buổi học còn {0} học viên chưa được điểm danh. Bạn có thể điểm danh ngay hoặc bổ sung kết quả sau khi kết thúc buổi học.', { 0: summary.pending })}
          <span className="mt-2 block text-[12.5px] text-rp-text-muted">
            {tr('Chọn Điểm danh ngay: danh sách điểm danh mở trong tab mới và buổi học sẽ tự động kết thúc sau khi bạn hoàn tất điểm danh.')}
          </span>
        </p>
      ) : (
        <div className="space-y-3">
          <p className="m-0 text-sm leading-relaxed text-rp-text-2">
            {summary?.isLast
              ? tr('Phòng học sẽ đóng đối với tất cả thành viên. Kết quả điểm danh sẽ được chốt và khóa học sẽ được hoàn thành.')
              : tr('Phòng học sẽ đóng đối với tất cả thành viên. Kết quả điểm danh sẽ được chốt và buổi học tiếp theo sẽ tự động mở.')}
          </p>
          {summary && (
            <dl className="m-0 space-y-1.5 text-[13px]">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-rp-text-muted">{tr('Đã điểm danh')}</dt>
                <dd className="m-0 font-semibold tabular-nums text-rp-text">{trf('{0}/{1} học viên', { 0: summary.marked, 1: summary.roster })}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-rp-text-muted">{tr('Tiến trình khóa học')}</dt>
                <dd className="m-0 font-semibold tabular-nums text-rp-text">{trf('{0}/{1} buổi', { 0: summary.completedAfter, 1: summary.total })}</dd>
              </div>
              {summary.nextNumber != null && (
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-rp-text-muted">{tr('Buổi học tiếp theo')}</dt>
                  <dd className="m-0 font-semibold tabular-nums text-rp-text">{trf('Buổi {0}', { 0: summary.nextNumber })}</dd>
                </div>
              )}
            </dl>
          )}
        </div>
      )}
    </Modal>
  );
}

function MissingRecordingPolicyDialog({ open, onClose, reason, onReasonChange, ending, onConfirm }) {
  const { tr, trf, fmt } = useLocale();
  return (
    <Modal
      open={open}
      onClose={onClose}
      dismissible={!ending}
      size="md"
      variant="form"
      title="Buổi học chưa được ghi hình"
      footer={(
        <>
          <Button variant="secondary" disabled={ending} onClick={onClose}>{tr('Quay lại buổi học')}</Button>
          <Button variant="primary" loading={ending} disabled={!reason.trim()} onClick={onConfirm}>
            {tr('Vẫn kết thúc')}
          </Button>
        </>
      )}
    >
      <div className="space-y-4">
        <p className="m-0 text-sm leading-relaxed text-rp-text-2">
          {tr('Theo quy định, buổi học cần được ghi hình. Bạn có thể quay lại phòng học để ghi hình hoặc nhập lý do ngắn nếu vẫn muốn kết thúc buổi học.')}
        </p>
        <Field
          label="Lý do không ghi hình"
          required
          hint="Nhập lý do ngắn (tối đa 300 ký tự)."
          counter={trf('{0}/{1} ký tự', { 0: fmt.number(reason.length), 1: fmt.number(300) })}
        >
          {({ id, describedBy, invalid }) => (
            <Textarea
              id={id}
              aria-describedby={describedBy}
              invalid={invalid}
              rows={3}
              maxLength={300}
              value={reason}
              onChange={(event) => onReasonChange(event.target.value)}
              disabled={ending}
            />
          )}
        </Field>
      </div>
    </Modal>
  );
}

/** In-room completion screen after the session officially ended (no disconnect error, no retry, no re-join). */
function SessionEndedScreen({ info, onBack }) {
  const { tr, trf } = useLocale();
  const total = Number(info?.totalSessions) || 0;
  const done = Math.min(total, Number(info?.completedSessions) || 0);
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;
  return (
    <div className="flex flex-1 items-center justify-center p-6">
      <div className="rp-anim-pop w-full max-w-md rounded-2xl border border-white/10 bg-[#1E171A] p-7 text-center shadow-[0_24px_60px_-24px_rgba(0,0,0,0.65)]">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500/15 ring-1 ring-emerald-400/30">
          <CalendarCheck aria-hidden="true" className="h-7 w-7 text-emerald-400" />
        </div>
        <h2 className="mt-4 text-lg font-bold text-white">{tr('Buổi học đã kết thúc')}</h2>
        <p className="mt-1.5 text-sm text-white/65">{tr('Cảm ơn bạn đã tham gia buổi học cùng RikiPath.')}</p>
        {info?.cohortCompleted && (
          <p className="mt-3 text-sm font-semibold text-emerald-300">{tr('Khóa học đã hoàn thành.')}</p>
        )}
        {total > 0 && (
          <div className="mt-5 space-y-1.5 text-left">
            <div className="flex items-center justify-between text-xs text-white/70">
              <span>{tr('Tiến trình khóa học')}</span>
              <span className="font-semibold tabular-nums text-white">{trf('{0}/{1} buổi', { 0: done, 1: total })}</span>
            </div>
            <ProgressBar value={percent} max={100} size="sm" tone={done >= total ? 'success' : 'brand'} label={tr('Tiến trình khóa học')} />
          </div>
        )}
        <Button variant="primary" className="mt-6 w-full" onClick={onBack}>
          {tr('Quay lại lớp học')}
        </Button>
      </div>
    </div>
  );
}

export default function ConsultationRoom() {
  const { roomId: pathRoomId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, hasRole } = useAuth();
  const { tr, trf, fmt } = useLocale();

  const uid = user?.userId ?? user?.id ?? 'anon';
  const requestedRoomId = pathRoomId || searchParams.get('roomId') || '';
  const roomGuid = ROOM_GUID.test(requestedRoomId) ? requestedRoomId : '';
  const accessQuery = useQuery({
    queryKey: ['room-access', uid, roomGuid],
    queryFn: () => checkRoomAccess(roomGuid),
    enabled: Boolean(roomGuid),
    retry: false,
  });
  const roomId = accessQuery.data?.canAccess ? roomGuid : '';
  const presenceQuery = useQuery({
    queryKey: ['room-presence', uid, roomId],
    queryFn: () => getRoomPresence(roomId),
    enabled: Boolean(roomId),
    refetchInterval: 15000,
    retry: false,
  });
  const attendanceQuery = useQuery({
    queryKey: ['room-attendance', uid, roomId],
    queryFn: () => getRoomAttendance(roomId),
    enabled: Boolean(roomId),
    retry: false,
  });
  const checkingRoomAccess = Boolean(roomGuid && accessQuery.isPending);
  // 410 SESSION_ENDED carries the class context of a room whose session has officially ended.
  const accessErrorResult = accessQuery.error?.data?.result ?? accessQuery.error?.response?.data?.result ?? null;
  const [endDialogOpen, setEndDialogOpen] = useState(false);
  const [ending, setEnding] = useState(false);
  const endingRef = useRef(false);
  const [missingRecordingPolicyOpen, setMissingRecordingPolicyOpen] = useState(false);
  const [missingRecordingReason, setMissingRecordingReason] = useState('');
  const [policyFromIntent, setPolicyFromIntent] = useState(false);
  const endPolicyCheckRef = useRef(false);
  const [showRecordingReminder, setShowRecordingReminder] = useState(false);
  const recordingReminderSessionRef = useRef(new Set());
  const recordingStatusRef = useRef('idle');
  const recordingStateRef = useRef(false);
  const accessMessage = !roomGuid
    ? 'Liên kết phòng học không hợp lệ. Vui lòng mở lại từ lớp học của bạn.'
    : accessQuery.isPending
      ? ''
      : accessQuery.isError
        ? describeApiError(accessQuery.error).message
        : (accessQuery.data && !accessQuery.data.canAccess ? (accessQuery.data.reason || 'Bạn chưa được vào phòng này.') : '');

  const currentUser = {
    id: user?.userId ?? user?.id ?? 'user-anon',
    name: user?.fullName || user?.name || (user?.email ? user.email.split('@')[0] : tr('Thành viên')),
    role: user?.primaryRole || (user?.roles && user.roles[0]) || 'Learner',
  };

  const {
    connectionStatus,
    localStream,
    screenStream,
    peers,
    isMicOn,
    isCamOn,
    isScreenSharing,
    isHandRaised,
    chatMessages,
    error,
    roomInfo,
    sessionEnded,
    isRecording,
    setRecordingState,
    closeForSessionEnd,
    toggleMic,
    toggleCam,
    toggleScreenShare,
    toggleHandRaise,
    sendChatMessage,
    muteParticipant,
  } = useWebRtcMeeting(roomId, currentUser);

  const recordingAudioStreams = useMemo(
    () => [localStream, ...peers.map((peer) => peer.stream)].filter(Boolean),
    [localStream, peers],
  );
  const recording = useMeetingRecording({
    enabled: String(currentUser.role || '').toLowerCase() === 'mentor' && Boolean(roomInfo?.sessionId) && !sessionEnded,
    sessionId: roomInfo?.sessionId,
    sessionEnded: Boolean(sessionEnded),
    connectionStatus,
    audioStreams: recordingAudioStreams,
    onRecordingStateChange: setRecordingState,
  });

  const stageRef = useRef(null);
  const chatBottomRef = useRef(null);

  const [activeTab, setActiveTab] = useState('chat');
  const [inputMessage, setInputMessage] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [layoutMode, setLayoutMode] = useState('grid');
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [sharedNotes, setSharedNotes] = useState('');

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages]);

  const leaveDestination = hasRole('Admin')
    ? '/admin/study-courses/'
    : hasRole('Mentor')
      ? '/mentor-study-courses/'
      : '/my-courses/';

  const handleSendMessage = (e) => {
    e.preventDefault();
    if (!inputMessage.trim()) return;
    sendChatMessage(inputMessage.trim());
    setInputMessage('');
  };

  async function startRoomRecording() {
    const started = await recording.startRecording();
    if (started) setShowRecordingReminder(false);
  }

  const handleCopyInviteLink = async () => {
    if (!roomId) return;
    const inviteUrl = `${window.location.origin}/meeting-room/${encodeURIComponent(roomId)}`;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedLink(true);
      notify.success('Đã sao chép liên kết phòng học.', '', { key: 'meeting-copy-link' });
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      notify.warning('Trình duyệt chưa cấp quyền sao chép tự động.', inviteUrl, { key: 'meeting-copy-link-err' });
    }
  };

  const toggleFullScreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const presentingPeer = peers.find((p) => p.screenStream);
  const remoteScreenStream = presentingPeer?.screenStream;
  const presenterName = presentingPeer?.name || tr('Thành viên');

  const isPresentingRemote = Boolean(remoteScreenStream);
  const isPresentingSelf = Boolean(isScreenSharing && screenStream);
  const presenting = isPresentingRemote || isPresentingSelf;

  const isUserMentor = String(currentUser.role || '').toLowerCase() === 'mentor';
  const totalParticipantsCount = peers.length + 1;

  // Class context: live join response first, then the access response of an ended room (direct visit / refresh).
  const endedAccess = accessErrorResult?.sessionEnded ? accessErrorResult : null;
  const classLabel = roomInfo?.className || endedAccess?.className || '';
  const sessionNumber = roomInfo?.sessionNumber ?? endedAccess?.sessionNumber ?? null;
  const classContext = classLabel
    ? `${classLabel}${sessionNumber != null ? ` · ${trf('Buổi {0}', { 0: sessionNumber })}` : ''}`
    : '';
  const returnPath = roomInfo?.returnPath || endedAccess?.returnPath || leaveDestination;
  const isClassSession = Boolean(roomId && roomInfo?.cohortId && roomInfo?.sessionId);
  const refreshedLessonsForRoom = useRef('');
  useEffect(() => {
    if (isUserMentor || !isClassSession || !peers.some((peer) => String(peer.role || '').toLowerCase() === 'mentor')) return;
    const key = `${roomInfo.cohortId}:${roomInfo.sessionId}`;
    if (refreshedLessonsForRoom.current === key) return;
    refreshedLessonsForRoom.current = key;
    void queryClient.invalidateQueries({ queryKey: ['cohort-session-lessons', roomInfo.cohortId, roomInfo.sessionId] });
  }, [isUserMentor, isClassSession, peers, roomInfo?.cohortId, roomInfo?.sessionId]);
  const canEndSession = isUserMentor && isClassSession && !sessionEnded;
  // Completion screen is Learner-only (official end). Mentors are sent back to the class overview instead.
  const showEndedScreen = !isUserMentor && Boolean(sessionEnded || endedAccess);
  const endedInfo = sessionEnded
    ? {
      completedSessions: sessionEnded.completedSessions ?? roomInfo?.completedSessions,
      totalSessions: sessionEnded.totalSessions ?? roomInfo?.totalSessions,
      cohortCompleted: Boolean(sessionEnded.cohortCompleted),
    }
    : endedAccess;

  useEffect(() => {
    const previous = document.title;
    document.title = tr('Phòng học RikiPath');
    return () => { document.title = previous; };
  }, [tr]);

  const statusMap = {
    connected: { icon: Wifi, color: 'text-emerald-400', label: 'Đã kết nối' },
    connecting: { icon: Radio, color: 'text-amber-400 animate-pulse', label: 'Đang kết nối…' },
    reconnecting: { icon: Radio, color: 'text-amber-400 animate-pulse', label: 'Đang kết nối lại…' },
    error: { icon: Wifi, color: 'text-rose-400', label: 'Không vào được phòng' },
    disconnected: { icon: Wifi, color: 'text-rose-400', label: 'Mất kết nối' },
    ended: { icon: CalendarCheck, color: 'text-emerald-400', label: 'Buổi học đã kết thúc' },
  };
  const status = showEndedScreen ? statusMap.ended : (statusMap[connectionStatus] || statusMap.connecting);
  const StatusIcon = status.icon;
  const recordingDurationLabel = [
    fmt.number(Math.floor(recording.elapsedSeconds / 60), { minimumIntegerDigits: 2 }),
    fmt.number(recording.elapsedSeconds % 60, { minimumIntegerDigits: 2 }),
  ].join(':');
  const recordingActionLabel = recording.status === 'recording'
    ? 'Dừng ghi hình'
    : recording.status === 'uploading'
      ? 'Đang tải bản ghi lên…'
      : recording.status === 'starting'
        ? 'Đang chuẩn bị ghi hình…'
        : 'Bắt đầu ghi hình';

  const isBlocked = !checkingRoomAccess && Boolean(accessMessage) && !endedAccess;

  // ---------------------------------------------------------------- Leave / exit navigation
  // "Rời phòng" (both roles): personal disconnect only. Media + hub are cleaned up on unmount. Go back to the page the
  // user came from when it is an in-app history entry; direct URL / new tab falls back to the class overview by role.
  async function leaveRoom() {
    await recording.stopRecording();
    const idx = typeof window !== 'undefined' ? window.history.state?.idx : null;
    if (typeof idx === 'number' && idx > 0) navigate(-1);
    else navigate(returnPath, { replace: true });
  }

  const mentorExitRef = useRef(false);
  // Mentor never sees the completion screen: after the Backend confirmed the end, go straight to the class overview
  // (replace, so Back cannot return to the closed room) and refresh dependent data in every open tab.
  function exitMentorToOverview(message, sessionRef) {
    if (mentorExitRef.current) return;
    mentorExitRef.current = true;
    const cohortId = sessionRef?.cohortId ?? roomInfo?.cohortId;
    const sessionId = sessionRef?.sessionId ?? roomInfo?.sessionId;
    if (cohortId && sessionId) publishAttendanceSignal({ type: 'session-ended', cohortId, sessionId });
    refreshClassSessionData();
    void invalidateSidebarCounters(queryClient);
    if (message) notify.success(message, '', { key: 'class-session-ended' });
    navigate(cohortId ? `/mentor-study-courses/${cohortId}/?section=overview` : returnPath, { replace: true });
  }

  function endedMessage(result) {
    const ended = result?.sessionNumber ?? sessionNumber;
    if (result?.cohortCompleted) return tr('Khóa học đã hoàn thành.');
    if (result?.nextSessionNumber != null) {
      return trf('Buổi học {0} đã kết thúc. Buổi học {1} đã được mở.', { 0: ended, 1: result.nextSessionNumber });
    }
    return trf('Đã kết thúc buổi học {0}.', { 0: ended });
  }

  async function beginEndSession({ fromIntent = false } = {}) {
    if (!roomInfo?.cohortId || !roomInfo?.sessionId || endingRef.current || endPolicyCheckRef.current) return;
    endPolicyCheckRef.current = true;
    setShowRecordingReminder(false);
    const toastKey = `session-recording-policy-${roomInfo.sessionId}`;
    notify.loading(tr('Đang kiểm tra bản ghi buổi học…'), '', { key: toastKey });
    try {
      await recording.stopRecording();
      const savedRecording = await getSessionRecording(roomInfo.sessionId);
      const hasRecording = Boolean(savedRecording?.recordingKey || savedRecording?.recordingUrl);
      if (savedRecording && !hasRecording) throw new Error('RECORDING_METADATA_INVALID');
      notify.dismiss(toastKey);
      if (hasRecording) {
        if (fromIntent) await confirmEndSession({ fromIntent: true });
        else setEndDialogOpen(true);
        return;
      }
      setMissingRecordingReason('');
      setPolicyFromIntent(fromIntent);
      setEndDialogOpen(false);
      setMissingRecordingPolicyOpen(true);
    } catch (error) {
      notify.apiError(error, tr('Chưa kiểm tra được bản ghi buổi học.'), { key: toastKey });
    } finally {
      endPolicyCheckRef.current = false;
    }
  }

  // Session ended elsewhere (broadcast while the mentor is in the room) → overview, never the completion screen.
  useEffect(() => {
    if (!isUserMentor || !sessionEnded || mentorExitRef.current) return;
    exitMentorToOverview(tr('Buổi học đã kết thúc.'));
  });
  // Mentor opening the URL of an already-finished session → short notice and back to the class.
  useEffect(() => {
    if (!isUserMentor || !endedAccess || mentorExitRef.current) return;
    mentorExitRef.current = true;
    notify.info(tr('Buổi học này đã kết thúc.'), '', { key: 'class-session-ended' });
    navigate(endedAccess.returnPath || leaveDestination, { replace: true });
  });
  // Learner received the official end: refresh workspace / calendar / progress data behind the completion screen.
  const learnerRefreshRef = useRef(false);
  useEffect(() => {
    if (isUserMentor || !sessionEnded || learnerRefreshRef.current) return;
    learnerRefreshRef.current = true;
    refreshClassSessionData();
  });

  // ---------------------------------------------------------------- End session
  async function confirmEndSession({ fromIntent = false, missingRecordingReason: reason = '' } = {}) {
    if (endingRef.current || !roomInfo?.cohortId || !roomInfo?.sessionId) return;
    endingRef.current = true;
    setEnding(true);
    const ref = { cohortId: roomInfo.cohortId, sessionId: roomInfo.sessionId };
    try {
      await recording.stopRecording();
      const result = await coursePost(
        `/cohorts/${ref.cohortId}/sessions/${ref.sessionId}/end`,
        reason.trim() ? { missingRecordingReason: reason.trim() } : {},
      );
      setEndDialogOpen(false);
      setMissingRecordingPolicyOpen(false);
      setMissingRecordingReason('');
      setEndIntent(null);
      // Stop media/peers first (same teardown as the SessionEnded broadcast), then leave for the overview.
      closeForSessionEnd({
        completedSessions: result?.completedSessions,
        totalSessions: result?.totalSessions,
        cohortCompleted: result?.cohortCompleted,
        nextSessionNumber: result?.nextSessionNumber,
      });
      exitMentorToOverview(endedMessage(result), ref);
    } catch (err) {
      // No success toast and no navigation unless the Backend confirmed the end.
      notify.apiError(err, tr('Chưa kết thúc được buổi học.'));
      if (fromIntent) setEndIntent((cur) => (cur ? { ...cur, error: true } : cur));
    } finally {
      endingRef.current = false;
      setEnding(false);
    }
  }

  // ---------------------------------------------------------------- "Điểm danh ngay" → end after attendance
  // In-memory only (never localStorage): the intent dies with this tab, on cancel, or after 30 minutes.
  const [endIntent, setEndIntent] = useState(null);
  const endIntentRef = useRef(null);
  useEffect(() => { endIntentRef.current = endIntent; }, [endIntent]);
  const verifyingRef = useRef(false);
  const endUiBusyRef = useRef(false);
  useEffect(() => {
    recordingStatusRef.current = recording.status;
    recordingStateRef.current = isRecording;
    endUiBusyRef.current = Boolean(endDialogOpen || missingRecordingPolicyOpen || endIntent);
  }, [endDialogOpen, endIntent, isRecording, missingRecordingPolicyOpen, recording.status]);

  useEffect(() => {
    const sessionId = roomInfo?.sessionId;
    if (
      !isUserMentor
      || !isClassSession
      || !sessionId
      || sessionEnded
      || connectionStatus !== 'connected'
      || recordingReminderSessionRef.current.has(String(sessionId))
    ) return undefined;
    const sessionKey = String(sessionId);
    setShowRecordingReminder(false);
    const reminderTimer = setTimeout(() => {
      recordingReminderSessionRef.current.add(sessionKey);
      if (
        ['recording', 'starting'].includes(recordingStatusRef.current)
        || recordingStateRef.current
        || endPolicyCheckRef.current
        || endUiBusyRef.current
      ) return;
      setShowRecordingReminder(true);
      notify.warning(
        tr('Theo quy định, buổi học cần được ghi hình. Vui lòng bật ghi hình ngay!'),
        '',
        { key: `session-recording-reminder-${sessionKey}` },
      );
    }, 5000);
    return () => clearTimeout(reminderTimer);
  }, [connectionStatus, isClassSession, isUserMentor, roomInfo?.sessionId, sessionEnded, tr]);

  function attendanceTabUrl() {
    return `/mentor-study-courses/${roomInfo.cohortId}/?section=learners&attendance=1&sessionId=${roomInfo.sessionId}`;
  }

  function openAttendanceTab() {
    if (!roomInfo?.cohortId || !roomInfo?.sessionId) return null;
    // Named target: repeated clicks reuse the same tab instead of opening duplicates. Opened from the click itself.
    const win = window.open(attendanceTabUrl(), `rikipath-attendance-${roomInfo.sessionId}`);
    if (!win) {
      notify.warning(
        tr('Trình duyệt đã chặn mở tab mới.'),
        tr('Hãy cho phép cửa sổ bật lên, sau đó chọn "Mở lại danh sách điểm danh".'),
        { key: 'attendance-tab-blocked' },
      );
    }
    return win;
  }

  function startAttendThenEnd() {
    if (!roomInfo?.cohortId || !roomInfo?.sessionId) return;
    const win = openAttendanceTab();
    setShowRecordingReminder(false);
    setEndDialogOpen(false);
    setEndIntent({
      cohortId: Number(roomInfo.cohortId),
      sessionId: Number(roomInfo.sessionId),
      startedAt: Date.now(),
      blocked: !win,
      checking: false,
      error: false,
    });
  }

  function cancelEndIntent() {
    setEndIntent(null);
    notify.info(tr('Đã hủy kết thúc buổi học. Buổi học vẫn đang mở.'), '', { key: 'end-intent-cancelled' });
  }

  function closeMissingRecordingPolicy() {
    if (ending) return;
    setMissingRecordingPolicyOpen(false);
    setMissingRecordingReason('');
    if (policyFromIntent && endIntentRef.current) cancelEndIntent();
    setPolicyFromIntent(false);
  }

  // Re-verify with the Backend (never trust the other tab's counts). Finalize only when the intent is still valid,
  // the session is still open and no valid learner is left unmarked.
  async function verifyAndFinalize() {
    const intent = endIntentRef.current;
    if (!intent || verifyingRef.current || endingRef.current || endPolicyCheckRef.current || missingRecordingPolicyOpen) return;
    verifyingRef.current = true;
    setEndIntent((cur) => (cur ? { ...cur, checking: true, error: false } : cur));
    try {
      const list = await getCohorts();
      // Cancelled (or replaced) while verifying → do nothing.
      if (!endIntentRef.current || endIntentRef.current.sessionId !== intent.sessionId) return;
      const cohort = (Array.isArray(list) ? list : []).find((c) => Number(c.id) === intent.cohortId);
      const session = cohort?.sessions?.find((s) => Number(s.id) === intent.sessionId);
      if (!session) return;
      const status = session.lifecycleStatus ?? session.status;
      if (status === 'Completed') {
        setEndIntent(null);
        closeForSessionEnd({});
        exitMentorToOverview(tr('Buổi học đã kết thúc.'), intent);
        return;
      }
      if (status !== 'InProgress') return;
      if ((Number(session.pendingAttendanceCount) || 0) > 0) return; // partial save → keep waiting
      verifyingRef.current = false;
      await beginEndSession({ fromIntent: true });
    } catch {
      setEndIntent((cur) => (cur ? { ...cur, error: true } : cur));
    } finally {
      verifyingRef.current = false;
      setEndIntent((cur) => (cur ? { ...cur, checking: false } : cur));
    }
  }
  const verifyRef = useRef(verifyAndFinalize);
  useEffect(() => { verifyRef.current = verifyAndFinalize; });

  const intentSessionId = endIntent?.sessionId ?? null;
  const intentCohortId = endIntent?.cohortId ?? null;
  useEffect(() => {
    if (!intentSessionId) return undefined;
    const unsubscribe = subscribeAttendanceSignals((msg) => {
      if (msg.cohortId !== intentCohortId || msg.sessionId !== intentSessionId) return;
      void verifyRef.current();
    });
    const onFocus = () => void verifyRef.current();
    window.addEventListener('focus', onFocus);
    const expiry = setTimeout(() => {
      setEndIntent(null);
      notify.info(tr('Đã hết thời gian chờ; buổi học vẫn đang mở.'), '', { key: 'end-intent-expired' });
    }, 30 * 60_000);
    return () => {
      unsubscribe();
      window.removeEventListener('focus', onFocus);
      clearTimeout(expiry);
    };
  }, [intentSessionId, intentCohortId, tr]);

  // Leaving the room (or the session ending) always drops the intent: nothing finalizes silently in the background.
  useEffect(() => {
    if (sessionEnded && endIntentRef.current) setEndIntent(null);
  }, [sessionEnded]);

  return (
    <div
      className="flex min-h-dvh flex-col bg-[#120D10] text-white lg:h-dvh lg:overflow-hidden"
      data-page="WebRtcConsultationRoom"
    >
      <header className="z-20 flex h-[72px] shrink-0 items-center justify-between gap-3 border-b border-white/10 bg-[#1A1416] px-4 text-white sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <BrandMark className="h-12 w-[4.25rem]" />
          <div className="flex min-w-0 flex-col">
            <span className="truncate text-sm font-bold text-white">{tr('Phòng học RikiPath')}</span>
            {classContext && (
              <span className="truncate text-[11.5px] font-medium text-white/80">{classContext}</span>
            )}
            <div className="flex items-center gap-1.5 text-[11px] text-white/70">
              <StatusIcon className={`h-3 w-3 shrink-0 ${status.color}`} />
              <span className={status.color}>{tr(status.label)}</span>
              {roomId && !showEndedScreen && connectionStatus === 'connected' && (
                <>
                  <span aria-hidden="true">·</span>
                  {/* One source for the member count: everyone actually connected in this room (peers + you). */}
                  <span className="tabular-nums">{trf('{0} người trong phòng', { 0: totalParticipantsCount })}</span>
                </>
              )}
            </div>
            {!isUserMentor && isClassSession && isRecording && !sessionEnded && (
              <Badge tone="warning" icon={false} size="sm" className="mt-1 w-fit">
                <span aria-hidden="true" className="text-rp-warning">●</span>
                {tr('Buổi học đang được ghi hình')}
              </Badge>
            )}
          </div>
        </div>

        {!showEndedScreen && (
          <div className="flex items-center gap-2 sm:gap-3">
            {roomId && isUserMentor && (
              <button
                onClick={handleCopyInviteLink}
                type="button"
                className="hidden items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3.5 py-2 text-xs font-bold text-white hover:bg-white/20 sm:flex"
              >
                {copiedLink ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    <span className="text-emerald-300">{tr('Đã chép link')}</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-white/80" />
                    <span>{tr('Sao chép link mời')}</span>
                  </>
                )}
              </button>
            )}

            <button
              onClick={toggleFullScreen}
              type="button"
              className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white hover:bg-white/20"
              title={tr('Toàn màn hình')}
            >
              {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>

            {canEndSession ? (
              <MentorLeaveMenu
                onLeave={leaveRoom}
                onEnd={() => void beginEndSession()}
              />
            ) : (
              <button
                onClick={leaveRoom}
                type="button"
                className="flex items-center gap-1.5 rounded-full bg-gradient-to-r from-rp-brand to-rp-brand-strong px-4 py-2 text-xs font-bold text-white shadow-md shadow-[#D94B68]/25"
              >
                <PhoneOff className="h-3.5 w-3.5" />
                <span>{tr('Rời phòng')}</span>
              </button>
            )}
          </div>
        )}
      </header>

      <EndSessionDialog
        open={endDialogOpen}
        onClose={() => !ending && setEndDialogOpen(false)}
        cohortId={roomInfo?.cohortId}
        sessionId={roomInfo?.sessionId}
        sessionNumber={sessionNumber}
        ending={ending}
        onConfirm={() => void confirmEndSession()}
        onAttendNow={startAttendThenEnd}
      />
      <MissingRecordingPolicyDialog
        open={missingRecordingPolicyOpen}
        onClose={closeMissingRecordingPolicy}
        reason={missingRecordingReason}
        onReasonChange={setMissingRecordingReason}
        ending={ending}
        onConfirm={() => void confirmEndSession({
          fromIntent: policyFromIntent,
          missingRecordingReason,
        })}
      />
      {checkingRoomAccess ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <SakuraLoader
            variant="section"
            tone="light"
            context="meeting"
            label={tr('Đang kiểm tra quyền vào phòng học')}
            delay={120}
          />
        </div>
      ) : showEndedScreen ? (
        <SessionEndedScreen info={endedInfo} onBack={() => navigate(returnPath, { replace: true })} />
      ) : isBlocked ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <div className="w-full max-w-md rounded-2xl border border-rp-line bg-rp-surface p-6 text-rp-text shadow-rp-pop">
            <ContextualErrorState
              error={accessQuery.isError ? accessQuery.error : undefined}
              title={tr('Không thể vào phòng học')}
              message={accessMessage}
              onRetry={roomGuid && accessQuery.isError ? () => accessQuery.refetch() : undefined}
              retrying={accessQuery.isFetching}
              action={(
                <Button variant="primary" size="sm" onClick={() => navigate(leaveDestination)}>
                  {tr('Quay lại lớp học')}
                </Button>
              )}
            />
          </div>
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[1fr_360px] lg:overflow-hidden">
          {/* KHU VỰC VIDEO */}
          <section className="relative flex min-h-[420px] flex-col justify-between overflow-hidden bg-[#161013] p-3 sm:p-4 lg:min-h-0">
            {isUserMentor && showRecordingReminder && !sessionEnded && (
              <div className="absolute inset-x-4 top-4 z-30 mx-auto max-w-[500px]">
                <Banner
                  tone="warning"
                  title="Theo quy định, buổi học cần được ghi hình. Vui lòng bật ghi hình ngay!"
                  className="bg-rp-warning-bg"
                  actions={(
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={connectionStatus !== 'connected' || recording.status !== 'idle'}
                      onClick={() => void startRoomRecording()}
                    >
                      {tr('Ghi hình ngay')}
                    </Button>
                  )}
                  onDismiss={() => setShowRecordingReminder(false)}
                />
              </div>
            )}
            {isUserMentor && endIntent && (
              // Mentor-only, non-blocking: the room keeps running (media, learners) while attendance is completed in
              // the other tab. Finalization happens only after the Backend confirms every valid learner is marked.
              <div className="pointer-events-none absolute inset-x-0 top-4 z-30 flex justify-center px-4">
                <div
                  role="status"
                  aria-live="polite"
                  className="rp-anim-pop pointer-events-auto w-full max-w-[460px] rounded-2xl border border-white/10 bg-[#211A1D]/95 p-4 text-left shadow-[0_18px_48px_-18px_rgba(0,0,0,0.7)] backdrop-blur-md"
                >
                  <div className="flex items-start gap-3">
                    <Loader2 aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-rp-brand-soft motion-reduce:animate-none" />
                    <div className="min-w-0">
                      <p className="m-0 text-[13.5px] font-semibold text-white">{tr('Đang chờ hoàn tất điểm danh')}</p>
                      <p className="m-0 mt-1 text-[12px] leading-relaxed text-white/65">
                        {tr('Danh sách điểm danh đã được mở trong tab mới. Buổi học sẽ tự động kết thúc sau khi bạn hoàn tất điểm danh.')}
                      </p>
                      <p className={`m-0 mt-1.5 text-[11.5px] ${endIntent.error ? 'text-amber-300' : 'text-white/45'}`}>
                        {endIntent.error
                          ? tr('Chưa đồng bộ được với hệ thống. Hãy thử lại.')
                          : endIntent.checking || ending
                            ? tr('Đang đồng bộ…')
                            : endIntent.blocked
                              ? tr('Tab điểm danh chưa mở được — chọn "Mở lại danh sách điểm danh".')
                              : tr('Đang chờ đồng bộ')}
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap justify-end gap-2">
                    {endIntent.error && (
                      <button
                        type="button"
                        onClick={() => void verifyAndFinalize()}
                        className="rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-white/20"
                      >
                        {tr('Thử lại')}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const win = openAttendanceTab();
                        if (win) setEndIntent((cur) => (cur ? { ...cur, blocked: false } : cur));
                      }}
                      className="rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-white/20"
                    >
                      {tr('Mở lại danh sách điểm danh')}
                    </button>
                    <button
                      type="button"
                      disabled={ending}
                      onClick={cancelEndIntent}
                      className="rounded-full border border-rp-brand/40 bg-rp-brand/15 px-3 py-1.5 text-[12px] font-semibold text-rp-brand-soft hover:bg-rp-brand/25 disabled:opacity-50"
                    >
                      {tr('Hủy kết thúc buổi học')}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {roomId && error && (
              <div className="absolute top-4 right-4 left-4 z-30 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/20 p-3 text-xs font-medium text-amber-200 backdrop-blur-md">
                <span>{error}</span>
              </div>
            )}

            <div
              ref={stageRef}
              className="relative min-h-0 flex-1 overflow-hidden rounded-2xl border border-white/10 bg-[#241C20] p-2"
            >
              {presenting ? (
                <div className="flex h-full w-full flex-col gap-3 bg-black/40 p-2 md:flex-row">
                  <div className="relative flex min-h-0 min-w-0 flex-1 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-black">
                    {isPresentingRemote ? (
                      <>
                        <VideoTile stream={remoteScreenStream} contain className="h-full w-full" />
                        <div className="absolute top-3 left-3 flex items-center gap-2 rounded-full border border-white/10 bg-black/60 px-3 py-1 text-xs font-semibold backdrop-blur-md">
                          <ScreenShare className="h-3.5 w-3.5 text-rp-brand" />
                          <span>{presenterName} {tr('đang trình bày')}</span>
                        </div>
                      </>
                    ) : isPresentingSelf ? (
                      <>
                        <VideoTile stream={screenStream} contain className="h-full w-full" />
                        <div className="absolute top-3 left-3 flex items-center gap-2 rounded-full border border-white/10 bg-black/60 px-3 py-1 text-xs font-semibold backdrop-blur-md">
                          <ScreenShare className="h-3.5 w-3.5 animate-pulse text-emerald-400" />
                          <span className="text-emerald-300">{tr('Bạn đang chia sẻ màn hình')}</span>
                        </div>
                        <button
                          type="button"
                          onClick={toggleScreenShare}
                          className="absolute top-3 right-3 flex cursor-pointer items-center gap-1.5 rounded-xl bg-rp-brand-strong/90 px-3 py-1.5 text-xs font-bold text-white shadow-lg backdrop-blur-md hover:bg-rp-brand-strong"
                        >
                          <ScreenShareOff className="h-3.5 w-3.5" />
                          {tr('Dừng chia sẻ')}
                        </button>
                      </>
                    ) : null}
                  </div>

                  <div className="flex h-32 shrink-0 gap-2 overflow-x-auto pr-1 md:h-full md:w-64 md:flex-col md:overflow-y-auto">
                    <ParticipantTile
                      name={currentUser.name}
                      role={currentUser.role}
                      stream={localStream}
                      isCamOn={isCamOn}
                      isMicOn={isMicOn}
                      isHandRaised={isHandRaised}
                      isSelf
                      compact
                    />
                    {peers.map((peer) => (
                      <ParticipantTile
                        key={peer.connectionId}
                        connectionId={peer.connectionId}
                        name={peer.name}
                        role={peer.role}
                        stream={peer.stream}
                        isCamOn={peer.media?.isCamOn}
                        isMicOn={peer.media?.isMicOn}
                        isHandRaised={peer.isHandRaised}
                        onMuteParticipant={muteParticipant}
                        canMute={isUserMentor}
                        compact
                      />
                    ))}
                  </div>
                </div>
              ) : layoutMode === 'grid' ? (
                <div
                  className={`grid h-full w-full gap-2.5 p-1 ${
                    totalParticipantsCount <= 2
                      ? 'grid-cols-1 sm:grid-cols-2'
                      : totalParticipantsCount <= 4
                        ? 'grid-cols-2'
                        : 'grid-cols-2 lg:grid-cols-3'
                  }`}
                >
                  <ParticipantTile
                    name={currentUser.name}
                    role={currentUser.role}
                    stream={localStream}
                    isCamOn={isCamOn}
                    isMicOn={isMicOn}
                    isHandRaised={isHandRaised}
                    isSelf
                  />
                  {peers.map((peer) => (
                    <ParticipantTile
                      key={peer.connectionId}
                      connectionId={peer.connectionId}
                      name={peer.name}
                      role={peer.role}
                      stream={peer.stream}
                      isCamOn={peer.media?.isCamOn}
                      isMicOn={peer.media?.isMicOn}
                      isHandRaised={peer.isHandRaised}
                      onMuteParticipant={muteParticipant}
                      canMute={isUserMentor}
                    />
                  ))}
                </div>
              ) : (
                <div className="relative h-full w-full">
                  {peers.length > 0 ? (
                    <ParticipantTile
                      connectionId={peers[0].connectionId}
                      name={peers[0].name}
                      role={peers[0].role}
                      stream={peers[0].stream}
                      isCamOn={peers[0].media?.isCamOn}
                      isMicOn={peers[0].media?.isMicOn}
                      isHandRaised={peers[0].isHandRaised}
                      onMuteParticipant={muteParticipant}
                      canMute={isUserMentor}
                    />
                  ) : (
                    <ParticipantTile
                      name={currentUser.name}
                      role={currentUser.role}
                      stream={localStream}
                      isCamOn={isCamOn}
                      isMicOn={isMicOn}
                      isHandRaised={isHandRaised}
                      isSelf
                    />
                  )}
                  <div className="absolute right-4 bottom-4 z-10 h-32 w-48 overflow-hidden rounded-xl border border-white/20 shadow-2xl">
                    <ParticipantTile
                      name={currentUser.name}
                      role={currentUser.role}
                      stream={localStream}
                      isCamOn={isCamOn}
                      isMicOn={isMicOn}
                      isHandRaised={isHandRaised}
                      isSelf
                      compact
                    />
                  </div>
                </div>
              )}
            </div>

            {/* CONTROL BAR */}
            <div className="mt-3 flex items-center justify-center gap-2 self-center rounded-2xl border border-white/10 bg-[#1A1416]/90 px-4 py-2 shadow-xl backdrop-blur-xl sm:gap-3">
              <button
                onClick={toggleMic}
                type="button"
                className={`cursor-pointer rounded-xl p-3 transition-all ${
                  isMicOn ? 'bg-white/10 text-white hover:bg-white/20' : 'bg-rose-500 text-white shadow-md shadow-rose-500/30 hover:bg-rose-600'
                }`}
                title={isMicOn ? tr('Tắt Micro') : tr('Bật Micro')}
              >
                {isMicOn ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
              </button>

              <button
                onClick={toggleCam}
                type="button"
                className={`cursor-pointer rounded-xl p-3 transition-all ${
                  isCamOn ? 'bg-white/10 text-white hover:bg-white/20' : 'bg-rose-500 text-white shadow-md shadow-rose-500/30 hover:bg-rose-600'
                }`}
                title={isCamOn ? tr('Tắt Camera') : tr('Bật Camera')}
              >
                {isCamOn ? <Video className="h-5 w-5" /> : <VideoOff className="h-5 w-5" />}
              </button>

              <button
                type="button"
                onClick={toggleScreenShare}
                className={`cursor-pointer rounded-xl p-3 transition-all ${
                  isScreenSharing ? 'bg-rp-brand-pressed text-white shadow-md shadow-[#E05A7A]/30' : 'bg-white/10 text-white hover:bg-white/20'
                }`}
                title={isScreenSharing ? tr('Dừng chia sẻ màn hình') : tr('Chia sẻ màn hình')}
              >
                {isScreenSharing ? <ScreenShareOff className="h-5 w-5" /> : <ScreenShare className="h-5 w-5" />}
              </button>

              <button
                type="button"
                onClick={toggleHandRaise}
                className={`cursor-pointer rounded-xl p-3 transition-all ${
                  isHandRaised ? 'bg-amber-500 text-white shadow-md shadow-amber-500/30' : 'bg-white/10 text-white hover:bg-white/20'
                }`}
                title={isHandRaised ? tr('Hạ tay') : tr('Giơ tay phát biểu')}
              >
                <Hand className="h-5 w-5" />
              </button>

              {isUserMentor && isClassSession && !sessionEnded && (
                <>
                  <div className="mx-1 h-6 w-px bg-white/15" />
                  <button
                    type="button"
                    disabled={connectionStatus !== 'connected' || recording.status === 'starting' || recording.status === 'uploading'}
                    onClick={() => {
                      if (recording.status === 'recording') void recording.stopRecording();
                      else void startRoomRecording();
                    }}
                    aria-label={tr(recordingActionLabel)}
                    aria-pressed={recording.status === 'recording'}
                    title={tr(recordingActionLabel)}
                    className={`cursor-pointer rounded-xl p-3 transition-all disabled:cursor-not-allowed disabled:opacity-50 ${
                      recording.status === 'recording'
                        ? 'bg-rose-500 text-white shadow-md shadow-rose-500/30 hover:bg-rose-600'
                        : `bg-white/10 text-white hover:bg-white/20 ${showRecordingReminder ? 'animate-pulse motion-reduce:animate-none' : ''}`
                    }`}
                  >
                    {recording.status === 'recording'
                      ? <CircleStop aria-hidden="true" className="h-5 w-5" />
                      : ['starting', 'uploading'].includes(recording.status)
                        ? <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin motion-reduce:animate-none" />
                        : <Circle aria-hidden="true" className="h-5 w-5 text-rose-300" />}
                  </button>
                  {recording.status === 'recording' && (
                    <span role="status" aria-live="polite" className="hidden text-[11px] font-medium text-rose-200 sm:inline">
                      <span className="text-rose-300">● REC</span>
                      {' · '}
                      {recordingDurationLabel}
                    </span>
                  )}
                  {recording.status === 'uploading' && (
                    <span role="status" aria-live="polite" className="hidden text-[11px] font-medium text-white/70 sm:inline">
                      {trf('Đang tải bản ghi lên · {0}%', { 0: recording.uploadPercent })}
                    </span>
                  )}
                </>
              )}

              <div className="mx-1 h-6 w-px bg-white/15" />

              <button
                type="button"
                onClick={() => setLayoutMode((m) => (m === 'grid' ? 'speaker' : 'grid'))}
                className="cursor-pointer rounded-xl bg-white/10 p-3 text-white transition-all hover:bg-white/20"
                title={tr('Chuyển chế độ xem (Lưới / Diễn giả)')}
              >
                <Layers className="h-5 w-5" />
              </button>
            </div>
          </section>

          {/* RIGHT SIDEBAR COLLABORATION */}
          <aside className="z-10 flex min-h-[360px] flex-col border-t border-white/10 bg-[#1A1416] lg:min-h-0 lg:border-t-0 lg:border-l">
            <div className="flex shrink-0 border-b border-white/10">
              {[
                { id: 'chat', label: tr('Trò chuyện'), icon: MessageSquare },
                { id: 'participants', label: `${tr('Thành viên')} (${totalParticipantsCount})`, icon: Users },
                { id: 'agenda', label: tr('Nội dung'), icon: BookOpen },
                { id: 'notes', label: tr('Ghi chú'), icon: FileText },
              ].map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`flex flex-1 cursor-pointer items-center justify-center gap-1 py-3 text-[11px] font-bold transition-colors ${
                    activeTab === id ? 'border-b-2 border-rp-brand bg-white/5 text-white' : 'text-white/50 hover:text-white/80'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="truncate">{label}</span>
                </button>
              ))}
            </div>

            {activeTab === 'chat' && (
              <div className="flex min-h-0 flex-1 flex-col">
                <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
                  {chatMessages.length === 0 ? (
                    <div className="flex h-full flex-col items-center justify-center gap-2.5 text-center text-white/60">
                      <SpotArt name="message" size={92} className="opacity-95" />
                      <p className="text-xs leading-relaxed">
                        {tr('Chưa có tin nhắn trong phòng.')}
                        <br />
                        {isUserMentor
                          ? tr('Gửi tin nhắn hoặc hướng dẫn tới học viên trong phòng.')
                          : tr('Hãy gửi câu hỏi hoặc trao đổi cùng Giáo viên!')}
                      </p>
                    </div>
                  ) : (
                    chatMessages.map((msg) => (
                      <div key={msg.id} className={`flex flex-col gap-1 ${msg.isSelf ? 'items-end' : 'items-start'}`}>
                        <div className="flex items-center gap-1.5 text-[10px] text-white/40">
                          <span className="font-semibold text-white/70">{msg.sender}</span>
                          <span
                            className={`rounded px-1 py-0.5 text-[9px] font-bold ${
                              String(msg.role || '').toLowerCase() === 'mentor' ? 'bg-rp-brand/30 text-rp-brand-soft' : 'bg-white/10 text-white/60'
                            }`}
                          >
                            {roleLabel(msg.role, tr)}
                          </span>
                          <span>·</span>
                          <span>{msg.timestamp}</span>
                        </div>
                        <div
                          className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed ${
                            msg.isSelf
                              ? 'rounded-tr-none bg-gradient-to-r from-rp-brand to-rp-brand-strong text-white shadow-sm'
                              : 'rounded-tl-none border border-white/10 bg-[#2A2225] text-white/90'
                          }`}
                        >
                          {msg.text}
                        </div>
                      </div>
                    ))
                  )}
                  <div ref={chatBottomRef} />
                </div>

                <form onSubmit={handleSendMessage} className="border-t border-white/10 bg-[#161013] p-3">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={inputMessage}
                      onChange={(e) => setInputMessage(e.target.value)}
                      placeholder={tr('Nhập tin nhắn tới mọi người…')}
                      className="flex-1 rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-xs text-white placeholder-white/40 focus:border-rp-brand focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="rp-press flex h-9 w-9 items-center justify-center rounded-full bg-rp-brand-pressed text-white shadow-sm shadow-[#D94B68]/25"
                      title={tr('Gửi')}
                    >
                      <Send className="h-4 w-4" />
                    </button>
                  </div>
                </form>
              </div>
            )}

            {activeTab === 'participants' && (
              <div className="flex-1 space-y-3 overflow-y-auto p-4">
                <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-white/90">
                  {tr('Thành viên trong phòng')} ({totalParticipantsCount})
                </h4>
                <p className="text-[11px] text-white/60">
                  {presenceQuery.isError ? (
                    <>
                      {tr('Điểm danh: Chưa tải được trạng thái')}{' '}
                      <button type="button" onClick={() => presenceQuery.refetch()} className="text-amber-300 underline">
                        {tr('Thử lại')}
                      </button>
                    </>
                  ) : (
                    <>
                      {/* Same single source as the header: members actually connected in this room. This is presence, not attendance. */}
                      {trf('{0} người trong phòng', { 0: totalParticipantsCount })}
                    </>
                  )}
                </p>
                {attendanceQuery.isError ? (
                  <p className="text-[11px] text-amber-200">
                    {tr('Chưa tải được danh sách điểm danh.')}{' '}
                    <button type="button" onClick={() => attendanceQuery.refetch()} className="text-amber-300 underline">
                      {tr('Thử lại')}
                    </button>
                  </p>
                ) : (attendanceQuery.data || []).map((row) => (
                  <p key={row.id} className="text-[11px] text-white/70">
                    {row.participantName || roleLabel(row.role, tr)} · {row.isOnline ? tr('đang trong phòng') : tr('đã rời')} · {Math.round((row.totalDurationSeconds || 0) / 60)} {tr('phút')}
                  </p>
                ))}

                <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 p-2.5">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-rp-brand text-xs font-bold text-white">
                      {currentUser.name.charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <p className="flex items-center gap-1 text-xs font-bold text-white">
                        {currentUser.name} <span className="text-[10px] text-emerald-400">{tr('(Bạn)')}</span>
                      </p>
                      <p className="text-[10px] text-white/50">{roleLabel(currentUser.role, tr)}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {isMicOn ? <Mic className="h-3.5 w-3.5 text-emerald-400" /> : <MicOff className="h-3.5 w-3.5 text-rose-400" />}
                    {isCamOn ? <Video className="h-3.5 w-3.5 text-emerald-400" /> : <VideoOff className="h-3.5 w-3.5 text-rose-400" />}
                  </div>
                </div>

                {peers.map((peer) => (
                  <div key={peer.connectionId} className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 p-2.5">
                    <div className="flex items-center gap-2.5">
                      <div
                        className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold ${
                          String(peer.role || '').toLowerCase() === 'mentor' ? 'bg-rp-brand' : 'bg-slate-600'
                        }`}
                      >
                        {peer.name.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <p className="flex items-center gap-1 text-xs font-bold text-white">
                          {peer.name}
                          {String(peer.role || '').toLowerCase() === 'mentor' && <Shield className="h-3 w-3 text-amber-400" />}
                        </p>
                        <p className="text-[10px] text-white/50">{roleLabel(peer.role, tr)}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {peer.isHandRaised && <Hand className="h-3.5 w-3.5 animate-pulse text-amber-400" />}
                      {peer.media?.isMicOn ? <Mic className="h-3.5 w-3.5 text-emerald-400" /> : <MicOff className="h-3.5 w-3.5 text-rose-400" />}
                      {peer.media?.isCamOn ? <Video className="h-3.5 w-3.5 text-emerald-400" /> : <VideoOff className="h-3.5 w-3.5 text-rose-400" />}

                      {isUserMentor && peer.media?.isMicOn && (
                        <button
                          type="button"
                          onClick={() => muteParticipant(peer.connectionId)}
                          className="ml-1 cursor-pointer rounded bg-rose-500/20 p-1 text-rose-300 transition-all hover:bg-rose-500 hover:text-white"
                          title={tr('Tắt mic')}
                        >
                          <MicOff className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {activeTab === 'agenda' && (
              <div className="flex-1 overflow-y-auto p-4">
                {isClassSession ? (
                  <CohortSessionLessons cohortId={roomInfo.cohortId} sessionId={roomInfo.sessionId} dark />
                ) : (
                  <p className="text-xs text-white/60">{tr('Nội dung bài học chỉ áp dụng cho lớp nhóm.')}</p>
                )}
              </div>
            )}

            {activeTab === 'notes' && (
              <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-[11px] font-bold uppercase tracking-[0.14em] text-white/60">{tr('Ghi chú cá nhân')}</h4>
                  <span className="text-[11px] text-white/40">{tr('Lưu tạm trong phiên')}</span>
                </div>
                <textarea
                  value={sharedNotes}
                  onChange={(e) => setSharedNotes(e.target.value)}
                  className="min-h-[260px] w-full flex-1 resize-none rounded-xl border border-white/10 bg-white/5 p-3 font-mono text-xs leading-relaxed text-white/90 placeholder-white/40 focus:border-rp-brand focus:outline-none"
                  placeholder={tr('Ghi chú từ vựng, điểm ngữ pháp hoặc dặn dò trong buổi học…')}
                />
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
