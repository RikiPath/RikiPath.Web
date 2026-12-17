import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Eye, EyeOff, Plus, RotateCcw, X } from 'lucide-react';
import {
  Badge,
  Button,
  Checkbox,
  ContextualEmptyState,
  ContextualErrorState,
  CustomSelect,
  IconButton,
  Modal,
  RichQuestionText,
  SakuraLoader,
  SearchInput,
  cx,
} from '@/components/ui';
import { AdminStatusBadge } from '@/features/admin/components/AdminPrimitives.jsx';
import {
  getQuestionBankDetailV2,
  searchQuestionBankV2,
} from '@/features/content-author/api/contentAuthoringV2Api.js';
import {
  formatDisplayTitle,
  formatSkillLabel,
  formatTemplateKindLabel,
  getAuthorStatusMeta,
} from '@/features/content-author/utils/authorStatus.js';
import { useLocale } from '@/locales/locale.js';

const QUESTION_TYPE_OPTIONS = [
  { value: 'ALL', label: 'Tất cả dạng câu hỏi' },
  { value: 'SingleChoice', label: 'Trắc nghiệm 1 đáp án' },
  { value: 'MultipleChoice', label: 'Trắc nghiệm nhiều đáp án' },
  { value: 'FillBlank', label: 'Điền vào chỗ trống' },
  { value: 'Ordering', label: 'Sắp xếp thứ tự câu' },
  { value: 'VisualMultipleChoice', label: 'Trắc nghiệm hình ảnh' },
];

function normalizeQuestionFingerprint(q) {
  const text = String(q?.questionText || '').trim().replace(/\s+/g, ' ').toLowerCase();
  const lvl = String(q?.certificateLevelCode || '').trim().toUpperCase();
  return text ? `${lvl}::${text}` : '';
}

export default function QuestionBankPickerModal({
  open,
  onClose,
  sectionLabel = '',
  defaultLevelId = null,
  defaultSkillId = null,
  existingQuestions = [],
  levels = [],
  skills = [],
  onConfirmAdd,
}) {
  const { tr, trf } = useLocale();

  const [keyword, setKeyword] = useState('');
  const [debouncedKeyword, setDebouncedKeyword] = useState('');
  const [levelFilter, setLevelFilter] = useState(() => (defaultLevelId ? String(defaultLevelId) : 'ALL'));
  const [skillFilter, setSkillFilter] = useState(() => (defaultSkillId ? String(defaultSkillId) : 'ALL'));
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [selectedMap, setSelectedMap] = useState(() => new Map());
  const [expandedId, setExpandedId] = useState(null);
  const [detailCache, setDetailCache] = useState(() => ({}));
  const [loadingDetailId, setLoadingDetailId] = useState(null);

  // Sync context-aware defaults whenever the picker opens for a section (React-recommended render-time state sync).
  const pickerSessionKey = open ? `${defaultLevelId || ''}|${defaultSkillId || ''}|${sectionLabel}` : '';
  const [lastSessionKey, setLastSessionKey] = useState(pickerSessionKey);
  if (pickerSessionKey !== lastSessionKey) {
    setLastSessionKey(pickerSessionKey);
    if (open) {
      setKeyword('');
      setDebouncedKeyword('');
      setLevelFilter(defaultLevelId ? String(defaultLevelId) : 'ALL');
      setSkillFilter(defaultSkillId ? String(defaultSkillId) : 'ALL');
      setTypeFilter('ALL');
      setSelectedMap(new Map());
      setExpandedId(null);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedKeyword(keyword.trim()), 220);
    return () => window.clearTimeout(timer);
  }, [keyword]);

  const bankQuery = useQuery({
    queryKey: ['exam-bank-picker', open, levelFilter, skillFilter, typeFilter, debouncedKeyword],
    queryFn: () =>
      searchQuestionBankV2({
        certificateLevelId: levelFilter !== 'ALL' ? Number(levelFilter) : undefined,
        languageSkillId: skillFilter !== 'ALL' ? Number(skillFilter) : undefined,
        questionType: typeFilter !== 'ALL' ? typeFilter : undefined,
        keyword: debouncedKeyword || undefined,
        page: 1,
        pageSize: 60,
      }),
    enabled: Boolean(open),
    placeholderData: (prev) => prev,
  });

  const existingKeys = useMemo(() => {
    const ids = new Set();
    const fingerprints = new Set();
    (existingQuestions || []).forEach((slot) => {
      if (slot?.questionBankItemId) ids.add(Number(slot.questionBankItemId));
      const iq = slot?.inlineQuestion;
      if (iq?.sourceQuestionId) ids.add(Number(iq.sourceQuestionId));
      if (iq?.id) ids.add(Number(iq.id));
      const fp = normalizeQuestionFingerprint(iq);
      if (fp) fingerprints.add(fp);
    });
    return { ids, fingerprints };
  }, [existingQuestions]);

  const items = useMemo(() => bankQuery.data?.items || [], [bankQuery.data]);

  const isQuestionInSection = (q) => {
    if (!q) return false;
    if (q.id && existingKeys.ids.has(Number(q.id))) return true;
    const fp = normalizeQuestionFingerprint(q);
    return Boolean(fp && existingKeys.fingerprints.has(fp));
  };

  const selectableItems = useMemo(
    () => items.filter((q) => !isQuestionInSection(q)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, existingKeys],
  );

  const selectedCount = selectedMap.size;
  const allVisibleSelected =
    selectableItems.length > 0 && selectableItems.every((q) => selectedMap.has(q.id));

  const toggleSelect = (q) => {
    if (isQuestionInSection(q)) return;
    setSelectedMap((prev) => {
      const next = new Map(prev);
      if (next.has(q.id)) next.delete(q.id);
      else next.set(q.id, q);
      return next;
    });
  };

  const selectAllVisible = () => {
    setSelectedMap((prev) => {
      const next = new Map(prev);
      selectableItems.forEach((q) => next.set(q.id, q));
      return next;
    });
  };

  const deselectAllVisible = () => {
    setSelectedMap((prev) => {
      const next = new Map(prev);
      selectableItems.forEach((q) => next.delete(q.id));
      return next;
    });
  };

  const clearAllSelections = () => setSelectedMap(new Map());

  const handleTogglePreview = async (q) => {
    if (expandedId === q.id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(q.id);
    if ((q.options && q.options.length > 0) || detailCache[q.id]) return;
    setLoadingDetailId(q.id);
    try {
      const full = await getQuestionBankDetailV2(q.id);
      if (full) {
        setDetailCache((prev) => ({ ...prev, [q.id]: full }));
      }
    } catch {
      // Inline preview gracefully falls back to summary data already present on the item.
    } finally {
      setLoadingDetailId((cur) => (cur === q.id ? null : cur));
    }
  };

  const hasActiveFilters =
    levelFilter !== 'ALL' || skillFilter !== 'ALL' || typeFilter !== 'ALL' || keyword.trim() !== '';

  const levelOptions = useMemo(
    () => [
      { value: 'ALL', label: tr('Tất cả cấp độ') },
      ...levels.map((lv) => ({ value: String(lv.id), label: lv.code || lv.name })),
    ],
    [levels, tr],
  );

  const skillOptions = useMemo(
    () => [
      { value: 'ALL', label: tr('Tất cả kỹ năng') },
      ...skills.map((sk) => ({ value: String(sk.id), label: formatSkillLabel(sk.name, tr) })),
    ],
    [skills, tr],
  );

  const typeOptions = useMemo(
    () => QUESTION_TYPE_OPTIONS.map((opt) => ({ value: opt.value, label: tr(opt.label) })),
    [tr],
  );

  const activeFilterPills = useMemo(() => {
    const pills = [];
    if (levelFilter !== 'ALL') {
      const found = levels.find((l) => String(l.id) === levelFilter);
      pills.push({
        key: 'level',
        label: `${tr('Cấp độ')}: ${found?.code || found?.name || levelFilter}`,
        onRemove: () => setLevelFilter('ALL'),
      });
    }
    if (skillFilter !== 'ALL') {
      const found = skills.find((s) => String(s.id) === skillFilter);
      pills.push({
        key: 'skill',
        label: `${tr('Kỹ năng')}: ${formatSkillLabel(found?.name, tr)}`,
        onRemove: () => setSkillFilter('ALL'),
      });
    }
    if (typeFilter !== 'ALL') {
      const found = QUESTION_TYPE_OPTIONS.find((t) => t.value === typeFilter);
      pills.push({
        key: 'type',
        label: `${tr('Dạng')}: ${tr(found?.label || typeFilter)}`,
        onRemove: () => setTypeFilter('ALL'),
      });
    }
    return pills;
  }, [levelFilter, levels, skillFilter, skills, tr, typeFilter]);

  const handleConfirm = async () => {
    if (selectedCount === 0) return;
    const rawChosen = Array.from(selectedMap.values());
    const hydrated = await Promise.all(
      rawChosen.map(async (q) => {
        const cached = detailCache[q.id] || q;
        const needsDetail =
          !String(cached?.questionText || '').trim() ||
          ((cached?.questionType === 'SingleChoice' || cached?.questionType === 'MultipleChoice') &&
            (!Array.isArray(cached?.options) || cached.options.length === 0));
        if (!needsDetail || !q?.id) return cached;
        try {
          const full = await getQuestionBankDetailV2(q.id);
          if (full) {
            setDetailCache((prev) => ({ ...prev, [q.id]: full }));
            return full;
          }
        } catch {
          // Giữ lại dữ liệu hiện có nếu không tải thêm được chi tiết.
        }
        return cached;
      }),
    );
    onConfirmAdd?.(hydrated);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      variant="list"
      title={tr('Chọn câu hỏi từ Ngân hàng')}
      description={
        sectionLabel
          ? trf('Chọn nhiều câu hỏi để thêm nhanh vào {0}.', { 0: sectionLabel })
          : tr('Chọn nhiều câu hỏi có sẵn để sao chép vào phần thi.')
      }
      subheader={
        <div className="space-y-2.5">
          <div className="grid gap-2 sm:grid-cols-12">
            <div className="sm:col-span-5">
              <SearchInput
                size="sm"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                onClear={() => setKeyword('')}
                placeholder={tr('Tìm câu hỏi theo nội dung, chủ đề…')}
                aria-label={tr('Tìm câu hỏi theo nội dung, chủ đề…')}
              />
            </div>
            <div className="sm:col-span-2">
              <CustomSelect
                size="sm"
                value={levelFilter}
                onChange={setLevelFilter}
                options={levelOptions}
                aria-label={tr('Lọc theo cấp độ')}
              />
            </div>
            <div className="sm:col-span-2">
              <CustomSelect
                size="sm"
                value={skillFilter}
                onChange={setSkillFilter}
                options={skillOptions}
                aria-label={tr('Lọc theo kỹ năng')}
              />
            </div>
            <div className="sm:col-span-3">
              <CustomSelect
                size="sm"
                value={typeFilter}
                onChange={setTypeFilter}
                options={typeOptions}
                aria-label={tr('Lọc theo dạng câu hỏi')}
              />
            </div>
          </div>

          {activeFilterPills.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11.5px] font-medium text-rp-text-muted">{tr('Đang lọc')}:</span>
              {activeFilterPills.map((pill) => (
                <span
                  key={pill.key}
                  className="inline-flex items-center gap-1 rounded-full border border-rp-brand-border/70 bg-rp-brand-tint/60 px-2.5 py-0.5 text-[11.5px] font-medium text-rp-brand-strong"
                >
                  <span>{pill.label}</span>
                  <button
                    type="button"
                    onClick={pill.onRemove}
                    aria-label={trf('Bỏ bộ lọc {0}', { 0: pill.label })}
                    className="rounded-full p-0.5 transition-colors hover:bg-rp-brand/15"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                </span>
              ))}
              <button
                type="button"
                onClick={() => {
                  setLevelFilter('ALL');
                  setSkillFilter('ALL');
                  setTypeFilter('ALL');
                  setKeyword('');
                }}
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11.5px] font-medium text-rp-text-muted transition-colors hover:text-rp-brand-strong"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                {tr('Xóa bộ lọc')}
              </button>
            </div>
          )}
        </div>
      }
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className={cx('font-semibold tabular-nums', selectedCount > 0 ? 'text-rp-brand-strong' : 'text-rp-text-muted')}>
              {trf('Đã chọn {0} câu hỏi', { 0: selectedCount })}
            </span>
            {selectedCount > 0 && (
              <button
                type="button"
                onClick={clearAllSelections}
                className="rp-underline text-xs font-medium text-rp-text-muted transition-colors hover:text-rp-brand-strong"
              >
                {tr('Bỏ chọn hết')}
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>
              {tr('Hủy')}
            </Button>
            <Button
              type="button"
              variant="primary"
              icon={Plus}
              disabled={selectedCount === 0}
              onClick={handleConfirm}
            >
              {selectedCount > 0
                ? trf('Thêm {0} câu vào phần thi', { 0: selectedCount })
                : tr('Thêm vào phần thi')}
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-3">
        {!bankQuery.isPending && !bankQuery.isError && items.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-rp-text-muted">
            <span className="tabular-nums">
              {trf('Hiển thị {0} câu hỏi', { 0: items.length })}
              {selectableItems.length < items.length
                ? ` · ${trf('{0} câu đã có trong phần thi', { 0: items.length - selectableItems.length })}`
                : ''}
            </span>
            {selectableItems.length > 0 && (
              <div className="flex items-center gap-2">
                {!allVisibleSelected ? (
                  <Button type="button" size="xs" variant="ghost" onClick={selectAllVisible}>
                    {tr('Chọn tất cả đang hiển thị')}
                  </Button>
                ) : (
                  <Button type="button" size="xs" variant="ghost" onClick={deselectAllVisible}>
                    {tr('Bỏ chọn')}
                  </Button>
                )}
              </div>
            )}
          </div>
        )}

        {bankQuery.isPending ? (
          <SakuraLoader variant="section" context="lesson" delay={120} />
        ) : bankQuery.isError ? (
          <ContextualErrorState compact error={bankQuery.error} onRetry={() => bankQuery.refetch()} />
        ) : items.length === 0 ? (
          <ContextualEmptyState
            variant="search"
            title={tr('Không tìm thấy câu hỏi phù hợp')}
            description={
              hasActiveFilters
                ? tr('Thử gỡ bớt bộ lọc kỹ năng/cấp độ để tìm câu hỏi chéo hoặc soạn câu hỏi mới.')
                : tr('Chưa có câu hỏi trong ngân hàng. Bạn có thể soạn câu hỏi mới trực tiếp vào phần thi.')
            }
            action={
              hasActiveFilters ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setLevelFilter('ALL');
                    setSkillFilter('ALL');
                    setTypeFilter('ALL');
                    setKeyword('');
                  }}
                >
                  {tr('Xóa bộ lọc')}
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="space-y-2">
            {items.map((q) => {
              const alreadyInSection = isQuestionInSection(q);
              const isSelected = selectedMap.has(q.id);
              const isExpanded = expandedId === q.id;
              const statusMeta = getAuthorStatusMeta(q.publishStatus);
              const resolvedDetail = detailCache[q.id] || q;
              const options = resolvedDetail?.options || [];

              return (
                <div
                  key={q.id}
                  onClick={() => !alreadyInSection && toggleSelect(q)}
                  className={cx(
                    'rounded-xl border px-3.5 py-3 transition-colors duration-150',
                    alreadyInSection
                      ? 'cursor-not-allowed border-rp-line bg-rp-bg-2/60 opacity-75'
                      : isSelected
                        ? 'cursor-pointer border-[#E8799B] bg-[#FDF2F6] dark:border-rp-brand-border dark:bg-rp-brand-tint/20'
                        : 'cursor-pointer border-rp-line bg-rp-surface hover:border-rp-brand-border/70 hover:bg-rp-bg-2/40',
                  )}
                >
                  <div className="flex items-start gap-3">
                    <span
                      className="pt-0.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Checkbox
                        checked={isSelected}
                        disabled={alreadyInSection}
                        onChange={() => toggleSelect(q)}
                        aria-label={formatDisplayTitle(q.questionText, tr)}
                      />
                    </span>

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {q.certificateLevelCode && (
                          <Badge tone="neutral" size="sm" icon={false}>{q.certificateLevelCode}</Badge>
                        )}
                        {q.skillName && (
                          <Badge tone="info" size="sm" icon={false}>{formatSkillLabel(q.skillName, tr)}</Badge>
                        )}
                        {(q.templateKind || q.questionType) && (
                          <Badge tone="brand" size="sm" icon={false}>
                            {formatTemplateKindLabel(q.templateKind || q.questionType, tr)}
                          </Badge>
                        )}
                        <AdminStatusBadge tone={statusMeta.tone} label={tr(statusMeta.label)} />
                        {alreadyInSection && (
                          <Badge tone="neutral" size="sm" icon={false}>
                            {tr('Đã có trong phần thi')}
                          </Badge>
                        )}
                      </div>
                      <p className="rp-jp text-sm font-medium leading-relaxed text-rp-text">
                        <RichQuestionText text={formatDisplayTitle(q.questionText, tr)} />
                      </p>
                    </div>

                    <div
                      className="shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <IconButton
                        icon={isExpanded ? EyeOff : Eye}
                        size="xs"
                        variant={isExpanded ? 'secondary' : 'ghost'}
                        label={isExpanded ? tr('Ẩn xem nhanh') : tr('Xem nhanh đáp án')}
                        onClick={() => void handleTogglePreview(q)}
                      />
                    </div>
                  </div>

                  {isExpanded && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="mt-3 space-y-2 border-t border-rp-line/80 pt-3 pl-7 text-xs"
                    >
                      {loadingDetailId === q.id ? (
                        <p className="text-rp-text-muted">{tr('Đang tải đáp án…')}</p>
                      ) : (
                        <>
                          {resolvedDetail?.passage?.passageText && (
                            <div className="rounded-lg border border-rp-line/80 bg-rp-bg-2/60 p-2.5 text-rp-text-2">
                              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-rp-text-muted">
                                {resolvedDetail.passage.title || tr('Đoạn văn liên kết')}
                              </p>
                              <p className="rp-jp line-clamp-3 whitespace-pre-wrap">{resolvedDetail.passage.passageText}</p>
                            </div>
                          )}

                          {options.length > 0 && (
                            <div className="grid gap-1.5 sm:grid-cols-2">
                              {options.map((opt, oIdx) => (
                                <div
                                  key={oIdx}
                                  className={cx(
                                    'flex items-center gap-2 rounded-lg border px-2.5 py-1.5',
                                    opt.isCorrect
                                      ? 'border-rp-success-line bg-rp-success-bg font-semibold text-rp-success'
                                      : 'border-rp-line bg-rp-surface text-rp-text-2',
                                  )}
                                >
                                  <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-current/25 text-[11px] font-bold">
                                    {String.fromCharCode(65 + oIdx)}
                                  </span>
                                  <RichQuestionText as="span" text={opt.optionText || '—'} className="rp-jp min-w-0 flex-1" />
                                  {opt.isCorrect && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                                </div>
                              ))}
                            </div>
                          )}

                          {resolvedDetail?.skillMetadata?.acceptedAnswers?.filter(Boolean).length > 0 && (
                            <p className="rounded-lg border border-rp-success-line bg-rp-success-bg px-2.5 py-1.5 text-rp-success">
                              <strong>{tr('Đáp án')}:</strong> {resolvedDetail.skillMetadata.acceptedAnswers.filter(Boolean).join(' · ')}
                            </p>
                          )}

                          {resolvedDetail?.skillMetadata?.orderingAnswer?.filter(Boolean).length > 0 && (
                            <p className="rounded-lg border border-rp-success-line bg-rp-success-bg px-2.5 py-1.5 text-rp-success">
                              <strong>{tr('Thứ tự đúng')}:</strong> {resolvedDetail.skillMetadata.orderingAnswer.join(' / ')}
                            </p>
                          )}

                          {resolvedDetail?.explanation && (
                            <p className="text-rp-text-2">
                              <strong className="text-rp-brand-strong">{tr('Giải thích')}:</strong>{' '}
                              <RichQuestionText as="span" text={resolvedDetail.explanation} />
                            </p>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
}
