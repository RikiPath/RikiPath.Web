import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Eraser, Search, Undo2 } from 'lucide-react';
import HandwritingCanvas from './HandwritingCanvas.jsx';
import { recognizeHandwriting } from '@/features/kanji/utils/handwritingRecognitionEngine.js';
import {
  Badge,
  Button,
  ContextualErrorState,
  Modal,
  SakuraLoader,
  SegmentedControl,
  cx,
  notify,
} from '@/components/ui';
import { useLocale } from '@/locales/locale.js';

const SCRIPT_OPTIONS = [
  { value: 'hiragana', label: 'Hiragana' },
  { value: 'katakana', label: 'Katakana' },
  { value: 'kanji', label: 'Kanji' },
];

const INITIAL_VISIBLE_COUNT = 8;
const MAX_CANDIDATES = 12;

function HandwritingResultGrid({ candidates, script, showAll, onToggleShowAll, onPick }) {
  const { tr } = useLocale();
  const visible = showAll ? candidates : candidates.slice(0, INITIAL_VISIBLE_COUNT);

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-[0.07em] text-rp-text-muted">
          {tr('Chữ gợi ý phù hợp')}
        </p>
        {candidates.length > INITIAL_VISIBLE_COUNT && !showAll && (
          <button
            type="button"
            onClick={onToggleShowAll}
            className="rp-focus inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-rp-brand-strong hover:bg-rp-brand-tint/50"
          >
            <span>{tr('Xem thêm kết quả')}</span>
            <ChevronDown aria-hidden="true" className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {visible.map((candidate) => {
          const isKanji = script === 'kanji';
          const outOfLibrary = isKanji && !candidate.inLibrary;
          return (
            <button
              key={`${script}-${candidate.char}`}
              type="button"
              onClick={() => onPick(candidate)}
              className={cx(
                'rp-focus group flex items-center gap-3 rounded-rp-input border px-3 py-2.5 text-left transition-colors',
                outOfLibrary
                  ? 'border-rp-line/80 bg-rp-surface-subtle hover:border-rp-line-strong'
                  : 'border-rp-line bg-rp-surface hover:border-rp-brand-border hover:bg-rp-brand-tint/35',
              )}
            >
              <span
                lang="ja"
                className="rp-kanji flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-rp-line/80 bg-rp-bg-2 text-[28px] font-medium leading-none text-rp-text transition-colors group-hover:border-rp-brand-border group-hover:bg-white"
              >
                {candidate.char}
              </span>

              <div className="min-w-0 flex-1">
                {isKanji ? (
                  <>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-[13px] font-bold text-rp-brand-strong">
                        {candidate.sinoVietnamese || candidate.char}
                      </span>
                      {candidate.jlptLevels?.[0] ? (
                        <Badge tone="neutral" icon={false} size="sm">
                          {candidate.jlptLevels[0]}
                        </Badge>
                      ) : outOfLibrary ? (
                        <Badge tone="neutral" icon={false} size="sm">
                          {tr('Ngoài thư viện')}
                        </Badge>
                      ) : null}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-rp-text-2">
                      {candidate.meaning || `${candidate.strokeCount} ${tr('nét')}`}
                    </p>
                  </>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-bold text-rp-text">{candidate.romaji || candidate.char}</span>
                      {candidate.variantType === 'tenten' && (
                        <Badge tone="neutral" icon={false} size="sm">Dakuten</Badge>
                      )}
                      {candidate.variantType === 'maru' && (
                        <Badge tone="neutral" icon={false} size="sm">Handakuten</Badge>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-rp-text-muted">
                      {candidate.rowName ? tr(candidate.rowName) : `${candidate.strokeCount} ${tr('nét')}`}
                    </p>
                  </>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function HandwritingSearchModal({
  open,
  onClose,
  defaultScript = 'kanji',
  kanjiCatalog = [],
  onScopeChange,
  onSelectResult,
}) {
  const { tr, trf } = useLocale();
  const canvasRef = useRef(null);
  const requestIdRef = useRef(0);

  const [scope, setScope] = useState(defaultScript);
  const [strokeCount, setStrokeCount] = useState(0);
  const [isRecognizing, setIsRecognizing] = useState(false);
  const [results, setResults] = useState(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [recognitionError, setRecognitionError] = useState(null);
  const [showAllResults, setShowAllResults] = useState(false);

  const catalogByChar = useMemo(() => {
    const map = new Map();
    for (const item of Array.isArray(kanjiCatalog) ? kanjiCatalog : []) {
      if (item?.character && !map.has(item.character)) {
        map.set(item.character, item);
      }
    }
    return map;
  }, [kanjiCatalog]);

  const [prevOpen, setPrevOpen] = useState(false);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setScope(defaultScript);
      setStrokeCount(0);
      setResults(null);
      setHasSearched(false);
      setRecognitionError(null);
      setIsRecognizing(false);
      setShowAllResults(false);
    } else {
      setIsRecognizing(false);
    }
  }

  useEffect(() => {
    requestIdRef.current += 1;
  }, [open]);

  // Enrich previously recognized Kanji results if catalog finishes lazy-loading afterwards.
  const enrichedResults = useMemo(() => {
    if (!Array.isArray(results) || scope !== 'kanji' || catalogByChar.size === 0) return results;
    return results.map((hit) => {
      const entry = catalogByChar.get(hit.char);
      if (!entry) return hit;
      return {
        ...hit,
        kanjiId: entry.kanjiId,
        sinoVietnamese: entry.sinoVietnamese || '',
        meaning: entry.meaning || '',
        jlptLevelName: entry.jlptLevelName || '',
        jlptLevels: entry.jlptLevels || [],
        strokeCount: entry.strokeCount || hit.strokeCount,
        inLibrary: true,
        item: entry,
      };
    });
  }, [results, scope, catalogByChar]);

  const handleScopeSwitch = (nextScope) => {
    if (nextScope === scope) return;
    requestIdRef.current += 1;
    setScope(nextScope);
    setResults(null);
    setHasSearched(false);
    setRecognitionError(null);
    setIsRecognizing(false);
    setShowAllResults(false);
    onScopeChange?.(nextScope);
  };

  const handleCanvasChange = (strokes) => {
    requestIdRef.current += 1;
    setStrokeCount(strokes.length);
    setResults(null);
    setHasSearched(false);
    setRecognitionError(null);
    setIsRecognizing(false);
    setShowAllResults(false);
  };

  const handleUndo = () => {
    canvasRef.current?.undo();
  };

  const handleClear = () => {
    canvasRef.current?.clear();
  };

  const handleRecognize = async () => {
    const strokes = canvasRef.current?.getStrokes() || [];
    const canvasSize = canvasRef.current?.getCanvasSize() || 300;
    if (!strokes.length || isRecognizing) return;

    const myReqId = requestIdRef.current + 1;
    requestIdRef.current = myReqId;
    setIsRecognizing(true);
    setRecognitionError(null);
    setShowAllResults(false);

    // Yield once so loading feedback renders cleanly before vector recognition runs.
    await new Promise((resolve) => setTimeout(resolve, 0));
    if (requestIdRef.current !== myReqId) return;

    try {
      const res = await recognizeHandwriting({
        rawStrokes: strokes,
        canvasSize,
        script: scope,
        limit: MAX_CANDIDATES,
        catalogByChar: scope === 'kanji' ? catalogByChar : null,
      });
      if (requestIdRef.current !== myReqId) return;
      setResults(res.candidates);
      setHasSearched(true);
    } catch (err) {
      if (requestIdRef.current !== myReqId) return;
      setRecognitionError(err);
      setHasSearched(false);
    } finally {
      if (requestIdRef.current === myReqId) {
        setIsRecognizing(false);
      }
    }
  };

  const handlePickCandidate = (candidate) => {
    if (candidate.script === 'kanji' && !candidate.inLibrary) {
      notify.info(
        trf('Chữ {0} chưa có trong thư viện RikiPath hiện tại.', { 0: candidate.char }),
        '',
        { key: `kanji-missing-${candidate.char}` },
      );
      return;
    }
    onSelectResult?.(candidate);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      surface="white"
      title="Tìm chữ bằng nét vẽ"
      description="Vẽ một chữ vào ô bên dưới rồi bấm Nhận dạng để tìm nhanh trong thư viện."
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SegmentedControl
            label={tr('Loại chữ tìm kiếm')}
            value={scope}
            onChange={handleScopeSwitch}
            options={SCRIPT_OPTIONS}
          />
          <span className="text-xs text-rp-text-muted">
            {strokeCount > 0
              ? trf('{0} nét đã vẽ', { 0: strokeCount })
              : tr('Hỗ trợ Hiragana, Katakana (gồm dakuten/handakuten) và Kanji.')}
          </span>
        </div>

        <HandwritingCanvas
          ref={canvasRef}
          maxSize={296}
          minSize={220}
          disabled={isRecognizing}
          onChange={handleCanvasChange}
          ariaLabel={tr('Khung vẽ nét chữ để tìm kiếm')}
        />

        <div className="flex flex-wrap items-center justify-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="md"
            icon={Undo2}
            disabled={strokeCount === 0 || isRecognizing}
            onClick={handleUndo}
          >
            {tr('Hoàn tác')}
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="md"
            icon={Eraser}
            disabled={strokeCount === 0 || isRecognizing}
            onClick={handleClear}
          >
            {tr('Xóa hết')}
          </Button>
          <Button
            type="button"
            variant="primary"
            size="md"
            icon={Search}
            loading={isRecognizing}
            disabled={strokeCount === 0 || isRecognizing}
            onClick={handleRecognize}
          >
            {tr('Nhận dạng')}
          </Button>
        </div>

        {(isRecognizing || recognitionError || hasSearched) && (
          <div className="border-t border-rp-line pt-4">
            {isRecognizing && (
              <div className="flex justify-center py-3">
                <SakuraLoader variant="inline" size={18} context="writing" label={tr('Đang nhận dạng nét vẽ…')} />
              </div>
            )}

            {!isRecognizing && recognitionError && (
              <ContextualErrorState
                variant="inline"
                compact
                error={recognitionError}
                title={tr('Chưa thể nhận dạng nét vẽ lúc này')}
                onRetry={handleRecognize}
              />
            )}

            {!isRecognizing && !recognitionError && hasSearched && Array.isArray(enrichedResults) && enrichedResults.length === 0 && (
              <p className="rounded-rp-input border border-rp-line bg-rp-surface-subtle px-4 py-3 text-center text-sm text-rp-text-2">
                {tr('Chưa tìm thấy chữ phù hợp. Bạn hãy thử viết rõ hơn hoặc kiểm tra lại loại chữ đang chọn.')}
              </p>
            )}

            {!isRecognizing && !recognitionError && Array.isArray(enrichedResults) && enrichedResults.length > 0 && (
              <HandwritingResultGrid
                candidates={enrichedResults}
                script={scope}
                showAll={showAllResults}
                onToggleShowAll={() => setShowAllResults(true)}
                onPick={handlePickCandidate}
              />
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
