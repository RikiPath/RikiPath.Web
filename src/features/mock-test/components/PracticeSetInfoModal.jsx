import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  BookOpenText,
  Clock,
  Download,
  FileCheck2,
  FileText,
  Headphones,
  Languages,
  Layers,
  LockKeyhole,
  PlayCircle,
  Puzzle,
  Sparkles,
  SpellCheck,
} from 'lucide-react';
import { getPracticeSetPreview } from '@/features/mock-test/api/mockTestApi.js';
import {
  formatMockDateTime,
  formatScaleScore,
  formatScorePercent,
  resolvePracticeResultDisplay,
  resolvePracticeSkillGroup,
  resolveSkillLabel,
  resolveStatusMeta,
} from '@/features/mock-test/utils/practiceStatusHelpers.js';
import {
  Badge,
  Banner,
  Button,
  ContextualErrorState,
  Modal,
  OverlayCard,
  ProgressBar,
  SakuraLoader,
  cx,
} from '@/components/ui';
import { useLocale } from '@/locales/locale.js';

function ModalSkillGlyph({ item, className }) {
  if (item?.examKind === 'MixedPractice') return <Puzzle aria-hidden="true" className={className} />;
  if (item?.examKind === 'FullMockTest') return <FileCheck2 aria-hidden="true" className={className} />;
  const text = [...(Array.isArray(item?.includedSkills) ? item.includedSkills : []), item?.title || '']
    .join(' ')
    .toLowerCase();
  if (text.includes('kanji') || text.includes('hán tự')) return <SpellCheck aria-hidden="true" className={className} />;
  if (text.includes('listening') || text.includes('nghe')) return <Headphones aria-hidden="true" className={className} />;
  if (text.includes('reading') || text.includes('đọc')) return <BookOpenText aria-hidden="true" className={className} />;
  if (text.includes('grammar') || text.includes('ngữ pháp')) return <Layers aria-hidden="true" className={className} />;
  if (text.includes('vocab') || text.includes('từ vựng')) return <Languages aria-hidden="true" className={className} />;
  return <Clock aria-hidden="true" className={className} />;
}

export default function PracticeSetInfoModal({
  open,
  testId,
  initialSummary = null,
  onClose,
  onStartOrResume,
  onDownloadPdf,
  starting = false,
}) {
  const { tr, trf } = useLocale();
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const previewQuery = useQuery({
    queryKey: ['practice-set-preview', testId],
    queryFn: () => getPracticeSetPreview(testId),
    enabled: Boolean(open && testId),
    retry: false,
  });

  const data = previewQuery.data || initialSummary || {};
  const sections = previewQuery.data?.sections || [];
  const statusMeta = resolveStatusMeta(data.userStatus, tr);
  const isInProgress = data.userStatus === 'IN_PROGRESS' && Boolean(data.activeAttemptId);
  const isUnavailable = data.userStatus === 'UNAVAILABLE' || data.canStart === false && !isInProgress;

  const mainSkillText =
    Array.isArray(data.includedSkills) && data.includedSkills.length > 0
      ? data.includedSkills.map((s) => resolveSkillLabel(s, tr)).join(', ')
      : tr(resolvePracticeSkillGroup(data).label);

  async function handlePdfClick() {
    if (!onDownloadPdf || !testId || downloadingPdf) return;
    setDownloadingPdf(true);
    try {
      await onDownloadPdf(testId);
    } finally {
      setDownloadingPdf(false);
    }
  }

  const canDownloadPdf = Boolean(data.canDownloadPdf);

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={
        <span className="inline-flex items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rp-brand-border bg-rp-brand-tint text-rp-brand-strong">
            <ModalSkillGlyph item={data} className="h-4.5 w-4.5" />
          </span>
          <span className="min-w-0 truncate">{data.title ? tr(data.title) : tr('Thông tin bộ đề luyện tập')}</span>
        </span>
      }
      titleBadge={
        <span className="inline-flex flex-wrap items-center gap-1.5">
          {data.jlptLevelName && (
            <Badge tone="brand" size="sm" icon={false}>{data.jlptLevelName}</Badge>
          )}
          <Badge tone={statusMeta.tone} size="sm" icon={false}>{statusMeta.label}</Badge>
        </span>
      }
      description={data.description ? tr(data.description) : undefined}
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2.5">
          <div>
            {onDownloadPdf && (
              canDownloadPdf ? (
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  icon={Download}
                  loading={downloadingPdf}
                  disabled={previewQuery.isPending}
                  onClick={handlePdfClick}
                >
                  {tr('Tải đề PDF')}
                </Button>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-xs text-rp-text-muted">
                  <LockKeyhole aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                  {tr('Hoàn thành bài luyện tập để tải đề PDF')}
                </span>
              )
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="secondary" size="md" onClick={onClose}>
              {tr('Đóng')}
            </Button>
            <Button
              type="button"
              variant="primary"
              size="md"
              icon={PlayCircle}
              loading={starting}
              disabled={isUnavailable || previewQuery.isError}
              onClick={() => onStartOrResume?.(previewQuery.data || data)}
            >
              {isInProgress ? tr('Làm tiếp') : tr('Bắt đầu luyện tập')}
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {data.unavailableReason && (
          <Banner tone="warning" title={tr('Trạng thái khả dụng')}>
            {tr(data.unavailableReason)}
          </Banner>
        )}

        {isInProgress && (
          <div className="rounded-xl border border-amber-200 bg-amber-50/75 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-amber-900">
              <span>
                {trf('Đang làm dở · Đã trả lời {0}/{1} câu ({2}%)', {
                  0: data.activeAnsweredCount ?? 0,
                  1: data.activeTotalQuestions ?? data.questionCount ?? 0,
                  2: data.activeProgressPercent ?? 0,
                })}
              </span>
              {data.activeLastSavedAt && (
                <span className="font-normal text-amber-800">
                  {trf('Lưu gần nhất: {0}', { 0: formatMockDateTime(data.activeLastSavedAt) })}
                </span>
              )}
            </div>
            <div className="mt-2">
              <ProgressBar
                value={data.activeProgressPercent ?? 0}
                max={100}
                label={tr('Tiến độ bộ đề đang làm')}
              />
            </div>
          </div>
        )}

        {!isInProgress && (initialSummary?.latestScoring || initialSummary?.latestScore != null) && (() => {
          const display = resolvePracticeResultDisplay(
            {
              scoring: initialSummary.latestScoring,
              latestScore: initialSummary.latestScore,
              latestCorrectCount: initialSummary.latestCorrectCount,
              latestTotalQuestions: initialSummary.latestTotalQuestions ?? data.questionCount ?? 0,
            },
            tr,
          );
          return (
            <div className={cx('space-y-1.5 rounded-xl border px-3.5 py-2.5', display.classes.box)}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className={cx('text-xs font-bold tabular-nums', display.classes.title)}>
                  {trf('Kết quả gần nhất: {0}/10 điểm', { 0: formatScaleScore(display.score10) })}
                </span>
                <div className="flex items-center gap-2">
                  <Badge tone={display.classes.badgeTone} size="sm" icon={false}>{display.bandLabel}</Badge>
                  {initialSummary.latestSubmittedAt && (
                    <span className={cx('text-[11px]', display.classes.meta)}>
                      {formatMockDateTime(initialSummary.latestSubmittedAt, false)}
                    </span>
                  )}
                </div>
              </div>
              <ProgressBar
                size="sm"
                tone={display.classes.barTone}
                value={display.score10}
                max={10}
                label={tr('Điểm luyện tập gần nhất')}
              />
              <p className={cx('text-[11.5px] tabular-nums', display.classes.meta)}>
                {trf('Đúng {0}/{1} câu · {2}%', {
                  0: display.correctCount,
                  1: display.totalQuestions,
                  2: formatScorePercent(display.accuracyPct),
                })}
              </p>
            </div>
          );
        })()}

        {/* 4 Summary Stat Tiles */}
        <OverlayCard>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rp-overlay-inset p-3">
              <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-rp-text-muted">
                <Clock aria-hidden="true" className="h-3.5 w-3.5 text-rp-brand-strong" />
                {tr('Thời gian dự kiến')}
              </div>
              <p className="mt-1 text-base font-bold text-rp-text">
                {data.timeLimitMinutes > 0 ? trf('{0} phút', { 0: data.timeLimitMinutes }) : tr('Không giới hạn')}
              </p>
            </div>
            <div className="rp-overlay-inset p-3">
              <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-rp-text-muted">
                <FileText aria-hidden="true" className="h-3.5 w-3.5 text-rp-brand-strong" />
                {tr('Tổng số câu hỏi')}
              </div>
              <p className="mt-1 text-base font-bold text-rp-text">
                {trf('{0} câu', { 0: data.questionCount ?? 0 })}
              </p>
            </div>
            <div className="rp-overlay-inset p-3">
              <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-rp-text-muted">
                <Layers aria-hidden="true" className="h-3.5 w-3.5 text-rp-brand-strong" />
                {tr('Kỹ năng chính')}
              </div>
              <p className="mt-1 truncate text-sm font-bold text-rp-text" title={mainSkillText}>
                {mainSkillText}
              </p>
            </div>
            <div className="rp-overlay-inset p-3">
              <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-rp-text-muted">
                <Sparkles aria-hidden="true" className="h-3.5 w-3.5 text-rp-brand-strong" />
                {tr('Cấp độ JLPT')}
              </div>
              <p className="mt-1 text-base font-bold text-rp-text">
                {data.jlptLevelName || 'JLPT'}
              </p>
            </div>
          </div>
        </OverlayCard>

        {/* Section structure overview (NO question content preview) */}
        <OverlayCard className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--rp-drawer-inset-border)] pb-2.5">
            <div>
              <h3 className="text-sm font-bold text-rp-text">{tr('Cấu trúc bộ đề luyện tập')}</h3>
              <p className="text-xs text-rp-text-muted">
                {tr('Nội dung câu hỏi được ẩn trước khi làm bài để đảm bảo hiệu quả tự đánh giá.')}
              </p>
            </div>
            {sections.length > 0 && (
              <Badge tone="neutral" size="sm" icon={false}>
                {trf('{0} phần', { 0: sections.length })}
              </Badge>
            )}
          </div>

          {previewQuery.isPending ? (
            <div className="py-6">
              <SakuraLoader variant="section" context="mocktest" label={tr('Đang tải cấu trúc bộ đề')} delay={120} />
            </div>
          ) : previewQuery.isError ? (
            <ContextualErrorState
              error={previewQuery.error}
              compact
              title={tr('Chưa tải được cấu trúc bộ đề')}
              onRetry={() => previewQuery.refetch()}
              retrying={previewQuery.isFetching}
            />
          ) : sections.length === 0 ? (
            <p className="py-4 text-sm text-rp-text-muted">{tr('Chưa có thông tin cấu trúc cho bộ đề này.')}</p>
          ) : (
            <div className="space-y-2">
              {sections.map((section, sIdx) => (
                <div
                  key={section.sectionId || sIdx}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--rp-drawer-inset-border)] bg-[var(--rp-drawer-inset-bg)] px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-rp-text">{tr(section.title)}</p>
                    <p className="mt-0.5 text-xs text-rp-text-muted">
                      {section.skillName ? `${resolveSkillLabel(section.skillName, tr)} · ` : ''}
                      {trf('{0} câu', { 0: section.questionCount })}
                      {section.durationMinutes > 0 ? ` · ${trf('{0} phút', { 0: section.durationMinutes })}` : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {section.skillName && (
                      <Badge tone="info" size="sm" icon={false}>
                        {resolveSkillLabel(section.skillName, tr)}
                      </Badge>
                    )}
                    {section.requiresAudio && (
                      <Badge tone="neutral" size="sm" icon={false}>
                        <span className="inline-flex items-center gap-1">
                          <Headphones aria-hidden="true" className="h-3 w-3 text-rp-brand-strong" />
                          {tr('Có audio')}
                        </span>
                      </Badge>
                    )}
                  </div>
                </div>
              ))}

              <div className="flex items-center gap-2 rounded-xl border border-rp-line/80 bg-rp-bg-2/60 px-3.5 py-2.5 text-xs text-rp-text-muted">
                <LockKeyhole aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-rp-brand-strong" />
                <span>{tr('Không xem trước câu hỏi bộ đề luyện tập. Bấm "Bắt đầu luyện tập" để vào làm bài.')}</span>
              </div>
            </div>
          )}
        </OverlayCard>
      </div>
    </Modal>
  );
}
