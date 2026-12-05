import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, FileArchive, RefreshCw, Send, UsersRound } from 'lucide-react';
import {
  Banner,
  Button,
  Field,
  Modal,
  SearchInput,
  Textarea,
  confirmAction,
  notify,
} from '@/components/ui';
import MentorCandidateGrid from './MentorCandidateGrid.jsx';
import {
  getAdminCohortMentorCandidates,
  getCohortPreparationMaterials,
  inviteCohortMentor,
} from '@/features/cohorts/api/cohortApi.js';
import { getAdminMentors, unwrapApiList } from '@/features/admin/api/adminApi.js';
import { describeApiError } from '@/api/apiErrors.js';
import { formatAttachmentSize } from '@/features/scheduling/utils/attachmentHelpers.js';
import { useLocale } from '@/locales/locale.js';
import {
  classifyMentorsForCohort,
  formatDateTime24,
  normalizeSessionTimesToUtcIso,
} from '@/features/cohorts/utils/cohortAssignmentModel.js';

export default function CohortAssignMentorModal({ open, onClose, row, onAssigned }) {
  const { tr, trf } = useLocale();

  const [allMentors, setAllMentors] = useState([]);
  const [candidates, setCandidates] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');

  const [selectedMentorId, setSelectedMentorId] = useState('');
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const [pending, setPending] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const idempotencyKeyRef = useRef(null);
  const requestSeqRef = useRef(0);

  const loadCandidates = useCallback(async () => {
    if (!row) return;
    const seq = ++requestSeqRef.current;
    setLoading(true);
    setLoadError('');
    try {
      const payloadSessions = normalizeSessionTimesToUtcIso(row.sessions);
      if (payloadSessions.length === 0) {
        setLoadError(tr('Lớp học chưa có khung giờ hợp lệ để tìm Giáo viên phù hợp.'));
        setCandidates([]);
        return;
      }
      const [candidateRows, mentorsRes] = await Promise.all([
        getAdminCohortMentorCandidates({ level: row.level, sessions: payloadSessions, cohortId: row.cohortId }),
        getAdminMentors({ includeInactive: false }).then(unwrapApiList).catch(() => null),
      ]);
      if (seq !== requestSeqRef.current) return;
      setCandidates(Array.isArray(candidateRows) ? candidateRows : []);
      if (Array.isArray(mentorsRes)) setAllMentors(mentorsRes);
    } catch (error) {
      if (seq !== requestSeqRef.current) return;
      setLoadError(describeApiError(error).message);
      setCandidates([]);
    } finally {
      if (seq === requestSeqRef.current) setLoading(false);
    }
  }, [row, tr]);

  useEffect(() => {
    if (!open || !row) return undefined;
    let alive = true;
    const timer = window.setTimeout(() => {
      if (!alive) return;
      setSelectedMentorId('');
      setReason('');
      setSearch('');
      setTouched(false);
      setSubmitError('');
      idempotencyKeyRef.current = null;
      loadCandidates();
    }, 0);
    return () => {
      alive = false;
      window.clearTimeout(timer);
      requestSeqRef.current += 1;
    };
  }, [open, row, loadCandidates]);

  const classifiedMentors = useMemo(
    () => classifyMentorsForCohort({
      allMentors,
      eligibleCandidates: candidates,
      level: row?.level || '',
      declinedMentorIds: row?.declinedMentorIds,
    }),
    [allMentors, candidates, row?.level, row?.declinedMentorIds],
  );

  const visibleMentors = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return classifiedMentors;
    return classifiedMentors.filter((m) =>
      `${m.name} ${m.jlptLevel} ${(m.teachingLevels || []).join(' ')}`.toLowerCase().includes(q));
  }, [classifiedMentors, search]);

  const eligibleCount = useMemo(
    () => classifiedMentors.filter((m) => m.selectable).length,
    [classifiedMentors],
  );

  const trimmedReason = reason.trim();
  const mentorError = touched && !selectedMentorId ? 'Chọn Giáo viên phù hợp để gửi lời mời.' : '';
  const reasonError = touched && (trimmedReason.length < 10 || trimmedReason.length > 1000)
    ? 'Nhập lý do phân công từ 10 đến 1000 ký tự.'
    : '';
  const blockedPastSchedule = Boolean(row && !row.allSessionsFuture);
  const canSubmit = Boolean(
    row
    && !blockedPastSchedule
    && !loading
    && !pending
    && selectedMentorId
    && classifiedMentors.some((m) => m.selectable && String(m.mentorId) === String(selectedMentorId))
    && trimmedReason.length >= 10
    && trimmedReason.length <= 1000,
  );

  const isDirty = Boolean(selectedMentorId || trimmedReason);

  const handleBeforeClose = async () => {
    if (pending) return false;
    if (!isDirty) return true;
    return confirmAction({
      title: tr('Đóng cửa sổ phân công?'),
      description: tr('Lựa chọn Giáo viên và lý do bạn vừa nhập sẽ không được lưu nếu đóng cửa sổ này.'),
      confirmLabel: tr('Đóng và bỏ thay đổi'),
      cancelLabel: tr('Tiếp tục'),
      tone: 'warning',
    });
  };

  const handleSubmit = async (e) => {
    e?.preventDefault();
    if (!row || pending) return;
    setTouched(true);
    if (!canSubmit) return;

    idempotencyKeyRef.current ||= crypto.randomUUID();
    setPending(true);
    setSubmitError('');
    try {
      await inviteCohortMentor(row.cohortId, {
        mentorId: Number(selectedMentorId),
        reason: trimmedReason,
        idempotencyKey: idempotencyKeyRef.current,
        expectedCohortRevision: row.cohortRevision,
      });
      idempotencyKeyRef.current = null;
      notify.success(tr('Đã gửi lời mời phân công cho Giáo viên mới.'));
      await onAssigned?.();
      onClose?.();
    } catch (error) {
      setSubmitError(describeApiError(error).message);
      notify.apiError(error, tr('Chưa gửi được lời mời'));
      if (error?.status === 409) {
        onAssigned?.();
      }
    } finally {
      setPending(false);
    }
  };

  const materialsQuery = useQuery({
    queryKey: ['cohort-preparation-materials', row?.cohortId],
    queryFn: () => getCohortPreparationMaterials(row.cohortId),
    enabled: Boolean(open && row?.cohortId),
    staleTime: 60_000,
    retry: false,
  });
  const preservedCount = Number(materialsQuery.data?.totalCount || 0);
  const preservedBytes = Number(materialsQuery.data?.totalSizeBytes || 0);

  if (!row) {
    return <Modal open={false} onClose={onClose} title={tr('Phân công giáo viên')} />;
  }

  const schedule = row.scheduleSummary || {};
  const isReassign = row.status === 'Declined' || row.status === 'Cancelled';

  return (
    <Modal
      open={open}
      onClose={onClose}
      beforeClose={handleBeforeClose}
      variant="form"
      size="lg"
      dismissible={!pending}
      title={tr(isReassign ? 'Phân công lại giáo viên' : 'Phân công giáo viên')}
      description={trf('{0} ({1})', { 0: row.cohortName, 1: row.level })}
      footer={(
        <>
          <Button
            variant="ghost"
            disabled={pending}
            onClick={async () => {
              if (await handleBeforeClose()) onClose?.();
            }}
          >
            {tr('Hủy')}
          </Button>
          <Button
            variant="primary"
            icon={Send}
            loading={pending}
            disabled={!canSubmit || Boolean(loadError)}
            onClick={handleSubmit}
          >
            {tr('Gửi lời mời Giáo viên')}
          </Button>
        </>
      )}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-rp-input border border-rp-line bg-rp-bg-2/75 px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2 font-semibold text-rp-text">
            <CalendarDays aria-hidden="true" className="h-4 w-4 text-rp-brand" />
            <span>
              {schedule.weekdaysText} · <span className="tabular-nums">{schedule.timeRange}</span>
            </span>
          </div>
          <span className="tabular-nums text-rp-text-muted">
            {tr('Bắt đầu')}: {schedule.firstStartUtc ? formatDateTime24(schedule.firstStartUtc) : '—'}
          </span>
        </div>

        {preservedCount > 0 && (
          <div className="flex items-center gap-2 rounded-rp-input border border-rp-line bg-rp-surface px-3.5 py-2 text-xs text-rp-text-2">
            <FileArchive aria-hidden="true" className="h-4 w-4 shrink-0 text-rp-brand" />
            <span>
              {trf('Tài liệu chuẩn bị của lớp được giữ nguyên ({0} tệp · {1}), không cần tải lên lại.', {
                0: preservedCount,
                1: formatAttachmentSize(preservedBytes) || '—',
              })}
            </span>
          </div>
        )}

        {blockedPastSchedule && (
          <Banner tone="warning">
            {tr('Lịch học của lớp nháp đã qua thời điểm bắt đầu nên không thể gửi lại lời mời. Hãy tạo lớp mới với lịch học phù hợp.')}
          </Banner>
        )}

        {submitError && <Banner tone="danger">{submitError}</Banner>}

        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-rp-text">
              <UsersRound aria-hidden="true" className="h-4 w-4 text-rp-brand" />
              <span>{tr('Chọn Giáo viên phù hợp')}</span>
              <span className="text-rp-danger" aria-hidden="true">*</span>
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              {classifiedMentors.length > 4 && (
                <SearchInput
                  size="sm"
                  fitContent
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onClear={() => setSearch('')}
                  placeholder={tr('Tìm Giáo viên…')}
                />
              )}
              <Button
                size="sm"
                variant="outline"
                icon={RefreshCw}
                loading={loading}
                disabled={loading || pending}
                onClick={loadCandidates}
              >
                {tr('Làm mới')}
              </Button>
            </div>
          </div>

          {loadError && <Banner tone="danger">{loadError}</Banner>}

          {loading && (
            <div className="rounded-rp-card border border-rp-line bg-rp-bg-2 px-4 py-5 text-center text-sm text-rp-text-muted">
              {tr('Đang tìm Giáo viên phù hợp với lịch học của lớp…')}
            </div>
          )}

          {!loading && !loadError && eligibleCount === 0 && (
            <Banner tone="warning">
              {tr('Hiện chưa có Giáo viên phù hợp với toàn bộ lịch học hoặc các Giáo viên trước đó đã từ chối.')}
            </Banner>
          )}

          {!loading && (
            <MentorCandidateGrid
              mentors={visibleMentors}
              selectedMentorId={selectedMentorId}
              disabled={pending || blockedPastSchedule}
              onSelect={(nextId) => {
                idempotencyKeyRef.current = null;
                setSubmitError('');
                setSelectedMentorId(nextId);
              }}
            />
          )}

          {mentorError && <p role="alert" className="text-xs font-medium text-rp-danger">{tr(mentorError)}</p>}
        </div>

        <Field
          label={tr('Lý do phân công')}
          required
          hint={tr('Tối thiểu 10 ký tự để lưu lịch sử điều phối giáo viên.')}
          counter={`${trimmedReason.length} / 1000`}
          error={reasonError}
        >
          <Textarea
            rows={3}
            maxLength={1000}
            disabled={pending || blockedPastSchedule}
            value={reason}
            placeholder={tr('Nhập lý do phân công Giáo viên này (tối thiểu 10 ký tự)…')}
            onBlur={() => setTouched(true)}
            onChange={(e) => {
              idempotencyKeyRef.current = null;
              setSubmitError('');
              setReason(e.target.value);
            }}
          />
        </Field>
      </form>
    </Modal>
  );
}
