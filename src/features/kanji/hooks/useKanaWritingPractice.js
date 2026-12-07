import { useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getAllKanaForWriting } from '@/features/kanji/api/kanaWritingApi.js';
import { describeApiError } from '@/api/apiErrors.js';
import { translateText } from '@/locales/locale.js';

const isKanaType = (type) => type === 'Hiragana' || type === 'Katakana';

/**
 * Full Kana library (romaji, audio, stroke count) for Hiragana / Katakana.
 * Stroke practice is free and unlimited, so nothing is scored or saved here.
 * Uses React Query staleTime caching so opening/closing modals or navigating back never triggers redundant refetches.
 */
export function useKanaWritingPractice(type) {
  const enabled = isKanaType(type);

  const query = useQuery({
    queryKey: ['kana-writing-queue', type],
    queryFn: async () => {
      const data = await getAllKanaForWriting(type);
      return Array.isArray(data) ? data.filter(Boolean) : [];
    },
    enabled,
    staleTime: 5 * 60 * 1000,
  });

  const queue = enabled ? query.data ?? [] : [];

  const reload = useCallback(() => query.refetch(), [query]);

  const loadError = query.isError
    ? describeApiError(query.error).message || translateText('Không thể tải danh sách Kana cần luyện viết.')
    : null;

  return {
    queue,
    loading: enabled && query.isPending,
    retrying: enabled && query.isFetching,
    error: loadError,
    rawError: query.isError ? query.error : null,
    reload,
  };
}
