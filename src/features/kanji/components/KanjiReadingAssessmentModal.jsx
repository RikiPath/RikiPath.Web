import { useState } from 'react';
import { Badge, Banner, Button, Modal, ProgressBar } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import { submitKanjiReadingAssessment } from '@/features/kanji/api/kanjiWritingApi.js';

const QUESTION_COUNT = 5;

function splitReadings(value) {
  return [...new Set(String(value || '')
    .split(/[、,，;；/／\s]+/)
    .map((reading) => reading.trim())
    .filter(Boolean))];
}

function shuffled(values) {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function buildQuestions(items = [], priorityKanjiIds = []) {
  const eligible = items.map((item) => ({
    ...item,
    onReadings: splitReadings(item.onYomi),
    kunReadings: splitReadings(item.kunYomi),
  })).filter((item) => item.kanjiId && (item.onReadings.length || item.kunReadings.length));
  const readingPool = [...new Set(eligible.flatMap((item) => [...item.onReadings, ...item.kunReadings]))];
  if (eligible.length < 3 || readingPool.length < 4) return [];

  const prioritySet = new Set(priorityKanjiIds || []);
  const priorityPool = shuffled(eligible.filter((item) => prioritySet.has(item.kanjiId)));
  const regularPool = shuffled(eligible.filter((item) => !prioritySet.has(item.kanjiId)));
  const rows = [...priorityPool, ...regularPool].slice(0, Math.min(QUESTION_COUNT, eligible.length));
  const questions = rows.map((item) => {
    const modes = [item.onReadings.length ? 'onYomi' : null, item.kunReadings.length ? 'kunYomi' : null].filter(Boolean);
    const mode = modes[Math.floor(Math.random() * modes.length)];
    const correctReadings = mode === 'onYomi' ? item.onReadings : item.kunReadings;
    const correctReading = correctReadings[Math.floor(Math.random() * correctReadings.length)];
    const targetReadings = new Set([...item.onReadings, ...item.kunReadings]);
    const sameModeDistractors = shuffled(eligible.flatMap((candidate) => (
      mode === 'onYomi' ? candidate.onReadings : candidate.kunReadings
    ))).filter((reading) => !targetReadings.has(reading));
    const otherModeDistractors = shuffled(eligible.flatMap((candidate) => (
      mode === 'onYomi' ? candidate.kunReadings : candidate.onReadings
    ))).filter((reading) => !targetReadings.has(reading));
    const distractors = [...new Set([...sameModeDistractors, ...otherModeDistractors])].slice(0, 3);
    return {
      kanjiId: item.kanjiId,
      character: item.character,
      meaning: item.meaning,
      mode,
      correctReading,
      options: shuffled([correctReading, ...distractors]),
    };
  }).filter((question) => question.options.length === 4);
  return questions.length >= 3 ? questions : [];
}

export default function KanjiReadingAssessmentModal({ open, items = [], priorityKanjiIds = [], onCompleted, onClose }) {
  const { tr, trf } = useLocale();
  const [prevOpen, setPrevOpen] = useState(false);
  const [questions, setQuestions] = useState([]);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState([]);
  const [selectedReading, setSelectedReading] = useState('');
  const [revealed, setRevealed] = useState(false);
  const [result, setResult] = useState(null);
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);

  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setQuestions(buildQuestions(items, priorityKanjiIds));
      setIndex(0);
      setAnswers([]);
      setSelectedReading('');
      setRevealed(false);
      setResult(null);
      setSaveError('');
      setSaving(false);
    }
  }

  const question = questions[index];
  const currentAnswer = answers[index];
  const persistAnswers = async (answerRows = answers) => {
    if (saving || answerRows.length !== questions.length) return;
    setSaving(true);
    setSaveError('');
    try {
      const saved = await submitKanjiReadingAssessment({
        answers: answerRows.map(({ kanjiId, readingType, selectedReading }) => ({
          kanjiId,
          readingType,
          selectedReading,
        })),
      });
      setResult(saved);
      onCompleted?.(saved);
    } catch (error) {
      setSaveError(error?.message || tr('Chưa lưu được kết quả đánh giá cách đọc Kanji.'));
    } finally {
      setSaving(false);
    }
  };

  const advance = async () => {
    if (!question || !selectedReading || saving) return;
    if (!revealed) {
      const answerRows = [...answers];
      answerRows[index] = {
        kanjiId: question.kanjiId,
        readingType: question.mode,
        selectedReading,
        isCorrect: selectedReading === question.correctReading,
      };
      setAnswers(answerRows);
      setRevealed(true);
      return;
    }
    if (index < questions.length - 1) {
      setIndex((value) => value + 1);
      setSelectedReading('');
      setRevealed(false);
      return;
    }
    await persistAnswers();
  };

  const restart = () => {
    setQuestions(buildQuestions(items, priorityKanjiIds));
    setIndex(0);
    setAnswers([]);
    setSelectedReading('');
    setRevealed(false);
    setResult(null);
    setSaveError('');
  };

  const wrongQuestions = questions.filter((item, questionIndex) => !answers[questionIndex]?.isCorrect);

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      dismissible={!saving}
      title={tr('Đánh giá cách đọc Kanji')}
      description={tr('Chọn âm On hoặc Kun cho từng chữ. Kết quả được ghi vào hồ sơ năng lực Kanji.')}
    >
      {result ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-rp-card border border-rp-line bg-rp-bg-2/60 p-4">
            <div>
              <p className="text-sm font-semibold text-rp-text">{tr('Kết quả đánh giá cách đọc')}</p>
              <p className="mt-1 text-2xl font-extrabold tabular-nums text-rp-text">
                {result.correctCount}/{result.totalCount}
              </p>
            </div>
            <Badge tone={result.scorePercent >= 80 ? 'success' : 'warning'} icon={false}>
              {trf('{0}% chính xác', { 0: result.scorePercent })}
            </Badge>
          </div>
          <p role="status" className="text-sm text-rp-text-2">
            {tr('Đã ghi kết quả vào kỹ năng Kanji để hỗ trợ hồ sơ năng lực và gợi ý lộ trình tiếp theo.')}
          </p>
          {wrongQuestions.length > 0 && (
            <div className="space-y-2 rounded-rp-input border border-rp-line p-3">
              <h3 className="text-sm font-semibold text-rp-text">{tr('Các chữ nên ôn lại')}</h3>
              <ul className="space-y-1 text-sm text-rp-text-2">
                {wrongQuestions.map((item) => (
                  <li key={item.kanjiId}>
                    <span lang="ja" className="rp-kanji font-bold">{item.character}</span>
                    {' · '}{item.mode === 'onYomi' ? tr('Onyomi') : tr('Kunyomi')}: {item.correctReading}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={restart}>{tr('Làm lại bài')}</Button>
            <Button variant="primary" onClick={onClose}>{tr('Đóng')}</Button>
          </div>
        </div>
      ) : questions.length === 0 ? (
        <Banner tone="warning" title={tr('Chưa đủ dữ liệu để tạo bài đọc Kanji')}>
          {tr('Cần ít nhất 3 chữ Kanji có dữ liệu âm On/Kun và 4 lựa chọn đọc khác nhau trong cấp độ đã chọn.')}
        </Banner>
      ) : (
        <div className="space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs text-rp-text-muted">
              <span>{trf('Câu {0} / {1}', { 0: index + 1, 1: questions.length })}</span>
              <Badge tone="brand" size="sm" icon={false}>
                {question?.mode === 'onYomi' ? tr('Onyomi') : tr('Kunyomi')}
              </Badge>
            </div>
            <ProgressBar value={index + (revealed ? 1 : 0)} max={questions.length} size="sm" label={tr('Tiến độ bài đánh giá')} />
          </div>
          <div className="rounded-rp-card border border-rp-line bg-rp-bg-2/60 p-5 text-center">
            <p className="text-sm text-rp-text-muted">
              {question?.mode === 'onYomi' ? tr('Chọn âm On phù hợp với chữ Kanji này.') : tr('Chọn âm Kun phù hợp với chữ Kanji này.')}
            </p>
            <p lang="ja" className="rp-kanji mt-2 text-6xl font-bold text-rp-text">{question?.character}</p>
            {question?.meaning && <p className="mt-1 text-sm text-rp-text-2">{question.meaning}</p>}
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {question?.options.map((option) => {
              const isCorrect = option === question.correctReading;
              const isChosen = option === selectedReading;
              const stateClass = revealed && isCorrect
                ? 'border-rp-success bg-rp-success/10 text-rp-success'
                : revealed && isChosen
                  ? 'border-rp-danger bg-rp-danger/10 text-rp-danger'
                  : isChosen
                    ? 'border-rp-brand bg-rp-brand-tint text-rp-brand-strong'
                    : 'border-rp-line bg-rp-surface text-rp-text';
              return (
                <Button
                  key={`${question.kanjiId}:${option}`}
                  type="button"
                  variant="outline"
                  aria-pressed={isChosen}
                  disabled={revealed || saving}
                  className={`min-h-12 w-full justify-center text-base ${stateClass}`}
                  onClick={() => setSelectedReading(option)}
                >
                  <span lang="ja">{option}</span>
                </Button>
              );
            })}
          </div>
          {revealed && (
            <Banner tone={currentAnswer?.isCorrect ? 'success' : 'warning'}>
              {currentAnswer?.isCorrect
                ? tr('Đúng rồi!')
                : trf('Đáp án đúng là {0}.', { 0: question.correctReading })}
            </Banner>
          )}
          {saveError && (
            <Banner tone="danger" title={tr('Chưa lưu được kết quả đánh giá')}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>{saveError}</span>
                <Button size="sm" variant="outline" loading={saving} onClick={() => persistAnswers()}>
                  {tr('Thử lưu lại')}
                </Button>
              </div>
            </Banner>
          )}
          <div className="flex justify-end">
            <Button
              variant="primary"
              disabled={!selectedReading || saving}
              loading={saving}
              onClick={advance}
            >
              {revealed
                ? index === questions.length - 1 ? tr('Lưu kết quả đánh giá') : tr('Câu tiếp theo')
                : tr('Kiểm tra đáp án')}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
