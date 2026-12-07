import { useMemo } from 'react';
import { PenTool } from 'lucide-react';
import KanaAudioButton from './KanaAudioButton.jsx';
import { GOJUON_COLUMNS, getAllKanaVariants, getGojuonRows } from './kanaFamilies.js';
import {
  Button,
  ContextualErrorState,
  EmptyState,
  SakuraLoader,
  SearchInput,
  cx,
} from '@/components/ui';
import { IllustratedPageHeader } from '@/features/learner-ui';
import { useLocale } from '@/locales/locale.js';

function KanaTile({ item, onSelect, compact = false }) {
  const { trf } = useLocale();

  return (
    <div
      className={cx(
        'group relative flex flex-col items-center justify-between rounded-rp-card border border-rp-line bg-rp-surface text-center shadow-rp-xs transition-all hover:border-rp-brand-border hover:bg-rp-row-hover',
        compact ? 'p-1.5 sm:p-2.5' : 'p-2.5 sm:p-3',
      )}
    >
      <button
        type="button"
        onClick={() => onSelect(item)}
        aria-label={trf('Xem chi tiết và luyện viết {0} ({1})', { 0: item.character, 1: item.romaji })}
        className={cx(
          'rp-focus flex w-full flex-col items-center rounded-xl transition-colors',
          compact ? 'px-1 py-2 sm:px-2 sm:py-3' : 'px-2 py-3',
        )}
      >
        <span
          lang="ja"
          className={cx(
            'rp-kanji block font-medium leading-none text-rp-text',
            compact ? 'text-[24px] sm:text-[32px]' : 'text-[32px]',
          )}
        >
          {item.character}
        </span>
        <span className="mt-1.5 block text-[11px] font-semibold uppercase tracking-[0.04em] text-rp-text-muted sm:text-xs">
          {item.romaji}
        </span>
      </button>

      <div className="mt-0.5 flex justify-center">
        <KanaAudioButton audioUrl={item.audioUrl} character={item.character} compact />
      </div>
    </div>
  );
}

/**
 * Unified Hiragana / Katakana library view preserving the authentic 5-column Gojūon layout
 * (keeping empty spacer cells in Y/W/N rows). Search (including dakuten/handakuten) and the
 * Handwriting Search entry point sit in the page header row. Stroke practice is free and
 * unlimited, so the full table is always shown and nothing tracks practiced characters.
 */
export default function KanaLibraryView({
  script,
  kana,
  keyword,
  onKeywordChange,
  onResetFilters,
  onSelectChar,
  onOpenHandwritingSearch,
}) {
  const { tr, trf, locale } = useLocale();
  const isKata = script === 'katakana';
  const label = isKata ? 'Katakana' : 'Hiragana';
  const normalizedQuery = keyword.trim().toLowerCase();

  const queueByChar = useMemo(() => {
    const map = new Map();
    for (const row of kana.queue || []) {
      if (row?.character) map.set(row.character, row);
    }
    return map;
  }, [kana.queue]);

  const enrichKana = useMemo(
    () => (base) => {
      const apiRow = queueByChar.get(base.character);
      return {
        character: base.character,
        romaji: apiRow?.romaji || base.romaji,
        audioUrl: apiRow?.audioUrl || null,
        kanaCharacterId: apiRow?.kanaCharacterId ?? null,
        strokeCount: apiRow?.strokeCount ?? null,
      };
    },
    [queueByChar],
  );

  const gojuonRows = useMemo(() => getGojuonRows(script), [script]);

  const filteredFlatItems = useMemo(() => {
    if (!normalizedQuery) return [];
    return getAllKanaVariants(script)
      .map((entry) => enrichKana(entry))
      .filter(
        (item) =>
          item.character.includes(normalizedQuery) ||
          String(item.romaji || '').toLowerCase().includes(normalizedQuery),
      );
  }, [normalizedQuery, script, enrichKana]);

  const showCanonicalGrid = !normalizedQuery;

  return (
    <div className="space-y-4">
      <IllustratedPageHeader
        icon="kana"
        tone="sakura"
        compact
        eyebrow={tr('Thư viện tiếng Nhật')}
        title={locale === 'ja' ? `${label}の練習` : trf('Bảng chữ cái {0}', { 0: label })}
        description={
          isKata
            ? tr('Tra cứu bảng 5 cột Gojūon, nghe phát âm, xem nét viết và tìm kiếm bằng nét vẽ cho Katakana.')
            : tr('Tra cứu bảng 5 cột Gojūon, nghe phát âm, xem nét viết và tìm kiếm bằng nét vẽ cho Hiragana.')
        }
        actions={
          <>
            <SearchInput
              size="md"
              value={keyword}
              onChange={(e) => onKeywordChange(e.target.value)}
              onClear={() => onKeywordChange('')}
              placeholder="Tìm chữ, Romaji, tenten…"
              aria-label={tr('Tìm kiếm chữ Kana')}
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

      {kana.loading && !kana.queue.length && (
        <div className="flex min-h-[38vh] items-center justify-center">
          <SakuraLoader variant="section" context="writing" label={tr('Đang tải bảng Kana…')} delay={160} />
        </div>
      )}

      {!kana.loading && kana.rawError && !kana.queue.length && (
        <div className="mx-auto max-w-xl py-8">
          <ContextualErrorState
            error={kana.rawError}
            title={tr('Chưa tải được bảng Kana')}
            description={kana.error}
            onRetry={kana.reload}
            retrying={kana.retrying}
          />
        </div>
      )}

      {!kana.loading && !kana.rawError && !showCanonicalGrid && filteredFlatItems.length === 0 && (
        <EmptyState
          variant="card"
          illustration="kanji"
          title={tr('Không tìm thấy chữ Kana phù hợp.')}
          description={tr('Hãy thử nhập Romaji khác (ví dụ: ka, ga, shi, pa) hoặc xóa bộ lọc.')}
          className="mx-auto w-full max-w-xl"
          action={
            <Button type="button" variant="soft" size="md" onClick={onResetFilters}>
              {tr('Mở cả bảng Kana')}
            </Button>
          }
        />
      )}

      {!kana.loading && showCanonicalGrid && (
        <div className="space-y-2">
          {/* Canonical 5-column vowel header (a, i, u, e, o) */}
          <div className="grid grid-cols-5 gap-1.5 px-1 sm:gap-3" aria-hidden="true">
            {GOJUON_COLUMNS.map((vowel) => (
              <div
                key={vowel}
                className="text-center text-[11px] font-bold uppercase tracking-[0.14em] text-rp-text-muted"
              >
                {vowel}
              </div>
            ))}
          </div>

          <div className="space-y-1.5 sm:space-y-3">
            {gojuonRows.map((row) => (
              <div
                key={row.id}
                role="row"
                aria-label={tr(row.name)}
                className="grid grid-cols-5 gap-1.5 sm:gap-3"
              >
                {row.cells.map((cell, colIndex) => {
                  if (!cell) {
                    return <div key={`${row.id}-empty-${colIndex}`} aria-hidden="true" />;
                  }
                  const enriched = enrichKana(cell);
                  return (
                    <KanaTile
                      key={cell.character}
                      item={enriched}
                      compact
                      onSelect={onSelectChar}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      )}

      {!kana.loading && !showCanonicalGrid && filteredFlatItems.length > 0 && (
        <div style={{ '--rp-grid-min': '8.25rem' }} className="rp-fluid-grid-fill">
          {filteredFlatItems.map((item) => (
            <KanaTile
              key={item.character}
              item={item}
              onSelect={onSelectChar}
            />
          ))}
        </div>
      )}
    </div>
  );
}
