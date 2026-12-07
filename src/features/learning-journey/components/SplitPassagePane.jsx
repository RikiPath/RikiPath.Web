import { useEffect, useRef, useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp, Headphones, Languages, Lock, Sparkles } from 'lucide-react';
import { cx } from '@/components/ui';
import HighlightableText from '@/features/notebook/components/HighlightableText.jsx';
import { useLocale } from '@/locales/locale.js';
import { splitTextByEvidence } from '../utils/passageSplitter.js';
import CustomAudioPlayer from './CustomAudioPlayer.jsx';

function PassageParagraph({
  text,
  evidenceQuotes = [],
  checked = false,
  fontSize = 18,
  contentId,
  sourceTitle,
  paragraphIndex = null,
}) {
  const { trf } = useLocale();
  const hasEvidence = checked && evidenceQuotes.length > 0 && evidenceQuotes.some((q) => text.includes(q));
  const segments = hasEvidence ? splitTextByEvidence(text, evidenceQuotes) : null;

  return (
    <div className="space-y-1.5">
      {paragraphIndex != null && (
        <span className="inline-flex items-center rounded-md bg-rp-brand-tint px-2 py-0.5 text-xs font-bold text-rp-brand-strong">
          {trf('Đoạn {0}', { 0: paragraphIndex })}
        </span>
      )}
      <p
        lang="ja"
        style={{ fontSize: `${fontSize}px`, lineHeight: 1.9 }}
        className="rp-jp whitespace-pre-wrap break-words text-rp-text"
      >
        {segments
          ? segments.map((seg, idx) => (
            seg.highlight
              ? (
                <mark
                  key={idx}
                  data-evidence-highlight="true"
                  className="rounded bg-amber-200/80 px-1 py-0.5 font-semibold text-rp-text dark:bg-amber-400/30"
                >
                  {seg.text}
                </mark>
              )
              : <span key={idx}>{seg.text}</span>
          ))
          : (
            <HighlightableText
              text={text}
              contentId={contentId}
              sourceTitle={sourceTitle}
            />
          )}
      </p>
    </div>
  );
}

/**
 * Bilingual Passage / Audio Stimulus Workspace:
 * - Desktop (`lg+`): Independent Left Column (48%) scrolling separately from the Right Question Column.
 * - Mobile / Tablet (`< lg`): Sticky collapsible Top Passage frame (max-h-36dvh) with 1-tap expand/collapse.
 * - Bilingual security: hides Vietnamese translations (`— Dịch —`) and Listening transcripts pre-check;
 *   unlocks toggle buttons + soft-yellow evidence auto-highlight/scroll immediately after Check.
 */
export default function SplitPassagePane({
  skillKind = 'reading',
  lessonTitle = '',
  blocks = [],
  labelParagraphs = false,
  hasJapanesePassage = false,
  hasTranslation = false,
  listeningTranscript = null,
  audioUrl = null,
  imageUrl = null,
  checked = false,
  evidenceQuotes = [],
  fontSize = 18,
  minFontSize = 15,
  maxFontSize = 24,
  onChangeFontSize = null,
  onRevealTranslation = null,
  questionKey = 'q-0',
}) {
  const { tr, trf } = useLocale();
  const [revealOpen, setRevealOpen] = useState(false);
  const [mobileExpanded, setMobileExpanded] = useState(true);
  const [prevQuestionKey, setPrevQuestionKey] = useState(questionKey);

  if (prevQuestionKey !== questionKey) {
    setPrevQuestionKey(questionKey);
    if (revealOpen) setRevealOpen(false);
  } else if (!checked && revealOpen) {
    setRevealOpen(false);
  }

  const desktopScrollRef = useRef(null);
  const mobileScrollRef = useRef(null);

  const evidenceSignature = checked ? evidenceQuotes.join('|') : '';
  useEffect(() => {
    if (!checked || !evidenceSignature) return;
    const pane = desktopScrollRef.current?.offsetParent !== null
      ? desktopScrollRef.current
      : (mobileExpanded ? mobileScrollRef.current : null);
    if (!pane) return;

    const mark = pane.querySelector('[data-evidence-highlight="true"]');
    if (!mark) return;

    const paneRect = pane.getBoundingClientRect();
    const markRect = mark.getBoundingClientRect();
    const delta = markRect.top - paneRect.top - paneRect.height * 0.28;
    if (Math.abs(delta) > 12) {
      pane.scrollBy({ top: delta, behavior: 'smooth' });
    }
  }, [checked, evidenceSignature, questionKey, mobileExpanded]);

  const isListeningOnly = !hasJapanesePassage;
  const canToggleTranslation = checked && hasJapanesePassage && hasTranslation;
  const canToggleTranscript = checked && isListeningOnly && Boolean(listeningTranscript);

  const paneTitle = isListeningOnly ? tr('Nội dung hội thoại') : tr('Đoạn văn');

  const renderInnerBody = (variantId) => (
    <div className="space-y-5">
      {audioUrl && (
        <CustomAudioPlayer
          key={`split-audio-${audioUrl}`}
          audioUrl={audioUrl}
          label="Nghe đoạn hội thoại rồi trả lời"
        />
      )}

      {imageUrl && (
        <img
          src={imageUrl}
          alt={tr('Tranh minh họa của câu hỏi')}
          loading="lazy"
          className="max-h-72 w-auto max-w-full rounded-xl border border-rp-line object-contain"
        />
      )}

      {hasJapanesePassage && blocks.map((block, bIdx) => (
        <article
          key={`${variantId}-block-${bIdx}`}
          className={cx(
            'space-y-3',
            bIdx > 0 && 'border-t border-rp-line/80 pt-5',
          )}
        >
          {(block.sectionIndex != null || block.heading) && (
            <div className="flex flex-wrap items-center gap-2">
              {block.sectionIndex != null && (
                <span className="inline-flex items-center rounded-md bg-rp-brand-tint px-2 py-0.5 text-xs font-bold text-rp-brand-strong">
                  {trf('Đoạn {0}', { 0: block.sectionIndex })}
                </span>
              )}
              {block.heading && (
                <h2 className="text-sm font-bold text-rp-brand-strong sm:text-base">
                  {block.heading}
                </h2>
              )}
            </div>
          )}

          <div className="space-y-3.5">
            {block.paragraphs.map((para, pIdx) => (
              <PassageParagraph
                key={`${variantId}-p-${bIdx}-${pIdx}`}
                text={para}
                evidenceQuotes={evidenceQuotes}
                checked={checked}
                fontSize={fontSize}
                contentId={`split-${variantId}-${questionKey}-b${bIdx}-p${pIdx}`}
                sourceTitle={lessonTitle || tr('Bài đọc')}
                paragraphIndex={labelParagraphs ? pIdx + 1 : null}
              />
            ))}
          </div>

          {checked && revealOpen && block.translationText && (
            <div className="rounded-xl border border-rp-brand-border/60 bg-rp-brand-tint/35 px-4 py-3 text-sm leading-relaxed text-rp-text-2">
              <p className="mb-1 text-xs font-bold uppercase tracking-wider text-rp-brand-strong">
                {tr('Bản dịch tiếng Việt')}
              </p>
              <p className="whitespace-pre-wrap break-words">
                <HighlightableText
                  text={block.translationText}
                  contentId={`split-${variantId}-tr-${questionKey}-b${bIdx}`}
                  sourceTitle={lessonTitle || tr('Bài đọc')}
                />
              </p>
            </div>
          )}
        </article>
      ))}

      {isListeningOnly && !checked && (
        <div className="rounded-2xl border border-dashed border-rp-line bg-rp-bg-2/70 p-4 text-sm leading-relaxed text-rp-text-2">
          <div className="mb-1.5 flex items-center gap-2 text-xs font-bold text-rp-text">
            <Lock className="h-3.5 w-3.5 text-rp-brand-strong" aria-hidden="true" />
            <span>{tr('Nội dung hội thoại')}</span>
          </div>
          <p>
            {tr('Hãy lắng nghe đoạn hội thoại và chọn đáp án ở khung bên phải. Nội dung hội thoại & bản dịch sẽ mở khóa sau khi bạn bấm Kiểm tra.')}
          </p>
        </div>
      )}

      {isListeningOnly && checked && listeningTranscript && !revealOpen && (
        <div className="rounded-2xl border border-rp-brand-border/70 bg-rp-brand-tint/30 p-4">
          <button
            type="button"
            onClick={() => setRevealOpen(true)}
            className="rp-focus rp-press inline-flex items-center gap-2 rounded-xl border border-rp-brand-border bg-rp-surface px-3.5 py-2 text-xs font-bold text-rp-brand-strong shadow-rp-xs hover:bg-rp-brand-tint/50"
          >
            <Languages className="h-4 w-4" aria-hidden="true" />
            <span>{tr('Xem nội dung hội thoại & dịch')}</span>
          </button>
        </div>
      )}

      {isListeningOnly && checked && listeningTranscript && revealOpen && (
        <article className="space-y-3 rounded-2xl border border-rp-line bg-rp-surface p-4 shadow-rp-xs">
          <p className="text-xs font-bold uppercase tracking-wider text-rp-brand-strong">
            {tr('Nội dung hội thoại')}
          </p>
          <div className="space-y-2.5">
            {listeningTranscript.paragraphs.map((para, idx) => (
              <PassageParagraph
                key={`${variantId}-lt-${idx}`}
                text={para}
                evidenceQuotes={[]}
                checked={false}
                fontSize={fontSize}
                contentId={`split-${variantId}-lt-${questionKey}-${idx}`}
                sourceTitle={lessonTitle || tr('Bài nghe')}
              />
            ))}
          </div>
          {listeningTranscript.translationText && (
            <div className="rounded-xl border border-rp-brand-border/60 bg-rp-brand-tint/35 px-3.5 py-2.5 text-sm leading-relaxed text-rp-text-2">
              <p className="mb-1 text-xs font-bold uppercase tracking-wider text-rp-brand-strong">
                {tr('Bản dịch tiếng Việt')}
              </p>
              <p className="whitespace-pre-wrap break-words">
                <HighlightableText
                  text={listeningTranscript.translationText}
                  contentId={`split-${variantId}-lt-tr-${questionKey}`}
                  sourceTitle={lessonTitle || tr('Bài nghe')}
                />
              </p>
            </div>
          )}
        </article>
      )}
    </div>
  );

  const renderToggleButton = () => {
    if (canToggleTranslation) {
      return (
        <button
          type="button"
          aria-pressed={revealOpen}
          onClick={() => setRevealOpen((prev) => {
            const next = !prev;
            if (next) onRevealTranslation?.();
            return next;
          })}
          className={cx(
            'rp-focus rp-press inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs font-bold transition-colors',
            revealOpen
              ? 'border-rp-brand-border bg-rp-brand-tint text-rp-brand-strong'
              : 'border-rp-line bg-rp-bg-2 text-rp-text-2 hover:border-rp-brand-border hover:text-rp-brand-strong',
          )}
        >
          <Languages className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{revealOpen ? tr('Ẩn bản dịch') : tr('Hiện bản dịch')}</span>
        </button>
      );
    }

    if (canToggleTranscript) {
      return (
        <button
          type="button"
          aria-pressed={revealOpen}
          onClick={() => setRevealOpen((prev) => {
            const next = !prev;
            if (next) onRevealTranslation?.();
            return next;
          })}
          className={cx(
            'rp-focus rp-press inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs font-bold transition-colors',
            revealOpen
              ? 'border-rp-brand-border bg-rp-brand-tint text-rp-brand-strong'
              : 'border-rp-line bg-rp-bg-2 text-rp-text-2 hover:border-rp-brand-border hover:text-rp-brand-strong',
          )}
        >
          <Languages className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{revealOpen ? tr('Ẩn nội dung hội thoại') : tr('Xem nội dung hội thoại & dịch')}</span>
        </button>
      );
    }

    return null;
  };

  return (
    <>
      {/* Desktop (`>= 1024px`): Independent Scrollable Left Pane.
          A <section>, not <aside>: the passage is core study content, and the learner selection toolbar
          (highlight · Sổ tay · Thẻ SRS · Dịch) ignores everything inside <aside>. */}
      <section
        aria-label={paneTitle}
        className="hidden lg:flex lg:min-h-0 lg:flex-col lg:border-r lg:border-rp-line lg:bg-rp-surface"
      >
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-rp-line/80 bg-rp-surface px-7 py-3">
          <div className="flex items-center gap-2">
            {skillKind === 'listening' && isListeningOnly
              ? <Headphones className="h-4 w-4 text-rp-brand-strong" aria-hidden="true" />
              : <BookOpen className="h-4 w-4 text-rp-brand-strong" aria-hidden="true" />}
            <span className="text-xs font-bold uppercase tracking-wider text-rp-text-2">
              {paneTitle}
            </span>
            {checked && evidenceQuotes.length > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                <span>{tr('Dẫn chứng trong bài')}</span>
              </span>
            )}
          </div>
          {renderToggleButton()}
        </div>

        <div
          ref={desktopScrollRef}
          data-testid="split-passage-desktop"
          className="rp-neutral-scroll min-h-0 flex-1 overflow-y-auto px-7 py-6"
        >
          {renderInnerBody('desktop')}
        </div>
      </section>

      {/* Mobile / Tablet (`< 1024px`): Sticky Collapsible Top Passage */}
      <section
        aria-label={paneTitle}
        className="sticky top-16 z-[15] border-b border-rp-line bg-rp-surface shadow-rp-xs sm:top-14 lg:hidden"
      >
        <div className="flex items-center justify-between gap-2 px-4 py-2">
          <div className="flex min-w-0 items-center gap-2">
            {skillKind === 'listening' && isListeningOnly
              ? <Headphones className="h-4 w-4 shrink-0 text-rp-brand-strong" aria-hidden="true" />
              : <BookOpen className="h-4 w-4 shrink-0 text-rp-brand-strong" aria-hidden="true" />}
            <span className="truncate text-xs font-bold uppercase tracking-wider text-rp-text-2">
              {paneTitle}
            </span>
            {renderToggleButton()}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {typeof onChangeFontSize === 'function' && (
              <div className="inline-flex items-center rounded-lg border border-rp-line bg-rp-bg-2 p-0.5 sm:hidden">
                <button
                  type="button"
                  aria-label={tr('Giảm cỡ chữ')}
                  disabled={fontSize <= minFontSize}
                  onClick={() => onChangeFontSize(fontSize - 1)}
                  className="rp-focus px-1.5 text-xs font-bold text-rp-text-2 disabled:opacity-40"
                >
                  A-
                </button>
                <button
                  type="button"
                  aria-label={tr('Tăng cỡ chữ')}
                  disabled={fontSize >= maxFontSize}
                  onClick={() => onChangeFontSize(fontSize + 1)}
                  className="rp-focus px-1.5 text-xs font-bold text-rp-text-2 disabled:opacity-40"
                >
                  A+
                </button>
              </div>
            )}

            <button
              type="button"
              aria-expanded={mobileExpanded}
              onClick={() => setMobileExpanded((prev) => !prev)}
              className="rp-focus rp-press inline-flex items-center gap-1 rounded-lg border border-rp-line bg-rp-bg-2 px-2.5 py-1 text-xs font-bold text-rp-brand-strong"
            >
              <span>
                {mobileExpanded
                  ? tr('Thu gọn')
                  : (isListeningOnly ? tr('Mở nội dung nghe') : tr('Mở đoạn văn'))}
              </span>
              {mobileExpanded
                ? <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                : <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />}
            </button>
          </div>
        </div>

        {!mobileExpanded && audioUrl && (
          <div className="border-t border-rp-line/60 px-4 py-2">
            <CustomAudioPlayer
              key={`split-audio-collapsed-${audioUrl}`}
              audioUrl={audioUrl}
              label="Nghe đoạn hội thoại rồi trả lời"
            />
          </div>
        )}

        {mobileExpanded && (
          <div
            ref={mobileScrollRef}
            data-testid="split-passage-mobile"
            className="max-h-[36dvh] overflow-y-auto overscroll-contain border-t border-rp-line/60 px-4 py-3.5"
          >
            {renderInnerBody('mobile')}
          </div>
        )}
      </section>
    </>
  );
}
