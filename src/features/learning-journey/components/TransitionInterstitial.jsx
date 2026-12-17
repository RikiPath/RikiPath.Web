import { useEffect } from 'react';
import { ArrowLeft, ArrowRight, Sparkles } from 'lucide-react';
import { Badge, Button, HaruMascot } from '@/components/ui';
import { playTransitionSound } from '../utils/soundEffects.js';
import { useLocale } from '@/locales/locale.js';
import './lessonPlayerAnimations.css';

const QUIZ_LEAD_BY_SKILL = {
  vocab: 'Giờ thì... hãy cùng kiểm tra xem mình đã nhớ chắc các từ vựng vừa học chưa nhé!',
  kanji: 'Giờ thì... hãy cùng ôn lại mặt chữ Kanji, âm Hán Việt và cách đọc vừa học nhé!',
  grammar: 'Giờ thì... hãy cùng vận dụng ngay các mẫu ngữ pháp vừa học qua bài tập nhanh nhé!',
  listening: 'Đeo tai nghe lên nhé — cùng bắt đầu phần nghe hiểu nào!',
  reading: 'Giờ thì... hãy cùng kiểm tra mức độ hiểu đoạn văn vừa đọc nhé!',
  speaking: 'Sau khi đã ghi âm tình huống, cùng làm vài câu kiểm tra nhanh để chốt phản xạ nhé!',
  writing: 'Giờ thì... hãy cùng kiểm tra nhanh phần luyện viết vừa thực hành nhé!',
};

/**
 * Emotional interstitial between Learning and Practicing (or before Mistake Review).
 * Reuses the Riki fox mascot (`HaruMascot`) with gentle glow + bounce motion and supports Enter shortcut.
 */
export default function TransitionInterstitial({
  variant = 'quiz_intro',
  skillKind = 'vocab',
  questionCount = 0,
  mistakeCount = 0,
  isQuizOnlyStart = false,
  loading = false,
  onContinue,
  onPrevious,
  canGoBack = false,
}) {
  const { tr, trf } = useLocale();
  const isMistake = variant === 'mistake_review';

  useEffect(() => {
    playTransitionSound();
  }, [variant]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (loading) return;
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.target?.closest?.('input, textarea, select, button, a, [role="dialog"]')) return;
      if (event.key === 'Enter') {
        event.preventDefault();
        onContinue?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [loading, onContinue]);

  const title = isMistake
    ? tr('Gần chạm đích rồi!')
    : isQuizOnlyStart
      ? tr('Sẵn sàng bước vào phần thực hành!')
      : tr('Tuyệt vời! Bạn vừa học xong phần kiến thức mới');

  const leadIn = isMistake
    ? trf('Cùng ôn lại {0} câu vừa lỡ nhịp để nắm chắc 100% nhé.', { 0: mistakeCount })
    : tr(QUIZ_LEAD_BY_SKILL[skillKind] || QUIZ_LEAD_BY_SKILL.vocab);

  const countPill = isMistake
    ? trf('{0} câu cần chinh phục lại', { 0: mistakeCount })
    : questionCount > 0
      ? trf('{0} câu hỏi nhanh · Biết kết quả ngay', { 0: questionCount })
      : null;

  const ctaLabel = isMistake ? tr('Chinh phục lại ngay') : tr('Sẵn sàng ôn tập!');

  return (
    <section
      aria-label={title}
      className="rounded-rp-card border border-rp-brand-border/80 bg-rp-surface px-5 py-7 text-center shadow-rp-card sm:px-8 sm:py-9"
    >
      <div className="mx-auto max-w-md space-y-4">
        <div className="inline-flex items-center justify-center">
          <div className="rp-mascot-float">
            <HaruMascot
              pose={isMistake ? 'encouraging' : 'celebrating'}
              size={132}
              halo
            />
          </div>
        </div>

        {countPill && (
          <div className="flex justify-center">
            <Badge tone={isMistake ? 'warning' : 'brand'} size="md" icon={Sparkles}>
              {countPill}
            </Badge>
          </div>
        )}

        <h2 className="text-xl font-bold leading-snug text-rp-text sm:text-2xl">
          {title}
        </h2>

        <p className="text-sm leading-relaxed text-rp-text-2 sm:text-base">
          {leadIn}
        </p>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          {canGoBack && !isMistake && (
            <Button type="button" variant="secondary" size="lg" icon={ArrowLeft} onClick={onPrevious}>
              {tr('Xem lại kiến thức')}
            </Button>
          )}
          <Button
            type="button"
            variant="primary"
            size="lg"
            iconRight={ArrowRight}
            loading={loading}
            onClick={onContinue}
          >
            {ctaLabel}
          </Button>
        </div>
      </div>
    </section>
  );
}
