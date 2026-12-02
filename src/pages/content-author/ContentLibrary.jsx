import { Badge } from '@/components/ui';
import ApprovedBankPage from './ApprovedBankPage.jsx';

export default function ContentLibrary() {
  return (
    <ApprovedBankPage
      page="ContentLibrary"
      breadcrumb="Ngữ pháp"
      title="Ngữ pháp"
      manualType="Grammar"
      itemLabel="mẫu ngữ pháp"
      endpoint="/SharedBank/grammar/search"
      detailEndpoint="/SharedBank/grammar"
      columns={[
        {
          key: 'structure',
          header: 'Mẫu ngữ pháp',
          align: 'left',
          render: (row) => (
            <div className="space-y-0.5">
              <p className="rp-jp font-semibold text-rp-text">{row.structure || row.title || '—'}</p>
              {row.title && row.structure && row.title !== row.structure && (
                <p className="text-xs text-rp-text-muted">{row.title}</p>
              )}
            </div>
          ),
        },
        {
          key: 'explanation',
          header: 'Giải thích',
          align: 'left',
          render: (row) => (
            <span title={row.explanation || ''} className="line-clamp-2 max-w-[440px] text-sm text-rp-text-2">
              {row.explanation || '—'}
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
