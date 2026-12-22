import { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import { createMeetingHubConnection } from '@/features/meetings/services/mentorMeetingHub.js';
import { getSession } from '@/app/auth/session.js';
import { useLocale } from '@/locales/locale.js';
import { formatTime } from '@/utils/dateTimeFormat.js';

const env = (typeof import.meta !== 'undefined' && import.meta.env) || {};

const ICE_SERVERS = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    ...(env.VITE_TURN_URL && env.VITE_TURN_USERNAME
      ? [
        {
          urls: env.VITE_TURN_URL, // turn:global.relay.metered.ca:443
          username: env.VITE_TURN_USERNAME,
          credential: env.VITE_TURN_CREDENTIAL,
        },
        {
          urls: 'turn:global.relay.metered.ca:80',
          username: env.VITE_TURN_USERNAME,
          credential: env.VITE_TURN_CREDENTIAL,
        },
        {
          urls: 'turn:global.relay.metered.ca:443?transport=tcp',
          username: env.VITE_TURN_USERNAME,
          credential: env.VITE_TURN_CREDENTIAL,
        },
      ]
      : []),
  ],
};

const DEFAULT_REMOTE_MEDIA = { isMicOn: true, isCamOn: true, isScreenSharing: false, screenStreamId: null };
const parse = (v) => (typeof v === 'string' ? JSON.parse(v) : v);

// Hub nhận roomId kiểu Guid: chuỗi khác định dạng này sẽ làm SignalR lỗi bind tham số (thông báo rất khó hiểu).
const ROOM_ID_REGEX = /^[0-9a-f]{8}-?(?:[0-9a-f]{4}-?){3}[0-9a-f]{12}$/i;

// SignalR trả lỗi của HubException dạng "An unexpected error occurred invoking 'JoinRoom' on the server. HubException: <nội dung>".
const hubErrorMessage = (err, fallback) => {
  const raw = err?.message || '';
  const marker = 'HubException:';
  const idx = raw.indexOf(marker);
  return (idx >= 0 ? raw.slice(idx + marker.length).trim() : raw) || fallback;
};

// ---- Chat: server là nguồn sự thật (id, người gửi, giờ gửi). Tin nhắn chỉ nằm trong RAM server. ----
const formatChatTime = (iso) => formatTime(iso, '');

// "Tin của tôi" xác định theo userId (ConnectionId đổi sau mỗi lần F5 / reconnect nên không dùng được).
const toChatMessage = (raw, selfUserId) => ({
  id: raw.id,
  sender: raw.sender,
  role: raw.role,
  text: raw.text,
  sentAt: raw.sentAt,
  timestamp: formatChatTime(raw.sentAt),
  senderUserId: raw.senderUserId,
  isSelf: selfUserId != null && raw.senderUserId === selfUserId,
});

// Gộp theo id (tin có thể đến vừa qua realtime vừa nằm trong lịch sử) rồi xếp theo giờ gửi.
const mergeChat = (prev, incoming) => {
  const byId = new Map(prev.map((m) => [m.id, m]));
  incoming.forEach((m) => { if (!byId.has(m.id)) byId.set(m.id, m); });
  return Array.from(byId.values()).sort((a, b) => new Date(a.sentAt) - new Date(b.sentAt));
};

const attachScreen = (pc, stream) => {
  if (!pc || !stream) return [];
  return stream.getTracks().map((track) => pc.addTransceiver(track, { direction: 'sendonly', streams: [stream] }));
};

const requestScreen = async () => {
  const md = navigator.mediaDevices;
  try {
    return await md.getDisplayMedia({
      video: { frameRate: { ideal: 15, max: 30 } },
      audio: true,
    });
  } catch (e) {
    if (e.name === 'NotAllowedError' || e.name === 'AbortError') throw e;
    return md.getDisplayMedia({ video: true });
  }
};

/**
 * WebRTC Multi-Learner Mesh (1 Mentor + N Learners)
 */
export function useWebRtcMeeting(roomId, currentUser = {}) {
  const { trf } = useLocale();
  const [connectionStatus, setConnectionStatus] = useState('initializing');
  const [localUser, setLocalUser] = useState(null);
  const [localStream, setLocalStream] = useState(null);
  const [screenStream, setScreenStream] = useState(null);
  const [peers, setPeers] = useState([]);
  const [isMicOn, setIsMicOn] = useState(true);
  const [isCamOn, setIsCamOn] = useState(true);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [isHandRaised, setIsHandRaised] = useState(false);
  const [chatMessages, setChatMessages] = useState([]);
  const [error, setError] = useState(null);
  const [isRecording, setIsRecording] = useState(false);
  // Class context from JoinRoom (class name, session number, progress, role-correct return path).
  const [roomInfo, setRoomInfo] = useState(null);
  const roomInfoRef = useRef(null);
  // Set once the Backend officially ended the session (SessionEnded broadcast or the mentor's own end call).
  const [sessionEnded, setSessionEnded] = useState(null);
  const endedRef = useRef(false);

  const roomIdRef = useRef(roomId);
  const userRef = useRef(currentUser);
  // Keep the latest values for SignalR callbacks; layout effects run before the connect effect.
  useLayoutEffect(() => {
    roomIdRef.current = roomId;
    userRef.current = currentUser;
  }, [roomId, currentUser]);
  const invalidRoom = !ROOM_ID_REGEX.test(String(roomId ?? ''));
  const selfUserIdRef = useRef(null);

  const hubRef = useRef(null);
  const localStreamRef = useRef(null);
  const screenStreamRef = useRef(null);
  const mediaRef = useRef({ isMicOn: true, isCamOn: true, isScreenSharing: false, screenStreamId: null });

  const peersMapRef = useRef(new Map());

  // Official end of the session (distinct from a personal leave or a temporary disconnect): stop every media
  // track, close peer connections and leave the hub WITHOUT auto-reconnecting. Access is already revoked server-side.
  const closeForSessionEnd = useCallback((payload) => {
    if (endedRef.current) return;
    endedRef.current = true;
    peersMapRef.current.forEach((entry) => {
      try { entry.pc?.close(); } catch {
        // Already closed.
      }
    });
    peersMapRef.current.clear();
    setPeers([]);
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    setScreenStream(null);
    setLocalStream(null);
    setIsScreenSharing(false);
    setIsHandRaised(false);
    setIsRecording(false);
    setError(null);
    const hub = hubRef.current;
    if (hub) {
      hub.invoke('LeaveRoom', roomIdRef.current).catch(() => { });
      hub.stop().catch(() => { });
    }
    setSessionEnded(payload || {});
    setConnectionStatus('ended');
  }, []);

  const invokeHub = useCallback(async (method, ...args) => {
    const hub = hubRef.current;
    if (!hub || hub.state !== 'Connected') return;
    try {
      await hub.invoke(method, roomIdRef.current, ...args);
    } catch (e) {
      console.warn(`SignalR ${method} failed:`, e);
    }
  }, []);

  const setRecordingState = useCallback(async (nextIsRecording) => {
    const hub = hubRef.current;
    if (!hub || hub.state !== 'Connected') {
      setIsRecording(false);
      if (!nextIsRecording) return false;
      throw new Error('RECORDING_STATE_NOT_CONNECTED');
    }
    if (String(userRef.current.role || '').toLowerCase() !== 'mentor') {
      throw new Error('RECORDING_STATE_MENTOR_ONLY');
    }

    await hub.invoke('SetRecordingState', roomIdRef.current, Boolean(nextIsRecording));
    setIsRecording(Boolean(nextIsRecording));
    return true;
  }, []);

  const broadcastMedia = useCallback(
    (patch) => {
      mediaRef.current = { ...mediaRef.current, ...patch };
      invokeHub('ToggleMediaState', mediaRef.current);
    },
    [invokeHub]
  );

  const syncPeersState = useCallback(() => {
    const list = Array.from(peersMapRef.current.values()).map((p) => ({
      connectionId: p.connectionId,
      id: p.peerInfo?.id || p.peerInfo?.Id,
      name: p.peerInfo?.name || p.peerInfo?.Name || 'Học viên',
      role: p.peerInfo?.role || p.peerInfo?.Role || 'Learner',
      stream: p.camStream,
      screenStream: p.screenStream,
      media: p.media,
      isHandRaised: p.isHandRaised,
      webrtcState: p.webrtcState,
    }));
    setPeers(list);
  }, []);

  const createPeerConnection = useCallback(
    (targetConnId, peerInfo, isOfferer) => {
      if (!targetConnId) return null;

      if (peersMapRef.current.has(targetConnId)) {
        const existing = peersMapRef.current.get(targetConnId);
        try { existing.pc?.close(); } catch {
          // The peer connection may already be closed; nothing else to clean up.
        }
      }

      const pc = new RTCPeerConnection(ICE_SERVERS);
      const camStream = new MediaStream();

      const peerEntry = {
        connectionId: targetConnId,
        peerInfo: peerInfo || { connectionId: targetConnId, name: 'Learner', role: 'Learner' },
        pc,
        remoteStreams: new Map(),
        camStream,
        screenStream: null,
        media: { ...DEFAULT_REMOTE_MEDIA },
        isHandRaised: false,
        pendingIce: [],
        makingOffer: false,
        ignoreOffer: false,
        webrtcState: 'new',
        screenTransceivers: [],
      };

      peersMapRef.current.set(targetConnId, peerEntry);

      const rebuildRemote = () => {
        const screenId = peerEntry.media.screenStreamId;
        const streams = peerEntry.remoteStreams;
        const cam = peerEntry.camStream;
        const wanted = new Set();
        let screen = null;

        streams.forEach((s, id) => {
          if (s.getTracks().length === 0) {
            streams.delete(id);
          } else if (id === screenId) {
            screen = s;
          } else {
            s.getTracks().forEach((t) => wanted.add(t));
          }
        });

        cam.getTracks().forEach((t) => {
          if (!wanted.has(t)) cam.removeTrack(t);
        });
        wanted.forEach((t) => {
          if (!cam.getTracks().includes(t)) cam.addTrack(t);
        });

        peerEntry.screenStream = screen;
        syncPeersState();
      };

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          invokeHub('SendIceCandidate', targetConnId, JSON.stringify(e.candidate));
        }
      };

      pc.onconnectionstatechange = () => {
        peerEntry.webrtcState = pc.connectionState;
        syncPeersState();
      };

      pc.oniceconnectionstatechange = () => {
        if (pc.iceConnectionState === 'failed') {
          try { pc.restartIce(); } catch {
          // The peer connection may already be closed; nothing else to clean up.
        }
        }
      };

      pc.ontrack = (e) => {
        let stream = e.streams[0];
        if (stream) {
          peerEntry.remoteStreams.set(stream.id, stream);
          stream.onremovetrack = rebuildRemote;
        } else {
          stream = peerEntry.remoteStreams.get('__loose') || new MediaStream();
          if (!stream.getTracks().includes(e.track)) stream.addTrack(e.track);
          peerEntry.remoteStreams.set('__loose', stream);
        }
        e.track.onended = rebuildRemote;
        rebuildRemote();
      };

      const stream = localStreamRef.current;
      if (stream) {
        stream.getTracks().forEach((t) => pc.addTrack(t, stream));
      }

      const hasKind = (k) => pc.getTransceivers().some((t) => t.receiver.track?.kind === k);
      if (!hasKind('video')) pc.addTransceiver('video', { direction: 'sendrecv' });
      if (!hasKind('audio')) pc.addTransceiver('audio', { direction: 'sendrecv' });

      if (screenStreamRef.current) {
        peerEntry.screenTransceivers = attachScreen(pc, screenStreamRef.current);
      }

      if (isOfferer) {
        (async () => {
          try {
            peerEntry.makingOffer = true;
            await pc.setLocalDescription();
            await invokeHub('SendOffer', targetConnId, JSON.stringify(pc.localDescription));
          } catch (err) {
            console.error(trf('Gửi Offer tới {0} thất bại:', { 0: targetConnId }), err);
          } finally {
            peerEntry.makingOffer = false;
          }
        })();
      }

      syncPeersState();
      return peerEntry;
    },
    [invokeHub, syncPeersState, trf]
  );

  const flushIce = async (peerEntry) => {
    while (peerEntry.pendingIce.length > 0) {
      const candidate = peerEntry.pendingIce.shift();
      try {
        await peerEntry.pc.addIceCandidate(candidate);
      } catch (e) {
        if (!peerEntry.ignoreOffer) console.warn('addIceCandidate failed:', e);
      }
    }
  };

  useEffect(() => {
    // Invalid links are reported through the derived values below; never connect.
    if (invalidRoom) return undefined;
    let cancelled = false;
    let hub = null;
    roomInfoRef.current = null;

    const initMedia = async () => {
      const audio = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
      try {
        return await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
          audio,
        });
      } catch {
        // No camera (or permission denied): fall back to audio only.
        try {
          return await navigator.mediaDevices.getUserMedia({ audio });
        } catch (err2) {
          console.warn('Không thể truy cập camera/mic:', err2);
          setError(`Không thể mở Camera/Microphone. Bạn vẫn có thể xem, chat và chia sẻ màn hình.`);
          return null;
        }
      }
    };

    (async () => {
      setConnectionStatus('connecting');
      setError(null);

      const stream = await initMedia();
      if (cancelled) {
        stream?.getTracks().forEach((t) => t.stop());
        return;
      }
      localStreamRef.current = stream;
      setLocalStream(stream);

      // Truyền HÀM (không phải chuỗi) để mỗi lần SignalR tự reconnect đều lấy token mới nhất, không dùng token đã hết hạn.
      const getToken = () => {
        const session = getSession();
        return session?.accessToken || session?.token;
      };
      hub = await createMeetingHubConnection(getToken);
      hubRef.current = hub;

      hub.on('UserJoined', (peer) => {
        if (!peer || !peer.connectionId) return;
        createPeerConnection(peer.connectionId, peer, true);
        invokeHub('ToggleMediaState', mediaRef.current);
      });

      hub.on('ReceiveOffer', async (senderConnId, sdpJson, senderPeerInfo) => {
        if (!senderConnId) return;
        let peerEntry = peersMapRef.current.get(senderConnId);
        if (!peerEntry) {
          peerEntry = createPeerConnection(senderConnId, senderPeerInfo, false);
        } else if (senderPeerInfo) {
          peerEntry.peerInfo = { ...peerEntry.peerInfo, ...senderPeerInfo };
        }

        const pc = peerEntry.pc;
        const polite = (userRef.current.role || '').toLowerCase() !== 'mentor';
        const collision = peerEntry.makingOffer || pc.signalingState !== 'stable';
        peerEntry.ignoreOffer = !polite && collision;
        if (peerEntry.ignoreOffer) return;

        try {
          await pc.setRemoteDescription(parse(sdpJson));
          await flushIce(peerEntry);
          await pc.setLocalDescription();
          await invokeHub('SendAnswer', senderConnId, JSON.stringify(pc.localDescription));
        } catch (err) {
          console.error(trf('Xử lý Offer từ {0} lỗi:', { 0: senderConnId }), err);
        }
      });

      hub.on('ReceiveAnswer', async (senderConnId, sdpJson) => {
        const peerEntry = peersMapRef.current.get(senderConnId);
        if (!peerEntry || peerEntry.pc.signalingState !== 'have-local-offer') return;
        try {
          await peerEntry.pc.setRemoteDescription(parse(sdpJson));
          await flushIce(peerEntry);
        } catch (err) {
          console.error(trf('Xử lý Answer từ {0} lỗi:', { 0: senderConnId }), err);
        }
      });

      hub.on('ReceiveIceCandidate', async (senderConnId, candidateJson) => {
        const peerEntry = peersMapRef.current.get(senderConnId);
        const candidate = parse(candidateJson);
        if (!candidate) return;
        if (peerEntry && peerEntry.pc.remoteDescription) {
          try {
            await peerEntry.pc.addIceCandidate(candidate);
          } catch (err) {
            if (!peerEntry.ignoreOffer) console.warn('addIceCandidate failed:', err);
          }
        } else if (peerEntry) {
          peerEntry.pendingIce.push(candidate);
        }
      });

      hub.on('UserLeft', (connId) => {
        const peerEntry = peersMapRef.current.get(connId);
        if (peerEntry) {
          try { peerEntry.pc?.close(); } catch {
          // The peer connection may already be closed; nothing else to clean up.
        }
          peersMapRef.current.delete(connId);
          syncPeersState();
        }
      });

      hub.on('ReceiveMediaState', (connId, state) => {
        const peerEntry = peersMapRef.current.get(connId);
        if (peerEntry) {
          peerEntry.media = { ...DEFAULT_REMOTE_MEDIA, ...state };
          const screenId = peerEntry.media.screenStreamId;
          const streams = peerEntry.remoteStreams;
          const cam = peerEntry.camStream;
          let screen = null;

          const wanted = new Set();
          streams.forEach((s, id) => {
            if (s.getTracks().length === 0) {
              streams.delete(id);
            } else if (id === screenId) {
              screen = s;
            } else {
              s.getTracks().forEach((t) => wanted.add(t));
            }
          });

          cam.getTracks().forEach((t) => {
            if (!wanted.has(t)) cam.removeTrack(t);
          });
          wanted.forEach((t) => {
            if (!cam.getTracks().includes(t)) cam.addTrack(t);
          });

          peerEntry.screenStream = screen;
          syncPeersState();
        }
      });

      hub.on('ReceiveHandRaised', (connId, isRaised) => {
        const peerEntry = peersMapRef.current.get(connId);
        if (peerEntry) {
          peerEntry.isHandRaised = !!isRaised;
          syncPeersState();
        }
      });

      hub.on('ReceiveChatMessage', (raw) => {
        const msg = toChatMessage(raw, selfUserIdRef.current);
        setChatMessages((prev) => mergeChat(prev, [msg]));
      });

      hub.on('ForceMuted', () => {
        if (localStreamRef.current) {
          localStreamRef.current.getAudioTracks().forEach((t) => { t.enabled = false; });
          setIsMicOn(false);
          broadcastMedia({ isMicOn: false });
        }
      });

      hub.on('SessionEnded', (payload) => {
        if (!cancelled) closeForSessionEnd(payload);
      });

      hub.on('RecordingStateChanged', (payload) => {
        const eventSessionId = payload?.sessionId ?? payload?.SessionId;
        const currentSessionId = roomInfoRef.current?.sessionId;
        const nextIsRecording = payload?.isRecording ?? payload?.IsRecording;
        if (
          eventSessionId != null
          && currentSessionId != null
          && String(eventSessionId) === String(currentSessionId)
          && typeof nextIsRecording === 'boolean'
        ) {
          setIsRecording(nextIsRecording);
        }
      });

      hub.on('PresentationForceStopped', () => {
        if (screenStreamRef.current) {
          screenStreamRef.current.getTracks().forEach((t) => t.stop());
          screenStreamRef.current = null;
          setScreenStream(null);
          setIsScreenSharing(false);
          broadcastMedia({ isScreenSharing: false, screenStreamId: null });
        }
      });

      // Vào phòng + dựng peer cho những người đã có mặt + tải lịch sử chat. Dùng cho cả lần vào đầu tiên lẫn sau khi tự nối lại.
      const joinRoom = async () => {
        const u = userRef.current;
        const resp = await hub.invoke('JoinRoom', roomId, u.name || 'Học viên', u.role || 'Learner');
        if (cancelled) return;
        setIsRecording(false);

        if (resp) {
          const nextRoomInfo = {
            cohortId: resp.cohortId ?? null,
            sessionId: resp.sessionId ?? null,
            className: resp.className || null,
            sessionNumber: resp.sessionNumber ?? null,
            completedSessions: Number(resp.completedSessions) || 0,
            totalSessions: Number(resp.totalSessions) || 0,
            returnPath: resp.returnPath || null,
          };
          roomInfoRef.current = nextRoomInfo;
          setRoomInfo(nextRoomInfo);
          const joinedRecordingState = resp.isRecording ?? resp.IsRecording;
          if (typeof joinedRecordingState === 'boolean') setIsRecording(joinedRecordingState);
          const selfInfo = resp.self || resp.Self;
          if (selfInfo) setLocalUser(selfInfo);
          selfUserIdRef.current = selfInfo?.id ?? selfInfo?.Id ?? null;

          const participants = resp.participants || resp.Participants || [];
          participants.forEach((p) => {
            const connId = p.connectionId || p.ConnectionId;
            if (connId && connId !== selfInfo?.connectionId) {
              createPeerConnection(connId, p, false);
            }
          });
        } else {
          roomInfoRef.current = null;
          setRoomInfo(null);
        }

        // Chat chỉ nằm trong RAM server: F5 / vào muộn / nối lại sau khi rớt mạng vẫn lấy được lịch sử buổi họp đang diễn ra.
        try {
          const history = await hub.invoke('GetChatHistory', roomId);
          if (!cancelled && Array.isArray(history)) {
            const selfId = selfUserIdRef.current;
            setChatMessages((prev) => mergeChat(prev, history.map((m) => toChatMessage(m, selfId))));
          }
        } catch (e) {
          console.warn('Không tải được lịch sử chat:', e);
        }

        // Người đã ở trong phòng chưa biết trạng thái mic/cam hiện tại của mình (nhất là sau khi nối lại).
        invokeHub('ToggleMediaState', mediaRef.current);
      };

      // Mất kết nối SignalR: server coi connection cũ là đã rời phòng (UserLeft) nên toàn bộ peer cũ vô hiệu -> dựng lại từ đầu.
      const resetAfterConnectionLoss = () => {
        setIsRecording(false);
        peersMapRef.current.forEach((entry) => {
          try { entry.pc?.close(); } catch {
          // The peer connection may already be closed; nothing else to clean up.
        }
        });
        peersMapRef.current.clear();
        syncPeersState();

        // Quyền "đang chia sẻ màn hình" ở server cũng bị gỡ theo connection cũ -> dừng chia sẻ cho nhất quán.
        if (screenStreamRef.current) {
          screenStreamRef.current.getTracks().forEach((t) => t.stop());
          screenStreamRef.current = null;
          setScreenStream(null);
          setIsScreenSharing(false);
          mediaRef.current = { ...mediaRef.current, isScreenSharing: false, screenStreamId: null };
        }
        setIsHandRaised(false);
      };

      hub.onreconnecting(() => {
        setIsRecording(false);
        if (!cancelled && !endedRef.current) setConnectionStatus('reconnecting');
      });

      hub.onreconnected(async () => {
        // Never re-enter a session that has officially ended.
        if (cancelled || endedRef.current) return;
        resetAfterConnectionLoss();
        try {
          await joinRoom();
          if (!cancelled) {
            setError(null);
            setConnectionStatus('connected');
          }
        } catch (err) {
          if (cancelled) return;
          console.error('Không thể vào lại phòng sau khi nối lại:', err);
          setConnectionStatus('error');
          setError(hubErrorMessage(err, 'Không thể vào lại phòng họp sau khi mất kết nối.'));
        }
      });

      // Hết số lần tự nối lại: người dùng cần tải lại trang.
      hub.onclose(() => {
        setIsRecording(false);
        if (!cancelled && !endedRef.current) setConnectionStatus((s) => (s === 'error' ? s : 'disconnected'));
      });

      try {
        await hub.start();
        await joinRoom();
        if (!cancelled) setConnectionStatus('connected');
      } catch (err) {
        if (cancelled) return;
        console.error('Không thể kết nối phòng học:', err);
        setConnectionStatus('error');
        setError(hubErrorMessage(err, 'Không thể kết nối tới máy chủ phòng họp.'));
        // Không vào được phòng (đã đủ người / không có quyền...) thì tắt camera/mic ngay, đừng để đèn camera sáng suốt.
        localStreamRef.current?.getTracks().forEach((t) => t.stop());
        setLocalStream(null);
      }
    })();

    const peersMap = peersMapRef.current;
    return () => {
      cancelled = true;
      peersMap.forEach((peerEntry) => {
        try { peerEntry.pc?.close(); } catch {
          // The peer connection may already be closed; nothing else to clean up.
        }
      });
      peersMap.clear();

      if (screenStreamRef.current) {
        screenStreamRef.current.getTracks().forEach((t) => t.stop());
        screenStreamRef.current = null;
      }
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
        localStreamRef.current = null;
      }

      if (hub) {
        hub.invoke('LeaveRoom', roomIdRef.current).catch(() => { });
        hub.stop().catch(() => { });
      }
    };
  }, [roomId, invalidRoom, createPeerConnection, syncPeersState, invokeHub, broadcastMedia, trf, closeForSessionEnd]);

  const toggleMic = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !isMicOn;
    stream.getAudioTracks().forEach((t) => { t.enabled = next; });
    setIsMicOn(next);
    broadcastMedia({ isMicOn: next });
  }, [isMicOn, broadcastMedia]);

  const toggleCam = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !isCamOn;
    stream.getVideoTracks().forEach((t) => { t.enabled = next; });
    setIsCamOn(next);
    broadcastMedia({ isCamOn: next });
  }, [isCamOn, broadcastMedia]);

  /**
   * Gửi lại Offer tới một peer sau khi thêm/xóa track (renegotiation).
   */
  const renegotiatePeer = useCallback(
    async (peerEntry) => {
      const pc = peerEntry.pc;
      if (!pc || pc.connectionState === 'closed') return;
      try {
        peerEntry.makingOffer = true;
        await pc.setLocalDescription();
        await invokeHub('SendOffer', peerEntry.connectionId, JSON.stringify(pc.localDescription));
      } catch (e) {
        console.warn('renegotiate failed:', e);
      } finally {
        peerEntry.makingOffer = false;
      }
    },
    [invokeHub]
  );

  const stopScreenSharing = useCallback(() => {
    if (!screenStreamRef.current) return;
    screenStreamRef.current.getTracks().forEach((t) => {
      t.onended = null;
      t.stop();
    });
    screenStreamRef.current = null;
    setScreenStream(null);

    peersMapRef.current.forEach((peerEntry) => {
      peerEntry.screenTransceivers?.forEach((tr) => {
        try {
          // Đúng API: dùng tr.stop() cho RTCRtpTransceiver
          if (tr && typeof tr.stop === 'function') {
            tr.stop();
          } else if (tr?.sender) {
            tr.sender.replaceTrack(null).catch(() => { });
            peerEntry.pc?.removeTrack(tr.sender);
          }
        } catch {
          // The peer connection may already be closed; nothing else to clean up.
        }
      });
      peerEntry.screenTransceivers = [];
      // Renegotiate để peer biết track đã bị xóa
      renegotiatePeer(peerEntry);
    });

    setIsScreenSharing(false);
    broadcastMedia({ isScreenSharing: false, screenStreamId: null });
    invokeHub('StopPresenting');
  }, [broadcastMedia, invokeHub, renegotiatePeer]);

  const toggleScreenShare = useCallback(async () => {
    if (screenStreamRef.current) {
      stopScreenSharing();
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setError('Trình duyệt không hỗ trợ chia sẻ màn hình.');
      return;
    }
    try {
      const stream = await requestScreen();
      const videoTrack = stream.getVideoTracks()[0];
      videoTrack.contentHint = 'detail';
      videoTrack.onended = stopScreenSharing;

      screenStreamRef.current = stream;
      setScreenStream(stream);

      // Thêm screen track vào tất cả peer connections
      peersMapRef.current.forEach((peerEntry) => {
        peerEntry.screenTransceivers = attachScreen(peerEntry.pc, stream);
      });

      setIsScreenSharing(true);
      broadcastMedia({ isScreenSharing: true, screenStreamId: stream.id });
      invokeHub('StartPresenting');

      // Phải renegotiate với từng peer để họ nhận được screen track mới
      const renegotiations = [];
      peersMapRef.current.forEach((peerEntry) => {
        renegotiations.push(renegotiatePeer(peerEntry));
      });
      await Promise.allSettled(renegotiations);
    } catch (err) {
      if (err.name !== 'NotAllowedError' && err.name !== 'AbortError') {
        setError(trf('Không thể chia sẻ màn hình: {0}', { 0: err.message }));
      }
    }
  }, [broadcastMedia, stopScreenSharing, invokeHub, renegotiatePeer, trf]);

  const toggleHandRaise = useCallback(() => {
    const next = !isHandRaised;
    setIsHandRaised(next);
    invokeHub('RaiseHand', next);
  }, [isHandRaised, invokeHub]);

  // Trả về true/false để UI biết có gửi được không (mất kết nối thì giữ nguyên nội dung đang gõ).
  const sendChatMessage = useCallback(async (text) => {
    const trimmed = text?.trim();
    if (!trimmed) return false;

    const hub = hubRef.current;
    if (!hub || hub.state !== 'Connected') {
      setError('Mất kết nối tới phòng họp, chưa gửi được tin nhắn.');
      return false;
    }

    try {
      // Server lưu RAM rồi trả lại tin đã chuẩn hoá (id + giờ do server cấp); người gửi không nhận lại qua ReceiveChatMessage.
      const saved = await hub.invoke('SendChatMessage', roomIdRef.current, { text: trimmed });
      if (saved) {
        const msg = { ...toChatMessage(saved, selfUserIdRef.current), isSelf: true };
        setChatMessages((prev) => mergeChat(prev, [msg]));
      }
      return true;
    } catch (e) {
      console.warn('SendChatMessage failed:', e);
      setError(hubErrorMessage(e, 'Không gửi được tin nhắn. Vui lòng thử lại.'));
      return false;
    }
  }, []);

  const muteParticipant = useCallback(
    (targetConnectionId) => {
      invokeHub('MuteParticipant', targetConnectionId);
    },
    [invokeHub]
  );

  return {
    connectionStatus: invalidRoom ? 'error' : connectionStatus,
    roomInfo,
    sessionEnded,
    isRecording,
    setRecordingState,
    closeForSessionEnd,
    localUser,
    localStream,
    screenStream,
    peers,
    isMicOn,
    isCamOn,
    isScreenSharing,
    isHandRaised,
    chatMessages,
    error: invalidRoom ? 'Liên kết phòng học không hợp lệ. Vui lòng mở lại phòng từ lịch học của bạn.' : error,
    toggleMic,
    toggleCam,
    toggleScreenShare,
    toggleHandRaise,
    sendChatMessage,
    muteParticipant,
    remoteStream: peers[0]?.stream || null,
    remoteScreenStream: peers.find((p) => p.screenStream)?.screenStream || null,
    remoteUser: peers[0] ? { name: peers[0].name, role: peers[0].role } : null,
    remoteMedia: peers[0]?.media || DEFAULT_REMOTE_MEDIA,
    remoteHandRaised: peers[0]?.isHandRaised || false,
    webrtcState: peers[0]?.webrtcState || 'new',
  };
}
