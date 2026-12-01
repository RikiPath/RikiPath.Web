import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  FileSpreadsheet,
  Send,
  X,
} from 'lucide-react';
import { api } from '@/api/client.js';
import {
  CONTENT_IMPORT_TYPES,
  getAuthorImportBatch,
  getAuthorImportBatches,
  submitAuthorImportBatch,
} from '@/features/content-author/api/contentImportApi.js';
import { useAuthorLookups } from '@/features/content-author/hooks/useAuthorLookups.js';
import { useAuth } from '@/app/auth/authContext.js';
import { ContentAuthorShell } from '@/layouts';
import {
  AlertDialog,
  Badge,
  Button,
  ContextualEmptyState,
  ContextualErrorState,
  CustomSelect,
  DataPanel,
  DataRefreshBoundary,
  Modal,
  PageContainer,
  RefreshButton,
  SakuraLoader,
  UnifiedToolbar,
  notify,
  useDebouncedValue,
} from '@/components/ui';
import AuthorPageHeaderCard from '@/features/content-author/components/AuthorPageHeaderCard.jsx';
import {
  AdminDataTable,
  AdminIconAction,
  AdminRowActions,
  AdminStatusBadge,
} from '@/features/admin/components/AdminPrimitives.jsx';
import {
  formatEntityTypeLabel,
  getContentStatusMeta,
} from '@/features/content-author/utils/contentStatusModel.js';
import { ContentForm } from './ManualContentPage.jsx';
import { normalizeKeys } from '@/features/content-author/utils/contentModel.js';
import { invalidateSidebarCounters } from '@/features/sidebar-counters/api/sidebarCountersApi.js';
import { useLocale } from '@/locales/locale.js';
import { formatVnDateTime } from '@/utils/vnDateTime.js';

const endpoint = '/content-author/manual';
const STATUS_SUMMARY_ORDER = ['Draft', 'PendingReview', 'ChangesRequested', 'Approved', 'Published', 'Rejected'];

function BatchContents({ batchId, batch, userId }) {
  const { tr, trf } = useLocale();
  const [activeItem, setActiveItem] = useState(null);
  const [type, setType] = useState('ALL');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [confirmSubmit, setConfirmSubmit] = useState(false);

  const queryClient = useQueryClient();
  const batchKey = ['author-import-batch', userId, batchId];
  const items = useQuery({ queryKey: batchKey, queryFn: () => getAuthorImportBatch(batchId), retry: false });
  const { lookups } = useAuthorLookups();

  const detailKey = ['manual-content-detail', userId, activeItem?.id];
  const detail = useQuery({
    queryKey: detailKey,
    queryFn: async () => normalizeKeys((await api.get(`${endpoint}/items/detail/${activeItem.id}`)).result),
    enabled: Boolean(activeItem),
    retry: false,
  });

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: batchKey }),
      queryClient.invalidateQueries({ queryKey: ['author-import-batches', userId] }),
      queryClient.invalidateQueries({ queryKey: ['manual-content-items', userId] }),
      queryClient.invalidateQueries({ queryKey: ['content-approvals-mine'] }),
      invalidateSidebarCounters(queryClient),
    ]);

  const save = useMutation({
    mutationFn: (data) => api.put(`${endpoint}/items/${activeItem.entityType}/${activeItem.id}`, data),
    onSuccess: async () => {
      notify.success(tr('Đã lưu chỉnh sửa mục nội dung.'), '', { key: 'author-batch-item-save' });
      await queryClient.invalidateQueries({ queryKey: detailKey });
      setActiveItem(null);
      await refresh();
    },
    onError: (err) => notify.apiError(err, tr('Không lưu được chỉnh sửa mục nội dung'), { key: 'author-batch-item-save-err' }),
  });

  const submit = useMutation({
    mutationFn: () => {
      notify.loading(tr('Đang gửi lô nội dung để xét duyệt…'), '', { key: `author-batch-submit-${batchId}`, maxWaitMs: 30000 });
      return submitAuthorImportBatch(batchId);
    },
    onSuccess: async () => {
      notify.success(tr('Đã gửi lô nội dung để Quản trị viên xét duyệt.'), '', { key: `author-batch-submit-${batchId}`, replace: true });
      setConfirmSubmit(false);
      await refresh();
    },
    onError: (err) =>
      notify.apiError(err, tr('Không gửi được lô nội dung để duyệt'), {
        key: `author-batch-submit-${batchId}`,
        replace: true,
      }),
  });

  const counts = useMemo(
    () =>
      (items.data || []).reduce((acc, item) => {
        acc[item.status] = (acc[item.status] ?? 0) + 1;
        return acc;
      }, {}),
    [items.data],
  );

  const draftCount = counts.Draft ?? 0;
  const query = debouncedSearch.trim().toLocaleLowerCase('vi');
  const typesPresent = CONTENT_IMPORT_TYPES.filter((opt) => (items.data || []).some((item) => item.entityType === opt.value));

  const visibleItems = useMemo(
    () =>
      (items.data || []).filter(
        (item) => (type === 'ALL' || type === item.entityType) && item.rowKey.toLocaleLowerCase('vi').includes(query),
      ),
    [items.data, type, query],
  );

  const columns = [
    {
      key: 'rowKey',
      header: tr('Mục nội dung'),
      align: 'left',
      render: (item) => (
        <div className="space-y-1">
          <p className="rp-jp font-semibold text-rp-text">{item.rowKey}</p>
          {item.sourceRowNumber && (
            <p className="text-xs text-rp-text-muted">{trf('Dòng {0}', { 0: item.sourceRowNumber })}</p>
          )}
          {item.reviewNote && <p className="text-xs text-rose-700">{tr('Góp ý')}: {item.reviewNote}</p>}
        </div>
      ),
    },
    {
      key: 'entityType',
      header: tr('Loại'),
      align: 'center',
      compact: true,
      render: (item) => (
        <Badge tone="brand" size="sm" icon={false}>
          {formatEntityTypeLabel(item.entityType, tr)}
        </Badge>
      ),
    },
    {
      key: 'status',
      header: tr('Trạng thái'),
      align: 'center',
      compact: true,
      render: (item) => {
        const meta = getContentStatusMeta(item.status);
        return <AdminStatusBadge status={item.status} label={tr(meta.label)} tone={meta.tone} />;
      },
    },
  ];

  return (
    <div className="space-y-4">
      <DataPanel compact padding="sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0 space-y-1.5">
            <h2 className="break-words text-base font-bold text-rp-text">
              {batch?.sourceFileName ?? items.data?.[0]?.sourceFileName ?? tr('Chi tiết lô dữ liệu')}
            </h2>
            <div className="flex flex-wrap gap-2">
              {STATUS_SUMMARY_ORDER
                .filter((status) => counts[status])
                .map((status) => {
                  const meta = getContentStatusMeta(status);
                  return (
                    <AdminStatusBadge
                      key={status}
                      status={status}
                      label={`${tr(meta.label)}: ${counts[status]}`}
                      tone={meta.tone}
                    />
                  );
                })}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {draftCount > 0 && (
              <Button
                icon={Send}
                disabled={save.isPending || submit.isPending || Boolean(activeItem)}
                onClick={() => setConfirmSubmit(true)}
              >
                {trf('Gửi toàn bộ lô ({0} bản nháp)', { 0: draftCount })}
              </Button>
            )}
          </div>
        </div>
      </DataPanel>

      {items.isSuccess && (items.data || []).length > 0 && (
        <UnifiedToolbar
          search={{
            value: search,
            onChange: (e) => setSearch(e.target.value),
            onClear: () => setSearch(''),
            placeholder: tr('Tìm mục trong lô này…'),
            ariaLabel: tr('Tìm mục trong lô'),
          }}
          filters={
            <CustomSelect
              fitContent
              size="md"
              value={type}
              aria-label={tr('Loại nội dung')}
              onChange={setType}
              options={[
                { value: 'ALL', label: tr('Tất cả loại') },
                ...typesPresent.map((opt) => ({
                  value: opt.value,
                  label: formatEntityTypeLabel(opt.value, tr),
                })),
              ]}
            />
          }
          actions={
            (type !== 'ALL' || search.trim() !== '') ? (
              <Button
                variant="ghost"
                size="sm"
                icon={X}
                onClick={() => {
                  setType('ALL');
                  setSearch('');
                }}
              >
                {tr('Xóa bộ lọc')}
              </Button>
            ) : null
          }
          refresh={{
            onRefresh: () => items.refetch({ cancelRefetch: true }),
            refreshing: items.isFetching && !items.isPending,
            disabled: items.isPending,
          }}
        />
      )}

      <DataRefreshBoundary
        query={items}
        hasData={(items.data || []).length > 0}
        context="data"
        errorTitle={tr('Không tải được các mục trong lô')}
      >
        {visibleItems.length === 0 ? (
          <ContextualEmptyState
            variant={(items.data || []).length === 0 ? 'compact' : 'search'}
            illustration={(items.data || []).length === 0 ? 'book' : 'search'}
            title={tr((items.data || []).length === 0 ? 'Chưa có mục nào trong lô.' : 'Không có mục nào khớp bộ lọc')}
            description={(items.data || []).length === 0 ? '' : tr('Hãy xóa bộ lọc hoặc chọn loại nội dung khác.')}
            action={(items.data || []).length > 0 ? <Button variant="outline" size="sm" onClick={() => { setType('ALL'); setSearch(''); }}>{tr('Xóa bộ lọc')}</Button> : null}
          />
        ) : (
          <DataPanel noPadding>
            <AdminDataTable
              columns={columns}
              rows={visibleItems}
              keyField="id"
              rowActions={(item) => (
                <AdminRowActions>
                  <AdminIconAction
                    action={item.status === 'Draft' || item.status === 'Rejected' ? 'edit' : 'view'}
                    label={item.status === 'Draft' || item.status === 'Rejected' ? tr('Chỉnh sửa') : tr('Xem chi tiết')}
                    onClick={() => {
                      save.reset();
                      setActiveItem(item);
                    }}
                  />
                </AdminRowActions>
              )}
            />
          </DataPanel>
        )}
      </DataRefreshBoundary>

      <Modal
        open={Boolean(activeItem)}
        onClose={() => !save.isPending && setActiveItem(null)}
        title={activeItem ? `${tr('Chi tiết mục')}: ${activeItem.rowKey}` : ''}
        size="xl"
        variant="workspace"
      >
        {activeItem && (detail.isPending ? (
          <SakuraLoader variant="section" context="lesson" delay={120} />
        ) : detail.isError ? (
          <ContextualErrorState
            compact
            error={detail.error}
            title={tr('Không tải được chi tiết mục')}
            onRetry={() => detail.refetch()}
          />
        ) : detail.data ? (
          <ContentForm
            key={activeItem.id}
            type={activeItem.entityType}
            record={activeItem}
            initial={detail.data}
            lookups={lookups}
            save={save}
            close={() => setActiveItem(null)}
            viewOnly={activeItem.status !== 'Draft' && activeItem.status !== 'Rejected'}
          />
        ) : null)}
      </Modal>

      <AlertDialog
        open={confirmSubmit}
        onClose={() => setConfirmSubmit(false)}
        onConfirm={() => submit.mutate()}
        loading={submit.isPending}
        tone="success"
        title={tr('Gửi toàn bộ lô nội dung cho Quản trị viên duyệt?')}
        description={trf('{0} bản nháp trong lô này sẽ được chuyển sang trạng thái Chờ duyệt.', { 0: draftCount })}
        confirmLabel={tr('Xác nhận gửi')}
        cancelLabel={tr('Quay lại')}
      />
    </div>
  );
}

export default function AuthorImportHistory() {
  const { tr, trf } = useLocale();
  const { user } = useAuth();
  const navigate = useNavigate();
  const userId = user?.userId ?? user?.id;
  const [params] = useSearchParams();
  const batchId = params.get('batchId');

  const history = useQuery({
    queryKey: ['author-import-batches', userId],
    queryFn: getAuthorImportBatches,
    retry: false,
  });

  const batchColumns = [
    {
      key: 'sourceFileName',
      header: tr('Tệp nguồn'),
      align: 'left',
      render: (batch) => (
        <div className="space-y-0.5">
          <p className="font-semibold text-rp-text">{batch.sourceFileName}</p>
          <p className="text-xs text-rp-text-muted">{formatVnDateTime(batch.savedAt)}</p>
        </div>
      ),
    },
    {
      key: 'itemCount',
      header: tr('Tổng mục'),
      align: 'center',
      compact: true,
      render: (batch) => <Badge tone="neutral" size="sm" icon={false}>{batch.itemCount}</Badge>,
    },
    {
      key: 'breakdown',
      header: tr('Tiến độ duyệt'),
      align: 'left',
      render: (batch) => (
        <div className="flex flex-wrap gap-1.5 text-xs">
          {batch.draftCount > 0 && <AdminStatusBadge status="Draft" label={`${tr('Nháp')}: ${batch.draftCount}`} tone="neutral" />}
          {batch.pendingCount > 0 && <AdminStatusBadge status="PendingReview" label={`${tr('Chờ duyệt')}: ${batch.pendingCount}`} tone="warning" />}
          {batch.approvedCount > 0 && <AdminStatusBadge status="Approved" label={`${tr('Đã duyệt')}: ${batch.approvedCount}`} tone="info" />}
          {batch.rejectedCount > 0 && <AdminStatusBadge status="Rejected" label={`${tr('Từ chối')}: ${batch.rejectedCount}`} tone="danger" />}
        </div>
      ),
    },
  ];

  return (
    <ContentAuthorShell pathname="/bulk-import/?view=history" breadcrumb={tr('Lịch sử nhập liệu')}>
      <PageContainer as="div" data-page="author-import-history" width="default" className="space-y-5">
        <AuthorPageHeaderCard
          feature="stats"
          eyebrow={tr('Lịch sử nhập dữ liệu')}
          title={tr('Lịch sử nhập liệu')}
          description={tr('Theo dõi các lô đã lưu bản nháp, chỉnh sửa dòng cần bổ sung và gửi Quản trị viên duyệt theo lô.')}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              {!batchId && history.isSuccess && (history.data || []).length > 0 && (
                <RefreshButton
                  onRefresh={() => history.refetch({ cancelRefetch: true })}
                  refreshing={history.isFetching && !history.isPending}
                  disabled={history.isPending}
                />
              )}
              {batchId && (
                <Link
                  to="?view=history"
                  className="rp-focus inline-flex h-10 items-center gap-1.5 rounded-rp-input border border-rp-line bg-white px-3.5 text-sm font-medium text-rp-text hover:border-rp-brand-border"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>{tr('Tất cả lô')}</span>
                </Link>
              )}
              <Link
                to="/bulk-import/"
                className="rp-focus inline-flex h-10 items-center gap-1.5 rounded-rp-input bg-rp-brand-strong px-4 text-sm font-semibold text-white hover:bg-rp-brand-deep"
              >
                <FileSpreadsheet className="h-4 w-4" />
                <span>{tr('Nhập dữ liệu mới')}</span>
              </Link>
            </div>
          }
        />

        {batchId ? (
          <BatchContents
            key={batchId}
            batchId={batchId}
            userId={userId}
            batch={history.data?.find((b) => b.batchId === batchId)}
          />
        ) : (
          <DataRefreshBoundary
            query={history}
            hasData={(history.data || []).length > 0}
            context="data"
            loadingLabel={tr('Đang tải các lô đã lưu')}
            errorTitle={tr('Chưa tải được lịch sử nhập liệu')}
          >
            {!history.data?.length ? (
              <ContextualEmptyState
                illustration="table"
                title={tr('Bạn chưa lưu lô dữ liệu nào')}
                description={tr('Tải tệp hoặc chọn gói giáo trình ở trang Nhập dữ liệu để kiểm tra và lưu thành lô bản nháp.')}
                action={
                  <Link
                    to="/bulk-import/"
                    className="rp-focus inline-flex h-10 items-center gap-1.5 rounded-rp-input bg-rp-brand-strong px-4 text-sm font-semibold text-white"
                  >
                    <FileSpreadsheet className="h-4 w-4" />
                    <span>{tr('Mở trang Nhập dữ liệu')}</span>
                  </Link>
                }
              />
            ) : (
              <DataPanel noPadding>
                <AdminDataTable
                  columns={batchColumns}
                  rows={history.data}
                  keyField="batchId"
                  rowActions={(batch) => (
                    <AdminRowActions>
                      <AdminIconAction
                        action="view"
                        label={trf('Mở lô ({0} mục)', { 0: batch.itemCount })}
                        onClick={() => navigate(`?view=history&batchId=${encodeURIComponent(batch.batchId)}`)}
                      />
                    </AdminRowActions>
                  )}
                />
              </DataPanel>
            )}
          </DataRefreshBoundary>
        )}
      </PageContainer>
    </ContentAuthorShell>
  );
}
