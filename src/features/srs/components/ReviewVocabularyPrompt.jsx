import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Layers } from 'lucide-react';
import { Button, Modal, notify } from '@/components/ui';
import { batchEnrollSrsCards } from '@/features/srs/api/reviewApi.js';
import { invalidateSrsAndCalendarCaches } from '@/features/srs/utils/srsCacheSync.js';
import { useLocale } from '@/locales/locale.js';

const SAMPLE_SIZE = 6;

/**
 * "Bạn có N từ vựng cần ôn lại!" — offered once after a lesson Quick Check. `words` come from the server
 * (`reviewVocabularySuggestions`): real lesson vocabulary linked to the questions answered wrongly, already
 * de-duplicated against the learner's SRS cards. Nothing is added unless the learner chooses "Thêm vào ôn tập";
 * the cards go through the existing SRS enroll endpoint, which never duplicates or overwrites an existing card.
 * "Để sau" only closes the popup — it never blocks the next lesson.
 */
export default function ReviewVocabularyPrompt({ open, words = [], lessonId, lessonTitle = '', onClose }) {
  const { tr, trf } = useLocale();
  const queryClient = useQueryClient();
  const sample = words.slice(0, SAMPLE_SIZE);

  const enroll = useMutation({
    mutationFn: () => batchEnrollSrsCards(words.map((word) => ({
      vocabularyId: word.vocabularyId,
      lessonId: word.lessonId || lessonId || undefined,
      cardType: 'Vocabulary',
      sourceType: word.sourceType || 'Lesson',
      sourceId: word.sourceId || lessonId || undefined,
      sourceLabel: word.sourceLabel || lessonTitle || undefined,
      jlptLevel: word.jlptLevel || undefined,
      frontText: word.frontText,
      backText: word.backText,
      reading: word.reading || undefined,
      meaning: word.meaning || undefined,
      exampleSentence: word.exampleSentence || undefined,
      exampleMeaning: word.exampleMeaning || undefined,
      audioUrl: word.audioUrl || undefined,
    }))),
    onSuccess: async (res) => {
      const added = Number(res?.createdCount || 0) + Number(res?.reactivatedCount || 0) + Number(res?.linkedCount || 0);
      if (added > 0) {
        notify.success(trf('Đã thêm {0} từ vào danh sách ôn tập SRS!', { 0: added }), '', { key: `review-vocab-${lessonId}` });
      } else {
        notify.info(tr('Các từ này đã có trong danh sách ôn tập SRS.'), '', { key: `review-vocab-${lessonId}` });
      }
      await Promise.all([
        invalidateSrsAndCalendarCaches(queryClient),
        queryClient.invalidateQueries({ queryKey: ['lesson-srs-suggestions', lessonId] }),
      ]);
      onClose?.();
    },
    onError: (err) => notify.apiError(err, tr('Chưa thêm được từ vựng vào ôn tập'), { key: `review-vocab-err-${lessonId}` }),
  });

  if (words.length === 0) return null;

  return (
    <Modal
      variant="info"
      open={open}
      onClose={onClose}
      dismissible={!enroll.isPending}
      size="sm"
      title={trf('Bạn có {0} từ vựng cần ôn lại!', { 0: words.length })}
      description={tr('Đây là những từ trong bài bạn trả lời chưa đúng. Thêm vào ôn tập SRS để nhớ lâu hơn.')}
      footer={(
        <>
          <Button type="button" variant="secondary" disabled={enroll.isPending} onClick={onClose}>
            {tr('Để sau')}
          </Button>
          <Button type="button" variant="primary" icon={Layers} loading={enroll.isPending} onClick={() => enroll.mutate()}>
            {tr('Thêm vào ôn tập')}
          </Button>
        </>
      )}
    >
      <ul className="flex flex-wrap gap-2" aria-label={tr('Từ vựng cần ôn lại')}>
        {sample.map((word) => (
          <li key={word.suggestedKey || word.vocabularyId} className="rounded-xl border border-rp-line bg-rp-bg-2 px-3 py-1.5">
            <span lang="ja" className="rp-jp text-[15px] font-semibold text-rp-text">{word.frontText}</span>
            {word.reading && word.reading !== word.frontText && (
              <span lang="ja" className="rp-jp ml-1.5 text-[12.5px] text-rp-brand-strong">{word.reading}</span>
            )}
            {word.meaning && <span className="ml-1.5 text-[12.5px] text-rp-text-2">· {word.meaning}</span>}
          </li>
        ))}
      </ul>
      {words.length > sample.length && (
        <p className="mt-2 text-[12.5px] text-rp-text-muted">{trf('và {0} từ khác', { 0: words.length - sample.length })}</p>
      )}
    </Modal>
  );
}
