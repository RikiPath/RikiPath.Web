import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, HelpCircle, Mic, MicOff, RotateCcw } from 'lucide-react';
import { Badge, Button, cx } from '@/components/ui';
import PlacementTtsAudioPlayer from './PlacementTtsAudioPlayer.jsx';
import { useLocale } from '@/locales/locale.js';

const NOT_STUDIED_OPTION_ID = 0;

function getSpeechRecognitionCtor() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

/**
 * Interactive JSST Speaking Prompt question for Placement Assessment.
 * Plays the Japanese prompt via TTS, captures live Japanese voice via Web Speech API (ja-JP),
 * and lets the learner review/edit their Japanese transcript before saving.
 */
export default function PlacementSpeakingQuestion({
  question,
  value,
  onChange,
  disabled = false,
}) {
  const { tr } = useLocale();
  const recognitionRef = useRef(null);
  const saveTimerRef = useRef(null);
  const finalBufferRef = useRef('');

  const meta = question?.interactionData || {};
  const isNotStudied = value === NOT_STUDIED_OPTION_ID;
  const persistedTranscript = typeof value === 'object' && value !== null ? (value.transcript || '') : '';

  const [draftText, setDraftText] = useState(persistedTranscript);
  const [interimText, setInterimText] = useState('');
  const [recording, setRecording] = useState(false);
  const [micError, setMicError] = useState('');

  const speechSupported = Boolean(getSpeechRecognitionCtor());

  const commitTranscript = useCallback((nextText) => {
    const cleaned = String(nextText || '').trim();
    if (!cleaned) {
      onChange(null);
      return;
    }
    onChange({
      kind: 'speaking_prompt',
      transcript: cleaned,
    });
  }, [onChange]);

  const stopRecording = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors if recognition already ended.
      }
      recognitionRef.current = null;
    }
    setRecording(false);
    setInterimText('');
  }, []);

  useEffect(() => () => {
    stopRecording();
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
  }, [stopRecording]);

  const handleToggleRecording = () => {
    if (disabled) return;
    if (recording) {
      stopRecording();
      if (draftText.trim()) commitTranscript(draftText);
      return;
    }

    const SpeechRecognitionCtor = getSpeechRecognitionCtor();
    if (!SpeechRecognitionCtor) {
      setMicError(tr('Trình duyệt hiện tại chưa hỗ trợ nhận dạng giọng nói trực tiếp. Bạn có thể gõ câu trả lời tiếng Nhật vào ô bên dưới.'));
      return;
    }

    setMicError('');
    finalBufferRef.current = draftText.trim();

    const recognition = new SpeechRecognitionCtor();
    recognition.lang = 'ja-JP';
    recognition.continuous = true;
    recognition.interimResults = true;

    recognition.onstart = () => {
      setRecording(true);
    };

    recognition.onresult = (event) => {
      let interim = '';
      let addedFinal = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const chunk = event.results[i][0]?.transcript || '';
        if (event.results[i].isFinal) {
          addedFinal += chunk;
        } else {
          interim += chunk;
        }
      }

      if (addedFinal) {
        finalBufferRef.current = [finalBufferRef.current, addedFinal.trim()].filter(Boolean).join(' ');
        setDraftText(finalBufferRef.current);
        commitTranscript(finalBufferRef.current);
      }
      setInterimText(interim);
    };

    recognition.onerror = (event) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setMicError(tr('Chưa cấp quyền Micro. Hãy cho phép quyền Micro trên trình duyệt hoặc nhập câu trả lời tiếng Nhật bên dưới.'));
      } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
        setMicError(tr('Không thể thu âm lúc này. Bạn có thể thử lại hoặc nhập câu trả lời tiếng Nhật bên dưới.'));
      }
      setRecording(false);
      setInterimText('');
      recognitionRef.current = null;
    };

    recognition.onend = () => {
      setRecording(false);
      setInterimText('');
      recognitionRef.current = null;
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      setMicError(tr('Không thể khởi động Micro. Vui lòng thử lại.'));
      setRecording(false);
      recognitionRef.current = null;
    }
  };

  const handleManualTextChange = (e) => {
    const next = e.target.value;
    setDraftText(next);
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      commitTranscript(next);
    }, 450);
  };

  const handleClear = () => {
    stopRecording();
    setDraftText('');
    setInterimText('');
    finalBufferRef.current = '';
    onChange(null);
  };

  const handleMarkNotStudied = () => {
    if (disabled) return;
    stopRecording();
    setDraftText('');
    setInterimText('');
    finalBufferRef.current = '';
    onChange(NOT_STUDIED_OPTION_ID);
  };

  const hasSavedTranscript = !isNotStudied && Boolean(persistedTranscript.trim());

  return (
    <div className="space-y-3.5" data-question-type="SpeakingPrompt">
      {/* Scenario & Japanese Prompt card */}
      <div className="space-y-2.5 rounded-xl border border-rp-line bg-rp-bg-2/60 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {meta.scenario && (
            <Badge tone="brand" size="sm" icon={false}>
              {meta.scenario}
            </Badge>
          )}
          <Badge tone="neutral" size="sm" icon={false}>
            {tr('Phản xạ nói tiếng Nhật (JSST)')}
          </Badge>
        </div>

        {meta.promptJa && (
          <div className="space-y-2 rounded-lg border border-rp-line/80 bg-rp-surface p-3">
            <p className="m-0 font-jp text-[15px] font-semibold leading-relaxed text-rp-text">
              {meta.promptJa}
            </p>
            {meta.promptVi && (
              <p className="m-0 text-xs text-rp-text-2">{meta.promptVi}</p>
            )}
            <PlacementTtsAudioPlayer
              audioScript={meta.promptJa}
              defaultRate={meta.audioRate || 0.92}
              contextLabel={tr('Nghe câu hỏi của giám khảo (Tiếng Nhật)')}
              compact
            />
          </div>
        )}

        {Array.isArray(meta.suggestedPointsVi) && meta.suggestedPointsVi.length > 0 && (
          <div className="rounded-lg border border-rp-line/70 bg-rp-surface/70 px-3 py-2">
            <p className="m-0 text-[11.5px] font-bold text-rp-text-muted">{tr('Gợi ý ý chính nên trả lời:')}</p>
            <ul className="m-0 mt-1 list-disc space-y-0.5 pl-4 text-xs text-rp-text-2">
              {meta.suggestedPointsVi.map((point, idx) => (
                <li key={idx}>{point}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Voice recorder + transcript area */}
      <div className="space-y-3 rounded-xl border border-rp-line bg-rp-surface p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant={recording ? 'danger' : 'primary'}
              size="md"
              icon={recording ? MicOff : Mic}
              onClick={handleToggleRecording}
              disabled={disabled}
            >
              {recording ? tr('Dừng ghi âm') : tr('Bắt đầu nói (Micro JP)')}
            </Button>
            {(draftText || hasSavedTranscript) && (
              <Button type="button" variant="secondary" size="sm" icon={RotateCcw} onClick={handleClear} disabled={disabled}>
                {tr('Nói lại')}
              </Button>
            )}
          </div>

          {recording ? (
            <Badge tone="danger" size="sm" icon={false}>
              {tr('Đang thu âm tiếng Nhật…')}
            </Badge>
          ) : hasSavedTranscript ? (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-rp-success">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {tr('Đã ghi nhận câu trả lời')}
            </span>
          ) : null}
        </div>

        {micError && (
          <p className="m-0 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            {micError}
          </p>
        )}

        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-rp-text-2">
            {speechSupported
              ? tr('Nội dung tiếng Nhật đã nhận dạng (bạn có thể chỉnh sửa nếu cần):')
              : tr('Nhập câu trả lời bằng tiếng Nhật (Hiragana / Katakana / Kanji):')}
          </label>
          <textarea
            rows={3}
            disabled={disabled}
            value={interimText ? `${draftText}${draftText ? ' ' : ''}${interimText}` : draftText}
            onChange={handleManualTextChange}
            onBlur={() => commitTranscript(draftText)}
            placeholder={tr('Ví dụ: はじめまして。わたしは〜です。よろしくお願いします。')}
            className="w-full rounded-xl border border-rp-line bg-rp-bg-2/40 px-3 py-2.5 font-jp text-sm text-rp-text placeholder:font-sans placeholder:text-rp-text-muted focus:border-rp-brand focus:bg-rp-surface focus:outline-none"
          />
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
            {isNotStudied ? tr('Đã đánh dấu: Tôi chưa thể nói câu này') : tr('Tôi chưa học, tôi chưa thể nói câu này')}
          </button>
        </div>
      </div>
    </div>
  );
}
