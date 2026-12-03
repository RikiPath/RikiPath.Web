import { Badge } from '@/components/ui';
import ApprovedBankPage from './ApprovedBankPage.jsx';
import { formatSkillLabel } from '@/features/content-author/utils/authorStatus.js';
import { useLocale } from '@/locales/locale.js';

function LessonMaterialsCell({ row }) {
  const { trf } = useLocale();
  const parts = [
    row.vocabularyCount > 0 ? trf('{0} từ vựng', { 0: row.vocabularyCount }) : null,
    row.kanjiCount > 0 ? trf('{0} Hán tự', { 0: row.kanjiCount }) : null,
    row.grammarCount > 0 ? trf('{0} ngữ pháp', { 0: row.grammarCount }) : null,
  ].filter(Boolean);

  if (parts.length === 0) {
    return <span className="text-xs text-rp-text-muted">—</span>;
  }

  return <span className="whitespace-nowrap text-xs font-medium text-rp-text-2">{parts.join(' · ')}</span>;
}

export default function LessonCMS() {
  const { tr } = useLocale();

  return (
    <ApprovedBankPage
      page="LessonCMS"
      breadcrumb="Bài học"
      title="Quản lý bài học"
      manualType="Lesson"
      itemLabel="bài học"
      endpoint="/SharedBank/lessons/search"
      detailEndpoint="/SharedBank/lessons"
      columns={[
        {
          key: 'title',
          header: 'Tên bài học',
          align: 'left',
          render: (row) => (
            <div className="space-y-1">
              <p className="font-semibold text-rp-text">{row.title || '—'}</p>
              {row.description && (
                <p className="line-clamp-2 text-xs text-rp-text-muted">{row.description}</p>
              )}
            </div>
          ),
        },
        {
          key: 'jlptLevelName',
          header: 'Cấp độ',
          align: 'center',
          compact: true,
          render: (row) => (
            row.jlptLevelName ? <Badge tone="neutral" size="sm" icon={false}>{row.jlptLevelName}</Badge> : '—'
          ),
        },
        {
          key: 'skillName',
          header: 'Kỹ năng',
          align: 'center',
          compact: true,
          render: (row) => (
            row.skillName ? <Badge tone="info" size="sm" icon={false}>{formatSkillLabel(row.skillName, tr)}</Badge> : '—'
          ),
        },
        {
          key: 'components',
          header: 'Học liệu',
          align: 'center',
          render: (row) => <LessonMaterialsCell row={row} />,
        },
        {
          key: 'sortOrder',
          header: 'Thứ tự',
          align: 'center',
          compact: true,
          render: (row) => (
            <span className="tabular-nums text-xs font-medium text-rp-text-muted">#{row.sortOrder ?? 1}</span>
          ),
        },
      ]}
    />
  );
}
