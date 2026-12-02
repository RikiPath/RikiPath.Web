import { Badge } from '@/components/ui';
import ApprovedBankPage from './ApprovedBankPage.jsx';

export default function VocabularyEditor() {
  return (
    <ApprovedBankPage
      page="VocabularyEditor"
      breadcrumb="Từ vựng"
      title="Từ vựng"
      manualType="Vocabulary"
      itemLabel="từ vựng"
      endpoint="/SharedBank/vocabulary/search"
      detailEndpoint="/SharedBank/vocabulary"
      columns={[
        {
          key: 'word',
          header: 'Từ vựng',
          align: 'left',
          render: (row) => <span className="rp-jp font-semibold text-rp-text">{row.word || '—'}</span>,
        },
        {
          key: 'reading',
          header: 'Cách đọc',
          align: 'left',
          render: (row) => <span className="rp-jp text-rp-text-2">{row.reading || '—'}</span>,
        },
        {
          key: 'meaning',
          header: 'Nghĩa',
          align: 'left',
          render: (row) => (
            <span title={row.meaning || ''} className="line-clamp-2 max-w-[420px] text-rp-text-2">
              {row.meaning || '—'}
            </span>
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
      ]}
    />
  );
}
