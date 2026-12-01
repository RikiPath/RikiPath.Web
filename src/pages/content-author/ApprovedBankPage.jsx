import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Plus, Volume2, X } from 'lucide-react';
import { ContentAuthorShell } from '@/layouts';
import {
  Badge,
  Button,
  ContextualEmptyState,
  ContextualErrorState,
  CustomSelect,
  DataRefreshBoundary,
  OverlayCard,
  PageContainer,
  SakuraLoader,
  UnifiedToolbar,
  useDebouncedValue,
} from '@/components/ui';
import {
  AdminDataTable,
  AdminIconAction,
  AdminRowActions,
  DetailModal,
} from '@/features/admin/components/AdminPrimitives.jsx';
import AuthorPageHeaderCard from '@/features/content-author/components/AuthorPageHeaderCard.jsx';
import {
  getSharedBankDetail,
  searchSharedBank,
} from '@/features/content-author/api/sharedBankApi.js';
import { useAuthorLookups } from '@/features/content-author/hooks/useAuthorLookups.js';
import { useLocale } from '@/locales/locale.js';

function DefaultBankDetail({ data, detailEndpoint }) {
  const { tr } = useLocale();
  if (!data) return null;

  const isKanji = detailEndpoint.includes('/kanji');
  const isGrammar = detailEndpoint.includes('/grammar');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {data.jlptLevelName && (
          <Badge tone="brand" size="sm" icon={false}>{data.jlptLevelName}</Badge>
        )}
        {data.partOfSpeech && (
          <Badge tone="neutral" size="sm" icon={false}>{data.partOfSpeech}</Badge>
        )}
        {isKanji && data.strokeCount ? (
          <Badge tone="info" size="sm" icon={false}>{data.strokeCount} {tr('nét')}</Badge>
        ) : null}
      </div>

      <OverlayCard>
        {isKanji ? (
          <div className="flex flex-wrap items-start gap-4">
            <div className="rp-jp flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border border-rp-brand-border bg-rp-brand-tint/40 text-4xl font-bold text-rp-brand-strong">
              {data.character}
            </div>
            <div className="min-w-0 flex-1 space-y-1.5 text-sm">
              <p className="text-base font-bold text-rp-text">{data.meaning}</p>
              {data.sinoVietnamese && (
                <p className="text-xs text-rp-text-2">
                  <strong>{tr('Âm Hán Việt')}:</strong> {data.sinoVietnamese}
                </p>
              )}
              {data.onYomi && (
                <p className="rp-jp text-xs text-rp-text-2">
                  <strong>{tr('Âm On')}:</strong> {data.onYomi}
                </p>
              )}
              {data.kunYomi && (
                <p className="rp-jp text-xs text-rp-text-2">
                  <strong>{tr('Âm Kun')}:</strong> {data.kunYomi}
                </p>
              )}
            </div>
          </div>
        ) : isGrammar ? (
          <div className="space-y-3">
            <div>
              <p className="text-xs font-semibold text-rp-brand-strong">{tr('Cấu trúc')}</p>
              <p className="rp-jp mt-1 text-lg font-bold text-rp-text">{data.structure || data.title}</p>
              {data.title && data.structure && data.title !== data.structure && (
                <p className="mt-1 text-sm text-rp-text-2">{data.title}</p>
              )}
            </div>
            {data.explanation && (
              <div className="border-t border-rp-line/70 pt-3">
                <p className="text-xs font-semibold text-rp-text-muted">{tr('Giải thích & cách dùng')}</p>
                <p className="mt-1.5 whitespace-pre-line text-sm leading-6 text-rp-text">{data.explanation}</p>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            <p className="rp-jp text-2xl font-bold text-rp-text">{data.word}</p>
            {data.reading && (
              <p className="rp-jp text-sm font-semibold text-rp-brand-strong">{data.reading}</p>
            )}
            <p className="text-sm leading-6 text-rp-text">{data.meaning}</p>
          </div>
        )}
      </OverlayCard>

      {data.exampleSentence && (
        <OverlayCard>
          <p className="text-xs font-semibold text-rp-text-muted">{tr('Câu ví dụ')}</p>
          <p className="rp-jp mt-1.5 text-sm font-medium text-rp-text">{data.exampleSentence}</p>
        </OverlayCard>
      )}

      {data.strokeOrderUrl && (
        <OverlayCard>
          <p className="mb-2 text-xs font-semibold text-rp-text-muted">{tr('Thứ tự nét viết')}</p>
          <img
            src={data.strokeOrderUrl}
            alt={data.character || ''}
            className="max-h-40 rounded-lg border border-rp-line bg-white object-contain p-2"
          />
        </OverlayCard>
      )}

      {data.audioUrl && (
        <OverlayCard>
          <div className="flex items-center gap-3">
            <Volume2 className="h-4 w-4 shrink-0 text-rp-brand-strong" />
            <audio controls src={data.audioUrl} className="h-8 w-full" />
          </div>
        </OverlayCard>
      )}
    </div>
  );
}

export default function ApprovedBankPage({
  pathname,
  page: pageName,
  breadcrumb,
  title,
  hint,
  feature = 'vocab',
  manualType = 'Vocabulary',
  endpoint,
  detailEndpoint,
  columns,
}) {
  const { tr } = useLocale();
  const navigate = useNavigate();
  const [keyword, setKeyword] = useState('');
  const debouncedKeyword = useDebouncedValue(keyword.trim(), 300);
  const [levelId, setLevelId] = useState('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [selectedRow, setSelectedRow] = useState(null);

  const { levels } = useAuthorLookups();

  const listQuery = useQuery({
    queryKey: ['approved-bank', endpoint, debouncedKeyword, levelId, page, pageSize],
    queryFn: () =>
      searchSharedBank(endpoint, {
        keyword: debouncedKeyword,
        jlptLevelId: levelId !== 'ALL' ? Number(levelId) : undefined,
        page,
        pageSize,
      }),
    placeholderData: (previous) => previous,
  });

  const resolvedDetailEndpoint =
    detailEndpoint || endpoint.replace(/\/search$/i, '');

  const detailQuery = useQuery({
    queryKey: ['approved-bank-detail', resolvedDetailEndpoint, selectedRow?.id],
    queryFn: () => getSharedBankDetail(resolvedDetailEndpoint, selectedRow.id),
    enabled: Boolean(selectedRow?.id),
    staleTime: 60_000,
  });

  const rows = listQuery.data?.items || [];
  const totalCount = listQuery.data?.totalCount ?? rows.length;
  const hasFilters = keyword.trim() !== '' || levelId !== 'ALL';
  const showToolbar = rows.length > 0 || (listQuery.isSuccess && (totalCount > 0 || hasFilters));

  const handleRefresh = () => listQuery.refetch({ cancelRefetch: true });
  const refreshing = listQuery.isFetching && !listQuery.isPending;

  const tableColumns = useMemo(
    () =>
      columns.map((col) => ({
        ...col,
        key: col.key,
        header: tr(col.label),
        render: col.render || ((row) => row[col.key] || '—'),
      })),
    [columns, tr],
  );

  const resetFilters = () => {
    setKeyword('');
    setLevelId('ALL');
    setPage(1);
  };

  return (
    <ContentAuthorShell pathname={pathname} breadcrumb={tr(breadcrumb)}>
      <PageContainer as="div" data-page={pageName} width="default" className="space-y-4 sm:space-y-5">
        <AuthorPageHeaderCard
          feature={feature}
          eyebrow="Kho học liệu đã xuất bản"
          title={title}
          badges={!listQuery.isPending ? <Badge tone="neutral" size="sm" icon={false}>{totalCount}</Badge> : null}
          description={hint}
          actions={
            <Button
              variant="primary"
              size="md"
              icon={Plus}
              onClick={() => navigate(`/content-manual/?type=${encodeURIComponent(manualType)}`)}
            >
              {tr('Soạn bổ sung')}
            </Button>
          }
        />

        {showToolbar && (
          <UnifiedToolbar
            search={{
              value: keyword,
              onChange: (e) => {
                setKeyword(e.target.value);
                setPage(1);
              },
              onClear: () => {
                setKeyword('');
                setPage(1);
              },
              placeholder: 'Tìm trong kho đã xuất bản…',
              ariaLabel: 'Tìm trong kho đã xuất bản',
            }}
            filters={
              <CustomSelect
                fitContent
                size="md"
                value={levelId}
                aria-label={tr('Cấp độ')}
                onChange={(val) => {
                  setLevelId(val);
                  setPage(1);
                }}
                options={[
                  { value: 'ALL', label: tr('Tất cả') },
                  ...levels.map((lvl) => ({
                    value: String(lvl.id),
                    label: lvl.code,
                  })),
                ]}
              />
            }
            actions={
              hasFilters ? (
                <Button variant="ghost" size="md" icon={X} onClick={resetFilters}>
                  {tr('Xóa bộ lọc')}
                </Button>
              ) : null
            }
            refresh={{
              onRefresh: handleRefresh,
              refreshing,
              disabled: listQuery.isPending,
            }}
          />
        )}

        <DataRefreshBoundary
          query={listQuery}
          hasData={rows.length > 0}
          context="lesson"
          loadingLabel={tr('Đang tải kho học liệu đã xuất bản…')}
          errorTitle={tr('Chưa tải được dữ liệu từ kho học liệu')}
        >
          {rows.length === 0 ? (
            <ContextualEmptyState
              variant={hasFilters ? 'search' : 'default'}
              illustration={hasFilters ? 'search' : 'book'}
              title={hasFilters ? tr('Không tìm thấy mục phù hợp') : tr('Chưa có học liệu nào được xuất bản')}
              description={
                hasFilters
                  ? tr('Thử thay đổi từ khóa hoặc chọn cấp độ khác.')
                  : tr('Các mục được Quản trị viên duyệt và xuất bản sẽ hiển thị tại đây.')
              }
              action={
                hasFilters ? (
                  <Button variant="outline" onClick={resetFilters}>{tr('Xóa bộ lọc')}</Button>
                ) : (
                  <Button
                    variant="primary"
                    icon={Plus}
                    onClick={() => navigate(`/content-manual/?type=${encodeURIComponent(manualType)}`)}
                  >
                    {tr('Soạn nội dung mới')}
                  </Button>
                )
              }
            />
          ) : (
            <AdminDataTable
              columns={tableColumns}
              rows={rows}
              keyField="id"
              page={page}
              pageSize={pageSize}
              total={totalCount}
              itemLabel="mục"
              onPageChange={setPage}
              onPageSizeChange={(nextSize) => {
                setPageSize(nextSize);
                setPage(1);
              }}
              onRowClick={(row) => setSelectedRow(row)}
              rowActions={(row) => (
                <AdminRowActions>
                  <AdminIconAction
                    kind="view"
                    tooltip="Xem chi tiết"
                    onClick={() => setSelectedRow(row)}
                  />
                </AdminRowActions>
              )}
            />
          )}
        </DataRefreshBoundary>

        <DetailModal
          open={Boolean(selectedRow)}
          onClose={() => setSelectedRow(null)}
          title={selectedRow ? `${tr('Chi tiết')}: ${selectedRow.word || selectedRow.character || selectedRow.title || selectedRow.structure || ''}` : ''}
          size="md"
        >
          {detailQuery.isPending ? (
            <SakuraLoader variant="section" context="lesson" delay={120} />
          ) : detailQuery.isError ? (
            <ContextualErrorState
              compact
              error={detailQuery.error}
              title={tr('Không tải được chi tiết mục này')}
              onRetry={() => detailQuery.refetch()}
            />
          ) : (
            <DefaultBankDetail
              data={detailQuery.data || selectedRow}
              detailEndpoint={resolvedDetailEndpoint}
            />
          )}
        </DetailModal>
      </PageContainer>
    </ContentAuthorShell>
  );
}
