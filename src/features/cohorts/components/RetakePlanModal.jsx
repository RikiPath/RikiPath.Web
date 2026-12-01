import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChartNoAxesCombined } from 'lucide-react';
import { Banner, Button, Checkbox, Field, Input, Modal, Textarea, useSubmitGuard } from '@/components/ui';
import { errorMessage as formatApiError } from '@/api/apiErrors';
import { saveRetakeSupportPlan } from '@/features/cohorts/api/cohortApi';
import { useLocale } from '@/locales/locale.js';
import { formatDate } from '@/utils/dateTimeFormat.js';
import { SKILL_LABELS, parseSupportPlan } from '../utils/retakeSupportModel.js';

const SKILLS = ['vocabulary', 'grammar', 'reading', 'listening'];

function initialDraft(raw) {
  const parsed = parseSupportPlan(raw);
  if (parsed?.data) {
    const d = parsed.data;
    return {
      goal: d.goal || '', focusSkills: d.focusSkills || [], content: d.content || '',
      materials: d.materials || '', timeline: d.timeline || '', guidance: d.guidance || '',
    };
  }
  // Legacy free-text plan becomes the "Nội dung ôn tập" of the structured form.
  return { goal: '', focusSkills: [], content: parsed?.text || '', materials: '', timeline: '', guidance: '' };
}

/**
 * "Kế hoạch ôn lại" for an APPROVED retake-support request (Mentor of the class only; Backend re-checks).
 * Competency data is reference for planning, never a replacement for the official JLPT evidence.
 * No sessions, classes, payments or Mentor changes are created here.
 */
export default function RetakePlanModal({ request, cohortId, onClose, onSaved }) {
  const { tr } = useLocale();
  const [draft, setDraft] = useState(() => initialDraft(request?.mentorSupportPlan));
  const [error, setError] = useState('');
  const set = (key, value) => setDraft((d) => ({ ...d, [key]: value }));
  const toggleSkill = (code) => set('focusSkills', draft.focusSkills.includes(code)
    ? draft.focusSkills.filter((s) => s !== code)
    : [...draft.focusSkills, code]);
  const valid = draft.goal.trim() && draft.content.trim();

  const [save, saving] = useSubmitGuard(async () => {
    setError('');
    try {
      await saveRetakeSupportPlan(request.courseId, request.id, {
        goal: draft.goal.trim(),
        focusSkills: draft.focusSkills,
        content: draft.content.trim(),
        materials: draft.materials.trim() || null,
        timeline: draft.timeline.trim() || null,
        guidance: draft.guidance.trim() || null,
      });
      await onSaved?.();
      onClose?.();
    } catch (err) {
      setError(formatApiError(err, tr('Chưa lưu được kế hoạch ôn lại.')));
    }
  });

  const competencyLink = cohortId && request?.learnerId
    ? `/mentor-study-courses/${cohortId}/learners/${request.learnerId}/competency?tab=progress`
    : null;

  return (
    <Modal
      variant="form"
      open
      onClose={() => !saving && onClose?.()}
      size="lg"
      title={tr('Kế hoạch ôn lại JLPT')}
      description={request?.learnerName || tr('Học viên')}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>{tr('Hủy')}</Button>
          <Button variant="primary" onClick={() => void save()} loading={saving} disabled={saving || !valid}>
            {tr(request?.mentorSupportPlan ? 'Cập nhật kế hoạch' : 'Công bố kế hoạch')}
          </Button>
        </>
      )}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-rp-text-2">
          <span className="tabular-nums">
            {tr('Ngày thi JLPT')}: <strong>{formatDate(request?.examDate, '—')}</strong>
            {' · '}
            {tr('Ngày công bố kết quả')}: <strong>{formatDate(request?.resultPublishedAt, '—')}</strong>
          </span>
          {competencyLink && (
            <Button as={Link} to={competencyLink} variant="ghost" size="sm" icon={ChartNoAxesCombined}>
              {tr('Xem hồ sơ năng lực')}
            </Button>
          )}
        </div>
        <Field label={tr('Mục tiêu củng cố')} required>
          <Input value={draft.goal} maxLength={200} onChange={(e) => set('goal', e.target.value)} placeholder={tr('Ví dụ: đạt ≥ 60% ở Đọc hiểu trước kỳ thi tới')} />
        </Field>
        <Field label={tr('Kỹ năng trọng tâm')}>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {SKILLS.map((code) => (
              <Checkbox key={code} label={tr(SKILL_LABELS[code])} checked={draft.focusSkills.includes(code)} onChange={() => toggleSkill(code)} />
            ))}
          </div>
        </Field>
        <Field label={tr('Nội dung ôn tập')} required>
          <Textarea rows={3} maxLength={700} value={draft.content} onChange={(e) => set('content', e.target.value)} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={tr('Tài liệu / bài luyện tập đề xuất')}>
            <Textarea rows={2} maxLength={400} value={draft.materials} onChange={(e) => set('materials', e.target.value)} />
          </Field>
          <Field label={tr('Thời gian thực hiện dự kiến')}>
            <Input value={draft.timeline} maxLength={120} onChange={(e) => set('timeline', e.target.value)} placeholder={tr('Ví dụ: 4 tuần, trước kỳ thi tháng 7')} />
          </Field>
        </div>
        <Field label={tr('Hướng dẫn dành cho học viên')}>
          <Textarea rows={2} maxLength={400} value={draft.guidance} onChange={(e) => set('guidance', e.target.value)} />
        </Field>
        {error && <Banner tone="danger">{error}</Banner>}
      </div>
    </Modal>
  );
}
