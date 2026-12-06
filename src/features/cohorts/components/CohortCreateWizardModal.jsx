import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarDays,
  Clock,
  RefreshCw,
  Send,
  UsersRound,
} from 'lucide-react';
import {
  Badge,
  Banner,
  Button,
  CustomSelect,
  DatePicker,
  Field,
  Input,
  Modal,
  NumberInput,
  SearchInput,
  TimeInput,
  WeekdayPicker,
  confirmAction,
  notify,
} from '@/components/ui';
import OnboardingStepper from '@/features/auth/components/OnboardingStepper.jsx';
import MentorCandidateGrid from './MentorCandidateGrid.jsx';
import {
  courseGet,
  createAdminCohort,
  getAdminCohortMentorCandidates,
  listLevelPreparationZips,
  uploadLevelPreparationZip,
} from '@/features/cohorts/api/cohortApi.js';
import { getAdminMentors, getCurrentMentorGroupPolicy, unwrapApiList } from '@/features/admin/api/adminApi.js';
import { describeApiError } from '@/api/apiErrors.js';
import { formatTuitionVnd } from '@/features/scheduling/utils/proposalValidation.js';
import { formatDate } from '@/utils/dateTimeFormat.js';
import { useNow } from '@/hooks/useNow.js';
import { useLocale } from '@/locales/locale.js';
import {
  ALLOWED_CLASS_SESSION_MINUTES,
  DEFAULT_CLASS_SESSION_MINUTES,
  MAX_COHORT_DURATION_WEEKS,
  ORDERED_WEEKDAYS,
  SUPPORTED_COHORT_LEVELS,
  WEEKDAY_SHORT_LABELS,
  classifyMentorsForCohort,
  formatDurationLabel,
  formatSessionRow24,
  formatTotalCourseDuration,
  formatVndDigits,
  sanitizePositiveIntDigits,
  todayVnDateKey,
  validateCohortStep1,
  validateCohortStep2,
  validateCohortStep3,
} from '@/features/cohorts/utils/cohortAssignmentModel.js';

const WIZARD_STEPS = [
  { id: 'info', stepNumber: 1, shortTitle: 'Thông tin lớp' },
  { id: 'schedule', stepNumber: 2, shortTitle: 'Thiết lập lịch' },
  { id: 'mentor', stepNumber: 3, shortTitle: 'Phân công giáo viên' },
];

const DEFAULT_POLICY_LIMITS = Object.freeze({
  maxLearners: 4,
  sessionMinutes: DEFAULT_CLASS_SESSION_MINUTES,
  allowedSessionMinutes: ALLOWED_CLASS_SESSION_MINUTES,
});

const INITIAL_FORM = {
  name: '',
  level: '',
  capacity: '',
  price: '',
  durationWeeks: '',
  firstDate: '',
  selectedDays: [],
  sessionMinutes: String(DEFAULT_CLASS_SESSION_MINUTES),
  startTime: '',
  mentorId: '',
};

function focusFieldElement(el) {
  if (!el || typeof el.focus !== 'function') return;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  window.setTimeout(() => {
    try {
      el.focus({ preventScroll: true });
    } catch {
      el.focus();
    }
  }, 60);
}

export default function CohortCreateWizardModal({ open, onClose, onCreated }) {
  const { tr, trf } = useLocale();
  const queryClient = useQueryClient();

  const [step, setStep] = useState(0);
  const [form, setForm] = useState(INITIAL_FORM);
  const [touchedSteps, setTouchedSteps] = useState({ 0: false, 1: false, 2: false });
  const [levelZipFile, setLevelZipFile] = useState(null);
  const [uploadingLevelZip, setUploadingLevelZip] = useState(false);
  const [levelZipError, setLevelZipError] = useState('');
  const [levelZipInputVersion, setLevelZipInputVersion] = useState(0);

  const [levels, setLevels] = useState([]);
  const [loadingLevels, setLoadingLevels] = useState(false);
  const [catalogError, setCatalogError] = useState('');
  const [policyLimits, setPolicyLimits] = useState(DEFAULT_POLICY_LIMITS);

  const [allMentors, setAllMentors] = useState([]);
  const [candidates, setCandidates] = useState(null);
  const [checkedSignature, setCheckedSignature] = useState('');
  const [searchingMentors, setSearchingMentors] = useState(false);
  const [mentorLoadError, setMentorLoadError] = useState('');
  const [mentorSearch, setMentorSearch] = useState('');
  const [mentorRevalidateNotice, setMentorRevalidateNotice] = useState(null);

  const [pending, setPending] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const [modalSession, setModalSession] = useState(1);
  const [titleAutofillLocked, setTitleAutofillLocked] = useState(true);

  const createKeyRef = useRef(null);
  const candidateSeqRef = useRef(0);
  const sessionDurationTouchedRef = useRef(false);

  const nameRef = useRef(null);
  const levelRef = useRef(null);
  const capacityRef = useRef(null);
  const priceRef = useRef(null);
  const zipSectionRef = useRef(null);
  const firstDateRef = useRef(null);
  const weeksRef = useRef(null);
  const daysSectionRef = useRef(null);
  const startTimeRef = useRef(null);
  const endTimeRef = useRef(null);
  const mentorSectionRef = useRef(null);

  const resetAll = useCallback(() => {
    setStep(0);
    setForm(INITIAL_FORM);
    setTouchedSteps({ 0: false, 1: false, 2: false });
    setLevelZipFile(null);
    setUploadingLevelZip(false);
    setLevelZipError('');
    setLevelZipInputVersion(0);
    setCatalogError('');
    setPolicyLimits(DEFAULT_POLICY_LIMITS);
    setCandidates(null);
    setCheckedSignature('');
    setSearchingMentors(false);
    setMentorLoadError('');
    setMentorSearch('');
    setMentorRevalidateNotice(null);
    setPending(false);
    setSubmitError('');
    createKeyRef.current = null;
    candidateSeqRef.current += 1;
    sessionDurationTouchedRef.current = false;
  }, []);

  const loadCatalog = useCallback(async () => {
    setLoadingLevels(true);
    setCatalogError('');
    try {
      const [catalogRes, policyRes] = await Promise.allSettled([
        courseGet('/catalog'),
        getCurrentMentorGroupPolicy(),
      ]);
      if (catalogRes.status === 'fulfilled') {
        const filtered = (Array.isArray(catalogRes.value) ? catalogRes.value : [])
          .filter((item) => SUPPORTED_COHORT_LEVELS.has(item.code));
        setLevels(filtered);
      } else {
        setCatalogError(describeApiError(catalogRes.reason).message);
      }

      if (policyRes.status === 'fulfilled' && policyRes.value) {
        const policy = policyRes.value;
        const maxLearners = Number(policy.maxLearners) > 0
          ? Number(policy.maxLearners)
          : DEFAULT_POLICY_LIMITS.maxLearners;
        const rawAllowed = Array.isArray(policy.allowedSessionMinutes) && policy.allowedSessionMinutes.length > 0
          ? policy.allowedSessionMinutes.map(Number).filter((n) => Number.isInteger(n) && n > 0)
          : DEFAULT_POLICY_LIMITS.allowedSessionMinutes;
        const allowedSessionMinutes = rawAllowed.length > 0
          ? rawAllowed
          : DEFAULT_POLICY_LIMITS.allowedSessionMinutes;
        const defaultSessionMinutes = allowedSessionMinutes.includes(Number(policy.sessionMinutes))
          ? Number(policy.sessionMinutes)
          : allowedSessionMinutes[0];

        setPolicyLimits({
          maxLearners,
          sessionMinutes: defaultSessionMinutes,
          allowedSessionMinutes,
        });
        if (!sessionDurationTouchedRef.current) {
          setForm((prev) => ({ ...prev, sessionMinutes: String(defaultSessionMinutes) }));
        }
      }
    } finally {
      setLoadingLevels(false);
    }
  }, []);

  useEffect(() => {
    if (!open) {
      const resetTimer = window.setTimeout(resetAll, 220);
      return () => window.clearTimeout(resetTimer);
    }
    const openTimer = window.setTimeout(() => {
      resetAll();
      setModalSession((prev) => prev + 1);
      setTitleAutofillLocked(true);
      loadCatalog();
    }, 0);
    const unlockTimer = window.setTimeout(() => setTitleAutofillLocked(false), 180);
    return () => {
      window.clearTimeout(openTimer);
      window.clearTimeout(unlockTimer);
    };
  }, [open, resetAll, loadCatalog]);

  const nowMs = useNow(30_000);
  const todayVn = todayVnDateKey(nowMs);
  const zipStatusQuery = useQuery({
    queryKey: ['admin-level-preparation-zips'],
    queryFn: listLevelPreparationZips,
    enabled: open,
    staleTime: 30_000,
    retry: false,
  });
  const hasLevelZip = Boolean(
    form.level && zipStatusQuery.data?.some((item) => item.level === form.level && item.hasZip),
  );

  const step1Validation = useMemo(() => {
    const base = validateCohortStep1(form, {
      maxLearners: policyLimits.maxLearners,
      requireMaterials: false,
    });
    if (form.level && !hasLevelZip) {
      base.errors.preparationMaterials = zipStatusQuery.isPending
        ? tr('Đang kiểm tra ZIP bài học của cấp độ này…')
        : zipStatusQuery.isError
          ? tr('Không thể kiểm tra ZIP bài học. Vui lòng thử lại.')
          : trf('Cấp {0} chưa có ZIP bài học. Hãy tải ZIP lên trước khi tạo lớp.', { 0: form.level });
      base.valid = false;
    }
    return base;
  }, [form, policyLimits.maxLearners, hasLevelZip, zipStatusQuery.isPending, zipStatusQuery.isError, tr, trf]);
  const step2Validation = useMemo(
    () => validateCohortStep2(form, nowMs, { allowedSessionMinutes: policyLimits.allowedSessionMinutes }),
    [form, nowMs, policyLimits.allowedSessionMinutes],
  );
  const sessions = step2Validation.sessions;

  const scheduleSignature = useMemo(() => {
    if (!form.level || !step2Validation.valid || sessions.length === 0) return '';
    return `${form.level}|${sessions.map((s) => `${s.startsAtUtc}_${s.endsAtUtc}`).join(',')}`;
  }, [form.level, step2Validation.valid, sessions]);

  const scheduleChecked = Boolean(scheduleSignature && checkedSignature === scheduleSignature && candidates !== null);

  const step3Validation = useMemo(
    () => (scheduleChecked
      ? validateCohortStep3({ mentorId: form.mentorId, eligibleCandidates: candidates })
      : { valid: false, errors: { mentorId: 'Đang kiểm tra danh sách Giáo viên phù hợp…' } }),
    [scheduleChecked, form.mentorId, candidates],
  );

  const stepValidity = useMemo(
    () => [
      { valid: step1Validation.valid, message: '' },
      { valid: step2Validation.valid, message: '' },
      { valid: step3Validation.valid, message: '' },
    ],
    [step1Validation.valid, step2Validation.valid, step3Validation.valid],
  );

  const furthestStep = useMemo(() => {
    if (!stepValidity[0].valid) return 0;
    if (!stepValidity[1].valid) return 1;
    return 2;
  }, [stepValidity]);

  const isDirty = Boolean(
    form.name.trim()
    || form.level
    || form.capacity
    || form.price
    || form.durationWeeks
    || form.firstDate
    || form.selectedDays.length > 0
    || form.startTime
    || form.mentorId,
  );

  const fetchEligibleMentors = useCallback(async () => {
    if (!form.level || sessions.length === 0 || !scheduleSignature) return;
    const seq = ++candidateSeqRef.current;
    const targetSig = scheduleSignature;
    setSearchingMentors(true);
    setMentorLoadError('');
    try {
      const [candidateRows, mentorsRes] = await Promise.all([
        getAdminCohortMentorCandidates({ level: form.level, sessions }),
        allMentors.length > 0
          ? Promise.resolve(allMentors)
          : getAdminMentors({ includeInactive: false }).then(unwrapApiList).catch(() => null),
      ]);
      if (seq !== candidateSeqRef.current) return;
      const safeCandidates = Array.isArray(candidateRows) ? candidateRows : [];
      if (Array.isArray(mentorsRes)) {
        setAllMentors(mentorsRes);
      }
      setCandidates(safeCandidates);
      setCheckedSignature(targetSig);
      setForm((prev) => {
        if (!prev.mentorId) {
          setMentorRevalidateNotice(null);
          return prev;
        }
        const stillEligible = safeCandidates.some((c) => String(c.mentorId) === String(prev.mentorId));
        if (stillEligible) {
          setMentorRevalidateNotice({
            tone: 'info',
            text: tr('Giáo viên đã chọn vẫn phù hợp với lịch học mới.'),
          });
          return prev;
        }
        setMentorRevalidateNotice({
          tone: 'warning',
          text: tr('Lịch học hoặc cấp độ vừa thay đổi khiến Giáo viên đã chọn trước đó không còn phù hợp. Vui lòng chọn lại Giáo viên.'),
        });
        createKeyRef.current = null;
        return { ...prev, mentorId: '' };
      });
    } catch (error) {
      if (seq !== candidateSeqRef.current) return;
      setMentorLoadError(describeApiError(error).message);
      setCandidates(null);
      setCheckedSignature('');
    } finally {
      if (seq === candidateSeqRef.current) {
        setSearchingMentors(false);
      }
    }
  }, [form.level, sessions, scheduleSignature, allMentors, tr]);

  useEffect(() => {
    if (!open || step !== 2 || !scheduleSignature) return undefined;
    if (checkedSignature === scheduleSignature && candidates !== null) return undefined;
    const timer = window.setTimeout(() => {
      fetchEligibleMentors();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [open, step, scheduleSignature, checkedSignature, candidates, fetchEligibleMentors]);

  const classifiedMentors = useMemo(
    () => classifyMentorsForCohort({
      allMentors,
      eligibleCandidates: candidates || [],
      level: form.level,
    }),
    [allMentors, candidates, form.level],
  );

  const visibleMentors = useMemo(() => {
    const q = mentorSearch.trim().toLowerCase();
    if (!q) return classifiedMentors;
    return classifiedMentors.filter((m) =>
      `${m.name} ${m.jlptLevel} ${(m.teachingLevels || []).join(' ')}`.toLowerCase().includes(q));
  }, [classifiedMentors, mentorSearch]);

  const mentorCounts = useMemo(() => {
    let eligible = 0;
    let conflict = 0;
    let unqualified = 0;
    for (const m of classifiedMentors) {
      if (m.category === 'eligible') eligible += 1;
      else if (m.category === 'conflict') conflict += 1;
      else if (m.category === 'unqualified') unqualified += 1;
    }
    return { eligible, conflict, unqualified };
  }, [classifiedMentors]);

  const selectedMentor = useMemo(
    () => classifiedMentors.find((m) => String(m.mentorId) === String(form.mentorId)) || null,
    [classifiedMentors, form.mentorId],
  );

  const updateField = (key, value) => {
    createKeyRef.current = null;
    setSubmitError('');
    if (key === 'level') {
      setLevelZipFile(null);
      setLevelZipError('');
      setLevelZipInputVersion((version) => version + 1);
    }
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const uploadSelectedLevelZip = async () => {
    if (!form.level || !levelZipFile || uploadingLevelZip) return;
    setUploadingLevelZip(true);
    setLevelZipError('');
    try {
      await uploadLevelPreparationZip(form.level, levelZipFile);
      queryClient.setQueryData(['admin-level-preparation-zips'], (items) =>
        Array.isArray(items) ? items.map((item) => item.level === form.level ? { ...item, hasZip: true } : item) : items);
      await zipStatusQuery.refetch();
      setLevelZipFile(null);
      setLevelZipInputVersion((version) => version + 1);
      notify.success(tr('Đã tải ZIP bài học cho cấp độ này.'));
    } catch (error) {
      setLevelZipError(describeApiError(error).message);
    } finally {
      setUploadingLevelZip(false);
    }
  };

  const handleBeforeClose = async () => {
    if (pending || uploadingLevelZip) return false;
    if (!isDirty) return true;
    const confirmed = await confirmAction({
      title: tr('Đóng cửa sổ tạo lớp?'),
      description: tr('Thông tin lớp học bạn vừa nhập sẽ không được lưu nếu đóng cửa sổ này.'),
      confirmLabel: tr('Đóng và bỏ thay đổi'),
      cancelLabel: tr('Tiếp tục nhập'),
      tone: 'warning',
    });
    return confirmed;
  };

  const handleCloseAction = async () => {
    const allowed = await handleBeforeClose();
    if (allowed) onClose?.();
  };

  const focusStep1FirstError = (errors) => {
    if (errors.name) focusFieldElement(nameRef.current);
    else if (errors.level) focusFieldElement(levelRef.current);
    else if (errors.capacity) focusFieldElement(capacityRef.current);
    else if (errors.price) focusFieldElement(priceRef.current);
    else if (errors.preparationMaterials) zipSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const focusStep2FirstError = (errors) => {
    if (errors.firstDate) focusFieldElement(firstDateRef.current);
    else if (errors.durationWeeks) focusFieldElement(weeksRef.current);
    else if (errors.selectedDays) daysSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    else if (errors.startTime) focusFieldElement(startTimeRef.current);
    else if (errors.endTime) focusFieldElement(endTimeRef.current);
  };

  const handleSelectStep = (nextIndex) => {
    if (pending || nextIndex === step) return;
    if (nextIndex > step) {
      if (step === 0 && !step1Validation.valid) {
        setTouchedSteps((prev) => ({ ...prev, 0: true }));
        focusStep1FirstError(step1Validation.errors);
        return;
      }
      if (step === 1 && !step2Validation.valid) {
        setTouchedSteps((prev) => ({ ...prev, 1: true }));
        focusStep2FirstError(step2Validation.errors);
        return;
      }
    }
    setStep(nextIndex);
  };

  const handleNext = () => {
    setTouchedSteps((prev) => ({ ...prev, [step]: true }));
    if (step === 0) {
      if (!step1Validation.valid) {
        focusStep1FirstError(step1Validation.errors);
        return;
      }
      setStep(1);
      return;
    }
    if (step === 1) {
      if (!step2Validation.valid) {
        focusStep2FirstError(step2Validation.errors);
        return;
      }
      setStep(2);
    }
  };

  const handleSubmit = async () => {
    if (pending) return;

    setTouchedSteps({ 0: true, 1: true, 2: true });
    if (!step1Validation.valid) {
      setStep(0);
      window.setTimeout(() => focusStep1FirstError(step1Validation.errors), 50);
      return;
    }
    const freshStep2 = validateCohortStep2(form, Date.now(), {
      allowedSessionMinutes: policyLimits.allowedSessionMinutes,
    });
    if (!freshStep2.valid) {
      setStep(1);
      window.setTimeout(() => focusStep2FirstError(freshStep2.errors), 50);
      return;
    }
    if (!scheduleChecked) {
      await fetchEligibleMentors();
      return;
    }
    if (!step3Validation.valid) {
      mentorSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    createKeyRef.current ||= crypto.randomUUID();
    setPending(true);
    setSubmitError('');
    let created = false;
    try {
      await createAdminCohort({
        name: form.name.trim(),
        level: form.level,
        mentorId: Number(form.mentorId),
        capacity: Number(form.capacity),
        price: Number(form.price),
        courseDurationWeeks: Number(form.durationWeeks),
        sessions: freshStep2.sessions,
        idempotencyKey: createKeyRef.current,
      });

      notify.success(tr('Đã tạo lớp học với ZIP bài học của cấp độ và gửi lời mời cho Giáo viên.'));
      created = true;
    } catch (error) {
      const info = describeApiError(error);
      setSubmitError(info.message);
      notify.apiError(error, tr('Chưa tạo được lớp học'));
    } finally {
      setPending(false);
    }

    if (created) {
      try {
        await onCreated?.();
      } catch {
        /* Danh sách sẽ cập nhật ở lần làm mới tiếp theo */
      }
      onClose?.();
    }
  };

  const step1Errors = useMemo(() => {
    const raw = step1Validation.errors;
    if (touchedSteps[0]) return raw;
    const immediate = {};
    if (form.capacity && Number(form.capacity) > policyLimits.maxLearners) immediate.capacity = raw.capacity;
    if (form.price && raw.price) immediate.price = raw.price;
    return immediate;
  }, [touchedSteps, step1Validation.errors, form.capacity, policyLimits.maxLearners, form.price]);

  const step2Errors = useMemo(() => {
    const raw = step2Validation.errors;
    if (touchedSteps[1]) return raw;
    const immediate = {};
    if (form.firstDate && raw.firstDate) immediate.firstDate = raw.firstDate;
    if (form.durationWeeks && raw.durationWeeks) immediate.durationWeeks = raw.durationWeeks;
    if (form.sessionMinutes && raw.sessionMinutes) immediate.sessionMinutes = raw.sessionMinutes;
    if (form.startTime && raw.startTime) immediate.startTime = raw.startTime;
    if (form.startTime && raw.endTime) immediate.endTime = raw.endTime;
    return immediate;
  }, [
    touchedSteps,
    step2Validation.errors,
    form.firstDate,
    form.durationWeeks,
    form.sessionMinutes,
    form.startTime,
  ]);

  const step3Errors = touchedSteps[2] ? step3Validation.errors : {};

  const weekdayText = useMemo(() => {
    if (!form.selectedDays.length) return '—';
    return ORDERED_WEEKDAYS
      .filter((day) => form.selectedDays.includes(day))
      .map((day) => WEEKDAY_SHORT_LABELS[day])
      .join(', ');
  }, [form.selectedDays]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      beforeClose={handleBeforeClose}
      size="wizard"
      variant="form"
      dismissible={!pending}
      title={tr('Tạo lớp học mới')}
      description={tr('Thiết lập thông tin, lịch học cố định hằng tuần và phân công Giáo viên phù hợp.')}
      subheader={(
        <OnboardingStepper
          steps={WIZARD_STEPS}
          currentStepIndex={step}
          furthestAccessibleStep={furthestStep}
          stepValidity={stepValidity}
          onSelectStep={handleSelectStep}
          disabled={pending}
          progressLabel="Tiến trình tạo lớp học"
          navLabel="Các bước tạo lớp học"
        />
      )}
      footer={(
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div>
            {step === 0 ? (
              <Button variant="ghost" disabled={pending} onClick={handleCloseAction}>
                {tr('Hủy')}
              </Button>
            ) : (
              <Button variant="outline" icon={ArrowLeft} disabled={pending} onClick={() => setStep((s) => Math.max(0, s - 1))}>
                {tr('Quay lại')}
              </Button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {step < 2 ? (
              <Button variant="primary" iconRight={ArrowRight} disabled={pending} onClick={handleNext}>
                {tr('Tiếp tục')}
              </Button>
            ) : (
              <Button
                variant="primary"
                icon={Send}
                loading={pending}
                disabled={pending || searchingMentors || uploadingLevelZip || !step1Validation.valid || !step2Validation.valid || !step3Validation.valid}
                onClick={handleSubmit}
              >
                {tr(pending ? 'Đang tạo lớp học…' : 'Tạo lớp và gửi lời mời')}
              </Button>
            )}
          </div>
        </div>
      )}
    >
      <form autoComplete="off" onSubmit={(e) => e.preventDefault()} className="space-y-4">
        {submitError && <Banner tone="danger">{submitError}</Banner>}

        {step === 0 && (
          <div className="space-y-4">
            {catalogError && (
              <Banner
                tone="danger"
                actions={(
                  <Button size="xs" variant="outline" onClick={loadCatalog}>
                    {tr('Thử lại')}
                  </Button>
                )}
              >
                {catalogError}
              </Banner>
            )}
            {!loadingLevels && !catalogError && levels.length === 0 && (
              <Banner tone="warning">{tr('Chưa có cấp độ JLPT đang hoạt động.')}</Banner>
            )}

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-12">
              <div className="sm:col-span-8">
                <Field label={tr('Tên lớp')} required error={step1Errors.name}>
                  <Input
                    ref={nameRef}
                    id="rp-cohort-title"
                    name={`cohort-title-${modalSession}`}
                    type="text"
                    autoComplete="off"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    data-bwignore="true"
                    data-form-type="other"
                    readOnly={titleAutofillLocked}
                    onFocus={() => setTitleAutofillLocked(false)}
                    onPointerDown={() => setTitleAutofillLocked(false)}
                    maxLength={200}
                    value={form.name}
                    placeholder={tr('VD: Lớp JLPT N4 buổi tối')}
                    onChange={(e) => updateField('name', e.target.value)}
                  />
                </Field>
              </div>

              <div className="sm:col-span-4">
                <Field label={tr('Cấp độ lớp')} required error={step1Errors.level}>
                  <CustomSelect
                    ref={levelRef}
                    disabled={loadingLevels || levels.length === 0}
                    value={form.level}
                    onChange={(val) => {
                      updateField('level', val);
                      setCheckedSignature('');
                    }}
                    options={levels.map((item) => ({ value: item.code, label: item.code }))}
                  />
                </Field>
              </div>

              <div className="sm:col-span-4">
                <Field
                  label={tr('Sĩ số tối đa')}
                  required
                  error={step1Errors.capacity}
                  hint={!step1Errors.capacity ? trf('Tối đa {0} học viên theo chính sách hiện hành.', { 0: policyLimits.maxLearners }) : undefined}
                >
                  <NumberInput
                    ref={capacityRef}
                    fullWidth
                    integerOnly
                    min={1}
                    max={policyLimits.maxLearners}
                    value={form.capacity}
                    placeholder={`1–${policyLimits.maxLearners}`}
                    onChange={(val) => updateField('capacity', val === '' ? '' : String(val))}
                  />
                </Field>
              </div>

              <div className="sm:col-span-8">
                <Field
                  label={tr('Học phí mỗi học viên (VND)')}
                  required
                  error={step1Errors.price}
                  counter={form.price ? formatTuitionVnd(form.price) : undefined}
                >
                  <Input
                    ref={priceRef}
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    className="font-medium tabular-nums"
                    value={formatVndDigits(form.price)}
                    placeholder={tr('VD: 1.500.000')}
                    onChange={(e) => updateField('price', sanitizePositiveIntDigits(e.target.value))}
                  />
                </Field>
              </div>
            </div>

            {form.level && (
              <div ref={zipSectionRef} className="space-y-3 border-t border-rp-line pt-4">
                {hasLevelZip ? (
                  <Banner tone="success">
                    {trf('Lớp cấp {0} sẽ tự dùng ZIP bài học đã lưu cho cấp độ này.', { 0: form.level })}
                  </Banner>
                ) : zipStatusQuery.isPending ? (
                  <p className="text-sm text-rp-text-2">{tr('Đang kiểm tra ZIP bài học…')}</p>
                ) : zipStatusQuery.isError ? (
                  <Banner tone="danger" actions={<Button size="xs" variant="outline" icon={RefreshCw} onClick={() => zipStatusQuery.refetch()}>{tr('Thử lại')}</Button>}>
                    {tr('Không thể kiểm tra ZIP bài học của cấp độ này.')}
                  </Banner>
                ) : (
                  <div className="space-y-3">
                    <Banner tone="warning">
                      {trf('Lớp cấp {0} chưa có ZIP bài học. Hãy tải ZIP lên trước khi tạo lớp.', { 0: form.level })}
                    </Banner>
                    <Field label={tr('ZIP bài học theo cấp độ')} required error={levelZipError} hint={tr('Tệp ZIP tối đa 25 MB, 500 tệp và 250 MB sau giải nén.')}>
                      <Input key={levelZipInputVersion} type="file" accept=".zip,application/zip" disabled={uploadingLevelZip} onChange={(event) => {
                        const selected = event.target.files?.[0] || null;
                        if (selected && (!selected.name.toLowerCase().endsWith('.zip') || selected.size <= 0 || selected.size > 25 * 1024 * 1024)) {
                          setLevelZipFile(null);
                          setLevelZipError(tr('Chọn tệp ZIP hợp lệ, dung lượng tối đa 25 MB.'));
                        } else {
                          setLevelZipFile(selected);
                          setLevelZipError('');
                        }
                      }} />
                    </Field>
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" disabled={!levelZipFile || uploadingLevelZip} loading={uploadingLevelZip} onClick={uploadSelectedLevelZip}>
                        {tr('Tải ZIP bài học lên')}
                      </Button>
                      <Button as={Link} to="/admin/level-preparation-zips/" size="sm" variant="outline">
                        {tr('Quản lý ZIP theo cấp độ')}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-12">
              <div className="sm:col-span-7">
                <Field label={tr('Ngày bắt đầu lịch học')} required error={step2Errors.firstDate}>
                  <DatePicker
                    ref={firstDateRef}
                    fullWidth
                    min={todayVn}
                    value={form.firstDate}
                    onChange={(val) => updateField('firstDate', val)}
                  />
                </Field>
              </div>

              <div className="sm:col-span-5">
                <Field label={tr('Số tuần học')} required error={step2Errors.durationWeeks}>
                  <NumberInput
                    ref={weeksRef}
                    fullWidth
                    integerOnly
                    min={1}
                    max={MAX_COHORT_DURATION_WEEKS}
                    value={form.durationWeeks}
                    placeholder="1–52"
                    onChange={(val) => updateField('durationWeeks', val === '' ? '' : String(val))}
                  />
                </Field>
              </div>
            </div>

            <div ref={daysSectionRef}>
              <Field label={tr('Ngày học hằng tuần')} required error={step2Errors.selectedDays}>
                <WeekdayPicker
                  size="md"
                  value={form.selectedDays}
                  invalid={Boolean(step2Errors.selectedDays)}
                  onChange={(nextDays) => updateField('selectedDays', nextDays)}
                  className="grid grid-cols-4 gap-2 sm:grid-cols-7 [&>button]:min-w-0 [&>button]:w-full"
                />
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <Field
                label={tr('Thời lượng mỗi buổi')}
                required
                error={step2Errors.sessionMinutes}
              >
                <CustomSelect
                  value={String(form.sessionMinutes || '')}
                  onChange={(val) => {
                    sessionDurationTouchedRef.current = true;
                    setCheckedSignature('');
                    updateField('sessionMinutes', val);
                  }}
                  options={policyLimits.allowedSessionMinutes.map((mins) => ({
                    value: String(mins),
                    label: formatDurationLabel(mins),
                  }))}
                />
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <Field label={tr('Giờ bắt đầu')} required error={step2Errors.startTime}>
                <TimeInput
                  ref={startTimeRef}
                  value={form.startTime}
                  onChange={(e) => updateField('startTime', e.target.value)}
                />
              </Field>

              <Field
                label={tr('Giờ kết thúc')}
                error={step2Errors.endTime}
                hint={!step2Errors.endTime ? tr('Tự động tính từ giờ bắt đầu và thời lượng mỗi buổi.') : undefined}
              >
                <Input
                  ref={endTimeRef}
                  readOnly
                  disabled
                  value={step2Validation.computedEndTime || ''}
                  placeholder={tr('Tự động tính')}
                  className="font-semibold tabular-nums"
                />
              </Field>
            </div>

            {step2Validation.valid && sessions.length > 0 && (
              <div className="rounded-rp-card border border-rp-brand-border/70 bg-rp-brand-tint/40 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-bold text-rp-text">
                    <CalendarDays aria-hidden="true" className="h-4 w-4 text-rp-brand-strong" />
                    <span>{tr('Tổng quan lịch học')}</span>
                  </div>
                  <Badge tone="brand" size="sm" icon={false}>
                    {trf('{0} buổi · {1} tuần', { 0: sessions.length, 1: form.durationWeeks })}
                  </Badge>
                </div>

                <div className="mt-2.5 grid gap-2 text-xs text-rp-text-2 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-lg border border-rp-line/70 bg-rp-surface px-3 py-2">
                    <span className="block text-[11px] font-medium text-rp-text-muted">{tr('Lịch hằng tuần')}</span>
                    <span className="mt-0.5 block font-semibold text-rp-text">{weekdayText}</span>
                  </div>
                  <div className="rounded-lg border border-rp-line/70 bg-rp-surface px-3 py-2">
                    <span className="block text-[11px] font-medium text-rp-text-muted">{tr('Khung giờ & thời lượng')}</span>
                    <span className="mt-0.5 block font-semibold tabular-nums text-rp-text">
                      {form.startTime}–{step2Validation.computedEndTime} · {formatDurationLabel(step2Validation.durationMinutes)}
                    </span>
                  </div>
                  <div className="rounded-lg border border-rp-line/70 bg-rp-surface px-3 py-2">
                    <span className="block text-[11px] font-medium text-rp-text-muted">{tr('Khoảng thời gian')}</span>
                    <span className="mt-0.5 block font-semibold tabular-nums text-rp-text">
                      {formatDate(sessions[0].startsAtUtc)} → {formatDate(sessions.at(-1).startsAtUtc)}
                    </span>
                  </div>
                  <div className="rounded-lg border border-rp-line/70 bg-rp-surface px-3 py-2">
                    <span className="block text-[11px] font-medium text-rp-text-muted">{tr('Tổng thời lượng khóa')}</span>
                    <span className="mt-0.5 block font-semibold tabular-nums text-rp-text">
                      {formatTotalCourseDuration(step2Validation.totalDurationMinutes)}
                    </span>
                  </div>
                </div>

                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {sessions.slice(0, form.selectedDays.length).map((session, idx) => {
                    const rowInfo = formatSessionRow24(session, idx);
                    return (
                      <span
                        key={session.startsAtUtc}
                        className="inline-flex items-center gap-1 rounded-full border border-rp-line bg-rp-surface px-2.5 py-1 text-[11.5px] font-medium tabular-nums text-rp-text-2"
                      >
                        <Clock aria-hidden="true" className="h-3 w-3 text-rp-brand" />
                        {rowInfo.weekdayLabel}, {rowInfo.dateText} · {rowInfo.timeRange}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            {mentorRevalidateNotice && (
              <Banner tone={mentorRevalidateNotice.tone} onDismiss={() => setMentorRevalidateNotice(null)}>
                {mentorRevalidateNotice.text}
              </Banner>
            )}

            <div ref={mentorSectionRef} className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="flex items-center gap-1.5 text-sm font-bold text-rp-text">
                    <UsersRound aria-hidden="true" className="h-4 w-4 text-rp-brand" />
                    <span>{tr('Chọn Giáo viên phù hợp')}</span>
                    <span className="text-rp-danger" aria-hidden="true">*</span>
                  </h3>
                  {!searchingMentors && candidates !== null && (
                    <p className="mt-0.5 text-xs text-rp-text-muted">
                      {trf('{0} phù hợp · {1} trùng lịch · {2} chưa đủ điều kiện', {
                        0: mentorCounts.eligible,
                        1: mentorCounts.conflict,
                        2: mentorCounts.unqualified,
                      })}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {classifiedMentors.length > 4 && (
                    <SearchInput
                      size="sm"
                      fitContent
                      value={mentorSearch}
                      onChange={(e) => setMentorSearch(e.target.value)}
                      onClear={() => setMentorSearch('')}
                      placeholder={tr('Tìm Giáo viên…')}
                    />
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    icon={RefreshCw}
                    loading={searchingMentors}
                    disabled={searchingMentors || pending}
                    onClick={fetchEligibleMentors}
                  >
                    {tr('Kiểm tra lại')}
                  </Button>
                </div>
              </div>

              {mentorLoadError && (
                <Banner
                  tone="danger"
                  actions={(
                    <Button size="xs" variant="outline" onClick={fetchEligibleMentors}>
                      {tr('Thử lại')}
                    </Button>
                  )}
                >
                  {mentorLoadError}
                </Banner>
              )}

              {searchingMentors && (
                <div className="rounded-rp-card border border-rp-line bg-rp-bg-2 px-4 py-6 text-center text-sm text-rp-text-muted">
                  {tr('Đang đối chiếu lịch rảnh và điều kiện giảng dạy của Giáo viên…')}
                </div>
              )}

              {!searchingMentors && !mentorLoadError && mentorCounts.eligible === 0 && candidates !== null && (
                <Banner tone="warning">
                  {tr('Hiện chưa có Giáo viên nào phù hợp với cấp độ và toàn bộ khung giờ đã chọn. Bạn có thể quay lại Bước 2 để điều chỉnh lịch học.')}
                </Banner>
              )}

              {!searchingMentors && (
                <MentorCandidateGrid
                  mentors={visibleMentors}
                  selectedMentorId={form.mentorId}
                  disabled={pending}
                  onSelect={(nextId) => updateField('mentorId', nextId)}
                />
              )}

              {step3Errors.mentorId && !searchingMentors && (
                <p role="alert" className="text-xs font-medium text-rp-danger">
                  {tr(step3Errors.mentorId)}
                </p>
              )}
            </div>

            <div className="rounded-rp-card border border-rp-line bg-rp-bg-2/70 p-3.5">
              <div className="flex items-center gap-2 border-b border-rp-line pb-2.5">
                <BookOpen aria-hidden="true" className="h-4 w-4 text-rp-brand" />
                <h3 className="text-sm font-bold text-rp-text">{tr('Xem lại thông tin trước khi gửi lời mời')}</h3>
              </div>

              <dl className="mt-3 grid grid-cols-1 gap-x-5 gap-y-2.5 text-xs sm:grid-cols-2">
                <div>
                  <dt className="text-rp-text-muted">{tr('Tên lớp & cấp độ')}</dt>
                  <dd className="mt-0.5 font-semibold text-rp-text">
                    {form.name.trim() || '—'} ({form.level || '—'})
                  </dd>
                </div>
                <div>
                  <dt className="text-rp-text-muted">{tr('Sĩ số & học phí')}</dt>
                  <dd className="mt-0.5 font-semibold tabular-nums text-rp-text">
                    {trf('{0} học viên', { 0: form.capacity || '—' })} · {formatTuitionVnd(form.price)}
                  </dd>
                </div>
                <div>
                  <dt className="text-rp-text-muted">{tr('Lịch học dự kiến')}</dt>
                  <dd className="mt-0.5 font-semibold tabular-nums text-rp-text">
                    {weekdayText} · {form.startTime}–{step2Validation.computedEndTime} ({trf('{0} buổi', { 0: sessions.length })})
                  </dd>
                </div>
                <div>
                  <dt className="text-rp-text-muted">{tr('Giáo viên được mời')}</dt>
                  <dd className="mt-0.5 font-semibold text-rp-text">
                    {selectedMentor?.name || tr('Chưa chọn Giáo viên')}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-rp-text-muted">{tr('ZIP bài học')}</dt>
                  <dd className="mt-0.5 font-semibold text-rp-text">
                    {trf('Tự dùng ZIP đã lưu cho cấp {0}', { 0: form.level })}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        )}
      </form>
    </Modal>
  );
}
