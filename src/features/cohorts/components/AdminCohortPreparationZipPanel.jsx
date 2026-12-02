import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FileArchive, Upload } from 'lucide-react';
import { Button, Field, Input, notify } from '@/components/ui';
import { describeApiError } from '@/api/apiErrors.js';
import { getCohortPreparationZip, uploadCohortPreparationZip } from '@/features/cohorts/api/cohortApi.js';
import { formatAttachmentSize } from '@/features/scheduling/utils/attachmentHelpers.js';
import { useLocale } from '@/locales/locale.js';

export default function AdminCohortPreparationZipPanel({ cohortId, status }) {
  const { tr } = useLocale();
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState(null);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [inputVersion, setInputVersion] = useState(0);
  const queryKey = ['admin-cohort-preparation-zip', cohortId];
  const query = useQuery({
    queryKey,
    queryFn: () => getCohortPreparationZip(cohortId),
    enabled: Boolean(cohortId),
    staleTime: 60_000,
    retry: false,
  });
  const canUpload = status !== 'Cancelled' && status !== 'Completed';

  const upload = async () => {
    if (!selected || uploading) return;
    setUploading(true);
    setError('');
    try {
      const uploaded = await uploadCohortPreparationZip(cohortId, selected);
      queryClient.setQueryData(queryKey, uploaded);
      setSelected(null);
      setInputVersion((version) => version + 1);
      notify.success(tr('ZIP tài liệu lớp đã được lưu trên Supabase.'));
    } catch (cause) {
      setError(describeApiError(cause));
    } finally {
      setUploading(false);
    }
  };

  return <section className="rp-drawer-elevated-card space-y-3.5 p-5">
    <h3 className="flex items-center gap-1.5 text-sm font-bold text-rp-text">
      <FileArchive aria-hidden="true" className="h-4 w-4 text-rp-brand" />
      <span>{tr('Tài liệu chuẩn bị trước buổi học')}</span>
    </h3>
    {query.data && <p className="text-xs text-rp-success">{tr('Lớp đã có ZIP tài liệu chuẩn bị.')}</p>}
    {query.isError && query.error?.status !== 404 &&
      <p role="alert" className="text-xs text-rp-danger">{tr('Chưa kiểm tra được ZIP tài liệu của lớp.')}</p>}
    {canUpload && <>
      <Field label={tr('Tệp ZIP tài liệu bài học')}>
        <Input key={inputVersion} type="file" accept=".zip,application/zip" onChange={(event) => {
          const file = event.target.files?.[0] || null;
          if (file && (!file.name.toLowerCase().endsWith('.zip') || file.size <= 0 || file.size > 25 * 1024 * 1024)) {
            setSelected(null);
            setError(tr('Chọn tệp ZIP hợp lệ, dung lượng tối đa 25 MB.'));
          } else {
            setSelected(file);
            setError('');
          }
        }} />
      </Field>
      {selected && <p className="text-xs text-rp-text-2">{selected.name} · {formatAttachmentSize(selected.size)}</p>}
      <Button size="sm" variant="outline" icon={Upload} onClick={upload} loading={uploading} disabled={!selected || uploading}>
        {tr(query.data ? 'Thay ZIP tài liệu' : 'Tải ZIP lên Supabase')}
      </Button>
    </>}
    {error && <p role="alert" className="text-xs text-rp-danger">{error}</p>}
  </section>;
}
