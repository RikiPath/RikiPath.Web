import { useState } from 'react';
import {
  CalendarCheck2,
  CalendarClock,
  CalendarOff,
  Check,
  Info,
  Laptop,
  PhoneCall,
} from 'lucide-react';
import { Badge, Input, cx } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import JlptExamDatePicker from '@/features/auth/components/JlptExamDatePicker.jsx';
import {
  KANKEN_PUBLIC_SESSIONS,
  addDaysIso,
  diffDaysIso,
  findKankenPublicSession,
  formatIsoDateVn,
  normalizeCertificateKind,
} from '@/features/auth/components/certificateExamSchedules.js';

const FLEXIBLE_PRESETS = [
  { days: 30, label: '1 tháng nữa' },
  { days: 60, label: '2 tháng nữa' },
  { days: 90, label: '3 tháng nữa' },
  { days: 180, label: '6 tháng nữa' },
];

function UnspecifiedOptionCard({ active, disabled, onSelect, tr }) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={active}
      onClick={onSelect}
      className={cx(
        'rp-focus flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition-all duration-150',
        active
          ? 'border-rp-brand bg-rp-brand-tint text-rp-brand-strong shadow-rp-xs'
          : 'border-rp-line bg-white text-rp-text-2 hover:border-rp-brand-border hover:bg-rp-brand-tint/45',
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        <span
          className={cx(
            'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors',
            active ? 'bg-rp-brand-pressed text-white shadow-xs' : 'border border-rp-line bg-rp-bg-2 text-rp-text-muted',
          )}
        >
          <CalendarOff className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-rp-text">
            {tr('Chưa xác định ngày thi (Để sau)')}
          </p>
          <p className="text-[12px] text-rp-text-muted">
            {tr('Bạn vẫn có thể tạo kế hoạch học ngay và cập nhật ngày thi bất cứ lúc nào.')}
          </p>
        </div>
      </div>
      <span
        aria-hidden="true"
        className={cx(
          'flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors',
          active
            ? 'rp-onboarding-check-pop bg-rp-brand-pressed text-white'
            : 'border border-[#DCD1D6] bg-white',
        )}
      >
        {active && <Check className="h-3.5 w-3.5" strokeWidth={2.6} />}
      </span>
    </button>
  );
}

function KankenExamDatePicker({ value, today, disabled, onChange }) {
  const { tr, trf } = useLocale();
  const matchedPublic = findKankenPublicSession(value);
  const [cbtExpanded, setCbtExpanded] = useState(() => Boolean(value && !matchedPublic));
  const tomorrow = addDaysIso(today, 1);

  const sessions = KANKEN_PUBLIC_SESSIONS.map((s) => {
    const isFuture = s.date > today;
    const daysLeft = isFuture ? diffDaysIso(today, s.date) : null;
    return { ...s, isFuture, daysLeft, formattedDate: formatIsoDateVn(s.date) };
  });

  function handleSelectPublic(session) {
    if (!session.isFuture || disabled) return;
    setCbtExpanded(false);
    onChange(value === session.date ? '' : session.date);
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2.5 rounded-2xl border border-rp-line bg-rp-bg-2 px-3.5 py-3 text-[12.5px] leading-5 text-rp-text-2">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-rp-brand-strong" aria-hidden="true" />
        <div>
          <p className="m-0 font-semibold text-rp-text">
            {tr('Kanken (日本漢字能力検定) — Cố định 3 đợt thi giấy công khai/năm (公開会場)')}
          </p>
          <p className="mt-0.5 m-0 text-[12px] text-rp-text-muted">
            {tr('Chọn 1 trong các kỳ thi giấy công khai bên dưới, hoặc chọn hình thức thi máy tính CBT linh hoạt quanh năm.')}
          </p>
        </div>
      </div>

      {/* Mode switcher: Paper public vs CBT */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={disabled}
            onClick={() => setCbtExpanded(false)}
            className={cx(
              'rp-focus inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors',
              !cbtExpanded
                ? 'border-rp-brand-border bg-rp-brand-tint text-rp-brand-strong'
                : 'border-rp-line bg-white text-rp-text-2 hover:border-rp-brand-border/60',
            )}
          >
            <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
            {tr('Thi giấy công khai (3 đợt/năm)')}
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => setCbtExpanded(true)}
            className={cx(
              'rp-focus inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors',
              cbtExpanded
                ? 'border-rp-brand-border bg-rp-brand-tint text-rp-brand-strong'
                : 'border-rp-line bg-white text-rp-text-2 hover:border-rp-brand-border/60',
            )}
          >
            <Laptop className="h-3.5 w-3.5" aria-hidden="true" />
            {tr('Thi máy tính CBT (linh hoạt)')}
          </button>
        </div>
        {value && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange('')}
            className="rp-underline rp-focus rounded text-xs font-semibold text-rp-brand-strong disabled:opacity-50"
          >
            {tr('Xóa ngày thi')}
          </button>
        )}
      </div>

      {!cbtExpanded ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {sessions.map((session) => {
            const isSelected = session.isFuture && value === session.date;
            return (
              <button
                key={session.id}
                type="button"
                disabled={disabled || !session.isFuture}
                aria-pressed={isSelected}
                onClick={() => handleSelectPublic(session)}
                className={cx(
                  'rp-focus flex flex-col justify-between rounded-2xl border p-4 text-left transition-all duration-150',
                  !session.isFuture
                    ? 'cursor-not-allowed border-rp-line/70 bg-rp-bg-2/70 opacity-60'
                    : isSelected
                      ? 'border-rp-brand bg-rp-brand-tint shadow-rp-xs'
                      : 'border-rp-line bg-white hover:-translate-y-0.5 hover:border-rp-brand-border hover:bg-rp-brand-tint/45',
                )}
              >
                <div className="flex w-full items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5">
                    <span
                      className={cx(
                        'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors',
                        isSelected
                          ? 'bg-rp-brand-pressed text-white shadow-xs'
                          : session.isFuture
                            ? 'bg-rp-brand-soft text-rp-brand-strong'
                            : 'bg-rp-muted-strong text-rp-text-muted',
                      )}
                    >
                      {isSelected ? <CalendarCheck2 className="h-5 w-5" /> : <CalendarClock className="h-5 w-5" />}
                    </span>
                    <div>
                      <p className="m-0 text-[14.5px] font-semibold text-rp-text">{tr(session.label)}</p>
                      <p className="mt-0.5 m-0 text-[11.5px] leading-4 text-rp-text-muted">
                        {tr(session.registrationNote)}
                      </p>
                    </div>
                  </div>

                  <span
                    aria-hidden="true"
                    className={cx(
                      'flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors',
                      isSelected
                        ? 'rp-onboarding-check-pop bg-rp-brand-pressed text-white'
                        : 'border border-[#DCD1D6] bg-white',
                    )}
                  >
                    {isSelected && <Check className="h-3.5 w-3.5" strokeWidth={2.6} />}
                  </span>
                </div>

                <div className="mt-3.5 flex w-full items-center justify-between border-t border-rp-line/70 pt-2.5 text-[12px]">
                  <span className={cx('font-medium', isSelected ? 'text-rp-brand-strong' : 'text-rp-text-2')}>
                    {trf('{0} · {1}', { 0: tr(session.weekdayLabel), 1: session.formattedDate })}
                  </span>
                  {session.isFuture && session.daysLeft != null ? (
                    <span className="rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-semibold text-rp-brand-strong ring-1 ring-rp-brand-border/60">
                      {trf('Còn {0} ngày', { 0: session.daysLeft })}
                    </span>
                  ) : (
                    <span className="rounded-full bg-rp-muted px-2 py-0.5 text-[11px] font-medium text-rp-text-muted">
                      {tr('Đã qua')}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="space-y-3 rounded-2xl border border-rp-line bg-white p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="info" size="sm" icon={false}>{tr('Kanken CBT')}</Badge>
            <span className="text-[12.5px] text-rp-text-2">
              {tr('Thi máy tính CBT tổ chức linh hoạt quanh năm cho một số cấp độ nhất định.')}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {FLEXIBLE_PRESETS.map((preset) => {
              const target = addDaysIso(today, preset.days);
              const active = value === target;
              return (
                <button
                  key={preset.days}
                  type="button"
                  disabled={disabled}
                  onClick={() => onChange(active ? '' : target)}
                  className={cx(
                    'rp-focus rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors',
                    active
                      ? 'border-rp-brand bg-rp-brand-tint text-rp-brand-strong'
                      : 'border-rp-line bg-rp-bg-2 text-rp-text-2 hover:border-rp-brand-border',
                  )}
                >
                  {tr(preset.label)} ({formatIsoDateVn(target)})
                </button>
              );
            })}
          </div>
          <div className="space-y-1.5">
            <label htmlFor="kanken-cbt-date" className="block text-[12.5px] font-semibold text-rp-text">
              {tr('Hoặc chọn ngày thi CBT cụ thể')}
            </label>
            <Input
              id="kanken-cbt-date"
              type="date"
              min={tomorrow}
              disabled={disabled}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              className="max-w-xs"
            />
          </div>
        </div>
      )}

      <UnspecifiedOptionCard
        active={!value}
        disabled={disabled}
        onSelect={() => onChange('')}
        tr={tr}
      />
    </div>
  );
}

function JsstExamDatePicker({ value, today, disabled, onChange }) {
  const { tr, trf } = useLocale();
  const tomorrow = addDaysIso(today, 1);
  const daysLeft = value && value > today ? diffDaysIso(today, value) : null;

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2.5 rounded-2xl border border-rp-line bg-rp-bg-2 px-3.5 py-3 text-[12.5px] leading-5 text-rp-text-2">
        <PhoneCall className="mt-0.5 h-4 w-4 shrink-0 text-rp-brand-strong" aria-hidden="true" />
        <div>
          <p className="m-0 font-semibold text-rp-text">
            {tr('JSST — Không có ngày thi tập trung cố định toàn quốc')}
          </p>
          <p className="mt-0.5 m-0 text-[12px] text-rp-text-muted">
            {tr('Vì JSST là bài thi nói qua điện thoại / hệ thống ghi âm tự động, bạn chủ động đặt lịch và chọn ngày/giờ thi phù hợp quanh năm tùy theo khung giờ trống của đơn vị khảo thí.')}
          </p>
        </div>
      </div>

      <div className="space-y-3 rounded-2xl border border-rp-line bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="m-0 text-[13px] font-semibold text-rp-text">
            {tr('Chọn mốc ngày dự kiến thi JSST')}
            <span className="ml-1.5 font-normal text-rp-text-muted">{tr('(không bắt buộc)')}</span>
          </p>
          {value && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => onChange('')}
              className="rp-underline rp-focus rounded text-xs font-semibold text-rp-brand-strong disabled:opacity-50"
            >
              {tr('Xóa ngày thi')}
            </button>
          )}
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2">
          {FLEXIBLE_PRESETS.map((preset) => {
            const target = addDaysIso(today, preset.days);
            const active = value === target;
            return (
              <button
                key={preset.days}
                type="button"
                disabled={disabled}
                aria-pressed={active}
                onClick={() => onChange(active ? '' : target)}
                className={cx(
                  'rp-focus flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition-colors',
                  active
                    ? 'border-rp-brand bg-rp-brand-tint text-rp-brand-strong shadow-rp-xs'
                    : 'border-rp-line bg-rp-bg-2/50 text-rp-text hover:border-rp-brand-border hover:bg-rp-brand-tint/40',
                )}
              >
                <div>
                  <p className="m-0 text-[13px] font-semibold">{tr(preset.label)}</p>
                  <p className="m-0 text-[11.5px] text-rp-text-muted">{formatIsoDateVn(target)}</p>
                </div>
                <span
                  aria-hidden="true"
                  className={cx(
                    'flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors',
                    active ? 'bg-rp-brand-pressed text-white' : 'border border-[#DCD1D6] bg-white',
                  )}
                >
                  {active && <Check className="h-3.5 w-3.5" strokeWidth={2.6} />}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-end justify-between gap-3 border-t border-rp-line/70 pt-3">
          <div className="space-y-1.5">
            <label htmlFor="jsst-exam-date" className="block text-[12.5px] font-semibold text-rp-text">
              {tr('Hoặc chọn ngày cụ thể bạn dự định đặt lịch thi')}
            </label>
            <Input
              id="jsst-exam-date"
              type="date"
              min={tomorrow}
              disabled={disabled}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              className="max-w-xs"
            />
          </div>
          {daysLeft != null && (
            <Badge tone="brand" size="sm" icon={false}>
              {trf('Còn {0} ngày · {1}', { 0: daysLeft, 1: formatIsoDateVn(value) })}
            </Badge>
          )}
        </div>
      </div>

      <UnspecifiedOptionCard
        active={!value}
        disabled={disabled}
        onSelect={() => onChange('')}
        tr={tr}
      />
    </div>
  );
}

export default function CertificateExamDatePicker({
  certificateTypeName,
  value,
  today,
  disabled = false,
  onChange,
}) {
  const { tr } = useLocale();
  const kind = normalizeCertificateKind(certificateTypeName);

  if (kind === 'JLPT') {
    return (
      <JlptExamDatePicker
        value={value}
        today={today}
        disabled={disabled}
        onChange={onChange}
      />
    );
  }

  if (kind === 'KANKEN') {
    return (
      <KankenExamDatePicker
        value={value}
        today={today}
        disabled={disabled}
        onChange={onChange}
      />
    );
  }

  if (kind === 'JSST') {
    return (
      <JsstExamDatePicker
        value={value}
        today={today}
        disabled={disabled}
        onChange={onChange}
      />
    );
  }

  const tomorrow = addDaysIso(today, 1);
  return (
    <div className="space-y-3 rounded-2xl border border-rp-line bg-rp-bg-2 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor="target-exam-date" className="text-[13px] font-semibold text-rp-text">
          {tr('Ngày dự định thi (không bắt buộc)')}
        </label>
        {value && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange('')}
            className="rp-underline text-xs font-semibold text-rp-brand-strong"
          >
            {tr('Xóa ngày thi')}
          </button>
        )}
      </div>
      <Input
        id="target-exam-date"
        type="date"
        min={tomorrow}
        disabled={disabled}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="max-w-xs"
      />
    </div>
  );
}
