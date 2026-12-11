import { CheckCircle2, TrendingUp } from 'lucide-react';
import { Button, Modal, OverlayCard, ProgressBar, formatDate } from '@/components/ui';
import { formatJlptLevel } from '@/utils/jlptLevel.js';
import { useLocale } from '@/locales/locale.js';

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function list(value) {
  return Array.isArray(value) ? value.map(text).filter(Boolean) : [];
}

function Section({ title, children }) {
  return (
    <OverlayCard>
      <h3 className="text-[14px] font-bold text-rp-text">{title}</h3>
      <div className="mt-2 space-y-2 text-[13.5px] leading-6 text-rp-text-2">{children}</div>
    </OverlayCard>
  );
}

/**
 * "Xem phân tích AI": the analysis Riki returned with the learner's path, shown in the shared Modal
 * (fixed header and footer, only the body scrolls). Only fields the path really carries are shown.
 */
export default function AiAnalysisModal({ open, onClose, path, targetLevelLabel }) {
  const { tr, trf } = useLocale();
  if (!path) return null;

  const summary = text(path.summary);
  const feasibility = text(path.feasibility);
  const studyTimeAdvice = text(path.studyTimeAdvice);
  const estimationNote = text(path.estimationNote);
  const strengths = list(path.strengths);
  const weaknesses = list(path.weaknesses);
  const focusTopics = list(path.focusTopics);
  const sections = (Array.isArray(path.sectionAssessments) ? path.sectionAssessments : [])
    .filter((item) => item && item.hasData && Number(item.totalCount) > 0);
  const totalDays = Number(path.totalStudyDays) || (Array.isArray(path.dailySchedules) ? path.dailySchedules.length : 0);
  const planFacts = [
    targetLevelLabel ? trf('Mục tiêu: JLPT {0}', { 0: formatJlptLevel(targetLevelLabel) }) : null,
    path.startingStudyLevelCode === 'PRE_N5' ? tr('Bắt đầu từ nhập môn tiếng Nhật') : null,
    totalDays > 0 ? trf('{0} ngày học', { 0: totalDays }) : null,
    Number(path.dailyStudyMinutes) > 0 ? trf('{0} phút mỗi ngày', { 0: path.dailyStudyMinutes }) : null,
    path.isAlternativePlan && path.planningExamDate
      ? trf('Ngày thi Riki đề xuất: {0}', { 0: formatDate(path.planningExamDate) })
      : path.targetExamDate
        ? trf('Ngày thi của bạn: {0}', { 0: formatDate(path.targetExamDate) })
        : null,
  ].filter(Boolean);

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      variant="detail"
      title={tr('Phân tích AI về lộ trình của bạn')}
      description={tr('Riki dựa trên bài đánh giá năng lực và mục tiêu của bạn để xây dựng lộ trình này.')}
      footer={(
        <Button variant="primary" size="md" onClick={onClose}>
          {tr('Đã hiểu')}
        </Button>
      )}
    >
      <div className="space-y-3">
        {(summary || planFacts.length > 0) && (
          <Section title={tr('Tóm tắt lộ trình')}>
            {planFacts.length > 0 && <p className="font-semibold text-rp-text">{planFacts.join(' · ')}</p>}
            {summary && <p>{summary}</p>}
          </Section>
        )}

        {(feasibility || studyTimeAdvice) && (
          <Section title={tr('Mức độ khả thi')}>
            {feasibility && <p>{feasibility}</p>}
            {studyTimeAdvice && <p>{studyTimeAdvice}</p>}
          </Section>
        )}

        {(strengths.length > 0 || weaknesses.length > 0) && (
          <div className="grid gap-3 md:grid-cols-2">
            {strengths.length > 0 && (
              <OverlayCard>
                <h3 className="flex items-center gap-1.5 text-[14px] font-bold text-rp-text">
                  <CheckCircle2 aria-hidden="true" className="h-4 w-4 text-rp-success" />
                  {tr('Điểm mạnh hiện tại')}
                </h3>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-[13.5px] leading-6 text-rp-text-2">
                  {strengths.map((item) => <li key={item}>{item}</li>)}
                </ul>
              </OverlayCard>
            )}
            {weaknesses.length > 0 && (
              <OverlayCard>
                <h3 className="flex items-center gap-1.5 text-[14px] font-bold text-rp-text">
                  <TrendingUp aria-hidden="true" className="h-4 w-4 text-rp-brand-strong dark:text-rp-brand" />
                  {tr('Ưu tiên cải thiện')}
                </h3>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-[13.5px] leading-6 text-rp-text-2">
                  {weaknesses.map((item) => <li key={item}>{item}</li>)}
                </ul>
              </OverlayCard>
            )}
          </div>
        )}

        {sections.length > 0 && (
          <Section title={tr('Kết quả theo kỹ năng')}>
            <ul className="space-y-3">
              {sections.map((item) => {
                const label = text(item.sectionTitle) || text(item.skill);
                const percent = Math.round(Number(item.scorePercent) || 0);
                return (
                  <li key={`${item.sectionId ?? label}`}>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-semibold text-rp-text">{label}</span>
                      <span className="tabular-nums text-rp-text-muted">
                        {trf('{0}/{1} câu đúng', { 0: item.correctCount, 1: item.totalCount })}
                        {item.estimatedLevelBand === 'PRE_N5'
                          ? ` · ${tr('Nhập môn tiếng Nhật')}`
                          : item.estimatedLevelCode ? ` · ${formatJlptLevel(item.estimatedLevelCode)}` : ''}
                      </span>
                    </div>
                    <ProgressBar value={percent} max={100} size="sm" className="mt-1.5" label={label} />
                    {text(item.recommendation) && <p className="mt-1.5 text-[12.5px] leading-5">{text(item.recommendation)}</p>}
                  </li>
                );
              })}
            </ul>
          </Section>
        )}

        {focusTopics.length > 0 && (
          <Section title={tr('Chủ đề Riki ưu tiên')}>
            <p>{focusTopics.join(' · ')}</p>
          </Section>
        )}

        {estimationNote && <p className="px-1 text-[12px] leading-5 text-rp-text-muted">{estimationNote}</p>}
      </div>
    </Modal>
  );
}
