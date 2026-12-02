import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { LearnerShell } from '@/layouts';
import { Banner, Button, Card, PageContainer, SakuraLoader } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import { formatJlptLevel } from '@/utils/jlptLevel.js';
import { classQuizKeys, getLearnerQuizResult } from '@/features/class-quiz/classQuizApi.js';
import { formatQuizDateTime } from '@/features/class-quiz/classQuizModel.js';
import QuizResultView from '@/features/class-quiz/components/QuizResultView.jsx';

/** Result of one in-class quiz for the learner (scores right away; answer keys follow the release policy). */
export default function ClassQuizResultPage() {
  const { tr } = useLocale();
  const navigate = useNavigate();
  const { assignmentId } = useParams();
  const id = Number(assignmentId);
  const query = useQuery({
    queryKey: classQuizKeys.learnerResult(id),
    queryFn: () => getLearnerQuizResult(id),
    enabled: Number.isInteger(id) && id > 0,
    retry: false,
  });
  const result = query.data || null;
  const quiz = result?.quiz || null;
  const backTo = quiz ? `/my-courses/${quiz.enrollmentId}/?section=homework&hwTab=quiz` : '/homework/?hwTab=quiz';

  return (
    <LearnerShell breadcrumb={quiz ? `${quiz.cohortName} / ${quiz.title}` : tr('Kết quả bài kiểm tra')}>
      <PageContainer width="default" density="comfortable" className="space-y-4 text-rp-text">
        {query.isLoading ? (
          <Card className="p-8"><SakuraLoader variant="section" context="assessment" label={tr('Đang tải kết quả')} delay={160} /></Card>
        ) : query.isError ? (
          <Banner tone="danger">{query.error?.message || tr('Không thể tải kết quả bài kiểm tra.')}</Banner>
        ) : result ? (
          <>
            <div className="space-y-1">
              <h1 className="text-xl font-bold text-rp-text">{quiz.title}</h1>
              <p className="text-[13.5px] tabular-nums text-rp-text-2">
                {quiz.cohortName} · {formatJlptLevel(quiz.levelCode)} · {tr('Nộp bài')}: {formatQuizDateTime(quiz.completedAtUtc)}
              </p>
            </div>
            <QuizResultView
              result={result}
              viewer="learner"
              actions={(
                <Button variant="ghost" size="sm" icon={ArrowLeft} onClick={() => navigate(backTo)}>
                  {tr('Quay lại lớp học')}
                </Button>
              )}
            />
          </>
        ) : null}
      </PageContainer>
    </LearnerShell>
  );
}
