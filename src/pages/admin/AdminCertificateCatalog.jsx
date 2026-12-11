import { useId, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, ArchiveRestore, Award, BookOpenCheck, GraduationCap, Layers, Library, Pencil, Plus } from 'lucide-react';
import { describeApiError } from '@/api/apiErrors.js';
import {
  AlertDialog,
  Banner,
  Button,
  Checkbox,
  ContextualEmptyState,
  CustomSelect,
  DataRefreshBoundary,
  Field,
  Input,
  Modal,
  StaleDataBar,
  Textarea,
  UnifiedToolbar,
} from '@/components/ui';
import { notify } from '@/components/ui/feedbackStore.js';
import {
  archiveAdminCertificateLevel,
  archiveAdminCertificateType,
  archiveAdminLanguageSkill,
  createAdminCertificateLevel,
  createAdminCertificateType,
  createAdminLanguageSkill,
  getAdminCertificateLevels,
  getAdminCertificateTypes,
  getAdminLanguageSkills,
  restoreAdminCertificateLevel,
  restoreAdminCertificateType,
  restoreAdminLanguageSkill,
  updateAdminCertificateLevel,
  updateAdminCertificateType,
  updateAdminLanguageSkill,
} from '@/features/admin/api/adminApi.js';
import AdminPageHeader from '@/features/admin/components/AdminPageHeader.jsx';
import { AdminDataTable, AdminIconAction, AdminRowActions, AdminStatusBadge, AdminWorkspace } from '@/features/admin/components/AdminPrimitives.jsx';
import { AdminShell } from '@/layouts';
import { useLocale } from '@/locales/locale.js';
import AdminCertificateSections from '@/pages/admin/AdminCertificateSections.jsx';

const QUERY_KEY = ['admin-certificate-catalog'];
const EMPTY_DRAFT = {
  id: null,
  revision: null,
  name: '',
  code: '',
  certificateTypeId: '',
  description: '',
  sortOrder: '1',
  isActive: true,
};

const KIND_META = {
  certificates: { singular: 'chứng chỉ', add: 'Thêm chứng chỉ' },
  levels: { singular: 'cấp độ', add: 'Thêm cấp độ' },
  skills: { singular: 'kỹ năng', add: 'Thêm kỹ năng' },
};

function clean(value) {
  return String(value || '').trim().replace(/\s+/g, ' ');
}

function draftFromRow(kind, row, defaultCertificateTypeId, nextSortOrder) {
  if (!row) {
    return {
      ...EMPTY_DRAFT,
      certificateTypeId: kind === 'levels' ? String(defaultCertificateTypeId || '') : '',
      sortOrder: String(nextSortOrder || 1),
    };
  }
  return {
    id: row.id,
    revision: row.revision ?? null,
    name: row.name || '',
    code: row.code || '',
    certificateTypeId: row.certificateTypeId == null ? '' : String(row.certificateTypeId),
    description: row.description || '',
    sortOrder: String(row.sortOrder ?? 1),
    isActive: row.isActive !== false,
  };
}

function statusForType(row, tr) {
  if (row.isArchived) return { label: tr('Đã lưu trữ'), tone: 'neutral' };
  return row.isActive
    ? { label: tr('Hoạt động'), tone: 'success' }
    : { label: tr('Ngừng sử dụng'), tone: 'neutral' };
}

function statusForLevel(row, parent, tr) {
  if (row.isArchived) return { label: tr('Đã lưu trữ'), tone: 'neutral' };
  if (parent?.isActive === false || parent?.isArchived) return { label: tr('Chứng chỉ chưa hoạt động'), tone: 'neutral' };
  return { label: tr('Hoạt động'), tone: 'success' };
}

function statusForSkill(row, tr) {
  return row.isArchived
    ? { label: tr('Đã lưu trữ'), tone: 'neutral' }
    : { label: tr('Hoạt động'), tone: 'success' };
}

export default function AdminCertificateCatalog() {
  const { tr, trf } = useLocale();
  const queryClient = useQueryClient();
  const formId = useId();
  const [kind, setKind] = useState('certificates');
  const [certificateFilter, setCertificateFilter] = useState('ALL');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [modalState, setModalState] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState(null);

  const catalog = useQuery({
    queryKey: QUERY_KEY,
    queryFn: async () => {
      const [types, levels, skills] = await Promise.all([
        getAdminCertificateTypes({ includeArchived: true }),
        getAdminCertificateLevels({ includeArchived: true }),
        getAdminLanguageSkills({ includeArchived: true }),
      ]);
      return { types, levels, skills };
    },
    refetchOnWindowFocus: false,
    retry: false,
  });

  const types = useMemo(() => [...(catalog.data?.types || [])]
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.id - b.id), [catalog.data]);
  const levels = useMemo(() => [...(catalog.data?.levels || [])]
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.id - b.id), [catalog.data]);
  const skills = useMemo(() => [...(catalog.data?.skills || [])]
    .sort((a, b) => String(a.name).localeCompare(String(b.name)) || a.id - b.id), [catalog.data]);
  const typeById = useMemo(() => new Map(types.map((type) => [Number(type.id), type])), [types]);
  const visibleTypes = useMemo(() => types.filter((type) => includeArchived || !type.isArchived), [types, includeArchived]);
  const visibleLevels = useMemo(() => levels.filter((level) => includeArchived || !level.isArchived), [levels, includeArchived]);
  const visibleSkills = useMemo(() => skills.filter((skill) => includeArchived || !skill.isArchived), [skills, includeArchived]);
  const filteredLevels = useMemo(() => (
    certificateFilter === 'ALL'
      ? visibleLevels
      : visibleLevels.filter((level) => String(level.certificateTypeId) === certificateFilter)
  ), [visibleLevels, certificateFilter]);
  const activeTypes = useMemo(() => types.filter((type) => type.isActive && !type.isArchived), [types]);
  const allCount = types.length + levels.length + skills.length;

  const modalIsDirty = Boolean(modalState && JSON.stringify(modalState.draft) !== JSON.stringify(modalState.initialDraft));
  const save = useMutation({
    mutationFn: async ({ formKind, mode, draft }) => {
      const description = clean(draft.description) || null;
      if (formKind === 'certificates') {
        const payload = {
          name: clean(draft.name),
          description,
          sortOrder: Number(draft.sortOrder),
          isActive: Boolean(draft.isActive),
          ...(mode === 'edit' ? { expectedRevision: Number(draft.revision) } : {}),
        };
        return mode === 'edit'
          ? updateAdminCertificateType(draft.id, payload)
          : createAdminCertificateType(payload);
      }
      if (formKind === 'levels') {
        const payload = {
          certificateTypeId: Number(draft.certificateTypeId),
          code: clean(draft.code).toUpperCase(),
          description,
          sortOrder: Number(draft.sortOrder),
          ...(mode === 'edit' ? { expectedRevision: Number(draft.revision) } : {}),
        };
        return mode === 'edit'
          ? updateAdminCertificateLevel(draft.id, payload)
          : createAdminCertificateLevel(payload);
      }
      const payload = { name: clean(draft.name), code: clean(draft.code).toUpperCase() || null, description };
      return mode === 'edit'
        ? updateAdminLanguageSkill(draft.id, payload)
        : createAdminLanguageSkill(payload);
    },
    onSuccess: async (_, variables) => {
      const { formKind, mode } = variables;
      const message = formKind === 'certificates'
        ? (mode === 'edit' ? 'Đã cập nhật chứng chỉ.' : 'Đã thêm chứng chỉ mới.')
        : formKind === 'levels'
          ? (mode === 'edit' ? 'Đã cập nhật cấp độ.' : 'Đã thêm cấp độ mới.')
          : (mode === 'edit' ? 'Đã cập nhật kỹ năng.' : 'Đã thêm kỹ năng mới.');
      notify.success(tr(message), { key: 'admin-certificate-catalog-save' });
      setModalState(null);
      setFieldErrors({});
      setSubmitError('');
      await queryClient.invalidateQueries({ queryKey: QUERY_KEY });
      await queryClient.invalidateQueries({ queryKey: ['admin-study-catalog-levels-v2'] });
    },
    onError: (error) => {
      const info = describeApiError(error);
      setSubmitError(tr(info.message || 'Chưa lưu được thay đổi.'));
      if (String(info.code || '').includes('REVISION_CONFLICT')) {
        void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
      }
    },
  });

  const archive = useMutation({
    mutationFn: ({ targetKind, row }) => {
      if (targetKind === 'certificates') return archiveAdminCertificateType(row.id, row.revision);
      if (targetKind === 'levels') return archiveAdminCertificateLevel(row.id, row.revision);
      return archiveAdminLanguageSkill(row.id);
    },
    onSuccess: async (_, variables) => {
      const message = variables.targetKind === 'certificates'
        ? 'Đã lưu trữ chứng chỉ.'
        : variables.targetKind === 'levels' ? 'Đã lưu trữ cấp độ.' : 'Đã lưu trữ kỹ năng.';
      notify.success(tr(message), { key: 'admin-certificate-catalog-archive' });
      setArchiveTarget(null);
      await queryClient.invalidateQueries({ queryKey: QUERY_KEY });
      await queryClient.invalidateQueries({ queryKey: ['admin-study-catalog-levels-v2'] });
    },
    onError: (error) => notify.apiError(error, tr('Không thể lưu trữ danh mục.'), { key: 'admin-certificate-catalog-archive-error' }),
  });

  const restore = useMutation({
    mutationFn: ({ targetKind, row }) => {
      if (targetKind === 'certificates') return restoreAdminCertificateType(row.id, row.revision);
      if (targetKind === 'levels') return restoreAdminCertificateLevel(row.id, row.revision);
      return restoreAdminLanguageSkill(row.id);
    },
    onSuccess: async (_, variables) => {
      const message = variables.targetKind === 'certificates'
        ? 'Đã khôi phục chứng chỉ.'
        : variables.targetKind === 'levels' ? 'Đã khôi phục cấp độ.' : 'Đã khôi phục kỹ năng.';
      notify.success(tr(message), { key: 'admin-certificate-catalog-restore' });
      await queryClient.invalidateQueries({ queryKey: QUERY_KEY });
      await queryClient.invalidateQueries({ queryKey: ['admin-study-catalog-levels-v2'] });
    },
    onError: (error) => notify.apiError(error, tr('Không thể khôi phục danh mục.'), { key: 'admin-certificate-catalog-restore-error' }),
  });

  const nextSortOrder = (targetKind, typeId = null) => {
    const siblings = targetKind === 'certificates'
      ? types
      : levels.filter((level) => Number(level.certificateTypeId) === Number(typeId));
    return String(siblings.reduce((max, row) => Math.max(max, Number(row.sortOrder) || 0), 0) + 1);
  };

  function openCreate(targetKind) {
    const defaultTypeId = targetKind === 'levels' ? activeTypes[0]?.id : '';
    const initial = draftFromRow(targetKind, null, defaultTypeId, nextSortOrder(targetKind, defaultTypeId));
    setFieldErrors({});
    setSubmitError('');
    setModalState({ kind: targetKind, mode: 'create', initialDraft: initial, draft: { ...initial } });
  }

  function openEdit(targetKind, row) {
    const initial = draftFromRow(targetKind, row);
    setFieldErrors({});
    setSubmitError('');
    setModalState({ kind: targetKind, mode: 'edit', initialDraft: initial, draft: { ...initial } });
  }

  function requestCloseModal() {
    if (save.isPending) return;
    if (modalIsDirty) {
      setConfirmDiscardOpen(true);
      return;
    }
    setModalState(null);
    setFieldErrors({});
    setSubmitError('');
  }

  function updateDraft(field, value) {
    setModalState((current) => current && ({ ...current, draft: { ...current.draft, [field]: value } }));
    setFieldErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
    setSubmitError('');
  }

  function validateDraft(state) {
    const errors = {};
    const draft = state.draft;
    const editingId = Number(draft.id);
    if (state.kind === 'certificates') {
      const name = clean(draft.name);
      if (!name) errors.name = tr('Vui lòng nhập tên chứng chỉ.');
      else if (name.length > 100) errors.name = tr('Tên chứng chỉ tối đa 100 ký tự.');
      else if (types.some((row) => Number(row.id) !== editingId && row.name.toLowerCase() === name.toLowerCase())) {
        errors.name = tr('Tên chứng chỉ đã tồn tại.');
      }
      if (String(draft.description || '').trim().length > 1000) errors.description = tr('Mô tả tối đa 1000 ký tự.');
    } else if (state.kind === 'levels') {
      if (!draft.certificateTypeId || !activeTypes.some((type) => String(type.id) === String(draft.certificateTypeId))) {
        errors.certificateTypeId = tr('Chọn một chứng chỉ đang hoạt động.');
      }
      const code = clean(draft.code).toUpperCase();
      if (!code) errors.code = tr('Vui lòng nhập mã cấp độ.');
      else if (code.length > 50) errors.code = tr('Mã cấp độ tối đa 50 ký tự.');
      else if (levels.some((row) => Number(row.id) !== editingId
        && Number(row.certificateTypeId) === Number(draft.certificateTypeId)
        && String(row.code).toUpperCase() === code)) {
        errors.code = tr('Mã cấp độ đã tồn tại trong chứng chỉ này.');
      }
      if (String(draft.description || '').trim().length > 500) errors.description = tr('Mô tả tối đa 500 ký tự.');
    } else {
      const name = clean(draft.name);
      const code = clean(draft.code).toUpperCase();
      if (!name) errors.name = tr('Vui lòng nhập tên kỹ năng.');
      else if (name.length > 50) errors.name = tr('Tên kỹ năng tối đa 50 ký tự.');
      else if (skills.some((row) => Number(row.id) !== editingId && row.name.toLowerCase() === name.toLowerCase())) {
        errors.name = tr('Tên kỹ năng đã tồn tại.');
      }
      if (code && (code.length > 30 || !/^[A-Z0-9_]+$/.test(code))) {
        errors.code = tr('Mã kỹ năng chỉ gồm chữ in hoa, số và dấu gạch dưới, tối đa 30 ký tự.');
      } else if (code && skills.some((row) => Number(row.id) !== editingId && String(row.code || '').toUpperCase() === code)) {
        errors.code = tr('Mã kỹ năng đã tồn tại.');
      }
      if (String(draft.description || '').trim().length > 500) errors.description = tr('Mô tả tối đa 500 ký tự.');
    }
    if (state.kind !== 'skills') {
      const order = Number(draft.sortOrder);
      if (!Number.isSafeInteger(order) || order < 1) errors.sortOrder = tr('Thứ tự hiển thị phải là số nguyên dương.');
    }
    return errors;
  }

  function handleSave(event) {
    event.preventDefault();
    if (!modalState || save.isPending) return;
    const errors = validateDraft(modalState);
    if (Object.keys(errors).length) {
      setFieldErrors(errors);
      return;
    }
    save.mutate({ formKind: modalState.kind, mode: modalState.mode, draft: modalState.draft });
  }

  const tabItems = [
    { value: 'certificates', label: tr('Chứng chỉ'), icon: Award },
    { value: 'levels', label: tr('Cấp độ'), icon: Layers },
    { value: 'skills', label: tr('Kỹ năng'), icon: BookOpenCheck },
    { value: 'sections', label: tr('Phần thi'), icon: Library },
  ];
  const parentActive = (level) => {
    const parent = typeById.get(Number(level.certificateTypeId));
    return Boolean(parent && parent.isActive && !parent.isArchived);
  };
  const isMutating = save.isPending || archive.isPending || restore.isPending;
  const rowsForCurrentTab = kind === 'certificates' ? visibleTypes : kind === 'levels' ? filteredLevels : visibleSkills;
  const statusCell = (status) => <AdminStatusBadge tone={status.tone} label={status.label} />;

  const typeColumns = [
    { key: 'name', header: tr('Tên chứng chỉ'), compact: true, render: (row) => <span className="font-semibold text-rp-text">{row.name}</span> },
    { key: 'description', header: tr('Mô tả'), render: (row) => <span className="text-rp-text-2">{row.description || '—'}</span> },
    { key: 'levelCount', header: tr('Số cấp độ'), align: 'center', compact: true, render: (row) => <span className="tabular-nums text-rp-text-2">{levels.filter((level) => Number(level.certificateTypeId) === Number(row.id) && (includeArchived || !level.isArchived)).length}</span> },
    { key: 'sortOrder', header: tr('Thứ tự'), align: 'center', compact: true, render: (row) => <span className="tabular-nums text-rp-text-2">{row.sortOrder}</span> },
    { key: 'status', header: tr('Trạng thái'), align: 'center', compact: true, render: (row) => statusCell(statusForType(row, tr)) },
  ];

  const levelColumns = [
    { key: 'code', header: tr('Mã cấp độ'), compact: true, render: (row) => <span className="font-semibold text-rp-text">{row.code}</span> },
    { key: 'certificate', header: tr('Chứng chỉ'), compact: true, render: (row) => <span className="text-rp-text-2">{typeById.get(Number(row.certificateTypeId))?.name || row.certificateTypeName || '—'}</span> },
    { key: 'description', header: tr('Mô tả'), render: (row) => <span className="text-rp-text-2">{row.description || '—'}</span> },
    { key: 'sortOrder', header: tr('Thứ tự'), align: 'center', compact: true, render: (row) => <span className="tabular-nums text-rp-text-2">{row.sortOrder}</span> },
    { key: 'status', header: tr('Trạng thái'), align: 'center', compact: true, render: (row) => statusCell(statusForLevel(row, typeById.get(Number(row.certificateTypeId)), tr)) },
  ];

  const skillColumns = [
    { key: 'name', header: tr('Tên kỹ năng'), compact: true, render: (row) => <span className="font-semibold text-rp-text">{row.name}</span> },
    { key: 'code', header: tr('Mã kỹ năng'), compact: true, render: (row) => <span className="font-mono text-xs text-rp-text-2">{row.code || '—'}</span> },
    { key: 'description', header: tr('Mô tả'), render: (row) => <span className="text-rp-text-2">{row.description || '—'}</span> },
    { key: 'status', header: tr('Trạng thái'), align: 'center', compact: true, render: (row) => statusCell(statusForSkill(row, tr)) },
  ];

  function actionsFor(row) {
    const targetKind = kind;
    const actions = row.isArchived
      ? [<AdminIconAction key="restore" kind="restore" tone="success" tooltip="Khôi phục" disabled={isMutating || (targetKind === 'levels' && !parentActive(row))} onClick={() => restore.mutate({ targetKind, row })} />]
      : [
          <AdminIconAction key="edit" kind="edit" tone="brand" tooltip={targetKind === 'levels' && !parentActive(row) ? 'Kích hoạt chứng chỉ cha trước khi sửa' : 'Chỉnh sửa'} disabled={isMutating || (targetKind === 'levels' && !parentActive(row))} onClick={() => openEdit(targetKind, row)} />,
          <AdminIconAction key="archive" kind="archive" tone="danger" tooltip="Lưu trữ" disabled={isMutating} onClick={() => setArchiveTarget({ targetKind, row })} />,
        ];
    return <AdminRowActions>{actions}</AdminRowActions>;
  }

  function mobileActions(row) {
    if (row.isArchived) {
      return (
        <Button
          type="button"
          variant="outline"
          size="sm"
          icon={ArchiveRestore}
          disabled={isMutating || (kind === 'levels' && !parentActive(row))}
          onClick={() => restore.mutate({ targetKind: kind, row })}
        >
          {tr('Khôi phục')}
        </Button>
      );
    }
    return (
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="secondary" size="sm" icon={Pencil} disabled={isMutating || (kind === 'levels' && !parentActive(row))} onClick={() => openEdit(kind, row)}>
          {tr('Sửa')}
        </Button>
        <Button type="button" variant="outline" size="sm" icon={Archive} disabled={isMutating} onClick={() => setArchiveTarget({ targetKind: kind, row })}>
          {tr('Lưu trữ')}
        </Button>
      </div>
    );
  }

  function mobileCard(row) {
    let title;
    let detail;
    let status;
    if (kind === 'certificates') {
      title = row.name;
      status = statusForType(row, tr);
      const count = levels.filter((level) => Number(level.certificateTypeId) === Number(row.id) && (includeArchived || !level.isArchived)).length;
      detail = (
        <>
          <p className="text-sm text-rp-text-2">{row.description || '—'}</p>
          <p className="mt-1 text-xs text-rp-text-muted">{trf('{0} cấp độ', { 0: count })} · {tr('Thứ tự')}: {row.sortOrder}</p>
        </>
      );
    } else if (kind === 'levels') {
      title = row.code;
      status = statusForLevel(row, typeById.get(Number(row.certificateTypeId)), tr);
      detail = (
        <>
          <p className="text-sm font-medium text-rp-text-2">{typeById.get(Number(row.certificateTypeId))?.name || row.certificateTypeName || '—'}</p>
          {row.description && <p className="mt-1 text-sm text-rp-text-muted">{row.description}</p>}
          <p className="mt-1 text-xs text-rp-text-muted">{tr('Thứ tự')}: {row.sortOrder}</p>
        </>
      );
    } else {
      title = row.name;
      status = statusForSkill(row, tr);
      detail = (
        <>
          <p className="font-mono text-xs text-rp-text-muted">{row.code || '—'}</p>
          {row.description && <p className="mt-1 text-sm text-rp-text-2">{row.description}</p>}
        </>
      );
    }
    return (
      <article key={row.id} className="rounded-rp-card border border-rp-line bg-rp-surface p-4 shadow-rp-xs">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h2 className="min-w-0 flex-1 break-words font-semibold text-rp-text">{title}</h2>
          <AdminStatusBadge tone={status.tone} label={status.label} />
        </div>
        <div className="mt-2">{detail}</div>
        <div className="mt-3 flex justify-end border-t border-rp-line/70 pt-3">{mobileActions(row)}</div>
      </article>
    );
  }

  const draftTitle = modalState?.kind === 'certificates'
    ? tr(modalState.mode === 'edit' ? 'Chỉnh sửa chứng chỉ' : 'Thêm chứng chỉ')
    : modalState?.kind === 'levels'
      ? tr(modalState.mode === 'edit' ? 'Chỉnh sửa cấp độ' : 'Thêm cấp độ')
      : tr(modalState?.mode === 'edit' ? 'Chỉnh sửa kỹ năng' : 'Thêm kỹ năng');

  return (
    <AdminShell breadcrumb={tr('Chứng chỉ & cấp độ')}>
      <AdminWorkspace viewportLocked page="AdminStudyCatalog">
        <AdminPageHeader icon={GraduationCap} title="Chứng chỉ & cấp độ" className="mb-0 shrink-0" />
        <UnifiedToolbar
          className="shrink-0"
          tabs={{ label: tr('Danh mục chứng chỉ, cấp độ, kỹ năng và phần thi'), value: kind, onChange: setKind, tabs: tabItems }}
          filters={(
            <>
              {kind === 'levels' && activeTypes.length > 1 && (
                <CustomSelect
                  fitContent
                  label={tr('Chứng chỉ')}
                  aria-label={tr('Lọc theo chứng chỉ')}
                  value={certificateFilter}
                  onChange={setCertificateFilter}
                  options={[
                    { value: 'ALL', label: tr('Tất cả chứng chỉ') },
                    ...activeTypes.map((type) => ({ value: String(type.id), label: type.name })),
                  ]}
                />
              )}
              {kind !== 'sections' && <Checkbox label="Hiện danh mục đã lưu trữ" checked={includeArchived} onChange={(event) => setIncludeArchived(event.target.checked)} />}
            </>
          )}
          actions={kind !== 'sections' && (
            <Button variant="primary" size="md" icon={Plus} disabled={isMutating} onClick={() => openCreate(kind)}>
              {tr(KIND_META[kind].add)}
            </Button>
          )}
          refresh={kind === 'sections' ? undefined : { onRefresh: () => catalog.refetch(), refreshing: catalog.isFetching, disabled: isMutating }}
        />

        {kind === 'sections' ? (
          <AdminCertificateSections embedded />
        ) : (
          <>
        {catalog.isError && catalog.data && <StaleDataBar onRetry={() => catalog.refetch()} retrying={catalog.isFetching} />}
        <DataRefreshBoundary
          fillHeight
          queries={[catalog]}
          loading={catalog.isLoading}
          refreshing={catalog.isFetching && !catalog.isLoading}
          error={catalog.error}
          hasData={allCount > 0}
          isEmpty={!catalog.isLoading && !catalog.isError && allCount === 0}
          loadingContext="data"
          loadingLabel={tr('Đang tải danh mục học tập')}
          errorTitle={tr('Chưa tải được danh mục học tập')}
          onRetry={() => catalog.refetch()}
          emptyIllustration="certificate"
          emptyTitle={tr('Danh mục học tập chưa có dữ liệu.')}
          emptyAction={<Button variant="primary" size="sm" icon={Plus} onClick={() => openCreate(kind)}>{tr(KIND_META[kind].add)}</Button>}
          compact
        >
          {catalog.data && (
            rowsForCurrentTab.length === 0 ? (
              <div className="rp-overlay-card px-5">
                <ContextualEmptyState
                  variant="compact"
                  illustration="certificate"
                  title={tr(kind === 'certificates' ? 'Chưa có chứng chỉ nào.' : kind === 'levels' ? 'Chưa có cấp độ nào.' : 'Chưa có kỹ năng nào.')}
                  description={tr(kind === 'certificates'
                    ? 'Thêm chứng chỉ để tạo danh mục học tập.'
                    : kind === 'levels' ? 'Thêm cấp độ vào một chứng chỉ đang hoạt động.' : 'Thêm kỹ năng ngôn ngữ để dùng trong nội dung học tập.')}
                  action={<Button variant="primary" size="sm" icon={Plus} onClick={() => openCreate(kind)}>{tr(KIND_META[kind].add)}</Button>}
                />
              </div>
            ) : (
              <>
                <div className="hidden min-h-0 md:block">
                  <AdminDataTable
                    fillHeight
                    rows={rowsForCurrentTab}
                    rowKey={(row) => row.id}
                    itemLabel={KIND_META[kind].singular}
                    minTableWidth="min-w-[720px]"
                    caption={tr(kind === 'certificates' ? 'Danh mục chứng chỉ' : kind === 'levels' ? 'Danh mục cấp độ' : 'Danh mục kỹ năng')}
                    columns={kind === 'certificates' ? typeColumns : kind === 'levels' ? levelColumns : skillColumns}
                    rowActions={actionsFor}
                    resetPageKey={`${kind}|${certificateFilter}|${includeArchived}`}
                  />
                </div>
                <div className="space-y-2.5 md:hidden">
                  {rowsForCurrentTab.map((row) => mobileCard(row))}
                </div>
              </>
            )
          )}
        </DataRefreshBoundary>
          </>
        )}

        {modalState && (
          <Modal
            variant="form"
            open={Boolean(modalState)}
            onClose={requestCloseModal}
            size="md"
            title={draftTitle}
            description={tr(modalState.kind === 'certificates'
              ? 'Cập nhật thông tin và trạng thái sử dụng của chứng chỉ.'
              : modalState.kind === 'levels'
                ? 'Mỗi cấp độ thuộc một chứng chỉ đang hoạt động.'
                : 'Kỹ năng ngôn ngữ được dùng chung trong nội dung và bài học.')}
            footer={(
              <>
                <Button type="button" variant="secondary" onClick={requestCloseModal} disabled={save.isPending}>{tr('Hủy')}</Button>
                <Button type="submit" form={formId} variant="primary" loading={save.isPending}>{tr('Lưu thay đổi')}</Button>
              </>
            )}
          >
            <form id={formId} className="space-y-4" onSubmit={handleSave} noValidate>
              {submitError && <Banner tone="danger" role="alert">{submitError}</Banner>}
              {modalState.kind === 'certificates' && (
                <>
                  <Field label="Tên chứng chỉ" required error={fieldErrors.name}>
                    {({ id, describedBy, invalid }) => <Input id={id} aria-describedby={describedBy} invalid={invalid} maxLength={100} autoFocus value={modalState.draft.name} onChange={(event) => updateDraft('name', event.target.value)} disabled={save.isPending} />}
                  </Field>
                  <Field label="Mô tả" error={fieldErrors.description} counter={`${modalState.draft.description.length}/1000`}>
                    {({ id, describedBy, invalid }) => <Textarea id={id} aria-describedby={describedBy} invalid={invalid} maxLength={1000} rows={3} value={modalState.draft.description} onChange={(event) => updateDraft('description', event.target.value)} disabled={save.isPending} />}
                  </Field>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Thứ tự hiển thị" required error={fieldErrors.sortOrder} hint="Số nguyên dương; số nhỏ hiển thị trước.">
                      {({ id, describedBy, invalid }) => <Input id={id} aria-describedby={describedBy} invalid={invalid} type="number" min={1} step={1} value={modalState.draft.sortOrder} onChange={(event) => updateDraft('sortOrder', event.target.value)} disabled={save.isPending} />}
                    </Field>
                    <div className="flex min-h-11 items-end pb-1">
                      <Checkbox label="Hoạt động" checked={modalState.draft.isActive} onChange={(event) => updateDraft('isActive', event.target.checked)} disabled={save.isPending} />
                    </div>
                  </div>
                </>
              )}
              {modalState.kind === 'levels' && (
                <>
                  <Field label="Chứng chỉ" required error={fieldErrors.certificateTypeId}>
                    {({ id, describedBy, invalid }) => <CustomSelect id={id} aria-describedby={describedBy} invalid={invalid} value={modalState.draft.certificateTypeId} onChange={(value) => updateDraft('certificateTypeId', String(value || ''))} options={activeTypes.map((type) => ({ value: String(type.id), label: type.name }))} placeholder={tr('Chọn chứng chỉ')} disabled={save.isPending} />}
                  </Field>
                  <Field label="Mã cấp độ" required error={fieldErrors.code}>
                    {({ id, describedBy, invalid }) => <Input id={id} aria-describedby={describedBy} invalid={invalid} maxLength={50} value={modalState.draft.code} onChange={(event) => updateDraft('code', event.target.value)} disabled={save.isPending} />}
                  </Field>
                  <Field label="Mô tả" error={fieldErrors.description} counter={`${modalState.draft.description.length}/500`}>
                    {({ id, describedBy, invalid }) => <Textarea id={id} aria-describedby={describedBy} invalid={invalid} maxLength={500} rows={3} value={modalState.draft.description} onChange={(event) => updateDraft('description', event.target.value)} disabled={save.isPending} />}
                  </Field>
                  <Field label="Thứ tự hiển thị" required error={fieldErrors.sortOrder} hint="Số nguyên dương; số nhỏ hiển thị trước trong chứng chỉ.">
                    {({ id, describedBy, invalid }) => <Input id={id} aria-describedby={describedBy} invalid={invalid} type="number" min={1} step={1} value={modalState.draft.sortOrder} onChange={(event) => updateDraft('sortOrder', event.target.value)} disabled={save.isPending} />}
                  </Field>
                </>
              )}
              {modalState.kind === 'skills' && (
                <>
                  <Field label="Tên kỹ năng" required error={fieldErrors.name}>
                    {({ id, describedBy, invalid }) => <Input id={id} aria-describedby={describedBy} invalid={invalid} maxLength={50} autoFocus value={modalState.draft.name} onChange={(event) => updateDraft('name', event.target.value)} disabled={save.isPending} />}
                  </Field>
                  <Field label="Mã kỹ năng" hint="Không bắt buộc. Chỉ dùng chữ in hoa, số và dấu gạch dưới; tối đa 30 ký tự." error={fieldErrors.code}>
                    {({ id, describedBy, invalid }) => <Input id={id} aria-describedby={describedBy} invalid={invalid} maxLength={30} value={modalState.draft.code} onChange={(event) => updateDraft('code', event.target.value)} disabled={save.isPending} />}
                  </Field>
                  <Field label="Mô tả" error={fieldErrors.description} counter={`${modalState.draft.description.length}/500`}>
                    {({ id, describedBy, invalid }) => <Textarea id={id} aria-describedby={describedBy} invalid={invalid} maxLength={500} rows={3} value={modalState.draft.description} onChange={(event) => updateDraft('description', event.target.value)} disabled={save.isPending} />}
                  </Field>
                </>
              )}
            </form>
          </Modal>
        )}

        <AlertDialog
          open={confirmDiscardOpen}
          tone="brand"
          title={tr('Bỏ thay đổi chưa lưu?')}
          description={tr('Các thay đổi bạn vừa nhập sẽ không được lưu nếu đóng cửa sổ này.')}
          confirmLabel={tr('Bỏ thay đổi')}
          cancelLabel={tr('Tiếp tục chỉnh sửa')}
          onConfirm={() => { setConfirmDiscardOpen(false); setModalState(null); setFieldErrors({}); setSubmitError(''); }}
          onCancel={() => setConfirmDiscardOpen(false)}
        />
        <AlertDialog
          open={Boolean(archiveTarget)}
          tone="warning"
          title={tr('Lưu trữ danh mục này?')}
          description={archiveTarget
            ? trf('“{0}” sẽ không còn được chọn cho nội dung mới; dữ liệu lịch sử vẫn được giữ.', { 0: archiveTarget.row.name || archiveTarget.row.code })
            : ''}
          confirmLabel={tr('Lưu trữ')}
          cancelLabel={tr('Hủy')}
          busy={archive.isPending}
          onConfirm={() => archiveTarget && archive.mutate(archiveTarget)}
          onCancel={() => !archive.isPending && setArchiveTarget(null)}
        />
      </AdminWorkspace>
    </AdminShell>
  );
}
