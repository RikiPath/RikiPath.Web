import { api } from '@/api/client.js';

export async function prepareZipExcelImport({ file, passingScorePercent, questionPoints }) {
  const body = new FormData();
  body.append('file', file, file.name);
  return (await api.post('/content-import/zip-excel/prepare', body, {
    params: {
      passingScorePercent: passingScorePercent === '' ? undefined : passingScorePercent,
      questionPoints: questionPoints === '' ? undefined : questionPoints,
    },
    timeout: 300000,
    transformRequest: [(payload, headers) => { delete headers['Content-Type']; return payload; }],
  })).result;
}

export async function getZipExcelTranscripts(transcriptToken, workbookBase64 = '') {
  return (await api.post('/content-import/zip-excel/transcripts', {
    transcriptToken,
    workbookBase64,
  }, { timeout: 90000 })).result;
}

export function workbookFileFromBase64(base64, fileName) {
  const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
  return new File([bytes], fileName, {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}
