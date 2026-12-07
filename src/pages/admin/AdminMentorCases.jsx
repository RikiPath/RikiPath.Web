import { useState } from 'react';
import { Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { Gavel } from 'lucide-react';
import { AdminShell } from '@/layouts';
import { describeApiError } from '@/api/apiErrors.js';
import { Banner, notify } from '@/components/ui';
import AdminPageHeader from '@/features/admin/components/AdminPageHeader.jsx';
import AdminCohortComplaintsPanel from '@/features/complaints/components/AdminCohortComplaintsPanel.jsx';
import { useLocale } from '@/locales/locale.js';

export default function AdminMentorCases() {
  const { tr } = useLocale();
  const { pathname } = useLocation();
  const [searchParams] = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const complaintIdParam = searchParams.get('complaintId');
  const rawTab = searchParams.get('tab');

  async function runAction(fn, message = 'Đã lưu thay đổi.') {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    const toastId = notify.loading(tr('Đang cập nhật xử lý…'), '', { key: 'admin-case-action' });
    try {
      const result = await fn();
      const text = typeof message === 'function' ? message(result) : tr(message);
      setNotice(text);
      notify.success(text, '', { id: toastId, key: 'admin-case-action', replace: true });
    } catch (e) {
      setError(describeApiError(e).message);
      notify.apiError(e, tr('Chưa xử lý được yêu cầu'), { id: toastId, key: 'admin-case-action', replace: true });
    } finally {
      setBusy(false);
    }
  }

  if (rawTab === 'transfers' || searchParams.has('transferRequestId')) {
    return <Navigate to="/admin/study-courses/?section=cohorts" replace />;
  }

  return (
    <AdminShell pathname={pathname} breadcrumb={tr('Ngoại lệ & khiếu nại')}>
      <main data-page="AdminMentorCases" className="rp-container py-[var(--rp-space-page-y)] space-y-5 text-rp-text">
        <AdminPageHeader
          icon={Gavel}
          title="Khiếu nại & ngoại lệ"
        />

        {error && <Banner tone="danger">{error}</Banner>}
        {notice && <Banner tone="success">{notice}</Banner>}

        <AdminCohortComplaintsPanel busy={busy} initialComplaintId={complaintIdParam} onRun={runAction} />
      </main>
    </AdminShell>
  );
}
