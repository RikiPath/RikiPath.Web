// Lightweight Web Audio API micro-sound feedback (zero external audio files, respects mute & reduced environments).

const MUTE_STORAGE_KEY = 'rikipath:lesson-sfx-muted';
let sharedAudioCtx = null;

export function isLessonSoundMuted() {
  try {
    return localStorage.getItem(MUTE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setLessonSoundMuted(muted) {
  try {
    localStorage.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0');
  } catch {
    // Ignore storage restriction errors.
  }
}

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  try {
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

function playToneSequence(notes) {
  if (isLessonSoundMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const baseTime = ctx.currentTime + 0.01;
    for (const note of notes) {
      const start = baseTime + (note.delay || 0);
      const duration = note.duration || 0.14;
      const peakGain = note.gain ?? 0.06;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = note.type || 'sine';
      osc.frequency.setValueAtTime(note.freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(peakGain, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration + 0.02);
    }
  } catch {
    // Web Audio may fail silently before gesture or in constrained headless contexts.
  }
}

export function playCorrectSound() {
  playToneSequence([
    { freq: 523.25, delay: 0, duration: 0.11, gain: 0.055, type: 'sine' },
    { freq: 783.99, delay: 0.075, duration: 0.18, gain: 0.065, type: 'triangle' },
  ]);
}

export function playIncorrectSound() {
  playToneSequence([
    { freq: 246.94, delay: 0, duration: 0.11, gain: 0.05, type: 'triangle' },
    { freq: 196.0, delay: 0.09, duration: 0.16, gain: 0.045, type: 'sine' },
  ]);
}

export function playTransitionSound() {
  playToneSequence([
    { freq: 440.0, delay: 0, duration: 0.09, gain: 0.04, type: 'sine' },
    { freq: 554.37, delay: 0.065, duration: 0.1, gain: 0.045, type: 'sine' },
    { freq: 659.25, delay: 0.13, duration: 0.18, gain: 0.05, type: 'triangle' },
  ]);
}

export function playLessonCompleteSound() {
  playToneSequence([
    { freq: 523.25, delay: 0, duration: 0.11, gain: 0.055, type: 'triangle' },
    { freq: 659.25, delay: 0.08, duration: 0.11, gain: 0.055, type: 'triangle' },
    { freq: 783.99, delay: 0.16, duration: 0.12, gain: 0.06, type: 'triangle' },
    { freq: 1046.5, delay: 0.25, duration: 0.28, gain: 0.07, type: 'sine' },
  ]);
}
