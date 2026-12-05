import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';

import { ArrowLeft, BookOpenText, Download, HelpCircle, Mic, RotateCcw, Square, Ticket } from 'lucide-react';
import {
  Banner,
  Button,
  Card,
  CustomSelect,
  PageContainer,
  Popover,
  Textarea,
} from '@/components/ui';
import { ControlGroup, CounterPill, IllustratedPageHeader } from '@/features/learner-ui';
import Icon from '@/components/ui/Icon.jsx';
import { errorMessage as formatApiError } from '@/api/apiErrors.js';
import { LearnerShell } from '@/layouts';
import { useStudyAccess } from '@/features/entitlements/useStudyAccess.js';
import { resolveFeatureAiQuota } from '@/features/checkout/planGroups.js';
import GradingFeedback from '@/features/practice/components/GradingFeedback.jsx';
import PronunciationFeedback from '@/features/speaking/PronunciationFeedback.jsx';
import { useSpeakingGrading } from '@/features/speaking/hooks/useSpeechToText.js';
import { japaneseToRomaji } from '@/features/speaking/utils/japaneseRomaji.js';
import { useLocale } from '@/locales/locale.js';

import { speakingLessons } from './productionPracticeLessons.js';

function formatTimer(totalSeconds) {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function SpeakingPracticePage() {
  const { tr, trf } = useLocale();
  const { pathname, state } = useLocation();
  const topicPractice = state?.topicPractice?.text ? state.topicPractice : null;
  const [lessonIndex, setLessonIndex] = useState(topicPractice ? -1 : 0);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [practiceText, setPracticeText] = useState((topicPractice || speakingLessons[0]).text);
  const [romaji, setRomaji] = useState('');
  const [romajiSource, setRomajiSource] = useState('');
  const [romajiLoading, setRomajiLoading] = useState(false);
  const [romajiError, setRomajiError] = useState(false);
  const lesson = lessonIndex === -1 && topicPractice ? topicPractice : speakingLessons[lessonIndex] || speakingLessons[0];

  const studyAccess = useStudyAccess();
  const subscription = studyAccess.data;
  // TEMPORARY AI TEST ACCESS: hide paid-credit messaging while the backend allows AI trials.
  const temporaryAiAccess = studyAccess.featureByCode?.AI_SPEAKING?.accessSource === 'TEST_FREE';
  const speakingQuotaInfo = resolveFeatureAiQuota(subscription, 'AI_SPEAKING', 'speaking');
  const speakingQuota = speakingQuotaInfo ? speakingQuotaInfo.remaining : null;
  const speakingCost = speakingQuotaInfo ? speakingQuotaInfo.cost : 1;

  const {
    isListening,
    transcript,
    transcriptionLoading,
    transcriptionError,
    loading,
    error,
    startListening,
    stopListening,
    resetTranscript,
    audioFile,
    transcribeRecording,
    grading,
    submissionId,
    gradeRecording,
  } = useSpeakingGrading();

  useEffect(() => {
    let active = true;
    if (!practiceText.trim()) return () => { active = false; };
    const timer = setTimeout(async () => {
      setRomajiSource(practiceText);
      setRomajiError(false);
      setRomajiLoading(true);
      try {
        const converted = await japaneseToRomaji(practiceText);
        if (active) setRomaji(converted);
      } catch {
        if (active) setRomajiError(true);
      } finally {
        if (active) setRomajiLoading(false);
      }
    }, 350);
    return () => { active = false; clearTimeout(timer); };
  }, [practiceText]);

  useEffect(() => {
    if (!isListening) return undefined;
    const startedAt = Date.now();
    const timer = setInterval(() => {
      setRecordingSeconds(Math.max(0, Math.floor((Date.now() - startedAt) / 1000)));
    }, 250);
    return () => {
      clearInterval(timer);
      setRecordingSeconds(0);
    };
  }, [isListening]);

  const audioPreviewUrl = useMemo(
    () => (audioFile ? URL.createObjectURL(audioFile) : ''),
    [audioFile],
  );

  useEffect(() => () => {
    if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
  }, [audioPreviewUrl]);

  const isQuotaError = Boolean(
    error &&
      typeof error === 'object' &&
      (error.status === 403 ||
        ['AI_CREDIT_REQUIRED', 'SPEAKING_PACKAGE_REQUIRED', 'SELF_STUDY_PACKAGE_REQUIRED'].includes(
          error?.data?.errorCode || error?.errorCode,
        )),
  );
  const errorMessage = error
    ? typeof error === 'string'
      ? error
      : formatApiError(error, tr('Chưa chấm được bài nói.'))
    : '';

  function handleToggleListening() {
    if (isListening) {
      stopListening();
    } else if (!loading) {
      startListening();
    }
  }

  const lessonOptions = speakingLessons.map((item, index) => ({
    value: String(index),
    label: tr(item.title),
  }));
  if (topicPractice) lessonOptions.unshift({ value: '-1', label: topicPractice.title });

  return (
    <LearnerShell pathname={pathname} breadcrumb={tr('Luyện nói')}>
      <PageContainer data-page="SpeakingPracticePage" width="default">
        <Link to="/roadmap" className="rp-focus rp-link mb-3 inline-flex items-center gap-1 text-xs font-semibold">
          <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
          {tr('Lộ trình ôn luyện')}
        </Link>
        <IllustratedPageHeader
          icon="speaking"
          tone="mint"
          className="mb-4"
          title={tr('Luyện nói tiếng Nhật')}
          description={tr('Dán đoạn tiếng Nhật, xem Romaji, thu âm rồi nghe lại, nhận bản chép lời và góp ý phát âm.')}
          actions={
            <ControlGroup>
              <Button as={Link} to="/learning-topics/?practice=speaking" variant="secondary" size="md" icon={BookOpenText}>
                {tr('Tìm bài theo chủ đề')}
              </Button>
              <div className="min-w-[205px] max-w-full sm:w-[235px]">
                <CustomSelect
                  size="md"
                  aria-label={tr('Bài luyện nói')}
                  value={String(lessonIndex)}
                  disabled={loading || isListening}
                  onChange={(next) => {
                    resetTranscript();
                    setLessonIndex(Number(next));
                    const selected = Number(next) === -1 ? topicPractice : speakingLessons[Number(next)];
                    setPracticeText(selected?.text || '');
                  }}
                  options={lessonOptions}
                />
              </div>
              {!temporaryAiAccess && speakingQuota !== null && (
                <CounterPill icon={Ticket} tone={speakingQuota > 0 ? 'brand' : 'neutral'}>
                  {trf('Lượt AI còn lại: {0}', { 0: speakingQuota })}
                </CounterPill>
              )}
              <Popover
                align="end"
                label={tr('Hướng dẫn')}
                panelClassName="w-72 p-4 text-xs"
                trigger={({ toggle, props }) => (
                  <Button
                    variant="secondary"
                    size="md"
                    icon={HelpCircle}
                    onClick={toggle}
                    {...props}
                  >
                    {tr('Hướng dẫn')}
                  </Button>
                )}
              >
                <div className="w-72 space-y-3 p-1 text-xs">
                  <p className="font-semibold text-rp-text">{tr('Cách luyện hiệu quả')}</p>
                  <ol className="space-y-2 text-rp-text-2">
                    <li>1. {tr('Dán đoạn tiếng Nhật bạn muốn luyện và xem cách đọc Romaji.')}</li>
                    <li>2. {tr('Bấm Bắt đầu nói và đọc trọn câu ở tốc độ tự nhiên.')}</li>
                    <li>3. {tr('Nghe lại, tải bản ghi, xem lời AWS hoặc chọn Chấm bài bằng AI.')}</li>
                  </ol>
                  <p className="border-t border-rp-line pt-2 text-rp-text-muted">
                    {tr('Luyện trong không gian yên tĩnh để hệ thống nhận dạng chính xác hơn.')}
                  </p>
                </div>
              </Popover>
            </ControlGroup>
          }
        />

        {!temporaryAiAccess && speakingQuota === 0 && (
          <Banner
            tone="warning"
            className="mb-4"
            actions={
              <Link
                to="/plans/"
                state={{ from: { pathname }, requiredFeatureLabel: tr('Luyện nói AI') }}
                className="rp-link text-xs font-semibold"
              >
                {tr('Bổ sung lượt AI')}
              </Link>
            }
          >
            {tr('Bạn không đủ lượt AI để thực hiện thao tác này.')}
          </Banner>
        )}

        <div className="mx-auto w-full max-w-4xl space-y-5">
          <Card padded={false} className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rp-line px-5 py-3.5">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-rp-text">
                <Icon name="record_voice_over" className="text-[19px] text-rp-brand-strong" />
                {tr('Đọc theo câu mẫu')}
              </h2>
            </div>

            <div className="px-5 py-6 sm:px-6">
              <Textarea
                id="speaking-practice-text"
                label={tr('Đoạn tiếng Nhật cần đọc')}
                lang="ja"
                rows={3}
                maxLength={500}
                value={practiceText}
                disabled={isListening || loading || Boolean(audioFile)}
                onChange={(event) => setPracticeText(event.target.value)}
                placeholder={tr('Dán hoặc nhập đoạn tiếng Nhật bạn muốn luyện đọc…')}
                aria-describedby="speaking-practice-text-help"
              />
              <p id="speaking-practice-text-help" className="mt-2 text-xs text-rp-text-muted">
                {tr('Tối đa 500 ký tự; bản ghi tối đa 30 giây. Xóa bản ghi để sửa đoạn đọc.')}
              </p>
              {practiceText === lesson.text && (
                <p className="mt-3 text-sm text-rp-text-muted">{tr(lesson.meaning)}</p>
              )}
              <div className="mt-4 rounded-xl border border-rp-line bg-rp-bg-2 px-4 py-3" aria-live="polite">
                <p className="text-xs font-semibold text-rp-text-muted">Romaji</p>
                <p lang="ja-Latn" className="mt-1 whitespace-pre-wrap break-words text-base leading-7 text-rp-brand-strong">
                  {!practiceText.trim() ? '—' : romajiSource !== practiceText || romajiLoading ? tr('Đang chuyển sang Romaji…') : romajiError ? tr('Chưa chuyển được Romaji. Hãy thử nhập lại đoạn văn.') : romaji || '—'}
                </p>
              </div>
            </div>

            <div className="border-y border-rp-line bg-white px-5 py-4 sm:px-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                      isListening ? 'bg-rp-brand-strong text-white' : 'bg-rp-brand-soft text-rp-brand-strong'
                    }`}
                  >
                    <Icon name={isListening ? 'graphic_eq' : 'mic_none'} className="text-[22px]" />
                  </span>

                  <div role="status">
                    <p className="text-sm font-semibold text-rp-text">
                      {loading
                        ? tr('Đang xử lý…')
                        : isListening
                          ? trf('Đang ghi âm · {0}', { 0: formatTimer(recordingSeconds) })
                          : audioFile
                            ? tr('Đã thu âm xong · Nghe lại hoặc gửi chấm')
                            : tr('Sẵn sàng luyện nói')}
                    </p>
                    <p className="mt-0.5 text-xs text-rp-text-muted">
                      {isListening
                        ? tr('Đọc rõ ràng ở tốc độ tự nhiên, nhấn Dừng khi xong.')
                        : tr('Cho phép trình duyệt sử dụng micro khi được hỏi.')}
                    </p>
                  </div>
                </div>

                <Button
                  type="button"
                  variant={isListening ? 'danger' : 'primary'}
                  onClick={handleToggleListening}
                  disabled={(loading && !isListening) || (!isListening && (!/[぀-ヿ㐀-鿿]/u.test(practiceText) || practiceText.length > 500))}
                  loading={loading && !isListening}
                  aria-pressed={isListening}
                  icon={isListening ? Square : Mic}
                >
                  {isListening ? tr('Dừng nói') : loading ? tr('Đang xử lý…') : tr('Bắt đầu nói')}
                </Button>
              </div>
            </div>

            <div className="space-y-4 px-5 py-5 sm:px-6">
              {audioPreviewUrl && (
                <div className="rounded-xl border border-rp-line bg-rp-bg-2 p-3">
                  <p className="mb-1.5 text-xs font-medium text-rp-text-muted">{tr('Nghe lại bản thu âm')}</p>
                  <audio controls src={audioPreviewUrl} className="h-9 w-full" />
                  <Button as="a" href={audioPreviewUrl} download="rikipath-speaking.wav" variant="secondary" size="sm" icon={Download} className="mt-3">
                    {tr('Tải bản ghi WAV')}
                  </Button>
                </div>
              )}

              <div>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-rp-text">{tr('Bản chép lời từ AWS')}</h3>
                  {audioFile && (
                    <Button type="button" variant="secondary" size="sm" onClick={transcribeRecording} disabled={transcriptionLoading || loading} loading={transcriptionLoading}>
                      {transcriptionLoading ? tr('AWS đang nhận dạng…') : tr('Chuyển bản ghi thành chữ')}
                    </Button>
                  )}
                </div>
                <div aria-live="polite" className="min-h-[84px] rounded-xl border border-rp-line bg-rp-bg-2 px-4 py-3">
                  {transcript ? (
                    <p lang="ja" className="whitespace-pre-wrap break-words font-['Noto_Sans_JP',sans-serif] text-lg leading-8 text-rp-text">{transcript}</p>
                  ) : (
                    <p className="text-xs leading-6 text-rp-text-muted">
                      {audioFile ? tr('Bấm chuyển bản ghi thành chữ để so sánh với đoạn gốc và nghe lại chỗ cần sửa.') : tr('Bản chép lời sẽ có sau khi bạn thu âm và yêu cầu AWS nhận dạng.')}
                    </p>
                  )}
                </div>
                {transcriptionError && (
                  <Banner tone="danger" className="mt-3">
                    {typeof transcriptionError === 'string' ? transcriptionError : formatApiError(transcriptionError, tr('AWS chưa nhận dạng được bản ghi.'))}
                  </Banner>
                )}
              </div>

              {errorMessage && (
                <Banner
                  tone="danger"
                  actions={
                    isQuotaError ? (
                      <Link
                        to="/plans/"
                        state={{ from: { pathname }, requiredFeatureLabel: tr('Luyện nói AI') }}
                        className="rp-link text-xs font-semibold"
                      >
                        {tr('Mua gói ngay')}
                      </Link>
                    ) : null
                  }
                >
                  {errorMessage}
                </Banner>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rp-line pt-4">
                <p className="max-w-md text-xs leading-5 text-rp-text-muted">
                  {tr('Nội dung nhận dạng có thể khác nhẹ lời nói thực tế; AI đánh giá dựa trên bản ghi và câu mẫu.')}
                </p>

                <ControlGroup>
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    onClick={resetTranscript}
                    disabled={loading || isListening || transcriptionLoading || (!audioFile && !grading)}
                    icon={RotateCcw}
                  >
                    {tr('Xóa và luyện lại')}
                  </Button>

                  {audioFile && !grading && (
                    <Button
                      type="button"
                      variant="primary"
                      size="md"
                      disabled={loading || isListening || !/[぀-ヿ㐀-鿿]/u.test(practiceText)}
                      onClick={() => gradeRecording(practiceText, lesson.level)}
                    >
                      {loading ? tr('Đang chấm…') : trf('Chấm bài nói · {0} lượt AI', { 0: speakingCost })}
                    </Button>
                  )}
                </ControlGroup>
              </div>
            </div>
          </Card>

          <GradingFeedback grading={grading} skill={tr('nói')} />
          <PronunciationFeedback assessment={grading?.pronunciation} audioFeedback={grading?.speakingAudioFeedback} />
          {submissionId && (
            <Link to={`/ai-scoring/?submissionId=${submissionId}`} className="rp-link text-sm font-semibold">
              Xem bài đã lưu và nghe lại bản thu →
            </Link>
          )}
        </div>
      </PageContainer>
    </LearnerShell>
  );
}
