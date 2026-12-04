import { Badge, Card, ProgressBar } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';

function Score({ label, value }) {
  if (!Number.isFinite(value)) return null;
  return (
    <div className="rounded-xl border border-rp-line bg-rp-bg-2/70 p-3">
      <div className="mb-2 flex items-center justify-between gap-2 text-sm">
        <span className="font-semibold text-rp-text">{label}</span>
        <Badge tone="brand" size="sm" icon={false}>{Math.round(value)}/100</Badge>
      </div>
      <ProgressBar value={value} tone="brand" label={label} />
    </div>
  );
}

export default function PronunciationFeedback({ assessment, audioFeedback }) {
  const { tr } = useLocale();
  if (!assessment && !audioFeedback) return null;
  const weakWords = (assessment?.words || []).filter(
    word => (Number.isFinite(word.accuracyScore) && word.accuracyScore < 75)
      || (word.errorType && word.errorType !== 'None'),
  );
  return (
    <Card className="space-y-4">
      <div>
        <h2 className="text-base font-bold text-rp-text">{tr('Phát âm tiếng Nhật · Azure Speech')}</h2>
        <p className="mt-1 text-xs text-rp-text-muted">{tr('Điểm đo trực tiếp từ bản ghi của bạn khi đọc câu mẫu.')}</p>
      </div>
      {assessment && <div className="grid gap-3 sm:grid-cols-2">
        <Score label={tr('Phát âm')} value={assessment.accuracyScore} />
        <Score label={tr('Độ trôi chảy')} value={assessment.fluencyScore} />
        <Score label={tr('Đọc đủ câu')} value={assessment.completenessScore} />
        <Score label={tr('Điểm phát âm tổng')} value={assessment.pronunciationScore} />
      </div>}
      {weakWords.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-rp-text">{tr('Từ nên luyện lại')}</h3>
          <ul className="mt-2 flex flex-wrap gap-2">
            {weakWords.map((word, index) => (
              <li key={`${word.text}-${index}`} className="rounded-lg border border-rp-line bg-white px-2.5 py-1.5 text-sm">
                <span lang="ja" className="font-semibold">{word.text}</span>
                {Number.isFinite(word.accuracyScore) && (
                  <span className="ml-2 text-rp-text-muted">{Math.round(word.accuracyScore)}/100</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {audioFeedback && <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-rp-line bg-rp-bg-2/70 p-3">
          <h3 className="text-sm font-semibold text-rp-text">{tr('AI hướng dẫn phát âm')}</h3>
          <p className="mt-2 text-sm leading-6 text-rp-text-2">{audioFeedback.pronunciationAdvice}</p>
        </div>
        <div className="rounded-xl border border-rp-line bg-rp-bg-2/70 p-3">
          <h3 className="text-sm font-semibold text-rp-text">{tr('AI góp ý nhịp nói và ngữ điệu')}</h3>
          <p className="mt-2 text-sm leading-6 text-rp-text-2">{audioFeedback.intonationAdvice}</p>
        </div>
      </div>}
      <p className="rounded-lg bg-rp-bg-2 px-3 py-2 text-xs text-rp-text-muted">
        {tr('Azure đo phát âm; nhận xét ngữ điệu của AI chỉ mang tính gợi ý, không phải điểm chuẩn.')}
      </p>
    </Card>
  );
}
