const SOUND_STORAGE_KEY = 'chegar_sound_enabled';

let audioCtx: AudioContext | null = null;

export function getInitialSoundEnabled(): boolean {
  try {
    const saved = window.localStorage.getItem(SOUND_STORAGE_KEY);
    return saved === null ? true : saved === 'true';
  } catch {
    return true;
  }
}

export function persistSoundEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(SOUND_STORAGE_KEY, String(enabled));
  } catch {
    // Ignora falha de storage em modo privado
  }
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(freq: number, durationSec: number, type: OscillatorType, volume: number, delaySec = 0): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(0.001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

export function playClickSound(enabled: boolean): void {
  if (!enabled) return;
  playTone(520, 0.05, 'sine', 0.05);
}

export function playSuccessSound(enabled: boolean): void {
  if (!enabled) return;
  playTone(523.25, 0.09, 'triangle', 0.08, 0);
  playTone(659.25, 0.12, 'triangle', 0.08, 0.06);
}

export function playErrorSound(enabled: boolean): void {
  if (!enabled) return;
  playTone(220, 0.12, 'sawtooth', 0.06, 0);
  playTone(185, 0.14, 'sawtooth', 0.05, 0.08);
}

export function playVictorySound(enabled: boolean): void {
  if (!enabled) return;
  playTone(523.25, 0.12, 'triangle', 0.09, 0);
  playTone(659.25, 0.12, 'triangle', 0.09, 0.09);
  playTone(783.99, 0.14, 'triangle', 0.09, 0.18);
  playTone(1046.5, 0.25, 'triangle', 0.1, 0.27);
}
