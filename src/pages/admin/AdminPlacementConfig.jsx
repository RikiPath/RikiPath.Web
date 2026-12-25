import { useId, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BarChart3, ClipboardCheck, Clock, Plus } from 'lucide-react';
import {
  createAdminPlacementConfig,
  deleteAdminPlacementConfig,
  getAdminPlacementConfigs,
  updateAdminPlacementConfig,
} from '@/features/admin/api/adminApi.js';
import { ADMIN_KEYS } from '@/features/admin/api/adminQueryKeys.js';
import { AdminShell } from '@/layouts';
import AdminPageHeader from '@/features/admin/components/AdminPageHeader.jsx';
import {
  AdminDataTable,
  AdminIconAction,
  AdminRowActions,
  AdminStatusBadge,
  AdminWorkspace,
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
  UnifiedToolbar,
  notify,
} from '@/components/ui';
import { useLocale } from '@/locales/locale.js';

function formatMinimumScorePercent(value) {
  const score = Number(value);
  if (!Number.isFinite(score)) return '—';
  return Number.isInteger(score) ? String(score) : score.toFixed(1);
}

function buildSkillRowsFromConfig(config, availableSkills = []) {
  const existingBySkillId = new Map(
    (config?.skills || []).map((s) => [Number(s.languageSkillId), s]),
  );

  const rows = (availableSkills || []).map((master, index) => {
    const saved = existingBySkillId.get(Number(master.id));
    const isPassageBased = Boolean(master.isPassageBased || (saved?.passageCount && saved?.questionsPerPassage));
    const defaultPassageCount = isPassageBased ? 2 : null;
    const defaultQuestionsPerPassage = isPassageBased ? 3 : null;
    const defaultQuestionCount = isPassageBased ? 6 : 6;
    if (saved) {
      return {
        languageSkillId: Number(master.id),
        languageSkillName: master.name,
        languageSkillCode: master.code || '',
        displayLabel: saved.displayLabel || master.displayLabel || master.name,
        isPassageBased,
        includeInAssessment: Boolean(saved.includeInAssessment),
        questionCount: String(saved.questionCount ?? 0),
        passageCount: saved.passageCount != null ? String(saved.passageCount) : (isPassageBased ? '2' : ''),
        questionsPerPassage: saved.questionsPerPassage != null ? String(saved.questionsPerPassage) : (isPassageBased ? '3' : ''),
        isOptional: Boolean(saved.isOptional),
        minimumQuestionsRequired: String(saved.minimumQuestionsRequired ?? 3),
        minimumScorePercent: String(saved.minimumScorePercent ?? 60),
        assessmentOrder: String(saved.assessmentOrder ?? index + 1),
        showOnResultChart: Boolean(saved.showOnResultChart),
        showAsZeroWhenMissing: Boolean(saved.showAsZeroWhenMissing),
        chartDisplayOrder: String(saved.chartDisplayOrder ?? index + 1),
      };
    }

    return {
      languageSkillId: Number(master.id),
      languageSkillName: master.name,
      languageSkillCode: master.code || '',
      displayLabel: master.displayLabel || master.name,
      isPassageBased,
      includeInAssessment: false,
      questionCount: String(defaultQuestionCount),
      passageCount: defaultPassageCount != null ? String(defaultPassageCount) : '',
      questionsPerPassage: defaultQuestionsPerPassage != null ? String(defaultQuestionsPerPassage) : '',
      isOptional: true,
      minimumQuestionsRequired: '3',
      minimumScorePercent: '60',
      assessmentOrder: String(index + 1),
      showOnResultChart: false,
      showAsZeroWhenMissing: false,
      chartDisplayOrder: String(index + 1),
    };
  });

  return rows.sort((a, b) => Number(a.assessmentOrder) - Number(b.assessmentOrder) || a.languageSkillId - b.languageSkillId);
}

function buildInitialForm(config, availableSkills, defaultLevelId = '') {
  if (config) {
    return {
      certificateLevelId: config.certificateLevelId != null ? String(config.certificateLevelId) : '',
      isDefault: config.certificateLevelId == null,
      timeLimitMinutes: String(config.timeLimitMinutes ?? 30),
      minSkillsForRadarChart: String(config.minSkillsForRadarChart ?? 3),
      isActive: config.isActive !== false,
      skills: buildSkillRowsFromConfig(config, availableSkills),
    };
  }

  return {
    certificateLevelId: defaultLevelId ? String(defaultLevelId) : '',
    isDefault: false,
    timeLimitMinutes: '30',
    minSkillsForRadarChart: '3',
    isActive: true,
    skills: buildSkillRowsFromConfig(null, availableSkills),
  };
}

function serializeForm(form) {
  return JSON.stringify(form);
}

function readSwitchChecked(value) {
  return typeof value === 'boolean' ? value : Boolean(value?.target?.checked);
}

function effectiveSkillQuestionCount(skill) {
  if (!skill.includeInAssessment) return 0;
  if (skill.isPassageBased) {
    const p = Number(skill.passageCount);
    const q = Number(skill.questionsPerPassage);
    return Number.isFinite(p) && Number.isFinite(q) && p > 0 && q > 0 ? p * q : 0;
  }
  const n = Number(skill.questionCount);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function toRequestPayload(form) {
  return {
    certificateLevelId: form.isDefault || !form.certificateLevelId ? null : Number(form.certificateLevelId),
    timeLimitMinutes: Number(form.timeLimitMinutes),
    minSkillsForRadarChart: Number(form.minSkillsForRadarChart),
    isActive: form.isDefault ? true : Boolean(form.isActive),
    skills: (form.skills || []).map((skill) => {
      const passageCount = skill.includeInAssessment && skill.isPassageBased && skill.passageCount !== ''
        ? Number(skill.passageCount)
        : null;
      const questionsPerPassage = skill.includeInAssessment && skill.isPassageBased && skill.questionsPerPassage !== ''
        ? Number(skill.questionsPerPassage)
        : null;
      const questionCount = !skill.includeInAssessment
        ? 0
        : skill.isPassageBased && passageCount && questionsPerPassage
          ? passageCount * questionsPerPassage
          : Number(skill.questionCount || 0);

      return {
        languageSkillId: Number(skill.languageSkillId),
        includeInAssessment: Boolean(skill.includeInAssessment),
        questionCount,
        passageCount,
        questionsPerPassage,
        isOptional: Boolean(skill.isOptional),
        minimumQuestionsRequired: Number(skill.minimumQuestionsRequired || 0),
        minimumScorePercent: Number(skill.minimumScorePercent ?? 0),
        assessmentOrder: Number(skill.assessmentOrder || 1),
        showOnResultChart: Boolean(skill.showOnResultChart),
        showAsZeroWhenMissing: Boolean(skill.showOnResultChart && skill.showAsZeroWhenMissing),
        chartDisplayOrder: Number(skill.chartDisplayOrder || 1),
      };
    }),
  };
}

export default function AdminPlacementConfig() {
  const { tr, trf } = useLocale();
  const queryClient = useQueryClient();
  const formId = useId();

  const [modalState, setModalState] = useState(null); // null | { editId: number | null, initialForm, form }
  const [formError, setFormError] = useState('');
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [togglingId, setTogglingId] = useState(null);
  const [notice, setNotice] = useState('');

  const workspaceQuery = useQuery({
    queryKey: ADMIN_KEYS.placementConfigs,
    queryFn: getAdminPlacementConfigs,
  });

  const workspace = workspaceQuery.data || {};
  const configs = useMemo(() => (Array.isArray(workspace.configs) ? workspace.configs : []), [workspace.configs]);
  const availableLevels = useMemo(
    () => (Array.isArray(workspace.availableLevels) ? workspace.availableLevels : []),
    [workspace.availableLevels],
  );
  const availableSkills = useMemo(
    () => (Array.isArray(workspace.availableSkills) ? workspace.availableSkills : []),
    [workspace.availableSkills],
  );

  const defaultConfig = useMemo(() => configs.find((c) => c.certificateLevelId == null) || null, [configs]);

  const unconfiguredLevels = useMemo(() => {
    const usedIds = new Set(configs.map((c) => Number(c.certificateLevelId)).filter((id) => id > 0));
    return availableLevels.filter((lv) => !usedIds.has(Number(lv.id)));
  }, [availableLevels, configs]);

  const saveMutation = useMutation({
    mutationFn: () => {
      if (!modalState) return Promise.resolve();
      const payload = toRequestPayload(modalState.form);
      return modalState.editId
        ? updateAdminPlacementConfig(modalState.editId, payload)
        : createAdminPlacementConfig(payload);
    },
    onSuccess: async () => {
      const msg = modalState?.editId
        ? tr('Đã cập nhật cấu hình đánh giá năng lực.')
        : tr('Đã tạo cấu hình đánh giá năng lực theo cấp độ.');
      setNotice(msg);
      notify.success(msg, '', { key: 'admin-placement-config-save' });
      setModalState(null);
      setFormError('');
      await queryClient.invalidateQueries({ queryKey: ADMIN_KEYS.placementConfigs });
    },
    onError: (err) => {
      const message = err?.message || tr('Chưa lưu được cấu hình đánh giá năng lực.');
      setFormError(message);
      notify.apiError(err, tr('Chưa lưu được cấu hình đánh giá năng lực.'), { key: 'admin-placement-config-save-err' });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => deleteAdminPlacementConfig(id),
    onSuccess: async () => {
      setDeleteTarget(null);
      const msg = tr('Đã xóa cấu hình riêng theo cấp độ. Cấp độ này sẽ dùng cấu hình mặc định.');
      setNotice(msg);
      notify.success(msg, '', { key: 'admin-placement-config-delete' });
      await queryClient.invalidateQueries({ queryKey: ADMIN_KEYS.placementConfigs });
    },
    onError: (err) => {
      setDeleteTarget(null);
      notify.apiError(err, tr('Không thể xóa cấu hình này.'), { key: 'admin-placement-config-delete-err' });
    },
  });

  const toggleActiveMutation = useMutation({
    mutationFn: (row) => {
      setTogglingId(row.id);
      const form = buildInitialForm(row, availableSkills);
      const payload = toRequestPayload({ ...form, isActive: !row.isActive });
      return updateAdminPlacementConfig(row.id, payload);
    },
    onSuccess: async (_data, row) => {
      const nextActive = !row.isActive;
      const msg = nextActive
        ? tr('Đã bật áp dụng cấu hình riêng.')
        : tr('Đã tạm tắt cấu hình riêng (cấp độ này sẽ dùng cấu hình mặc định).');
      setNotice(msg);
      notify.success(msg, '', { key: 'admin-placement-config-toggle' });
      await queryClient.invalidateQueries({ queryKey: ADMIN_KEYS.placementConfigs });
    },
    onError: (err) => {
      notify.apiError(err, tr('Không thể thay đổi trạng thái cấu hình.'), { key: 'admin-placement-config-toggle-err' });
    },
    onSettled: () => {
      setTogglingId(null);
    },
  });

  const openEditModal = (config) => {
    const initialForm = buildInitialForm(config, availableSkills);
    setFormError('');
    setModalState({ editId: config.id, initialForm, form: initialForm });
  };

  const openCreateLevelModal = () => {
    const seedSource = defaultConfig
      ? { ...defaultConfig, certificateLevelId: unconfiguredLevels[0]?.id ?? null, isActive: true }
      : null;
    const initialForm = seedSource
      ? {
          ...buildInitialForm(seedSource, availableSkills),
          certificateLevelId: unconfiguredLevels[0]?.id ? String(unconfiguredLevels[0].id) : '',
          isDefault: false,
        }
      : buildInitialForm(null, availableSkills, unconfiguredLevels[0]?.id ?? '');
    setFormError('');
    setModalState({ editId: null, initialForm, form: initialForm });
  };

  const isDirty = Boolean(
    modalState && serializeForm(modalState.form) !== serializeForm(modalState.initialForm),
  );

  const requestCloseModal = () => {
    if (saveMutation.isPending) return;
    if (isDirty) {
      setConfirmDiscardOpen(true);
      return;
    }
    setModalState(null);
    setFormError('');
  };

  const updateFormField = (key, value) => {
    setFormError('');
    setModalState((prev) => (prev ? { ...prev, form: { ...prev.form, [key]: value } } : prev));
  };

  const updateSkillRow = (skillId, patch) => {
    setFormError('');
    setModalState((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        form: {
          ...prev.form,
          skills: prev.form.skills.map((row) => (
            row.languageSkillId === skillId ? { ...row, ...patch } : row
          )),
        },
      };
    });
  };

  const validateForm = (form) => {
    if (!form.isDefault && !form.certificateLevelId) {
      return tr('Vui lòng chọn cấp độ JLPT cần cấu hình riêng.');
    }
    const timeLimit = Number(form.timeLimitMinutes);
    if (!Number.isInteger(timeLimit) || timeLimit < 1 || timeLimit > 240) {
      return tr('Thời gian làm bài phải là số nguyên từ 1 đến 240 phút.');
    }
    const minRadar = Number(form.minSkillsForRadarChart);
    if (!Number.isInteger(minRadar) || minRadar < 3 || minRadar > 20) {
      return tr('Số kỹ năng tối thiểu để vẽ biểu đồ Radar phải từ 3 đến 20.');
    }

    const included = form.skills.filter((s) => s.includeInAssessment);
    const chartSkills = form.skills.filter((s) => s.showOnResultChart);
    if (included.length === 0) {
      return tr('Bài đánh giá năng lực phải bật ít nhất 1 kỹ năng.');
    }
    if (chartSkills.length === 0) {
      return tr('Biểu đồ kết quả phải bật ít nhất 1 kỹ năng.');
    }

    for (const skill of form.skills) {
      const aOrder = Number(skill.assessmentOrder);
      const cOrder = Number(skill.chartDisplayOrder);
      if (!Number.isInteger(aOrder) || aOrder < 1 || !Number.isInteger(cOrder) || cOrder < 1) {
        return trf('Thứ tự của kỹ năng {0} phải là số nguyên lớn hơn hoặc bằng 1.', { 0: tr(skill.displayLabel) });
      }
      if (!skill.includeInAssessment) continue;

      let effectiveCount;
      if (skill.isPassageBased) {
        const passages = Number(skill.passageCount);
        const perPassage = Number(skill.questionsPerPassage);
        if (!Number.isInteger(passages) || passages < 1 || passages > 20) {
          return trf('Số đoạn đọc của {0} phải là số nguyên từ 1 đến 20.', { 0: tr(skill.displayLabel) });
        }
        if (!Number.isInteger(perPassage) || perPassage < 1 || perPassage > 20) {
          return trf('Số câu mỗi đoạn đọc của {0} phải là số nguyên từ 1 đến 20.', { 0: tr(skill.displayLabel) });
        }
        effectiveCount = passages * perPassage;
      } else {
        const qCount = Number(skill.questionCount);
        if (!Number.isInteger(qCount) || qCount < 1 || qCount > 100) {
          return trf('Số câu hỏi của {0} phải là số nguyên từ 1 đến 100.', { 0: tr(skill.displayLabel) });
        }
        effectiveCount = qCount;
      }

      const minReq = Number(skill.minimumQuestionsRequired);
      if (!Number.isInteger(minReq) || minReq < 0 || minReq > effectiveCount) {
        return trf('Số câu tối thiểu của {0} phải nằm trong khoảng 0 đến {1}.', {
          0: tr(skill.displayLabel),
          1: effectiveCount,
        });
      }
      if (skill.isOptional && minReq < 1) {
        return trf('Kỹ năng tùy chọn {0} cần số câu tối thiểu từ 1 trở lên.', { 0: tr(skill.displayLabel) });
      }
    }

    return '';
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!modalState) return;
    const error = validateForm(modalState.form);
    if (error) {
      setFormError(error);
      return;
    }
    saveMutation.mutate();
  };

  const modalLevelOptions = useMemo(() => {
    if (!modalState) return [];
    const currentId = modalState.form.certificateLevelId ? Number(modalState.form.certificateLevelId) : null;
    return availableLevels
      .filter((lv) => Number(lv.id) === currentId || unconfiguredLevels.some((u) => Number(u.id) === Number(lv.id)))
      .map((lv) => ({
        value: String(lv.id),
        label: lv.certificateTypeName ? `${lv.certificateTypeName} ${lv.code}` : lv.code,
      }));
  }, [availableLevels, modalState, unconfiguredLevels]);

  const modalSummary = useMemo(() => {
    if (!modalState) return null;
    const included = modalState.form.skills.filter((s) => s.includeInAssessment);
    const chartShown = modalState.form.skills.filter((s) => s.showOnResultChart);
    const totalQuestions = included.reduce((sum, s) => sum + effectiveSkillQuestionCount(s), 0);
    return {
      includedCount: included.length,
      totalQuestions,
      chartCount: chartShown.length,
    };
  }, [modalState]);

  const columns = useMemo(() => [
    {
      key: 'scope',
      header: tr('Phạm vi áp dụng'),
      preferredWidth: '22%',
      render: (row) => (
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            {row.certificateLevelId == null ? (
              <Badge tone="brand" size="sm" icon={false}>{tr('Mặc định toàn hệ thống')}</Badge>
            ) : (
              <Badge tone="info" size="sm" icon={false}>
                {availableLevels.find((l) => Number(l.id) === Number(row.certificateLevelId))?.certificateTypeName
                  ? `${availableLevels.find((l) => Number(l.id) === Number(row.certificateLevelId)).certificateTypeName} ${row.certificateLevelCode}`
                  : row.certificateLevelCode}
              </Badge>
            )}
          </div>
          <span className="text-xs text-rp-text-muted">
            {row.certificateLevelId == null
              ? tr('Áp dụng cho mọi cấp độ chưa có cấu hình riêng')
              : tr('Ghi đè cấu hình mặc định cho cấp độ này')}
          </span>
        </div>
      ),
    },
    {
      key: 'assessment',
      header: tr('Cấu trúc bài đánh giá'),
      preferredWidth: '34%',
      render: (row) => {
        const includedSkills = (row.skills || []).filter((s) => s.includeInAssessment);
        return (
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-rp-text">
              <span className="inline-flex items-center gap-1">
                <ClipboardCheck className="h-3.5 w-3.5 text-rp-brand-strong" aria-hidden="true" />
                {trf('{0} kỹ năng · {1} câu', { 0: row.assessmentSkillCount, 1: row.totalAssessmentQuestions })}
              </span>
              <span className="text-rp-text-muted">·</span>
              <span className="inline-flex items-center gap-1 tabular-nums text-rp-text-2">
                <Clock className="h-3.5 w-3.5 text-rp-text-muted" aria-hidden="true" />
                {trf('{0} phút', { 0: row.timeLimitMinutes })}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {includedSkills.map((s) => (
                <Badge key={s.languageSkillId} tone={s.isOptional ? 'neutral' : 'brand'} size="sm" icon={false}>
                  {s.passageCount && s.questionsPerPassage
                    ? `${tr(s.displayLabel)}: ${s.passageCount}×${s.questionsPerPassage}`
                    : `${tr(s.displayLabel)}: ${s.questionCount}`}
                  {` · ≥${formatMinimumScorePercent(s.minimumScorePercent)}%`}
                  {s.isOptional ? ` (${tr('tùy chọn')})` : ''}
                </Badge>
              ))}
            </div>
          </div>
        );
      },
    },
    {
      key: 'chart',
      header: tr('Biểu đồ kết quả'),
      preferredWidth: '28%',
      render: (row) => {
        const chartSkills = (row.skills || [])
          .filter((s) => s.showOnResultChart)
          .sort((a, b) => a.chartDisplayOrder - b.chartDisplayOrder);
        return (
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-rp-text">
              <BarChart3 className="h-3.5 w-3.5 text-rp-brand-strong" aria-hidden="true" />
              <span>{trf('{0} kỹ năng trên biểu đồ', { 0: row.chartSkillCount })}</span>
              <span className="text-rp-text-muted">·</span>
              <span className="font-normal text-rp-text-2">
                {trf('Radar từ {0} kỹ năng', { 0: row.minSkillsForRadarChart })}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {chartSkills.map((s) => (
                <Badge key={s.languageSkillId} tone="neutral" size="sm" icon={false}>
                  {tr(s.displayLabel)}
                  {s.showAsZeroWhenMissing ? ' (0%)' : ''}
                </Badge>
              ))}
            </div>
          </div>
        );
      },
    },
    {
      key: 'status',
      header: tr('Trạng thái'),
      preferredWidth: '16%',
      render: (row) => (
        <div className="flex flex-wrap items-center gap-2">
          <AdminStatusBadge
            tone={row.isActive ? 'success' : 'neutral'}
            label={row.isActive ? 'Đang áp dụng' : 'Tạm tắt'}
          />
          {row.certificateLevelId != null && (
            <Switch
              checked={Boolean(row.isActive)}
              disabled={togglingId === row.id}
              onChange={() => toggleActiveMutation.mutate(row)}
              label={row.isActive ? tr('Đang áp dụng') : tr('Tạm tắt')}
            />
          )}
        </div>
      ),
    },
  ], [availableLevels, toggleActiveMutation, togglingId, tr, trf]);

  return (
    <AdminShell breadcrumb={tr('Cấu hình đánh giá năng lực')}>
      <AdminWorkspace viewportLocked page="AdminPlacementConfig">
        <AdminPageHeader title="Cấu hình đánh giá năng lực" />

        {notice && (
          <Banner tone="success" onDismiss={() => setNotice('')}>
            {notice}
          </Banner>
        )}

        <UnifiedToolbar
          summary={{
            count: configs.length,
            totalCount: configs.length,
            label: tr('bộ cấu hình'),
            loading: workspaceQuery.isPending,
          }}
          refresh={{
            onRefresh: () => workspaceQuery.refetch(),
            refreshing: workspaceQuery.isFetching,
          }}
          actions={(
            <Button
              variant="primary"
              size="md"
              icon={Plus}
              disabled={workspaceQuery.isPending || unconfiguredLevels.length === 0}
              onClick={openCreateLevelModal}
            >
              {tr('Thêm cấu hình theo cấp độ')}
            </Button>
          )}
        />

        <DataRefreshBoundary
          fillHeight
          isLoading={workspaceQuery.isPending}
          isFetching={workspaceQuery.isFetching}
          error={workspaceQuery.error}
          onRetry={() => workspaceQuery.refetch()}
          loadingLabel={tr('Đang tải cấu hình đánh giá năng lực')}
          errorTitle={tr('Chưa tải được cấu hình đánh giá năng lực')}
        >
          <AdminDataTable
            fillHeight
            stickyHeader
            columns={columns}
            rows={configs}
            rowKey={(row) => row.id}
            showTotal={false}
            showPageJump={false}
            emptyState={(
              <ContextualEmptyState
                context="data"
                title={tr('Chưa có cấu hình đánh giá năng lực')}
                description={tr('Tạo cấu hình để kiểm soát số kỹ năng, số câu hỏi từng kỹ năng và trục biểu đồ kết quả.')}
              />
            )}
            rowActions={(row) => (
              <AdminRowActions>
                <AdminIconAction
                  kind="edit"
                  tooltip={tr('Chỉnh sửa')}
                  onClick={() => openEditModal(row)}
                />
                {row.certificateLevelId != null && (
                  <AdminIconAction
                    kind="delete"
                    tone="danger"
                    tooltip={tr('Xóa cấu hình riêng')}
                    onClick={() => setDeleteTarget(row)}
                  />
                )}
              </AdminRowActions>
            )}
          />
        </DataRefreshBoundary>

        <Modal
          open={Boolean(modalState)}
          onClose={requestCloseModal}
          variant="form"
          size="2xl"
          title={modalState?.editId
            ? (modalState.form.isDefault
              ? tr('Chỉnh sửa cấu hình mặc định')
              : tr('Chỉnh sửa cấu hình theo cấp độ'))
            : tr('Thêm cấu hình theo cấp độ')}
          description={tr('Thiết lập số lượng kỹ năng, số câu từng kỹ năng cho bài đánh giá năng lực (và đánh giá cuối khóa) cũng như các trục kỹ năng trên biểu đồ kết quả.')}
          footer={(
            <>
              <Button variant="neutral" onClick={requestCloseModal} disabled={saveMutation.isPending}>
                {tr('Hủy')}
              </Button>
              <Button
                type="submit"
                form={formId}
                variant="primary"
                loading={saveMutation.isPending}
              >
                {tr('Lưu cấu hình')}
              </Button>
            </>
          )}
        >
          {modalState && (
            <form id={formId} onSubmit={handleSubmit} className="space-y-5">
              {formError && <Banner tone="danger">{formError}</Banner>}

              {/* General settings */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="m-0 text-sm font-bold text-rp-text">{tr('Thiết lập chung')}</h3>
                  {modalSummary && (
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="brand" size="sm" icon={false}>
                        {trf('Bài đánh giá: {0} kỹ năng · {1} câu', {
                          0: modalSummary.includedCount,
                          1: modalSummary.totalQuestions,
                        })}
                      </Badge>
                      <Badge tone="info" size="sm" icon={false}>
                        {trf('Biểu đồ: {0} kỹ năng', { 0: modalSummary.chartCount })}
                      </Badge>
                    </div>
                  )}
                </div>

                {!modalState.form.isDefault && (
                  <div className="flex items-center justify-between rounded-xl border border-rp-line bg-rp-bg-2/60 px-3.5 py-2.5">
                    <div>
                      <p className="m-0 text-sm font-semibold text-rp-text">{tr('Kích hoạt cấu hình riêng')}</p>
                      <p className="m-0 text-xs text-rp-text-muted">
                        {tr('Khi tắt, cấp độ này sẽ tự động áp dụng cấu hình mặc định toàn hệ thống.')}
                      </p>
                    </div>
                    <Switch
                      checked={modalState.form.isActive}
                      onChange={(e) => updateFormField('isActive', readSwitchChecked(e))}
                      label={tr('Kích hoạt cấu hình riêng')}
                    />
                  </div>
                )}

                <div className={`grid gap-3 ${modalState.form.isDefault || modalState.form.isActive ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
                  {(modalState.form.isDefault || modalState.form.isActive) && (
                    <Field label={tr('Phạm vi áp dụng')} required={!modalState.form.isDefault}>
                      {modalState.form.isDefault ? (
                        <div className="flex h-10 items-center rounded-rp-input border border-rp-line bg-rp-bg-2 px-3 text-sm font-semibold text-rp-text">
                          {tr('Mặc định toàn hệ thống')}
                        </div>
                      ) : (
                        <CustomSelect
                          value={modalState.form.certificateLevelId}
                          onChange={(val) => updateFormField('certificateLevelId', val)}
                          options={modalLevelOptions}
                          placeholder={tr('Chọn cấp độ')}
                        />
                      )}
                    </Field>
                  )}

                  <Field label={tr('Thời gian làm bài (phút)')} required>
                    <Input
                      type="number"
                      min={1}
                      max={240}
                      value={modalState.form.timeLimitMinutes}
                      onChange={(e) => updateFormField('timeLimitMinutes', e.target.value)}
                    />
                  </Field>

                  <Field
                    label={tr('Ngưỡng tối thiểu vẽ Radar')}
                    hint={tr('Ít hơn ngưỡng này biểu đồ chuyển sang thanh ngang (tối thiểu 3).')}
                    required
                  >
                    <Input
                      type="number"
                      min={3}
                      max={20}
                      value={modalState.form.minSkillsForRadarChart}
                      onChange={(e) => updateFormField('minSkillsForRadarChart', e.target.value)}
                    />
                  </Field>
                </div>
              </div>

              {/* Per-skill configuration list */}
              <div className="space-y-3 border-t border-rp-line pt-4">
                <div>
                  <h3 className="m-0 text-sm font-bold text-rp-text">{tr('Cấu hình từng kỹ năng')}</h3>
                  <p className="m-0 mt-0.5 text-xs text-rp-text-muted">
                    {tr('Danh sách kỹ năng đồng bộ trực tiếp từ danh mục kỹ năng quản trị. Bật/tắt để quyết định kỹ năng nào có trong đề đánh giá và kỹ năng nào hiển thị trên biểu đồ kết quả.')}
                  </p>
                </div>

                <div className="space-y-3">
                  {modalState.form.skills.map((skill) => {
                    const effectiveCount = effectiveSkillQuestionCount(skill);
                    return (
                      <div
                        key={skill.languageSkillId}
                        className="space-y-3 rounded-xl border border-rp-line bg-rp-bg-2/35 p-3.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-rp-text">{tr(skill.displayLabel)}</span>
                            {skill.languageSkillCode && (
                              <Badge tone="neutral" size="sm" icon={false}>{skill.languageSkillCode}</Badge>
                            )}
                            {skill.includeInAssessment && (
                              <Badge tone="brand" size="sm" icon={false}>
                                {trf('{0} câu', { 0: effectiveCount })}
                              </Badge>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-4">
                            <label className="inline-flex items-center gap-2 text-xs font-semibold text-rp-text">
                              <Switch
                                checked={skill.includeInAssessment}
                                onChange={(e) => updateSkillRow(skill.languageSkillId, { includeInAssessment: readSwitchChecked(e) })}
                              />
                              <span>{tr('Đưa vào bài đánh giá')}</span>
                            </label>
                            <label className="inline-flex items-center gap-2 text-xs font-semibold text-rp-text">
                              <Switch
                                checked={skill.showOnResultChart}
                                onChange={(e) => updateSkillRow(skill.languageSkillId, { showOnResultChart: readSwitchChecked(e) })}
                              />
                              <span>{tr('Hiển thị trên biểu đồ')}</span>
                            </label>
                          </div>
                        </div>

                        {skill.includeInAssessment && (
                          <div className="grid gap-3 border-t border-rp-line/70 pt-3 sm:grid-cols-2 lg:grid-cols-5">
                            {skill.isPassageBased ? (
                              <>
                                <Field label={tr('Số đoạn đọc')} required>
                                  <Input
                                    type="number"
                                    min={1}
                                    max={20}
                                    value={skill.passageCount}
                                    onChange={(e) => updateSkillRow(skill.languageSkillId, { passageCount: e.target.value })}
                                  />
                                </Field>
                                <Field label={tr('Số câu mỗi đoạn')} required>
                                  <Input
                                    type="number"
                                    min={1}
                                    max={20}
                                    value={skill.questionsPerPassage}
                                    onChange={(e) => updateSkillRow(skill.languageSkillId, { questionsPerPassage: e.target.value })}
                                  />
                                </Field>
                              </>
                            ) : (
                              <Field label={tr('Số câu hỏi')} required>
                                <Input
                                  type="number"
                                  min={1}
                                  max={100}
                                  value={skill.questionCount}
                                  onChange={(e) => updateSkillRow(skill.languageSkillId, { questionCount: e.target.value })}
                                />
                              </Field>
                            )}

                            <Field label={tr('Số câu tối thiểu')} hint={tr('Ngưỡng mẫu để đánh giá kỹ năng')}>
                              <Input
                                type="number"
                                min={0}
                                max={Math.max(1, effectiveCount)}
                                value={skill.minimumQuestionsRequired}
                                onChange={(e) => updateSkillRow(skill.languageSkillId, { minimumQuestionsRequired: e.target.value })}
                              />
                            </Field>

                            <Field label={tr('Điểm tối thiểu để đạt (%)')} hint={tr('Tỷ lệ đúng tối thiểu của kỹ năng ở cấp độ này')} required>
                              <Input
                                type="number"
                                min={0}
                                max={100}
                                step={0.1}
                                required
                                value={skill.minimumScorePercent}
                                onChange={(e) => updateSkillRow(skill.languageSkillId, { minimumScorePercent: e.target.value })}
                              />
                            </Field>

                            <Field label={tr('Thứ tự trong bài')}>
                              <Input
                                type="number"
                                min={1}
                                max={50}
                                value={skill.assessmentOrder}
                                onChange={(e) => updateSkillRow(skill.languageSkillId, { assessmentOrder: e.target.value })}
                              />
                            </Field>

                            <div className="flex items-center sm:col-span-2 lg:col-span-full">
                              <label className="inline-flex items-center gap-2 text-xs text-rp-text-2">
                                <Switch
                                  checked={skill.isOptional}
                                  onChange={(e) => updateSkillRow(skill.languageSkillId, { isOptional: readSwitchChecked(e) })}
                                />
                                <span>{tr('Tùy chọn (bỏ qua nếu ngân hàng câu hỏi chưa đủ số câu tối thiểu)')}</span>
                              </label>
                            </div>
                          </div>
                        )}

                        {skill.showOnResultChart && (
                          <div className="grid gap-3 border-t border-rp-line/70 pt-3 sm:grid-cols-2">
                            <Field label={tr('Thứ tự trục trên biểu đồ')}>
                              <Input
                                type="number"
                                min={1}
                                max={50}
                                value={skill.chartDisplayOrder}
                                onChange={(e) => updateSkillRow(skill.languageSkillId, { chartDisplayOrder: e.target.value })}
                              />
                            </Field>
                            <div className="flex items-end pb-2">
                              <label className="inline-flex items-center gap-2 text-xs text-rp-text-2">
                                <Switch
                                  checked={skill.showAsZeroWhenMissing}
                                  onChange={(e) => updateSkillRow(skill.languageSkillId, { showAsZeroWhenMissing: readSwitchChecked(e) })}
                                />
                                <span>{tr('Vẫn vẽ trục ở mức 0% khi lượt làm chưa đánh giá kỹ năng này')}</span>
                              </label>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </form>
          )}
        </Modal>

        <AlertDialog
          open={confirmDiscardOpen}
          tone="warning"
          title={tr('Hủy các thay đổi chưa lưu?')}
          description={tr('Các thay đổi cấu hình bạn vừa nhập sẽ không được lưu lại.')}
          confirmLabel={tr('Đóng không lưu')}
          cancelLabel={tr('Tiếp tục chỉnh sửa')}
          onCancel={() => setConfirmDiscardOpen(false)}
          onConfirm={() => {
            setConfirmDiscardOpen(false);
            setModalState(null);
            setFormError('');
          }}
        />

        <AlertDialog
          open={Boolean(deleteTarget)}
          tone="danger"
          title={tr('Xóa cấu hình riêng theo cấp độ?')}
          description={deleteTarget
            ? trf('Cấu hình riêng của JLPT {0} sẽ bị xóa và cấp độ này sẽ quay lại dùng cấu hình mặc định toàn hệ thống.', {
                0: deleteTarget.certificateLevelCode || '',
              })
            : ''}
          confirmLabel={tr('Xóa cấu hình')}
          cancelLabel={tr('Hủy')}
          loading={deleteMutation.isPending}
          onCancel={() => !deleteMutation.isPending && setDeleteTarget(null)}
          onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
        />
      </AdminWorkspace>
    </AdminShell>
  );
}
