import { useEffect, useId, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Eye, Pencil, Send } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { api } from '@/api/client.js';
import { Button, Modal, notify } from '@/components/ui';
import ExamWorkspace from '@/features/content-author/components/ExamWorkspace.jsx';
import { ContentForm } from '@/features/content-author/components/ManualContentForm.jsx';
import { useAuthorLookups } from '@/features/content-author/hooks/useAuthorLookups.js';
import { normalizeKeys } from '@/features/content-author/utils/contentModel.js';
import { invalidateSidebarCounters } from '@/features/sidebar-counters/api/sidebarCountersApi.js';
import { useLocale } from '@/locales/locale.js';

export default function PracticeSetsPage() {
  const { tr } = useLocale();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const sourceParam = searchParams.get('source');
  const editIdParam = searchParams.get('editId');
  const { data: lookupsData } = useAuthorLookups();

  const formId = useId();
  const [legacyExerciseModal, setLegacyExerciseModal] = useState(null);
  const [legacyPreviewMode, setLegacyPreviewMode] = useState(false);
  const handledRef = useRef('');

  useEffect(() => {
    if (sourceParam !== 'lesson-exercise' || !editIdParam) return;
    if (handledRef.current === editIdParam) return;
    handledRef.current = editIdParam;
    let active = true;
    api
      .get(`/content-author/manual/items/detail/${editIdParam}`)
      .then((res) => {
        if (!active) return;
        setLegacyExerciseModal({
          id: editIdParam,
          initial: normalizeKeys(res?.result ?? res),
        });
      })
      .catch((err) => {
        if (active) notify.apiError(err, tr('Không mở được bài luyện tập cũ'));
      });
    return () => {
      active = false;
    };
  }, [editIdParam, sourceParam, tr]);

  const submitLegacyExercise = useMutation({
    mutationFn: (payload) =>
      api.put(`/content-author/manual/items/PracticeExercise/${legacyExerciseModal.id}?submitForReview=true`, payload),
    onSuccess: async () => {
      setLegacyExerciseModal(null);
      const next = new URLSearchParams(searchParams);
      next.delete('source');
      next.delete('editId');
      setSearchParams(next, { replace: true });
      notify.success(tr('Đã cập nhật và gửi duyệt bài luyện tập.'));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['content-approvals-mine'] }),
        invalidateSidebarCounters(queryClient),
      ]);
    },
    onError: (err) => notify.apiError(err, tr('Không gửi duyệt được bài luyện tập')),
  });

  return (
    <>
      <ExamWorkspace mode="practice" />

      <Modal
        variant="form"
        open={Boolean(legacyExerciseModal)}
        onClose={() => {
          setLegacyPreviewMode(false);
          setLegacyExerciseModal(null);
          const next = new URLSearchParams(searchParams);
          next.delete('source');
          next.delete('editId');
          setSearchParams(next, { replace: true });
        }}
        dismissible={!submitLegacyExercise.isPending}
        title={tr('Chỉnh sửa bài luyện tập gắn bài học')}
        size="xl"
        footer={legacyExerciseModal ? (
          <div className="flex w-full flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={submitLegacyExercise.isPending}
              onClick={() => {
                setLegacyPreviewMode(false);
                setLegacyExerciseModal(null);
              }}
            >
              {tr('Hủy')}
            </Button>
            <Button
              type="button"
              variant={legacyPreviewMode ? 'secondary' : 'outline'}
              icon={legacyPreviewMode ? Pencil : Eye}
              disabled={submitLegacyExercise.isPending}
              onClick={() => setLegacyPreviewMode((prev) => !prev)}
            >
              {legacyPreviewMode ? tr('Quay lại chỉnh sửa') : tr('Xem trước')}
            </Button>
            <Button
              type="submit"
              form={formId}
              variant="primary"
              icon={Send}
              loading={submitLegacyExercise.isPending}
              disabled={submitLegacyExercise.isPending}
            >
              {tr('Gửi duyệt')}
            </Button>
          </div>
        ) : null}
      >
        {legacyExerciseModal && lookupsData && (
          <div className="rounded-rp-card border border-rp-line bg-rp-surface p-4 shadow-rp-card sm:p-5">
            <ContentForm
              formId={formId}
              hideFooter
              previewMode={legacyPreviewMode}
              onPreviewModeChange={setLegacyPreviewMode}
              type="PracticeExercise"
              record={{ id: Number(legacyExerciseModal.id) }}
              initial={legacyExerciseModal.initial}
              lookups={lookupsData}
              save={submitLegacyExercise}
              saveAndSubmit={submitLegacyExercise}
              close={() => {
                setLegacyPreviewMode(false);
                setLegacyExerciseModal(null);
              }}
            />
          </div>
        )}
      </Modal>
    </>
  );
}
