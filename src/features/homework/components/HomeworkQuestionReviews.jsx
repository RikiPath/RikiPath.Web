import { Badge } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';

export default function HomeworkQuestionReviews({ reviews }) {
  const { tr, trf } = useLocale();
  if (!Array.isArray(reviews) || reviews.length === 0) return null;

  return (
    <section className="space-y-2 border-t border-rp-line pt-3">
      <h3 className="m-0 text-sm font-semibold text-rp-text">{tr('Giải thích từng câu')}</h3>
      <ol className="m-0 list-none space-y-3 p-0">
        {reviews.map((review, index) => {
          const options = Array.isArray(review.options) ? review.options : [];
          const hasCorrectOption = options.some((option) => option.isCorrect);
          return (
            <li key={String(review.questionNumber) + '-' + index} className="rp-overlay-inset space-y-2 p-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-semibold text-rp-text">{trf('Câu {0}', { 0: review.questionNumber })}</span>
                {review.location && <span className="text-xs text-rp-text-muted">{review.location}</span>}
              </div>
              {review.questionText && <p className="m-0 whitespace-pre-wrap text-sm text-rp-text" lang="ja">{review.questionText}</p>}
              {review.expectedAnswer && options.length === 0 && (
                <p className="m-0 text-sm text-rp-text-2">{tr('Đáp án phù hợp:')} <span lang="ja">{review.expectedAnswer}</span></p>
              )}
              {options.length > 0 && (
                <ul className="m-0 list-none space-y-2 p-0">
                  {options.map((option, optionIndex) => (
                    <li key={String(option.label) + '-' + optionIndex} className="rounded-lg border border-rp-line bg-rp-surface p-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-rp-text" lang="ja">{option.label}. {option.text}</span>
                        <Badge tone={option.isCorrect ? 'success' : 'neutral'} size="sm" icon={false}>
                          {tr(option.isCorrect ? 'Đáp án phù hợp' : hasCorrectOption ? 'Không chọn' : 'Chưa xác định')}
                        </Badge>
                      </div>
                      <p className="m-0 mt-1 whitespace-pre-wrap text-sm leading-relaxed text-rp-text-2">{option.explanation}</p>
                    </li>
                  ))}
                </ul>
              )}
              {review.learnerAnswer && (
                <p className="m-0 text-xs text-rp-text-2">{tr('Học viên chọn:')} <span lang="ja">{review.learnerAnswer}</span></p>
              )}
              <p className="m-0 whitespace-pre-wrap text-xs leading-relaxed text-rp-text-muted">{review.explanation}</p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
