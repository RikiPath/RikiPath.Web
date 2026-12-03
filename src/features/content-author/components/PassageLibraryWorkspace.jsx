import { useEffect, useId, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  ExternalLink,
  Plus,
  Search,
  Send,
  Volume2,
} from 'lucide-react';
import { ContentAuthorShell } from '@/layouts';
import {
  ActiveFilterBar,
  Badge,
  Button,
  ContextualEmptyState,
  ContextualErrorState,
  DataRefreshBoundary,
  FilterChip,
  FilterPopover,
  FilterPopoverSection,
  Modal,
  OverlayCard,
  RichQuestionText,
  RowActions,
  SakuraLoader,
  UnifiedToolbar,
  confirmAction,
  notify,
} from '@/components/ui';
import AudioTranscriptPanel from '@/components/AudioTranscriptPanel.jsx';
import { AdminDataTable, AdminStatusBadge, AdminWorkspace } from '@/features/admin/components/AdminPrimitives.jsx';
import {
  getPassageGroupV2,
  listPassagesV2,
  saveAndSubmitExamV2,
} from '@/features/content-author/api/contentAuthoringV2Api.js';
import SkillQuestionEditor from '@/features/content-author/components/SkillQuestionEditor.jsx';
import { useAuthorLookups } from '@/features/content-author/hooks/useAuthorLookups.js';
import { createBlankPassageGroup } from '@/features/content-author/utils/canonicalQuestionTemplates.js';
import { buildStandalonePracticeSetPayload } from '@/features/content-author/utils/standaloneExamSubmit.js';
import {
  formatDisplayTitle,
  formatSkillLabel,
  formatTemplateKindLabel,
  getAuthorStatusMeta,
} from '@/features/content-author/utils/authorStatus.js';
import { invalidateSidebarCounters } from '@/features/sidebar-counters/api/sidebarCountersApi.js';
import { useLocale } from '@/locales/locale.js';

const KIND_CONFIG = {
  reading: {
    pageName: 'author-reading-passages',
    breadcrumb: 'Bài đọc',
    title: 'Thư viện bài đọc',
    ctaLabel: 'Tạo bài đọc',
    createTitle: 'Tạo bài đọc',
    detailTitle: 'Chi tiết bài đọc',
    searchPlaceholder: 'Tìm tên hoặc nội dung bài đọc…',
    loadingLabel: 'Đang tải danh sách bài đọc…',
    errorTitle: 'Chưa tải được danh sách bài đọc',
    emptyTitle: 'Chưa có bài đọc nào',
    emptyDesc: 'Bấm "Tạo bài đọc" hoặc soạn bài đọc trong Đề thi / Bộ đề luyện tập.',
    itemLabel: 'bài đọc',
    skillKey: 'Reading',
  },
  listening: {
    pageName: 'author-listening-passages',
    breadcrumb: 'Bài nghe',
    title: 'Thư viện bài nghe',
    ctaLabel: 'Tạo bài nghe',
    createTitle: 'Tạo bài nghe',
    detailTitle: 'Chi tiết bài nghe',
    searchPlaceholder: 'Tìm tên hoặc nội dung bài nghe…',
    loadingLabel: 'Đang tải danh sách bài nghe…',
    errorTitle: 'Chưa tải được danh sách bài nghe',
    emptyTitle: 'Chưa có bài nghe nào',
    emptyDesc: 'Bấm "Tạo bài nghe" hoặc soạn bài nghe trong Đề thi / Bộ đề luyện tập.',
    itemLabel: 'bài nghe',
    skillKey: 'Listening',
  },
};

function matchesTargetSkill(skillName, isListening) {
  const lower = String(skillName || '').toLowerCase();
  return isListening
    ? lower.includes('listening') || lower.includes('nghe')
    : lower.includes('reading') || lower.includes('đọc');
}

function resolveExamRoute(item) {
  const examId = item?.mockTestId;
  if (!examId) return null;
  const kind = String(item?.mockTestExamKind || '').toLowerCase();
  const basePath = kind.includes('practice') ? '/practice-builder' : '/exam-builder';
  return `${basePath}?editId=${encodeURIComponent(examId)}`;
}

export default function PassageLibraryWorkspace({ kind = 'reading' }) {
  const { tr, trf } = useLocale();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const createFormId = useId();
  const isListening = kind === 'listening';
  const cfg = isListening ? KIND_CONFIG.listening : KIND_CONFIG.reading;

  const [keyword, setKeyword] = useState('');
  const [debouncedKeyword, setDebouncedKeyword] = useState('');
  const [levelId, setLevelId] = useState('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [selectedPassageId, setSelectedPassageId] = useState(null);
  const [createGroup, setCreateGroup] = useState(null);
  const [createDirty, setCreateDirty] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedKeyword(keyword.trim()), 250);
    return () => clearTimeout(timer);
  }, [keyword]);

  const { levels, skills, sectionsForLevel } = useAuthorLookups();

  const targetSkill = useMemo(
    () => skills.find((skill) => matchesTargetSkill(skill.name, isListening)) || null,
    [isListening, skills],
  );

  const passagesQuery = useQuery({
    queryKey: ['passages-v2', kind, levelId, targetSkill?.id || 'pending', debouncedKeyword],
    queryFn: () =>
      listPassagesV2({
        levelId: levelId !== 'ALL' ? Number(levelId) : undefined,
        skillId: targetSkill?.id || undefined,
        keyword: debouncedKeyword || undefined,
      }),
  });

  const detailQuery = useQuery({
    queryKey: ['passage-group-v2', selectedPassageId],
    queryFn: () => getPassageGroupV2(selectedPassageId),
    enabled: Boolean(selectedPassageId),
  });

  const createSubmitMutation = useMutation({
    mutationFn: async (editorResult) => {
      const payload = buildStandalonePracticeSetPayload({
        mode: editorResult.mode,
        group: editorResult.group,
        levels,
        skills,
        sectionsForLevel,
        defaultTitle: tr(cfg.createTitle),
      });
      return saveAndSubmitExamV2(payload);
    },
    onSuccess: async () => {
      setCreateDirty(false);
      setCreateGroup(null);
      notify.success(
        tr(
          isListening
            ? 'Đã gửi bài nghe để Quản trị viên xét duyệt.'
            : 'Đã gửi bài đọc để Quản trị viên xét duyệt.',
        ),
        '',
        { key: 'passage-create-submit-ok' },
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['passages-v2'] }),
        queryClient.invalidateQueries({ queryKey: ['author-exams-v2'] }),
        queryClient.invalidateQueries({ queryKey: ['content-approvals-mine'] }),
        invalidateSidebarCounters(queryClient),
      ]);
    },
    onError: (err) => notify.apiError(err, tr('Không thể gửi duyệt lúc này')),
  });

  const filteredRows = useMemo(() => {
    const raw = Array.isArray(passagesQuery.data) ? passagesQuery.data : [];
    const bySkill = raw.filter((item) => {
      if (targetSkill?.id && Number(item.languageSkillId) === Number(targetSkill.id)) return true;
      return matchesTargetSkill(item.skillName, isListening);
    });
    const q = debouncedKeyword.toLowerCase();
    if (!q) return bySkill;
    return bySkill.filter((item) => {
      const hay = `${item.title || ''} ${item.passageText || ''} ${item.audioTranscript || ''} ${item.mockTestTitle || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [debouncedKeyword, isListening, passagesQuery.data, targetSkill]);

  const pagedRows = useMemo(
    () => filteredRows.slice((page - 1) * pageSize, page * pageSize),
    [filteredRows, page, pageSize],
  );

  const activeAdvancedFilterCount = levelId !== 'ALL' ? 1 : 0;
  const hasFilters = keyword.trim() !== '' || activeAdvancedFilterCount > 0;

  const resetFilters = () => {
    setKeyword('');
    setDebouncedKeyword('');
    setLevelId('ALL');
    setPage(1);
  };

  const openCreateModal = () => {
    const defaultLevelCode =
      (levelId !== 'ALL' ? levels.find((l) => String(l.id) === String(levelId))?.code : null) ||
      levels[0]?.code ||
      'N4';
    setCreateDirty(false);
    setCreateGroup(createBlankPassageGroup(cfg.skillKey, defaultLevelCode));
  };

  const closeCreateModal = async () => {
    if (createSubmitMutation.isPending) return false;
    if (createDirty) {
      const ok = await confirmAction({
        title: 'Bỏ thay đổi chưa gửi?',
        description: 'Nội dung bạn đang biên soạn chưa được gửi duyệt.',
        confirmLabel: 'Bỏ thay đổi',
        cancelLabel: 'Tiếp tục chỉnh sửa',
        tone: 'brand',
      });
      if (!ok) return false;
    }
    setCreateDirty(false);
    setCreateGroup(null);
    return true;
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
    return chips;
  }, [keyword, levelId, levels, tr]);

  const columns = useMemo(() => {
    if (isListening) {
      return [
        {
          key: 'title',
          header: tr('Tên bài nghe'),
          align: 'left',
          render: (row) => (
            <div className="space-y-1">
              <p className="font-semibold text-rp-text">{formatDisplayTitle(row.title, tr)}</p>
              {row.audioTranscript && (
                <p className="rp-jp line-clamp-2 text-xs text-rp-text-muted">{row.audioTranscript}</p>
              )}
            </div>
          ),
        },
        {
          key: 'certificateLevelCode',
          header: tr('Cấp độ'),
          align: 'center',
          compact: true,
          render: (row) => (
            row.certificateLevelCode ? <Badge tone="neutral" size="sm" icon={false}>{row.certificateLevelCode}</Badge> : '—'
          ),
        },
        {
          key: 'listeningInfo',
          header: tr('Thông tin bài nghe'),
          align: 'left',
          render: (row) => {
            const metaParts = [
              row.audioUrl ? tr('Có âm thanh MP3') : tr('Chưa có tệp âm thanh'),
              trf('{0} câu hỏi', { 0: row.questionCount ?? 0 }),
              row.mockTestTitle ? formatDisplayTitle(row.mockTestTitle, tr) : null,
            ].filter(Boolean);
            return (
              <div className="space-y-0.5 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  {row.audioUrl && (
                    <Badge tone="brand" size="sm" icon={Volume2}>{tr('Có âm thanh')}</Badge>
                  )}
                  <Badge tone="neutral" size="sm" icon={false}>{trf('{0} câu', { 0: row.questionCount ?? 0 })}</Badge>
                </div>
                {row.mockTestTitle && (
                  <p className="truncate text-rp-text-muted">{metaParts[2]}</p>
                )}
              </div>
            );
          },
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
      ];
    }

    return [
      {
        key: 'title',
        header: tr('Tên bài đọc'),
        align: 'left',
        render: (row) => (
          <div className="space-y-1">
            <p className="font-semibold text-rp-text">{formatDisplayTitle(row.title, tr)}</p>
            {row.passageText && (
              <p className="rp-jp line-clamp-2 text-xs text-rp-text-muted">{row.passageText}</p>
            )}
          </div>
        ),
      },
      {
        key: 'certificateLevelCode',
        header: tr('Cấp độ'),
        align: 'center',
        compact: true,
        render: (row) => (
          row.certificateLevelCode ? <Badge tone="neutral" size="sm" icon={false}>{row.certificateLevelCode}</Badge> : '—'
        ),
      },
      {
        key: 'topic',
        header: tr('Chủ đề'),
        align: 'left',
        render: (row) => (
          <div className="space-y-0.5 text-xs">
            <p className="truncate font-medium text-rp-text-2">
              {row.topic || formatDisplayTitle(row.mockTestTitle, tr) || '—'}
            </p>
            {row.topic && row.mockTestTitle && (
              <p className="truncate text-rp-text-muted">{formatDisplayTitle(row.mockTestTitle, tr)}</p>
            )}
          </div>
        ),
      },
      {
        key: 'questionCount',
        header: tr('Số câu hỏi'),
        align: 'center',
        compact: true,
        render: (row) => (
          <span className="tabular-nums text-xs font-medium text-rp-text-2">
            {trf('{0} câu', { 0: row.questionCount ?? 0 })}
          </span>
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
    ];
  }, [isListening, tr, trf]);

  const detailPassage = detailQuery.data?.passage || null;
  const detailQuestions = detailQuery.data?.questions || [];
  const sourceExamPath = resolveExamRoute(detailPassage || detailQuestions[0]);

  return (
    <ContentAuthorShell breadcrumb={tr(cfg.breadcrumb)}>
      <AdminWorkspace viewportLocked page={cfg.pageName}>
        <h1 className="sr-only">{tr(cfg.title)}</h1>

        <UnifiedToolbar
          ariaLabel={tr(cfg.title)}
          summary={{
            count: filteredRows.length,
            totalCount: Array.isArray(passagesQuery.data) ? passagesQuery.data.filter((item) => matchesTargetSkill(item.skillName, isListening)).length : undefined,
            label: cfg.itemLabel,
            loading: passagesQuery.isPending,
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
            placeholder: cfg.searchPlaceholder,
            ariaLabel: cfg.searchPlaceholder,
          }}
          filters={
            <FilterPopover
              label="Bộ lọc"
              panelTitle="Lọc danh sách"
              activeCount={activeAdvancedFilterCount}
              onReset={resetFilters}
            >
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
            </FilterPopover>
          }
          actions={
            <Button
              variant="primary"
              size="md"
              icon={Plus}
              onClick={openCreateModal}
              data-testid={`${cfg.pageName}-create-btn`}
            >
              {tr(cfg.ctaLabel)}
            </Button>
          }
          refresh={{
            onRefresh: () => passagesQuery.refetch({ cancelRefetch: true }),
            refreshing: passagesQuery.isFetching && !passagesQuery.isPending,
            disabled: passagesQuery.isPending,
          }}
        />

        {activeChips.length > 0 && (
          <ActiveFilterBar
            items={activeChips}
            count={filteredRows.length}
            onResetAll={resetFilters}
          />
        )}

        <DataRefreshBoundary
          query={passagesQuery}
          hasData={filteredRows.length > 0}
          context="lesson"
          fillHeight
          loadingLabel={tr(cfg.loadingLabel)}
          errorTitle={tr(cfg.errorTitle)}
          onRetry={() => passagesQuery.refetch({ cancelRefetch: true })}
        >
          {filteredRows.length === 0 ? (
            <ContextualEmptyState
              variant={hasFilters ? 'search' : 'default'}
              illustration={hasFilters ? 'search' : 'book'}
              title={hasFilters ? tr('Không tìm thấy kết quả phù hợp') : tr(cfg.emptyTitle)}
              description={hasFilters ? tr('Thử thay đổi từ khóa hoặc chọn cấp độ khác.') : tr(cfg.emptyDesc)}
              action={
                hasFilters ? (
                  <Button variant="outline" onClick={resetFilters}>
                    {tr('Đặt lại bộ lọc')}
                  </Button>
                ) : (
                  <Button variant="primary" icon={Plus} onClick={openCreateModal}>
                    {tr(cfg.ctaLabel)}
                  </Button>
                )
              }
            />
          ) : (
            <AdminDataTable
              columns={columns}
              rows={pagedRows}
              keyField="id"
              actionsHeader="Thao tác"
              fillHeight
              showTotal={false}
              showPageJump={false}
              page={page}
              pageSize={pageSize}
              total={filteredRows.length}
              itemLabel={cfg.itemLabel}
              onPageChange={setPage}
              onPageSizeChange={(next) => {
                setPageSize(next);
                setPage(1);
              }}
              onRowClick={(row) => setSelectedPassageId(row.id)}
              rowActions={(row) => {
                const examHref = resolveExamRoute(row);
                return (
                  <RowActions
                    items={[
                      {
                        key: 'view',
                        kind: 'view',
                        tooltip: 'Xem chi tiết',
                        onClick: () => setSelectedPassageId(row.id),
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

      {/* Detail Modal */}
      <Modal
        open={Boolean(selectedPassageId)}
        onClose={() => setSelectedPassageId(null)}
        size="xl"
        variant="detail"
        title={tr(cfg.detailTitle)}
        description={detailPassage ? formatDisplayTitle(detailPassage.title, tr) : undefined}
        footer={
          <div className="flex w-full flex-wrap items-center justify-end gap-2">
            <Button variant="secondary" onClick={() => setSelectedPassageId(null)}>
              {tr('Đóng')}
            </Button>
            {sourceExamPath && (
              <Button
                variant="primary"
                icon={ExternalLink}
                onClick={() => {
                  const dest = sourceExamPath;
                  setSelectedPassageId(null);
                  navigate(dest);
                }}
              >
                {tr('Xem đề thi gốc')}
              </Button>
            )}
          </div>
        }
      >
        {detailQuery.isPending ? (
          <SakuraLoader variant="section" label={tr('Đang tải chi tiết…')} />
        ) : detailQuery.isError ? (
          <ContextualErrorState
            compact
            error={detailQuery.error}
            title={tr('Chưa tải được chi tiết')}
            onRetry={() => detailQuery.refetch()}
          />
        ) : detailPassage ? (
          <div className="space-y-4">
            <OverlayCard className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="neutral" size="sm" icon={false}>
                  {detailPassage.certificateLevelCode || '—'}
                </Badge>
                <Badge tone="info" size="sm" icon={false}>
                  {formatSkillLabel(detailPassage.skillName, tr)}
                </Badge>
                <AdminStatusBadge
                  tone={getAuthorStatusMeta(detailPassage.publishStatus).tone}
                  label={tr(getAuthorStatusMeta(detailPassage.publishStatus).label)}
                />
                {detailPassage.mockTestTitle && (
                  <Badge tone="neutral" size="sm" icon={false}>
                    {formatDisplayTitle(detailPassage.mockTestTitle, tr)}
                  </Badge>
                )}
              </div>

              {detailPassage.instructions && (
                <p className="text-sm text-rp-text-2">{detailPassage.instructions}</p>
              )}

              {detailPassage.passageText && (
                <div className="rp-overlay-inset p-3.5 text-sm">
                  <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-rp-text-muted">
                    {tr('Nội dung đoạn văn')}
                  </p>
                  <RichQuestionText
                    as="p"
                    text={detailPassage.passageText}
                    className="rp-jp whitespace-pre-wrap leading-7 text-rp-text"
                  />
                </div>
              )}

              {detailPassage.imageUrl && (
                <img
                  src={detailPassage.imageUrl}
                  alt={formatDisplayTitle(detailPassage.title, tr) || tr(cfg.detailTitle)}
                  className="max-h-64 rounded-xl border border-rp-line object-contain"
                />
              )}

              {detailPassage.audioUrl && (
                <div className="rp-overlay-inset space-y-2 p-3">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-rp-text-muted">
                    <Volume2 className="h-4 w-4" />
                    <span>{tr('Tệp âm thanh')}</span>
                  </div>
                  <audio controls src={detailPassage.audioUrl} className="w-full" />
                  <AudioTranscriptPanel audioUrl={detailPassage.audioUrl} />
                </div>
              )}

              {detailPassage.audioTranscript && (
                <div className="rp-overlay-inset p-3 text-sm">
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-rp-text-muted">
                    {tr('Nội dung nghe')}
                  </p>
                  <p className="rp-jp whitespace-pre-wrap leading-7 text-rp-text-2">
                    {detailPassage.audioTranscript}
                  </p>
                </div>
              )}
            </OverlayCard>

            <div className="space-y-3">
              <p className="text-xs font-bold uppercase tracking-wider text-rp-text-2">
                {trf('Câu hỏi đi kèm ({0})', { 0: detailQuestions.length })}
              </p>
              {detailQuestions.length === 0 ? (
                <p className="text-sm text-rp-text-muted">{tr('Chưa có câu hỏi nào gắn với mục này.')}</p>
              ) : (
                detailQuestions.map((question, qIdx) => (
                  <OverlayCard key={question.id || qIdx} className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-rp-brand-strong">
                        {trf('Câu {0}', { 0: qIdx + 1 })}
                      </span>
                      <Badge tone="neutral" size="sm" icon={false}>
                        {formatTemplateKindLabel(question.templateKind || question.questionType, tr)}
                      </Badge>
                    </div>
                    <RichQuestionText
                      as="p"
                      text={formatDisplayTitle(question.questionText, tr)}
                      className="rp-jp whitespace-pre-wrap text-sm font-medium text-rp-text"
                    />
                    {question.options?.length > 0 && (
                      <div className="space-y-1.5">
                        {question.options.map((opt, optIdx) => (
                          <div
                            key={optIdx}
                            className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 text-sm ${
                              opt.isCorrect
                                ? 'border-rp-success-line bg-rp-success-bg text-rp-success'
                                : 'border-[var(--rp-drawer-inset-border)] bg-[var(--rp-drawer-inset-bg)] text-rp-text'
                            }`}
                          >
                            {opt.isCorrect && <CheckCircle2 className="h-4 w-4 shrink-0" />}
                            <RichQuestionText as="span" text={opt.optionText} className="rp-jp" />
                          </div>
                        ))}
                      </div>
                    )}
                    {question.explanation && (
                      <p className="border-t border-rp-line pt-2 text-xs text-rp-text-muted">
                        <strong className="text-rp-text-2">{tr('Giải thích')}: </strong>
                        {question.explanation}
                      </p>
                    )}
                  </OverlayCard>
                ))
              )}
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Standalone Create Modal (no redirect to stacked fullscreen modal) */}
      <Modal
        open={Boolean(createGroup)}
        onClose={() => {
          setCreateDirty(false);
          setCreateGroup(null);
        }}
        beforeClose={closeCreateModal}
        dismissible={!createSubmitMutation.isPending}
        title={tr(cfg.createTitle)}
        size="xl"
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
        {createGroup && (
          <SkillQuestionEditor
            embedded
            hideFooter
            lockSkill
            formId={createFormId}
            mode="passage"
            initialPassageGroup={createGroup}
            onDirtyChange={setCreateDirty}
            submittingDirect={createSubmitMutation.isPending}
            onSubmitDirect={(result) => createSubmitMutation.mutate(result)}
          />
        )}
      </Modal>
    </ContentAuthorShell>
  );
}
