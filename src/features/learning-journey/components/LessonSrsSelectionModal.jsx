import { useId, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { Badge, Button, Checkbox, Modal, cx, notify } from '@/components/ui';
import { getLessonSrsSuggestions } from '@/features/srs/api/reviewApi.js';
import { invalidateSrsAndCalendarCaches } from '@/features/srs/utils/srsCacheSync.js';
import { suggestionToCandidate, syncLessonSrsCards } from '../utils/lessonSrsSync.js';
import { useLocale } from '@/locales/locale.js';

function CandidateRow({ item, checked, onToggle, priority }) {
  const { tr } = useLocale();
  const enrolledLabel = priority ? 'Đã có trong SRS · Ôn lại sớm' : 'Đã có trong SRS';
  return (
    <li>
      <div
        role="presentation"
        onClick={() => onToggle(item.key)}
        className={cx(
          'flex cursor-pointer items-start gap-3 rounded-rp-input border px-3.5 py-3 transition-colors duration-150',
          checked
            ? 'border-rp-brand-border bg-rp-brand-tint'
            : 'border-rp-line bg-rp-surface hover:border-rp-brand-border/70 hover:bg-rp-brand-tint/40',
        )}
      >
        <span className="pt-0.5" onClick={(event) => event.stopPropagation()} role="presentation">
          <Checkbox
            checked={checked}
            onChange={() => onToggle(item.key)}
            aria-label={item.front}
          />
        </span>
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="break-words text-sm font-bold text-rp-text">
            <span lang="ja" className="rp-jp">{item.front}</span>
            {item.reading && (
              <span lang="ja" className="rp-jp ml-2 text-xs font-semibold text-rp-brand-strong">{item.reading}</span>
            )}
          </p>
          {item.meaning && <p className="break-words text-xs text-rp-text-2">{item.meaning}</p>}
          {(item.reason || item.alreadyEnrolled) && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {item.reason && <Badge tone="warning" size="sm" icon={false}>{tr(item.reason)}</Badge>}
              {item.alreadyEnrolled && <Badge tone="info" size="sm" icon={false}>{tr(enrolledLabel)}</Badge>}
            </div>
          )}
        </div>
      </div>
    </li>
  );
}

/**
 * End-of-lesson opt-in picker: "Chọn thẻ đưa vào Ôn tập SRS".
 * - Group 1 (pre-ticked): what the learner marked "Chưa nhớ" or answered wrong in this lesson.
 * - Group 2 (collapsed, unticked): the rest of the lesson knowledge from the srs-suggestions endpoint.
 * Only ticked rows are sent, in one batch; the Backend never duplicates a card (an existing one is re-prioritised).
 * "Bỏ qua" closes without adding anything. Desktop: centered `max-w-lg`; mobile: the Modal's bottom sheet.
 */
export default function LessonSrsSelectionModal({
  open,
  onClose,
  lessonId,
  priorityItems = [],
  onSaved,
}) {
  const { tr, trf } = useLocale();
  const queryClient = useQueryClient();
  const othersId = useId();
  const [selected, setSelected] = useState(() => new Set(priorityItems.map((item) => item.key)));
  const [othersOpen, setOthersOpen] = useState(false);

  // Re-seed the selection every time the picker opens (pre-tick the priority group again).
  const [prevOpen, setPrevOpen] = useState(open);
  if (prevOpen !== open) {
    setPrevOpen(open);
    if (open) {
      setSelected(new Set(priorityItems.map((item) => item.key)));
      setOthersOpen(false);
    }
  }

  const suggestionsQuery = useQuery({
    queryKey: ['lesson-srs-suggestions', lessonId],
    queryFn: () => getLessonSrsSuggestions(lessonId),
    enabled: open && Boolean(lessonId),
    staleTime: 30_000,
    retry: false,
  });

  const { priority, others } = useMemo(() => {
    const suggestions = (suggestionsQuery.data ?? []).map(suggestionToCandidate).filter(Boolean);
    const byKey = new Map(suggestions.map((item) => [item.key, item]));
    const priorityKeys = new Set(priorityItems.map((item) => item.key));
    return {
      priority: priorityItems.map((item) => ({ ...item, alreadyEnrolled: Boolean(byKey.get(item.key)?.alreadyEnrolled) })),
      others: suggestions.filter((item) => !priorityKeys.has(item.key)),
    };
  }, [priorityItems, suggestionsQuery.data]);

  const allItems = useMemo(() => [...priority, ...others], [priority, others]);
  const selectedItems = allItems.filter((item) => selected.has(item.key));
  const selectedCount = selectedItems.length;
  const totalCount = allItems.length;

  const toggle = (key) => setSelected((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });
  const selectAll = () => {
    setSelected(new Set(allItems.map((item) => item.key)));
    if (others.length > 0) setOthersOpen(true);
  };
  const clearAll = () => setSelected(new Set());

  const save = useMutation({
    mutationFn: (cards) => syncLessonSrsCards(cards),
    onSuccess: async (_outcome, cards) => {
      notify.success(trf('Đã lưu {0} thẻ vào Ôn tập SRS', { 0: cards.length }), '', { key: `lesson-srs-pick-${lessonId}` });
      await Promise.all([
        invalidateSrsAndCalendarCaches(queryClient),
        queryClient.invalidateQueries({ queryKey: ['lesson-srs-suggestions', lessonId] }),
      ]);
      onSaved?.(cards.length);
      onClose?.();
    },
    onError: (err) => notify.apiError(err, tr('Chưa lưu được thẻ vào Ôn tập SRS'), { key: `lesson-srs-pick-err-${lessonId}` }),
  });

  const handlePrimary = () => {
    if (selectedCount === 0) {
      onClose?.();
      return;
    }
    save.mutate(selectedItems.map((item) => item.card));
  };

  return (
    <Modal
      open={open}
      onClose={save.isPending ? undefined : onClose}
      dismissible={!save.isPending}
      size="md"
      variant="list"
      title="Chọn thẻ đưa vào Ôn tập SRS"
      description="Gợi ý các nội dung bạn vừa nhầm hoặc chưa nhớ trong bài. Hãy tick chọn những thẻ bạn muốn hệ thống nhắc ôn lại."
      footer={(
        <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="ghost" size="md" onClick={onClose} disabled={save.isPending} className="w-full sm:w-auto">
            {tr('Bỏ qua')}
          </Button>
          <Button type="button" variant="primary" size="md" loading={save.isPending} onClick={handlePrimary} className="w-full sm:w-auto">
            {selectedCount > 0 ? trf('Thêm {0} thẻ vào Ôn tập', { 0: selectedCount }) : tr('Đóng')}
          </Button>
        </div>
      )}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1">
            <Button type="button" variant="ghost" size="sm" onClick={selectAll} disabled={totalCount === 0}>
              {tr('Chọn tất cả')}
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={clearAll} disabled={selectedCount === 0}>
              {tr('Bỏ chọn tất cả')}
            </Button>
          </div>
          <span className="text-xs font-semibold tabular-nums text-rp-text-muted" aria-live="polite">
            {trf('Đã chọn {0}/{1}', { 0: selectedCount, 1: totalCount })}
          </span>
        </div>

        {priority.length > 0 && (
          <section className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-rp-brand-strong">{tr('Đề xuất nên ôn')}</h3>
            <ul className="space-y-2">
              {priority.map((item) => (
                <CandidateRow key={item.key} item={item} priority checked={selected.has(item.key)} onToggle={toggle} />
              ))}
            </ul>
          </section>
        )}

        {others.length > 0 && (
          <section className="space-y-2">
            <button
              type="button"
              aria-expanded={othersOpen}
              aria-controls={othersId}
              onClick={() => setOthersOpen((prev) => !prev)}
              className="rp-focus inline-flex items-center gap-1.5 rounded-lg px-1 py-0.5 text-sm font-semibold text-rp-text-2 hover:text-rp-brand-strong"
            >
              <span>{trf('Xem thêm {0} mục khác trong bài', { 0: others.length })}</span>
              <ChevronDown
                aria-hidden="true"
                className={cx('h-4 w-4 transition-transform duration-200 motion-reduce:transition-none', othersOpen && 'rotate-180')}
              />
            </button>
            <div
              id={othersId}
              inert={!othersOpen || undefined}
              className={cx(
                'grid transition-[grid-template-rows,opacity] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
                othersOpen ? 'grid-rows-[1fr] opacity-100' : 'pointer-events-none grid-rows-[0fr] opacity-0',
              )}
            >
              <ul className="min-h-0 space-y-2 overflow-hidden">
                {others.map((item) => (
                  <CandidateRow key={item.key} item={item} checked={selected.has(item.key)} onToggle={toggle} />
                ))}
              </ul>
            </div>
          </section>
        )}

        {priority.length === 0 && others.length === 0 && !suggestionsQuery.isLoading && (
          <p className="text-sm text-rp-text-muted">{tr('Bài học này chưa có nội dung để thêm vào Ôn tập SRS.')}</p>
        )}
      </div>
    </Modal>
  );
}
