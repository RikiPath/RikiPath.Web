import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { BookOpen, CalendarDays, CalendarPlus, FileArchive, Mail, UsersRound } from 'lucide-react';
import {
  Badge, Banner, Button, Card, Checkbox, CustomSelect, DatePicker, Drawer, Field, Input,
  SakuraLoader, TimeInput, Textarea, confirmAction, notify,
} from '@/components/ui';
import { cancelCohortMentorInvitation, courseGet, createAdminCohort, getAdminCohortMentorCandidates,
  getCohortMentorInvitations, inviteCohortMentor, listLevelPreparationZips } from '@/features/cohorts/api/cohortApi.js';
import { getAdminMentors, unwrapApiList } from '@/features/admin/api/adminApi.js';
import { formatVnSlotWindow } from '@/utils/vnDateTime.js';
import { formatDate } from '@/utils/dateTimeFormat.js';
import { useLocale } from '@/locales/locale.js';
import { formatTuitionVnd } from '@/features/scheduling/utils/proposalValidation.js';

const weekdays = [1, 2, 3, 4, 5, 6, 0];
const supportedLevels = new Set(['N5', 'N4', 'N3', 'N2']);
const weekdayLabels = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const invitationLabels = {
  Pending: 'Chờ Giáo viên phản hồi', Accepted: 'Đã nhận lớp', Declined: 'Đã từ chối',
  Cancelled: 'Đã hủy', ChangeRequested: 'Yêu cầu đổi lịch', Replaced: 'Đã thay thế',
};
const jlptRank = (code) => ({ N5: 1, N4: 2, N3: 3, N2: 4, N1: 5 })[String(code || '').toUpperCase()] || 0;

function makeSessions(firstDate, startTime, endTime, selectedDays, durationWeeks) {
  const weeks = Number(durationWeeks);
  const minutes = (Number(endTime.slice(0, 2)) * 60 + Number(endTime.slice(3, 5)))
    - (Number(startTime.slice(0, 2)) * 60 + Number(startTime.slice(3, 5)));
  if (!firstDate || !startTime || !endTime || !selectedDays.length || !Number.isInteger(weeks)
    || weeks < 1 || weeks > 52 || minutes < 30 || minutes > 360
    || weeks * selectedDays.length > 500) return [];
  const day = new Date(`${firstDate}T00:00:00Z`);
  if (Number.isNaN(day.getTime())) return [];
  const sessions = [];
  for (let offset = 0; offset < weeks * 7; offset += 1) {
    if (selectedDays.includes(day.getUTCDay())) {
      const localDate = day.toISOString().slice(0, 10);
      const start = new Date(`${localDate}T${startTime}:00+07:00`);
      const end = new Date(`${localDate}T${endTime}:00+07:00`);
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return [];
      sessions.push({
        startsAtUtc: start.toISOString(),
        endsAtUtc: end.toISOString(),
      });
    }
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return sessions;
}

function CreateSectionHeading({ icon: Icon, title, description, step }) {
  const { tr } = useLocale();
  return <div className="flex items-start gap-3">
    <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-rp-input border border-rp-brand-border bg-rp-brand-tint text-rp-brand-strong">
      <Icon className="h-5 w-5" />
    </span>
    <div className="min-w-0 flex-1">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-base font-bold text-rp-text">{tr(title)}</h2>
        <span className="text-xs font-semibold tabular-nums text-rp-text-muted">{step}</span>
      </div>
      <p className="mt-0.5 text-sm text-rp-text-muted">{tr(description)}</p>
    </div>
  </div>;
}

export default function AdminCohortInvitationControls({ onRefresh, busy: parentBusy, standalone = false }) {
  const { tr, trf } = useLocale();
  const [createOpen, setCreateOpen] = useState(false);
  const [offersOpen, setOffersOpen] = useState(false);
  const [levels, setLevels] = useState([]);
  const [offers, setOffers] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [name, setName] = useState('');
  const [level, setLevel] = useState('');
  const [capacity, setCapacity] = useState('');
  const [price, setPrice] = useState('');
  const [durationWeeks, setDurationWeeks] = useState('');
  const [firstDate, setFirstDate] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [selectedDays, setSelectedDays] = useState([]);
  const [candidates, setCandidates] = useState(null);
  const [excludedMentors, setExcludedMentors] = useState([]);
  const [mentorId, setMentorId] = useState('');
  const [reassign, setReassign] = useState(null);
  const [reason, setReason] = useState('');
  const [reassignCandidates, setReassignCandidates] = useState([]);
  const [reassignMentorId, setReassignMentorId] = useState('');
  const [pending, setPending] = useState(false);
  const [loadingLevels, setLoadingLevels] = useState(false);
  const [loadingOffers, setLoadingOffers] = useState(false);
  const createKeyRef = useRef(null);
  const reassignKeyRef = useRef(null);
  const zipStatusQuery = useQuery({
    queryKey: ['admin-level-preparation-zips'],
    queryFn: listLevelPreparationZips,
    enabled: standalone || createOpen,
    staleTime: 30_000,
  });
  const hasLevelZip = zipStatusQuery.data?.some((item) => item.level === level && item.hasZip) === true;

  const sessions = useMemo(
    () => makeSessions(firstDate, startTime, endTime, selectedDays, durationWeeks),
    [firstDate, startTime, endTime, selectedDays, durationWeeks],
  );
  const ready = name.trim().length >= 3 && level && Number.isInteger(Number(capacity))
    && Number(capacity) >= 1 && Number(capacity) <= 50 && Number.isInteger(Number(price))
    && Number(price) >= 1 && Number(price) <= 2147483647
    && sessions.length === selectedDays.length * Number(durationWeeks) && mentorId && hasLevelZip;
  const selectedMentorName = candidates?.find((item) => String(item.mentorId) === String(mentorId))?.name;
  const latestOfferIds = useMemo(() => {
    const seen = new Set();
    return new Set(offers.filter((offer) => {
      if (seen.has(offer.cohortId)) return false;
      seen.add(offer.cohortId);
      return true;
    }).map((offer) => offer.id));
  }, [offers]);

  const invalidateSelection = () => { setCandidates(null); setExcludedMentors([]); setMentorId(''); createKeyRef.current = null; };
  const refreshOffers = async () => setOffers(await getCohortMentorInvitations());

  const loadLevels = useCallback(async () => {
    setLoadError('');
    setLoadingLevels(true);
    try {
      setLevels((await courseGet('/catalog') || []).filter((item) => supportedLevels.has(item.code)));
    } catch (error) { setLoadError(error.message); }
    finally { setLoadingLevels(false); }
  }, []);

  useEffect(() => {
    if (!standalone) return undefined;
    const initialLoad = window.setTimeout(loadLevels, 0);
    return () => window.clearTimeout(initialLoad);
  }, [standalone, loadLevels]);

  const openCreate = async () => {
    setCreateOpen(true);
    await loadLevels();
  };

  const openOffers = async () => {
    setOffersOpen(true);
    setLoadError('');
    setLoadingOffers(true);
    try { await refreshOffers(); } catch (error) { setLoadError(error.message); }
    finally { setLoadingOffers(false); }
  };

  const findCandidates = async () => {
    if (!level || sessions.length === 0) return;
    setPending(true);
    setLoadError('');
    setExcludedMentors([]);
    try {
      const [candidateResult, mentorsResult] = await Promise.allSettled([
        getAdminCohortMentorCandidates({ level, sessions }),
        getAdminMentors(),
      ]);
      if (candidateResult.status === 'rejected') throw candidateResult.reason;
      const rows = candidateResult.value;
      setCandidates(rows);
      setMentorId('');
      const eligibleIds = new Set(rows.map((item) => Number(item.mentorId)));
      const allMentors = mentorsResult.status === 'fulfilled' ? unwrapApiList(mentorsResult.value) : [];
      setExcludedMentors(allMentors.filter((mentor) => mentor.isActive !== false && !eligibleIds.has(Number(mentor.id)))
        .sort((a, b) => new Date(b.createdDate || 0) - new Date(a.createdDate || 0))
        .map((mentor) => ({
          ...mentor,
          reason: mentor.verificationStatus !== 'Approved'
            ? tr('Hồ sơ chưa được phê duyệt.')
            : Math.max(jlptRank(mentor.jlptLevel), ...(mentor.teachingLevels || []).map(jlptRank)) < jlptRank(level)
              ? trf('Chưa đủ cấp độ để dạy lớp {0}.', { 0: level })
              : tr('Trùng lịch dạy hoặc thiếu thời gian nghỉ giữa các buổi.'),
        })));
    } catch (error) { setLoadError(error.message); }
    finally { setPending(false); }
  };

  const submitCreate = async () => {
    if (!ready || !candidates) return;
    createKeyRef.current ||= crypto.randomUUID();
    setPending(true);
    let created = false;
    try {
      await createAdminCohort({ name: name.trim(), level, mentorId: Number(mentorId),
        capacity: Number(capacity), price: Number(price), courseDurationWeeks: Number(durationWeeks),
        sessions, idempotencyKey: createKeyRef.current });
      createKeyRef.current = null;
      setCreateOpen(false);
      setName('');
      invalidateSelection();
      notify.success(tr('Đã tạo lớp và gửi lời mời cho Giáo viên.'));
      created = true;
    } catch (error) { notify.apiError(error, tr('Chưa tạo được lớp học')); }
    finally { setPending(false); }
    if (created) {
      try { await onRefresh?.(); } catch { /* The class was saved; the parent can refresh later. */ }
    }
  };

  const beginReassign = async (offer) => {
    setReassign(offer);
    setReason('');
    setReassignMentorId('');
    setReassignCandidates([]);
    reassignKeyRef.current = null;
    setPending(true);
    try {
      const declinedIds = new Set(offers.filter((item) => item.cohortId === offer.cohortId
        && item.status === 'Declined').map((item) => item.mentorId));
      const rows = await getAdminCohortMentorCandidates({ level: offer.level,
        sessions: offer.sessions.map((item) => ({ startsAtUtc: item.startsAtUtc, endsAtUtc: item.endsAtUtc })) });
      setReassignCandidates(rows.filter((item) => !declinedIds.has(item.mentorId)));
    } catch (error) { notify.apiError(error, tr('Chưa tải được Giáo viên phù hợp')); }
    finally { setPending(false); }
  };

  const submitReassign = async () => {
    if (!reassign || !reassignMentorId || reason.trim().length < 10) return;
    reassignKeyRef.current ||= crypto.randomUUID();
    setPending(true);
    let invited = false;
    try {
      await inviteCohortMentor(reassign.cohortId, { mentorId: Number(reassignMentorId),
        reason: reason.trim(), idempotencyKey: reassignKeyRef.current,
        expectedCohortRevision: reassign.cohortRevision });
      reassignKeyRef.current = null;
      setReassign(null);
      notify.success(tr('Đã gửi lời mời cho Giáo viên mới.'));
      invited = true;
    } catch (error) { notify.apiError(error, tr('Chưa gửi được lời mời')); }
    finally { setPending(false); }
    if (invited) {
      try { await refreshOffers(); await onRefresh?.(); }
      catch { setLoadError(tr('Chưa làm mới được danh sách lời mời.')); }
    }
  };

  const cancelOffer = async (offer) => {
    const confirmed = await confirmAction({
      title: tr('Hủy lời mời dạy lớp'),
      description: tr('Giáo viên sẽ không thể nhận lời mời này. Bạn có thể chọn Giáo viên khác sau khi hủy.'),
      confirmLabel: tr('Hủy lời mời'),
      cancelLabel: tr('Quay lại'),
      tone: 'danger',
    });
    if (!confirmed) return;
    setPending(true);
    let cancelled = false;
    try {
      await cancelCohortMentorInvitation(offer.id);
      notify.success(tr('Đã hủy lời mời.'));
      cancelled = true;
    } catch (error) { notify.apiError(error, tr('Chưa hủy được lời mời')); }
    finally { setPending(false); }
    if (cancelled) {
      try { await refreshOffers(); await onRefresh?.(); }
      catch { setLoadError(tr('Chưa làm mới được danh sách lời mời.')); }
    }
  };

  const createForm = (
      <div className="space-y-6">
        {loadError && <Banner tone="danger">{loadError}</Banner>}
        {loadingLevels && <SakuraLoader variant="section" context="cohort" />}
        {!loadingLevels && !loadError && levels.length === 0 &&
          <Banner tone="warning">{tr('Chưa có cấp độ đang hoạt động.')}</Banner>}
        <section className="space-y-4">
          <CreateSectionHeading icon={BookOpen} title="Thông tin lớp" description="Đặt tên, cấp độ, sĩ số và học phí cho lớp." step="01" />
          <Field label={tr('Tên lớp')} required>
            <Input value={name} maxLength={200} onChange={(event) => { setName(event.target.value); createKeyRef.current = null; }} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={tr('Cấp độ lớp')} required>
              <CustomSelect value={level} onChange={(value) => { setLevel(value); invalidateSelection(); }}
                options={levels.map((item) => ({ value: item.code, label: item.code }))} />
            </Field>
          <Field label={tr('Sĩ số tối đa')} required>
            <Input type="number" min="1" max="50" value={capacity}
              onChange={(event) => { setCapacity(event.target.value); invalidateSelection(); }} />
          </Field>
          </div>
          <Field label={tr('Học phí mỗi học viên (VND)')} required>
            <Input type="number" min="1" step="1" value={price}
              onChange={(event) => { setPrice(event.target.value); createKeyRef.current = null; }} />
          </Field>
        </section>
        <section className="space-y-4 border-t border-rp-line pt-6">
          <CreateSectionHeading icon={CalendarDays} title="Lịch học" description="Chọn số tuần, ngày học và một khung giờ áp dụng cho mọi ngày đã chọn." step="02" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={tr('Số tuần học')} required>
              <Input type="number" min="1" max="52" value={durationWeeks}
                onChange={(event) => { setDurationWeeks(event.target.value); invalidateSelection(); }} />
            </Field>
            <Field label={tr('Ngày bắt đầu lịch học')} required>
              <DatePicker value={firstDate} onChange={(value) => { setFirstDate(value); invalidateSelection(); }} />
            </Field>
          </div>
          <Field label={tr('Ngày học hằng tuần')} required>
            <div className="grid grid-cols-4 gap-2 rounded-rp-input border border-rp-line bg-rp-bg-2 p-3 sm:grid-cols-7">
              {weekdays.map((day) => <Checkbox key={day} label={weekdayLabels[day]}
                checked={selectedDays.includes(day)} onChange={(event) => {
                  setSelectedDays((current) => event.target.checked ? [...current, day] : current.filter((item) => item !== day));
                  invalidateSelection();
                }} />)}
            </div>
          </Field>
          <div className="space-y-2">
            <p className="text-sm font-semibold text-rp-text">{tr('Giờ học cố định cho mọi ngày đã chọn')}</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={tr('Giờ bắt đầu')} required>
                <TimeInput value={startTime} onChange={(event) => { setStartTime(event.target.value); invalidateSelection(); }} />
              </Field>
              <Field label={tr('Giờ kết thúc')} required>
                <TimeInput value={endTime} onChange={(event) => { setEndTime(event.target.value); invalidateSelection(); }} />
              </Field>
            </div>
            {startTime && endTime && sessions.length === 0 &&
              <p className="text-xs text-rp-text-muted">{tr('Giờ kết thúc phải sau giờ bắt đầu trong cùng ngày; mỗi buổi dài 30–360 phút.')}</p>}
          </div>
          {sessions.length > 0 && <div className="space-y-2 rounded-rp-input border border-rp-line bg-rp-bg-2 p-3 text-sm text-rp-text">
            <p className="font-semibold">{trf('{0} buổi học · Mỗi ngày {1}–{2}',
              { 0: sessions.length, 1: startTime, 2: endTime })}</p>
            <p className="text-rp-text-muted">{trf('Từ ngày {0} đến ngày {1}',
              { 0: formatDate(sessions[0].startsAtUtc), 1: formatDate(sessions.at(-1).startsAtUtc) })}</p>
            <p className="font-semibold">{tr('Lịch học tuần đầu')}</p>
            <ul className="grid gap-1 sm:grid-cols-2">
              {sessions.slice(0, selectedDays.length).map((session) => <li key={session.startsAtUtc} className="tabular-nums">
                {formatVnSlotWindow(session.startsAtUtc, session.endsAtUtc)}
              </li>)}
            </ul>
          </div>}
        </section>
        <section className="space-y-4 border-t border-rp-line pt-6">
          <CreateSectionHeading icon={UsersRound} title="Giáo viên phụ trách" description="Tìm Giáo viên phù hợp với toàn bộ lịch học trước khi gửi lời mời." step="03" />
          <Button variant="outline" onClick={findCandidates} loading={pending} disabled={pending || !level || sessions.length === 0}>
            {tr('Tìm Giáo viên phù hợp')}
          </Button>
          {candidates && <Field label={tr('Giáo viên phụ trách')} required>
            <CustomSelect value={mentorId} onChange={(value) => { setMentorId(value); createKeyRef.current = null; }}
              options={candidates.map((item) => ({ value: String(item.mentorId), label: item.name }))} />
          </Field>}
          {candidates?.length === 0 && <Banner tone="warning">{tr('Chưa có Giáo viên phù hợp với toàn bộ lịch học.')}</Banner>}
          {excludedMentors.length > 0 && <div className="space-y-3 rounded-rp-input border border-rp-line bg-rp-bg-2 p-3 text-sm">
            <p className="font-semibold text-rp-text">{trf('{0} Giáo viên chưa thể chọn', { 0: excludedMentors.length })}</p>
            <ul className="space-y-1 text-rp-text-2">
              {excludedMentors.slice(0, 8).map((mentor) => <li key={mentor.id}>
                <span className="font-medium text-rp-text">{mentor.fullName || mentor.email}</span>: {mentor.reason}
              </li>)}
            </ul>
            {excludedMentors.length > 8 && <p className="text-rp-text-muted">{trf('Còn {0} Giáo viên khác.', { 0: excludedMentors.length - 8 })}</p>}
            <p className="text-rp-text-muted">{tr('Giáo viên mới cần nộp hồ sơ, được phê duyệt và có cấp độ giảng dạy phù hợp trước khi nhận lớp.')}</p>
            <div className="flex flex-wrap gap-2">
              <Button as={Link} to="/admin/mentor-verifications/" size="sm" variant="outline">{tr('Xét duyệt hồ sơ')}</Button>
              <Button as={Link} to="/admin/mentor-qualifications/" size="sm" variant="outline">{tr('Phân quyền JLPT')}</Button>
            </div>
          </div>}
        </section>
        <section className="space-y-3 border-t border-rp-line pt-6">
          <CreateSectionHeading icon={FileArchive} title="Tài liệu chuẩn bị" description="ZIP được tự động lấy theo cấp độ lớp học." step="04" />
          <p className="text-sm text-rp-text-2">{level
            ? trf('Lớp cấp {0} sẽ dùng ZIP tài liệu mới nhất của cấp độ này.', { 0: level })
            : tr('Chọn cấp độ để hệ thống tự lấy ZIP tài liệu.')}</p>
          {level && zipStatusQuery.isSuccess && !hasLevelZip && <Banner tone="warning">
            {trf('Chưa có ZIP cho cấp {0}. Hãy tải lên trước khi tạo lớp.', { 0: level })}
          </Banner>}
          {zipStatusQuery.isError && <Banner tone="danger">
            {tr('Chưa kiểm tra được ZIP theo cấp độ. Hãy thử làm mới.')}
          </Banner>}
          <Button as={Link} to="/admin/level-preparation-zips/" size="sm" variant="outline">
            {tr('Quản lý ZIP theo cấp độ')}
          </Button>
          <p className="text-xs text-rp-text-muted">{tr('ZIP được lưu riêng tư trên Supabase. Học viên đã ghi danh sẽ nhận liên kết tải ngắn hạn.')}</p>
        </section>
      </div>
  );

  return <>
    {standalone ? (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-rp-text-muted">{tr('Thiết lập thông tin lớp và xem trước lịch học trước khi gửi lời mời.')}</p>
          <Button size="sm" variant="outline" icon={Mail} onClick={openOffers} disabled={parentBusy}>
            {tr('Lời mời Giáo viên')}
          </Button>
        </div>
        <div className="grid items-start gap-4 xl:grid-cols-3">
          <Card className="space-y-6 xl:col-span-2">
            {createForm}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rp-line pt-5">
              <p className="text-xs text-rp-text-muted">{tr('Giáo viên sẽ nhận lời mời và quyết định có nhận lớp hay không.')}</p>
              <Button onClick={submitCreate} loading={pending} disabled={pending || !ready}>
                {tr('Tạo lớp và gửi lời mời')}
              </Button>
            </div>
          </Card>
          <Card className="space-y-4 xl:sticky xl:top-20">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rp-line pb-3">
              <h2 className="text-base font-bold text-rp-text">{tr('Xem trước lớp học')}</h2>
              <Badge tone={ready ? 'success' : 'neutral'} size="sm" icon={false}>
                {ready ? tr('Sẵn sàng tạo lớp') : tr('Đang thiết lập')}
              </Badge>
            </div>
            <p className="break-words text-sm font-semibold text-rp-text">{name.trim() || tr('Tên lớp chưa được nhập')}</p>
            <dl className="space-y-3 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-rp-text-muted">{tr('Cấp độ lớp')}</dt><dd className="font-semibold text-rp-text">{level || '—'}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-rp-text-muted">{tr('Số tuần học')}</dt><dd className="font-semibold tabular-nums text-rp-text">{durationWeeks || '—'}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-rp-text-muted">{tr('Ngày học hằng tuần')}</dt><dd className="text-right font-semibold text-rp-text">{selectedDays.length ? weekdays.filter((day) => selectedDays.includes(day)).map((day) => weekdayLabels[day]).join(', ') : '—'}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-rp-text-muted">{tr('Giờ học mỗi buổi')}</dt><dd className="font-semibold tabular-nums text-rp-text">{startTime && endTime ? `${startTime}–${endTime}` : '—'}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-rp-text-muted">{tr('Tổng số buổi học')}</dt><dd className="font-semibold tabular-nums text-rp-text">{sessions.length || '—'}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-rp-text-muted">{tr('Học phí mỗi học viên (VND)')}</dt><dd className="text-right font-semibold tabular-nums text-rp-text">{formatTuitionVnd(price)}</dd></div>
              <div className="flex justify-between gap-3 border-t border-rp-line pt-3"><dt className="text-rp-text-muted">{tr('Giáo viên phụ trách')}</dt><dd className="max-w-[55%] text-right font-semibold text-rp-text">{selectedMentorName || '—'}</dd></div>
            </dl>
          </Card>
        </div>
      </div>
    ) : <>
      <Button size="sm" icon={CalendarPlus} onClick={openCreate} disabled={parentBusy}>{tr('Tạo lớp nhóm')}</Button>
      <Button size="sm" variant="outline" icon={Mail} onClick={openOffers} disabled={parentBusy}>{tr('Lời mời Giáo viên')}</Button>
      <Drawer open={createOpen} onClose={() => !pending && setCreateOpen(false)}
        title={tr('Tạo lớp nhóm')} subtitle={tr('Chọn lịch học và Giáo viên phụ trách')} size="lg"
        footer={<>
          <Button variant="secondary" onClick={() => setCreateOpen(false)} disabled={pending}>{tr('Hủy')}</Button>
           <Button onClick={submitCreate} disabled={pending || !ready}>
             {tr('Tạo lớp và gửi lời mời')}
           </Button>
        </>}
      >
        {createForm}
      </Drawer>
    </>}

    <Drawer open={offersOpen} onClose={() => !pending && setOffersOpen(false)}
      title={tr('Lời mời Giáo viên')} size="lg">
      <div className="space-y-4">
        {loadError && <Banner tone="danger">{loadError}</Banner>}
        {loadingOffers && <SakuraLoader variant="section" context="cohort" />}
        {!loadingOffers && <Button size="sm" variant="outline" onClick={openOffers} disabled={pending}>{tr('Làm mới')}</Button>}
        {!loadingOffers && offers.length === 0 && <p className="text-sm text-rp-text-muted">{tr('Chưa có lời mời nào.')}</p>}
        {offers.map((offer) => <div key={offer.id} className="rounded-xl border border-rp-line p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong>{offer.cohortName}</strong>
            <span className="text-sm text-rp-text-muted">{tr(invitationLabels[offer.status] || offer.status)}</span>
          </div>
          <p className="mt-1 text-sm text-rp-text-muted">{offer.mentorName} · {offer.sessions.length} {tr('buổi')}</p>
          {offer.declineReason && <p className="mt-2 text-sm">{tr('Lý do từ chối')}: {offer.declineReason}</p>}
          {latestOfferIds.has(offer.id) && offer.status === 'Pending' &&
            <Button className="mt-3" size="sm" variant="outline" onClick={() => cancelOffer(offer)} disabled={pending}>
              {tr('Hủy lời mời')}
            </Button>}
          {latestOfferIds.has(offer.id) && offer.cohortStatus === 'Draft'
            && ['Declined', 'Cancelled'].includes(offer.status) &&
            <Button className="mt-3" size="sm" variant="outline" onClick={() => beginReassign(offer)} disabled={pending}>
              {tr('Chọn Giáo viên khác')}
            </Button>}
          {reassign?.id === offer.id && <div className="mt-4 space-y-3 border-t border-rp-line pt-3">
            <Field label={tr('Giáo viên mới')} required>
              <CustomSelect value={reassignMentorId} onChange={(value) => { setReassignMentorId(value); reassignKeyRef.current = null; }}
                options={reassignCandidates.map((item) => ({ value: String(item.mentorId), label: item.name }))} />
            </Field>
            {reassignCandidates.length === 0 && !pending &&
              <Banner tone="warning">{tr('Chưa có Giáo viên phù hợp với toàn bộ lịch học.')}</Banner>}
            <Field label={tr('Lý do phân công')} required>
              <Textarea value={reason} minLength={10} maxLength={1000} rows={3}
                onChange={(event) => { setReason(event.target.value); reassignKeyRef.current = null; }} />
            </Field>
            <Button onClick={submitReassign} disabled={pending || !reassignMentorId || reason.trim().length < 10}>
              {tr('Gửi lời mời')}
            </Button>
          </div>}
        </div>)}
      </div>
    </Drawer>
  </>;
}
