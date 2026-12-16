import { useId } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, Minimize2, RotateCcw, ShieldCheck } from 'lucide-react';
import { Button, HaruMascot, Modal, ProgressBar, cx } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import { GENERATION_STAGES, describeGenerationFailure, stageIndex } from '../learningPathGenerationModel.js';
import './rikiGeneration.css';

const POSE_BY_PHASE = { running: 'thinking', succeeded: 'celebrating', failed: 'confused' };

const FAILURE_ACTIONS = {
  plans: { to: '/plans', label: 'Xem gói học' },
  goal: { to: '/onboarding', label: 'Cập nhật mục tiêu' },
  placement: { to: '/placement', label: 'Làm bài đánh giá' },
};

function RikiStage({ phase }) {
  return (
    <div className="rp-riki-stage" data-phase={phase} aria-hidden="true">
      <span className="rp-riki-stage__glow" />
      <span className="rp-riki-stage__orbit">
        <span className="rp-riki-stage__petal" />
        <span className="rp-riki-stage__petal rp-riki-stage__petal--b" />
      </span>
      <span className="rp-riki-stage__floor" />
      <span className="rp-riki-stage__actor">
        <HaruMascot pose={POSE_BY_PHASE[phase] || 'thinking'} size={124} />
      </span>
    </div>
  );
}

/** Real server stages as a checklist; the active one pulses, nothing advances on a timer. */
function StageChecklist({ status }) {
  const { tr, trf } = useLocale();
  const current = stageIndex(status?.stage);
  const total = Number(status?.totalBatches) || 0;
  const completed = Math.min(Number(status?.completedBatches) || 0, total);
  return (
    <div className="rounded-rp-card border border-rp-line bg-rp-muted/60 p-3.5 text-left">
      <ol className="space-y-2.5">
        {GENERATION_STAGES.map((item, index) => {
          const done = index < current;
          const active = index === current;
          return (
            <li key={item.key} className="flex items-start gap-2.5" aria-current={active ? 'step' : undefined}>
              <span
                className={cx(
                  'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border',
                  done && 'border-rp-brand bg-rp-brand text-white',
                  active && 'border-rp-brand bg-rp-brand-tint',
                  !done && !active && 'border-rp-line bg-rp-surface',
                )}
              >
                {done && <Check aria-hidden="true" className="h-3 w-3" strokeWidth={3} />}
                {active && <span className="rp-riki-step-pulse h-2 w-2 rounded-full bg-rp-brand" />}
              </span>
              <span className="min-w-0 flex-1">
                <span
                  className={cx(
                    'block text-[13.5px] leading-5',
                    active ? 'font-semibold text-rp-text' : done ? 'text-rp-text' : 'text-rp-text-muted',
                  )}
                >
                  {tr(item.label)}
                  <span className="sr-only">
                    {done ? ` — ${tr('Đã xong')}` : active ? ` — ${tr('Đang thực hiện')}` : ''}
                  </span>
                </span>
                {item.key === 'designing' && total > 0 && (active || done) && (
                  <span className="mt-1.5 block">
                    <span className="mb-1 flex items-center justify-between text-[12px] text-rp-text-muted">
                      <span>{trf('Đã thiết kế {0}/{1} đợt', { 0: completed, 1: total })}</span>
                      {status?.planDurationDays ? (
                        <span>{trf('Lộ trình {0} ngày', { 0: status.planDurationDays })}</span>
                      ) : null}
                    </span>
                    <ProgressBar
                      value={completed}
                      max={total}
                      size="sm"
                      label={trf('Đã thiết kế {0}/{1} đợt', { 0: completed, 1: total })}
                    />
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/**
 * Riki AI learning-path generation popup (running → succeeded | failed in the same dialog).
 * Built on the shared Modal; progress shown is the server's real stage and batch count only.
 */
export default function RikiGenerationDialog({
  open,
  phase,
  status,
  failure,
  isPreview = false,
  planDays,
  targetLevelName,
  canMinimize = false,
  onMinimize,
  onRetry,
  onExplore,
  onDismiss,
}) {
  const { tr, trf } = useLocale();
  const titleId = useId();
  const running = phase === 'running';
  const dismissible = running ? canMinimize : true;
  const handleClose = running ? onMinimize : onDismiss;
  const failureCopy = phase === 'failed' ? describeGenerationFailure(failure?.code, failure?.message) : null;
  const failureAction = failureCopy ? FAILURE_ACTIONS[failureCopy.action] : null;
  const missingInputs = phase === 'failed' && Array.isArray(failure?.missingInputs)
    ? failure.missingInputs
    : [];

  let title = tr('Riki đang thiết kế lộ trình cho bạn!');
  let description = targetLevelName
    ? trf('Riki đang phân tích kết quả đánh giá và chọn bài học phù hợp với mục tiêu JLPT {0}.', { 0: targetLevelName })
    : tr('Riki đang phân tích kết quả đánh giá và chọn bài học phù hợp với mục tiêu của bạn.');
  if (phase === 'succeeded') {
    title = isPreview ? tr('Bản xem trước lộ trình đã sẵn sàng!') : tr('Lộ trình của bạn đã sẵn sàng!');
    description = isPreview
      ? tr('Hãy xem lộ trình mới và xác nhận nếu bạn muốn áp dụng.')
      : planDays
        ? trf('Riki đã thiết kế lộ trình {0} ngày dành riêng cho bạn.', { 0: planDays })
        : tr('Riki đã thiết kế lộ trình học dành riêng cho bạn.');
  } else if (phase === 'failed') {
    title = tr('Riki chưa thể hoàn thành lộ trình');
    description = failureCopy.isServerMessage ? failureCopy.message : tr(failureCopy.message);
  }

  return (
    <Modal
      open={open}
      onClose={handleClose}
      dismissible={dismissible}
      bare
      size="md"
      variant="info"
      labelledBy={titleId}
      className="sm:max-w-[480px]"
      bodyClassName="px-5 pb-6 pt-5 sm:px-7"
    >
      <div className="text-center" data-generation-phase={phase}>
        <RikiStage phase={phase} />
        <p className="mt-1 text-[12px] font-semibold uppercase tracking-[0.08em] text-rp-brand-strong dark:text-rp-brand">
          {tr('Lộ trình cá nhân hóa AI')}
        </p>
        <h2 id={titleId} className="mt-1.5 text-[20px] font-bold leading-7 tracking-[-0.015em] text-rp-text">
          {title}
        </h2>
        <p className="mx-auto mt-2 max-w-[400px] text-[14px] leading-6 text-rp-text-muted" aria-live="polite">
          {description}
        </p>

        {running && (
          <div className="mt-5" aria-live="polite">
            <StageChecklist status={status} />
            <p className="mt-3 text-[12.5px] leading-5 text-rp-text-muted">
              {canMinimize
                ? tr('Lộ trình dài cần vài phút. Riki vẫn tiếp tục trên máy chủ kể cả khi bạn rời trang này và sẽ báo bạn khi xong.')
                : tr('Lộ trình dài cần vài phút. Vui lòng giữ trang này mở cho đến khi Riki hoàn tất.')}
            </p>
          </div>
        )}

        {phase === 'failed' && missingInputs.length > 0 && (
          <div className="mt-4 rounded-rp-card border border-rp-line bg-rp-muted/60 p-3.5 text-left">
            <p className="text-xs font-semibold uppercase tracking-wide text-rp-text-muted">
              {tr('Dữ liệu còn thiếu')}
            </p>
            <ul className="mt-1.5 list-disc space-y-1 pl-4 text-sm text-rp-text">
              {missingInputs.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        )}

        {phase === 'failed' && failure?.creditsPreserved && (
          <p className="mx-auto mt-4 inline-flex items-center gap-2 rounded-full border border-rp-brand-border bg-rp-brand-tint px-3.5 py-1.5 text-[13px] font-medium text-rp-brand-strong dark:text-rp-text">
            <ShieldCheck aria-hidden="true" className="h-4 w-4 dark:text-rp-brand" />
            {tr('Lượt AI của bạn vẫn được bảo toàn.')}
          </p>
        )}

        <div className="mt-6 flex flex-col gap-2">
          {running && canMinimize && (
            <Button variant="secondary" size="lg" icon={Minimize2} className="w-full" onClick={onMinimize}>
              {tr('Thu nhỏ và tiếp tục học')}
            </Button>
          )}
          {phase === 'succeeded' && (
            <>
              <Button variant="primary" size="lg" iconRight={ArrowRight} className="w-full" onClick={onExplore}>
                {isPreview ? tr('Xem bản xem trước') : tr('Khám phá lộ trình của tôi')}
              </Button>
              <Button variant="ghost" size="md" className="self-center" onClick={onDismiss}>
                {tr('Để sau')}
              </Button>
            </>
          )}
          {phase === 'failed' && (
            <>
              {failureAction ? (
                <Button as={Link} to={failureAction.to} variant="primary" size="lg" iconRight={ArrowRight} className="w-full" onClick={onDismiss}>
                  {tr(failureAction.label)}
                </Button>
              ) : failureCopy.action === 'retry' ? (
                <Button variant="primary" size="lg" icon={RotateCcw} className="w-full" onClick={onRetry}>
                  {tr('Thử lại')}
                </Button>
              ) : failureCopy.action === 'reload' ? (
                <Button variant="primary" size="lg" icon={RotateCcw} className="w-full" onClick={() => window.location.reload()}>
                  {tr('Tải lại trang')}
                </Button>
              ) : null}
              <Button variant="ghost" size="md" className="self-center" onClick={onDismiss}>
                {tr('Để sau')}
              </Button>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
