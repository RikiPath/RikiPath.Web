import { Card, SmartDataBoundary, ContextualEmptyState } from '@/components/ui';
import { api } from '@/api/client.js';
import { useAsyncResource } from '@/hooks/useAsyncResource.js';
import { useLocale } from '@/locales/locale.js';

export default function CohortMentorReviewsReadonly({ cohortId }) {
  const { tr } = useLocale();
  const query = useAsyncResource(async () => (await api.get(`/study-courses/cohorts/${cohortId}/mentor-reviews`)).result || [], [cohortId]);
  return <Card className="space-y-3 p-5">
    <h3 className="rp-type-card">{tr('Đánh giá Giáo viên')}</h3>
    <SmartDataBoundary query={query} isEmpty={(rows) => !rows?.length} empty={<ContextualEmptyState variant="compact" illustration="review" title={tr('Chưa có đánh giá')} />} loadingContext="cohort">
      {(rows) => <div className="space-y-3">{rows.map((review) => <div key={review.id} className="rounded-xl border border-rp-line bg-rp-bg-2 p-4">
        <p className="text-sm font-semibold text-rp-text">{review.learnerName}</p>
        <p className="text-rp-warning" aria-label={`${tr('Số sao (1–5)')}: ${review.rating}`}>{'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}</p>
        {review.comment && <p className="mt-2 whitespace-pre-wrap text-sm text-rp-text-2">{review.comment}</p>}
      </div>)}</div>}
    </SmartDataBoundary>
  </Card>;
}
