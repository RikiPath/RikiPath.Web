import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Check, ChevronRight, HelpCircle, Loader2, Mic, RotateCcw, Sparkles, Square, Ticket, Upload } from 'lucide-react';
import {
  Badge,
  Banner,
  Button,
  Card,
  Modal,
  PageContainer,
  cx,
} from '@/components/ui';
import { ControlGroup, CounterPill, IllustratedPageHeader } from '@/features/learner-ui';
import AfterSubmitGuide from '@/features/learning-journey/components/AfterSubmitGuide.jsx';
import SkillPracticeSwitch from '@/features/learning-journey/components/SkillPracticeSwitch.jsx';
import { errorMessage as formatApiError } from '@/api/apiErrors.js';
import { LearnerShell } from '@/layouts';
import { useStudyAccess } from '@/features/entitlements/useStudyAccess.js';
import { useStudyUnlock } from '@/features/entitlements/studyUnlock.js';
import { resolveFeatureAiQuota } from '@/features/checkout/planGroups.js';
import GradingFeedback from '@/features/practice/components/GradingFeedback.jsx';
import PronunciationFeedback from '@/features/speaking/PronunciationFeedback.jsx';
import { useSpeakingGrading } from '@/features/speaking/hooks/useSpeechToText.js';
import { japaneseToRomaji } from '@/features/speaking/utils/japaneseRomaji.js';
import SpeakingWaveform from '@/features/speaking/components/SpeakingWaveform.jsx';
import SpeakingAudioPlayer from '@/features/speaking/components/SpeakingAudioPlayer.jsx';
import SpeakingAiGradingModal from '@/features/speaking/components/SpeakingAiGradingModal.jsx';
import SpeakingSituationPrompt from '@/features/speaking/components/SpeakingSituationPrompt.jsx';
import {
  defaultSpeakingRole,
  parseSpeakingDialogue,
  roleScriptText,
} from '@/features/speaking/utils/speakingDialogueRoles.js';
import { useDesktopLg } from '@/hooks/useDesktopLg.js';
import { useLocale } from '@/locales/locale.js';
import '@/features/speaking/components/speakingPractice.css';

const MAX_AUDIO_UPLOAD_BYTES = 10 * 1024 * 1024;
const AUDIO_FILE_PATTERN = /\.(mp3|wav|m4a|webm|ogg)$/i;

const HAS_JAPANESE_SCRIPT = /[぀-ヿ㐀-鿿]/u;

function formatTimer(totalSeconds) {
  const safe = Number.isFinite(totalSeconds) && totalSeconds > 0 ? Math.floor(totalSeconds) : 0;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function isQuotaBlockingError(err) {
  if (!err || typeof err !== 'object') return false;
  const code = err?.data?.errorCode || err?.errorCode;
  return (
    err.status === 403 &&
    ['AI_CREDIT_REQUIRED', 'SPEAKING_PACKAGE_REQUIRED', 'SELF_STUDY_PACKAGE_REQUIRED', 'FEATURE_PLAN_REQUIRED'].includes(
      code,
    )
  ) || ['AI_CREDIT_REQUIRED', 'SPEAKING_PACKAGE_REQUIRED', 'SELF_STUDY_PACKAGE_REQUIRED'].includes(code);
}

export default function SpeakingPracticePage() {
  const { tr, trf } = useLocale();
  const { pathname, state: locationState } = useLocation();
  const isDesktop = useDesktopLg();
  const topicPractice = isDesktop && locationState?.topicPractice && typeof locationState.topicPractice === 'object'
    ? locationState.topicPractice
    : null;
  const topicDialogue = useMemo(
    () => parseSpeakingDialogue(topicPractice?.text),
    [topicPractice?.text],
  );
  const topicPromptKey = `${topicPractice?.text || ''}::${topicPractice?.selectedRole || ''}`;
  const derivedTopicRole = topicPractice?.selectedRole || defaultSpeakingRole(topicDialogue) || 'A';
  const [rolePromptKey, setRolePromptKey] = useState(topicPromptKey);
  const [selectedRole, setSelectedRole] = useState(derivedTopicRole);
  if (rolePromptKey !== topicPromptKey) {
    setRolePromptKey(topicPromptKey);
    setSelectedRole(derivedTopicRole);
  }

  /** Expected Japanese for AI grading: selected role lines, or the full situation prompt. */
  const gradingReferenceText = useMemo(() => {
    const source = String(topicPractice?.text || '').trim();
    if (!source) return '';
    if (topicDialogue && selectedRole) {
      return roleScriptText(topicDialogue, selectedRole).trim() || source;
    }
    return source;
  }, [topicPractice?.text, topicDialogue, selectedRole]);

  const gradingTopic = useMemo(() => {
    const title = String(topicPractice?.title || '').trim();
    const meaning = String(topicPractice?.meaning || '').trim();
    return title || meaning;
  }, [topicPractice?.title, topicPractice?.meaning]);

  const [romajiState, setRomajiState] = useState({
    source: '',
    text: '',
    loading: false,
    error: false,
  });
  const [guideOpen, setGuideOpen] = useState(false);
  const statusId = useId();
  const feedbackRef = useRef(null);
  const audioInputRef = useRef(null);
  const [uploadError, setUploadError] = useState('');

  const studyAccess = useStudyAccess();
  const unlock = useStudyUnlock();
  const subscription = studyAccess.data;
  const speakingQuotaInfo = resolveFeatureAiQuota(subscription, 'AI_SPEAKING', 'speaking');
  const speakingQuota = speakingQuotaInfo ? speakingQuotaInfo.remaining : null;
  const speakingCost = speakingQuotaInfo ? speakingQuotaInfo.cost : 1;

  const {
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
    gradeRecording,
    transcribeRecording,
    uploadAudioFile,
    dismissGradingModal,
    startListening,
    stopListening,
    resetTranscript,
  } = useSpeakingGrading();

  const recognizedJapanese = recognitionStatus === 'recognized' ? transcript.trim() : '';
  const hasRecognizedJapanese = HAS_JAPANESE_SCRIPT.test(recognizedJapanese);

  useEffect(() => {
    let active = true;
    if (!recognizedJapanese) return () => { active = false; };
    const timer = setTimeout(async () => {
      setRomajiState((prev) => ({
        ...prev,
        source: recognizedJapanese,
        loading: true,
        error: false,
      }));
      try {
        const converted = await japaneseToRomaji(recognizedJapanese);
        if (active) {
          setRomajiState({
            source: recognizedJapanese,
            text: converted,
            loading: false,
            error: false,
          });
        }
      } catch {
        if (active) {
          setRomajiState({
            source: recognizedJapanese,
            text: '',
            loading: false,
            error: true,
          });
        }
      }
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [recognizedJapanese]);

  const audioPreviewUrl = useMemo(
    () => (audioFile ? URL.createObjectURL(audioFile) : ''),
    [audioFile],
  );

  useEffect(() => () => {
    if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
  }, [audioPreviewUrl]);

  useEffect(() => {
    if (!grading || !feedbackRef.current) return;
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    feedbackRef.current.scrollIntoView({
      behavior: reduced ? 'auto' : 'smooth',
      block: 'nearest',
    });
  }, [grading]);

  const hasLiveText = Boolean(fullText || transcript || interimTranscript);
  const showRecognitionBox = isListening || Boolean(audioFile) || recognitionStatus !== 'idle';
  const isOutOfQuota = speakingQuota === 0;
  const isErrorQuota = isQuotaBlockingError(error);
  const isTranscriptionQuotaError = isQuotaBlockingError(transcriptionError);
  const isGradingQuotaError = isQuotaBlockingError(gradingError);
  const isTranscribing = recognitionStatus === 'transcribing' || transcriptionLoading;
  const canRequestEvaluation =
    Boolean(audioFile) &&
    recognitionStatus === 'recognized' &&
    hasRecognizedJapanese &&
    !isListening &&
    !isTranscribing &&
    !loading &&
    !isGrading;

  const errorMessage = error
    ? typeof error === 'string'
      ? error
      : formatApiError(error, tr('Không thể thu âm lúc này.'))
    : '';

  const transcriptionErrorDetail =
    transcriptionError && typeof transcriptionError === 'object'
      ? formatApiError(transcriptionError, tr('Chưa nhận diện được nội dung giọng nói'))
      : '';

  function handleToggleListening() {
    if (isListening) {
      stopListening();
    } else if (!loading && !isTranscribing && !isGrading) {
      startListening();
    }
  }

  function handleRequestEvaluation() {
    if (!canRequestEvaluation) return;
    if (isOutOfQuota && unlock?.requestUnlock) {
      unlock.requestUnlock('/speech', 'Luyện nói', Mic);
      return;
    }
    // Prefer situation/role script as reference; free practice falls back to transcript inside the hook.
    void gradeRecording(gradingReferenceText, topicPractice?.level || '', {
      silentToast: true,
      topic: gradingTopic,
    });
  }

  function handleRecordAgain() {
    setUploadError('');
    resetTranscript();
  }

  function handleAudioFileChange(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const isAudio = file.type.startsWith('audio/') || AUDIO_FILE_PATTERN.test(file.name);
    if (!isAudio) {
      setUploadError(tr('Vui lòng chọn tệp âm thanh (MP3, WAV, M4A, WEBM hoặc OGG).'));
      return;
    }
    if (file.size > MAX_AUDIO_UPLOAD_BYTES) {
      setUploadError(tr('Tệp ghi âm vượt quá 10 MB. Vui lòng chọn tệp ngắn hơn.'));
      return;
    }
    setUploadError('');
    void uploadAudioFile(file);
  }

  const micAriaLabel = isListening
    ? tr('Dừng ghi âm')
    : audioFile
      ? tr('Ghi âm lượt mới')
      : tr('Bắt đầu nói tiếng Nhật');

  const statusHeadline =
    recognitionStatus === 'recording'
      ? tr('Đang ghi âm…')
      : recognitionStatus === 'transcribing'
        ? tr('Đang nhận diện giọng nói…')
        : recognitionStatus === 'recognized'
          ? tr('Đã nhận diện nội dung')
          : recognitionStatus === 'failed'
            ? tr('Chưa nhận diện được giọng nói')
            : loading && !isGrading
              ? tr('Đang xử lý…')
              : tr('Nhấn micro để nói');

  const recognitionBadge =
    recognitionStatus === 'recording'
      ? { tone: 'brand', label: tr('Đang ghi âm') }
      : recognitionStatus === 'transcribing'
        ? { tone: 'brand', label: tr('Đang xử lý…') }
        : recognitionStatus === 'recognized'
          ? { tone: 'success', label: tr('Nhận diện thành công') }
          : recognitionStatus === 'failed'
            ? { tone: 'warning', label: tr('Nhận diện thất bại') }
            : null;

  const currentFlowStep = grading
    ? 3
    : isGrading || (recognitionStatus === 'recognized' && hasRecognizedJapanese)
      ? 3
      : recognitionStatus === 'transcribing' || recognitionStatus === 'failed' || (audioFile && !isListening)
        ? 2
        : 1;

  const flowSteps = [
    {
      step: 1,
      label: tr('1. Ghi âm'),
      done: Boolean(audioFile) && !isListening,
      active: currentFlowStep === 1,
    },
    {
      step: 2,
      label: tr('2. Nhận diện & Romaji'),
      done: recognitionStatus === 'recognized' && hasRecognizedJapanese,
      active: currentFlowStep === 2,
    },
    {
      step: 3,
      label: tr('3. Đánh giá AI'),
      done: Boolean(grading),
      active: currentFlowStep === 3,
    },
  ];

  const plansLocationState = {
    from: { pathname },
    requiredFeatureLabel: tr('Luyện nói AI'),
  };

  return (
    <LearnerShell pathname={pathname} breadcrumb={tr('Ghi âm')}>
      <PageContainer data-page="SpeakingPracticePage" width="default" className="space-y-4">
        <SkillPracticeSwitch skill="speaking" active="studio" />
        <IllustratedPageHeader
          icon="speaking"
          tone="mint"
          className="mb-5"
          eyebrow={tr('Luyện nói')}
          title={topicPractice?.title ? tr(topicPractice.title) : tr('Ghi âm tiếng Nhật')}
          description={
            topicPractice
              ? tr('Ghi âm theo tình huống của bài luyện nói. Hệ thống nhận diện tiếng Nhật, hiện Romaji và góp ý phát âm từ AI.')
              : tr('Ghi âm tự do bằng tiếng Nhật để nhận diện văn bản, xem Romaji và gửi AI đánh giá phát âm — không gắn với bài luyện tập.')
          }
          actions={
            <ControlGroup>
              {speakingQuota !== null && (
                <CounterPill icon={Ticket} tone={speakingQuota > 0 ? 'brand' : 'neutral'}>
                  {trf('Lượt AI còn lại: {0}', { 0: speakingQuota })}
                </CounterPill>
              )}
              <Button
                type="button"
                variant="secondary"
                size="md"
                icon={HelpCircle}
                onClick={() => setGuideOpen(true)}
              >
                {tr('Hướng dẫn')}
              </Button>
            </ControlGroup>
          }
        />

        <div className="mx-auto w-full max-w-[660px] space-y-5">
          {topicPractice?.text && (
            <Card padded className="space-y-3 border-rp-brand-border/60 bg-rp-brand-tint/40">
              <SpeakingSituationPrompt
                text={topicPractice.text}
                meaning={topicPractice.meaning}
                level={topicPractice.level}
                selectedRole={topicDialogue ? selectedRole : null}
                onRoleChange={setSelectedRole}
              />
              {topicPractice.lessonId != null && (
                <div className="pt-1">
                  <Button
                    as={Link}
                    to={`/lesson-player/${encodeURIComponent(String(topicPractice.lessonId))}/?category=speaking`}
                    variant="link"
                    size="sm"
                  >
                    {tr('Quay lại bài luyện nói')}
                  </Button>
                </div>
              )}
            </Card>
          )}

          {isOutOfQuota && (
            <Banner
              tone="warning"
              actions={
                <Link
                  to="/plans/"
                  state={plansLocationState}
                  className="rp-link text-xs font-semibold"
                >
                  {tr('Bổ sung lượt AI')}
                </Link>
              }
            >
              {tr('Bạn đã hết lượt đánh giá AI. Bạn vẫn có thể ghi âm và nghe lại miễn phí, hoặc nạp thêm lượt để nhận phân tích từ Riki AI.')}
            </Banner>
          )}

          <Card padded={false} className="overflow-hidden p-6 sm:p-8">
            {/* Flow Steps Indicator */}
            <ol
              aria-label={tr('Quy trình luyện nói với Riki AI')}
              className="mb-6 flex flex-wrap items-center justify-center gap-1.5 text-xs"
            >
              {flowSteps.map((item, idx) => (
                <li key={item.step} className="inline-flex items-center gap-1.5">
                  <span
                    className={cx(
                      'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-semibold transition-colors',
                      item.done
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        : item.active
                          ? 'border-rp-brand/30 bg-rp-brand-tint text-rp-brand-strong'
                          : 'border-rp-line bg-rp-bg-2 text-rp-text-muted',
                    )}
                  >
                    {item.done && <Check aria-hidden="true" className="h-3.5 w-3.5" />}
                    <span>{item.label}</span>
                  </span>
                  {idx < flowSteps.length - 1 && (
                    <ChevronRight aria-hidden="true" className="hidden h-3.5 w-3.5 text-rp-text-muted sm:inline" />
                  )}
                </li>
              ))}
            </ol>

            {/* 1. Centered Sakura Microphone Studio */}
            <div className="flex flex-col items-center text-center">
              <div className="rp-mic-stage" data-recording={isListening ? 'true' : 'false'}>
                <span aria-hidden="true" className="rp-mic-halo" />
                <span aria-hidden="true" className="rp-mic-ripple" />
                <span aria-hidden="true" className="rp-mic-ripple rp-mic-ripple--delayed" />
                <button
                  type="button"
                  data-recording={isListening ? 'true' : 'false'}
                  aria-label={micAriaLabel}
                  aria-pressed={isListening}
                  aria-describedby={statusId}
                  disabled={(loading && !isListening) || isTranscribing || isGrading}
                  onClick={handleToggleListening}
                  className="rp-mic-button rp-focus text-white"
                >
                  {isListening ? (
                    <Square aria-hidden="true" className="h-7 w-7 fill-current" />
                  ) : (
                    <Mic aria-hidden="true" className="h-9 w-9" strokeWidth={2.2} />
                  )}
                </button>
              </div>

              {(isListening || audioFile) && (
                <div className="mt-3 w-full space-y-2.5">
                  {isListening && <SpeakingWaveform stream={mediaStream} isRecording={isListening} />}

                  <div className="inline-flex items-center gap-2 rounded-full border border-rp-line bg-rp-bg-2 px-3.5 py-1 text-xs font-semibold tabular-nums text-rp-text">
                    {isListening && (
                      <span aria-hidden="true" className="h-2 w-2 rounded-full bg-rp-brand" />
                    )}
                    <span>{formatTimer(durationSeconds)}</span>
                  </div>
                </div>
              )}

              <div id={statusId} role="status" className="mt-4 max-w-md space-y-1.5">
                <p className="text-base font-bold text-rp-text">{statusHeadline}</p>
                {!isListening && !audioFile && recognitionStatus === 'idle' && (
                  <p className="text-xs leading-5 text-rp-text-2">
                    {tr('Nói tiếng Nhật tự nhiên (tối đa 30 giây). Hệ thống sẽ tự động nhận diện nội dung và hiển thị Romaji.')}
                  </p>
                )}
              </div>

              {!isListening && (
                <div className="mt-3 flex flex-col items-center gap-2">
                  <input
                    ref={audioInputRef}
                    type="file"
                    accept="audio/*,.mp3,.wav,.m4a,.webm,.ogg"
                    className="sr-only"
                    tabIndex={-1}
                    aria-hidden="true"
                    onChange={handleAudioFileChange}
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={Upload}
                    disabled={loading || isTranscribing || isGrading}
                    onClick={() => audioInputRef.current?.click()}
                  >
                    {tr('Tải file ghi âm')}
                  </Button>
                  {uploadError && (
                    <p role="alert" className="text-xs text-rp-danger">{uploadError}</p>
                  )}
                </div>
              )}
            </div>

            {/* 2. Audio Playback & Download (available after recording completes) */}
            {audioPreviewUrl && !isListening && (
              <div className="mt-6">
                <SpeakingAudioPlayer
                  key={audioPreviewUrl}
                  audioUrl={audioPreviewUrl}
                  fallbackDuration={durationSeconds}
                  downloadFileName="rikipath-speaking.wav"
                />
              </div>
            )}

            {/* 3. Automatic Speech Recognition Output + Romaji */}
            {showRecognitionBox && (
              <div className="mt-6 border-t border-rp-line pt-5">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-rp-text">
                    {tr('Nội dung nhận diện từ giọng nói')}
                  </h2>
                  {recognitionBadge && (
                    <Badge tone={recognitionBadge.tone} size="sm" icon={false}>
                      {recognitionBadge.label}
                    </Badge>
                  )}
                </div>

                <div
                  aria-live="polite"
                  aria-atomic="true"
                  className="min-h-[92px] rounded-rp-card border border-rp-line bg-rp-bg-2 px-4 py-3.5"
                >
                  {recognitionStatus === 'transcribing' ? (
                    <div className="flex items-center gap-2.5 py-1 text-sm text-rp-text-2">
                      <Loader2 aria-hidden="true" className="h-4 w-4 shrink-0 animate-spin text-rp-brand" />
                      <span>{tr('Đang nhận diện nội dung từ bản thu âm…')}</span>
                    </div>
                  ) : recognitionStatus === 'recognized' && hasRecognizedJapanese ? (
                    <div>
                      <p
                        lang="ja"
                        className="whitespace-pre-wrap break-words font-['Noto_Sans_JP',sans-serif] text-[17px] leading-8 text-rp-text"
                      >
                        {recognizedJapanese}
                      </p>

                      <div className="mt-3 border-t border-rp-line pt-2.5">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-rp-text-muted">
                          Romaji
                        </p>
                        <p lang="ja-Latn" className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-rp-brand-strong">
                          {romajiState.source !== recognizedJapanese || romajiState.loading
                            ? tr('Đang chuyển sang Romaji…')
                            : romajiState.error
                              ? tr('Chưa tạo được phiên âm Romaji.')
                              : romajiState.text || '—'}
                        </p>
                      </div>
                    </div>
                  ) : recognitionStatus === 'failed' ? (
                    <div className="space-y-2">
                      <p className="text-sm font-semibold text-rp-warning">
                        {tr('Chưa nhận diện được nội dung giọng nói')}
                      </p>
                      <p className="text-xs leading-5 text-rp-text-2">
                        {transcriptionErrorDetail ||
                          tr('Hãy nói rõ hơn bằng tiếng Nhật ở nơi yên tĩnh rồi ghi âm lại.')}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {isTranscriptionQuotaError ? (
                          <Link
                            to="/plans/"
                            state={plansLocationState}
                            className="rp-link text-xs font-semibold"
                          >
                            {tr('Mua gói ngay')}
                          </Link>
                        ) : (
                          audioFile && (
                            <Button
                              type="button"
                              variant="secondary"
                              size="xs"
                              icon={RotateCcw}
                              disabled={loading || isTranscribing || isGrading}
                              onClick={transcribeRecording}
                            >
                              {tr('Thử nhận diện lại')}
                            </Button>
                          )
                        )}
                      </div>
                    </div>
                  ) : isListening && hasLiveText ? (
                    <p
                      lang="ja"
                      className="whitespace-pre-wrap break-words font-['Noto_Sans_JP',sans-serif] text-[17px] leading-8 text-rp-text"
                    >
                      <span>{transcript}</span>
                      {interimTranscript && (
                        <span className="text-rp-brand-strong">
                          {transcript ? ' ' : ''}
                          {interimTranscript}
                        </span>
                      )}
                      {!transcript && !interimTranscript && fullText}
                    </p>
                  ) : (
                    <p className="text-xs leading-6 text-rp-text-muted">
                      {tr('Đang lắng nghe…')}
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* 4. Microphone / Recording Error Banner */}
            {errorMessage && (
              <div className="mt-5">
                <Banner
                  tone="danger"
                  actions={
                    isErrorQuota ? (
                      <Link
                        to="/plans/"
                        state={plansLocationState}
                        className="rp-link text-xs font-semibold"
                      >
                        {tr('Mua gói ngay')}
                      </Link>
                    ) : null
                  }
                >
                  {errorMessage}
                </Banner>
              </div>
            )}

            {/* 5. Compact Centered Action Buttons & AI Credit Notice */}
            {audioFile && !isListening && (
              <div className="mt-6 space-y-3 border-t border-rp-line pt-5">
                {gradingReferenceText && !grading && (
                  <p className="text-center text-xs leading-5 text-rp-text-muted">
                    {topicDialogue && selectedRole
                      ? trf('AI sẽ đối chiếu phát âm với câu mẫu của Vai {0}.', { 0: selectedRole })
                      : tr('AI sẽ đối chiếu phát âm với câu mẫu của tình huống.')}
                  </p>
                )}
                <div className="flex flex-wrap items-center justify-center gap-3">
                {!grading ? (
                  <>
                    <Button
                      type="button"
                      variant="primary"
                      size="md"
                      icon={Sparkles}
                      disabled={!canRequestEvaluation}
                      onClick={handleRequestEvaluation}
                    >
                      {trf('Nhận đánh giá AI · {0} lượt AI', { 0: speakingCost })}
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="md"
                      icon={RotateCcw}
                      disabled={loading || isTranscribing || isGrading}
                      onClick={handleRecordAgain}
                    >
                      {tr('Ghi âm lại')}
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      type="button"
                      variant="primary"
                      size="md"
                      icon={RotateCcw}
                      disabled={loading || isTranscribing || isGrading}
                      onClick={handleRecordAgain}
                    >
                      {tr('Ghi âm lại lượt mới')}
                    </Button>
                    {submissionId && (
                      <Button
                        as={Link}
                        to={`/ai-scoring/?submissionId=${submissionId}`}
                        variant="secondary"
                        size="md"
                      >
                        {tr('Xem trong lịch sử')}
                      </Button>
                    )}
                  </>
                )}
                </div>
              </div>
            )}

            <p className="mt-5 flex items-center justify-center gap-1.5 border-t border-rp-line pt-4 text-center text-xs text-rp-text-2">
              <Ticket aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-rp-brand-strong" />
              <span>
                {trf('Ghi âm và nhận diện giọng nói miễn phí. Sử dụng Đánh giá AI sẽ trừ {0} lượt AI mỗi lần chấm.', {
                  0: speakingCost,
                })}
              </span>
            </p>
          </Card>

          <AfterSubmitGuide
            description={tr('Bài nói được lưu vào lịch sử kèm điểm phát âm, điểm mạnh, lỗi cần chỉnh và gợi ý cải thiện.')}
            links={[
              { to: '/ai-scoring/?type=speaking', label: tr('Mở danh sách bài đã nộp →') },
              { to: '/learning-topics/?practice=speaking', label: tr('Luyện nói theo chủ đề →') },
            ]}
          />

          {grading && (
            <div ref={feedbackRef} className="space-y-5">
              <PronunciationFeedback
                assessment={grading?.pronunciation}
                audioFeedback={grading?.speakingAudioFeedback}
              />
              <GradingFeedback grading={grading} skill={tr('luyện nói')} />
            </div>
          )}
        </div>

        {/* Riki AI Mascot Analyzing Modal */}
        <SpeakingAiGradingModal
          open={isGrading || gradingPhase === 'failed'}
          phase={isGrading ? 'running' : gradingPhase}
          error={gradingError}
          isQuotaError={isGradingQuotaError}
          creditsPreserved={creditsPreserved}
          plansState={plansLocationState}
          onRetry={handleRequestEvaluation}
          onClose={dismissGradingModal}
        />

        {/* Guide Modal (fixed header & footer, scrollable body) */}
        <Modal
          open={guideOpen}
          onClose={() => setGuideOpen(false)}
          size="md"
          variant="info"
          title={tr('Hướng dẫn luyện nói tiếng Nhật')}
          footer={
            <Button variant="primary" size="md" onClick={() => setGuideOpen(false)}>
              {tr('Đã hiểu')}
            </Button>
          }
        >
          <div className="space-y-4 text-sm leading-6 text-rp-text-2">
            <div>
              <h3 className="font-semibold text-rp-text">{tr('Quy trình luyện nói với Riki AI')}</h3>
              <ol className="mt-2 list-decimal space-y-2 pl-5">
                <li>{tr('Nhấn nút micro ở trung tâm và nói tiếng Nhật tự nhiên (tối đa 30 giây).')}</li>
                <li>{tr('Sau khi dừng ghi âm, hệ thống tự động nhận diện lời nói tiếng Nhật và hiển thị Romaji tương ứng.')}</li>
                <li>{tr('Nghe lại bản thu âm đã lọc tạp âm, tải về hoặc nhấn “Ghi âm lại” hoàn toàn miễn phí.')}</li>
                <li>{tr('Khi nội dung nhận diện đã chính xác, nhấn “Nhận đánh giá AI” để xem điểm phát âm, lỗi sai và gợi ý cải thiện.')}</li>
              </ol>
            </div>

            <div className="rounded-rp-card border border-rp-line bg-rp-bg-2 p-3.5 text-xs leading-5 text-rp-text-muted">
              <p className="font-semibold text-rp-text">{tr('Lưu ý minh bạch khi đánh giá')}</p>
              <ul className="mt-1.5 list-disc space-y-1 pl-4">
                <li>{tr('Hệ thống chỉ hiển thị văn bản thực tế nhận diện được từ giọng nói của bạn; không tạo sẵn câu mẫu.')}</li>
                <li>{tr('Khi luyện theo tình huống, AI đối chiếu phát âm với câu mẫu của vai bạn đã chọn; phần nhận diện vẫn chỉ hiện đúng lời bạn nói.')}</li>
                <li>{tr('Ghi âm, nhận diện giọng nói và nghe lại không tốn lượt; lượt AI chỉ tính khi trả về đánh giá hợp lệ.')}</li>
              </ul>
            </div>
          </div>
        </Modal>
      </PageContainer>
    </LearnerShell>
  );
}
