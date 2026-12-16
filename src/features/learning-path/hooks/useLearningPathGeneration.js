import { useCallback, useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getLearningPathGenerationStatus, proposeLearningPath } from '../api/learningPathApi.js';
import { invalidateLearnerSetupQueries } from '../useLearningPathAccess.js';
import {
  GENERATION_POLL_MS,
  GENERATION_STATUS_QUERY_KEY,
  clearWatchedGeneration,
  markGenerationWatched,
  readWatchedGeneration,
} from '../learningPathGenerationModel.js';

function isLostConnection(error) {
  return Boolean(error?.isNetwork || error?.isTimeout);
}

/**
 * Drives the Riki AI generation dialog from two real sources: the generate/preview request and the
 * server's generation-status endpoint. The server status is authoritative: a client timeout or a
 * dropped connection while the server still runs keeps the dialog in "running", and a reload while
 * the server runs reopens it (recovery). Phases: idle | running | succeeded | failed.
 */
export function useLearningPathGeneration({ enabled = true, onSucceeded } = {}) {
  const queryClient = useQueryClient();
  // session: { baseline, recovered } — baseline is the startedAt of the run that existed before ours,
  // so an older finished run is never mistaken for this one.
  const [session, setSession] = useState(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [recoveryChecked, setRecoveryChecked] = useState(false);
  const succeededHandledRef = useRef(null);
  const onSucceededRef = useRef(onSucceeded);
  useEffect(() => {
    onSucceededRef.current = onSucceeded;
  }, [onSucceeded]);

  const mutation = useMutation({
    mutationFn: () => proposeLearningPath({}),
    // The Riki dialog shows every failure itself; no global error toast on top of it.
    meta: { silentError: true },
    onSettled: () => queryClient.invalidateQueries({ queryKey: GENERATION_STATUS_QUERY_KEY }),
  });

  const statusQuery = useQuery({
    queryKey: GENERATION_STATUS_QUERY_KEY,
    queryFn: getLearningPathGenerationStatus,
    enabled,
    staleTime: 0,
    retry: false,
    refetchInterval: (query) =>
      mutation.isPending || query.state.data?.state === 'running' ? GENERATION_POLL_MS : false,
  });

  const status = statusQuery.data;

  // Recovery: the page (re)loaded while the server is still generating for this learner.
  // Adjusted during render (first status answer only) instead of in an effect.
  if (!recoveryChecked && statusQuery.isSuccess) {
    setRecoveryChecked(true);
    if (status?.state === 'running' && !session) {
      setSession({ baseline: null, recovered: true });
      // A run the learner minimised stays minimised; the shell watcher announces its outcome.
      setDialogOpen(!readWatchedGeneration());
    }
  }

  const run = session && status && status.state !== 'idle' && status.startedAt
    && status.startedAt !== session.baseline
    ? status
    : null;

  let phase = 'idle';
  if (session) {
    if (mutation.isSuccess || run?.state === 'succeeded') phase = 'succeeded';
    else if (run?.state === 'failed') phase = 'failed';
    else if (mutation.isError) {
      const stillRunning = run?.state === 'running'
        || (isLostConnection(mutation.error) && statusQuery.isFetching);
      phase = stillRunning ? 'running' : 'failed';
    } else if (!mutation.isPending && !run && session.recovered) phase = 'failed';
    else phase = 'running';
  }

  let failure = null;
  if (phase === 'failed') {
    const mutationErrors = Array.isArray(mutation.error?.errors)
      ? mutation.error.errors.filter((item) => typeof item === 'string' && item.trim())
      : [];
    if (run?.state === 'failed') {
      failure = {
        code: run.errorCode,
        message: run.errorMessage || mutation.error?.message || '',
        missingInputs: mutationErrors,
        creditsPreserved: run.creditsPreserved === true,
      };
    } else if (mutation.isError) {
      failure = {
        code: mutation.error?.errorCode || (isLostConnection(mutation.error) ? 'NETWORK' : null),
        message: mutation.error?.message || '',
        missingInputs: mutationErrors,
        creditsPreserved: false,
      };
    } else {
      failure = { code: 'TRACKING_LOST', message: '', missingInputs: [], creditsPreserved: false };
    }
  }

  const result = mutation.data?.active || mutation.data?.preview || null;
  const isPreview = Boolean(mutation.data?.preview) || run?.kind === 'preview';
  const canMinimize = phase === 'running' && run?.state === 'running' && run.continuesWhenClientLeaves === true;

  // Refresh learner data once per successful session (also when the request itself was lost).
  useEffect(() => {
    if (phase !== 'succeeded' || !session || succeededHandledRef.current === session) return;
    succeededHandledRef.current = session;
    void Promise.allSettled([
      invalidateLearnerSetupQueries(queryClient),
      queryClient.invalidateQueries({ queryKey: ['study-subscription'] }),
    ]);
    onSucceededRef.current?.(result);
  }, [phase, session, result, queryClient]);

  const start = useCallback(async () => {
    if (mutation.isPending || phase === 'running') {
      clearWatchedGeneration();
      setDialogOpen(true);
      return;
    }
    clearWatchedGeneration();
    mutation.reset();
    setSession({ baseline: status?.startedAt ?? null, recovered: false });
    setDialogOpen(true);
    const latest = await queryClient
      .fetchQuery({ queryKey: GENERATION_STATUS_QUERY_KEY, queryFn: getLearningPathGenerationStatus, staleTime: 0 })
      .catch(() => null);
    // A run already in flight (another tab) is joined by the server, so it is this session's run.
    const baseline = latest?.state === 'running' ? null : latest?.startedAt ?? null;
    setSession({ baseline, recovered: false });
    mutation.mutate();
  }, [mutation, phase, status?.startedAt, queryClient]);

  /** Hide the dialog; only offered when the server confirmed it keeps working without this page. */
  const minimize = useCallback(() => {
    markGenerationWatched(run?.startedAt);
    setDialogOpen(false);
  }, [run?.startedAt]);

  const reopen = useCallback(() => {
    clearWatchedGeneration();
    setDialogOpen(true);
  }, []);

  /** Close a finished dialog and forget the session. */
  const dismiss = useCallback(() => {
    setDialogOpen(false);
    setSession(null);
    mutation.reset();
  }, [mutation]);

  return {
    phase,
    status: run,
    result,
    isPreview,
    failure,
    canMinimize,
    dialogOpen,
    isRunning: phase === 'running',
    start,
    minimize,
    reopen,
    dismiss,
  };
}
