import { useCallback, useEffect, useRef, useState } from 'react';
import { CornerDownLeft, Delete, Eraser, PenTool, Space, Undo2 } from 'lucide-react';
import HandwritingCanvas from '@/features/kanji/components/HandwritingCanvas.jsx';
import { recognizeHandwriting } from '@/features/kanji/utils/handwritingRecognitionEngine.js';
import { Button, SegmentedControl, cx } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';

const SCRIPT_OPTIONS = [
  { value: 'all', label: 'Tất cả' },
  { value: 'kanji', label: 'Kanji' },
  { value: 'hiragana', label: 'Hiragana' },
  { value: 'katakana', label: 'Katakana' },
];

const QUICK_PUNCTUATION = ['。', '、', '「', '」', '・', 'ー', '？', '！'];

/**
 * Inline Japanese handwriting pad for writing essays & sentences directly on the web.
 * Auto-recognizes drawn strokes (Kanji, Hiragana, Katakana) and inserts picked characters
 * into the parent textarea, then clears the pad for continuous writing.
 */
export default function JapaneseHandwritingPad({
  onInsert,
  onBackspace,
  onCommand,
  disabled = false,
  variant = 'desktop',
}) {
  const { tr, trf } = useLocale();
  const canvasRef = useRef(null);
  const requestIdRef = useRef(0);
  const timerRef = useRef(null);

  const [script, setScript] = useState('all');
  const [strokeCount, setStrokeCount] = useState(0);
  const [recognizing, setRecognizing] = useState(false);
  const [candidates, setCandidates] = useState([]);
  const [errorMsg, setErrorMsg] = useState('');

  const runRecognition = useCallback(async (strokes, canvasSize, activeScript) => {
    if (!strokes || strokes.length === 0) {
      setCandidates([]);
      setRecognizing(false);
      setErrorMsg('');
      return;
    }

    const reqId = requestIdRef.current + 1;
    requestIdRef.current = reqId;
    setRecognizing(true);
    setErrorMsg('');

    try {
      let merged = [];
      if (activeScript === 'all') {
        const [kanjiRes, hiraRes, kataRes] = await Promise.all([
          recognizeHandwriting({ rawStrokes: strokes, canvasSize, script: 'kanji', limit: 6 }),
          recognizeHandwriting({ rawStrokes: strokes, canvasSize, script: 'hiragana', limit: 5 }),
          recognizeHandwriting({ rawStrokes: strokes, canvasSize, script: 'katakana', limit: 4 }),
        ]);
        const seen = new Set();
        merged = [
          ...(kanjiRes?.candidates || []),
          ...(hiraRes?.candidates || []),
          ...(kataRes?.candidates || []),
        ]
          .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
          .filter((item) => {
            if (!item?.char || seen.has(item.char)) return false;
            seen.add(item.char);
            return true;
          })
          .slice(0, 12);
      } else {
        const res = await recognizeHandwriting({
          rawStrokes: strokes,
          canvasSize,
          script: activeScript,
          limit: 12,
        });
        merged = res?.candidates || [];
      }

      if (requestIdRef.current !== reqId) return;
      setCandidates(merged);
    } catch {
      if (requestIdRef.current !== reqId) return;
      setErrorMsg(tr('Chưa nhận dạng được nét chữ. Bạn thử vẽ lại nhé.'));
    } finally {
      if (requestIdRef.current === reqId) {
        setRecognizing(false);
      }
    }
  }, [tr]);

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  const handleCanvasChange = useCallback((strokes, canvasSize) => {
    setStrokeCount(strokes.length);
    if (timerRef.current) clearTimeout(timerRef.current);
    if (!strokes.length) {
      requestIdRef.current += 1;
      setCandidates([]);
      setRecognizing(false);
      setErrorMsg('');
      return;
    }
    const snapshot = strokes.map((s) => s.slice());
    timerRef.current = setTimeout(() => {
      void runRecognition(snapshot, canvasSize || 240, script);
    }, 280);
  }, [runRecognition, script]);

  const handleScriptChange = (nextScript) => {
    setScript(nextScript);
    const strokes = canvasRef.current?.getStrokes() || [];
    const canvasSize = canvasRef.current?.getCanvasSize() || 240;
    if (strokes.length > 0) {
      void runRecognition(strokes, canvasSize, nextScript);
    }
  };

  const handlePickChar = (char) => {
    if (!char || disabled) return;
    onInsert?.(char);
    canvasRef.current?.clear();
    setStrokeCount(0);
    setCandidates([]);
    setErrorMsg('');
  };

  const isMobile = variant === 'mobile';

  const handleSpace = () => {
    if (onCommand) onCommand('space');
    else onInsert?.('　');
  };

  const handleNewline = () => {
    if (onCommand) onCommand('newline');
    else onInsert?.('\n');
  };

  const handleBackspace = () => {
    if (onCommand) onCommand('backspace');
    else onBackspace?.();
  };

  if (isMobile) {
    return (
      <div data-testid="japanese-handwriting-pad-mobile" className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <SegmentedControl
            size="sm"
            label={tr('Loại chữ nhận dạng')}
            value={script}
            onChange={handleScriptChange}
            options={SCRIPT_OPTIONS.map((opt) => ({ value: opt.value, label: tr(opt.label) }))}
          />
          {recognizing && (
            <span className="shrink-0 text-[11px] font-medium text-rp-brand-strong">
              {tr('Đang nhận dạng…')}
            </span>
          )}
        </div>

        {/* Horizontal swipeable/grid candidate strip right above the canvas for fast thumb picking */}
        <div className="min-h-[64px] rounded-2xl border border-rp-line bg-white p-2 shadow-xs">
          {errorMsg ? (
            <p className="py-3 text-center text-xs text-rp-danger">{errorMsg}</p>
          ) : candidates.length > 0 ? (
            <div className="flex gap-1.5 overflow-x-auto pb-0.5">
              {candidates.map((item, idx) => (
                <button
                  key={`${item.char}-${idx}`}
                  type="button"
                  lang="ja"
                  disabled={disabled}
                  onClick={() => handlePickChar(item.char)}
                  className={cx(
                    'rp-focus flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border text-[26px] font-medium leading-none active:scale-95 transition-transform disabled:opacity-50',
                    idx === 0
                      ? 'border-rp-brand bg-rp-brand-tint/70 text-rp-brand-strong'
                      : 'border-rp-line bg-rp-bg-2/50 text-rp-text',
                  )}
                  title={trf('Gửi chữ "{0}"', { 0: item.char })}
                >
                  {item.char}
                </button>
              ))}
            </div>
          ) : (
            <p className="py-3.5 text-center text-xs text-rp-text-muted">
              {tr('Viết chữ ở khung bên dưới rồi chạm chữ gợi ý tại đây để gửi lên máy tính.')}
            </p>
          )}
        </div>

        {/* Large touch drawing canvas */}
        <div className="flex flex-col items-center gap-2">
          <HandwritingCanvas
            ref={canvasRef}
            maxSize={340}
            minSize={240}
            disabled={disabled}
            onChange={handleCanvasChange}
            ariaLabel={tr('Khung vẽ chữ tiếng Nhật trên điện thoại')}
          />
          <div className="flex w-full max-w-[340px] items-center justify-between gap-2">
            <span className="text-xs tabular-nums text-rp-text-muted">
              {strokeCount > 0 ? trf('{0} nét', { 0: strokeCount }) : tr('Vẽ bằng ngón tay hoặc bút')}
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                icon={Undo2}
                disabled={disabled || strokeCount === 0}
                onClick={() => canvasRef.current?.undo()}
              >
                {tr('Hoàn tác')}
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                icon={Eraser}
                disabled={disabled || strokeCount === 0}
                onClick={() => canvasRef.current?.clear()}
              >
                {tr('Xóa')}
              </Button>
            </div>
          </div>
        </div>

        {/* Punctuation & editing actions */}
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          {QUICK_PUNCTUATION.map((mark) => (
            <button
              key={mark}
              type="button"
              lang="ja"
              disabled={disabled}
              onClick={() => onInsert?.(mark)}
              className="rp-focus flex h-10 min-w-10 items-center justify-center rounded-xl border border-rp-line bg-white px-2.5 text-base font-medium text-rp-text active:bg-rp-brand-tint/40 disabled:opacity-50"
            >
              {mark}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            icon={Space}
            disabled={disabled}
            onClick={handleSpace}
          >
            {tr('Cách')}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            icon={CornerDownLeft}
            disabled={disabled}
            onClick={handleNewline}
          >
            {tr('Xuống dòng')}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            icon={Delete}
            disabled={disabled}
            onClick={handleBackspace}
          >
            {tr('Xóa lùi')}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="japanese-handwriting-pad"
      className="mt-3 rounded-rp-card border border-rp-brand-border/60 bg-rp-surface p-3.5 shadow-sm sm:p-4"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-rp-brand-tint text-rp-brand-strong">
            <PenTool aria-hidden="true" className="h-3.5 w-3.5" />
          </span>
          <div>
            <p className="text-xs font-semibold text-rp-text">{tr('Bảng viết tay tiếng Nhật')}</p>
            <p className="text-[11px] text-rp-text-muted">
              {tr('Vẽ chữ bằng chuột, cảm ứng hoặc bút — bấm vào chữ gợi ý để chèn vào bài viết.')}
            </p>
          </div>
        </div>
        <SegmentedControl
          size="sm"
          label={tr('Loại chữ nhận dạng')}
          value={script}
          onChange={handleScriptChange}
          options={SCRIPT_OPTIONS.map((opt) => ({ value: opt.value, label: tr(opt.label) }))}
        />
      </div>

      <div className="grid gap-4 md:grid-cols-[248px_minmax(0,1fr)] md:items-start">
        {/* Left: Drawing Canvas + Stroke Controls */}
        <div className="flex flex-col items-center gap-2.5">
          <HandwritingCanvas
            ref={canvasRef}
            maxSize={240}
            minSize={200}
            disabled={disabled}
            onChange={handleCanvasChange}
            ariaLabel={tr('Khung vẽ chữ tiếng Nhật trực tiếp')}
          />
          <div className="flex w-full items-center justify-between gap-2">
            <span className="text-[11px] tabular-nums text-rp-text-muted">
              {strokeCount > 0 ? trf('{0} nét', { 0: strokeCount }) : tr('Bắt đầu vẽ nét đầu tiên')}
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="secondary"
                size="xs"
                icon={Undo2}
                disabled={disabled || strokeCount === 0}
                onClick={() => canvasRef.current?.undo()}
              >
                {tr('Hoàn tác')}
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="xs"
                icon={Eraser}
                disabled={disabled || strokeCount === 0}
                onClick={() => canvasRef.current?.clear()}
              >
                {tr('Xóa bảng')}
              </Button>
            </div>
          </div>
        </div>

        {/* Right: Recognized Candidates + Quick Punctuation */}
        <div className="flex min-w-0 flex-col gap-3">
          <div className="min-h-[144px] rounded-xl border border-rp-line bg-rp-bg-2/70 p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-rp-text-muted">
                {tr('Chữ nhận dạng (bấm để chèn)')}
              </span>
              {recognizing && (
                <span className="text-[11px] font-medium text-rp-brand-strong">
                  {tr('Đang nhận dạng…')}
                </span>
              )}
            </div>

            {errorMsg ? (
              <p className="py-6 text-center text-xs text-rp-danger">{errorMsg}</p>
            ) : candidates.length > 0 ? (
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                {candidates.map((item, idx) => (
                  <button
                    key={`${item.char}-${idx}`}
                    type="button"
                    lang="ja"
                    disabled={disabled}
                    onClick={() => handlePickChar(item.char)}
                    className={cx(
                      'rp-focus flex h-12 items-center justify-center rounded-xl border text-[24px] font-medium leading-none transition-colors disabled:opacity-50',
                      idx === 0
                        ? 'border-rp-brand bg-rp-brand-tint/60 text-rp-brand-strong hover:bg-rp-brand-tint'
                        : 'border-rp-line bg-white text-rp-text hover:border-rp-brand-border hover:bg-rp-brand-tint/30',
                    )}
                    title={trf('Chèn chữ "{0}"', { 0: item.char })}
                  >
                    {item.char}
                  </button>
                ))}
              </div>
            ) : (
              <p className="py-8 text-center text-xs text-rp-text-muted">
                {tr('Vẽ một chữ Kanji, Hiragana hoặc Katakana vào khung bên trái để hiện danh sách chữ gợi ý tại đây.')}
              </p>
            )}
          </div>

          {/* Quick Japanese punctuation & editing bar */}
          <div className="flex flex-wrap items-center gap-1.5">
            {QUICK_PUNCTUATION.map((mark) => (
              <button
                key={mark}
                type="button"
                lang="ja"
                disabled={disabled}
                onClick={() => onInsert?.(mark)}
                className="rp-focus flex h-8 min-w-8 items-center justify-center rounded-lg border border-rp-line bg-white px-2 text-sm font-medium text-rp-text hover:border-rp-brand-border hover:bg-rp-brand-tint/30 disabled:opacity-50"
              >
                {mark}
              </button>
            ))}
            <Button
              type="button"
              variant="outline"
              size="xs"
              icon={Space}
              disabled={disabled}
              onClick={() => onInsert?.('　')}
            >
              {tr('Cách')}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="xs"
              icon={CornerDownLeft}
              disabled={disabled}
              onClick={() => onInsert?.('\n')}
            >
              {tr('Xuống dòng')}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="xs"
              icon={Delete}
              disabled={disabled}
              onClick={() => onBackspace?.()}
            >
              {tr('Xóa lùi')}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
