import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Eraser, HelpCircle, PenTool, RotateCcw, Undo2 } from 'lucide-react';
import HandwritingCanvas from '@/features/kanji/components/HandwritingCanvas.jsx';
import { recognizeHandwriting } from '@/features/kanji/utils/handwritingRecognitionEngine.js';
import { Badge, Button, cx } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';

const NOT_STUDIED_OPTION_ID = 0;

/**
 * Interactive Kanken Kanji Handwriting question for Placement Assessment.
 * Learner reads the hiragana reading, Sino-Vietnamese hint, Vietnamese meaning,
 * and context sentence, then draws the Kanji freehand and confirms one candidate.
 */
export default function PlacementKanjiHandwritingQuestion({
  question,
  value,
  onChange,
  disabled = false,
}) {
  const { tr, trf } = useLocale();
  const canvasRef = useRef(null);
  const requestIdRef = useRef(0);
  const timerRef = useRef(null);

  const [strokeCount, setStrokeCount] = useState(0);
  const [recognizing, setRecognizing] = useState(false);
  const [candidates, setCandidates] = useState([]);
  const [errorMsg, setErrorMsg] = useState('');

  const meta = question?.interactionData || {};
  const isNotStudied = value === NOT_STUDIED_OPTION_ID;
  const confirmedChar = typeof value === 'object' && value !== null ? (value.recognizedChar || '') : '';

  const runRecognition = useCallback(async (strokes, canvasSize) => {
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
      const res = await recognizeHandwriting({
        rawStrokes: strokes,
        canvasSize: canvasSize || 220,
        script: 'kanji',
        limit: 10,
      });
      if (requestIdRef.current !== reqId) return;
      setCandidates(res?.candidates || []);
    } catch {
      if (requestIdRef.current !== reqId) return;
      setErrorMsg(tr('Chưa nhận dạng được nét chữ. Bạn thử vẽ rõ hơn nhé.'));
    } finally {
      if (requestIdRef.current === reqId) setRecognizing(false);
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
      void runRecognition(snapshot, canvasSize || 220);
    }, 260);
  }, [runRecognition]);

  const handleConfirmCandidate = (char) => {
    if (!char || disabled) return;
    const topChars = candidates.slice(0, 6).map((c) => c.char).filter(Boolean);
    onChange({
      kind: 'kanji_handwriting',
      recognizedChar: char,
      strokeCount,
      candidates: topChars,
    });
  };

  const handleClearDrawing = () => {
    canvasRef.current?.clear();
    setStrokeCount(0);
    setCandidates([]);
    setErrorMsg('');
  };

  const handleUndoStroke = () => {
    canvasRef.current?.undo();
  };

  const handleResetAnswer = () => {
    handleClearDrawing();
    onChange(null);
  };

  const handleMarkNotStudied = () => {
    if (disabled) return;
    handleClearDrawing();
    onChange(NOT_STUDIED_OPTION_ID);
  };

  return (
    <div className="space-y-3.5" data-question-type="KanjiHandwriting">
      {/* Prompt & clue card (never reveals targetChar) */}
      <div className="rounded-xl border border-rp-line bg-rp-bg-2/60 p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          {meta.reading && (
            <Badge tone="brand" size="sm" icon={false}>
              {trf('Cách đọc: {0}', { 0: meta.reading })}
            </Badge>
          )}
          {meta.hanViet && (
            <Badge tone="neutral" size="sm" icon={false}>
              {trf('Hán Việt: {0}', { 0: meta.hanViet })}
            </Badge>
          )}
          {meta.strokeCountHint > 0 && (
            <Badge tone="neutral" size="sm" icon={false}>
              {trf('Gợi ý: {0} nét', { 0: meta.strokeCountHint })}
            </Badge>
          )}
        </div>

        {meta.meaning && (
          <p className="m-0 mt-2 text-sm font-semibold text-rp-text">
            {tr('Ý nghĩa')}: <span className="text-rp-brand-strong">{meta.meaning}</span>
          </p>
        )}

        {meta.contextSentence && (
          <p className="m-0 mt-1.5 rounded-lg border border-rp-line/70 bg-rp-surface px-3 py-2 font-jp text-sm text-rp-text">
            {meta.contextSentence}
          </p>
        )}
      </div>

      {/* Confirmed answer banner */}
      {confirmedChar && !isNotStudied && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rp-success-line bg-rp-success-bg/60 px-3.5 py-2.5">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-rp-success" />
            <span className="text-xs font-medium text-rp-text-2">{tr('Chữ Hán bạn đã chọn làm đáp án:')}</span>
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-rp-success-line bg-rp-surface font-jp text-2xl font-bold text-rp-text shadow-rp-xs">
              {confirmedChar}
            </span>
          </div>
          <Button type="button" variant="ghost" size="xs" icon={RotateCcw} onClick={handleResetAnswer} disabled={disabled}>
            {tr('Viết lại')}
          </Button>
        </div>
      )}

      {/* Drawing pad + candidates */}
      <div className="grid gap-4 md:grid-cols-[240px_minmax(0,1fr)]">
        <div className="flex flex-col items-center gap-2">
          <div className="rounded-xl border border-rp-line bg-rp-surface p-2 shadow-rp-xs">
            <HandwritingCanvas
              ref={canvasRef}
              size={220}
              strokeWidth={7}
              strokeColor="#1E293B"
              showGrid
              disabled={disabled}
              onChange={handleCanvasChange}
            />
          </div>
          <div className="flex w-[238px] items-center justify-between gap-1.5">
            <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-rp-text-muted">
              <PenTool className="h-3.5 w-3.5" />
              {trf('{0} nét', { 0: strokeCount })}
            </span>
            <div className="flex items-center gap-1">
              <Button type="button" variant="secondary" size="xs" icon={Undo2} onClick={handleUndoStroke} disabled={disabled || strokeCount === 0}>
                {tr('Hoàn tác')}
              </Button>
              <Button type="button" variant="secondary" size="xs" icon={Eraser} onClick={handleClearDrawing} disabled={disabled || strokeCount === 0}>
                {tr('Xóa')}
              </Button>
            </div>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-3 rounded-xl border border-rp-line bg-rp-surface p-3.5">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="m-0 text-xs font-bold uppercase tracking-wide text-rp-text-muted">
                {tr('Gợi ý nhận dạng chữ Hán')}
              </p>
              {recognizing && (
                <span className="text-[11.5px] font-medium text-rp-brand-strong">{tr('Đang nhận dạng…')}</span>
              )}
            </div>

            {errorMsg && (
              <p className="m-0 text-xs font-medium text-rp-danger">{errorMsg}</p>
            )}

            {candidates.length > 0 ? (
              <>
                <p className="m-0 text-xs text-rp-text-2">
                  {tr('Nhấn vào chữ Hán khớp với nét vẽ của bạn để xác nhận đáp án:')}
                </p>
                <div className="grid grid-cols-5 gap-2">
                  {candidates.map((cand) => {
                    const isPicked = confirmedChar === cand.char;
                    return (
                      <button
                        key={cand.char}
                        type="button"
                        disabled={disabled}
                        onClick={() => handleConfirmCandidate(cand.char)}
                        className={cx(
                          'flex h-12 items-center justify-center rounded-xl border font-jp text-2xl font-semibold transition-all',
                          isPicked
                            ? 'border-rp-brand bg-rp-brand text-white shadow-rp-xs'
                            : 'border-rp-line bg-rp-bg-2/50 text-rp-text hover:border-rp-brand hover:bg-rp-brand-tint/60',
                        )}
                      >
                        {cand.char}
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
              <div className="flex min-h-[112px] flex-col items-center justify-center rounded-lg border border-dashed border-rp-line bg-rp-bg-2/30 p-3 text-center">
                <p className="m-0 text-xs font-medium text-rp-text-2">
                  {tr('Hãy vẽ chữ Hán vào khung bên trái')}
                </p>
                <p className="m-0 mt-1 text-[11.5px] text-rp-text-muted">
                  {tr('Hệ thống sẽ tự động nhận dạng các ứng viên chữ Hán ngay khi bạn dừng nét.')}
                </p>
              </div>
            )}
          </div>

          <div className="border-t border-rp-line/70 pt-2.5">
            <button
              type="button"
              disabled={disabled}
              onClick={handleMarkNotStudied}
              className={cx(
                'inline-flex w-full items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors',
                isNotStudied
                  ? 'border-rp-brand bg-rp-brand-tint text-rp-brand-strong'
                  : 'border-rp-line bg-rp-bg-2/50 text-rp-text-2 hover:border-rp-brand-border hover:text-rp-text',
              )}
            >
              <HelpCircle className="h-3.5 w-3.5" />
              {isNotStudied ? tr('Đã đánh dấu: Tôi chưa học / chưa biết viết chữ này') : tr('Tôi chưa học, tôi không biết viết chữ này')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
