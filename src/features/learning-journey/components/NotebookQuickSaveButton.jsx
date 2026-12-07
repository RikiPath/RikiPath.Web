import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Bookmark, BookmarkCheck } from 'lucide-react';
import { Button, notify } from '@/components/ui';
import {
  bookmarkKanji,
  bookmarkVocabulary,
  quickSaveToNotebook,
} from '@/features/notebook/api/notebookApi.js';
import {
  NOTEBOOK_SAVED_ITEMS_QUERY_KEY,
  NOTEBOOK_TREE_QUERY_KEY,
} from '@/features/notebook/hooks/useSmartNotebook.js';
import { useLocale } from '@/locales/locale.js';

/**
 * 1-tap button to save a vocabulary word, kanji character, grammar pattern, or missed question note
 * directly into the learner's Personal Notebook (Sổ tay).
 */
export default function NotebookQuickSaveButton({
  kind = 'note',
  vocabularyId = null,
  kanjiId = null,
  grammarPatternId = null,
  term,
  reading = '',
  meaning = '',
  example = '',
  exampleMeaning = '',
  note = '',
  sourceTitle = '',
  sourcePath = '',
  size = 'xs',
  className,
}) {
  const { tr } = useLocale();
  const queryClient = useQueryClient();
  const [saved, setSaved] = useState(false);

  const mutation = useMutation({
    mutationFn: async () => {
      if (vocabularyId && kind === 'vocab') {
        return bookmarkVocabulary({ vocabularyId, enrollSrs: false });
      }
      if (kanjiId && kind === 'kanji') {
        return bookmarkKanji({ kanjiId, enrollSrs: false });
      }
      const cleanTerm = String(term || '').trim();
      if (!cleanTerm) {
        throw new Error('Nội dung cần lưu không được để trống.');
      }
      return quickSaveToNotebook({
        text: cleanTerm.slice(0, 200),
        reading: reading ? String(reading).trim().slice(0, 200) : null,
        meaning: meaning ? String(meaning).trim().slice(0, 500) : null,
        note: note ? String(note).trim().slice(0, 2000) : null,
        itemKind: kind,
        exampleSentence: example ? String(example).trim().slice(0, 500) : null,
        exampleMeaning: exampleMeaning ? String(exampleMeaning).trim().slice(0, 500) : null,
        sourceType: 'Lesson',
        sourcePath: sourcePath || null,
        sourceTitle: sourceTitle || null,
        vocabularyId: vocabularyId ? Number(vocabularyId) : null,
        kanjiId: kanjiId ? Number(kanjiId) : null,
        grammarPatternId: grammarPatternId ? Number(grammarPatternId) : null,
        enrollSrs: false,
      });
    },
    onSuccess: () => {
      setSaved(true);
      void queryClient.invalidateQueries({ queryKey: [NOTEBOOK_TREE_QUERY_KEY] });
      void queryClient.invalidateQueries({ queryKey: [NOTEBOOK_SAVED_ITEMS_QUERY_KEY] });
      notify.success(tr('Đã lưu vào Sổ tay!'), '', { key: `notebook-quick-save-${kind}-${vocabularyId || kanjiId || grammarPatternId || term}` });
    },
    onError: (err) => {
      notify.apiError(err, tr('Chưa lưu được vào Sổ tay'), { key: 'notebook-quick-save-err' });
    },
  });

  if (!term && !vocabularyId && !kanjiId) return null;

  return (
    <Button
      type="button"
      variant={saved ? 'soft' : 'ghost'}
      size={size}
      icon={saved ? BookmarkCheck : Bookmark}
      loading={mutation.isPending}
      disabled={saved}
      className={className}
      onClick={() => mutation.mutate()}
    >
      {saved ? tr('Đã lưu') : tr('Lưu vào Sổ tay')}
    </Button>
  );
}
