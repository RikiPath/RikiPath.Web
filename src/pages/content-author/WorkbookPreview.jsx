import { useState } from 'react';
import { Button, CustomSelect, EmptyState } from '@/components/ui';
import { workbookEditKey } from '@/features/content-author/utils/workbookModel.js';
import { useLocale } from '@/locales/locale.js';

const rowsPerPage = 40;
const columnsPerPage = 12;
const buttonClass = 'rounded-lg border border-rp-line px-3 py-1.5 text-sm font-semibold text-rp-brand-strong disabled:opacity-45';
const IMAGE_EXTENSIONS = new Set(['.avif', '.bmp', '.gif', '.jpeg', '.jpg', '.png', '.svg', '.webp']);
const AUDIO_EXTENSIONS = new Set(['.aac', '.m4a', '.mp3', '.ogg', '.opus', '.wav']);

function resolveCellMedia(value) {
  if (typeof value !== 'string') return null;
  const rawUrl = value.trim();
  if (!/^https?:\/\/\S+$/i.test(rawUrl)) return null;

  try {
    const url = new URL(rawUrl);
    const extension = url.pathname.match(/\.[^.]+$/)?.[0]?.toLowerCase();
    if (IMAGE_EXTENSIONS.has(extension)) return { type: 'image', url: url.href };
    if (AUDIO_EXTENSIONS.has(extension)) return { type: 'audio', url: url.href };
  } catch {
    return null;
  }

  return null;
}

function formatAudioDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '';
  const totalSeconds = Math.floor(seconds);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const remainingSeconds = totalSeconds % 60;
  const paddedMinutes = String(minutes).padStart(2, '0');
  const paddedSeconds = String(remainingSeconds).padStart(2, '0');
  return hours > 0
    ? `${hours}:${paddedMinutes}:${paddedSeconds}`
    : `${minutes}:${paddedSeconds}`;
}

function AudioCellPreview({ url, label }) {
  const { trf } = useLocale();
  const [duration, setDuration] = useState('');

  return <div className="mt-2">
    <audio
      controls
      preload="metadata"
      src={url}
      aria-label={trf('Nghe lại {0}', { 0: label })}
      onLoadedMetadata={(event) => setDuration(formatAudioDuration(event.currentTarget.duration))}
      className="block h-10 w-full"
    />
    {duration && <p className="mt-1 whitespace-nowrap text-xs text-rp-text-muted">{trf('Thời lượng: {0}', { 0: duration })}</p>}
  </div>;
}

function PageControls({ label, page, total, change }) {
  const { tr } = useLocale();
  if (total <= 1) return null;
  return <div role="group" aria-label={label} className="flex items-center gap-2 text-xs text-slate-600">
    <button type="button" className={buttonClass} aria-label={label + ' trước'} disabled={page <= 0}
      onClick={() => change(page - 1)}>{tr('Trước')}</button>
    <span>{tr(label)} {page + 1}/{total}</span>
    <button type="button" className={buttonClass} aria-label={label + ' sau'} disabled={page + 1 >= total}
      onClick={() => change(page + 1)}>{tr('Sau')}</button>
  </div>;
}


function SheetGrid({ sheet, editing, changes, onCellChange }) {
  const { tr, trf } = useLocale();
  const [rowPage, setRowPage] = useState(0);
  const [columnPage, setColumnPage] = useState(0);
  const [activeCell, setActiveCell] = useState(null);
  const rows = sheet.rows.slice(rowPage * rowsPerPage, (rowPage + 1) * rowsPerPage);
  const columns = sheet.columns.slice(columnPage * columnsPerPage, (columnPage + 1) * columnsPerPage);

  if (sheet.rows.length === 0) {
    return (
      <div className="p-4">
        <EmptyState variant="compact" illustration="table" title={tr('Trang tính này chưa có dữ liệu.')} />
      </div>
    );
  }

  return <>
    <div tabIndex={0} role="region" aria-label={'Bảng dữ liệu ' + sheet.name} className="max-h-[32rem] overflow-auto">
      <table className="min-w-full border-separate border-spacing-0 text-left text-sm">
        <thead className="sticky top-0 z-10">
          <tr>
            <th scope="col" className="sticky left-0 border-b border-r border-rp-line bg-rp-brand-soft px-3 py-2 text-xs">{tr('Dòng')}</th>
            {columns.map(column => <th key={column.index} scope="col" className="min-w-28 border-b border-r border-rp-line bg-rp-brand-soft px-3 py-2 text-center text-xs">
              {tr(column.label)}
            </th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map(row => <tr key={row.number}>
            <th scope="row" className="sticky left-0 border-b border-r border-rp-line bg-rp-brand-tint px-3 py-2 align-top text-xs font-medium">
              {row.number}
            </th>
            {columns.map(column => {
              const key = workbookEditKey(sheet.name, row.number, column.index);
              const original = row.numericValues?.[column.index] ?? row.cells[column.index] ?? '';
              const change = changes[key];
              const value = change?.value ?? row.cells[column.index] ?? '';
              const label = 'Ô ' + column.label + row.number;
              const formula = row.formulaColumns?.includes(column.index);
              const media = activeCell === key ? null : resolveCellMedia(value);
              const mediaCellSize = media?.type === 'audio'
                ? 'min-w-[32rem] max-w-[36rem]'
                : 'max-w-72 min-w-28';
              return <td key={column.index} className={mediaCellSize + ' whitespace-pre-wrap break-words border-b border-r border-rp-line px-3 py-2 align-top ' + (change ? 'bg-amber-50' : '')}>
                {editing && !formula ? (activeCell === key ? (
                  <textarea aria-label={label} autoFocus rows={3} maxLength={32767}
                    className="w-full min-w-24 resize-y rounded border border-rp-brand-strong bg-white p-1"
                    value={change?.value ?? original}
                    onBlur={() => setActiveCell(null)}
                    onChange={event => onCellChange({
                      sheetName: sheet.name, row: row.number, column: column.index, value: event.target.value,
                    }, original)}
                    onKeyDown={event => {
                      if (event.key === 'Escape' || (event.key === 'Enter' && !event.shiftKey)) {
                        event.preventDefault();
                        event.currentTarget.blur();
                      }
                    }} />
                ) : <button type="button" aria-label={'Sửa ' + label.toLowerCase()}
                  className="block min-h-6 w-full whitespace-pre-wrap break-words rounded text-left hover:bg-rp-brand-soft"
                  onClick={() => setActiveCell(key)}>{media ? null : (value || <span className="text-slate-400">—</span>)}</button>) : (media ? null : value)}
                {media?.type === 'image' && <img
                  src={media.url}
                  alt={trf('Ảnh trong ô {0}', { 0: label })}
                  loading="lazy"
                  decoding="async"
                  className="mt-2 block max-h-40 max-w-56 rounded-lg border border-rp-line object-contain"
                />}
                {media?.type === 'audio' && <AudioCellPreview url={media.url} label={label} />}
                {editing && formula && <span className="ml-1 text-xs text-slate-500">{tr('Công thức')}</span>}
              </td>;
            })}
          </tr>)}
        </tbody>
      </table>
    </div>
    <footer className="flex flex-wrap items-center justify-end gap-3 border-t border-rp-line px-4 py-3">
      <PageControls label={tr('Trang dòng')} page={rowPage} total={Math.ceil(sheet.rows.length / rowsPerPage)} change={setRowPage} />
      <PageControls label={tr('Trang cột')} page={columnPage} total={Math.ceil(sheet.columns.length / columnsPerPage)} change={setColumnPage} />
    </footer>
  </>;
}

export default function WorkbookPreview({ workbook, changes, onCellChange, onApply, onDiscard, busy, applyError, readOnly = false }) {
  const { tr, trf } = useLocale();
  const [activeSheet, setActiveSheet] = useState(0);
  const [editing, setEditing] = useState(false);
  const sheet = workbook.sheets[activeSheet];
  const changeCount = Object.keys(changes).length;
  return <section aria-label={tr('Nội dung bảng tính Excel')} className="overflow-hidden rounded-xl border border-rp-line bg-white text-rp-text">
    <header className="space-y-2 border-b border-rp-line p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="break-words font-semibold">{workbook.fileName}</h2>
        {sheet && !readOnly && <button type="button" className={buttonClass} aria-pressed={editing} disabled={busy}
          onClick={() => setEditing(value => !value)}>{editing ? tr('Xong chỉnh sửa') : tr('Chỉnh sửa ô')}</button>}
      </div>
      {editing && !readOnly && <p className="text-sm text-slate-600">{tr('Chọn một ô để sửa. Dùng Shift + Enter để xuống dòng trong ô.')}</p>}
      {!readOnly && changeCount > 0 && <div className="flex flex-wrap items-center gap-2 text-sm">
        <span role="status">{trf('{0} ô đã sửa', { 0: changeCount })}</span>
        <Button variant="primary" size="sm" loading={busy} onClick={onApply}>
          {busy ? tr('Đang áp dụng…') : tr('Áp dụng thay đổi')}
        </Button>
        <Button variant="secondary" size="sm" disabled={busy} onClick={onDiscard}>{tr('Bỏ thay đổi')}</Button>
      </div>}
      {applyError && <p role="alert" className="text-sm text-rose-700">{tr(applyError.message)}</p>}
      {workbook.isTruncated && <p role="status" className="text-sm text-amber-900">{tr('Tệp có dung lượng lớn, chỉ hiển thị một phần dữ liệu xem trước.')}</p>}
      {sheet && (
        <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
          <span>{tr('Trang tính')}</span>
          <div className="w-56 max-w-full">
            <CustomSelect
              size="sm"
              aria-label={tr('Chọn trang tính')}
              value={String(activeSheet)}
              onChange={(val) => setActiveSheet(Number(val))}
              options={workbook.sheets.map((item, index) => ({ value: String(index), label: item.name }))}
            />
          </div>
        </div>
      )}
    </header>
    {sheet ? <SheetGrid key={activeSheet + ':' + editing} sheet={sheet} editing={editing && !readOnly && !busy}
      changes={changes} onCellChange={onCellChange} /> : (
        <div className="p-4">
          <EmptyState variant="compact" illustration="table" title={tr('Tệp chưa có trang tính để hiển thị.')} />
        </div>
      )}
  </section>;
}
