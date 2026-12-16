import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, Clock, RefreshCw, UserCheck, UsersRound, XCircle } from 'lucide-react';
import {
  Badge,
  Banner,
  Button,
  Field,
  Modal,
  SearchInput,
  Textarea,
  notify,
} from '@/components/ui';
import MentorCandidateGrid from './MentorCandidateGrid.jsx';
import {
  assignSessionSubstitute,
  getSessionSubstituteCandidates,
  rejectSessionSubstitute,
} from '@/features/cohorts/api/cohortApi.js';
import { describeApiError } from '@/api/apiErrors.js';
import { useLocale } from '@/locales/locale.js';

export default function AdminSessionSubstituteModal({
  open,
  onClose,
  request,
  initialMode = 'assign',
  onCompleted,
}) {
  const { tr, trf, fmt } = useLocale();

  const [mode, setMode] = useState(initialMode);
  const [candidatePayload, setCandidatePayload] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');
  const [selectedMentorId, setSelectedMentorId] = useState('');
  const [note, setNote] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [touched, setTouched] = useState(false);
  const [pending, setPending] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const reqSeqRef = useRef(0);

  const loadCandidates = useCallback(async () => {
    if (!request?.cohortId || !request?.sessionId) return;
    const seq = ++reqSeqRef.current;
    setLoading(true);
    setLoadError('');
    try {
      const data = await getSessionSubstituteCandidates(request.cohortId, request.sessionId);
      if (seq !== reqSeqRef.current) return;
      setCandidatePayload(data || null);
    } catch (error) {
      if (seq !== reqSeqRef.current) return;
      setLoadError(describeApiError(error).message);
      setCandidatePayload(null);
    } finally {
      if (seq === reqSeqRef.current) setLoading(false);
    }
  }, [request]);

  useEffect(() => {
    if (!open || !request) return undefined;
    let alive = true;
    const timer = window.setTimeout(() => {
      if (!alive) return;
      setMode(initialMode);
      setSearch('');
      setSelectedMentorId('');
      setNote('');
      setRejectReason('');
      setTouched(false);
      setSubmitError('');
      loadCandidates();
    }, 0);
    return () => {
      alive = false;
      window.clearTimeout(timer);
      reqSeqRef.current += 1;
    };
  }, [open, request, initialMode, loadCandidates]);

  const candidates = useMemo(
    () => (Array.isArray(candidatePayload?.candidates) ? candidatePayload.candidates : []),
    [candidatePayload],
  );

  const visibleCandidates = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return candidates;
    return candidates.filter((m) =>
      `${m.name || ''} ${m.jlptLevel || ''} ${(m.teachingLevels || []).join(' ')} ${m.statusLabel || ''}`
        .toLowerCase()
        .includes(q));
  }, [candidates, search]);

  const availableCount = useMemo(
    () => candidates.filter((m) => m.selectable).length,
    [candidates],
  );

  const trimmedReject = rejectReason.trim();
  const rejectError = mode === 'reject' && touched && (trimmedReject.length < 5 || trimmedReject.length > 500)
    ? tr('Vui lòng nhập lý do từ chối từ 5 đến 500 ký tự.')
    : '';

  const canAssign = Boolean(
    mode === 'assign'
    && request
    && !loading
    && !pending
    && selectedMentorId
    && candidates.some((m) => m.selectable && String(m.mentorId) === String(selectedMentorId)),
  );
  const canReject = Boolean(
    mode === 'reject'
    && request
    && !pending
    && trimmedReject.length >= 5
    && trimmedReject.length <= 500,
  );

  const handleAssign = async (e) => {
    e?.preventDefault();
    setTouched(true);
    if (!canAssign) return;
    setPending(true);
    setSubmitError('');
    try {
      await assignSessionSubstitute(request.cohortId, request.sessionId, {
        substituteMentorId: Number(selectedMentorId),
        note,
      });
      notify.success(tr('Đã phân công Giáo viên dạy thay cho buổi học.'));
      await onCompleted?.();
      onClose?.();
    } catch (error) {
      setSubmitError(describeApiError(error).message);
      notify.apiError(error, tr('Chưa phân công được Giáo viên dạy thay'));
    } finally {
      setPending(false);
    }
  };

  const handleReject = async (e) => {
    e?.preventDefault();
    setTouched(true);
    if (!canReject) return;
    setPending(true);
    setSubmitError('');
    try {
      await rejectSessionSubstitute(request.cohortId, request.sessionId, trimmedReject);
      notify.success(tr('Đã từ chối yêu cầu dạy thay.'));
      await onCompleted?.();
      onClose?.();
    } catch (error) {
      setSubmitError(describeApiError(error).message);
      notify.apiError(error, tr('Chưa từ chối được yêu cầu'));
    } finally {
      setPending(false);
    }
  };

  if (!request) {
    return <Modal open={false} onClose={onClose} title={tr('Bố trí Giáo viên dạy thay')} />;
  }

  return (
    <Modal
      open={open}
      onClose={() => !pending && onClose?.()}
      variant="form"
      size="lg"
      dismissible={!pending}
      title={mode === 'reject' ? tr('Từ chối yêu cầu dạy thay') : tr('Bố trí Giáo viên dạy thay')}
      description={trf('{0} ({1}) · Buổi {2}', {
        0: request.cohortName,
        1: request.level,
        2: request.sessionNumber,
      })}
      footer={(
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div>
            {mode === 'assign' ? (
              <Button
                variant="ghost"
                disabled={pending}
                icon={XCircle}
                onClick={() => {
                  setMode('reject');
                  setTouched(false);
                  setSubmitError('');
                }}
              >
                {tr('Từ chối yêu cầu')}
              </Button>
            ) : (
              <Button
                variant="ghost"
                disabled={pending}
                onClick={() => {
                  setMode('assign');
                  setTouched(false);
                  setSubmitError('');
                }}
              >
                {tr('Quay lại chọn Giáo viên')}
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" disabled={pending} onClick={() => onClose?.()}>
              {tr('Đóng')}
            </Button>
            {mode === 'assign' ? (
              <Button
                variant="primary"
                icon={UserCheck}
                loading={pending}
                disabled={!canAssign || Boolean(loadError)}
                onClick={handleAssign}
              >
                {tr('Phân công dạy thay')}
              </Button>
            ) : (
              <Button
                variant="danger"
                icon={XCircle}
                loading={pending}
                disabled={!canReject}
                onClick={handleReject}
              >
                {tr('Xác nhận từ chối')}
              </Button>
            )}
          </div>
        </div>
      )}
    >
      <div className="space-y-4">
        <div className="space-y-2 rounded-rp-card border border-rp-line bg-rp-bg-2/75 p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-semibold text-rp-text">
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays aria-hidden="true" className="h-4 w-4 text-rp-brand" />
                {request.startTimeUtc
                  ? `${fmt.weekday(request.startTimeUtc, 'long')}, ${fmt.date(request.startTimeUtc)}`
                  : '—'}
              </span>
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <Clock aria-hidden="true" className="h-4 w-4 text-rp-brand" />
                {request.startTimeUtc
                  ? `${fmt.time(request.startTimeUtc)}–${fmt.time(request.endTimeUtc)}`
                  : '—'}
              </span>
            </div>
            <Badge tone="brand" size="sm">{request.level}</Badge>
          </div>
          <p className="m-0 text-rp-text-2">
            <span className="font-semibold text-rp-text">{tr('Giáo viên báo bận')}:</span>{' '}
            {request.currentMentorName || request.primaryMentorName || '—'}
          </p>
          {request.reason && (
            <p className="m-0 text-rp-text-2">
              <span className="font-semibold text-rp-text">{tr('Lý do')}:</span> {request.reason}
            </p>
          )}
        </div>

        {submitError && <Banner tone="danger">{submitError}</Banner>}

        {mode === 'assign' ? (
          <form onSubmit={handleAssign} className="space-y-4">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="m-0 flex items-center gap-1.5 text-sm font-bold text-rp-text">
                  <UsersRound aria-hidden="true" className="h-4 w-4 text-rp-brand" />
                  <span>{tr('Chọn Giáo viên đang trống khung giờ này')}</span>
                  <span className="text-rp-danger" aria-hidden="true">*</span>
                </h3>
                <div className="flex items-center gap-2">
                  {!loading && !loadError && (
                    <Badge tone={availableCount > 0 ? 'success' : 'warning'} size="sm">
                      {trf('{0} giáo viên trống lịch', { 0: availableCount })}
                    </Badge>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    icon={RefreshCw}
                    disabled={loading || pending}
                    onClick={loadCandidates}
                  >
                    {tr('Kiểm tra lại')}
                  </Button>
                </div>
              </div>

              {loadError ? (
                <Banner tone="danger">{loadError}</Banner>
              ) : loading ? (
                <p role="status" className="m-0 py-6 text-center text-sm text-rp-text-muted">
                  {tr('Đang kiểm tra lịch trống của các Giáo viên...')}
                </p>
              ) : candidates.length === 0 ? (
                <Banner tone="warning">
                  {tr('Chưa có Giáo viên nào khác trong hệ thống để dạy thay buổi học này.')}
                </Banner>
              ) : (
                <>
                  {availableCount === 0 && (
                    <Banner tone="warning">
                      {tr('Hiện không có Giáo viên đủ cấp độ nào đang trống vào đúng khung giờ này. Bạn có thể từ chối yêu cầu hoặc kiểm tra lại sau.')}
                    </Banner>
                  )}
                  <SearchInput
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    onClear={() => setSearch('')}
                    placeholder={tr('Tìm theo tên Giáo viên hoặc cấp độ...')}
                    aria-label={tr('Tìm Giáo viên dạy thay')}
                  />
                  {visibleCandidates.length === 0 ? (
                    <p className="m-0 py-4 text-center text-sm text-rp-text-muted">
                      {tr('Không tìm thấy Giáo viên khớp từ khóa.')}
                    </p>
                  ) : (
                    <div className="max-h-72 overflow-y-auto pr-1">
                      <MentorCandidateGrid
                        mentors={visibleCandidates}
                        selectedMentorId={selectedMentorId}
                        onSelect={setSelectedMentorId}
                        disabled={pending}
                      />
                    </div>
                  )}
                </>
              )}
            </div>

            <Field
              label={tr('Ghi chú điều phối (không bắt buộc)')}
              hint={tr('Sẽ hiển thị trong thông báo gửi Giáo viên dạy thay và Giáo viên phụ trách.')}
            >
              <Textarea
                rows={2}
                maxLength={400}
                value={note}
                disabled={pending}
                onChange={(e) => setNote(e.target.value)}
                placeholder={tr('Ví dụ: Nhờ thầy/cô ôn phần ngữ pháp bài 12 cùng lớp.')}
              />
            </Field>
          </form>
        ) : (
          <form onSubmit={handleReject} className="space-y-4">
            <Banner tone="warning">
              {tr('Nếu từ chối, buổi học vẫn giữ nguyên cho Giáo viên hiện tại phụ trách và hệ thống sẽ gửi thông báo kèm lý do.')}
            </Banner>
            <Field
              label={tr('Lý do từ chối yêu cầu dạy thay')}
              required
              error={rejectError}
              hint={trf('{0}/500 ký tự', { 0: trimmedReject.length })}
            >
              <Textarea
                rows={4}
                maxLength={500}
                value={rejectReason}
                disabled={pending}
                onChange={(e) => {
                  setRejectReason(e.target.value);
                  if (submitError) setSubmitError('');
                }}
                onBlur={() => setTouched(true)}
                placeholder={tr('Ví dụ: Hiện không có Giáo viên cấp độ phù hợp trống lịch vào khung giờ này.')}
              />
            </Field>
          </form>
        )}
      </div>
    </Modal>
  );
}
