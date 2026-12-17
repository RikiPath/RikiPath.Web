import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, BookOpenCheck, Check, PenLine } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  PageContainer,
  ProgressBar,
  cx,
} from '@/components/ui';
import { ControlGroup, IllustratedPageHeader } from '@/features/learner-ui';
import {
  KANJI_PASSAGE_DEMOS,
  getKanjiPassageDemo,
  gradeKanjiPassageAttempt,
} from '@/features/kanji/data/kanjiPassageDemo.js';
import { LearnerShell } from '@/layouts';
import { useLocale } from '@/locales/locale.js';

function PassageText({ segments = [], highlight = true }) {
  return (
    <p lang="ja" className="rp-jp text-lg leading-9 text-rp-text sm:text-xl sm:leading-10">
      {segments.map((part, index) => (
        part.kanji && highlight ? (
          <mark
            key={`${part.text}-${index}`}
            className="rounded-md bg-rp-brand-tint px-0.5 font-semibold text-rp-brand-strong"
          >
            {part.text}
          </mark>
        ) : (
          <span key={`${part.text}-${index}`}>{part.text}</span>
        )
      ))}
    </p>
  );
}

export default function KanjiPassagePracticePage() {
  const { tr, trf } = useLocale();
  const navigate = useNavigate();
  const { passageId } = useParams();
  const passage = passageId ? getKanjiPassageDemo(passageId) : null;

  const [phase, setPhase] = useState('quiz'); // quiz | result (list = no passageId)
  const [questionIndex, setQuestionIndex] = useState(0);
  const [answers, setAnswers] = useState({});
  const [showMeaning, setShowMeaning] = useState(false);
  const [result, setResult] = useState(null);
  const [activePassageKey, setActivePassageKey] = useState(passageId || '');
  if ((passageId || '') !== activePassageKey) {
    setActivePassageKey(passageId || '');
    setPhase('quiz');
    setQuestionIndex(0);
    setAnswers({});
    setShowMeaning(false);
    setResult(null);
  }

  const questions = useMemo(() => passage?.questions || [], [passage]);
  const currentQuestion = questions[questionIndex];
  const answeredCount = questions.filter((q) => answers[q.id] != null).length;

  const startPassage = (id) => {
    navigate(`/kanji-passage-practice/${encodeURIComponent(id)}`);
    setPhase('quiz');
    setQuestionIndex(0);
    setAnswers({});
    setShowMeaning(false);
    setResult(null);
  };

  const submitAttempt = () => {
    if (!passage) return;
    const graded = gradeKanjiPassageAttempt(passage, answers);
    setResult(graded);
    setPhase('result');
  };

  if (passageId && !passage) {
    return (
      <LearnerShell breadcrumb={tr('Đoạn đọc Kanji')}>
        <PageContainer width="default" className="space-y-4">
          <EmptyState
            illustration="search"
            title={tr('Không tìm thấy đoạn đọc')}
            description={tr('Đoạn này chưa có trong bản thử. Hãy chọn đoạn khác từ danh sách.')}
            action={
              <Button as={Link} to="/kanji-passage-practice/" variant="primary" size="md">
                {tr('Về danh sách đoạn đọc')}
              </Button>
            }
          />
        </PageContainer>
      </LearnerShell>
    );
  }

  if (!passage) {
    return (
      <LearnerShell breadcrumb={tr('Đoạn đọc Kanji')}>
        <PageContainer width="default" className="space-y-4" data-page="KanjiPassagePracticePage">
          <IllustratedPageHeader
            icon="kanji"
            tone="lavender"
            eyebrow={tr('Bộ đề luyện tập')}
            title={tr('Đoạn đọc Kanji')}
            description={tr('Đọc đoạn có nhiều Hán tự, trả lời câu hỏi, rồi xem chữ đã thành thạo và chữ cần cải thiện. Bản thử dùng nội dung mẫu N5.')}
            actions={
              <Button as={Link} to="/practice-sets/?skill=Kanji" variant="secondary" size="md" icon={ArrowLeft}>
                {tr('Về Bộ đề luyện tập')}
              </Button>
            }
          />

          <BannerLike />

          <div className="grid gap-3">
            {KANJI_PASSAGE_DEMOS.map((item) => (
              <Card key={item.id} interactive className="space-y-3" onClick={() => startPassage(item.id)}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="brand" size="sm" icon={false}>{item.level}</Badge>
                      <h2 className="text-base font-semibold text-rp-text">{tr(item.title)}</h2>
                    </div>
                    <p className="text-sm text-rp-text-muted">{tr(item.description)}</p>
                    <p className="text-xs text-rp-text-2">
                      {trf('{0} Kanji mục tiêu · {1} câu · ~{2} phút', {
                        0: item.targetKanji.length,
                        1: item.questions.length,
                        2: item.estimatedMinutes,
                      })}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    iconRight={ArrowRight}
                    onClick={(e) => {
                      e.stopPropagation();
                      startPassage(item.id);
                    }}
                  >
                    {tr('Bắt đầu')}
                  </Button>
                </div>
                <div className="flex flex-wrap gap-1.5 border-t border-rp-line pt-3">
                  {item.targetKanji.map((k) => (
                    <span
                      key={k.id}
                      lang="ja"
                      className="rp-jp inline-flex h-8 min-w-8 items-center justify-center rounded-lg border border-rp-brand-border bg-rp-brand-tint/50 px-2 text-base font-semibold text-rp-brand-strong"
                    >
                      {k.character}
                    </span>
                  ))}
                </div>
              </Card>
            ))}
          </div>
        </PageContainer>
      </LearnerShell>
    );
  }

  if (phase === 'result' && result) {
    return (
      <LearnerShell breadcrumb={tr('Đoạn đọc Kanji')}>
        <PageContainer width="default" className="space-y-4" data-page="KanjiPassagePracticePage">
          <IllustratedPageHeader
            icon="kanji"
            tone="lavender"
            eyebrow={tr('Sau khi nộp')}
            title={tr(passage.title)}
            description={trf('Bạn đúng {0}/{1} câu ({2}%).', {
              0: result.correctCount,
              1: result.totalQuestions,
              2: result.percent,
            })}
            actions={
              <ControlGroup>
                <Button as={Link} to="/kanji-passage-practice/" variant="secondary" size="md">
                  {tr('Chọn đoạn khác')}
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  onClick={() => {
                    setPhase('quiz');
                    setQuestionIndex(0);
                    setAnswers({});
                    setResult(null);
                  }}
                >
                  {tr('Làm lại')}
                </Button>
              </ControlGroup>
            }
          />

          <Card className="space-y-3">
            <h2 className="text-sm font-semibold text-rp-text">{tr('Tổng quan')}</h2>
            <ProgressBar value={result.percent} max={100} label={tr('Độ chính xác')} />
          </Card>

          <div className="grid gap-3 md:grid-cols-2">
            <Card className="space-y-3 border-emerald-200/80 bg-emerald-50/40">
              <h2 className="text-sm font-semibold text-emerald-800">{tr('Thành thạo')}</h2>
              {result.mastered.length === 0 ? (
                <p className="text-xs text-rp-text-muted">{tr('Chưa có chữ đạt 100% câu liên quan.')}</p>
              ) : (
                <ul className="space-y-2">
                  {result.mastered.map((row) => (
                    <li key={row.character} className="flex items-center gap-3 rounded-xl border border-emerald-200/70 bg-white px-3 py-2">
                      <span lang="ja" className="rp-kanji text-2xl font-bold text-rp-text">{row.character}</span>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-rp-text">{tr(row.meaning)}</p>
                        <p lang="ja" className="text-xs text-rp-text-muted">{row.reading}</p>
                      </div>
                      <Check className="ml-auto h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card className="space-y-3 border-amber-200/80 bg-amber-50/40">
              <h2 className="text-sm font-semibold text-amber-900">{tr('Cần cải thiện')}</h2>
              {result.needsWork.length === 0 ? (
                <p className="text-xs text-rp-text-muted">{tr('Tất cả Kanji mục tiêu đều đạt trong lượt này.')}</p>
              ) : (
                <ul className="space-y-2">
                  {result.needsWork.map((row) => (
                    <li key={row.character} className="flex items-center gap-3 rounded-xl border border-amber-200/70 bg-white px-3 py-2">
                      <span lang="ja" className="rp-kanji text-2xl font-bold text-rp-text">{row.character}</span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-rp-text">{tr(row.meaning)}</p>
                        <p className="text-xs text-rp-text-muted">
                          {trf('{0}/{1} câu đúng', { 0: row.correct, 1: row.total })}
                        </p>
                      </div>
                      <Button
                        as={Link}
                        to={`/kanji-writing/?type=kanji&char=${encodeURIComponent(row.character)}`}
                        variant="secondary"
                        size="xs"
                        icon={PenLine}
                      >
                        {tr('Luyện viết')}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <Card tone="muted" className="space-y-3">
            <h2 className="text-sm font-semibold text-rp-text">{tr('Tiếp theo')}</h2>
            <div className="flex flex-col gap-2 border-t border-rp-line pt-3">
              <Link to="/kanji-writing/?type=kanji" className="rp-link text-xs font-semibold">
                {tr('Mở thư viện Kanji →')}
              </Link>
              <Link to="/practice-sets/?skill=Kanji" className="rp-link text-xs font-semibold">
                {tr('Xem Bộ đề luyện tập · Kanji →')}
              </Link>
            </div>
          </Card>
        </PageContainer>
      </LearnerShell>
    );
  }

  // Quiz phase
  return (
    <LearnerShell breadcrumb={tr('Đoạn đọc Kanji')}>
      <PageContainer width="default" className="space-y-4" data-page="KanjiPassagePracticePage">
        <IllustratedPageHeader
          icon="kanji"
          tone="lavender"
          compact
          eyebrow={trf('Bộ đề luyện tập · {0}', { 0: passage.level })}
          title={tr(passage.title)}
          description={trf('Câu {0}/{1} · Đã trả lời {2}', {
            0: questionIndex + 1,
            1: questions.length,
            2: answeredCount,
          })}
          actions={
            <Button as={Link} to="/practice-sets/?skill=Kanji" variant="ghost" size="sm" icon={ArrowLeft}>
              {tr('Về Bộ đề luyện tập')}
            </Button>
          }
        />

        <Card className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-rp-text">{tr('Đoạn văn')}</h2>
            <Button type="button" variant="ghost" size="xs" onClick={() => setShowMeaning((v) => !v)}>
              {showMeaning ? tr('Ẩn nghĩa') : tr('Hiện nghĩa')}
            </Button>
          </div>
          <PassageText segments={passage.passage} />
          {showMeaning && (
            <p className="border-t border-rp-line pt-3 text-sm leading-6 text-rp-text-muted">{tr(passage.meaningVi)}</p>
          )}
          <div className="flex flex-wrap gap-1.5 border-t border-rp-line pt-3">
            {passage.targetKanji.map((k) => (
              <Badge key={k.id} tone="brand" size="sm" icon={false}>
                <span lang="ja">{k.character}</span>
              </Badge>
            ))}
          </div>
        </Card>

        {currentQuestion && (
          <Card className="space-y-4">
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-rp-text-muted">
                {trf('Câu {0}', { 0: questionIndex + 1 })}
              </p>
              <h2 className="text-base font-semibold text-rp-text">{tr(currentQuestion.prompt)}</h2>
            </div>
            <div className="grid gap-2">
              {currentQuestion.options.map((option, optIndex) => {
                const selected = answers[currentQuestion.id] === optIndex;
                return (
                  <button
                    key={`${currentQuestion.id}-${optIndex}`}
                    type="button"
                    onClick={() => setAnswers((prev) => ({ ...prev, [currentQuestion.id]: optIndex }))}
                    className={cx(
                      'rp-focus rounded-xl border px-3.5 py-3 text-left text-sm transition-colors',
                      selected
                        ? 'border-rp-brand-border bg-rp-brand-tint font-semibold text-rp-brand-strong'
                        : 'border-rp-line bg-rp-surface text-rp-text hover:bg-rp-muted/50',
                    )}
                  >
                    <span lang="ja" className="rp-jp">{option}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rp-line pt-4">
              <Button
                type="button"
                variant="secondary"
                size="md"
                disabled={questionIndex === 0}
                onClick={() => setQuestionIndex((i) => Math.max(0, i - 1))}
              >
                {tr('Câu trước')}
              </Button>
              {questionIndex < questions.length - 1 ? (
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  iconRight={ArrowRight}
                  disabled={answers[currentQuestion.id] == null}
                  onClick={() => setQuestionIndex((i) => Math.min(questions.length - 1, i + 1))}
                >
                  {tr('Câu tiếp')}
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  icon={BookOpenCheck}
                  disabled={answeredCount < questions.length}
                  onClick={submitAttempt}
                >
                  {tr('Nộp bài')}
                </Button>
              )}
            </div>
          </Card>
        )}
      </PageContainer>
    </LearnerShell>
  );
}

function BannerLike() {
  const { tr } = useLocale();
  return (
    <Card className="border-rp-brand-border/50 bg-rp-brand-tint/30">
      <p className="text-xs leading-5 text-rp-text-2">
        {tr('Bản thử trong Bộ đề luyện tập: nội dung mẫu trên máy. Khi có đề Kanji (PE) trên máy chủ, sẽ dùng đề CMS thay cho bản thử này.')}
      </p>
    </Card>
  );
}
