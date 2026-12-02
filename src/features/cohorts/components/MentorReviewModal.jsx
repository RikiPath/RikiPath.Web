import { useRef, useState } from 'react';
import { Banner, Button, Field, Modal, StarRatingInput, Textarea, UserAvatar, notify } from '@/components/ui';
import { errorMessage as formatApiError } from '@/api/apiErrors';
import { submitCohortMentorReview, updateCohortMentorReview } from '@/features/cohorts/api/cohortApi';
import { useLocale } from '@/locales/locale.js';

/**
 * Shared "Đánh giá Giáo viên" modal (Class Workspace review tab + "Lớp của tôi" ClassCard).
 * The Backend decides eligibility (class completed, Mentor actually taught the learner, no duplicate);
 * this form only collects 1–5 stars + an optional comment and guards against double submit.
 */
export default function MentorReviewModal({
  open,
  onClose,
  courseId,
  mentor = null,
  cohortName = '',
  existing = null,
  onSaved,
}) {
  const { tr } = useLocale();
  const [rating, setRating] = useState(existing?.rating ?? 0);
  const [comment, setComment] = useState(existing?.comment ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);
  const editing = Boolean(existing?.id);

  const close = () => { if (!saving) onClose?.(); };

  const submit = async () => {
    if (inFlight.current || rating < 1 || rating > 5 || !mentor) return;
    inFlight.current = true;
    setSaving(true);
    setError('');
    try {
      const saved = editing
        ? await updateCohortMentorReview(courseId, existing.id, { rating, comment })
        : await submitCohortMentorReview(courseId, { mentorId: mentor.mentorId, rating, comment });
      notify.success(tr(editing ? 'Đã cập nhật đánh giá Giáo viên.' : 'Cảm ơn bạn đã đánh giá Giáo viên.'));
      onSaved?.(saved);
      onClose?.();
    } catch (err) {
      setError(formatApiError(err, tr('Chưa gửi được đánh giá.')));
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={close}
      size="md"
      variant="info"
      title={tr(editing ? 'Sửa đánh giá Giáo viên' : 'Đánh giá Giáo viên')}
      footer={(
        <>
          <Button variant="secondary" onClick={close} disabled={saving}>{tr('Hủy')}</Button>
          <Button variant="primary" onClick={submit} loading={saving} disabled={saving || rating < 1}>
            {tr(editing ? 'Cập nhật đánh giá' : 'Gửi đánh giá')}
          </Button>
        </>
      )}
    >
      <div className="space-y-5">
        <div className="flex items-center gap-3">
          <UserAvatar src={mentor?.mentorAvatarUrl} name={mentor?.mentorName || tr('Giáo viên')} size={48} />
          <div className="min-w-0">
            <p className="truncate text-[15px] font-semibold text-rp-text">{mentor?.mentorName || tr('Giáo viên')}</p>
            {cohortName && <p className="truncate text-[13px] text-rp-text-muted">{cohortName}</p>}
          </div>
        </div>
        <div className="flex justify-center rounded-xl bg-rp-bg-2/60 py-4">
          <StarRatingInput value={rating} onChange={setRating} disabled={saving} className="items-center" />
        </div>
        <Field label={tr('Nhận xét của bạn')}>
          <Textarea
            maxLength={2000}
            rows={4}
            disabled={saving}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder={tr('Điều bạn thấy hữu ích hoặc cần cải thiện…')}
          />
        </Field>
        {error && <Banner tone="danger">{error}</Banner>}
      </div>
    </Modal>
  );
}
