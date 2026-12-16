import { useState } from 'react';
import { CalendarDays, Clock, Send } from 'lucide-react';
import { Banner, Button, Field, Modal, Textarea, notify } from '@/components/ui';
import { requestSessionSubstitute } from '@/features/cohorts/api/cohortApi.js';
import { describeApiError } from '@/api/apiErrors.js';
import { useLocale } from '@/locales/locale.js';

export default function RequestSessionSubstituteModal({
  open,
  onClose,
  cohortId,
  cohortName = '',
  sessionId,
  sessionNumber,
  scheduledAt,
  endTime,
  onSubmitted,
}) {
  const { tr, trf, fmt } = useLocale();
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const trimmed = reason.trim();
  const reasonError = touched && (trimmed.length < 5 || trimmed.length > 500)
    ? tr('Vui lòng nhập lý do từ 5 đến 500 ký tự.')
    : '';
  const canSubmit = Boolean(cohortId && sessionId && trimmed.length >= 5 && trimmed.length <= 500 && !submitting);

  const handleClose = () => {
    if (submitting) return;
    setReason('');
    setTouched(false);
    setSubmitError('');
    onClose?.();
  };

  const handleSubmit = async (e) => {
    e?.preventDefault();
    setTouched(true);
    if (!canSubmit) return;
    setSubmitting(true);
    setSubmitError('');
    try {
      await requestSessionSubstitute(cohortId, sessionId, trimmed);
      notify.success(tr('Đã gửi yêu cầu xin dạy thay tới Quản trị viên.'));
      setReason('');
      setTouched(false);
      await onSubmitted?.();
      onClose?.();
    } catch (error) {
      const msg = describeApiError(error).message;
      setSubmitError(msg);
      notify.apiError(error, tr('Chưa gửi được yêu cầu dạy thay'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      variant="form"
      size="md"
      dismissible={!submitting}
      title={tr('Báo bận / Xin dạy thay buổi học')}
      description={cohortName
        ? trf('{0} · Buổi {1}', { 0: cohortName, 1: sessionNumber ?? '' })
        : (sessionNumber != null ? trf('Buổi {0}', { 0: sessionNumber }) : undefined)}
      footer={(
        <>
          <Button variant="ghost" disabled={submitting} onClick={handleClose}>
            {tr('Hủy')}
          </Button>
          <Button
            variant="primary"
            icon={Send}
            loading={submitting}
            disabled={!canSubmit}
            onClick={handleSubmit}
          >
            {tr('Gửi yêu cầu dạy thay')}
          </Button>
        </>
      )}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-rp-input border border-rp-line bg-rp-bg-2/75 px-3.5 py-2.5 text-xs text-rp-text">
          <div className="flex items-center gap-1.5 font-semibold">
            <CalendarDays aria-hidden="true" className="h-4 w-4 text-rp-brand" />
            <span>
              {scheduledAt ? `${fmt.weekday(scheduledAt, 'long')}, ${fmt.date(scheduledAt)}` : '—'}
            </span>
          </div>
          <div className="flex items-center gap-1.5 tabular-nums text-rp-text-2">
            <Clock aria-hidden="true" className="h-4 w-4 text-rp-brand" />
            <span>
              {scheduledAt ? `${fmt.time(scheduledAt)}${endTime ? `–${fmt.time(endTime)}` : ''}` : '—'}
            </span>
          </div>
        </div>

        <Banner tone="info">
          {tr('Yêu cầu sẽ được gửi đến Quản trị viên để kiểm tra Giáo viên đang trống vào khung giờ này và bố trí dạy thay. Lịch cố định của lớp và các buổi khác không bị thay đổi.')}
        </Banner>

        {submitError && <Banner tone="danger">{submitError}</Banner>}

        <Field
          label={tr('Lý do báo bận / cần dạy thay')}
          required
          error={reasonError}
          hint={trf('{0}/500 ký tự', { 0: trimmed.length })}
        >
          <Textarea
            rows={4}
            maxLength={500}
            value={reason}
            disabled={submitting}
            onChange={(e) => {
              setReason(e.target.value);
              if (submitError) setSubmitError('');
            }}
            onBlur={() => setTouched(true)}
            placeholder={tr('Ví dụ: Có việc gia đình đột xuất vào tối thứ 2 nên cần Giáo viên khác dạy thay buổi này.')}
          />
        </Field>
      </form>
    </Modal>
  );
}
