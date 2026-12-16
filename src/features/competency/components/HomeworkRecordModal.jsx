import { useQuery } from '@tanstack/react-query';
import {
  AttachmentPreviewModal,
  Badge,
  Modal,
  SakuraLoader,
  useAttachmentPreview,
} from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import { fetchHomeworkAttachmentBlob, getCohortHomework } from '@/features/cohorts/api/cohortApi';
import HomeworkFileList from '@/features/homework/components/HomeworkFileList.jsx';
import HomeworkSubmissionView from '@/features/homework/components/HomeworkSubmissionView.jsx';
import HomeworkQuestionReviews from '@/features/homework/components/HomeworkQuestionReviews.jsx';
import { formatHomeworkScore } from '@/features/homework/utils/homeworkModel.js';
import { formatQuizDateTime } from '@/features/class-quiz/classQuizModel.js';

/**
 * Read-only homework record for the competency profile (both roles): prompt, attachments, the learner's work,
 * the published score and the full Mentor comment. Data comes from the existing homework API.
 */
export default function HomeworkRecordModal({ open, onClose, assignmentId, cohortId, learnerId, role }) {
  const { tr } = useLocale();
  const preview = useAttachmentPreview();
  const query = useQuery({
    queryKey: ['homework-record', cohortId, role === 'learner' ? 'self' : learnerId],
    queryFn: () => getCohortHomework(cohortId, role === 'learner' ? undefined : learnerId),
    enabled: open && Boolean(cohortId),
    staleTime: 30_000,
  });
  const item = (query.data || []).find((h) => h.id === assignmentId) || null;
  const grade = item?.publishedGrade || null;
  const prompt = (item?.attachments || []).filter((f) => f.kind !== 'AnswerKey');

  const openPreview = (spec) => {
    if (!spec?.fetchBlob) return;
    void preview.openPreview({
      key: spec.key,
      attachment: { name: spec.name || tr('Tài liệu'), contentType: spec.contentType || '' },
      fetchBlob: spec.fetchBlob,
      fetchDownloadBlob: spec.fetchDownloadBlob,
    });
  };

  return (
    <>
      <Modal open={open} onClose={onClose} size="lg" variant="info" title={item?.title || tr('Chi tiết bài tập')} description={item?.cohortName || ''}>
        {query.isLoading || (!item && query.isFetching) ? (
          <SakuraLoader variant="section" context="homework" label={tr('Đang tải bài tập')} delay={160} />
        ) : !item ? (
          <p className="text-sm text-rp-text-muted">{tr('Không tìm thấy bài tập.')}</p>
        ) : (
          <div className="space-y-4">
            <dl className="m-0 grid gap-x-6 gap-y-2 text-[12.5px] sm:grid-cols-4">
              <div><dt className="text-rp-text-muted">{tr('Ngày giao')}</dt><dd className="m-0 font-semibold tabular-nums">{formatQuizDateTime(item.assignedAt)}</dd></div>
              <div><dt className="text-rp-text-muted">{tr('Hạn nộp')}</dt><dd className="m-0 font-semibold tabular-nums">{formatQuizDateTime(item.dueAt)}</dd></div>
              <div><dt className="text-rp-text-muted">{tr('Ngày nộp')}</dt><dd className="m-0 font-semibold tabular-nums">{formatQuizDateTime(item.submission?.submittedAt)}</dd></div>
              <div><dt className="text-rp-text-muted">{tr('Ngày công bố')}</dt><dd className="m-0 font-semibold tabular-nums">{formatQuizDateTime(grade?.publishedAtUtc)}</dd></div>
            </dl>

            {(item.instructions || prompt.length > 0) && (
              <section className="space-y-2 border-t border-rp-line/70 pt-3">
                <h3 className="text-[13px] font-semibold text-rp-text">{tr('Nội dung bài tập')}</h3>
                {item.instructions && <p className="whitespace-pre-wrap text-[13.5px] leading-6 text-rp-text-2" lang="ja">{item.instructions}</p>}
                <HomeworkFileList
                  files={prompt}
                  onOpenPreview={openPreview}
                  fetchBlob={(file, options) => fetchHomeworkAttachmentBlob(item.id, file.key, options)}
                />
              </section>
            )}

            {item.submission && (
              <section className="space-y-2 border-t border-rp-line/70 pt-3">
                <h3 className="text-[13px] font-semibold text-rp-text">{tr('Bài làm của học viên')}</h3>
                <HomeworkSubmissionView item={item} onOpenPreview={openPreview} fileDisplay="list" inlinePreview={false} />
              </section>
            )}

            {grade && (
              <section className="space-y-1.5 border-t border-rp-line/70 pt-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-[13px] font-semibold text-rp-text">{tr('Nhận xét của Giáo viên')}</h3>
                  {grade.score != null ? (
                    <span className="text-xl font-bold tabular-nums text-rp-brand-strong">{formatHomeworkScore(grade.score)}</span>
                  ) : (
                    <Badge tone="info" size="sm" icon={false}>{tr('Chỉ nhận xét (không chấm điểm)')}</Badge>
                  )}
                </div>
                <p className="whitespace-pre-wrap text-[13.5px] leading-6 text-rp-text-2" lang="ja">{grade.feedback || '—'}</p>
                <HomeworkQuestionReviews reviews={item.submission?.grade?.questionReviews} />
              </section>
            )}
          </div>
        )}
      </Modal>
      <AttachmentPreviewModal
        open={preview.modalOpen}
        onClose={preview.closePreview}
        attachment={preview.activeAttachment}
        loading={preview.previewLoading}
        error={preview.previewError}
        preview={preview.previewData}
        onDownload={preview.handleDownloadActive}
        downloading={Boolean(preview.busyKey && preview.busyKey.endsWith('-modal-dl'))}
      />
    </>
  );
}
