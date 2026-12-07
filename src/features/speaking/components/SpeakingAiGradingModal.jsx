import { useId } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, RotateCcw, ShieldCheck } from 'lucide-react';
import { Button, HaruMascot, Modal } from '@/components/ui';
import { errorMessage as formatApiError } from '@/api/apiErrors.js';
import { useLocale } from '@/locales/locale.js';
import '@/features/learning-path/components/rikiGeneration.css';

function RikiSpeakingStage({ phase }) {
  const pose = phase === 'failed' ? 'confused' : 'thinking';
  const stagePhase = phase === 'failed' ? 'failed' : 'running';

  return (
    <div className="rp-riki-stage" data-phase={stagePhase} aria-hidden="true">
      <span className="rp-riki-stage__glow" />
      <span className="rp-riki-stage__orbit">
        <span className="rp-riki-stage__petal" />
        <span className="rp-riki-stage__petal rp-riki-stage__petal--b" />
      </span>
      <span className="rp-riki-stage__floor" />
      <span className="rp-riki-stage__actor">
        <HaruMascot pose={pose} size={124} />
      </span>
    </div>
  );
}

/**
 * Riki AI Mascot analyzing popup for Free-Form Japanese Speaking.
 * Reuses the exact 2.5D animated Riki stage pattern from RikiGenerationDialog
 * on the shared Modal primitive (no fake timer progress bars).
 */
export default function SpeakingAiGradingModal({
  open,
  phase,
  error,
  isQuotaError = false,
  creditsPreserved = true,
  plansState,
  onRetry,
  onClose,
}) {
  const { tr } = useLocale();
  const titleId = useId();
  const running = phase === 'running';

  const errorText = error
    ? typeof error === 'string'
      ? error
      : formatApiError(error, tr('Chưa đánh giá được bài nói lúc này.'))
    : tr('Chưa đánh giá được bài nói lúc này.');

  return (
    <Modal
      open={open}
      onClose={onClose}
      dismissible={!running}
      bare
      size="md"
      variant="info"
      labelledBy={titleId}
      className="sm:max-w-[460px]"
      bodyClassName="px-5 pb-6 pt-5 sm:px-7"
    >
      <div className="text-center" data-speaking-grading-phase={phase}>
        <RikiSpeakingStage phase={phase} />

        <p className="mt-1 text-[12px] font-semibold uppercase tracking-[0.08em] text-rp-brand-strong dark:text-rp-brand">
          {tr('Riki AI · Đánh giá luyện nói')}
        </p>

        <h2 id={titleId} className="mt-1.5 text-[20px] font-bold leading-7 tracking-[-0.015em] text-rp-text">
          {running
            ? tr('Riki đang phân tích bài nói của bạn')
            : tr('Riki chưa thể hoàn tất đánh giá')}
        </h2>

        <p className="mx-auto mt-2 max-w-[390px] text-[14px] leading-6 text-rp-text-muted" aria-live="polite">
          {running
            ? tr('Riki đang lắng nghe lại bản thu âm và đánh giá ngữ pháp, từ vựng, cách diễn đạt cùng mức độ tự nhiên.')
            : errorText}
        </p>

        {running && (
          <div className="mt-5 rounded-rp-card border border-rp-line bg-rp-muted/60 p-3.5 text-left" aria-live="polite">
            <ol className="space-y-2.5 text-[13.5px] leading-5">
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-rp-brand bg-rp-brand-tint">
                  <span className="rp-riki-step-pulse h-2 w-2 rounded-full bg-rp-brand" />
                </span>
                <span className="font-semibold text-rp-text">
                  {tr('Nhận dạng nội dung tiếng Nhật và đối chiếu ngữ cảnh')}
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-rp-line bg-rp-surface" />
                <span className="text-rp-text-muted">
                  {tr('Tổng hợp lỗi sai, giải thích tiếng Việt và gợi ý nói tự nhiên hơn')}
                </span>
              </li>
            </ol>
          </div>
        )}

        {phase === 'failed' && creditsPreserved && (
          <p className="mx-auto mt-4 inline-flex items-center gap-2 rounded-full border border-rp-brand-border bg-rp-brand-tint px-3.5 py-1.5 text-[13px] font-medium text-rp-brand-strong dark:text-rp-text">
            <ShieldCheck aria-hidden="true" className="h-4 w-4 dark:text-rp-brand" />
            {tr('Lượt AI của bạn vẫn được bảo toàn.')}
          </p>
        )}

        {phase === 'failed' && (
          <div className="mt-6 flex flex-col gap-2">
            {isQuotaError ? (
              <Button
                as={Link}
                to="/plans/"
                state={plansState}
                variant="primary"
                size="lg"
                iconRight={ArrowRight}
                className="w-full"
                onClick={onClose}
              >
                {tr('Bổ sung lượt AI')}
              </Button>
            ) : (
              <Button variant="primary" size="lg" icon={RotateCcw} className="w-full" onClick={onRetry}>
                {tr('Thử đánh giá lại')}
              </Button>
            )}
            <Button variant="ghost" size="md" className="self-center" onClick={onClose}>
              {tr('Đóng')}
            </Button>
          </div>
        )}
      </div>
    </Modal>
  );
}
