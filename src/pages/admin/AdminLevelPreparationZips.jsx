import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Download,
  FileArchive,
  Pencil,
  Plus,
  RefreshCw,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import { AdminShell } from '@/layouts';
import AdminPageHeader from '@/features/admin/components/AdminPageHeader.jsx';
import { AdminWorkspace } from '@/features/admin/components/AdminPrimitives.jsx';
import {
  Badge,
  Banner,
  Button,
  Card,
  Checkbox,
  CustomSelect,
  EmptyState,
  Field,
  Input,
  Modal,
  SakuraLoader,
  SearchInput,
  Textarea,
  confirmAction,
  notify,
} from '@/components/ui';
import { describeApiError } from '@/api/apiErrors.js';
import {
  courseGet,
  createPreparationMaterialPack,
  deletePreparationMaterialPack,
  downloadPreparationMaterialPack,
  listPreparationMaterialPacks,
  updatePreparationMaterialPack,
} from '@/features/cohorts/api/cohortApi.js';
import {
  COHORT_SKILL_FOCUS_OPTIONS,
  cohortSkillFocusTone,
  formatCohortSkillFocus,
} from '@/features/cohorts/utils/cohortSkillFocus.js';
import { formatAttachmentSize } from '@/features/scheduling/utils/attachmentHelpers.js';
import { useLocale } from '@/locales/locale.js';

const PRESET_FOCUS_VALUES = new Set(COHORT_SKILL_FOCUS_OPTIONS.map((o) => o.value));
const MAX_ZIP_BYTES = 25 * 1024 * 1024;

function PackFormModal({ open, initialPack, levelOptions, onClose, onSaved }) {
  const { tr } = useLocale();
  const isEdit = Boolean(initialPack?.id);
  const initialIsPreset = !initialPack?.skillFocus || PRESET_FOCUS_VALUES.has(initialPack.skillFocus);

  const [title, setTitle] = useState(initialPack?.title || '');
  const [description, setDescription] = useState(initialPack?.description || '');
  const [level, setLevel] = useState(initialPack?.level || 'ALL');
  const [focusPreset, setFocusPreset] = useState(initialIsPreset ? (initialPack?.skillFocus || 'JLPT') : '__CUSTOM__');
  const [customFocus, setCustomFocus] = useState(initialIsPreset ? '' : (initialPack?.skillFocus || ''));
  const [isDefaultForTrack, setIsDefaultForTrack] = useState(Boolean(initialPack?.isDefaultForTrack));
  const [file, setFile] = useState(null);
  const [fileError, setFileError] = useState('');
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const effectiveSkillFocus = focusPreset === '__CUSTOM__' ? customFocus.trim() : focusPreset;

  const handleFileChange = (event) => {
    const selected = event.target.files?.[0] || null;
    if (selected && (!selected.name.toLowerCase().endsWith('.zip') || selected.size <= 0 || selected.size > MAX_ZIP_BYTES)) {
      setFile(null);
      setFileError(tr('Chọn tệp ZIP hợp lệ, dung lượng tối đa 25 MB.'));
    } else {
      setFile(selected);
      setFileError('');
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (saving) return;
    if (title.trim().length < 2) {
      setSubmitError(tr('Vui lòng nhập tên bộ tài liệu (tối thiểu 2 ký tự).'));
      return;
    }
    if (!effectiveSkillFocus) {
      setSubmitError(tr('Vui lòng chọn hoặc nhập trọng tâm kỹ năng / chủ đề.'));
      return;
    }
    if (!isEdit && !file) {
      setSubmitError(tr('Vui lòng chọn tệp ZIP để tải lên.'));
      return;
    }

    setSaving(true);
    setSubmitError('');
    try {
      const payload = {
        title: title.trim(),
        description: description.trim(),
        level,
        skillFocus: effectiveSkillFocus,
        isDefaultForTrack,
        file,
      };
      if (isEdit) {
        await updatePreparationMaterialPack(initialPack.id, payload);
        notify.success(tr('Đã cập nhật bộ tài liệu ZIP.'));
      } else {
        await createPreparationMaterialPack(payload);
        notify.success(tr('Đã thêm bộ tài liệu ZIP mới.'));
      }
      await onSaved?.();
      onClose?.();
    } catch (cause) {
      setSubmitError(describeApiError(cause)?.message || tr('Chưa lưu được bộ tài liệu ZIP.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      dismissible={!saving}
      size="lg"
      title={isEdit ? tr('Chỉnh sửa bộ tài liệu ZIP') : tr('Thêm bộ tài liệu ZIP mới')}
      footer={
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" size="md" disabled={saving} onClick={onClose}>
            {tr('Hủy')}
          </Button>
          <Button type="button" variant="primary" size="md" icon={Upload} loading={saving} onClick={handleSubmit}>
            {isEdit ? tr('Lưu thay đổi') : tr('Tải lên & tạo bộ tài liệu')}
          </Button>
        </div>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {submitError && <Banner tone="danger">{submitError}</Banner>}

        <Field label={tr('Tên bộ tài liệu')} required>
          <Input
            value={title}
            maxLength={200}
            placeholder={tr('VD: Giáo trình Speaking Kính ngữ công sở N4, Bộ bài luyện Writing Email…')}
            onChange={(e) => setTitle(e.target.value)}
          />
        </Field>

        <div className="grid gap-3.5 sm:grid-cols-2">
          <Field label={tr('Cấp độ áp dụng')} required>
            <CustomSelect
              value={level}
              onChange={(val) => setLevel(val || 'ALL')}
              options={[
                { value: 'ALL', label: tr('Dùng chung (Mọi cấp độ)') },
                ...levelOptions.map((code) => ({ value: code, label: `JLPT ${code}` })),
              ]}
            />
          </Field>

          <Field label={tr('Trọng tâm kỹ năng / chủ đề')} required>
            <CustomSelect
              value={focusPreset}
              onChange={(val) => setFocusPreset(val || 'JLPT')}
              options={[
                ...COHORT_SKILL_FOCUS_OPTIONS.map((opt) => ({ value: opt.value, label: tr(opt.label) })),
                { value: '__CUSTOM__', label: tr('Khác (tự nhập tên chủ đề)…') },
              ]}
            />
          </Field>
        </div>

        {focusPreset === '__CUSTOM__' && (
          <Field label={tr('Tên kỹ năng / chủ đề tùy chỉnh')} required>
            <Input
              value={customFocus}
              maxLength={64}
              placeholder={tr('VD: Kaiwa công sở, Kanji chuyên sâu, Đọc hiểu tốc độ…')}
              onChange={(e) => setCustomFocus(e.target.value)}
            />
          </Field>
        )}

        <Field label={tr('Mô tả nội dung')}>
          <Textarea
            rows={2}
            maxLength={1000}
            value={description}
            placeholder={tr('Ghi chú ngắn về bài học, tài liệu PDF/audio hoặc giáo trình có trong tệp ZIP…')}
            onChange={(e) => setDescription(e.target.value)}
          />
        </Field>

        <Field
          label={isEdit ? tr('Thay tệp ZIP mới (bỏ trống nếu giữ tệp hiện tại)') : tr('Tệp ZIP tài liệu bài học')}
          required={!isEdit}
          error={fileError}
          hint={tr('ZIP tối đa 25 MB, 500 tệp và 250 MB sau giải nén.')}
        >
          <Input type="file" accept=".zip,application/zip" onChange={handleFileChange} />
          {file ? (
            <p className="mt-1.5 text-xs text-rp-text-2">
              {file.name} · {formatAttachmentSize(file.size)}
            </p>
          ) : isEdit && initialPack?.fileName ? (
            <p className="mt-1.5 text-xs text-rp-text-muted">
              {tr('Tệp hiện tại:')}{' '}<strong>{initialPack.fileName}</strong>
              {initialPack.sizeBytes > 0 ? ` · ${formatAttachmentSize(initialPack.sizeBytes)}` : ''}
            </p>
          ) : null}
        </Field>

        <Checkbox
          checked={isDefaultForTrack}
          onChange={(e) => setIsDefaultForTrack(e.target.checked)}
          label={tr('Đặt làm bộ ZIP mặc định tự động gán cho các lớp cùng cấp độ & trọng tâm')}
        />
      </form>
    </Modal>
  );
}

export default function AdminLevelPreparationZips() {
  const { tr } = useLocale();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState('ANY');
  const [focusFilter, setFocusFilter] = useState('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPack, setEditingPack] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const catalogQuery = useQuery({
    queryKey: ['admin-zip-catalog-levels'],
    queryFn: async () => {
      const list = await courseGet('/catalog');
      return (Array.isArray(list) ? list : [])
        .map((item) => String(item.code || '').toUpperCase())
        .filter(Boolean);
    },
    staleTime: 60_000,
  });

  const levelOptions = useMemo(() => {
    const raw = catalogQuery.data || [];
    return raw.length > 0 ? raw : ['N5', 'N4', 'N3', 'N2'];
  }, [catalogQuery.data]);

  const packsQuery = useQuery({
    queryKey: ['admin-preparation-material-packs'],
    queryFn: () => listPreparationMaterialPacks(),
    staleTime: 30_000,
  });

  const allPacks = useMemo(() => packsQuery.data || [], [packsQuery.data]);

  const dynamicFocusOptions = useMemo(() => {
    const map = new Map(COHORT_SKILL_FOCUS_OPTIONS.map((o) => [o.value.toLowerCase(), { value: o.value, label: tr(o.label) }]));
    for (const pack of allPacks) {
      const key = String(pack.skillFocus || '').trim().toLowerCase();
      if (key && !map.has(key)) {
        map.set(key, { value: pack.skillFocus, label: pack.skillFocus });
      }
    }
    return [{ value: 'ALL', label: tr('Tất cả trọng tâm') }, ...map.values()];
  }, [allPacks, tr]);

  const visiblePacks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allPacks.filter((pack) => {
      if (levelFilter !== 'ANY' && String(pack.level || '').toUpperCase() !== levelFilter) return false;
      if (focusFilter !== 'ALL' && String(pack.skillFocus || '').toLowerCase() !== focusFilter.toLowerCase()) return false;
      if (!q) return true;
      const hay = `${pack.title || ''} ${pack.description || ''} ${pack.fileName || ''} ${pack.skillFocus || ''} ${pack.level || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [allPacks, levelFilter, focusFilter, search]);

  const openCreate = () => {
    setEditingPack(null);
    setModalOpen(true);
  };

  const openEdit = (pack) => {
    setEditingPack(pack);
    setModalOpen(true);
  };

  const handleDownload = async (pack) => {
    if (busyId) return;
    setBusyId(`dl-${pack.id}`);
    try {
      const result = await downloadPreparationMaterialPack(pack.id);
      const anchor = document.createElement('a');
      anchor.href = result.downloadUrl;
      anchor.download = result.fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } catch (cause) {
      notify.apiError(cause, tr('Không thể tải tệp ZIP'));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (pack) => {
    if (busyId) return;
    const confirmed = await confirmAction({
      title: tr('Xóa bộ tài liệu ZIP?'),
      message: `${tr('Bạn chắc chắn muốn xóa bộ tài liệu')} "${pack.title}"?`,
      confirmLabel: tr('Xóa'),
      cancelLabel: tr('Hủy'),
      tone: 'danger',
    });
    if (!confirmed) return;

    setBusyId(`del-${pack.id}`);
    try {
      await deletePreparationMaterialPack(pack.id);
      await queryClient.invalidateQueries({ queryKey: ['admin-preparation-material-packs'] });
      notify.success(tr('Đã xóa bộ tài liệu ZIP.'));
    } catch (cause) {
      notify.apiError(cause, tr('Không thể xóa bộ tài liệu ZIP'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AdminShell breadcrumb={tr('Thư viện ZIP tài liệu')}>
      <AdminWorkspace>
        <AdminPageHeader
          icon={FileArchive}
          title={tr('Thư viện ZIP tài liệu')}
          description={tr('Tạo, đặt tên và quản lý tự do các bộ tài liệu ZIP bài học (JLPT, Speaking, Writing, hoặc chủ đề riêng). Bộ ZIP được đặt mặc định sẽ tự động dùng cho các lớp cùng cấp độ và trọng tâm.')}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" icon={RefreshCw} loading={packsQuery.isFetching} onClick={() => packsQuery.refetch()}>
                {tr('Làm mới')}
              </Button>
              <Button size="sm" variant="primary" icon={Plus} onClick={openCreate}>
                {tr('Thêm bộ tài liệu ZIP')}
              </Button>
            </div>
          }
        />

        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2.5 rounded-rp-card border border-rp-line bg-rp-surface p-3.5 shadow-rp-xs">
            <SearchInput
              size="md"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onClear={() => setSearch('')}
              placeholder={tr('Tìm theo tên tài liệu, mô tả hoặc tên tệp…')}
              className="min-w-[220px] flex-1"
            />
            <CustomSelect
              fitContent
              size="md"
              label={tr('Cấp độ')}
              value={levelFilter}
              onChange={setLevelFilter}
              options={[
                { value: 'ANY', label: tr('Tất cả cấp độ') },
                { value: 'ALL', label: tr('Dùng chung') },
                ...levelOptions.map((code) => ({ value: code, label: `JLPT ${code}` })),
              ]}
            />
            <CustomSelect
              fitContent
              size="md"
              label={tr('Trọng tâm')}
              value={focusFilter}
              onChange={setFocusFilter}
              options={dynamicFocusOptions}
            />
          </div>

          {packsQuery.isPending && <SakuraLoader />}
          {packsQuery.isError && <Banner tone="danger">{tr('Không thể tải danh sách bộ tài liệu ZIP.')}</Banner>}

          {packsQuery.isSuccess && visiblePacks.length === 0 && (
            <EmptyState
              icon={FileArchive}
              title={allPacks.length === 0 ? tr('Chưa có bộ tài liệu ZIP nào') : tr('Không tìm thấy bộ tài liệu phù hợp')}
              description={
                allPacks.length === 0
                  ? tr('Bấm "Thêm bộ tài liệu ZIP" để tải lên giáo trình JLPT, Speaking, Writing hoặc chủ đề riêng.')
                  : tr('Thử thay đổi bộ lọc cấp độ, trọng tâm hoặc từ khóa tìm kiếm.')
              }
              action={
                <Button size="sm" variant="primary" icon={Plus} onClick={openCreate}>
                  {tr('Thêm bộ tài liệu ZIP')}
                </Button>
              }
            />
          )}

          {packsQuery.isSuccess && visiblePacks.length > 0 && (
            <div className="grid gap-4 lg:grid-cols-2">
              {visiblePacks.map((pack) => (
                <Card key={pack.id} className="flex flex-col justify-between gap-4">
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <h2 className="text-base font-bold text-rp-text">{pack.title}</h2>
                        {pack.description && (
                          <p className="mt-1 text-xs leading-5 text-rp-text-2">{pack.description}</p>
                        )}
                      </div>
                      {pack.isDefaultForTrack && (
                        <Badge tone="success" size="sm" icon={Star} className="shrink-0">
                          {tr('Mặc định')}
                        </Badge>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone="brand" size="sm" icon={false}>
                        {pack.level === 'ALL' ? tr('Dùng chung') : `JLPT ${pack.level}`}
                      </Badge>
                      <Badge tone={cohortSkillFocusTone(pack.skillFocus)} size="sm" icon={false}>
                        {formatCohortSkillFocus(pack.skillFocus, tr)}
                      </Badge>
                    </div>

                    <div className="rounded-xl border border-rp-line/80 bg-rp-bg-2/60 px-3 py-2 text-xs text-rp-text-2">
                      <p className="truncate font-medium text-rp-text" title={pack.fileName}>{pack.fileName}</p>
                      {pack.sizeBytes > 0 && (
                        <p className="mt-0.5 text-[11.5px] text-rp-text-muted">
                          {formatAttachmentSize(pack.sizeBytes)}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 border-t border-rp-line/70 pt-3">
                    <Button
                      size="sm"
                      variant="outline"
                      icon={Download}
                      loading={busyId === `dl-${pack.id}`}
                      disabled={Boolean(busyId)}
                      onClick={() => handleDownload(pack)}
                    >
                      {tr('Tải về')}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={Pencil}
                      disabled={Boolean(busyId)}
                      onClick={() => openEdit(pack)}
                    >
                      {tr('Chỉnh sửa / Thay ZIP')}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={Trash2}
                      loading={busyId === `del-${pack.id}`}
                      disabled={Boolean(busyId)}
                      className="ml-auto text-rp-danger hover:bg-rose-50"
                      onClick={() => handleDelete(pack)}
                    >
                      {tr('Xóa')}
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>

        {modalOpen && (
          <PackFormModal
            key={editingPack?.id || 'create'}
            open={modalOpen}
            initialPack={editingPack}
            levelOptions={levelOptions}
            onClose={() => setModalOpen(false)}
            onSaved={() => queryClient.invalidateQueries({ queryKey: ['admin-preparation-material-packs'] })}
          />
        )}
      </AdminWorkspace>
    </AdminShell>
  );
}
