import { useMemo, useState } from 'react';
import { BookOpenCheck, PenTool } from 'lucide-react';
import CharacterDetailCard from './CharacterDetailCard.jsx';
import KanjiCompoundQuizModal from './KanjiCompoundQuizModal.jsx';
import KanjiDetailStudio from './KanjiDetailStudio.jsx';
import { filterKanjiCatalog } from '@/features/kanji/utils/kanjiLibrary.js';
import {
  Badge,
  Button,
  Card,
  ContextualErrorState,
  CustomSelect,
  EmptyState,
  FilterChip,
  Pagination,
  RefreshingIndicator,
  SakuraLoader,
  SearchInput,
  Tabs,
} from '@/components/ui';
import { IllustratedPageHeader } from '@/features/learner-ui';
import { useLocale } from '@/locales/locale.js';

const PAGE_SIZE = 24;

/**
 * Unified Kanji Library & Detail workspace:
 * - Library: Full-width responsive grid. Search + Handwriting Search sit in the page header row; the JLPT
 *   filter shares a row with the result count. Stroke practice is free and unlimited, so nothing tracks
 *   practiced or mastered characters.
 * - Detail: Single white Main Content Card matching Page Header width (fixed split-pane and mobile drawer removed).
 */
export default function KanjiLesson({
  library,
  assessmentSummary = null,
  certFilter = null,
  allCertLevels = [],
  keyword = '',
  levelFilter = 'ALL',
  page = 1,
  selectedChar = '',
  onCertChange,
  onKeywordChange,
  onLevelChange,
  onPageChange,
  onResetFilters,
  onSelectChar,
  onClearSelection,
  onOpenHandwritingSearch,
  onOpenPractice,
  onOpenReadingAssessment,
}) {
  const { tr, trf } = useLocale();
  const { items, summary, signedIn, loading, fetching, error, reload } = library;
  const [practiceOnly, setPracticeOnly] = useState(false);
  const [compoundQuizOpen, setCompoundQuizOpen] = useState(false);

  const assessmentByKanjiId = useMemo(() => {
    const map = new Map();
    for (const entry of assessmentSummary?.items || []) {
      map.set(entry.kanjiId, entry);
    }
    return map;
  }, [assessmentSummary]);

  const needsPracticeCount = useMemo(
    () => (assessmentSummary?.items || []).filter((entry) => entry.needsPractice).length,
    [assessmentSummary],
  );

  const activeCert = certFilter?.activeCert || null;
  const activeCertKey = certFilter?.activeCertKey || 'ALL';
  const activeCertLevelCodes = useMemo(() => {
    if (activeCert) {
      return (certFilter?.levels || []).map((lvl) => String(lvl.code || lvl.name || '').trim()).filter(Boolean);
    }
    return null;
  }, [activeCert, certFilter?.levels]);

  const activeCertLevelSetUpper = useMemo(
    () => (activeCertLevelCodes ? new Set(activeCertLevelCodes.map((c) => c.toUpperCase())) : null),
    [activeCertLevelCodes],
  );

  const filteredItems = useMemo(() => {
    const base = filterKanjiCatalog(items, {
      keyword,
      level: levelFilter,
      allowedLevelCodes: activeCertLevelCodes,
    });
    if (!practiceOnly) return base;
    return base.filter((row) => assessmentByKanjiId.get(row.kanjiId)?.needsPractice);
  }, [items, keyword, levelFilter, activeCertLevelCodes, practiceOnly, assessmentByKanjiId]);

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

  const hasFilters = Boolean(keyword.trim()) || levelFilter !== 'ALL' || practiceOnly;

  const levelTabs = useMemo(() => {
    const sourceLevels = activeCert
      ? (certFilter?.levels || []).map((lvl) => String(lvl.code || lvl.name || '').trim()).filter(Boolean)
      : allCertLevels.length > 0
        ? allCertLevels.map((lvl) => String(lvl.code || lvl.name || '').trim()).filter(Boolean)
        : summary.levels.map((lvl) => lvl.code);
    return [
      { value: 'ALL', label: 'Tất cả' },
      ...sourceLevels.map((code) => ({ value: code, label: code })),
    ];
  }, [activeCert, certFilter?.levels, allCertLevels, summary.levels]);

  const certHeadingSubtitle = activeCert
    ? trf('Tra cứu nghĩa, âm On/Kun, thứ tự nét, từ vựng theo cấp độ và luyện viết Hán tự chứng chỉ {0}.', { 0: activeCert.name })
    : tr('Tra cứu nghĩa, âm On/Kun, thứ tự nét, từ vựng theo cấp độ và luyện viết Hán tự (JLPT, Kanken, JSST).');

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
              : certHeadingSubtitle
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
            assessment={assessmentByKanjiId.get(activeItem.kanjiId) || null}
            activeCert={activeCert}
            activeCertLevelCodes={activeCertLevelCodes}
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
        title={activeCert ? trf('Hán tự Kanji · {0}', { 0: activeCert.name }) : tr('Hán tự Kanji')}
        description={certHeadingSubtitle}
        actions={
          <>
            <Button
              type="button"
              variant="secondary"
              size="md"
              icon={BookOpenCheck}
              disabled={!signedIn || loading || !items.length}
              onClick={() => onOpenReadingAssessment?.(filterKanjiCatalog(items, { level: levelFilter, allowedLevelCodes: activeCertLevelCodes }))}
            >
              {tr('Đánh giá cách đọc')}
            </Button>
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
          </>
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
          {signedIn && assessmentSummary && (
            <Card className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-sm font-bold text-rp-text">{tr('Đánh giá năng lực Kanji trong quá trình học')}</p>
                  <p className="text-xs text-rp-text-muted">
                    {assessmentSummary.recommendedPracticeSummary
                      ? tr(assessmentSummary.recommendedPracticeSummary)
                      : tr('Điểm viết nét, đọc On/Kun, đọc từ ghép và phát âm được tổng hợp riêng theo từng kỹ năng con của Kanji để bạn tự luyện thêm chữ yếu.')}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    icon={BookOpenCheck}
                    onClick={() => setCompoundQuizOpen(true)}
                  >
                    {tr('Luyện đọc ghép từ')}
                  </Button>
                  {needsPracticeCount > 0 && (
                    <Button
                      type="button"
                      variant={practiceOnly ? 'primary' : 'soft'}
                      size="sm"
                      onClick={() => {
                        setPracticeOnly((prev) => !prev);
                        onPageChange?.(1);
                      }}
                    >
                      {practiceOnly
                        ? tr('Hiện tất cả Kanji')
                        : trf('Luyện thêm {0} chữ cần ôn', { 0: needsPracticeCount })}
                    </Button>
                  )}
                </div>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
                <div className="rounded-rp-input border border-rp-line/80 bg-rp-surface-subtle px-3 py-2">
                  <dt className="text-xs text-rp-text-muted">{tr('Điểm viết trung bình')}</dt>
                  <dd className="mt-0.5 text-base font-bold tabular-nums text-rp-text">
                    {assessmentSummary.averageWritingScore != null ? `${assessmentSummary.averageWritingScore}%` : '—'}
                    <span className="ml-1.5 text-xs font-normal text-rp-text-muted">
                      ({trf('{0} chữ', { 0: assessmentSummary.assessedWritingCount || 0 })})
                    </span>
                  </dd>
                </div>
                <div className="rounded-rp-input border border-rp-line/80 bg-rp-surface-subtle px-3 py-2">
                  <dt className="text-xs text-rp-text-muted">{tr('Đọc âm On/Kun')}</dt>
                  <dd className="mt-0.5 text-base font-bold tabular-nums text-rp-text">
                    {assessmentSummary.readingAccuracyPercent != null ? `${assessmentSummary.readingAccuracyPercent}%` : '—'}
                    <span className="ml-1.5 text-xs font-normal text-rp-text-muted">
                      ({trf('{0} chữ', { 0: assessmentSummary.assessedReadingCount || 0 })})
                    </span>
                  </dd>
                </div>
                <div className="rounded-rp-input border border-rp-line/80 bg-rp-surface-subtle px-3 py-2">
                  <dt className="text-xs text-rp-text-muted">{tr('Đọc từ ghép')}</dt>
                  <dd className="mt-0.5 text-base font-bold tabular-nums text-rp-text">
                    {assessmentSummary.compoundReadingAccuracyPercent != null ? `${assessmentSummary.compoundReadingAccuracyPercent}%` : '—'}
                    <span className="ml-1.5 text-xs font-normal text-rp-text-muted">
                      ({trf('{0} chữ', { 0: assessmentSummary.assessedCompoundReadingCount || 0 })})
                    </span>
                  </dd>
                </div>
                <div className="rounded-rp-input border border-rp-line/80 bg-rp-surface-subtle px-3 py-2">
                  <dt className="text-xs text-rp-text-muted">{tr('Phát âm Kanji')}</dt>
                  <dd className="mt-0.5 text-base font-bold tabular-nums text-rp-text">
                    {assessmentSummary.pronunciationAccuracyPercent != null ? `${assessmentSummary.pronunciationAccuracyPercent}%` : '—'}
                    <span className="ml-1.5 text-xs font-normal text-rp-text-muted">
                      ({trf('{0} chữ', { 0: assessmentSummary.assessedPronunciationCount || 0 })})
                    </span>
                  </dd>
                </div>
                <div className="rounded-rp-input border border-rp-line/80 bg-rp-surface-subtle px-3 py-2">
                  <dt className="text-xs text-rp-text-muted">{tr('Chữ yếu / cần ôn')}</dt>
                  <dd className="mt-0.5 text-base font-bold tabular-nums text-rp-warning">
                    {needsPracticeCount}
                  </dd>
                </div>
                <div className="rounded-rp-input border border-rp-line/80 bg-rp-surface-subtle px-3 py-2">
                  <dt className="text-xs text-rp-text-muted">{tr('Đã nắm vững')}</dt>
                  <dd className="mt-0.5 text-base font-bold tabular-nums text-rp-success">
                    {assessmentSummary.masteredCount || 0}
                  </dd>
                </div>
              </dl>
            </Card>
          )}

          {/* Certificate + Level filter + result count */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              {certFilter?.certificateOptions?.length > 1 && (
                <div className="w-48">
                  <CustomSelect
                    size="sm"
                    aria-label={tr('Chọn chứng chỉ')}
                    value={activeCertKey}
                    onChange={(val) => onCertChange?.(val)}
                    options={certFilter.certificateOptions}
                  />
                </div>
              )}
              <Tabs
                variant="pill"
                size="md"
                label={tr('Lọc theo cấp độ')}
                value={levelFilter}
                onChange={onLevelChange}
                tabs={levelTabs}
              />
              {signedIn && needsPracticeCount > 0 && (
                <FilterChip
                  selected={practiceOnly}
                  onClick={() => {
                    setPracticeOnly((prev) => !prev);
                    onPageChange?.(1);
                  }}
                >
                  {trf('Cần luyện thêm ({0})', { 0: needsPracticeCount })}
                </FilterChip>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-rp-text-muted">
              <RefreshingIndicator active={fetching && !loading} delay={60} />
              <span>{trf('Hiển thị {0} / {1} chữ Kanji', { 0: filteredItems.length, 1: summary.total })}</span>
              {hasFilters && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setPracticeOnly(false);
                    onResetFilters?.();
                  }}
                >
                  {tr('Xóa bộ lọc')}
                </Button>
              )}
            </div>
          </div>

          {filteredItems.length === 0 ? (
            <div className="flex justify-center py-6">
              <EmptyState
                variant="card"
                illustration="search"
                className="mx-auto w-full max-w-xl"
                title={
                  levelFilter !== 'ALL' && !keyword.trim()
                    ? trf('Chưa có chữ Kanji {0} trong thư viện', { 0: levelFilter })
                    : tr('Không tìm thấy chữ Kanji phù hợp.')
                }
                description={tr('Hãy thử từ khóa khác hoặc chuyển về Tất cả để duyệt toàn bộ thư viện.')}
                action={
                  <Button
                    variant="soft"
                    size="sm"
                    onClick={() => {
                      setPracticeOnly(false);
                      onResetFilters?.();
                    }}
                  >
                    {tr('Xem tất cả Kanji')}
                  </Button>
                }
              />
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                {pagedItems.map((row) => {
                  const allRowLevels = row.jlptLevels || [];
                  const scopedLevels = activeCertLevelSetUpper
                    ? allRowLevels.filter((lvl) => activeCertLevelSetUpper.has(lvl.toUpperCase()))
                    : allRowLevels;
                  const displayLevels = (scopedLevels.length > 0 ? scopedLevels : allRowLevels).slice(0, 4);
                  const hiddenCount = Math.max(0, (scopedLevels.length > 0 ? scopedLevels : allRowLevels).length - displayLevels.length);
                  const itemAssessment = assessmentByKanjiId.get(row.kanjiId);
                  return (
                    <button
                      key={row.kanjiId}
                      type="button"
                      onClick={() => onSelectChar(row.character)}
                      className="rp-focus group flex flex-col justify-between rounded-rp-card border border-rp-line bg-rp-surface p-3.5 text-left shadow-rp-xs transition-all hover:border-rp-brand-border hover:bg-rp-row-hover"
                    >
                      <div className="flex w-full items-start justify-between gap-1">
                        <div className="flex flex-wrap items-center gap-1">
                          {displayLevels.length > 0 ? (
                            <>
                              {displayLevels.map((lvl) => (
                                <Badge
                                  key={lvl}
                                  tone={levelFilter !== 'ALL' && levelFilter.toUpperCase() === lvl.toUpperCase() ? 'brand' : 'neutral'}
                                  icon={false}
                                  size="sm"
                                >
                                  {lvl}
                                </Badge>
                              ))}
                              {hiddenCount > 0 && (
                                <Badge tone="neutral" icon={false} size="sm">+{hiddenCount}</Badge>
                              )}
                            </>
                          ) : (
                            <span />
                          )}
                        </div>
                        {itemAssessment?.needsPractice ? (
                          <Badge tone="warning" icon={false} size="sm">
                            {tr('Cần ôn')}
                          </Badge>
                        ) : itemAssessment?.status === 'Mastered' ? (
                          <Badge tone="success" icon={false} size="sm">
                            {tr('Vững')}
                          </Badge>
                        ) : itemAssessment?.writingScore != null ? (
                          <Badge tone="brand" icon={false} size="sm">
                            {itemAssessment.writingScore}%
                          </Badge>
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

      <KanjiCompoundQuizModal
        open={compoundQuizOpen}
        onClose={() => setCompoundQuizOpen(false)}
        levelCode={levelFilter}
      />
    </div>
  );
}
