import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Star } from 'lucide-react';
import { getCohortMentorReviews } from '@/features/cohorts/api/cohortApi';
import {
  Button,
  Card,
  ContextualErrorState,
  RatingStars,
  SakuraLoader,
  UserAvatar,
} from '@/components/ui';
import { useAsyncResource } from '@/hooks/useAsyncResource.js';
import { reviewableMentors } from '@/features/cohorts/utils/completionHelpers';
import { useLocale } from '@/locales/locale.js';
import { formatVnDateTime } from '@/utils/vnDateTime.js';
import MentorReviewModal from './MentorReviewModal.jsx';
import { mentorReviewPromptKeys } from '../api/mentorReviewPrompts.js';

/**
 * Compact "Đánh giá Giáo viên" card. Stars open only after the class is completed and only for a Mentor who taught
 * the learner (Backend enforces it again). Editing an existing review stays available because the Backend allows it.
 */
export default function CohortMentorReviewSection({ courseId, summary = null, cohortName = '' }) {
  const { tr } = useLocale();
  const queryClient = useQueryClient();
  const reviewReady = summary?.isClassCompleted && summary?.status === 'Completed';
  const reviewsQuery = useAsyncResource(
    () => getCohortMentorReviews(courseId),
    [courseId],
    { enabled: Boolean(courseId && reviewReady) },
  );
  const [open, setOpen] = useState(false);
  const reviews = Array.isArray(reviewsQuery.data) ? reviewsQuery.data : [];
  const reviewable = reviewableMentors(summary);
  const existing = reviews[0] || null;
  const mentor = existing
    ? reviewable.find((m) => Number(m.mentorId) === Number(existing.mentorId))
      || { mentorId: existing.mentorId, mentorName: existing.mentorName, mentorAvatarUrl: existing.mentorAvatarUrl }
    : reviewable[0] || null;

  const onSaved = () => {
    reviewsQuery.refetch();
    queryClient.invalidateQueries({ queryKey: mentorReviewPromptKeys.all });
  };

  let body;
  if (!summary) {
    body = <SakuraLoader variant="inline" size={18} context="cohort" delay={140} />;
  } else if (!reviewReady) {
    body = <p className="text-[13px] leading-6 text-rp-text-muted">{tr('Bạn có thể đánh giá Giáo viên sau khi khóa học hoàn thành.')}</p>;
  } else if (reviewsQuery.isPending) {
    body = <SakuraLoader variant="inline" size={18} context="cohort" delay={140} />;
  } else if (reviewsQuery.isError) {
    body = (
      <ContextualErrorState
        variant="inline"
        error={reviewsQuery.error}
        title={tr('Chưa tải được đánh giá Giáo viên đã gửi')}
        onRetry={reviewsQuery.refetch}
        retrying={reviewsQuery.isFetching}
      />
    );
  } else if (!mentor) {
    body = <p className="text-[13px] leading-6 text-rp-text-muted">{tr('Bạn chưa đủ điều kiện đánh giá Giáo viên trong khóa học này.')}</p>;
  } else if (existing) {
    body = (
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <RatingStars rating={existing.rating} size="lg" showScore />
          <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>{tr('Sửa đánh giá')}</Button>
        </div>
        {existing.comment && <p className="line-clamp-2 whitespace-pre-wrap text-[13px] leading-6 text-rp-text-2">{existing.comment}</p>}
        {(existing.updatedAtUtc || existing.createdAtUtc) && (
          <p className="text-[12px] tabular-nums text-rp-text-muted">{formatVnDateTime(existing.updatedAtUtc || existing.createdAtUtc)}</p>
        )}
      </div>
    );
  } else {
    body = (
      <div className="flex items-center justify-between gap-3">
        <p className="text-[13px] leading-6 text-rp-text-2">{tr('Chia sẻ trải nghiệm học tập của bạn với Giáo viên.')}</p>
        <Button variant="primary" size="sm" icon={Star} onClick={() => setOpen(true)}>{tr('Đánh giá ngay')}</Button>
      </div>
    );
  }

  return (
    <Card className="flex flex-col gap-4 p-5">
      <div className="flex items-center gap-3">
        {mentor ? (
          <UserAvatar src={mentor.mentorAvatarUrl} name={mentor.mentorName || tr('Giáo viên')} size={40} />
        ) : (
          <span className="grid h-10 w-10 place-items-center rounded-full bg-amber-50 text-amber-500"><Star className="h-5 w-5" aria-hidden="true" /></span>
        )}
        <div className="min-w-0">
          <h3 className="rp-type-card m-0 text-rp-text">{tr('Đánh giá Giáo viên')}</h3>
          {mentor?.mentorName && <p className="truncate text-[12.5px] text-rp-text-muted">{mentor.mentorName}</p>}
        </div>
      </div>
      {body}
      {open && mentor && (
        <MentorReviewModal
          open
          onClose={() => setOpen(false)}
          courseId={courseId}
          mentor={mentor}
          cohortName={cohortName}
          existing={existing}
          onSaved={onSaved}
        />
      )}
    </Card>
  );
}
