import { useCallback, useEffect, useRef, useState } from 'react';
import ExamWorkspace from '@/features/mock-test/components/ExamWorkspace.jsx';
import OrderingAnswer from '@/features/mock-test/components/OrderingAnswer.jsx';
import PlacementKanjiHandwritingQuestion from './PlacementKanjiHandwritingQuestion.jsx';
import PlacementSpeakingQuestion from './PlacementSpeakingQuestion.jsx';
import PlacementTtsAudioPlayer from './PlacementTtsAudioPlayer.jsx';
import { Button, Modal, Radio, RichQuestionText } from '@/components/ui';
import { savePlacementAnswers } from '@/features/placement/api/placementApi.js';
import { useLocale } from '@/locales/locale.js';

function isStructuredResponseValue(value) {
  return Array.isArray(value) || (typeof value === 'object' && value !== null);
}

function placementAnswer(questionId, value) {
  if (value === null || value === undefined) {
    return { questionId, selectedOptionId: null, response: null };
  }
  return isStructuredResponseValue(value)
    ? { questionId, response: value }
    : { questionId, selectedOptionId: value };
}

/**
 * Timed attempt runner of the competency assessment engine (Placement and end-of-course assessment):
 * autosaves each choice, keeps the server deadline, auto-submits at 0 and confirms manual submission.
 * `syncAttempt` re-reads the active attempt (server deadline) when the tab becomes visible again.
 */
export default function AssessmentAttemptForm({ attempt, pending, onSubmit, reportError, syncAttempt, title }) {
  const { tr, trf } = useLocale();
  const [answers, setAnswers] = useState(() => Object.fromEntries(attempt.questions
    .filter(question => question.selectedOptionId != null || isStructuredResponseValue(question.response))
    .map(question => [question.questionId, question.selectedOptionId ?? question.response])));
  const savedQueue = useRef(Promise.resolve());
  const [saving, setSaving] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const revision = useRef(0);
  const autoSubmitted = useRef(false);
  const [deadline, setDeadline] = useState(attempt.monotonicDeadline);
  const [seconds, setSeconds] = useState(() => Math.max(0, Math.ceil((deadline - performance.now()) / 1000)));

  useEffect(() => {
    const interval = setInterval(() => setSeconds(Math.max(0, Math.ceil((deadline - performance.now()) / 1000))), 250);
    return () => clearInterval(interval);
  }, [deadline]);

  useEffect(() => {
    if (typeof syncAttempt !== 'function') return undefined;
    const syncDeadline = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const latest = await syncAttempt();
        if (latest?.attemptId === attempt.attemptId) setDeadline(latest.monotonicDeadline);
      } catch {
        // The API remains authoritative when saving or submitting answers.
      }
    };
    document.addEventListener('visibilitychange', syncDeadline);
    window.addEventListener('pageshow', syncDeadline);
    return () => {
      document.removeEventListener('visibilitychange', syncDeadline);
      window.removeEventListener('pageshow', syncDeadline);
    };
  }, [attempt.attemptId, syncAttempt]);

  function choose(questionId, value) {
    if (pending || seconds === 0) return;
    setAnswers((current) => ({ ...current, [questionId]: value }));
    setSaving(true);
    reportError('');
    const version = ++revision.current;
    savedQueue.current = savedQueue.current
      .then(() => savePlacementAnswers(attempt.attemptId, [placementAnswer(questionId, value)]))
      .catch(error => {
        if (error.data?.errorCode !== 'PLACEMENT_ATTEMPT_EXPIRED') reportError(error.message);
      })
      .finally(() => { if (revision.current === version) setSaving(false); });
  }

  const submit = useCallback(() => {
    setConfirmSubmit(false);
    onSubmit(attempt.attemptId, savedQueue.current, Object.entries(answers)
      .map(([questionId, value]) => placementAnswer(Number(questionId), value)));
  }, [answers, attempt.attemptId, onSubmit]);

  useEffect(() => {
    if (seconds !== 0 || pending || autoSubmitted.current) return;
    autoSubmitted.current = true;
    submit();
  }, [seconds, pending, submit]);

  const levels = [...new Set(attempt.questions.map((question) => question.jlptLevelName).filter(Boolean))];
  const minutes = Math.floor(seconds / 60);
  const clock = `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
  const questions = [...attempt.questions].sort((a, b) => a.order - b.order);
  function isAnswered(question) {
    const value = answers[question.questionId];
    if (Array.isArray(value)) {
      return value.length > 0 && value.length === question.interactionData?.tokens?.length;
    }
    if (typeof value === 'object' && value !== null) {
      if (question.questionType === 'KanjiHandwriting') {
        return Boolean(String(value.recognizedChar || '').trim());
      }
      if (question.questionType === 'SpeakingPrompt') {
        return Boolean(String(value.transcript || '').trim());
      }
      return true;
    }
    return value != null;
  }
  const answeredCount = questions.filter(isAnswered).length;
  const resolvedTitle = title
    ?? (attempt.isShortenedAssessment ? tr('Bài đánh giá rút gọn') : tr('Bài đánh giá năng lực'));

  return (
    <>
      <ExamWorkspace
        title={[resolvedTitle, levels.join(' + ')].filter(Boolean).join(' ')}
        subtitle={`${attempt.totalQuestions} ${tr('câu')} · ${attempt.timeLimitMinutes} ${tr('phút')}`}
        questions={questions}
        isAnswered={isAnswered}
        clockLabel={clock}
        secondsLeft={seconds}
        urgentSecondsThreshold={60}
        saveState={saving ? 'saving' : answeredCount > 0 ? 'saved' : 'idle'}
        pending={pending}
        expired={seconds === 0}
        submitLabel={tr('Nộp bài đánh giá')}
        onRequestSubmit={() => setConfirmSubmit(true)}
        onExpiredSubmit={submit}
        renderQuestionBody={(question) => (
          question.questionType === 'Ordering' ? (
            <OrderingAnswer
              question={question}
              value={answers[question.questionId]}
              onChange={(value) => choose(question.questionId, value)}
            />
          ) : question.questionType === 'KanjiHandwriting' ? (
            <PlacementKanjiHandwritingQuestion
              question={question}
              value={answers[question.questionId]}
              onChange={(value) => choose(question.questionId, value)}
              disabled={pending || seconds === 0}
            />
          ) : question.questionType === 'SpeakingPrompt' ? (
            <PlacementSpeakingQuestion
              question={question}
              value={answers[question.questionId]}
              onChange={(value) => choose(question.questionId, value)}
              disabled={pending || seconds === 0}
            />
          ) : (
            <div className="space-y-2.5">
              {!question.audioUrl && question.interactionData?.audioScript && (
                <PlacementTtsAudioPlayer
                  audioScript={question.interactionData.audioScript}
                  defaultRate={question.interactionData.audioRate}
                  contextLabel={question.interactionData.contextLabel}
                />
              )}
              <div className="grid gap-2">
                {question.options.map((option, optionIndex) => {
                  const selected = answers[question.questionId] === option.optionId;
                  return (
                    <div
                      key={option.optionId}
                      className={`rounded-xl border px-3.5 py-2.5 transition-colors ${
                        selected
                          ? 'border-rp-brand bg-rp-brand-tint/65'
                          : 'border-rp-line bg-rp-surface hover:border-rp-brand-border hover:bg-rp-brand-tint/30'
                      }`}
                    >
                      <Radio
                        name={`question-${question.questionId}`}
                        checked={selected}
                        onChange={() => choose(question.questionId, option.optionId)}
                        label={(
                          <span className="min-w-0 whitespace-pre-wrap">
                            <RichQuestionText text={option.content} />
                            {option.imageUrl && (
                              <img
                                src={option.imageUrl}
                                alt={trf('Hình đáp án {0}', { 0: optionIndex + 1 })}
                                className="mt-1 max-h-48 max-w-full rounded-md"
                              />
                            )}
                          </span>
                        )}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )
        )}
      />

      <Modal
        variant="confirm"
        open={confirmSubmit}
        onClose={() => !pending && setConfirmSubmit(false)}
        title="Xác nhận nộp bài đánh giá?"
        description={trf('Bạn đã trả lời {0}/{1} câu.', { 0: answeredCount, 1: attempt.totalQuestions })}
        size="sm"
        footer={(
          <>
            <Button variant="neutral" onClick={() => setConfirmSubmit(false)} disabled={pending}>
              {tr('Quay lại')}
            </Button>
            <Button variant="primary" loading={pending} disabled={pending} onClick={submit}>
              {tr('Xác nhận nộp bài')}
            </Button>
          </>
        )}
      >
        <p className="text-sm text-rp-text-2">
          {answeredCount < attempt.totalQuestions
            ? tr('Vẫn còn câu chưa trả lời. Sau khi nộp, hệ thống sẽ chấm điểm và hiển thị kết quả ngay.')
            : tr('Bạn đã hoàn thành toàn bộ câu hỏi. Bấm xác nhận để nhận kết quả.')}
        </p>
      </Modal>
    </>
  );
}
