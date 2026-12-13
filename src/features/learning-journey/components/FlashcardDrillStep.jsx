import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Eye, RotateCcw, Volume2 } from 'lucide-react';
import { Button, cx } from '@/components/ui';
import { playKanaAudio } from '@/features/kanji/utils/kanaAudio.js';
import { playCorrectSound } from '../utils/soundEffects.js';
import { useLocale } from '@/locales/locale.js';

/**
 * Active-recall 3D flip flashcard drill reusing RikiPath's 3D flip card pattern and kanaAudio helper.
 * One pass, never stuck: every answer moves straight to the next card.
 * - "Chưa nhớ" hands the card to `onStruggledCard`: LessonPlayer only remembers it (no API call) and pre-ticks it in
 *   the end-of-lesson SRS picker.
 * - "Đã nhớ" records the card as known.
 */
export default function FlashcardDrillStep({
  cards = [],
  cardKind = 'vocab',
  onCompleteStep,
  onStruggledCard,
  onPrevious,
  canGoBack = false,
}) {
  const { tr, trf } = useLocale();
  const [cursor, setCursor] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [knownIds, setKnownIds] = useState(() => new Set());
  const [forgotIds, setForgotIds] = useState(() => new Set());
  const [audioState, setAudioState] = useState('idle');
  const stopAudioRef = useRef(null);

  useEffect(() => () => {
    stopAudioRef.current?.();
  }, []);

  const currentCard = cards[cursor] ?? null;
  const totalCount = cards.length;
  const knownCount = knownIds.size;
  const forgotCount = forgotIds.size;

  const goNext = () => {
    stopAudioRef.current?.();
    setFlipped(false);
    if (cursor + 1 >= totalCount) {
      onCompleteStep?.();
    } else {
      setCursor(cursor + 1);
    }
  };


  const playCurrentAudio = (event) => {
    event?.stopPropagation?.();
    if (!currentCard?.speakText && !currentCard?.audioUrl) return;
    stopAudioRef.current?.();
    stopAudioRef.current = playKanaAudio(
      currentCard.audioUrl,
      currentCard.speakText,
      (state) => setAudioState(state),
      () => setAudioState('idle'),
    );
  };

  const toggleFlip = () => {
    setFlipped((prev) => !prev);
  };

  const handleForgot = () => {
    if (!flipped || !currentCard) return;
    onStruggledCard?.(currentCard);
    setForgotIds((prev) => new Set(prev).add(currentCard.id));
    setKnownIds((prev) => {
      const next = new Set(prev);
      next.delete(currentCard.id);
      return next;
    });
    goNext();
  };

  const handleRemembered = () => {
    if (!flipped || !currentCard) return;
    playCorrectSound();
    setKnownIds((prev) => new Set(prev).add(currentCard.id));
    goNext();
  };

  useEffect(() => {
    const onKeyDown = (event) => {
      if (!currentCard) return;
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.target?.closest?.('input, textarea, select, [role="dialog"]')) return;

      if (event.code === 'Space' && !event.repeat && !event.target?.closest?.('button, a')) {
        event.preventDefault();
        setFlipped((prev) => !prev);
      } else if (!flipped && event.key === 'Enter' && !event.target?.closest?.('button, a')) {
        event.preventDefault();
        setFlipped(true);
      } else if (flipped) {
        if (event.key === '1' || event.key === 'ArrowLeft') {
          event.preventDefault();
          handleForgot();
        } else if (event.key === '2' || event.key === 'ArrowRight') {
          event.preventDefault();
          handleRemembered();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!currentCard || totalCount === 0) return null;

  return (
    <section aria-label={tr('Lật thẻ ghi nhớ')} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-rp-card border border-rp-line bg-rp-surface px-4 py-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-rp-brand-strong">
            {cardKind === 'kanji' ? tr('Gợi nhớ nhanh Hán tự') : tr('Gợi nhớ nhanh Từ vựng')}
          </p>
          <p className="text-xs text-rp-text-muted">
            {tr('Nhìn mặt trước, nhẩm nghĩa rồi chạm thẻ để tự kiểm tra')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-full bg-rp-brand-tint px-3 py-1 text-xs font-bold tabular-nums text-rp-brand-strong">
            {trf('Thẻ {0}/{1}', { 0: cursor + 1, 1: totalCount })}
          </span>
          <span className="rounded-full bg-rp-success-bg px-2.5 py-1 text-xs font-semibold tabular-nums text-rp-success">
            {trf('Đã nhớ: {0}', { 0: knownCount })}
          </span>
          <span className="rounded-full bg-rp-warning-bg px-2.5 py-1 text-xs font-semibold tabular-nums text-rp-warning">
            {trf('Chưa nhớ: {0}', { 0: forgotCount })}
          </span>
        </div>
      </div>

      {/* 3D Flip Card Stage */}
      <div
        role="button"
        tabIndex={0}
        aria-label={flipped ? tr('Thẻ đang mở mặt sau') : tr('Chạm để lật xem mặt sau')}
        onClick={toggleFlip}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.code === 'Space') {
            e.preventDefault();
            toggleFlip();
          }
        }}
        className="rp-focus group relative min-h-[280px] cursor-pointer select-none rounded-3xl [perspective:1200px] sm:min-h-[300px]"
      >
        <div
          className={cx(
            'relative min-h-[280px] w-full rounded-3xl transition-transform duration-300 [transform-style:preserve-3d] motion-reduce:transition-none sm:min-h-[300px]',
            flipped && '[transform:rotateY(180deg)]',
          )}
        >
          {/* Front Face */}
          <div
            className={cx(
              'absolute inset-0 flex flex-col justify-between rounded-3xl border border-rp-line bg-rp-surface p-5 shadow-rp-card [backface-visibility:hidden] sm:p-7',
              flipped && 'pointer-events-none',
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <span />
              {(currentCard.audioUrl || currentCard.speakText) && (
                <button
                  type="button"
                  onClick={playCurrentAudio}
                  aria-label={tr('Nghe phát âm')}
                  className={cx(
                    'rp-focus flex h-9 w-9 items-center justify-center rounded-xl border border-rp-line bg-rp-bg-2 text-rp-brand-strong hover:bg-rp-brand-tint',
                    audioState === 'playing' && 'border-rp-brand bg-rp-brand-tint',
                  )}
                >
                  <Volume2 className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="my-auto text-center">
              <p
                lang="ja"
                className={cx(
                  'rp-jp font-bold tracking-wide text-rp-text',
                  cardKind === 'kanji' ? 'rp-kanji text-6xl sm:text-7xl' : 'text-3xl sm:text-4xl',
                )}
              >
                {currentCard.frontPrimary}
              </p>
              {currentCard.frontSecondary && (
                <p className="mt-2 text-xs font-medium text-rp-text-muted">{currentCard.frontSecondary}</p>
              )}
            </div>

            <p className="text-center text-xs font-semibold text-rp-brand-strong">
              {tr('Chạm để lật xem đáp án')}
            </p>
          </div>

          {/* Back Face */}
          <div
            className={cx(
              'absolute inset-0 flex flex-col justify-between overflow-y-auto rounded-3xl border border-rp-brand-border bg-rp-surface p-5 shadow-rp-card [backface-visibility:hidden] [transform:rotateY(180deg)] sm:p-7',
              !flipped && 'pointer-events-none',
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p lang="ja" className="rp-jp text-xl font-bold text-rp-text">
                  {currentCard.frontPrimary}
                </p>
                {currentCard.backReading && (
                  <p lang="ja" className="rp-jp mt-0.5 text-sm font-semibold text-rp-brand-strong">
                    {currentCard.backReading}
                  </p>
                )}
              </div>
              {(currentCard.audioUrl || currentCard.speakText) && (
                <button
                  type="button"
                  onClick={playCurrentAudio}
                  aria-label={tr('Nghe phát âm')}
                  className="rp-focus flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rp-line bg-rp-bg-2 text-rp-brand-strong hover:bg-rp-brand-tint"
                >
                  <Volume2 className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="my-auto space-y-2 py-2 text-center">
              {currentCard.backBadge && (
                <span className="inline-block rounded-full bg-rp-brand-tint px-3 py-0.5 text-xs font-bold uppercase tracking-wide text-rp-brand-strong">
                  {currentCard.backBadge}
                </span>
              )}
              <p className="text-xl font-bold text-rp-text sm:text-2xl">
                {currentCard.backPrimary}
              </p>
              {currentCard.example && (
                <div className="mx-auto max-w-md rounded-xl bg-rp-bg-2 px-3 py-2 text-left">
                  <p lang="ja" className="rp-jp text-sm text-rp-text">{currentCard.example}</p>
                  {currentCard.exampleMeaning && (
                    <p className="text-xs text-rp-text-2">{currentCard.exampleMeaning}</p>
                  )}
                </div>
              )}
              {currentCard.compounds?.length > 0 && (
                <div className="flex flex-wrap justify-center gap-1.5 pt-1">
                  {currentCard.compounds.map((c) => (
                    <span
                      key={c.vocabularyId ?? c.word}
                      className="rounded-lg border border-rp-line bg-rp-bg-2 px-2 py-0.5 text-xs text-rp-text-2"
                    >
                      <span lang="ja" className="rp-jp font-semibold text-rp-text">{c.word}</span>
                      {' · '}
                      {c.meaning}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <p className="text-center text-xs font-semibold text-rp-text-muted">
              {tr('Chạm lại thẻ nếu muốn xem mặt trước')}
            </p>
          </div>
        </div>
      </div>

      {/* Controls */}
      {!flipped ? (
        <div className="flex items-center justify-between gap-3">
          {canGoBack ? (
            <Button type="button" variant="secondary" size="md" icon={ArrowLeft} onClick={onPrevious}>
              {tr('Trước')}
            </Button>
          ) : <span />}
          <Button type="button" variant="primary" size="md" icon={Eye} onClick={toggleFlip}>
            {tr('Lật thẻ')}
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={handleForgot}
            className="rp-focus rp-press flex min-h-[52px] items-center justify-center gap-2 rounded-2xl border border-[#EF4444]/40 bg-[#FEF2F2] px-4 py-3 text-sm font-bold text-rp-danger hover:bg-[#FEE2E2] dark:border-rose-500/50 dark:bg-rose-950/45 dark:hover:bg-rose-950/65"
          >
            <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{tr('Chưa nhớ')}</span>
          </button>

          <button
            type="button"
            onClick={handleRemembered}
            className="rp-focus rp-press flex min-h-[52px] items-center justify-center gap-2 rounded-2xl border border-[#10B981]/50 bg-[#ECFDF5] px-4 py-3 text-sm font-bold text-rp-success hover:bg-[#D1FAE5] dark:border-emerald-500/50 dark:bg-emerald-950/45 dark:hover:bg-emerald-950/65"
          >
            <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{tr('Đã nhớ')}</span>
          </button>
        </div>
      )}
    </section>
  );
}
