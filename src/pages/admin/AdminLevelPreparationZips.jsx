import { useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Download,
  FileArchive,
  FilePlus2,
  FileText,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Star,
  Trash2,
  Upload,
  X,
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
  listPreparationMaterialPackEntries,
  listPreparationMaterialPacks,
  updatePreparationMaterialPack,
} from '@/features/cohorts/api/cohortApi.js';
import {
  COHORT_SKILL_FOCUS_OPTIONS,
  cohortSkillFocusTone,
  formatCohortSkillFocus,
  inferCohortFocusFromLevelItem,
  normalizeCohortSkillFocus,
} from '@/features/cohorts/utils/cohortSkillFocus.js';
import { formatAttachmentSize } from '@/features/scheduling/utils/attachmentHelpers.js';
import { useLocale } from '@/locales/locale.js';

const PRESET_FOCUS_VALUES = new Set(COHORT_SKILL_FOCUS_OPTIONS.map((o) => o.value));
const MAX_ZIP_BYTES = 25 * 1024 * 1024;

function groupLevelsByCertificate(levelOptions) {
  const groups = [];
  const byCert = new Map();
  for (const item of levelOptions) {
    const cert = String(item?.certificateType || '').trim() || inferCohortFocusFromLevelItem(item);
    const key = cert.toLowerCase();
    if (!byCert.has(key)) {
      const group = { certificate: cert, levels: [] };
      byCert.set(key, group);
      groups.push(group);
    }
    byCert.get(key).levels.push(item);
  }
  return groups;
}

function PackFormModal({ open, initialPack, levelOptions, existingPacks = [], onClose, onSaved, onDownload }) {
  const { tr } = useLocale();
  const isEdit = Boolean(initialPack?.id);
  const addFilesInputRef = useRef(null);
  const replaceZipInputRef = useRef(null);

  const usedLevelsByOtherPacks = useMemo(() => {
    const set = new Set();
    for (const pack of existingPacks) {
      if (isEdit && pack.id === initialPack?.id) continue;
      const code = String(pack.level || '').trim().toUpperCase();
      if (code && code !== 'ALL') set.add(code);
    }
    return set;
  }, [existingPacks, isEdit, initialPack]);

  const certificateGroups = useMemo(() => {
    const allGroups = groupLevelsByCertificate(levelOptions);
    return allGroups
      .map((group) => ({
        ...group,
        levels: group.levels.filter((lvl) => !usedLevelsByOtherPacks.has(lvl.code.toUpperCase())),
      }))
      .filter((group) => group.levels.length > 0);
  }, [levelOptions, usedLevelsByOtherPacks]);

  const noAvailableLevels = !isEdit && certificateGroups.length === 0;

  const initialSelection = useMemo(() => {
    const firstGroup = certificateGroups[0] || { certificate: '', levels: [] };
    if (initialPack?.level && String(initialPack.level).toUpperCase() !== 'ALL') {
      const upper = String(initialPack.level).trim().toUpperCase();
      for (const group of certificateGroups) {
        const matched = group.levels.find((lvl) => lvl.code.toUpperCase() === upper);
        if (matched) {
          return { certificate: group.certificate, level: matched.code };
        }
      }
    }
    if (initialPack?.skillFocus) {
      const norm = normalizeCohortSkillFocus(initialPack.skillFocus).toLowerCase();
      const matchedGroup = certificateGroups.find((g) => g.certificate.toLowerCase() === norm);
      if (matchedGroup) {
        return { certificate: matchedGroup.certificate, level: matchedGroup.levels[0]?.code || '' };
      }
    }
    return { certificate: firstGroup.certificate, level: firstGroup.levels[0]?.code || '' };
  }, [certificateGroups, initialPack]);

  const [title, setTitle] = useState(initialPack?.title || '');
  const [description, setDescription] = useState(initialPack?.description || '');
  const [certificate, setCertificate] = useState(initialSelection.certificate);
  const [level, setLevel] = useState(initialSelection.level);
  const [isDefaultForTrack, setIsDefaultForTrack] = useState(
    isEdit ? Boolean(initialPack?.isDefaultForTrack) : true,
  );
  const [file, setFile] = useState(null);
  const [fileError, setFileError] = useState('');
  const [removedPaths, setRemovedPaths] = useState([]);
  const [addedFiles, setAddedFiles] = useState([]);
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const entriesQuery = useQuery({
    queryKey: ['admin-preparation-pack-entries', initialPack?.id],
    queryFn: () => listPreparationMaterialPackEntries(initialPack.id),
    enabled: Boolean(open && isEdit && initialPack?.id),
    staleTime: 10_000,
  });

  const existingEntries = useMemo(() => entriesQuery.data?.entries || [], [entriesQuery.data]);
  const removedPathSet = useMemo(() => new Set(removedPaths), [removedPaths]);
  const remainingOldCount = useMemo(
    () => existingEntries.filter((entry) => !removedPathSet.has(entry.path)).length,
    [existingEntries, removedPathSet],
  );

  const effectiveCertificate = useMemo(() => {
    if (certificateGroups.some((g) => g.certificate.toLowerCase() === String(certificate || '').toLowerCase())) {
      return certificate;
    }
    return certificateGroups[0]?.certificate || '';
  }, [certificateGroups, certificate]);

  const levelsForCertificate = useMemo(() => {
    const found = certificateGroups.find((g) => g.certificate.toLowerCase() === String(effectiveCertificate || '').toLowerCase());
    return found ? found.levels : [];
  }, [certificateGroups, effectiveCertificate]);

  const effectiveLevel = useMemo(() => {
    if (levelsForCertificate.some((item) => item.code.toUpperCase() === String(level || '').toUpperCase())) {
      return level;
    }
    return levelsForCertificate[0]?.code || '';
  }, [levelsForCertificate, level]);

  const handleCertificateChange = (nextCert) => {
    const cert = nextCert || certificateGroups[0]?.certificate || '';
    setCertificate(cert);
    const nextGroup = certificateGroups.find((g) => g.certificate.toLowerCase() === cert.toLowerCase());
    setLevel(nextGroup?.levels?.[0]?.code || '');
  };

  const handleFileChange = async (event) => {
    const selected = event.target.files?.[0] || null;
    if (!selected) {
      setFile(null);
      setFileError('');
      return;
    }
    if (!selected.name.toLowerCase().endsWith('.zip') || selected.size <= 0 || selected.size > MAX_ZIP_BYTES) {
      setFile(null);
      setFileError(tr('Chọn tệp ZIP hợp lệ, dung lượng tối đa 25 MB.'));
      return;
    }
    if (isEdit && existingEntries.length > 0) {
      const confirmed = await confirmAction({
        title: tr('Thay toàn bộ nội dung tệp ZIP cũ?'),
        message: `${tr('Tệp ZIP mới')} "${selected.name}" ${tr('sẽ thay thế hoàn toàn toàn bộ')} ${existingEntries.length} ${tr('tệp hiện có bên trong tệp ZIP cũ. Bạn có chắc muốn tiếp tục?')}`,
        confirmLabel: tr('Đồng ý thay toàn bộ'),
        cancelLabel: tr('Hủy'),
        tone: 'danger',
      });
      if (!confirmed) {
        if (replaceZipInputRef.current) replaceZipInputRef.current.value = '';
        return;
      }
      setRemovedPaths([]);
      setAddedFiles([]);
    }
    setFile(selected);
    setFileError('');
  };

  const handleRemoveOldEntry = async (entry) => {
    const confirmed = await confirmAction({
      title: tr('Xóa tệp khỏi bộ tài liệu ZIP?'),
      message: `${tr('Bạn chắc chắn muốn xóa tệp')} "${entry.name}" ${tr('khỏi tệp ZIP hiện tại? Thay đổi sẽ được áp dụng khi bạn bấm "Lưu thay đổi".')}`,
      confirmLabel: tr('Xóa tệp'),
      cancelLabel: tr('Hủy'),
      tone: 'danger',
    });
    if (!confirmed) return;
    setRemovedPaths((prev) => (prev.includes(entry.path) ? prev : [...prev, entry.path]));
  };

  const handleRestoreOldEntry = (entryPath) => {
    setRemovedPaths((prev) => prev.filter((p) => p !== entryPath));
  };

  const handleRemoveAllOldEntries = async () => {
    if (remainingOldCount === 0) return;
    const confirmed = await confirmAction({
      title: tr('Xóa toàn bộ nội dung cũ trong tệp ZIP?'),
      message: `${tr('Bạn chắc chắn muốn xóa toàn bộ')} ${remainingOldCount} ${tr('tệp hiện có trong ZIP cũ? Sau khi xóa bạn cần thêm ít nhất 1 tệp mới trước khi lưu.')}`,
      confirmLabel: tr('Xóa tất cả nội dung cũ'),
      cancelLabel: tr('Hủy'),
      tone: 'danger',
    });
    if (!confirmed) return;
    setRemovedPaths(existingEntries.map((entry) => entry.path));
  };

  const handleAddNewFiles = (event) => {
    const picked = Array.from(event.target.files || []);
    if (picked.length === 0) return;
    setAddedFiles((prev) => {
      const next = [...prev];
      for (const f of picked) {
        if (f.size <= 0) continue;
        const idx = next.findIndex((x) => x.name.toLowerCase() === f.name.toLowerCase());
        if (idx >= 0) next[idx] = f;
        else next.push(f);
      }
      return next;
    });
    if (file) {
      setFile(null);
      if (replaceZipInputRef.current) replaceZipInputRef.current.value = '';
    }
    if (addFilesInputRef.current) addFilesInputRef.current.value = '';
  };

  const handleUnqueueAddedFile = (fileName) => {
    setAddedFiles((prev) => prev.filter((f) => f.name !== fileName));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (saving || noAvailableLevels) return;
    if (title.trim().length < 2) {
      setSubmitError(tr('Vui lòng nhập tên bộ tài liệu (tối thiểu 2 ký tự).'));
      return;
    }
    if (!effectiveCertificate) {
      setSubmitError(tr('Vui lòng chọn chứng chỉ.'));
      return;
    }
    if (!effectiveLevel) {
      setSubmitError(tr('Vui lòng chọn cấp độ áp dụng của chứng chỉ này.'));
      return;
    }
    if (!isEdit && !file) {
      setSubmitError(tr('Vui lòng chọn tệp ZIP để tải lên.'));
      return;
    }
    if (isEdit && !file && (removedPaths.length > 0 || addedFiles.length > 0)) {
      if (remainingOldCount + addedFiles.length === 0) {
        setSubmitError(tr('Bộ tài liệu ZIP phải còn ít nhất 1 tệp bên trong. Vui lòng thêm nội dung mới hoặc khôi phục ít nhất 1 tệp cũ.'));
        return;
      }
    }

    setSaving(true);
    setSubmitError('');
    try {
      const payload = {
        title: title.trim(),
        description: description.trim(),
        level: effectiveLevel,
        skillFocus: effectiveCertificate,
        isDefaultForTrack,
        file,
        removeEntryPaths: file ? [] : removedPaths,
        addFiles: file ? [] : addedFiles,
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
          <Button
            type="button"
            variant="primary"
            size="md"
            icon={Upload}
            loading={saving}
            disabled={noAvailableLevels}
            onClick={handleSubmit}
          >
            {isEdit ? tr('Lưu thay đổi') : tr('Tải lên & tạo bộ tài liệu')}
          </Button>
        </div>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {submitError && <Banner tone="danger">{submitError}</Banner>}

        {noAvailableLevels && (
          <Banner tone="info">
            {tr('Tất cả các chứng chỉ và cấp độ hiện có đều đã có bộ tài liệu ZIP. Hãy nhấn "Chỉnh sửa / Thay ZIP" ở bộ tài liệu tương ứng để xem, xóa hoặc thêm nội dung mới.')}
          </Banner>
        )}

        <Field label={tr('Tên bộ tài liệu')} required>
          <Input
            value={title}
            maxLength={200}
            disabled={noAvailableLevels}
            placeholder={
              effectiveCertificate.toLowerCase() === 'kanken'
                ? tr('VD: Giáo trình Kanken 8-kyu luyện Hán tự & Viết…')
                : effectiveCertificate.toLowerCase() === 'jsst'
                  ? tr('VD: Giáo trình JSST LV7-8 giao tiếp công việc…')
                  : tr('VD: Tài liệu ôn tập tổng hợp JLPT N4…')
            }
            onChange={(e) => setTitle(e.target.value)}
          />
        </Field>

        <div className="grid gap-3.5 sm:grid-cols-2">
          <Field label={tr('Chứng chỉ')} required>
            <CustomSelect
              value={effectiveCertificate}
              disabled={noAvailableLevels}
              onChange={handleCertificateChange}
              options={certificateGroups.map((group) => ({
                value: group.certificate,
                label: formatCohortSkillFocus(group.certificate, tr),
              }))}
            />
          </Field>

          <Field label={tr('Cấp độ áp dụng')} required>
            <CustomSelect
              value={effectiveLevel}
              disabled={noAvailableLevels || levelsForCertificate.length === 0}
              onChange={(val) => setLevel(val || '')}
              options={levelsForCertificate.map((item) => ({
                value: item.code,
                label: item.certificateType ? `${item.certificateType} ${item.code}` : item.code,
              }))}
            />
          </Field>
        </div>

        <Field label={tr('Mô tả nội dung')}>
          <Textarea
            rows={2}
            maxLength={1000}
            disabled={noAvailableLevels}
            value={description}
            placeholder={tr('Ghi chú ngắn về bài học, tài liệu PDF/audio hoặc giáo trình có trong tệp ZIP…')}
            onChange={(e) => setDescription(e.target.value)}
          />
        </Field>

        {isEdit && (
          <div className="space-y-3 rounded-xl border border-rp-line bg-rp-bg-2/50 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-rp-text-muted">
                  {tr('Tệp ZIP hiện tại & nội dung bên trong')}
                </p>
                <p className="mt-0.5 truncate text-sm font-semibold text-rp-text">
                  {initialPack?.fileName}
                  {(entriesQuery.data?.sizeBytes || initialPack?.sizeBytes) > 0 && (
                    <span className="ml-2 text-xs font-normal text-rp-text-muted">
                      ({formatAttachmentSize(entriesQuery.data?.sizeBytes || initialPack.sizeBytes)})
                    </span>
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {onDownload && (
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    icon={Download}
                    onClick={() => onDownload(initialPack)}
                  >
                    {tr('Tải ZIP cũ')}
                  </Button>
                )}
                {!file && remainingOldCount > 0 && (
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    icon={Trash2}
                    onClick={handleRemoveAllOldEntries}
                  >
                    {tr('Xóa tất cả tệp cũ')}
                  </Button>
                )}
              </div>
            </div>

            {file ? (
              <Banner tone="warning">
                {tr('Bạn đã chọn tệp ZIP thay thế toàn bộ:')} <strong>{file.name}</strong> ({formatAttachmentSize(file.size)}). {tr('Toàn bộ nội dung cũ sẽ được thay thế khi bấm "Lưu thay đổi".')}
              </Banner>
            ) : (
              <>
                {entriesQuery.isPending && (
                  <p className="py-2 text-xs text-rp-text-muted">{tr('Đang đọc danh sách tệp bên trong ZIP…')}</p>
                )}
                {entriesQuery.isError && (
                  <Banner tone="warning">
                    {tr('Không đọc được danh sách tệp bên trong ZIP cũ. Bạn vẫn có thể tải tệp ZIP mới để thay thế.')}
                  </Banner>
                )}
                {entriesQuery.isSuccess && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-rp-text-muted">
                      <span>
                        {tr('Còn lại')} <strong>{remainingOldCount}</strong> / {existingEntries.length} {tr('tệp cũ')}
                        {removedPaths.length > 0 && (
                          <span className="ml-1.5 text-rp-danger">
                            ({removedPaths.length} {tr('tệp sẽ bị xóa')})
                          </span>
                        )}
                      </span>
                    </div>

                    {existingEntries.length === 0 ? (
                      <p className="rounded-lg border border-dashed border-rp-line bg-rp-surface px-3 py-2 text-xs text-rp-text-muted">
                        {tr('Tệp ZIP hiện tại không có tệp con nào.')}
                      </p>
                    ) : (
                      <ul className="max-h-48 divide-y divide-rp-line/70 overflow-y-auto rounded-lg border border-rp-line bg-rp-surface">
                        {existingEntries.map((entry) => {
                          const markedDeleted = removedPathSet.has(entry.path);
                          return (
                            <li
                              key={entry.path}
                              className={`flex items-center justify-between gap-2 px-3 py-2 text-xs ${
                                markedDeleted ? 'bg-rp-danger/5 text-rp-text-muted' : 'text-rp-text'
                              }`}
                            >
                              <div className="flex min-w-0 items-center gap-2">
                                <FileText className="h-3.5 w-3.5 shrink-0 text-rp-text-muted" />
                                <span
                                  className={`truncate ${markedDeleted ? 'line-through opacity-70' : 'font-medium'}`}
                                  title={entry.path}
                                >
                                  {entry.path}
                                </span>
                                <span className="shrink-0 text-[11px] text-rp-text-muted">
                                  {formatAttachmentSize(entry.sizeBytes)}
                                </span>
                                {markedDeleted && (
                                  <Badge tone="danger" size="sm" icon={false}>
                                    {tr('Sẽ xóa')}
                                  </Badge>
                                )}
                              </div>
                              {markedDeleted ? (
                                <Button
                                  type="button"
                                  size="xs"
                                  variant="ghost"
                                  icon={RotateCcw}
                                  onClick={() => handleRestoreOldEntry(entry.path)}
                                >
                                  {tr('Khôi phục')}
                                </Button>
                              ) : (
                                <Button
                                  type="button"
                                  size="xs"
                                  variant="ghost"
                                  icon={Trash2}
                                  onClick={() => handleRemoveOldEntry(entry)}
                                >
                                  {tr('Xóa')}
                                </Button>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                )}

                <div className="space-y-2 border-t border-rp-line/70 pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-rp-text">
                      {tr('Thêm nội dung mới vào tệp ZIP')}
                    </span>
                    <input
                      ref={addFilesInputRef}
                      type="file"
                      multiple
                      className="hidden"
                      onChange={handleAddNewFiles}
                    />
                    <Button
                      type="button"
                      size="xs"
                      variant="secondary"
                      icon={FilePlus2}
                      onClick={() => addFilesInputRef.current?.click()}
                    >
                      {tr('Chọn tệp thêm vào ZIP')}
                    </Button>
                  </div>

                  {addedFiles.length > 0 && (
                    <ul className="divide-y divide-rp-line/70 rounded-lg border border-rp-success/40 bg-rp-surface">
                      {addedFiles.map((added) => (
                        <li key={added.name} className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs">
                          <div className="flex min-w-0 items-center gap-2">
                            <FilePlus2 className="h-3.5 w-3.5 shrink-0 text-rp-success" />
                            <span className="truncate font-medium text-rp-text" title={added.name}>
                              {added.name}
                            </span>
                            <span className="shrink-0 text-[11px] text-rp-text-muted">
                              {formatAttachmentSize(added.size)}
                            </span>
                            <Badge tone="success" size="sm" icon={false}>
                              {tr('Mới thêm')}
                            </Badge>
                          </div>
                          <button
                            type="button"
                            className="rounded p-1 text-rp-text-muted hover:bg-rp-bg-2 hover:text-rp-danger"
                            aria-label={tr('Bỏ tệp mới')}
                            onClick={() => handleUnqueueAddedFile(added.name)}
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        <Field
          label={isEdit ? tr('Hoặc thay toàn bộ bằng tệp ZIP mới (tùy chọn)') : tr('Tệp ZIP tài liệu bài học')}
          required={!isEdit}
          error={fileError}
          hint={tr('ZIP tối đa 25 MB, 500 tệp và 250 MB sau giải nén.')}
        >
          <Input
            ref={replaceZipInputRef}
            type="file"
            accept=".zip,application/zip"
            disabled={noAvailableLevels}
            onChange={handleFileChange}
          />
          {file && (
            <div className="mt-1.5 flex items-center justify-between text-xs text-rp-text-2">
              <span>
                {file.name} · {formatAttachmentSize(file.size)}
              </span>
              {isEdit && (
                <button
                  type="button"
                  className="font-medium text-rp-danger hover:underline"
                  onClick={() => {
                    setFile(null);
                    if (replaceZipInputRef.current) replaceZipInputRef.current.value = '';
                  }}
                >
                  {tr('Bỏ chọn tệp ZIP thay thế')}
                </button>
              )}
            </div>
          )}
        </Field>

        <Checkbox
          checked={isDefaultForTrack}
          disabled={noAvailableLevels}
          onChange={(e) => setIsDefaultForTrack(e.target.checked)}
          label={tr('Đặt làm bộ ZIP mặc định tự động gán cho các lớp cùng chứng chỉ & cấp độ')}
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
        .filter((item) => item && item.code)
        .map((item) => ({
          code: String(item.code || '').trim(),
          certificateType: String(item.certificateType || '').trim(),
        }));
    },
    staleTime: 60_000,
  });

  const levelOptions = useMemo(() => {
    const raw = catalogQuery.data || [];
    return raw.length > 0
      ? raw
      : ['N5', 'N4', 'N3', 'N2'].map((code) => ({ code, certificateType: 'JLPT' }));
  }, [catalogQuery.data]);

  const levelLabelMap = useMemo(() => {
    const map = new Map();
    for (const item of levelOptions) {
      map.set(item.code.toUpperCase(), item.certificateType ? `${item.certificateType} ${item.code}` : item.code);
    }
    return map;
  }, [levelOptions]);

  const packsQuery = useQuery({
    queryKey: ['admin-preparation-material-packs'],
    queryFn: () => listPreparationMaterialPacks(),
    staleTime: 30_000,
  });

  const allPacks = useMemo(() => packsQuery.data || [], [packsQuery.data]);

  const dynamicFocusOptions = useMemo(() => {
    const map = new Map();
    for (const group of groupLevelsByCertificate(levelOptions)) {
      const key = group.certificate.toLowerCase();
      if (!map.has(key)) {
        map.set(key, { value: group.certificate, label: formatCohortSkillFocus(group.certificate, tr) });
      }
    }
    for (const pack of allPacks) {
      const raw = String(pack.skillFocus || '').trim();
      if (!raw) continue;
      const lower = raw.toLowerCase();
      if (lower === 'jlpt' || lower === 'general' || lower === 'kanken' || lower === 'writing' || lower === 'jsst' || lower === 'speaking') {
        continue;
      }
      if (!map.has(lower)) {
        map.set(lower, { value: raw, label: formatCohortSkillFocus(raw, tr) });
      }
    }
    return [{ value: 'ALL', label: tr('Tất cả chứng chỉ') }, ...map.values()];
  }, [levelOptions, allPacks, tr]);

  const visiblePacks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allPacks.filter((pack) => {
      if (levelFilter !== 'ANY' && String(pack.level || '').toUpperCase() !== levelFilter.toUpperCase()) return false;
      if (focusFilter !== 'ALL') {
        const packLower = String(pack.skillFocus || '').trim().toLowerCase();
        const filterLower = focusFilter.toLowerCase();
        const matchesDirect = packLower === filterLower;
        const matchesNormalized = PRESET_FOCUS_VALUES.has(focusFilter)
          && normalizeCohortSkillFocus(pack.skillFocus) === focusFilter;
        if (!matchesDirect && !matchesNormalized) return false;
      }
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
          description={tr('Tạo, đặt tên và quản lý tự do các bộ tài liệu ZIP bài học (JLPT, Kanken, JSST, hoặc chủ đề riêng). Bộ ZIP được đặt mặc định sẽ tự động dùng cho các lớp cùng cấp độ và trọng tâm.')}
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
              label={tr('Chứng chỉ')}
              value={focusFilter}
              onChange={(val) => {
                const nextFocus = val || 'ALL';
                setFocusFilter(nextFocus);
                if (nextFocus !== 'ALL' && levelFilter !== 'ANY') {
                  const picked = levelOptions.find((item) => item.code.toUpperCase() === levelFilter.toUpperCase());
                  const pickedCert = picked ? (picked.certificateType || inferCohortFocusFromLevelItem(picked)) : '';
                  if (pickedCert.toLowerCase() !== nextFocus.toLowerCase()) {
                    setLevelFilter('ANY');
                  }
                }
              }}
              options={dynamicFocusOptions}
            />
            <CustomSelect
              fitContent
              size="md"
              label={tr('Cấp độ')}
              value={levelFilter}
              onChange={setLevelFilter}
              options={[
                { value: 'ANY', label: tr('Tất cả cấp độ') },
                ...(focusFilter === 'ALL'
                  ? levelOptions
                  : levelOptions.filter((item) => {
                    const cert = item.certificateType || inferCohortFocusFromLevelItem(item);
                    return cert.toLowerCase() === focusFilter.toLowerCase();
                  })
                ).map((item) => ({
                  value: item.code,
                  label: item.certificateType ? `${item.certificateType} ${item.code}` : item.code,
                })),
              ]}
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
                  ? tr('Bấm "Thêm bộ tài liệu ZIP" để tải lên giáo trình JLPT, Kanken, JSST hoặc chủ đề riêng.')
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
                        {pack.level === 'ALL' ? tr('Dùng chung') : (levelLabelMap.get(String(pack.level || '').toUpperCase()) || pack.level)}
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
            existingPacks={allPacks}
            onDownload={handleDownload}
            onClose={() => setModalOpen(false)}
            onSaved={async () => {
              await queryClient.invalidateQueries({ queryKey: ['admin-preparation-material-packs'] });
              if (editingPack?.id) {
                await queryClient.invalidateQueries({ queryKey: ['admin-preparation-pack-entries', editingPack.id] });
              }
            }}
          />
        )}
      </AdminWorkspace>
    </AdminShell>
  );
}
