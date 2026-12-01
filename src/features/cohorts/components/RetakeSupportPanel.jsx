import { useState } from 'react';
import { CheckCircle2, ChevronDown, CircleHelp, FileText, GraduationCap, XCircle } from 'lucide-react';
import {
  Badge,
  Banner,
  Button,
  Collapsible,
  DateInput,
  Field,
  FileUpload,
  ProgressBar,
  Textarea,
  useSubmitGuard,
  useUnsavedGuard,
} from '@/components/ui';
import { cx } from '@/components/ui/cx.js';
import { openRetakeEvidence, uploadRetakeEvidence } from '@/features/cohorts/api/cohortApi';
import { currentIntlTag, useLocale } from '@/locales/locale.js';
import { formatDate } from '@/utils/dateTimeFormat.js';
import { formatVnDateTime } from '@/utils/vnDateTime.js';
import {
  RETAKE_REQUEST_STATUS_META,
  activeRetakeRequest,
  formatThreshold,
  parseSupportPlan,
  retakeCriterionMeta,
  showRetakeSupportEntry,
} from '../utils/retakeSupportModel.js';

const ALLOWED_EVIDENCE = ['application/pdf', 'image/png', 'image/jpeg'];
const MAX_EVIDENCE_BYTES = 10 * 1024 * 1024;

function toUtcIsoDate(val) {
  if (!val || !/^\d{4}-\d{2}-\d{2}$/.test(val)) return null;
  const d = new Date(`${val}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Toolbar toggle shown next to "Gửi yêu cầu" (Khiếu nại & hỗ trợ). Renders nothing when the policy does not apply. */
export function RetakeSupportToggle({ course, open, onToggle }) {
  const { tr } = useLocale();
  if (!showRetakeSupportEntry(course)) return null;
  return (
    <Button
      variant={open ? 'secondary' : 'ghost'}
      size="sm"
      icon={GraduationCap}
      aria-expanded={open}
      aria-controls="retake-support-panel"
      onClick={onToggle}
    >
      <span className="inline-flex items-center gap-1.5">
        {tr('Hỗ trợ ôn lại JLPT')}
        <ChevronDown aria-hidden="true" className={cx('h-4 w-4 transition-transform duration-200 motion-reduce:transition-none', open && 'rotate-180')} />
      </span>
    </Button>
  );
}

export function CriterionTile({ title, state, rate, numerator, denominator, unit, threshold }) {
  const { tr, trf } = useLocale();
  const meta = retakeCriterionMeta(state);
  const Icon = state === 'Met' ? CheckCircle2 : state === 'NotMet' ? XCircle : CircleHelp;
  return (
    <div className="space-y-2 rounded-xl border border-rp-line/80 bg-white p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[13px] font-semibold text-rp-text">{tr(title)}</p>
        <Badge tone={meta.tone} size="sm" icon={false}>
          <span className="inline-flex items-center gap-1"><Icon className="h-3.5 w-3.5" aria-hidden="true" />{tr(meta.label)}</span>
        </Badge>
      </div>
      <div className="flex items-baseline gap-2">
        <span className="text-[22px] font-bold tabular-nums text-rp-text">{rate != null ? `${Number(rate).toLocaleString(currentIntlTag(), { maximumFractionDigits: 2 })}%` : '—'}</span>
        {denominator > 0 && <span className="text-[12.5px] tabular-nums text-rp-text-muted">{trf(unit, { 0: numerator, 1: denominator })}</span>}
      </div>
      <ProgressBar value={rate ?? 0} tone={meta.progressTone} size="sm" label={tr(title)} />
      <p className="text-[12px] text-rp-text-muted">{trf('Yêu cầu tối thiểu: {0}', { 0: formatThreshold(threshold) })}</p>
    </div>
  );
}

export function RequestSummary({ course, request, onRun, busy }) {
  const { tr, trf } = useLocale();
  const meta = RETAKE_REQUEST_STATUS_META[request.status] || RETAKE_REQUEST_STATUS_META.Pending;
  const plan = parseSupportPlan(request.mentorSupportPlan, tr);
  return (
    <article className="space-y-3 rounded-xl border border-rp-line/80 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={meta.tone} size="sm">{tr(meta.label)}</Badge>
          <span className="text-[12px] tabular-nums text-rp-text-muted">{trf('Gửi lúc {0}', { 0: formatVnDateTime(request.submittedAt) })}</span>
        </div>
        <Button
          variant="ghost"
          size="sm"
          icon={FileText}
          disabled={busy}
          onClick={() => onRun(() => openRetakeEvidence(course.id, request.id, { download: false }))}
        >
          {tr('Tải minh chứng')}
        </Button>
      </div>
      <dl className="m-0 grid gap-x-6 gap-y-1.5 text-[12.5px] sm:grid-cols-2">
        <div><dt className="text-rp-text-muted">{tr('Ngày thi JLPT')}</dt><dd className="m-0 font-semibold tabular-nums">{formatDate(request.examDate, '—')}</dd></div>
        <div><dt className="text-rp-text-muted">{tr('Ngày công bố kết quả')}</dt><dd className="m-0 font-semibold tabular-nums">{formatDate(request.resultPublishedAt, '—')}</dd></div>
      </dl>
      {request.reason && <p className="m-0 whitespace-pre-wrap text-[13px] leading-6 text-rp-text-2">{request.reason}</p>}
      {request.response && (
        <Banner tone={request.status === 'Rejected' ? 'danger' : 'info'} title={tr('Phản hồi của Quản trị viên')}>
          <span className="whitespace-pre-wrap">{request.response}</span>
        </Banner>
      )}
      {request.status === 'Approved' && (
        plan ? (
          <section className="space-y-2 rounded-xl border border-rp-brand-border bg-rp-brand-tint/40 p-3.5">
            <p className="m-0 text-[13px] font-semibold text-rp-brand-strong">{tr('Kế hoạch ôn lại')}</p>
            {plan.text ? (
              <p className="m-0 whitespace-pre-wrap text-[13px] leading-6 text-rp-text">{plan.text}</p>
            ) : (
              <dl className="m-0 space-y-1.5 text-[13px] leading-6">
                {plan.rows.map((row) => (
                  <div key={row.label}>
                    <dt className="font-medium text-rp-text-2">{tr(row.label)}</dt>
                    <dd className="m-0 whitespace-pre-wrap text-rp-text">{row.value}</dd>
                  </div>
                ))}
              </dl>
            )}
            {request.mentorSupportPlanAtUtc && (
              <p className="m-0 text-[12px] text-rp-text-muted">{trf('Cập nhật lúc {0}', { 0: formatVnDateTime(request.mentorSupportPlanAtUtc) })}</p>
            )}
          </section>
        ) : (
          <p className="m-0 text-[13px] text-rp-text-muted">{tr('Chờ Giáo viên lập kế hoạch ôn lại.')}</p>
        )
      )}
    </article>
  );
}

/**
 * Progressive-disclosure body of "Hỗ trợ ôn lại JLPT" (Learner, Class Workspace › Hỗ trợ).
 * Every decision (thresholds, rates, eligibility) comes from the Backend `eligibility` of this enrollment.
 */
export default function RetakeSupportPanel({ course, open, onRun, onSubmitted, busy = false }) {
  const { tr } = useLocale();
  const eligibility = course?.eligibility || null;
  const requests = Array.isArray(course?.requests) ? course.requests : [];
  const active = activeRetakeRequest(requests);
  const history = requests.filter((r) => r !== active);
  const [examDate, setExamDate] = useState('');
  const [publishedDate, setPublishedDate] = useState('');
  const [note, setNote] = useState('');
  const [files, setFiles] = useState([]);
  const [formError, setFormError] = useState('');
  const dirty = Boolean(examDate || publishedDate || note.trim() || files.length);
  useUnsavedGuard(dirty, { title: 'Bỏ yêu cầu hỗ trợ đang nhập?', description: 'Thông tin yêu cầu hỗ trợ ôn lại JLPT chưa được gửi.' });

  const today = new Date().toISOString().slice(0, 10);
  const [submit, submitting] = useSubmitGuard(async () => {
    setFormError('');
    if (!examDate || !publishedDate) return setFormError(tr('Vui lòng nhập ngày thi và ngày công bố kết quả.'));
    if (publishedDate < examDate) return setFormError(tr('Ngày công bố kết quả không được trước ngày thi.'));
    if (publishedDate > today) return setFormError(tr('Ngày công bố kết quả không được ở tương lai.'));
    const file = files[0];
    if (!file) return setFormError(tr('Vui lòng tải lên minh chứng kết quả thi chính thức.'));
    if (!ALLOWED_EVIDENCE.includes(file.type) || file.size > MAX_EVIDENCE_BYTES) return setFormError(tr('Minh chứng phải là PDF/PNG/JPG tối đa 10 MB.'));
    const payload = new FormData();
    payload.append('examDate', toUtcIsoDate(examDate));
    payload.append('resultPublishedAt', toUtcIsoDate(publishedDate));
    payload.append('reason', note.trim());
    payload.append('evidence', file);
    await onRun(async () => {
      await uploadRetakeEvidence(course.id, payload);
      setExamDate(''); setPublishedDate(''); setNote(''); setFiles([]);
      await onSubmitted?.();
    }, 'Đã gửi yêu cầu hỗ trợ ôn lại JLPT.');
    return undefined;
  });

  const status = eligibility?.status;
  const canSubmit = !active && status === 'Eligible';

  return (
    <Collapsible open={open} id="retake-support-panel">
      <section className="space-y-4 rounded-2xl border border-rp-line bg-rp-bg-2/50 p-4 sm:p-5" aria-label={tr('Hỗ trợ ôn lại JLPT')}>
        {eligibility && (
          <div className="grid gap-3 sm:grid-cols-2">
            <CriterionTile
              title="Hoàn thành bài tập"
              state={eligibility.homeworkState}
              rate={eligibility.homeworkRatePercent}
              numerator={eligibility.passedOnTimeHomework}
              denominator={eligibility.requiredHomework}
              unit="{0}/{1} bài"
              threshold={eligibility.homeworkThresholdPercent}
            />
            <CriterionTile
              title="Chuyên cần"
              state={eligibility.attendanceState}
              rate={eligibility.attendanceRatePercent}
              numerator={eligibility.attendedSessions}
              denominator={eligibility.validSessions}
              unit="{0}/{1} buổi"
              threshold={eligibility.attendanceThresholdPercent}
            />
          </div>
        )}

        {active ? (
          <RequestSummary course={course} request={active} onRun={onRun} busy={busy} />
        ) : canSubmit ? (
          <form
            className="space-y-3 rounded-xl border border-rp-line/80 bg-white p-4"
            onSubmit={(e) => { e.preventDefault(); void submit(); }}
            noValidate
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={tr('Ngày thi JLPT')} required>
                <DateInput value={examDate} max={today} onChange={(e) => setExamDate(e.target.value)} disabled={submitting} required />
              </Field>
              <Field label={tr('Ngày công bố kết quả')} required>
                <DateInput value={publishedDate} min={examDate || undefined} max={today} onChange={(e) => setPublishedDate(e.target.value)} disabled={submitting} required />
              </Field>
            </div>
            <Field label={tr('Thông tin bổ sung')} hint={tr('Không bắt buộc')}>
              <Textarea rows={2} maxLength={1000} value={note} disabled={submitting} onChange={(e) => setNote(e.target.value)} placeholder={tr('Ví dụ: kỹ năng bạn muốn ôn lại thêm…')} />
            </Field>
            <Field label={tr('Minh chứng kết quả thi chính thức')} required>
              <FileUpload compact files={files} onChange={setFiles} accept={ALLOWED_EVIDENCE} maxBytes={MAX_EVIDENCE_BYTES} disabled={submitting} hint={tr('PDF/PNG/JPG tối đa 10 MB')} />
            </Field>
            {formError && <Banner tone="danger">{formError}</Banner>}
            <div className="flex justify-end">
              <Button type="submit" variant="primary" size="sm" loading={submitting} disabled={submitting || busy}>
                {tr('Gửi yêu cầu xét duyệt')}
              </Button>
            </div>
          </form>
        ) : (
          eligibility?.reasons?.length > 0 && (
            <Banner tone={status === 'Undetermined' ? 'info' : 'warning'}>
              {status === 'Undetermined' ? tr('Chưa thể xác định điều kiện.') : tr(eligibility.reasons[0])}
            </Banner>
          )
        )}

        {history.length > 0 && (
          <div className="space-y-2">
            <p className="m-0 text-[12.5px] font-semibold text-rp-text-2">{tr('Yêu cầu trước đây')}</p>
            {history.map((r) => <RequestSummary key={r.id} course={course} request={r} onRun={onRun} busy={busy} />)}
          </div>
        )}
      </section>
    </Collapsible>
  );
}
