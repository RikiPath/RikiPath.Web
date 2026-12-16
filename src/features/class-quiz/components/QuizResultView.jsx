import { useState } from 'react';
import { CheckCircle2, ChevronDown, Clock3, Target, XCircle } from 'lucide-react';
import { Badge, Banner, Button, Card, Collapsible, ProgressBar, RichQuestionText, cx } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import { formatPercent, formatSkillLabel } from '@/features/cohorts/utils/skillLabels.js';
import { formatDuration, formatQuizDateTime } from '../classQuizModel.js';

const PASS = 60;

function groupResultQuestions(questions) {
  const groups = [];
  for (let index = 0; index < questions.length; index += 1) {
    const q = questions[index];
    const text = (q?.passageText || '').trim();
    const audio = (q?.audioUrl || '').trim();
    const title = (q?.passageTitle || '').trim();
    let key = null;
    if (q.passageId != null && q.passageId !== '' && (text || audio || title)) {
      key = `id:${q.passageId}`;
    } else if (text) {
      key = `text:${title}|${text}`;
    } else if (audio) {
      key = `audio:${title}|${audio}`;
    }
    const prev = groups[groups.length - 1];
    if (key && prev && prev.key === key) {
      prev.items.push({ q, index });
    } else {
      groups.push({ key, id: key ? `${key}-${index}` : `q-${q.questionId}`, items: [{ q, index }] });
    }
  }
  return groups;
}

function resultComment(skills, tr, trf) {
  if (!skills?.length) return null;
  const sorted = [...skills].sort((a, b) => b.scorePercent - a.scorePercent);
  const best = sorted[0];
  const weakest = sorted[sorted.length - 1];
  if (sorted.length === 1) {
    return best.scorePercent >= PASS
      ? trf('{0} đạt {1} ở bài kiểm tra này.', { 0: formatSkillLabel(best.skillCode, tr), 1: formatPercent(best.scorePercent) })
      : trf('{0} mới đạt {1}; nên ôn lại nội dung đã học trước bài tiếp theo.', { 0: formatSkillLabel(best.skillCode, tr), 1: formatPercent(best.scorePercent) });
  }
  return trf('{0} là kỹ năng tốt nhất ({1}); {2} có tỷ lệ đúng thấp nhất ({3}).', {
    0: formatSkillLabel(best.skillCode, tr),
    1: formatPercent(best.scorePercent),
    2: formatSkillLabel(weakest.skillCode, tr),
    3: formatPercent(weakest.scorePercent),
  });
}

/**
 * Quiz result: overall rate, correct/total, duration, per-skill bars (only tested skills) and a rule-based comment.
 * The answer review shows answer keys/explanations only when the Backend released them.
 */
export default function QuizResultView({ result, actions, viewer = 'learner' }) {
  const { tr, trf } = useLocale();
  const [showReview, setShowReview] = useState(false);
  if (!result) return null;
  const focus = (result.skills || []).filter((s) => s.scorePercent < PASS);
  const comment = resultComment(result.skills, tr, trf);

  return (
    <div className="space-y-4">
      <Card className="p-4 sm:p-5">
        <div className="grid gap-5 md:grid-cols-[minmax(0,240px)_minmax(0,1fr)]">
          <div className="flex flex-col justify-center gap-1 border-rp-line/70 md:border-r md:pr-5">
            <p className="text-[13px] font-semibold text-rp-text-2">{tr('Tỷ lệ trả lời đúng')}</p>
            <p className="text-[40px] font-bold leading-none tracking-[-0.02em] tabular-nums text-rp-brand-strong">{formatPercent(result.scorePercent)}</p>
            <p className="text-[13.5px] tabular-nums text-rp-text-2">{trf('{0}/{1} câu đúng', { 0: result.correctCount, 1: result.totalCount })}</p>
            <p className="mt-1 inline-flex items-center gap-1.5 text-[12.5px] tabular-nums text-rp-text-muted">
              <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
              {formatDuration(result.durationSeconds, trf)}
            </p>
          </div>
          <ul className="space-y-3">
            {(result.skills || []).map((s) => (
              <li key={s.skillCode} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[13.5px]">
                  <span className="font-semibold text-rp-text">{formatSkillLabel(s.skillCode, tr)}</span>
                  <span className="whitespace-nowrap tabular-nums text-rp-text-2">
                    <strong className="text-rp-text">{formatPercent(s.scorePercent)}</strong>
                    <span className="ml-1 text-rp-text-muted">({s.correctCount}/{s.totalCount})</span>
                  </span>
                </div>
                <ProgressBar value={s.scorePercent} tone="brand" size="md" label={formatSkillLabel(s.skillCode, tr)} />
              </li>
            ))}
          </ul>
        </div>
        {(comment || focus.length > 0) && (
          <div className="mt-4 space-y-1.5 border-t border-rp-line/70 pt-3 text-[13.5px] leading-6 text-rp-text-2">
            {comment && <p>{comment}</p>}
            {focus.length > 0 && (
              <p className="flex items-start gap-1.5">
                <Target className="mt-1 h-4 w-4 shrink-0 text-rp-brand-strong" aria-hidden="true" />
                <span>
                  <strong className="text-rp-text">{tr(viewer === 'learner' ? 'Kỹ năng bạn cần củng cố' : 'Kỹ năng cần củng cố')}: </strong>
                  {focus.map((s) => formatSkillLabel(s.skillCode, tr)).join(', ')}
                </span>
              </p>
            )}
          </div>
        )}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-rp-line/70 pt-3">
          <Button variant="outline" size="sm" aria-expanded={showReview} onClick={() => setShowReview((v) => !v)}>
            {tr('Xem chi tiết bài làm')}
            <ChevronDown className={cx('rp-disclosure-chevron ml-1 h-4 w-4', showReview && 'rotate-180')} aria-hidden="true" />
          </Button>
          {actions}
        </div>
      </Card>

      <Collapsible open={showReview}>
        <div className="space-y-3">
          {!result.answersReleased && (
            <Banner tone="info">
              {result.answersReleaseAtUtc
                ? trf('Đáp án và giải thích được công bố sau {0}.', { 0: formatQuizDateTime(result.answersReleaseAtUtc) })
                : tr('Đáp án và giải thích được công bố khi cả lớp đã làm xong.')}
            </Banner>
          )}
          {groupResultQuestions(result.questions || []).map((group) => {
            const isSharedPassage = Boolean(group.key) && group.items.length > 1;
            const firstItem = group.items[0];
            const lastItem = group.items[group.items.length - 1];

            function renderResultQuestion(q, index, { showPassage = true, showAudio = true } = {}) {
              return (
                <div key={q.questionId} className={cx('space-y-2.5', !showPassage && 'py-3 first:pt-1 last:pb-0')}>
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-xs font-semibold text-rp-text-muted">
                      {trf('Câu {0}', { 0: index + 1 })} · {formatSkillLabel(q.skillCode, tr)}
                    </p>
                    {q.isCorrect != null && (q.isCorrect
                      ? <CheckCircle2 className="h-5 w-5 shrink-0 text-rp-success" aria-label={tr('Đúng')} />
                      : <XCircle className="h-5 w-5 shrink-0 text-rp-danger" aria-label={tr('Sai')} />)}
                  </div>
                  {showPassage && q.passageText && (
                    <div className="whitespace-pre-wrap rounded-rp-card bg-rp-bg-2/50 p-3 text-sm leading-6 text-rp-text-2" lang="ja">{q.passageText}</div>
                  )}
                  {showAudio && q.audioUrl && <audio controls preload="none" src={q.audioUrl} className="w-full max-w-md" />}
                  <div className="text-sm font-medium text-rp-text" lang="ja"><RichQuestionText text={q.content} /></div>
                  <ul className="grid gap-1.5 sm:grid-cols-2">
                    {q.options.map((o) => {
                      const chosen = q.selectedOptionId === o.optionId;
                      const correct = result.answersReleased && o.isCorrect;
                      return (
                        <li
                          key={o.optionId}
                          className={cx(
                            'rounded-xl border px-3 py-2 text-sm',
                            correct ? 'border-rp-success-line bg-rp-success-bg text-rp-text'
                              : chosen ? (result.answersReleased ? 'border-rp-danger-line bg-rp-danger-bg' : 'border-rp-brand bg-rp-brand-tint/60')
                                : 'border-rp-line bg-rp-surface text-rp-text-2',
                          )}
                          lang="ja"
                        >
                          <RichQuestionText text={o.content} />
                          {chosen && <span className="ml-1.5 text-xs font-semibold text-rp-text-muted">({tr('đã chọn')})</span>}
                        </li>
                      );
                    })}
                  </ul>
                  {result.answersReleased && q.explanation && (
                    <p className="rounded-rp-card bg-rp-bg-2/50 px-3 py-2 text-xs leading-5 text-rp-text-2">{q.explanation}</p>
                  )}
                </div>
              );
            }

            if (isSharedPassage) {
              const groupAudioUrls = group.items
                .map(({ q }) => (q.audioUrl || '').trim())
                .filter(Boolean);
              const sharedAudioUrl =
                groupAudioUrls.length === group.items.length && new Set(groupAudioUrls).size === 1
                  ? groupAudioUrls[0]
                  : '';
              return (
                <Card key={group.id} className="space-y-3 p-4">
                  <div className="space-y-2 rounded-rp-card bg-rp-bg-2/50 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-rp-brand-strong">
                      <span>{firstItem.q.passageTitle || (sharedAudioUrl && !firstItem.q.passageText ? tr('Bài nghe') : tr('Đoạn đọc hiểu'))}</span>
                      <Badge tone="brand" size="sm" icon={false}>
                        {trf('Câu {0}–{1}', { 0: firstItem.index + 1, 1: lastItem.index + 1 })}
                      </Badge>
                    </div>
                    {firstItem.q.passageText && (
                      <div className="whitespace-pre-wrap text-sm leading-6 text-rp-text-2" lang="ja">
                        {firstItem.q.passageText}
                      </div>
                    )}
                    {sharedAudioUrl && <audio controls preload="none" src={sharedAudioUrl} className="w-full max-w-md" />}
                  </div>
                  <div className="divide-y divide-rp-line/80">
                    {group.items.map(({ q, index }) => renderResultQuestion(q, index, { showPassage: false, showAudio: !sharedAudioUrl }))}
                  </div>
                </Card>
              );
            }

            return (
              <Card key={group.id} className="p-4">
                {renderResultQuestion(firstItem.q, firstItem.index, { showPassage: true })}
              </Card>
            );
          })}
        </div>
      </Collapsible>
    </div>
  );
}
