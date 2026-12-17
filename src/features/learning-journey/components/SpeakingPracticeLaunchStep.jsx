import { useId, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpenText, ChevronDown, ListChecks, Mic } from 'lucide-react';
import { Badge, Button, Card, Collapsible, cx } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import LessonStudyMaterial from '@/features/practice/components/LessonStudyMaterial.jsx';
import SpeakingSituationPrompt from '@/features/speaking/components/SpeakingSituationPrompt.jsx';
import { defaultSpeakingRole, parseSpeakingDialogue } from '@/features/speaking/utils/speakingDialogueRoles.js';
import { buildSpeakingTopicPractice, hasSpeakingStudyAids } from '../utils/speakingLessonPrompt.js';

/**
 * Practice-first landing for Speaking lessons: record CTA first, theory collapsed, optional quick check.
 */
export default function SpeakingPracticeLaunchStep({
  detail,
  hasQuiz = false,
  quizLoading = false,
  onStartQuickCheck,
}) {
  const { tr } = useLocale();
  const [theoryOpen, setTheoryOpen] = useState(false);
  const theoryPanelId = useId();
  const topicPractice = buildSpeakingTopicPractice(detail);
  const showTheory = hasSpeakingStudyAids(detail);
  const dialogue = useMemo(
    () => parseSpeakingDialogue(topicPractice?.text),
    [topicPractice?.text],
  );
  const promptKey = topicPractice?.text || '';
  const derivedRole = defaultSpeakingRole(dialogue) || 'A';
  const [rolePromptKey, setRolePromptKey] = useState(promptKey);
  const [selectedRole, setSelectedRole] = useState(derivedRole);
  if (rolePromptKey !== promptKey) {
    setRolePromptKey(promptKey);
    setSelectedRole(derivedRole);
  }

  if (!topicPractice) return null;

  return (
    <section aria-label={tr('Thực hành nói')} className="space-y-4">
      <Card padded className="space-y-4 border-rp-brand-border/70 bg-rp-surface shadow-rp-card">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="brand" size="sm" icon={Mic}>{tr('Thực hành trước')}</Badge>
          {topicPractice.level && (
            <Badge tone="neutral" size="sm">{topicPractice.level}</Badge>
          )}
        </div>

        <div className="space-y-2">
          <h2 className="text-lg font-bold leading-snug text-rp-text sm:text-xl">
            {tr(topicPractice.title)}
          </h2>
          <p className="text-sm leading-relaxed text-rp-text-2">
            {tr('Chọn vai A hoặc B, chỉ nói phần của bạn. Lý thuyết chỉ xem khi cần.')}
          </p>
        </div>

        <SpeakingSituationPrompt
          text={topicPractice.text}
          meaning={topicPractice.meaning}
          selectedRole={dialogue ? selectedRole : null}
          onRoleChange={setSelectedRole}
        />

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <Button
            as={Link}
            to="/speech/"
            state={{
              topicPractice: {
                ...topicPractice,
                selectedRole: dialogue ? selectedRole : null,
              },
            }}
            variant="primary"
            size="md"
            icon={Mic}
            className="w-full sm:w-auto"
          >
            {tr('Ghi âm theo tình huống')}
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
      </Card>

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
