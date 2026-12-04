import { useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, BookOpenText, Mic, PenLine } from 'lucide-react';

import { Button, Card, EmptyState, ErrorState, PageContainer, SakuraLoader, SearchInput } from '@/components/ui';
import { IllustratedPageHeader } from '@/features/learner-ui';
import { getTopicLessons, searchLearningTopics } from '@/features/lessons/api/lessonApi.js';
import { LearnerShell } from '@/layouts';
import { useLocale } from '@/locales/locale.js';

function ResourceGroup({ title, items, renderItem }) {
  const { tr } = useLocale();
  return (
    <section className="min-w-0">
      <h4 className="mb-2 text-sm font-semibold text-rp-text">{tr(title)} ({items.length})</h4>
      {items.length ? (
        <ul className="space-y-2">
          {items.map((item) => (
            <li key={item.id} className="rounded-xl border border-rp-line bg-rp-bg-2 px-3 py-2 text-sm leading-6">
              {renderItem(item)}
            </li>
          ))}
        </ul>
      ) : <p className="text-xs text-rp-text-muted">{tr('Bài học này chưa có nội dung ở mục này.')}</p>}
    </section>
  );
}

export default function TopicLearningPage() {
  const { tr, trf } = useLocale();
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const practice = params.get('practice') === 'writing' ? 'writing' : 'speaking';
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [topicPage, setTopicPage] = useState(1);
  const [selectedTopicId, setSelectedTopicId] = useState(null);
  const [lessonPage, setLessonPage] = useState(1);
  const [selectedLessonId, setSelectedLessonId] = useState(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(search.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const topicsQuery = useQuery({
    queryKey: ['learner-topics', query, topicPage],
    queryFn: () => searchLearningTopics(query, topicPage),
    staleTime: 60_000,
  });
  const topics = topicsQuery.data?.items ?? [];
  const topicId = topics.some((item) => item.id === selectedTopicId)
    ? selectedTopicId
    : topics[0]?.id;
  const lessonsQuery = useQuery({
    queryKey: ['learner-topic-lessons', topicId, lessonPage],
    queryFn: () => getTopicLessons(topicId, lessonPage),
    enabled: Boolean(topicId),
    staleTime: 60_000,
  });
  const detail = lessonsQuery.data;
  const lessons = detail?.lessons ?? [];
  const lesson = lessons.find((item) => item.lessonId === selectedLessonId) ?? lessons[0];
  const vocabulary = (lesson?.vocabularies ?? []).map((item) => ({ ...item, id: `v-${item.vocabularyId}` }));
  const grammar = (lesson?.grammars ?? []).map((item) => ({ ...item, id: `g-${item.grammarPatternId}` }));
  const kanji = (lesson?.kanjis ?? []).map((item) => ({ ...item, id: `k-${item.kanjiId}` }));
  const sampleVocabulary = vocabulary.find((item) => item.exampleSentence);
  const sampleGrammar = grammar.find((item) => item.exampleSentence);
  const sample = sampleVocabulary?.exampleSentence ?? sampleGrammar?.exampleSentence;
  const sampleMeaning = sampleVocabulary?.exampleSentenceMeaning ?? sampleGrammar?.exampleSentenceMeaning ?? '';
  const writingParams = new URLSearchParams({ topic: detail?.title ?? '', level: lesson?.levelCode ?? 'N5' });

  function selectTopic(id) {
    setSelectedTopicId(id);
    setLessonPage(1);
    setSelectedLessonId(null);
  }

  function updateSearch(next) {
    setSearch(next);
    setTopicPage(1);
    selectTopic(null);
  }

  return (
    <LearnerShell pathname={pathname} breadcrumb={tr('Học theo chủ đề')}>
      <PageContainer width="wide" className="space-y-4" data-page="TopicLearningPage">
        <IllustratedPageHeader
          icon={practice === 'speaking' ? 'speaking' : 'writing'}
          tone={practice === 'speaking' ? 'mint' : 'peach'}
          eyebrow={tr('LUYỆN GIAO TIẾP')}
          title={tr('Học theo chủ đề')}
          description={tr('Tìm chủ đề như du lịch, công việc hoặc đời sống để học bài liên quan cùng từ vựng, ngữ pháp và Kanji.')}
          actions={
            <div className="flex flex-wrap gap-2">
              <Button as={Link} to="/learning-topics/?practice=speaking" variant={practice === 'speaking' ? 'primary' : 'secondary'} size="sm" icon={Mic}>{tr('Luyện nói')}</Button>
              <Button as={Link} to="/learning-topics/?practice=writing" variant={practice === 'writing' ? 'primary' : 'secondary'} size="sm" icon={PenLine}>{tr('Luyện viết')}</Button>
            </div>
          }
        />

        <div className="grid items-start gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
          <Card className="space-y-3">
            <h2 className="text-sm font-semibold text-rp-text">{tr('Chọn chủ đề')}</h2>
            <SearchInput
              value={search}
              onChange={(event) => updateSearch(event.target.value)}
              onClear={() => updateSearch('')}
              aria-label={tr('Tìm chủ đề học')}
              placeholder={tr('Ví dụ: du lịch')}
              maxLength={100}
            />
            {topicsQuery.isLoading ? <SakuraLoader variant="section" /> : topicsQuery.isError ? (
              <ErrorState error={topicsQuery.error} onRetry={() => topicsQuery.refetch()} />
            ) : topics.length === 0 ? (
              <EmptyState title={tr('Chưa tìm thấy chủ đề')} description={tr('Thử từ khóa khác hoặc xem lại sau khi nội dung được công bố.')} />
            ) : (
              <>
                <ul className="space-y-1.5">
                  {topics.map((item) => (
                    <li key={item.id}>
                      <Button type="button" variant={item.id === topicId ? 'soft' : 'ghost'} size="md" className="w-full justify-between text-left" onClick={() => selectTopic(item.id)}>
                        <span className="min-w-0 truncate">{item.title}</span>
                        <span className="ml-2 shrink-0 text-xs text-rp-text-muted">{item.lessonCount}</span>
                      </Button>
                    </li>
                  ))}
                </ul>
                <div className="flex items-center justify-between border-t border-rp-line pt-3 text-xs text-rp-text-muted">
                  <Button type="button" variant="ghost" size="xs" disabled={topicPage === 1} onClick={() => { setTopicPage(topicPage - 1); selectTopic(null); }}>{tr('Trước')}</Button>
                  <span>{trf('Trang {0}', { 0: topicPage })}</span>
                  <Button type="button" variant="ghost" size="xs" disabled={topicPage * (topicsQuery.data?.pageSize ?? 20) >= (topicsQuery.data?.total ?? 0)} onClick={() => { setTopicPage(topicPage + 1); selectTopic(null); }}>{tr('Sau')}</Button>
                </div>
              </>
            )}
          </Card>

          <Card className="min-w-0 space-y-4">
            {!topicId ? <EmptyState title={tr('Chọn một chủ đề để bắt đầu')} /> : lessonsQuery.isLoading ? (
              <SakuraLoader variant="section" />
            ) : lessonsQuery.isError ? (
              <ErrorState error={lessonsQuery.error} onRetry={() => lessonsQuery.refetch()} />
            ) : !lesson ? (
              <EmptyState title={tr('Chủ đề chưa có bài học khả dụng')} />
            ) : (
              <>
                <div className="border-b border-rp-line pb-3">
                  <h2 className="text-lg font-bold text-rp-text">{detail.title}</h2>
                  {detail.description && <p className="mt-1 text-sm text-rp-text-muted">{detail.description}</p>}
                  <p className="mt-1 text-xs text-rp-text-muted">{trf('{0} bài học', { 0: detail.total })}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {lessons.map((item) => (
                    <Button key={item.lessonId} type="button" variant={item.lessonId === lesson.lessonId ? 'soft' : 'secondary'} size="sm" onClick={() => setSelectedLessonId(item.lessonId)}>{item.title}</Button>
                  ))}
                </div>
                {detail.total > detail.pageSize && (
                  <div className="flex items-center gap-2 text-xs text-rp-text-muted">
                    <Button type="button" variant="ghost" size="xs" disabled={lessonPage === 1} onClick={() => { setLessonPage(lessonPage - 1); setSelectedLessonId(null); }}>{tr('Trước')}</Button>
                    {trf('Trang {0}', { 0: lessonPage })}
                    <Button type="button" variant="ghost" size="xs" disabled={lessonPage * detail.pageSize >= detail.total} onClick={() => { setLessonPage(lessonPage + 1); setSelectedLessonId(null); }}>{tr('Sau')}</Button>
                  </div>
                )}
                <div className="space-y-4 border-t border-rp-line pt-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="text-base font-bold text-rp-text">{lesson.title}</h3>
                      {lesson.content && <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-rp-text-2">{lesson.content}</p>}
                    </div>
                    <Button as={Link} to={`/lesson-player/${lesson.lessonId}`} variant="secondary" size="sm" icon={BookOpenText}>{tr('Mở bài học')}</Button>
                  </div>
                  <div className="grid gap-4 xl:grid-cols-3">
                    <ResourceGroup title="Từ vựng" items={vocabulary} renderItem={(item) => <><strong lang="ja">{item.word}</strong> {item.reading && <span lang="ja" className="text-rp-text-muted">({item.reading})</span>}<span className="block text-rp-text-2">{item.meaning}</span>{item.exampleSentence && <span lang="ja" className="block text-rp-text-muted">{item.exampleSentence}</span>}</>} />
                    <ResourceGroup title="Ngữ pháp" items={grammar} renderItem={(item) => <><strong lang="ja">{item.title}</strong><span className="block text-rp-text-2">{item.structure}</span>{item.exampleSentence && <span lang="ja" className="block text-rp-text-muted">{item.exampleSentence}</span>}</>} />
                    <ResourceGroup title="Kanji" items={kanji} renderItem={(item) => <><strong lang="ja" className="text-lg">{item.character}</strong><span className="ml-2 text-rp-text-2">{item.meaning}</span>{(item.onYomi || item.kunYomi) && <span lang="ja" className="block text-rp-text-muted">{[item.onYomi, item.kunYomi].filter(Boolean).join(' · ')}</span>}</>} />
                  </div>
                  <div className="flex flex-wrap gap-2 border-t border-rp-line pt-4">
                    <Button as={Link} to={`/sentence-studio/?${writingParams}`} variant={practice === 'writing' ? 'primary' : 'secondary'} size="sm" icon={PenLine}>{tr('Viết về chủ đề này')}</Button>
                    {sample && (
                      <Button as={Link} to="/speech/" state={{ topicPractice: { title: detail.title, text: sample, reading: '', meaning: sampleMeaning, level: lesson.levelCode } }} variant={practice === 'speaking' ? 'primary' : 'secondary'} size="sm" iconRight={ArrowRight}>{tr('Luyện đọc câu ví dụ')}</Button>
                    )}
                  </div>
                </div>
              </>
            )}
          </Card>
        </div>
      </PageContainer>
    </LearnerShell>
  );
}
