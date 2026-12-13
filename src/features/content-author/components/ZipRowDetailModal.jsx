import { Badge, Banner, Button, Modal, OverlayCard } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import {
  formatFieldLabel,
  getReviewStatus,
  getReviewTone,
  getRowFields,
  isMediaUrlField,
  splitChange,
} from './zipImportHelpers.js';

export default function ZipRowDetailModal({ row, onClose }) {
  const { tr, trf } = useLocale();
  if (!row) return null;

  const changes = Object.entries(row.changedFields || {});
  const fields = Object.entries(getRowFields(row));
  const changedKeySet = new Set(changes.map(([key]) => key.toLowerCase().replace(/[^a-z0-9]/g, '')));

  return (
    <Modal
      open={Boolean(row)}
      onClose={onClose}
      variant="detail"
      size="xl"
      title={
        <span className="inline-flex flex-wrap items-center gap-2">
          <span>{row.rowKey}</span>
          <Badge tone={getReviewTone(row)} size="sm" icon={false}>
            {getReviewStatus(row, tr)}
          </Badge>
        </span>
      }
      description={`${tr('Dòng')} ${row.sourceRowNumber} · ${row.sheetName}`}
      footer={
        <Button type="button" variant="secondary" size="sm" onClick={onClose}>
          {tr('Đóng')}
        </Button>
      }
    >
      <div className="space-y-4">
        {row.errors?.length > 0 && (
          <Banner tone="danger">
            <ul className="m-0 list-inside list-disc space-y-0.5 text-sm">
              {row.errors.map((err, idx) => (
                <li key={idx}>{err}</li>
              ))}
            </ul>
          </Banner>
        )}

        {row.review?.message && (
          <Banner tone={getReviewTone(row) === 'danger' ? 'danger' : 'info'}>
            {tr(row.review.message)}
          </Banner>
        )}

        {changes.length > 0 && (
          <OverlayCard className="space-y-3">
            <h4 className="m-0 text-sm font-bold text-rp-text">
              {trf('Các trường có sự thay đổi ({0})', { 0: changes.length })}
            </h4>
            <div className="divide-y divide-rp-line overflow-hidden rounded-xl border border-rp-line">
              <div className="hidden grid-cols-[180px_1fr_1fr] bg-rp-table-head text-xs font-semibold text-rp-brand-strong md:grid">
                <div className="px-3 py-2">{tr('Trường dữ liệu')}</div>
                <div className="border-l border-rp-line px-3 py-2 text-rp-text-2">{tr('Dữ liệu hiện có (Cũ)')}</div>
                <div className="border-l border-rp-line px-3 py-2 text-amber-900">{tr('Nội dung mới trong ZIP (Mới)')}</div>
              </div>
              {changes.map(([field, changeText]) => {
                const { from, to } = splitChange(changeText);
                return (
                  <div key={field} className="grid grid-cols-1 gap-2 bg-white p-3 text-xs md:grid-cols-[180px_1fr_1fr] md:gap-0 md:p-0">
                    <div className="font-semibold text-rp-text-2 md:bg-rp-bg-2/40 md:px-3 md:py-2.5">
                      {formatFieldLabel(field, tr)}
                    </div>
                    <div className="break-words whitespace-pre-wrap text-rp-text-2 md:border-l md:border-rp-line md:px-3 md:py-2.5">
                      <span className="mb-0.5 block text-[11px] font-medium text-rp-text-muted md:hidden">{tr('Dữ liệu hiện có (Cũ)')}</span>
                      {from ? (
                        <span className="line-through decoration-rose-400 text-rp-text-muted">{from}</span>
                      ) : (
                        <span className="italic text-rp-text-disabled">{tr('(Trống)')}</span>
                      )}
                    </div>
                    <div className="break-words whitespace-pre-wrap font-semibold text-amber-900 md:border-l md:border-rp-line md:bg-amber-50/25 md:px-3 md:py-2.5">
                      <span className="mb-0.5 block text-[11px] font-medium text-amber-800 md:hidden">{tr('Nội dung mới trong ZIP (Mới)')}</span>
                      {to ? (
                        <span className="rounded bg-amber-100/80 px-1.5 py-0.5 text-amber-900">{to}</span>
                      ) : (
                        <span className="italic font-normal text-rp-text-disabled">{tr('(Trống)')}</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </OverlayCard>
        )}

        <OverlayCard className="space-y-3">
          <h4 className="m-0 text-sm font-bold text-rp-text">
            {tr('Nội dung chi tiết đọc từ ZIP')} ({fields.length})
          </h4>
          {fields.length === 0 ? (
            <p className="m-0 text-xs text-rp-text-muted">{tr('(Trống)')}</p>
          ) : (
            <dl className="m-0 grid grid-cols-1 gap-2.5 text-xs md:grid-cols-2">
              {fields.map(([key, value]) => {
                const normalizedKey = key.toLowerCase().replace(/[^a-z0-9]/g, '');
                const isChanged = changedKeySet.has(normalizedKey);
                const text = value !== null && value !== undefined ? String(value) : '';
                const mediaKind = isMediaUrlField(key, text);
                return (
                  <div
                    key={key}
                    className={`rounded-lg border p-2.5 ${
                      isChanged ? 'border-amber-200 bg-amber-50/60' : 'border-rp-line bg-white'
                    }`}
                  >
                    <dt className="flex items-center justify-between gap-2 font-medium text-rp-text-muted">
                      <span>{formatFieldLabel(key, tr)}</span>
                      {isChanged && (
                        <Badge tone="warning" size="xs" icon={false}>{tr('Đổi')}</Badge>
                      )}
                    </dt>
                    <dd className="m-0 mt-1 break-words whitespace-pre-wrap font-semibold text-rp-text">
                      {text.trim() ? (
                        <>
                          <span>{text}</span>
                          {mediaKind === 'image' && (
                            <img src={text} alt={key} loading="lazy" className="mt-2 max-h-32 rounded-lg border border-rp-line object-contain" />
                          )}
                          {mediaKind === 'audio' && (
                            <audio controls preload="none" src={text} className="mt-2 h-8 w-full" />
                          )}
                        </>
                      ) : (
                        <span className="font-normal italic text-rp-text-disabled">{tr('(Trống)')}</span>
                      )}
                    </dd>
                  </div>
                );
              })}
            </dl>
          )}
        </OverlayCard>
      </div>
    </Modal>
  );
}
