import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { LearnerShell } from '@/layouts';
import { PageContainer, notify } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import KanjiLesson from '@/features/kanji/components/KanjiLesson.jsx';
import KanaLibraryView from '@/features/kanji/components/KanaLibraryView.jsx';
import KanaDetailView from '@/features/kanji/components/KanaDetailView.jsx';
import CharacterPracticeModal from '@/features/kanji/components/CharacterPracticeModal.jsx';
import KanjiReadingAssessmentModal from '@/features/kanji/components/KanjiReadingAssessmentModal.jsx';
import HandwritingSearchModal from '@/features/kanji/components/HandwritingSearchModal.jsx';
import { getAllKanaVariants, getGojuonRows, getKanaMeta } from '@/features/kanji/components/kanaFamilies.js';
import { useKanjiLibrary } from '@/features/kanji/hooks/useKanjiLibrary.js';
import { useKanaWritingPractice } from '@/features/kanji/hooks/useKanaWritingPractice.js';
import { useAllCertificateLevelsQuery, useExamCertificateFilter } from '@/features/mock-test/hooks/useExamCertificateFilter.js';
import { filterKanjiCatalog } from '@/features/kanji/utils/kanjiLibrary.js';
import { getKanjiAssessmentSummary, submitKanjiWritingResult } from '@/features/kanji/api/kanjiWritingApi.js';

function getScriptFromParams(searchParams) {
  const raw = searchParams.get('type');
  if (raw === 'hiragana' || raw === 'katakana') return raw;
  return 'kanji';
}

function buildFilterSnapshot(script, params) {
  if (script === 'kanji') {
    return {
      cert: params.get('cert') || '',
      level: params.get('level') || 'ALL',
      q: params.get('q') || '',
      page: Math.max(1, Number(params.get('page')) || 1),
    };
  }
  return {
    q: params.get('q') || '',
  };
}

function applySnapshotToParams(nextParams, script, snap) {
  if (script === 'kanji') {
    if (snap?.cert) nextParams.set('cert', snap.cert);
    if (snap?.level && snap.level !== 'ALL') nextParams.set('level', snap.level);
    if (snap?.q) nextParams.set('q', snap.q);
    if (snap?.page > 1) nextParams.set('page', String(snap.page));
  } else if (snap?.q) {
    nextParams.set('q', snap.q);
  }
}

export default function KanjiWritingPracticePage() {
  const { tr } = useLocale();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const script = getScriptFromParams(searchParams);
  const isKana = script === 'hiragana' || script === 'katakana';
  const selectedChar = searchParams.get('char') || '';

  // Script-scoped filter values stored in URL query params (browser Back/Forward friendly).
  const kanaKeyword = isKana ? (searchParams.get('q') || '') : '';
  const kanjiKeyword = !isKana ? (searchParams.get('q') || '') : '';
  const kanjiCertParam = !isKana ? searchParams.get('cert') : null;
  const kanjiLevel = !isKana ? (searchParams.get('level') || 'ALL') : 'ALL';
  const kanjiPage = !isKana ? Math.max(1, Number(searchParams.get('page')) || 1) : 1;

  const certFilter = useExamCertificateFilter({
    certParam: kanjiCertParam,
    levelParam: kanjiLevel,
    enabled: !isKana,
  });
  const allCertLevelsQuery = useAllCertificateLevelsQuery(!isKana && !certFilter.activeCert);
  const activeCertLevelCodes = useMemo(() => {
    if (certFilter.activeCert) {
      return certFilter.levels.map((l) => String(l.code || l.name || '').trim()).filter(Boolean);
    }
    return null;
  }, [certFilter.activeCert, certFilter.levels]);

  // Preserve per-script filters & scroll positions when entering detail or jumping scripts via Handwriting Search.
  const scrollByScriptRef = useRef({ hiragana: 0, katakana: 0, kanji: 0 });
  const filtersByScriptRef = useRef({});
  const prevLocationKeyRef = useRef(`${script}:${Boolean(selectedChar)}`);

  const [handwritingOpen, setHandwritingOpen] = useState(false);
  const [handwritingScope, setHandwritingScope] = useState(script);

  const [practiceModal, setPracticeModal] = useState({ open: false, script: null, mode: 'guide' });
  const [readingAssessment, setReadingAssessment] = useState({ open: false, items: [] });

  const kanaType = script === 'katakana' ? 'Katakana' : script === 'hiragana' ? 'Hiragana' : null;
  const kana = useKanaWritingPractice(kanaType);

  // Lazy-enable Kanji catalog on Hiragana/Katakana ONLY when user switches Handwriting Search into Kanji.
  const kanjiLibrary = useKanjiLibrary({
    enabled: !isKana || (handwritingOpen && handwritingScope === 'kanji'),
  });

  const kanjiAssessmentQuery = useQuery({
    queryKey: ['kanji-assessment-summary'],
    queryFn: getKanjiAssessmentSummary,
    enabled: !isKana && Boolean(kanjiLibrary.signedIn),
    staleTime: 60 * 1000,
    retry: false,
  });
  const kanjiAssessmentSummary = kanjiAssessmentQuery.data || null;
  const priorityKanjiIds = useMemo(
    () => (kanjiAssessmentSummary?.items || []).filter((item) => item.needsPractice).map((item) => item.kanjiId),
    [kanjiAssessmentSummary],
  );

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
    };
  };

  const activeKanaItem = isKana && selectedChar ? resolveKanaItem(selectedChar) : null;

  // Ordered Kana list for Prev/Next navigation inside Detail and Shared Practice Modal
  const kanaNavList = useMemo(() => {
    if (!isKana) return [];
    const q = kanaKeyword.trim().toLowerCase();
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
  }, [isKana, script, kanaKeyword, selectedChar]);

  const filteredKanjiList = useMemo(
    () => (
      isKana
        ? []
        : filterKanjiCatalog(kanjiLibrary.items, {
            keyword: kanjiKeyword,
            level: kanjiLevel,
            allowedLevelCodes: activeCertLevelCodes,
          })
    ),
    [isKana, kanjiLibrary.items, kanjiKeyword, kanjiLevel, activeCertLevelCodes],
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
    selectCharacter(nextChar, { replace: true });
  };

  const handleKanjiWritingComplete = async (result) => {
    if (practiceScript !== 'kanji' || !Number.isInteger(result?.kanjiId) || result.kanjiId <= 0) return;
    try {
      await submitKanjiWritingResult(result);
      void queryClient.invalidateQueries({ queryKey: ['kanji-assessment-summary'] });
      void queryClient.invalidateQueries({ queryKey: ['adaptive-roadmap'] });
      notify.success(tr('Đã lưu kết quả luyện viết Kanji vào hồ sơ năng lực.'));
    } catch (error) {
      notify.apiError(error, tr('Chưa lưu được kết quả luyện viết Kanji.'), { key: 'kanji-writing-assessment' });
    }
  };

  return (
    <LearnerShell
      breadcrumb={
        script === 'hiragana'
          ? tr('Bảng chữ Hiragana')
          : script === 'katakana'
            ? tr('Bảng chữ Katakana')
            : tr('Kanji (Hán tự)')
      }
    >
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
              keyword={kanaKeyword}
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
            assessmentSummary={kanjiAssessmentSummary}
            certFilter={certFilter}
            allCertLevels={allCertLevelsQuery.levels}
            keyword={kanjiKeyword}
            levelFilter={kanjiLevel}
            page={kanjiPage}
            selectedChar={selectedChar}
            onCertChange={(nextCert) => {
              updateParams((next) => {
                next.set('type', 'kanji');
                if (nextCert) next.set('cert', nextCert);
                else next.delete('cert');
                next.delete('level');
                next.delete('page');
              });
            }}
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
                next.delete('page');
              });
            }}
            onSelectChar={(char, opts) => selectCharacter(char, opts)}
            onClearSelection={clearCharacterSelection}
            onOpenHandwritingSearch={handleOpenHandwritingModal}
            onOpenPractice={(_item, mode) => openPracticeModal('kanji', mode)}
            onOpenReadingAssessment={(items) => setReadingAssessment({ open: true, items })}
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
        onPracticeComplete={handleKanjiWritingComplete}
      />

      <KanjiReadingAssessmentModal
        open={readingAssessment.open}
        items={readingAssessment.items}
        priorityKanjiIds={priorityKanjiIds}
        onCompleted={() => {
          void queryClient.invalidateQueries({ queryKey: ['kanji-assessment-summary'] });
          void queryClient.invalidateQueries({ queryKey: ['adaptive-roadmap'] });
        }}
        onClose={() => setReadingAssessment((current) => ({ ...current, open: false }))}
      />
    </LearnerShell>
  );
}
