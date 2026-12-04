import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  Download,
  FileArchive,
  FileSpreadsheet,
  FileText,
  GitBranch,
  Layers,
  MessageSquareWarning,
  Pencil,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useAuth } from '@/app/auth/authContext.js';
import { ContentAuthorShell } from '@/layouts';
import {
  ActionMenu,
  ActiveFilterBar,
  AlertDialog,
  Badge,
  Banner,
  Button,
  Card,
  Checkbox,
  ContextualEmptyState,
  ContextualErrorState,
  CustomSelect,
  DataRefreshBoundary,
  Field,
  FilterChip,
  FilterPopover,
  FilterPopoverSection,
  IconButton,
  Input,
  Modal,
  OverlayCard,
  RichQuestionText,
  RowActions,
  SakuraLoader,
  SearchInput,
  Textarea,
  UnifiedToolbar,
  confirmAction,
  notify,
} from '@/components/ui';
import { AdminDataTable, AdminStatusBadge, AdminWorkspace } from '@/features/admin/components/AdminPrimitives.jsx';
import { useAuthorLookups } from '@/features/content-author/hooks/useAuthorLookups.js';
import { useAuthorSessionDraft } from '@/features/content-author/hooks/useAuthorSessionDraft.js';
import {
  deleteExamDraftV2,
  exportExamFile,
  getAuthorExamDetailV2,
  listAuthorExamsV2,
  saveAndSubmitExamV2,
  searchQuestionBankV2,
  submitExamV2,
  triggerBlobDownload,
  validateExamBlueprintV2,
} from '@/features/content-author/api/contentAuthoringV2Api.js';
import SkillQuestionEditor from '@/features/content-author/components/SkillQuestionEditor.jsx';
import {
  createBlankCanonicalQuestion,
  createBlankPassageGroup,
} from '@/features/content-author/utils/canonicalQuestionTemplates.js';
import {
  PRIMARY_AUTHOR_STATUS_OPTIONS,
  formatDisplayTitle,
  formatExamKindLabel,
  formatSkillLabel,
  formatTemplateKindLabel,
  getAuthorStatusMeta,
  isAuthorApprovedStatus,
  isAuthorNeedsRevisionStatus,
  matchesAuthorStatusFilter,
} from '@/features/content-author/utils/authorStatus.js';
import { invalidateSidebarCounters } from '@/features/sidebar-counters/api/sidebarCountersApi.js';
import { useLocale } from '@/locales/locale.js';

const PRACTICE_KIND_OPTIONS = [
  { value: 'PracticeSet', label: 'Bộ đề luyện tập' },
  { value: 'MixedPractice', label: 'Bộ luyện tập tổng hợp' },
];

function findSkillForCreateIntent(skills, createIntent) {
  if (!skills?.length) return null;
  if (createIntent === 'reading') {
    return skills.find((s) => /reading|đọc/i.test(String(s.name || ''))) || skills[0];
  }
  if (createIntent === 'listening') {
    return skills.find((s) => /listening|nghe/i.test(String(s.name || ''))) || skills[0];
  }
  return skills.find((s) => /vocabulary|từ vựng/i.test(String(s.name || ''))) || skills[0];
}

function createBlankExam({
  examKind = 'FullMockTest',
  levelId = 1,
  defaultSkillId = 1,
  defaultSection = null,
  sectionTitle = '',
}) {
  const isMock = examKind === 'FullMockTest';
  return {
    id: null,
    parentExamId: null,
    examKind,
    publishStatus: 'Draft',
    version: 1,
    title: '',
    description: '',
    certificateLevelId: levelId,
    timeLimitMinutes: isMock ? 95 : 25,
    focusSkillId: examKind === 'PracticeSet' ? defaultSkillId : null,
    sourceType: 'Manual',
    sourceReference: '',
    rightsStatus: 'Owned',
    blueprintPolicy: {
      scoringPolicy: isMock ? 'SimulatedJlpt' : 'Standard',
      showAnswersAfterSubmit: true,
      showExplanationsAfterSubmit: true,
      passingScore: 60,
    },
    sections: [
      {
        sortOrder: 1,
        title: sectionTitle || (isMock ? 'Kiến thức ngôn ngữ (Từ vựng - Hán tự - Ngữ pháp)' : 'Phần 1'),
        languageSkillId: defaultSkillId,
        certificateSectionId: defaultSection?.id || 0,
        certificateSectionCode: defaultSection?.code || '',
        durationMinutes: isMock ? 30 : 20,
        instructions: '',
        questions: [],
      },
    ],
  };
}

function validateExamLocally(exam, tr, trf) {
  const issues = [];
  if (!exam?.title?.trim()) {
    issues.push({ severity: 'Error', message: tr('Vui lòng nhập tiêu đề.') });
  }
  if (!Number(exam?.timeLimitMinutes) || Number(exam.timeLimitMinutes) <= 0) {
    issues.push({ severity: 'Error', message: tr('Thời lượng làm bài cần lớn hơn 0 phút.') });
  }
  const sections = exam?.sections || [];
  if (sections.length === 0) {
    issues.push({ severity: 'Error', message: tr('Cần có ít nhất 1 phần thi.') });
  }
  let totalQuestions = 0;
  let missingAudioCount = 0;
  const coveredSkills = new Set();

  sections.forEach((sec, sIdx) => {
    const label = sec.title?.trim() || trf('Phần {0}', { 0: sIdx + 1 });
    if (sec.skillName) coveredSkills.add(sec.skillName);
    const qList = sec.questions || [];
    if (qList.length === 0) {
      issues.push({ severity: 'Error', message: trf('{0}: chưa có câu hỏi nào.', { 0: label }) });
    }
    qList.forEach((slot, qIdx) => {
      totalQuestions += 1;
      const iq = slot.inlineQuestion;
      if (!iq || !String(iq.questionText || '').trim()) {
        issues.push({ severity: 'Error', message: trf('{0} · Câu {1}: thiếu nội dung câu hỏi.', { 0: label, 1: qIdx + 1 }) });
        return;
      }
      if (/listening|nghe/i.test(String(iq.skillName || '')) && !iq.audioUrl && !iq.passage?.audioUrl) {
        missingAudioCount += 1;
        issues.push({ severity: 'Warning', message: trf('{0} · Câu {1}: câu nghe hiểu chưa có tệp âm thanh.', { 0: label, 1: qIdx + 1 }) });
      }
    });
  });

  return {
    isValid: issues.every((iss) => iss.severity !== 'Error') && totalQuestions > 0,
    totalQuestions,
    missingAudioCount,
    coveredSkills: Array.from(coveredSkills),
    issues,
  };
}

export default function ExamWorkspace({
  mode = 'mock',
  extraHeaderAction = null,
}) {
  const { tr, trf } = useLocale();
  const { user } = useAuth();
  const userId = user?.userId ?? user?.id;
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const isPracticeMode = mode === 'practice';

  const paramEditId = searchParams.get('editId');
  const paramSource = searchParams.get('source');
  const paramCreate = searchParams.get('create');

  const { levels, skills, sectionsForLevel } = useAuthorLookups();

  const inlineComposerFormId = useId();

  const [filterKind, setFilterKind] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [keyword, setKeyword] = useState('');
  const [debouncedKeyword, setDebouncedKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const [editingExam, setEditingExam] = useState(null);
  const [editorBaseline, setEditorBaseline] = useState('');
  const [restoreDismissed, setRestoreDismissed] = useState(false);
  const [validationResult, setValidationResult] = useState(null);
  const [previewExamRow, setPreviewExamRow] = useState(null);
  const [submitTargetId, setSubmitTargetId] = useState(null);
  const [bankPickerTarget, setBankPickerTarget] = useState(null);
  const [pickerKeyword, setPickerKeyword] = useState('');
  const [inlineModalTarget, setInlineModalTarget] = useState(null); // { sectionIdx, editorMode, question?, passageGroup? }
  const [inlineDirty, setInlineDirty] = useState(false);

  const handledDeepLinkRef = useRef('');

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedKeyword(keyword.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [keyword]);

  const createSessionScope = isPracticeMode ? 'practice-create' : 'mocktest-create';
  const sessionEnabled = !editingExam || (!editingExam.id && !editingExam.parentExamId);
  const {
    hasRestorable,
    saveStatusLabel,
    saveSnapshot,
    restoreSnapshot,
    clearSnapshot,
  } = useAuthorSessionDraft({
    userId,
    scopeKey: createSessionScope,
    enabled: sessionEnabled,
  });

  const serverExamKind = isPracticeMode
    ? (filterKind !== 'ALL' ? filterKind : undefined)
    : 'FullMockTest';

  const examsQuery = useQuery({
    queryKey: ['author-exams-v2', mode, filterKind, debouncedKeyword, page, pageSize],
    queryFn: () =>
      listAuthorExamsV2({
        examKind: serverExamKind,
        keyword: debouncedKeyword || undefined,
        page: 1,
        pageSize: 50,
      }),
    placeholderData: (prev) => prev,
  });

  const bankPickerQuery = useQuery({
    queryKey: ['exam-bank-picker', bankPickerTarget !== null, editingExam?.certificateLevelId, pickerKeyword.trim()],
    queryFn: () =>
      searchQuestionBankV2({
        certificateLevelId: editingExam?.certificateLevelId || undefined,
        keyword: pickerKeyword.trim() || undefined,
        page: 1,
        pageSize: 50,
      }),
    enabled: bankPickerTarget !== null && Boolean(editingExam),
  });

  const previewDetailQuery = useQuery({
    queryKey: ['author-exam-detail-v2', previewExamRow?.id],
    queryFn: () => getAuthorExamDetailV2(previewExamRow.id),
    enabled: Boolean(previewExamRow?.id && !editingExam),
  });

  const refreshExams = () => {
    void queryClient.invalidateQueries({ queryKey: ['author-exams-v2'] });
    void queryClient.invalidateQueries({ queryKey: ['passages-v2'] });
    void queryClient.invalidateQueries({ queryKey: ['question-bank-v2'] });
    void invalidateSidebarCounters(queryClient);
  };

  const setOpenedExam = (examObj) => {
    setEditingExam(examObj);
    setEditorBaseline(examObj ? JSON.stringify(examObj) : '');
    setValidationResult(null);
    setBankPickerTarget(null);
    setInlineModalTarget(null);
    setInlineDirty(false);
    setRestoreDismissed(false);
  };

  useEffect(() => {
    if (paramSource === 'lesson-exercise') return;
    if (paramEditId) {
      const linkKey = `edit:${paramEditId}`;
      if (handledDeepLinkRef.current === linkKey) return;
      handledDeepLinkRef.current = linkKey;
      let active = true;
      getAuthorExamDetailV2(paramEditId)
        .then((detail) => {
          if (!active || !detail) return;
          setOpenedExam(detail);
        })
        .catch((err) => {
          if (active) notify.apiError(err, tr('Không tải được chi tiết đề'));
        });
      return () => {
        active = false;
      };
    }

    if (isPracticeMode && paramCreate && levels.length > 0 && skills.length > 0) {
      const linkKey = `create:${paramCreate}`;
      if (handledDeepLinkRef.current === linkKey) return;
      handledDeepLinkRef.current = linkKey;
      const defaultLvl = levels[0]?.id || 1;
      const matchedSkill = findSkillForCreateIntent(skills, paramCreate);
      const levelSecs = sectionsForLevel(defaultLvl);
      const sectionLabel =
        paramCreate === 'reading'
          ? 'Phần đọc hiểu'
          : paramCreate === 'listening'
            ? 'Phần nghe hiểu'
            : 'Phần câu hỏi luyện tập';
      const blankExam = createBlankExam({
        examKind: 'PracticeSet',
        levelId: defaultLvl,
        defaultSkillId: matchedSkill?.id || 1,
        defaultSection: levelSecs[0] || null,
        sectionTitle: sectionLabel,
      });
      const lvlCode = levels.find((l) => Number(l.id) === Number(defaultLvl))?.code || 'N4';
      queueMicrotask(() => {
        setOpenedExam(blankExam);
        if (paramCreate === 'reading' || paramCreate === 'listening') {
          setInlineDirty(false);
          setInlineModalTarget({
            sectionIdx: 0,
            editorMode: 'passage',
            passageGroup: createBlankPassageGroup(paramCreate === 'listening' ? 'Listening' : 'Reading', lvlCode),
          });
        } else if (paramCreate === 'question') {
          setInlineDirty(false);
          setInlineModalTarget({
            sectionIdx: 0,
            editorMode: 'question',
            question: createBlankCanonicalQuestion(matchedSkill?.name || 'Vocabulary', lvlCode),
          });
        }
      });
    }
    return undefined;
  }, [isPracticeMode, levels, paramCreate, paramEditId, paramSource, sectionsForLevel, skills, tr]);

  const validateMutation = useMutation({
    mutationFn: async () => {
      const localCheck = validateExamLocally(editingExam, tr, trf);
      if (!localCheck.isValid || !editingExam?.id) {
        return localCheck;
      }
      return validateExamBlueprintV2(editingExam.id);
    },
    onSuccess: (res) => {
      setValidationResult(res);
      if (res?.isValid) notify.success(tr('Cấu trúc đề đạt yêu cầu và sẵn sàng gửi duyệt.'), '', { key: 'exam-val-ok' });
      else notify.info(tr('Cần bổ sung một số mục trước khi gửi duyệt.'), '', { key: 'exam-val-warn' });
    },
    onError: (err) => notify.apiError(err, tr('Không kiểm tra được cấu trúc đề'), { key: 'exam-val-err' }),
  });

  const saveAndSubmitMutation = useMutation({
    mutationFn: async (examToSubmit) => {
      const localCheck = validateExamLocally(examToSubmit, tr, trf);
      if (!localCheck.isValid) {
        setValidationResult(localCheck);
        throw new Error(localCheck.issues.find((i) => i.severity === 'Error')?.message || tr('Vui lòng hoàn thiện các mục bắt buộc.'));
      }
      const payload = {
        ...examToSubmit,
        publishStatus: 'Draft',
      };
      return saveAndSubmitExamV2(payload);
    },
    onSuccess: (submitted) => {
      const wasRevision = Boolean(editingExam?.parentExamId) || isAuthorNeedsRevisionStatus(editingExam?.publishStatus);
      clearSnapshot();
      setEditingExam(submitted);
      setEditorBaseline(JSON.stringify(submitted));
      setSubmitTargetId(null);
      if (paramEditId || paramCreate) {
        const next = new URLSearchParams(searchParams);
        next.delete('editId');
        next.delete('create');
        setSearchParams(next, { replace: true });
      }
      refreshExams();
      notify.success(
        wasRevision
          ? tr('Đã gửi bản chỉnh sửa để Quản trị viên xét duyệt.')
          : tr('Đã gửi lên Quản trị viên xét duyệt.'),
        '',
        { key: 'exam-sub-ok' },
      );
    },
    onError: (err) => {
      notify.apiError(err, tr('Chưa gửi duyệt được'), { key: 'exam-sub-err' });
    },
  });

  const submitLegacyDraftMutation = useMutation({
    mutationFn: (examId) => submitExamV2(examId),
    onSuccess: () => {
      setSubmitTargetId(null);
      refreshExams();
      notify.success(tr('Đã gửi lên Quản trị viên xét duyệt.'), '', { key: 'exam-sub-ok' });
    },
    onError: (err) => {
      setSubmitTargetId(null);
      notify.apiError(err, tr('Chưa gửi duyệt được'), { key: 'exam-sub-err' });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (examId) => deleteExamDraftV2(examId),
    onSuccess: () => {
      refreshExams();
      notify.success(tr('Đã xóa mục chưa duyệt.'), '', { key: 'exam-del-ok' });
    },
    onError: (err) => notify.apiError(err, tr('Không xóa được mục này'), { key: 'exam-del-err' }),
  });

  async function openExamDetail(examId) {
    try {
      const detail = await getAuthorExamDetailV2(examId);
      setOpenedExam(detail);
    } catch (err) {
      notify.apiError(err, tr('Không tải được chi tiết'), { key: 'exam-load-err' });
    }
  }

  function startRevisionCopy(detail) {
    if (!detail) return;
    setOpenedExam({
      ...detail,
      id: null,
      parentExamId: detail.id,
      version: (detail.version || 1) + 1,
      publishStatus: 'RevisionDraft',
      reviewNote: null,
    });
  }

  async function handleProposeRevision(examId) {
    try {
      const detail = await getAuthorExamDetailV2(examId);
      startRevisionCopy(detail);
    } catch (err) {
      notify.apiError(err, tr('Không mở được bản đề xuất chỉnh sửa'), { key: 'exam-rev-err' });
    }
  }

  async function handleExportExam(examId, format, includeAnswers = false) {
    try {
      const { blob, fileName } = await exportExamFile(examId, format, includeAnswers);
      triggerBlobDownload(blob, fileName);
      notify.success(trf('Đã tải xuống {0}.', { 0: fileName }), '', { key: 'exam-exp-ok' });
    } catch (err) {
      notify.apiError(err, tr('Không xuất được dữ liệu'), { key: 'exam-exp-err' });
    }
  }

  function startNewExam(kind = isPracticeMode ? 'PracticeSet' : 'FullMockTest') {
    const defaultLvl = levels[0]?.id || 1;
    const defaultSkill = skills[0]?.id || 1;
    const levelSecs = sectionsForLevel(defaultLvl);
    setOpenedExam(createBlankExam({ examKind: kind, levelId: defaultLvl, defaultSkillId: defaultSkill, defaultSection: levelSecs[0] || null }));
  }

  const mutateEditingExam = (updater) => {
    setEditingExam((prev) => {
      if (!prev) return prev;
      const next = typeof updater === 'function' ? updater(prev) : { ...prev, ...updater };
      if (!prev.id && !prev.parentExamId) {
        saveSnapshot(next);
      }
      return next;
    });
  };

  const addSection = () => {
    const levelSecs = sectionsForLevel(editingExam.certificateLevelId);
    mutateEditingExam((prev) => ({
      ...prev,
      sections: [
        ...(prev.sections || []),
        {
          sortOrder: (prev.sections?.length || 0) + 1,
          title: `Phần ${(prev.sections?.length || 0) + 1}`,
          languageSkillId: skills[0]?.id || 1,
          certificateSectionId: levelSecs[0]?.id || 0,
          certificateSectionCode: levelSecs[0]?.code || '',
          durationMinutes: 20,
          instructions: '',
          questions: [],
        },
      ],
    }));
  };

  const updateSection = (idx, patch) =>
    mutateEditingExam((prev) => ({
      ...prev,
      sections: prev.sections.map((sec, i) => (i === idx ? { ...sec, ...patch } : sec)),
    }));

  const moveSection = (idx, delta) => {
    const target = idx + delta;
    if (target < 0 || target >= editingExam.sections.length) return;
    mutateEditingExam((prev) => {
      const copy = [...prev.sections];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return { ...prev, sections: copy.map((s, i) => ({ ...s, sortOrder: i + 1 })) };
    });
  };

  const removeSection = (idx) =>
    mutateEditingExam((prev) => ({
      ...prev,
      sections: prev.sections.filter((_, i) => i !== idx).map((s, i) => ({ ...s, sortOrder: i + 1 })),
    }));

  const addBankQuestionsToSection = (sectionIdx, bankRow) => {
    const clonedInline = {
      ...bankRow,
      id: null,
      passage: bankRow.passage ? { ...bankRow.passage, id: null } : null,
    };
    mutateEditingExam((prev) => ({
      ...prev,
      sections: prev.sections.map((sec, i) => {
        if (i !== sectionIdx) return sec;
        return {
          ...sec,
          questions: [
            ...(sec.questions || []),
            {
              questionBankItemId: null,
              sortOrder: (sec.questions?.length || 0) + 1,
              inlineQuestion: clonedInline,
            },
          ],
        };
      }),
    }));
    notify.success(tr('Đã thêm câu hỏi vào phần thi.'), '', { key: 'pick-ok' });
  };

  const applyLocalEditorOutput = (sectionIdx, payload) => {
    const targetSec = editingExam?.sections?.[sectionIdx];
    const levelObj = levels.find((lv) => Number(lv.id) === Number(editingExam?.certificateLevelId));
    const skillObj = skills.find((sk) => Number(sk.id) === Number(targetSec?.languageSkillId));

    if (payload.mode === 'passage' && payload.group) {
      const grp = payload.group;
      const passageCopy = {
        ...grp.passage,
        id: null,
        certificateLevelId: editingExam.certificateLevelId,
        certificateLevelCode: levelObj?.code || grp.passage.certificateLevelCode,
        languageSkillId: targetSec?.languageSkillId || grp.passage.languageSkillId,
        skillName: skillObj?.name || grp.passage.skillName,
        passageCode: grp.passage.passageCode || `P-${Date.now()}`,
      };
      const newSlots = (grp.questions || []).map((q, idx) => ({
        questionBankItemId: null,
        sortOrder: (targetSec?.questions?.length || 0) + idx + 1,
        inlineQuestion: {
          ...q,
          id: null,
          certificateLevelId: editingExam.certificateLevelId,
          certificateLevelCode: levelObj?.code || q.certificateLevelCode,
          languageSkillId: targetSec?.languageSkillId || q.languageSkillId,
          skillName: passageCopy.skillName || q.skillName,
          passageCode: passageCopy.passageCode,
          passage: passageCopy,
          audioUrl: q.audioUrl || passageCopy.audioUrl || null,
          audioTranscript: q.audioTranscript || passageCopy.audioTranscript || null,
          imageUrl: q.imageUrl || passageCopy.imageUrl || null,
        },
      }));
      mutateEditingExam((prev) => ({
        ...prev,
        sections: prev.sections.map((sec, i) =>
          i === sectionIdx
            ? { ...sec, questions: [...(sec.questions || []), ...newSlots] }
            : sec,
        ),
      }));
      notify.success(trf('Đã thêm {0} câu hỏi thuộc bài đọc / bài nghe vào phần thi.', { 0: newSlots.length }), '', { key: 'inline-add-ok' });
    } else if (payload.question) {
      const q = payload.question;
      mutateEditingExam((prev) => ({
        ...prev,
        sections: prev.sections.map((sec, i) =>
          i === sectionIdx
            ? {
                ...sec,
                questions: [
                  ...(sec.questions || []),
                  {
                    questionBankItemId: null,
                    sortOrder: (sec.questions?.length || 0) + 1,
                    inlineQuestion: {
                      ...q,
                      id: null,
                      certificateLevelId: editingExam.certificateLevelId,
                      certificateLevelCode: levelObj?.code || q.certificateLevelCode,
                      languageSkillId: targetSec?.languageSkillId || q.languageSkillId,
                      skillName: skillObj?.name || q.skillName,
                    },
                  },
                ],
              }
            : sec,
        ),
      }));
      notify.success(tr('Đã thêm câu hỏi vào phần thi.'), '', { key: 'inline-add-ok' });
    }
    setInlineDirty(false);
    setInlineModalTarget(null);
  };

  const removeQuestionSlot = (sectionIdx, slotIdx) =>
    mutateEditingExam((prev) => ({
      ...prev,
      sections: prev.sections.map((sec, i) =>
        i === sectionIdx
          ? {
              ...sec,
              questions: sec.questions.filter((_, qIdx) => qIdx !== slotIdx).map((q, k) => ({ ...q, sortOrder: k + 1 })),
            }
          : sec,
      ),
    }));

  const isLocked = Boolean(
    editingExam &&
      (isAuthorApprovedStatus(editingExam.publishStatus) || editingExam.publishStatus === 'PendingReview'),
  );
  const examDirty = Boolean(editingExam && !isLocked && JSON.stringify(editingExam) !== editorBaseline);

  const closeExamModal = async () => {
    if (validateMutation.isPending || saveAndSubmitMutation.isPending) return false;
    if (examDirty) {
      const ok = await confirmAction({
        title: 'Bỏ thay đổi chưa gửi?',
        description: 'Nội dung chưa gửi duyệt sẽ không được lưu lên hệ thống.',
        confirmLabel: 'Bỏ thay đổi',
        cancelLabel: 'Tiếp tục chỉnh sửa',
        tone: 'brand',
      });
      if (!ok) return false;
    }
    if (!editingExam?.id && !editingExam?.parentExamId) {
      clearSnapshot();
    }
    if (paramEditId || paramCreate) {
      const next = new URLSearchParams(searchParams);
      next.delete('editId');
      next.delete('create');
      setSearchParams(next, { replace: true });
    }
    setOpenedExam(null);
    return true;
  };

  const closeInlineModal = async () => {
    if (inlineDirty) {
      const ok = await confirmAction({
        title: 'Bỏ câu hỏi đang soạn?',
        description: 'Nội dung câu hỏi chưa được thêm vào phần thi.',
        confirmLabel: 'Bỏ thay đổi',
        cancelLabel: 'Tiếp tục chỉnh sửa',
        tone: 'brand',
      });
      if (!ok) return false;
    }
    setInlineDirty(false);
    setInlineModalTarget(null);
    return true;
  };

  const modeFilteredRows = useMemo(() => {
    const raw = examsQuery.data?.items || [];
    return raw.filter((row) =>
      isPracticeMode
        ? row.examKind === 'PracticeSet' || row.examKind === 'MixedPractice'
        : row.examKind === 'FullMockTest',
    );
  }, [examsQuery.data, isPracticeMode]);

  const hasLegacyDrafts = useMemo(
    () => modeFilteredRows.some((row) => matchesAuthorStatusFilter(row.publishStatus, 'Draft')),
    [modeFilteredRows],
  );

  const statusFilterOptions = useMemo(() => {
    const base = PRIMARY_AUTHOR_STATUS_OPTIONS.map((opt) => ({ value: opt.value, label: tr(opt.label) }));
    if (hasLegacyDrafts) base.push({ value: 'Draft', label: tr('Chưa gửi duyệt') });
    return base;
  }, [hasLegacyDrafts, tr]);

  const filteredRows = useMemo(
    () => modeFilteredRows.filter((row) => matchesAuthorStatusFilter(row.publishStatus, filterStatus)),
    [filterStatus, modeFilteredRows],
  );

  const pagedRows = useMemo(
    () => filteredRows.slice((page - 1) * pageSize, page * pageSize),
    [filteredRows, page, pageSize],
  );

  const activeAdvancedFilterCount =
    (isPracticeMode && filterKind !== 'ALL' ? 1 : 0) + (filterStatus !== 'ALL' ? 1 : 0);
  const hasFilters = (isPracticeMode && filterKind !== 'ALL') || filterStatus !== 'ALL' || keyword.trim() !== '';

  const resetFilters = () => {
    setKeyword('');
    setDebouncedKeyword('');
    setFilterKind('ALL');
    setFilterStatus('ALL');
    setPage(1);
  };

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
    if (isPracticeMode && filterKind !== 'ALL') {
      chips.push({
        key: 'kind',
        label: `${tr('Loại bộ đề')}: ${formatExamKindLabel(filterKind, tr)}`,
        onClear: () => {
          setFilterKind('ALL');
          setPage(1);
        },
      });
    }
    if (filterStatus !== 'ALL') {
      const lbl = statusFilterOptions.find((opt) => opt.value === filterStatus)?.label || tr(getAuthorStatusMeta(filterStatus).label);
      chips.push({
        key: 'status',
        label: `${tr('Trạng thái')}: ${lbl}`,
        onClear: () => {
          setFilterStatus('ALL');
          setPage(1);
        },
      });
    }
    return chips;
  }, [filterKind, filterStatus, isPracticeMode, keyword, statusFilterOptions, tr]);

  const examColumns = useMemo(() => {
    const titleCol = {
      key: 'title',
      header: tr(isPracticeMode ? 'Tên bộ đề' : 'Tên đề thi'),
      align: 'left',
      render: (row) => (
        <div className="space-y-1">
          {isPracticeMode && (
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone="brand" size="sm" icon={false}>{formatExamKindLabel(row.examKind, tr)}</Badge>
            </div>
          )}
          <p className="font-semibold text-rp-text">{formatDisplayTitle(row.title, tr)}</p>
          {row.reviewNote && (
            <span className="inline-flex items-center gap-1 rounded-full bg-rp-danger-bg px-2 py-0.5 text-[11px] font-semibold text-rp-danger">
              <MessageSquareWarning className="h-3 w-3 shrink-0" aria-hidden="true" />
              {tr('Có phản hồi')}
            </span>
          )}
        </div>
      ),
    };

    const middleCols = isPracticeMode
      ? [
          {
            key: 'certificateLevelCode',
            header: tr('Cấp độ'),
            align: 'center',
            compact: true,
            render: (row) => (
              <Badge tone="neutral" size="sm" icon={false}>{row.certificateLevelCode || 'JLPT'}</Badge>
            ),
          },
          {
            key: 'questionCount',
            header: tr('Số câu'),
            align: 'center',
            compact: true,
            render: (row) => {
              const qCount = (row.sections || []).reduce((sum, s) => sum + Number(s.questions?.length || 0), 0);
              return (
                <span className="text-sm font-semibold tabular-nums text-rp-text">
                  {trf('{0} câu', { 0: qCount })}
                </span>
              );
            },
          },
        ]
      : [
          {
            key: 'certificateLevelCode',
            header: tr('Cấp độ & Cấu hình'),
            align: 'center',
            compact: true,
            render: (row) => {
              const mins = Number(row.timeLimitMinutes || 0);
              const secCount = Number(row.sections?.length || 0);
              const hasConfig = mins > 0 && secCount > 0;
              return (
                <div className="space-y-1 text-xs">
                  <Badge tone="neutral" size="sm" icon={false}>{row.certificateLevelCode || 'JLPT'}</Badge>
                  <p className="text-rp-text-muted">
                    {hasConfig
                      ? trf('{0} phút · {1} phần', { 0: mins, 1: secCount })
                      : tr('Chưa cấu hình')}
                  </p>
                </div>
              );
            },
          },
        ];

    const statusCol = {
      key: 'publishStatus',
      header: tr('Trạng thái'),
      align: 'center',
      compact: true,
      render: (row) => {
        const meta = getAuthorStatusMeta(row.publishStatus);
        return <AdminStatusBadge tone={meta.tone} label={tr(meta.label)} />;
      },
    };

    return [titleCol, ...middleCols, statusCol];
  }, [isPracticeMode, tr, trf]);

  const levelSections = useMemo(
    () => (editingExam ? sectionsForLevel(editingExam.certificateLevelId) : []),
    [editingExam, sectionsForLevel],
  );

  const pageTitle = isPracticeMode ? 'Bộ đề luyện tập' : 'Đề thi thử JLPT';
  const createCtaLabel = isPracticeMode ? 'Tạo bộ đề' : 'Tạo đề thi';
  const isProposedRevision = Boolean(editingExam?.parentExamId);
  const submitFooterLabel = isProposedRevision
    ? tr('Gửi đề xuất chỉnh sửa')
    : isAuthorNeedsRevisionStatus(editingExam?.publishStatus)
      ? tr('Gửi lại')
      : tr('Gửi duyệt');

  return (
    <ContentAuthorShell breadcrumb={tr(pageTitle)}>
      <AdminWorkspace viewportLocked page={isPracticeMode ? 'PracticeSets' : 'ExamBuilder'}>
        <h1 className="sr-only">{tr(pageTitle)}</h1>

        <UnifiedToolbar
          ariaLabel={tr(pageTitle)}
          summary={{
            count: filteredRows.length,
            totalCount: modeFilteredRows.length,
            label: tr(isPracticeMode ? 'bộ đề' : 'đề thi'),
            loading: examsQuery.isPending,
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
            placeholder: isPracticeMode ? 'Tìm bộ đề luyện tập…' : 'Tìm đề thi thử JLPT…',
            ariaLabel: tr(pageTitle),
            className: 'sm:max-w-[260px]',
          }}
          filters={
            <FilterPopover
              label="Bộ lọc"
              panelTitle="Lọc danh sách"
              activeCount={activeAdvancedFilterCount}
              hasReset={hasFilters}
              onReset={resetFilters}
              triggerTestId="exam-workspace-filters-trigger"
            >
              <div className="space-y-3.5">
                {isPracticeMode && (
                  <FilterPopoverSection label="Loại bộ đề">
                    <div className="flex flex-wrap gap-1.5">
                      <FilterChip
                        active={filterKind === 'ALL'}
                        onClick={() => {
                          setFilterKind('ALL');
                          setPage(1);
                        }}
                      >
                        {tr('Tất cả')}
                      </FilterChip>
                      {PRACTICE_KIND_OPTIONS.map((opt) => (
                        <FilterChip
                          key={opt.value}
                          active={filterKind === opt.value}
                          onClick={() => {
                            setFilterKind(opt.value);
                            setPage(1);
                          }}
                        >
                          {tr(opt.label)}
                        </FilterChip>
                      ))}
                    </div>
                  </FilterPopoverSection>
                )}

                <FilterPopoverSection label="Trạng thái">
                  <div className="flex flex-wrap gap-1.5">
                    {statusFilterOptions.map((opt) => (
                      <FilterChip
                        key={opt.value}
                        active={filterStatus === opt.value}
                        onClick={() => {
                          setFilterStatus(opt.value);
                          setPage(1);
                        }}
                      >
                        {opt.label}
                      </FilterChip>
                    ))}
                  </div>
                </FilterPopoverSection>
              </div>
            </FilterPopover>
          }
          actions={
            <div className="flex flex-wrap items-center gap-2">
              {extraHeaderAction}
              {isPracticeMode ? (
                <ActionMenu
                  label={createCtaLabel}
                  icon={Plus}
                  variant="primary"
                  size="md"
                  testId="practice-builder-create-menu"
                  items={[
                    {
                      key: 'PracticeSet',
                      label: 'Bộ đề theo kỹ năng',
                      description: 'Tập trung 1 kỹ năng (Từ vựng, Ngữ pháp, Đọc hoặc Nghe)',
                      icon: Layers,
                      onClick: () => startNewExam('PracticeSet'),
                    },
                    {
                      key: 'MixedPractice',
                      label: 'Bộ luyện tập tổng hợp',
                      description: 'Kết hợp nhiều kỹ năng và phần thi khác nhau',
                      icon: Layers,
                      onClick: () => startNewExam('MixedPractice'),
                    },
                  ]}
                />
              ) : (
                <Button
                  variant="primary"
                  size="md"
                  icon={Plus}
                  onClick={() => startNewExam('FullMockTest')}
                  data-testid="exam-builder-create-btn"
                >
                  {tr(createCtaLabel)}
                </Button>
              )}
            </div>
          }
          refresh={{
            onRefresh: () => examsQuery.refetch({ cancelRefetch: true }),
            refreshing: examsQuery.isFetching && !examsQuery.isPending,
          }}
        />

        <ActiveFilterBar
          items={activeFilterChips}
          count={examsQuery.isSuccess ? filteredRows.length : undefined}
          onResetAll={resetFilters}
        />

        <DataRefreshBoundary
          query={examsQuery}
          hasData={modeFilteredRows.length > 0}
          context="mocktest"
          fillHeight
          loadingLabel={tr(isPracticeMode ? 'Đang tải danh sách bộ đề…' : 'Đang tải danh sách đề thi…')}
          errorTitle={tr(isPracticeMode ? 'Chưa tải được danh sách bộ đề' : 'Chưa tải được danh sách đề thi')}
          onRetry={() => examsQuery.refetch()}
        >
          {filteredRows.length === 0 ? (
            <ContextualEmptyState
              variant={hasFilters ? 'search' : 'compact'}
              illustration={hasFilters ? 'search' : 'certificate'}
              title={hasFilters ? tr('Không tìm thấy kết quả phù hợp') : tr(isPracticeMode ? 'Chưa có bộ đề luyện tập nào' : 'Chưa có đề thi thử JLPT nào')}
              description={
                hasFilters
                  ? tr('Thử thay đổi bộ lọc hoặc từ khóa tìm kiếm.')
                  : tr(isPracticeMode ? 'Tạo bộ đề luyện tập mới để biên soạn câu hỏi, bài đọc hoặc bài nghe.' : 'Tạo đề thi thử JLPT với đầy đủ các kỹ năng chuẩn.')
              }
              action={
                hasFilters ? (
                  <Button variant="outline" size="sm" onClick={resetFilters}>
                    {tr('Xóa bộ lọc')}
                  </Button>
                ) : (
                  <Button variant="primary" icon={Plus} onClick={() => startNewExam(isPracticeMode ? 'PracticeSet' : 'FullMockTest')}>
                    {tr(createCtaLabel)}
                  </Button>
                )
              }
            />
          ) : (
            <AdminDataTable
              columns={examColumns}
              rows={pagedRows}
              keyField="id"
              page={page}
              pageSize={pageSize}
              total={filteredRows.length}
              itemLabel={isPracticeMode ? 'bộ đề' : 'đề thi'}
              fillHeight
              showTotal={false}
              showPageJump={false}
              actionsHeader={tr('Thao tác')}
              onPageChange={setPage}
              onPageSizeChange={(nextSize) => {
                setPageSize(nextSize);
                setPage(1);
              }}
              onRowClick={(row) => setPreviewExamRow(row)}
              rowActions={(row) => {
                const approved = isAuthorApprovedStatus(row.publishStatus);
                const needsRevision = isAuthorNeedsRevisionStatus(row.publishStatus);
                const isLegacyDraft = matchesAuthorStatusFilter(row.publishStatus, 'Draft');
                const canEdit = needsRevision || isLegacyDraft;
                const canDelete = row.id < 0 && (needsRevision || isLegacyDraft);
                return (
                  <RowActions
                    items={[
                      {
                        key: 'view',
                        kind: 'view',
                        tooltip: tr('Xem chi tiết'),
                        onClick: () => setPreviewExamRow(row),
                      },
                      ...(canEdit
                        ? [
                            {
                              key: 'edit',
                              kind: 'edit',
                              tooltip: tr('Chỉnh sửa'),
                              tone: needsRevision ? 'warning' : 'neutral',
                              onClick: () => void openExamDetail(row.id),
                            },
                          ]
                        : []),
                      ...(isLegacyDraft
                        ? [
                            {
                              key: 'submit',
                              kind: 'submit',
                              tooltip: tr('Gửi duyệt'),
                              tone: 'success',
                              onClick: () => setSubmitTargetId(row.id),
                            },
                          ]
                        : []),
                      ...(approved
                        ? [
                            {
                              key: 'propose',
                              kind: 'propose',
                              tooltip: tr('Đề xuất chỉnh sửa'),
                              onClick: () => void handleProposeRevision(row.id),
                            },
                          ]
                        : []),
                      ...(canDelete
                        ? [
                            {
                              key: 'delete',
                              kind: 'delete',
                              tooltip: tr('Xóa'),
                              onClick: async () => {
                                const ok = await confirmAction({
                                  title: tr('Xóa mục chưa duyệt?'),
                                  description: tr('Mục này sẽ bị xóa khỏi danh sách của bạn và không thể khôi phục.'),
                                  confirmLabel: tr('Xóa'),
                                  cancelLabel: tr('Giữ lại'),
                                  tone: 'danger',
                                });
                                if (ok) deleteMutation.mutate(row.id);
                              },
                            },
                          ]
                        : []),
                    ]}
                  />
                );
              }}
            />
          )}
        </DataRefreshBoundary>
      </AdminWorkspace>

      {/* Unified Detail / Editor / Subview Modal */}
      <Modal
        open={Boolean(previewExamRow || editingExam)}
        onClose={() => {
          setPreviewExamRow(null);
          setOpenedExam(null);
        }}
        beforeClose={async () => {
          if (editingExam) {
            if (inlineModalTarget) {
              const ok = await closeInlineModal();
              if (!ok) return false;
            }
            return closeExamModal();
          }
          setPreviewExamRow(null);
          return true;
        }}
        dismissible={!validateMutation.isPending && !saveAndSubmitMutation.isPending}
        variant={
          editingExam
            ? bankPickerTarget !== null
              ? 'detail'
              : inlineModalTarget
                ? 'form'
                : isLocked
                  ? 'detail'
                  : 'form'
            : 'detail'
        }
        size={
          editingExam
            ? bankPickerTarget !== null || inlineModalTarget
              ? 'xl'
              : isPracticeMode
                ? '2xl'
                : '3xl'
            : isPracticeMode
              ? 'lg'
              : 'xl'
        }
        title={
          editingExam
            ? bankPickerTarget !== null
              ? tr('Chọn câu hỏi từ Ngân hàng')
              : inlineModalTarget
                ? inlineModalTarget.editorMode === 'passage'
                  ? tr(inlineModalTarget.passageGroup?.skill === 'Listening' ? 'Tạo bài nghe mới' : 'Tạo bài đọc mới')
                  : tr('Tạo câu hỏi mới')
                : editingExam.title?.trim() || formatExamKindLabel(editingExam.examKind, tr)
            : previewExamRow
              ? formatDisplayTitle(previewExamRow.title, tr)
              : ''
        }
        titleBadge={
          editingExam ? (
            bankPickerTarget === null && !inlineModalTarget ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone="brand" size="sm" icon={false}>{formatExamKindLabel(editingExam.examKind, tr)}</Badge>
                <AdminStatusBadge
                  tone={getAuthorStatusMeta(isProposedRevision ? 'Approved' : editingExam.publishStatus).tone}
                  label={tr(isProposedRevision ? 'Đề xuất chỉnh sửa' : getAuthorStatusMeta(editingExam.publishStatus).label)}
                />
              </div>
            ) : null
          ) : previewExamRow ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone="brand" size="sm" icon={false}>{formatExamKindLabel(previewExamRow.examKind, tr)}</Badge>
              <AdminStatusBadge
                tone={getAuthorStatusMeta(previewExamRow.publishStatus).tone}
                label={tr(getAuthorStatusMeta(previewExamRow.publishStatus).label)}
              />
            </div>
          ) : null
        }
        subheader={
          editingExam ? (
            bankPickerTarget !== null ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  icon={ArrowLeft}
                  onClick={() => setBankPickerTarget(null)}
                >
                  {tr('Quay lại danh sách phần thi')}
                </Button>
                <span className="text-xs text-rp-text-muted">
                  {tr('Chọn câu hỏi có sẵn để sao chép nhanh vào phần thi.')}
                </span>
              </div>
            ) : inlineModalTarget ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  icon={ArrowLeft}
                  onClick={() => void closeInlineModal()}
                >
                  {tr('Quay lại danh sách phần thi')}
                </Button>
                <span className="text-xs text-rp-text-muted">
                  {editingExam.title?.trim() || formatExamKindLabel(editingExam.examKind, tr)}
                </span>
              </div>
            ) : editingExam?.id ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-rp-text-muted">
                  {tr('Bạn có thể kiểm tra cấu trúc hoặc xuất tệp dữ liệu bất kỳ lúc nào.')}
                </span>
                <ActionMenu
                  label="Xuất dữ liệu"
                  icon={Download}
                  variant="secondary"
                  size="sm"
                  testId="exam-editor-export-menu"
                  items={[
                    {
                      key: 'exp-xlsx',
                      label: 'Xuất bảng tính Excel',
                      icon: FileSpreadsheet,
                      onClick: () => handleExportExam(editingExam.id, 'xlsx', false),
                    },
                    {
                      key: 'exp-json',
                      label: 'Xuất tệp dữ liệu cấu trúc',
                      icon: Download,
                      onClick: () => handleExportExam(editingExam.id, 'json', true),
                    },
                    {
                      key: 'exp-zip',
                      label: 'Xuất gói đề thi kèm tệp',
                      icon: FileArchive,
                      onClick: () => handleExportExam(editingExam.id, 'zip', true),
                    },
                    {
                      key: 'exp-pdf-exam',
                      label: 'Xuất PDF đề thi',
                      icon: FileText,
                      onClick: () => handleExportExam(editingExam.id, 'pdf', false),
                    },
                    {
                      key: 'exp-pdf-ans',
                      label: 'Xuất PDF đáp án',
                      icon: FileText,
                      onClick: () => handleExportExam(editingExam.id, 'pdf', true),
                    },
                  ]}
                />
              </div>
            ) : null
          ) : null
        }
        footer={
          editingExam ? (
            bankPickerTarget !== null ? (
              <div className="flex w-full justify-end gap-2">
                <Button type="button" variant="secondary" onClick={() => setBankPickerTarget(null)}>
                  {tr('Quay lại')}
                </Button>
              </div>
            ) : inlineModalTarget ? (
              <div className="flex w-full justify-end gap-2">
                <Button type="button" variant="secondary" onClick={() => void closeInlineModal()}>
                  {tr('Hủy')}
                </Button>
                <Button type="submit" form={inlineComposerFormId} variant="primary" icon={Plus}>
                  {tr('Thêm vào phần thi')}
                </Button>
              </div>
            ) : (
              <div className="flex w-full flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-rp-text-muted">
                  {sessionEnabled && examDirty && saveStatusLabel ? tr(saveStatusLabel) : ''}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="ghost" onClick={closeExamModal} disabled={saveAndSubmitMutation.isPending}>
                    {isLocked ? tr('Đóng') : tr('Hủy')}
                  </Button>
                  {!isLocked && (
                    <>
                      <Button
                        variant="outline"
                        icon={ShieldCheck}
                        loading={validateMutation.isPending}
                        onClick={() => validateMutation.mutate()}
                      >
                        {tr('Kiểm tra đề')}
                      </Button>
                      <Button
                        variant="primary"
                        icon={Send}
                        loading={saveAndSubmitMutation.isPending}
                        disabled={!editingExam.title?.trim()}
                        onClick={() => saveAndSubmitMutation.mutate(editingExam)}
                      >
                        {submitFooterLabel}
                      </Button>
                    </>
                  )}
                </div>
              </div>
            )
          ) : previewExamRow ? (
            <div className="flex w-full flex-wrap items-center justify-end gap-2">
              {isAuthorApprovedStatus(previewExamRow.publishStatus) ? (
                <Button
                  variant="outline"
                  icon={GitBranch}
                  onClick={() => {
                    const cached = previewDetailQuery.data;
                    const id = previewExamRow.id;
                    setPreviewExamRow(null);
                    if (cached && Number(cached.id) === Number(id)) {
                      startRevisionCopy(cached);
                    } else {
                      void handleProposeRevision(id);
                    }
                  }}
                >
                  {tr('Đề xuất chỉnh sửa')}
                </Button>
              ) : previewExamRow.publishStatus !== 'PendingReview' ? (
                <Button
                  variant="primary"
                  icon={Pencil}
                  onClick={() => {
                    const cached = previewDetailQuery.data;
                    const id = previewExamRow.id;
                    setPreviewExamRow(null);
                    if (cached && Number(cached.id) === Number(id)) {
                      setOpenedExam(cached);
                    } else {
                      void openExamDetail(id);
                    }
                  }}
                >
                  {isAuthorNeedsRevisionStatus(previewExamRow.publishStatus) ? tr('Chỉnh sửa & gửi lại') : tr('Chỉnh sửa')}
                </Button>
              ) : null}
              <Button variant="secondary" onClick={() => setPreviewExamRow(null)}>
                {tr('Đóng')}
              </Button>
            </div>
          ) : null
        }
      >
        {!editingExam && previewExamRow ? (
          previewDetailQuery.isPending ? (
            <SakuraLoader variant="section" label={tr('Đang tải chi tiết…')} />
          ) : previewDetailQuery.isError ? (
            <ContextualErrorState compact error={previewDetailQuery.error} onRetry={() => previewDetailQuery.refetch()} />
          ) : previewDetailQuery.data ? (
            <div className="space-y-4">
              {previewDetailQuery.data.reviewNote && (
                <Banner
                  tone={isAuthorNeedsRevisionStatus(previewDetailQuery.data.publishStatus) ? 'danger' : 'info'}
                  title={tr('Phản hồi từ Quản trị viên')}
                >
                  {previewDetailQuery.data.reviewNote}
                </Banner>
              )}
              <OverlayCard className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="neutral" size="sm" icon={false}>{previewDetailQuery.data.certificateLevelCode || 'JLPT'}</Badge>
                  <AdminStatusBadge
                    tone={getAuthorStatusMeta(previewDetailQuery.data.publishStatus).tone}
                    label={tr(getAuthorStatusMeta(previewDetailQuery.data.publishStatus).label)}
                  />
                  <Badge tone="brand" size="sm" icon={false}>
                    {trf('{0} phút', { 0: previewDetailQuery.data.timeLimitMinutes || 0 })}
                  </Badge>
                </div>
                {previewDetailQuery.data.description && (
                  <p className="text-sm text-rp-text-2">{previewDetailQuery.data.description}</p>
                )}
              </OverlayCard>

              {(previewDetailQuery.data.sections || []).map((sec, sIdx) => (
                <OverlayCard key={sIdx} className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-rp-text">{sec.title || `${tr('Phần')} ${sIdx + 1}`}</span>
                    <Badge tone="neutral" size="sm" icon={false}>
                      {trf('{0} câu', { 0: sec.questions?.length || 0 })}
                    </Badge>
                  </div>
                  {(sec.questions || []).slice(0, 6).map((slot, qIdx) => (
                    <p key={qIdx} className="rp-jp truncate border-t border-rp-line/60 pt-1.5 text-xs text-rp-text-2">
                      {qIdx + 1}. {slot.inlineQuestion?.questionText || '—'}
                    </p>
                  ))}
                  {(sec.questions?.length || 0) > 6 && (
                    <p className="text-xs text-rp-text-muted">
                      {trf('… và {0} câu hỏi khác', { 0: sec.questions.length - 6 })}
                    </p>
                  )}
                </OverlayCard>
              ))}
            </div>
          ) : null
        ) : editingExam && bankPickerTarget !== null ? (
          <div className="space-y-3">
            <SearchInput
              value={pickerKeyword}
              onChange={(e) => setPickerKeyword(e.target.value)}
              onClear={() => setPickerKeyword('')}
              placeholder={tr('Tìm nội dung câu hỏi trong ngân hàng…')}
              aria-label={tr('Tìm câu hỏi')}
            />

            {bankPickerQuery.isPending ? (
              <SakuraLoader variant="section" context="lesson" delay={120} />
            ) : bankPickerQuery.isError ? (
              <ContextualErrorState compact error={bankPickerQuery.error} onRetry={() => bankPickerQuery.refetch()} />
            ) : (bankPickerQuery.data?.items || []).length === 0 ? (
              <ContextualEmptyState
                variant="search"
                title={tr('Không tìm thấy câu hỏi phù hợp')}
                description={tr('Thử từ khóa khác hoặc soạn câu hỏi mới trực tiếp vào phần thi.')}
              />
            ) : (
              <div className="space-y-2">
                {(bankPickerQuery.data?.items || []).map((q) => {
                  const statusMeta = getAuthorStatusMeta(q.publishStatus);
                  return (
                    <Card key={q.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge tone="neutral" size="sm" icon={false}>{q.certificateLevelCode}</Badge>
                          <Badge tone="info" size="sm" icon={false}>{formatSkillLabel(q.skillName, tr)}</Badge>
                          <Badge tone="brand" size="sm" icon={false}>{formatTemplateKindLabel(q.templateKind || q.questionType, tr)}</Badge>
                          <AdminStatusBadge tone={statusMeta.tone} label={tr(statusMeta.label)} />
                        </div>
                        <p className="rp-jp text-sm font-medium text-rp-text">{q.questionText}</p>
                      </div>
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => addBankQuestionsToSection(bankPickerTarget, q)}
                      >
                        {tr('Gắn vào phần thi')}
                      </Button>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        ) : editingExam && inlineModalTarget ? (
          <div className="rounded-rp-card border border-rp-line bg-rp-surface p-4 shadow-rp-card sm:p-5">
            <SkillQuestionEditor
              embedded
              hideFooter
              formId={inlineComposerFormId}
              mode={inlineModalTarget.editorMode}
              initialQuestion={inlineModalTarget.question || null}
              initialPassageGroup={inlineModalTarget.passageGroup || null}
              onDirtyChange={setInlineDirty}
              onApplyLocal={(result) => applyLocalEditorOutput(inlineModalTarget.sectionIdx, result)}
            />
          </div>
        ) : editingExam ? (
          <div className="space-y-4">
            {sessionEnabled && hasRestorable && !restoreDismissed && !examDirty && (
              <Banner
                tone="info"
                title={tr('Phát hiện nội dung đang soạn dở ở phiên này')}
                actions={
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      onClick={() => {
                        const snap = restoreSnapshot();
                        if (snap) setEditingExam(snap);
                        setRestoreDismissed(true);
                      }}
                    >
                      {tr('Khôi phục')}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        clearSnapshot();
                        setRestoreDismissed(true);
                      }}
                    >
                      {tr('Bỏ qua')}
                    </Button>
                  </div>
                }
              >
                {tr('Bạn có thể tiếp tục phần nội dung vừa soạn dở trước đó hoặc bắt đầu mới.')}
              </Banner>
            )}

            {editingExam.reviewNote && (
              <Banner
                tone={isAuthorNeedsRevisionStatus(editingExam.publishStatus) ? 'danger' : 'info'}
                title={tr('Phản hồi từ Quản trị viên')}
              >
                {editingExam.reviewNote}
              </Banner>
            )}

            {isLocked && (
              <Banner
                tone="info"
                title={tr('Nội dung đang khóa chỉnh sửa trực tiếp')}
                actions={
                  isAuthorApprovedStatus(editingExam.publishStatus) ? (
                    <Button
                      size="sm"
                      variant="primary"
                      icon={GitBranch}
                      onClick={() => startRevisionCopy(editingExam)}
                    >
                      {tr('Đề xuất chỉnh sửa')}
                    </Button>
                  ) : null
                }
              >
                {tr('Nội dung đang chờ duyệt hoặc đã xuất bản không thể sửa trực tiếp để bảo vệ dữ liệu học viên.')}
              </Banner>
            )}

            {validationResult && (
              <Banner
                tone={validationResult.isValid ? 'success' : 'warning'}
                title={tr('Kết quả kiểm tra cấu trúc')}
              >
                <p className="text-sm">
                  {trf('Tổng câu hỏi: {0} · Thiếu âm thanh nghe hiểu: {1} · Kỹ năng: {2}', {
                    0: validationResult.totalQuestions ?? 0,
                    1: validationResult.missingAudioCount ?? 0,
                    2: (validationResult.coveredSkills || []).map((s) => formatSkillLabel(s, tr)).join(', ') || '—',
                  })}
                </p>
                {validationResult.issues?.length > 0 && (
                  <ul className="mt-2 space-y-1 text-xs">
                    {validationResult.issues.map((iss, i) => (
                      <li key={i} className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={iss.severity === 'Error' ? 'danger' : 'warning'} size="sm" icon={false}>
                          {iss.severity === 'Error' ? tr('Bắt buộc') : tr('Lưu ý')}
                        </Badge>
                        <span>{iss.message}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Banner>
            )}

            <OverlayCard className="space-y-4">
              <p className="text-xs font-bold uppercase tracking-wider text-rp-text-muted">
                {tr('Thông tin chung')}
              </p>
              <fieldset disabled={isLocked} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Field label={tr(isPracticeMode ? 'Tiêu đề bộ đề' : 'Tiêu đề đề thi')} required className="sm:col-span-2">
                  <Input
                    value={editingExam.title}
                    onChange={(e) => mutateEditingExam({ title: e.target.value })}
                    placeholder={tr(isPracticeMode ? 'VD: JLPT N4 Bộ luyện Ngữ pháp & Đọc hiểu' : 'VD: JLPT N3 Đề thi thử số 01')}
                  />
                </Field>
                {isPracticeMode && (
                  <Field label={tr('Loại bộ đề')} required>
                    <CustomSelect
                      value={editingExam.examKind}
                      onChange={(v) => mutateEditingExam({ examKind: v })}
                      options={PRACTICE_KIND_OPTIONS.map((k) => ({ value: k.value, label: tr(k.label) }))}
                    />
                  </Field>
                )}
                <Field label={tr('Cấp độ JLPT')} required>
                  <CustomSelect
                    value={String(editingExam.certificateLevelId)}
                    onChange={(v) => mutateEditingExam({ certificateLevelId: Number(v) })}
                    options={levels.map((l) => ({ value: String(l.id), label: `${l.certificate} · ${l.code}` }))}
                  />
                </Field>
                <Field label={tr('Thời lượng tổng (phút)')} required>
                  <Input
                    type="number"
                    min={1}
                    max={300}
                    value={editingExam.timeLimitMinutes}
                    onChange={(e) => mutateEditingExam({ timeLimitMinutes: Number(e.target.value) || 20 })}
                  />
                </Field>
                <Field label={tr('Cách tính điểm')}>
                  <CustomSelect
                    value={editingExam.blueprintPolicy?.scoringPolicy || (isPracticeMode ? 'Standard' : 'SimulatedJlpt')}
                    onChange={(v) =>
                      mutateEditingExam({
                        blueprintPolicy: { ...(editingExam.blueprintPolicy || {}), scoringPolicy: v },
                      })
                    }
                    options={[
                      { value: 'SimulatedJlpt', label: tr('Tính điểm mô phỏng kỳ thi JLPT') },
                      { value: 'Standard', label: tr('Luyện tập tiêu chuẩn') },
                    ]}
                  />
                </Field>
                <Field label={tr('Mô tả chi tiết')} className="sm:col-span-2 lg:col-span-3">
                  <Textarea
                    rows={2}
                    value={editingExam.description || ''}
                    onChange={(e) => mutateEditingExam({ description: e.target.value })}
                  />
                </Field>
                <div className="flex flex-wrap items-center gap-4 sm:col-span-2 lg:col-span-3">
                  <Checkbox
                    label={tr('Cho xem đáp án sau khi nộp bài')}
                    checked={editingExam.blueprintPolicy?.showAnswersAfterSubmit ?? true}
                    onChange={(e) =>
                      mutateEditingExam({
                        blueprintPolicy: {
                          ...(editingExam.blueprintPolicy || {}),
                          showAnswersAfterSubmit: e.target.checked,
                        },
                      })
                    }
                  />
                  <Checkbox
                    label={tr('Hiển thị giải thích sau khi nộp bài')}
                    checked={editingExam.blueprintPolicy?.showExplanationsAfterSubmit ?? true}
                    onChange={(e) =>
                      mutateEditingExam({
                        blueprintPolicy: {
                          ...(editingExam.blueprintPolicy || {}),
                          showExplanationsAfterSubmit: e.target.checked,
                        },
                      })
                    }
                  />
                </div>
              </fieldset>
            </OverlayCard>

            {/* Sections */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-rp-text">
                  {tr('Danh sách phần thi & câu hỏi')} ({editingExam.sections?.length || 0})
                </h3>
                {!isLocked && (
                  <Button variant="secondary" size="sm" icon={Plus} onClick={addSection}>
                    {tr('Thêm phần thi')}
                  </Button>
                )}
              </div>

              {(editingExam.sections || []).map((section, sIdx) => (
                <OverlayCard key={sIdx} className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rp-line pb-2.5">
                    <div className="flex items-center gap-2">
                      <Badge tone="brand" size="sm" icon={false}>{tr('Phần')} {sIdx + 1}</Badge>
                      <span className="text-sm font-semibold text-rp-text">{section.title || '—'}</span>
                      <Badge tone="neutral" size="sm" icon={false}>
                        {trf('{0} câu', { 0: section.questions?.length || 0 })}
                      </Badge>
                    </div>
                    {!isLocked && (
                      <div className="flex items-center gap-1">
                        <IconButton icon={ArrowUp} size="xs" variant="ghost" label={tr('Lên')} onClick={() => moveSection(sIdx, -1)} />
                        <IconButton icon={ArrowDown} size="xs" variant="ghost" label={tr('Xuống')} onClick={() => moveSection(sIdx, 1)} />
                        {editingExam.sections.length > 1 && (
                          <IconButton icon={Trash2} size="xs" variant="ghost" label={tr('Xóa phần')} onClick={() => removeSection(sIdx)} />
                        )}
                      </div>
                    )}
                  </div>

                  <fieldset disabled={isLocked} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <Field label={tr('Tên phần thi')}>
                      <Input value={section.title || ''} onChange={(e) => updateSection(sIdx, { title: e.target.value })} />
                    </Field>
                    <Field label={tr('Kỹ năng')}>
                      <CustomSelect
                        value={section.languageSkillId ? String(section.languageSkillId) : ''}
                        onChange={(v) => updateSection(sIdx, { languageSkillId: Number(v) })}
                        options={skills.map((sk) => ({ value: String(sk.id), label: formatSkillLabel(sk.name, tr) }))}
                      />
                    </Field>
                    <Field label={tr('Khung phần thi')}>
                      <CustomSelect
                        value={section.certificateSectionId ? String(section.certificateSectionId) : ''}
                        onChange={(v) => {
                          const found = levelSections.find((item) => Number(item.id) === Number(v));
                          updateSection(sIdx, {
                            certificateSectionId: Number(v),
                            certificateSectionCode: found?.code || '',
                          });
                        }}
                        options={levelSections.map((item) => ({
                          value: String(item.id),
                          label: `${item.name} (${item.code})`,
                        }))}
                      />
                    </Field>
                    <Field label={tr('Thời lượng phần (phút)')}>
                      <Input
                        type="number"
                        min={1}
                        max={180}
                        value={section.durationMinutes ?? 20}
                        onChange={(e) => updateSection(sIdx, { durationMinutes: Number(e.target.value) || 15 })}
                      />
                    </Field>
                  </fieldset>

                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-bold uppercase tracking-wider text-rp-text-muted">{tr('Câu hỏi trong phần này')}</p>
                      {!isLocked && (
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="xs"
                            variant="outline"
                            icon={Layers}
                            onClick={() => {
                              setPickerKeyword('');
                              setBankPickerTarget(sIdx);
                            }}
                          >
                            {tr('Chọn từ Ngân hàng')}
                          </Button>
                          <Button
                            size="xs"
                            variant="secondary"
                            icon={Plus}
                            onClick={() => {
                              const skillObj = skills.find((sk) => Number(sk.id) === Number(section.languageSkillId));
                              const levelObj = levels.find((lv) => Number(lv.id) === Number(editingExam.certificateLevelId));
                              setInlineDirty(false);
                              setInlineModalTarget({
                                sectionIdx: sIdx,
                                editorMode: 'question',
                                question: createBlankCanonicalQuestion(skillObj?.name || 'Vocabulary', levelObj?.code || 'N4'),
                              });
                            }}
                          >
                            {tr('Soạn câu hỏi mới')}
                          </Button>
                          <Button
                            size="xs"
                            variant="secondary"
                            icon={BookOpen}
                            onClick={() => {
                              const skillObj = skills.find((sk) => Number(sk.id) === Number(section.languageSkillId));
                              const levelObj = levels.find((lv) => Number(lv.id) === Number(editingExam.certificateLevelId));
                              const passageSkill = /listening|nghe/i.test(String(skillObj?.name || '')) ? 'Listening' : 'Reading';
                              setInlineDirty(false);
                              setInlineModalTarget({
                                sectionIdx: sIdx,
                                editorMode: 'passage',
                                passageGroup: createBlankPassageGroup(passageSkill, levelObj?.code || 'N4'),
                              });
                            }}
                          >
                            {tr('Soạn bài đọc / nghe')}
                          </Button>
                        </div>
                      )}
                    </div>

                    {(!section.questions || section.questions.length === 0) ? (
                      <p className="rounded-xl border border-dashed border-rp-line p-4 text-center text-xs text-rp-text-muted">
                        {tr('Chưa có câu hỏi nào. Hãy chọn từ Ngân hàng câu hỏi hoặc soạn trực tiếp vào phần này.')}
                      </p>
                    ) : (
                      <ul className="divide-y divide-rp-line rounded-xl border border-rp-line bg-rp-bg-2/60">
                        {section.questions.map((slot, qIdx) => {
                          const q = slot.inlineQuestion || {};
                          return (
                            <li key={qIdx} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm">
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <Badge tone="brand" size="sm" icon={false}>{trf('Câu {0}', { 0: qIdx + 1 })}</Badge>
                                  {q.passage?.title && (
                                    <Badge tone="info" size="sm" icon={BookOpen}>{q.passage.title}</Badge>
                                  )}
                                  {(q.templateKind || q.questionType) && (
                                    <Badge tone="neutral" size="sm" icon={false}>
                                      {formatTemplateKindLabel(q.templateKind || q.questionType, tr)}
                                    </Badge>
                                  )}
                                </div>
                                <p className="rp-jp truncate font-medium text-rp-text">
                                  {q.questionText
                                    ? <RichQuestionText text={q.questionText} />
                                    : trf('Câu hỏi đã gắn (vị trí {0})', { 0: qIdx + 1 })}
                                </p>
                              </div>
                              {!isLocked && (
                                <IconButton
                                  icon={Trash2}
                                  size="xs"
                                  variant="ghost"
                                  label={tr('Gỡ khỏi phần thi')}
                                  onClick={() => removeQuestionSlot(sIdx, qIdx)}
                                />
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                </OverlayCard>
              ))}
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Legacy Draft Quick-Submit Alert */}
      <AlertDialog
        open={Boolean(submitTargetId)}
        onClose={() => setSubmitTargetId(null)}
        onConfirm={() => submitTargetId && submitLegacyDraftMutation.mutate(submitTargetId)}
        loading={submitLegacyDraftMutation.isPending}
        tone="success"
        title={tr('Gửi Quản trị viên xét duyệt?')}
        description={tr('Nội dung sẽ chuyển sang trạng thái Chờ duyệt.')}
        confirmLabel={tr('Gửi duyệt')}
        cancelLabel={tr('Quay lại')}
      />
    </ContentAuthorShell>
  );
}
