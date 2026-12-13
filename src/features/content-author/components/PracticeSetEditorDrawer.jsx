import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Download,
  FileArchive,
  FileSpreadsheet,
  FileText,
  GitBranch,
  Layers,
  Pencil,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  ActionMenu,
  Badge,
  Banner,
  Button,
  Checkbox,
  CustomSelect,
  Drawer,
  Field,
  IconButton,
  Input,
  OverlayCard,
  RichQuestionText,
  Textarea,
  cx,
} from '@/components/ui';
import { AdminStatusBadge } from '@/features/admin/components/AdminPrimitives.jsx';
import {
  formatExamKindLabel,
  formatSkillLabel,
  formatTemplateKindLabel,
  getAuthorStatusMeta,
  isAuthorApprovedStatus,
  isAuthorNeedsRevisionStatus,
} from '@/features/content-author/utils/authorStatus.js';
import { useLocale } from '@/locales/locale.js';

const PRACTICE_KIND_OPTIONS = [
  { value: 'PracticeSet', label: 'Bộ đề luyện tập' },
  { value: 'MixedPractice', label: 'Bộ luyện tập tổng hợp' },
];

function isRedundantSectionTitle(title, index) {
  const clean = String(title || '').trim();
  if (!clean) return true;
  const normalized = clean.toLowerCase();
  return normalized === `phần ${index + 1}` || normalized === `section ${index + 1}`;
}

function isSkillMismatch(questionSkillName, sectionSkillName) {
  if (!questionSkillName || !sectionSkillName) return false;
  return String(questionSkillName).trim().toLowerCase() !== String(sectionSkillName).trim().toLowerCase();
}

export default function PracticeSetEditorDrawer({
  open,
  editingExam,
  isPracticeMode,
  isLocked,
  isProposedRevision,
  validationResult,
  validating,
  submitting,
  submitFooterLabel,
  levels,
  skills,
  levelSections,
  bodyRef,
  onClose,
  onMutateExam,
  onAddSection,
  onUpdateSection,
  onMoveSection,
  onRemoveSection,
  onOpenBankPicker,
  onOpenCreateQuestion,
  onOpenCreatePassage,
  onEditQuestionSlot,
  onMoveQuestionSlot,
  onRemoveQuestionSlot,
  onValidate,
  onSaveAndSubmit,
  onStartRevisionCopy,
  onExportExam,
}) {
  const { tr, trf } = useLocale();
  const [infoCollapsed, setInfoCollapsed] = useState(false);
  const [collapsedSections, setCollapsedSections] = useState(() => ({}));

  const sections = useMemo(() => editingExam?.sections || [], [editingExam]);
  const totalSectionMinutes = useMemo(
    () => sections.reduce((sum, sec) => sum + (Number(sec.durationMinutes) || 0), 0),
    [sections],
  );
  const totalQuestionCount = useMemo(
    () => sections.reduce((sum, sec) => sum + (sec.questions?.length || 0), 0),
    [sections],
  );
  const totalMinutes = Number(editingExam?.timeLimitMinutes) || 0;
  const durationMismatch = sections.length > 0 && totalSectionMinutes !== totalMinutes;

  const validationErrorCount = useMemo(
    () => (validationResult?.issues || []).filter((iss) => iss.severity === 'Error').length,
    [validationResult],
  );
  const validationIssueCount = validationResult?.issues?.length || 0;

  const activeLevelObj = useMemo(
    () => levels.find((l) => Number(l.id) === Number(editingExam?.certificateLevelId)),
    [editingExam?.certificateLevelId, levels],
  );

  const toggleSectionCollapse = (idx) => {
    setCollapsedSections((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const drawerTitle = editingExam?.title?.trim() || (editingExam ? formatExamKindLabel(editingExam.examKind, tr) : '');

  const statusMeta = editingExam
    ? getAuthorStatusMeta(isProposedRevision ? 'Approved' : editingExam.publishStatus)
    : null;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      side="right"
      width="w-full lg:w-[min(940px,86vw)]"
      zIndexClass="z-[95]"
      panelStyle={{ '--rp-dur-drawer-in': '280ms' }}
      bodyRef={bodyRef}
      dismissible={!validating && !submitting}
      title={drawerTitle}
      titleBadge={
        editingExam ? (
          <>
            <Badge tone="brand" size="sm" icon={false}>
              {formatExamKindLabel(editingExam.examKind, tr)}
            </Badge>
            {statusMeta && (
              <AdminStatusBadge
                tone={statusMeta.tone}
                label={tr(isProposedRevision ? 'Đề xuất chỉnh sửa' : statusMeta.label)}
              />
            )}
          </>
        ) : null
      }
      subheader={
        editingExam?.id ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-rp-text-muted">
              {tr('Bạn có thể kiểm tra cấu trúc hoặc xuất tệp dữ liệu bất kỳ lúc nào.')}
            </span>
            <ActionMenu
              label="Xuất dữ liệu"
              icon={Download}
              variant="secondary"
              size="sm"
              testId="exam-editor-export-menu"
              items={[
                {
                  key: 'exp-xlsx',
                  label: 'Xuất bảng tính Excel',
                  icon: FileSpreadsheet,
                  onClick: () => onExportExam(editingExam.id, 'xlsx', false),
                },
                {
                  key: 'exp-json',
                  label: 'Xuất tệp dữ liệu cấu trúc',
                  icon: Download,
                  onClick: () => onExportExam(editingExam.id, 'json', true),
                },
                {
                  key: 'exp-zip',
                  label: 'Xuất gói đề thi kèm tệp',
                  icon: FileArchive,
                  onClick: () => onExportExam(editingExam.id, 'zip', true),
                },
                {
                  key: 'exp-pdf-exam',
                  label: 'Xuất PDF đề thi',
                  icon: FileText,
                  onClick: () => onExportExam(editingExam.id, 'pdf', false),
                },
                {
                  key: 'exp-pdf-ans',
                  label: 'Xuất PDF đáp án',
                  icon: FileText,
                  onClick: () => onExportExam(editingExam.id, 'pdf', true),
                },
              ]}
            />
          </div>
        ) : null
      }
      footer={
        editingExam ? (
          <div className="flex w-full flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={onClose}
              disabled={submitting}
            >
              {tr('Đóng')}
            </Button>
            {!isLocked && (
              <>
                <Button
                  type="button"
                  variant="secondary"
                  icon={ShieldCheck}
                  loading={validating}
                  disabled={submitting}
                  onClick={onValidate}
                >
                  <span>{tr('Kiểm tra đề')}</span>
                  {validationIssueCount > 0 && (
                    <span
                      className={cx(
                        'ml-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-bold tabular-nums',
                        validationErrorCount > 0
                          ? 'bg-rp-danger text-white'
                          : 'bg-rp-warning text-white',
                      )}
                    >
                      {validationErrorCount > 0 ? validationErrorCount : validationIssueCount}
                    </span>
                  )}
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  icon={Send}
                  loading={submitting}
                  disabled={!editingExam.title?.trim()}
                  onClick={() => onSaveAndSubmit(editingExam)}
                >
                  {submitFooterLabel}
                </Button>
              </>
            )}
          </div>
        ) : null
      }
    >
      {editingExam && (
        <div className="space-y-4">
          {editingExam.reviewNote && (
            <Banner
              tone={isAuthorNeedsRevisionStatus(editingExam.publishStatus) ? 'danger' : 'info'}
              title={tr('Phản hồi từ Quản trị viên')}
            >
              {editingExam.reviewNote}
            </Banner>
          )}

          {isLocked && (
            <Banner
              tone="info"
              title={tr('Nội dung đang khóa chỉnh sửa trực tiếp')}
              actions={
                isAuthorApprovedStatus(editingExam.publishStatus) ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    icon={GitBranch}
                    onClick={() => onStartRevisionCopy(editingExam)}
                  >
                    {tr('Đề xuất chỉnh sửa')}
                  </Button>
                ) : null
              }
            >
              {tr('Nội dung đang chờ duyệt hoặc đã xuất bản không thể sửa trực tiếp để bảo vệ dữ liệu học viên.')}
            </Banner>
          )}

          {validationResult && (
            <Banner
              tone={validationResult.isValid ? 'success' : 'warning'}
              title={tr('Kết quả kiểm tra cấu trúc')}
            >
              <p className="text-sm">
                {trf('Tổng câu hỏi: {0} · Thiếu âm thanh nghe hiểu: {1} · Kỹ năng: {2}', {
                  0: validationResult.totalQuestions ?? 0,
                  1: validationResult.missingAudioCount ?? 0,
                  2: (validationResult.coveredSkills || []).map((s) => formatSkillLabel(s, tr)).join(', ') || '—',
                })}
              </p>
              {validationResult.issues?.length > 0 && (
                <ul className="mt-2 space-y-1 text-xs">
                  {validationResult.issues.map((iss, i) => (
                    <li key={i} className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={iss.severity === 'Error' ? 'danger' : 'warning'} size="sm" icon={false}>
                        {iss.severity === 'Error' ? tr('Bắt buộc') : tr('Lưu ý')}
                      </Badge>
                      <span>{iss.message}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Banner>
          )}

          {/* General Info Card (Collapsible) */}
          <OverlayCard className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs font-bold uppercase tracking-wider text-rp-text-muted">
                  {tr('Thông tin chung')}
                </p>
                {infoCollapsed && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {activeLevelObj && (
                      <Badge tone="neutral" size="sm" icon={false}>{activeLevelObj.code || activeLevelObj.name}</Badge>
                    )}
                    <Badge tone="neutral" size="sm" icon={false}>
                      {trf('{0} phút', { 0: totalMinutes })}
                    </Badge>
                    <Badge tone="neutral" size="sm" icon={false}>
                      {trf('{0} phần · {1} câu', { 0: sections.length, 1: totalQuestionCount })}
                    </Badge>
                  </div>
                )}
              </div>
              <Button
                type="button"
                size="xs"
                variant="ghost"
                icon={infoCollapsed ? ChevronDown : ChevronUp}
                onClick={() => setInfoCollapsed((v) => !v)}
              >
                {infoCollapsed ? tr('Mở rộng') : tr('Thu gọn')}
              </Button>
            </div>

            {!infoCollapsed && (
              <fieldset disabled={isLocked} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Field label={tr(isPracticeMode ? 'Tiêu đề bộ đề' : 'Tiêu đề đề thi')} required className="sm:col-span-2">
                  <Input
                    value={editingExam.title}
                    onChange={(e) => onMutateExam({ title: e.target.value })}
                    placeholder={tr(isPracticeMode ? 'VD: JLPT N4 Bộ luyện Ngữ pháp & Đọc hiểu' : 'VD: JLPT N3 Đề thi thử số 01')}
                  />
                </Field>
                {isPracticeMode && (
                  <Field label={tr('Loại bộ đề')} required>
                    <CustomSelect
                      value={editingExam.examKind}
                      onChange={(v) => onMutateExam({ examKind: v })}
                      options={PRACTICE_KIND_OPTIONS.map((k) => ({ value: k.value, label: tr(k.label) }))}
                    />
                  </Field>
                )}
                <Field label={tr('Cấp độ JLPT')} required>
                  <CustomSelect
                    value={String(editingExam.certificateLevelId)}
                    onChange={(v) => onMutateExam({ certificateLevelId: Number(v) })}
                    options={levels.map((l) => ({ value: String(l.id), label: l.code || l.name }))}
                  />
                </Field>
                <div className="space-y-1.5">
                  <Field label={tr('Thời lượng tổng (phút)')} required>
                    <Input
                      type="number"
                      min={1}
                      max={300}
                      value={editingExam.timeLimitMinutes}
                      onChange={(e) => onMutateExam({ timeLimitMinutes: Number(e.target.value) || 20 })}
                    />
                  </Field>
                  {sections.length > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11.5px]">
                      <span
                        className={cx(
                          'font-medium tabular-nums',
                          durationMismatch ? 'text-rp-warning' : 'text-rp-text-muted',
                        )}
                      >
                        {trf('Tổng các phần: {0} / {1} phút', { 0: totalSectionMinutes, 1: totalMinutes })}
                      </span>
                      {durationMismatch && !isLocked && (
                        <button
                          type="button"
                          onClick={() => onMutateExam({ timeLimitMinutes: Math.max(1, totalSectionMinutes) })}
                          className="rounded-md border border-rp-brand-border/70 bg-rp-brand-tint/60 px-2 py-0.5 text-[11px] font-semibold text-rp-brand-strong transition-colors hover:bg-rp-brand-tint"
                        >
                          {tr('Khớp tổng')}
                        </button>
                      )}
                    </div>
                  )}
                </div>
                <Field label={tr('Cách tính điểm')}>
                  <CustomSelect
                    value={editingExam.blueprintPolicy?.scoringPolicy || (isPracticeMode ? 'Standard' : 'SimulatedJlpt')}
                    onChange={(v) =>
                      onMutateExam({
                        blueprintPolicy: { ...(editingExam.blueprintPolicy || {}), scoringPolicy: v },
                      })
                    }
                    options={[
                      { value: 'SimulatedJlpt', label: tr('Tính điểm mô phỏng kỳ thi JLPT') },
                      { value: 'Standard', label: tr('Luyện tập tiêu chuẩn') },
                    ]}
                  />
                </Field>
                <Field label={tr('Mô tả chi tiết')} className="sm:col-span-2 lg:col-span-3">
                  <Textarea
                    rows={2}
                    value={editingExam.description || ''}
                    onChange={(e) => onMutateExam({ description: e.target.value })}
                  />
                </Field>
                <div className="flex flex-wrap items-center gap-4 sm:col-span-2 lg:col-span-3">
                  <Checkbox
                    label={tr('Cho xem đáp án sau khi nộp bài')}
                    checked={editingExam.blueprintPolicy?.showAnswersAfterSubmit ?? true}
                    onChange={(e) =>
                      onMutateExam({
                        blueprintPolicy: {
                          ...(editingExam.blueprintPolicy || {}),
                          showAnswersAfterSubmit: e.target.checked,
                        },
                      })
                    }
                  />
                  <Checkbox
                    label={tr('Hiển thị giải thích sau khi nộp bài')}
                    checked={editingExam.blueprintPolicy?.showExplanationsAfterSubmit ?? true}
                    onChange={(e) =>
                      onMutateExam({
                        blueprintPolicy: {
                          ...(editingExam.blueprintPolicy || {}),
                          showExplanationsAfterSubmit: e.target.checked,
                        },
                      })
                    }
                  />
                </div>
              </fieldset>
            )}
          </OverlayCard>

          {/* Sections & Questions Accordion List */}
          <div className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-rp-text">
                {tr('Danh sách phần thi & câu hỏi')} ({sections.length})
              </h3>
              {!isLocked && (
                <Button type="button" variant="secondary" size="sm" icon={Plus} onClick={onAddSection}>
                  {tr('Thêm phần thi')}
                </Button>
              )}
            </div>

            {sections.map((section, sIdx) => {
              const skillObj = skills.find((sk) => Number(sk.id) === Number(section.languageSkillId));
              const skillLabel = skillObj ? formatSkillLabel(skillObj.name, tr) : '';
              const showCustomTitle = !isRedundantSectionTitle(section.title, sIdx);
              const headerDisplayTitle = showCustomTitle
                ? `${trf('Phần {0}', { 0: sIdx + 1 })} · ${section.title.trim()}`
                : skillLabel
                  ? `${trf('Phần {0}', { 0: sIdx + 1 })} · ${skillLabel}`
                  : trf('Phần {0}', { 0: sIdx + 1 });
              const isCollapsed = Boolean(collapsedSections[sIdx]);
              const qCount = section.questions?.length || 0;
              const secMinutes = Number(section.durationMinutes ?? 20);

              return (
                <OverlayCard key={sIdx} className="space-y-4">
                  {/* Section Accordion Header */}
                  <div className={cx('flex flex-wrap items-center justify-between gap-2', !isCollapsed && 'border-b border-rp-line pb-3')}>
                    <button
                      type="button"
                      onClick={() => toggleSectionCollapse(sIdx)}
                      className="rp-focus flex min-w-0 flex-1 flex-wrap items-center gap-2 rounded-lg text-left"
                    >
                      <span className="truncate text-sm font-bold text-rp-text">{headerDisplayTitle}</span>
                      {showCustomTitle && skillLabel && (
                        <Badge tone="info" size="sm" icon={false}>{skillLabel}</Badge>
                      )}
                      <Badge tone="neutral" size="sm" icon={false}>
                        {trf('{0} câu · {1} phút', { 0: qCount, 1: secMinutes })}
                      </Badge>
                    </button>

                    <div className="flex shrink-0 items-center gap-1">
                      {!isLocked && (
                        <>
                          <IconButton
                            icon={ArrowUp}
                            size="xs"
                            variant="ghost"
                            disabled={sIdx === 0}
                            label={tr('Di chuyển phần lên')}
                            onClick={() => onMoveSection(sIdx, -1)}
                          />
                          <IconButton
                            icon={ArrowDown}
                            size="xs"
                            variant="ghost"
                            disabled={sIdx === sections.length - 1}
                            label={tr('Di chuyển phần xuống')}
                            onClick={() => onMoveSection(sIdx, 1)}
                          />
                        </>
                      )}
                      <IconButton
                        icon={isCollapsed ? ChevronDown : ChevronUp}
                        size="xs"
                        variant="ghost"
                        label={isCollapsed ? tr('Mở rộng phần thi') : tr('Thu gọn phần thi')}
                        onClick={() => toggleSectionCollapse(sIdx)}
                      />
                      {!isLocked && sections.length > 1 && (
                        <IconButton
                          icon={Trash2}
                          size="xs"
                          variant="ghost"
                          label={tr('Xóa phần thi')}
                          onClick={() => onRemoveSection(sIdx)}
                        />
                      )}
                    </div>
                  </div>

                  {!isCollapsed && (
                    <>
                      <fieldset disabled={isLocked} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        <Field label={tr('Tên phần thi')}>
                          <Input
                            value={section.title || ''}
                            onChange={(e) => onUpdateSection(sIdx, { title: e.target.value })}
                          />
                        </Field>
                        <Field label={tr('Kỹ năng')}>
                          <CustomSelect
                            value={section.languageSkillId ? String(section.languageSkillId) : ''}
                            onChange={(v) => onUpdateSection(sIdx, { languageSkillId: Number(v) })}
                            options={skills.map((sk) => ({ value: String(sk.id), label: formatSkillLabel(sk.name, tr) }))}
                          />
                        </Field>
                        <Field label={tr('Khung phần thi')}>
                          <CustomSelect
                            value={section.certificateSectionId ? String(section.certificateSectionId) : ''}
                            onChange={(v) => {
                              const found = levelSections.find((item) => Number(item.id) === Number(v));
                              onUpdateSection(sIdx, {
                                certificateSectionId: Number(v),
                                certificateSectionCode: found?.code || '',
                              });
                            }}
                            options={levelSections.map((item) => ({
                              value: String(item.id),
                              label: `${item.name} (${item.code})`,
                            }))}
                          />
                        </Field>
                        <Field label={tr('Thời lượng phần (phút)')}>
                          <Input
                            type="number"
                            min={1}
                            max={180}
                            value={section.durationMinutes ?? 20}
                            onChange={(e) => onUpdateSection(sIdx, { durationMinutes: Number(e.target.value) || 15 })}
                          />
                        </Field>
                      </fieldset>

                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs font-bold uppercase tracking-wider text-rp-text-muted">
                            {tr('Câu hỏi trong phần này')}
                          </p>
                          {!isLocked && (
                            <div className="flex flex-wrap items-center gap-2">
                              <Button
                                type="button"
                                size="xs"
                                variant="outline"
                                icon={Layers}
                                className="border-rp-brand-border bg-rp-brand-tint/60 text-rp-brand-strong hover:bg-rp-brand-tint"
                                onClick={() => onOpenBankPicker(sIdx)}
                              >
                                {tr('Chọn từ Ngân hàng')}
                              </Button>
                              <Button
                                type="button"
                                size="xs"
                                variant="secondary"
                                icon={Plus}
                                onClick={() => onOpenCreateQuestion(sIdx)}
                              >
                                {tr('Soạn câu hỏi mới')}
                              </Button>
                              <Button
                                type="button"
                                size="xs"
                                variant="secondary"
                                icon={BookOpen}
                                onClick={() => onOpenCreatePassage(sIdx)}
                              >
                                {tr('Soạn bài đọc / nghe')}
                              </Button>
                            </div>
                          )}
                        </div>

                        {qCount === 0 ? (
                          <p className="rounded-xl border border-dashed border-rp-line p-4 text-center text-xs text-rp-text-muted">
                            {tr('Chưa có câu hỏi nào. Hãy chọn từ Ngân hàng câu hỏi hoặc soạn trực tiếp vào phần này.')}
                          </p>
                        ) : (
                          <ul className="divide-y divide-rp-line rounded-xl border border-rp-line bg-rp-bg-2/60">
                            {section.questions.map((slot, qIdx) => {
                              const q = slot.inlineQuestion || {};
                              const mismatched = isSkillMismatch(q.skillName, skillObj?.name);

                              return (
                                <li
                                  key={qIdx}
                                  data-question-slot={`s${sIdx}-q${qIdx}`}
                                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm transition-colors hover:bg-rp-surface/80"
                                >
                                  <div className="min-w-0 flex-1 space-y-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <Badge tone="brand" size="sm" icon={false}>{trf('Câu {0}', { 0: qIdx + 1 })}</Badge>
                                      {q.skillName && (
                                        <Badge tone="info" size="sm" icon={false}>
                                          {formatSkillLabel(q.skillName, tr)}
                                        </Badge>
                                      )}
                                      {(q.templateKind || q.questionType) && (
                                        <Badge tone="neutral" size="sm" icon={false}>
                                          {formatTemplateKindLabel(q.templateKind || q.questionType, tr)}
                                        </Badge>
                                      )}
                                      {q.passage?.title && (
                                        <Badge tone="info" size="sm" icon={BookOpen}>{q.passage.title}</Badge>
                                      )}
                                      {mismatched && (
                                        <Badge tone="warning" size="sm" icon={AlertTriangle}>
                                          {tr('Khác kỹ năng phần thi')}
                                        </Badge>
                                      )}
                                    </div>
                                    <p className="rp-jp truncate font-medium text-rp-text">
                                      {q.questionText
                                        ? <RichQuestionText text={q.questionText} />
                                        : trf('Câu hỏi đã gắn (vị trí {0})', { 0: qIdx + 1 })}
                                    </p>
                                  </div>

                                  {!isLocked && (
                                    <div className="flex shrink-0 items-center gap-0.5">
                                      <IconButton
                                        icon={Pencil}
                                        size="xs"
                                        variant="ghost"
                                        label={tr('Xem / sửa nhanh câu hỏi')}
                                        onClick={() => onEditQuestionSlot(sIdx, qIdx, slot)}
                                      />
                                      <IconButton
                                        icon={ArrowUp}
                                        size="xs"
                                        variant="ghost"
                                        disabled={qIdx === 0}
                                        label={tr('Di chuyển câu lên')}
                                        onClick={() => onMoveQuestionSlot(sIdx, qIdx, -1)}
                                      />
                                      <IconButton
                                        icon={ArrowDown}
                                        size="xs"
                                        variant="ghost"
                                        disabled={qIdx === qCount - 1}
                                        label={tr('Di chuyển câu xuống')}
                                        onClick={() => onMoveQuestionSlot(sIdx, qIdx, 1)}
                                      />
                                      <IconButton
                                        icon={Trash2}
                                        size="xs"
                                        variant="ghost"
                                        label={tr('Gỡ khỏi phần thi')}
                                        onClick={() => onRemoveQuestionSlot(sIdx, qIdx)}
                                      />
                                    </div>
                                  )}
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </div>
                    </>
                  )}
                </OverlayCard>
              );
            })}
          </div>
        </div>
      )}
    </Drawer>
  );
}
