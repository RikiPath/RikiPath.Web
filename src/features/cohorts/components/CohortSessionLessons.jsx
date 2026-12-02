import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Check, Search } from 'lucide-react';
import { Button, Input } from '@/components/ui';
import { describeApiError } from '@/api/apiErrors.js';
import { getCohortSessionLessons, prepareCohortSessionLessons } from '@/features/cohorts/api/cohortApi.js';
import { useLocale } from '@/locales/locale.js';

function LessonContent({ lesson, dark, tr, trf }) {
  const groups = [
    { key: 'kanji', label: tr('Kanji'), items: lesson.kanji || [], name: (item) => item.character,
      detail: (item) => item.meaning, extra: (item) => [item.sinoVietnamese, item.onYomi, item.kunYomi].filter(Boolean).join(' · ') },
    { key: 'vocabulary', label: tr('Từ vựng'), items: lesson.vocabulary || [], name: (item) => item.word,
      detail: (item) => [item.reading, item.meaning].filter(Boolean).join(' · '),
      extra: (item) => [item.exampleSentence, item.exampleSentenceMeaning].filter(Boolean).join(' — ') },
    { key: 'grammar', label: tr('Ngữ pháp'), items: lesson.grammar || [], name: (item) => item.title,
      detail: (item) => item.structure,
      extra: (item) => [item.usageNotes, item.exampleSentence, item.exampleSentenceMeaning].filter(Boolean).join(' · ') },
  ];
  return (
    <article className={dark ? 'rounded-xl border border-white/10 bg-white/5 p-3' : 'rounded-xl border border-rp-line bg-rp-surface p-3.5'}>
      <h4 className={dark ? 'text-sm font-semibold text-white' : 'text-sm font-semibold text-rp-text'}>{lesson.title}</h4>
      {lesson.description && <p className={dark ? 'mt-1 text-xs text-white/70' : 'mt-1 text-xs text-rp-text-2'}>{lesson.description}</p>}
      {lesson.learningObjectives && (
        <p className={dark ? 'mt-2 text-xs text-white/80' : 'mt-2 text-xs text-rp-text-2'}>
          <span className="font-semibold">{tr('Mục tiêu học tập')}: </span>{lesson.learningObjectives}
        </p>
      )}
      <div className="mt-3 space-y-2">
        {groups.map((group) => (
          <details key={group.key} className={dark ? 'rounded-lg border border-white/10 p-2' : 'rounded-lg border border-rp-line p-2'}>
            <summary className="cursor-pointer text-xs font-semibold">
              {trf('{0} ({1})', { 0: group.label, 1: group.items.length })}
            </summary>
            {group.items.length ? (
              <ul className="mt-2 space-y-1.5 pl-4 text-xs">
                {group.items.map((item) => (
                  <li key={item.id}>
                    <strong>{group.name(item)}</strong>{group.detail(item) ? ` · ${group.detail(item)}` : ''}
                    {group.extra(item) && <span className="mt-0.5 block opacity-75">{group.extra(item)}</span>}
                  </li>
                ))}
              </ul>
            ) : <p className="mt-2 text-xs opacity-70">{tr('Chưa có nội dung trong mục này.')}</p>}
          </details>
        ))}
      </div>
    </article>
  );
}

export default function CohortSessionLessons({ cohortId, sessionId, mentor = false, dark = false }) {
  const { tr, trf } = useLocale();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState(null);
  const [searchDraft, setSearchDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const [saved, setSaved] = useState('');
  const queryKey = ['cohort-session-lessons', cohortId, sessionId];
  const sessionKey = `${cohortId}:${sessionId}`;
  const query = useQuery({
    queryKey,
    queryFn: () => getCohortSessionLessons(cohortId, sessionId),
    enabled: Boolean(cohortId && sessionId),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    retry: false,
  });
  const suggestions = useMemo(() => query.data?.suggestedLessons || [], [query.data]);
  const search = searchDraft?.key === sessionKey ? searchDraft.text : '';
  const filtered = useMemo(() => suggestions.filter((lesson) =>
    `${lesson.title} ${lesson.topic || ''} ${lesson.languageSkill || ''}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())),
  [suggestions, search]);
  const recommended = suggestions[Number(query.data?.sessionNumber || 0) - 1]?.id;
  const savedIds = (query.data?.selectedLessons || []).map((lesson) => lesson.id);
  const planKey = `${cohortId}:${sessionId}:${savedIds.join(',')}`;
  const selectedIds = draft?.key === planKey ? draft.ids : savedIds;
  const dirty = selectedIds.join(',') !== savedIds.join(',');

  const toggle = (id) => {
    setSaved('');
    setSaveError(null);
    setDraft({ key: planKey, ids: selectedIds.includes(id)
      ? selectedIds.filter((item) => item !== id)
      : selectedIds.length < 10 ? [...selectedIds, id] : selectedIds });
  };
  const save = async () => {
    if (!selectedIds.length || saving) return;
    setSaving(true);
    setSaveError(null);
    setSaved('');
    try {
      const result = await prepareCohortSessionLessons(cohortId, sessionId, selectedIds);
      queryClient.setQueryData(queryKey, result);
      setDraft(null);
      setSaved(`${cohortId}:${sessionId}:${selectedIds.join(',')}`);
    } catch (error) {
      setSaveError({ key: planKey, message: describeApiError(error) || tr('Không thể lưu bài học. Vui lòng thử lại.') });
    } finally {
      setSaving(false);
    }
  };

  if (!cohortId || !sessionId) return null;
  const muted = dark ? 'text-white/65' : 'text-rp-text-2';
  return (
    <section className={dark ? 'space-y-3 text-white' : 'space-y-3 text-rp-text'} aria-label={tr('Bài học của buổi học')}>
      <div className="flex items-center gap-2">
        <BookOpen aria-hidden="true" className={dark ? 'h-4 w-4 text-rp-brand-soft' : 'h-4 w-4 text-rp-brand'} />
        <h3 className="text-sm font-bold">{tr('Bài học của buổi học')}</h3>
      </div>
      {query.isPending && <p role="status" className={`text-xs ${muted}`}>{tr('Đang tải bài học…')}</p>}
      {query.isError && (
        <div role="alert" className="space-y-2">
          <p className="text-xs text-rp-danger">{describeApiError(query.error, tr('Không thể tải bài học.'))}</p>
          <Button size="sm" variant="secondary" onClick={() => query.refetch()}>{tr('Thử lại')}</Button>
        </div>
      )}
      {query.data && (
        <>
          {mentor && query.data.canEdit && (
            <div className="space-y-2.5">
              <p className={`text-xs ${muted}`}>{trf('Chọn bài phù hợp với level {0} trước khi vào phòng học.', { 0: query.data.level })}</p>
              <Input value={search} onChange={(event) => setSearchDraft({ key: sessionKey, text: event.target.value })}
                placeholder={tr('Tìm bài học theo tên hoặc chủ đề')} icon={Search} aria-label={tr('Tìm bài học')} />
              <div className="space-y-1.5">
                {filtered.slice(0, 30).map((lesson) => {
                  const checked = selectedIds.includes(lesson.id);
                  return (
                    <button key={lesson.id} type="button" aria-pressed={checked} onClick={() => toggle(lesson.id)}
                      className="rp-focus flex w-full items-start gap-2 rounded-xl border border-rp-line bg-rp-surface p-2.5 text-left hover:border-rp-brand-border">
                      <span className={checked ? 'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded bg-rp-brand text-white' : 'mt-0.5 h-5 w-5 shrink-0 rounded border border-rp-line'}>
                        {checked && <Check aria-hidden="true" className="h-3.5 w-3.5" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-semibold text-rp-text">{lesson.title}{recommended === lesson.id ? ` · ${tr('Đề xuất cho buổi này')}` : ''}</span>
                        <span className="mt-0.5 block text-xs text-rp-text-2">{lesson.topic || lesson.languageSkill} · {trf('{0} phút', { 0: lesson.estimatedMinutes })} · {trf('{0} Kanji', { 0: lesson.kanjiCount })} · {trf('{0} từ vựng', { 0: lesson.vocabularyCount })} · {trf('{0} ngữ pháp', { 0: lesson.grammarCount })}</span>
                      </span>
                    </button>
                  );
                })}
                {filtered.length > 30 && <p className={`text-xs ${muted}`}>{tr('Nhập thêm tên bài để thu hẹp danh sách.')}</p>}
                {!filtered.length && <p className={`text-xs ${muted}`}>{tr('Không tìm thấy bài học phù hợp.')}</p>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="primary" onClick={save} loading={saving}
                  disabled={(!dirty && query.data.isPrepared) || !selectedIds.length}>
                  {trf('Lưu {0} bài học', { 0: selectedIds.length })}
                </Button>
                {saved === planKey && <span role="status" className="text-xs text-rp-success">{tr('Đã lưu bài học cho buổi này.')}</span>}
              </div>
              {saveError?.key === planKey && <p role="alert" className="text-xs text-rp-danger">{saveError.message}</p>}
            </div>
          )}
          {query.data.selectedLessons?.length ? (
            <div className="space-y-2">
              <p className={`text-xs font-semibold ${muted}`}>{tr('Nội dung đã chọn')}</p>
              {query.data.selectedLessons.map((lesson) => <LessonContent key={lesson.id} lesson={lesson} dark={dark} tr={tr} trf={trf} />)}
            </div>
          ) : (
            <p className={`text-xs ${muted}`}>
              {mentor ? tr('Chưa chọn bài học cho buổi này.') : tr('Bài học sẽ hiển thị khi Giáo viên bắt đầu buổi học.')}
            </p>
          )}
        </>
      )}
    </section>
  );
}
