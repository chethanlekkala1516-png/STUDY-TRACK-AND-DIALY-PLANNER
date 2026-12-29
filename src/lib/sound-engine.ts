export type AlarmTone = 'chime' | 'bell' | 'pulse' | 'gentle';

export const ALARM_TONES: { id: AlarmTone; label: string; description: string }[] = [
  { id: 'chime', label: 'Warm Chime', description: 'Clear melodic 3-note study chime' },
  { id: 'bell', label: 'Classic Alarm', description: 'Crisp dual-tone digital alarm' },
  { id: 'pulse', label: 'Focus Pulse', description: 'Energetic rising alert beeps' },
  { id: 'gentle', label: 'Gentle Rise', description: 'Soft ascending harmonic chord' },
];

const STORAGE_TONE_KEY = 'studyflow_alarm_tone';
const STORAGE_VOLUME_KEY = 'studyflow_alarm_volume';
const STORAGE_SOUND_ENABLED_KEY = 'studyflow_timer_sound_enabled';

let audioCtx: AudioContext | null = null;
let ringInterval: ReturnType<typeof setInterval> | null = null;
let ringTimeout: ReturnType<typeof setTimeout> | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx || audioCtx.state === 'closed') {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

/**
 * Call inside a user click handler (Start Timer, Test Sound, Toggle Alarm)
 * so browsers and Android WebView unlock Web Audio playback.
 */
export function unlockAudio(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }
  try {
    const buffer = ctx.createBuffer(1, 1, 22050);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start(0);
  } catch {
    // Ignore unlock failures on restricted contexts
  }
}

export function getSavedAlarmTone(): AlarmTone {
  if (typeof localStorage === 'undefined') return 'chime';
  const stored = localStorage.getItem(STORAGE_TONE_KEY);
  if (stored === 'chime' || stored === 'bell' || stored === 'pulse' || stored === 'gentle') {
    return stored;
  }
  return 'chime';
}

export function setSavedAlarmTone(tone: AlarmTone): void {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(STORAGE_TONE_KEY, tone);
  }
}

export function getSavedAlarmVolume(): number {
  if (typeof localStorage === 'undefined') return 0.85;
  const raw = Number(localStorage.getItem(STORAGE_VOLUME_KEY));
  if (!Number.isFinite(raw) || raw <= 0) return 0.85;
  return Math.min(1, Math.max(0.1, raw));
}

export function setSavedAlarmVolume(volume: number): void {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(STORAGE_VOLUME_KEY, String(Math.min(1, Math.max(0.1, volume))));
  }
}

export function isTimerSoundEnabled(): boolean {
  if (typeof localStorage === 'undefined') return true;
  return localStorage.getItem(STORAGE_SOUND_ENABLED_KEY) !== 'false';
}

export function setTimerSoundEnabled(enabled: boolean): void {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(STORAGE_SOUND_ENABLED_KEY, String(enabled));
  }
}

function scheduleTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  type: OscillatorType,
  gainPeak: number
) {
  const start = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);

  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.001, gainPeak), start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(start);
  osc.stop(start + duration + 0.02);
}

/**
 * Play a single cycle of the chosen alarm tone.
 */
export function playAlarmToneOnce(
  tone: AlarmTone = getSavedAlarmTone(),
  volume: number = getSavedAlarmVolume()
): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const v = Math.min(1, Math.max(0.05, volume)) * 0.45;

  if (tone === 'chime') {
    scheduleTone(ctx, 523.25, 0.0, 0.35, 'triangle', v);
    scheduleTone(ctx, 659.25, 0.16, 0.35, 'triangle', v);
    scheduleTone(ctx, 783.99, 0.32, 0.55, 'sine', v * 1.1);
    scheduleTone(ctx, 1046.5, 0.48, 0.7, 'sine', v * 0.9);
    return;
  }

  if (tone === 'bell') {
    for (let i = 0; i < 4; i++) {
      const offset = i * 0.22;
      scheduleTone(ctx, 880, offset, 0.12, 'square', v * 0.55);
      scheduleTone(ctx, 1174.66, offset + 0.06, 0.12, 'sine', v * 0.7);
    }
    return;
  }

  if (tone === 'pulse') {
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((n, idx) => {
      scheduleTone(ctx, n, idx * 0.14, 0.18, 'sawtooth', v * 0.42);
    });
    return;
  }

  // gentle
  scheduleTone(ctx, 392.0, 0.0, 0.65, 'sine', v * 0.8);
  scheduleTone(ctx, 493.88, 0.18, 0.65, 'sine', v * 0.85);
  scheduleTone(ctx, 587.33, 0.36, 0.75, 'sine', v * 0.9);
}

export function stopRingingAlarm(): void {
  if (ringInterval) {
    clearInterval(ringInterval);
    ringInterval = null;
  }
  if (ringTimeout) {
    clearTimeout(ringTimeout);
    ringTimeout = null;
  }
}

/**
 * Repeatedly ring the selected tone until stopRingingAlarm() is called
 * or autoStopMs elapses.
 */
export function startRingingAlarm(
  tone: AlarmTone = getSavedAlarmTone(),
  volume: number = getSavedAlarmVolume(),
  autoStopMs: number = 30000
): void {
  stopRingingAlarm();
  playAlarmToneOnce(tone, volume);

  ringInterval = setInterval(() => {
    playAlarmToneOnce(tone, volume);
  }, 1800);

  if (autoStopMs > 0) {
    ringTimeout = setTimeout(() => {
      stopRingingAlarm();
    }, autoStopMs);
  }
}
