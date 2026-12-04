import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, FileArchive, RefreshCw, Upload } from 'lucide-react';
import { AdminShell } from '@/layouts';
import AdminPageHeader from '@/features/admin/components/AdminPageHeader.jsx';
import { AdminWorkspace } from '@/features/admin/components/AdminPrimitives.jsx';
import { Badge, Banner, Button, Card, Field, Input, SakuraLoader, notify } from '@/components/ui';
import { describeApiError } from '@/api/apiErrors.js';
import { getLevelPreparationZip, listLevelPreparationZips, uploadLevelPreparationZip } from '@/features/cohorts/api/cohortApi.js';
import { formatAttachmentSize } from '@/features/scheduling/utils/attachmentHelpers.js';
import { useLocale } from '@/locales/locale.js';

const queryKey = ['admin-level-preparation-zips'];

function LevelZipCard({ item }) {
  const { tr } = useLocale();
  const queryClient = useQueryClient();
  const [file, setFile] = useState(null);
  const [inputVersion, setInputVersion] = useState(0);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const upload = async () => {
    if (!file || busy) return;
    setBusy('upload');
    setError('');
    try {
      await uploadLevelPreparationZip(item.level, file);
      setFile(null);
      setInputVersion((value) => value + 1);
      await queryClient.invalidateQueries({ queryKey });
      notify.success(tr('Đã cập nhật ZIP tài liệu cho cấp độ này.'));
    } catch (cause) {
      setError(describeApiError(cause)?.message || tr('Không thể tải ZIP lên Supabase.'));
    } finally {
      setBusy('');
    }
  };

  const download = async () => {
    if (busy) return;
    setBusy('download');
    setError('');
    try {
      const result = await getLevelPreparationZip(item.level);
      const anchor = document.createElement('a');
      anchor.href = result.downloadUrl;
      anchor.download = result.fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } catch (cause) {
      setError(describeApiError(cause)?.message || tr('Không thể tải ZIP hiện tại.'));
    } finally {
      setBusy('');
    }
  };

  return <Card className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-lg font-bold text-rp-text">JLPT {item.level}</h2>
      <Badge tone={item.hasZip ? 'success' : 'warning'} size="sm" icon={false}>
        {tr(item.hasZip ? 'Đã có ZIP' : 'Chưa có ZIP')}
      </Badge>
    </div>
    <Field label={tr('Tệp ZIP tài liệu bài học')} hint={tr('ZIP tối đa 25 MB, 500 tệp và 250 MB sau giải nén.')}>
      <Input key={inputVersion} type="file" accept=".zip,application/zip" onChange={(event) => {
        const selected = event.target.files?.[0] || null;
        if (selected && (!selected.name.toLowerCase().endsWith('.zip') || selected.size <= 0 || selected.size > 25 * 1024 * 1024)) {
          setFile(null);
          setError(tr('Chọn tệp ZIP hợp lệ, dung lượng tối đa 25 MB.'));
        } else {
          setFile(selected);
          setError('');
        }
      }} />
    </Field>
    {file && <p className="text-sm text-rp-text-2">{file.name} · {formatAttachmentSize(file.size)}</p>}
    {error && <Banner tone="danger">{error}</Banner>}
    <div className="flex flex-wrap gap-2">
      <Button size="sm" icon={Upload} loading={busy === 'upload'} disabled={!file || Boolean(busy)} onClick={upload}>
        {tr(item.hasZip ? 'Thay ZIP cấp độ' : 'Tải ZIP lên Supabase')}
      </Button>
      {item.hasZip && <Button size="sm" variant="outline" icon={Download}
        loading={busy === 'download'} disabled={Boolean(busy)} onClick={download}>
        {tr('Tải ZIP hiện tại')}
      </Button>}
    </div>
  </Card>;
}

export default function AdminLevelPreparationZips() {
  const { tr } = useLocale();
  const query = useQuery({ queryKey, queryFn: listLevelPreparationZips, staleTime: 30_000 });

  return <AdminShell breadcrumb={tr('ZIP tài liệu theo cấp độ')}>
    <AdminWorkspace>
      <AdminPageHeader icon={FileArchive} title="ZIP tài liệu theo cấp độ" />
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-rp-text-2">{tr('Tải ZIP lên một lần cho mỗi cấp độ. Lớp cùng cấp độ tự dùng ZIP mới nhất mà không cần tải lên khi tạo lớp.')}</p>
          <Button size="sm" variant="outline" icon={RefreshCw} loading={query.isFetching} onClick={() => query.refetch()}>
            {tr('Làm mới')}
          </Button>
        </div>
        {query.isPending && <SakuraLoader />}
        {query.isError && <Banner tone="danger">{tr('Không thể tải trạng thái ZIP theo cấp độ.')}</Banner>}
        {query.isSuccess && query.data.length === 0 && <Banner tone="warning">{tr('Chưa có cấp độ JLPT đang hoạt động.')}</Banner>}
        {query.isSuccess && <div className="grid gap-4 lg:grid-cols-2">
          {query.data.map((item) => <LevelZipCard key={item.level} item={item} />)}
        </div>}
      </div>
    </AdminWorkspace>
  </AdminShell>;
}
