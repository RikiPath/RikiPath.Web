import { CheckCircle2, PenLine, PlayCircle, ShieldCheck } from 'lucide-react';
import CharacterDetailCard from './CharacterDetailCard.jsx';
import KanaAudioButton from './KanaAudioButton.jsx';
import { getKanaMeta, kanaFamily } from './kanaFamilies.js';
import kanaStrokes from '@/data/kanaStrokes.json';
import { playKanaAudio } from '@/features/kanji/utils/kanaAudio.js';
import { hasKanaStrokeData } from '@/features/kanji/utils/kanaCharData.js';
import { Badge, Button, cx } from '@/components/ui';
import { IllustratedPageHeader } from '@/features/learner-ui';
import { useLocale } from '@/locales/locale.js';

/**
 * Unified Hiragana / Katakana Character Detail view rendered inside the single white Main Content Card
 * matching Header width. Displays Romaji, stroke count, pronunciation, actions for Shared Practice Modal
 * (Guide / Practice / Test), and only the variant groups that actually exist for this character.
 */
export default function KanaDetailView({
  script,
  character,
  item,
  navList = [],
  onBack,
  onSelectChar,
  onOpenPractice,
}) {
  const { tr, trf, locale } = useLocale();
  const isKata = script === 'katakana';
  const label = isKata ? 'Katakana' : 'Hiragana';
  const meta = getKanaMeta(character);
  const romaji = item?.romaji || meta?.romaji || '';
  const family = kanaFamily(character, script);
  const strokesCount = kanaStrokes[character]?.length || item?.strokeCount || 0;
  const canPractice = hasKanaStrokeData(character);
  const practiced = Boolean(item?.practiced);

  const navIndex = navList.findIndex((entry) => entry === character);
  const hasPrev = navIndex > 0;
  const hasNext = navIndex >= 0 && navIndex < navList.length - 1;

  const handleTileClick = (tile, clickable) => {
    if (!clickable) {
      playKanaAudio(null, tile.kana);
      return;
    }
    onSelectChar?.(tile.kana);
  };

  return (
    <div className="space-y-4">
      <IllustratedPageHeader
        icon="kana"
        tone="sakura"
        compact
        eyebrow={tr('Thư viện tiếng Nhật')}
        title={locale === 'ja' ? `${label}の詳細 · ${character}` : trf('Chi tiết {0} · {1}', { 0: label, 1: character })}
        description={family?.name ? `${tr(family.name)} · / ${romaji} /` : `/ ${romaji} /`}
      />

      <CharacterDetailCard
        backLabel={isKata ? 'Quay lại bảng Katakana' : 'Quay lại bảng Hiragana'}
        onBack={onBack}
        hasPrev={hasPrev}
        hasNext={hasNext}
        onPrev={() => hasPrev && onSelectChar(navList[navIndex - 1])}
        onNext={() => hasNext && onSelectChar(navList[navIndex + 1])}
        positionLabel={navIndex >= 0 ? `${navIndex + 1} / ${navList.length}` : undefined}
      >
        {/* Hero specimen + metadata + practice controls */}
        <div className="grid gap-6 md:grid-cols-[200px_1fr] md:items-center">
          <div className="mx-auto flex w-full max-w-[200px] flex-col items-center gap-3">
            <div className="flex h-36 w-36 items-center justify-center rounded-rp-card border border-rp-brand-border bg-rp-brand-tint/45 shadow-rp-xs sm:h-40 sm:w-40">
              <span lang="ja" className="rp-kanji text-[80px] font-medium leading-none text-rp-text">
                {character}
              </span>
            </div>
            <KanaAudioButton audioUrl={item?.audioUrl} character={character} />
          </div>

          <div className="min-w-0 space-y-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="brand" icon={false} size="sm">
                  {label}
                </Badge>
                {strokesCount > 0 && (
                  <Badge tone="neutral" icon={false} size="sm">
                    {strokesCount} {tr('nét')}
                  </Badge>
                )}
                {meta?.variantType === 'tenten' && (
                  <Badge tone="neutral" icon={false} size="sm">
                    {tr('Âm đục (Dakuten)')}
                  </Badge>
                )}
                {meta?.variantType === 'maru' && (
                  <Badge tone="neutral" icon={false} size="sm">
                    {tr('Âm bán đục (Handakuten)')}
                  </Badge>
                )}
                {practiced && (
                  <Badge tone="success" icon={CheckCircle2} size="sm">
                    {tr('Đã luyện')}
                  </Badge>
                )}
              </div>

              <div className="flex flex-wrap items-baseline gap-3 pt-1">
                <h2 className="text-2xl font-extrabold tracking-tight text-rp-text sm:text-[28px]">
                  {romaji ? `/${romaji}/` : character}
                </h2>
                {family?.name && (
                  <span className="text-sm font-medium text-rp-text-muted">
                    {tr(family.name)}
                  </span>
                )}
              </div>

              <p className="text-[13px] leading-5 text-rp-text-2">
                {tr('Nghe phát âm chuẩn, xem thứ tự từng nét hoặc mở hộp thoại thực hành viết tương tác.')}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                type="button"
                variant="primary"
                icon={PenLine}
                disabled={!canPractice}
                onClick={() => onOpenPractice('practice')}
              >
                {tr('Luyện viết')}
              </Button>
              <Button
                type="button"
                variant="secondary"
                icon={PlayCircle}
                disabled={!canPractice}
                onClick={() => onOpenPractice('guide')}
              >
                {tr('Hướng dẫn nét viết')}
              </Button>
              <Button
                type="button"
                variant="secondary"
                icon={ShieldCheck}
                disabled={!canPractice}
                onClick={() => onOpenPractice('test')}
              >
                {tr('Kiểm tra')}
              </Button>
            </div>
          </div>
        </div>

        {/* Related forms (only sections relevant to this character row) */}
        {family && (
          <div className="space-y-5 border-t border-rp-line pt-6">
            {family.sections.map((section) => (
              <section key={section.title} className="space-y-2.5">
                <div className="flex flex-wrap items-baseline gap-2">
                  <h3 className="text-sm font-bold text-rp-text">{tr(section.title)}</h3>
                  {section.hint && (
                    <span className="text-xs text-rp-text-muted">{tr(section.hint)}</span>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  {section.items.map((tile) => {
                    const current = tile.kana === character;
                    return (
                      <button
                        key={`${section.title}-${tile.kana}`}
                        type="button"
                        onClick={() => handleTileClick(tile, section.clickable)}
                        aria-label={
                          section.clickable
                            ? trf('Xem chi tiết chữ {0} ({1})', { 0: tile.kana, 1: tile.romaji })
                            : trf('Nghe phát âm {0} ({1})', { 0: tile.kana, 1: tile.romaji })
                        }
                        className={cx(
                          'rp-focus flex h-[74px] min-w-[74px] flex-col items-center justify-center rounded-rp-card border px-3 transition-colors',
                          current
                            ? 'border-rp-brand-strong bg-rp-brand-tint text-rp-brand-strong ring-2 ring-rp-brand/20'
                            : 'border-rp-line bg-rp-surface-subtle text-rp-text hover:border-rp-brand-border hover:bg-white',
                        )}
                      >
                        <span lang="ja" className="rp-kanji text-[26px] font-medium leading-none">
                          {tile.kana}
                        </span>
                        <span className={cx('mt-1 text-[11px] font-medium', current ? 'text-rp-brand-strong' : 'text-rp-text-muted')}>
                          {tile.romaji}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}

            {family.sections.length === 1 && (
              <p className="text-[13px] text-rp-text-muted">
                {tr('Nhóm chữ này không có biến thể âm đục (tenten), âm bán đục (maru) hay âm ghép.')}
              </p>
            )}
          </div>
        )}
      </CharacterDetailCard>
    </div>
  );
}
