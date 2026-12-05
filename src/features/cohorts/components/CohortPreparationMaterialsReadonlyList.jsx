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
  downloadCohortPreparationMaterial,
  getCohortPreparationMaterials,
} from '@/features/cohorts/api/cohortApi.js';
import { describeApiError } from '@/api/apiErrors.js';
import { formatAttachmentSize } from '@/features/scheduling/utils/attachmentHelpers.js';
import { useLocale } from '@/locales/locale.js';

/**
 * Read-only Cohort Preparation Materials list shared across Admin Detail Modal,
 * Mentor Class Detail, Mentor Invitation Detail, and Learner Class Workspace.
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

  const materialsQuery = useQuery({
    queryKey: ['cohort-preparation-materials', cohortId],
    queryFn: () => getCohortPreparationMaterials(cohortId),
    enabled: Boolean(enabled && cohortId),
    staleTime: 60_000,
    retry: false,
  });

  const items = Array.isArray(materialsQuery.data?.items) ? materialsQuery.data.items : [];
  const totalCount = Number(materialsQuery.data?.totalCount ?? items.length);
  const totalSizeBytes = Number(materialsQuery.data?.totalSizeBytes ?? 0);

  if (!enabled || !cohortId) return null;
  if (!showWhenEmpty && !materialsQuery.isPending && !materialsQuery.isError && items.length === 0) {
    return null;
  }

  const handleDownload = async (item) => {
    const key = item.isLegacy ? 'legacy' : String(item.fileKey);
    if (!key || downloadingKey) return;
    setDownloadingKey(key);
    try {
      await downloadCohortPreparationMaterial(cohortId, key, item.fileName, item.contentType);
    } catch (err) {
      notify.apiError(err, tr('Chưa tải được tệp tài liệu'));
    } finally {
      setDownloadingKey(null);
    }
  };

  const summaryText = totalCount > 0
    ? trf('{0} tệp · {1}', {
        0: totalCount,
        1: formatAttachmentSize(totalSizeBytes) || '—',
      })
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

      {materialsQuery.isPending && (
        <p className="text-xs text-rp-text-muted">{tr('Đang tải danh sách tài liệu chuẩn bị…')}</p>
      )}

      {materialsQuery.isError && materialsQuery.error?.status !== 404 && (
        <Banner
          tone="danger"
          actions={(
            <Button size="xs" variant="outline" onClick={() => materialsQuery.refetch()}>
              {tr('Thử lại')}
            </Button>
          )}
        >
          {describeApiError(materialsQuery.error).message || tr('Chưa kiểm tra được danh sách tài liệu của lớp.')}
        </Banner>
      )}

      {!materialsQuery.isPending && (!materialsQuery.isError || materialsQuery.error?.status === 404) && items.length === 0 && (
        <p className="rounded-rp-input border border-dashed border-rp-line bg-rp-bg-2/60 px-3.5 py-2.5 text-xs text-rp-text-muted">
          {tr(emptyText)}
        </p>
      )}

      {items.length > 0 && (
        <div className="rp-neutral-scroll max-h-[240px] space-y-2 overflow-y-auto pr-1">
          {items.map((item) => {
            const key = item.isLegacy ? 'legacy' : String(item.fileKey);
            return (
              <AttachmentItemRow
                key={key}
                name={item.fileName}
                contentType={item.contentType}
                sizeBytes={item.sizeBytes}
                downloading={downloadingKey === key}
                disabled={Boolean(downloadingKey)}
                onDownload={() => void handleDownload(item)}
              />
            );
          })}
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
