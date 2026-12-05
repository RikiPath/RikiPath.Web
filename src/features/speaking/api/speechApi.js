// src/api/speechApi.js
import { api } from '@/api/client.js';

function result(response) {
    return response?.result ?? response;
}

export async function cleanSpeakingAudio(audioFile) {
    const form = new FormData();
    form.append('audioFile', audioFile);
    const wav = await api.post('/Speech/clean', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
        responseType: 'blob',
    });
    return new File([wav], 'speaking-clean.wav', { type: 'audio/wav' });
}

export async function transcribeSpeakingAudio(audioFile) {
    const form = new FormData();
    form.append('audioFile', audioFile);
    return result(await api.post('/Speech/transcribe', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 180000,
    }));
}

export async function createSpeechStreamingSession() {
    return result(await api.post('/Speech/streaming-session'));
}
