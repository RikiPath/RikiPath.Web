import { useEffect, useMemo } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { errorMessage as formatApiError } from '@/api/apiErrors.js';
import { getSession } from '@/app/auth/session.js';
import { Award, Mic, PenLine, Ticket } from 'lucide-react';
import {
  Badge,
  Banner,
  Button,
  Card,
  ContextualEmptyState,
  ContextualErrorState,
  DetailPageHeader,
  PageContainer,
  SakuraLoader,
} from '@/components/ui';
import { ControlGroup, CounterPill } from '@/features/learner-ui';
import { notify } from '@/components/ui/feedbackStore.js';
import { useStudyAccess } from '@/features/entitlements/useStudyAccess.js';
import { resolveFeatureAiQuota, resolveUnifiedAiWallet } from '@/features/checkout/planGroups.js';
import {
  getPracticeHistory,
  getPracticeSubmission,
  regradePracticeSubmission,
} from '@/features/practice/api/practiceSubmissionApi.js';
import { LearnerShell } from '@/layouts';
import { useLocale } from '@/locales/locale.js';
import PronunciationFeedback from '@/features/speaking/PronunciationFeedback.jsx';

import { formatDateTime } from '@/utils/dateTimeFormat.js';

function formatWhen(value) {
  return formatDateTime(value, '');
}

function normalizePracticeSubmissionType(type) {
  const value = String(type == null ? '' : type).trim().toLowerCase();
  return value === '0' ? 'writing' : value === '2' ? 'speaking' : value;
}

export default function AIScoringResult() {
  const { tr, trf } = useLocale();
  const { pathname } = useLocation();
  const [params, setParams] = useSearchParams();
  const submissionId = Number(params.get('submissionId')) || 0;
  const speakingOnly = params.get('type') === 'speaking';
  const session = getSession();
  const signedIn = Boolean(session?.accessToken);
  const uid = session?.userId ?? 'anon';
  const client = useQueryClient();
  const studyAccess = useStudyAccess();
  const subscription = studyAccess.data;
  const wallet = subscription ? resolveUnifiedAiWallet(subscription) : null;

  const historyQuery = useQuery({
    queryKey: ['practice-history', uid],
    queryFn: getPracticeHistory,
    enabled: signedIn,
  });

  const history = useMemo(() => {
    const submissions = Array.isArray(historyQuery.data) ? historyQuery.data : [];
    const writingAndSpeaking = submissions.filter((item) => {
      const type = normalizePracticeSubmissionType(item?.type);
      return type === 'writing' || type === 'speaking';
    });
    if (!speakingOnly) return writingAndSpeaking;
    return writingAndSpeaking.filter((item) => normalizePracticeSubmissionType(item?.type) === 'speaking');
  }, [historyQuery.data, speakingOnly]);

  useEffect(() => {
    if (!historyQuery.isSuccess) return;

    const selectedInHistory = history.some((item) => Number(item.id) === submissionId);
    if (history.length > 0 && (!submissionId || !selectedInHistory)) {
      const next = { submissionId: String(history[0].id) };
      if (speakingOnly) next.type = 'speaking';
      setParams(next, { replace: true });
    } else if (history.length === 0 && submissionId) {
      setParams(speakingOnly ? { type: 'speaking' } : {}, { replace: true });
    }
  }, [history, historyQuery.isSuccess, submissionId, speakingOnly, setParams]);

  const detailQuery = useQuery({
    queryKey: ['practice-submission', uid, submissionId],
    queryFn: () => getPracticeSubmission(submissionId),
    enabled: signedIn && submissionId > 0 && history.some((item) => Number(item.id) === submissionId),
  });

  const regrade = useMutation({
    mutationFn: () => {
      notify.loading(tr('Đang chấm lại bài luyện…'), '', { key: 'ai-regrade', maxWaitMs: 30000 });
      return regradePracticeSubmission(submissionId);
    },
    onSuccess: async () => {
      notify.success(tr('Đã cập nhật kết quả chấm lại.'), '', { key: 'ai-regrade', replace: true });
      await detailQuery.refetch();
      await client.invalidateQueries({ queryKey: ['practice-history', uid] });
    },
    onError: (err) => notify.apiError(err, tr('Chưa chấm lại được bài'), { key: 'ai-regrade', replace: true }),
    onSettled: () => {
      void client.invalidateQueries({ queryKey: ['study-subscription'] });
    },
  });

  const detail = detailQuery.data;
  const grading = detail?.grading;
  const isSpeaking = normalizePracticeSubmissionType(detail?.type) === 'speaking';
  const activeQuotaInfo = detail
    ? resolveFeatureAiQuota(subscription, isSpeaking ? 'AI_SPEAKING' : 'AI_WRITING', isSpeaking ? 'speaking' : 'writing')
    : null;
  const displayAiQuota = activeQuotaInfo ? activeQuotaInfo.remaining : (wallet ? wallet.unifiedRemaining : null);
  const regradeCost = activeQuotaInfo ? activeQuotaInfo.cost : 1;
  const isQuotaError = Boolean(
    regrade.isError &&
      (regrade.error?.status === 403 ||
        ['AI_CREDIT_REQUIRED', 'WRITING_PACKAGE_REQUIRED', 'SPEAKING_PACKAGE_REQUIRED', 'SELF_STUDY_PACKAGE_REQUIRED'].includes(
          regrade.error?.data?.errorCode || regrade.error?.errorCode,
        )),
  );

  return (
    <LearnerShell pathname="/ai-scoring" breadcrumb={tr('Lịch sử luyện viết & nói')}>
      <PageContainer width="default" className="space-y-4">
        <DetailPageHeader
          compact
          backFallbackTo={speakingOnly ? '/riki/speaking' : '/riki/essay/'}
          backLabel={speakingOnly ? 'Về Luyện nói' : 'Về Luyện viết'}
          backOriginLabel="Quay lại"
          icon={Award}
          title={tr('Lịch sử luyện viết & nói')}
          description={tr('Xem lại bài viết, bài nói, bản thu âm và nhận xét AI.')}
          actions={
            <ControlGroup>
              {displayAiQuota !== null && (
                <CounterPill icon={Ticket} tone={displayAiQuota > 0 ? 'brand' : 'neutral'}>
                  {trf('Lượt AI còn lại: {0}', { 0: displayAiQuota })}
                </CounterPill>
              )}
              <Button
                as={Link}
                to={speakingOnly ? '/riki/speaking' : '/sentence-studio/'}
                variant="primary"
                size="md"
                icon={speakingOnly ? Mic : PenLine}
              >
                {speakingOnly ? tr('Luyện nói') : tr('Viết bài mới')}
              </Button>
            </ControlGroup>
          }
        />

        {!signedIn ? (
          <Banner
            tone="info"
            actions={
              <Link to="/auth" state={{ from: { pathname } }} className="rp-link text-xs font-semibold">
                {tr('Đăng nhập')}
              </Link>
            }
          >
            {tr('Đăng nhập để xem lịch sử các bài đã nộp và nhận xét AI.')}
          </Banner>
        ) : historyQuery.isSuccess && history.length === 0 ? (
          <div className="mx-auto max-w-xl py-4">
            <ContextualEmptyState
              variant="card"
              illustration="homework"
              title={tr('Chưa có bài nào được nộp.')}
              description={tr('Hãy hoàn thành một bài luyện viết hoặc luyện nói để xem lại nội dung và góp ý từ AI.')}
              action={
                <Button
                  as={Link}
                  to={speakingOnly ? '/riki/speaking' : '/sentence-studio/'}
                  variant="primary"
                  size="sm"
                  icon={speakingOnly ? Mic : PenLine}
                >
                  {speakingOnly ? tr('Luyện nói') : tr('Viết bài mới')}
                </Button>
              }
            />
          </div>
        ) : (
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(250px,0.34fr)_minmax(0,1fr)]">
            <Card className="p-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-rp-text">{tr('Bài đã nộp')}</h2>
                <Badge tone="neutral" size="sm" icon={false}>
                  {history.length}
                </Badge>
              </div>

              {historyQuery.isLoading && (
                <SakuraLoader variant="inline" context="writing" label={tr('Đang tải lịch sử bài viết')} delay={160} />
              )}

              {historyQuery.isError && (
                <ContextualErrorState
                  variant="inline"
                  compact
                  className="mt-3"
                  error={historyQuery.error}
                  title={tr('Chưa tải được lịch sử')}
                  onRetry={() => historyQuery.refetch()}
                  retrying={historyQuery.isFetching}
                />
              )}

              {history.length === 0 && historyQuery.isSuccess && (
                <ContextualEmptyState
                  variant="inline"
                  size="sm"
                  illustration="homework"
                  title={tr('Chưa có bài nào được nộp.')}
                  className="mt-3"
                />
              )}

              <ul className="mt-3 max-h-[60vh] space-y-1.5 overflow-y-auto">
                {history.map((item) => {
                  const active = Number(item.id) === submissionId;
                  const isSpeakingItem = normalizePracticeSubmissionType(item.type) === 'speaking';
                  const hasScore = item.overallScore != null && Number.isFinite(Number(item.overallScore));
                  const resultLabel = !item.isGraded
                    ? tr('Chưa chấm')
                    : hasScore
                      ? (item.awardedBandCode
                        ? `${Math.round(Number(item.overallScore))}/100 · ${item.awardedBandCode}`
                        : String(Math.round(Number(item.overallScore))) + '/100')
                      : tr('Đã nhận xét');
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => {
                          const next = { submissionId: String(item.id) };
                          if (speakingOnly) next.type = 'speaking';
                          setParams(next);
                        }}
                        className={`rp-focus w-full rounded-xl border px-3 py-2.5 text-left transition-colors ${
                          active
                            ? 'border-rp-brand bg-rp-brand-tint text-rp-brand-strong'
                            : 'border-transparent hover:bg-rp-brand-tint/50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-semibold text-rp-text">
                            {tr(isSpeakingItem ? 'Luyện nói' : 'Luyện viết')}
                            {!isSpeakingItem && item.certificateLevelCode ? ' · ' + item.certificateLevelCode : ''}
                          </span>
                          <Badge tone={item.isGraded ? 'brand' : 'neutral'} size="sm" icon={false}>
                            {resultLabel}
                          </Badge>
                        </div>
                        <span className="mt-1 block text-[11px] text-rp-text-muted">{formatWhen(item.submittedAt)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </Card>

            <Card>
              {!submissionId && !historyQuery.isLoading && (
                <ContextualEmptyState
                  illustration="clock"
                  title={tr('Chưa chọn bài luyện')}
                  description={tr('Chọn một bài ở cột bên để xem nội dung và nhận xét.')}
                  action={
                    <Button as={Link} to={speakingOnly ? '/riki/speaking' : '/sentence-studio/'} variant="primary" size="sm">
                      {speakingOnly ? tr('Luyện nói') : tr('Viết bài mới')}
                    </Button>
                  }
                />
              )}

              {detailQuery.isLoading && submissionId > 0 && (
                <SakuraLoader variant="section" context="writing" label={tr('Đang tải nhận xét bài viết')} delay={160} />
              )}

              {detailQuery.isError && (
                <ContextualErrorState
                  variant="inline"
                  error={detailQuery.error}
                  title={tr('Chưa tải được nhận xét bài viết')}
                  onRetry={() => detailQuery.refetch()}
                  retrying={detailQuery.isFetching}
                />
              )}

              {detail && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-rp-line pb-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone="brand" size="sm" icon={false}>
                          {isSpeaking ? tr('Luyện nói') : detail.certificateLevelCode || tr('Luyện viết')}
                        </Badge>
                        {grading?.awardedBand?.label && (
                          <Badge tone="brand" size="sm" icon={Award}>
                            {grading.awardedBand.label}
                          </Badge>
                        )}
                      </div>
                      <h2 className="mt-2 text-lg font-semibold text-rp-text">
                        {isSpeaking ? tr('Nhận xét bài nói') : tr('Nhận xét bài viết')}
                      </h2>
                      {grading?.referenceStandard && (
                        <p className="mt-0.5 text-xs text-rp-text-muted">
                          {trf('Khung tiêu chí tham chiếu: {0}', { 0: grading.referenceStandard })}
                        </p>
                      )}
                      {detail.submittedAt && (
                        <p className="mt-0.5 text-xs text-rp-text-muted">{formatWhen(detail.submittedAt)}</p>
                      )}
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-rp-text-muted">{tr('Điểm tổng quan')}</p>
                      <p className="text-3xl font-bold tabular-nums text-rp-brand">
                        {grading?.overallScore != null ? String(Math.round(grading.overallScore)) + '/100' : '—'}
                      </p>
                    </div>
                  </div>

                  {grading?.awardedBand?.descriptor && (
                    <div className="rounded-xl border border-rp-brand-border bg-rp-brand-tint/40 px-4 py-3 text-xs">
                      <p className="font-semibold text-rp-brand-strong">
                        {trf('Mức xếp loại (Band): {0}', { 0: grading.awardedBand.label })}
                      </p>
                      <p className="mt-1 leading-5 text-rp-text-2">{grading.awardedBand.descriptor}</p>
                    </div>
                  )}

                  {detail.textContent && (
                    <div className="rounded-xl border border-rp-line bg-rp-bg-2 px-4 py-3">
                      <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-rp-text-muted">
                        {isSpeaking ? tr('Bản chép lời') : tr('Nội dung bài viết')}
                      </p>
                      <p lang="ja" className="whitespace-pre-wrap text-sm leading-7 text-rp-text">
                        {detail.textContent}
                      </p>
                    </div>
                  )}

                  {isSpeaking && detail.audioUrl && (
                    <div className="rounded-xl border border-rp-line bg-rp-bg-2 p-3.5">
                      <p className="mb-2 text-xs font-semibold text-rp-text">{tr('Nghe lại bản thu đã lưu')}</p>
                      <audio controls src={detail.audioUrl} className="w-full" />
                    </div>
                  )}

                  {isSpeaking && <PronunciationFeedback assessment={grading?.pronunciation} audioFeedback={grading?.speakingAudioFeedback} />}

                  {detailQuery.data && !grading && (
                    <Banner tone="info">
                      {tr('Bài đã lưu nhưng chưa có điểm AI. Bạn có thể chọn Chấm lại bên dưới.')}
                    </Banner>
                  )}

                  {grading?.criteria?.length > 0 && (
                    <ul className="grid gap-3 sm:grid-cols-2">
                      {grading.criteria.map((item, idx) => {
                        const maxScore = Number(item.maxScore) > 0 ? Number(item.maxScore) : 10;
                        return (
                          <li key={item.name || idx} className="rounded-xl border border-rp-line bg-rp-bg-2/70 px-3.5 py-3">
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-xs font-semibold text-rp-text">{item.name}</p>
                              <Badge tone="neutral" size="sm" icon={false}>
                                {item.score}/{maxScore}
                              </Badge>
                            </div>
                            {item.comment && <p className="mt-1.5 text-xs leading-5 text-rp-text-2">{item.comment}</p>}
                          </li>
                        );
                      })}
                    </ul>
                  )}

                  {grading?.strengths?.length > 0 && (
                    <div className="rounded-xl border border-rp-line bg-rp-bg-2 p-3.5">
                      <h3 className="text-xs font-semibold text-rp-success">{tr('Điểm mạnh')}</h3>
                      <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs leading-5 text-rp-text-2">
                        {grading.strengths.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {grading?.improvements?.length > 0 && (
                    <div className="rounded-xl border border-rp-line bg-rp-bg-2 p-3.5">
                      <h3 className="text-xs font-semibold text-rp-brand-strong">{tr('Cần cải thiện')}</h3>
                      <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs leading-5 text-rp-text-2">
                        {grading.improvements.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {grading?.corrections?.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-xs font-semibold text-rp-text">{tr('Gợi ý sửa câu')}</h3>
                      <ul className="space-y-2">
                        {grading.corrections.map((item, idx) => (
                          <li key={idx} className="rounded-xl border border-rp-line bg-rp-bg-2/70 px-3.5 py-3 text-xs">
                            <p lang="ja" className="text-rp-text-muted line-through">{item.original}</p>
                            <p lang="ja" className="mt-1 font-semibold text-rp-success">{item.suggestion}</p>
                            {item.reason && <p className="mt-1 text-rp-text-2">{item.reason}</p>}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {regrade.isError && (
                    <Banner
                      tone="danger"
                      actions={
                        isQuotaError ? (
                          <Link
                            to="/plans/"
                            state={{ from: { pathname }, requiredFeatureLabel: tr('Chấm bài AI') }}
                            className="rp-link text-xs font-semibold"
                          >
                            {tr('Mua gói ngay')}
                          </Link>
                        ) : null
                      }
                    >
                      {formatApiError(regrade.error, tr('Chưa chấm lại được bài này.'))}
                    </Banner>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rp-line pt-4">
                    <Link
                      to={isSpeaking ? '/speech/' : '/sentence-studio/'}
                      className="rp-link text-xs font-semibold"
                    >
                      {isSpeaking ? tr('← Luyện nói câu mới') : tr('← Viết bài mới')}
                    </Link>

                    <Button
                      type="button"
                      variant={grading ? 'secondary' : 'primary'}
                      size="sm"
                      disabled={regrade.isPending}
                      loading={regrade.isPending}
                      onClick={() => regrade.mutate()}
                    >
                      {regrade.isPending ? tr('Đang chấm lại…') : trf('Chấm lại · {0} lượt AI', { 0: regradeCost })}
                    </Button>
                  </div>
                </div>
              )}
            </Card>
          </div>
        )}
      </PageContainer>
    </LearnerShell>
  );
}
