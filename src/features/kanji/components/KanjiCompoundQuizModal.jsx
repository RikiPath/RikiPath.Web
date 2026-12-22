import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { BookOpenCheck, CheckCircle2, RotateCcw, XCircle } from 'lucide-react';
import { Badge, Button, Modal, ProgressBar, SakuraLoader, cx } from '@/components/ui';
import { getKanjiCompoundQuiz, submitKanjiCompoundAssessment } from '@/features/kanji/api/kanjiWritingApi.js';
import { useLocale } from '@/locales/locale.js';

export default function KanjiCompoundQuizModal({ open, onClose, levelCode = 'ALL' }) {
  const { tr, trf } = useLocale();
  const queryClient = useQueryClient();

  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [questions, setQuestions] = useState([]);
  const [answers, setAnswers] = useState({});
  const [result, setResult] = useState(null);

  const loadQuiz = async () => {
    setLoading(true);
    setError('');
    setResult(null);
    setAnswers({});
    try {
      const data = await getKanjiCompoundQuiz({ levelCode, count: 5 });
      setQuestions(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err?.message || tr('Không tải được bộ câu hỏi đọc từ ghép Kanji.'));
      setQuestions([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      void loadQuiz();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, levelCode]);

  const answeredCount = questions.filter((q) => Boolean(answers[q.vocabularyId])).length;
  const allAnswered = questions.length > 0 && answeredCount === questions.length;

  const handleSubmit = async () => {
    if (!allAnswered || submitting) return;
    setSubmitting(true);
    setError('');
    try {
      const payload = {
        answers: questions.map((q) => ({
          kanjiId: q.kanjiId,
          vocabularyId: q.vocabularyId,
          selectedReading: answers[q.vocabularyId],
        })),
      };
      const res = await submitKanjiCompoundAssessment(payload);
      setResult(res);
      void queryClient.invalidateQueries({ queryKey: ['kanji-assessment-summary'] });
    } catch (err) {
      setError(err?.message || tr('Không thể nộp bài luyện đọc từ ghép Kanji.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={tr('Luyện đọc từ ghép Kanji (熟語)')}
      description={tr('Chọn cách đọc đúng cho từ ghép Kanji lấy trực tiếp từ kho học liệu, ưu tiên các chữ bạn đang yếu hoặc đến hạn ôn.')}
    >
      <div className="space-y-4">
        {loading && <SakuraLoader variant="section" label={tr('Đang tạo bộ câu hỏi từ ghép Kanji...')} />}

        {!loading && error && (
          <div className="rounded-rp-card border border-rp-danger-line bg-rp-danger-bg px-3.5 py-2.5 text-xs font-medium text-rp-danger">
            {error}
          </div>
        )}

        {!loading && !error && questions.length === 0 && (
          <div className="rounded-rp-card border border-rp-line bg-rp-surface-subtle p-6 text-center text-sm text-rp-text-muted">
            {tr('Chưa có đủ từ ghép Kanji trong kho học liệu cho cấp độ này.')}
          </div>
        )}

        {!loading && !result && questions.length > 0 && (
          <>
            <div className="flex items-center justify-between gap-2 text-xs text-rp-text-muted">
              <span>{trf('Đã chọn {0}/{1} câu', { 0: answeredCount, 1: questions.length })}</span>
              {levelCode && levelCode !== 'ALL' && (
                <Badge tone="brand" size="sm" icon={false}>{levelCode}</Badge>
              )}
            </div>
            <ProgressBar value={answeredCount} max={questions.length} size="sm" />

            <div className="max-h-[55vh] space-y-3 overflow-y-auto pr-1">
              {questions.map((q, idx) => (
                <div key={q.vocabularyId} className="rounded-rp-card border border-rp-line bg-rp-surface p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-baseline gap-2.5">
                      <span className="text-xs font-semibold text-rp-text-muted">{idx + 1}.</span>
                      <span lang="ja" className="rp-jp text-lg font-bold text-rp-text">{q.word}</span>
                      {q.meaning && <span className="text-xs text-rp-text-muted">({q.meaning})</span>}
                    </div>
                    <Badge tone="neutral" size="sm" icon={false}>
                      {trf('Chữ {0}', { 0: q.kanjiCharacter })}
                    </Badge>
                  </div>
                  <div className="mt-2.5 grid grid-cols-2 gap-2">
                    {(q.options || []).map((opt) => {
                      const selected = answers[q.vocabularyId] === opt;
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setAnswers((prev) => ({ ...prev, [q.vocabularyId]: opt }))}
                          className={cx(
                            'rp-focus rounded-rp-input border px-3 py-2 text-left text-sm font-medium transition',
                            selected
                              ? 'border-rp-brand bg-rp-brand-tint text-rp-brand-strong'
                              : 'border-rp-line bg-rp-surface-subtle text-rp-text hover:border-rp-brand/50',
                          )}
                        >
                          <span lang="ja" className="rp-jp">{opt}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-rp-line/70 pt-3">
              <Button type="button" variant="ghost" size="sm" onClick={onClose}>
                {tr('Đóng')}
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                icon={BookOpenCheck}
                loading={submitting}
                disabled={!allAnswered || submitting}
                onClick={handleSubmit}
              >
                {tr('Nộp bài & lưu kết quả')}
              </Button>
            </div>
          </>
        )}

        {!loading && result && (
          <div className="space-y-4">
            <div className="rounded-rp-card border border-rp-brand-border/60 bg-rp-brand-tint/30 p-4 text-center">
              <p className="text-xs font-semibold uppercase tracking-wide text-rp-brand-strong">
                {tr('Kết quả đọc từ ghép Kanji')}
              </p>
              <p className="mt-1 text-2xl font-extrabold tabular-nums text-rp-text">
                {result.correctCount}/{result.totalQuestions} ({result.accuracyPercent}%)
              </p>
              <p className="mt-1 text-xs text-rp-text-muted">
                {tr('Điểm đã được lưu vào hồ sơ năng lực Kanji và lịch ôn SM-2 của bạn.')}
              </p>
            </div>

            <ul className="max-h-[45vh] space-y-2 overflow-y-auto pr-1">
              {(result.results || []).map((item) => (
                <li
                  key={item.vocabularyId}
                  className="flex items-center justify-between gap-3 rounded-rp-input border border-rp-line bg-rp-surface px-3 py-2 text-sm"
                >
                  <div className="flex items-center gap-2">
                    {item.isCorrect ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-rp-success" />
                    ) : (
                      <XCircle className="h-4 w-4 shrink-0 text-rp-danger" />
                    )}
                    <span lang="ja" className="rp-jp font-bold text-rp-text">{item.word}</span>
                  </div>
                  <div className="text-right text-xs">
                    <span lang="ja" className={cx('rp-jp font-semibold', item.isCorrect ? 'text-rp-success' : 'text-rp-danger')}>
                      {item.selectedReading}
                    </span>
                    {!item.isCorrect && (
                      <span lang="ja" className="rp-jp ml-2 text-rp-text-muted">
                        → {item.expectedReading}
                      </span>
                    )}
                  </div>
                </li>
              ))}
            </ul>

            <div className="flex items-center justify-end gap-2 border-t border-rp-line/70 pt-3">
              <Button type="button" variant="outline" size="sm" icon={RotateCcw} onClick={loadQuiz}>
                {tr('Làm bộ khác')}
              </Button>
              <Button type="button" variant="primary" size="sm" onClick={onClose}>
                {tr('Hoàn tất')}
              </Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
