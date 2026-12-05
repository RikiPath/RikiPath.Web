import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Plus,
  RotateCcw,
} from 'lucide-react';
import {
  activateMentorGroupPolicyVersion,
  createMentorGroupPolicyVersion,
  deleteMentorGroupPolicyVersion,
  getCurrentMentorGroupPolicy,
  getMentorGroupPolicyHistory,
  getMentorGroupPolicyLevels,
  updateMentorGroupPolicySection,
  updateMentorGroupPolicyVersion,
} from '@/features/admin/api/adminApi.js';
import { ADMIN_KEYS, invalidateAdminDomains } from '@/features/admin/api/adminQueryKeys.js';
import { formatJlptLevel } from '@/utils/jlptLevel.js';
import { describeApiError } from '@/api/apiErrors.js';
import {
  AlertDialog,
  Badge,
  Banner,
  Button,
  Card,
  ContextualErrorState,
  CustomSelect,
  DrawerBody,
  DrawerFooter,
  DrawerHeader,
  EmptyState,
  Field,
  Input,
  Modal,
  NumberInput,
  OverlayCard,
  SakuraLoader,
  SideDrawer,
  Switch,
} from '@/components/ui';
import {
  AdminDataTable,
  AdminIconAction,
  AdminRowActions,
  AdminToolbar,
} from '@/features/admin/components/AdminPrimitives.jsx';
import { notify } from '@/components/ui/feedbackStore.js';
import { useLocale } from '@/locales/locale.js';
import { formatDateTime24 } from '@/features/cohorts/utils/cohortAssignmentModel.js';

const TUITION_FIELD_BY_CODE = {
  N5: 'tuitionPerSessionN5',
  N4: 'tuitionPerSessionN4',
  N3: 'tuitionPerSessionN3',
  N2: 'tuitionPerSessionN2',
};

const TUITION_EXAMPLE_SESSION_COUNTS = [10, 20, 30];

// Card keys are Backend section keys ("tuition" and "operations" group existing fields; see MentorGroupPolicyService).
const POLICY_SECTION_META = {
  structure: { code: 'A', title: 'Cấu trúc lớp học' },
  admission: { code: 'B', title: 'Tuyển sinh & ghi danh' },
  tuition: { code: 'C', title: 'Đơn giá buổi học' },
  operations: { code: 'D', title: 'Lịch dạy & điều phối' },
  training: { code: 'E', title: 'Đào tạo & đánh giá' },
  retake: { code: 'F', title: 'Hỗ trợ ôn lại JLPT' },
};

const POLICY_SECTION_ORDER = ['structure', 'admission', 'tuition', 'operations', 'training', 'retake'];

/** Retake-support thresholds are always inclusive (Backend CourseRetakePolicy uses ">="). */
function formatAtLeastPercent(value, intlTag = 'vi-VN') {
  const n = Number(value);
  return Number.isFinite(n) ? `≥ ${n.toLocaleString(intlTag, { maximumFractionDigits: 2 })}%` : '—';
}

function isPercentInRange(raw) {
  if (raw === '' || raw === null || raw === undefined) return false;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 && n <= 100;
}

function formatVnd(amount, intlTag = 'vi-VN') {
  const n = Number(amount);
  if (!Number.isFinite(n) || n < 0) return '—';
  return `${Math.trunc(n).toLocaleString(intlTag)} đ`;
}

function isStrictIntInRange(raw, min, max) {
  if (raw === '' || raw === null || raw === undefined) return false;
  const num = Number(raw);
  return Number.isInteger(num) && num >= min && num <= max;
}

function buildDraftFromPolicy(policy) {
  if (!policy) return null;

  return {
    maxLearners: policy.maxLearners,
    sessionMinutes: policy.sessionMinutes,
    restMinutes: policy.restMinutes,
    minimumPublishedEnrollmentDays: policy.minimumPublishedEnrollmentDays,
    minimumPreparationDays: policy.minimumPreparationDays ?? 1,
    checkoutHoldMinutes: policy.checkoutHoldMinutes,
    cancellationLeadHours: policy.cancellationLeadHours,
    reschedulingLeadHours: policy.reschedulingLeadHours,
    learnerTransferEnabled: Boolean(policy.learnerTransferEnabled),
    mentorReplacementEnabled: Boolean(policy.mentorReplacementEnabled),
    mentorReplacementLeadHours: policy.mentorReplacementLeadHours,
    homeworkDeadlineDays: policy.homeworkDeadlineDays,
    placementAttemptLimit: policy.placementAttemptLimit,
    remediationCompletionThresholdPercent: policy.remediationCompletionThresholdPercent,
    remediationAttendanceThresholdPercent: policy.remediationAttendanceThresholdPercent,
    retakeSupportEnabled: policy.retakeSupportEnabled !== false,
    kpiReportingPeriodDays: policy.kpiReportingPeriodDays,
    tuitionPerSessionN5: policy.tuitionPerSessionN5,
    tuitionPerSessionN4: policy.tuitionPerSessionN4,
    tuitionPerSessionN3: policy.tuitionPerSessionN3,
    tuitionPerSessionN2: policy.tuitionPerSessionN2,
  };
}

function validatePolicyDraft(draft, supportedLevels, tr) {
  if (!draft) return { hasErrors: true, bySection: {}, tuitionErrors: {} };

  const maxLearnersInvalid = !isStrictIntInRange(draft.maxLearners, 1, 50);
  const sessionMinutesInvalid = ![90, 120].includes(Number(draft.sessionMinutes));

  const restMinutesInvalid = !isStrictIntInRange(draft.restMinutes, 0, 120);

  const holdMinutesInvalid = !isStrictIntInRange(draft.checkoutHoldMinutes, 1, 60);

  const cancelLeadInvalid = !isStrictIntInRange(draft.cancellationLeadHours, 0, 720);
  const rescheduleLeadInvalid = !isStrictIntInRange(draft.reschedulingLeadHours, 0, 720);

  // Same ranges as the Backend validator (MentorGroupPolicyService.Validate).
  const homeworkDaysInvalid = !isStrictIntInRange(draft.homeworkDeadlineDays, 1, 90);
  const placementLimitInvalid = !isStrictIntInRange(draft.placementAttemptLimit, 1, 20);
  const remediationPctInvalid = !isPercentInRange(draft.remediationCompletionThresholdPercent);
  const attendancePctInvalid = !isPercentInRange(draft.remediationAttendanceThresholdPercent);
  const kpiDaysInvalid = !isStrictIntInRange(draft.kpiReportingPeriodDays, 1, 365);

  const tuitionErrors = {};
  for (const lvl of supportedLevels) {
    const fieldKey = TUITION_FIELD_BY_CODE[lvl.code];
    if (!fieldKey) continue;
    const raw = draft[fieldKey];
    if (!isStrictIntInRange(raw, 1, 50_000_000)) {
      tuitionErrors[fieldKey] = tr('Nhập số nguyên dương (VND).');
    }
  }

  const bySection = {
    structure: maxLearnersInvalid || sessionMinutesInvalid,
    admission: holdMinutesInvalid,
    tuition: Object.keys(tuitionErrors).length > 0,
    operations: restMinutesInvalid || cancelLeadInvalid || rescheduleLeadInvalid,
    // KPI reporting period moved to Chính sách chấm công & KPI (monthly); the stored value is kept unchanged.
    training: homeworkDaysInvalid || placementLimitInvalid,
    retake: remediationPctInvalid || attendancePctInvalid,
  };

  return {
    maxLearnersInvalid,
    sessionMinutesInvalid,
    restMinutesInvalid,
    holdMinutesInvalid,
    cancelLeadInvalid,
    rescheduleLeadInvalid,
    homeworkDaysInvalid,
    placementLimitInvalid,
    remediationPctInvalid,
    attendancePctInvalid,
    kpiDaysInvalid,
    tuitionErrors,
    bySection,
    hasErrors: Object.values(bySection).some(Boolean),
  };
}

function SectionHeading({ code, title }) {
  return (
    <div className="flex items-center gap-2">
      {code && (
        <span className="inline-flex h-5.5 min-w-[22px] items-center justify-center rounded-md border border-rp-brand-border/80 bg-white px-1.5 text-[11px] font-bold text-rp-brand-strong shadow-2xs">
          {code}
        </span>
      )}
      <h3 className="m-0 text-[14px] font-bold text-rp-brand-strong">{title}</h3>
    </div>
  );
}

function CardRow({ label, value }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1">
      <dt className="text-[12.5px] leading-5 text-rp-text-2">{label}</dt>
      <dd className="m-0 text-right text-[12.5px] font-semibold leading-5 tabular-nums text-rp-text">{value}</dd>
    </div>
  );
}

function SectionFields({
  sectionKey,
  draft,
  validation,
  supportedLevels,
  onFieldChange,
  compactCols = false,
  tr,
  trf,
}) {
  if (!draft) return null;
  const gridCls = compactCols
    ? 'grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2'
    : 'grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3';

  const intField = (key, label, { min, max, step = 1, unit, invalid, error }) => (
    <Field key={key} label={tr(label)} error={invalid ? tr(error) : undefined}>
      <NumberInput
        fullWidth
        min={min}
        max={max}
        step={step}
        unit={unit}
        invalid={invalid}
        value={draft[key]}
        onChange={(val) => onFieldChange(key, val)}
      />
    </Field>
  );

  if (sectionKey === 'structure') {
    return (
      <div className="space-y-3">
        <div className={gridCls}>
          {intField('maxLearners', 'Sĩ số tối đa', { min: 1, max: 50, unit: 'học viên', invalid: validation.maxLearnersInvalid, error: 'Số nguyên từ 1 đến 50.' })}
          <Field
            label={tr('Thời lượng mặc định mỗi buổi')}
            error={validation.sessionMinutesInvalid ? tr('Chỉ hỗ trợ 90 phút hoặc 120 phút.') : undefined}
          >
            <CustomSelect
              value={String(draft.sessionMinutes ?? 90)}
              onChange={(val) => onFieldChange('sessionMinutes', Number(val))}
              options={[
                { value: '90', label: tr('90 phút') },
                { value: '120', label: tr('120 phút') },
              ]}
            />
          </Field>
        </div>
        <p className="m-0 text-[12px] text-rp-text-muted">
          {tr('Hệ thống hỗ trợ chuẩn thời lượng 90 phút và 120 phút khi tạo lớp học nhóm.')}
        </p>
      </div>
    );
  }

  if (sectionKey === 'tuition') {
    return (
      <div className={gridCls}>
        {supportedLevels.map((lvl) => {
          const fieldKey = TUITION_FIELD_BY_CODE[lvl.code];
          if (!fieldKey) return null;
          return (
            <Field
              key={lvl.code}
              label={trf('Đơn giá buổi {0}', { 0: lvl.code })}
              error={validation.tuitionErrors[fieldKey] || undefined}
            >
              <NumberInput
                fullWidth
                min={1000}
                max={50000000}
                step={1000}
                unit="đ"
                invalid={Boolean(validation.tuitionErrors[fieldKey])}
                value={draft[fieldKey]}
                onChange={(val) => onFieldChange(fieldKey, val)}
              />
            </Field>
          );
        })}
      </div>
    );
  }

  if (sectionKey === 'admission') {
    return (
      <div className={gridCls}>
        {intField('checkoutHoldMinutes', 'Thời gian giữ chỗ thanh toán', { min: 1, max: 60, unit: 'phút', invalid: validation.holdMinutesInvalid, error: 'Từ 1 đến 60 phút.' })}
      </div>
    );
  }

  if (sectionKey === 'operations') {
    return (
      <div className={gridCls}>
        {intField('restMinutes', 'Khoảng nghỉ giữa hai buổi', { min: 0, max: 120, step: 5, unit: 'phút', invalid: validation.restMinutesInvalid, error: 'Từ 0 đến 120 phút.' })}
        {intField('cancellationLeadHours', 'Báo trước khi hủy lịch', { min: 0, max: 720, unit: 'giờ', invalid: validation.cancelLeadInvalid, error: 'Từ 0 đến 720 giờ.' })}
        {intField('reschedulingLeadHours', 'Báo trước khi đổi lịch', { min: 0, max: 720, unit: 'giờ', invalid: validation.rescheduleLeadInvalid, error: 'Từ 0 đến 720 giờ.' })}
      </div>
    );
  }

  if (sectionKey === 'training') {
    return (
      <div className={gridCls}>
        {intField('homeworkDeadlineDays', 'Hạn nộp bài tập mặc định', { min: 1, max: 90, unit: 'ngày', invalid: validation.homeworkDaysInvalid, error: 'Từ 1 đến 90 ngày.' })}
        {intField('placementAttemptLimit', 'Giới hạn lượt đánh giá năng lực', { min: 1, max: 20, unit: 'lượt', invalid: validation.placementLimitInvalid, error: 'Từ 1 đến 20 lượt.' })}
      </div>
    );
  }

  if (sectionKey === 'retake') {
    const pctField = (key, label, invalid) => (
      <Field key={key} label={tr(label)} error={invalid ? tr('Lớn hơn 0% và không quá 100%.') : undefined}>
        <NumberInput
          fullWidth
          min={1}
          max={100}
          step={1}
          integerOnly={false}
          unit="%"
          invalid={invalid}
          disabled={!draft.retakeSupportEnabled}
          value={draft[key]}
          onChange={(val) => onFieldChange(key, val)}
        />
      </Field>
    );
    return (
      <div className="space-y-4">
        <Switch
          label={tr('Áp dụng chính sách hỗ trợ ôn lại JLPT')}
          description={tr('Xét sau khi khóa học hoàn thành; học viên cần minh chứng không đạt kỳ thi JLPT chính thức và được Quản trị viên phê duyệt.')}
          checked={Boolean(draft.retakeSupportEnabled)}
          onCheckedChange={(val) => onFieldChange('retakeSupportEnabled', Boolean(val))}
        />
        <div className={gridCls}>
          {pctField('remediationCompletionThresholdPercent', 'Tỷ lệ hoàn thành bài tập tối thiểu', validation.remediationPctInvalid)}
          {pctField('remediationAttendanceThresholdPercent', 'Tỷ lệ chuyên cần tối thiểu', validation.attendancePctInvalid)}
        </div>
        <p className="m-0 text-[12px] text-rp-text-muted">{tr('Cả hai tỷ lệ phải đạt từ ngưỡng trở lên (≥). Lớp đã gắn phiên bản trước giữ nguyên điều kiện đã cam kết.')}</p>
      </div>
    );
  }

  return null;
}

export default function AdminMentorGroupPolicy({ section = 'operations' } = {}) {
  const isTuitionMode = section === 'tuition';
  const { tr, trf, fmt } = useLocale();
  const client = useQueryClient();

  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Which version is currently viewed in the 5 direct cards (null -> active policy)
  const [viewedVersion, setViewedVersion] = useState(null);

  // Single-card section modal editor
  const [sectionEditor, setSectionEditor] = useState(null); // { sectionKey, basePolicy }
  const [sectionForm, setSectionForm] = useState(null);

  // Full-version Drawer editor (publish new version or edit selected version in place)
  const [drawerState, setDrawerState] = useState(null); // { mode: 'publish' | 'edit', basePolicy }
  const [drawerForm, setDrawerForm] = useState(null);
  const [applyImmediately, setApplyImmediately] = useState(true);
  const [confirmPublishOpen, setConfirmPublishOpen] = useState(false);

  // Tuition-tab local draft
  const [tuitionForm, setTuitionForm] = useState(null);
  const [confirmTuitionOpen, setConfirmTuitionOpen] = useState(false);

  // Activate / Delete confirmations
  const [activateTarget, setActivateTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const currentQuery = useQuery({
    queryKey: ADMIN_KEYS.policyCurrent,
    queryFn: getCurrentMentorGroupPolicy,
  });

  const historyQuery = useQuery({
    queryKey: ADMIN_KEYS.policyHistory,
    queryFn: getMentorGroupPolicyHistory,
  });

  const levelsQuery = useQuery({
    queryKey: ADMIN_KEYS.policyLevels,
    queryFn: getMentorGroupPolicyLevels,
  });

  const current = currentQuery.data;
  const history = useMemo(
    () => (Array.isArray(historyQuery.data) ? historyQuery.data : []),
    [historyQuery.data],
  );

  const viewedPolicy = useMemo(() => {
    if (viewedVersion != null) {
      const matched = history.find((h) => Number(h.version) === Number(viewedVersion));
      if (matched) return matched;
    }
    return current || history.find((h) => h.isActive) || history[0] || null;
  }, [viewedVersion, history, current]);

  const supportedLevels = useMemo(() => {
    const apiLevels = Array.isArray(levelsQuery.data) ? levelsQuery.data : [];
    if (apiLevels.length > 0) {
      return apiLevels.map((lvl) => ({
        id: lvl.id,
        code: String(lvl.code || '').trim().toUpperCase(),
        name: formatJlptLevel(lvl.code || lvl.name),
      }));
    }
    return ['N5', 'N4', 'N3', 'N2'].map((code, idx) => ({
      id: idx + 1,
      code,
      name: code,
    }));
  }, [levelsQuery.data]);

  const latestLiveVersion = useMemo(() => {
    if (history.length > 0) {
      return Math.max(...history.map((h) => Number(h.version) || 0));
    }
    return Number(current?.version || 0);
  }, [history, current?.version]);

  const activeDraft = useMemo(
    () => drawerForm || buildDraftFromPolicy(drawerState?.basePolicy || viewedPolicy || current),
    [drawerForm, drawerState?.basePolicy, viewedPolicy, current],
  );

  const activeSectionDraft = useMemo(
    () => sectionForm || buildDraftFromPolicy(sectionEditor?.basePolicy || viewedPolicy),
    [sectionForm, sectionEditor?.basePolicy, viewedPolicy],
  );

  const tuitionDraft = useMemo(
    () => tuitionForm || buildDraftFromPolicy(current),
    [tuitionForm, current],
  );

  const drawerValidation = useMemo(
    () => validatePolicyDraft(activeDraft, supportedLevels, tr),
    [activeDraft, supportedLevels, tr],
  );

  const sectionValidation = useMemo(
    () => validatePolicyDraft(activeSectionDraft, supportedLevels, tr),
    [activeSectionDraft, supportedLevels, tr],
  );

  const tuitionValidation = useMemo(
    () => validatePolicyDraft(tuitionDraft, supportedLevels, tr),
    [tuitionDraft, supportedLevels, tr],
  );

  const buildPayloadFromDraft = (sourceDraft) => ({
    maxLearners: Number(sourceDraft.maxLearners),
    sessionMinutes: Number(sourceDraft.sessionMinutes),
    restMinutes: Number(sourceDraft.restMinutes),
    minimumPublishedEnrollmentDays: Number(sourceDraft.minimumPublishedEnrollmentDays),
    minimumPreparationDays: Number(sourceDraft.minimumPreparationDays),
    checkoutHoldMinutes: Number(sourceDraft.checkoutHoldMinutes),
    cancellationLeadHours: Number(sourceDraft.cancellationLeadHours),
    reschedulingLeadHours: Number(sourceDraft.reschedulingLeadHours),
    learnerTransferEnabled: Boolean(sourceDraft.learnerTransferEnabled),
    transferAllowedAfterSourceStart: false,
    mentorReplacementEnabled: Boolean(sourceDraft.mentorReplacementEnabled),
    mentorReplacementLeadHours: Number(sourceDraft.mentorReplacementLeadHours),
    homeworkDeadlineDays: Number(sourceDraft.homeworkDeadlineDays),
    placementAttemptLimit: Number(sourceDraft.placementAttemptLimit),
    remediationCompletionThresholdPercent: Number(sourceDraft.remediationCompletionThresholdPercent),
    remediationThresholdComparison: '>=',
    remediationAttendanceThresholdPercent: Number(sourceDraft.remediationAttendanceThresholdPercent),
    retakeSupportEnabled: Boolean(sourceDraft.retakeSupportEnabled),
    requireOfficialExamEvidence: true,
    requireAdminRemediationReview: true,
    kpiReportingPeriodDays: Number(sourceDraft.kpiReportingPeriodDays),
    tuitionPerSessionN5: Number(sourceDraft.tuitionPerSessionN5),
    tuitionPerSessionN4: Number(sourceDraft.tuitionPerSessionN4),
    tuitionPerSessionN3: Number(sourceDraft.tuitionPerSessionN3),
    tuitionPerSessionN2: Number(sourceDraft.tuitionPerSessionN2),
  });

  const buildSectionPayload = (sectionKey, sourceDraft) => {
    const base = { expectedRevision: Number(sectionEditor?.basePolicy?.revision ?? 1) };
    if (sectionKey === 'structure') {
      return { ...base, maxLearners: Number(sourceDraft.maxLearners), sessionMinutes: Number(sourceDraft.sessionMinutes) };
    }
    if (sectionKey === 'tuition') {
      return {
        ...base,
        tuitionPerSessionN5: Number(sourceDraft.tuitionPerSessionN5),
        tuitionPerSessionN4: Number(sourceDraft.tuitionPerSessionN4),
        tuitionPerSessionN3: Number(sourceDraft.tuitionPerSessionN3),
        tuitionPerSessionN2: Number(sourceDraft.tuitionPerSessionN2),
      };
    }
    if (sectionKey === 'admission') {
      return { ...base, checkoutHoldMinutes: Number(sourceDraft.checkoutHoldMinutes) };
    }
    if (sectionKey === 'operations') {
      return {
        ...base,
        restMinutes: Number(sourceDraft.restMinutes),
        cancellationLeadHours: Number(sourceDraft.cancellationLeadHours),
        reschedulingLeadHours: Number(sourceDraft.reschedulingLeadHours),
      };
    }
    if (sectionKey === 'training') {
      return {
        ...base,
        homeworkDeadlineDays: Number(sourceDraft.homeworkDeadlineDays),
        placementAttemptLimit: Number(sourceDraft.placementAttemptLimit),
        kpiReportingPeriodDays: Number(sourceDraft.kpiReportingPeriodDays),
      };
    }
    if (sectionKey === 'retake') {
      return {
        ...base,
        retakeSupportEnabled: Boolean(sourceDraft.retakeSupportEnabled),
        remediationCompletionThresholdPercent: Number(sourceDraft.remediationCompletionThresholdPercent),
        remediationAttendanceThresholdPercent: Number(sourceDraft.remediationAttendanceThresholdPercent),
      };
    }
    return base;
  };

  // Create new policy version (publish mode or tuition mode)
  const createVersion = useMutation({
    mutationFn: ({ sourceDraft, applyNow, sourceVersion }) => {
      const payload = {
        ...buildPayloadFromDraft(sourceDraft, current),
        expectedCurrentVersion: latestLiveVersion,
        sourceVersion: sourceVersion ?? current?.version ?? latestLiveVersion,
        applyImmediately: Boolean(applyNow),
      };
      notify.loading(tr('Đang ban hành phiên bản mới…'), '', { key: 'admin-group-policy-save', maxWaitMs: 30000 });
      return createMentorGroupPolicyVersion(payload);
    },
    onSuccess: async (saved, vars) => {
      setError('');
      setConfirmPublishOpen(false);
      setConfirmTuitionOpen(false);
      setDrawerState(null);
      setDrawerForm(null);
      setTuitionForm(null);
      if (saved?.version != null) {
        setViewedVersion(saved.version);
      }
      const versionLabel = saved?.version ?? latestLiveVersion + 1;
      const msg = vars.applyNow
        ? trf('Đã ban hành và áp dụng phiên bản v{0}.', { 0: versionLabel })
        : trf('Đã ban hành phiên bản v{0}.', { 0: versionLabel });
      if (isTuitionMode) setNotice(msg);
      notify.success(msg, '', { key: 'admin-group-policy-save', replace: true });
      await invalidateAdminDomains(client, ['policy']);
    },
    onError: (err) => {
      setConfirmPublishOpen(false);
      setConfirmTuitionOpen(false);
      const msg = describeApiError(err).message || tr('Không ban hành được phiên bản chính sách mới.');
      if (isTuitionMode) setError(msg);
      notify.apiError(err, tr('Ban hành phiên bản thất bại'), {
        key: 'admin-group-policy-save',
        replace: true,
      });
    },
  });

  // Update existing policy version in place (full drawer mode)
  const updateVersion = useMutation({
    mutationFn: ({ policy, sourceDraft }) => {
      const payload = {
        ...buildPayloadFromDraft(sourceDraft, policy),
        expectedRevision: Number(policy.revision ?? 1),
      };
      notify.loading(trf('Đang cập nhật phiên bản v{0}…', { 0: policy.version }), '', { key: 'admin-group-policy-update', maxWaitMs: 30000 });
      return updateMentorGroupPolicyVersion(policy.id, payload);
    },
    onSuccess: async (updated) => {
      setError('');
      setDrawerState(null);
      setDrawerForm(null);
      notify.success(
        trf('Đã cập nhật phiên bản v{0}.', { 0: updated?.version ?? '' }),
        '',
        { key: 'admin-group-policy-update', replace: true },
      );
      await invalidateAdminDomains(client, ['policy']);
    },
    onError: (err) => {
      notify.apiError(err, tr('Cập nhật phiên bản thất bại'), {
        key: 'admin-group-policy-update',
        replace: true,
      });
    },
  });

  // Update single card section in place
  const updateSection = useMutation({
    mutationFn: ({ policy, sectionKey, sourceDraft }) => {
      const payload = buildSectionPayload(sectionKey, sourceDraft);
      notify.loading(tr('Đang lưu thay đổi nhóm cấu hình…'), '', { key: 'admin-group-policy-section', maxWaitMs: 30000 });
      return updateMentorGroupPolicySection(policy.id, sectionKey, payload);
    },
    onSuccess: async (updated) => {
      setSectionEditor(null);
      setSectionForm(null);
      notify.success(
        trf('Đã lưu cấu hình phiên bản v{0}.', { 0: updated?.version ?? '' }),
        '',
        { key: 'admin-group-policy-section', replace: true },
      );
      await invalidateAdminDomains(client, ['policy']);
    },
    onError: (err) => {
      notify.apiError(err, tr('Lưu thay đổi thất bại'), {
        key: 'admin-group-policy-section',
        replace: true,
      });
    },
  });

  // Activate policy version
  const activateVersion = useMutation({
    mutationFn: (policy) => {
      notify.loading(tr('Đang kích hoạt phiên bản chính sách…'), '', { key: 'admin-group-policy-activate', maxWaitMs: 30000 });
      return activateMentorGroupPolicyVersion(policy.id);
    },
    onSuccess: async (activated) => {
      setActivateTarget(null);
      if (activated?.version != null) {
        setViewedVersion(activated.version);
      }
      notify.success(
        trf('Đã áp dụng phiên bản v{0}.', { 0: activated?.version ?? '' }),
        '',
        { key: 'admin-group-policy-activate', replace: true },
      );
      await invalidateAdminDomains(client, ['policy']);
    },
    onError: (err) => {
      setActivateTarget(null);
      notify.apiError(err, tr('Áp dụng phiên bản thất bại'), {
        key: 'admin-group-policy-activate',
        replace: true,
      });
    },
  });

  // Soft delete policy version
  const deleteVersion = useMutation({
    mutationFn: (policy) => {
      notify.loading(tr('Đang xóa phiên bản…'), '', { key: 'admin-group-policy-delete', maxWaitMs: 30000 });
      return deleteMentorGroupPolicyVersion(policy.id);
    },
    onSuccess: async (_res, deletedPolicy) => {
      setDeleteTarget(null);
      if (Number(viewedVersion) === Number(deletedPolicy.version)) {
        setViewedVersion(null);
      }
      notify.success(
        trf('Đã xóa phiên bản v{0}.', { 0: deletedPolicy.version }),
        '',
        { key: 'admin-group-policy-delete', replace: true },
      );
      await invalidateAdminDomains(client, ['policy']);
    },
    onError: (err) => {
      setDeleteTarget(null);
      notify.apiError(err, tr('Không xóa được phiên bản'), {
        key: 'admin-group-policy-delete',
        replace: true,
      });
    },
  });

  const handleRefresh = () => Promise.all([
    currentQuery.refetch({ cancelRefetch: true }),
    historyQuery.refetch({ cancelRefetch: true }),
    levelsQuery.refetch({ cancelRefetch: true }),
  ]);

  const isRefreshing = (currentQuery.isFetching && !currentQuery.isPending)
    || (historyQuery.isFetching && !historyQuery.isPending)
    || (levelsQuery.isFetching && !levelsQuery.isPending);

  const openPublishDrawer = () => {
    const base = viewedPolicy || current || history[0];
    if (!base) return;
    setDrawerForm(buildDraftFromPolicy(base));
    setApplyImmediately(true);
    setDrawerState({ mode: 'publish', basePolicy: base });
  };

  const openEditDrawer = (policy) => {
    setDrawerForm(buildDraftFromPolicy(policy));
    setDrawerState({ mode: 'edit', basePolicy: policy });
  };

  const closeDrawer = () => {
    if (createVersion.isPending || updateVersion.isPending) return;
    setDrawerState(null);
    setDrawerForm(null);
  };

  const openSectionModal = (sectionKey, policy) => {
    setSectionForm(buildDraftFromPolicy(policy));
    setSectionEditor({ sectionKey, basePolicy: policy });
  };

  const closeSectionModal = () => {
    if (updateSection.isPending) return;
    setSectionEditor(null);
    setSectionForm(null);
  };

  const updateFormState = (setter, currentDraft) => ({
    onFieldChange: (key, value) => currentDraft && setter({ ...currentDraft, [key]: value }),
  });

  const drawerHandlers = updateFormState(setDrawerForm, activeDraft);
  const sectionHandlers = updateFormState(setSectionForm, activeSectionDraft);

  const historyColumns = useMemo(() => [
    {
      key: 'version',
      header: tr('Phiên bản'),
      align: 'center',
      compact: true,
      sortValue: (row) => Number(row.version) || 0,
      render: (row) => (
        <span className="font-bold tabular-nums text-rp-text">
          v{row.version}
        </span>
      ),
    },
    {
      key: 'createdAtUtc',
      header: tr('Ngày ban hành'),
      align: 'center',
      compact: true,
      sortValue: (row) => row.createdAtUtc || '',
      render: (row) => (
        <span className="whitespace-nowrap text-[13px] font-medium tabular-nums text-rp-text-2">
          {formatDateTime24(row.createdAtUtc, '—')}
        </span>
      ),
    },
    {
      key: 'createdByAdminName',
      header: tr('Người ban hành'),
      align: 'left',
      render: (row) => (
        <span className="text-[13px] font-medium text-rp-text">
          {row.createdByAdminName || tr('Hệ thống')}
        </span>
      ),
    },
    {
      key: 'lastAppliedAtUtc',
      header: tr('Ngày áp dụng gần nhất'),
      align: 'center',
      compact: true,
      sortValue: (row) => row.lastAppliedAtUtc || '',
      render: (row) => (
        <span className="whitespace-nowrap text-[13px] tabular-nums text-rp-text-2">
          {row.lastAppliedAtUtc ? formatDateTime24(row.lastAppliedAtUtc, '—') : tr('Chưa áp dụng')}
        </span>
      ),
    },
    {
      key: 'isActive',
      header: tr('Trạng thái'),
      align: 'center',
      compact: true,
      sortValue: (row) => (row.isActive ? 1 : 0),
      render: (row) => (
        row.isActive ? (
          <Badge tone="success" size="sm">{tr('Đang áp dụng')}</Badge>
        ) : (
          <Badge tone="neutral" size="sm" icon={false}>{tr('Đã ban hành')}</Badge>
        )
      ),
    },
  ], [tr]);

  const currentMissing = currentQuery.error?.status === 404;
  const currentBlocked = Boolean(currentQuery.isError && !currentMissing);

  // ── TUITION TAB MODE (inside Gói học & học phí) ───────────────────────────
  if (isTuitionMode) {
    const tuitionDirty = Boolean(tuitionForm) && supportedLevels.some((lvl) => {
      const k = TUITION_FIELD_BY_CODE[lvl.code];
      return k && Number(tuitionDraft?.[k]) !== Number(current?.[k]);
    });
    const tuitionHasErrors = Object.keys(tuitionValidation.tuitionErrors).length > 0;

    return (
      <div className="min-w-0 space-y-4">
        <AdminToolbar
          left={
            current ? (
              <Badge tone="success" size="sm">
                {trf('Phiên bản v{0} · Đang áp dụng', { 0: current.version })}
              </Badge>
            ) : null
          }
          refresh={{ onRefresh: handleRefresh, refreshing: isRefreshing, disabled: currentQuery.isPending }}
          actions={
            <>
              {tuitionForm && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  icon={RotateCcw}
                  disabled={createVersion.isPending}
                  onClick={() => {
                    setTuitionForm(null);
                    setError('');
                  }}
                >
                  {tr('Hoàn tác')}
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="success"
                icon={CheckCircle2}
                disabled={!current || !tuitionDirty || tuitionHasErrors || createVersion.isPending}
                loading={createVersion.isPending}
                onClick={() => setConfirmTuitionOpen(true)}
              >
                {tr('Lưu & áp dụng ngay')}
              </Button>
            </>
          }
        />

        {currentQuery.isPending && (
          <SakuraLoader variant="section" context="data" label={tr('Đang tải đơn giá học phí…')} delay={160} />
        )}

        {currentBlocked && (
          <ContextualErrorState
            compact
            error={currentQuery.error}
            title={tr('Chưa tải được đơn giá học phí')}
            onRetry={() => currentQuery.refetch()}
            retrying={currentQuery.isFetching}
          />
        )}

        {error && (
          <Banner tone="danger" title={tr('Không lưu được cấu hình')} onDismiss={() => setError('')}>
            <span>{error}</span>
          </Banner>
        )}

        {notice && (
          <Banner tone="success" title={tr('Cập nhật thành công')} onDismiss={() => setNotice('')}>
            {notice}
          </Banner>
        )}

        {current && tuitionDraft && (
          <Card className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="m-0 text-[15px] font-bold text-rp-text">
                {tr('Đơn giá học phí lớp học nhóm theo cấp độ JLPT')}
              </h3>
              <span className="text-xs text-rp-text-muted">
                {trf('Tính theo mỗi buổi {0} phút · Học phí trọn khóa theo tổng số buổi thực tế của lớp', {
                  0: current.sessionMinutes,
                })}
              </span>
            </div>

            <div className="overflow-x-auto rounded-xl border border-rp-line">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead className="bg-rp-table-head text-[13px] font-semibold text-rp-brand-strong">
                  <tr>
                    <th scope="col" className="border-b border-rp-brand-border/80 px-4 py-2.5 text-center align-middle font-semibold whitespace-nowrap">{tr('Cấp độ')}</th>
                    <th scope="col" className="border-b border-rp-brand-border/80 px-4 py-2.5 text-left align-middle font-semibold">
                      {trf('Đơn giá mỗi buổi ({0} phút)', { 0: current.sessionMinutes })}
                    </th>
                    {TUITION_EXAMPLE_SESSION_COUNTS.map((sessions) => (
                      <th scope="col" key={sessions} className="border-b border-rp-brand-border/80 px-4 py-2.5 text-right align-middle font-semibold whitespace-nowrap">
                        {trf('Ví dụ {0} buổi', { 0: sessions })}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-rp-line bg-white">
                  {supportedLevels.map((lvl) => {
                    const key = TUITION_FIELD_BY_CODE[lvl.code];
                    if (!key) return null;
                    const rawVal = tuitionDraft[key];
                    const num = Number(rawVal);
                    const valid = Number.isFinite(num) && Number.isInteger(num) && num > 0;
                    const errText = tuitionValidation.tuitionErrors[key];
                    return (
                      <tr key={lvl.code} className="transition-colors hover:bg-rp-row-hover">
                        <td className="px-4 py-2.5 text-center align-middle font-bold text-rp-text whitespace-nowrap">
                          <span className="inline-flex h-6 items-center rounded-lg border border-[#F2CCD7] bg-[#FFF5F7] px-2 text-xs font-extrabold text-[#B53D5C]">
                            {lvl.code}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 align-middle">
                          <div className="flex items-center gap-2">
                            <Input
                              type="number"
                              min={1000}
                              step={1000}
                              max={50000000}
                              value={rawVal}
                              invalid={Boolean(errText)}
                              aria-label={trf('Đơn giá mỗi buổi {0}', { 0: lvl.code })}
                              onChange={(e) => setTuitionForm({
                                ...tuitionDraft,
                                [key]: e.target.value === '' ? '' : Number(e.target.value),
                              })}
                              className="h-9 tabular-nums"
                            />
                            <span className="shrink-0 text-xs font-semibold text-rp-text-muted">đ</span>
                          </div>
                          {errText && <p className="m-0 mt-1 text-[11px] font-medium text-red-600">{errText}</p>}
                        </td>
                        {TUITION_EXAMPLE_SESSION_COUNTS.map((sessions) => (
                          <td key={sessions} className="px-4 py-2.5 text-right align-middle font-semibold tabular-nums text-rp-text whitespace-nowrap">
                            {valid ? formatVnd(num * sessions, fmt.tag) : '—'}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <p className="m-0 text-xs text-rp-text-muted">
              {tr('Học phí trọn khóa được tính cố định từ đơn giá cấp độ và tổng số buổi khi lớp được tạo; không ảnh hưởng các lớp đã tuyển sinh hoặc giao dịch đã tạo.')}
            </p>
          </Card>
        )}

        <AlertDialog
          open={confirmTuitionOpen}
          onClose={() => !createVersion.isPending && setConfirmTuitionOpen(false)}
          onConfirm={() => createVersion.mutate({
            sourceDraft: tuitionDraft,
            applyNow: true,
            sourceVersion: current?.version,
          })}
          loading={createVersion.isPending}
          tone="success"
          title={tr('Xác nhận cập nhật học phí lớp học nhóm?')}
          description={trf('Sẽ ban hành phiên bản mới v{0} với đơn giá học phí vừa chỉnh sửa và áp dụng ngay cho các lớp tạo mới từ thời điểm lưu.', { 0: latestLiveVersion + 1 })}
          confirmLabel={tr('Lưu & áp dụng ngay')}
          cancelLabel={tr('Hủy')}
        />
      </div>
    );
  }

  // ── MAIN CLASS POLICY PAGE (/admin/policies/) ─────────────────────────────
  const cards = viewedPolicy ? [
    {
      sectionKey: 'structure',
      rows: [
        { label: tr('Sĩ số tối đa'), value: trf('{0} học viên', { 0: viewedPolicy.maxLearners }) },
        { label: tr('Thời lượng cho phép'), value: tr('90 phút, 120 phút') },
        { label: tr('Thời lượng mặc định'), value: trf('{0} phút', { 0: viewedPolicy.sessionMinutes }) },
      ],
    },
    {
      sectionKey: 'admission',
      rows: [
        { label: tr('Thời gian giữ chỗ thanh toán'), value: trf('{0} phút', { 0: viewedPolicy.checkoutHoldMinutes }) },
      ],
    },
    {
      sectionKey: 'tuition',
      rows: supportedLevels
        .filter((lvl) => TUITION_FIELD_BY_CODE[lvl.code])
        .map((lvl) => ({
          label: trf('Đơn giá buổi {0}', { 0: lvl.code }),
          value: formatVnd(viewedPolicy[TUITION_FIELD_BY_CODE[lvl.code]], fmt.tag),
        })),
    },
    {
      sectionKey: 'operations',
      rows: [
        { label: tr('Khoảng nghỉ giữa hai buổi'), value: trf('{0} phút', { 0: viewedPolicy.restMinutes }) },
        { label: tr('Báo trước khi hủy lịch'), value: trf('{0} giờ', { 0: viewedPolicy.cancellationLeadHours }) },
        { label: tr('Báo trước khi đổi lịch'), value: trf('{0} giờ', { 0: viewedPolicy.reschedulingLeadHours }) },
      ],
    },
    {
      sectionKey: 'training',
      rows: [
        { label: tr('Hạn nộp bài tập mặc định'), value: trf('{0} ngày', { 0: viewedPolicy.homeworkDeadlineDays }) },
        { label: tr('Giới hạn lượt đánh giá năng lực'), value: trf('{0} lượt', { 0: viewedPolicy.placementAttemptLimit }) },
      ],
    },
    {
      sectionKey: 'retake',
      rows: [
        {
          label: tr('Trạng thái áp dụng'),
          value: viewedPolicy.retakeSupportEnabled !== false
            ? <Badge tone="success" size="sm" icon={false}>{tr('Đang áp dụng')}</Badge>
            : <Badge tone="neutral" size="sm" icon={false}>{tr('Tạm tắt')}</Badge>,
        },
        { label: tr('Tỷ lệ hoàn thành bài tập tối thiểu'), value: formatAtLeastPercent(viewedPolicy.remediationCompletionThresholdPercent, fmt.tag) },
        { label: tr('Tỷ lệ chuyên cần tối thiểu'), value: formatAtLeastPercent(viewedPolicy.remediationAttendanceThresholdPercent ?? null, fmt.tag) },
      ],
    },
  ].map((card) => ({ ...card, code: POLICY_SECTION_META[card.sectionKey].code, title: tr(POLICY_SECTION_META[card.sectionKey].title) })) : [];

  const sectionEditorMeta = sectionEditor ? POLICY_SECTION_META[sectionEditor.sectionKey] : null;
  const sectionEditorInvalid = sectionEditor
    ? Boolean(sectionValidation.bySection[sectionEditor.sectionKey])
    : true;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {/* Minimal Toolbar */}
      <AdminToolbar
        left={
          viewedPolicy ? (
            viewedPolicy.isActive ? (
              <Badge tone="success" size="sm">
                {trf('Phiên bản v{0} · Đang áp dụng', { 0: viewedPolicy.version })}
              </Badge>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="neutral" size="sm" icon={false}>
                  {trf('Phiên bản v{0} · Đã ban hành', { 0: viewedPolicy.version })}
                </Badge>
                <span className="text-xs font-medium text-rp-text-muted">
                  {tr('Đang xem cấu hình')}
                </span>
              </div>
            )
          ) : (
            <span className="text-sm font-medium text-rp-text-muted">
              {tr('Chưa có phiên bản chính sách')}
            </span>
          )
        }
        refresh={{
          onRefresh: handleRefresh,
          refreshing: isRefreshing,
          disabled: currentQuery.isPending && historyQuery.isPending,
        }}
        actions={
          <Button
            type="button"
            size="sm"
            variant="primary"
            icon={Plus}
            disabled={(!current && history.length === 0) || currentQuery.isPending}
            onClick={openPublishDrawer}
            data-testid="publish-policy-btn"
          >
            {tr('Ban hành chính sách')}
          </Button>
        }
      />

      {currentQuery.isPending && !viewedPolicy && (
        <SakuraLoader variant="section" context="data" label={tr('Đang tải chính sách lớp học…')} delay={160} />
      )}

      {(currentBlocked || historyQuery.isError) && (
        <div className="rounded-2xl border border-rp-line bg-white px-5">
          <ContextualErrorState
            compact
            error={historyQuery.error || currentQuery.error}
            title={tr('Chưa tải được chính sách lớp học')}
            onRetry={handleRefresh}
            retrying={isRefreshing}
          />
        </div>
      )}

      {/* Six policy groups A–F, balanced row heights */}
      {viewedPolicy && (
        <div className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-2 xl:grid-cols-3">
          {cards.map((card) => {
            return (
              <Card
                key={card.sectionKey}
                padded={false}
                className="flex h-full flex-col overflow-hidden"
              >
                <div className="flex items-center justify-between gap-2 border-b border-rp-brand-border/80 bg-rp-table-head px-3.5 py-2">
                  <SectionHeading code={card.code} title={card.title} />
                  <AdminIconAction
                    kind="edit"
                    tone="brand"
                    tooltip={trf('Chỉnh sửa {0}', { 0: card.title })}
                    onClick={() => openSectionModal(card.sectionKey, viewedPolicy)}
                  />
                </div>
                <dl
                  className="m-0 flex-1 divide-y divide-rp-line/50 px-3.5 py-1.5"
                >
                  {card.rows.map((r) => (
                    <CardRow key={r.label} label={r.label} value={r.value} />
                  ))}
                </dl>
              </Card>
            );
          })}
        </div>
      )}

      {/* Version History Table Directly Below Cards */}
      {!historyQuery.isError && (
        <section className="space-y-2.5">
          <AdminDataTable
            stickyHeader
            scrollClassName="max-h-[420px]"
            columns={historyColumns}
            rows={history}
            rowKey={(item) => item.id ?? item.version}
            loading={historyQuery.isPending}
            itemLabel="phiên bản"
            onRowClick={(row) => setViewedVersion(row.version)}
            rowClassName={(row) => {
              const isViewed = viewedPolicy && Number(row.version) === Number(viewedPolicy.version);
              if (row.isActive) {
                return isViewed
                  ? 'cursor-pointer bg-emerald-50/85'
                  : 'cursor-pointer bg-emerald-50/45';
              }
              return isViewed
                ? 'cursor-pointer bg-rp-brand-tint/55'
                : 'cursor-pointer';
            }}
            empty={<EmptyState variant="compact" illustration="certificate" title={tr('Chưa có phiên bản chính sách nào.')} />}
            rowActions={(row) => (
              <AdminRowActions>
                <AdminIconAction
                  kind="edit"
                  tone="brand"
                  tooltip="Chỉnh sửa phiên bản"
                  onClick={() => openEditDrawer(row)}
                />
                <AdminIconAction
                  icon={CheckCircle2}
                  tone="success"
                  tooltip={row.isActive ? tr('Phiên bản đang được áp dụng') : tr('Áp dụng phiên bản')}
                  disabled={Boolean(row.isActive) || activateVersion.isPending}
                  onClick={() => setActivateTarget(row)}
                />
                <AdminIconAction
                  kind="delete"
                  tone="danger"
                  tooltip={row.canDelete ? tr('Xóa phiên bản') : (row.deleteBlockedReason || tr('Không thể xóa phiên bản này'))}
                  disabled={!row.canDelete || Boolean(row.isActive) || deleteVersion.isPending}
                  onClick={() => setDeleteTarget(row)}
                />
              </AdminRowActions>
            )}
          />
        </section>
      )}

      {/* Single-Card Section Edit Modal */}
      {sectionEditor && sectionEditorMeta && (
        <Modal
          variant="form"
          open={Boolean(sectionEditor)}
          onClose={closeSectionModal}
          size="lg"
          title={trf('Chỉnh sửa {0}', { 0: tr(sectionEditorMeta.title) })}
          titleBadge={
            <Badge tone={sectionEditor.basePolicy.isActive ? 'success' : 'neutral'} size="sm" icon={false}>
              v{sectionEditor.basePolicy.version}
            </Badge>
          }
          footer={
            <>
              <Button
                type="button"
                size="md"
                variant="sakura-outline"
                disabled={updateSection.isPending}
                onClick={closeSectionModal}
              >
                {tr('Hủy')}
              </Button>
              <Button
                type="button"
                size="md"
                variant="success"
                icon={CheckCircle2}
                disabled={sectionEditorInvalid || updateSection.isPending}
                loading={updateSection.isPending}
                onClick={() => updateSection.mutate({
                  policy: sectionEditor.basePolicy,
                  sectionKey: sectionEditor.sectionKey,
                  sourceDraft: activeSectionDraft,
                })}
              >
                {tr('Lưu thay đổi')}
              </Button>
            </>
          }
        >
          <SectionFields
            sectionKey={sectionEditor.sectionKey}
            draft={activeSectionDraft}
            validation={sectionValidation}
            supportedLevels={supportedLevels}
            onFieldChange={sectionHandlers.onFieldChange}
            compactCols={sectionEditor.sectionKey !== 'tuition'}
            tr={tr}
            trf={trf}
          />
        </Modal>
      )}

      {/* Full-Version Publish / Edit Right-Side Drawer */}
      <SideDrawer
        open={Boolean(drawerState)}
        onClose={closeDrawer}
        surface="clean"
        side="right"
        size="xl"
        title={
          drawerState?.mode === 'edit'
            ? trf('Chỉnh sửa phiên bản v{0}', { 0: drawerState?.basePolicy?.version })
            : tr('Ban hành chính sách mới')
        }
      >
        {({ titleId, descId }) => (
          <>
            <DrawerHeader
              titleId={titleId}
              descId={descId}
              title={
                drawerState?.mode === 'edit'
                  ? trf('Chỉnh sửa phiên bản v{0}', { 0: drawerState?.basePolicy?.version })
                  : tr('Ban hành chính sách mới')
              }
              subtitle={
                drawerState?.mode === 'edit'
                  ? trf('Cập nhật trực tiếp toàn bộ cấu hình của phiên bản v{0}.', { 0: drawerState?.basePolicy?.version })
                  : trf('Tạo phiên bản chính sách v{0} từ cấu hình hiện tại.', { 0: latestLiveVersion + 1 })
              }
              titleBadge={
                drawerState?.mode === 'edit' && drawerState?.basePolicy ? (
                  <Badge tone={drawerState.basePolicy.isActive ? 'success' : 'neutral'} size="sm" icon={false}>
                    v{drawerState.basePolicy.version}
                  </Badge>
                ) : (
                  <Badge tone="brand" size="sm" icon={false}>
                    v{latestLiveVersion + 1}
                  </Badge>
                )
              }
              onClose={closeDrawer}
            />

            <DrawerBody className="space-y-4 px-5 py-5 sm:px-6">
              {activeDraft && POLICY_SECTION_ORDER.map((key) => {
                const meta = POLICY_SECTION_META[key];
                return (
                  <OverlayCard
                    key={key}
                    className="space-y-4"
                  >
                    <SectionHeading code={meta.code} title={tr(meta.title)} />
                    <SectionFields
                      sectionKey={key}
                      draft={activeDraft}
                      validation={drawerValidation}
                      supportedLevels={supportedLevels}
                      onFieldChange={drawerHandlers.onFieldChange}
                      tr={tr}
                      trf={trf}
                    />
                  </OverlayCard>
                );
              })}
            </DrawerBody>

            <DrawerFooter className="flex flex-wrap items-center justify-between gap-3">
              {drawerState?.mode === 'publish' ? (
                <Switch
                  label="Áp dụng ngay sau khi ban hành"
                  checked={applyImmediately}
                  disabled={createVersion.isPending}
                  onCheckedChange={setApplyImmediately}
                />
              ) : (
                <span className="text-xs font-medium text-rp-text-muted">
                  {drawerState?.basePolicy?.isActive
                    ? tr('Phiên bản đang áp dụng; thay đổi có hiệu lực cho các lớp học mới.')
                    : tr('Chỉ cập nhật phiên bản này, không thay đổi chính sách đang áp dụng.')}
                </span>
              )}
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="md"
                  variant="sakura-outline"
                  disabled={createVersion.isPending || updateVersion.isPending}
                  onClick={closeDrawer}
                >
                  {tr('Hủy')}
                </Button>
                {drawerState?.mode === 'edit' ? (
                  <Button
                    type="button"
                    size="md"
                    variant="success"
                    icon={CheckCircle2}
                    disabled={!activeDraft || drawerValidation.hasErrors || updateVersion.isPending}
                    loading={updateVersion.isPending}
                    onClick={() => updateVersion.mutate({
                      policy: drawerState.basePolicy,
                      sourceDraft: activeDraft,
                    })}
                  >
                    {tr('Lưu thay đổi')}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="md"
                    variant="success"
                    icon={CheckCircle2}
                    disabled={!activeDraft || drawerValidation.hasErrors || createVersion.isPending}
                    loading={createVersion.isPending}
                    onClick={() => setConfirmPublishOpen(true)}
                  >
                    {trf('Ban hành v{0}', { 0: latestLiveVersion + 1 })}
                  </Button>
                )}
              </div>
            </DrawerFooter>
          </>
        )}
      </SideDrawer>

      {/* Confirm Publish New Version */}
      <AlertDialog
        open={confirmPublishOpen}
        onClose={() => !createVersion.isPending && setConfirmPublishOpen(false)}
        onConfirm={() => createVersion.mutate({
          sourceDraft: activeDraft,
          applyNow: applyImmediately,
          sourceVersion: drawerState?.basePolicy?.version,
        })}
        loading={createVersion.isPending}
        tone="success"
        title={
          applyImmediately
            ? trf('Xác nhận ban hành & áp dụng phiên bản v{0}?', { 0: latestLiveVersion + 1 })
            : trf('Xác nhận ban hành phiên bản v{0}?', { 0: latestLiveVersion + 1 })
        }
        description={
          applyImmediately
            ? tr('Phiên bản mới sẽ được áp dụng ngay cho toàn hệ thống. Các lớp học và giao dịch đã xác lập giữ nguyên cấu hình trước đó.')
            : tr('Phiên bản mới sẽ được lưu ở trạng thái Đã ban hành để kích hoạt khi cần.')
        }
        confirmLabel={applyImmediately ? tr('Ban hành & áp dụng ngay') : tr('Ban hành phiên bản')}
        cancelLabel={tr('Hủy')}
      />

      {/* Confirm Activate Existing Version */}
      <AlertDialog
        open={Boolean(activateTarget)}
        onClose={() => !activateVersion.isPending && setActivateTarget(null)}
        onConfirm={() => activateTarget && activateVersion.mutate(activateTarget)}
        loading={activateVersion.isPending}
        tone="success"
        title={trf('Áp dụng phiên bản v{0} cho toàn hệ thống?', { 0: activateTarget?.version })}
        description={tr('Hệ thống sẽ chuyển sang sử dụng phiên bản này cho các lớp học mới; không làm thay đổi cấu hình của các lớp đã mở.')}
        confirmLabel={tr('Áp dụng phiên bản')}
        cancelLabel={tr('Hủy')}
      />

      {/* Confirm Delete Version */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onClose={() => !deleteVersion.isPending && setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteVersion.mutate(deleteTarget)}
        loading={deleteVersion.isPending}
        tone="danger"
        title={trf('Xác nhận xóa phiên bản v{0}?', { 0: deleteTarget?.version })}
        description={tr('Phiên bản chưa áp dụng và chưa có dữ liệu tham chiếu này sẽ bị xóa khỏi danh sách quản lý. Số phiên bản này sẽ không được tái sử dụng.')}
        confirmLabel={tr('Xóa phiên bản')}
        cancelLabel={tr('Hủy')}
      />
    </div>
  );
}
