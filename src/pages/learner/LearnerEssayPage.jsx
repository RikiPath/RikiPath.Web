import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpenText, Check, Image as ImageIcon, Maximize2, PanelLeftOpen, PenLine, Plus, ScanText, Ticket } from 'lucide-react';

import { api } from '@/api/client.js';
import { useAuth } from '@/app/auth/authContext.js';
import { errorMessage as formatApiError } from '@/api/apiErrors.js';
import {
  Badge,
  Banner,
  Button,
  Card,
  Drawer,
  EmptyState,
  ErrorState,
  PageContainer,
  RefreshButton,
  RefreshingIndicator,
  SakuraLoader,
  cx,
  useUnsavedGuard,
} from '@/components/ui';
import Icon from '@/components/ui/Icon.jsx';
import { ControlGroup, CounterPill, IllustratedPageHeader } from '@/features/learner-ui';
import AfterSubmitGuide from '@/features/learning-journey/components/AfterSubmitGuide.jsx';
import SkillPracticeSwitch from '@/features/learning-journey/components/SkillPracticeSwitch.jsx';
import { confirmAction, notify } from '@/components/ui/feedbackStore.js';
import { useStudyAccess } from '@/features/entitlements/useStudyAccess.js';
import { useStudyUnlock } from '@/features/entitlements/studyUnlock.js';
import { resolveFeatureAiQuota } from '@/features/checkout/planGroups.js';
import { getPracticeLevelId } from '@/features/practice/api/practiceGradingApi.js';
import GradingFeedback from '@/features/practice/components/GradingFeedback.jsx';
import {
  deleteLearnerEssay,
  getLearnerEssay,
  getLearnerEssays,
  rescanLearnerEssay,
  saveLearnerEssayDraft,
  scanLearnerEssay,
} from '@/features/writing/api/learnerEssayApi.js';
import RomajiJapaneseInput from '@/features/writing/components/RomajiJapaneseInput.jsx';
import WritingSituationPrompt from '@/features/writing/components/WritingSituationPrompt.jsx';
import { getLessonDetail } from '@/features/lessons/api/lessonApi.js';
import { buildWritingTopicPractice } from '@/features/learning-journey/utils/writingLessonPrompt.js';
import {
  createLessonWritingStorageKey,
  readLessonWritingState,
  writeLessonWritingState,
} from '@/features/writing/utils/lessonWritingState.js';
import { useDesktopLg } from '@/hooks/useDesktopLg.js';
import { LearnerShell } from '@/layouts';
import { useLocale } from '@/locales/locale.js';

const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_SIZE = 10 * 1024 * 1024;
const QUOTA_ERROR_CODES = new Set([
  'WRITING_PACKAGE_REQUIRED',
  'AI_CREDIT_REQUIRED',
  'SELF_STUDY_PACKAGE_REQUIRED',
]);

import { formatDateTime } from '@/utils/dateTimeFormat.js';

function formatDate(value) {
  return formatDateTime(value, '—');
}

function validateFile(file) {
  if (!file) return 'Vui lòng chọn ảnh bài viết.';
  if (!ACCEPTED_TYPES.includes(file.type)) {
    return 'Chỉ chấp nhận ảnh JPG, PNG hoặc WEBP.';
  }
  if (file.size > MAX_SIZE) return 'Ảnh tối đa 10MB.';
  return '';
}

export default function LearnerEssayPage() {
  const { trf, tr } = useLocale();
  const { pathname, state: locationState } = useLocation();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const userId = user?.userId;
  const inputRef = useRef(null);
  const queryClient = useQueryClient();
  const isDesktop = useDesktopLg();
  const lessonId = Number(searchParams.get('lessonId')) || null;
  const locationTopicPractice = locationState?.topicPractice && typeof locationState.topicPractice === 'object'
    ? locationState.topicPractice
    : null;
  const topicLessonQuery = useQuery({
    queryKey: ['writing-topic-lesson', lessonId],
    queryFn: () => getLessonDetail(lessonId),
    enabled: Boolean(lessonId && !locationTopicPractice),
    retry: false,
  });
  const builtTopicPractice = topicLessonQuery.data ? buildWritingTopicPractice(topicLessonQuery.data) : null;
  const topicPractice = locationTopicPractice
    ? { ...locationTopicPractice, practiceFirst: true }
    : builtTopicPractice ? { ...builtTopicPractice, practiceFirst: true } : null;
  const lessonStorageKey = createLessonWritingStorageKey(userId, lessonId ?? topicPractice?.lessonId);
  const hasTopicBrief = Boolean(topicPractice?.prompt);

  const [essays, setEssays] = useState([]);
  const [selected, setSelected] = useState(null);
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [text, setText] = useState(() => readLessonWritingState(lessonStorageKey).draftText);
  const [lessonStatus, setLessonStatus] = useState(() => readLessonWritingState(lessonStorageKey).status);
  const [originalOcrText, setOriginalOcrText] = useState('');
  const [grade, setGrade] = useState(null);
  const [gradeQuotaError, setGradeQuotaError] = useState(false);

  const [loading, setLoading] = useState(true);
  const [operation, setOperation] = useState('');
  const [listError, setListError] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [dragging, setDragging] = useState(false);
  // Desktop lesson brief: hide essay list so đề + ô viết sit side-by-side. Mobile stays classic.
  const [focusMode, setFocusMode] = useState(false);
  const [briefFocusApplied, setBriefFocusApplied] = useState(false);
  if (hasTopicBrief && !briefFocusApplied) {
    setBriefFocusApplied(true);
    setFocusMode(true);
  }
  const [scanDrawerOpen, setScanDrawerOpen] = useState(false);

  const studyAccess = useStudyAccess();
  const unlock = useStudyUnlock();
  const subscription = studyAccess.data;
  const writingQuotaInfo = resolveFeatureAiQuota(subscription, 'AI_WRITING', 'writing');
  const writingQuota = writingQuotaInfo ? writingQuotaInfo.remaining : null;
  const writingCost = writingQuotaInfo ? writingQuotaInfo.cost : 1;

  const busy = Boolean(operation);
  const scanning = operation === 'scan' || operation === 'rescan';
  const previewSrc = file ? previewUrl : selected?.imageUrl;
  const changed = Boolean(
    file || (selected ? text !== (selected.contentText || '') : text.trim()),
  );

  const hydratedLessonKeyRef = useRef(lessonStorageKey);
  useEffect(() => {
    if (!lessonStorageKey || hydratedLessonKeyRef.current === lessonStorageKey) return;
    const saved = readLessonWritingState(lessonStorageKey);
    setText(saved.draftText);
    setLessonStatus(saved.status);
    setSelected(null);
    hydratedLessonKeyRef.current = lessonStorageKey;
  }, [lessonStorageKey]);

  useEffect(() => {
    if (!hasTopicBrief || !lessonStorageKey || selected) return;
    const status = text.trim() ? 'draft' : 'not_started';
    writeLessonWritingState(lessonStorageKey, { status, draftText: text });
    setLessonStatus(status);
  }, [text, hasTopicBrief, lessonStorageKey, selected]);

  useUnsavedGuard(hasTopicBrief && !selected ? Boolean(file) : changed);

  const [refreshingList, setRefreshingList] = useState(false);
  const essaySeqRef = useRef(0);
  const inFlightEssaysRef = useRef(null);
  const essaysCountRef = useRef(0);

  const loadEssays = useCallback((opts = {}) => {
    if (inFlightEssaysRef.current) return inFlightEssaysRef.current;
    const seq = ++essaySeqRef.current;
    const background = Boolean(opts?.background ?? essaysCountRef.current > 0);
    if (background) setRefreshingList(true);
    else setLoading(true);
    setListError('');
    const job = Promise.resolve()
      .then(async () => {
        const result = await getLearnerEssays();
        if (!Array.isArray(result)) {
          throw new Error(tr('Danh sách bài viết chưa đúng định dạng.'));
        }
        if (essaySeqRef.current === seq) {
          essaysCountRef.current = result.length;
          setEssays(result);
        }
      })
      .catch((err) => {
        if (essaySeqRef.current === seq) {
          setListError(formatApiError(err, tr('Không tải được danh sách.')));
        }
      })
      .finally(() => {
        if (inFlightEssaysRef.current === job) inFlightEssaysRef.current = null;
        if (essaySeqRef.current === seq) {
          setLoading(false);
          setRefreshingList(false);
        }
      });
    inFlightEssaysRef.current = job;
    return job;
  }, [tr]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadEssays(); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadEssays]);

  useEffect(() => {
    return () => {
      if (previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  function clearMessages() {
    setError('');
    setNotice('');
    setGradeQuotaError(false);
  }

  function handleTextChange(value) {
    const nextText = String(value ?? '');
    setText(nextText);
    setGrade(null);
    if (hasTopicBrief && lessonStorageKey && !selected) {
      const status = nextText.trim() ? 'draft' : 'not_started';
      writeLessonWritingState(lessonStorageKey, { status, draftText: nextText });
      setLessonStatus(status);
    }
  }

  async function confirmDiscard() {
    if (!changed) return true;
    return confirmAction({
      title: tr('Bỏ thay đổi chưa lưu?'),
      description: tr('Bài viết có thay đổi chưa lưu. Nếu tiếp tục, các thay đổi này sẽ mất.'),
      confirmLabel: tr('Bỏ thay đổi'),
      tone: 'brand',
    });
  }

  async function newEssay() {
    if (busy || !(await confirmDiscard())) return;
    if (hasTopicBrief && lessonStorageKey) {
      writeLessonWritingState(lessonStorageKey, { status: 'not_started', draftText: '', submittedText: '' });
      setLessonStatus('not_started');
    }
    setSelected(null);
    setFile(null);
    setPreviewUrl('');
    setText('');
    setOriginalOcrText('');
    setGrade(null);
    clearMessages();
    if (inputRef.current) inputRef.current.value = '';
  }

  function chooseFile(nextFile) {
    if (busy || !nextFile) return;
    const validationError = validateFile(nextFile);
    if (validationError) {
      setError(tr(validationError));
      return;
    }
    clearMessages();
    setFile(nextFile);
    setOriginalOcrText('');
    setPreviewUrl(URL.createObjectURL(nextFile));
  }

  function handleDrop(event) {
    event.preventDefault();
    setDragging(false);
    if (!busy) chooseFile(event.dataTransfer.files?.[0]);
  }

  async function openEssay(id) {
    if (busy || !(await confirmDiscard())) return;
    setOperation('open');
    clearMessages();
    setGrade(null);
    try {
      const result = await getLearnerEssay(id);
      setSelected(result);
      setText(result.contentText || '');
      setOriginalOcrText(result.originalOcrText || '');
      setFile(null);
      setPreviewUrl('');
    } catch (err) {
      setError(formatApiError(err, tr('Không mở được bài viết.')));
    } finally {
      setOperation('');
    }
  }

  async function scanImage() {
    if (busy) return;
    const validationError = validateFile(file);
    if (validationError) {
      setError(tr(validationError));
      return;
    }
    if (
      text.trim() &&
      !(await confirmAction({
        title: tr('Thay nội dung bằng kết quả nhận dạng?'),
        description: tr('Nhận dạng ảnh sẽ thay thế nội dung đang nhập.'),
        confirmLabel: tr('Thay nội dung'),
        tone: 'warning',
      }))
    ) {
      return;
    }

    clearMessages();
    setOperation(selected ? 'rescan' : 'scan');
    const toastKey = 'essay-scan';
    notify.loading(tr('Đang nhận dạng chữ viết từ ảnh…'), '', { key: toastKey, maxWaitMs: 35000 });
    try {
      const result = selected
        ? await rescanLearnerEssay(selected.id, file)
        : await scanLearnerEssay(file);
      const content = result.text ?? '';
      handleTextChange(content);
      setOriginalOcrText(content);
      setGrade(null);
      setScanDrawerOpen(false);
      setNotice(tr('Đã nhận dạng. Kiểm tra nội dung rồi bấm Lưu; bài đã lưu chưa thay đổi.'));
      notify.success(tr('Đã nhận dạng xong văn bản từ ảnh.'), '', {
        key: toastKey,
        replace: true,
      });
    } catch (err) {
      const code = err?.data?.errorCode || err?.errorCode;
      const needsUpgrade = QUOTA_ERROR_CODES.has(code) || err?.status === 403;
      setGradeQuotaError(needsUpgrade);
      setError(formatApiError(err, tr('Không thể nhận dạng văn bản.')));
      if (needsUpgrade && unlock?.requestUnlock) {
        notify.dismiss(toastKey);
        unlock.requestUnlock('/riki/essay', 'Luyện viết', PenLine);
      } else {
        notify.apiError(err, tr('Không thể nhận dạng văn bản từ ảnh'), {
          key: toastKey,
          replace: true,
          ...(needsUpgrade
            ? {
                action: {
                  label: tr('Mua gói ngay'),
                  onClick: () => navigate('/plans/', { state: { from: { pathname }, requiredFeatureLabel: tr('Nhận dạng chữ viết tay') } }),
                },
              }
            : {}),
        });
      }
    } finally {
      setOperation('');
      await queryClient.invalidateQueries({ queryKey: ['study-subscription'] });
    }
  }

  function insertTopicSnippet(snippet) {
    const piece = String(snippet || '').trim();
    if (!piece) return;
    setText((prev) => {
      const current = String(prev || '');
      if (!current.trim()) return piece;
      if (/[\u3040-\u30ff\u3400-\u9fff]/.test(piece)) return `${current}${piece}`;
      const sep = /\s$/.test(current) ? '' : ' ';
      return `${current}${sep}${piece}`;
    });
    setNotice(tr('Đã chèn gợi ý vào bài viết.'));
  }

  async function gradeEssay() {
    if (!text.trim() || operation) return;
    if (writingQuota === 0 && unlock?.requestUnlock) {
      unlock.requestUnlock('/riki/essay', 'Luyện viết', PenLine);
      return;
    }
    setOperation('grade');
    clearMessages();
    setGrade(null);
    const toastKey = 'essay-grade';
    notify.loading(tr('Đang gửi bài & chấm điểm AI…'), '', { key: toastKey, maxWaitMs: 35000 });
    try {
      const levelId = await getPracticeLevelId();
      const { result } = await api.post('/PracticeSubmission/submit', {
        type: 'Writing',
        textContent: text,
        ...(levelId != null && Number(levelId) > 0 ? { certificateLevelId: levelId } : {}),
        gradeWithAi: true,
      });
      if (result?.grading) {
        setGrade(result.grading);
        if (hasTopicBrief && lessonStorageKey && !selected) {
          writeLessonWritingState(lessonStorageKey, { status: 'submitted', draftText: text, submittedText: text });
          setLessonStatus('submitted');
        }
        notify.success(tr('Đã có kết quả chấm bài viết!'), '', { key: toastKey, replace: true });
      } else {
        const note = result?.gradingNote || tr('Chưa chấm được bài viết.');
        setError(note);
        notify.warning(tr('Chưa chấm được bài viết'), note, { key: toastKey, replace: true });
      }
      await queryClient.invalidateQueries({ queryKey: ['study-subscription'] });
    } catch (err) {
      const code = err?.data?.errorCode || err?.errorCode;
      const needsUpgrade = QUOTA_ERROR_CODES.has(code) || err?.status === 403;
      setGradeQuotaError(needsUpgrade);
      setError(formatApiError(err, tr('Không chấm được bài viết.')));
      if (needsUpgrade && unlock?.requestUnlock) {
        notify.dismiss(toastKey);
        unlock.requestUnlock('/riki/essay', 'Luyện viết', PenLine);
      } else {
        notify.apiError(err, tr('Không chấm được bài viết'), {
          key: toastKey,
          replace: true,
          ...(needsUpgrade
            ? {
                action: {
                  label: tr('Mua gói ngay'),
                  onClick: () => navigate('/plans/', { state: { from: { pathname }, requiredFeatureLabel: tr('Luyện viết AI') } }),
                },
              }
            : {}),
        });
      }
      await queryClient.invalidateQueries({ queryKey: ['study-subscription'] });
    } finally {
      setOperation('');
    }
  }

  async function saveText() {
    if (busy || !text.trim() || !changed) return;
    setOperation('save');
    clearMessages();
    const toastKey = 'essay-save';
    notify.loading(tr('Đang lưu bài viết…'), '', { key: toastKey, maxWaitMs: 25000 });
    try {
      const result = await saveLearnerEssayDraft({
        id: selected?.id,
        file,
        contentText: text,
        originalOcrText,
      });
      setSelected(result);
      setText(result.contentText ?? text);
      setOriginalOcrText(result.originalOcrText || '');
      setFile(null);
      setPreviewUrl('');
      if (inputRef.current) inputRef.current.value = '';
      setNotice(tr('Đã lưu thay đổi.'));
      notify.success(tr('Đã lưu bản nháp bài viết.'), '', { key: toastKey, replace: true });
      await loadEssays();
    } catch (err) {
      setError(formatApiError(err, tr('Không lưu được bài viết.')));
      notify.apiError(err, tr('Không lưu được bài viết'), { key: toastKey, replace: true });
    } finally {
      setOperation('');
    }
  }

  async function removeEssay(essay) {
    if (
      busy ||
      !(await confirmAction({
        title: `${tr('Xóa')} "${essay.title || tr('bài viết này')}"?`,
        description: tr('Bài viết sẽ bị xóa vĩnh viễn và không thể khôi phục.'),
        confirmLabel: tr('Xóa bài viết'),
        cancelLabel: tr('Giữ lại'),
        tone: 'danger',
      }))
    ) {
      return;
    }

    setOperation('delete');
    clearMessages();
    const toastKey = 'essay-delete';
    try {
      await deleteLearnerEssay(essay.id);
      if (selected?.id === essay.id) {
        setSelected(null);
        setText('');
        setOriginalOcrText('');
        setFile(null);
        setPreviewUrl('');
        setGrade(null);
      }
      setNotice(tr('Đã xóa bài viết.'));
      notify.success(tr('Đã xóa bài viết.'), '', { key: toastKey });
      await loadEssays();
    } catch (err) {
      setError(formatApiError(err, tr('Không xóa được bài viết.')));
      notify.apiError(err, tr('Không xóa được bài viết'), { key: toastKey });
    } finally {
      setOperation('');
    }
  }

  const topicBrief = hasTopicBrief ? (
    <WritingSituationPrompt
      topicPractice={topicPractice}
      density="panel"
      onInsertText={insertTopicSnippet}
      checklistStorageKey={lessonStorageKey}
      draftText={text}
      sampleMinChars={topicPractice.practiceFirst ? 40 : 0}
      footer={topicPractice.lessonId != null ? (
        <Button
          as={Link}
          to={`/lesson-player/${encodeURIComponent(String(topicPractice.lessonId))}/?category=writing`}
          variant="link"
          size="sm"
        >
          {tr('Quay lại bài luyện viết')}
        </Button>
      ) : null}
    />
  ) : null;

  if (lessonId && !locationTopicPractice && topicLessonQuery.isPending) {
    return (
      <LearnerShell pathname={pathname} breadcrumb={tr('Viết bài')}>
        <PageContainer width="wide"><SakuraLoader variant="section" context="writing" label={tr('Đang khôi phục đề bài')} /></PageContainer>
      </LearnerShell>
    );
  }

  return (
    <LearnerShell pathname={pathname} breadcrumb={tr('Viết bài')}>
      <PageContainer width={hasTopicBrief ? 'wide' : 'default'} className="space-y-4">
        <SkillPracticeSwitch skill="writing" active="studio" />
        <IllustratedPageHeader
          icon="writing"
          tone="peach"
          eyebrow={tr('Luyện viết')}
          title={topicPractice?.title ? tr(topicPractice.title) : tr('Viết bài tiếng Nhật')}
          description={
            hasTopicBrief
              ? tr('Viết theo đề bài của bài luyện viết. Soạn trực tiếp hoặc quét chữ từ ảnh, rồi nhận chấm điểm AI.')
              : tr('Soạn bài tự do hoặc quét chữ từ ảnh viết tay, lưu bản nháp và gửi AI chấm điểm — không gắn với bài luyện tập.')
          }
          actions={
            <ControlGroup>
              <Button as={Link} to="/learning-topics/?practice=writing" variant="secondary" size="md" icon={BookOpenText}>
                {tr('Tìm bài theo chủ đề')}
              </Button>
              {writingQuota !== null && (
                <CounterPill icon={Ticket} tone={writingQuota > 0 ? 'brand' : 'neutral'}>
                  {trf('Lượt AI còn lại: {0}', { 0: writingQuota })}
                </CounterPill>
              )}
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={() => setFocusMode((v) => !v)}
                icon={focusMode ? PanelLeftOpen : Maximize2}
              >
                {focusMode ? tr('Hiện danh sách') : tr('Chế độ tập trung')}
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="md"
                disabled={busy}
                onClick={() => setScanDrawerOpen(true)}
                icon={ScanText}
              >
                {previewSrc ? tr('Ảnh bài viết') : tr('Quét từ ảnh')}
              </Button>
              <Button
                type="button"
                variant="primary"
                size="md"
                onClick={newEssay}
                disabled={busy}
                icon={Plus}
              >
                {tr('Bài mới')}
              </Button>
            </ControlGroup>
          }
        />

        {writingQuota === 0 && (
          <Banner
            tone="warning"
            className="mb-4"
            actions={
              <Link
                to="/plans/"
                state={{ from: { pathname }, requiredFeatureLabel: tr('Luyện viết AI') }}
                className="rp-link text-xs font-semibold"
              >
                {tr('Bổ sung lượt AI')}
              </Link>
            }
          >
            {tr('Bạn không đủ lượt AI để thực hiện thao tác này. Bạn vẫn có thể viết và lưu bản nháp bình thường.')}
          </Banner>
        )}

        {error && (
          <Banner
            tone="danger"
            className="mb-4"
            actions={
              gradeQuotaError ? (
                <Link
                  to="/plans/"
                  state={{ from: { pathname }, requiredFeatureLabel: tr('Luyện viết AI') }}
                  className="rp-link text-xs font-semibold"
                >
                  {tr('Mua gói ngay')}
                </Link>
              ) : null
            }
          >
            {error}
          </Banner>
        )}

        {notice && (
          <Banner tone="info" className="mb-4" onDismiss={() => setNotice('')}>
            {notice}
          </Banner>
        )}

        <input
          ref={inputRef}
          hidden
          type="file"
          disabled={busy}
          accept=".jpg,.jpeg,.png,.webp"
          onChange={(event) => {
            chooseFile(event.target.files?.[0]);
            event.target.value = '';
          }}
        />

        <div
          className={cx(
            'grid items-start gap-5',
            hasTopicBrief
              ? 'lg:grid-cols-[minmax(320px,0.92fr)_minmax(0,1.2fr)] xl:grid-cols-[minmax(360px,0.88fr)_minmax(0,1.25fr)]'
              : focusMode
                ? 'mx-auto max-w-4xl grid-cols-1'
                : 'lg:grid-cols-[240px_minmax(0,1fr)]',
          )}
        >
          {hasTopicBrief && (
            <aside className="min-w-0 lg:sticky lg:top-[calc(var(--rp-sticky-top-offset)+12px)] lg:max-h-[calc(100dvh-var(--rp-sticky-top-offset)-24px)] lg:overflow-y-auto lg:pr-1">
              {topicBrief}
            </aside>
          )}

          {!focusMode && !hasTopicBrief && (
            <Card padded={false} className="overflow-hidden lg:sticky lg:top-[calc(var(--rp-sticky-top-offset)+16px)]">
              <div className="flex items-center justify-between border-b border-rp-line px-4 py-3">
                <h2 className="text-xs font-semibold text-rp-text">
                  {tr('Bài viết của tôi')}
                  <span className="ml-2 text-rp-text-muted">{loading && essays.length === 0 ? '…' : essays.length}</span>
                </h2>
                {!loading && !listError && essays.length > 0 && (
                  <RefreshButton
                    iconOnly
                    size="sm"
                    onRefresh={() => loadEssays({ background: essays.length > 0 })}
                    refreshing={refreshingList}
                    disabled={busy}
                    tooltip={tr('Tải lại danh sách')}
                    aria-label={tr('Tải lại danh sách')}
                    className="!h-7 !w-7 rounded-lg"
                  />
                )}
              </div>
              {refreshingList && (
                <div className="pointer-events-none sticky top-1 z-20 h-0 overflow-visible px-2">
                  <div className="flex justify-end">
                    <div className="pointer-events-auto">
                      <RefreshingIndicator active delay={60} />
                    </div>
                  </div>
                </div>
              )}

              {loading && essays.length === 0 ? (
                <SakuraLoader
                  variant="section"
                  context="writing"
                  label={tr('Đang tải bài viết')}
                  className="min-h-[120px] py-6"
                  delay={160}
                />
              ) : listError ? (
                <div className="p-4">
                  <ErrorState error={{ message: listError }} onRetry={loadEssays} retrying={loading} compact />
                </div>
              ) : essays.length === 0 ? (
                <EmptyState
                  variant="inline"
                  size="sm"
                  illustration="homework"
                  title={tr('Chưa có bài viết')}
                  description={tr('Soạn bài mới hoặc quét ảnh bài viết tay để bắt đầu.')}
                />
              ) : (
                <ul className="max-h-[60vh] divide-y divide-rp-line overflow-y-auto">
                  {essays.map((essay) => (
                    <li
                      key={essay.id}
                      className={`flex items-start gap-1 px-3 py-3 transition-colors ${
                        selected?.id === essay.id ? 'bg-rp-brand-tint' : 'hover:bg-rp-brand-tint/60'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => openEssay(essay.id)}
                        disabled={busy}
                        className="rp-focus min-w-0 flex-1 text-left disabled:opacity-50"
                      >
                        <span className="block truncate text-xs font-semibold text-rp-text">
                          {essay.title || tr('Bài viết tiếng Nhật')}
                        </span>
                        <span className="mt-1 block text-[11px] text-rp-text-muted">
                          {formatDate(essay.scannedAt)}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => removeEssay(essay)}
                        disabled={busy}
                        aria-label={trf('Xóa {0}', { 0: essay.title || tr('bài viết') })}
                        className="rp-focus rounded p-1 text-rp-text-muted hover:bg-rp-brand-soft hover:text-rp-brand-strong disabled:opacity-40"
                      >
                        <Icon name="delete_outline" className="text-[16px]" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}

          <div className="min-w-0 space-y-5">
            {!focusMode && hasTopicBrief && (
              <Card padded={false} className="overflow-hidden">
                <div className="flex items-center justify-between border-b border-rp-line px-4 py-2.5">
                  <h2 className="text-xs font-semibold text-rp-text">
                    {tr('Bài viết của tôi')}
                    <span className="ml-2 text-rp-text-muted">{loading && essays.length === 0 ? '…' : essays.length}</span>
                  </h2>
                  {!loading && !listError && essays.length > 0 && (
                    <RefreshButton
                      iconOnly
                      size="sm"
                      onRefresh={() => loadEssays({ background: essays.length > 0 })}
                      refreshing={refreshingList}
                      disabled={busy}
                      tooltip={tr('Tải lại danh sách')}
                      aria-label={tr('Tải lại danh sách')}
                      className="!h-7 !w-7 rounded-lg"
                    />
                  )}
                </div>
                {essays.length === 0 ? (
                  <EmptyState
                    variant="inline"
                    size="sm"
                    illustration="homework"
                    title={tr('Chưa có bài viết')}
                    description={tr('Soạn bài mới hoặc quét ảnh bài viết tay để bắt đầu.')}
                  />
                ) : (
                  <ul className="max-h-40 divide-y divide-rp-line overflow-y-auto">
                    {essays.map((essay) => (
                      <li
                        key={essay.id}
                        className={`flex items-start gap-1 px-3 py-2.5 transition-colors ${
                          selected?.id === essay.id ? 'bg-rp-brand-tint' : 'hover:bg-rp-brand-tint/60'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => openEssay(essay.id)}
                          disabled={busy}
                          className="rp-focus min-w-0 flex-1 text-left disabled:opacity-50"
                        >
                          <span className="block truncate text-xs font-semibold text-rp-text">
                            {essay.title || tr('Bài viết tiếng Nhật')}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            )}

            <Card padded={false} className="overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rp-line px-5 py-3.5">
                <div className="flex min-w-0 items-center gap-2">
                  <h2 className="truncate text-sm font-semibold text-rp-text">
                    {selected?.title || tr('Bài viết mới')}
                  </h2>
                  {changed && (
                    <Badge tone={lessonStatus === 'submitted' ? 'success' : 'brand'} size="sm" icon={false}>
                      {tr(lessonStatus === 'submitted' ? 'Đã nộp' : hasTopicBrief ? 'Đã tự lưu' : 'Chưa lưu')}
                    </Badge>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {previewSrc && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setScanDrawerOpen(true)}
                      icon={ImageIcon}
                    >
                      {tr('Xem ảnh đính kèm')}
                    </Button>
                  )}
                </div>
              </div>

              <div className="space-y-4 p-4 sm:p-5">
                {operation === 'open' ? (
                  <SakuraLoader variant="section" context="writing" label={tr('Đang mở bài viết')} className="min-h-[260px]" />
                ) : (
                  <RomajiJapaneseInput
                    value={text}
                    onChange={handleTextChange}
                    disabled={Boolean(operation)}
                  />
                )}

                {hasTopicBrief && !selected && text.trim() && (
                  <p className="text-xs text-rp-brand-strong">
                    {tr('Bản nháp được tự lưu trên trình duyệt này.')}
                  </p>
                )}

                {!hasTopicBrief && !selected && text.trim() && (
                  <p className="text-xs text-rp-brand-strong">
                    {tr('Bản nháp chưa lưu. Bấm Lưu bài viết để lưu vào danh sách của bạn.')}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rp-line pt-4">
                  <div className="space-y-1 text-xs text-rp-text-muted">
                    <p>{tr('Kiểm tra kỹ chữ nhận dạng từ ảnh trước khi lưu hoặc gửi chấm.')}</p>
                    <p className="inline-flex items-center gap-1.5 font-medium text-rp-text-2">
                      <Ticket aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-rp-brand-strong" />
                      <span>
                        {trf('Lưu bản nháp và quét chữ miễn phí. Sử dụng Chấm bài viết AI sẽ trừ {0} lượt AI mỗi lần chấm.', {
                          0: writingCost,
                        })}
                      </span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={saveText}
                      disabled={busy || !text.trim() || !changed}
                      loading={operation === 'save'}
                      icon={Check}
                    >
                      {operation === 'save' ? tr('Đang lưu…') : selected ? tr('Lưu thay đổi') : tr('Lưu bài viết')}
                    </Button>

                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={gradeEssay}
                      disabled={busy || !text.trim()}
                      loading={operation === 'grade'}
                    >
                      {operation === 'grade' ? tr('Đang chấm bài…') : trf('Chấm bài viết · {0} lượt AI', { 0: writingCost })}
                    </Button>
                  </div>
                </div>
              </div>
            </Card>

            <AfterSubmitGuide
              description={tr('Bài viết được lưu vào lịch sử kèm điểm tổng quan, điểm mạnh, lỗi cần chỉnh và gợi ý câu tự nhiên hơn.')}
              links={[
                { to: '/ai-scoring/', label: tr('Mở danh sách bài đã nộp →') },
                { to: '/riki/essay/', label: tr('Chuyển sang luyện viết & quét ảnh →') },
              ]}
            />

            <GradingFeedback grading={grade} skill={tr('viết')} />
          </div>
        </div>

        <Drawer
          open={scanDrawerOpen}
          onClose={() => { if (!scanning) setScanDrawerOpen(false); }}
          title={tr('Quét chữ viết tay từ ảnh')}
          description={tr('Tải ảnh bài viết tiếng Nhật (JPG, PNG, WEBP, tối đa 10MB) để trích xuất văn bản vào khung soạn thảo.')}
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-rp-text-muted">{tr('Ảnh bài viết')}</span>
              {previewSrc && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => inputRef.current?.click()}
                  className="rp-link text-xs font-semibold disabled:opacity-40"
                >
                  {tr('Đổi ảnh')}
                </button>
              )}
            </div>

            <div
              onDragOver={(event) => {
                event.preventDefault();
                if (!busy) setDragging(true);
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) {
                  setDragging(false);
                }
              }}
              onDrop={handleDrop}
              className={`relative overflow-hidden rounded-rp-card border transition-colors ${
                dragging ? 'border-rp-brand bg-rp-brand-soft/40' : 'border-rp-line bg-rp-bg-2'
              }`}
            >
              {previewSrc ? (
                <div className="relative p-3">
                  <img
                    src={previewSrc}
                    alt={tr('Ảnh gốc của bài viết tiếng Nhật')}
                    className="max-h-[380px] w-full rounded-lg object-contain"
                  />
                  {scanning && <SakuraLoader variant="overlay" context="grading" label={tr('Đang nhận dạng…')} />}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  disabled={busy}
                  className="rp-focus flex min-h-[210px] w-full flex-col items-center justify-center px-4 py-8 text-center hover:bg-rp-brand-tint/60 disabled:opacity-50"
                >
                  <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-rp-brand-soft text-rp-brand-strong">
                    <Icon name="add_photo_alternate" className="text-[26px]" />
                  </span>
                  <span className="mt-3 text-sm font-semibold text-rp-text">{tr('Chọn ảnh bài viết')}</span>
                  <span className="mt-1 text-xs text-rp-text-muted">{tr('hoặc kéo thả ảnh vào đây')}</span>
                </button>
              )}
            </div>

            <p className="text-xs text-rp-text-muted">{tr('Chụp rõ chữ, đủ ánh sáng và giữ trang giấy ngay ngắn.')}</p>

            {file && (
              <div className="space-y-3 border-t border-rp-line pt-3">
                <p title={file.name} className="truncate text-xs font-medium text-rp-text-2">
                  {file.name}
                </p>
                <Button
                  type="button"
                  variant="primary"
                  className="w-full"
                  onClick={scanImage}
                  disabled={busy}
                  loading={scanning}
                  icon={ScanText}
                >
                  {scanning
                    ? tr('Đang nhận dạng…')
                    : selected
                      ? tr('Nhận dạng lại · không trừ lượt AI')
                      : tr('Nhận dạng chữ · không trừ lượt AI')}
                </Button>
              </div>
            )}
          </div>
        </Drawer>
      </PageContainer>
    </LearnerShell>
  );
}
