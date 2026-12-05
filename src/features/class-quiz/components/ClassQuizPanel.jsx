import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { Button, ContextualEmptyState, ContextualErrorState, SakuraLoader } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import { classQuizKeys, getLearnerQuizzes, getMentorQuizzes } from '../classQuizApi.js';
import LearnerQuizList from './LearnerQuizList.jsx';
import MentorQuizBoard from './MentorQuizBoard.jsx';
import QuizComposerModal from './QuizComposerModal.jsx';

/**
 * "Bài kiểm tra" tab of every homework placement (Class Workspace and the homework hubs) for all roles.
 * The Backend decides what can still be done (class completed ⇒ read-only); the CTA only reflects it.
 */
export default function ClassQuizPanel({
  role = 'Learner',
  cohortId = null,
  cohortName = '',
  learners = [],
  canAssign = true,
  dense = false,
  topLeft = null,
  focusAssignmentId = null,
  focusQuizId = null,
}) {
  const { tr } = useLocale();
  const isLearner = role === 'Learner';
  const [composerOpen, setComposerOpen] = useState(false);
  const query = useQuery({
    queryKey: isLearner ? classQuizKeys.learnerList(cohortId) : classQuizKeys.mentorList(cohortId),
    queryFn: () => (isLearner ? getLearnerQuizzes(cohortId) : getMentorQuizzes(cohortId)),
    staleTime: 15_000,
  });
  const items = query.data || [];
  const classCompleted = items.some((q) => q.classCompleted);
  const showAssign = role === 'Mentor' && Boolean(cohortId) && canAssign && !classCompleted;
  const multiClass = new Set(items.map((q) => q.cohortId)).size > 1 || !cohortId;
  const assignButton = showAssign ? (
    <Button variant="primary" size="md" icon={Plus} onClick={() => setComposerOpen(true)}>
      {tr('Giao bài kiểm tra')}
    </Button>
  ) : null;
  const showMentorBoard = !query.isLoading && !query.isError && items.length > 0 && !isLearner;

  return (
    <div className="space-y-3">
      {!showMentorBoard && (topLeft || assignButton) && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {topLeft}
          {assignButton && <div className="sm:ml-auto">{assignButton}</div>}
        </div>
      )}
      {query.isLoading ? (
        <SakuraLoader variant="section" context="assessment" label={tr('Đang tải bài kiểm tra')} delay={160} />
      ) : query.isError ? (
        <ContextualErrorState error={query.error} onRetry={() => query.refetch()} retrying={query.isFetching} />
      ) : items.length === 0 ? (
        <ContextualEmptyState
          variant="compact"
          context="homework"
          illustration="homework"
          title="Chưa có bài kiểm tra nào"
          description={isLearner ? 'Khi Giáo viên giao bài kiểm tra, bài sẽ hiển thị tại đây.' : (showAssign ? 'Nhấn "Giao bài kiểm tra" để tạo bài cho lớp.' : '')}
        />
      ) : isLearner ? (
        <LearnerQuizList items={items} showCohortName={multiClass} dense={dense} focusAssignmentId={focusAssignmentId} />
      ) : (
        <MentorQuizBoard
          quizzes={items}
          showCohortColumn={multiClass}
          focusQuizId={focusQuizId}
          toolbarLeft={topLeft}
          toolbarRight={assignButton}
        />
      )}
      {showAssign && (
        <QuizComposerModal open={composerOpen} onClose={() => setComposerOpen(false)} cohortId={cohortId} cohortName={cohortName} learners={learners} />
      )}
    </div>
  );
}
