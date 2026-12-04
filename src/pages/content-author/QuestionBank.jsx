import { useEffect, useId, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  BookOpen,
  CheckCircle2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  MessageSquareWarning,
  Plus,
  Search,
  Send,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { ContentAuthorShell } from '@/layouts';
import {
  ActionMenu,
  ActiveFilterBar,
  Badge,
  Banner,
  Button,
  Checkbox,
  ContextualEmptyState,
  CustomSelect,
  DataRefreshBoundary,
  FilterChip,
  FilterPopover,
  FilterPopoverSection,
  Modal,
  OverlayCard,
  RichQuestionText,
  RowActions,
  UnifiedToolbar,
  confirmAction,
  notify,
} from '@/components/ui';
import { AdminDataTable, AdminStatusBadge, AdminWorkspace } from '@/features/admin/components/AdminPrimitives.jsx';
import {
  exportQuestionBankFile,
  saveAndSubmitExamV2,
  searchQuestionBankV2,
  triggerBlobDownload,
} from '@/features/content-author/api/contentAuthoringV2Api.js';
import SkillQuestionEditor from '@/features/content-author/components/SkillQuestionEditor.jsx';
import { useAuthorLookups } from '@/features/content-author/hooks/useAuthorLookups.js';
import { createBlankCanonicalQuestion } from '@/features/content-author/utils/canonicalQuestionTemplates.js';
import { buildStandalonePracticeSetPayload } from '@/features/content-author/utils/standaloneExamSubmit.js';
import {
  PRIMARY_AUTHOR_STATUS_OPTIONS,
  formatDisplayTitle,
  formatSkillLabel,
  formatSourceTypeLabel,
  formatTemplateKindLabel,
  getAuthorStatusMeta,
  isAuthorNeedsRevisionStatus,
  matchesAuthorStatusFilter,
} from '@/features/content-author/utils/authorStatus.js';
import { invalidateSidebarCounters } from '@/features/sidebar-counters/api/sidebarCountersApi.js';
import { useLocale } from '@/locales/locale.js';

const QUESTION_TYPE_OPTIONS = [
  'SingleChoice',
  'MultipleChoice',
  'FillBlank',
  'Ordering',
  'VisualMultipleChoice',
  'TrueFalse',
  'Listening',
];

const SOURCE_TYPE_FILTER_OPTIONS = [
  'Manual',
  'AiAssisted',
  'Excel',
  'Json',
  'Pdf',
];

function resolveQuestionExamRoute(row) {
  const examId = row?.mockTestId;
  if (!examId) return null;
  const kind = String(row?.mockTestExamKind || '').toLowerCase();
  const basePath = kind.includes('practice') ? '/practice-builder' : '/exam-builder';
  return `${basePath}?editId=${encodeURIComponent(examId)}`;
}

export default function QuestionBank() {
  const { tr } = useLocale();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const createFormId = useId();

  const [keyword, setKeyword] = useState('');
  const [debouncedKeyword, setDebouncedKeyword] = useState('');
  const [levelId, setLevelId] = useState('ALL');
  const [skillId, setSkillId] = useState('ALL');
  const [questionType, setQuestionType] = useState('ALL');
  const [publishStatus, setPublishStatus] = useState('ALL');
  const [sourceType, setSourceType] = useState('ALL');
  const [onlyMine, setOnlyMine] = useState(false);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [selectedQuestion, setSelectedQuestion] = useState(null);
  const [createQuestion, setCreateQuestion] = useState(null);
  const [createDirty, setCreateDirty] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedKeyword(keyword.trim()), 250);
    return () => clearTimeout(timer);
  }, [keyword]);

  const { levels, skills, sectionsForLevel } = useAuthorLookups();

  const serverPublishStatus =
    publishStatus === 'ALL'
      ? undefined
      : publishStatus === 'Approved'
        ? 'Published'
        : publishStatus;

  const bankQuery = useQuery({
    queryKey: [
      'question-bank-v2',
      debouncedKeyword,
      levelId,
      skillId,
      questionType,
      publishStatus,
      sourceType,
      onlyMine,
      includeArchived,
      page,
      pageSize,
    ],
    queryFn: () =>
      searchQuestionBankV2({
        keyword: debouncedKeyword || undefined,
        certificateLevelId: levelId !== 'ALL' ? Number(levelId) : undefined,
        languageSkillId: skillId !== 'ALL' ? Number(skillId) : undefined,
        questionType: questionType !== 'ALL' ? questionType : undefined,
        publishStatus: serverPublishStatus,
        sourceType: sourceType !== 'ALL' ? sourceType : undefined,
        onlyMine,
        includeArchived,
        page,
        pageSize,
      }),
    placeholderData: (prev) => prev,
  });

  const createSubmitMutation = useMutation({
    mutationFn: async (editorResult) => {
      const payload = buildStandalonePracticeSetPayload({
        mode: editorResult.mode,
        question: editorResult.question,
        group: editorResult.group,
        levels,
        skills,
        sectionsForLevel,
        defaultTitle: tr('Câu hỏi mới'),
      });
      return saveAndSubmitExamV2(payload);
    },
    onSuccess: async () => {
      setCreateDirty(false);
      setCreateQuestion(null);
      notify.success(tr('Đã gửi câu hỏi để Quản trị viên xét duyệt.'), '', { key: 'qb-create-submit-ok' });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['question-bank-v2'] }),
        queryClient.invalidateQueries({ queryKey: ['passages-v2'] }),
        queryClient.invalidateQueries({ queryKey: ['author-exams-v2'] }),
        queryClient.invalidateQueries({ queryKey: ['content-approvals-mine'] }),
        invalidateSidebarCounters(queryClient),
      ]);
    },
    onError: (err) => notify.apiError(err, tr('Không thể gửi duyệt câu hỏi lúc này')),
  });

  const rows = useMemo(() => bankQuery.data?.items || [], [bankQuery.data]);
  const hasLegacyDrafts = useMemo(
    () => rows.some((item) => matchesAuthorStatusFilter(item.publishStatus, 'Draft')),
    [rows],
  );
  const totalCount = bankQuery.data?.totalCount ?? rows.length;

  const statusFilterOptions = useMemo(() => {
    const base = PRIMARY_AUTHOR_STATUS_OPTIONS.map((opt) => ({ value: opt.value, label: tr(opt.label) }));
    if (hasLegacyDrafts) {
      base.push({ value: 'Draft', label: tr('Chưa gửi duyệt') });
    }
    return base;
  }, [hasLegacyDrafts, tr]);

  const activeAdvancedFilterCount = useMemo(() => {
    let count = 0;
    if (levelId !== 'ALL') count += 1;
    if (skillId !== 'ALL') count += 1;
    if (questionType !== 'ALL') count += 1;
    if (publishStatus !== 'ALL') count += 1;
    if (sourceType !== 'ALL') count += 1;
    if (onlyMine) count += 1;
    if (includeArchived) count += 1;
    return count;
  }, [includeArchived, levelId, onlyMine, publishStatus, questionType, skillId, sourceType]);

  const hasFilters = keyword.trim() !== '' || activeAdvancedFilterCount > 0;

  const resetFilters = () => {
    setKeyword('');
    setDebouncedKeyword('');
    setLevelId('ALL');
    setSkillId('ALL');
    setQuestionType('ALL');
    setPublishStatus('ALL');
    setSourceType('ALL');
    setOnlyMine(false);
    setIncludeArchived(false);
    setPage(1);
  };

  const openCreateModal = () => {
    const defaultLvlCode =
      (levelId !== 'ALL' ? levels.find((l) => String(l.id) === String(levelId))?.code : null) ||
      levels[0]?.code ||
      'N4';
    const selectedSkillObj = skillId !== 'ALL' ? skills.find((s) => String(s.id) === String(skillId)) : null;
    const initialSkill =
      selectedSkillObj && !/reading|listening|đọc|nghe/i.test(selectedSkillObj.name)
        ? selectedSkillObj.name
        : 'Vocabulary';
    setCreateDirty(false);
    setCreateQuestion(createBlankCanonicalQuestion(initialSkill, defaultLvlCode));
  };

  const closeCreateModal = async () => {
    if (createSubmitMutation.isPending) return false;
    if (createDirty) {
      const ok = await confirmAction({
        title: 'Bỏ thay đổi chưa gửi?',
        description: 'Nội dung câu hỏi bạn đang biên soạn chưa được gửi duyệt.',
        confirmLabel: 'Bỏ thay đổi',
        cancelLabel: 'Tiếp tục chỉnh sửa',
        tone: 'brand',
      });
      if (!ok) return false;
    }
    setCreateDirty(false);
    setCreateQuestion(null);
    return true;
  };

  async function handleExportBank(format) {
    try {
      const { blob, fileName } = await exportQuestionBankFile(
        {
          certificateLevelId: levelId !== 'ALL' ? Number(levelId) : undefined,
          languageSkillId: skillId !== 'ALL' ? Number(skillId) : undefined,
          questionType: questionType !== 'ALL' ? questionType : undefined,
          keyword: debouncedKeyword || undefined,
        },
        format,
        true,
      );
      triggerBlobDownload(blob, fileName);
      notify.success(tr('Đã xuất ngân hàng câu hỏi.'), '', { key: 'qb-export-ok' });
    } catch (err) {
      notify.apiError(err, tr('Không xuất được ngân hàng câu hỏi'), { key: 'qb-export-err' });
    }
  }

  const activeFilterChips = useMemo(() => {
    const chips = [];
    if (keyword.trim()) {
      chips.push({
        key: 'keyword',
        icon: Search,
        label: keyword.trim(),
        onClear: () => {
          setKeyword('');
          setDebouncedKeyword('');
          setPage(1);
        },
      });
    }
    if (levelId !== 'ALL') {
      const lvl = levels.find((item) => String(item.id) === String(levelId));
      chips.push({
        key: 'level',
        label: `${tr('Cấp độ')}: ${lvl?.code || levelId}`,
        onClear: () => {
          setLevelId('ALL');
          setPage(1);
        },
      });
    }
    if (skillId !== 'ALL') {
      const sk = skills.find((item) => String(item.id) === String(skillId));
      chips.push({
        key: 'skill',
        label: `${tr('Kỹ năng')}: ${formatSkillLabel(sk?.name, tr)}`,
        onClear: () => {
          setSkillId('ALL');
          setPage(1);
        },
      });
    }
    if (questionType !== 'ALL') {
      chips.push({
        key: 'questionType',
        label: `${tr('Dạng câu')}: ${formatTemplateKindLabel(questionType, tr)}`,
        onClear: () => {
          setQuestionType('ALL');
          setPage(1);
        },
      });
    }
    if (publishStatus !== 'ALL') {
      const lbl = statusFilterOptions.find((opt) => opt.value === publishStatus)?.label || tr(getAuthorStatusMeta(publishStatus).label);
      chips.push({
        key: 'status',
        label: `${tr('Trạng thái')}: ${lbl}`,
        onClear: () => {
          setPublishStatus('ALL');
          setPage(1);
        },
      });
    }
    if (sourceType !== 'ALL') {
      chips.push({
        key: 'source',
        label: `${tr('Nguồn')}: ${formatSourceTypeLabel(sourceType, tr)}`,
        onClear: () => {
          setSourceType('ALL');
          setPage(1);
        },
      });
    }
    if (onlyMine) {
      chips.push({
        key: 'onlyMine',
        label: tr('Nội dung của tôi'),
        onClear: () => {
          setOnlyMine(false);
          setPage(1);
        },
      });
    }
    if (includeArchived) {
      chips.push({
        key: 'includeArchived',
        label: tr('Bao gồm bản lưu trữ'),
        onClear: () => {
          setIncludeArchived(false);
          setPage(1);
        },
      });
    }
    return chips;
  }, [
    includeArchived,
    keyword,
    levelId,
    levels,
    onlyMine,
    publishStatus,
    questionType,
    skillId,
    skills,
    sourceType,
    statusFilterOptions,
    tr,
  ]);

  const columns = useMemo(
    () => [
      {
        key: 'questionText',
        header: tr('Nội dung câu hỏi'),
        align: 'left',
        render: (row) => (
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              {row.passage?.title && (
                <Badge tone="info" size="sm" icon={BookOpen}>{row.passage.title}</Badge>
              )}
              {row.audioUrl && (
                <Badge tone="brand" size="sm" icon={Volume2}>{tr('Có âm thanh')}</Badge>
              )}
              {row.aiProvenance?.aiAssisted && (
                <Badge tone="warning" size="sm" icon={Sparkles}>{tr('Có hỗ trợ AI')}</Badge>
              )}
            </div>
            <p title={row.questionText || ''} className="rp-jp line-clamp-2 font-medium text-rp-text">
              {formatDisplayTitle(row.questionText, tr)}
            </p>
            {row.mockTestTitle && (
              <p className="truncate text-xs text-rp-text-muted">
                {[formatDisplayTitle(row.mockTestTitle, tr), row.sectionTitle].filter(Boolean).join(' · ')}
              </p>
            )}
            {row.reviewNote && (
              <div className="inline-flex items-center gap-1 text-xs font-medium text-rp-warning">
                <MessageSquareWarning className="h-3.5 w-3.5 shrink-0" />
                <span>{tr('Có phản hồi')}</span>
              </div>
            )}
          </div>
        ),
      },
      {
        key: 'certificateLevelCode',
        header: tr('Cấp độ & Kỹ năng'),
        align: 'center',
        compact: true,
        render: (row) => (
          <div className="space-y-1">
            <Badge tone="neutral" size="sm" icon={false}>{row.certificateLevelCode || '—'}</Badge>
            <p className="text-xs text-rp-text-muted">{formatSkillLabel(row.skillName, tr)}</p>
          </div>
        ),
      },
      {
        key: 'templateKind',
        header: tr('Dạng câu hỏi'),
        align: 'left',
        render: (row) => (
          <div className="space-y-0.5">
            <p className="text-xs font-semibold text-rp-text">
              {formatTemplateKindLabel(row.templateKind || row.questionType, tr)}
            </p>
            <p className="text-xs text-rp-text-muted">{formatSourceTypeLabel(row.sourceType, tr)}</p>
          </div>
        ),
      },
      {
        key: 'publishStatus',
        header: tr('Trạng thái'),
        align: 'center',
        compact: true,
        render: (row) => {
          const meta = getAuthorStatusMeta(row.publishStatus);
          return <AdminStatusBadge tone={meta.tone} label={tr(meta.label)} />;
        },
      },
    ],
    [tr],
  );

  const selectedExamRoute = resolveQuestionExamRoute(selectedQuestion);

  return (
    <ContentAuthorShell breadcrumb={tr('Ngân hàng câu hỏi')}>
      <AdminWorkspace viewportLocked page="QuestionBank">
        <h1 className="sr-only">{tr('Ngân hàng câu hỏi')}</h1>

        <UnifiedToolbar
          ariaLabel={tr('Ngân hàng câu hỏi')}
          summary={{
            count: totalCount,
            label: 'câu hỏi',
            loading: bankQuery.isPending,
          }}
          search={{
            value: keyword,
            onChange: (e) => {
              setKeyword(e.target.value);
              setPage(1);
            },
            onClear: () => {
              setKeyword('');
              setDebouncedKeyword('');
              setPage(1);
            },
            placeholder: 'Tìm nội dung câu hỏi…',
            ariaLabel: 'Tìm nội dung câu hỏi',
            className: 'sm:max-w-[260px]',
          }}
          filters={
            <FilterPopover
              label="Bộ lọc"
              panelTitle="Lọc câu hỏi"
              activeCount={activeAdvancedFilterCount}
              hasReset={hasFilters}
              onReset={resetFilters}
              triggerTestId="question-bank-filters-trigger"
            >
              <div className="space-y-3.5">
                <FilterPopoverSection label="Cấp độ JLPT">
                  <CustomSelect
                    size="sm"
                    floatingLabel={false}
                    value={levelId}
                    aria-label={tr('Cấp độ JLPT')}
                    onChange={(v) => {
                      setLevelId(v);
                      setPage(1);
                    }}
                    options={[
                      { value: 'ALL', label: tr('Tất cả') },
                      ...levels.map((lvl) => ({ value: String(lvl.id), label: lvl.code })),
                    ]}
                  />
                </FilterPopoverSection>

                <FilterPopoverSection label="Kỹ năng">
                  <CustomSelect
                    size="sm"
                    floatingLabel={false}
                    value={skillId}
                    aria-label={tr('Kỹ năng')}
                    onChange={(v) => {
                      setSkillId(v);
                      setPage(1);
                    }}
                    options={[
                      { value: 'ALL', label: tr('Tất cả') },
                      ...skills.map((s) => ({ value: String(s.id), label: formatSkillLabel(s.name, tr) })),
                    ]}
                  />
                </FilterPopoverSection>

                <FilterPopoverSection label="Dạng câu hỏi">
                  <CustomSelect
                    size="sm"
                    floatingLabel={false}
                    value={questionType}
                    aria-label={tr('Dạng câu hỏi')}
                    onChange={(v) => {
                      setQuestionType(v);
                      setPage(1);
                    }}
                    options={[
                      { value: 'ALL', label: tr('Tất cả') },
                      ...QUESTION_TYPE_OPTIONS.map((k) => ({
                        value: k,
                        label: formatTemplateKindLabel(k, tr),
                      })),
                    ]}
                  />
                </FilterPopoverSection>

                <FilterPopoverSection label="Trạng thái">
                  <div className="flex flex-wrap gap-1.5">
                    {statusFilterOptions.map((opt) => (
                      <FilterChip
                        key={opt.value}
                        active={publishStatus === opt.value}
                        onClick={() => {
                          setPublishStatus(opt.value);
                          setPage(1);
                        }}
                      >
                        {opt.label}
                      </FilterChip>
                    ))}
                  </div>
                </FilterPopoverSection>

                <FilterPopoverSection label="Nguồn nội dung">
                  <div className="flex flex-wrap gap-1.5">
                    <FilterChip
                      active={sourceType === 'ALL'}
                      onClick={() => {
                        setSourceType('ALL');
                        setPage(1);
                      }}
                    >
                      {tr('Tất cả')}
                    </FilterChip>
                    {SOURCE_TYPE_FILTER_OPTIONS.map((src) => (
                      <FilterChip
                        key={src}
                        active={sourceType === src}
                        onClick={() => {
                          setSourceType(src);
                          setPage(1);
                        }}
                      >
                        {formatSourceTypeLabel(src, tr)}
                      </FilterChip>
                    ))}
                  </div>
                </FilterPopoverSection>

                <FilterPopoverSection label="Phạm vi nội dung">
                  <div className="space-y-2">
                    <Checkbox
                      label={tr('Chỉ hiển thị nội dung của tôi')}
                      checked={onlyMine}
                      onChange={(e) => {
                        setOnlyMine(e.target.checked);
                        setPage(1);
                      }}
                    />
                    <Checkbox
                      label={tr('Bao gồm bản lưu trữ')}
                      checked={includeArchived}
                      onChange={(e) => {
                        setIncludeArchived(e.target.checked);
                        setPage(1);
                      }}
                    />
                  </div>
                </FilterPopoverSection>
              </div>
            </FilterPopover>
          }
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <ActionMenu
                label="Xuất dữ liệu"
                icon={Download}
                variant="secondary"
                size="md"
                testId="question-bank-export-menu"
                items={[
                  {
                    key: 'export-xlsx',
                    label: 'Xuất bảng tính Excel',
                    icon: FileSpreadsheet,
                    onClick: () => handleExportBank('xlsx'),
                  },
                  {
                    key: 'export-json',
                    label: 'Xuất tệp dữ liệu cấu trúc',
                    icon: Download,
                    onClick: () => handleExportBank('json'),
                  },
                ]}
              />
              <Button
                variant="primary"
                size="md"
                icon={Plus}
                onClick={openCreateModal}
                data-testid="question-bank-create-btn"
              >
                {tr('Tạo câu hỏi')}
              </Button>
            </div>
          }
          refresh={{
            onRefresh: () => bankQuery.refetch({ cancelRefetch: true }),
            refreshing: bankQuery.isFetching && !bankQuery.isPending,
          }}
        />

        <ActiveFilterBar
          items={activeFilterChips}
          count={bankQuery.isSuccess ? totalCount : undefined}
          onResetAll={resetFilters}
        />

        <DataRefreshBoundary
          query={bankQuery}
          hasData={rows.length > 0}
          context="lesson"
          fillHeight
          loadingLabel={tr('Đang tải ngân hàng câu hỏi…')}
          errorTitle={tr('Chưa tải được ngân hàng câu hỏi')}
          onRetry={() => bankQuery.refetch()}
        >
          {rows.length === 0 ? (
            <ContextualEmptyState
              illustration={hasFilters ? 'search' : 'homework'}
              title={hasFilters ? tr('Không tìm thấy câu hỏi phù hợp') : tr('Chưa có câu hỏi nào trong ngân hàng')}
              description={
                hasFilters
                  ? tr('Hãy thử thay đổi bộ lọc hoặc từ khóa tìm kiếm.')
                  : tr('Tạo câu hỏi mới hoặc nhập học liệu để bổ sung câu hỏi vào ngân hàng dùng chung.')
              }
              action={
                hasFilters ? (
                  <Button variant="outline" onClick={resetFilters}>
                    {tr('Xóa bộ lọc')}
                  </Button>
                ) : (
                  <Button variant="primary" icon={Plus} onClick={openCreateModal}>
                    {tr('Tạo câu hỏi')}
                  </Button>
                )
              }
            />
          ) : (
            <AdminDataTable
              columns={columns}
              rows={rows}
              keyField="id"
              actionsHeader="Thao tác"
              fillHeight
              showTotal={false}
              showPageJump={false}
              page={page}
              pageSize={pageSize}
              total={totalCount}
              itemLabel="câu hỏi"
              onPageChange={setPage}
              onPageSizeChange={(nextSize) => {
                setPageSize(nextSize);
                setPage(1);
              }}
              onRowClick={(row) => setSelectedQuestion(row)}
              rowActions={(row) => {
                const examHref = resolveQuestionExamRoute(row);
                return (
                  <RowActions
                    items={[
                      {
                        key: 'view',
                        kind: 'view',
                        tooltip: 'Xem chi tiết',
                        onClick: () => setSelectedQuestion(row),
                      },
                      {
                        key: 'source',
                        kind: 'source',
                        tooltip: 'Xem đề thi gốc',
                        tone: 'brand',
                        hidden: !examHref,
                        onClick: () => examHref && navigate(examHref),
                      },
                    ]}
                  />
                );
              }}
            />
          )}
        </DataRefreshBoundary>
      </AdminWorkspace>

      {/* Detail Modal (no Drawer) */}
      <Modal
        open={Boolean(selectedQuestion)}
        onClose={() => setSelectedQuestion(null)}
        size="lg"
        variant="detail"
        title={tr('Chi tiết câu hỏi')}
        description={selectedQuestion ? formatTemplateKindLabel(selectedQuestion.templateKind || selectedQuestion.questionType, tr) : undefined}
        footer={
          <div className="flex w-full flex-wrap items-center justify-end gap-2">
            <Button variant="secondary" onClick={() => setSelectedQuestion(null)}>
              {tr('Đóng')}
            </Button>
            {selectedExamRoute && (
              <Button
                variant="primary"
                icon={ExternalLink}
                onClick={() => {
                  const dest = selectedExamRoute;
                  setSelectedQuestion(null);
                  navigate(dest);
                }}
              >
                {tr('Xem đề thi gốc')}
              </Button>
            )}
          </div>
        }
      >
        {selectedQuestion && (
          <div className="space-y-4">
            <OverlayCard className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="neutral" size="sm" icon={false}>{selectedQuestion.certificateLevelCode || '—'}</Badge>
                <Badge tone="info" size="sm" icon={false}>{formatSkillLabel(selectedQuestion.skillName, tr)}</Badge>
                <AdminStatusBadge
                  tone={getAuthorStatusMeta(selectedQuestion.publishStatus).tone}
                  label={tr(getAuthorStatusMeta(selectedQuestion.publishStatus).label)}
                />
                {selectedQuestion.aiProvenance?.aiAssisted && (
                  <Badge tone="warning" size="sm" icon={Sparkles}>{tr('Có hỗ trợ AI')}</Badge>
                )}
              </div>

              {selectedQuestion.reviewNote && (
                <Banner
                  tone={isAuthorNeedsRevisionStatus(selectedQuestion.publishStatus) ? 'warning' : 'info'}
                  title={tr('Phản hồi từ Quản trị viên')}
                >
                  {selectedQuestion.reviewNote}
                </Banner>
              )}

              {selectedQuestion.passage?.passageText && (
                <div className="rp-overlay-inset p-3 text-sm">
                  <p className="text-xs font-semibold uppercase tracking-wider text-rp-text-muted">
                    {selectedQuestion.passage.title || tr('Đoạn đọc liên kết')}
                  </p>
                  <RichQuestionText as="p" text={selectedQuestion.passage.passageText} className="rp-jp mt-1 whitespace-pre-wrap" />
                </div>
              )}

              <RichQuestionText
                as="p"
                text={formatDisplayTitle(selectedQuestion.questionText, tr)}
                className="rp-jp whitespace-pre-wrap text-base font-medium text-rp-text"
              />

              {selectedQuestion.audioUrl && (
                <div className="rp-overlay-inset space-y-1.5 p-3">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-rp-text-muted">
                    <Volume2 className="h-4 w-4" />
                    <span>{tr('Tệp âm thanh')}</span>
                  </div>
                  <audio controls src={selectedQuestion.audioUrl} className="w-full" />
                  {selectedQuestion.audioTranscript && (
                    <p className="mt-2 whitespace-pre-wrap text-xs text-rp-text-2">
                      <strong>{tr('Nội dung nghe')}:</strong> {selectedQuestion.audioTranscript}
                    </p>
                  )}
                </div>
              )}

              <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-rp-line pt-2.5 text-xs text-rp-text-muted">
                <span>{tr('Nguồn nội dung')}: <strong className="text-rp-text-2">{formatSourceTypeLabel(selectedQuestion.sourceType, tr)}</strong></span>
                {selectedQuestion.mockTestTitle && (
                  <span>{tr('Thuộc đề')}: <strong className="text-rp-text-2">{formatDisplayTitle(selectedQuestion.mockTestTitle, tr)}</strong></span>
                )}
              </div>
            </OverlayCard>

            {selectedQuestion.options?.length > 0 && (
              <OverlayCard className="space-y-2.5">
                <p className="text-xs font-bold uppercase tracking-wider text-rp-text-2">{tr('Các phương án trả lời')}</p>
                {selectedQuestion.options.map((opt, idx) => (
                  <div
                    key={idx}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm ${
                      opt.isCorrect ? 'border-rp-success-line bg-rp-success-bg text-rp-success' : 'border-[var(--rp-drawer-inset-border)] bg-[var(--rp-drawer-inset-bg)] text-rp-text'
                    }`}
                  >
                    {opt.isCorrect && <CheckCircle2 className="h-4 w-4 shrink-0" />}
                    <RichQuestionText as="span" text={opt.optionText} className="rp-jp" />
                  </div>
                ))}
              </OverlayCard>
            )}

            {selectedQuestion.skillMetadata?.acceptedAnswers?.filter(Boolean).length > 0 && (
              <Banner tone="success" title={tr('Đáp án điền vào chỗ trống')}>
                {selectedQuestion.skillMetadata.acceptedAnswers.filter(Boolean).join(' · ')}
              </Banner>
            )}

            {selectedQuestion.skillMetadata?.orderingAnswer?.filter(Boolean).length > 0 && (
              <Banner tone="success" title={tr('Thứ tự đáp án đúng')}>
                {selectedQuestion.skillMetadata.orderingAnswer.join(' / ')}
              </Banner>
            )}

            {selectedQuestion.explanation && (
              <OverlayCard className="text-sm">
                <p className="text-xs font-semibold text-rp-brand-strong">{tr('Giải thích')}</p>
                <RichQuestionText as="p" text={selectedQuestion.explanation} className="mt-1 whitespace-pre-wrap" />
              </OverlayCard>
            )}
          </div>
        )}
      </Modal>

      {/* Standalone Create Question Modal */}
      <Modal
        open={Boolean(createQuestion)}
        onClose={() => {
          setCreateDirty(false);
          setCreateQuestion(null);
        }}
        beforeClose={closeCreateModal}
        dismissible={!createSubmitMutation.isPending}
        title={tr('Tạo câu hỏi')}
        size="lg"
        variant="form"
        footer={
          <div className="flex w-full flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              disabled={createSubmitMutation.isPending}
              onClick={closeCreateModal}
            >
              {tr('Hủy')}
            </Button>
            <Button
              type="submit"
              form={createFormId}
              variant="primary"
              icon={Send}
              loading={createSubmitMutation.isPending}
            >
              {tr('Gửi duyệt')}
            </Button>
          </div>
        }
      >
        {createQuestion && (
          <SkillQuestionEditor
            embedded
            hideFooter
            formId={createFormId}
            mode="question"
            initialQuestion={createQuestion}
            onDirtyChange={setCreateDirty}
            submittingDirect={createSubmitMutation.isPending}
            onSubmitDirect={(result) => createSubmitMutation.mutate(result)}
          />
        )}
      </Modal>
    </ContentAuthorShell>
  );
}
