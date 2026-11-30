import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, CircleX, Download, Maximize2, Mic } from 'lucide-react';
import { Button, ContextualEmptyState, SakuraLoader, cx } from '@/components/ui';
import {
  fetchHomeworkAudioBlob,
  fetchHomeworkScanBlob,
  fetchHomeworkSubmissionFileBlob,
} from '@/features/cohorts/api/cohortApi';
import { downloadBlobFile } from '@/features/scheduling/utils/attachmentHelpers.js';
import { formatVnDateTime } from '@/utils/vnDateTime.js';
import { useLocale } from '@/locales/locale.js';
import HomeworkFileList from '@/features/homework/components/HomeworkFileList.jsx';

/**
 * Loads a private blob (scan / audio) through the authenticated API and exposes a revocable object URL.
 * `requestKey` identifies the blob (null = disabled); state is keyed by it, so no synchronous reset is needed.
 */
function usePrivateBlobUrl(requestKey, loader) {
  const [state, setState] = useState({ key: null, url: '', type: '', error: false });
  useEffect(() => {
    if (!requestKey) return undefined;
    let cancelled = false;
    let objectUrl = '';
    loader()
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setState({ key: requestKey, url: objectUrl, type: blob?.type || '', error: false });
      })
      .catch(() => {
        if (!cancelled) setState({ key: requestKey, url: '', type: '', error: true });
      });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
    // The loader closes over the same request the key describes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey]);
  if (!requestKey) return { url: '', type: '', loading: false, error: false };
  if (state.key !== requestKey) return { url: '', type: '', loading: true, error: false };
  return { url: state.url, type: state.type, loading: false, error: state.error };
}

/**
 * Read-only rendering of one learner submission, shared by the Mentor grading workspace and the Learner result view.
 * Answer keys are only present in Mentor payloads (Backend strips them for Learners), so `showAnswerKey` is
 * effectively Mentor-only.
 */
// `fileDisplay`: 'viewer' (Mentor grading: switcher + inline image/PDF viewer) or 'list' (Learner: compact file rows like
// the đề bài; the viewer opens only on "Xem").
export default function HomeworkSubmissionView({ item, onOpenPreview, inlinePreview = true, showAnswerKey = false, onRun, fileDisplay = 'viewer' }) {
  const { tr, trf } = useLocale();
  const submission = item?.submission;
  const itemId = item?.id;
  // Legacy single scan (PrivateScanReference) + multi-file submission files, viewed one at a time.
  const files = useMemo(() => {
    if (!submission || !itemId) return [];
    const list = (submission.files || []).map((f) => ({
      ...f,
      fetch: (download) => fetchHomeworkSubmissionFileBlob(itemId, f.key, { download }),
    }));
    if (submission.hasScan) {
      list.unshift({
        key: 'legacy-scan',
        fileName: tr('Tệp bài làm'),
        contentType: '',
        fetch: (download) => fetchHomeworkScanBlob(itemId, { download }),
      });
    }
    return list;
  }, [submission, itemId, tr]);
  const [selectedKey, setSelectedKey] = useState(null);
  const selected = files.find((f) => f.key === selectedKey) || files[0] || null;
  // Only images/PDF render inline; Word files are offered as download (no extra blob fetch).
  const asList = fileDisplay === 'list';
  const scanKey = !asList && inlinePreview && selected && (!selected.contentType || /^image\/|pdf/.test(selected.contentType))
    ? `${item?.id}:${selected.key}:${submission?.revisionCount ?? 0}` : null;
  const scan = usePrivateBlobUrl(scanKey, () => selected.fetch(false));
  const audioKey = submission?.hasAudio && item?.id ? `${item.id}:${submission?.id}:${submission?.revisionCount ?? 0}` : null;
  const audio = usePrivateBlobUrl(audioKey, () => fetchHomeworkAudioBlob(item.id));

  if (!submission) {
    return (
      <ContextualEmptyState
        variant="compact"
        illustration="homework"
        title="Học viên chưa nộp bài"
        description="Bài làm sẽ hiển thị tại đây sau khi học viên nộp."
      />
    );
  }

  const questions = Array.isArray(item.questions) ? item.questions : [];
  const selectedOptions = Array.isArray(submission.selectedOptions) ? submission.selectedOptions : [];

  return (
    <div className="space-y-3">
      <p className="m-0 text-xs text-rp-text-muted">
        {trf('Nộp lúc {0}', { 0: formatVnDateTime(submission.submittedAt, '—') })}
        {submission.revisionCount > 1 && ` · ${trf('Đã chỉnh sửa {0} lần', { 0: submission.revisionCount - 1 })}`}
      </p>

      {questions.length > 0 && selectedOptions.length > 0 && (
        <ol className="m-0 list-none space-y-2.5 p-0">
          {questions.map((q, index) => {
            const pick = selectedOptions[index];
            const hasKey = showAnswerKey && q.correctOptionIndex != null;
            const correct = hasKey && pick === q.correctOptionIndex;
            return (
              <li key={index} className="rounded-rp-input border border-rp-line bg-rp-surface p-3">
                <div className="flex items-start gap-2">
                  {hasKey && (correct
                    ? <CheckCircle2 aria-label={tr('Đúng')} className="mt-0.5 h-4 w-4 shrink-0 text-rp-success" />
                    : <CircleX aria-label={tr('Sai')} className="mt-0.5 h-4 w-4 shrink-0 text-rp-danger" />)}
                  <p className="m-0 text-[13px] font-semibold text-rp-text" lang="ja">{index + 1}. {q.question}</p>
                </div>
                <ul className="m-0 mt-2 grid list-none gap-1.5 p-0 sm:grid-cols-2">
                  {(q.options || []).map((option, optionIndex) => {
                    const isPicked = optionIndex === pick;
                    const isKey = hasKey && optionIndex === q.correctOptionIndex;
                    return (
                      <li
                        key={optionIndex}
                        lang="ja"
                        className={cx(
                          'rounded-lg border px-2.5 py-1.5 text-[12.5px]',
                          isKey ? 'border-rp-success-line bg-rp-success-bg text-rp-success'
                            : isPicked && hasKey ? 'border-rp-danger-line bg-rp-danger-bg text-rp-danger'
                              : isPicked ? 'border-rp-brand-border bg-rp-brand-tint text-rp-brand-strong'
                                : 'border-rp-line text-rp-text-2',
                        )}
                      >
                        {String.fromCharCode(65 + optionIndex)}. {option}
                      </li>
                    );
                  })}
                </ul>
                {showAnswerKey && q.explanation && (
                  <p className="m-0 mt-2 text-xs text-rp-text-muted">{q.explanation}</p>
                )}
              </li>
            );
          })}
        </ol>
      )}

      {submission.textContent && (
        <div className="rounded-rp-input border border-rp-line bg-rp-surface p-3">
          <p className="m-0 whitespace-pre-wrap text-[13.5px] leading-6 text-rp-text" lang="ja">{submission.textContent}</p>
        </div>
      )}

      {submission.fileUrl && (
        <a href={submission.fileUrl} target="_blank" rel="noopener noreferrer" className="rp-link break-all text-xs font-semibold">
          {submission.fileUrl}
        </a>
      )}

      {submission.hasAudio && (
        <div className="flex items-center gap-2.5 rounded-rp-input border border-rp-line bg-rp-surface p-3">
          <Mic aria-hidden="true" className="h-4 w-4 shrink-0 text-rp-brand" />
          {audio.loading ? (
            <span className="text-xs text-rp-text-muted">{tr('Đang tải bản thu âm…')}</span>
          ) : audio.error || !audio.url ? (
            <span className="text-xs text-rp-danger">{tr('Chưa tải được bản thu âm.')}</span>
          ) : (
            <audio controls preload="metadata" src={audio.url} className="h-9 w-full" />
          )}
        </div>
      )}

      {asList && files.length > 0 && (
        <HomeworkFileList files={files} fetchBlob={(file, { download }) => file.fetch(download)} onOpenPreview={onOpenPreview} />
      )}

      {!asList && selected && (
        <div className="overflow-hidden rounded-rp-input border border-rp-line bg-rp-surface">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rp-line px-3 py-2">
            {files.length > 1 ? (
              <div className="flex min-w-0 flex-wrap gap-1.5" role="tablist" aria-label={tr('Tệp bài làm')}>
                {files.map((file, index) => (
                  <button
                    key={file.key}
                    type="button"
                    role="tab"
                    aria-selected={file.key === selected.key}
                    title={file.fileName}
                    onClick={() => setSelectedKey(file.key)}
                    className={cx(
                      'rp-focus max-w-[180px] truncate rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold transition-colors duration-150',
                      file.key === selected.key
                        ? 'border-rp-brand-border bg-rp-brand-tint text-rp-brand-strong'
                        : 'border-rp-line text-rp-text-2 hover:border-rp-brand-border',
                    )}
                  >
                    {index + 1}. {file.fileName}
                  </button>
                ))}
              </div>
            ) : (
              <span className="min-w-0 truncate text-xs font-semibold text-rp-text-2">{selected.fileName}</span>
            )}
            <div className="flex flex-wrap gap-1.5">
              {onOpenPreview && (
                <Button
                  variant="ghost"
                  size="sm"
                  icon={Maximize2}
                  onClick={() => onOpenPreview({
                    key: `hws:${item.id}:${selected.key}`,
                    name: selected.fileName,
                    contentType: selected.contentType,
                    fetchBlob: () => selected.fetch(false),
                    fetchDownloadBlob: () => selected.fetch(true),
                  })}
                >
                  {tr('Phóng to')}
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                icon={Download}
                onClick={() => {
                  const download = async () => downloadBlobFile(await selected.fetch(true), selected.fileName, selected.contentType);
                  return onRun ? onRun(download, 'Đã tải tệp bài làm.') : download();
                }}
              >
                {tr('Tải xuống')}
              </Button>
            </div>
          </div>
          {inlinePreview && (
            <div key={selected.key} className="rp-anim-fade bg-rp-bg-2">
              {scan.loading ? (
                <div className="py-10"><SakuraLoader variant="inline" context="homework" /></div>
              ) : scan.error || !scan.url ? (
                <p className="m-0 px-3 py-6 text-center text-xs text-rp-text-muted">
                  {tr('Không xem trước được tệp. Hãy tải xuống để xem.')}
                </p>
              ) : scan.type === 'application/pdf' ? (
                <iframe title={selected.fileName} src={scan.url} className="h-[min(70vh,720px)] w-full border-0" />
              ) : scan.type.startsWith('image/') ? (
                <img src={scan.url} alt={tr('Ảnh bài làm của học viên')} className="mx-auto block max-h-[70vh] w-auto max-w-full object-contain" />
              ) : (
                // Word and other formats: file info + download (no in-browser renderer is bundled).
                <p className="m-0 px-3 py-6 text-center text-xs text-rp-text-muted">
                  {tr('Định dạng này chưa xem trước được trên trình duyệt. Hãy tải xuống để xem.')}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
