import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button, Modal, OverlayCard, OverlayCardHeader } from '@/components/ui';
import { FileArchive } from 'lucide-react';
import CohortPreparationMaterialsField from './CohortPreparationMaterialsField.jsx';
import { useLocale } from '@/locales/locale.js';

/**
 * Dedicated Admin Edit Modal for managing multi-file Cohort Preparation Materials
 * outside of read-only detail modals.
 */
export default function CohortPreparationMaterialsModal({
  open,
  onClose,
  cohortId,
  cohortName = '',
  level = '',
  onChanged = null,
}) {
  const { tr } = useLocale();
  const queryClient = useQueryClient();
  const [uploading, setUploading] = useState(false);

  const handleClose = () => {
    if (uploading) return;
    onClose?.();
  };

  const handleChanged = () => {
    if (cohortId) {
      void queryClient.invalidateQueries({ queryKey: ['cohort-preparation-materials', cohortId] });
      void queryClient.invalidateQueries({ queryKey: ['admin-cohort-preparation-zip', cohortId] });
    }
    onChanged?.();
  };

  return (
    <Modal
      open={Boolean(open && cohortId)}
      onClose={handleClose}
      variant="detail"
      size="lg"
      dismissible={!uploading}
      title={tr('Quản lý tài liệu chuẩn bị')}
      description={cohortName ? (level ? `${cohortName} (${level})` : cohortName) : undefined}
      footer={(
        <Button type="button" variant="secondary" disabled={uploading} onClick={handleClose}>
          {tr('Đóng')}
        </Button>
      )}
    >
      <OverlayCard className="space-y-3.5">
        <OverlayCardHeader
          icon={FileArchive}
          title="Danh sách tài liệu của lớp"
          subtitle="Thêm, thay thế hoặc xóa tài liệu chuẩn bị cho Giáo viên và học viên đã ghi danh."
        />
        <CohortPreparationMaterialsField
          mode="cohort"
          cohortId={cohortId}
          onUploadingChange={setUploading}
          onChanged={handleChanged}
        />
      </OverlayCard>
    </Modal>
  );
}
