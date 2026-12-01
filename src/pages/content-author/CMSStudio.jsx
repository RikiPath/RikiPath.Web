import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Clock3,
  FileSpreadsheet,
  FileText,
  HelpCircle,
  History,
  Languages,
  Pencil,
  Sparkles,
  SpellCheck2,
} from 'lucide-react';
import { api } from '@/api/client.js';
import { useAuth } from '@/app/auth/authContext.js';
import { ContentAuthorShell } from '@/layouts';
import {
  Badge,
  Banner,
  Button,
  ContextualEmptyState,
  ContextualErrorState,
  DataPanel,
  FeatureIcon,
  PageContainer,
  RefreshButton,
  SakuraLoader,
} from '@/components/ui';
import { AdminStatCard, AdminStatusBadge } from '@/features/admin/components/AdminPrimitives.jsx';
import AuthorPageHeaderCard from '@/features/content-author/components/AuthorPageHeaderCard.jsx';
import { useAuthorLookups } from '@/features/content-author/hooks/useAuthorLookups.js';
import { formatEntityTypeLabel, getContentStatusMeta } from '@/features/content-author/utils/contentStatusModel.js';
import { useLocale } from '@/locales/locale.js';
import { formatVnDateTime } from '@/utils/vnDateTime.js';

const AUTHORING_TOOLS = [
  {
    to: '/content-manual/',
    title: 'Biên soạn nội dung',
    description: 'Soạn từng từ vựng, Hán tự, ngữ pháp, bài học hoặc bài tập và xem trước trực tiếp.',
    icon: FileText,
    feature: 'writing',
  },
  {
    to: '/lesson-cms/',
    title: 'Bài học',
    description: 'Quản lý bài học theo chứng chỉ, cấp độ (N5–N1), gắn chủ đề và tệp âm thanh.',
    icon: BookOpen,
    feature: 'lesson',
  },
  {
    to: '/exam-builder/',
    title: 'Đề thi thử',
    description: 'Dựng cấu trúc đề thi theo phần thi Quản trị viên đã cấu hình, đáp án và lời giải.',
    icon: ClipboardList,
    feature: 'mock',
  },
  {
    to: '/content-plan/',
    title: 'Trợ lý biên soạn',
    description: 'Lập dàn ý bài học hoặc gợi ý Hán tự nhanh với AI, rồi lưu thành bản nháp kiểm duyệt.',
    icon: Sparkles,
    feature: 'ai',
  },
  {
    to: '/bulk-import/',
    title: 'Nhập học liệu',
    description: 'Nhập từ tệp bảng tính hoặc gói giáo trình, xem trước đối chiếu và lưu lô chờ duyệt.',
    icon: FileSpreadsheet,
    feature: 'overview',
  },
  {
    to: '/bulk-import/?view=history',
    title: 'Lịch sử nhập liệu',
    description: 'Theo dõi các lô đã nhập, chỉnh sửa dòng lỗi và gửi Quản trị viên duyệt theo lô.',
    icon: History,
    feature: 'stats',
  },
];

const APPROVED_LIBRARIES = [
  { to: '/vocabulary-editor/', label: 'Từ vựng', note: 'Từ vựng đã xuất bản theo cấp độ', icon: Languages },
  { to: '/kanji-editor/', label: 'Hán tự', note: 'Chữ Hán, số nét và âm đọc', icon: SpellCheck2 },
  { to: '/content-library/', label: 'Ngữ pháp', note: 'Mẫu câu và cách dùng đã xuất bản', icon: BookOpen },
  { to: '/question-bank/', label: 'Ngân hàng câu hỏi', note: 'Câu hỏi thi & luyện tập đã xuất bản', icon: HelpCircle },
];

function resolveEditRoute(item) {
  if (!item?.targetEntityId) return '/author-dashboard/';
  if (item.entityType === 'MockTest') {
    return `/exam-builder/?editId=${item.targetEntityId}`;
  }
  if (item.entityType === 'Lesson') {
    return `/lesson-cms/?editId=${item.targetEntityId}`;
  }
  return `/content-manual/?type=${encodeURIComponent(item.entityType || 'Lesson')}&editId=${item.targetEntityId}`;
}

export default function CMSStudio() {
  const { tr, trf } = useLocale();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { levelById } = useAuthorLookups();

  const mineQuery = useQuery({
    queryKey: ['content-approvals-mine'],
    queryFn: async () => {
      const response = await api.get('/content-approvals/mine');
      return Array.isArray(response) ? response : response?.result || [];
    },
  });

  const stats = useMemo(() => {
    const items = mineQuery.data || [];
    return {
      total: items.length,
      draft: items.filter((item) => item.status === 'Draft').length,
      pending: items.filter((item) => item.status === 'PendingReview').length,
      needsEdit: items.filter((item) => item.status === 'Rejected' || item.status === 'ChangesRequested').length,
      approved: items.filter((item) => item.status === 'Approved').length,
    };
  }, [mineQuery.data]);

  const actionableItems = useMemo(() => {
    const items = mineQuery.data || [];
    const priority = { Rejected: 0, ChangesRequested: 0, Draft: 1, PendingReview: 2, Approved: 3 };
    return [...items]
      .filter((item) => ['Rejected', 'ChangesRequested', 'Draft', 'PendingReview'].includes(item.status))
      .sort((a, b) => (priority[a.status] ?? 9) - (priority[b.status] ?? 9))
      .slice(0, 6);
  }, [mineQuery.data]);

  const displayName = user?.fullName || user?.userName || tr('Tác giả nội dung');

  return (
    <ContentAuthorShell breadcrumb={tr('Tổng quan')}>
      <PageContainer as="div" data-page="content-studio" width="default" className="space-y-5">
        <AuthorPageHeaderCard
          feature="writing"
          eyebrow="Không gian biên soạn học liệu"
          title={trf('Xin chào, {0}', { 0: displayName })}
          description="Biên soạn, rà soát và đưa học liệu tiếng Nhật qua quy trình kiểm duyệt trước khi xuất bản cho người học."
          actions={
            <>
              <RefreshButton
                onRefresh={() => mineQuery.refetch({ cancelRefetch: true })}
                refreshing={mineQuery.isFetching && !mineQuery.isPending}
                disabled={mineQuery.isPending}
                size="md"
                tone="sakura"
              />
              <Button variant="secondary" iconRight={ArrowRight} onClick={() => navigate('/author-dashboard/')}>
                {tr('Nội dung của tôi')}
              </Button>
              <Button variant="primary" icon={Pencil} onClick={() => navigate('/content-manual/')}>
                {tr('Soạn nội dung mới')}
              </Button>
            </>
          }
        />

        {/* Standardized AdminStatCard KPI Row */}
        <section aria-label={tr('Tình trạng quy trình nội dung')} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <AdminStatCard
            label="Bản nháp"
            value={mineQuery.isPending ? '—' : stats.draft}
            icon={Pencil}
            tone="neutral"
            interactive
            onClick={() => navigate('/author-dashboard/?status=Draft')}
          />
          <AdminStatCard
            label="Chờ duyệt"
            value={mineQuery.isPending ? '—' : stats.pending}
            icon={Clock3}
            tone="warning"
            interactive
            onClick={() => navigate('/author-dashboard/?status=PendingReview')}
          />
          <AdminStatCard
            label="Cần chỉnh sửa"
            value={mineQuery.isPending ? '—' : stats.needsEdit}
            icon={AlertCircle}
            tone="danger"
            interactive
            onClick={() => navigate('/author-dashboard/?status=Rejected')}
          />
          <AdminStatCard
            label="Đã duyệt"
            value={mineQuery.isPending ? '—' : stats.approved}
            icon={CheckCircle2}
            tone="info"
            interactive
            onClick={() => navigate('/author-dashboard/?status=Approved')}
          />
        </section>

        {stats.needsEdit > 0 && (
          <Banner
            tone="warning"
            title={trf('Bạn có {0} mục cần chỉnh sửa theo phản hồi kiểm duyệt', { 0: stats.needsEdit })}
            actions={
              <Button size="sm" variant="secondary" onClick={() => navigate('/author-dashboard/?status=Rejected')}>
                {tr('Xem & sửa ngay')}
              </Button>
            }
          >
            {tr('Mở từng mục để đọc góp ý của Quản trị viên, cập nhật nội dung và gửi duyệt lại.')}
          </Banner>
        )}

        {/* Actionable Recent Work wrapped inside white Main Content Card */}
        <DataPanel
          density="comfortable"
          scrollable={false}
          title="Cần xử lý & bản nháp gần đây"
          description="Ưu tiên hiển thị các mục cần chỉnh sửa, bản nháp đang biên soạn và mục chờ duyệt."
          actions={
            <Link to="/author-dashboard/" className="rp-link text-sm font-semibold text-rp-brand-strong">
              {tr('Xem toàn bộ nội dung')} →
            </Link>
          }
        >
          {mineQuery.isPending ? (
            <div className="py-8">
              <SakuraLoader variant="section" context="lesson" delay={150} />
            </div>
          ) : mineQuery.isError ? (
            <ContextualErrorState
              compact
              error={mineQuery.error}
              title={tr('Chưa tải được danh sách công việc')}
              onRetry={() => mineQuery.refetch()}
              retrying={mineQuery.isFetching}
            />
          ) : actionableItems.length === 0 ? (
            <ContextualEmptyState
              variant="compact"
              framed={false}
              illustration="done"
              title={tr('Chưa có mục nháp hay mục chờ xử lý nào')}
              description={tr('Hãy bắt đầu bằng cách soạn một bài học, bộ từ vựng hoặc nhập gói học liệu.')}
              action={
                <Button variant="primary" size="sm" icon={Pencil} onClick={() => navigate('/content-manual/')}>
                  {tr('Tạo học liệu đầu tiên')}
                </Button>
              }
            />
          ) : (
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {actionableItems.map((item) => {
                const levelCode = item.certificateLevelCode || levelById.get(Number(item.certificateLevelId))?.code;
                const statusMeta = getContentStatusMeta(item.status);
                const entityLabel = formatEntityTypeLabel(item.entityType, tr);
                return (
                  <div
                    key={item.id}
                    className="flex flex-col justify-between gap-3 rounded-rp-card border border-rp-line/80 bg-rp-surface-subtle p-4"
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge tone="brand" size="sm" icon={false}>{entityLabel}</Badge>
                          {levelCode && <Badge tone="neutral" size="sm" icon={false}>{levelCode}</Badge>}
                        </div>
                        <AdminStatusBadge tone={statusMeta.tone} label={statusMeta.label} />
                      </div>
                      <h3 className="rp-jp line-clamp-1 text-sm font-semibold text-rp-text">{item.rowKey || '—'}</h3>
                      {(item.status === 'Rejected' || item.status === 'ChangesRequested') && item.reviewNote && (
                        <p className="line-clamp-2 rounded-lg border border-rp-danger-line bg-rp-danger-bg px-2.5 py-1.5 text-xs text-rp-danger">
                          {item.reviewNote}
                        </p>
                      )}
                      {item.sourceFileName && (
                        <p className="truncate text-xs text-rp-text-muted">{item.sourceFileName}</p>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 border-t border-rp-line/70 pt-2.5 text-xs text-rp-text-muted">
                      <span>{formatVnDateTime(item.updatedAt || item.submittedAt)}</span>
                      <Link
                        to={resolveEditRoute(item)}
                        className="rp-link inline-flex items-center gap-1 font-semibold text-rp-brand-strong"
                      >
                        <span>{item.status === 'PendingReview' ? tr('Xem') : tr('Mở trình soạn')}</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </DataPanel>

        {/* Authoring Tools wrapped inside white Main Content Card */}
        <DataPanel
          density="comfortable"
          scrollable={false}
          title="Công cụ biên soạn"
          description="Chọn công cụ phù hợp theo quy mô học liệu bạn đang chuẩn bị."
        >
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {AUTHORING_TOOLS.map((tool) => (
              <Link
                key={tool.to}
                to={tool.to}
                className="rp-focus flex h-full items-start gap-3.5 rounded-rp-card border border-rp-line/80 bg-rp-surface-subtle p-4 transition-colors hover:border-rp-brand-border hover:bg-white"
              >
                <FeatureIcon feature={tool.feature} size="md" />
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-semibold text-rp-text">{tr(tool.title)}</h3>
                  <p className="mt-1 text-xs leading-5 text-rp-text-muted">{tr(tool.description)}</p>
                </div>
              </Link>
            ))}
          </div>
        </DataPanel>

        {/* Approved Libraries wrapped inside white Main Content Card */}
        <DataPanel
          density="comfortable"
          scrollable={false}
          title="Kho học liệu đã xuất bản"
          description="Tra cứu nội dung đã phát hành để tránh trùng lặp khi biên soạn."
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {APPROVED_LIBRARIES.map((lib) => {
              const LibIcon = lib.icon;
              return (
                <Link
                  key={lib.to}
                  to={lib.to}
                  className="rp-focus flex h-full items-center gap-3 rounded-rp-card border border-rp-line/80 bg-rp-surface-subtle p-4 transition-colors hover:border-rp-brand-border hover:bg-white"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rp-brand-tint text-rp-brand-strong">
                    <LibIcon className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-rp-text">{tr(lib.label)}</p>
                    <p className="mt-0.5 truncate text-xs text-rp-text-muted">{tr(lib.note)}</p>
                  </div>
                </Link>
              );
            })}
          </div>
        </DataPanel>
      </PageContainer>
    </ContentAuthorShell>
  );
}
