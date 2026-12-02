import { Trash2 } from 'lucide-react';
import { AttachmentItemRow, IconButton } from '@/components/ui';
import { downloadBlobFile } from '@/features/scheduling/utils/attachmentHelpers.js';
import { useLocale } from '@/locales/locale.js';

/**
 * Private homework files (Mentor attachments or learner submission files) rendered with the shared
 * `AttachmentItemRow`. `fetchBlob(file, { download })` loads through the authenticated API; preview reuses the
 * panel's `AttachmentPreviewModal` via `onOpenPreview`.
 */
export default function HomeworkFileList({ files = [], fetchBlob, fetchPreview, onOpenPreview, onRemove, disabled = false, compact = true, className }) {
  const { tr, trf } = useLocale();
  if (!files.length) return null;
  return (
    <ul className={className || 'm-0 grid list-none gap-1.5 p-0'}>
      {files.map((file) => (
        <li key={file.key} className="rp-anim-fade min-w-0">
          <AttachmentItemRow
            compact={compact}
            name={file.fileName}
            contentType={file.contentType}
            sizeBytes={file.sizeBytes}
            disabled={disabled}
            onView={onOpenPreview ? () => onOpenPreview({
              key: `hwf:${file.key}`,
              name: file.fileName,
              contentType: file.contentType,
              fetchBlob: () => fetchBlob(file, { download: false }),
              fetchDownloadBlob: () => fetchBlob(file, { download: true }),
              fetchPreview: fetchPreview ? () => fetchPreview(file) : undefined,
            }) : null}
            onDownload={async () => downloadBlobFile(await fetchBlob(file, { download: true }), file.fileName, file.contentType)}
            trailingExtra={onRemove ? (
              <IconButton
                icon={Trash2}
                size="sm"
                label={trf('Bỏ tệp {0}', { 0: file.fileName })}
                disabled={disabled}
                onClick={() => onRemove(file)}
              />
            ) : null}
          />
          {file.kind === 'AnswerKey' && (
            <span className="sr-only">{tr('Đáp án nội bộ')}</span>
          )}
        </li>
      ))}
    </ul>
  );
}
