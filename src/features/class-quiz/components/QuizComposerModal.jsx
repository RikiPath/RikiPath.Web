import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, PenLine, Plus, RefreshCw, Shuffle, Trash2 } from 'lucide-react';
import {
  Badge,
  Banner,
  Button,
  Checkbox,
  Collapsible,
  CustomSelect,
  DatePicker,
  Field,
  Input,
  Modal,
  NumberInput,
  OverlayCard,
  OverlayCardHeader,
  Radio,
  RichQuestionText,
  SegmentedControl,
  Textarea,
  TimeInput,
  UserAvatar,
  cx,
  notify,
  useUnsavedGuard,
} from '@/components/ui';
import { AdminIconAction } from '@/features/admin/components/AdminPrimitives.jsx';
import { useLocale } from '@/locales/locale.js';
import { formatSkillLabel } from '@/features/cohorts/utils/skillLabels.js';
import { formatJlptLevel } from '@/utils/jlptLevel.js';
import { toVnDateKey } from '@/features/scheduling/utils/calendarGeometry.js';
import { competencyKeys } from '@/features/competency/competencyApi.js';
import { classQuizKeys, createClassQuiz, getMentorQuizzes, getQuizBank } from '../classQuizApi.js';
import { QUIZ_SKILLS, draftSkillCounts, structureOf, validateCustomQuestion } from '../classQuizModel.js';

function toIsoWithVnOffset(dateKey, timeClock) {
  if (!dateKey || !/^\d{2}:\d{2}$/.test(timeClock || '')) return null;
  const parsed = new Date(`${dateKey}T${timeClock}:00+07:00`);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

/** True when the chosen VN date + time is not at least `bufferMs` after now (past or too soon). */
function isDueTooEarly(dateKey, timeClock, bufferMs = 0) {
  const iso = toIsoWithVnOffset(dateKey, timeClock);
  return Boolean(iso) && new Date(iso).getTime() <= Date.now() + bufferMs;
}

const EMPTY_CUSTOM = { skillCode: 'vocabulary', content: '', options: ['', '', '', ''], correctIndex: 0, explanation: '', passageText: '', audioUrl: '' };

function shuffled(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Mentor "Giao bài kiểm tra": level comes from the class; questions from the allowed bank (filtered to the
 * class level) and/or authored here (kept with this quiz only). Preview shows every answer before publishing.
 */
export default function QuizComposerModal({ open, onClose, cohortId, cohortName, learners = [] }) {
  const { tr, trf } = useLocale();
  const queryClient = useQueryClient();
  const [step, setStep] = useState('setup');
  const [title, setTitle] = useState('');
  const [minutes, setMinutes] = useState(30);
  const [dueDate, setDueDate] = useState('');
  const [dueTime, setDueTime] = useState('23:59');
  const [scope, setScope] = useState('all');
  const [selectedLearners, setSelectedLearners] = useState([]);
  const [skill, setSkill] = useState('vocabulary');
  const [items, setItems] = useState([]); // { key, source: 'bank'|'custom', skillCode, question?, custom? }
  const [autoCount, setAutoCount] = useState(5);
  const [composing, setComposing] = useState(false);
  const [custom, setCustom] = useState(EMPTY_CUSTOM);
  const [comparableWith, setComparableWith] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const bankQuery = useQuery({ queryKey: classQuizKeys.bank(cohortId), queryFn: () => getQuizBank(cohortId), enabled: open && Boolean(cohortId) });
  const previousQuery = useQuery({ queryKey: classQuizKeys.mentorList(cohortId), queryFn: () => getMentorQuizzes(cohortId), enabled: open && Boolean(cohortId) });
  const bank = useMemo(() => bankQuery.data?.questions || [], [bankQuery.data]);
  const levelCode = bankQuery.data?.levelCode || '';
  const usedIds = useMemo(() => new Set(items.filter((i) => i.source === 'bank').map((i) => i.question.questionId)), [items]);
  const bankForSkill = useMemo(() => bank.filter((q) => q.skillCode === skill), [bank, skill]);
  const counts = useMemo(() => draftSkillCounts(items), [items]);
  const structure = structureOf(counts);
  const comparableOptions = useMemo(
    () => (previousQuery.data || []).filter((q) => (q.structureKey || '').split('|')[1] === structure),
    [previousQuery.data, structure],
  );
  const learnerOptions = useMemo(() => learners.filter((l) => l?.learnerId), [learners]);
  const dirty = Boolean(open && (title.trim() || items.length || dueDate));
  const { confirmLeave } = useUnsavedGuard(dirty, {
    title: 'Bỏ bài kiểm tra đang soạn?',
    description: 'Bài kiểm tra chưa được giao sẽ không được lưu lại.',
    confirmLabel: 'Bỏ bài kiểm tra',
  });

  const reset = () => {
    setStep('setup'); setTitle(''); setMinutes(30); setDueDate(''); setDueTime('23:59'); setScope('all');
    setSelectedLearners([]); setSkill('vocabulary'); setItems([]); setAutoCount(5); setComposing(false);
    setCustom(EMPTY_CUSTOM); setComparableWith(''); setError('');
  };
  const requestClose = async () => {
    if (busy) return;
    if (dirty && !(await confirmLeave())) return;
    reset();
    onClose?.();
  };

  const toggleBank = (q) => setItems((cur) => (usedIds.has(q.questionId)
    ? cur.filter((i) => !(i.source === 'bank' && i.question.questionId === q.questionId))
    : [...cur, { key: `b${q.questionId}`, source: 'bank', skillCode: q.skillCode, question: q }]));

  const autoPick = () => {
    const free = shuffled(bankForSkill.filter((q) => !usedIds.has(q.questionId)));
    const take = free.slice(0, Math.max(0, Number(autoCount) || 0));
    if (take.length === 0) return;
    setItems((cur) => [...cur, ...take.map((q) => ({ key: `b${q.questionId}`, source: 'bank', skillCode: q.skillCode, question: q }))]);
  };

  const replaceItem = (item) => {
    const free = shuffled(bank.filter((q) => q.skillCode === item.skillCode && !usedIds.has(q.questionId)));
    if (!free.length) return;
    setItems((cur) => cur.map((i) => (i.key === item.key ? { key: `b${free[0].questionId}`, source: 'bank', skillCode: free[0].skillCode, question: free[0] } : i)));
  };

  const addCustom = () => {
    const problem = validateCustomQuestion(custom);
    if (problem) return setError(problem);
    setError('');
    setItems((cur) => [...cur, { key: `c${Date.now()}`, source: 'custom', skillCode: custom.skillCode, custom: { ...custom, options: custom.options.map((o) => o.trim()).filter(Boolean) } }]);
    setCustom({ ...EMPTY_CUSTOM, skillCode: custom.skillCode });
    setComposing(false);
  };

  const goPreview = () => {
    if (!title.trim()) return setError('Nhập tên bài kiểm tra.');
    if (!(Number(minutes) >= 1 && Number(minutes) <= 240)) return setError('Thời gian làm bài từ 1 đến 240 phút.');
    const iso = toIsoWithVnOffset(dueDate, dueTime);
    if (!iso || new Date(iso).getTime() <= Date.now() + 5 * 60_000) return setError('Hạn làm bài phải sau thời điểm hiện tại ít nhất 5 phút.');
    if (scope === 'selected' && selectedLearners.length === 0) return setError('Chọn ít nhất một học viên nhận bài.');
    if (items.length === 0) return setError('Bài kiểm tra cần ít nhất 1 câu hỏi.');
    setError('');
    setStep('preview');
  };

  const publish = async () => {
    setBusy(true);
    setError('');
    try {
      await createClassQuiz(cohortId, {
        title: title.trim(),
        timeLimitMinutes: Number(minutes),
        dueAtUtc: toIsoWithVnOffset(dueDate, dueTime),
        learnerIds: scope === 'selected' ? selectedLearners : [],
        comparableWithQuizId: comparableWith ? Number(comparableWith) : null,
        items: items.map((i) => (i.source === 'bank'
          ? { bankQuestionId: i.question.questionId }
          : {
            skillCode: i.custom.skillCode,
            content: i.custom.content.trim(),
            options: i.custom.options,
            correctOptionIndex: i.custom.correctIndex,
            explanation: i.custom.explanation?.trim() || null,
            passageText: i.custom.passageText?.trim() || null,
            audioUrl: i.custom.audioUrl?.trim() || null,
          })),
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: classQuizKeys.all }),
        queryClient.invalidateQueries({ queryKey: competencyKeys.all }),
      ]);
      notify.success(tr('Đã giao bài kiểm tra.'), '', { key: 'class-quiz-create' });
      reset();
      onClose?.();
    } catch (err) {
      setError(err?.message || 'Chưa giao được bài kiểm tra.');
    } finally {
      setBusy(false);
    }
  };

  const questionBody = (item) => {
    const q = item.source === 'bank' ? item.question : item.custom;
    const options = item.source === 'bank' ? q.options.map((o) => ({ text: o.content, correct: o.isCorrect })) : q.options.map((o, i) => ({ text: o, correct: i === q.correctIndex }));
    return (
      <div className="min-w-0 space-y-1.5">
        {q.passageText && <p className="line-clamp-3 whitespace-pre-wrap rounded-lg bg-rp-bg-2/60 px-2.5 py-1.5 text-[12.5px] text-rp-text-2" lang="ja">{q.passageText}</p>}
        {(q.audioUrl) && <audio controls preload="none" src={q.audioUrl} className="h-8 w-full max-w-xs" />}
        <div className="text-[13.5px] font-medium text-rp-text" lang="ja"><RichQuestionText text={q.content} /></div>
        <ul className="flex flex-wrap gap-1.5">
          {options.map((o, i) => (
            <li key={i} className={cx('rounded-lg border px-2 py-0.5 text-[12.5px]', o.correct ? 'border-rp-success-line bg-rp-success-bg font-semibold text-rp-success' : 'border-rp-line text-rp-text-2')} lang="ja">
              {o.correct && <CheckCircle2 className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />}
              <RichQuestionText text={o.text} />
            </li>
          ))}
        </ul>
      </div>
    );
  };

  return (
    <Modal
      open={open}
      onClose={requestClose}
      size="xl"
      title={step === 'setup' ? 'Giao bài kiểm tra' : 'Xem trước đề'}
      description={[cohortName, levelCode ? formatJlptLevel(levelCode) : null].filter(Boolean).join(' · ')}
      footer={step === 'setup' ? (
        <>
          <Button variant="secondary" onClick={requestClose} disabled={busy}>{tr('Hủy')}</Button>
          <Button variant="primary" onClick={goPreview} disabled={busy}>{trf('Xem trước đề ({0} câu)', { 0: items.length })}</Button>
        </>
      ) : (
        <>
          <Button variant="secondary" onClick={() => setStep('setup')} disabled={busy}>{tr('Quay lại chỉnh sửa')}</Button>
          <Button variant="primary" onClick={publish} loading={busy} disabled={busy || items.length === 0}>{tr('Giao bài kiểm tra')}</Button>
        </>
      )}
    >
      <div className="space-y-4">
        {error && <Banner tone="danger">{tr(error)}</Banner>}

        {step === 'setup' ? (
          <>
            <OverlayCard className="space-y-4">
              <OverlayCardHeader title="Thông tin bài kiểm tra" />
              <Field label="Tên bài kiểm tra" required>
                {({ id }) => <Input id={id} value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />}
              </Field>
              <div className="grid gap-4 sm:grid-cols-[176px_minmax(0,1fr)_minmax(0,1fr)]">
                <Field label="Thời gian (phút)" required>
                  {({ id }) => <NumberInput id={id} value={minutes} min={1} max={240} fullWidth onChange={(v) => setMinutes(typeof v === 'object' ? v?.target?.value : v)} />}
                </Field>
                <Field label="Ngày hạn làm bài" required>
                  {({ id }) => <DatePicker id={id} value={dueDate} onChange={setDueDate} min={toVnDateKey(new Date())} placeholder={tr('Chọn ngày')} aria-label={tr('Ngày hạn làm bài')} fullWidth />}
                </Field>
                <Field label="Giờ hạn" required error={isDueTooEarly(dueDate, dueTime, 5 * 60_000) ? 'Chọn giờ sau hiện tại ít nhất 5 phút.' : undefined}>
                  {({ id }) => <TimeInput id={id} value={dueTime} step={900} onChange={(e) => setDueTime(e.target.value)} aria-label={tr('Giờ hạn làm bài')} />}
                </Field>
              </div>
              <div className="space-y-2">
                <p className="text-[13px] font-semibold text-rp-text">{tr('Đối tượng nhận bài')}</p>
                <div className="flex flex-wrap gap-x-5 gap-y-2" role="radiogroup" aria-label={tr('Đối tượng nhận bài')}>
                  <Radio name="quiz-scope" checked={scope === 'all'} onChange={() => setScope('all')} label="Toàn bộ lớp" />
                  <Radio name="quiz-scope" checked={scope === 'selected'} disabled={!learnerOptions.length} onChange={() => setScope('selected')} label="Học viên được chọn" />
                </div>
                <Collapsible open={scope === 'selected'}>
                  <div className="rp-overlay-inset mt-1 grid gap-2 p-3 sm:grid-cols-2">
                    {learnerOptions.map((l) => (
                      <Checkbox
                        key={l.learnerId}
                        checked={selectedLearners.includes(l.learnerId)}
                        onChange={() => setSelectedLearners((cur) => (cur.includes(l.learnerId) ? cur.filter((x) => x !== l.learnerId) : [...cur, l.learnerId]))}
                        label={(
                          <span className="inline-flex items-center gap-2">
                            <UserAvatar src={l.learnerAvatarUrl} name={l.learnerName} size={22} />
                            {l.learnerName || tr('Học viên')}
                          </span>
                        )}
                      />
                    ))}
                  </div>
                </Collapsible>
              </div>
            </OverlayCard>

            <OverlayCard className="space-y-3">
              <OverlayCardHeader title="Nội dung kiểm tra" />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <SegmentedControl
                  size="sm"
                  value={skill}
                  onChange={setSkill}
                  label={tr('Kỹ năng')}
                  options={QUIZ_SKILLS.map((s) => {
                    const c = counts.find((x) => x.skillCode === s)?.questionCount;
                    return { value: s, label: `${formatSkillLabel(s, tr)}${c ? ` (${c})` : ''}` };
                  })}
                />
                <Button variant="outline" size="sm" icon={PenLine} onClick={() => { setCustom({ ...EMPTY_CUSTOM, skillCode: skill }); setComposing((v) => !v); }}>
                  {tr('Soạn câu hỏi')}
                </Button>
              </div>

              <Collapsible open={composing}>
                <div className="rp-overlay-inset space-y-3 p-3">
                  <Field label="Nội dung câu hỏi" required>
                    {({ id }) => <Textarea id={id} rows={2} lang="ja" value={custom.content} onChange={(e) => setCustom({ ...custom, content: e.target.value })} />}
                  </Field>
                  {custom.skillCode === 'reading' && (
                    <Field label="Đoạn văn">
                      {({ id }) => <Textarea id={id} rows={3} lang="ja" value={custom.passageText} onChange={(e) => setCustom({ ...custom, passageText: e.target.value })} />}
                    </Field>
                  )}
                  {custom.skillCode === 'listening' && (
                    <Field label="Đường dẫn audio" required>
                      {({ id }) => <Input id={id} value={custom.audioUrl} placeholder="https://" onChange={(e) => setCustom({ ...custom, audioUrl: e.target.value })} />}
                    </Field>
                  )}
                  <div className="space-y-2" role="radiogroup" aria-label={tr('Đáp án đúng')}>
                    <p className="text-[12.5px] font-semibold text-rp-text-2">{tr('Phương án (chọn đáp án đúng)')}</p>
                    {custom.options.map((o, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <Radio name="quiz-custom-correct" checked={custom.correctIndex === i} onChange={() => setCustom({ ...custom, correctIndex: i })} aria-label={trf('Đáp án {0}', { 0: i + 1 })} />
                        <Input value={o} lang="ja" aria-label={trf('Phương án {0}', { 0: i + 1 })} onChange={(e) => setCustom({ ...custom, options: custom.options.map((x, j) => (j === i ? e.target.value : x)) })} />
                      </div>
                    ))}
                  </div>
                  <Field label="Giải thích (không bắt buộc)">
                    {({ id }) => <Input id={id} value={custom.explanation} onChange={(e) => setCustom({ ...custom, explanation: e.target.value })} />}
                  </Field>
                  <div className="flex justify-end gap-2">
                    <Button variant="ghost" size="sm" onClick={() => setComposing(false)}>{tr('Hủy')}</Button>
                    <Button variant="primary" size="sm" icon={Plus} onClick={addCustom}>{tr('Thêm câu hỏi')}</Button>
                  </div>
                </div>
              </Collapsible>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-rp-text-2">
                <span>{trf('Kho câu hỏi {0} · {1}: {2} câu khả dụng', { 0: formatJlptLevel(levelCode), 1: formatSkillLabel(skill, tr), 2: bankForSkill.length })}</span>
                {bankForSkill.length > 0 && (
                  <span className="inline-flex items-center gap-2">
                    <span className="w-20"><NumberInput value={autoCount} min={1} max={bankForSkill.length} onChange={(v) => setAutoCount(typeof v === 'object' ? v?.target?.value : v)} aria-label={tr('Số câu tự chọn')} /></span>
                    <Button variant="outline" size="sm" icon={Shuffle} onClick={autoPick}>{tr('Tự chọn')}</Button>
                  </span>
                )}
              </div>
              {bankQuery.isLoading ? null : bankForSkill.length === 0 ? (
                <p className="rounded-rp-card bg-rp-bg-2/50 px-3 py-2.5 text-[13px] text-rp-text-muted">{tr('Kho chưa có câu hỏi được phép dùng cho kỹ năng này. Hãy soạn câu hỏi.')}</p>
              ) : (
                <ul className="max-h-[300px] divide-y divide-rp-line/60 overflow-y-auto rounded-rp-card border border-rp-line">
                  {bankForSkill.map((q) => (
                    <li key={q.questionId} className="flex items-start gap-3 px-3 py-2.5">
                      <Checkbox checked={usedIds.has(q.questionId)} onChange={() => toggleBank(q)} aria-label={tr('Chọn câu hỏi')} />
                      {questionBody({ source: 'bank', question: q })}
                    </li>
                  ))}
                </ul>
              )}
            </OverlayCard>
          </>
        ) : (
          <>
            <OverlayCard className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-[13px] text-rp-text-2">
                <strong className="text-rp-text">{title}</strong>
                <span>· {trf('{0} câu · {1} phút', { 0: items.length, 1: minutes })}</span>
                {counts.map((c) => <Badge key={c.skillCode} tone="neutral" size="sm" icon={false}>{`${formatSkillLabel(c.skillCode, tr)} ${c.questionCount}`}</Badge>)}
              </div>
              <Field label="So sánh tiến bộ với bài kiểm tra tương đương">
                {({ id }) => (
                  <CustomSelect
                    id={id}
                    value={comparableWith}
                    onChange={(v) => setComparableWith(typeof v === 'object' ? v?.target?.value : v)}
                    options={[{ value: '', label: tr('Không so sánh (bài kiểm tra độc lập)') }, ...comparableOptions.map((q) => ({ value: String(q.quizId), label: q.title }))]}
                  />
                )}
              </Field>
            </OverlayCard>
            <ol className="space-y-2">
              {items.map((item, index) => (
                <li key={item.key} className="flex items-start gap-3 rounded-rp-card border border-rp-line bg-rp-surface p-3">
                  <span className="mt-0.5 w-7 shrink-0 text-[12.5px] font-semibold tabular-nums text-rp-text-muted">{index + 1}.</span>
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-[11.5px] font-semibold text-rp-text-muted">
                      {formatSkillLabel(item.skillCode, tr)} · {tr(item.source === 'bank' ? 'Kho câu hỏi' : 'Giáo viên soạn')}
                    </p>
                    {questionBody(item)}
                  </div>
                  <div className="flex shrink-0 items-center">
                    {item.source === 'bank' && (
                      <AdminIconAction icon={RefreshCw} kind="edit" tooltip={tr('Thay câu khác')} onClick={() => replaceItem(item)} />
                    )}
                    <AdminIconAction icon={Trash2} kind="delete" tone="danger" tooltip={tr('Xóa câu hỏi')} onClick={() => setItems((cur) => cur.filter((i) => i.key !== item.key))} />
                  </div>
                </li>
              ))}
            </ol>
          </>
        )}
      </div>
    </Modal>
  );
}
