import { useState, useRef, useCallback, useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getPracticeLevelId, gradeSpeaking } from '@/features/practice/api/practiceGradingApi.js';
import { cleanSpeakingAudio, createSpeechStreamingSession, transcribeSpeakingAudio } from '@/features/speaking/api/speechApi.js';
import { encodeAudioEvent, decodeEventStream, Pcm16Resampler, TranscribeTranscript } from '@/features/speaking/utils/transcribeEventStream.js';
import { notify } from '@/components/ui/feedbackStore.js';
import { translateText } from '@/locales/locale.js';

function describeMicrophoneError(err, fallback = 'Không thể bắt đầu thu âm.') {
  const name = err?.name;
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return translateText('Bạn chưa cấp quyền sử dụng micro. Hãy cho phép truy cập micro trong trình duyệt rồi thử lại.');
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return translateText('Không tìm thấy micro. Hãy kiểm tra thiết bị thu âm rồi thử lại.');
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return translateText('Micro đang được ứng dụng khác sử dụng hoặc không thể mở.');
  }
  if (name === 'SecurityError') {
    return translateText('Trình duyệt yêu cầu kết nối an toàn (HTTPS) để sử dụng micro.');
  }
  return err?.message || translateText(fallback);
}

const NO_SPEECH_MESSAGE = 'Chưa nhận diện được nội dung giọng nói';
const hasJapaneseScript = (text) => /[぀-ヿ㐀-鿿]/u.test(text || '');

const workletSource = `
class RikiPathPcmCapture extends AudioWorkletProcessor {
  constructor() {
    super(); this.samples = []; this.ended = false;
    this.port.onmessage = () => { this.emit(); this.ended = true; this.port.postMessage('flushed'); };
  }
  emit() {
    if (!this.samples.length) return;
    const block = new Float32Array(this.samples); this.samples = [];
    this.port.postMessage(block, [block.buffer]);
  }
  process(inputs) {
    const channel = inputs[0]?.[0];
    if (channel && !this.ended) {
      for (const sample of channel) this.samples.push(sample);
      if (this.samples.length >= 2048) this.emit();
    }
    return true;
  }
}
registerProcessor('rikipath-pcm-capture', RikiPathPcmCapture);`;

async function convertBlobToWav16k(recordedBlob) {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) throw new Error(translateText('Trình duyệt chưa hỗ trợ xử lý âm thanh.'));
  const context = new AudioCtx();
  try {
    const decoded = await context.decodeAudioData(await recordedBlob.arrayBuffer());
    if (!decoded.duration || decoded.duration > 30) {
      throw new Error(translateText('Bản thu âm tối đa 30 giây.'));
    }
    const sampleCount = Math.ceil(decoded.duration * 16000);
    const offline = new OfflineAudioContext(1, sampleCount, 16000);
    const source = offline.createBufferSource();
    source.buffer = decoded;
    source.connect(offline.destination);
    source.start();
    const samples = (await offline.startRendering()).getChannelData(0);
    const wav = new ArrayBuffer(44 + samples.length * 2);
    const view = new DataView(wav);
    const writeText = (offset, value) => {
      for (let i = 0; i < value.length; i += 1) view.setUint8(offset + i, value.charCodeAt(i));
    };
    writeText(0, 'RIFF'); view.setUint32(4, wav.byteLength - 8, true);
    writeText(8, 'WAVE'); writeText(12, 'fmt ');
    view.setUint32(16, 16, true); view.setUint16(20, 1, true);
    view.setUint16(22, 1, true); view.setUint32(24, 16000, true);
    view.setUint32(28, 32000, true); view.setUint16(32, 2, true);
    view.setUint16(34, 16, true); writeText(36, 'data');
    view.setUint32(40, samples.length * 2, true);
    samples.forEach((sample, index) => {
      const clamped = Math.max(-1, Math.min(1, sample));
      view.setInt16(44 + index * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    });
    return new File([wav], 'speaking.wav', { type: 'audio/wav' });
  } finally {
    if (context.state !== 'closed') {
      await context.close().catch(() => {});
    }
  }
}

export function useSpeechToText({ language = 'ja-JP', onTranscript } = {}) {
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const active = useRef(null), generation = useRef(0), finalized = useRef('');
  const callback = useRef(onTranscript);
  useEffect(() => { callback.current = onTranscript; }, [onTranscript]);

  const releaseAudio = useCallback((session) => {
    session.node?.disconnect(); session.source?.disconnect();
    if (session.ownsStream) session.stream?.getTracks().forEach(track => track.stop());
    if (session.context && session.context.state !== 'closed') void session.context.close().catch(() => {});
    clearTimeout(session.maxTimer);
  }, []);
  const close = useCallback((session) => {
    releaseAudio(session);
    clearTimeout(session.drainTimer); clearTimeout(session.connectTimer); clearTimeout(session.flushTimer);
    session.rejectConnect?.(new Error('Phiên nhận dạng đã đóng.'));
    if (session.socket && session.socket.readyState < WebSocket.CLOSING) session.socket.close();
    session.resolveStop?.(); session.resolveFlush?.();
    if (active.current === session) active.current = null;
  }, [releaseAudio]);

  const stopListening = useCallback(async () => {
    const session = active.current;
    if (!session || session.stopping) return;
    session.stopping = true; setIsListening(false); setLoading(true);
    if (session.node) {
      await new Promise(resolve => {
        session.resolveFlush = resolve;
        session.flushTimer = setTimeout(resolve, 500);
        session.node.port.postMessage('flush');
      });
    }
    releaseAudio(session); session.inputEnded = true;
    if (active.current !== session || generation.current !== session.generation) return;
    if (session.socket?.readyState !== WebSocket.OPEN || active.current !== session) {
      generation.current++; close(session); setLoading(false); return;
    }
    session.socket.send(encodeAudioEvent());
    await new Promise(resolve => {
      session.resolveStop = resolve;
      session.drainTimer = setTimeout(() => close(session), 5000);
    });
    if (generation.current === session.generation) {
      const recognized = session.lastDisplay?.startsWith(finalized.current)
        ? session.lastDisplay : finalized.current;
      setInterimTranscript(''); setLoading(false);
      if (!hasJapaneseScript(recognized || '')) {
        finalized.current = '';
        setTranscript('');
        setError(translateText(NO_SPEECH_MESSAGE));
        return '';
      }
      finalized.current = recognized;
      setTranscript(recognized);
      callback.current?.(recognized);
      return recognized;
    }
    return '';
  }, [releaseAudio, close]);

  const startListening = useCallback(async (providedStream = null) => {
    if (active.current) return false;
    const current = ++generation.current;
    const session = { generation: current, prefix: finalized.current, results: new TranscribeTranscript(), stopping: false, ownsStream: !providedStream, lastDisplay: '' };
    active.current = session; setLoading(true); setError(null);
    try {
      if (language !== 'ja-JP') throw new Error('Phiên này chỉ hỗ trợ nhận dạng tiếng Nhật.');
      if (!window.isSecureContext) throw new Error('Micro bị chặn vì trang chưa dùng kết nối bảo mật (HTTPS). Hãy mở RikiPath bằng địa chỉ HTTPS rồi thử lại.');
      if (!navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode) throw new Error('Trình duyệt này không thu được âm thanh cho bài luyện nói.');
      session.stream = providedStream ?? await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
      if (generation.current !== current || active.current !== session) { close(session); return false; }
      const config = await createSpeechStreamingSession();
      if (generation.current !== current || active.current !== session) { close(session); return false; }
      if (config.provider !== 'AmazonTranscribe' || config.language !== language || config.mediaEncoding !== 'pcm' || config.sampleRate !== 16000) throw new Error('Cấu hình nhận dạng từ máy chủ không tương thích.');
      const endpoint = new URL(config.webSocketUrl);
      if (endpoint.protocol !== 'wss:' || !/^transcribestreaming\.[a-z0-9-]+\.amazonaws\.com$/.test(endpoint.hostname)) throw new Error('Địa chỉ nhận dạng không hợp lệ.');
      const socket = new WebSocket(endpoint.href);
      socket.binaryType = 'arraybuffer'; session.socket = socket;
      socket.onmessage = (event) => {
        if (active.current !== session) return;
        try {
          for (const message of decodeEventStream(event.data)) {
            if (message.headers[':message-type'] === 'exception') throw new Error('Dịch vụ nhận dạng giọng nói đã từ chối phiên này. Hãy thử lại.');
            if (message.headers[':event-type'] !== 'TranscriptEvent') continue;
            session.receivedTranscriptEvents = (session.receivedTranscriptEvents || 0) + 1;
            const next = session.results.apply(message.payload);
            const full = [session.prefix, next.transcript].filter(Boolean).join(' ');
            session.lastDisplay = [full, next.interimTranscript].filter(Boolean).join(' ');
            finalized.current = full; setTranscript(full); setInterimTranscript(next.interimTranscript);
            if (hasJapaneseScript(session.lastDisplay)) callback.current?.(session.lastDisplay);
          }
        } catch (err) { setError(err.message); close(session); setIsListening(false); setLoading(false); }
      };
      socket.onclose = () => {
        const wasActive = active.current === session, expected = session.stopping;
        close(session);
        if (wasActive) {
          if (hasJapaneseScript(finalized.current)) callback.current?.(finalized.current);
          setIsListening(false); setLoading(false); setInterimTranscript('');
          if (!expected) setError('Kết nối nhận dạng đã ngắt. Bạn có thể nói tiếp bằng phiên mới.');
        }
      };
      await new Promise((resolve, reject) => {
        session.rejectConnect = reject;
        session.connectTimer = setTimeout(() => reject(new Error('Kết nối nhận dạng quá thời gian chờ.')), 15000);
        socket.onopen = () => { clearTimeout(session.connectTimer); resolve(); };
        socket.onerror = () => reject(new Error('Không thể kết nối dịch vụ nhận dạng giọng nói. Kiểm tra mạng rồi thử lại.'));
      });
      if (active.current !== session || generation.current !== current) { close(session); return; }
      socket.onerror = () => { setError('Kết nối nhận dạng gặp lỗi.'); close(session); setIsListening(false); setLoading(false); };
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      session.context = new AudioContext({ sampleRate: 16000 });
      await session.context.resume();
      const moduleUrl = URL.createObjectURL(new Blob([workletSource], { type: 'application/javascript' }));
      try { await session.context.audioWorklet.addModule(moduleUrl); } finally { URL.revokeObjectURL(moduleUrl); }
      if (active.current !== session) return false;
      const resampler = new Pcm16Resampler(session.context.sampleRate, config.sampleRate);
      session.source = session.context.createMediaStreamSource(session.stream);
      session.node = new AudioWorkletNode(session.context, 'rikipath-pcm-capture', { channelCount: 1, channelCountMode: 'explicit', outputChannelCount: [1] });
      session.node.port.onmessage = (event) => {
        if (event.data === 'flushed') { clearTimeout(session.flushTimer); session.resolveFlush?.(); return; }
        if (session.inputEnded || socket.readyState !== WebSocket.OPEN) return;
        if (socket.bufferedAmount > 1024 * 1024) { setError('Mạng không theo kịp âm thanh. Hãy thử lại.'); close(session); setIsListening(false); setLoading(false); return; }
        const pcm = resampler.encode(event.data);
        if (pcm.length) {
          session.audioChunksSent = (session.audioChunksSent || 0) + 1;
          socket.send(encodeAudioEvent(pcm));
        }
      };
      session.source.connect(session.node); session.node.connect(session.context.destination);
      session.maxTimer = setTimeout(() => { void stopListening(); }, 5 * 60 * 1000);
      setIsListening(true);
      return true;
    } catch (err) {
      close(session);
      if (generation.current === current) {
        setError(describeMicrophoneError(err, 'Không thể bắt đầu nhận dạng.'));
        setIsListening(false);
      }
      if (providedStream) throw err;
      return false;
    } finally { if (generation.current === current) setLoading(false); }
  }, [language, close, stopListening]);

  const resetTranscript = useCallback(() => {
    if (active.current) return;
    finalized.current = ''; setTranscript(''); setInterimTranscript(''); setError(null);
  }, []);
  useEffect(() => () => { generation.current++; if (active.current) close(active.current); }, [close]);
  return { isListening, transcript, interimTranscript, fullText: [transcript, interimTranscript].filter(Boolean).join(' '), loading, error, startListening, stopListening, resetTranscript };
}

export function useSpeakingGrading() {
  const queryClient = useQueryClient();
  const [isListening, setIsListening] = useState(false);
  const [recognitionStatus, setRecognitionStatus] = useState('idle');
  const [transcript, setTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [transcriptionLoading, setTranscriptionLoading] = useState(false);
  const [transcriptionError, setTranscriptionError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [isGrading, setIsGrading] = useState(false);
  const [gradingPhase, setGradingPhase] = useState('idle');
  const [gradingError, setGradingError] = useState(null);
  const [creditsPreserved, setCreditsPreserved] = useState(true);
  const [error, setError] = useState(null);
  const [audioFile, setAudioFile] = useState(null);
  const [mediaStream, setMediaStream] = useState(null);
  const [durationSeconds, setDurationSeconds] = useState(0);
  const [grading, setGrading] = useState(null);
  const [submissionId, setSubmissionId] = useState(null);
  const [transcriptSource, setTranscriptSource] = useState('none');
  const [liveTranscriptActive, setLiveTranscriptActive] = useState(false);

  const gradingInProgress = useRef(false);
  const recording = useRef(null);
  const streamRef = useRef(null);
  const liveSessionRef = useRef(null);
  const recordingGeneration = useRef(0);
  const startedAtRef = useRef(0);
  const timerRef = useRef(null);
  const maxDurationTimerRef = useRef(null);
  const mounted = useRef(true);

  const stopTimers = useCallback(() => {
    clearInterval(timerRef.current);
    timerRef.current = null;
    clearTimeout(maxDurationTimerRef.current);
    maxDurationTimerRef.current = null;
  }, []);

  const teardownLiveSession = useCallback(() => {
    const live = liveSessionRef.current;
    liveSessionRef.current = null;
    if (!live) return;

    live.cancelled = true;
    clearTimeout(live.connectTimer);
    clearTimeout(live.drainTimer);

    try {
      live.node?.disconnect();
      live.source?.disconnect();
    } catch {
      // Ignore already-disconnected audio graph errors during teardown.
    }
    if (live.context && live.context.state !== 'closed') {
      void live.context.close().catch(() => {});
    }
    if (live.socket && live.socket.readyState < WebSocket.CLOSING) {
      try {
        if (live.socket.readyState === WebSocket.OPEN) {
          live.socket.send(encodeAudioEvent());
        }
        live.socket.close();
      } catch {
        // Ignore socket teardown errors.
      }
    }
    if (live.recognition) {
      try {
        live.recognition.onresult = null;
        live.recognition.onerror = null;
        live.recognition.onend = null;
        live.recognition.stop();
      } catch {
        // Ignore recognition teardown errors.
      }
    }
    if (mounted.current) {
      setLiveTranscriptActive(false);
      setInterimTranscript('');
    }
  }, []);

  const startBrowserSpeechRecognition = useCallback((generation, liveState) => {
    const RecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!RecognitionCtor || liveState.cancelled || recordingGeneration.current !== generation) {
      if (mounted.current && recordingGeneration.current === generation) {
        setLiveTranscriptActive(false);
      }
      return;
    }

    try {
      const recognition = new RecognitionCtor();
      recognition.lang = 'ja-JP';
      recognition.continuous = true;
      recognition.interimResults = true;
      liveState.recognition = recognition;

      let committed = '';
      recognition.onresult = (event) => {
        if (liveState.cancelled || !mounted.current) return;
        let nextInterim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = event.results[i]?.[0]?.transcript || '';
          if (!piece) continue;
          if (event.results[i].isFinal) {
            committed = [committed, piece.trim()].filter(Boolean).join(' ');
          } else {
            nextInterim = [nextInterim, piece.trim()].filter(Boolean).join(' ');
          }
        }
        if (committed) {
          setTranscript(committed);
          setTranscriptSource('live');
        }
        setInterimTranscript(nextInterim);
        if (nextInterim) setTranscriptSource('live');
      };
      recognition.onerror = () => {
        if (mounted.current && !liveState.cancelled) {
          setLiveTranscriptActive(false);
          setInterimTranscript('');
        }
      };
      recognition.onend = () => {
        if (mounted.current && !liveState.cancelled && recording.current?.state === 'recording') {
          try {
            recognition.start();
          } catch {
            setLiveTranscriptActive(false);
          }
        }
      };
      recognition.start();
      if (mounted.current) setLiveTranscriptActive(true);
    } catch {
      if (mounted.current) setLiveTranscriptActive(false);
    }
  }, []);

  const startLiveTranscription = useCallback(async (stream, generation) => {
    const live = { generation, cancelled: false, results: new TranscribeTranscript() };
    liveSessionRef.current = live;

    const canUseTranscribeStream =
      Boolean(window.isSecureContext) &&
      Boolean(window.AudioWorkletNode) &&
      Boolean(window.AudioContext || window.webkitAudioContext);

    if (!canUseTranscribeStream) {
      startBrowserSpeechRecognition(generation, live);
      return;
    }

    try {
      const config = await createSpeechStreamingSession();
      if (live.cancelled || !mounted.current || recordingGeneration.current !== generation) return;
      if (
        config?.provider !== 'AmazonTranscribe' ||
        config?.language !== 'ja-JP' ||
        config?.mediaEncoding !== 'pcm' ||
        config?.sampleRate !== 16000
      ) {
        startBrowserSpeechRecognition(generation, live);
        return;
      }

      const endpoint = new URL(config.webSocketUrl);
      if (endpoint.protocol !== 'wss:' || !/^transcribestreaming\.[a-z0-9-]+\.amazonaws\.com$/.test(endpoint.hostname)) {
        startBrowserSpeechRecognition(generation, live);
        return;
      }

      const socket = new WebSocket(endpoint.href);
      socket.binaryType = 'arraybuffer';
      live.socket = socket;

      await new Promise((resolve, reject) => {
        live.connectTimer = setTimeout(() => reject(new Error('STT timeout')), 8000);
        socket.onopen = () => {
          clearTimeout(live.connectTimer);
          resolve();
        };
        socket.onerror = () => {
          clearTimeout(live.connectTimer);
          reject(new Error('STT socket error'));
        };
      });

      if (live.cancelled || !mounted.current || recordingGeneration.current !== generation) {
        if (socket.readyState < WebSocket.CLOSING) socket.close();
        return;
      }

      socket.onmessage = (event) => {
        if (live.cancelled || !mounted.current) return;
        try {
          for (const message of decodeEventStream(event.data)) {
            if (message.headers[':event-type'] !== 'TranscriptEvent') continue;
            const next = live.results.apply(message.payload);
            if (next.transcript) {
              setTranscript(next.transcript);
              setTranscriptSource('live');
            }
            setInterimTranscript(next.interimTranscript);
            if (next.interimTranscript) setTranscriptSource('live');
          }
        } catch {
          // Live recognition never interrupts primary audio capture.
        }
      };

      socket.onerror = () => {
        if (mounted.current && !live.cancelled) setLiveTranscriptActive(false);
      };

      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const context = new AudioCtx({ sampleRate: 16000 });
      live.context = context;
      await context.resume();

      const moduleUrl = URL.createObjectURL(new Blob([workletSource], { type: 'application/javascript' }));
      try {
        await context.audioWorklet.addModule(moduleUrl);
      } finally {
        URL.revokeObjectURL(moduleUrl);
      }

      if (live.cancelled || !mounted.current || recordingGeneration.current !== generation) {
        if (context.state !== 'closed') void context.close().catch(() => {});
        return;
      }

      const resampler = new Pcm16Resampler(context.sampleRate, config.sampleRate);
      live.source = context.createMediaStreamSource(stream);
      live.node = new AudioWorkletNode(context, 'rikipath-pcm-capture', {
        channelCount: 1,
        channelCountMode: 'explicit',
        outputChannelCount: [1],
      });
      live.node.port.onmessage = (event) => {
        if (live.cancelled || socket.readyState !== WebSocket.OPEN) return;
        if (typeof event.data === 'string' || socket.bufferedAmount > 1024 * 1024) return;
        const pcm = resampler.encode(event.data);
        if (pcm.length) socket.send(encodeAudioEvent(pcm));
      };
      live.source.connect(live.node);
      const silentGain = context.createGain();
      silentGain.gain.value = 0;
      live.node.connect(silentGain);
      silentGain.connect(context.destination);

      if (mounted.current) setLiveTranscriptActive(true);
    } catch {
      if (!live.cancelled && mounted.current && recordingGeneration.current === generation) {
        startBrowserSpeechRecognition(generation, live);
      }
    }
  }, [startBrowserSpeechRecognition]);

  const runAudioTranscription = useCallback(async (file, generation) => {
    if (!file || !mounted.current || recordingGeneration.current !== generation) return;
    setRecognitionStatus('transcribing');
    setTranscriptionLoading(true);
    setTranscriptionError(null);
    setTranscript('');
    setInterimTranscript('');
    setTranscriptSource('none');
    try {
      const result = await transcribeSpeakingAudio(file);
      if (!mounted.current || recordingGeneration.current !== generation) return;
      const recognizedText = result?.text?.trim() || '';
      const isRecognized = result?.recognized !== false && hasJapaneseScript(recognizedText);
      if (!isRecognized) {
        setTranscript('');
        setTranscriptSource('none');
        setRecognitionStatus('failed');
        setTranscriptionError(translateText('Chưa nhận diện được nội dung giọng nói'));
        return;
      }
      setTranscript(recognizedText);
      setInterimTranscript('');
      setTranscriptSource('server');
      setRecognitionStatus('recognized');
    } catch (err) {
      if (mounted.current && recordingGeneration.current === generation) {
        setTranscript('');
        setTranscriptSource('none');
        setRecognitionStatus('failed');
        setTranscriptionError(err);
      }
    } finally {
      if (mounted.current && recordingGeneration.current === generation) {
        setTranscriptionLoading(false);
        setLoading(false);
      }
    }
  }, []);

  const stopListening = useCallback(() => {
    stopTimers();
    teardownLiveSession();
    const current = recording.current;
    if (current?.state === 'recording') {
      if (mounted.current) setLoading(true);
      current.stop();
    }
  }, [stopTimers, teardownLiveSession]);

  const startListening = useCallback(async () => {
    if (recording.current || gradingInProgress.current) return;
    const generation = ++recordingGeneration.current;
    setLoading(true);
    setError(null);
    setGradingError(null);
    setGradingPhase('idle');
    setRecognitionStatus('idle');
    setTranscript('');
    setInterimTranscript('');
    setTranscriptionError(null);
    setTranscriptionLoading(false);
    setTranscriptSource('none');
    setAudioFile(null);
    setGrading(null);
    setSubmissionId(null);
    setDurationSeconds(0);

    let stream;
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
        throw new Error(translateText('Trình duyệt chưa hỗ trợ thu âm.'));
      }
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (!mounted.current || recordingGeneration.current !== generation) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      const mimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((type) =>
        MediaRecorder.isTypeSupported(type),
      );
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      const chunks = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };
      recorder.onstop = async () => {
        stopTimers();
        teardownLiveSession();
        stream.getTracks().forEach((track) => track.stop());
        if (streamRef.current === stream) streamRef.current = null;
        recording.current = null;
        if (!mounted.current || recordingGeneration.current !== generation) return;

        setMediaStream(null);
        setIsListening(false);
        setLoading(true);
        setRecognitionStatus('transcribing');
        setTranscriptionLoading(true);
        setTranscript('');
        setInterimTranscript('');
        setTranscriptSource('none');

        const elapsed = startedAtRef.current
          ? Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000))
          : 0;
        setDurationSeconds(elapsed);

        let handedOffToStt = false;
        try {
          const mime = recorder.mimeType || mimeType || 'audio/webm';
          const captured = new Blob(chunks, { type: mime });
          if (!captured.size) {
            throw new Error(translateText('Bản thu âm trống. Vui lòng thử lại.'));
          }

          let replayFile;
          try {
            const wav = await convertBlobToWav16k(captured);
            replayFile = wav;
            try {
              replayFile = await cleanSpeakingAudio(wav);
            } catch {
              // Keep the uncleaned 16kHz WAV when server-side noise reduction is unavailable.
            }
          } catch (wavErr) {
            if (String(wavErr?.message || '').includes('30')) {
              throw wavErr;
            }
            const extension = mime.includes('mp4') ? 'mp4' : 'webm';
            replayFile = new File(chunks, `speaking.${extension}`, { type: mime });
          }

          if (mounted.current && recordingGeneration.current === generation) {
            setAudioFile(replayFile);
            handedOffToStt = true;
            await runAudioTranscription(replayFile, generation);
          }
        } catch (err) {
          if (mounted.current && recordingGeneration.current === generation) {
            setRecognitionStatus('idle');
            setTranscriptionLoading(false);
            setError(describeMicrophoneError(err, 'Không thể xử lý bản thu âm.'));
          }
        } finally {
          if (!handedOffToStt && mounted.current && recordingGeneration.current === generation) {
            setTranscriptionLoading(false);
            setLoading(false);
          }
        }
      };

      streamRef.current = stream;
      recording.current = recorder;
      startedAtRef.current = Date.now();
      recorder.start(250);

      setMediaStream(stream);
      setIsListening(true);
      setRecognitionStatus('recording');

      timerRef.current = setInterval(() => {
        if (!mounted.current) return;
        setDurationSeconds(Math.max(0, Math.floor((Date.now() - startedAtRef.current) / 1000)));
      }, 250);
      maxDurationTimerRef.current = setTimeout(() => {
        if (recording.current?.state === 'recording') {
          stopListening();
        }
      }, 29 * 1000);

      void startLiveTranscription(stream, generation);
    } catch (err) {
      stopTimers();
      teardownLiveSession();
      recording.current = null;
      streamRef.current = null;
      stream?.getTracks().forEach((track) => track.stop());
      if (mounted.current) {
        setMediaStream(null);
        setIsListening(false);
        setRecognitionStatus('idle');
        setError(describeMicrophoneError(err));
      }
    } finally {
      if (mounted.current && recordingGeneration.current === generation) {
        setLoading(false);
      }
    }
  }, [runAudioTranscription, startLiveTranscription, stopListening, stopTimers, teardownLiveSession]);

  const transcribeRecording = useCallback(async () => {
    if (!audioFile || transcriptionLoading || gradingInProgress.current || isListening) return;
    setLoading(true);
    await runAudioTranscription(audioFile, recordingGeneration.current);
  }, [audioFile, transcriptionLoading, isListening, runAudioTranscription]);

  const uploadAudioFile = useCallback(async (file) => {
    if (!file || recording.current || gradingInProgress.current) return;
    const generation = ++recordingGeneration.current;
    setError(null);
    setGrading(null);
    setSubmissionId(null);
    setGradingPhase('idle');
    setGradingError(null);
    setDurationSeconds(0);
    setAudioFile(file);
    setLoading(true);
    await runAudioTranscription(file, generation);
  }, [runAudioTranscription]);

  async function gradeRecording(referenceText = '', levelCode = '', options = {}) {
    const effectiveText = (referenceText || transcript || '').trim();
    if (!audioFile || !hasJapaneseScript(effectiveText) || gradingInProgress.current) return;
    const currentGeneration = recordingGeneration.current;
    gradingInProgress.current = true;
    setLoading(true);
    setIsGrading(true);
    setGradingPhase('running');
    setGradingError(null);
    setCreditsPreserved(true);
    setError(null);

    const useToast = options?.silentToast !== true;
    const toastKey = 'speech-grade';
    if (useToast) {
      notify.loading(translateText('Riki AI đang phân tích bài nói…'), '', { key: toastKey, maxWaitMs: 35000 });
    }

    try {
      const levelId = levelCode ? await getPracticeLevelId(levelCode) : null;
      const resolvedTopic = options?.topic?.trim() || '';
      const result = await gradeSpeaking(audioFile, levelId, resolvedTopic, effectiveText);
      if (!mounted.current || recordingGeneration.current !== currentGeneration) {
        if (useToast) notify.dismiss(toastKey);
        return;
      }

      if (result?.transcript) {
        setTranscript(result.transcript);
        setInterimTranscript('');
        setTranscriptSource('server');
        setRecognitionStatus('recognized');
      }
      if (result?.submissionId) {
        setSubmissionId(result.submissionId);
      }

      if (result?.grading) {
        setGrading(result.grading);
        setGradingPhase('idle');
        if (useToast) {
          notify.success(translateText('Đã có kết quả đánh giá AI.'), '', { key: toastKey, replace: true });
        }
      } else {
        const note = result?.gradingNote || translateText('Chưa đánh giá được bài nói.');
        setGrading(null);
        setGradingPhase('failed');
        setGradingError(note);
        setCreditsPreserved(true);
        if (useToast) {
          notify.warning(translateText('Chưa đánh giá được bài nói'), note, { key: toastKey, replace: true });
        }
      }
    } catch (err) {
      if (mounted.current && recordingGeneration.current === currentGeneration) {
        setGradingPhase('failed');
        setGradingError(err);
        setCreditsPreserved(true);
      }
      if (useToast) {
        notify.apiError(err, translateText('Chưa đánh giá được bài nói'), { key: toastKey, replace: true });
      }
    } finally {
      gradingInProgress.current = false;
      if (mounted.current) {
        setLoading(false);
        setIsGrading(false);
      }
      void queryClient.invalidateQueries({ queryKey: ['study-subscription'] });
      void queryClient.invalidateQueries({ queryKey: ['practice-history'] });
    }
  }

  const dismissGradingModal = useCallback(() => {
    if (gradingInProgress.current) return;
    setGradingPhase('idle');
    setGradingError(null);
  }, []);

  const resetTranscript = useCallback(() => {
    stopTimers();
    teardownLiveSession();
    if (recording.current?.state === 'recording') {
      recording.current.onstop = null;
      recording.current.stop();
      recording.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    recordingGeneration.current++;

    setIsListening(false);
    setRecognitionStatus('idle');
    setMediaStream(null);
    setTranscript('');
    setInterimTranscript('');
    setTranscriptionError(null);
    setTranscriptionLoading(false);
    setTranscriptSource('none');
    setLiveTranscriptActive(false);
    setLoading(false);
    setAudioFile(null);
    setDurationSeconds(0);
    setGrading(null);
    setSubmissionId(null);
    setGradingPhase('idle');
    setGradingError(null);
    setError(null);
  }, [stopTimers, teardownLiveSession]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stopTimers();
      teardownLiveSession();
      const recorder = recording.current;
      if (recorder?.state === 'recording') {
        recorder.onstop = null;
        recorder.stop();
      }
      recorder?.stream?.getTracks().forEach((track) => track.stop());
      streamRef.current?.getTracks().forEach((track) => track.stop());
      recording.current = null;
      streamRef.current = null;
    };
  }, [stopTimers, teardownLiveSession]);

  const fullText = [transcript, interimTranscript].filter(Boolean).join(' ');

  return {
    isListening,
    recognitionStatus,
    transcript,
    interimTranscript,
    fullText,
    transcriptionLoading,
    transcriptionError,
    loading,
    isGrading,
    gradingPhase,
    gradingError,
    creditsPreserved,
    error,
    audioFile,
    mediaStream,
    durationSeconds,
    grading,
    submissionId,
    transcriptSource,
    liveTranscriptActive,
    gradeRecording,
    transcribeRecording,
    uploadAudioFile,
    dismissGradingModal,
    startListening,
    stopListening,
    resetTranscript,
  };
}
