import { useState } from 'react';
import { MessageSquareText } from 'lucide-react';
import { Badge, Button, Card, ContextualEmptyState, ContextualErrorState, Modal, SakuraLoader, UserAvatar } from '@/components/ui';
import { formatHomeworkScore } from '@/features/homework/utils/homeworkModel.js';
import { useLocale } from '@/locales/locale.js';
import { formatVnDateTime } from '@/utils/vnDateTime.js';

/**
 * "Nhận xét của Giáo viên": summary card + read-only modal of the feedback the Mentor PUBLISHED on this learner's
 * homework (same records as Homework, no duplicates, newest first). Scores are stored 0–100 and shown on the 0–10 scale.
 */
export default function TeacherFeedbackCard({ items = [], loading = false, error = null, onRetry }) {
  const { tr, trf } = useLocale();
  const [open, setOpen] = useState(false);
  const list = [...items].sort((a, b) => new Date(b.publishedAtUtc) - new Date(a.publishedAtUtc));
  const lead = list[0] || null;

  return (
    <Card className="flex flex-col gap-4 p-5">
      <div className="flex items-center gap-3">
        {lead?.mentorName ? (
          <UserAvatar src={lead.mentorAvatarUrl} name={lead.mentorName} size={40} />
        ) : (
          <span className="grid h-10 w-10 place-items-center rounded-full bg-rp-brand-soft text-rp-brand-strong">
            <MessageSquareText className="h-5 w-5" aria-hidden="true" />
          </span>
        )}
        <div className="min-w-0">
          <h3 className="rp-type-card m-0 text-rp-text">{tr('Nhận xét của Giáo viên')}</h3>
          {lead?.mentorName && <p className="truncate text-[12.5px] text-rp-text-muted">{lead.mentorName}</p>}
        </div>
      </div>
      {loading ? (
        <SakuraLoader variant="inline" size={18} context="data" delay={140} />
      ) : error ? (
        <ContextualErrorState variant="inline" error={error} onRetry={onRetry} />
      ) : (
        <div className="flex items-center justify-between gap-3">
          <p className="text-[13px] leading-6 text-rp-text-2">
            {list.length > 0
              ? trf('{0} nhận xét đã công bố', { 0: list.length })
              : tr('Chưa có nhận xét nào được công bố.')}
          </p>
          {list.length > 0 && (
            <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>{tr('Xem nhận xét')}</Button>
          )}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} size="lg" variant="list" title={tr('Nhận xét của Giáo viên')}>
        {list.length === 0 ? (
          <ContextualEmptyState variant="compact" illustration="review" title={tr('Chưa có nhận xét nào được công bố.')} />
        ) : (
          <ul className="m-0 max-h-[min(62vh,560px)] list-none space-y-0 divide-y divide-rp-line/70 overflow-y-auto p-0 pr-1">
            {list.map((f, i) => (
              <li key={`${f.homeworkId}-${f.publishedAtUtc}-${i}`} className="space-y-2 py-3.5 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <UserAvatar src={f.mentorAvatarUrl} name={f.mentorName || tr('Giáo viên')} size={32} />
                    <div className="min-w-0">
                      <p className="truncate text-[13.5px] font-semibold text-rp-text">{f.mentorName || tr('Giáo viên')}</p>
                      {f.title && <p className="truncate text-[12.5px] text-rp-text-muted">{f.title}</p>}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {f.score != null ? (
                      <Badge tone="brand" icon={false} size="sm">{trf('Điểm {0}', { 0: formatHomeworkScore(f.score) })}</Badge>
                    ) : (
                      <Badge tone="info" icon={false} size="sm">{tr('Không chấm điểm')}</Badge>
                    )}
                    <span className="text-[12px] tabular-nums text-rp-text-muted">{formatVnDateTime(f.publishedAtUtc)}</span>
                  </div>
                </div>
                <p className="m-0 whitespace-pre-wrap text-[13.5px] leading-6 text-rp-text-2" lang="ja">{f.feedback}</p>
              </li>
            ))}
          </ul>
        )}
      </Modal>
    </Card>
  );
}
