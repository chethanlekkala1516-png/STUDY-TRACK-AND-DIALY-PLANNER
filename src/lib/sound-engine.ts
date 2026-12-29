export type AlarmTone = 'chime' | 'bell' | 'pulse' | 'gentle' | 'custom';

export type SynthWaveform = 'sine' | 'triangle' | 'square' | 'sawtooth';

export interface CustomSynthConfig {
  name: string;
  waveform: SynthWaveform;
  frequency: number; // Hz (220 - 1400)
  secondFrequency: number; // Hz (220 - 1600)
  noteCount: number; // 1 - 6
  noteDurationMs: number; // 80 - 600
}

export interface CustomSoundMeta {
  name: string;
  mimeType: string;
  size: number;
  updatedAt: string;
}

export interface SoundPreferencesBackup {
  tone: AlarmTone;
  volume: number;
  soundEnabled: boolean;
  durationSec: number;
  synthConfig: CustomSynthConfig;
}

export const ALARM_TONES: { id: AlarmTone; label: string; description: string }[] = [
  { id: 'chime', label: 'Warm Chime', description: 'Clear melodic 3-note study chime' },
  { id: 'bell', label: 'Classic Alarm', description: 'Crisp dual-tone digital alarm' },
  { id: 'pulse', label: 'Focus Pulse', description: 'Energetic rising alert beeps' },
  { id: 'gentle', label: 'Gentle Rise', description: 'Soft ascending harmonic chord' },
  { id: 'custom', label: 'Custom Sound', description: 'Your uploaded audio or edited tone' },
];

export const DEFAULT_CUSTOM_SYNTH: CustomSynthConfig = {
  name: 'My Focus Sound',
  waveform: 'triangle',
  frequency: 660,
  secondFrequency: 880,
  noteCount: 3,
  noteDurationMs: 220,
};

const STORAGE_TONE_KEY = 'studyflow_alarm_tone';
const STORAGE_VOLUME_KEY = 'studyflow_alarm_volume';
const STORAGE_SOUND_ENABLED_KEY = 'studyflow_timer_sound_enabled';
const STORAGE_DURATION_KEY = 'studyflow_alarm_duration_sec';
const STORAGE_SYNTH_KEY = 'studyflow_custom_synth';
const STORAGE_CUSTOM_META_KEY = 'studyflow_custom_sound_meta';

const DB_NAME = 'studyflow_audio_db';
const DB_VERSION = 1;
const STORE_NAME = 'sounds';
const CUSTOM_SOUND_KEY = 'custom_focus_alarm';
export const MAX_CUSTOM_SOUND_BYTES = 5 * 1024 * 1024; // 5 MB

let audioCtx: AudioContext | null = null;
let ringInterval: ReturnType<typeof setInterval> | null = null;
let ringTimeout: ReturnType<typeof setTimeout> | null = null;
let activeAudioEl: HTMLAudioElement | null = null;
let activeObjectUrl: string | null = null;

function isValidTone(value: string | null): value is AlarmTone {
  return (
    value === 'chime' ||
    value === 'bell' ||
    value === 'pulse' ||
    value === 'gentle' ||
    value === 'custom'
  );
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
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
  return isValidTone(stored) ? stored : 'chime';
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

export function getSavedAlarmDurationSec(): number {
  if (typeof localStorage === 'undefined') return 30;
  const raw = Number(localStorage.getItem(STORAGE_DURATION_KEY));
  if (!Number.isFinite(raw) || raw <= 0) return 30;
  return Math.min(120, Math.max(5, Math.round(raw)));
}

export function setSavedAlarmDurationSec(seconds: number): void {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(STORAGE_DURATION_KEY, String(Math.min(120, Math.max(5, Math.round(seconds)))));
  }
}

export function getCustomSynthConfig(): CustomSynthConfig {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_CUSTOM_SYNTH };
  try {
    const raw = localStorage.getItem(STORAGE_SYNTH_KEY);
    if (!raw) return { ...DEFAULT_CUSTOM_SYNTH };
    const parsed = JSON.parse(raw) as Partial<CustomSynthConfig>;
    const waveform: SynthWaveform =
      parsed.waveform === 'sine' ||
      parsed.waveform === 'triangle' ||
      parsed.waveform === 'square' ||
      parsed.waveform === 'sawtooth'
        ? parsed.waveform
        : DEFAULT_CUSTOM_SYNTH.waveform;
    return {
      name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : DEFAULT_CUSTOM_SYNTH.name,
      waveform,
      frequency: Math.min(1400, Math.max(220, Number(parsed.frequency) || DEFAULT_CUSTOM_SYNTH.frequency)),
      secondFrequency: Math.min(1600, Math.max(220, Number(parsed.secondFrequency) || DEFAULT_CUSTOM_SYNTH.secondFrequency)),
      noteCount: Math.min(6, Math.max(1, Math.round(Number(parsed.noteCount) || DEFAULT_CUSTOM_SYNTH.noteCount))),
      noteDurationMs: Math.min(600, Math.max(80, Math.round(Number(parsed.noteDurationMs) || DEFAULT_CUSTOM_SYNTH.noteDurationMs))),
    };
  } catch {
    return { ...DEFAULT_CUSTOM_SYNTH };
  }
}

export function setCustomSynthConfig(config: CustomSynthConfig): void {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(STORAGE_SYNTH_KEY, JSON.stringify(config));
  }
}

export function getCustomSoundMeta(): CustomSoundMeta | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(STORAGE_CUSTOM_META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CustomSoundMeta;
    if (parsed && typeof parsed.name === 'string' && typeof parsed.mimeType === 'string') {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function hasCustomSound(): boolean {
  return getCustomSoundMeta() !== null;
}

export function exportSoundPreferences(): SoundPreferencesBackup {
  return {
    tone: getSavedAlarmTone(),
    volume: getSavedAlarmVolume(),
    soundEnabled: isTimerSoundEnabled(),
    durationSec: getSavedAlarmDurationSec(),
    synthConfig: getCustomSynthConfig(),
  };
}

export function importSoundPreferences(prefs: Partial<SoundPreferencesBackup>): void {
  if (!prefs || typeof prefs !== 'object') return;
  if (typeof prefs.tone === 'string' && isValidTone(prefs.tone)) {
    setSavedAlarmTone(prefs.tone);
  }
  if (typeof prefs.volume === 'number' && Number.isFinite(prefs.volume)) {
    setSavedAlarmVolume(prefs.volume);
  }
  if (typeof prefs.soundEnabled === 'boolean') {
    setTimerSoundEnabled(prefs.soundEnabled);
  }
  if (typeof prefs.durationSec === 'number' && Number.isFinite(prefs.durationSec)) {
    setSavedAlarmDurationSec(prefs.durationSec);
  }
  if (prefs.synthConfig && typeof prefs.synthConfig === 'object') {
    const current = getCustomSynthConfig();
    const s = prefs.synthConfig;
    const waveform: SynthWaveform =
      s.waveform === 'sine' ||
      s.waveform === 'triangle' ||
      s.waveform === 'square' ||
      s.waveform === 'sawtooth'
        ? s.waveform
        : current.waveform;
    setCustomSynthConfig({
      name: typeof s.name === 'string' && s.name.trim() ? s.name.trim() : current.name,
      waveform,
      frequency: Math.min(1400, Math.max(220, Number(s.frequency) || current.frequency)),
      secondFrequency: Math.min(1600, Math.max(220, Number(s.secondFrequency) || current.secondFrequency)),
      noteCount: Math.min(6, Math.max(1, Math.round(Number(s.noteCount) || current.noteCount))),
      noteDurationMs: Math.min(600, Math.max(80, Math.round(Number(s.noteDurationMs) || current.noteDurationMs))),
    });
  }
}

export function getToneDisplayLabel(tone: AlarmTone): string {
  if (tone === 'custom') {
    const meta = getCustomSoundMeta();
    if (meta) return `Custom: ${meta.name}`;
    return `Custom: ${getCustomSynthConfig().name}`;
  }
  return ALARM_TONES.find((t) => t.id === tone)?.label || 'Warm Chime';
}

// ─── IndexedDB storage for uploaded custom audio files ──────────────────────

function openAudioDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available in this browser'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open audio database'));
  });
}

export async function saveCustomSoundFile(file: File, customLabel?: string): Promise<CustomSoundMeta> {
  if (!file.type.startsWith('audio/') && !/\.(mp3|wav|ogg|m4a|aac|webm)$/i.test(file.name)) {
    throw new Error('Please choose a valid audio file (MP3, WAV, OGG, M4A, AAC).');
  }
  if (file.size > MAX_CUSTOM_SOUND_BYTES) {
    throw new Error('Audio file must be 5 MB or smaller.');
  }

  const arrayBuffer = await file.arrayBuffer();
  const blob = new Blob([arrayBuffer], { type: file.type || 'audio/mpeg' });
  const db = await openAudioDb();

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(blob, CUSTOM_SOUND_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to save custom audio'));
  });

  const cleanName = (customLabel?.trim() || file.name.replace(/\.[^/.]+$/, '')).slice(0, 60);
  const meta: CustomSoundMeta = {
    name: cleanName || 'Custom Sound',
    mimeType: file.type || 'audio/mpeg',
    size: file.size,
    updatedAt: new Date().toISOString(),
  };
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(STORAGE_CUSTOM_META_KEY, JSON.stringify(meta));
  }
  return meta;
}

export function renameCustomSound(newName: string): CustomSoundMeta | null {
  const meta = getCustomSoundMeta();
  if (!meta) return null;
  const trimmed = newName.trim().slice(0, 60);
  if (!trimmed) return meta;
  const updated: CustomSoundMeta = { ...meta, name: trimmed, updatedAt: new Date().toISOString() };
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(STORAGE_CUSTOM_META_KEY, JSON.stringify(updated));
  }
  return updated;
}

async function getCustomSoundBlob(): Promise<Blob | null> {
  if (!hasCustomSound()) return null;
  try {
    const db = await openAudioDb();
    return await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(CUSTOM_SOUND_KEY);
      req.onsuccess = () => resolve((req.result as Blob | undefined) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function deleteCustomSound(): Promise<void> {
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(STORAGE_CUSTOM_META_KEY);
  }
  try {
    const db = await openAudioDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(CUSTOM_SOUND_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore DB deletion failures
  }
}

function stopActiveAudioElement(): void {
  if (activeAudioEl) {
    try {
      activeAudioEl.pause();
      activeAudioEl.currentTime = 0;
    } catch {
      // ignore
    }
    activeAudioEl = null;
  }
  if (activeObjectUrl) {
    try {
      URL.revokeObjectURL(activeObjectUrl);
    } catch {
      // ignore
    }
    activeObjectUrl = null;
  }
}

async function playUploadedAudio(volume: number, loop: boolean): Promise<boolean> {
  const blob = await getCustomSoundBlob();
  if (!blob) return false;
  try {
    stopActiveAudioElement();
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    audio.volume = Math.min(1, Math.max(0.05, volume));
    audio.loop = loop;
    activeObjectUrl = url;
    activeAudioEl = audio;
    audio.onended = () => {
      if (!loop) stopActiveAudioElement();
    };
    await audio.play();
    return true;
  } catch {
    stopActiveAudioElement();
    return false;
  }
}

// ─── Synthesizer playback ───────────────────────────────────────────────────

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

export function playCustomSynthOnce(
  config: CustomSynthConfig = getCustomSynthConfig(),
  volume: number = getSavedAlarmVolume()
): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const v = Math.min(1, Math.max(0.05, volume)) * 0.42;
  const noteDur = Math.min(0.6, Math.max(0.08, config.noteDurationMs / 1000));
  const step = noteDur * 0.85;
  const count = Math.min(6, Math.max(1, config.noteCount));

  for (let i = 0; i < count; i++) {
    const freq = i % 2 === 0 ? config.frequency : config.secondFrequency;
    const scale = config.waveform === 'square' || config.waveform === 'sawtooth' ? 0.5 : 0.9;
    scheduleTone(ctx, freq, i * step, noteDur, config.waveform, v * scale);
  }
}

/**
 * Play a single cycle of the chosen alarm tone.
 */
export function playAlarmToneOnce(
  tone: AlarmTone = getSavedAlarmTone(),
  volume: number = getSavedAlarmVolume()
): void {
  if (tone === 'custom') {
    if (hasCustomSound()) {
      void playUploadedAudio(volume, false).then((played) => {
        if (!played) playCustomSynthOnce(getCustomSynthConfig(), volume);
      });
      return;
    }
    playCustomSynthOnce(getCustomSynthConfig(), volume);
    return;
  }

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
  stopActiveAudioElement();
}

/**
 * Repeatedly ring the selected tone until stopRingingAlarm() is called
 * or autoStopMs elapses.
 */
export function startRingingAlarm(
  tone: AlarmTone = getSavedAlarmTone(),
  volume: number = getSavedAlarmVolume(),
  autoStopMs: number = getSavedAlarmDurationSec() * 1000
): void {
  stopRingingAlarm();

  if (tone === 'custom' && hasCustomSound()) {
    void playUploadedAudio(volume, true).then((played) => {
      if (!played) {
        playCustomSynthOnce(getCustomSynthConfig(), volume);
        ringInterval = setInterval(() => {
          playCustomSynthOnce(getCustomSynthConfig(), volume);
        }, 1800);
      }
    });
  } else {
    playAlarmToneOnce(tone, volume);
    ringInterval = setInterval(() => {
      playAlarmToneOnce(tone, volume);
    }, 1800);
  }

  if (autoStopMs > 0) {
    ringTimeout = setTimeout(() => {
      stopRingingAlarm();
    }, autoStopMs);
  }
}
