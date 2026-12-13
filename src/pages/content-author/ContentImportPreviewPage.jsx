import AudioTranscriptPanel from '@/components/AudioTranscriptPanel.jsx';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useMatch, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/app/auth/authContext.js';
import AuthorImportHistory from './AuthorImportHistory.jsx';
import WorkbookPreview from './WorkbookPreview.jsx';
import { workbookEditKey } from '@/features/content-author/utils/workbookModel.js';

import { ContentAuthorShell } from '@/layouts';
import { Banner, Button, CustomSelect, EmptyState, IconActionButton, Modal, PageContainer, RichQuestionText, SakuraLoader, UnifiedToolbar } from '@/components/ui';
import ZipExcelImportPanel from '@/features/content-author/components/ZipExcelImportPanel.jsx';
import { FilePlus2, History } from 'lucide-react';
import { describeApiError } from '@/api/apiErrors.js';
import {
    CONTENT_IMPORT_TYPES, editExcelWorkbook, previewExcelWorkbook, publishAdminImportBatch, submitAuthorImportBatch, uploadContentImage, uploadListeningAudio,
} from '@/features/content-author/api/contentImportApi.js';
import { invalidateAdminDomains } from '@/features/admin/api/adminQueryKeys.js';
import {
    usePreviewContentImportMutation,
    useConfirmContentImportMutation,
} from '@/features/content-author/hooks/usePreviewContentImport.js';
import { confirmAction, notify } from '@/components/ui/feedbackStore.js';
import { invalidateSidebarCounters } from '@/features/sidebar-counters/api/sidebarCountersApi.js';
import { useLocale } from '@/locales/locale.js';

const ACTIONS = ['New', 'Modified', 'Unchanged', 'Error'];

const ACTION_META = {
    New: { label: 'Mới', countKey: 'newCount', badge: 'bg-emerald-50 text-emerald-700 ring-emerald-200', num: 'text-emerald-600' },
    Modified: { label: 'Thay đổi', countKey: 'modifiedCount', badge: 'bg-amber-50 text-amber-800 ring-amber-200', num: 'text-amber-600' },
    Unchanged: { label: 'Không đổi', countKey: 'unchangedCount', badge: 'bg-rp-bg-2 text-rp-text-2 ring-rp-line', num: 'text-rp-text-muted' },
    Error: { label: 'Lỗi dữ liệu', countKey: 'errorCount', badge: 'bg-rose-50 text-rose-700 ring-rose-200', num: 'text-rose-600' },
};

const ENTITY_LABELS = {
    Kanji: 'Hán tự',
    Vocabulary: 'Từ vựng',
    Grammar: 'Ngữ pháp',
    Lesson: 'Bài học',
    MockTest: 'Đề thi thử JLPT',
    PracticeExercise: 'Bài tập luyện tập',
    ...Object.fromEntries(CONTENT_IMPORT_TYPES.map((t) => [t.value, t.label])),
};

const FIELD_LABELS = {
    // Kanji
    character: 'Chữ Hán',
    meaning: 'Nghĩa tiếng Việt',
    sinoVietnamese: 'Âm Hán Việt',
    onYomi: 'Âm On',
    kunYomi: 'Âm Kun',
    strokeCount: 'Số nét',
    certificateLevelCode: 'Cấp độ',
    certificateLevelId: 'Cấp độ',
    lessonTitle: 'Bài học',
    // Vocabulary
    word: 'Từ vựng',
    reading: 'Cách đọc',
    exampleSentence: 'Câu ví dụ',
    exampleSentenceMeaning: 'Nghĩa câu ví dụ',
    audioUrl: 'Tệp âm thanh',
    // Grammar & Lesson
    title: 'Tiêu đề',
    structure: 'Cấu trúc',
    usageNotes: 'Cách dùng',
    description: 'Mô tả',
    languageSkillName: 'Kỹ năng',
    languageSkillCode: 'Kỹ năng',
    sortOrder: 'Thứ tự',
    // Mock Test
    mockTestTitle: 'Tên đề thi thử',
    mockTestDescription: 'Mô tả đề thi thử',
    timeLimitMinutes: 'Thời gian làm bài (phút)',
    sections: 'Các phần thi',
    rows: 'Phạm vi dòng',
    // Practice Exercise
    exerciseTitle: 'Tên bài tập',
    exerciseDescription: 'Mô tả bài tập',
    exerciseSortOrder: 'Thứ tự bài tập',
};

const fieldLabel = (key) => FIELD_LABELS[key] ?? key;

/** "giá trị cũ → giá trị mới" (do backend ghép sẵn) -> { from, to }. */
function splitChange(text) {
    if (!text || typeof text !== 'string') return { from: '', to: String(text ?? '') };
    const i = text.indexOf(' → ');
    return i === -1 ? { from: '', to: text } : { from: text.slice(0, i), to: text.slice(i + 3) };
}

function getErrorMessage(err) {
    return describeApiError(err).message || 'Không thể xem trước file này.';
}

function ActionBadge({ action }) {
    const meta = ACTION_META[action];
    return (
        <span
            className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${meta?.badge ?? ''}`}
        >
            {meta?.label ?? action}
        </span>
    );
}

/** Component modal hiển thị so sánh chi tiết giữa Dữ liệu hiện có và Bảng tính Excel */
function DiffModal({ row, entityType, onClose }) {
  const { tr, trf } = useLocale();
  if (!row) return null;

  const changes = Object.entries(row.changedFields ?? {});
  const parsedFields = row.parsedFields ?? {};
  const hasChanges = changes.length > 0;
  const sheetLabel = tr(ENTITY_LABELS[entityType] ?? entityType ?? 'Học liệu');

  return (
    <Modal
      open={Boolean(row)}
      onClose={onClose}
      size="xl"
      title={
        <span className="inline-flex flex-wrap items-center gap-2">
          <span>{tr('So sánh dữ liệu:')} <span className="text-rp-brand-strong">{row.rowKey}</span></span>
          <ActionBadge action={row.action} />
        </span>
      }
      description={`${tr('Dòng')} ${row.sourceRowNumber} · ${sheetLabel}`}
      footer={
        <Button type="button" variant="secondary" size="sm" onClick={onClose}>
          {tr('Đóng')}
        </Button>
      }
    >
      <div className="space-y-4">
        {row.errors?.length > 0 && (
          <Banner tone="danger" title={tr('Phát hiện lỗi chưa thể nhập liệu:')}>
            <ul className="list-inside list-disc space-y-0.5 pl-1 text-sm">
              {row.errors.map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          </Banner>
        )}

        {hasChanges ? (
          <div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h4 className="flex items-center gap-2 text-sm font-bold text-rp-text">
                <span className="flex h-2 w-2 rounded-full bg-rp-warning" />
                {trf('Các trường có sự thay đổi ({0})', { 0: changes.length })}
              </h4>
              <span className="text-xs text-rp-text-muted">
                {tr('Hệ thống sẽ cập nhật theo giá trị mới trong bảng tính Excel')}
              </span>
            </div>

            <div className="rp-scroll-x rounded-xl border border-rp-line">
              <table className="w-full min-w-[540px] text-left text-sm">
                <thead>
                  <tr className="border-b border-rp-brand-border/80 bg-rp-table-head text-xs font-semibold text-rp-brand-strong">
                    <th scope="col" className="px-4 py-3 text-left align-middle whitespace-nowrap">{tr('Trường dữ liệu')}</th>
                    <th scope="col" className="border-r border-rp-line bg-rp-bg-2/80 px-4 py-3 text-left align-middle text-rp-text-2">
                      <div className="flex items-center justify-start gap-1.5">
                        <span className="inline-block h-2 w-2 rounded-full bg-rp-text-disabled" />
                        {tr('Dữ liệu hiện có (Cũ)')}
                      </div>
                    </th>
                    <th scope="col" className="bg-amber-50/50 px-4 py-3 text-left align-middle text-amber-900">
                      <div className="flex items-center justify-start gap-1.5">
                        <span className="inline-block h-2 w-2 rounded-full bg-amber-500" />
                        {tr('Trong bảng tính Excel (Mới)')}
                      </div>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rp-line/70">
                  {changes.map(([field, changeText]) => {
                    const { from, to } = splitChange(changeText);
                    return (
                      <tr key={field} className="transition hover:bg-rp-bg-2/40">
                        <td className="bg-rp-bg-2/40 px-4 py-3 align-middle font-semibold text-rp-text-2 whitespace-nowrap">
                          {tr(fieldLabel(field))}
                        </td>
                        <td className="break-words whitespace-pre-wrap border-r border-rp-line bg-rp-bg-2/30 px-4 py-3 align-middle font-mono text-xs text-rp-text-2">
                          {from ? (
                            <span className="line-through decoration-rose-400 text-rp-text-muted">
                              {from}
                            </span>
                          ) : (
                            <span className="font-sans italic text-rp-text-disabled">{tr('(Trống)')}</span>
                          )}
                        </td>
                        <td className="break-words whitespace-pre-wrap bg-amber-50/20 px-4 py-3 align-middle font-mono text-xs font-semibold text-amber-900">
                          {to ? (
                            <span className="rounded bg-amber-100/80 px-1.5 py-0.5 text-amber-900">
                              {to}
                            </span>
                          ) : (
                            <span className="font-sans italic text-rp-text-disabled">{tr('(Trống)')}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : row.action === 'New' ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 text-sm text-emerald-800">
            <strong>{tr('Mục mới:')}</strong>{' '}{tr('Mục này chưa có trên hệ thống và sẽ được thêm mới sau khi gửi duyệt.')}
          </div>
        ) : row.action === 'Unchanged' ? (
          <div className="rounded-xl border border-rp-line bg-rp-bg-2 p-4 text-sm text-rp-text-2">
            <strong>{tr('Không đổi:')}</strong>{' '}{tr('Dữ liệu trong tệp Excel hoàn toàn trùng khớp với nội dung hiện có.')}
          </div>
        ) : null}

        <div>
          <h4 className="mb-2 text-sm font-bold text-rp-text">
            {trf('Toàn bộ trường dữ liệu đọc từ tệp Excel ({0})', { 0: Object.keys(parsedFields).length })}
          </h4>
          <div className="rounded-xl border border-rp-line bg-rp-bg-2/30 p-4">
            <dl className="grid grid-cols-1 gap-3 text-xs md:grid-cols-2">
              {Object.entries(parsedFields).map(([k, v]) => {
                const isChanged = changes.some(([chKey]) => chKey === k);
                return (
                  <div
                    key={k}
                    className={`rounded-lg border p-2.5 transition ${isChanged
                      ? 'border-amber-200 bg-amber-50/70'
                      : 'border-rp-line bg-white'
                      }`}
                  >
                    <dt className="flex items-center justify-between font-medium text-rp-text-muted">
                      <span>{tr(fieldLabel(k))}</span>
                      {isChanged && (
                        <span className="rounded bg-amber-100 px-1 text-[10px] font-semibold uppercase text-amber-700">
                          {tr('Đổi')}
                        </span>
                      )}
                    </dt>
                    <dd className="mt-1 break-words whitespace-pre-wrap font-mono font-semibold text-rp-text">
                      {v !== null && v !== undefined && String(v) !== '' ? (
                        String(v)
                      ) : (
                        <span className="font-sans font-normal italic text-rp-text-disabled">{tr('(Trống)')}</span>
                      )}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </div>
        </div>

        {(() => {
          let parsedPayload = null;
          if (typeof row.payloadJson === 'string') {
            try {
              parsedPayload = JSON.parse(row.payloadJson);
            } catch {
              parsedPayload = null;
            }
          }
          if (!parsedPayload) return null;

          const sections = parsedPayload.Sections ?? (parsedPayload.Questions ? [{ Title: 'Danh sách câu hỏi', Questions: parsedPayload.Questions }] : []);
          if (!Array.isArray(sections) || sections.length === 0) return null;

          const totalQuestions = sections.reduce((sum, sec) => sum + (sec.Questions?.length ?? 0), 0);

          return (
            <div className="space-y-4">
              <div className="flex items-center justify-between border-t border-rp-line pt-4">
                <h4 className="flex items-center gap-2 text-sm font-bold text-rp-text">
                  <svg className="h-4 w-4 text-rp-brand-strong" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                  </svg>
                  {trf('Nội dung đề / bài tập chi tiết ({0} phần · {1} câu hỏi)', { 0: sections.length, 1: totalQuestions })}
                </h4>
                <span className="text-xs text-rp-text-muted">
                  {tr('Chi tiết các câu hỏi sẽ được tạo trong lô nhập liệu')}
                </span>
              </div>

              <div className="space-y-3">
                {sections.map((section, sIdx) => (
                  <div key={sIdx} className="rounded-xl border border-rp-line bg-white p-4 shadow-2xs">
                    <div className="mb-3 flex items-center justify-between border-b border-rp-line/60 pb-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-rp-text">
                        <span className="flex h-5 w-5 items-center justify-center rounded bg-rp-brand-tint text-[11px] font-bold text-rp-brand-strong">
                          {sIdx + 1}
                        </span>
                        <span>{section.Title || trf('Phần {0}', { 0: sIdx + 1 })}</span>
                        {section.LanguageSkillName && (
                          <span className="rounded bg-rp-bg-2 px-1.5 py-0.5 text-[10px] font-semibold text-rp-text-2">
                            {section.LanguageSkillName}
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-rp-text-muted">
                        {section.Questions?.length ?? 0}{' '}{tr('câu')}
                      </span>
                    </div>

                    <div className="space-y-2.5">
                      {(section.Questions ?? []).map((q, qIdx) => (
                        <div key={qIdx} className="space-y-2 rounded-lg border border-rp-line/60 bg-rp-bg-2/50 p-3 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div className="font-semibold leading-snug text-rp-text">
                              <span className="mr-1.5 text-rp-brand-strong">{tr('Câu')}{' '}{q.SortOrder ?? (qIdx + 1)}:</span>
                              <RichQuestionText text={q.QuestionText} />
                            </div>
                            {q.AudioUrl && (
                              <span className="inline-flex shrink-0 items-center gap-1 rounded bg-rp-brand-tint px-1.5 py-0.5 text-[10px] font-semibold text-rp-brand-strong">
                                <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                                </svg>
                                {tr('Âm thanh')}
                              </span>
                            )}
                          </div>

                          {Array.isArray(q.Options) && q.Options.length > 0 && (
                            <div className="grid grid-cols-1 gap-1.5 pt-1 sm:grid-cols-2">
                              {q.Options.map((opt, oIdx) => (
                                <div
                                  key={oIdx}
                                  className={`flex items-center justify-between rounded-md border px-2.5 py-1.5 text-[11px] ${opt.IsCorrect
                                    ? 'border-emerald-300 bg-emerald-50/80 font-bold text-emerald-800'
                                    : 'border-rp-line bg-white text-rp-text-2'
                                    }`}
                                >
                                  <div className="flex items-center gap-1.5">
                                    <span className={`rp-num-center flex h-4 w-4 items-center justify-center rounded-full text-[10px] leading-none ${opt.IsCorrect ? 'bg-emerald-600 text-white' : 'bg-rp-bg-2 text-rp-text-2'}`}>
                                      {String.fromCharCode(65 + oIdx)}
                                    </span>
                                    <span><RichQuestionText text={opt.OptionText} />
                                      {(opt.ImageUrl ?? opt.imageUrl) && <img src={opt.ImageUrl ?? opt.imageUrl} alt={tr('Hình đáp án')} className="max-h-32 max-w-full rounded-md" />}
                                    </span>
                                  </div>
                                  {opt.IsCorrect && (
                                    <span className="text-[10px] font-bold uppercase text-emerald-600">
                                      {tr('Đáp án')}
                                    </span>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}

                          {q.Explanation && (
                            <div className="rounded border border-rp-line/60 bg-white p-1.5 text-[11px] text-rp-text-2">
                              <strong className="text-rp-text">{tr('Giải thích:')}</strong> {q.Explanation}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })()}
      </div>
    </Modal>
  );
}

/** Hiển thị tóm tắt ngắn gọn các trường đã thay đổi trong cột Chi tiết */
function RowDetail({ row, onOpenDiff }) {
  const { tr, trf } = useLocale();
    const changes = Object.entries(row.changedFields ?? {});
    const fields = Object.entries(row.parsedFields ?? {}).filter(([, v]) => v);

    return (
        <div className="space-y-2 text-sm">
            {/* Danh sách lỗi nếu có */}
            {row.errors?.length > 0 && (
                <ul className="space-y-1 text-rose-700">
                    {row.errors.map((e, i) => (
                        <li key={i} className="flex gap-1.5 items-start">
                            <span className="text-rose-500 font-bold leading-none mt-1">•</span>
                            <span className="text-xs font-medium">{e}</span>
                        </li>
                    ))}
                </ul>
            )}

            {/* Khối so sánh nhanh: Cũ (DB) -> Mới (Excel) */}
            {changes.length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-2.5 text-xs">
                    <div className="flex items-center justify-between mb-1.5">
                        <span className="font-semibold text-amber-900 flex items-center gap-1">
                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
                            </svg>
                            {trf('Thay đổi dữ liệu ({0})', { 0: changes.length })}:
                        </span>
                        {onOpenDiff && (
                            <button
                                type="button"
                                onClick={onOpenDiff}
                                className="font-bold text-rp-brand-strong hover:text-rp-brand-deep rp-underline inline-flex items-center gap-1"
                            >
                                {tr('So sánh đầy đủ')}
                                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                                </svg>
                            </button>
                        )}
                    </div>
                    <div className="space-y-1.5">
                        {changes.map(([field, text]) => {
                            const { from, to } = splitChange(text);
                            return (
                                <div key={field} className="grid grid-cols-[100px_1fr] items-start gap-1">
                                    <span className="font-medium text-slate-600 truncate" title={fieldLabel(field)}>
                                        {fieldLabel(field)}:
                                    </span>
                                    <div className="flex flex-wrap items-baseline gap-1 break-words">
                                        <span className="rounded bg-slate-200/70 px-1 py-0.5 text-slate-500 line-through">
                                            {from || tr('(trống)')}
                                        </span>
                                        <span className="text-amber-600 font-bold">➔</span>
                                        <span className="rounded bg-amber-100 px-1 py-0.5 font-semibold text-amber-900">
                                            {to || tr('(trống)')}
                                        </span>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* Chi tiết dữ liệu đọc từ file */}
            {fields.length > 0 && changes.length === 0 && (
                <div className="flex items-center gap-3">
                    <details className="group">
                        <summary className="cursor-pointer text-xs text-slate-500 hover:text-slate-700 select-none">
                           {trf('Xem dữ liệu trong file ({0} trường)', { 0: fields.length })}
                        </summary>
                        <dl className="mt-1.5 grid grid-cols-[max-content_1fr] gap-x-3 gap-y-0.5 text-xs bg-slate-50 p-2 rounded border border-slate-100">
                            {fields.map(([k, v]) => (
                                <div key={k} className="contents">
                                    <dt className="text-slate-500 font-medium">{fieldLabel(k)}:</dt>
                                    <dd className="break-words text-slate-800 font-mono">{String(v)}</dd>
                                </div>
                            ))}
                        </dl>
                    </details>
                    {onOpenDiff && (
                        <button
                            type="button"
                            onClick={onOpenDiff}
                            className="text-xs text-rp-brand-strong hover:text-rp-brand-deep rp-underline"
                        >
                            {tr('Xem chi tiết')}
                        </button>
                    )}
                </div>
            )}

            {row.action === 'Unchanged' && (
                <p className="text-xs text-rp-text-muted">{tr('Đã có trên hệ thống, nội dung giống hệt trong tệp Excel.')}</p>
            )}
        </div>
    );
}

function SummaryCard({ action, value, active, onClick }) {
  const { tr } = useLocale();
    const meta = ACTION_META[action];
    return (
        <button
            type="button"
            onClick={onClick}
            className={`text-left rounded-xl border p-4 transition-all ${active
                ? 'border-rp-brand-strong ring-2 ring-rp-brand/25 bg-white shadow-sm'
                : 'border-rp-line bg-white hover:border-rp-brand-border'
                }`}
        >
            <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">{tr(meta.label)}</span>
                <span className={`h-2.5 w-2.5 rounded-full ${action === 'New'
                    ? 'bg-emerald-500'
                    : action === 'Modified'
                        ? 'bg-amber-500'
                        : action === 'Error'
                            ? 'bg-rose-500'
                            : 'bg-slate-400'
                    }`} />
            </div>
            <div className={`mt-1.5 text-2xl font-bold tabular-nums ${meta.num}`}>{value ?? 0}</div>
        </button>
    );
}

function ListeningAudioUpload() {
  const { trf, tr } = useLocale();
    const [uploading, setUploading] = useState(false);
    const [files, setFiles] = useState([]);

    async function uploadSelected(event) {
        const selected = Array.from(event.target.files ?? []);
        event.target.value = '';
        if (!selected.length || uploading) return;
        setUploading(true);
        const toastKey = 'import-audio-upload';
        notify.loading(trf('Đang tải {0} tệp âm thanh MP3…', { 0: selected.length }), '', { key: toastKey, maxWaitMs: 45000 });
        let okCount = 0;
        let failCount = 0;
        try {
            for (const file of selected) {
                try {
                    const { url } = await uploadListeningAudio(file);
                    setFiles((current) => [...current, { name: file.name, url }]);
                    okCount += 1;
                } catch (error) {
                    setFiles((current) => [...current, { name: file.name, error: getErrorMessage(error) }]);
                    failCount += 1;
                }
            }
            if (okCount && !failCount) {
                notify.success(trf('Đã tải xong {0} tệp âm thanh.', { 0: okCount }), '', { key: toastKey, replace: true });
            } else if (okCount && failCount) {
                notify.warning('Tải tệp âm thanh hoàn tất một phần', trf('Thành công {0}, lỗi {1}.', { 0: okCount, 1: failCount }), {
                    key: toastKey,
                    replace: true,
                });
            } else {
                notify.error('Tải tệp âm thanh thất bại', '', { key: toastKey, replace: true });
            }
        } finally {
            setUploading(false);
        }
    }

    return <section className="rounded-xl border border-rp-line bg-white p-5">
        <h2 className="font-semibold text-rp-text">{tr('Âm thanh nghe hiểu cho đề thi JLPT')}</h2>
        <p className="mt-1 text-sm text-rp-text-2">
            {tr('Tải tệp âm thanh MP3 lên trước, sau đó sao chép đường dẫn vào cột âm thanh trong trang tính Đề thi thử. Dùng cột ảnh câu hỏi và ảnh đáp án cho hình minh họa tương ứng.')}
        </p>
        <label className="mt-3 block text-sm font-medium text-rp-text">
            {tr('Chọn tệp âm thanh MP3')}
            <input type="file" accept=".mp3,audio/mpeg" multiple disabled={uploading}
                onChange={uploadSelected} className="ml-3 max-w-full text-sm" />
        </label>
        {uploading && <SakuraLoader variant="inline" size={16} context="data" label={tr('Đang tải tệp âm thanh…')} className="mt-2" />}
        {files.length > 0 && <ul className="mt-3 space-y-2 text-sm">
            {files.map((file, index) => <li key={index} className="rounded-lg bg-rp-brand-tint p-2">
                <span className="font-medium">{file.name}</span>
                {file.error
                    ? <Banner tone="danger" className="mt-2">{file.error}</Banner>
                    : <input readOnly aria-label={trf('Đường dẫn âm thanh của {0}', { 0: file.name })} value={file.url}
                        onFocus={(event) => event.target.select()} className="mt-1 w-full rounded border border-rp-line bg-white p-2" />}
                {file.url && <AudioTranscriptPanel audioUrl={file.url} />}
            </li>)}
        </ul>}
    </section>;
}

function ContentImageUpload() {
    const { tr, trf } = useLocale();
    const [uploading, setUploading] = useState(false);
    const [files, setFiles] = useState([]);

    async function uploadSelected(event) {
        const selected = Array.from(event.target.files ?? []);
        event.target.value = '';
        if (!selected.length || uploading) return;
        setUploading(true);
        const toastKey = 'import-image-upload';
        notify.loading(trf('Đang tải {0} ảnh…', { 0: selected.length }), '', { key: toastKey, maxWaitMs: 45000 });
        let uploadedCount = 0;
        let failedCount = 0;
        try {
            for (const file of selected) {
                try {
                    const { url } = await uploadContentImage(file);
                    setFiles((current) => [...current, { name: file.name, url }]);
                    uploadedCount += 1;
                } catch (error) {
                    setFiles((current) => [...current, { name: file.name, error: getErrorMessage(error) }]);
                    failedCount += 1;
                }
            }
            if (uploadedCount && !failedCount) {
                notify.success(trf('Đã tải xong {0} ảnh.', { 0: uploadedCount }), '', { key: toastKey, replace: true });
            } else if (uploadedCount && failedCount) {
                notify.warning(tr('Tải ảnh hoàn tất một phần'), trf('Thành công {0}, lỗi {1}.', {
                    0: uploadedCount, 1: failedCount,
                }), { key: toastKey, replace: true });
            } else {
                notify.error(tr('Tải ảnh thất bại'), '', { key: toastKey, replace: true });
            }
        } finally {
            setUploading(false);
        }
    }

    return <details className="rounded-xl border border-rp-line bg-white p-5">
        <summary className="cursor-pointer font-semibold text-rp-text">{tr('Ảnh minh họa cho bảng tính')}</summary>
        <p className="mt-1 text-sm text-rp-text-muted">
            {tr('Tải ảnh lên trước rồi dán đường dẫn vào cột ảnh câu hỏi hoặc ảnh đáp án trong tệp bảng tính.')}
        </p>
        <label className="mt-3 block text-sm font-medium text-rp-text">
            {tr('Chọn ảnh JPG, PNG, WebP hoặc GIF')}
            <input type="file" accept=".jpg,.jpeg,.png,.webp,.gif" multiple disabled={uploading}
                onChange={uploadSelected} className="ml-3 max-w-full text-sm" />
        </label>
        {uploading && <SakuraLoader variant="inline" size={16} context="data" label={tr('Đang tải ảnh…')} className="mt-2" />}
        {files.length > 0 && <ul className="mt-3 space-y-2 text-sm">
            {files.map((file, index) => <li key={`${file.name}-${index}`} className="rounded-lg bg-rp-brand-tint p-2">
                <span className="font-medium">{file.name}</span>
                {file.error
                    ? <Banner tone="danger" className="mt-2">{file.error}</Banner>
                    : <input readOnly aria-label={trf('Đường dẫn ảnh của {0}', { 0: file.name })} value={file.url}
                        onFocus={(event) => event.target.select()} className="mt-1 w-full rounded border border-rp-line bg-white p-2" />}
            </li>)}
        </ul>}
    </details>;
}

function mediaUrlsFromSheets(sheets, kind) {
    const urls = new Set();
    function visit(value) {
        if (!value || typeof value !== 'object') return;
        for (const [key, item] of Object.entries(value)) {
            if ((kind === 'audio' ? key.toLowerCase() === 'audiourl' : key.toLowerCase().endsWith('imageurl')) && typeof item === 'string' && item) urls.add(item);
            else if (item && typeof item === 'object') visit(item);
        }
    }
    for (const sheet of sheets) for (const row of sheet.rows ?? []) {
        try { visit(typeof row.payloadJson === 'string' ? JSON.parse(row.payloadJson) : row.payloadJson); }
        catch { /* Invalid payloads already appear in the row's import errors. */ }
    }
    return [...urls];
}

function ContentImportPreviewPage() {
  const { tr, trf } = useLocale();
    const navigate = useNavigate();
    const { pathname } = useLocation();
    const [routeParams, setRouteParams] = useSearchParams();
    const { user, hasAnyRole } = useAuth();
    const isAdmin = hasAnyRole(['Admin']);
    const queryClient = useQueryClient();
    const [batchId, setBatchId] = useState(null);
    const inputRef = useRef(null);
    const [file, setFile] = useState(null);
    const [entityType, setEntityType] = useState(''); // '' = Bulk (mọi sheet)
    const [fileError, setFileError] = useState('');
    const [dragOver, setDragOver] = useState(false);
    const [activeSheet, setActiveSheet] = useState(0);
    const [actionFilter, setActionFilter] = useState('All');
    const [selectedDiffRow, setSelectedDiffRow] = useState(null);

    const preview = usePreviewContentImportMutation();
    const confirmImport = useConfirmContentImportMutation();
    const workbookPreview = useMutation({ mutationFn: previewExcelWorkbook });
    const [showWorkbook, setShowWorkbook] = useState(false);
    const [changes, setChanges] = useState({});
    const [hasEditedFile, setHasEditedFile] = useState(false);
    const [confirmResult, setConfirmResult] = useState(null);
    const [confirmError, setConfirmError] = useState('');
    const requestedMode = routeParams.get('mode');
    const importMode = ['zip-excel', 'legacy-excel'].includes(requestedMode)
        ? requestedMode : 'zip-excel';
    const setImportMode = (mode) => {
        const next = new URLSearchParams(routeParams);
        next.set('mode', mode);
        setRouteParams(next, { replace: true });
    };

    function refreshAuthorContent(savedBatchId) {
        void queryClient.invalidateQueries({ queryKey: ['author-import-batches', user?.userId] });
        void queryClient.invalidateQueries({ queryKey: ['author-import-batch', user?.userId, savedBatchId] });
        void queryClient.invalidateQueries({ queryKey: ['manual-content-items', user?.userId] });
        void queryClient.invalidateQueries({ queryKey: ['content-approvals-mine'] });
        void queryClient.invalidateQueries({ queryKey: ['question-bank-v2'] });
        if (isAdmin) void invalidateAdminDomains(queryClient, ['content']);
        void invalidateSidebarCounters(queryClient);
    }

    const submitReview = useMutation({
        mutationFn: (id) => {
            notify.loading(
                isAdmin ? tr('Đang tải và tự động mapping nội dung…') : tr('Đang gửi nội dung để xét duyệt…'),
                '',
                { key: 'import-submit-review', maxWaitMs: 300000 },
            );
            return isAdmin
                ? publishAdminImportBatch(id, {
                    maxItems: 5,
                    onProgress: ({ publishedCount, totalCount }) => {
                        notify.loading(
                            trf('Đang tải & mapping {0}/{1} mục', { 0: publishedCount, 1: totalCount }),
                            '',
                            { key: 'import-submit-review', maxWaitMs: 300000 },
                        );
                    },
                })
                : submitAuthorImportBatch(id);
        },
        onSuccess: (_, savedBatchId) => {
            refreshAuthorContent(savedBatchId);
            notify.success(
                isAdmin ? tr('Đã tải nội dung và tự động mapping lên hệ thống.') : tr('Đã gửi nội dung để Quản trị viên xét duyệt.'),
                '',
                { key: 'import-submit-review', replace: true },
            );
        },
        onError: (err) => notify.apiError(
            err,
            isAdmin ? tr('Không thể tự động mapping nội dung') : tr('Không gửi được nội dung để duyệt'),
            { key: 'import-submit-review', replace: true },
        ),
    });
    const applyWorkbook = useMutation({
        mutationFn: () => {
            notify.loading('Đang áp dụng chỉnh sửa file Excel…', '', { key: 'import-apply-workbook', maxWaitMs: 30000 });
            return editExcelWorkbook(file, Object.values(changes));
        },
        onSuccess: (edited) => {
            setFile(edited);
            setHasEditedFile(true);
            setChanges({});
            setBatchId(null);
            setConfirmResult(null);
            setConfirmError('');
            setSelectedDiffRow(null);
            preview.reset();
            confirmImport.reset();
            submitReview.reset();
            workbookPreview.mutate(edited);
            notify.success('Đã áp dụng chỉnh sửa file Excel.', '', { key: 'import-apply-workbook', replace: true });
        },
        onError: (err) => notify.apiError(err, 'Chưa áp dụng được chỉnh sửa Excel', {
            key: 'import-apply-workbook',
            replace: true,
        }),
    });
    const hasChanges = Object.keys(changes).length > 0;
    useEffect(() => {
        if (!hasChanges) return undefined;
        const onBeforeUnload = (e) => {
            e.preventDefault();
            e.returnValue = '';
        };
        window.addEventListener('beforeunload', onBeforeUnload);
        return () => window.removeEventListener('beforeunload', onBeforeUnload);
    }, [hasChanges]);
    const busy = preview.isPending || confirmImport.isPending || submitReview.isPending ||
        workbookPreview.isPending || applyWorkbook.isPending;

    function changeCell(edit, original) {
        applyWorkbook.reset();
        const key = workbookEditKey(edit.sheetName, edit.row, edit.column);
        setChanges(previous => {
            const next = { ...previous };
            if (edit.value === original) delete next[key];
            else next[key] = edit;
            return next;
        });
    }

    function downloadEditedFile() {
        const url = URL.createObjectURL(file);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = file.name.replace(/\.xlsx$/i, '-da-sua.xlsx');
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function openWorkbook() {
        if (!file || busy) return;
        setShowWorkbook(true);
        if (!workbookPreview.data) workbookPreview.mutate(file);
    }

    function submitImportedRows() {
        if (!canSendForReview) return;
        if (confirmResult?.batchId) {
            submitReview.mutate(confirmResult.batchId);
            return;
        }
        if (!canSaveDraft) return;
        setConfirmError('');
        notify.loading(
            isAdmin ? tr('Đang tải và tự động mapping nội dung…') : tr('Đang xác nhận và gửi nội dung để xét duyệt…'),
            '',
            { key: 'import-confirm-save', maxWaitMs: 45000 },
        );
        confirmImport.mutate(
            {
                batchId,
                sourceFileName: result.fileName || file.name,
                submitForReview: !isAdmin,
                autoApprove: false,
                rows: confirmableRows,
            },
            {
                onSuccess: (data) => {
                    const saved = data?.result ?? data;
                    if (isAdmin && saved?.batchId) {
                        submitReview.mutate(saved.batchId, {
                            onSuccess: (published) => {
                                setConfirmResult({
                                    ...saved,
                                    publishedCount: published?.publishedCount ?? saved.publishedCount,
                                    alreadyApprovedCount: published?.alreadyApprovedCount ?? saved.alreadyApprovedCount,
                                    publishFailures: published?.failures ?? [],
                                });
                                notify.success(
                                    tr('Đã tải nội dung và tự động mapping lên hệ thống.'),
                                    '',
                                    { key: 'import-confirm-save', replace: true },
                                );
                            },
                            onError: (err) => {
                                const msg = getErrorMessage(err);
                                setConfirmError(msg);
                                notify.apiError(
                                    err,
                                    tr('Chưa tải và mapping được nội dung'),
                                    { key: 'import-confirm-save', replace: true },
                                );
                            },
                        });
                        return;
                    }
                    setConfirmResult(saved);
                    refreshAuthorContent(saved.batchId);
                    notify.success(
                        tr('Đã nhập dữ liệu và gửi Quản trị viên xét duyệt.'),
                        '',
                        { key: 'import-confirm-save', replace: true },
                    );
                },
                onError: (err) => {
                    const msg = getErrorMessage(err);
                    setConfirmError(msg);
                    notify.apiError(
                        err,
                        isAdmin ? tr('Chưa tải và mapping được nội dung') : tr('Chưa gửi duyệt được nội dung'),
                        { key: 'import-confirm-save', replace: true },
                    );
                },
            }
        );
    }

    // Unwrap response an toàn: hỗ trợ cả { isSuccess, result } lẫn trực tiếp result
    const rawData = preview.data;
    const result = rawData?.result ?? rawData;
    const sheets = result?.sheets ?? [];
    const importedAudioUrls = mediaUrlsFromSheets(sheets, 'audio');
    const importedImageUrls = mediaUrlsFromSheets(sheets, 'image');
    const sheet = sheets[activeSheet];

    const totals = Object.fromEntries(
        ACTIONS.map((a) => [a, sheets.reduce((sum, s) => sum + (s[ACTION_META[a].countKey] ?? 0), 0)])
    );

    const visibleRows = (sheet?.rows ?? []).filter((r) => actionFilter === 'All' || r.action === actionFilter);

    const confirmableRows = sheets.flatMap((s) =>
        (s.rows ?? [])
            .filter((row) =>
                (row.action === 'New' || row.action === 'Modified') &&
                typeof row.payloadJson === 'string' &&
                row.payloadJson.length > 0
            )
            .map((row) => ({
                entityType: s.entityType,
                action: row.action,
                targetEntityId: row.targetEntityId ?? 0,
                rowKey: row.rowKey ?? '',
                sourceRowNumber: row.sourceRowNumber ?? 0,
                payloadJson: row.payloadJson,
                changedFields: row.changedFields ?? {},
            }))
    );

    const canSaveDraft = !busy && !hasChanges && Boolean(batchId && file && !confirmResult) && confirmableRows.length > 0;
    const canSendForReview = !busy && !hasChanges && !submitReview.isSuccess &&
        (Boolean(confirmResult?.batchId) || canSaveDraft);

    async function pickFile(f) {
        if (busy) return;
        if (hasChanges && !(await confirmAction({ title: 'Đổi tệp Excel?', description: 'Các ô bạn đã sửa nhưng chưa áp dụng sẽ bị bỏ.', confirmLabel: 'Đổi tệp', tone: 'brand' }))) return;
        setChanges({});
        setHasEditedFile(false);
        applyWorkbook.reset();
        workbookPreview.reset();
        setShowWorkbook(false);
        preview.reset();
        confirmImport.reset();
        submitReview.reset();
        setBatchId(null);
        setConfirmResult(null);
        setConfirmError('');
        setFileError('');
        if (!f) return setFile(null);
        if (!/\.xlsx$/i.test(f.name)) {
            setFile(null);
            return setFileError('Chỉ hỗ trợ file Excel .xlsx.');
        }
        setFile(f);
    }

    function handleSubmit(e) {
        e.preventDefault();
        if (!file || busy || hasChanges) return;
        setShowWorkbook(false);
        setBatchId(null);
        setConfirmResult(null);
        setConfirmError('');
        submitReview.reset();
        notify.loading('Đang phân tích và đối chiếu tệp Excel…', '', { key: 'import-preview', maxWaitMs: 45000 });
        preview.mutate(
            { file, entityType },
            {
                onSuccess: () => {
                    setBatchId(crypto.randomUUID());
                    setActiveSheet(0);
                    setActionFilter('All');
                    notify.success('Đã xem trước dữ liệu nhập.', '', { key: 'import-preview', replace: true });
                },
                onError: (err) => notify.apiError(err, 'Không xem trước được tệp Excel', { key: 'import-preview', replace: true }),
            }
        );
    }

    return (
        <ContentAuthorShell pathname={pathname} breadcrumb={tr('Nhập học liệu')}>
        <PageContainer as="div" width="default" className="space-y-4">
            <h1 className="sr-only">{tr('Nhập học liệu')}</h1>

            <UnifiedToolbar
                ariaLabel={tr('Nhập học liệu')}
                title={tr('Nhập học liệu')}
                tabs={{
                    label: tr('Chế độ nhập liệu'),
                    value: importMode,
                    onChange: setImportMode,
                    tabs: [
                        { value: 'zip-excel', label: tr('ZIP Excel + MP3 + ảnh') },
                        { value: 'legacy-excel', label: tr('Nhập bảng tính giáo trình') },
                    ],
                }}
                actions={
                    <div className="flex flex-wrap items-center gap-2">
                        <Button variant="secondary" size="md" icon={History} onClick={() => navigate(`?view=history&mode=${importMode}`)}>
                            {tr('Lịch sử nhập liệu')}
                        </Button>
                        <Button variant="outline" size="md" icon={FilePlus2} onClick={() => navigate('/lesson-cms/')}>
                            {tr('Quản lý bài học')}
                        </Button>
                    </div>
                }
            />

            <div hidden={importMode !== 'zip-excel'}>
                <ZipExcelImportPanel active={importMode === 'zip-excel'} />
            </div>
            {importMode === 'zip-excel' ? null : (
            <>
            {(!entityType || entityType === 'MockTest') && <ListeningAudioUpload />}
            <ContentImageUpload />

            {/* ---- Upload Card ---- */}
            <form onSubmit={handleSubmit} className="rounded-xl border border-rp-line bg-white p-5">
                <div className="grid gap-4 md:grid-cols-[1fr_240px]">
                    <div
                        role="button"
                        tabIndex={0}
                        onClick={() => inputRef.current?.click()}
                        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && inputRef.current?.click()}
                        onDragOver={(e) => {
                            e.preventDefault();
                            setDragOver(true);
                        }}
                        onDragLeave={() => setDragOver(false)}
                        onDrop={(e) => {
                            e.preventDefault();
                            setDragOver(false);
                            pickFile(e.dataTransfer.files?.[0]);
                        }}
                        className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-7 text-center transition-colors ${dragOver ? 'border-rp-brand-strong bg-rp-brand-tint' : 'border-rp-line bg-white hover:border-rp-brand-border'
                            }`}
                    >
                        <input
                            ref={inputRef}
                            type="file"
                            accept=".xlsx"
                            className="hidden"
                            onChange={(e) => {
                                pickFile(e.target.files?.[0]);
                                e.target.value = '';
                            }}
                        />
                        {file ? (
                            <div className="flex flex-col items-center">
                                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 mb-1">
                                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                                    </svg>
                                </div>
                                <div className="text-sm font-semibold text-slate-900">{file.name}</div>
                                <div className="mt-0.5 text-xs text-slate-500">{trf('{0} KB · Bấm để đổi file khác', { 0: (file.size / 1024).toFixed(0) })}</div>
                            </div>
                        ) : (
                            <div className="flex flex-col items-center">
                                <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-full bg-rp-brand-tint text-rp-brand-strong">
                                    <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                                    </svg>
                                </div>
                                <div className="text-sm font-medium text-rp-text">{tr('Kéo thả file .xlsx vào đây')}</div>
                                <div className="mt-0.5 text-xs text-rp-text-muted">{tr('hoặc bấm vào khung để duyệt file từ máy tính')}</div>
                            </div>
                        )}
                    </div>

                    <div className="flex flex-col justify-between gap-3">
                        <div className="space-y-1.5 text-sm">
                            <span className="block font-medium text-rp-text">{tr('Loại nội dung')}</span>
                            <CustomSelect
                                disabled={busy}
                                value={entityType}
                                aria-label={tr('Loại nội dung')}
                                onChange={(value) => {
                                    setEntityType(value);
                                    preview.reset();
                                }}
                                options={[
                                    { value: '', label: tr('Tất cả') },
                                    ...CONTENT_IMPORT_TYPES.map((t) => ({
                                        value: t.value,
                                        label: trf('Chỉ {0}', { 0: t.label }),
                                    })),
                                ]}
                            />
                        </div>
                        <Button
                            type="submit"
                            variant="primary"
                            disabled={!file || busy || hasChanges}
                            loading={preview.isPending}
                            className="w-full"
                        >
                            {preview.isPending ? tr('Đang kiểm tra & so sánh…') : tr('Xem trước & So sánh')}
                        </Button>
                        <button type="button" disabled={!file || busy} aria-expanded={showWorkbook}
                            onClick={() => showWorkbook ? setShowWorkbook(false) : openWorkbook()}
                            className="w-full rounded-xl border border-rp-line bg-white px-4 py-2.5 text-sm font-semibold text-rp-brand-strong disabled:opacity-50">
                            {showWorkbook ? tr('Ẩn nội dung Excel') : tr('Xem nội dung Excel')}
                        </button>
                        {hasEditedFile && <button type="button" disabled={hasChanges || busy} onClick={downloadEditedFile}
                            className="w-full rounded-xl border border-rp-line px-4 py-2 text-sm font-semibold text-rp-brand-strong disabled:opacity-50">
                            {tr('Tải file đã sửa')}
                        </button>}
                        {hasChanges && !showWorkbook && <p className="text-sm text-amber-800">{tr('Mở nội dung Excel để áp dụng các ô đã sửa.')}</p>}
                    </div>
                </div>

                {(fileError || preview.isError) && (
                    <Banner tone="danger" className="mt-4">
                        {fileError || getErrorMessage(preview.error)}
                    </Banner>
                )}
            </form>

            {importedImageUrls.length > 0 && <details className="rounded-xl border border-rp-line bg-white p-4 text-sm">
                <summary className="cursor-pointer font-semibold text-primary">Ảnh đã gắn trong bảng tính ({importedImageUrls.length})</summary>
                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                    {importedImageUrls.map(url => <figure key={url} className="rounded-lg border border-rp-line p-2">
                        <img src={url} alt="Ảnh nội dung nhập liệu" loading="lazy" className="max-h-48 w-full object-contain" />
                        <figcaption className="mt-1 break-all text-xs text-slate-500">{url}</figcaption>
                    </figure>)}
                </div>
            </details>}

            {importedAudioUrls.length > 0 && <details className="rounded-xl border border-rp-line bg-white p-4 text-sm">
                <summary className="cursor-pointer font-semibold text-primary">Bản chép lời âm thanh ({importedAudioUrls.length})</summary>
                <p className="mt-2 text-slate-600">Bản chép lời được lưu theo câu nghe để hỗ trợ kiểm tra và giải thích đáp án.</p>
                {importedAudioUrls.map(url => <div key={url} className="mt-3">
                    <p className="break-all text-xs text-slate-500">{url}</p>
                    <AudioTranscriptPanel audioUrl={url} />
                </div>)}
            </details>}

            <div hidden={!showWorkbook}>
                {workbookPreview.isPending && <p role="status" className="text-sm text-slate-600">{tr('Đang đọc các trang tính…')}</p>}
                {workbookPreview.isError && <Banner tone="danger">
                    <div className="flex flex-wrap items-center gap-2">
                        <span>{getErrorMessage(workbookPreview.error)}</span>
                        <Button type="button" size="xs" variant="outline" onClick={openWorkbook}>{tr('Thử lại')}</Button>
                    </div>
                </Banner>}
                {workbookPreview.data && <WorkbookPreview workbook={workbookPreview.data} changes={changes} onCellChange={changeCell}
                    busy={busy} applyError={applyWorkbook.error} onApply={() => applyWorkbook.mutate()}
                    onDiscard={() => { setChanges({}); applyWorkbook.reset(); }} />}
            </div>

            {/* ---- Kết quả & So sánh ---- */}
            {result && (
                <section className="space-y-5 animate-fade-in">
                    {/* Header kết quả */}
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rp-line bg-white px-5 py-4 shadow-sm">
                        <div>
                            <div className="flex items-center gap-2">
                                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500"></span>
                                <h2 className="text-base font-bold text-rp-text">
                                    {tr('Kết quả kiểm tra:')}{' '}<span className="text-rp-brand-strong">{result.fileName}</span>
                                </h2>
                            </div>
                            <p className="mt-0.5 text-xs text-slate-500">
                                {trf('Tổng số {0} trang tính được đọc', { 0: result.sourceSheets?.length ?? sheets.length })}
                            </p>
                        </div>
                        <span className="inline-flex items-center rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 ring-1 ring-inset ring-amber-200">
                            {(submitReview.isSuccess || confirmResult)
                              ? (isAdmin ? tr('Đã xuất bản') : tr('Đã gửi duyệt'))
                              : (isAdmin ? tr('Chưa tải lên') : tr('Chưa gửi duyệt'))}
                        </span>
                    </div>

                    {result.sourceSheets?.length > 0 && <div className="rounded-2xl border border-rp-line bg-white p-4 shadow-sm">
                        <h3 className="m-0 text-sm font-bold text-rp-text">{tr('Các sheet trong file Excel')}</h3>
                        <div className="mt-3 flex flex-wrap gap-2">
                            {result.sourceSheets.map((source) => <span key={source.sheetName}
                                className="rounded-lg border border-rp-line bg-rp-bg-2 px-3 py-1.5 text-xs text-rp-text">
                                <strong>{source.sheetName}</strong> · {trf('{0} dòng dữ liệu', { 0: source.dataRows })}
                            </span>)}
                        </div>
                    </div>}

                    {/* Summary Cards */}
                    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                        {ACTIONS.map((a) => (
                            <SummaryCard
                                key={a}
                                action={a}
                                value={totals[a]}
                                active={actionFilter === a}
                                onClick={() => setActionFilter(actionFilter === a ? 'All' : a)}
                            />
                        ))}
                    </div>

                    {/* Xác nhận gửi duyệt */}
                    <div className="rounded-2xl border border-rp-line bg-white p-4 shadow-sm space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <h3 className="text-sm font-bold text-rp-text">
                                  {isAdmin ? tr('Tải nội dung lên hệ thống') : tr('Gửi Quản trị viên xét duyệt')}
                                </h3>
                                <p className="mt-1 text-xs text-rp-text-muted">
                                   {isAdmin
                                     ? trf('{0} dòng mới hoặc thay đổi sẵn sàng tải lên và tự động mapping. Các dòng lỗi và không đổi được bỏ qua.', { 0: confirmableRows.length })
                                     : trf('{0} dòng mới hoặc thay đổi đủ điều kiện gửi duyệt. Các dòng lỗi và không đổi được bỏ qua.', { 0: confirmableRows.length })}
                                </p>
                            </div>
                            <div className="flex flex-wrap gap-2">
                                {!submitReview.isSuccess && !confirmResult && (
                                    <Button
                                        type="button"
                                        variant="primary"
                                        loading={confirmImport.isPending || submitReview.isPending}
                                        disabled={!canSendForReview}
                                        onClick={submitImportedRows}
                                    >
                                        {isAdmin ? tr('Tải nội dung') : tr('Xác nhận & gửi duyệt')}
                                    </Button>
                                )}
                            </div>
                        </div>
                        {confirmError && (
                            <Banner tone="danger">{confirmError}</Banner>
                        )}
                        {submitReview.isError && (
                            <Banner tone="danger">
                               {trf('Gửi duyệt chưa thành công. {0}', { 0: getErrorMessage(submitReview.error) })}
                            </Banner>
                        )}
                        {confirmResult && (
                            <Banner tone="success">
                                <p className="font-semibold">
                                    {isAdmin
                                      ? tr('Đã tải nội dung và tự động mapping lên hệ thống.')
                                      : tr('Đã nhập dữ liệu và gửi Quản trị viên xét duyệt.')}
                                    {confirmResult.skippedCount > 0 && ` ${trf('Đã bỏ qua {0} dòng không hợp lệ.', { 0: confirmResult.skippedCount })}`}
                                </p>
                                <Link to={'?view=history&batchId=' + confirmResult.batchId} className="mt-2 inline-block font-semibold underline">
                                    {tr('Mở lô nhập liệu và xem trạng thái')}
                                </Link>
                            </Banner>
                        )}
                    </div>

                    {/* Tabs chuyển đổi giữa các sheet (Kanji, Vocabulary, Grammar, Lesson,...) */}
                    <div role="tablist" className="flex flex-wrap gap-2 border-b border-slate-200 pb-px">
                        {sheets.map((s, i) => {
                            const isSelected = i === activeSheet;
                            return (
                                <button
                                    key={s.sheetName}
                                    role="tab"
                                    aria-selected={isSelected}
                                    onClick={() => {
                                        setActiveSheet(i);
                                        setActionFilter('All');
                                    }}
                                    className={`flex items-center gap-2 rounded-t-xl px-4 py-2.5 text-sm font-semibold transition-all border-b-2 ${isSelected
                                        ? 'border-rp-brand-strong bg-rp-brand-tint/60 text-rp-brand-strong border-b-2'
                                        : 'border-transparent text-rp-text-2 hover:bg-rp-bg-2 hover:text-rp-text'
                                        }`}
                                >
                                    <span>{s.sheetName === 'Placement Test'
                                        ? tr('Bài đánh giá đầu vào')
                                        : ENTITY_LABELS[s.entityType] ?? s.sheetName}</span>
                                    <span className="text-xs font-medium tabular-nums text-rp-text-muted">({s.totalRows})</span>
                                    {s.errorCount > 0 && (
                                        <span className="rounded-full bg-rose-100 px-1.5 py-0.5 text-xs font-bold text-rose-700">
                                           {trf('{0} lỗi', { 0: s.errorCount })}
                                        </span>
                                    )}
                                    {s.modifiedCount > 0 && (
                                        <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-xs font-bold text-amber-800">
                                           {trf('{0} đổi', { 0: s.modifiedCount })}
                                        </span>
                                    )}
                                </button>
                            );
                        })}
                    </div>

                    {/* Sheet chi tiết */}
                    {sheet && (
                        <div className="space-y-3">
                            {/* Bộ lọc trạng thái */}
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <div className="flex flex-wrap gap-2">
                                    {['All', ...ACTIONS].map((a) => {
                                        const count = a === 'All' ? sheet.totalRows : sheet[ACTION_META[a].countKey];
                                        const active = actionFilter === a;
                                        return (
                                            <button
                                                key={a}
                                                aria-pressed={active}
                                                onClick={() => setActionFilter(a)}
                                                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ring-1 ring-inset transition-colors ${active
                                                    ? 'bg-slate-900 text-white ring-slate-900'
                                                    : 'bg-white text-slate-600 ring-slate-200 hover:bg-slate-50'
                                                    }`}
                                            >
                                                {a === 'All' ? tr('Tất cả') : ACTION_META[a].label} · {count}
                                            </button>
                                        );
                                    })}
                                </div>
                                <div className="text-xs text-slate-500">
                                   {trf('Đang hiển thị {0}/{1} dòng', { 0: visibleRows.length, 1: sheet.totalRows })}
                                </div>
                            </div>

                            {/* Bảng so sánh dữ liệu */}
                            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                                <div className="overflow-x-auto">
                                    <table className="w-full text-left text-sm">
                                        <thead className="border-b border-rp-brand-border/80 bg-rp-table-head text-[12.5px] font-semibold text-rp-brand-strong">
                                            <tr>
                                                <th scope="col" className="px-4 py-3 text-center align-middle whitespace-nowrap">{tr('Dòng')}</th>
                                                <th scope="col" className="px-4 py-3 text-left align-middle whitespace-nowrap">{tr('Nội dung chính')}</th>
                                                <th scope="col" className="px-4 py-3 text-center align-middle whitespace-nowrap">{tr('Trạng thái')}</th>
                                                <th scope="col" className="px-4 py-3 text-left align-middle">{tr('Thay đổi & chi tiết')}</th>
                                                <th scope="col" className="px-4 py-3 text-center align-middle whitespace-nowrap">{tr('Thao tác')}</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                            {visibleRows.map((row) => {
                                                const isModified = row.action === 'Modified';
                                                const isError = row.action === 'Error';
                                                return (
                                                    <tr
                                                        key={row.sourceRowNumber}
                                                        className={`transition-colors ${isError
                                                            ? 'bg-rose-50/30 hover:bg-rose-50/50'
                                                            : isModified
                                                                ? 'bg-amber-50/20 hover:bg-amber-50/40'
                                                                : 'hover:bg-slate-50/60'
                                                            }`}
                                                    >
                                                        <td className="px-4 py-3.5 text-center align-middle tabular-nums text-xs font-mono text-slate-400 whitespace-nowrap">
                                                            {row.sourceRowNumber}
                                                        </td>
                                                        <td className="px-4 py-3.5 text-left align-middle">
                                                            <div className="font-bold text-slate-900 break-words text-base">
                                                                {row.rowKey}
                                                            </div>
                                                        </td>
                                                        <td className="px-4 py-3.5 text-center align-middle whitespace-nowrap">
                                                            <ActionBadge action={row.action} />
                                                        </td>
                                                        <td className="px-4 py-3.5 text-left align-middle">
                                                            <RowDetail
                                                                row={row}
                                                                onOpenDiff={() => setSelectedDiffRow(row)}
                                                            />
                                                        </td>
                                                        <td className="px-4 py-3.5 text-center align-middle whitespace-nowrap">
                                                            <IconActionButton
                                                                kind="view"
                                                                tooltip={tr('Xem chi tiết')}
                                                                onClick={() => setSelectedDiffRow(row)}
                                                            />
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                            {visibleRows.length === 0 && (
                                                <tr>
                                                    <td colSpan={5} className="px-4 py-8">
                                                        <EmptyState
                                                            variant="inline"
                                                            size="sm"
                                                            illustration="search"
                                                            title={tr('Không có dòng nào phù hợp với bộ lọc này.')}
                                                        />
                                                    </td>
                                                </tr>
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        </div>
                    )}
                </section>
            )}

            {/* Modal so sánh đối chiếu chi tiết */}
            {selectedDiffRow && (
                <DiffModal
                    row={selectedDiffRow}
                    entityType={sheet?.entityType}
                    onClose={() => setSelectedDiffRow(null)}
                />
            )}
            </>
            )}
        </PageContainer>
        </ContentAuthorShell>
    );
}

function ImportWorkspace({ visible }) {
    const [opened, setOpened] = useState(visible);
    if (visible && !opened) setOpened(true);
    if (!visible && !opened) return null;

    // Keep the file, edits, and pending requests mounted when the author switches pages.
    return <div hidden={!visible}><ContentImportPreviewPage /></div>;
}

export function PersistentContentImport() {
    const { isAuthenticated, user, hasAnyRole } = useAuth();
    const bulkImport = useMatch('/bulk-import');
    const contentStudio = useMatch('/content-studio');
    const [params] = useSearchParams();
    if (!isAuthenticated || !hasAnyRole(['ContentAuthor', 'Admin'])) return null;

    const visible = Boolean(bulkImport || contentStudio) && params.get('view') !== 'history';
    return <ImportWorkspace key={user?.userId} visible={visible} />;
}

export default function ContentImportPage() {
    const [params] = useSearchParams();
    return params.get('view') === 'history' ? <AuthorImportHistory /> : null;
}
