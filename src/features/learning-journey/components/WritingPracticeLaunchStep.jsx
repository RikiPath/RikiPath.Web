import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, BookOpenText, ChevronDown, ListChecks, PenLine } from 'lucide-react';
import { Badge, Button, Card, Collapsible, cx } from '@/components/ui';
import { createLessonWritingStorageKey, readLessonWritingState } from '@/features/writing/utils/lessonWritingState.js';
import { useLocale } from '@/locales/locale.js';
import LessonStudyMaterial from '@/features/practice/components/LessonStudyMaterial.jsx';
import WritingSituationPrompt from '@/features/writing/components/WritingSituationPrompt.jsx';
import { buildWritingTopicPractice, hasWritingStudyAids } from '../utils/writingLessonPrompt.js';

/**
 * Practice-first landing for Writing lessons: write CTA first, theory collapsed, optional quick check.
 */
export default function WritingPracticeLaunchStep({
  detail,
  hasQuiz = false,
  quizLoading = false,
  onStartQuickCheck,
  userId,
  previousLessonHref = null,
  nextLessonHref = null,
  nextLessonLocked = false,
  positionText = null,
}) {
  const { tr } = useLocale();
  const [theoryOpen, setTheoryOpen] = useState(false);
  const theoryPanelId = useId();
  const baseTopicPractice = buildWritingTopicPractice(detail);
  const topicPractice = baseTopicPractice ? { ...baseTopicPractice, practiceFirst: true } : null;
  const storageKey = createLessonWritingStorageKey(userId, topicPractice?.lessonId ?? detail?.lessonId);
  const writingState = readLessonWritingState(storageKey);
  const showTheory = hasWritingStudyAids(detail);

  if (!topicPractice) return null;

  return (
    <section aria-label={tr('Thực hành viết')} className="space-y-4">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="brand" size="sm" icon={PenLine}>{tr('Thực hành trước')}</Badge>
          {topicPractice.level && (
            <Badge tone="neutral" size="sm">{topicPractice.level}</Badge>
          )}
        </div>

        <div className="space-y-1.5">
          <h2 className="text-lg font-bold leading-snug text-rp-text sm:text-xl">
            {tr(topicPractice.title)}
          </h2>
          <p className="text-sm leading-relaxed text-rp-text-2">
            {tr('Làm theo khung 3 bước, dùng gợi ý từ vựng/ngữ pháp, rồi viết bài. Lý thuyết chỉ mở khi cần.')}
          </p>
        </div>
      </div>

      {positionText && (previousLessonHref || nextLessonHref) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold tabular-nums text-rp-text-muted">{positionText}</span>
          <div role="group" aria-label={tr('Điều hướng bài học')} className="flex flex-wrap items-center gap-2">
            {previousLessonHref && (
              <Button as={Link} to={previousLessonHref} variant="secondary" size="xs" icon={ArrowLeft}>
                {tr('Bài trước')}
              </Button>
            )}
            {nextLessonHref && !nextLessonLocked && (
              <Button as={Link} to={nextLessonHref} variant="secondary" size="xs" iconRight={ArrowRight}>
                {tr('Bài sau')}
              </Button>
            )}
            {nextLessonHref && nextLessonLocked && (
              <Button type="button" variant="secondary" size="xs" iconRight={ArrowRight} disabled>
                {tr('Bài sau')}
              </Button>
            )}
          </div>
        </div>
      )}

      <WritingSituationPrompt
        topicPractice={topicPractice}
        checklistStorageKey={storageKey}
        draftText={writingState.draftText}
        sampleMinChars={40}
        footer={(
          <div className="space-y-2">
            <p className="text-xs text-rp-text-muted">
              {tr('Kiểm tra nhanh có thể làm trước hoặc sau khi nộp bài viết.')}
            </p>
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              <Button
                as={Link}
                to={topicPractice.lessonId != null
                  ? '/riki/essay/?category=writing&lessonId=' + encodeURIComponent(String(topicPractice.lessonId))
                  : '/riki/essay/'}
                state={{ topicPractice }}
                variant="primary"
                size="md"
                icon={PenLine}
                className="w-full sm:w-auto"
              >
                {tr(writingState.status === 'submitted'
                  ? 'Xem lại bài đã nộp'
                  : writingState.draftText.trim() ? 'Tiếp tục viết' : 'Viết bài theo đề')}
              </Button>

              {hasQuiz && (
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  icon={ListChecks}
                  loading={quizLoading}
                  disabled={quizLoading}
                  onClick={onStartQuickCheck}
                  className="w-full sm:w-auto"
                >
                  {tr('Làm kiểm tra nhanh')}
                </Button>
              )}
            </div>
          </div>
        )}
      />

      {showTheory && (
        <Card padded={false} className="overflow-hidden border-rp-line">
          <button
            type="button"
            className="rp-focus flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
            aria-expanded={theoryOpen}
            aria-controls={theoryPanelId}
            onClick={() => setTheoryOpen((open) => !open)}
          >
            <span className="inline-flex items-center gap-2 text-sm font-semibold text-rp-text">
              <BookOpenText className="h-4 w-4 text-rp-brand-strong" aria-hidden="true" />
              {tr('Gợi ý lý thuyết (thu gọn)')}
            </span>
            <ChevronDown
              aria-hidden="true"
              className={cx(
                'h-4 w-4 shrink-0 text-rp-text-muted transition-transform duration-[var(--rp-dur-standard)]',
                theoryOpen && 'rotate-180',
              )}
            />
          </button>
          <Collapsible open={theoryOpen} id={theoryPanelId} innerClassName="border-t border-rp-line px-4 pb-4 pt-3">
            <LessonStudyMaterial detail={detail} />
          </Collapsible>
        </Card>
      )}
    </section>
  );
}
