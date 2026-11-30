import { useState } from 'react';
import { Button, Checkbox, Field, FileUpload, Modal, Textarea } from '@/components/ui';
import { api } from '@/api/client.js';
import { useLocale } from '@/locales/locale.js';

const LABELS = {
  Accept: 'Tiếp nhận', RequestInformation: 'Yêu cầu bổ sung', RequestMentorResponse: 'Yêu cầu giải trình',
  Supplement: 'Bổ sung thông tin', Withdraw: 'Rút khiếu nại',
};

/** A shared command form for the existing complaint; never changes enrollment or payment. */
export default function ComplaintWorkflowControls({ item, role, busy, onRun, onSaved }) {
  const { tr } = useLocale();
  const [action, setAction] = useState(null);
  const [message, setMessage] = useState('');
  const [files, setFiles] = useState([]);
  const [shareEvidence, setShareEvidence] = useState(false);
  const [saving, setSaving] = useState(false);
  if (!['Open', 'UnderReview', 'NeedsInformation'].includes(item.status)) return null;
  const admin = role === 'Admin';
  const actions = admin
    ? [...(item.status === 'Open' ? ['Accept'] : []), 'RequestInformation',
      ...(item.category !== 'PaymentEnrollment' && !item.refundReviewRequested ? ['RequestMentorResponse'] : [])]
    : [...(item.status === 'NeedsInformation' ? ['Supplement'] : []), 'Withdraw'];
  const requiresMessage = ['RequestInformation', 'RequestMentorResponse', 'Supplement'].includes(action);
  const disabled = busy || saving;

  const submit = async () => {
    setSaving(true);
    try {
      await onRun(async () => {
        const form = new FormData();
        form.append('action', action);
        form.append('message', message.trim());
        form.append('expectedRevision', item.revision);
        form.append('shareEvidence', String(shareEvidence));
        if (action === 'Supplement' && files[0]) form.append('evidence', files[0]);
        await api.post(`/study-courses/complaints/${item.id}/workflow`, form, {
          transformRequest: [(data, headers) => { delete headers['Content-Type']; return data; }],
        });
        setAction(null);
        await onSaved?.();
      }, 'Đã cập nhật khiếu nại.');
    } finally { setSaving(false); }
  };

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {actions.map((value) => <Button key={value} size="sm" variant="secondary" disabled={disabled} onClick={() => {
          setAction(value); setMessage(''); setFiles([]); setShareEvidence(false);
        }}>{tr(LABELS[value])}</Button>)}
      </div>
      <Modal variant="info" open={Boolean(action)} title={tr(LABELS[action] || 'Khiếu nại')} onClose={() => !disabled && setAction(null)} footer={(
        <><Button variant="secondary" disabled={disabled} onClick={() => setAction(null)}>{tr('Hủy')}</Button>
          <Button disabled={disabled || (requiresMessage && !message.trim())} loading={saving} onClick={submit}>{tr('Xác nhận')}</Button></>
      )}>
        <div className="space-y-4">
          {action === 'Withdraw' ? <p className="text-sm text-rp-text-2">{tr('Rút khiếu nại này? Lịch sử xử lý vẫn được lưu giữ.')}</p>
            : action === 'Accept' ? <p className="text-sm text-rp-text-2">{tr('Tiếp nhận và thông báo cho học viên để bắt đầu xác minh.')}</p>
              : <Field required label={tr(action === 'RequestMentorResponse' ? 'Nội dung được phép chia sẻ với Giáo viên' : 'Nội dung')}>
                <Textarea rows={4} maxLength={2000} value={message} onChange={(e) => setMessage(e.target.value)} />
              </Field>}
          {action === 'RequestMentorResponse' && item.hasEvidence && <Checkbox checked={shareEvidence} onChange={(e) => setShareEvidence(e.target.checked)} label={tr('Cho phép Giáo viên xem minh chứng gốc')} />}
          {action === 'Supplement' && <Field label={tr('Minh chứng (không bắt buộc)')}><FileUpload files={files} onChange={setFiles} accept={['application/pdf', 'image/png', 'image/jpeg']} maxBytes={10 * 1024 * 1024} /></Field>}
        </div>
      </Modal>
    </>
  );
}
