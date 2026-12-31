import { api } from '@/api/client.js';
import { describeApiError } from '@/api/apiErrors.js';
import { isAiDraftUnavailable } from '@/features/homework/utils/homeworkModel.js';
import { downloadBlobFile } from '@/features/scheduling/utils/attachmentHelpers.js';

const root = '/study-courses';
const multipart = {
  transformRequest: [(data, headers) => {
    delete headers['Content-Type'];
    return data;
  }],
};

export const courseGet = async (path = '') => (await api.get(root + path)).result;
export const coursePost = async (path, body = {}) => (await api.post(root + path, body)).result;

export const getSessionRecording = async (sessionId) => {
  try {
    return (await api.get(`/sessions/${encodeURIComponent(sessionId)}/recording`)).result;
  } catch (error) {
    if (error?.status === 404) return null;
    throw error;
  }
};

export const getSessionRecordingDownloadUrl = async (sessionId) =>
  (await api.get(`/sessions/${encodeURIComponent(sessionId)}/recording/download`)).result;

export const uploadSessionRecording = async (sessionId, file, durationSeconds, onProgress) => {
  const form = new FormData();
  form.append('file', file);
  form.append('durationSeconds', String(durationSeconds));
  return (await api.post(
    `/sessions/${encodeURIComponent(sessionId)}/recording`,
    form,
    { ...multipartConfig(onProgress), timeout: 10 * 60_000 },
  )).result;
};

export const getCohortSessionLessons = async (cohortId, sessionId) =>
  (await api.get(`${root}/cohorts/${cohortId}/sessions/${sessionId}/learning-materials`)).result;
export const prepareCohortSessionLessons = async (cohortId, sessionId, lessonIds) =>
  (await api.put(`${root}/cohorts/${cohortId}/sessions/${sessionId}/learning-materials`, { lessonIds })).result;

const COHORT_FILTER_KEYS = ['mentorId', 'level', 'skillFocus', 'sessionsPerWeek', 'intensity', 'weekday', 'fromTime', 'toTime'];

/** Bỏ tham số rỗng; chỉ gửi các bộ lọc mà máy chủ hỗ trợ. */
export function cohortQueryParams(params = {}) {
  const out = {};
  for (const key of COHORT_FILTER_KEYS) {
    const value = params?.[key];
    if (value === undefined || value === null || value === '' || value === 'ALL') continue;
    out[key] = ['mentorId', 'weekday', 'sessionsPerWeek'].includes(key) ? Number(value) : String(value);
  }
  return out;
}

export const getCohorts = async (params) => {
  const query = cohortQueryParams(params);
  const config = Object.keys(query).length ? { params: query } : undefined;
  return (await api.get(`${root}/cohorts`, config)).result || [];
};

export const getCohortMentorInvitations = async (cohortId) =>
  (await api.get(`${root}/cohort-mentor-invitations`, { params: cohortId ? { cohortId } : undefined })).result || [];
export const getAdminCohortMentorCandidates = async (body) =>
  (await api.post(`${root}/cohorts/mentor-candidates`, body)).result || [];
export const createAdminCohort = async (body, preparationZip) => {
  if (!preparationZip) {
    return (await api.post(`${root}/cohorts`, body)).result;
  }
  const form = new FormData();
  form.append('payload', JSON.stringify(body));
  form.append('preparationZip', preparationZip);
  return (await api.post(`${root}/cohorts`, form, multipartConfig())).result;
};
export const uploadCohortPreparationZip = async (cohortId, file) => {
  const form = new FormData();
  form.append('file', file);
  return (await api.put(`${root}/cohorts/${cohortId}/preparation-zip`, form, {
    ...multipartConfig(),
    timeout: 10 * 60_000,
  })).result;
};
export const getCohortPreparationZip = async (cohortId) =>
  (await api.get(`${root}/cohorts/${cohortId}/preparation-zip`)).result;
export const downloadCohortPreparationZip = async (cohortId, fallbackFileName = '') => {
  const info = await getCohortPreparationZip(cohortId);
  const fileName = info?.fileName || fallbackFileName || `Tai-lieu-chuan-bi-lop-${cohortId}.zip`;
  const url = String(info?.downloadUrl || '');
  if (!url) throw new Error('Không tìm thấy liên kết tải tài liệu chuẩn bị.');
  if (url.startsWith('/')) {
    const blob = await api.get(`${root}/cohorts/${cohortId}/preparation-zip/download`, {
      responseType: 'blob',
      timeout: 10 * 60_000,
    });
    downloadBlobFile(blob, fileName, 'application/zip');
    return info;
  }
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  return info;
};

export const getCohortPreparationMaterials = async (cohortId) =>
  (await api.get(`${root}/cohorts/${cohortId}/preparation-materials`)).result;

export const discardCohortPreparationDraft = async (draftToken) =>
  (await api.delete(`${root}/cohorts/preparation-materials/drafts`, {
    params: { token: draftToken },
  })).result;

export const deleteCohortPreparationMaterial = async (cohortId, materialKey) =>
  (await api.delete(`${root}/cohorts/${cohortId}/preparation-materials/${encodeURIComponent(materialKey)}`)).result;

export const downloadCohortPreparationMaterial = async (cohortId, materialKey, fallbackFileName = '', contentType = '') => {
  const blob = await api.get(
    `${root}/cohorts/${cohortId}/preparation-materials/${encodeURIComponent(materialKey)}/download`,
    {
      responseType: 'blob',
      timeout: 10 * 60_000,
    },
  );
  downloadBlobFile(blob, fallbackFileName || `tai-lieu-${cohortId}`, contentType || undefined);
};

export async function uploadCohortPreparationFileChunked(
  file,
  {
    cohortId = null,
    replaceFileKey = null,
    replaceLegacy = false,
    resumeUploadId = null,
    onSessionReady = null,
    onProgress = null,
    signal = null,
  } = {},
) {
  const isCohort = cohortId != null;
  const initUrl = isCohort
    ? `${root}/cohorts/${cohortId}/preparation-materials/init`
    : `${root}/cohorts/preparation-materials/drafts/init`;

  let uploadId = resumeUploadId || null;
  let chunkSizeBytes = 4 * 1024 * 1024;
  let totalChunks = Math.max(1, Math.ceil(file.size / chunkSizeBytes));
  let uploadedIndices = new Set();

  if (uploadId) {
    try {
      const statusUrl = isCohort
        ? `${root}/cohorts/${cohortId}/preparation-materials/uploads/${uploadId}`
        : `${root}/cohorts/preparation-materials/drafts/${uploadId}`;
      const status = (await api.get(statusUrl, { signal })).result;
      if (status?.uploadId && Number(status.sizeBytes) === Number(file.size)) {
        chunkSizeBytes = Number(status.chunkSizeBytes) || chunkSizeBytes;
        totalChunks = Number(status.totalChunks) || totalChunks;
        uploadedIndices = new Set(status.uploadedChunkIndices || []);
      } else {
        uploadId = null;
      }
    } catch {
      uploadId = null;
    }
  }

  if (!uploadId) {
    const init = (await api.post(
      initUrl,
      { fileName: file.name, sizeBytes: file.size },
      { timeout: 60_000, signal },
    )).result;
    uploadId = init.uploadId;
    chunkSizeBytes = Number(init.chunkSizeBytes) || chunkSizeBytes;
    totalChunks = Number(init.totalChunks) || totalChunks;
    onSessionReady?.({ uploadId, chunkSizeBytes, totalChunks });
  }

  let alreadyUploadedBytes = 0;
  for (const idx of uploadedIndices) {
    const start = idx * chunkSizeBytes;
    const end = Math.min(file.size, start + chunkSizeBytes);
    alreadyUploadedBytes += Math.max(0, end - start);
  }
  onProgress?.(Math.min(99, Math.round((alreadyUploadedBytes / Math.max(1, file.size)) * 100)));

  for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex += 1) {
    if (uploadedIndices.has(chunkIndex)) continue;
    const start = chunkIndex * chunkSizeBytes;
    const end = Math.min(file.size, start + chunkSizeBytes);
    const slice = file.slice(start, end);
    const chunkSize = slice.size;

    const chunkUrl = isCohort
      ? `${root}/cohorts/${cohortId}/preparation-materials/uploads/${uploadId}/chunks/${chunkIndex}`
      : `${root}/cohorts/preparation-materials/drafts/${uploadId}/chunks/${chunkIndex}`;

    await api.put(chunkUrl, slice, {
      headers: { 'Content-Type': 'application/octet-stream' },
      transformRequest: [(data) => data],
      timeout: 120_000,
      signal,
      onUploadProgress: (evt) => {
        const chunkLoaded = Math.min(chunkSize, Number(evt?.loaded || 0));
        const totalLoaded = alreadyUploadedBytes + chunkLoaded;
        const pct = Math.min(98, Math.round((totalLoaded / Math.max(1, file.size)) * 100));
        onProgress?.(pct);
      },
    });
    alreadyUploadedBytes += chunkSize;
    onProgress?.(Math.min(98, Math.round((alreadyUploadedBytes / Math.max(1, file.size)) * 100)));
  }

  onProgress?.(99);
  const completeUrl = isCohort
    ? `${root}/cohorts/${cohortId}/preparation-materials/uploads/${uploadId}/complete`
    : `${root}/cohorts/preparation-materials/drafts/${uploadId}/complete`;
  const params = isCohort
    ? {
        ...(replaceFileKey ? { replaceFileKey } : {}),
        ...(replaceLegacy ? { replaceLegacy: true } : {}),
      }
    : undefined;

  const result = (await api.post(completeUrl, null, {
    params,
    timeout: 10 * 60_000,
    signal,
  })).result;

  onProgress?.(100);
  return result;
}
export const listLevelPreparationZips = async (skillFocus = 'JLPT') =>
  (await api.get('/admin/level-preparation-zips', { params: { skillFocus } })).result || [];
export const getLevelPreparationZip = async (level, skillFocus = 'JLPT') =>
  (await api.get(`/admin/level-preparation-zips/${encodeURIComponent(level)}`, { params: { skillFocus } })).result;
export const uploadLevelPreparationZip = async (level, file, skillFocus = 'JLPT') => {
  const form = new FormData();
  form.append('file', file);
  return (await api.put(`/admin/level-preparation-zips/${encodeURIComponent(level)}`, form, {
    ...multipartConfig(),
    params: { skillFocus },
  })).result;
};
export const listPreparationMaterialPacks = async (params = {}) => {
  const clean = {};
  if (params.level && params.level !== 'ANY') clean.level = params.level;
  if (params.skillFocus && params.skillFocus !== 'ALL') clean.skillFocus = params.skillFocus;
  if (params.search && params.search.trim()) clean.search = params.search.trim();
  return (await api.get('/admin/level-preparation-zips/packs', Object.keys(clean).length ? { params: clean } : undefined)).result || [];
};
export const createPreparationMaterialPack = async ({ title, description, level, skillFocus, isDefaultForTrack, file }) => {
  const form = new FormData();
  form.append('title', title);
  if (description) form.append('description', description);
  form.append('level', level || 'ALL');
  form.append('skillFocus', skillFocus || 'JLPT');
  form.append('isDefaultForTrack', String(Boolean(isDefaultForTrack)));
  form.append('file', file);
  return (await api.post('/admin/level-preparation-zips/packs', form, multipartConfig())).result;
};
export const listPreparationMaterialPackEntries = async (packId) =>
  (await api.get(`/admin/level-preparation-zips/packs/${packId}/entries`)).result;
export const updatePreparationMaterialPack = async (
  packId,
  { title, description, level, skillFocus, isDefaultForTrack, file, removeEntryPaths, addFiles },
) => {
  const form = new FormData();
  form.append('title', title);
  if (description) form.append('description', description);
  form.append('level', level || '');
  form.append('skillFocus', skillFocus || 'JLPT');
  form.append('isDefaultForTrack', String(Boolean(isDefaultForTrack)));
  if (file) form.append('file', file);
  if (Array.isArray(removeEntryPaths) && removeEntryPaths.length > 0) {
    form.append('removeEntryPathsJson', JSON.stringify(removeEntryPaths));
  }
  if (Array.isArray(addFiles) && addFiles.length > 0) {
    for (const f of addFiles) {
      if (f) form.append('addFiles', f);
    }
  }
  return (await api.put(`/admin/level-preparation-zips/packs/${packId}`, form, multipartConfig())).result;
};
export const downloadPreparationMaterialPack = async (packId) =>
  (await api.get(`/admin/level-preparation-zips/packs/${packId}/download`)).result;
export const deletePreparationMaterialPack = async (packId) =>
  (await api.delete(`/admin/level-preparation-zips/packs/${packId}`)).result;
export const inviteCohortMentor = async (cohortId, body) =>
  (await api.post(`${root}/cohorts/${cohortId}/mentor-invitations`, body)).result;
export const acceptCohortMentorInvitation = async (invitationId) =>
  (await api.post(`${root}/cohort-mentor-invitations/${invitationId}/accept`)).result;
export const cancelCohortMentorInvitation = async (invitationId) =>
  (await api.post(`${root}/cohort-mentor-invitations/${invitationId}/cancel`)).result;

export const enrollCohort = async (cohortId, body) =>
  (await api.post(`${root}/cohorts/${cohortId}/enroll`, body)).result;
export const reconcileCoursePayment = async (courseId) =>
  (await api.post(`${root}/${courseId}/payment/reconcile`)).result;
export const cancelCohortEnrollment = async (courseId, reason) =>
  (await api.post(`${root}/${courseId}/cancel-enrollment`, { reason: reason || null })).result;

export const getMyEntitlements = async () =>
  (await api.get(`${root}/my-entitlements`)).result || [];

export const uploadRetakeEvidence = async (id, form) =>
  (await api.post(`${root}/${id}/retake`, form, {
    transformRequest: [(data, headers) => {
      delete headers['Content-Type'];
      return data;
    }],
  })).result;

/** Mentor plan: structured object (goal, focusSkills, content, materials, timeline, guidance) or legacy text. */
export const saveRetakeSupportPlan = async (courseId, requestId, plan) =>
  (await api.post(`${root}/${courseId}/retake/${requestId}/support-plan`,
    typeof plan === 'string' ? { supportPlan: plan } : plan)).result;

export const fetchCohortAttachmentBlob = async (cohortId, index, { download = false } = {}) =>
  api.get(`${root}/cohorts/${cohortId}/attachments/${index}`, {
    params: download ? { download: true } : undefined,
    responseType: 'blob',
  });

export const fetchCohortAttachmentPreview = async (cohortId, index) =>
  (await api.get(`${root}/cohorts/${cohortId}/attachments/${index}/preview`)).result;

export async function openRetakeEvidence(courseId, requestId, { download = true } = {}) {
  const blob = await api.get(`${root}/${courseId}/retake/${requestId}/evidence`, {
    params: download ? { download: true } : undefined,
    responseType: 'blob',
  });
  const ext = blob.type === 'application/pdf' ? 'pdf' : blob.type === 'image/png' ? 'png' : 'jpg';
  downloadBlobFile(blob, `JLPT-${courseId}-${requestId}.${ext}`);
}

export const getCohortHomework = async (cohortId, learnerId) => {
  const params = {};
  if (cohortId) params.cohortId = cohortId;
  if (learnerId) params.learnerId = learnerId;
  return (await api.get('/homework', { params })).result || [];
};

/** Returns the created assignment ids (one per recipient; all share the same giao bài group). */
export const createCohortHomework = async (cohortId, body) =>
  (await api.post(`/homework/cohorts/${cohortId}`, body)).result;

/**
 * Giao bài after private draft uploads have been reviewed by the Mentor.
 * The multipart endpoint also accepts raw files for older clients.
 */
export const createCohortHomeworkWithFiles = async (cohortId, {
  title, instructions, dueAt, targetLearnerIds, answerGuide, promptFiles = [], answerFiles = [],
  promptDraftTokens = [], answerDraftTokens = [], lessonIds = [], practiceExerciseIds = [],
} = {}, { onProgress } = {}) => {
  const form = new FormData();
  form.append('title', title || '');
  if (instructions) form.append('instructions', instructions);
  if (dueAt) form.append('dueAt', dueAt);
  (targetLearnerIds || []).forEach((id) => form.append('targetLearnerIds', String(id)));
  lessonIds.forEach((id) => form.append('lessonIds', String(id)));
  practiceExerciseIds.forEach((id) => form.append('practiceExerciseIds', String(id)));
  if (answerGuide) form.append('answerGuide', answerGuide);
  promptFiles.forEach((file) => form.append('promptFiles', file));
  answerFiles.forEach((file) => form.append('answerFiles', file));
  promptDraftTokens.forEach((token) => form.append('promptDraftTokens', token));
  answerDraftTokens.forEach((token) => form.append('answerDraftTokens', token));
  return (await api.post(`/homework/cohorts/${cohortId}/with-files`, form, multipartConfig(onProgress))).result;
};

export const getHomeworkCatalog = async ({ level, skill, page = 1 } = {}) =>
  (await api.get('/homework/catalog', { params: { level, skill, page } })).result || [];

export const uploadHomeworkDraftFile = async (file, kind = 'Prompt') => {
  const form = new FormData();
  form.append('file', file);
  form.append('kind', kind);
  return (await api.post('/homework/draft-files', form, multipartConfig())).result;
};

export const refreshHomeworkDraftPreview = async (token, kind = 'Prompt') =>
  (await api.get('/homework/draft-files/preview-url', { params: { token, kind } })).result;

export const fetchHomeworkDraftBlob = async (token, kind = 'Prompt') =>
  api.get('/homework/draft-files/preview', { params: { token, kind }, responseType: 'blob' });

export const fetchHomeworkDraftPreview = async (token, kind = 'Prompt') =>
  (await api.get('/homework/draft-files/preview-content', { params: { token, kind } })).result;

export const discardHomeworkDraftFile = async (token, kind = 'Prompt') =>
  (await api.delete('/homework/draft-files', { params: { token, kind } })).result;

/* Homework files — private storage, accessed only through these authenticated endpoints by public file key. */

/** Mentor attachments for the whole giao bài. kind: 'Prompt' (đề bài, learners see it) | 'AnswerKey' (Mentor only). */
export const addHomeworkAttachments = async (assignmentId, files, kind = 'Prompt', { onProgress } = {}) => {
  const form = new FormData();
  (files || []).forEach((file) => form.append('files', file));
  form.append('kind', kind);
  return (await api.post(`/homework/${assignmentId}/attachments`, form, multipartConfig(onProgress))).result || [];
};

export const removeHomeworkAttachment = async (assignmentId, fileKey) =>
  (await api.delete(`/homework/${assignmentId}/attachments/${fileKey}`)).result;

export const fetchHomeworkAttachmentBlob = async (assignmentId, fileKey, { download = false } = {}) =>
  api.get(`/homework/${assignmentId}/attachments/${fileKey}`, {
    params: download ? { download: true } : undefined,
    responseType: 'blob',
  });

export const fetchHomeworkAttachmentPreview = async (assignmentId, fileKey) =>
  (await api.get(`/homework/${assignmentId}/attachments/${fileKey}/preview`)).result;

/** Multi-file submission: new files + keys of previously submitted files to keep (edit before the deadline). */
export const submitHomeworkFiles = async (assignmentId, { files = [], textContent = '', keepFileKeys = [] } = {}, { onProgress } = {}) => {
  const form = new FormData();
  files.forEach((file) => form.append('files', file));
  keepFileKeys.forEach((key) => form.append('keepFileKeys', key));
  if (textContent) form.append('textContent', textContent);
  return (await api.post(`/homework/${assignmentId}/submit-files`, form, multipartConfig(onProgress))).result;
};

export const fetchHomeworkSubmissionFileBlob = async (assignmentId, fileKey, { download = false } = {}) =>
  api.get(`/homework/${assignmentId}/submission-files/${fileKey}`, {
    params: download ? { download: true } : undefined,
    responseType: 'blob',
  });

export const submitHomeworkText = async (assignmentId, body) =>
  (await api.post(`/homework/${assignmentId}/submit`, body)).result;

const multipartConfig = (onProgress) => ({
  transformRequest: [(data, headers) => {
    delete headers['Content-Type'];
    return data;
  }],
  // Real upload progress (bytes sent) for the learner submit UI; no simulated percentages.
  onUploadProgress: typeof onProgress === 'function'
    ? (event) => {
        if (event?.total) onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
      }
    : undefined,
  // Large scans on slow networks must not hit the default JSON timeout.
  timeout: 120000,
});

export const submitHomeworkScan = async (assignmentId, form, { onProgress } = {}) =>
  (await api.post(`/homework/${assignmentId}/submit-scan`, form, multipartConfig(onProgress))).result;

/** Online multiple-choice answers (one option index per question). */
export const submitHomeworkAnswers = async (assignmentId, selectedOptions) =>
  (await api.post(`/homework/${assignmentId}/submit`, { selectedOptions })).result;

/** Speaking homework recording (WAV/MP3/M4A/WEBM, ≤ 5 MB; signature checked by Backend). */
export const submitHomeworkAudio = async (assignmentId, file, { onProgress } = {}) => {
  const form = new FormData();
  form.append('file', file);
  return (await api.post(`/homework/${assignmentId}/audio`, form, multipartConfig(onProgress))).result;
};

export const fetchHomeworkAudioBlob = async (assignmentId) =>
  api.get(`/homework/${assignmentId}/audio`, { responseType: 'blob' });

export const fetchHomeworkScanBlob = async (assignmentId, { download = false } = {}) =>
  api.get(`/homework/${assignmentId}/submission-scan`, {
    params: download ? { download: true } : undefined,
    responseType: 'blob',
  });

export async function openHomeworkScan(assignmentId, { download = true } = {}) {
  const blob = await fetchHomeworkScanBlob(assignmentId, { download });
  const ext = blob.type === 'application/pdf' ? 'pdf' : blob.type === 'image/png' ? 'png' : 'jpg';
  downloadBlobFile(blob, `Homework-${assignmentId}.${ext}`);
}

// AI grading draft (Mentor only). Backend canonical route is the batch endpoint `POST /homework/ai-drafts`
// (the single `{id}/ai-draft` route is disabled), which requires a Mentor grading prompt (1–1200 chars).
// AI/OCR failures are an expected outcome: the reason is stored on the assignment and the Mentor grades manually.
export const generateHomeworkAiDraft = async (assignmentId, { mentorPrompt, jlptLevel, includeScore = true } = {}) => {
  try {
    const response = await api.post('/homework/ai-drafts', {
      assignmentIds: [Number(assignmentId)],
      mentorPrompt: mentorPrompt || null,
      jlptLevel: jlptLevel || null,
      includeScore: includeScore !== false,
    });
    const items = Array.isArray(response.result) ? response.result : [response.result];
    const item = items.find((candidate) => Number(candidate?.assignmentId) === Number(assignmentId)) || items[0];
    if (!item?.draft) {
      return {
        available: false,
        reason: item?.errorMessage || 'AI chưa tạo được gợi ý cho bài nộp này.',
      };
    }
    return { available: true, ...item.draft, assignmentId: item.assignmentId };
  } catch (error) {
    const info = describeApiError(error);
    if (isAiDraftUnavailable(info)) return { available: false, reason: info.message };
    throw error;
  }
};

export const gradeHomeworkAssignment = async (assignmentId, body) =>
  (await api.post(`/homework/${assignmentId}/grade`, body)).result;

export const getMentorLearnerSkillProfile = async (learnerId, cohortId) =>
  (await api.get(`/mentor/learners/${learnerId}/skill-profile`, {
    params: cohortId ? { cohortId } : undefined,
  })).result;

export const getMentorAssignments = async (cohortId) =>
  (await api.get(`${root}/cohorts/${cohortId}/mentor-assignments`)).result || [];

// ── Yêu cầu dời lịch / hủy lớp trống (Mentor của lớp hoặc Admin gửi, Admin duyệt) ──
export const SCHEDULE_REQUEST_STATUS = Object.freeze({
  Pending: 'Chờ duyệt',
  Approved: 'Đã duyệt',
  Rejected: 'Bị từ chối',
  Withdrawn: 'Đã rút',
});
export const SCHEDULE_REQUEST_KIND = Object.freeze({
  ShiftWeeks: 'Dời lịch theo tuần',
  CancelEmptyCohort: 'Hủy lớp chưa có học viên',
});
export const INTENSITY_OPTIONS = Object.freeze([
  { value: 'Light', label: 'Nhẹ', sessionsPerWeek: 2 },
  { value: 'Standard', label: 'Tiêu chuẩn', sessionsPerWeek: 3 },
  { value: 'Advanced', label: 'Nâng cao', sessionsPerWeek: 4 },
]);
export const createCohortScheduleRequest = async (cohortId, { kind, shiftWeeks, reason, idempotencyKey }) =>
  (await api.post(`${root}/cohorts/${cohortId}/schedule-requests`, {
    kind,
    shiftWeeks: kind === 'ShiftWeeks' ? Number(shiftWeeks || 1) : null,
    reason: String(reason || '').trim(),
    idempotencyKey,
  })).result;
export const getCohortScheduleRequests = async (cohortId) =>
  (await api.get(`${root}/cohorts/${cohortId}/schedule-requests`)).result || [];
export const getAdminCohortScheduleRequests = async (status) =>
  (await api.get(`${root}/cohort-schedule-requests`, { params: status ? { status } : undefined })).result || [];
export const getCohortShiftPreview = async (cohortId, weeks = 1) =>
  (await api.get(`${root}/cohorts/${cohortId}/shift-preview`, { params: { weeks: Number(weeks || 1) } })).result;
export const approveCohortScheduleRequest = async (requestId, { note, expectedRevision } = {}) =>
  (await api.post(`${root}/cohort-schedule-requests/${requestId}/approve`, {
    note: note ? String(note).trim() : null,
    expectedRevision: expectedRevision ?? null,
  })).result;
export const rejectCohortScheduleRequest = async (requestId, reason) =>
  (await api.post(`${root}/cohort-schedule-requests/${requestId}/reject`, { reason: String(reason || '').trim() })).result;
export const withdrawCohortScheduleRequest = async (requestId) =>
  (await api.post(`${root}/cohort-schedule-requests/${requestId}/withdraw`)).result;

// ── Đánh giá Mentor theo khóa học nhóm ──
export const submitCohortMentorReview = async (courseId, { mentorId, rating, comment }) =>
  (await api.post(`${root}/${courseId}/mentor-reviews`, {
    mentorId: Number(mentorId),
    rating: Number(rating),
    comment: String(comment || '').trim(),
  })).result;
export const updateCohortMentorReview = async (courseId, reviewId, { rating, comment }) =>
  (await api.put(`${root}/${courseId}/mentor-reviews/${reviewId}`, {
    rating: Number(rating),
    comment: String(comment || '').trim(),
  })).result;
export const getCohortMentorReviews = async (courseId) =>
  (await api.get(`${root}/${courseId}/mentor-reviews`)).result || [];
export const getMentorCohortReviewSummary = async (mentorId) =>
  (await api.get(`${root}/mentors/${mentorId}/cohort-review-summary`)).result;

// ── Khiếu nại khóa học ──
export const COMPLAINT_CATEGORIES = Object.freeze([
  { value: 'TeachingQuality', label: 'Chất lượng giảng dạy' },
  { value: 'MentorConduct', label: 'Thái độ / ứng xử của Giáo viên' },
  { value: 'Schedule', label: 'Lịch học' },
  { value: 'PaymentEnrollment', label: 'Thanh toán & ghi danh' },
  { value: 'Other', label: 'Khác' },
]);
export const COMPLAINT_STATUS_LABELS = Object.freeze({
  Open: 'Chờ tiếp nhận',
  NeedsInformation: 'Cần bổ sung',
  Withdrawn: 'Đã rút khiếu nại',
  UnderReview: 'Đang xem xét',
  Resolved: 'Đã xử lý',
  Rejected: 'Không chấp nhận',
});

export const submitCohortComplaint = async (courseId, { category, message, title, courseSessionId, mentorId, refundReviewRequested, idempotencyKey, evidence }) => {
  const form = new FormData();
  form.append('category', category);
  if (title) form.append('title', title.trim());
  if (courseSessionId) form.append('courseSessionId', String(courseSessionId));
  form.append('message', String(message || '').trim());
  form.append('idempotencyKey', idempotencyKey);
  if (mentorId) form.append('mentorId', String(mentorId));
  if (category === 'PaymentEnrollment') form.append('refundReviewRequested', refundReviewRequested ? 'true' : 'false');
  if (evidence && evidence.size > 0) form.append('evidence', evidence);
  return (await api.post(`${root}/${courseId}/complaints`, form, multipart)).result;
};
export const getCohortComplaints = async (status) =>
  (await api.get(`${root}/complaints`, { params: status ? { status } : undefined })).result || [];
export const getCohortComplaint = async (complaintId) =>
  (await api.get(`${root}/complaints/${complaintId}`)).result;
export const respondCohortComplaint = async (complaintId, response, expectedRevision) =>
  (await api.post(`${root}/complaints/${complaintId}/mentor-response`, { response: String(response || '').trim(), expectedRevision })).result;
export const decideCohortComplaint = async (complaintId, { status, decision, expectedRevision }) =>
  (await api.post(`${root}/complaints/${complaintId}/decision`, {
    status,
    decision: String(decision || '').trim(),
    expectedRevision: expectedRevision ?? null,
  })).result;
export async function openCohortComplaintEvidence(complaintId, eventId = null) {
  const blob = await api.get(`${root}/complaints/${complaintId}/evidence${eventId ? `/${eventId}` : ''}`, { responseType: 'blob' });
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// ── Tổng kết hoàn thành khóa học (không phải chứng chỉ JLPT chính thức) ──
export const getCourseCompletionSummary = async (courseId) =>
  (await api.get(`${root}/${courseId}/completion-summary`)).result;

// ── Dạy thay một buổi học cụ thể (Mentor báo bận -> Admin tìm GV trống lịch dạy thay) ──
export const requestSessionSubstitute = async (cohortId, sessionId, reason) =>
  (await api.post(`${root}/cohorts/${cohortId}/sessions/${sessionId}/substitute-request`, {
    reason: String(reason || '').trim(),
  })).result;

export const getSessionSubstituteRequests = async (status) =>
  (await api.get(`${root}/session-substitute-requests`, {
    params: status && status !== 'ALL' ? { status } : undefined,
  })).result || [];

export const getSessionSubstituteCandidates = async (cohortId, sessionId) =>
  (await api.get(`${root}/cohorts/${cohortId}/sessions/${sessionId}/substitute-candidates`)).result;

export const assignSessionSubstitute = async (cohortId, sessionId, { substituteMentorId, note = '' }) =>
  (await api.post(`${root}/cohorts/${cohortId}/sessions/${sessionId}/substitute-assign`, {
    substituteMentorId: Number(substituteMentorId),
    note: String(note || '').trim() || null,
  })).result;

export const rejectSessionSubstitute = async (cohortId, sessionId, reason) =>
  (await api.post(`${root}/cohorts/${cohortId}/sessions/${sessionId}/substitute-reject`, {
    reason: String(reason || '').trim(),
  })).result;

// ── Admin xem tổng quan lịch trống & lịch dạy của toàn bộ Giáo viên ──
export const getAdminMentorAvailabilityOverview = async ({ fromUtc, toUtc, level, mentorId } = {}) => {
  const params = {};
  if (fromUtc) params.fromUtc = fromUtc;
  if (toUtc) params.toUtc = toUtc;
  if (level && level !== 'ALL') params.level = level;
  if (mentorId) params.mentorId = Number(mentorId);
  return (await api.get(`${root}/mentors/availability-overview`, { params })).result;
};
