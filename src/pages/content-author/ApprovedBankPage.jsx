import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { Eye, Pencil, Plus, Search, Send, Volume2 } from 'lucide-react';
import { api } from '@/api/client.js';
import { useAuth } from '@/app/auth/authContext.js';
import { ContentAuthorShell } from '@/layouts';
import {
  ActiveFilterBar,
  AlertDialog,
  Badge,
  Banner,
  Button,
  ContextualEmptyState,
  ContextualErrorState,
  CustomSelect,
  DataRefreshBoundary,
  FilterChip,
  FilterPopover,
  FilterPopoverSection,
  Modal,
  OverlayCard,
  RowActions,
  SakuraLoader,
  UnifiedToolbar,
  confirmAction,
  notify,
} from '@/components/ui';
import { AdminDataTable, AdminStatusBadge, AdminWorkspace } from '@/features/admin/components/AdminPrimitives.jsx';
import {
  ContentForm,
  ContentPreviewPanel,
} from '@/features/content-author/components/ManualContentForm.jsx';
import {
  getSharedBankDetail,
  searchUnifiedAuthorContent,
} from '@/features/content-author/api/sharedBankApi.js';
import { useAuthorLookups } from '@/features/content-author/hooks/useAuthorLookups.js';
import {
  PRIMARY_AUTHOR_STATUS_OPTIONS,
  formatDisplayTitle,
  formatSkillLabel,
  getAuthorStatusMeta,
  isAuthorNeedsRevisionStatus,
} from '@/features/content-author/utils/authorStatus.js';
import { normalizeKeys } from '@/features/content-author/utils/contentModel.js';
import { invalidateSidebarCounters } from '@/features/sidebar-counters/api/sidebarCountersApi.js';
import { formatVnDateTime } from '@/utils/vnDateTime.js';
import { useLocale } from '@/locales/locale.js';

const MODAL_TITLES = {
  Vocabulary: {
    detail: 'Chi tiết từ vựng',
    create: 'Tạo từ vựng',
    edit: 'Chỉnh sửa từ vựng',
    propose: 'Đề xuất chỉnh sửa từ vựng',
  },
  Kanji: {
    detail: 'Chi tiết Hán tự',
    create: 'Tạo Hán tự',
    edit: 'Chỉnh sửa Hán tự',
    propose: 'Đề xuất chỉnh sửa Hán tự',
  },
  Grammar: {
    detail: 'Chi tiết ngữ pháp',
    create: 'Tạo ngữ pháp',
    edit: 'Chỉnh sửa ngữ pháp',
    propose: 'Đề xuất chỉnh sửa ngữ pháp',
  },
  Lesson: {
    detail: 'Chi tiết bài học',
    create: 'Tạo bài học',
    edit: 'Chỉnh sửa bài học',
    propose: 'Đề xuất chỉnh sửa bài học',
  },
};

const CREATE_LABELS = {
  Vocabulary: 'Tạo từ vựng',
  Kanji: 'Tạo Hán tự',
  Grammar: 'Tạo ngữ pháp',
  Lesson: 'Tạo bài học',
};

const EMPTY_TITLES = {
  Vocabulary: 'Chưa có từ vựng nào',
  Kanji: 'Chưa có Hán tự nào',
  Grammar: 'Chưa có mẫu ngữ pháp nào',
  Lesson: 'Chưa có bài học nào',
};

const EMPTY_DESCRIPTIONS = {
  Vocabulary: 'Bấm "Tạo từ vựng" để thêm mới và gửi Quản trị viên xét duyệt.',
  Kanji: 'Bấm "Tạo Hán tự" để thêm mới và gửi Quản trị viên xét duyệt.',
  Grammar: 'Bấm "Tạo ngữ pháp" để thêm mới và gửi Quản trị viên xét duyệt.',
  Lesson: 'Bấm "Tạo bài học" để thêm mới và gửi Quản trị viên xét duyệt.',
};

const SEARCH_PLACEHOLDERS = {
  Vocabulary: 'Tìm từ vựng, cách đọc, nghĩa…',
  Kanji: 'Tìm chữ Hán, Hán Việt, âm đọc, nghĩa…',
  Grammar: 'Tìm mẫu ngữ pháp, giải thích…',
  Lesson: 'Tìm tên bài học, mô tả…',
};

function mapSharedDetailToFormInitial(type, detail, levels, fallbackLevelId) {
  const firstCode = String(detail?.jlptLevelName || '')
    .split(',')[0]
    ?.trim()
    ?.toUpperCase();
  const matchedLevel = levels.find((l) => String(l.code || '').toUpperCase() === firstCode);
  const certificateLevelId = detail?.certificateLevelId || matchedLevel?.id || fallbackLevelId || null;

  if (type === 'Kanji') {
    return {
      certificateLevelId,
      character: detail?.character || '',
      meaning: detail?.meaning || '',
      sinoVietnamese: detail?.sinoVietnamese || '',
      onYomi: detail?.onYomi || '',
      kunYomi: detail?.kunYomi || '',
      strokeCount: detail?.strokeCount || undefined,
      strokeOrderImageUrl: detail?.strokeOrderUrl || detail?.strokeOrderImageUrl || '',
      audioUrl: detail?.audioUrl || '',
    };
  }
  if (type === 'Grammar') {
    return {
      certificateLevelId,
      title: detail?.title || '',
      structure: detail?.structure || '',
      usageNotes: detail?.explanation || detail?.usageNotes || '',
      exampleSentence: detail?.exampleSentence || '',
      exampleSentenceMeaning: detail?.exampleSentenceMeaning || '',
    };
  }
  if (type === 'Lesson') {
    return {
      certificateLevelId,
      languageSkillId: detail?.languageSkillId || null,
      title: detail?.title || '',
      description: detail?.description || '',
      sortOrder: detail?.sortOrder ?? 1,
    };
  }
  return {
    certificateLevelId,
    word: detail?.word || '',
    reading: detail?.reading || '',
    meaning: detail?.meaning || '',
    exampleSentence: detail?.exampleSentence || '',
    exampleSentenceMeaning: detail?.exampleSentenceMeaning || '',
    audioUrl: detail?.audioUrl || '',
  };
}

function getRowDisplayTitle(row, tr) {
  if (!row) return '';
  return formatDisplayTitle(row.word || row.character || row.structure || row.title, tr);
}

function DefaultBankDetail({ data, manualType, status, updatedAt }) {
  const { tr, trf } = useLocale();
  if (!data) return null;

  const isKanji = manualType === 'Kanji';
  const isGrammar = manualType === 'Grammar';
  const isLesson = manualType === 'Lesson';
  const meta = getAuthorStatusMeta(status || 'Approved');

  const lessonCountParts = isLesson
    ? [
        data.vocabularyCount > 0 ? trf('{0} từ vựng', { 0: data.vocabularyCount }) : null,
        data.kanjiCount > 0 ? trf('{0} Hán tự', { 0: data.kanjiCount }) : null,
        data.grammarCount > 0 ? trf('{0} ngữ pháp', { 0: data.grammarCount }) : null,
      ].filter(Boolean)
    : [];

  return (
    <div className="space-y-4">
      <OverlayCard className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <AdminStatusBadge tone={meta.tone} label={tr(meta.label)} />
            {data.jlptLevelName && (
              <Badge tone="brand" size="sm" icon={false}>{data.jlptLevelName}</Badge>
            )}
            {data.skillName && (
              <Badge tone="info" size="sm" icon={false}>{formatSkillLabel(data.skillName, tr)}</Badge>
            )}
            {data.partOfSpeech && (
              <Badge tone="neutral" size="sm" icon={false}>{data.partOfSpeech}</Badge>
            )}
            {isKanji && data.strokeCount ? (
              <Badge tone="neutral" size="sm" icon={false}>{data.strokeCount} {tr('nét')}</Badge>
            ) : null}
          </div>
          {updatedAt && (
            <span className="text-xs text-rp-text-muted">
              {tr('Cập nhật')}: {formatVnDateTime(updatedAt)}
            </span>
          )}
        </div>

        {isLesson ? (
          <div className="space-y-2.5">
            <p className="text-lg font-bold text-rp-text">{data.title}</p>
            <div className="flex flex-wrap gap-2 text-xs text-rp-text-muted">
              {data.topicTitle && (
                <span>
                  {tr('Chủ đề')}: <strong className="text-rp-text-2">{data.topicTitle}</strong>
                </span>
              )}
              {data.estimatedMinutes ? <span>· {data.estimatedMinutes} {tr('phút')}</span> : null}
              {lessonCountParts.length > 0 && <span>· {lessonCountParts.join(' · ')}</span>}
            </div>
            {data.description && (
              <p className="whitespace-pre-line text-sm leading-6 text-rp-text">{data.description}</p>
            )}
            {data.learningObjectives && (
              <div className="border-t border-rp-line pt-2.5">
                <p className="text-xs font-semibold text-rp-text-muted">{tr('Mục tiêu bài học')}</p>
                <p className="mt-1 whitespace-pre-line text-sm leading-6 text-rp-text-2">{data.learningObjectives}</p>
              </div>
            )}
          </div>
        ) : isKanji ? (
          <div className="flex flex-wrap items-start gap-4 pt-1">
            <div className="rp-jp flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border border-rp-brand-border bg-rp-brand-tint text-4xl font-bold text-rp-brand-strong">
              {data.character}
            </div>
            <div className="min-w-0 flex-1 space-y-1.5 text-sm">
              <p className="text-base font-bold text-rp-text">{data.meaning}</p>
              {data.sinoVietnamese && (
                <p className="text-xs text-rp-text-2">
                  <strong>{tr('Âm Hán Việt')}:</strong> {data.sinoVietnamese}
                </p>
              )}
              {data.onYomi && (
                <p className="rp-jp text-xs text-rp-text-2">
                  <strong>{tr('Âm On')}:</strong> {data.onYomi}
                </p>
              )}
              {data.kunYomi && (
                <p className="rp-jp text-xs text-rp-text-2">
                  <strong>{tr('Âm Kun')}:</strong> {data.kunYomi}
                </p>
              )}
            </div>
          </div>
        ) : isGrammar ? (
          <div className="space-y-2.5">
            <div>
              <p className="text-xs font-semibold text-rp-brand-strong">{tr('Cấu trúc')}</p>
              <p className="rp-jp mt-1 text-lg font-bold text-rp-text">{data.structure || data.title}</p>
              {data.title && data.structure && data.title !== data.structure && (
                <p className="mt-1 text-sm text-rp-text-2">{data.title}</p>
              )}
            </div>
            {(data.explanation || data.usageNotes) && (
              <div className="border-t border-rp-line pt-2.5">
                <p className="text-xs font-semibold text-rp-text-muted">{tr('Giải thích & cách dùng')}</p>
                <p className="mt-1 whitespace-pre-line text-sm leading-6 text-rp-text">{data.explanation || data.usageNotes}</p>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-1.5">
            <p className="rp-jp text-2xl font-bold text-rp-text">{data.word}</p>
            {data.reading && (
              <p className="rp-jp text-sm font-semibold text-rp-brand-strong">{data.reading}</p>
            )}
            <p className="text-sm leading-6 text-rp-text">{data.meaning}</p>
          </div>
        )}
      </OverlayCard>

      {data.exampleSentence && (
        <OverlayCard className="space-y-1.5">
          <p className="text-xs font-semibold uppercase tracking-wider text-rp-text-muted">{tr('Câu ví dụ')}</p>
          <p className="rp-jp text-sm font-medium text-rp-text">{data.exampleSentence}</p>
          {data.exampleSentenceMeaning && (
            <p className="text-xs text-rp-text-2">{data.exampleSentenceMeaning}</p>
          )}
        </OverlayCard>
      )}

      {data.strokeOrderUrl && (
        <OverlayCard className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-rp-text-muted">{tr('Thứ tự nét viết')}</p>
          <img
            src={data.strokeOrderUrl}
            alt={data.character || ''}
            className="max-h-40 rounded-lg border border-rp-line bg-rp-surface object-contain p-2"
          />
        </OverlayCard>
      )}

      {data.audioUrl && (
        <OverlayCard className="flex items-center gap-3">
          <Volume2 className="h-4 w-4 shrink-0 text-rp-brand-strong" />
          <audio controls src={data.audioUrl} className="h-8 w-full" />
        </OverlayCard>
      )}
    </div>
  );
}

export default function ApprovedBankPage({
  page: pageName,
  breadcrumb,
  title,
  manualType = 'Vocabulary',
  itemLabel = 'mục',
  endpoint,
  detailEndpoint,
  columns,
}) {
  const { tr, trf } = useLocale();
  const { user } = useAuth();
  const userId = user?.userId ?? user?.id;
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const editIdParam = searchParams.get('editId');
  const scopeParam = searchParams.get('scope');
  const formId = useId();

  const defaultSort = manualType === 'Lesson' ? 'order' : 'recent';

  const [keyword, setKeyword] = useState('');
  const [debouncedKeyword, setDebouncedKeyword] = useState('');
  const [scopeFilter, setScopeFilter] = useState(() => (editIdParam || scopeParam === 'mine' ? 'mine' : 'all'));
  const [levelId, setLevelId] = useState('ALL');
  const [skillId, setSkillId] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState(defaultSort);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // Single unified modal state across detail, create, edit, propose (zero Drawer / zero stacked Modal)
  const [modalState, setModalState] = useState(null); // { mode: 'detail' | 'create' | 'edit' | 'propose', row?, record?, initial?, targetEntityId? }
  const [modalPreviewMode, setModalPreviewMode] = useState(false);
  const [formDirty, setFormDirty] = useState(false);
  const [formMeta, setFormMeta] = useState({
    isDirty: false,
    readOnly: false,
    submitActionLabel: 'Gửi duyệt',
    saveStatusLabel: '',
    previewMode: false,
  });
  const [deleteTarget, setDeleteTarget] = useState(null);
  const handledDeepLinkRef = useRef(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedKeyword(keyword.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [keyword]);

  const { levels, skills, data: lookupsData } = useAuthorLookups();
  const defaultCreateLevelId = (levelId !== 'ALL' ? Number(levelId) : null) || levels[0]?.id || null;
  const createLabel = tr(CREATE_LABELS[manualType] || 'Tạo mới');
  const resolvedDetailEndpoint = detailEndpoint || endpoint.replace(/\/search$/i, '');

  const unifiedQuery = useQuery({
    queryKey: [
      'author-unified-content',
      manualType,
      userId,
      debouncedKeyword,
      levelId,
      skillId,
      statusFilter,
      scopeFilter,
      sortBy,
      page,
      pageSize,
    ],
    queryFn: () =>
      searchUnifiedAuthorContent(manualType, {
        keyword: debouncedKeyword || undefined,
        jlptLevelId: levelId !== 'ALL' ? Number(levelId) : undefined,
        skillId: manualType === 'Lesson' && skillId !== 'ALL' ? Number(skillId) : undefined,
        status: statusFilter,
        scope: scopeFilter,
        sortBy,
        page,
        pageSize,
      }),
    enabled: Boolean(userId),
    placeholderData: (previous) => previous,
  });

  const detailRow = modalState?.mode === 'detail' ? modalState.row : null;
  const detailQuery = useQuery({
    queryKey: ['author-unified-detail', manualType, detailRow?.canonicalId],
    queryFn: async () => {
      if (!detailRow) return null;
      if (detailRow.sourceKind === 'Entity' && detailRow.entityId) {
        const entityDetail = await getSharedBankDetail(resolvedDetailEndpoint, detailRow.entityId);
        let proposalDetail = null;
        if (detailRow.pendingProposalId) {
          try {
            const pRes = await api.get(`/content-author/manual/items/detail/${detailRow.pendingProposalId}`);
            proposalDetail = normalizeKeys(pRes?.result ?? pRes);
          } catch {
            proposalDetail = null;
          }
        }
        return { kind: 'Entity', entity: entityDetail, proposal: proposalDetail };
      }
      if (detailRow.approvalRequestId) {
        const res = await api.get(`/content-author/manual/items/detail/${detailRow.approvalRequestId}`);
        return { kind: 'Request', request: normalizeKeys(res?.result ?? res) };
      }
      return null;
    },
    enabled: Boolean(detailRow?.canonicalId),
  });

  useEffect(() => {
    if (!editIdParam || handledDeepLinkRef.current === editIdParam || !userId) return;
    handledDeepLinkRef.current = editIdParam;
    let active = true;
    Promise.all([
      api.get(`/content-author/manual/items/detail/${editIdParam}`),
      api.get(`/content-author/manual/items/${manualType}`).catch(() => null),
    ])
      .then(([detailRes, listRes]) => {
        if (!active) return;
        const list = Array.isArray(listRes) ? listRes : listRes?.result || [];
        const matched = list.find((item) => String(item.id) === String(editIdParam)) || {
          id: Number(editIdParam),
          status: 'ChangesRequested',
        };
        setFormDirty(false);
        setModalPreviewMode(false);
        setModalState({
          mode: 'edit',
          record: matched,
          initial: normalizeKeys(detailRes?.result ?? detailRes),
        });
      })
      .catch((err) => {
        if (active) notify.apiError(err, 'Không mở được mục cần chỉnh sửa');
      });
    return () => {
      active = false;
    };
  }, [editIdParam, manualType, userId]);

  const invalidateAuthorCaches = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['author-unified-content', manualType] }),
      queryClient.invalidateQueries({ queryKey: ['manual-content-items', userId, manualType] }),
      queryClient.invalidateQueries({ queryKey: ['content-approvals-mine'] }),
      queryClient.invalidateQueries({ queryKey: ['approved-bank', endpoint] }),
      invalidateSidebarCounters(queryClient),
    ]);
  };

  const submitMutation = useMutation({
    mutationFn: async (payload) => {
      const isEdit = modalState?.mode === 'edit' && modalState?.record?.id;
      const isPropose = modalState?.mode === 'propose' && modalState?.targetEntityId;
      notify.loading('Đang gửi nội dung để xét duyệt…', '', { key: 'bank-submit', maxWaitMs: 30000 });
      if (isEdit) {
        return api.put(`/content-author/manual/items/${manualType}/${modalState.record.id}?submitForReview=true`, payload);
      }
      const query = isPropose
        ? `?submitForReview=true&targetEntityId=${encodeURIComponent(modalState.targetEntityId)}`
        : '?submitForReview=true';
      return api.post(`/content-author/manual/items/${manualType}${query}`, payload);
    },
    onSuccess: async () => {
      const wasPropose = modalState?.mode === 'propose';
      setFormDirty(false);
      setModalPreviewMode(false);
      setModalState(null);
      if (editIdParam) {
        const next = new URLSearchParams(searchParams);
        next.delete('editId');
        setSearchParams(next, { replace: true });
      }
      notify.success(
        wasPropose ? 'Đã gửi đề xuất chỉnh sửa để Quản trị viên xét duyệt.' : 'Đã gửi học liệu để xét duyệt.',
        '',
        { key: 'bank-submit', replace: true },
      );
      await invalidateAuthorCaches();
    },
    onError: (err) => notify.apiError(err, 'Không thể gửi duyệt nội dung', { key: 'bank-submit', replace: true }),
  });

  const submitLegacyDraftMutation = useMutation({
    mutationFn: async (requestId) => {
      notify.loading('Đang gửi duyệt…', '', { key: 'bank-legacy-submit', maxWaitMs: 30000 });
      return api.post(`/content-author/manual/items/${requestId}/submit`);
    },
    onSuccess: async () => {
      notify.success('Đã gửi học liệu để xét duyệt.', '', { key: 'bank-legacy-submit', replace: true });
      await invalidateAuthorCaches();
    },
    onError: (err) => notify.apiError(err, 'Không thể gửi duyệt', { key: 'bank-legacy-submit', replace: true }),
  });

  const deleteMineMutation = useMutation({
    mutationFn: (requestId) => api.delete(`/content-author/manual/items/${requestId}`),
    onSuccess: async () => {
      setDeleteTarget(null);
      notify.success('Đã xóa nội dung.', '', { key: 'bank-mine-delete' });
      await invalidateAuthorCaches();
    },
    onError: (err) => notify.apiError(err, 'Không thể xóa mục này', { key: 'bank-mine-delete' }),
  });

  const rows = useMemo(() => unifiedQuery.data?.items || [], [unifiedQuery.data]);
  const totalCount = unifiedQuery.data?.totalCount ?? rows.length;
  const unfilteredTotalCount = unifiedQuery.data?.unfilteredTotalCount ?? totalCount;
  const hasLegacyDrafts = Boolean(unifiedQuery.data?.hasLegacyDrafts);

  const openCreateModal = () => {
    submitMutation.reset();
    setFormDirty(false);
    setModalPreviewMode(false);
    setModalState({
      mode: 'create',
      initial: { certificateLevelId: defaultCreateLevelId },
    });
  };

  const openDetailModal = (row) => {
    submitMutation.reset();
    setFormDirty(false);
    setModalPreviewMode(false);
    setModalState({ mode: 'detail', row });
  };

  const openEditRequestModal = async (requestId, statusMeta, reviewNote, targetEntityId = null) => {
    submitMutation.reset();
    try {
      const res = await api.get(`/content-author/manual/items/detail/${requestId}`);
      setFormDirty(false);
      setModalPreviewMode(false);
      setModalState({
        mode: 'edit',
        targetEntityId,
        record: { id: requestId, status: statusMeta || 'ChangesRequested', reviewNote: reviewNote || null },
        initial: normalizeKeys(res?.result ?? res),
      });
    } catch (err) {
      notify.apiError(err, 'Không tải được chi tiết nội dung');
    }
  };

  const openProposeFromEntity = async (row) => {
    submitMutation.reset();
    if (row.pendingProposalId && (row.pendingProposalStatus === 'ChangesRequested' || row.pendingProposalStatus === 'Draft')) {
      await openEditRequestModal(row.pendingProposalId, row.pendingProposalStatus, row.reviewNote, row.entityId);
      return;
    }
    try {
      const detail = await getSharedBankDetail(resolvedDetailEndpoint, row.entityId);
      setFormDirty(false);
      setModalPreviewMode(false);
      setModalState({
        mode: 'propose',
        targetEntityId: row.entityId,
        record: { status: 'Approved' },
        initial: mapSharedDetailToFormInitial(manualType, detail || row, levels, defaultCreateLevelId),
      });
    } catch (err) {
      notify.apiError(err, 'Không tải được dữ liệu để đề xuất chỉnh sửa');
    }
  };

  const handleRowPencilAction = (row) => {
    if (row.sourceKind === 'Entity') {
      void openProposeFromEntity(row);
    } else if (row.approvalRequestId) {
      void openEditRequestModal(row.approvalRequestId, row.status, row.reviewNote);
    }
  };

  const confirmCloseModal = async () => {
    if (submitMutation.isPending) return false;
    if (modalState?.mode === 'detail' || !formDirty) return true;
    return confirmAction({
      title: 'Bỏ thay đổi chưa gửi?',
      description: 'Nội dung bạn đang biên soạn chưa được gửi duyệt.',
      confirmLabel: 'Bỏ thay đổi',
      cancelLabel: 'Tiếp tục chỉnh sửa',
      tone: 'brand',
    });
  };

  const requestCloseModal = async () => {
    const allowed = await confirmCloseModal();
    if (!allowed) return;
    setFormDirty(false);
    setModalPreviewMode(false);
    setModalState(null);
    if (editIdParam) {
      const next = new URLSearchParams(searchParams);
      next.delete('editId');
      setSearchParams(next, { replace: true });
    }
  };

  const statusFilterOptions = useMemo(() => {
    const opts = [
      { value: 'ALL', label: tr('Tất cả') },
      ...PRIMARY_AUTHOR_STATUS_OPTIONS.filter((o) => o.value !== 'ALL').map((opt) => ({
        value: opt.value,
        label: tr(opt.label),
      })),
    ];
    if (hasLegacyDrafts) {
      opts.push({ value: 'Draft', label: tr('Chưa gửi duyệt') });
    }
    return opts;
  }, [hasLegacyDrafts, tr]);

  const sortOptions = useMemo(() => {
    const list = [
      { value: 'recent', label: tr('Mới cập nhật') },
      { value: 'name', label: tr('Tên A–Z') },
      { value: 'oldest', label: tr('Cũ nhất') },
    ];
    if (manualType === 'Lesson') {
      list.unshift({ value: 'order', label: tr('Thứ tự bài học') });
    }
    return list;
  }, [manualType, tr]);

  const activeAdvancedFilterCount =
    (statusFilter !== 'ALL' ? 1 : 0) +
    (scopeFilter !== 'all' ? 1 : 0) +
    (levelId !== 'ALL' ? 1 : 0) +
    (manualType === 'Lesson' && skillId !== 'ALL' ? 1 : 0) +
    (sortBy !== defaultSort ? 1 : 0);

  const hasFilters = keyword.trim() !== '' || activeAdvancedFilterCount > 0;

  const resetFilters = () => {
    setKeyword('');
    setDebouncedKeyword('');
    setStatusFilter('ALL');
    setScopeFilter('all');
    setLevelId('ALL');
    setSkillId('ALL');
    setSortBy(defaultSort);
    setPage(1);
  };

  const activeChips = useMemo(() => {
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
    if (scopeFilter !== 'all') {
      chips.push({
        key: 'scope',
        label: `${tr('Phạm vi')}: ${tr('Nội dung của tôi')}`,
        onClear: () => {
          setScopeFilter('all');
          setPage(1);
        },
      });
    }
    if (statusFilter !== 'ALL') {
      const lbl = statusFilterOptions.find((o) => o.value === statusFilter)?.label || statusFilter;
      chips.push({
        key: 'status',
        label: `${tr('Trạng thái')}: ${lbl}`,
        onClear: () => {
          setStatusFilter('ALL');
          setPage(1);
        },
      });
    }
    if (levelId !== 'ALL') {
      const code = levels.find((l) => String(l.id) === String(levelId))?.code || levelId;
      chips.push({
        key: 'level',
        label: `${tr('Cấp độ')}: ${code}`,
        onClear: () => {
          setLevelId('ALL');
          setPage(1);
        },
      });
    }
    if (manualType === 'Lesson' && skillId !== 'ALL') {
      const sk = skills.find((s) => String(s.id) === String(skillId));
      chips.push({
        key: 'skill',
        label: `${tr('Kỹ năng')}: ${formatSkillLabel(sk?.name, tr)}`,
        onClear: () => {
          setSkillId('ALL');
          setPage(1);
        },
      });
    }
    if (sortBy !== defaultSort) {
      const sortLbl = sortOptions.find((o) => o.value === sortBy)?.label || sortBy;
      chips.push({
        key: 'sort',
        label: `${tr('Sắp xếp')}: ${sortLbl}`,
        onClear: () => {
          setSortBy(defaultSort);
          setPage(1);
        },
      });
    }
    return chips;
  }, [defaultSort, keyword, levelId, levels, manualType, scopeFilter, skillId, skills, sortBy, sortOptions, statusFilter, statusFilterOptions, tr]);

  const unifiedColumns = useMemo(
    () => [
      ...columns.map((col) => ({
        ...col,
        key: col.key,
        header: col.header ?? tr(col.label),
        render: col.render || ((row) => row[col.key] || '—'),
      })),
      {
        key: 'status',
        header: tr('Trạng thái'),
        align: 'center',
        compact: true,
        render: (row) => {
          const meta = getAuthorStatusMeta(row.status);
          const proposalHint = row.hasPendingProposal
            ? row.pendingProposalStatus === 'ChangesRequested'
              ? tr('Đề xuất cần chỉnh sửa')
              : row.pendingProposalStatus === 'Draft'
                ? tr('Có đề xuất nháp')
                : tr('Có đề xuất đang chờ duyệt')
            : null;
          const feedbackHint = !proposalHint && row.hasReviewFeedback && isAuthorNeedsRevisionStatus(row.status);
          return (
            <div className="inline-flex flex-col items-center gap-0.5">
              <AdminStatusBadge tone={meta.tone} label={tr(meta.label)} />
              {proposalHint && (
                <span className="whitespace-nowrap text-[11px] font-medium text-rp-brand-strong">
                  {proposalHint}
                </span>
              )}
              {feedbackHint && (
                <span className="whitespace-nowrap text-[11px] font-medium text-rp-warning">
                  {tr('Có phản hồi')}
                </span>
              )}
            </div>
          );
        },
      },
    ],
    [columns, tr],
  );

  const modalTitle = modalState
    ? tr(MODAL_TITLES[manualType]?.[modalState.mode] || CREATE_LABELS[manualType] || 'Chi tiết')
    : '';

  const renderDetailModalBody = () => {
    if (detailQuery.isPending) {
      return <SakuraLoader variant="section" context="lesson" delay={120} />;
    }
    if (detailQuery.isError) {
      return (
        <ContextualErrorState
          compact
          error={detailQuery.error}
          title={tr('Không tải được chi tiết mục này')}
          onRetry={() => detailQuery.refetch()}
        />
      );
    }

    const row = modalState.row;
    const detailResult = detailQuery.data;

    return (
      <div className="space-y-4">
        {row.reviewNote && (
          <Banner
            tone={
              row.status === 'ChangesRequested' || row.pendingProposalStatus === 'ChangesRequested'
                ? 'warning'
                : 'info'
            }
            title={tr('Phản hồi từ Quản trị viên')}
          >
            {row.reviewNote}
          </Banner>
        )}

        {row.hasPendingProposal && (
          <Banner
            tone="info"
            title={
              row.pendingProposalStatus === 'ChangesRequested'
                ? tr('Đề xuất chỉnh sửa cần cập nhật')
                : tr('Đang có đề xuất chỉnh sửa chờ xét duyệt')
            }
          >
            {tr('Nội dung đang lưu hành bên dưới vẫn giữ nguyên cho học viên đến khi đề xuất mới được phê duyệt.')}
          </Banner>
        )}

        {detailResult?.kind === 'Request' && detailResult.request && lookupsData ? (
          <OverlayCard>
            <ContentPreviewPanel
              embedded
              type={manualType}
              data={detailResult.request}
              lookups={lookupsData}
            />
          </OverlayCard>
        ) : (
          <DefaultBankDetail
            data={detailResult?.entity || row}
            manualType={manualType}
            status={row.status}
            updatedAt={row.updatedAt}
          />
        )}
      </div>
    );
  };

  const canSwitchDetailToEdit = Boolean(
    modalState?.mode === 'detail' &&
      modalState.row &&
      (modalState.row.sourceKind === 'Entity'
        ? !(modalState.row.hasPendingProposal && modalState.row.pendingProposalStatus === 'PendingReview')
        : modalState.row.status !== 'PendingReview'),
  );

  const renderModalFooter = () => {
    if (!modalState) return null;
    if (modalState.mode === 'detail') {
      const row = modalState.row;
      const isProposeBtn =
        row?.sourceKind === 'Entity' &&
        !(row?.hasPendingProposal && (row?.pendingProposalStatus === 'ChangesRequested' || row?.pendingProposalStatus === 'Draft'));
      return (
        <div className="flex w-full flex-wrap items-center justify-end gap-2">
          <Button variant="secondary" onClick={requestCloseModal}>
            {tr('Đóng')}
          </Button>
          {canSwitchDetailToEdit && (
            <Button
              variant="primary"
              icon={Pencil}
              onClick={() => handleRowPencilAction(row)}
            >
              {isProposeBtn ? tr('Đề xuất chỉnh sửa') : tr('Chỉnh sửa')}
            </Button>
          )}
        </div>
      );
    }

    return (
      <div className="flex w-full flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium text-rp-text-muted">
          {formMeta.saveStatusLabel}
        </span>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button
            type="button"
            variant="ghost"
            onClick={requestCloseModal}
            disabled={submitMutation.isPending}
          >
            {formMeta.readOnly ? tr('Đóng') : tr('Hủy')}
          </Button>
          <Button
            type="button"
            variant={modalPreviewMode ? 'secondary' : 'outline'}
            icon={modalPreviewMode ? Pencil : Eye}
            disabled={submitMutation.isPending}
            onClick={() => setModalPreviewMode((v) => !v)}
          >
            {modalPreviewMode ? tr('Quay lại chỉnh sửa') : tr('Xem trước')}
          </Button>
          {!formMeta.readOnly && (
            <Button
              type="submit"
              form={formId}
              variant="primary"
              icon={Send}
              loading={submitMutation.isPending}
              disabled={submitMutation.isPending}
            >
              {formMeta.submitActionLabel}
            </Button>
          )}
        </div>
      </div>
    );
  };

  return (
    <ContentAuthorShell breadcrumb={tr(breadcrumb)}>
      <AdminWorkspace viewportLocked page={pageName}>
        <h1 className="sr-only">{tr(title)}</h1>

        <UnifiedToolbar
          ariaLabel={tr(title)}
          summary={{
            count: totalCount,
            totalCount: unfilteredTotalCount,
            label: itemLabel,
            loading: unifiedQuery.isPending,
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
            placeholder: SEARCH_PLACEHOLDERS[manualType] || 'Tìm kiếm học liệu…',
            ariaLabel: 'Tìm kiếm học liệu',
          }}
          filters={
            <FilterPopover
              label="Bộ lọc"
              panelTitle="Lọc & sắp xếp"
              activeCount={activeAdvancedFilterCount}
              onReset={resetFilters}
              align="end"
              size="md"
              panelClassName="w-[min(360px,calc(100vw-24px))]"
            >
              <div className="space-y-3.5">
                <FilterPopoverSection label="Trạng thái">
                  <div className="flex flex-wrap gap-1.5">
                    {statusFilterOptions.map((opt) => (
                      <FilterChip
                        key={opt.value}
                        active={statusFilter === opt.value}
                        onClick={() => {
                          setStatusFilter(opt.value);
                          setPage(1);
                        }}
                      >
                        {opt.label}
                      </FilterChip>
                    ))}
                  </div>
                </FilterPopoverSection>

                <FilterPopoverSection label="Phạm vi nội dung">
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { value: 'all', label: tr('Tất cả') },
                      { value: 'mine', label: tr('Nội dung của tôi') },
                    ].map((opt) => (
                      <FilterChip
                        key={opt.value}
                        active={scopeFilter === opt.value}
                        onClick={() => {
                          setScopeFilter(opt.value);
                          setPage(1);
                        }}
                      >
                        {opt.label}
                      </FilterChip>
                    ))}
                  </div>
                </FilterPopoverSection>

                <FilterPopoverSection label="Cấp độ JLPT">
                  <div className="flex flex-wrap gap-1.5">
                    <FilterChip
                      active={levelId === 'ALL'}
                      onClick={() => {
                        setLevelId('ALL');
                        setPage(1);
                      }}
                    >
                      {tr('Tất cả')}
                    </FilterChip>
                    {levels.map((lvl) => (
                      <FilterChip
                        key={lvl.id}
                        active={String(levelId) === String(lvl.id)}
                        onClick={() => {
                          setLevelId(String(lvl.id));
                          setPage(1);
                        }}
                      >
                        {lvl.code}
                      </FilterChip>
                    ))}
                  </div>
                </FilterPopoverSection>

                {manualType === 'Lesson' && skills.length > 0 && (
                  <FilterPopoverSection label="Kỹ năng">
                    <div className="flex flex-wrap gap-1.5">
                      <FilterChip
                        active={skillId === 'ALL'}
                        onClick={() => {
                          setSkillId('ALL');
                          setPage(1);
                        }}
                      >
                        {tr('Tất cả')}
                      </FilterChip>
                      {skills.map((sk) => (
                        <FilterChip
                          key={sk.id}
                          active={String(skillId) === String(sk.id)}
                          onClick={() => {
                            setSkillId(String(sk.id));
                            setPage(1);
                          }}
                        >
                          {formatSkillLabel(sk.name, tr)}
                        </FilterChip>
                      ))}
                    </div>
                  </FilterPopoverSection>
                )}

                <FilterPopoverSection label="Sắp xếp">
                  <CustomSelect
                    size="sm"
                    value={sortBy}
                    aria-label={tr('Sắp xếp')}
                    onChange={(val) => {
                      setSortBy(val);
                      setPage(1);
                    }}
                    options={sortOptions}
                  />
                </FilterPopoverSection>
              </div>
            </FilterPopover>
          }
          actions={
            <Button
              variant="primary"
              size="md"
              icon={Plus}
              disabled={!defaultCreateLevelId}
              onClick={openCreateModal}
              data-testid="bank-create-btn"
            >
              {createLabel}
            </Button>
          }
          refresh={{
            onRefresh: () => unifiedQuery.refetch({ cancelRefetch: true }),
            refreshing: unifiedQuery.isFetching && !unifiedQuery.isPending,
            disabled: unifiedQuery.isPending,
          }}
        />

        {activeChips.length > 0 && (
          <ActiveFilterBar
            items={activeChips}
            count={totalCount}
            onResetAll={resetFilters}
          />
        )}

        <DataRefreshBoundary
          query={unifiedQuery}
          hasData={rows.length > 0}
          context="lesson"
          fillHeight
          loadingLabel={tr('Đang tải danh sách học liệu…')}
          errorTitle={tr('Chưa tải được danh sách học liệu')}
          onRetry={() => unifiedQuery.refetch({ cancelRefetch: true })}
        >
          {rows.length === 0 ? (
            <ContextualEmptyState
              variant={hasFilters ? 'search' : 'default'}
              illustration={hasFilters ? 'search' : 'book'}
              title={hasFilters ? tr('Không tìm thấy kết quả phù hợp') : tr(EMPTY_TITLES[manualType] || 'Chưa có học liệu nào')}
              description={
                hasFilters
                  ? tr('Thử thay đổi từ khóa hoặc đặt lại bộ lọc.')
                  : tr(EMPTY_DESCRIPTIONS[manualType] || 'Nhấn nút tạo mới để biên soạn và gửi Quản trị viên xét duyệt.')
              }
              action={
                hasFilters ? (
                  <Button variant="outline" onClick={resetFilters}>
                    {tr('Đặt lại bộ lọc')}
                  </Button>
                ) : (
                  <Button variant="primary" icon={Plus} disabled={!defaultCreateLevelId} onClick={openCreateModal}>
                    {createLabel}
                  </Button>
                )
              }
            />
          ) : (
            <AdminDataTable
              columns={unifiedColumns}
              rows={rows}
              keyField="canonicalId"
              actionsHeader="Thao tác"
              fillHeight
              showTotal={false}
              showPageJump={false}
              page={page}
              pageSize={pageSize}
              total={totalCount}
              itemLabel={itemLabel}
              onPageChange={setPage}
              onPageSizeChange={(nextSize) => {
                setPageSize(nextSize);
                setPage(1);
              }}
              onRowClick={openDetailModal}
              rowActions={(row) => {
                const isEntity = row.sourceKind === 'Entity';
                const hasWaitingProposal = row.hasPendingProposal && row.pendingProposalStatus === 'PendingReview';
                const hasEditableProposal =
                  row.hasPendingProposal &&
                  (row.pendingProposalStatus === 'ChangesRequested' || row.pendingProposalStatus === 'Draft');
                const canEdit = isEntity ? !hasWaitingProposal : row.status !== 'PendingReview';
                const isPropose = isEntity && !hasEditableProposal;
                const draftRequestId = !isEntity && row.status === 'Draft'
                  ? row.approvalRequestId
                  : isEntity && row.pendingProposalStatus === 'Draft'
                    ? row.pendingProposalId
                    : null;
                const deleteRequestId = !isEntity && (row.status === 'Draft' || row.status === 'ChangesRequested')
                  ? row.approvalRequestId
                  : isEntity && hasEditableProposal
                    ? row.pendingProposalId
                    : null;

                return (
                  <RowActions
                    items={[
                      {
                        key: 'view',
                        kind: 'view',
                        tooltip: 'Xem chi tiết',
                        onClick: () => openDetailModal(row),
                      },
                      {
                        key: 'edit',
                        kind: isPropose ? 'propose' : 'edit',
                        tooltip: isPropose ? 'Đề xuất chỉnh sửa' : 'Chỉnh sửa',
                        tone: 'brand',
                        hidden: !canEdit,
                        onClick: () => handleRowPencilAction(row),
                      },
                      {
                        key: 'submit',
                        kind: 'submit',
                        tooltip: 'Gửi duyệt',
                        tone: 'success',
                        hidden: !draftRequestId,
                        loading: submitLegacyDraftMutation.isPending && submitLegacyDraftMutation.variables === draftRequestId,
                        onClick: () => draftRequestId && submitLegacyDraftMutation.mutate(draftRequestId),
                      },
                      {
                        key: 'delete',
                        kind: 'delete',
                        tooltip: 'Xóa',
                        tone: 'danger',
                        hidden: !deleteRequestId,
                        onClick: () => deleteRequestId && setDeleteTarget({ id: deleteRequestId, title: getRowDisplayTitle(row, tr) }),
                      },
                    ]}
                  />
                );
              }}
            />
          )}
        </DataRefreshBoundary>

        {/* Single Unified Modal: Detail ↔ Create ↔ Edit ↔ Propose */}
        <Modal
          open={Boolean(modalState)}
          onClose={() => {
            setFormDirty(false);
            setModalPreviewMode(false);
            setModalState(null);
          }}
          beforeClose={confirmCloseModal}
          dismissible={!submitMutation.isPending}
          title={modalTitle}
          size={manualType === 'Lesson' ? 'xl' : 'lg'}
          variant={modalState?.mode === 'detail' ? 'detail' : 'form'}
          footer={renderModalFooter()}
        >
          {modalState?.mode === 'detail' ? (
            renderDetailModalBody()
          ) : modalState && lookupsData ? (
            <ContentForm
              key={`${modalState.mode}-${modalState.record?.id || modalState.targetEntityId || 'new'}`}
              formId={formId}
              hideFooter
              type={manualType}
              record={modalState.record}
              initial={modalState.initial}
              lookups={lookupsData}
              save={submitMutation}
              saveAndSubmit={submitMutation}
              previewMode={modalPreviewMode}
              onPreviewModeChange={setModalPreviewMode}
              onMetaChange={setFormMeta}
              sessionScopeKey={modalState.mode === 'create' ? `manual-${manualType}` : ''}
              close={requestCloseModal}
              onDirtyChange={setFormDirty}
            />
          ) : null}
        </Modal>

        <AlertDialog
          open={Boolean(deleteTarget)}
          onClose={() => setDeleteTarget(null)}
          onConfirm={() => deleteTarget && deleteMineMutation.mutate(deleteTarget.id)}
          loading={deleteMineMutation.isPending}
          tone="danger"
          title={tr('Xóa mục nội dung này?')}
          description={deleteTarget ? trf('Mục "{0}" sẽ bị xóa khỏi danh sách của bạn.', { 0: deleteTarget.title }) : ''}
          confirmLabel={tr('Xóa')}
          cancelLabel={tr('Giữ lại')}
        />
      </AdminWorkspace>
    </ContentAuthorShell>
  );
}
