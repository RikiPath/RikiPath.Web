import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { LearnerShell } from '@/layouts';
import { PageContainer } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import KanjiLesson from '@/features/kanji/components/KanjiLesson.jsx';
import KanaLibraryView from '@/features/kanji/components/KanaLibraryView.jsx';
import KanaDetailView from '@/features/kanji/components/KanaDetailView.jsx';
import CharacterPracticeModal from '@/features/kanji/components/CharacterPracticeModal.jsx';
import HandwritingSearchModal from '@/features/kanji/components/HandwritingSearchModal.jsx';
import { getAllKanaVariants, getGojuonRows, getKanaMeta } from '@/features/kanji/components/kanaFamilies.js';
import { useKanjiLibrary } from '@/features/kanji/hooks/useKanjiLibrary.js';
import { useKanaWritingPractice } from '@/features/kanji/hooks/useKanaWritingPractice.js';
import { filterKanjiCatalog } from '@/features/kanji/utils/kanjiLibrary.js';

function getScriptFromParams(searchParams) {
  const raw = searchParams.get('type');
  if (raw === 'hiragana' || raw === 'katakana') return raw;
  return 'kanji';
}

function buildFilterSnapshot(script, params) {
  if (script === 'kanji') {
    return {
      level: params.get('level') || 'ALL',
      status: params.get('status') || 'all',
      q: params.get('q') || '',
      page: Math.max(1, Number(params.get('page')) || 1),
    };
  }
  return {
    scope: params.get('scope') === 'due' ? 'due' : 'all',
    q: params.get('q') || '',
  };
}

function applySnapshotToParams(nextParams, script, snap) {
  if (script === 'kanji') {
    if (snap?.level && snap.level !== 'ALL') nextParams.set('level', snap.level);
    if (snap?.status && snap.status !== 'all') nextParams.set('status', snap.status);
    if (snap?.q) nextParams.set('q', snap.q);
    if (snap?.page > 1) nextParams.set('page', String(snap.page));
  } else {
    if (snap?.scope === 'due') nextParams.set('scope', 'due');
    if (snap?.q) nextParams.set('q', snap.q);
  }
}

export default function KanjiWritingPracticePage() {
  const { tr } = useLocale();
  const [searchParams, setSearchParams] = useSearchParams();

  const script = getScriptFromParams(searchParams);
  const isKana = script === 'hiragana' || script === 'katakana';
  const selectedChar = searchParams.get('char') || '';

  // Script-scoped filter values stored in URL query params (browser Back/Forward friendly).
  const kanaScope = isKana && searchParams.get('scope') === 'due' ? 'due' : 'all';
  const kanaKeyword = isKana ? (searchParams.get('q') || '') : '';
  const kanjiKeyword = !isKana ? (searchParams.get('q') || '') : '';
  const kanjiLevel = !isKana ? (searchParams.get('level') || 'ALL') : 'ALL';
  const kanjiStatus = !isKana ? (searchParams.get('status') || 'all') : 'all';
  const kanjiPage = !isKana ? Math.max(1, Number(searchParams.get('page')) || 1) : 1;

  // Preserve per-script filters & scroll positions when entering detail or jumping scripts via Handwriting Search.
  const scrollByScriptRef = useRef({ hiragana: 0, katakana: 0, kanji: 0 });
  const filtersByScriptRef = useRef({});
  const prevLocationKeyRef = useRef(`${script}:${Boolean(selectedChar)}`);

  const [handwritingOpen, setHandwritingOpen] = useState(false);
  const [handwritingScope, setHandwritingScope] = useState(script);

  const [practiceModal, setPracticeModal] = useState({ open: false, script: null, mode: 'guide' });

  const kanaType = script === 'katakana' ? 'Katakana' : script === 'hiragana' ? 'Hiragana' : null;
  const kana = useKanaWritingPractice(kanaType, kanaScope);

  // Lazy-enable Kanji catalog on Hiragana/Katakana ONLY when user switches Handwriting Search into Kanji.
  const kanjiLibrary = useKanjiLibrary({
    enabled: !isKana || (handwritingOpen && handwritingScope === 'kanji'),
  });

  // Persist latest script filter snapshot synchronously in ref.
  useEffect(() => {
    filtersByScriptRef.current[script] = buildFilterSnapshot(script, searchParams);
  }, [script, searchParams]);

  // Restore scroll when returning from Character Detail -> Library (including browser Back button).
  useEffect(() => {
    const nextKey = `${script}:${Boolean(selectedChar)}`;
    const prevKey = prevLocationKeyRef.current;
    prevLocationKeyRef.current = nextKey;

    if (prevKey !== nextKey && !selectedChar) {
      const savedY = scrollByScriptRef.current[script] || 0;
      const frame = requestAnimationFrame(() => {
        window.scrollTo({ top: savedY, behavior: 'auto' });
      });
      return () => cancelAnimationFrame(frame);
    }
    if (prevKey !== nextKey && selectedChar) {
      const frame = requestAnimationFrame(() => {
        window.scrollTo({ top: 0, behavior: 'auto' });
      });
      return () => cancelAnimationFrame(frame);
    }
    return undefined;
  }, [script, selectedChar]);

  const updateParams = (mutator, { replace = false } = {}) => {
    const next = new URLSearchParams(searchParams);
    mutator(next);
    setSearchParams(next, { replace });
  };

  // Enrich active Kana items for detail & practice stepping
  const kanaQueueByChar = useMemo(() => {
    const map = new Map();
    for (const row of kana.queue || []) {
      if (row?.character) map.set(row.character, row);
    }
    return map;
  }, [kana.queue]);

  const resolveKanaItem = (char) => {
    if (!char) return null;
    const apiRow = kanaQueueByChar.get(char);
    const meta = getKanaMeta(char);
    if (!apiRow && !meta) return null;
    return {
      character: char,
      romaji: apiRow?.romaji || meta?.romaji || '',
      audioUrl: apiRow?.audioUrl || null,
      kanaCharacterId: apiRow?.kanaCharacterId ?? null,
      strokeCount: apiRow?.strokeCount ?? null,
      isNew: apiRow ? Boolean(apiRow.isNew) : true,
      practiced: Boolean(
        kana.practicedLocal?.has(char) ||
        apiRow?.practiced ||
        (apiRow && apiRow.isNew === false),
      ),
    };
  };

  const activeKanaItem = isKana && selectedChar ? resolveKanaItem(selectedChar) : null;

  // Ordered Kana list for Prev/Next navigation inside Detail and Shared Practice Modal
  const kanaNavList = useMemo(() => {
    if (!isKana) return [];
    const q = kanaKeyword.trim().toLowerCase();
    if (kanaScope === 'due') {
      const list = (kana.queue || [])
        .filter((row) => !q || row.character.includes(q) || String(row.romaji || '').toLowerCase().includes(q))
        .map((row) => row.character);
      return list;
    }
    if (q) {
      return getAllKanaVariants(script)
        .filter((entry) => entry.character.includes(q) || String(entry.romaji || '').toLowerCase().includes(q))
        .map((entry) => entry.character);
    }
    const meta = selectedChar ? getKanaMeta(selectedChar) : null;
    if (meta && meta.variantType !== 'basic') {
      return getAllKanaVariants(script).map((entry) => entry.character);
    }
    return getGojuonRows(script).flatMap((row) => row.cells.filter(Boolean).map((cell) => cell.character));
  }, [isKana, script, kanaScope, kanaKeyword, kana.queue, selectedChar]);

  const filteredKanjiList = useMemo(
    () => (
      isKana
        ? []
        : filterKanjiCatalog(kanjiLibrary.items, {
            keyword: kanjiKeyword,
            level: kanjiLevel,
            status: kanjiStatus,
          })
    ),
    [isKana, kanjiLibrary.items, kanjiKeyword, kanjiLevel, kanjiStatus],
  );

  const activeKanjiItem = useMemo(() => {
    if (isKana || !selectedChar) return null;
    return kanjiLibrary.items.find((row) => row.character === selectedChar) || null;
  }, [isKana, selectedChar, kanjiLibrary.items]);

  const kanjiNavItems = useMemo(() => {
    if (!activeKanjiItem) return [];
    const inFiltered = filteredKanjiList.some((row) => row.character === activeKanjiItem.character);
    return inFiltered ? filteredKanjiList : kanjiLibrary.items;
  }, [activeKanjiItem, filteredKanjiList, kanjiLibrary.items]);

  const selectCharacter = (targetChar, { replace = false } = {}) => {
    if (!selectedChar) {
      scrollByScriptRef.current[script] = window.scrollY || 0;
    }
    updateParams((next) => {
      next.set('type', script);
      next.set('char', targetChar);
    }, { replace });
  };

  const clearCharacterSelection = () => {
    kana.clearFeedback?.();
    kanjiLibrary.clearFeedback?.();
    updateParams((next) => {
      next.delete('char');
    });
  };

  const handleOpenHandwritingModal = () => {
    setHandwritingScope(script);
    setHandwritingOpen(true);
  };

  const handleHandwritingSelect = (candidate) => {
    setHandwritingOpen(false);
    if (!candidate?.char) return;
    const targetScript = candidate.script || script;

    if (!selectedChar) {
      scrollByScriptRef.current[script] = window.scrollY || 0;
    }
    filtersByScriptRef.current[script] = buildFilterSnapshot(script, searchParams);

    const nextParams = new URLSearchParams();
    nextParams.set('type', targetScript);
    if (targetScript === script) {
      applySnapshotToParams(nextParams, targetScript, buildFilterSnapshot(script, searchParams));
    } else {
      applySnapshotToParams(nextParams, targetScript, filtersByScriptRef.current[targetScript]);
    }
    nextParams.set('char', candidate.char);
    setSearchParams(nextParams);
  };

  const openPracticeModal = (targetScript, mode = 'guide') => {
    if (targetScript === 'kanji') kanjiLibrary.clearFeedback?.();
    else kana.clearFeedback?.();
    setPracticeModal({ open: true, script: targetScript, mode });
  };

  // Resolve current item & prev/next controls for the Shared Character Practice Modal
  const practiceScript = practiceModal.script || script;
  const isPracticeKana = practiceScript === 'hiragana' || practiceScript === 'katakana';
  const practiceItem = isPracticeKana ? activeKanaItem : activeKanjiItem;
  const practiceNavChars = isPracticeKana
    ? kanaNavList
    : kanjiNavItems.map((row) => row.character);
  const practiceIdx = practiceItem ? practiceNavChars.findIndex((c) => c === practiceItem.character) : -1;
  const practiceHasPrev = practiceIdx > 0;
  const practiceHasNext = practiceIdx >= 0 && practiceIdx < practiceNavChars.length - 1;

  const handlePracticeStep = (delta) => {
    if (practiceIdx < 0) return;
    const nextChar = practiceNavChars[practiceIdx + delta];
    if (!nextChar) return;
    kana.clearFeedback?.();
    kanjiLibrary.clearFeedback?.();
    selectCharacter(nextChar, { replace: true });
  };

  const handlePracticeSubmit = async ({ item, totalMistakes, score, practiceMode }) => {
    if (isPracticeKana) {
      return kana.submitResult({ item, totalMistakes });
    }
    return kanjiLibrary.submitResult({ item, totalMistakes, score, practiceMode });
  };

  return (
    <LearnerShell breadcrumb={tr('Riki - Viết')}>
      <PageContainer width="default" density="comfortable" className="pb-16 text-rp-text">
        {isKana ? (
          selectedChar ? (
            <KanaDetailView
              script={script}
              character={selectedChar}
              item={activeKanaItem}
              navList={kanaNavList}
              onBack={clearCharacterSelection}
              onSelectChar={(char) => selectCharacter(char, { replace: Boolean(selectedChar) })}
              onOpenPractice={(mode) => openPracticeModal(script, mode)}
            />
          ) : (
            <KanaLibraryView
              script={script}
              kana={kana}
              scope={kanaScope}
              keyword={kanaKeyword}
              onScopeChange={(val) => {
                updateParams((next) => {
                  next.set('type', script);
                  if (val === 'due') next.set('scope', 'due');
                  else next.delete('scope');
                  next.delete('char');
                });
              }}
              onKeywordChange={(val) => {
                updateParams((next) => {
                  next.set('type', script);
                  if (val) next.set('q', val);
                  else next.delete('q');
                }, { replace: true });
              }}
              onResetFilters={() => {
                updateParams((next) => {
                  next.set('type', script);
                  next.delete('scope');
                  next.delete('q');
                });
              }}
              onSelectChar={(row) => selectCharacter(row.character)}
              onOpenHandwritingSearch={handleOpenHandwritingModal}
            />
          )
        ) : (
          <KanjiLesson
            library={kanjiLibrary}
            keyword={kanjiKeyword}
            levelFilter={kanjiLevel}
            statusFilter={kanjiStatus}
            page={kanjiPage}
            selectedChar={selectedChar}
            onKeywordChange={(val) => {
              updateParams((next) => {
                next.set('type', 'kanji');
                if (val) next.set('q', val);
                else next.delete('q');
                next.delete('page');
              }, { replace: true });
            }}
            onLevelChange={(val) => {
              updateParams((next) => {
                next.set('type', 'kanji');
                if (val && val !== 'ALL') next.set('level', val);
                else next.delete('level');
                next.delete('page');
              });
            }}
            onStatusChange={(val) => {
              updateParams((next) => {
                next.set('type', 'kanji');
                if (val && val !== 'all') next.set('status', val);
                else next.delete('status');
                next.delete('page');
              });
            }}
            onPageChange={(nextPage) => {
              updateParams((next) => {
                next.set('type', 'kanji');
                if (nextPage > 1) next.set('page', String(nextPage));
                else next.delete('page');
              });
            }}
            onResetFilters={() => {
              updateParams((next) => {
                next.set('type', 'kanji');
                next.delete('q');
                next.delete('level');
                next.delete('status');
                next.delete('page');
              });
            }}
            onSelectChar={(char, opts) => selectCharacter(char, opts)}
            onClearSelection={clearCharacterSelection}
            onOpenHandwritingSearch={handleOpenHandwritingModal}
            onOpenPractice={(_item, mode) => openPracticeModal('kanji', mode)}
          />
        )}
      </PageContainer>

      <HandwritingSearchModal
        open={handwritingOpen}
        onClose={() => setHandwritingOpen(false)}
        defaultScript={script}
        kanjiCatalog={kanjiLibrary.items}
        onScopeChange={setHandwritingScope}
        onSelectResult={handleHandwritingSelect}
      />

      <CharacterPracticeModal
        open={Boolean(practiceModal.open && practiceItem)}
        onClose={() => setPracticeModal((prev) => ({ ...prev, open: false }))}
        script={practiceScript}
        item={practiceItem}
        mode={practiceModal.mode}
        onModeChange={(mode) => setPracticeModal((prev) => ({ ...prev, mode }))}
        hasPrev={practiceHasPrev}
        hasNext={practiceHasNext}
        onPrev={() => handlePracticeStep(-1)}
        onNext={() => handlePracticeStep(1)}
        onSubmitPractice={handlePracticeSubmit}
        submitting={isPracticeKana ? false : kanjiLibrary.submitting}
        lastResult={isPracticeKana ? kana.lastResult : kanjiLibrary.lastResult}
        saveError={isPracticeKana ? kana.saveError : kanjiLibrary.saveError}
      />
    </LearnerShell>
  );
}
