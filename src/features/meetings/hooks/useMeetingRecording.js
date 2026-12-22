import { useCallback, useEffect, useRef, useState } from 'react';
import { queryClient } from '@/api/queryClient.js';
import { uploadSessionRecording } from '@/features/cohorts/api/cohortApi.js';
import { notify } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';

const WEBM_MIME_TYPES = [
  'video/webm;codecs=vp9,opus',
  'video/webm',
];

function chooseWebmMimeType() {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return '';
  return WEBM_MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type)) || '';
}

async function releaseCapture(resources) {
  if (!resources || resources.released) return;
  resources.released = true;
  if (resources.displayVideoTrack) resources.displayVideoTrack.onended = null;
  const tracks = new Set([
    ...(resources.outputStream?.getTracks() || []),
    ...(resources.displayStream?.getTracks() || []),
    ...(resources.audioDestination?.stream?.getTracks() || []),
  ]);
  tracks.forEach((track) => {
    try {
      track.stop();
    } catch (error) {
      console.warn('Could not stop a recording capture track:', error);
    }
  });
  resources.audioSources?.forEach(({ source, gain }) => {
    try {
      source.disconnect();
      gain.disconnect();
    } catch (error) {
      console.warn('Could not disconnect a recording audio source:', error);
    }
  });
  resources.audioSources?.clear();
  if (resources.audioContext && resources.audioContext.state !== 'closed') {
    try {
      await resources.audioContext.close();
    } catch (error) {
      console.warn('Could not close the recording audio context:', error);
    }
  }
}

export function useMeetingRecording({ enabled, sessionId, sessionEnded, connectionStatus, audioStreams, onRecordingStateChange }) {
  const { tr } = useLocale();
  const [status, setStatus] = useState('idle');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [uploadPercent, setUploadPercent] = useState(0);
  const recorderRef = useRef(null);
  const resourcesRef = useRef(null);
  const streamsRef = useRef(audioStreams);
  const startedAtRef = useRef(0);
  const stopPromiseRef = useRef(null);
  const startPromiseRef = useRef(null);
  const recordingStatePublishedRef = useRef(false);

  const publishRecordingState = useCallback(async (nextIsRecording) => {
    if (!onRecordingStateChange) return true;
    try {
      const synced = await onRecordingStateChange(nextIsRecording);
      if (nextIsRecording && synced === false) throw new Error('RECORDING_STATE_SYNC_FAILED');
      return synced !== false;
    } catch (error) {
      if (nextIsRecording) {
        const syncError = new Error('RECORDING_STATE_SYNC_FAILED');
        syncError.cause = error;
        throw syncError;
      }
      if (connectionStatus === 'connected') {
        notify.warning(tr('Chưa thể đồng bộ trạng thái ghi hình.'));
      }
      return false;
    }
  }, [connectionStatus, onRecordingStateChange, tr]);

  const stopPublishedRecordingState = useCallback(async () => {
    if (!recordingStatePublishedRef.current) return;
    recordingStatePublishedRef.current = false;
    await publishRecordingState(false);
  }, [publishRecordingState]);

  useEffect(() => {
    streamsRef.current = audioStreams;
    resourcesRef.current?.syncStreams?.();
  }, [audioStreams]);

  const stopRecording = useCallback(async () => {
    if (startPromiseRef.current) {
      const started = await startPromiseRef.current;
      if (!started) return false;
    }
    const completion = stopPromiseRef.current || Promise.resolve(true);
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        notify.error(tr('Không thể tạo bản ghi buổi học.'));
        recorderRef.current = null;
        const resources = resourcesRef.current;
        resourcesRef.current = null;
        if (resources) await releaseCapture(resources);
        resources?.resolveFinished(false);
        stopPromiseRef.current = null;
        setStatus('idle');
      }
    }
    await stopPublishedRecordingState();
    return completion;
  }, [stopPublishedRecordingState, tr]);

  const latestStopRecordingRef = useRef(stopRecording);
  useEffect(() => {
    latestStopRecordingRef.current = stopRecording;
  }, [stopRecording]);

  const startRecording = useCallback(async () => {
    if (!enabled || !sessionId || recorderRef.current || startPromiseRef.current || status === 'uploading') return false;
    const mimeType = chooseWebmMimeType();
    const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
    if (!mimeType || !navigator.mediaDevices?.getDisplayMedia || !AudioContextCtor) {
      notify.error(tr('Trình duyệt này chưa hỗ trợ ghi hình buổi học.'));
      return false;
    }

    let resolveStart;
    const startPromise = new Promise((resolve) => { resolveStart = resolve; });
    startPromiseRef.current = startPromise;
    setStatus('starting');
    let displayStream = null;
    let resources;
    let recordingStatePublished = false;
    try {
      displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: { displaySurface: 'browser' },
        audio: false,
        preferCurrentTab: true,
      });
      const displayVideoTrack = displayStream.getVideoTracks()[0];
      if (!displayVideoTrack) throw new Error('DISPLAY_VIDEO_TRACK_UNAVAILABLE');
      const audioContext = new AudioContextCtor();
      resources = {
        displayStream,
        displayVideoTrack,
        audioContext,
        audioDestination: null,
        outputStream: null,
        audioSources: new Map(),
        audioTrackIds: new Set(),
        chunks: [],
        recorderError: false,
        released: false,
        resolveFinished: null,
        completion: null,
        syncStreams: null,
      };
      resourcesRef.current = resources;
      resources.displayVideoTrack.onended = () => {
        if (!resources.released) void latestStopRecordingRef.current();
      };
      await audioContext.resume();
      if (displayVideoTrack.readyState !== 'live') throw new Error('DISPLAY_CAPTURE_ENDED');
      const audioDestination = audioContext.createMediaStreamDestination();
      resources.audioDestination = audioDestination;
      resources.syncStreams = () => {
        const sourceStreams = (streamsRef.current || []).filter((stream) => stream?.getTracks?.().length);
        const activeAudioTracks = new Set();
        for (const stream of sourceStreams) {
          stream.getAudioTracks().forEach((track) => {
            if (track.readyState !== 'live') return;
            activeAudioTracks.add(track.id);
            if (resources.audioTrackIds.has(track.id)) return;
            const trackStream = new MediaStream([track]);
            const source = audioContext.createMediaStreamSource(trackStream);
            const gain = audioContext.createGain();
            source.connect(gain);
            gain.connect(audioDestination);
            resources.audioTrackIds.add(track.id);
            resources.audioSources.set(track.id, { source, gain, track });
          });
        }
        resources.audioSources.forEach(({ source, gain }, trackId) => {
          if (activeAudioTracks.has(trackId)) return;
          source.disconnect();
          gain.disconnect();
          resources.audioSources.delete(trackId);
          resources.audioTrackIds.delete(trackId);
        });
        const mixGain = 1 / Math.sqrt(Math.max(1, resources.audioSources.size));
        resources.audioSources.forEach(({ gain }) => { gain.gain.value = mixGain; });
      };
      resources.syncStreams();
      resources.outputStream = new MediaStream([
        ...displayStream.getVideoTracks(),
        ...audioDestination.stream.getAudioTracks(),
      ]);
      const recorder = new MediaRecorder(resources.outputStream, { mimeType });
      resources.recorder = recorder;
      resources.completion = new Promise((resolve) => { resources.resolveFinished = resolve; });
      stopPromiseRef.current = resources.completion;
      recorder.ondataavailable = (event) => {
        if (event.data?.size) resources.chunks.push(event.data);
      };
      recorder.onerror = () => {
        resources.recorderError = true;
      };
      recorder.onstop = async () => {
        recorderRef.current = null;
        resourcesRef.current = null;
        await stopPublishedRecordingState();
        await releaseCapture(resources);
        const chunks = resources.chunks || [];
        if (resources.recorderError || chunks.length === 0) {
          notify.error(tr('Không thể tạo bản ghi buổi học.'));
          resources.resolveFinished(false);
          stopPromiseRef.current = null;
          setStatus('idle');
          return;
        }

        const file = new File(
          [new Blob(chunks, { type: recorder.mimeType || mimeType })],
          `session-${sessionId}-${Date.now()}.webm`,
          { type: recorder.mimeType || mimeType },
        );
        const durationSeconds = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
        const toastKey = `session-recording-upload-${sessionId}`;
        setStatus('uploading');
        setUploadPercent(0);
        notify.loading(tr('Đang tải bản ghi lên…'), '', { key: toastKey });
        let uploaded = false;
        try {
          await uploadSessionRecording(sessionId, file, durationSeconds, setUploadPercent);
          notify.success(tr('Đã tải bản ghi buổi học lên.'), '', { key: toastKey });
          void queryClient.invalidateQueries({ queryKey: ['session-recording', sessionId] });
          uploaded = true;
        } catch (error) {
          notify.apiError(error, tr('Chưa tải được bản ghi buổi học'), { key: toastKey });
        } finally {
          resources.resolveFinished(uploaded);
          stopPromiseRef.current = null;
          setStatus('idle');
        }
      };
      await publishRecordingState(true);
      recordingStatePublished = true;
      recordingStatePublishedRef.current = true;
      recorder.start(1000);
      recorderRef.current = recorder;
      startedAtRef.current = Date.now();
      setElapsedSeconds(0);
      setStatus('recording');
      resolveStart(true);
      return true;
    } catch (error) {
      if (recordingStatePublished) await stopPublishedRecordingState();
      if (resources) await releaseCapture(resources);
      else displayStream?.getTracks().forEach((track) => track.stop());
      resourcesRef.current = null;
      recorderRef.current = null;
      stopPromiseRef.current = null;
      setStatus('idle');
      if (
        error?.name === 'NotAllowedError'
        || error?.name === 'AbortError'
        || error?.message === 'DISPLAY_CAPTURE_ENDED'
      ) {
        notify.warning(tr('Để ghi hình, hãy cho phép chia sẻ màn hình hoặc thẻ trình duyệt.'));
      } else {
        notify.error(error?.message === 'RECORDING_STATE_SYNC_FAILED'
          ? tr('Không thể đồng bộ trạng thái ghi hình.')
          : tr('Không thể tạo bản ghi buổi học.'));
      }
      resolveStart(false);
      return false;
    } finally {
      if (startPromiseRef.current === startPromise) startPromiseRef.current = null;
    }
  }, [enabled, publishRecordingState, sessionId, status, stopPublishedRecordingState, tr]);

  useEffect(() => {
    if (status !== 'recording') return undefined;
    const timerId = setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - startedAtRef.current) / 1000));
    }, 1000);
    return () => clearInterval(timerId);
  }, [status]);

  useEffect(() => {
    if (sessionEnded && (recorderRef.current || startPromiseRef.current)) void stopRecording();
  }, [sessionEnded, stopRecording]);

  useEffect(() => {
    if (connectionStatus !== 'connected' && (recorderRef.current || startPromiseRef.current)) {
      void stopRecording();
    }
  }, [connectionStatus, stopRecording]);

  useEffect(() => () => { void latestStopRecordingRef.current(); }, []);

  return {
    status,
    isRecording: status === 'recording',
    elapsedSeconds,
    uploadPercent,
    startRecording,
    stopRecording,
  };
}
