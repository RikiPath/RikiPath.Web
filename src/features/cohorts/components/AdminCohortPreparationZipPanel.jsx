import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { FileArchive } from 'lucide-react';
import { Button } from '@/components/ui';
import { getCohortPreparationZip } from '@/features/cohorts/api/cohortApi.js';
import { useLocale } from '@/locales/locale.js';

export default function AdminCohortPreparationZipPanel({ cohortId, level }) {
  const { tr, trf } = useLocale();
  const query = useQuery({
    queryKey: ['admin-cohort-preparation-zip', cohortId],
    queryFn: () => getCohortPreparationZip(cohortId),
    enabled: Boolean(cohortId),
    staleTime: 60_000,
    retry: false,
  });

  return <section className="rp-drawer-elevated-card space-y-3.5 p-5">
    <h3 className="flex items-center gap-1.5 text-sm font-bold text-rp-text">
      <FileArchive aria-hidden="true" className="h-4 w-4 text-rp-brand" />
      <span>{tr('Tài liệu chuẩn bị trước buổi học')}</span>
    </h3>
    <p className="text-sm text-rp-text-2">{trf('Lớp cấp {0} tự dùng ZIP tài liệu mới nhất của cấp độ này.', { 0: level })}</p>
    {query.isSuccess && <p className="text-xs text-rp-success">{tr('Lớp đã có ZIP tài liệu chuẩn bị.')}</p>}
    {query.isError && query.error?.status === 404 &&
      <p className="text-xs text-rp-warning">{tr('Cấp độ này chưa có ZIP tài liệu chuẩn bị.')}</p>}
    {query.isError && query.error?.status !== 404 &&
      <p role="alert" className="text-xs text-rp-danger">{tr('Chưa kiểm tra được ZIP tài liệu của lớp.')}</p>}
    <Button as={Link} to="/admin/level-preparation-zips/" size="sm" variant="outline">
      {tr('Quản lý ZIP theo cấp độ')}
    </Button>
  </section>;
}
