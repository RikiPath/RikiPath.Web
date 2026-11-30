import { useState } from 'react';
import {
  getCohortMentorReviews,
  submitCohortMentorReview,
  updateCohortMentorReview,
} from '@/features/cohorts/api/cohortApi';
import { errorMessage as formatApiError } from '@/api/apiErrors';
import {
  Banner,
  Button,
  Card,
  ContextualEmptyState,
  ContextualErrorState,
  CustomSelect,
  Field,
  SakuraLoader,
  Textarea,
  UserAvatar,
} from '@/components/ui';
import { useAsyncResource } from '@/hooks/useAsyncResource.js';
import { reviewableMentors } from '@/features/cohorts/utils/completionHelpers';
import { useLocale } from '@/locales/locale.js';

function ReviewForm({ courseId, mentor, existing, busy, onRun, onSaved }) {
  const { tr } = useLocale();
  const [rating, setRating] = useState(existing?.rating ?? 0);
  const [comment, setComment] = useState(existing?.comment ?? '');
  const [error, setError] = useState('');

  const ratingOptions = [{ value: '0', label: tr('Chọn số sao') }, ...[5, 4, 3, 2, 1].map((n) => ({
    value: String(n),
    label: `${'★'.repeat(n)} (${n})`,
  }))];

  return (
    <form
      className="space-y-3 rounded-xl border border-rp-line bg-rp-bg-2/60 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        setError('');
        onRun(
          async () => {
            try {
              if (existing?.id) await updateCohortMentorReview(courseId, existing.id, { rating, comment });
              else await submitCohortMentorReview(courseId, { mentorId: mentor.mentorId, rating, comment });
            } catch (err) {
              setError(formatApiError(err, tr('Chưa gửi được đánh giá.')));
              throw err;
            }
            onSaved();
          },
          existing?.id ? 'Đã cập nhật đánh giá Giáo viên.' : 'Cảm ơn bạn đã đánh giá Giáo viên.',
        );
      }}
    >
      <div className="flex items-center gap-2.5">
        <UserAvatar src={mentor.mentorAvatarUrl} name={mentor.mentorName || tr('Giáo viên')} size="sm" />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-rp-text">
            {existing?.id ? tr('Sửa đánh giá') : tr('Đánh giá')} · {mentor.mentorName || tr('Giáo viên')}
          </p>
        </div>
      </div>
      <div className="max-w-[200px]">
        <Field label={tr('Số sao (1–5)')}>
          <CustomSelect
            value={String(rating)}
            disabled={busy}
            onChange={(val) => setRating(Number(val))}
            options={ratingOptions}
          />
        </Field>
      </div>
      <Field label={tr('Nhận xét')}>
        <Textarea
          maxLength={2000}
          rows={3}
          disabled={busy}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder={tr('Điều bạn thấy hữu ích hoặc cần cải thiện…')}
        />
      </Field>
      {error && <Banner tone="danger">{error}</Banner>}
      <div className="flex justify-end">
        <Button type="submit" variant="primary" size="sm" disabled={busy || rating < 1 || rating > 5} loading={busy}>
          {existing?.id ? tr('Cập nhật đánh giá') : tr('Gửi đánh giá')}
        </Button>
      </div>
    </form>
  );
}

/**
 * Learner-authored rating of the Mentor, separate from published Mentor feedback in tab "Đánh giá".
 * Enforces strict business eligibility (learner can only rate a mentor who directly delivered >= 1 session).
 */
export default function CohortMentorReviewSection({
  courseId,
  summary = null,
  busy = false,
  onRun,
}) {
  const { tr } = useLocale();
  const reviewReady = summary?.isClassCompleted && summary?.status === 'Completed';
  const reviewsQuery = useAsyncResource(
    () => getCohortMentorReviews(courseId),
    [courseId],
    { enabled: Boolean(courseId && reviewReady) },
  );
  const [mentorId, setMentorId] = useState('');
  const reviews = Array.isArray(reviewsQuery.data) ? reviewsQuery.data : [];
  const reviewable = reviewableMentors(summary);
  const existing = reviews[0] || null;
  const selected = existing
    ? reviewable.find((m) => Number(m.mentorId) === Number(existing.mentorId)) || { mentorId: existing.mentorId, mentorName: existing.mentorName }
    : reviewable.find((m) => String(m.mentorId) === mentorId) || reviewable[0];
  if (!reviewReady) {
    return null;
  }


  return (
    <Card className="space-y-4 p-5">
      <h2 className="m-0 text-sm font-bold text-rp-text">{tr('Đánh giá Giáo viên của bạn')}</h2>
      {reviewsQuery.isPending ? (
        <SakuraLoader variant="section" size={28} context="cohort" className="min-h-[80px] py-2" delay={160} />
      ) : reviewsQuery.isError ? (
        <ContextualErrorState
          variant="inline"
          error={reviewsQuery.error}
          title={tr('Chưa tải được đánh giá Giáo viên đã gửi')}
          onRetry={reviewsQuery.refetch}
          retrying={reviewsQuery.isFetching}
        />
      ) : !selected ? (
        <ContextualEmptyState
          variant="inline"
          size="sm"
          illustration="review"
          title={tr('Bạn chưa đủ điều kiện đánh giá Giáo viên trong khóa học này.')}
        />
      ) : (
        <div className="space-y-3">
          {!existing && reviewable.length > 1 && <Field label={tr('Giáo viên')}><CustomSelect value={String(selected.mentorId)} onChange={setMentorId} options={reviewable.map((m) => ({ value: String(m.mentorId), label: m.mentorName }))} /></Field>}
          <ReviewForm key={`${selected.mentorId}-${existing?.id ?? 'new'}`} courseId={courseId} mentor={selected}
            existing={existing} busy={busy} onRun={onRun} onSaved={reviewsQuery.refetch} />
        </div>
      )}
    </Card>
  );
}
