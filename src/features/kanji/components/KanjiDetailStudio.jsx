import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  Bookmark,
  Mic,
  MicOff,
  PenLine,
  PlayCircle,
  Repeat,
  Volume2,
} from 'lucide-react';
import CharacterDetailCard from './CharacterDetailCard.jsx';
import KanjiStrokeStrip from './KanjiStrokeStrip.jsx';
import VocabWordWritingModal from './VocabWordWritingModal.jsx';
import { extractWritableWordChars } from '@/features/kanji/utils/vocabWriting.js';
import { getKanji, searchVocabulary } from '@/features/content-author/api/sharedBankApi.js';
import { submitKanjiPronunciation } from '@/features/kanji/api/kanjiWritingApi.js';
import { levelSortRank, parseJlptLevels } from '@/features/kanji/utils/kanjiLibrary.js';
import { bookmarkKanji, createNotebookList, getNotebookLists } from '@/features/notebook/api/notebookApi.js';
import SrsEnrollButton from '@/features/srs/components/SrsEnrollButton.jsx';
import {
  Badge,
  Button,
  ContextualErrorState,
  CustomSelect,
  Field,
  Modal,
  SakuraLoader,
  notify,
} from '@/components/ui';
import { useLocale } from '@/locales/locale.js';

function normalizeJapaneseReading(value) {
  return String(value || '')
    .replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60))
    .replace(/[.\-ー・、,，;；/／\s()（）「」!?！？。]/g, '')
    .trim();
}

function collectKanjiTargetReadings({ character, onYomi, kunYomi }) {
  const rawList = [
    ...String(onYomi || '').split(/[、,，;；/／\s]+/),
    ...String(kunYomi || '').split(/[、,，;；/／\s]+/),
  ]
    .map((entry) => entry.trim())
    .filter(Boolean);
  const targets = new Set();
  if (character) targets.add(character.trim());
  for (const raw of rawList) {
    const full = normalizeJapaneseReading(raw);
    if (full) targets.add(full);
    // Also accept the stem before okurigana dot (e.g. た.べる -> たべる and た).
    const stem = normalizeJapaneseReading(raw.split('.')[0]);
    if (stem && stem.length >= 2) targets.add(stem);
  }
  return [...targets];
}

function speakOrPlayKanji({ audioUrl, character, kunYomi, onYomi }) {
  if (audioUrl && typeof Audio !== 'undefined') {
    const audio = new Audio(audioUrl);
    audio.play().catch(() => {});
    return;
  }
  if (typeof window === 'undefined' || !window.speechSynthesis) return;
  const reading = String(kunYomi || onYomi || character || '').split(/[,、/\s]+/)[0];
  if (!reading) return;
  const utterance = new SpeechSynthesisUtterance(reading);
  utterance.lang = 'ja-JP';
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}

/**
 * Unified Kanji Character Detail view wrapped inside the single white Main Content Card matching Header width.
 * Keeps all domain metadata, readings, compact stroke preview, example vocabulary, SRS & Notebook actions,
 * while delegating stroke order guide and guided writing to the Shared Practice Modal.
 */
export default function KanjiDetailStudio({
  item,
  assessment = null,
  activeCert = null,
  activeCertLevelCodes = null,
  signedIn = false,
  onBack,
  onPrev,
  onNext,
  hasPrev = false,
  hasNext = false,
  positionLabel,
  onOpenPractice,
}) {
  const { tr, trf } = useLocale();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [strokeCountFromData, setStrokeCountFromData] = useState(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectedListId, setSelectedListId] = useState('');
  const [listeningPronunciation, setListeningPronunciation] = useState(false);
  const [pronunciationFeedback, setPronunciationFeedback] = useState(null);
  const [vocabLevelFilter, setVocabLevelFilter] = useState('ALL');
  const [vocabWritingModal, setVocabWritingModal] = useState({ open: false, initialIndex: 0 });
  const recognitionRef = useRef(null);

  useEffect(() => () => {
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    recognitionRef.current?.stop?.();
  }, [item?.character]);

  const detailQuery = useQuery({
    queryKey: ['kanji-detail', item.kanjiId],
    queryFn: () => getKanji(item.kanjiId),
    enabled: item.kanjiId > 0,
    staleTime: 5 * 60 * 1000,
  });

  const vocabQuery = useQuery({
    queryKey: ['kanji-vocab', item.character, 'v2'],
    queryFn: () => searchVocabulary(item.character, { pageSize: 60 }),
    enabled: Boolean(item.character),
    staleTime: 5 * 60 * 1000,
  });

  const listsQuery = useQuery({
    queryKey: ['notebook-lists', signedIn ? 'user' : 'anon'],
    queryFn: getNotebookLists,
    enabled: signedIn && pickerOpen,
    staleTime: 60 * 1000,
  });

  const saveBookmark = useMutation({
    mutationFn: async (chosenListId) => {
      let learnerNoteId = chosenListId ? Number(chosenListId) : 0;
      if (!learnerNoteId) {
        const lists = await getNotebookLists();
        if (lists.length > 1) {
          return { needsPicker: true, lists };
        }
        learnerNoteId = lists[0]?.id || (await createNotebookList({ name: 'Hán tự' }))?.id;
      }
      const res = await bookmarkKanji({ learnerNoteId, kanjiId: item.kanjiId });
      return { res };
    },
    onSuccess: (payload) => {
      if (payload?.needsPicker) {
        setSelectedListId(String(payload.lists[0]?.id || ''));
        setPickerOpen(true);
        return;
      }
      setPickerOpen(false);
      const res = payload?.res;
      if (res?.alreadyExists || res?.isExisting) {
        notify.info(tr('Chữ này đã có trong sổ tay'), '', { key: 'kanji-bm-dup' });
      } else {
        notify.success(tr('Đã lưu vào sổ tay.'), '', {
          key: 'kanji-bm-ok',
          action: { label: tr('Mở sổ tay'), onClick: () => navigate('/kanji-notebook/') },
        });
      }
      queryClient.invalidateQueries({ queryKey: ['notebook-lists'] });
      queryClient.invalidateQueries({ queryKey: ['notebook-tree'] });
      queryClient.invalidateQueries({ queryKey: ['notebook-saved-items'] });
    },
    onError: (err) => {
      const code = err?.data?.errorCode || err?.errorCode;
      notify.apiError(
        err,
        tr('Chưa lưu được chữ này'),
        code === 'SELF_STUDY_PACKAGE_REQUIRED' || err?.status === 403
          ? {
              action: {
                label: tr('Mua gói ngay'),
                onClick: () =>
                  navigate('/plans/', {
                    state: { from: { pathname: '/kanji-writing/' }, requiredFeatureLabel: tr('Sổ tay Hán tự') },
                  }),
              },
            }
          : undefined,
      );
    },
  });

  const detail = detailQuery.data;

  const activeCertLevelSetUpper = useMemo(
    () => (Array.isArray(activeCertLevelCodes) && activeCertLevelCodes.length > 0
      ? new Set(activeCertLevelCodes.map((c) => String(c || '').trim().toUpperCase()).filter(Boolean))
      : null),
    [activeCertLevelCodes],
  );

  const allVocabEntries = useMemo(() => {
    const rawItems = Array.isArray(vocabQuery.data?.items) ? vocabQuery.data.items : [];
    return rawItems
      .filter((row) => typeof row?.word === 'string' && row.word.includes(item.character))
      .map((row) => {
        const allLevels = parseJlptLevels([
          ...(Array.isArray(row.jlptLevels) ? row.jlptLevels : []),
          ...parseJlptLevels(row.jlptLevelName),
        ]);
        const scopedLevels = activeCertLevelSetUpper
          ? allLevels.filter((lvl) => activeCertLevelSetUpper.has(lvl.toUpperCase()))
          : allLevels;
        const levels = scopedLevels.length > 0 ? scopedLevels : allLevels;
        return {
          ...row,
          allLevels,
          levels,
          primaryRank: levels.length ? Math.min(...levels.map((c) => levelSortRank(c))) : 99,
        };
      })
      .sort((a, b) =>
        a.primaryRank - b.primaryRank
        || (a.word === item.character ? -1 : b.word === item.character ? 1 : 0)
        || a.word.length - b.word.length
        || a.word.localeCompare(b.word),
      );
  }, [vocabQuery.data, item.character, activeCertLevelSetUpper]);

  const vocabLevelCounts = useMemo(() => {
    const map = new Map();
    for (const row of allVocabEntries) {
      for (const lvl of row.levels) {
        map.set(lvl, (map.get(lvl) || 0) + 1);
      }
    }
    return [...map.entries()]
      .sort(([a], [b]) => levelSortRank(a) - levelSortRank(b) || a.localeCompare(b))
      .map(([code, count]) => ({ code, count }));
  }, [allVocabEntries]);

  const filteredVocabEntries = useMemo(() => {
    if (vocabLevelFilter === 'ALL') return allVocabEntries;
    const targetUpper = vocabLevelFilter.toUpperCase();
    return allVocabEntries.filter((row) => row.levels.some((lvl) => lvl.toUpperCase() === targetUpper));
  }, [allVocabEntries, vocabLevelFilter]);

  const writableVocabEntries = useMemo(
    () => filteredVocabEntries.filter((row) => extractWritableWordChars(row.word).length > 0),
    [filteredVocabEntries],
  );

  const openVocabWritingForRow = (row) => {
    const idx = writableVocabEntries.findIndex((entry) => entry.id === row.id);
    setVocabWritingModal({ open: true, initialIndex: idx >= 0 ? idx : 0 });
  };

  const mergedKanjiLevels = useMemo(() => {
    const allLevels = parseJlptLevels([
      ...(item.jlptLevels || []),
      ...(Array.isArray(detail?.jlptLevels) ? detail.jlptLevels : []),
      ...parseJlptLevels(detail?.jlptLevelName),
      ...allVocabEntries.flatMap((row) => row.allLevels || row.levels),
    ]);
    if (!activeCertLevelSetUpper) return allLevels;
    const scoped = allLevels.filter((lvl) => activeCertLevelSetUpper.has(lvl.toUpperCase()));
    return scoped.length > 0 ? scoped : allLevels;
  }, [item.jlptLevels, detail, allVocabEntries, activeCertLevelSetUpper]);

  const resolved = {
    id: item.kanjiId,
    character: item.character,
    meaning: item.meaning || detail?.meaning || '',
    sinoVietnamese: item.sinoVietnamese || detail?.sinoVietnamese || '',
    onYomi: item.onYomi || detail?.onYomi || '',
    kunYomi: item.kunYomi || detail?.kunYomi || '',
    strokeCount: strokeCountFromData || item.strokeCount || detail?.strokeCount || 0,
    audioUrl: item.audioUrl || detail?.audioUrl || null,
    jlptLevels: mergedKanjiLevels,
  };

  const notebookLists = listsQuery.data || [];

  const handleTogglePronunciationCheck = () => {
    if (listeningPronunciation) {
      recognitionRef.current?.stop?.();
      setListeningPronunciation(false);
      return;
    }
    const SpeechRec = typeof window !== 'undefined'
      ? (window.SpeechRecognition || window.webkitSpeechRecognition)
      : null;
    if (!SpeechRec) {
      setPronunciationFeedback({
        tone: 'warning',
        text: tr('Trình duyệt hiện chưa hỗ trợ nhận diện giọng nói tiếng Nhật. Bạn có thể bấm Nghe phát âm để luyện đọc theo.'),
      });
      return;
    }
    const recognition = new SpeechRec();
    recognition.lang = 'ja-JP';
    recognition.interimResults = false;
    recognition.maxAlternatives = 5;
    recognitionRef.current = recognition;
    setPronunciationFeedback(null);
    setListeningPronunciation(true);

    recognition.onresult = (event) => {
      const results = event?.results?.[0];
      const transcripts = [];
      if (results) {
        for (let i = 0; i < results.length; i += 1) {
          const text = String(results[i]?.transcript || '').trim();
          if (text) transcripts.push(text);
        }
      }
      const targets = collectKanjiTargetReadings(resolved);
      const matched = transcripts.some((spoken) => {
        const normalizedSpoken = normalizeJapaneseReading(spoken);
        return normalizedSpoken && targets.some((target) => (
          normalizedSpoken === target
          || normalizedSpoken.includes(target)
          || target.includes(normalizedSpoken)
        ));
      });
      const heard = transcripts[0] || '';
      setPronunciationFeedback(
        matched
          ? { tone: 'success', text: trf('Phát âm khớp ({0})! Đã lưu vào hồ sơ kỹ năng Kanji.', { 0: heard }) }
          : { tone: 'warning', text: trf('Hệ thống nghe được "{0}". Hãy nghe mẫu và thử đọc lại theo âm On/Kun.', { 0: heard || '—' }) },
      );
      setListeningPronunciation(false);
      if (signedIn && resolved?.id) {
        submitKanjiPronunciation({
          kanjiId: resolved.id,
          spokenText: heard,
          clientMatched: matched,
        })
          .then(() => {
            void queryClient.invalidateQueries({ queryKey: ['kanji-assessment-summary'] });
          })
          .catch(() => {
            // Không chặn UX luyện đọc nếu mất mạng tạm thời.
          });
      }
    };

    recognition.onerror = () => {
      setPronunciationFeedback({
        tone: 'warning',
        text: tr('Chưa nghe rõ giọng đọc. Hãy kiểm tra quyền micro và thử đọc lại.'),
      });
      setListeningPronunciation(false);
    };

    recognition.onend = () => {
      setListeningPronunciation(false);
    };

    try {
      recognition.start();
    } catch {
      setListeningPronunciation(false);
    }
  };

  return (
    <>
      <CharacterDetailCard
        backLabel="Quay lại thư viện Kanji"
        onBack={onBack}
        hasPrev={hasPrev}
        hasNext={hasNext}
        onPrev={onPrev}
        onNext={onNext}
        positionLabel={positionLabel}
      >
        {/* Hero specimen + identity + reading cards + practice CTA */}
        <div className="grid gap-6 md:grid-cols-[200px_1fr] md:items-start">
          <div className="mx-auto flex w-full max-w-[200px] flex-col items-center gap-3">
            <div className="flex h-36 w-36 items-center justify-center rounded-rp-card border border-rp-brand-border bg-rp-brand-tint/45 shadow-rp-xs sm:h-40 sm:w-40">
              <span lang="ja" className="rp-kanji text-[80px] font-medium leading-none text-rp-text">
                {resolved.character}
              </span>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <Button
                type="button"
                variant="soft"
                size="sm"
                icon={Volume2}
                onClick={() => speakOrPlayKanji(resolved)}
              >
                {tr('Nghe phát âm')}
              </Button>
              <Button
                type="button"
                variant={listeningPronunciation ? 'primary' : 'outline'}
                size="sm"
                icon={listeningPronunciation ? MicOff : Mic}
                onClick={handleTogglePronunciationCheck}
              >
                {listeningPronunciation ? tr('Đang nghe…') : tr('Luyện phát âm')}
              </Button>
            </div>
            {pronunciationFeedback && (
              <p
                role="status"
                className={`text-center text-xs font-medium ${
                  pronunciationFeedback.tone === 'success' ? 'text-rp-success' : 'text-rp-warning'
                }`}
              >
                {pronunciationFeedback.text}
              </p>
            )}
          </div>

          <div className="min-w-0 space-y-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {resolved.jlptLevels.map((lvl) => (
                  <Badge key={lvl} tone="brand" icon={false} size="sm">
                    {lvl}
                  </Badge>
                ))}
                <Badge tone="neutral" icon={false} size="sm">
                  {resolved.strokeCount || '?'} {tr('nét')}
                </Badge>
                {assessment?.writingScore != null && (
                  <Badge tone={assessment.writingScore >= 80 ? 'success' : 'warning'} icon={false} size="sm">
                    {trf('Viết: {0}%', { 0: assessment.writingScore })}
                  </Badge>
                )}
                {assessment?.readingAccuracyPercent != null && (
                  <Badge tone={assessment.readingAccuracyPercent >= 80 ? 'success' : 'warning'} icon={false} size="sm">
                    {trf('Đọc: {0}%', { 0: assessment.readingAccuracyPercent })}
                  </Badge>
                )}
              </div>

              <h2 className="pt-0.5 text-xl font-extrabold leading-snug text-rp-text sm:text-2xl">
                {resolved.meaning || tr('Chưa có nghĩa')}
              </h2>
              {resolved.sinoVietnamese && (
                <p className="text-sm font-bold text-rp-brand-strong">
                  {tr('Hán Việt')}: {resolved.sinoVietnamese}
                </p>
              )}
            </div>

            {/* Clean flat reading cells (#FAFAFB / #EEEEF0 inner card surface) */}
            <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-rp-input border border-rp-line/80 bg-rp-surface-subtle px-3 py-2.5">
                <dt className="text-[11px] font-semibold uppercase tracking-[0.07em] text-rp-brand-strong">
                  {tr('Hán Việt')}
                </dt>
                <dd className="mt-1 text-sm font-semibold text-rp-text">{resolved.sinoVietnamese || '—'}</dd>
              </div>
              <div className="rounded-rp-input border border-rp-line/80 bg-rp-surface-subtle px-3 py-2.5">
                <dt className="text-[11px] font-semibold uppercase tracking-[0.07em] text-rp-brand-strong">
                  {tr('Số nét')}
                </dt>
                <dd className="mt-1 text-sm font-semibold text-rp-text">
                  {resolved.strokeCount ? `${resolved.strokeCount} ${tr('nét')}` : '—'}
                </dd>
              </div>
              <div className="rounded-rp-input border border-rp-line/80 bg-rp-surface-subtle px-3 py-2.5">
                <dt className="text-[11px] font-semibold uppercase tracking-[0.07em] text-rp-brand-strong">
                  {tr('Onyomi')}
                </dt>
                <dd lang="ja" className="mt-1 text-sm text-rp-text">{resolved.onYomi || '—'}</dd>
              </div>
              <div className="rounded-rp-input border border-rp-line/80 bg-rp-surface-subtle px-3 py-2.5">
                <dt className="text-[11px] font-semibold uppercase tracking-[0.07em] text-rp-brand-strong">
                  {tr('Kunyomi')}
                </dt>
                <dd lang="ja" className="mt-1 text-sm text-rp-text">{resolved.kunYomi || '—'}</dd>
              </div>
            </dl>

            {/* Primary Practice Modal triggers + SRS / Notebook */}
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <Button
                type="button"
                variant="primary"
                icon={PenLine}
                onClick={() => onOpenPractice?.('practice')}
              >
                {tr('Luyện viết')}
              </Button>
              <Button
                type="button"
                variant="secondary"
                icon={PlayCircle}
                onClick={() => onOpenPractice?.('guide')}
              >
                {tr('Hướng dẫn nét viết')}
              </Button>

              {signedIn && (
                <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
                  <SrsEnrollButton
                    kanjiId={item.kanjiId}
                    cardType="Kanji"
                    sourceType="KanjiBank"
                    sourceId={item.kanjiId}
                    sourceLabel={resolved.character}
                    frontText={resolved.character}
                    backText={resolved.meaning || resolved.sinoVietnamese}
                    reading={[resolved.kunYomi, resolved.onYomi].filter(Boolean).join(' · ')}
                    meaning={resolved.meaning || resolved.sinoVietnamese}
                    jlptLevel={resolved.jlptLevels?.[0]}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    icon={Bookmark}
                    loading={saveBookmark.isPending}
                    onClick={() => saveBookmark.mutate('')}
                  >
                    {tr('Lưu vào Sổ tay')}
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Compact read-only stroke order preview strip */}
        <section aria-labelledby={`stroke-sec-${item.kanjiId}`} className="space-y-3 border-t border-rp-line pt-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id={`stroke-sec-${item.kanjiId}`} className="text-sm font-bold text-rp-text">
              {tr('Thứ tự viết từng nét')}
            </h3>
            <Button
              type="button"
              variant="soft"
              size="sm"
              icon={PlayCircle}
              onClick={() => onOpenPractice?.('guide')}
            >
              {tr('Xem hướng dẫn tương tác')}
            </Button>
          </div>

          <KanjiStrokeStrip
            character={item.character}
            onLoaded={(count) => setStrokeCountFromData(count)}
          />
        </section>

        {/* Multi-level vocabulary table */}
        <section aria-labelledby={`vocab-sec-${item.kanjiId}`} className="space-y-3 border-t border-rp-line pt-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 id={`vocab-sec-${item.kanjiId}`} className="text-sm font-bold text-rp-text">
                {activeCert ? trf('Từ vựng theo cấp độ · {0}', { 0: activeCert.name }) : tr('Từ vựng theo cấp độ')}
              </h3>
              <p className="mt-0.5 text-xs text-rp-text-muted">
                {trf('Một chữ Hán có thể xuất hiện ở nhiều cấp độ khác nhau thông qua các từ vựng ghép chứa chữ "{0}".', { 0: item.character })}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {writableVocabEntries.length > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="soft"
                  icon={PenLine}
                  onClick={() => {
                    const firstCompoundIdx = writableVocabEntries.findIndex(
                      (entry) => extractWritableWordChars(entry.word).length >= 2,
                    );
                    setVocabWritingModal({
                      open: true,
                      initialIndex: firstCompoundIdx >= 0 ? firstCompoundIdx : 0,
                    });
                  }}
                >
                  {tr('Luyện viết cặp chữ')}
                </Button>
              )}
              {vocabLevelCounts.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setVocabLevelFilter('ALL')}
                    className={`rp-focus rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors ${
                      vocabLevelFilter === 'ALL'
                        ? 'border-rp-brand bg-rp-brand-tint text-rp-brand-strong'
                        : 'border-rp-line bg-white text-rp-text-muted hover:border-rp-brand-border hover:text-rp-text'
                    }`}
                  >
                    {tr('Tất cả')} ({allVocabEntries.length})
                  </button>
                  {vocabLevelCounts.map(({ code, count }) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setVocabLevelFilter(code)}
                      className={`rp-focus rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors ${
                        vocabLevelFilter === code
                          ? 'border-rp-brand bg-rp-brand-tint text-rp-brand-strong'
                          : 'border-rp-line bg-white text-rp-text-muted hover:border-rp-brand-border hover:text-rp-text'
                      }`}
                    >
                      {code} ({count})
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {vocabQuery.isPending && allVocabEntries.length === 0 && (
            <SakuraLoader variant="inline" size={16} context="vocabulary" label={tr('Đang tìm từ có chữ này…')} delay={160} />
          )}

          {vocabQuery.isError && (
            <ContextualErrorState
              variant="inline"
              compact
              error={vocabQuery.error}
              title={tr('Chưa tải được danh sách từ vựng')}
              onRetry={() => vocabQuery.refetch()}
              retrying={vocabQuery.isFetching}
            />
          )}

          {!vocabQuery.isPending && !vocabQuery.isError && allVocabEntries.length === 0 && (
            <p className="rounded-rp-input border border-dashed border-rp-line bg-rp-surface-subtle px-3.5 py-2.5 text-[13px] text-rp-text-muted">
              {tr('Chưa có từ vựng chứa chữ này trong kho từ vựng.')}
            </p>
          )}

          {filteredVocabEntries.length > 0 && (
            <div className="overflow-x-auto rounded-rp-card border border-rp-line bg-white">
              <table className="w-full min-w-[520px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-rp-line bg-rp-surface-subtle text-xs font-semibold text-rp-text-muted">
                    <th scope="col" className="px-4 py-2.5">{tr('Từ vựng')}</th>
                    <th scope="col" className="px-4 py-2.5">{tr('Cách đọc')}</th>
                    <th scope="col" className="px-4 py-2.5">{tr('Ý nghĩa')}</th>
                    <th scope="col" className="px-4 py-2.5 text-right">{tr('Cấp độ tham khảo')}</th>
                    <th scope="col" className="px-4 py-2.5 text-right">{tr('Luyện viết')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rp-line/70">
                  {filteredVocabEntries.map((row) => {
                    const writableCount = extractWritableWordChars(row.word).length;
                    return (
                      <tr
                        key={row.id}
                        className="transition-colors hover:bg-rp-row-hover/60"
                      >
                        <td className="px-4 py-2.5 align-top">
                          <Link
                            to={`/vocabulary-detail/?id=${row.id}`}
                            lang="ja"
                            className="rp-link rp-kanji text-base font-semibold text-rp-text"
                          >
                            {row.word}
                          </Link>
                        </td>
                        <td lang="ja" className="px-4 py-2.5 align-top text-sm text-rp-text-2">
                          {row.reading || '—'}
                        </td>
                        <td className="px-4 py-2.5 align-top">
                          <p className="text-sm text-rp-text">{row.meaning || '—'}</p>
                          {row.exampleSentence && (
                            <p lang="ja" className="mt-0.5 text-xs text-rp-text-muted">{row.exampleSentence}</p>
                          )}
                        </td>
                        <td className="px-4 py-2.5 align-top text-right">
                          <div className="inline-flex flex-wrap justify-end gap-1">
                            {row.levels.length > 0 ? (
                              row.levels.map((lvl) => (
                                <Badge key={lvl} tone="brand" icon={false} size="sm">{lvl}</Badge>
                              ))
                            ) : (
                              <span className="text-xs text-rp-text-muted">—</span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-2.5 align-top text-right">
                          {writableCount > 0 ? (
                            <Button
                              type="button"
                              size="xs"
                              variant="outline"
                              icon={PenLine}
                              onClick={() => openVocabWritingForRow(row)}
                            >
                              {tr('Viết từ')}
                            </Button>
                          ) : (
                            <span className="text-xs text-rp-text-muted">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* SRS quick boundary link */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-rp-input border border-rp-line/80 bg-rp-surface-subtle px-4 py-3 text-xs text-rp-text-2">
          <span className="flex items-center gap-1.5">
            <Repeat aria-hidden="true" className="h-3.5 w-3.5 text-rp-brand-strong" />
            {tr('Ôn tập theo lịch lặp lại ngắt quãng nằm tại Ôn tập SRS.')}
          </span>
          <Link to="/daily-srs/" className="rp-link inline-flex items-center gap-1 font-semibold">
            {tr('Mở Ôn tập SRS')}
            <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
          </Link>
        </div>
      </CharacterDetailCard>

      <Modal
        variant="list"
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title="Chọn sổ tay để lưu Hán tự"
        size="sm"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setPickerOpen(false)}>
              {tr('Hủy')}
            </Button>
            <Button
              variant="primary"
              loading={saveBookmark.isPending}
              disabled={!selectedListId}
              onClick={() => saveBookmark.mutate(selectedListId)}
            >
              {tr('Lưu vào sổ tay')}
            </Button>
          </div>
        }
      >
        <Field label="Sổ tay cá nhân">
          <CustomSelect
            value={selectedListId}
            onChange={(val) => setSelectedListId(String(val))}
            options={notebookLists.map((list) => ({ value: String(list.id), label: list.name }))}
          />
        </Field>
      </Modal>
      <VocabWordWritingModal
        open={vocabWritingModal.open}
        onClose={() => setVocabWritingModal((prev) => ({ ...prev, open: false }))}
        words={writableVocabEntries}
        initialWordIndex={vocabWritingModal.initialIndex}
      />
    </>
  );
}
