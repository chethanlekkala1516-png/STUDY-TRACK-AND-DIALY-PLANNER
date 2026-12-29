import React, { useEffect, useRef, useState } from 'react';
import {
  Music,
  Upload,
  Trash2,
  Play,
  Square,
  Sliders,
  Check,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  type AlarmTone,
  type CustomSoundMeta,
  type CustomSynthConfig,
  type SynthWaveform,
  getCustomSoundMeta,
  getCustomSynthConfig,
  getSavedAlarmDurationSec,
  getSavedAlarmVolume,
  playCustomSynthOnce,
  playAlarmToneOnce,
  renameCustomSound,
  saveCustomSoundFile,
  deleteCustomSound,
  setCustomSynthConfig,
  setSavedAlarmDurationSec,
  setSavedAlarmTone,
  setSavedAlarmVolume,
  stopRingingAlarm,
  unlockAudio,
} from '@/lib/sound-engine';
import { toast } from '@/lib/notifications';

interface SoundEditorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved?: (tone: AlarmTone, volume: number, durationSec: number) => void;
}

export function SoundEditorDialog({ open, onOpenChange, onSaved }: SoundEditorDialogProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [customMeta, setCustomMeta] = useState<CustomSoundMeta | null>(null);
  const [customFileName, setCustomFileName] = useState('');
  const [synth, setSynth] = useState<CustomSynthConfig>(() => getCustomSynthConfig());
  const [volume, setVolume] = useState<number>(() => getSavedAlarmVolume());
  const [durationSec, setDurationSec] = useState<number>(() => getSavedAlarmDurationSec());
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (open) {
      const meta = getCustomSoundMeta();
      setCustomMeta(meta);
      setCustomFileName(meta?.name || '');
      setSynth(getCustomSynthConfig());
      setVolume(getSavedAlarmVolume());
      setDurationSec(getSavedAlarmDurationSec());
    } else {
      stopRingingAlarm();
    }
  }, [open]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploading(true);
    try {
      const meta = await saveCustomSoundFile(file, customFileName || undefined);
      setCustomMeta(meta);
      setCustomFileName(meta.name);
      setSavedAlarmTone('custom');
      toast({
        title: 'Custom sound uploaded',
        description: `"${meta.name}" is now selected for Focus Mode & Alarms.`,
        type: 'success',
      });
    } catch (err) {
      toast({
        title: 'Upload failed',
        description: err instanceof Error ? err.message : 'Could not save audio file.',
        type: 'error',
      });
    } finally {
      setUploading(false);
    }
  };

  const handleRemoveFile = async () => {
    stopRingingAlarm();
    await deleteCustomSound();
    setCustomMeta(null);
    setCustomFileName('');
    toast({ title: 'Uploaded audio removed', description: 'Using custom tone editor instead.', type: 'info' });
  };

  const handlePreviewFile = () => {
    unlockAudio();
    playAlarmToneOnce('custom', volume);
  };

  const handlePreviewSynth = () => {
    unlockAudio();
    playCustomSynthOnce(synth, volume);
  };

  const handleSave = () => {
    stopRingingAlarm();
    if (customMeta && customFileName.trim()) {
      const updated = renameCustomSound(customFileName);
      if (updated) setCustomMeta(updated);
    }
    const cleanSynth: CustomSynthConfig = {
      ...synth,
      name: synth.name.trim() || 'My Focus Sound',
      frequency: Math.min(1400, Math.max(220, Math.round(synth.frequency))),
      secondFrequency: Math.min(1600, Math.max(220, Math.round(synth.secondFrequency))),
      noteCount: Math.min(6, Math.max(1, Math.round(synth.noteCount))),
      noteDurationMs: Math.min(600, Math.max(80, Math.round(synth.noteDurationMs))),
    };
    setCustomSynthConfig(cleanSynth);
    setSavedAlarmVolume(volume);
    setSavedAlarmDurationSec(durationSec);
    setSavedAlarmTone('custom');

    onSaved?.('custom', volume, durationSec);
    toast({
      title: 'Custom focus sound saved',
      description: 'Applied to your focus timer end reminder.',
      type: 'success',
    });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sliders className="h-4 w-4 text-indigo-600" />
            <span>Edit Focus End Sound</span>
          </DialogTitle>
          <DialogDescription className="text-xs">
            Upload your own audio file (MP3/WAV/OGG/M4A) or customize your own synth alert tone,
            volume, and ring duration.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5 py-1">
          {/* 1. Custom Audio File Upload */}
          <div className="p-3.5 rounded-xl border border-gray-200 dark:border-gray-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Music className="h-4 w-4 text-indigo-600" />
                <span className="text-xs font-bold text-gray-900 dark:text-white">
                  Upload Your Own Sound File
                </span>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.webm"
                className="hidden"
                onChange={handleFileUpload}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                className="h-8 gap-1.5 text-xs"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>{uploading ? 'Saving...' : customMeta ? 'Replace File' : 'Upload Audio'}</span>
              </Button>
            </div>

            {customMeta ? (
              <div className="space-y-2.5 pt-1">
                <div className="space-y-1">
                  <Label htmlFor="custom-sound-name" className="text-[11px] text-gray-500">
                    Sound Display Name
                  </Label>
                  <Input
                    id="custom-sound-name"
                    value={customFileName}
                    onChange={(e) => setCustomFileName(e.target.value)}
                    placeholder="My alarm sound"
                    className="h-8 text-xs"
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-gray-500">
                  <span>
                    {(customMeta.size / 1024).toFixed(0)} KB · {customMeta.mimeType}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handlePreviewFile}
                      className="h-7 px-2 text-xs gap-1"
                    >
                      <Play className="h-3 w-3" />
                      <span>Play</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={stopRingingAlarm}
                      className="h-7 px-2 text-xs gap-1"
                    >
                      <Square className="h-3 w-3" />
                      <span>Stop</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={handleRemoveFile}
                      className="h-7 px-2 text-xs text-rose-600 hover:text-rose-700"
                      title="Remove uploaded audio"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-gray-500">
                Max 5 MB. Stored locally on this device so it works offline on web and Android.
              </p>
            )}
          </div>

          {/* 2. Editable Custom Tone Builder */}
          <div className="p-3.5 rounded-xl border border-gray-200 dark:border-gray-800 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-gray-900 dark:text-white">
                Custom Tone Builder {customMeta ? '(Fallback)' : ''}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handlePreviewSynth}
                className="h-7 gap-1 text-xs"
              >
                <Play className="h-3 w-3" />
                <span>Test Tone</span>
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="synth-name" className="text-[11px] text-gray-500">
                  Tone Name
                </Label>
                <Input
                  id="synth-name"
                  value={synth.name}
                  onChange={(e) => setSynth((s) => ({ ...s, name: e.target.value }))}
                  className="h-8 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="synth-waveform" className="text-[11px] text-gray-500">
                  Sound Style (Waveform)
                </Label>
                <Select
                  value={synth.waveform}
                  onValueChange={(v) => setSynth((s) => ({ ...s, waveform: v as SynthWaveform }))}
                >
                  <SelectTrigger id="synth-waveform" className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="sine" className="text-xs">Soft (Sine)</SelectItem>
                    <SelectItem value="triangle" className="text-xs">Warm (Triangle)</SelectItem>
                    <SelectItem value="square" className="text-xs">Classic Beep (Square)</SelectItem>
                    <SelectItem value="sawtooth" className="text-xs">Bright (Sawtooth)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-[11px] text-gray-500">
                  Note 1 Pitch: {synth.frequency} Hz
                </Label>
                <input
                  type="range"
                  min={220}
                  max={1400}
                  step={10}
                  value={synth.frequency}
                  onChange={(e) => setSynth((s) => ({ ...s, frequency: Number(e.target.value) }))}
                  className="w-full accent-indigo-600"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] text-gray-500">
                  Note 2 Pitch: {synth.secondFrequency} Hz
                </Label>
                <input
                  type="range"
                  min={220}
                  max={1600}
                  step={10}
                  value={synth.secondFrequency}
                  onChange={(e) =>
                    setSynth((s) => ({ ...s, secondFrequency: Number(e.target.value) }))
                  }
                  className="w-full accent-indigo-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-[11px] text-gray-500">
                  Beeps per cycle: {synth.noteCount}
                </Label>
                <input
                  type="range"
                  min={1}
                  max={6}
                  step={1}
                  value={synth.noteCount}
                  onChange={(e) => setSynth((s) => ({ ...s, noteCount: Number(e.target.value) }))}
                  className="w-full accent-indigo-600"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] text-gray-500">
                  Note length: {synth.noteDurationMs} ms
                </Label>
                <input
                  type="range"
                  min={80}
                  max={600}
                  step={20}
                  value={synth.noteDurationMs}
                  onChange={(e) =>
                    setSynth((s) => ({ ...s, noteDurationMs: Number(e.target.value) }))
                  }
                  className="w-full accent-indigo-600"
                />
              </div>
            </div>
          </div>

          {/* 3. Volume & Ring Duration */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl border border-gray-200 dark:border-gray-800">
            <div className="space-y-1">
              <Label className="text-[11px] text-gray-500">
                Volume: {Math.round(volume * 100)}%
              </Label>
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                className="w-full accent-indigo-600"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="ring-duration" className="text-[11px] text-gray-500">
                Ring Duration (seconds)
              </Label>
              <Input
                id="ring-duration"
                type="number"
                min={5}
                max={120}
                value={durationSec}
                onChange={(e) =>
                  setDurationSec(Math.min(120, Math.max(5, Number(e.target.value) || 30)))
                }
                className="h-8 text-xs"
              />
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" onClick={handleSave} className="gap-1.5">
            <Check className="h-3.5 w-3.5" />
            <span>Save & Use Sound</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
