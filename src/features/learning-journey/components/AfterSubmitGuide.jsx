import { Link } from 'react-router-dom';
import { Card } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';

/**
 * Post-submit guidance card (history + related practice links).
 * Same pattern as Học theo chủ đề / Sentence Studio.
 */
export default function AfterSubmitGuide({ description, links = [] }) {
  const { tr } = useLocale();
  if (!description || links.length === 0) return null;

  return (
    <Card tone="muted" className="space-y-3">
      <h2 className="text-sm font-semibold text-rp-text">{tr('Sau khi nộp')}</h2>
      <p className="text-xs leading-6 text-rp-text-muted">{description}</p>
      <div className="flex flex-col gap-2 border-t border-rp-line pt-3">
        {links.map((link) => (
          <Link
            key={`${link.to}-${link.label}`}
            to={link.to}
            state={link.state}
            className="rp-link text-xs font-semibold"
          >
            {link.label}
          </Link>
        ))}
      </div>
    </Card>
  );
}
