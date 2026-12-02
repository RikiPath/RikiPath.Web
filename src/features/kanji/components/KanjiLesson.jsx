import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, PenTool } from 'lucide-react';
import CharacterDetailCard from './CharacterDetailCard.jsx';
import KanjiDetailStudio from './KanjiDetailStudio.jsx';
import { filterKanjiCatalog } from '@/features/kanji/utils/kanjiLibrary.js';
import {
  Badge,
  Button,
  ContextualErrorState,
  CustomSelect,
  EmptyState,
  Pagination,
  RefreshingIndicator,
  SakuraLoader,
  SearchInput,
  Tabs,
  cx,
} from '@/components/ui';
import { IllustratedPageHeader, filterSupportedJlptLevels } from '@/features/learner-ui';
import { useLocale } from '@/locales/locale.js';

const PAGE_SIZE = 24;

/**
 * Unified Kanji Library & Detail workspace:
 * - Library: Full-width responsive grid, single-row toolbar (JLPT filter, status filter, search, Handwriting Search).
 * - Detail: Single white Main Content Card matching Page Header width (fixed split-pane and mobile drawer removed).
 */
export default function KanjiLesson({
  library,
  keyword = '',
  levelFilter = 'ALL',
  statusFilter = 'all',
  page = 1,
  selectedChar = '',
  onKeywordChange,
  onLevelChange,
  onStatusChange,
  onPageChange,
  onResetFilters,
  onSelectChar,
  onClearSelection,
  onOpenHandwritingSearch,
  onOpenPractice,
}) {
  const { tr, trf } = useLocale();
  const { items, summary, signedIn, loading, fetching, error, reload } = library;

  const filteredItems = useMemo(
    () => filterKanjiCatalog(items, { keyword, level: levelFilter, status: statusFilter }),
    [items, keyword, levelFilter, statusFilter],
  );

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedItems = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredItems.slice(start, start + PAGE_SIZE);
  }, [filteredItems, safePage]);

  const activeItem = useMemo(() => {
    if (!selectedChar || !items.length) return null;
    return items.find((row) => row.character === selectedChar) || null;
  }, [selectedChar, items]);

  const detailNavList = useMemo(() => {
    if (!activeItem) return [];
    const inFiltered = filteredItems.some((row) => row.character === activeItem.character);
    return (inFiltered ? filteredItems : items).map((row) => row.character);
  }, [activeItem, filteredItems, items]);

  const detailIndex = activeItem ? detailNavList.findIndex((c) => c === activeItem.character) : -1;
  const hasPrev = detailIndex > 0;
  const hasNext = detailIndex >= 0 && detailIndex < detailNavList.length - 1;

  const hasFilters = Boolean(keyword.trim()) || levelFilter !== 'ALL' || statusFilter !== 'all';

  const jlptTabs = useMemo(
    () => [
      { value: 'ALL', label: 'Tất cả' },
      ...filterSupportedJlptLevels(summary.levels).map((lvl) => ({
        value: lvl.code,
        label: lvl.code,
      })),
    ],
    [summary.levels],
  );

  const statusOptions = useMemo(
    () => [
      { value: 'all', label: 'Tất cả trạng thái' },
      { value: 'practiced', label: 'Đã luyện' },
      { value: 'unpracticed', label: 'Chưa luyện' },
      ...(summary.dueCount > 0 ? [{ value: 'due', label: 'Cần ôn viết' }] : []),
    ],
    [summary.dueCount],
  );

  // Detail mode when `?char=...` is active in URL
  if (selectedChar) {
    return (
      <div className="space-y-4">
        <IllustratedPageHeader
          icon="kanji"
          tone="lavender"
          compact
          eyebrow={tr('Thư viện tiếng Nhật')}
          title={
            activeItem
              ? trf('Chi tiết Hán tự · {0}', { 0: activeItem.character })
              : tr('Hán tự Kanji')
          }
          description={
            activeItem
              ? [activeItem.sinoVietnamese, activeItem.meaning].filter(Boolean).join(' · ')
              : tr('Tra cứu nghĩa, âm On/Kun, thứ tự nét, từ ví dụ và luyện viết Hán tự JLPT N5–N2.')
          }
        />

        {loading && !items.length && (
          <div className="flex min-h-[38vh] items-center justify-center">
            <SakuraLoader variant="section" context="writing" label={tr('Đang tải thư viện Kanji…')} delay={160} />
          </div>
        )}

        {!loading && error && !items.length && (
          <div className="mx-auto max-w-xl py-8">
            <ContextualErrorState
              error={error}
              title={tr('Chưa tải được thư viện Kanji')}
              onRetry={reload}
              retrying={fetching}
            />
          </div>
        )}

        {!loading && items.length > 0 && !activeItem && (
          <CharacterDetailCard backLabel="Quay lại thư viện Kanji" onBack={onClearSelection}>
            <EmptyState
              variant="inline"
              illustration="search"
              title={trf('Không tìm thấy chữ {0} trong thư viện Kanji', { 0: selectedChar })}
              description={tr('Bạn có thể quay lại thư viện để tìm kiếm hoặc chọn chữ khác.')}
              action={
                <Button type="button" variant="primary" size="sm" onClick={onClearSelection}>
                  {tr('Quay lại thư viện Kanji')}
                </Button>
              }
            />
          </CharacterDetailCard>
        )}

        {activeItem && (
          <KanjiDetailStudio
            key={activeItem.kanjiId}
            item={activeItem}
            signedIn={signedIn}
            onBack={onClearSelection}
            hasPrev={hasPrev}
            hasNext={hasNext}
            onPrev={() => hasPrev && onSelectChar(detailNavList[detailIndex - 1], { replace: true })}
            onNext={() => hasNext && onSelectChar(detailNavList[detailIndex + 1], { replace: true })}
            positionLabel={detailIndex >= 0 ? `${detailIndex + 1} / ${detailNavList.length}` : undefined}
            onOpenPractice={(mode) => onOpenPractice?.(activeItem, mode)}
          />
        )}
      </div>
    );
  }

  // Library grid view
  return (
    <div className="space-y-4">
      <IllustratedPageHeader
        icon="kanji"
        tone="lavender"
        compact
        eyebrow={tr('Thư viện tiếng Nhật')}
        title={tr('Hán tự Kanji')}
        description={tr('Tra cứu nghĩa, âm On/Kun, thứ tự nét, từ ví dụ và luyện viết Hán tự JLPT N5–N2.')}
      />

      {loading && !items.length && (
        <div className="flex min-h-[38vh] items-center justify-center">
          <SakuraLoader variant="section" context="writing" label={tr('Đang tải thư viện Kanji…')} delay={160} />
        </div>
      )}

      {!loading && error && !items.length && (
        <div className="mx-auto max-w-xl py-8">
          <ContextualErrorState
            error={error}
            title={tr('Chưa tải được thư viện Kanji')}
            onRetry={reload}
            retrying={fetching}
          />
        </div>
      )}

      {!loading && !error && !items.length && (
        <EmptyState
          variant="card"
          illustration="kanji"
          className="mx-auto w-full max-w-xl"
          title={tr('Thư viện Kanji hiện chưa có dữ liệu')}
          description={tr('Nội dung Hán tự N5–N2 sẽ hiển thị tại đây ngay khi được xuất bản.')}
        />
      )}

      {!loading && items.length > 0 && (
        <div className="space-y-4">
          {/* Unified single-row toolbar */}
          <div className="rounded-rp-card border border-rp-line bg-rp-surface px-3.5 py-3 shadow-rp-xs">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <Tabs
                  variant="pill"
                  size="md"
                  label={tr('Lọc cấp độ JLPT')}
                  value={levelFilter}
                  onChange={onLevelChange}
                  tabs={jlptTabs}
                />
                <CustomSelect
                  size="md"
                  fitContent
                  aria-label={tr('Trạng thái luyện tập')}
                  value={statusFilter}
                  onChange={(val) => onStatusChange(String(val))}
                  options={statusOptions}
                />
              </div>

              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 sm:flex-initial sm:justify-end">
                <SearchInput
                  size="md"
                  value={keyword}
                  onChange={(e) => onKeywordChange(e.target.value)}
                  onClear={() => onKeywordChange('')}
                  placeholder="Tìm Kanji, Hán Việt, nghĩa…"
                  aria-label={tr('Tìm kiếm chữ Kanji')}
                  className="w-full sm:w-[220px]"
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  icon={PenTool}
                  onClick={onOpenHandwritingSearch}
                >
                  {tr('Tìm bằng nét vẽ')}
                </Button>
                {hasFilters && (
                  <Button type="button" variant="ghost" size="md" onClick={onResetFilters}>
                    {tr('Xóa bộ lọc')}
                  </Button>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 text-xs text-rp-text-muted">
            <span>
              {trf('Hiển thị {0} / {1} chữ Kanji', { 0: filteredItems.length, 1: summary.total })}
              {' · '}
              {trf('Đã luyện {0}/{1}', { 0: summary.practiced, 1: summary.total })}
            </span>
            <RefreshingIndicator active={fetching && !loading} delay={60} />
          </div>

          {filteredItems.length === 0 ? (
            <div className="flex justify-center py-6">
              <EmptyState
                variant="card"
                illustration="search"
                className="mx-auto w-full max-w-xl"
                title={
                  levelFilter !== 'ALL' && !keyword.trim() && statusFilter === 'all'
                    ? trf('Chưa có chữ Kanji {0} trong thư viện', { 0: levelFilter })
                    : tr('Không tìm thấy chữ Kanji phù hợp.')
                }
                description={tr('Hãy thử từ khóa khác hoặc chuyển về Tất cả để duyệt toàn bộ thư viện.')}
                action={
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <Button variant="soft" size="sm" onClick={onResetFilters}>
                      {tr('Xem tất cả Kanji')}
                    </Button>
                    {statusFilter === 'due' && (
                      <Button as={Link} to="/daily-srs/" variant="secondary" size="sm">
                        {tr('Ôn tập SRS')}
                      </Button>
                    )}
                  </div>
                }
              />
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                {pagedItems.map((row) => {
                  const primaryLevel = row.jlptLevels[0];
                  return (
                    <button
                      key={row.kanjiId}
                      type="button"
                      onClick={() => onSelectChar(row.character)}
                      className={cx(
                        'rp-focus group flex flex-col justify-between rounded-rp-card border p-3.5 text-left shadow-rp-xs transition-all hover:border-rp-brand-border hover:bg-rp-row-hover',
                        row.mastered
                          ? 'border-rp-success-line bg-rp-success-bg/45'
                          : 'border-rp-line bg-rp-surface',
                      )}
                    >
                      <div className="flex w-full items-center justify-between gap-1">
                        {primaryLevel ? (
                          <Badge tone="neutral" icon={false} size="sm">
                            {primaryLevel}
                          </Badge>
                        ) : (
                          <span />
                        )}
                        {row.mastered ? (
                          <CheckCircle2
                            aria-label={tr('Đã thành thạo')}
                            className="h-4 w-4 shrink-0 text-rp-success"
                          />
                        ) : row.writingScore != null ? (
                          <span className="text-[11px] font-semibold tabular-nums text-rp-brand-strong">
                            {row.writingScore}%
                          </span>
                        ) : row.isDueForWriting ? (
                          <span className="h-2 w-2 rounded-full bg-rp-warning" title={tr('Cần ôn viết')} />
                        ) : null}
                      </div>

                      <div className="my-3 text-center">
                        <span lang="ja" className="rp-kanji block text-[38px] font-medium leading-none text-rp-text">
                          {row.character}
                        </span>
                      </div>

                      <div className="min-w-0 space-y-0.5 text-center">
                        {row.sinoVietnamese && (
                          <p className="truncate text-[11px] font-bold uppercase tracking-[0.06em] text-rp-brand-strong">
                            {row.sinoVietnamese}
                          </p>
                        )}
                        <p className="truncate text-xs text-rp-text-2">
                          {row.meaning || row.onYomi || row.kunYomi || tr('Hán tự')}
                        </p>
                        <p className="text-[11px] text-rp-text-muted">
                          {row.strokeCount ? `${row.strokeCount} ${tr('nét')}` : '—'}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {totalPages > 1 && (
                <Pagination
                  currentPage={safePage}
                  totalPages={totalPages}
                  pageSize={PAGE_SIZE}
                  totalItems={filteredItems.length}
                  showPageSize={false}
                  itemLabel="chữ"
                  onPageChange={onPageChange}
                  className="rounded-rp-card border border-rp-line shadow-rp-xs"
                />
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
