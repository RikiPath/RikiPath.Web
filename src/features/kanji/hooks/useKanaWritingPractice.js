import { useCallback, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getAllKanaForWriting,
  getDueKanaForWriting,
  submitKanaWritingResult,
} from '@/features/kanji/api/kanaWritingApi.js';
import { describeApiError } from '@/api/apiErrors.js';
import { notify } from '@/components/ui/feedbackStore.js';
import { translateText } from '@/locales/locale.js';

const isKanaType = (type) => type === 'Hiragana' || type === 'Katakana';

/**
 * Kana writing practice queue (due or all) for Hiragana / Katakana.
 * Uses React Query staleTime caching so opening/closing modals or navigating back never triggers redundant refetches.
 */
export function useKanaWritingPractice(type, scope = 'all') {
  const queryClient = useQueryClient();
  const enabled = isKanaType(type);

  const query = useQuery({
    queryKey: ['kana-writing-queue', type, scope],
    queryFn: async () => {
      const data = scope === 'all'
        ? await getAllKanaForWriting(type)
        : await getDueKanaForWriting({ count: 20, type });
      return Array.isArray(data) ? data.filter(Boolean) : [];
    },
    enabled,
    staleTime: 5 * 60 * 1000,
  });

  const queue = enabled ? query.data ?? [] : [];
  const [practicedLocal, setPracticedLocal] = useState(() => new Set());
  const [lastResult, setLastResult] = useState(null);
  const [submitError, setSubmitError] = useState(null);

  const submitResult = useCallback(
    async ({ item, totalMistakes = 0 } = {}) => {
      const char = item?.character;
      if (!char) return null;
      setSubmitError(null);

      if (!item?.kanaCharacterId) {
        // Dakuten / handakuten glyph without a backend KanaCharacter row: keep clean session feedback only.
        setPracticedLocal((prev) => {
          const next = new Set(prev);
          next.add(char);
          return next;
        });
        const localRes = { character: char, totalMistakes, localOnly: true };
        setLastResult(localRes);
        notify.success(translateText('Đã hoàn thành luyện viết trong phiên.'), '', { key: `kana-write-local-${char}` });
        return localRes;
      }

      try {
        const result = await submitKanaWritingResult({
          kanaCharacterId: item.kanaCharacterId,
          totalMistakes: Math.max(0, totalMistakes ?? 0),
        });
        setLastResult(result);
        setPracticedLocal((prev) => {
          const next = new Set(prev);
          next.add(char);
          return next;
        });
        // Update matching cache entries locally without forcing a full-library reload.
        queryClient.setQueryData(['kana-writing-queue', type, scope], (prev) => {
          if (!Array.isArray(prev)) return prev;
          return prev.map((entry) => (
            entry?.kanaCharacterId === item.kanaCharacterId
              ? { ...entry, isNew: false, practiced: true }
              : entry
          ));
        });
        if (scope !== 'due') {
          queryClient.invalidateQueries({ queryKey: ['kana-writing-queue', type, 'due'] });
        }
        notify.success(translateText('Đã lưu kết quả luyện viết Kana.'), '', {
          key: `kana-write-${item.kanaCharacterId}`,
        });
        return result;
      } catch (err) {
        const msg = describeApiError(err).message || translateText('Không thể ghi nhận kết quả luyện viết Kana.');
        setSubmitError(msg);
        notify.apiError(err, translateText('Không ghi nhận được kết quả luyện viết Kana'), {
          key: 'kana-write-err',
        });
        return null;
      }
    },
    [queryClient, scope, type],
  );

  const clearFeedback = useCallback(() => {
    setLastResult(null);
    setSubmitError(null);
  }, []);

  const reload = useCallback(() => {
    setSubmitError(null);
    setLastResult(null);
    return query.refetch();
  }, [query]);

  const loadError = query.isError
    ? describeApiError(query.error).message || translateText('Không thể tải danh sách Kana cần luyện viết.')
    : null;

  return {
    queue,
    practicedLocal,
    loading: enabled && query.isPending,
    retrying: enabled && query.isFetching,
    error: submitError || loadError,
    saveError: submitError,
    rawError: query.isError ? query.error : null,
    lastResult,
    submitResult,
    clearFeedback,
    reload,
  };
}
