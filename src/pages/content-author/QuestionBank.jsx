import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  CheckCircle2,
  Download,
  GitBranch,
  HelpCircle,
  Pencil,
  Plus,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import { api } from '@/api/client.js';
import { ContentAuthorShell } from '@/layouts';
import {
  Badge,
  Banner,
  Button,
  Checkbox,
  ContextualEmptyState,
  ContextualErrorState,
  CustomSelect,
  DataPanel,
  DataRefreshBoundary,
  Modal,
  OverlayCard,
  PageContainer,
  RichQuestionText,
  SakuraLoader,
  UnifiedToolbar,
  confirmAction,
  notify,
  useDebouncedValue,
} from '@/components/ui';
import AuthorPageHeaderCard from '@/features/content-author/components/AuthorPageHeaderCard.jsx';
import {
  AdminDataTable,
  AdminIconAction,
  AdminRowActions,
  AdminStatusBadge,
} from '@/features/admin/components/AdminPrimitives.jsx';
import { getQuestionDetail, searchQuestions } from '@/features/content-author/api/sharedBankApi.js';
import {
  createQuestionNewVersionV2,
  deleteQuestionDraftV2,
  exportQuestionBankFile,
  getPassageGroupV2,
  getQuestionBankDetailV2,
  listPassagesV2,
  searchQuestionBankV2,
  submitQuestionV2,
  triggerBlobDownload,
} from '@/features/content-author/api/contentAuthoringV2Api.js';
import SkillQuestionEditor from '@/features/content-author/components/SkillQuestionEditor.jsx';
import {
  createBlankCanonicalQuestion,
  createBlankPassageGroup,
} from '@/features/content-author/utils/canonicalQuestionTemplates.js';
import { useAuthorLookups } from '@/features/content-author/hooks/useAuthorLookups.js';
import {
  CONTENT_STATUS_META,
  formatQuestionTypeLabel,
  formatSkillLabel,
  formatSourceTypeLabel,
  formatTemplateKindLabel,
  getContentStatusMeta,
} from '@/features/content-author/utils/contentStatusModel.js';
import { useLocale } from '@/locales/locale.js';
import { formatVnDateTime } from '@/utils/vnDateTime.js';
import { invalidateSidebarCounters } from '@/features/sidebar-counters/api/sidebarCountersApi.js';

const QUESTION_TYPE_KEYS = [
  'SingleChoice',
  'MultipleChoice',
  'FillBlank',
  'Ordering',
  'VisualMultipleChoice',
  'ReadingComprehension',
  'Listening',
];

const SOURCE_TYPE_KEYS = ['Manual', 'AiAssisted', 'Excel', 'Json', 'Pdf', 'CurriculumV2'];

const FILTER_STATUS_KEYS = ['Draft', 'PendingReview', 'ChangesRequested', 'Approved', 'Published', 'Rejected'];

export default function QuestionBank() {
  const { tr, trf } = useLocale();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState('v2-bank');
  const [keyword, setKeyword] = useState('');
  const debouncedKeyword = useDebouncedValue(keyword, 300);
  const [levelId, setLevelId] = useState('ALL');
  const [skillId, setSkillId] = useState('ALL');
  const [questionType, setQuestionType] = useState('ALL');
  const [publishStatus, setPublishStatus] = useState('ALL');
  const [sourceType, setSourceType] = useState('ALL');
  const [onlyMine, setOnlyMine] = useState(false);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [openingEditId, setOpeningEditId] = useState(null);

  const [selectedQuestion, setSelectedQuestion] = useState(null);
  const [selectedV2Question, setSelectedV2Question] = useState(null);
  const [editorModal, setEditorModal] = useState(null); // { mode: 'question' | 'passage', question?, passageGroup? }

  const { levels, skills, levelById } = useAuthorLookups();

  const v2Query = useQuery({
    queryKey: [
      'question-bank-v2',
      debouncedKeyword.trim(),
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
        keyword: debouncedKeyword.trim() || undefined,
        certificateLevelId: levelId !== 'ALL' ? Number(levelId) : undefined,
        languageSkillId: skillId !== 'ALL' ? Number(skillId) : undefined,
        questionType: questionType !== 'ALL' ? questionType : undefined,
        publishStatus: publishStatus !== 'ALL' ? publishStatus : undefined,
        sourceType: sourceType !== 'ALL' ? sourceType : undefined,
        onlyMine,
        includeArchived,
        page,
        pageSize,
      }),
    enabled: activeTab === 'v2-bank',
    placeholderData: (prev) => prev,
  });

  const passagesQuery = useQuery({
    queryKey: ['passages-v2', levelId, skillId, publishStatus, debouncedKeyword.trim()],
    queryFn: () =>
      listPassagesV2({
        levelId: levelId !== 'ALL' ? Number(levelId) : undefined,
        skillId: skillId !== 'ALL' ? Number(skillId) : undefined,
        status: publishStatus !== 'ALL' ? publishStatus : undefined,
        keyword: debouncedKeyword.trim() || undefined,
      }),
    enabled: activeTab === 'passages',
  });

  const approvedQuery = useQuery({
    queryKey: ['question-bank-approved', debouncedKeyword.trim(), levelId, skillId, questionType, page, pageSize],
    queryFn: () =>
      searchQuestions({
        keyword: debouncedKeyword.trim(),
        jlptLevelId: levelId !== 'ALL' ? Number(levelId) : undefined,
        languageSkillId: skillId !== 'ALL' ? Number(skillId) : undefined,
        questionType: questionType !== 'ALL' ? questionType : undefined,
        page,
        pageSize,
      }),
    enabled: activeTab === 'approved',
    placeholderData: (prev) => prev,
  });

  const detailQuery = useQuery({
    queryKey: ['question-bank-detail', selectedQuestion?.id],
    queryFn: () => getQuestionDetail(selectedQuestion.id),
    enabled: Boolean(selectedQuestion?.id),
  });

  const myDraftsQuery = useQuery({
    queryKey: ['content-approvals-mine'],
    queryFn: async () => {
      const response = await api.get('/content-approvals/mine');
      return Array.isArray(response) ? response : response?.result || [];
    },
    enabled: activeTab === 'drafts',
  });

  const v2Rows = v2Query.data?.items || [];
  const v2TotalCount = v2Query.data?.totalCount ?? v2Rows.length;
  const approvedRows = approvedQuery.data?.items || [];
  const approvedTotalCount = approvedQuery.data?.totalCount ?? approvedRows.length;
  const passageRows = passagesQuery.data || [];
  const totalCount =
    activeTab === 'v2-bank'
      ? v2TotalCount
      : activeTab === 'passages'
        ? passageRows.length
        : approvedTotalCount;

  const hasFilters =
    keyword.trim() !== '' ||
    levelId !== 'ALL' ||
    skillId !== 'ALL' ||
    questionType !== 'ALL' ||
    publishStatus !== 'ALL' ||
    sourceType !== 'ALL' ||
    onlyMine ||
    includeArchived;

  const draftExerciseRows = useMemo(
    () =>
      (myDraftsQuery.data || []).filter(
        (item) => item.entityType === 'PracticeExercise' || item.entityType === 'MockTest',
      ),
    [myDraftsQuery.data],
  );

  const resetFilters = () => {
    setKeyword('');
    setLevelId('ALL');
    setSkillId('ALL');
    setQuestionType('ALL');
    setPublishStatus('ALL');
    setSourceType('ALL');
    setOnlyMine(false);
    setIncludeArchived(false);
    setPage(1);
  };

  const invalidateBank = () => {
    void queryClient.invalidateQueries({ queryKey: ['question-bank-v2'] });
    void queryClient.invalidateQueries({ queryKey: ['passages-v2'] });
    void queryClient.invalidateQueries({ queryKey: ['question-bank-approved'] });
    void queryClient.invalidateQueries({ queryKey: ['content-approvals-mine'] });
    void invalidateSidebarCounters(queryClient);
  };

  const submitMutation = useMutation({
    mutationFn: (id) => submitQuestionV2(id),
    onSuccess: () => {
      notify.success(tr('Đã gửi câu hỏi cho Quản trị viên xét duyệt.'), '', { key: 'qb-v2-submit' });
      invalidateBank();
    },
    onError: (err) => notify.apiError(err, tr('Chưa thể gửi duyệt câu hỏi'), { key: 'qb-v2-submit-err' }),
  });

  const versionMutation = useMutation({
    mutationFn: (id) => createQuestionNewVersionV2(id),
    onSuccess: (created) => {
      notify.success(trf('Đã tạo phiên bản nháp mới v{0}.', { 0: created?.version ?? 2 }), '', { key: 'qb-v2-ver' });
      invalidateBank();
      if (created?.passageId) {
        void openPassageEditor(created.passageId);
      } else if (created) {
        setEditorModal({ mode: 'question', question: created });
      }
    },
    onError: (err) => notify.apiError(err, tr('Không tạo được phiên bản mới'), { key: 'qb-v2-ver-err' }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => deleteQuestionDraftV2(id),
    onSuccess: () => {
      notify.success(tr('Đã xóa bản nháp câu hỏi.'), '', { key: 'qb-v2-del' });
      invalidateBank();
    },
    onError: (err) => notify.apiError(err, tr('Không xóa được bản nháp'), { key: 'qb-v2-del-err' }),
  });

  async function openV2Edit(row) {
    if (openingEditId === row.id) return;
    setOpeningEditId(row.id);
    try {
      if (row.passageId) {
        await openPassageEditor(row.passageId);
        return;
      }
      const detail = await getQuestionBankDetailV2(row.id);
      if (detail?.skillName === 'Reading' || detail?.skillName === 'Listening') {
        setEditorModal({
          mode: 'passage',
          passageGroup: {
            passage: {
              certificateLevelId: detail.certificateLevelId,
              certificateLevelCode: detail.certificateLevelCode,
              languageSkillId: detail.languageSkillId,
              skillName: detail.skillName,
              title: detail.questionGroupTitle || detail.topic || tr('Nhóm câu hỏi'),
              audioUrl: detail.audioUrl || '',
              audioTranscript: detail.audioTranscript || '',
              playbackPolicy: detail.playbackPolicy || { maxReplays: 2, allowPause: true, allowSeek: false, showTranscriptAfterSubmit: true },
              sourceType: detail.sourceType || 'Manual',
              sourceReference: detail.sourceReference || '',
              rightsStatus: detail.rightsStatus || 'Owned',
            },
            questions: [detail],
          },
        });
      } else {
        setEditorModal({ mode: 'question', question: detail });
      }
    } catch (err) {
      notify.apiError(err, tr('Không mở được trình biên soạn câu hỏi'), { key: 'qb-edit-err' });
    } finally {
      setOpeningEditId(null);
    }
  }

  async function openPassageEditor(passageId) {
    setOpeningEditId(`passage-${passageId}`);
    try {
      const detail = await getPassageGroupV2(passageId);
      setEditorModal({ mode: 'passage', passageGroup: detail });
    } catch (err) {
      notify.apiError(err, tr('Không tải được chi tiết đoạn đọc / nhóm nghe'), { key: 'pg-edit-err' });
    } finally {
      setOpeningEditId(null);
    }
  }

  async function handleExportBank(format) {
    try {
      const { blob, fileName } = await exportQuestionBankFile(
        {
          certificateLevelId: levelId !== 'ALL' ? Number(levelId) : undefined,
          languageSkillId: skillId !== 'ALL' ? Number(skillId) : undefined,
          questionType: questionType !== 'ALL' ? questionType : undefined,
          keyword: keyword.trim() || undefined,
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

  const v2Columns = [
    {
      key: 'questionText',
      header: tr('Nội dung câu hỏi'),
      render: (row) => (
        <div className="max-w-[440px] space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone="neutral" size="sm" icon={false}>v{row.version || 1}</Badge>
            {row.passageCode && <Badge tone="info" size="sm" icon={false}>{row.passageCode}</Badge>}
            {row.audioUrl && <Badge tone="brand" size="sm" icon={false}>{tr('Âm thanh')}</Badge>}
            {row.aiProvenance?.aiAssisted && (
              <Badge tone="warning" size="sm" icon={false}>{tr('AI hỗ trợ')}</Badge>
            )}
          </div>
          <p title={row.questionText || ''} className="rp-jp line-clamp-2 font-medium text-rp-text">
            {row.questionText}
          </p>
          {row.reviewNote && (
            <p className="text-xs font-medium text-amber-800">{tr('Phản hồi Quản trị viên')}: {row.reviewNote}</p>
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
      header: tr('Mẫu & Dạng câu'),
      align: 'center',
      compact: true,
      render: (row) => (
        <div className="space-y-1">
          <p className="text-xs font-semibold text-rp-text">{formatTemplateKindLabel(row.templateKind, tr)}</p>
          <Badge tone="brand" size="sm" icon={false}>
            {formatQuestionTypeLabel(row.questionType, tr)}
          </Badge>
        </div>
      ),
    },
    {
      key: 'publishStatus',
      header: tr('Trạng thái'),
      align: 'center',
      compact: true,
      render: (row) => {
        const meta = getContentStatusMeta(row.publishStatus);
        return (
          <div className="space-y-1">
            <AdminStatusBadge status={row.publishStatus} label={tr(meta.label)} tone={meta.tone} />
            <p className="text-[11px] text-rp-text-muted">{formatSourceTypeLabel(row.sourceType, tr)}</p>
          </div>
        );
      },
    },
  ];

  const passageColumns = [
    {
      key: 'title',
      header: tr('Đoạn đọc / Nhóm nghe'),
      render: (row) => (
        <div className="max-w-[420px] space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone="neutral" size="sm" icon={false}>{row.passageCode}</Badge>
            <Badge tone="info" size="sm" icon={false}>{formatSkillLabel(row.skillName, tr)}</Badge>
            <Badge tone="neutral" size="sm" icon={false}>{row.certificateLevelCode}</Badge>
          </div>
          <p className="font-semibold text-rp-text">{row.title}</p>
          {row.passageText && <p className="line-clamp-2 text-xs text-rp-text-muted">{row.passageText}</p>}
          {row.audioUrl && <p className="truncate text-xs text-emerald-700">{row.audioUrl}</p>}
        </div>
      ),
    },
    {
      key: 'publishStatus',
      header: tr('Trạng thái'),
      align: 'center',
      compact: true,
      render: (row) => {
        const meta = getContentStatusMeta(row.publishStatus);
        return <AdminStatusBadge status={row.publishStatus} label={tr(meta.label)} tone={meta.tone} />;
      },
    },
  ];

  const approvedColumns = [
    {
      key: 'questionText',
      header: tr('Nội dung câu hỏi'),
      align: 'left',
      render: (row) => (
        <div className="max-w-[440px] space-y-1">
          <p title={row.questionText || ''} className="rp-jp line-clamp-2 font-medium text-rp-text">{row.questionText}</p>
          <p className="truncate text-xs text-rp-text-muted">
            {[row.mockTestTitle, row.sectionTitle].filter(Boolean).join(' · ') || '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'jlptLevelName',
      header: tr('Cấp độ'),
      align: 'center',
      compact: true,
      render: (row) => (
        row.jlptLevelName ? <Badge tone="neutral" size="sm" icon={false}>{row.jlptLevelName}</Badge> : '—'
      ),
    },
    {
      key: 'skillName',
      header: tr('Kỹ năng'),
      align: 'center',
      compact: true,
      render: (row) => (
        row.skillName ? <Badge tone="info" size="sm" icon={false}>{formatSkillLabel(row.skillName, tr)}</Badge> : '—'
      ),
    },
    {
      key: 'questionType',
      header: tr('Dạng câu hỏi'),
      align: 'center',
      compact: true,
      render: (row) => (
        <Badge tone="brand" size="sm" icon={false}>
          {formatQuestionTypeLabel(row.questionType, tr)}
        </Badge>
      ),
    },
  ];

  const draftColumns = [
    {
      key: 'rowKey',
      header: tr('Bộ câu hỏi / Bài luyện'),
      render: (row) => (
        <div className="space-y-0.5">
          <p className="font-semibold text-rp-text">{row.rowKey || '—'}</p>
          {row.reviewNote && (
            <p className="text-xs text-rose-700">{tr('Góp ý')}: {row.reviewNote}</p>
          )}
        </div>
      ),
    },
    {
      key: 'entityType',
      header: tr('Loại'),
      align: 'center',
      compact: true,
      render: (row) => (
        <Badge tone="brand" size="sm" icon={false}>
          {row.entityType === 'MockTest' ? tr('Đề thi thử JLPT') : tr('Bài luyện tập')}
        </Badge>
      ),
    },
    {
      key: 'level',
      header: tr('Cấp độ'),
      align: 'center',
      compact: true,
      render: (row) => {
        const code = row.certificateLevelCode || levelById.get(Number(row.certificateLevelId))?.code;
        return code ? <Badge tone="neutral" size="sm" icon={false}>{code}</Badge> : '—';
      },
    },
    {
      key: 'status',
      header: tr('Trạng thái'),
      align: 'center',
      compact: true,
      render: (row) => {
        const meta = getContentStatusMeta(row.status);
        return <AdminStatusBadge status={row.status} label={tr(meta.label)} tone={meta.tone} />;
      },
    },
    {
      key: 'updatedAt',
      header: tr('Cập nhật'),
      align: 'center',
      compact: true,
      render: (row) => (
        <span className="whitespace-nowrap text-xs text-rp-text-2">{formatVnDateTime(row.updatedAt || row.submittedAt)}</span>
      ),
    },
  ];

  const detailData = detailQuery.data || selectedQuestion;

  return (
    <ContentAuthorShell pathname="/question-bank" breadcrumb={tr('Ngân hàng câu hỏi')}>
      <PageContainer as="div" data-page="QuestionBank" width="default" className="space-y-5">
        <AuthorPageHeaderCard
          feature="mock"
          eyebrow={tr('Kho câu hỏi chuẩn & Nhóm bài Đọc/Nghe')}
          title={tr('Ngân hàng câu hỏi')}
          badges={
            !v2Query.isPending && activeTab === 'v2-bank' ? (
              <Badge tone="neutral" size="sm" icon={false}>{totalCount}</Badge>
            ) : null
          }
          description={tr('Quản lý câu hỏi 5 kỹ năng, đoạn đọc & nhóm nghe, phát hiện trùng lặp, quản lý phiên bản an toàn và tái sử dụng vào đề thi.')}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                icon={BookOpen}
                onClick={() => setEditorModal({ mode: 'passage', passageGroup: createBlankPassageGroup('Reading', 'N4') })}
              >
                {tr('Soạn Đọc/Nghe nhóm')}
              </Button>
              <Button
                variant="primary"
                size="sm"
                icon={Plus}
                onClick={() => setEditorModal({ mode: 'question', question: createBlankCanonicalQuestion('Vocabulary', 'N4') })}
              >
                {tr('Soạn câu hỏi + AI')}
              </Button>
              <Link
                to="/exam-builder/"
                className="rp-focus inline-flex h-9 items-center gap-1.5 rounded-rp-input border border-rp-line bg-white px-3.5 text-sm font-medium text-rp-text hover:border-rp-brand-border"
              >
                <HelpCircle className="h-4 w-4" />
                <span>{tr('Xây đề thi')}</span>
              </Link>
            </div>
          }
        />

        <UnifiedToolbar
          tabs={{
            label: tr('Ngân hàng câu hỏi'),
            value: activeTab,
            onChange: (next) => {
              setActiveTab(next);
              setPage(1);
            },
            tabs: [
              { value: 'v2-bank', label: tr('Kho câu hỏi chuẩn') },
              { value: 'passages', label: tr('Đoạn đọc & Nhóm nghe') },
              { value: 'approved', label: tr('Câu hỏi đề thi cũ') },
              { value: 'drafts', label: tr('Lô đề/bài luyện cũ') },
            ],
          }}
          search={
            (activeTab === 'v2-bank' || activeTab === 'passages' || (activeTab === 'approved' && approvedQuery.isSuccess)) && (totalCount > 0 || hasFilters)
              ? {
                  value: keyword,
                  onChange: (e) => {
                    setKeyword(e.target.value);
                    setPage(1);
                  },
                  onClear: () => {
                    setKeyword('');
                    setPage(1);
                  },
                  placeholder: tr('Tìm nội dung câu hỏi, từ vựng, ngữ pháp…'),
                  ariaLabel: tr('Tìm câu hỏi'),
                  className: 'sm:max-w-[230px]',
                }
              : undefined
          }
          filters={
            (activeTab === 'v2-bank' || activeTab === 'passages' || (activeTab === 'approved' && approvedQuery.isSuccess)) && (totalCount > 0 || hasFilters) ? (
              <>
                <CustomSelect
                  fitContent
                  size="md"
                  value={levelId}
                  aria-label={tr('Cấp độ')}
                  onChange={(v) => {
                    setLevelId(v);
                    setPage(1);
                  }}
                  options={[
                    { value: 'ALL', label: tr('Tất cả cấp độ') },
                    ...levels.map((lvl) => ({
                      value: String(lvl.id),
                      label: lvl.code,
                    })),
                  ]}
                />

                <CustomSelect
                  fitContent
                  size="md"
                  value={skillId}
                  aria-label={tr('Kỹ năng')}
                  onChange={(v) => {
                    setSkillId(v);
                    setPage(1);
                  }}
                  options={[
                    { value: 'ALL', label: tr('Tất cả kỹ năng') },
                    ...skills.map((s) => ({ value: String(s.id), label: formatSkillLabel(s.name, tr) })),
                  ]}
                />

                {activeTab !== 'passages' && (
                  <CustomSelect
                    fitContent
                    size="md"
                    value={questionType}
                    aria-label={tr('Dạng câu hỏi')}
                    onChange={(v) => {
                      setQuestionType(v);
                      setPage(1);
                    }}
                    options={[
                      { value: 'ALL', label: tr('Tất cả dạng câu') },
                      ...QUESTION_TYPE_KEYS.map((k) => ({
                        value: k,
                        label: formatQuestionTypeLabel(k, tr),
                      })),
                    ]}
                  />
                )}

                {(activeTab === 'v2-bank' || activeTab === 'passages') && (
                  <CustomSelect
                    fitContent
                    size="md"
                    value={publishStatus}
                    aria-label={tr('Trạng thái')}
                    onChange={(v) => {
                      setPublishStatus(v);
                      setPage(1);
                    }}
                    options={[
                      { value: 'ALL', label: tr('Tất cả trạng thái') },
                      ...FILTER_STATUS_KEYS.map((k) => ({
                        value: k,
                        label: tr(CONTENT_STATUS_META[k]?.label || k),
                      })),
                    ]}
                  />
                )}

                {activeTab === 'v2-bank' && (
                  <>
                    <CustomSelect
                      fitContent
                      size="md"
                      value={sourceType}
                      aria-label={tr('Nguồn')}
                      onChange={(v) => {
                        setSourceType(v);
                        setPage(1);
                      }}
                      options={[
                        { value: 'ALL', label: tr('Tất cả nguồn') },
                        ...SOURCE_TYPE_KEYS.map((src) => ({
                          value: src,
                          label: formatSourceTypeLabel(src, tr),
                        })),
                      ]}
                    />

                    <div className="flex items-center gap-3 px-1">
                      <Checkbox
                        label={tr('Của tôi')}
                        checked={onlyMine}
                        onChange={(e) => {
                          setOnlyMine(e.target.checked);
                          setPage(1);
                        }}
                      />
                      <Checkbox
                        label={tr('Bản cũ')}
                        checked={includeArchived}
                        onChange={(e) => {
                          setIncludeArchived(e.target.checked);
                          setPage(1);
                        }}
                      />
                    </div>
                  </>
                )}
              </>
            ) : undefined
          }
          actions={
            <div className="flex flex-wrap items-center gap-1.5">
              {hasFilters && (
                <Button variant="ghost" size="sm" icon={X} onClick={resetFilters}>
                  {tr('Xóa bộ lọc')}
                </Button>
              )}
              {activeTab === 'v2-bank' && (
                <>
                  <Button variant="outline" size="sm" icon={Download} onClick={() => handleExportBank('xlsx')}>
                    {tr('Xuất Excel')}
                  </Button>
                  <Button variant="outline" size="sm" icon={Download} onClick={() => handleExportBank('json')}>
                    {tr('Xuất JSON')}
                  </Button>
                </>
              )}
            </div>
          }
          refresh={{
            onRefresh: () => {
              if (activeTab === 'v2-bank') return v2Query.refetch({ cancelRefetch: true });
              if (activeTab === 'passages') return passagesQuery.refetch({ cancelRefetch: true });
              if (activeTab === 'approved') return approvedQuery.refetch({ cancelRefetch: true });
              return myDraftsQuery.refetch({ cancelRefetch: true });
            },
            refreshing:
              activeTab === 'v2-bank'
                ? v2Query.isFetching && !v2Query.isPending
                : activeTab === 'passages'
                  ? passagesQuery.isFetching && !passagesQuery.isPending
                  : activeTab === 'approved'
                    ? approvedQuery.isFetching && !approvedQuery.isPending
                    : myDraftsQuery.isFetching && !myDraftsQuery.isPending,
          }}
        />

        {activeTab === 'v2-bank' && (
          <DataRefreshBoundary
            query={v2Query}
            hasData={v2Rows.length > 0}
            context="lesson"
            loadingLabel={tr('Đang tải kho câu hỏi chuẩn…')}
            errorTitle={tr('Chưa tải được ngân hàng câu hỏi')}
          >
            {v2Rows.length === 0 ? (
              <ContextualEmptyState
                illustration="homework"
                title={hasFilters ? tr('Không tìm thấy câu hỏi phù hợp') : tr('Kho câu hỏi chuẩn chưa có mục nào')}
                description={tr('Soạn câu hỏi thủ công kèm Trợ lý AI hoặc nhập tệp Excel/JSON/ZIP/PDF để lưu nháp vào kho chung.')}
                action={
                  <Button
                    variant="primary"
                    icon={Sparkles}
                    onClick={() => setEditorModal({ mode: 'question', question: createBlankCanonicalQuestion('Vocabulary', 'N4') })}
                  >
                    {tr('Soạn câu hỏi đầu tiên')}
                  </Button>
                }
              />
            ) : (
              <DataPanel noPadding>
                <AdminDataTable
                  columns={v2Columns}
                  rows={v2Rows}
                  keyField="id"
                  page={page}
                  pageSize={pageSize}
                  total={v2TotalCount}
                  itemLabel={tr('câu hỏi')}
                  onPageChange={setPage}
                  onPageSizeChange={(nextSize) => {
                    setPageSize(nextSize);
                    setPage(1);
                  }}
                  onRowClick={(row) => setSelectedV2Question(row)}
                  rowActions={(row) => (
                    <AdminRowActions>
                      <AdminIconAction
                        action="view"
                        label={tr('Xem chi tiết')}
                        onClick={() => setSelectedV2Question(row)}
                      />
                      {['Draft', 'Rejected', 'ChangesRequested'].includes(row.publishStatus) && (
                        <>
                          <AdminIconAction
                            action="edit"
                            label={tr('Chỉnh sửa')}
                            disabled={openingEditId === row.id}
                            onClick={() => openV2Edit(row)}
                          />
                          <AdminIconAction
                            action="submit"
                            tone="brand"
                            label={tr('Gửi duyệt')}
                            onClick={() => submitMutation.mutate(row.id)}
                          />
                          <AdminIconAction
                            action="delete"
                            tone="danger"
                            label={tr('Xóa nháp')}
                            onClick={async () => {
                              const ok = await confirmAction({
                                title: tr('Xóa bản nháp câu hỏi?'),
                                description: tr('Bản nháp câu hỏi sẽ bị xóa khỏi ngân hàng và không thể khôi phục.'),
                                confirmLabel: tr('Xóa bản nháp'),
                                cancelLabel: tr('Giữ lại'),
                                tone: 'danger',
                              });
                              if (ok) deleteMutation.mutate(row.id);
                            }}
                          />
                        </>
                      )}
                      {['Published', 'Approved'].includes(row.publishStatus) && (
                        <AdminIconAction
                          action="version"
                          label={tr('Tạo phiên bản mới')}
                          onClick={() => versionMutation.mutate(row.id)}
                        />
                      )}
                    </AdminRowActions>
                  )}
                />
              </DataPanel>
            )}
          </DataRefreshBoundary>
        )}

        {activeTab === 'passages' && (
          <DataRefreshBoundary
            query={passagesQuery}
            hasData={passageRows.length > 0}
            context="lesson"
            loadingLabel={tr('Đang tải đoạn đọc và nhóm nghe…')}
            errorTitle={tr('Chưa tải được danh sách đoạn đọc / nhóm nghe')}
          >
            {passageRows.length === 0 ? (
              <ContextualEmptyState
                illustration="book"
                title={tr('Chưa có đoạn đọc hoặc nhóm nghe hiểu')}
                description={tr('Tạo đoạn đọc hiểu hoặc nhóm nghe hiểu liên kết nhiều câu hỏi mà không cần sao chép đoạn văn.')}
                action={
                  <Button
                    variant="primary"
                    icon={Plus}
                    onClick={() => setEditorModal({ mode: 'passage', passageGroup: createBlankPassageGroup('Reading', 'N4') })}
                  >
                    {tr('Tạo Đoạn đọc / Nhóm nghe')}
                  </Button>
                }
              />
            ) : (
              <DataPanel noPadding>
                <AdminDataTable
                  columns={passageColumns}
                  rows={passageRows}
                  keyField="id"
                  onRowClick={(row) => openPassageEditor(row.id)}
                  rowActions={(row) => (
                    <AdminRowActions>
                      <AdminIconAction
                        action="edit"
                        label={tr('Mở nhóm câu hỏi')}
                        disabled={openingEditId === `passage-${row.id}`}
                        onClick={() => openPassageEditor(row.id)}
                      />
                    </AdminRowActions>
                  )}
                />
              </DataPanel>
            )}
          </DataRefreshBoundary>
        )}

        {activeTab === 'approved' && (
          <DataRefreshBoundary
            query={approvedQuery}
            hasData={approvedRows.length > 0}
            context="lesson"
            loadingLabel={tr('Đang tải ngân hàng câu hỏi…')}
            errorTitle={tr('Chưa tải được ngân hàng câu hỏi')}
          >
            {approvedRows.length === 0 ? (
              <ContextualEmptyState
                illustration="search"
                title={hasFilters ? tr('Không tìm thấy câu hỏi phù hợp') : tr('Chưa có câu hỏi đề thi cũ')}
                description={tr('Hãy sử dụng tab "Kho câu hỏi chuẩn" để quản lý ngân hàng câu hỏi hợp nhất.')}
              />
            ) : (
              <DataPanel noPadding>
                <AdminDataTable
                  columns={approvedColumns}
                  rows={approvedRows}
                  keyField="id"
                  page={page}
                  pageSize={pageSize}
                  total={approvedTotalCount}
                  itemLabel={tr('câu hỏi')}
                  onPageChange={setPage}
                  onPageSizeChange={(nextSize) => {
                    setPageSize(nextSize);
                    setPage(1);
                  }}
                  onRowClick={(row) => setSelectedQuestion(row)}
                  rowActions={(row) => (
                    <AdminRowActions>
                      <AdminIconAction
                        action="view"
                        label={tr('Xem đáp án & chi tiết')}
                        onClick={() => setSelectedQuestion(row)}
                      />
                    </AdminRowActions>
                  )}
                />
              </DataPanel>
            )}
          </DataRefreshBoundary>
        )}

        {activeTab === 'drafts' && (
          <DataRefreshBoundary
            query={myDraftsQuery}
            hasData={draftExerciseRows.length > 0}
            context="lesson"
            loadingLabel={tr('Đang tải bộ câu hỏi của bạn…')}
            errorTitle={tr('Chưa tải được danh sách bộ câu hỏi')}
          >
            {draftExerciseRows.length === 0 ? (
              <ContextualEmptyState
                illustration="homework"
                title={tr('Chưa có bài luyện hay đề thi cũ nào')}
                description={tr('Các đề mới xây dựng bằng Trình tạo đề thi chuẩn sẽ hiển thị trực tiếp trong trang Xây đề thi.')}
              />
            ) : (
              <DataPanel noPadding>
                <AdminDataTable
                  columns={draftColumns}
                  rows={draftExerciseRows}
                  keyField="id"
                  rowActions={(row) => (
                    <AdminRowActions>
                      <AdminIconAction
                        action="edit"
                        label={tr('Mở trình soạn')}
                        onClick={() =>
                          navigate(
                            row.entityType === 'MockTest'
                              ? `/exam-builder/?editId=${row.targetEntityId}`
                              : `/content-manual/?type=PracticeExercise&editId=${row.targetEntityId}`,
                          )
                        }
                      />
                    </AdminRowActions>
                  )}
                />
              </DataPanel>
            )}
          </DataRefreshBoundary>
        )}

        {/* V2 Question Detail Modal */}
        <Modal
          open={Boolean(selectedV2Question)}
          onClose={() => setSelectedV2Question(null)}
          title={tr('Chi tiết câu hỏi chuẩn')}
          size="lg"
          variant="detail"
          footer={
            <div className="flex flex-wrap items-center justify-end gap-2">
              {selectedV2Question && ['Draft', 'Rejected', 'ChangesRequested'].includes(selectedV2Question.publishStatus) && (
                <Button
                  variant="secondary"
                  icon={Pencil}
                  onClick={() => {
                    const target = selectedV2Question;
                    setSelectedV2Question(null);
                    void openV2Edit(target);
                  }}
                >
                  {tr('Chỉnh sửa')}
                </Button>
              )}
              {selectedV2Question && ['Published', 'Approved'].includes(selectedV2Question.publishStatus) && (
                <Button
                  variant="secondary"
                  icon={GitBranch}
                  onClick={() => {
                    const id = selectedV2Question.id;
                    setSelectedV2Question(null);
                    versionMutation.mutate(id);
                  }}
                >
                  {tr('Tạo phiên bản v+1')}
                </Button>
              )}
              <Button onClick={() => setSelectedV2Question(null)}>{tr('Đóng')}</Button>
            </div>
          }
        >
          {selectedV2Question && (
            <div className="space-y-4">
              <OverlayCard className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="neutral" size="sm" icon={false}>{selectedV2Question.certificateLevelCode}</Badge>
                  <Badge tone="info" size="sm" icon={false}>{formatSkillLabel(selectedV2Question.skillName, tr)}</Badge>
                  <Badge tone="brand" size="sm" icon={false}>{formatTemplateKindLabel(selectedV2Question.templateKind, tr)}</Badge>
                  <AdminStatusBadge
                    status={selectedV2Question.publishStatus}
                    label={`${tr(getContentStatusMeta(selectedV2Question.publishStatus).label)} · v${selectedV2Question.version || 1}`}
                    tone={getContentStatusMeta(selectedV2Question.publishStatus).tone}
                  />
                  {selectedV2Question.aiProvenance?.aiAssisted && (
                    <Badge tone="warning" size="sm" icon={false}>{tr('Trợ lý AI')}: {selectedV2Question.aiProvenance.model || tr('Hỗ trợ biên soạn')}</Badge>
                  )}
                </div>

                {selectedV2Question.passage?.passageText && (
                  <div className="rp-overlay-inset p-3 text-sm">
                    <p className="text-xs font-semibold uppercase text-rp-text-muted">{selectedV2Question.passage.title}</p>
                    <RichQuestionText as="p" text={selectedV2Question.passage.passageText} className="rp-jp mt-1 whitespace-pre-wrap" />
                  </div>
                )}

                <RichQuestionText as="p" text={selectedV2Question.questionText} className="rp-jp whitespace-pre-wrap text-base font-medium text-rp-text" />

                {selectedV2Question.audioUrl && (
                  <div className="rp-overlay-inset space-y-1 p-3">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-rp-text-muted">
                      <Volume2 className="h-4 w-4" />
                      <span>{tr('Tệp âm thanh')}</span>
                    </div>
                    <audio controls src={selectedV2Question.audioUrl} className="w-full" />
                    {selectedV2Question.audioTranscript && (
                      <p className="mt-2 whitespace-pre-wrap text-xs text-rp-text-2">
                        <strong>{tr('Lời thoại')}:</strong> {selectedV2Question.audioTranscript}
                      </p>
                    )}
                  </div>
                )}
              </OverlayCard>

              {selectedV2Question.options?.length > 0 && (
                <OverlayCard className="space-y-2.5">
                  <p className="text-xs font-bold uppercase tracking-wide text-rp-text-2">{tr('Các đáp án')}</p>
                  {selectedV2Question.options.map((opt, idx) => (
                    <div
                      key={idx}
                      className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm ${
                        opt.isCorrect ? 'border-emerald-300 bg-emerald-50/80 text-emerald-950' : 'border-[var(--rp-drawer-inset-border)] bg-[var(--rp-drawer-inset-bg)] text-rp-text'
                      }`}
                    >
                      {opt.isCorrect && <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />}
                      <RichQuestionText as="span" text={opt.optionText} className="rp-jp" />
                    </div>
                  ))}
                </OverlayCard>
              )}

              {selectedV2Question.skillMetadata?.acceptedAnswers?.filter(Boolean).length > 0 && (
                <Banner tone="success" title={tr('Đáp án chấp nhận (Điền khuyết)')}>
                  {selectedV2Question.skillMetadata.acceptedAnswers.filter(Boolean).join(' · ')}
                </Banner>
              )}

              {selectedV2Question.skillMetadata?.orderingAnswer?.filter(Boolean).length > 0 && (
                <Banner tone="success" title={tr('Thứ tự đúng (Sắp xếp ★)')}>
                  {selectedV2Question.skillMetadata.orderingAnswer.join(' / ')}
                </Banner>
              )}

              {selectedV2Question.explanation && (
                <OverlayCard className="text-sm">
                  <p className="text-xs font-semibold text-rp-brand-strong">{tr('Giải thích')}</p>
                  <RichQuestionText as="p" text={selectedV2Question.explanation} className="mt-1 whitespace-pre-wrap" />
                </OverlayCard>
              )}
            </div>
          )}
        </Modal>

        {/* Legacy Question Detail Modal */}
        <Modal
          open={Boolean(selectedQuestion)}
          onClose={() => setSelectedQuestion(null)}
          title={tr('Chi tiết câu hỏi')}
          size="lg"
          variant="detail"
          footer={
            <div className="flex justify-end">
              <Button onClick={() => setSelectedQuestion(null)}>{tr('Đóng')}</Button>
            </div>
          }
        >
          {detailQuery.isPending ? (
            <SakuraLoader variant="section" context="lesson" delay={120} />
          ) : detailQuery.isError ? (
            <ContextualErrorState
              compact
              error={detailQuery.error}
              title={tr('Không tải được chi tiết câu hỏi')}
              onRetry={() => detailQuery.refetch()}
            />
          ) : detailData ? (
            <div className="space-y-4">
              <OverlayCard className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  {detailData.jlptLevelName && <Badge tone="neutral" size="sm" icon={false}>{detailData.jlptLevelName}</Badge>}
                  {detailData.skillName && <Badge tone="info" size="sm" icon={false}>{formatSkillLabel(detailData.skillName, tr)}</Badge>}
                  <Badge tone="brand" size="sm" icon={false}>
                    {formatQuestionTypeLabel(detailData.questionType, tr)}
                  </Badge>
                </div>
                <p className="rp-jp whitespace-pre-wrap text-base font-medium text-rp-text">{detailData.questionText}</p>
                {detailData.audioUrl && <audio controls src={detailData.audioUrl} className="w-full" />}
              </OverlayCard>
              {Array.isArray(detailData.options) && detailData.options.length > 0 && (
                <OverlayCard className="space-y-2">
                  {detailData.options.map((opt) => (
                    <div
                      key={opt.optionId}
                      className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm ${
                        opt.isCorrect ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-[var(--rp-drawer-inset-border)] bg-[var(--rp-drawer-inset-bg)] text-rp-text'
                      }`}
                    >
                      {opt.isCorrect && <CheckCircle2 className="h-4 w-4 text-emerald-600" />}
                      <span className="rp-jp">{opt.optionText}</span>
                    </div>
                  ))}
                </OverlayCard>
              )}
            </div>
          ) : null}
        </Modal>

        {/* Authoring / Editing Modal */}
        <Modal
          open={Boolean(editorModal)}
          onClose={() => setEditorModal(null)}
          title={
            editorModal?.mode === 'passage'
              ? tr('Biên soạn Đoạn đọc / Nhóm câu nghe')
              : tr('Biên soạn câu hỏi chuẩn (5 kỹ năng + AI)')
          }
          size="xl"
          variant="workspace"
        >
          {editorModal && (
            <SkillQuestionEditor
              mode={editorModal.mode}
              initialQuestion={editorModal.question}
              initialPassageGroup={editorModal.passageGroup}
              onSaved={() => invalidateBank()}
              onSubmitted={() => {
                invalidateBank();
                setEditorModal(null);
              }}
            />
          )}
        </Modal>
      </PageContainer>
    </ContentAuthorShell>
  );
}
