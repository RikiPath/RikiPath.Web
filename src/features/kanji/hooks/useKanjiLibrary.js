import { useCallback, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getKanjiLibraryCatalog } from '@/features/kanji/api/kanjiWritingApi.js';
import { getJlptLevels } from '@/features/lessons/api/lessonApi.js';
import { mergeKanjiLibrary, summarizeKanjiCatalog } from '@/features/kanji/utils/kanjiLibrary.js';
import { getSession } from '@/app/auth/session.js';

/**
 * Kanji library catalog + JLPT levels. Stroke practice is free and unlimited, so no scores are loaded or saved.
 */
export function useKanjiLibrary({ enabled = true } = {}) {
  const session = getSession();
  const signedIn = Boolean(session?.accessToken);

  const catalogQuery = useQuery({
    queryKey: ['kanji-library-catalog'],
    queryFn: () => getKanjiLibraryCatalog(),
    enabled,
    staleTime: 5 * 60 * 1000,
  });

  const jlptQuery = useQuery({
    queryKey: ['jlpt-levels'],
    queryFn: async () => {
      try {
        return await getJlptLevels();
      } catch {
        return [];
      }
    },
    enabled,
    staleTime: 15 * 60 * 1000,
    retry: false,
  });

  const items = useMemo(() => mergeKanjiLibrary(catalogQuery.data?.items || []), [catalogQuery.data]);

  const summary = useMemo(
    () => summarizeKanjiCatalog(items, jlptQuery.data || []),
    [items, jlptQuery.data],
  );

  const reload = useCallback(
    () => Promise.all([
      catalogQuery.refetch({ cancelRefetch: true }),
      jlptQuery.refetch({ cancelRefetch: true }),
    ]),
    [catalogQuery, jlptQuery],
  );

  return {
    items,
    summary,
    signedIn,
    loading: catalogQuery.isPending && !catalogQuery.data,
    fetching: catalogQuery.isFetching,
    error: catalogQuery.isError ? catalogQuery.error : null,
    reload,
  };
}
