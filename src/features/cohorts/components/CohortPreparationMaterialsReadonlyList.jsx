import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileArchive } from 'lucide-react';
import {
  AttachmentItemRow,
  Banner,
  Button,
  Card,
  OverlayCard,
  OverlayCardHeader,
  notify,
} from '@/components/ui';
import {
  downloadCohortPreparationZip,
  getCohortPreparationZip,
} from '@/features/cohorts/api/cohortApi.js';
import { describeApiError } from '@/api/apiErrors.js';
import { formatAttachmentSize } from '@/features/scheduling/utils/attachmentHelpers.js';
import { useLocale } from '@/locales/locale.js';

/**
 * Read-only preparation ZIP shared across class and invitation details.
 */
export default function CohortPreparationMaterialsReadonlyList({
  cohortId,
  variant = 'overlay-card', // 'overlay-card' | 'card' | 'drawer-card'
  title = 'Tài liệu chuẩn bị',
  emptyText = 'Lớp học này chưa đính kèm tài liệu chuẩn bị.',
  showWhenEmpty = true,
  enabled = true,
}) {
  const { tr, trf } = useLocale();
  const [downloadingKey, setDownloadingKey] = useState(null);

  const zipQuery = useQuery({
    queryKey: ['cohort-preparation-zip', cohortId],
    queryFn: () => getCohortPreparationZip(cohortId),
    enabled: Boolean(enabled && cohortId),
    staleTime: 60_000,
    retry: false,
  });

  const zipItem = zipQuery.data?.downloadUrl ? {
    fileName: zipQuery.data.fileName || `Tai-lieu-chuan-bi-lop-${cohortId}.zip`,
    contentType: 'application/zip',
    sizeBytes: Number(zipQuery.data.sizeBytes || 0),
  } : null;

  if (!enabled || !cohortId) return null;
  if (!showWhenEmpty && !zipQuery.isPending && (!zipQuery.isError || zipQuery.error?.status === 404) && !zipItem) {
    return null;
  }

  const handleDownload = async () => {
    if (!zipItem || downloadingKey) return;
    setDownloadingKey('zip');
    try {
      await downloadCohortPreparationZip(cohortId, zipItem.fileName);
    } catch (err) {
      notify.apiError(err, tr('Chưa tải được tệp tài liệu'));
    } finally {
      setDownloadingKey(null);
    }
  };

  const summaryText = zipItem
    ? trf('{0} tệp · {1}', { 0: 1, 1: zipItem.sizeBytes > 0 ? formatAttachmentSize(zipItem.sizeBytes) : '—' })
    : null;

  const innerContent = (
    <>
      {variant === 'overlay-card' ? (
        <OverlayCardHeader
          icon={FileArchive}
          title={title}
          badge={summaryText ? (
            <span className="text-xs font-medium tabular-nums text-rp-text-muted">{summaryText}</span>
          ) : null}
        />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="m-0 flex items-center gap-1.5 text-sm font-bold text-rp-text">
            <FileArchive aria-hidden="true" className="h-4 w-4 shrink-0 text-rp-brand" />
            <span>{tr(title)}</span>
          </h3>
          {summaryText && (
            <span className="text-xs font-medium tabular-nums text-rp-text-muted">{summaryText}</span>
          )}
        </div>
      )}

      {zipQuery.isPending && (
        <p className="text-xs text-rp-text-muted">{tr('Đang tải ZIP tài liệu chuẩn bị…')}</p>
      )}

      {zipQuery.isError && zipQuery.error?.status !== 404 && (
        <Banner tone="danger" actions={(
          <Button size="xs" variant="outline" onClick={() => zipQuery.refetch()}>{tr('Thử lại')}</Button>
        )}>
          {describeApiError(zipQuery.error).message || tr('Chưa kiểm tra được ZIP tài liệu của lớp.')}
        </Banner>
      )}

      {!zipQuery.isPending && (!zipQuery.isError || zipQuery.error?.status === 404) && !zipItem && (
        <p className="rounded-rp-input border border-dashed border-rp-line bg-rp-bg-2/60 px-3.5 py-2.5 text-xs text-rp-text-muted">
          {tr(emptyText)}
        </p>
      )}

      {zipItem && (
        <div className="rp-neutral-scroll max-h-[240px] space-y-2 overflow-y-auto pr-1">
          <AttachmentItemRow
            name={zipItem.fileName}
            contentType={zipItem.contentType}
            sizeBytes={zipItem.sizeBytes}
            downloading={Boolean(downloadingKey)}
            disabled={Boolean(downloadingKey)}
            onDownload={() => void handleDownload()}
          />
        </div>
      )}
    </>
  );

  if (variant === 'drawer-card') {
    return <section className="rp-drawer-elevated-card space-y-3 p-5">{innerContent}</section>;
  }
  if (variant === 'card') {
    return <Card className="space-y-3 p-4 sm:p-5">{innerContent}</Card>;
  }
  return <OverlayCard className="space-y-3">{innerContent}</OverlayCard>;
}
