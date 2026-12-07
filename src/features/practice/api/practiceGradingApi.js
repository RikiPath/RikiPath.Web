import { api } from '@/api/client.js';
import { getCertificateTypes, getLevelsByCertificate } from '@/features/learning-path/api/certificateApi.js';

export async function getPracticeLevelId(levelCode) {
  if (!levelCode) {
    try {
      const { result: profile } = await api.get('/UserProfile/me');
      return profile?.targetJlptLevelId || profile?.currentStudyLevelId || null;
    } catch {
      return null;
    }
  }

  try {
    const types = await getCertificateTypes();
    const jlpt = types.find(type => type.name?.trim().toUpperCase() === 'JLPT');
    const levels = jlpt ? await getLevelsByCertificate(jlpt.id) : [];
    const level = levels.find(item => item.code?.trim().toUpperCase() === levelCode);
    return level?.id ?? null;
  } catch {
    return null;
  }
}

export async function gradeSpeaking(audioFile, certificateLevelId, topic, referenceText) {
  const form = new FormData();
  form.append('audioFile', audioFile);
  if (certificateLevelId != null && Number(certificateLevelId) > 0) {
    form.append('certificateLevelId', String(certificateLevelId));
  }
  if (topic?.trim()) form.append('topic', topic.trim());
  if (referenceText?.trim()) form.append('referenceText', referenceText.trim());
  const response = await api.post('/Speech/grade', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 180000,
  });
  return response.result;
}
