import { useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui';
import { getSessionRecording, getSessionRecordingDownloadUrl } from '@/features/cohorts/api/cohortApi.js';
import { useLocale } from '@/locales/locale.js';

export default function SessionRecordingPlayer({ sessionId, compact = false, allowDownload = false }) {
  const { tr } = useLocale();
  const [expanded, setExpanded] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState(false);
  const playerId = useId();
  const recordingQuery = useQuery({
    queryKey: ['session-recording', sessionId],
    queryFn: () => getSessionRecording(sessionId),
    enabled: sessionId != null,
    staleTime: 0,
    retry: false,
  });

  const handleDownload = async () => {
    if (downloading) return;
    setDownloadError(false);
    setDownloading(true);
    try {
      const recording = await getSessionRecordingDownloadUrl(sessionId);
      if (!recording?.recordingUrl) throw new Error('SESSION_RECORDING_DOWNLOAD_UNAVAILABLE');
      window.location.assign(recording.recordingUrl);
    } catch {
      setDownloadError(true);
    } finally {
      setDownloading(false);
    }
  };
  const downloadFailure = downloadError
    ? <p role="alert" className="m-0 text-xs text-rp-danger">{tr('Chưa tải được bản ghi buổi học. Vui lòng thử lại.')}</p>
    : null;

  if (sessionId == null) return null;
  if (recordingQuery.isPending) {
    if (compact) return null;
    return <p role="status" className="m-0 text-xs text-rp-text-muted">{tr('Đang tải bản ghi buổi học…')}</p>;
  }
  if (recordingQuery.isError) {
    if (compact) {
      return (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-xs text-rp-danger">
          <span>{tr('Chưa tải được bản ghi buổi học.')}</span>
          <Button
            variant="secondary"
            size="sm"
            loading={recordingQuery.isFetching}
            onClick={() => recordingQuery.refetch()}
          >
            {tr('Thử lại')}
          </Button>
        </div>
      );
    }
    return (
      <div role="alert" className="flex flex-wrap items-center gap-2 text-xs text-rp-danger">
        <span>{tr('Chưa tải được bản ghi buổi học.')}</span>
        <Button
          variant="secondary"
          size="sm"
          loading={recordingQuery.isFetching}
          onClick={() => recordingQuery.refetch()}
        >
          {tr('Thử lại')}
        </Button>
      </div>
    );
  }

  const recordingUrl = recordingQuery.data?.recordingUrl;
  if (!recordingUrl) return null;

  if (compact) {
    return (
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            aria-expanded={expanded}
            aria-controls={playerId}
            onClick={() => setExpanded((value) => !value)}
          >
            {tr(expanded ? 'Ẩn bản ghi' : 'Xem bản ghi')}
          </Button>
          {allowDownload && (
            <Button variant="secondary" size="sm" icon={Download} loading={downloading} onClick={handleDownload}>
              {tr('Tải bản ghi buổi học')}
            </Button>
          )}
        </div>
        {downloadFailure}
        {expanded && <video id={playerId} controls preload="metadata" src={recordingUrl} className="w-full rounded-lg" />}
      </div>
    );
  }

  return (
    <section className="space-y-2">
      <h3 className="m-0 text-sm font-semibold text-rp-text">{tr('Bản ghi buổi học')}</h3>
      {allowDownload && (
        <Button variant="secondary" size="sm" icon={Download} loading={downloading} onClick={handleDownload}>
          {tr('Tải bản ghi buổi học')}
        </Button>
      )}
      {downloadFailure}
      <video controls preload="metadata" src={recordingUrl} className="w-full rounded-lg" />
    </section>
  );
}
