import { useId, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, Plus, Trash2 } from 'lucide-react';
import {
  createAdminCertificateGradingRubric,
  deleteAdminCertificateGradingRubric,
  getAdminCertificateGradingRubrics,
  updateAdminCertificateGradingRubric,
} from '@/features/admin/api/adminApi.js';
import { ADMIN_KEYS } from '@/features/admin/api/adminQueryKeys.js';
import {
  AdminDataTable,
  AdminIconAction,
  AdminRowActions,
  AdminStatusBadge,
} from '@/features/admin/components/AdminPrimitives.jsx';
import {
  AlertDialog,
  Badge,
  Banner,
  Button,
  ContextualEmptyState,
  CustomSelect,
  DataRefreshBoundary,
  Field,
  Input,
  Modal,
  Switch,
  Textarea,
  UnifiedToolbar,
  notify,
} from '@/components/ui';
import { useLocale } from '@/locales/locale.js';

const SCOPE_OPTIONS = [
  { value: 'MockTest', label: 'Thi thử (Mock Test)' },
  { value: 'PracticeWriting', label: 'AI Chấm Luyện viết (Writing)' },
  { value: 'PracticeSpeaking', label: 'AI Chấm Luyện nói (Speaking)' },
];

const SOURCE_OPTIONS = [
  { value: 'Objective', label: 'Đáp án chuẩn (Trắc nghiệm/Điền)' },
  { value: 'Text', label: 'Văn bản (AI Writing)' },
  { value: 'Transcript', label: 'Bản chép lời (AI Speaking)' },
  { value: 'Audio', label: 'Âm thanh gốc (AI Speaking)' },
];

function scopeBadge(scope, tr) {
  if (scope === 'PracticeSpeaking') return { tone: 'success', label: tr('AI Luyện nói') };
  if (scope === 'PracticeWriting') return { tone: 'info', label: tr('AI Luyện viết') };
  return { tone: 'brand', label: tr('Thi thử (MockTest)') };
}

function readSwitchChecked(value) {
  return typeof value === 'boolean' ? value : Boolean(value?.target?.checked);
}

function emptyCriterion(scope, idx = 1) {
  const defaultSource = scope === 'PracticeSpeaking'
    ? 'Transcript'
    : scope === 'PracticeWriting'
      ? 'Text'
      : 'Objective';
  return {
    id: null,
    certificateSectionId: '',
    code: '',
    name: '',
    description: '',
    maxScore: scope === 'MockTest' ? '20' : '10',
    passingScore: '',
    weightPercent: scope === 'MockTest' ? '0' : '25',
    evaluationSource: defaultSource,
    isRequired: true,
    sortOrder: String(idx),
  };
}

function buildInitialForm(rubric, defaultCertId) {
  if (!rubric) {
    return {
      certificateTypeId: defaultCertId ? String(defaultCertId) : '',
      certificateLevelId: '',
      languageSkillId: '',
      evaluationScope: 'PracticeWriting',
      name: '',
      description: '',
      referenceStandard: '',
      maxTotalScore: '100',
      passingScore: '',
      systemPromptOverride: '',
      isActive: true,
      sortOrder: '1',
      scoringBands: [],
      criteria: [emptyCriterion('PracticeWriting', 1)],
    };
  }
  return {
    certificateTypeId: String(rubric.certificateTypeId || ''),
    certificateLevelId: rubric.certificateLevelId != null ? String(rubric.certificateLevelId) : '',
    languageSkillId: rubric.languageSkillId != null ? String(rubric.languageSkillId) : '',
    evaluationScope: rubric.evaluationScope || 'MockTest',
    name: rubric.name || '',
    description: rubric.description || '',
    referenceStandard: rubric.referenceStandard || '',
    maxTotalScore: String(rubric.maxTotalScore ?? 100),
    passingScore: rubric.passingScore != null ? String(rubric.passingScore) : '',
    systemPromptOverride: rubric.systemPromptOverride || '',
    isActive: rubric.isActive !== false,
    sortOrder: String(rubric.sortOrder ?? 1),
    scoringBands: (rubric.scoringBands || []).map((b) => ({
      code: b.code || '',
      label: b.label || '',
      minScore: String(b.minScore ?? 0),
      maxScore: String(b.maxScore ?? 100),
      descriptor: b.descriptor || '',
    })),
    criteria: (rubric.criteria || []).map((c, idx) => ({
      id: c.id ?? null,
      certificateSectionId: c.certificateSectionId != null ? String(c.certificateSectionId) : '',
      code: c.code || '',
      name: c.name || '',
      description: c.description || '',
      maxScore: String(c.maxScore ?? 10),
      passingScore: c.passingScore != null ? String(c.passingScore) : '',
      weightPercent: String(c.weightPercent ?? 0),
      evaluationSource: c.evaluationSource || 'Text',
      isRequired: c.isRequired !== false,
      sortOrder: String(c.sortOrder ?? idx + 1),
    })),
  };
}

export default function AdminCertificateRubricsPanel() {
  const { tr, trf } = useLocale();
  const queryClient = useQueryClient();
  const formId = useId();

  const [certFilter, setCertFilter] = useState('ALL');
  const [scopeFilter, setScopeFilter] = useState('ALL');
  const [modalState, setModalState] = useState(null); // null | { editId, form }
  const [formError, setFormError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);

  const workspaceQuery = useQuery({
    queryKey: ADMIN_KEYS.certificateGradingRubrics,
    queryFn: ({ signal }) => getAdminCertificateGradingRubrics({ signal }),
  });

  const workspace = workspaceQuery.data || {};
  const rubrics = useMemo(() => (Array.isArray(workspace.rubrics) ? workspace.rubrics : []), [workspace.rubrics]);
  const certTypes = useMemo(() => (Array.isArray(workspace.certificateTypes) ? workspace.certificateTypes : []), [workspace.certificateTypes]);
  const certLevels = useMemo(() => (Array.isArray(workspace.certificateLevels) ? workspace.certificateLevels : []), [workspace.certificateLevels]);
  const certSections = useMemo(() => (Array.isArray(workspace.certificateSections) ? workspace.certificateSections : []), [workspace.certificateSections]);
  const languageSkills = useMemo(() => (Array.isArray(workspace.languageSkills) ? workspace.languageSkills : []), [workspace.languageSkills]);

  const filteredRubrics = useMemo(() => (
    rubrics.filter((r) => {
      if (certFilter !== 'ALL' && String(r.certificateTypeId) !== certFilter) return false;
      if (scopeFilter !== 'ALL' && r.evaluationScope !== scopeFilter) return false;
      return true;
    })
  ), [rubrics, certFilter, scopeFilter]);

  const saveMutation = useMutation({
    mutationFn: ({ editId, payload }) => (
      editId
        ? updateAdminCertificateGradingRubric(editId, payload)
        : createAdminCertificateGradingRubric(payload)
    ),
    onSuccess: async (_data, vars) => {
      notify.success(
        vars.editId ? tr('Đã cập nhật bộ tiêu chí chấm điểm.') : tr('Đã tạo bộ tiêu chí chấm điểm mới.'),
        '',
        { key: 'admin-rubric-save' },
      );
      setModalState(null);
      setFormError('');
      await queryClient.invalidateQueries({ queryKey: ADMIN_KEYS.certificateGradingRubrics });
    },
    onError: (err) => {
      const msg = err?.message || tr('Chưa lưu được bộ tiêu chí chấm điểm.');
      setFormError(msg);
      notify.apiError(err, msg, { key: 'admin-rubric-save-err' });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => deleteAdminCertificateGradingRubric(id),
    onSuccess: async () => {
      setDeleteTarget(null);
      notify.success(tr('Đã xóa bộ tiêu chí chấm điểm.'), '', { key: 'admin-rubric-delete' });
      await queryClient.invalidateQueries({ queryKey: ADMIN_KEYS.certificateGradingRubrics });
    },
    onError: (err) => {
      setDeleteTarget(null);
      notify.apiError(err, tr('Không thể xóa bộ tiêu chí này.'), { key: 'admin-rubric-delete-err' });
    },
  });

  const updateForm = (patch) => {
    setFormError('');
    setModalState((prev) => (prev ? { ...prev, form: { ...prev.form, ...patch } } : prev));
  };

  const updateCriterion = (idx, patch) => {
    setFormError('');
    setModalState((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        form: {
          ...prev.form,
          criteria: prev.form.criteria.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
        },
      };
    });
  };

  const updateBand = (idx, patch) => {
    setFormError('');
    setModalState((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        form: {
          ...prev.form,
          scoringBands: prev.form.scoringBands.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
        },
      };
    });
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!modalState) return;
    const f = modalState.form;
    const isAiScope = f.evaluationScope === 'PracticeWriting' || f.evaluationScope === 'PracticeSpeaking';
    const totalWeight = f.criteria.reduce((sum, c) => sum + (Number(c.weightPercent) || 0), 0);

    if (!f.certificateTypeId) {
      setFormError(tr('Vui lòng chọn chứng chỉ.'));
      return;
    }
    if (!f.name.trim()) {
      setFormError(tr('Vui lòng nhập tên bộ tiêu chí.'));
      return;
    }
    if (f.criteria.length === 0) {
      setFormError(tr('Cần ít nhất 1 tiêu chí chấm điểm.'));
      return;
    }
    if (isAiScope && totalWeight !== 100) {
      setFormError(trf('Tổng trọng số các tiêu chí AI phải bằng đúng 100% (hiện tại: {0}%).', { 0: totalWeight }));
      return;
    }

    const payload = {
      certificateTypeId: Number(f.certificateTypeId),
      certificateLevelId: f.certificateLevelId ? Number(f.certificateLevelId) : null,
      languageSkillId: f.languageSkillId ? Number(f.languageSkillId) : null,
      evaluationScope: f.evaluationScope,
      name: f.name.trim(),
      description: f.description.trim() || null,
      referenceStandard: f.referenceStandard.trim() || null,
      maxTotalScore: Number(f.maxTotalScore) || 100,
      passingScore: f.passingScore !== '' ? Number(f.passingScore) : null,
      systemPromptOverride: f.systemPromptOverride.trim() || null,
      isActive: Boolean(f.isActive),
      sortOrder: Number(f.sortOrder) || 1,
      scoringBands: f.scoringBands
        .filter((b) => b.code.trim() && b.label.trim())
        .map((b) => ({
          code: b.code.trim(),
          label: b.label.trim(),
          minScore: Number(b.minScore) || 0,
          maxScore: Number(b.maxScore) || 100,
          descriptor: b.descriptor.trim(),
        })),
      criteria: f.criteria.map((c, idx) => ({
        id: c.id || null,
        certificateSectionId: c.certificateSectionId ? Number(c.certificateSectionId) : null,
        code: c.code.trim().toUpperCase(),
        name: c.name.trim(),
        description: c.description.trim() || null,
        maxScore: Number(c.maxScore) || 10,
        passingScore: c.passingScore !== '' ? Number(c.passingScore) : null,
        weightPercent: Number(c.weightPercent) || 0,
        evaluationSource: c.evaluationSource || 'Text',
        isRequired: Boolean(c.isRequired),
        sortOrder: Number(c.sortOrder) || idx + 1,
      })),
    };

    saveMutation.mutate({ editId: modalState.editId, payload });
  };

  const columns = useMemo(() => [
    {
      key: 'name',
      header: tr('Bộ tiêu chí & Chứng chỉ'),
      preferredWidth: '28%',
      render: (row) => {
        const badge = scopeBadge(row.evaluationScope, tr);
        return (
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone="neutral" size="sm" icon={false}>
                {row.certificateTypeName}{row.certificateLevelCode ? ` · ${row.certificateLevelCode}` : ` · ${tr('Toàn chứng chỉ')}`}
              </Badge>
              <Badge tone={badge.tone} size="sm" icon={false}>{badge.label}</Badge>
            </div>
            <p className="m-0 text-sm font-semibold text-rp-text">{row.name}</p>
            {row.referenceStandard && (
              <p className="m-0 text-xs text-rp-text-muted">{row.referenceStandard}</p>
            )}
          </div>
        );
      },
    },
    {
      key: 'scale',
      header: tr('Thang điểm & Đạt chuẩn'),
      preferredWidth: '18%',
      render: (row) => (
        <div className="space-y-1 text-xs">
          <p className="m-0 font-semibold tabular-nums text-rp-text">
            {trf('Tối đa: {0} điểm', { 0: row.maxTotalScore })}
          </p>
          <p className="m-0 text-rp-text-2">
            {row.passingScore != null
              ? trf('Ngưỡng đạt: ≥ {0}', { 0: row.passingScore })
              : tr('Xếp hạng theo Band')}
          </p>
          {row.scoringBands?.length > 0 && (
            <Badge tone="info" size="sm" icon={false}>
              {trf('{0} mức band', { 0: row.scoringBands.length })}
            </Badge>
          )}
        </div>
      ),
    },
    {
      key: 'criteria',
      header: tr('Tiêu chí thành phần'),
      preferredWidth: '34%',
      render: (row) => (
        <div className="flex flex-wrap gap-1.5">
          {(row.criteria || []).map((c) => (
            <Badge key={c.id} tone={c.evaluationSource === 'Audio' ? 'brand' : 'neutral'} size="sm" icon={false}>
              {c.name}
              {c.weightPercent > 0 ? ` (${c.weightPercent}%)` : ` · ${c.maxScore}đ`}
              {c.passingScore != null ? ` · ≥${c.passingScore}` : ''}
            </Badge>
          ))}
        </div>
      ),
    },
    {
      key: 'status',
      header: tr('Trạng thái'),
      preferredWidth: '12%',
      render: (row) => (
        <AdminStatusBadge
          tone={row.isActive ? 'success' : 'neutral'}
          label={row.isActive ? 'Đang áp dụng' : 'Tạm tắt'}
        />
      ),
    },
  ], [tr, trf]);

  const modalLevels = useMemo(() => {
    if (!modalState?.form?.certificateTypeId) return [];
    return certLevels.filter((l) => String(l.certificateTypeId) === String(modalState.form.certificateTypeId));
  }, [certLevels, modalState?.form?.certificateTypeId]);

  const modalSections = useMemo(() => {
    if (!modalState?.form?.certificateLevelId) return [];
    return certSections.filter((s) => String(s.certificateLevelId) === String(modalState.form.certificateLevelId));
  }, [certSections, modalState?.form?.certificateLevelId]);

  const modalTotalWeight = modalState
    ? modalState.form.criteria.reduce((sum, c) => sum + (Number(c.weightPercent) || 0), 0)
    : 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <UnifiedToolbar
        className="shrink-0"
        summary={{
          count: filteredRubrics.length,
          totalCount: rubrics.length,
          label: tr('bộ tiêu chí'),
          loading: workspaceQuery.isPending,
        }}
        filters={(
          <>
            <CustomSelect
              fitContent
              label={tr('Chứng chỉ')}
              value={certFilter}
              onChange={setCertFilter}
              options={[
                { value: 'ALL', label: tr('Tất cả chứng chỉ') },
                ...certTypes.map((c) => ({ value: String(c.id), label: c.name })),
              ]}
            />
            <CustomSelect
              fitContent
              label={tr('Phạm vi chấm')}
              value={scopeFilter}
              onChange={setScopeFilter}
              options={[
                { value: 'ALL', label: tr('Tất cả phạm vi') },
                ...SCOPE_OPTIONS.map((o) => ({ value: o.value, label: tr(o.label) })),
              ]}
            />
          </>
        )}
        refresh={{
          onRefresh: () => workspaceQuery.refetch(),
          refreshing: workspaceQuery.isFetching,
        }}
        actions={(
          <Button
            variant="primary"
            size="md"
            icon={Plus}
            disabled={workspaceQuery.isPending || certTypes.length === 0}
            onClick={() => {
              setFormError('');
              setModalState({ editId: null, form: buildInitialForm(null, certTypes[0]?.id) });
            }}
          >
            {tr('Thêm tiêu chí chấm điểm')}
          </Button>
        )}
      />

      <DataRefreshBoundary
        fillHeight
        isLoading={workspaceQuery.isPending}
        isFetching={workspaceQuery.isFetching}
        error={workspaceQuery.error}
        onRetry={() => workspaceQuery.refetch()}
        loadingLabel={tr('Đang tải bộ tiêu chí chấm điểm')}
        errorTitle={tr('Chưa tải được bộ tiêu chí chấm điểm')}
      >
        <AdminDataTable
          fillHeight
          stickyHeader
          columns={columns}
          rows={filteredRubrics}
          rowKey={(row) => row.id}
          showTotal={false}
          showPageJump={false}
          emptyState={(
            <ContextualEmptyState
              context="data"
              title={tr('Chưa có bộ tiêu chí chấm điểm')}
              description={tr('Tạo tiêu chí chấm điểm cho JLPT, JSST hoặc Kanken để hệ thống chấm Mock Test và AI chấm Writing/Speaking chuẩn xác.')}
            />
          )}
          rowActions={(row) => (
            <AdminRowActions>
              <AdminIconAction
                kind="edit"
                tooltip={tr('Chỉnh sửa tiêu chí')}
                onClick={() => {
                  setFormError('');
                  setModalState({ editId: row.id, form: buildInitialForm(row, certTypes[0]?.id) });
                }}
              />
              <AdminIconAction
                kind="delete"
                tone="danger"
                tooltip={tr('Xóa bộ tiêu chí')}
                onClick={() => setDeleteTarget(row)}
              />
            </AdminRowActions>
          )}
        />
      </DataRefreshBoundary>

      <Modal
        open={Boolean(modalState)}
        onClose={() => !saveMutation.isPending && setModalState(null)}
        variant="form"
        size="2xl"
        title={modalState?.editId ? tr('Chỉnh sửa bộ tiêu chí chấm điểm') : tr('Thêm bộ tiêu chí chấm điểm')}
        description={tr('Cấu hình thang điểm, điểm liệt, trọng số tiêu chí và thang Band cho Mock Test hoặc AI chấm Writing / Speaking.')}
        footer={(
          <>
            <Button variant="neutral" onClick={() => setModalState(null)} disabled={saveMutation.isPending}>
              {tr('Hủy')}
            </Button>
            <Button type="submit" form={formId} variant="primary" loading={saveMutation.isPending}>
              {tr('Lưu bộ tiêu chí')}
            </Button>
          </>
        )}
      >
        {modalState && (
          <form id={formId} onSubmit={handleSubmit} className="space-y-5">
            {formError && <Banner tone="danger">{formError}</Banner>}

            <div className="flex items-center justify-between rounded-xl border border-rp-line bg-rp-bg-2/60 px-3.5 py-2.5">
              <div>
                <p className="m-0 text-sm font-semibold text-rp-text">{tr('Đang áp dụng bộ tiêu chí này')}</p>
                <p className="m-0 text-xs text-rp-text-muted">{tr('Tắt để tạm lưu nháp mà không áp dụng vào chấm điểm thực tế.')}</p>
              </div>
              <Switch
                checked={modalState.form.isActive}
                onChange={(e) => updateForm({ isActive: readSwitchChecked(e) })}
                label={tr('Đang áp dụng')}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label={tr('Chứng chỉ')} required>
                <CustomSelect
                  value={modalState.form.certificateTypeId}
                  onChange={(val) => updateForm({ certificateTypeId: val, certificateLevelId: '' })}
                  options={certTypes.map((c) => ({ value: String(c.id), label: c.name }))}
                />
              </Field>
              <Field label={tr('Cấp độ (để trống = toàn chứng chỉ)')}>
                <CustomSelect
                  clearable
                  placeholder={tr('Áp dụng mọi cấp độ')}
                  value={modalState.form.certificateLevelId}
                  onChange={(val) => updateForm({ certificateLevelId: val || '' })}
                  options={modalLevels.map((l) => ({ value: String(l.id), label: l.code }))}
                />
              </Field>
              <Field label={tr('Phạm vi áp dụng')} required>
                <CustomSelect
                  value={modalState.form.evaluationScope}
                  onChange={(val) => updateForm({ evaluationScope: val })}
                  options={SCOPE_OPTIONS.map((o) => ({ value: o.value, label: tr(o.label) }))}
                />
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label={tr('Tên bộ tiêu chí')} required>
                <Input
                  value={modalState.form.name}
                  onChange={(e) => updateForm({ name: e.target.value })}
                  placeholder={tr('VD: Tiêu chí AI chấm Luyện nói chuẩn JSST')}
                />
              </Field>
              <Field label={tr('Khung chuẩn tham chiếu')}>
                <Input
                  value={modalState.form.referenceStandard}
                  onChange={(e) => updateForm({ referenceStandard: e.target.value })}
                  placeholder={tr('VD: JSST (Level 1–10) hoặc Kanken 8-kyu')}
                />
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label={tr('Tổng điểm tối đa')} required>
                <Input
                  type="number"
                  min={1}
                  max={10000}
                  value={modalState.form.maxTotalScore}
                  onChange={(e) => updateForm({ maxTotalScore: e.target.value })}
                />
              </Field>
              <Field label={tr('Điểm đạt tổng (để trống = xếp Band)')}>
                <Input
                  type="number"
                  min={0}
                  max={10000}
                  value={modalState.form.passingScore}
                  onChange={(e) => updateForm({ passingScore: e.target.value })}
                  placeholder={tr('VD: 160 hoặc để trống')}
                />
              </Field>
              <Field label={tr('Kỹ năng chính (tùy chọn)')}>
                <CustomSelect
                  clearable
                  placeholder={tr('Tổng hợp nhiều kỹ năng')}
                  value={modalState.form.languageSkillId}
                  onChange={(val) => updateForm({ languageSkillId: val || '' })}
                  options={languageSkills.map((s) => ({ value: String(s.id), label: s.name }))}
                />
              </Field>
            </div>

            {/* Criteria editor */}
            <div className="space-y-3 border-t border-rp-line pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h3 className="m-0 text-sm font-bold text-rp-text">{tr('Các tiêu chí / thành phần chấm điểm')}</h3>
                  {(modalState.form.evaluationScope === 'PracticeWriting' || modalState.form.evaluationScope === 'PracticeSpeaking') && (
                    <Badge tone={modalTotalWeight === 100 ? 'success' : 'warning'} size="sm" icon={false}>
                      {trf('Tổng trọng số: {0}% / 100%', { 0: modalTotalWeight })}
                    </Badge>
                  )}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  icon={Plus}
                  onClick={() => updateForm({
                    criteria: [...modalState.form.criteria, emptyCriterion(modalState.form.evaluationScope, modalState.form.criteria.length + 1)],
                  })}
                >
                  {tr('Thêm tiêu chí')}
                </Button>
              </div>

              <div className="space-y-2.5">
                {modalState.form.criteria.map((c, idx) => (
                  <div key={`crit-${idx}`} className="space-y-2.5 rounded-xl border border-rp-line bg-rp-bg-2/40 p-3">
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                      <div className="sm:col-span-3">
                        <Field label={tr('Mã tiêu chí')} required>
                          <Input
                            value={c.code}
                            onChange={(e) => updateCriterion(idx, { code: e.target.value })}
                            placeholder="VD: JSST_TASK"
                          />
                        </Field>
                      </div>
                      <div className="sm:col-span-5">
                        <Field label={tr('Tên tiêu chí')} required>
                          <Input
                            value={c.name}
                            onChange={(e) => updateCriterion(idx, { name: e.target.value })}
                            placeholder={tr('VD: Hoàn thành nhiệm vụ & nội dung')}
                          />
                        </Field>
                      </div>
                      <div className="sm:col-span-4">
                        <Field label={tr('Nguồn chấm điểm')}>
                          <CustomSelect
                            value={c.evaluationSource}
                            onChange={(val) => updateCriterion(idx, { evaluationSource: val })}
                            options={SOURCE_OPTIONS.map((o) => ({ value: o.value, label: tr(o.label) }))}
                          />
                        </Field>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-12">
                      <div className="sm:col-span-2">
                        <Field label={tr('Điểm tối đa')} required>
                          <Input
                            type="number"
                            min={1}
                            step="0.5"
                            value={c.maxScore}
                            onChange={(e) => updateCriterion(idx, { maxScore: e.target.value })}
                          />
                        </Field>
                      </div>
                      <div className="sm:col-span-2">
                        <Field label={tr('Điểm liệt')}>
                          <Input
                            type="number"
                            min={0}
                            step="0.5"
                            value={c.passingScore}
                            onChange={(e) => updateCriterion(idx, { passingScore: e.target.value })}
                            placeholder="—"
                          />
                        </Field>
                      </div>
                      <div className="sm:col-span-2">
                        <Field label={tr('Trọng số %')}>
                          <Input
                            type="number"
                            min={0}
                            max={100}
                            value={c.weightPercent}
                            onChange={(e) => updateCriterion(idx, { weightPercent: e.target.value })}
                          />
                        </Field>
                      </div>
                      <div className="sm:col-span-5">
                        <Field label={tr('Phần thi liên kết (MockTest)')}>
                          <CustomSelect
                            clearable
                            placeholder={tr('Không gắn section cụ thể')}
                            value={c.certificateSectionId}
                            onChange={(val) => updateCriterion(idx, { certificateSectionId: val || '' })}
                            options={modalSections.map((s) => ({ value: String(s.id), label: `${s.code} — ${s.name}` }))}
                          />
                        </Field>
                      </div>
                      <div className="flex items-end justify-end sm:col-span-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          icon={Trash2}
                          disabled={modalState.form.criteria.length <= 1}
                          onClick={() => updateForm({
                            criteria: modalState.form.criteria.filter((_, i) => i !== idx),
                          })}
                          aria-label={tr('Xóa tiêu chí')}
                        />
                      </div>
                    </div>

                    <Field label={tr('Mô tả hướng dẫn chấm (AI & giám khảo đọc trực tiếp)')}>
                      <Input
                        value={c.description}
                        onChange={(e) => updateCriterion(idx, { description: e.target.value })}
                        placeholder={tr('Mô tả rõ yêu cầu đạt điểm tối đa cho tiêu chí này...')}
                      />
                    </Field>
                  </div>
                ))}
              </div>
            </div>

            {/* Scoring bands editor */}
            <div className="space-y-3 border-t border-rp-line pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="m-0 flex items-center gap-1.5 text-sm font-bold text-rp-text">
                  <Award className="h-4 w-4 text-rp-brand-strong" aria-hidden="true" />
                  <span>{tr('Thang Band xếp hạng (theo % điểm 0–100)')}</span>
                </h3>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  icon={Plus}
                  onClick={() => updateForm({
                    scoringBands: [
                      ...modalState.form.scoringBands,
                      { code: '', label: '', minScore: '0', maxScore: '100', descriptor: '' },
                    ],
                  })}
                >
                  {tr('Thêm mức band')}
                </Button>
              </div>
              {modalState.form.scoringBands.length > 0 && (
                <div className="space-y-2">
                  {modalState.form.scoringBands.map((b, idx) => (
                    <div key={`band-${idx}`} className="grid grid-cols-1 gap-2 rounded-xl border border-rp-line bg-rp-bg-2/40 p-2.5 sm:grid-cols-12">
                      <div className="sm:col-span-2">
                        <Input
                          value={b.code}
                          onChange={(e) => updateBand(idx, { code: e.target.value })}
                          placeholder="Mã (LV7)"
                        />
                      </div>
                      <div className="sm:col-span-4">
                        <Input
                          value={b.label}
                          onChange={(e) => updateBand(idx, { label: e.target.value })}
                          placeholder={tr('Tên hiển thị')}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <Input
                          type="number"
                          step="0.1"
                          value={b.minScore}
                          onChange={(e) => updateBand(idx, { minScore: e.target.value })}
                          placeholder="Min %"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <Input
                          type="number"
                          step="0.1"
                          value={b.maxScore}
                          onChange={(e) => updateBand(idx, { maxScore: e.target.value })}
                          placeholder="Max %"
                        />
                      </div>
                      <div className="flex items-center justify-end sm:col-span-2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          icon={Trash2}
                          onClick={() => updateForm({
                            scoringBands: modalState.form.scoringBands.filter((_, i) => i !== idx),
                          })}
                          aria-label={tr('Xóa band')}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <Field label={tr('System Prompt bổ sung cho AI (tùy chọn)')}>
              <Textarea
                rows={3}
                value={modalState.form.systemPromptOverride}
                onChange={(e) => updateForm({ systemPromptOverride: e.target.value })}
                placeholder={tr('Để trống để dùng System Prompt chuẩn hệ thống kết hợp tự động với danh sách tiêu chí ở trên.')}
              />
            </Field>
          </form>
        )}
      </Modal>

      <AlertDialog
        open={Boolean(deleteTarget)}
        onClose={() => !deleteMutation.isPending && setDeleteTarget(null)}
        tone="danger"
        title={tr('Xóa bộ tiêu chí chấm điểm?')}
        description={deleteTarget ? trf('Bạn có chắc muốn xóa bộ tiêu chí “{0}”?', { 0: deleteTarget.name }) : ''}
        confirmLabel={tr('Xóa bộ tiêu chí')}
        loading={deleteMutation.isPending}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
      />
    </div>
  );
}
