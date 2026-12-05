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

const NO_SPEECH_MESSAGE = 'Chúng tôi không thể nhận dạng được giọng nói của bạn.';
const hasJapaneseScript = (text) => /[぀-ヿ㐀-鿿]/u.test(text);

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

async function toAzureWav(recordedBlob) {
  const context = new (window.AudioContext || window.webkitAudioContext)();
  try {
    const decoded = await context.decodeAudioData(await recordedBlob.arrayBuffer());
    if (!decoded.duration || decoded.duration > 30) throw new Error('Bản thu âm tối đa 30 giây.');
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
    await context.close();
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
        console.warn('Amazon Transcribe returned no Japanese text', {
          receivedTranscriptEvents: session.receivedTranscriptEvents || 0,
          audioChunksSent: session.audioChunksSent || 0,
        });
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
  const [transcript, setTranscript] = useState('');
  const [transcriptionLoading, setTranscriptionLoading] = useState(false);
  const [transcriptionError, setTranscriptionError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [audioFile, setAudioFile] = useState(null);
  const [grading, setGrading] = useState(null);
  const [submissionId, setSubmissionId] = useState(null);
  const gradingInProgress = useRef(false);
  const recording = useRef(null);
  const recordingTimer = useRef(null);
  const mounted = useRef(true);
  const generation = useRef(0);

  const stopListening = useCallback(() => {
    const current = recording.current;
    if (current?.state === 'recording') {
      clearTimeout(recordingTimer.current);
      setLoading(true);
      current.stop();
    }
  }, []);

  const startListening = useCallback(async () => {
    if (recording.current) return;
    generation.current += 1;
    setLoading(true);
    setError(null);
    setTranscript('');
    setTranscriptionError(null);
    setAudioFile(null);
    setGrading(null);
    setSubmissionId(null);
    let stream;
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)
        throw new Error(translateText('Trình duyệt chưa hỗ trợ thu âm.'));
      stream = await navigator.mediaDevices.getUserMedia({ audio: {
        channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true,
      } });
      if (!mounted.current) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      const mimeType = ['audio/webm;codecs=opus', 'audio/mp4'].find(type => MediaRecorder.isTypeSupported(type));
      if (!mimeType) throw new Error(translateText('Trình duyệt chưa hỗ trợ định dạng thu âm của hệ thống.'));
      const recorder = new MediaRecorder(stream, { mimeType });
      const chunks = [];
      const currentGeneration = generation.current;
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onstop = async () => {
        stream.getTracks().forEach(track => track.stop());
        clearTimeout(recordingTimer.current);
        recording.current = null;
        if (!mounted.current || generation.current !== currentGeneration) return;
        setIsListening(false);
        try {
          const captured = new Blob(chunks, { type: recorder.mimeType });
          if (!captured.size) throw new Error('Bản thu âm trống. Vui lòng thử lại.');
          const wav = await toAzureWav(captured);
          let replayFile = wav;
          try { replayFile = await cleanSpeakingAudio(wav); }
          catch { /* Keep the original recording available when cleaning fails. */ }
          if (mounted.current && generation.current === currentGeneration) setAudioFile(replayFile);
        } catch (err) {
          if (mounted.current && generation.current === currentGeneration)
            setError(describeMicrophoneError(err, 'Không thể chuyển bản thu sang WAV.'));
        } finally {
          if (mounted.current && generation.current === currentGeneration) setLoading(false);
        }
      };
      recording.current = recorder;
      recorder.start();
      recordingTimer.current = setTimeout(() => recorder.state === 'recording' && stopListening(), 29 * 1000);
      setIsListening(true);
    } catch (err) {
      recording.current = null;
      stream?.getTracks().forEach(track => track.stop());
      if (mounted.current) setError(describeMicrophoneError(err));
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, [stopListening]);

  async function transcribeRecording() {
    if (!audioFile || transcriptionLoading) return;
    const currentGeneration = generation.current;
    setTranscriptionLoading(true);
    setTranscriptionError(null);
    try {
      const result = await transcribeSpeakingAudio(audioFile);
      if (!mounted.current || generation.current !== currentGeneration) return;
      const recognized = result?.text?.trim() || '';
      if (!hasJapaneseScript(recognized)) {
        setTranscript('');
        setTranscriptionError(translateText(NO_SPEECH_MESSAGE));
      } else {
        setTranscript(recognized);
      }
    } catch (err) {
      if (mounted.current && generation.current === currentGeneration) setTranscriptionError(err);
    } finally {
      if (mounted.current && generation.current === currentGeneration) setTranscriptionLoading(false);
    }
  }

  async function gradeRecording(referenceText, levelCode) {
    if (!audioFile || !hasJapaneseScript(referenceText) || gradingInProgress.current) return;
    const currentGeneration = generation.current;
    gradingInProgress.current = true;
    setLoading(true);
    setError(null);
    const toastKey = 'speech-grade';
    notify.loading(translateText('Đang tải bản ghi & chấm phát âm…'), '', { key: toastKey, maxWaitMs: 35000 });
    try {
      const levelId = await getPracticeLevelId(levelCode);
      const result = await gradeSpeaking(audioFile, levelId, undefined, referenceText);
      if (!mounted.current || generation.current !== currentGeneration) {
        notify.dismiss(toastKey);
        return;
      }
      setGrading(result?.grading ?? null);
      setSubmissionId(result?.submissionId ?? null);
      if (result?.grading) {
        notify.success(translateText('Đã có kết quả chấm bài nói.'), '', { key: toastKey, replace: true });
      } else {
        const note = result?.gradingNote || translateText('Chưa chấm được bài nói.');
        setError(note);
        notify.warning(translateText('Chưa chấm được bài nói'), note, { key: toastKey, replace: true });
      }
    } catch (err) {
      if (mounted.current && generation.current === currentGeneration) setError(err);
      notify.apiError(err, translateText('Chưa chấm được bài nói'), { key: toastKey, replace: true });
    } finally {
      gradingInProgress.current = false;
      if (mounted.current && generation.current === currentGeneration) setLoading(false);
      void queryClient.invalidateQueries({ queryKey: ['study-subscription'] });
    }
  }

  const resetTranscript = useCallback(() => {
    generation.current += 1;
    setTranscript('');
    setTranscriptionError(null);
    setTranscriptionLoading(false);
    setAudioFile(null);
    setGrading(null);
    setSubmissionId(null);
    setError(null);
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      generation.current += 1;
      clearTimeout(recordingTimer.current);
      const recorder = recording.current;
      if (recorder?.state === 'recording') {
        recorder.onstop = null;
        recorder.stop();
      }
      recorder?.stream.getTracks().forEach(track => track.stop());
      recording.current = null;
    };
  }, []);

  return { isListening, transcript, transcriptionLoading, transcriptionError,
    loading, error, audioFile, grading, submissionId,
    gradeRecording, transcribeRecording, startListening, stopListening, resetTranscript };
}
