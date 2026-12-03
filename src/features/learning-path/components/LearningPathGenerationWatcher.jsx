import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { notify } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import { getLearningPathGenerationStatus } from '../api/learningPathApi.js';
import { invalidateLearnerSetupQueries } from '../useLearningPathAccess.js';
import {
  GENERATION_STATUS_QUERY_KEY,
  GENERATION_WATCH_EVENT,
  GENERATION_WATCH_POLL_MS,
  clearWatchedGeneration,
  describeGenerationFailure,
  readWatchedGeneration,
} from '../learningPathGenerationModel.js';

/**
 * Mounted once in the Learner shell. Idle (no requests) unless the learner minimised the Riki
 * generation dialog; then it follows the server status on any learner page and announces the
 * real outcome with a toast.
 */
export default function LearningPathGenerationWatcher() {
  const { tr } = useLocale();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [watched, setWatched] = useState(() => readWatchedGeneration());

  useEffect(() => {
    const sync = () => setWatched(readWatchedGeneration());
    window.addEventListener(GENERATION_WATCH_EVENT, sync);
    return () => window.removeEventListener(GENERATION_WATCH_EVENT, sync);
  }, []);

  const statusQuery = useQuery({
    queryKey: GENERATION_STATUS_QUERY_KEY,
    queryFn: getLearningPathGenerationStatus,
    enabled: Boolean(watched),
    staleTime: 0,
    retry: false,
    refetchInterval: watched ? GENERATION_WATCH_POLL_MS : false,
  });

  const status = statusQuery.data;
  useEffect(() => {
    if (!watched || !status || status.state === 'running') return;
    // Only a status fetched after minimising counts; never announce from a cached snapshot.
    if (statusQuery.isFetching) return;
    clearWatchedGeneration();
    const sameRun = !watched.startedAt || status.startedAt === watched.startedAt;
    const openRoadmap = { label: tr('Xem lộ trình'), onClick: () => navigate('/roadmap') };

    if (sameRun && status.state === 'succeeded') {
      void Promise.allSettled([
        invalidateLearnerSetupQueries(queryClient),
        queryClient.invalidateQueries({ queryKey: ['study-subscription'] }),
      ]);
      notify.success(
        status.kind === 'preview' ? tr('Bản xem trước lộ trình đã sẵn sàng!') : tr('Lộ trình của bạn đã sẵn sàng!'),
        tr('Riki đã thiết kế xong lộ trình học dành riêng cho bạn.'),
        { key: 'ai-path-generation', replace: true, duration: 12000, action: openRoadmap },
      );
      return;
    }
    if (sameRun && status.state === 'failed') {
      const copy = describeGenerationFailure(status.errorCode);
      notify.error(
        tr('Riki chưa thể hoàn thành lộ trình'),
        status.creditsPreserved
          ? `${tr(copy.message)} ${tr('Lượt AI của bạn vẫn được bảo toàn.')}`
          : tr(copy.message),
        { key: 'ai-path-generation', replace: true, duration: 12000, action: openRoadmap },
      );
      return;
    }
    notify.warning(
      tr('Riki không còn theo dõi được lần tạo lộ trình'),
      tr('Hãy mở trang Lộ trình để kiểm tra kết quả.'),
      { key: 'ai-path-generation', replace: true, duration: 12000, action: openRoadmap },
    );
  }, [watched, status, statusQuery.isFetching, navigate, queryClient, tr]);

  return null;
}
