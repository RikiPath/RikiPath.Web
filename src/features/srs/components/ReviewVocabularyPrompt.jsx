import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Layers } from 'lucide-react';
import { Button, Checkbox, Modal, notify } from '@/components/ui';
import { batchEnrollSrsCards } from '@/features/srs/api/reviewApi.js';
import { invalidateSrsAndCalendarCaches } from '@/features/srs/utils/srsCacheSync.js';
import { useLocale } from '@/locales/locale.js';

function wordKey(word) {
  return String(word.suggestedKey || word.vocabularyId || word.frontText);
}

/**
 * "Bạn có N từ vựng cần ôn lại!" — offered once after a lesson Quick Check. `words` come from the server
 * (`reviewVocabularySuggestions`): real lesson vocabulary linked to the questions answered wrongly, already
 * de-duplicated against the learner's SRS cards. Every word starts selected; the learner can untick any of them,
 * and nothing is added unless the learner confirms "Thêm vào ôn tập" (only the ticked words);
 * the cards go through the existing SRS enroll endpoint, which never duplicates or overwrites an existing card.
 * "Để sau" only closes the popup — it never blocks the next lesson.
 */
export default function ReviewVocabularyPrompt({ open, words = [], lessonId, lessonTitle = '', onClose }) {
  const { tr, trf } = useLocale();
  const queryClient = useQueryClient();
  const [deselected, setDeselected] = useState({});
  const selectedWords = words.filter((word) => !deselected[wordKey(word)]);
  const allSelected = selectedWords.length === words.length;
  const toggleWord = (word) => setDeselected((cur) => ({ ...cur, [wordKey(word)]: !cur[wordKey(word)] }));
  const toggleAll = () => setDeselected(allSelected ? Object.fromEntries(words.map((word) => [wordKey(word), true])) : {});

  const enroll = useMutation({
    mutationFn: (chosen) => batchEnrollSrsCards(chosen.map((word) => ({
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
      description={tr('Đây là những từ trong bài bạn trả lời chưa đúng. Chọn từ muốn thêm vào ôn tập SRS để nhớ lâu hơn.')}
      footer={(
        <>
          <Button type="button" variant="secondary" disabled={enroll.isPending} onClick={onClose}>
            {tr('Bỏ qua')}
          </Button>
          <Button
            type="button"
            variant="primary"
            icon={Layers}
            loading={enroll.isPending}
            disabled={selectedWords.length === 0}
            onClick={() => enroll.mutate(selectedWords)}
          >
            {trf('Thêm {0} từ vào ôn tập', { 0: selectedWords.length })}
          </Button>
        </>
      )}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <Checkbox
          label="Chọn tất cả"
          checked={allSelected}
          indeterminate={!allSelected && selectedWords.length > 0}
          disabled={enroll.isPending}
          onChange={toggleAll}
        />
        <span className="text-[12px] tabular-nums text-rp-text-muted">
          {trf('Đã chọn {0}/{1}', { 0: selectedWords.length, 1: words.length })}
        </span>
      </div>
      <ul className="max-h-[46vh] divide-y divide-rp-line overflow-y-auto rounded-xl border border-rp-line" aria-label={tr('Từ vựng cần ôn lại')}>
        {words.map((word) => {
          const checked = !deselected[wordKey(word)];
          return (
            <li key={wordKey(word)} className="flex items-start gap-3 px-3 py-2.5">
              <Checkbox
                className="mt-1"
                checked={checked}
                disabled={enroll.isPending}
                onChange={() => toggleWord(word)}
                aria-label={word.frontText}
              />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-baseline gap-x-1.5">
                  <span lang="ja" className="rp-jp text-[15px] font-semibold text-rp-text">{word.frontText}</span>
                  {word.reading && word.reading !== word.frontText && (
                    <span lang="ja" className="rp-jp text-[12.5px] text-rp-brand-strong">{word.reading}</span>
                  )}
                </p>
                {word.meaning && <p className="text-[13px] text-rp-text-2">{word.meaning}</p>}
                <p className="mt-0.5 text-[11.5px] text-rp-text-muted">{tr('Lý do: trả lời sai trong bài kiểm tra nhanh')}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}
