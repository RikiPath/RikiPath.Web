import { useLocale } from '@/locales/locale.js';
import { Badge } from '@/components/ui';
import ApprovedBankPage from './ApprovedBankPage.jsx';

function KanjiReadingsCell({ row }) {
  const { tr } = useLocale();
  const parts = [
    row.onYomi && `${tr('Âm On')}: ${row.onYomi}`,
    row.kunYomi && `${tr('Âm Kun')}: ${row.kunYomi}`,
  ].filter(Boolean);
  return <span className="rp-jp text-xs text-rp-text-2">{parts.join(' · ') || '—'}</span>;
}

export default function KanjiEditor() {
  return (
    <ApprovedBankPage
      page="KanjiEditor"
      breadcrumb="Hán tự"
      title="Hán tự"
      manualType="Kanji"
      itemLabel="Hán tự"
      endpoint="/SharedBank/kanji/search"
      detailEndpoint="/SharedBank/kanji"
      columns={[
        {
          key: 'character',
          header: 'Chữ Hán',
          align: 'center',
          compact: true,
          render: (row) => (
            <span className="rp-jp inline-flex h-9 w-9 items-center justify-center rounded-lg bg-rp-brand-tint text-lg font-bold text-rp-brand-strong">
              {row.character || '—'}
            </span>
          ),
        },
        {
          key: 'meaning',
          header: 'Nghĩa',
          align: 'left',
          render: (row) => <span className="font-medium text-rp-text">{row.meaning || '—'}</span>,
        },
        {
          key: 'readings',
          header: 'Âm đọc',
          align: 'left',
          render: (row) => <KanjiReadingsCell row={row} />,
        },
        {
          key: 'strokeCount',
          header: 'Số nét',
          align: 'center',
          compact: true,
          render: (row) => <span className="tabular-nums text-xs text-rp-text-2">{row.strokeCount ?? '—'}</span>,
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
