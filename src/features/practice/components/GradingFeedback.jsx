import { Award, Sparkles } from 'lucide-react';
import { Badge, Banner, Card, ProgressBar } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import { resolveMetricPresentation } from '@/utils/metricPresentation.js';

export default function GradingFeedback({ grading, skill }) {
  const { tr, trf } = useLocale();
  if (!grading) return null;
  const metric = resolveMetricPresentation({ type: 'performance', value: grading.overallScore });
  const awardedBand = grading.awardedBand || null;
  const referenceStandard = grading.referenceStandard || awardedBand?.referenceStandard || '';
  const isTranscriptOnly =
    grading.evaluationMode === 'transcript_only' &&
    !grading.acousticAnalysisAvailable &&
    !grading.pronunciation;

  return (
    <Card className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-rp-text">
            {trf('Kết quả gợi ý đánh giá ({0})', { 0: skill })}
          </h2>
          <p className="mt-0.5 text-xs text-rp-text-muted">
            {referenceStandard
              ? trf('Đánh giá tự động theo bộ tiêu chí tham chiếu: {0}.', { 0: referenceStandard })
              : tr('Đây là nhận xét tham khảo tự động theo tiêu chí luyện tập.')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {grading.verificationStatus && (
            <Badge
              tone={grading.verificationStatus === 'Verified' ? 'success' : 'warning'}
              size="sm"
              icon={false}
            >
              {grading.verificationStatus === 'Verified'
                ? tr('Đã kiểm chứng đầu ra AI')
                : tr('Kết quả AI cần rà soát thêm')}
            </Badge>
          )}
          {awardedBand?.label && (
            <Badge tone="brand" size="sm" icon={Award}>
              {awardedBand.label}
            </Badge>
          )}
          <Badge tone={metric.tone} icon={false}>
            {metric.available ? `${metric.value}/100` : tr('Chưa đánh giá')}
          </Badge>
        </div>
      </div>

      {metric.available && <ProgressBar value={metric.percentage} tone={metric.tone} label={tr('Điểm đánh giá')} />}

      {awardedBand && (
        <div className="rounded-xl border border-rp-brand-border bg-rp-brand-tint/40 p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-rp-brand-strong">
              {trf('Mức xếp loại (Band): {0}', { 0: awardedBand.label })}
            </p>
            <Badge tone="neutral" size="sm" icon={false}>
              {`${awardedBand.minScore}–${awardedBand.maxScore}/100`}
            </Badge>
          </div>
          {awardedBand.descriptor && (
            <p className="mt-1 leading-5 text-rp-text-2">{awardedBand.descriptor}</p>
          )}
        </div>
      )}

      {Array.isArray(grading.verificationWarnings) && grading.verificationWarnings.length > 0 && (
        <Banner tone="warning" className="text-xs leading-5" title={tr('Lưu ý kiểm chứng tự động')}>
          <ul className="m-0 list-inside list-disc space-y-1">
            {grading.verificationWarnings.map((warning, idx) => (
              <li key={idx}>{warning}</li>
            ))}
          </ul>
        </Banner>
      )}

      {isTranscriptOnly && (
        <Banner tone="info" className="text-xs leading-5">
          {tr('Đánh giá dựa trên nội dung tiếng Nhật đã nhận dạng (ngữ pháp, từ vựng, cách diễn đạt và độ tự nhiên); không giả lập điểm phát âm hay ngữ điệu.')}
        </Banner>
      )}

      {Array.isArray(grading.criteria) && grading.criteria.length > 0 && (
        <ul className="grid gap-2.5 sm:grid-cols-2">
          {grading.criteria.map((criterion, idx) => {
            const maxScore = Number(criterion.maxScore) > 0 ? Number(criterion.maxScore) : 10;
            const sourceLabel = criterion.evaluationSource === 'Audio'
              ? tr('Âm thanh')
              : criterion.evaluationSource === 'Transcript'
                ? tr('Bản chép lời')
                : null;
            return (
              <li key={criterion.name || idx} className="rounded-xl border border-rp-line bg-rp-bg-2/70 p-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <strong className="text-rp-text">{criterion.name}</strong>
                    {sourceLabel && (
                      <Badge size="sm" tone="neutral" icon={false}>
                        {sourceLabel}
                      </Badge>
                    )}
                  </div>
                  <Badge size="sm" tone="neutral" icon={false}>
                    {resolveMetricPresentation({ type: 'performance', value: criterion.score, max: maxScore }).available
                      ? `${criterion.score}/${maxScore}` : tr('Chưa đánh giá')}
                  </Badge>
                </div>
                {criterion.comment && <p className="mt-1.5 text-xs leading-5 text-rp-text-2">{criterion.comment}</p>}
              </li>
            );
          })}
        </ul>
      )}

      {Array.isArray(grading.strengths) && grading.strengths.length > 0 && (
        <div className="space-y-1.5 rounded-xl border border-rp-line bg-rp-bg-2 p-3.5">
          <h3 className="text-sm font-bold text-rp-success">{tr('Điểm mạnh')}</h3>
          <ul className="list-disc space-y-1 pl-5 text-sm leading-6 text-rp-text-2">
            {grading.strengths.map((item, index) => <li key={index}>{item}</li>)}
          </ul>
        </div>
      )}

      {Array.isArray(grading.corrections) && grading.corrections.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-bold text-rp-text">{tr('Lỗi sai & cách sửa')}</h3>
          <ul className="space-y-2">
            {grading.corrections.map((item, index) => (
              <li key={index} className="rounded-xl border border-rp-line bg-rp-surface p-3 text-sm">
                <p className="font-medium text-rp-text" lang="ja">
                  <span className="line-through text-rp-text-muted">{item.original}</span>{' '}
                  <span aria-hidden="true" className="text-rp-brand-strong">→</span>{' '}
                  <span className="font-semibold text-rp-brand-strong">{item.suggestion}</span>
                </p>
                {item.reason && <p className="mt-1 text-xs leading-5 text-rp-text-2">{item.reason}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {Array.isArray(grading.naturalExpressions) && grading.naturalExpressions.length > 0 && (
        <div className="space-y-2">
          <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-rp-text">
            <Sparkles aria-hidden="true" className="h-4 w-4 text-rp-brand-strong" />
            {tr('Gợi ý cách nói tự nhiên hơn')}
          </h3>
          <ul className="space-y-2">
            {grading.naturalExpressions.map((item, index) => (
              <li key={index} className="rounded-xl border border-rp-brand-border bg-rp-brand-tint/45 p-3 text-sm">
                {item.original && (
                  <p className="text-xs text-rp-text-muted" lang="ja">
                    {item.original}
                  </p>
                )}
                <p className="mt-0.5 font-semibold text-rp-brand-strong" lang="ja">
                  {item.natural}
                </p>
                {item.explanation && (
                  <p className="mt-1 text-xs leading-5 text-rp-text-2">{item.explanation}</p>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {Array.isArray(grading.improvements) && grading.improvements.length > 0 && (
        <div className="space-y-1.5">
          <h3 className="text-sm font-bold text-rp-text">{tr('Cần cải thiện')}</h3>
          <ul className="list-disc space-y-1 pl-5 text-sm leading-6 text-rp-text-2">
            {grading.improvements.map((item, index) => <li key={index}>{item}</li>)}
          </ul>
        </div>
      )}
    </Card>
  );
}
