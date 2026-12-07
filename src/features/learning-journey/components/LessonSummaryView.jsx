import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  BookOpen,
  Clock,
  Layers,
  Lock,
  RotateCcw,
  Sparkles,
  Target,
} from 'lucide-react';
import {
  AnimatedScoreReveal,
  Badge,
  Button,
  HaruMascot,
  SakuraPetalEffect,
} from '@/components/ui';
import NotebookQuickSaveButton from './NotebookQuickSaveButton.jsx';
import { cleanLessonTitle } from '../utils/lessonTextCleaners.js';
import { playLessonCompleteSound } from '../utils/soundEffects.js';
import { diagnoseLessonSummary } from '@/utils/diagnostics/lessonSummaryFeedbackEngine.js';
import { useLocale } from '@/locales/locale.js';
import './lessonPlayerAnimations.css';

const CONFETTI_SPOTS = [
  { id: 'c1', cx: '-110px', cy: '-42px', rot: '120deg', delay: '40ms', color: 'bg-rp-brand' },
  { id: 'c2', cx: '-74px', cy: '-68px', rot: '-90deg', delay: '90ms', color: 'bg-emerald-400' },
  { id: 'c3', cx: '-34px', cy: '-76px', rot: '140deg', delay: '140ms', color: 'bg-amber-400' },
  { id: 'c4', cx: '36px', cy: '-74px', rot: '-120deg', delay: '70ms', color: 'bg-rp-brand-pressed' },
  { id: 'c5', cx: '78px', cy: '-62px', rot: '95deg', delay: '120ms', color: 'bg-sky-400' },
  { id: 'c6', cx: '115px', cy: '-38px', rot: '-140deg', delay: '160ms', color: 'bg-emerald-400' },
  { id: 'c7', cx: '-92px', cy: '14px', rot: '80deg', delay: '110ms', color: 'bg-amber-400' },
  { id: 'c8', cx: '94px', cy: '18px', rot: '-75deg', delay: '150ms', color: 'bg-rp-brand' },
];

function formatDurationSeconds(seconds, trf) {
  const safe = Math.max(1, Math.round(Number(seconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (mins === 0) return trf('{0} giây', { 0: secs });
  if (secs === 0) return trf('{0} phút', { 0: mins });
  return trf('{0} phút {1} giây', { 0: mins, 1: secs });
}

/** Title tier by first-attempt accuracy (the counter the learner sees in "Độ chính xác"). */
function summaryHeadline(accuracyPercent, totalQuestions) {
  if (totalQuestions <= 0) return { title: 'Làm tốt lắm! Bạn đã hoàn thành bài học', subline: null };
  const accuracy = Number(accuracyPercent) || 0;
  if (accuracy >= 85) return { title: 'Xuất sắc! Bạn đã chinh phục trọn vẹn bài học', subline: null };
  if (accuracy >= 60) return { title: 'Làm tốt lắm! Bạn đã hoàn thành bài học', subline: null };
  return {
    title: 'Hoàn thành bài học! Bạn đã kiên trì gỡ lại các câu khó',
    subline: 'Bạn đã sửa lại được các câu vừa nhầm — ôn thêm một lượt để nhớ chắc hơn.',
  };
}

function StatTile({ icon: Icon, label, value }) {
  return (
    <div className="rounded-rp-input border border-rp-line bg-rp-bg-2/70 p-3.5 text-center sm:text-left">
      <div className="flex items-center justify-center gap-2 text-xs font-semibold text-rp-text-muted sm:justify-start">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-rp-brand-tint text-rp-brand-strong">
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
        <span>{label}</span>
      </div>
      <p className="mt-2 text-lg font-bold tabular-nums text-rp-text sm:text-xl">
        {value}
      </p>
    </div>
  );
}

/**
 * Rewarding end-of-lesson summary:
 * - Subtle Sakura confetti + Riki fox celebrating mascot + celebration sound effect
 * - 3 Key Stats: Accuracy (%), Study Duration, Knowledge Conquered
 * - "Điểm cần lưu ý" quick-save cards to Notebook for missed quiz questions & struggled flashcards
 * - Title tier by first-attempt accuracy (≥85% / 60–84% / <60%)
 * - No SRS block here: SRS is only offered in the opt-in picker (LessonSrsSelectionModal) that LessonPlayer opens
 * - Clear CTAs: "Học bài tiếp theo ->" (keeps roadmap / AI / catalog context) + "Quay lại lộ trình | danh sách bài học";
 *   on the last lesson the way back becomes the primary action
 */
export default function LessonSummaryView({
  lessonTitle = '',
  levelCode = null,
  lessonPath = '',
  skillKind = '',
  totalQuestions = 0,
  firstTryMistakeCount = 0,
  struggledCardCount = 0,
  usedTranslation = false,
  maxCombo = 0,
  accuracyPercent = 100,
  elapsedSeconds = 0,
  conqueredSummary = '',
  mistakeNotes = [],
  nextLesson = null,
  nextLessonHref = null,
  nextLessonLocked = false,
  checkpointHref = null,
  checkpointTitle = null,
  backTo = '/roadmap/',
  hasKnowledge = false,
  hasPractice = false,
  onReviewKnowledge,
  onRetryQuiz,
  onNavigateBack,
  nextLessonScope = 'same',
  lessonMode = 'roadmap',
}) {
  const { tr, trf } = useLocale();
  const feedback = diagnoseLessonSummary(
    {
      skillKind,
      totalQuestions,
      firstTryMistakeCount,
      struggledCardCount,
      usedTranslation,
      maxCombo,
    },
    { tr, trf },
  );

  useEffect(() => {
    playLessonCompleteSound();
  }, []);

  const showNextLesson = Boolean(nextLessonHref) && !nextLessonLocked;
  const showCheckpointNext = !showNextLesson && Boolean(checkpointHref);
  const cleanNextTitle = nextLesson ? cleanLessonTitle(nextLesson.title, levelCode) : '';
  const headline = summaryHeadline(accuracyPercent, totalQuestions);
  const backLabel = lessonMode === 'catalog' ? 'Quay lại danh sách bài học' : 'Quay lại lộ trình';

  return (
    <section aria-label={tr('Hoàn thành bài học')} className="space-y-4">
      {/* Celebration Banner Card */}
      <div className="relative overflow-hidden rounded-rp-card border border-rp-brand-border/80 bg-rp-surface px-5 py-7 text-center shadow-rp-card sm:px-8">
        <SakuraPetalEffect active density="hero" />

        <div className="relative z-[1] mx-auto max-w-xl space-y-4">
          <div className="relative inline-flex items-center justify-center">
            {CONFETTI_SPOTS.map((dot) => (
              <span
                key={dot.id}
                aria-hidden="true"
                style={{
                  '--rp-cx': dot.cx,
                  '--rp-cy': dot.cy,
                  '--rp-crot': dot.rot,
                  '--rp-cdelay': dot.delay,
                }}
                className={`rp-confetti-dot pointer-events-none absolute left-1/2 top-1/2 h-2.5 w-2.5 rounded-sm ${dot.color}`}
              />
            ))}
            <HaruMascot pose="celebrating" size={128} halo />
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
            <Badge tone={feedback.tone} size="md" icon={Sparkles}>
              {feedback.badgeLabel}
            </Badge>
            {feedback.comboHighlight && feedback.code !== 'L05' && (
              <Badge tone="warning" size="md" icon={Award}>
                {feedback.comboHighlight.badgeLabel}
              </Badge>
            )}
          </div>

          <div className="space-y-1.5">
            <h2 className="text-xl font-bold text-rp-text sm:text-2xl">
              {tr(headline.title)}
            </h2>
            {headline.subline && (
              <p className="text-sm text-rp-text-2">{tr(headline.subline)}</p>
            )}
            {lessonTitle && (
              <p className="text-sm font-medium text-rp-text-2">{lessonTitle}</p>
            )}
          </div>

          <div className="rounded-rp-card border border-rp-line bg-rp-bg-2/70 px-4 py-3 text-left text-xs leading-5 text-rp-text-2">
            <p className="text-rp-text">{feedback.message}</p>
            {feedback.nextActionHint && (
              <p className="mt-1 font-medium text-rp-brand-strong">{feedback.nextActionHint}</p>
            )}
          </div>

          {/* 3 Highlight Stats */}
          <div className="grid grid-cols-1 gap-2.5 pt-2 sm:grid-cols-3">
            <StatTile
              icon={Target}
              label={tr('Độ chính xác')}
              value={<AnimatedScoreReveal value={accuracyPercent} suffix="%" />}
            />
            <StatTile
              icon={Clock}
              label={tr('Thời gian học')}
              value={formatDurationSeconds(elapsedSeconds, trf)}
            />
            <StatTile
              icon={Layers}
              label={tr('Kiến thức đã chinh phục')}
              value={conqueredSummary || tr('Hoàn thành bài học')}
            />
          </div>

          {/* Primary & Secondary CTAs */}
          <div className="flex flex-col items-stretch justify-center gap-2.5 pt-2 sm:flex-row sm:items-center sm:gap-3">
            {showNextLesson ? (
              <Button as={Link} to={nextLessonHref} variant="primary" size="lg" iconRight={ArrowRight} className="w-full sm:w-auto">
                {nextLessonScope === 'next-part' ? tr('Tiếp tục phần tiếp theo') : tr('Học bài tiếp theo')}
              </Button>
            ) : showCheckpointNext ? (
              <Button as={Link} to={checkpointHref} variant="primary" size="lg" iconRight={ArrowRight} className="w-full sm:w-auto">
                {tr('Làm kiểm tra cuối chặng')}
              </Button>
            ) : (
              <Button
                type="button"
                variant="primary"
                size="lg"
                iconRight={ArrowRight}
                onClick={() => onNavigateBack?.(backTo)}
                className="w-full sm:w-auto"
              >
                {tr(backLabel)}
              </Button>
            )}

            {(showNextLesson || showCheckpointNext) && (
              <Button type="button" variant="secondary" size="lg" onClick={() => onNavigateBack?.(backTo)} className="w-full sm:w-auto">
                {tr(backLabel)}
              </Button>
            )}
          </div>

          {nextLesson && (
            <p className="inline-flex items-center gap-1.5 text-xs text-rp-text-muted">
              {nextLessonLocked
                ? <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                : <Award className="h-3.5 w-3.5 shrink-0 text-rp-brand-strong" aria-hidden="true" />}
              <span>
                {nextLessonLocked
                  ? trf('Bài tiếp theo “{0}” chưa mở khóa.', { 0: cleanNextTitle })
                  : trf('Bài tiếp theo đã mở: {0}', { 0: cleanNextTitle })}
              </span>
            </p>
          )}
          {showCheckpointNext && checkpointTitle && (
            <p className="text-xs text-rp-text-muted">
              {trf('Sẵn sàng: {0}', { 0: checkpointTitle })}
            </p>
          )}

          {/* Subtle Secondary Actions */}
          {(hasKnowledge || hasPractice) && (
            <div className="flex flex-wrap items-center justify-center gap-2 border-t border-rp-line pt-3">
              {hasKnowledge && (
                <Button type="button" variant="ghost" size="sm" icon={BookOpen} onClick={onReviewKnowledge}>
                  {tr('Ôn lại kiến thức')}
                </Button>
              )}
              {hasPractice && (
                <Button type="button" variant="ghost" size="sm" icon={RotateCcw} onClick={onRetryQuiz}>
                  {tr('Làm lại bài kiểm tra')}
                </Button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Points to Remember — 1-tap Save to Notebook */}
      {mistakeNotes.length > 0 && (
        <div className="rounded-rp-card border border-rp-line bg-rp-surface p-4 shadow-rp-xs sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-rp-text">{tr('Điểm cần lưu ý')}</h3>
              <p className="text-xs text-rp-text-muted">
                {tr('Lưu nhanh những điểm bạn vừa nhầm để xem lại trong Sổ tay cá nhân.')}
              </p>
            </div>
            <Badge tone="warning" size="sm" icon={false}>
              {trf('{0} mục', { 0: mistakeNotes.length })}
            </Badge>
          </div>

          <ul className="space-y-2.5">
            {mistakeNotes.map((item) => (
              <li
                key={item.key}
                className="flex flex-wrap items-start justify-between gap-3 rounded-rp-input border border-rp-line bg-rp-bg-2 px-3.5 py-3"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <p lang="ja" className="rp-jp text-sm font-bold text-rp-text">
                    {item.term}
                  </p>
                  {item.meaning && (
                    <p className="text-xs font-medium text-rp-text-2">{item.meaning}</p>
                  )}
                  {item.note && (
                    <p className="text-xs text-rp-text-muted">{item.note}</p>
                  )}
                </div>

                <NotebookQuickSaveButton
                  kind={item.kind || 'note'}
                  vocabularyId={item.vocabularyId}
                  kanjiId={item.kanjiId}
                  grammarPatternId={item.grammarPatternId}
                  term={item.term}
                  reading={item.reading}
                  meaning={item.meaning}
                  example={item.example}
                  exampleMeaning={item.exampleMeaning}
                  note={item.note}
                  sourceTitle={lessonTitle}
                  sourcePath={lessonPath}
                  size="sm"
                />
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
