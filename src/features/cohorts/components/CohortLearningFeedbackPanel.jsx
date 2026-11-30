import { useState } from 'react';
import { Card, Button, Badge, CountBadge, Field, CustomSelect, Textarea, FileUpload, Modal, SmartDataBoundary, ContextualEmptyState, notify } from '@/components/ui';
import { api } from '@/api/client.js';
import { useAsyncResource } from '@/hooks/useAsyncResource.js';
import { useLocale } from '@/locales/locale.js';
import { formatVnDateTime } from '@/utils/vnDateTime.js';
import { downloadBlobFile } from '@/features/scheduling/utils/attachmentHelpers.js';

const TOPICS = [
  ['Method', 'Phương pháp giảng dạy'], ['Pace', 'Tốc độ giảng dạy'], ['Content', 'Nội dung bài học'],
  ['Materials', 'Tài liệu học tập'], ['Homework', 'Khối lượng bài tập'], ['Interaction', 'Mức độ tương tác'],
  ['Schedule', 'Lịch học'], ['Other', 'Khác'],
];
const root = '/study-courses';

export default function CohortLearningFeedbackPanel({ course = null, cohortId = course?.cohortId, role = 'Learner', busy = false, onRun }) {
  const { tr } = useLocale();
  const [saving, setSaving] = useState(false);
  const pending = busy || saving;
  const mentor = role === 'Mentor';
  const [open, setOpen] = useState(false);
  const [topic, setTopic] = useState('Other');
  const [message, setMessage] = useState('');
  const [sessionId, setSessionId] = useState('');
  const [files, setFiles] = useState([]);
  const [key, setKey] = useState('');
  const [reply, setReply] = useState(null);
  const [response, setResponse] = useState('');
  const query = useAsyncResource(async () => (await api.get(`${root}/cohorts/${cohortId}/learning-feedback`)).result || [], [cohortId], { enabled: Boolean(cohortId) });
  const canCreate = !mentor && course?.cohortIsWorkspaceOpen === true && course?.status !== 'Completed';
  const execute = async (fn) => {
    if (saving) return;
    setSaving(true);
    try { if (onRun) await onRun(fn, 'Đã lưu góp ý.'); else await fn(); }
    catch (error) { if (!onRun) notify.apiError(error); }
    finally { setSaving(false); }
  };
  return (
    <Card className="space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="rp-type-card flex items-center gap-2">
            {tr('Ý kiến của bạn')}
            {mentor && query.isSuccess && <CountBadge count={(query.data || []).filter((item) => item.status === 'AwaitingResponse').length} ariaLabel={tr('Chờ phản hồi')} />}
          </h3>
          <p className="mt-1 text-sm leading-relaxed text-rp-text-muted">
            {tr('Bạn có thể góp ý cho Giáo viên trong suốt quá trình học. Đánh giá Giáo viên sẽ mở sau khi khóa học hoàn thành.')}
          </p>
        </div>
        {canCreate && <Button size="sm" disabled={pending} onClick={() => { setKey(crypto.randomUUID()); setMessage(''); setFiles([]); setSessionId(''); setOpen(true); }}>{tr('Gửi góp ý')}</Button>}
      </div>
      <SmartDataBoundary query={query} isEmpty={(rows) => !rows?.length} empty={<ContextualEmptyState variant="compact" illustration="review" title={tr('Chưa có góp ý')} />} loadingContext="cohort">
        {(rows) => <div className="space-y-3">{rows.map((item) => (
          <div key={item.id} className="space-y-2 rounded-xl border border-rp-line bg-rp-bg-2 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-sm">{tr(TOPICS.find(([value]) => value === item.topic)?.[1] || 'Khác')}</strong>
              <Badge tone={item.status === 'Responded' ? 'success' : 'warning'}>{tr(item.status === 'Responded' ? 'Đã phản hồi' : 'Chờ phản hồi')}</Badge>
            </div>
            <p className="text-xs text-rp-text-muted">{mentor ? `${item.learnerName} · ` : ''}{formatVnDateTime(item.createdAtUtc, '—')}{item.courseSessionId && ` · ${tr('Buổi học liên quan')}: ${item.sessionNumber ?? '—'}`}</p>
            <p className="whitespace-pre-wrap text-sm">{item.message}</p>
            {item.hasEvidence && <Button size="sm" variant="ghost" onClick={() => execute(async () => {
              const blob = await api.get(`${root}/learning-feedback/${item.id}/evidence`, { responseType: 'blob' });
              downloadBlobFile(blob, `feedback-${item.id}`);
            })}>{tr('Xem minh chứng')}</Button>}
            {item.response && <p className="whitespace-pre-wrap text-sm text-rp-text-2"><strong>{tr('Phản hồi')}:</strong> {item.response}</p>}
            {mentor && item.status === 'AwaitingResponse' && <Button size="sm" variant="secondary" disabled={pending} onClick={() => { setReply(item); setResponse(''); }}>{tr('Phản hồi')}</Button>}
          </div>
        ))}</div>}
      </SmartDataBoundary>
      <Modal variant="form" open={open} onClose={() => !pending && setOpen(false)} title={tr('Gửi góp ý')} footer={<><Button variant="secondary" onClick={() => setOpen(false)}>{tr('Hủy')}</Button><Button disabled={pending || !message.trim()} onClick={() => execute(async () => {
        const form = new FormData(); form.append('topic', topic); form.append('message', message); form.append('idempotencyKey', key);
        if (sessionId) form.append('courseSessionId', sessionId);
        if (files[0]) form.append('evidence', files[0]);
        await api.post(`${root}/${course.id}/learning-feedback`, form, { transformRequest: [(data, headers) => { delete headers['Content-Type']; return data; }] });
        setOpen(false); await query.refetch();
      })}>{tr('Gửi góp ý')}</Button></>}>
        <div className="space-y-4">
          <Field label={tr('Chủ đề góp ý')}><CustomSelect value={topic} onChange={setTopic} options={TOPICS.map(([value, label]) => ({ value, label: tr(label) }))} /></Field>
          <Field label={tr('Nội dung góp ý')} required><Textarea value={message} maxLength={2000} rows={4} onChange={(e) => setMessage(e.target.value)} /></Field>
          <Field label={tr('Buổi học liên quan')}><CustomSelect value={sessionId} onChange={setSessionId} options={[{ value: '', label: tr('Không chọn') }, ...(course?.sessions || []).map((s) => ({ value: String(s.id), label: `${tr('Buổi')} ${s.number}` }))]} /></Field>
          <Field label={tr('Minh chứng (không bắt buộc)')}><FileUpload files={files} onChange={setFiles} accept={['application/pdf', 'image/png', 'image/jpeg']} maxBytes={10 * 1024 * 1024} /></Field>
        </div>
      </Modal>
      <Modal variant="info" open={Boolean(reply)} onClose={() => !pending && setReply(null)} title={tr('Phản hồi góp ý')} footer={<><Button variant="secondary" onClick={() => setReply(null)}>{tr('Hủy')}</Button><Button disabled={pending || !response.trim()} onClick={() => execute(async () => {
        await api.post(`${root}/learning-feedback/${reply.id}/reply`, { response, expectedRevision: reply.revision });
        setReply(null); await query.refetch();
      })}>{tr('Gửi phản hồi')}</Button></>}>
        <Field label={tr('Phản hồi')} required><Textarea value={response} rows={4} maxLength={2000} onChange={(e) => setResponse(e.target.value)} /></Field>
      </Modal>
    </Card>
  );
}
