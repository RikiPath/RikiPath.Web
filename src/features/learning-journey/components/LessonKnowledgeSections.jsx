import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  ChevronDown,
  FileText,
  Headphones,
  Lightbulb,
  PenLine,
  Volume2,
} from 'lucide-react';
import { Badge, Collapsible, SakuraLoader, cx } from '@/components/ui';
import HighlightableText from '@/features/notebook/components/HighlightableText.jsx';
import { playKanaAudio } from '@/features/kanji/utils/kanaAudio.js';
import { useLocale } from '@/locales/locale.js';
import { itemKey } from '../lessonContentModel.js';
import { cleanLessonTitle, sanitizeLearnerCopy } from '../utils/lessonTextCleaners.js';
import {
  extractGrammarHighlightTokens,
  parseGrammarFormula,
  splitGrammarHighlight,
} from '../utils/grammarFormulaFormatter.js';
import { STEP_TYPES } from '../utils/lessonStepAdapter.js';
import CustomAudioPlayer from './CustomAudioPlayer.jsx';
import NotebookQuickSaveButton from './NotebookQuickSaveButton.jsx';
import { parsePassageSections } from '../utils/passageSplitter.js';

function Highlight({ text, id, source }) {
  if (!text) return null;
  return <HighlightableText text={text} contentId={id} sourceTitle={source} />;
}

function SpeakButton({ audioUrl, text, label }) {
  const [state, setState] = useState('idle');
  const stopRef = useRef(null);

  useEffect(() => () => {
    stopRef.current?.();
  }, []);

  if (!audioUrl && !text) return null;

  const handlePlay = () => {
    stopRef.current?.();
    stopRef.current = playKanaAudio(
      audioUrl,
      text,
      (next) => setState(next),
      () => setState('idle'),
    );
  };

  return (
    <button
      type="button"
      onClick={handlePlay}
      aria-label={label}
      className={cx(
        'rp-focus rp-press inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-rp-line bg-rp-bg-2 text-rp-brand-strong hover:border-rp-brand-border hover:bg-rp-brand-tint',
        state === 'playing' && 'border-rp-brand bg-rp-brand-tint',
      )}
    >
      <Volume2 className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}

function ExampleBlock({ example, translation, highlightTokens = [], idPrefix, source, showAudio = true }) {
  const { trf } = useLocale();
  if (!example && !translation) return null;
  const segments = splitGrammarHighlight(example, highlightTokens);

  return (
    <div className="mt-2.5 rounded-xl border border-rp-line/70 bg-rp-bg-2 px-3.5 py-2.5">
      {example && (
        <div className="flex items-start justify-between gap-2">
          <p lang="ja" className="rp-jp min-w-0 flex-1 whitespace-pre-wrap break-words text-sm leading-7 text-rp-text sm:text-base">
            {highlightTokens.length > 0 && segments.some((s) => s.match)
              ? segments.map((seg, i) => (
                seg.match
                  ? (
                    <mark
                      key={i}
                      className="rounded bg-rp-brand-tint px-1 font-bold text-rp-brand-strong"
                    >
                      {seg.text}
                    </mark>
                  )
                  : <span key={i}>{seg.text}</span>
              ))
              : <Highlight text={example} id={`${idPrefix}-ex`} source={source} />}
          </p>
          {showAudio && <SpeakButton text={example} label={trf('Nghe {0}', { 0: example })} />}
        </div>
      )}
      {translation && (
        <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-6 text-rp-text-2 sm:text-sm">
          <Highlight text={translation} id={`${idPrefix}-tr`} source={source} />
        </p>
      )}
    </div>
  );
}

function VocabularyCard({ item, lessonId, source, lessonPath }) {
  const { trf } = useLocale();
  const id = `lesson-${lessonId}-vocab-${item.vocabularyId}`;

  return (
    <li className="rounded-rp-card border border-rp-line bg-rp-surface p-4 shadow-rp-xs">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <p lang="ja" className="rp-jp text-2xl font-bold leading-tight text-rp-text">
              <Highlight text={item.word} id={`${id}-word`} source={source} />
            </p>
            {item.reading && item.reading !== item.word && (
              <p lang="ja" className="rp-jp text-sm font-semibold text-rp-brand-strong">{item.reading}</p>
            )}
          </div>
          {item.meaning && (
            <p className="mt-1.5 text-sm font-semibold leading-6 text-rp-text-2 sm:text-base">
              <Highlight text={item.meaning} id={`${id}-meaning`} source={source} />
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <SpeakButton
            audioUrl={item.audioUrl}
            text={item.word}
            label={trf('Nghe {0}', { 0: item.word })}
          />
          <NotebookQuickSaveButton
            kind="vocab"
            vocabularyId={item.vocabularyId}
            term={item.word}
            reading={item.reading}
            meaning={item.meaning}
            example={item.exampleSentence}
            exampleMeaning={item.exampleSentenceMeaning}
            sourceTitle={source}
            sourcePath={lessonPath}
          />
        </div>
      </div>

      <ExampleBlock
        example={item.exampleSentence}
        translation={item.exampleSentenceMeaning}
        idPrefix={id}
        source={source}
        showAudio={false}
      />

      {item.imageUrl && (
        <img src={item.imageUrl} alt="" loading="lazy" className="mt-2.5 max-h-32 rounded-xl border border-rp-line object-contain" />
      )}
    </li>
  );
}

function KanjiCard({ item, lessonId, source, lessonPath, vocabularies = [] }) {
  const { tr, trf } = useLocale();
  const id = `lesson-${lessonId}-kanji-${item.kanjiId}`;
  const readings = [
    item.onYomi && { label: 'On', value: item.onYomi },
    item.kunYomi && { label: 'Kun', value: item.kunYomi },
  ].filter(Boolean);

  const sampleCompounds = (vocabularies ?? [])
    .filter((v) => v?.word && item?.character && String(v.word).includes(item.character))
    .slice(0, 3);

  return (
    <li className="rounded-rp-card border border-rp-line bg-rp-surface p-4 shadow-rp-xs">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <span
          lang="ja"
          className="rp-jp rp-kanji flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border border-rp-brand-border bg-rp-brand-tint text-5xl font-bold text-rp-brand-strong"
        >
          {item.character}
        </span>

        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 flex-1 space-y-1">
              {item.sinoVietnamese && (
                <Badge tone="brand" size="md" icon={false}>
                  {trf('Âm Hán Việt: {0}', { 0: item.sinoVietnamese })}
                </Badge>
              )}
              <p className="text-base font-bold leading-6 text-rp-text">
                <Highlight text={item.meaning} id={`${id}-meaning`} source={source} />
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <SpeakButton
                audioUrl={item.audioUrl}
                text={item.character}
                label={trf('Nghe {0}', { 0: item.character })}
              />
              <NotebookQuickSaveButton
                kind="kanji"
                kanjiId={item.kanjiId}
                term={item.character}
                reading={[item.onYomi, item.kunYomi].filter(Boolean).join(' / ')}
                meaning={[item.sinoVietnamese, item.meaning].filter(Boolean).join(' — ')}
                sourceTitle={source}
                sourcePath={lessonPath}
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {readings.map((reading) => (
              <span key={reading.label} className="rounded-full border border-rp-line bg-rp-bg-2 px-2.5 py-0.5 text-xs font-medium text-rp-text-2">
                {reading.label}: <span lang="ja" className="rp-jp font-semibold text-rp-text">{reading.value}</span>
              </span>
            ))}
            {item.strokeCount > 0 && (
              <Badge tone="neutral" size="sm" icon={false}>{trf('{0} nét', { 0: item.strokeCount })}</Badge>
            )}
          </div>

          {sampleCompounds.length > 0 && (
            <div className="rounded-xl bg-rp-bg-2 px-3 py-2">
              <p className="mb-1 text-xs font-semibold text-rp-text-muted">{tr('Từ ghép mẫu')}</p>
              <div className="flex flex-wrap gap-2">
                {sampleCompounds.map((comp) => (
                  <span key={comp.vocabularyId ?? comp.word} className="text-xs text-rp-text-2">
                    <span lang="ja" className="rp-jp font-bold text-rp-text">{comp.word}</span>
                    {comp.reading && comp.reading !== comp.word ? ` (${comp.reading})` : ''}
                    {comp.meaning ? ` · ${comp.meaning}` : ''}
                  </span>
                ))}
              </div>
            </div>
          )}

          {item.strokeOrderImageUrl && (
            <img
              className="max-h-28 max-w-full rounded-lg border border-rp-line"
              src={item.strokeOrderImageUrl}
              alt={trf('Thứ tự nét {0}', { 0: item.character })}
              loading="lazy"
            />
          )}

          <div>
            <Link
              to={`/kanji-writing/?type=kanji&char=${encodeURIComponent(item.character)}`}
              className="rp-link inline-flex items-center gap-1 text-xs font-semibold"
            >
              <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
              {tr('Luyện viết Hán tự')}
            </Link>
          </div>
        </div>
      </div>
    </li>
  );
}

function GrammarCard({ item, lessonId, source, lessonPath }) {
  const { tr } = useLocale();
  const id = `lesson-${lessonId}-grammar-${item.grammarPatternId}`;
  const formula = parseGrammarFormula(item.structure, item.title);
  const showSubtitle = item.title && item.structure && item.title.trim() !== item.structure.trim();
  const highlightTokens = extractGrammarHighlightTokens(item);

  return (
    <li className="rounded-rp-card border border-rp-line bg-rp-surface p-4 shadow-rp-xs sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-bold uppercase tracking-wider text-rp-brand-strong">{tr('Mẫu ngữ pháp')}</p>
        <NotebookQuickSaveButton
          kind="grammar"
          grammarPatternId={item.grammarPatternId}
          term={item.title || item.structure}
          meaning={item.usageNotes || item.title}
          example={item.exampleSentence}
          exampleMeaning={item.exampleSentenceMeaning}
          sourceTitle={source}
          sourcePath={lessonPath}
        />
      </div>

      {/* Conjugation / Structure block (CSS Flex/Grid rows — zero raw HTML <table>) */}
      {formula.hasStructuredGroups ? (
        <div className="mt-3 space-y-2.5">
          {formula.leadText && (
            <p lang="ja" className="rp-jp text-lg font-bold text-rp-text">{formula.leadText}</p>
          )}

          {formula.groups.length > 0 && (
            <div className="space-y-2" role="list" aria-label={tr('Quy tắc chia thể')}>
              {formula.groups.map((grp) => (
                <div
                  key={grp.key}
                  role="listitem"
                  className="flex flex-col gap-1.5 rounded-xl border border-rp-line bg-rp-bg-2 px-3.5 py-2.5 sm:flex-row sm:items-baseline sm:gap-3"
                >
                  <Badge tone={grp.tone} size="sm" icon={false} className="w-fit shrink-0">
                    {grp.label}
                  </Badge>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p lang="ja" className="rp-jp text-sm font-bold text-rp-text sm:text-base">
                      {grp.ruleText}
                    </p>
                    {grp.examplesText && (
                      <p lang="ja" className="rp-jp text-xs text-rp-text-2">
                        {grp.examplesText}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {formula.sentencePatterns.map((pattern, idx) => (
            <div
              key={idx}
              className="rounded-r-xl border-l-4 border-rp-brand bg-rp-brand-tint/65 px-3.5 py-2.5"
            >
              <p className="text-xs font-bold uppercase tracking-wide text-rp-brand-strong">
                {tr('Cấu trúc câu')}
              </p>
              <p lang="ja" className="rp-jp mt-0.5 text-sm font-bold text-rp-text sm:text-base">
                {pattern}
              </p>
            </div>
          ))}
        </div>
      ) : (
        <p lang="ja" className="rp-jp mt-1.5 text-lg font-bold leading-8 text-rp-text sm:text-xl">
          <Highlight text={item.structure || item.title} id={`${id}-structure`} source={source} />
        </p>
      )}

      {showSubtitle && (
        <p className="mt-2 text-sm font-semibold text-rp-text-2">
          <Highlight text={item.title} id={`${id}-title`} source={source} />
        </p>
      )}

      {item.usageNotes && (
        <div className="mt-3 space-y-1">
          <p className="text-xs font-bold text-rp-text-muted">{tr('Cách dùng & lưu ý')}</p>
          <p className="whitespace-pre-wrap break-words text-sm leading-6 text-rp-text-2">
            <Highlight text={item.usageNotes} id={`${id}-notes`} source={source} />
          </p>
        </div>
      )}

      <ExampleBlock
        example={item.exampleSentence}
        translation={item.exampleSentenceMeaning}
        highlightTokens={highlightTokens}
        idPrefix={id}
        source={source}
      />
    </li>
  );
}

/** Lesson body media / rich description step (uses CustomAudioPlayer for lesson audio). */
function LessonBody({ detail, skillName, source, videoProps }) {
  const { tr, trf } = useLocale();
  const isListening = skillName === 'Listening';
  const [transcriptOpen, setTranscriptOpen] = useState(!isListening);
  const content = sanitizeLearnerCopy(detail.content);

  return (
    <div className="space-y-4">
      {detail.videoUrl && (
        <video key={detail.lessonId} className="w-full rounded-rp-card bg-black" controls src={detail.videoUrl} {...videoProps} />
      )}
      {detail.imageUrl && (
        <img src={detail.imageUrl} alt="" loading="lazy" className="max-h-96 w-auto max-w-full rounded-rp-card border border-rp-line object-contain" />
      )}
      {detail.audioUrl && (
        <CustomAudioPlayer
          audioUrl={detail.audioUrl}
          label={isListening ? tr('Bài nghe') : trf('Audio · {0}', { 0: source })}
        />
      )}
      {content && (
        <section className="rounded-rp-card border border-rp-line bg-rp-surface p-4 sm:p-5">
          {isListening ? (
            <>
              <button
                type="button"
                aria-expanded={transcriptOpen}
                onClick={() => setTranscriptOpen((value) => !value)}
                className="rp-focus flex w-full items-center justify-between gap-2 rounded-lg text-left text-xs font-semibold text-rp-text"
              >
                <span className="inline-flex items-center gap-2">
                  <FileText className="h-4 w-4 text-rp-brand-strong" aria-hidden="true" />
                  {tr('Nội dung bài nghe')}
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-rp-text-muted">
                  {transcriptOpen ? tr('Ẩn') : tr('Hiện sau khi đã nghe')}
                  <ChevronDown className={cx('h-4 w-4 transition-transform', transcriptOpen && 'rotate-180')} aria-hidden="true" />
                </span>
              </button>
              <Collapsible open={transcriptOpen}>
                <p lang="ja" className="rp-jp mt-3 whitespace-pre-wrap break-words text-base leading-7 text-rp-text">
                  <Highlight text={content} id={`lesson-${detail.lessonId}-content`} source={source} />
                </p>
              </Collapsible>
            </>
          ) : (
            <p className="whitespace-pre-wrap break-words text-base leading-7 text-rp-text">
              <Highlight text={content} id={`lesson-${detail.lessonId}-content`} source={source} />
            </p>
          )}
        </section>
      )}
      {detail.attachmentUrl && (
        <a href={detail.attachmentUrl} target="_blank" rel="noreferrer" className="rp-link inline-flex items-center gap-1.5 text-xs font-semibold">
          <FileText className="h-4 w-4" aria-hidden="true" />
          {tr('Mở tài liệu đính kèm')}
        </a>
      )}
    </div>
  );
}

/** Friendly warm-up card shown before Listening practice so learners are never thrown cold into exam controls. */
function PreListeningCard({ step, source, lessonPath }) {
  const { tr, trf } = useLocale();
  const hasKeywords = (step.vocabularies ?? []).length > 0;
  const hasIntroCopy = Boolean(step.description && !/^[\u3040-\u30ff\u4e00-\u9faf]/.test(step.description));

  return (
    <section aria-label={tr('Khởi động nghe hiểu')} className="space-y-3">
      <div className="rounded-rp-card border border-rp-line bg-rp-surface p-5 shadow-rp-card sm:p-6">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-rp-brand-tint text-rp-brand-strong">
            <Headphones className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-xs font-bold uppercase tracking-wider text-rp-brand-strong">
              {tr('Chuẩn bị trước khi nghe')}
            </p>
            <h2 className="text-lg font-bold text-rp-text">{step.title || source}</h2>
            {hasIntroCopy && (
              <p className="text-sm leading-relaxed text-rp-text-2">{step.description}</p>
            )}
          </div>
        </div>

        {step.lessonAudioUrl && (
          <div className="mt-4">
            <CustomAudioPlayer audioUrl={step.lessonAudioUrl} label="Nghe thử đoạn giới thiệu" />
          </div>
        )}

        {step.imageUrl && (
          <img src={step.imageUrl} alt="" loading="lazy" className="mt-4 max-h-72 w-auto max-w-full rounded-xl border border-rp-line object-contain" />
        )}

        {hasKeywords && (
          <div className="mt-4 space-y-2">
            <p className="text-xs font-bold text-rp-text-muted">{tr('Từ khóa cần chú ý trong bài nghe')}</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {step.vocabularies.map((v) => (
                <div key={v.vocabularyId ?? v.word} className="flex items-center justify-between gap-2 rounded-xl border border-rp-line bg-rp-bg-2 px-3 py-2">
                  <div className="min-w-0">
                    <p lang="ja" className="rp-jp truncate text-sm font-bold text-rp-text">
                      {v.word}
                      {v.reading && v.reading !== v.word && (
                        <span className="ml-1.5 text-xs font-normal text-rp-brand-strong">({v.reading})</span>
                      )}
                    </p>
                    <p className="truncate text-xs text-rp-text-2">{v.meaning}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <SpeakButton audioUrl={v.audioUrl} text={v.word} label={trf('Nghe {0}', { 0: v.word })} />
                    <NotebookQuickSaveButton
                      kind="vocab"
                      vocabularyId={v.vocabularyId}
                      term={v.word}
                      reading={v.reading}
                      meaning={v.meaning}
                      sourceTitle={source}
                      sourcePath={lessonPath}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="mt-4 flex items-start gap-2 rounded-xl bg-rp-brand-tint/55 px-3.5 py-2.5 text-xs leading-relaxed text-rp-text-2">
          <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-rp-brand-strong" aria-hidden="true" />
          <span>
            {step.practiceLoading
              ? tr('Đang chuẩn bị âm thanh và câu hỏi nghe hiểu…')
              : step.questionCount > 0
                ? trf('Bài gồm {0} câu hỏi nghe hiểu. Bạn có thể tua lùi -5s, chỉnh tốc độ 0.75x hoặc mở Transcript sau khi kiểm tra đáp án.', { 0: step.questionCount })
                : tr('Lắng nghe ngữ điệu và từ khóa chính để nắm nội dung cuộc hội thoại.')}
          </span>
        </div>
      </div>
    </section>
  );
}

/** Airy Japanese reading comprehension surface (18px text, line-height 1.9 + collapsible translation). */
function ReadingPassageCard({ step, detail, source, lessonPath }) {
  const { tr } = useLocale();
  const [translationOpen, setTranslationOpen] = useState(false);
  const passages = step.passages ?? [];

  if (step.practiceLoading && passages.length === 0) {
    return <SakuraLoader variant="section" context="lesson" label={tr('Đang tải đoạn văn bài đọc')} delay={120} />;
  }

  const parsedPassages = passages.map((p) => ({
    raw: p,
    sections: parsePassageSections(p.passageText || ''),
  }));
  const hasAnyTranslation = parsedPassages.some((entry) =>
    entry.sections.some((sec) => Boolean(sec.translationText)),
  );

  return (
    <section aria-label={tr('Đoạn văn bài đọc')} className="space-y-4">
      {hasAnyTranslation && (
        <div className="flex justify-end">
          <button
            type="button"
            aria-pressed={translationOpen}
            onClick={() => setTranslationOpen((prev) => !prev)}
            className="rp-focus rp-press inline-flex items-center gap-1.5 rounded-xl border border-rp-line bg-rp-surface px-3 py-1.5 text-xs font-bold text-rp-brand-strong hover:border-rp-brand-border hover:bg-rp-brand-tint/40"
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{translationOpen ? tr('Ẩn bản dịch') : tr('Hiện bản dịch')}</span>
          </button>
        </div>
      )}

      {parsedPassages.map(({ raw: p, sections }, idx) => (
        <article
          key={p.passageCode || idx}
          className="rounded-rp-card border border-rp-line bg-rp-surface p-5 shadow-rp-card sm:p-6"
        >
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <BookOpen className="h-4 w-4 text-rp-brand-strong" aria-hidden="true" />
            <h2 className="text-sm font-bold text-rp-brand-strong">
              {p.title || (passages.length > 1 ? `${tr('Bài đọc')} ${idx + 1}` : tr('Đoạn văn bài đọc'))}
            </h2>
          </div>

          {p.instructions && (
            <p className="mb-3 text-xs font-medium text-rp-text-2">{p.instructions}</p>
          )}

          {p.imageUrl && (
            <img src={p.imageUrl} alt="" loading="lazy" className="mb-4 max-h-80 w-auto max-w-full rounded-xl border border-rp-line object-contain" />
          )}

          {sections.length > 0 ? (
            <div className="space-y-5">
              {sections.map((sec, sIdx) => (
                <div key={sIdx} className={cx('space-y-3', sIdx > 0 && 'border-t border-rp-line pt-4')}>
                  {sec.heading && (
                    <h3 className="text-sm font-bold text-rp-brand-strong">{sec.heading}</h3>
                  )}
                  {sec.paragraphs.map((para, pIdx) => (
                    <p key={pIdx} lang="ja" className="rp-jp whitespace-pre-wrap break-words text-lg leading-[1.9] text-rp-text">
                      <Highlight text={para} id={`lesson-${detail.lessonId}-reading-${idx}-${sIdx}-${pIdx}`} source={source} />
                    </p>
                  ))}
                  {translationOpen && sec.translationText && (
                    <div className="rounded-xl border border-rp-brand-border/60 bg-rp-brand-tint/35 px-4 py-3 text-sm leading-relaxed text-rp-text-2">
                      <p className="mb-1 text-xs font-bold uppercase tracking-wider text-rp-brand-strong">
                        {tr('Bản dịch tiếng Việt')}
                      </p>
                      <p className="whitespace-pre-wrap break-words">
                        <Highlight text={sec.translationText} id={`lesson-${detail.lessonId}-reading-tr-${idx}-${sIdx}`} source={source} />
                      </p>
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : p.passageText ? (
            <p lang="ja" className="rp-jp whitespace-pre-wrap break-words text-lg leading-[1.9] text-rp-text">
              <Highlight text={p.passageText} id={`lesson-${detail.lessonId}-reading-${idx}`} source={source} />
            </p>
          ) : null}
        </article>
      ))}

      {(step.vocabularies ?? []).length > 0 && (
        <div className="rounded-rp-card border border-rp-line bg-rp-surface p-4 shadow-rp-xs">
          <p className="mb-2.5 text-xs font-bold uppercase tracking-wider text-rp-text-muted">{tr('Chú thích từ mới')}</p>
          <ul className="grid gap-2 sm:grid-cols-2">
            {step.vocabularies.map((v) => (
              <li key={v.vocabularyId ?? v.word} className="flex items-center justify-between gap-2 rounded-xl border border-rp-line bg-rp-bg-2 px-3 py-2">
                <div className="min-w-0">
                  <p lang="ja" className="rp-jp text-sm font-bold text-rp-text">
                    {v.word}
                    {v.reading && v.reading !== v.word && (
                      <span className="ml-1.5 text-xs font-normal text-rp-brand-strong">({v.reading})</span>
                    )}
                  </p>
                  <p className="text-xs text-rp-text-2">{v.meaning}</p>
                </div>
                <NotebookQuickSaveButton
                  kind="vocab"
                  vocabularyId={v.vocabularyId}
                  term={v.word}
                  reading={v.reading}
                  meaning={v.meaning}
                  sourceTitle={source}
                  sourcePath={lessonPath}
                />
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/**
 * Renders one knowledge / pre-practice step of the unified Lesson Player.
 */
export default function LessonKnowledgeSections({ step, page, detail, skillName, lessonPath = '', videoProps }) {
  const { tr } = useLocale();
  const activeStep = step || page;
  if (!activeStep || !detail) return null;

  const source = detail.title ? cleanLessonTitle(detail.title, detail.levelCode) : tr('Bài học');
  const part = activeStep.type || activeStep.part;

  if (part === STEP_TYPES.LESSON_MEDIA || part === 'content') {
    return <LessonBody detail={detail} skillName={skillName} source={source} videoProps={videoProps} />;
  }
  if (part === STEP_TYPES.PRE_LISTENING) {
    return <PreListeningCard step={activeStep} source={source} lessonPath={lessonPath} />;
  }
  if (part === STEP_TYPES.READING_PASSAGE) {
    return <ReadingPassageCard step={activeStep} detail={detail} source={source} lessonPath={lessonPath} />;
  }

  return (
    <ul className="grid gap-3">
      {(activeStep.items ?? []).map((item) => {
        const listPart = part === STEP_TYPES.VOCAB_LIST || part === 'vocab'
          ? 'vocab'
          : part === STEP_TYPES.KANJI_INTRO || part === 'kanji'
            ? 'kanji'
            : 'grammar';
        const key = itemKey(listPart, item);
        if (listPart === 'vocab') {
          return <VocabularyCard key={key} item={item} lessonId={detail.lessonId} source={source} lessonPath={lessonPath} />;
        }
        if (listPart === 'kanji') {
          return (
            <KanjiCard
              key={key}
              item={item}
              lessonId={detail.lessonId}
              source={source}
              lessonPath={lessonPath}
              vocabularies={activeStep.vocabularies ?? detail.vocabularies ?? []}
            />
          );
        }
        return <GrammarCard key={key} item={item} lessonId={detail.lessonId} source={source} lessonPath={lessonPath} />;
      })}
    </ul>
  );
}
