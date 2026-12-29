import React, { useEffect, useMemo, useState } from 'react';
import {
  AlarmClock,
  Plus,
  Trash2,
  FileEdit,
  Volume2,
  BellRing,
  Sparkles,
  ShieldAlert,
  Sliders,
} from 'lucide-react';
import { SoundEditorDialog } from '@/components/SoundEditorDialog';
import { useAlarms, type StudyAlarm } from '@/contexts/AlarmContext';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { EmptyState } from '@/components/ui/empty-state';
import { formatTime } from '@/lib/date-utils';
import {
  ALARM_TONES,
  type AlarmTone,
  playAlarmToneOnce,
  unlockAudio,
} from '@/lib/sound-engine';
import {
  checkExactAlarmPermission,
  ensureAlarmNotificationChannel,
  isNativeApp,
  openExactAlarmSettings,
} from '@/lib/mobile-native';
import { toast } from '@/lib/notifications';

const DAY_BUTTONS = [
  { index: 1, short: 'Mon' },
  { index: 2, short: 'Tue' },
  { index: 3, short: 'Wed' },
  { index: 4, short: 'Thu' },
  { index: 5, short: 'Fri' },
  { index: 6, short: 'Sat' },
  { index: 0, short: 'Sun' },
];

const QUICK_PRESETS = [
  { title: 'Morning Study Session', time: '06:30', days: [1, 2, 3, 4, 5], tone: 'chime' as AlarmTone },
  { title: 'Morning Lecture Prep', time: '08:45', days: [1, 2, 3, 4, 5], tone: 'bell' as AlarmTone },
  { title: 'Afternoon Mock Drill', time: '16:00', days: [0, 6], tone: 'pulse' as AlarmTone },
  { title: 'Evening Daily Revision', time: '20:00', days: [0, 1, 2, 3, 4, 5, 6], tone: 'gentle' as AlarmTone },
];

function formatDaysLabel(days: number[]): string {
  if (days.length === 0) return 'Once';
  if (days.length === 7) return 'Every day';
  const sorted = [...days].sort((a, b) => a - b);
  if (sorted.join(',') === '1,2,3,4,5') return 'Weekdays';
  if (sorted.join(',') === '0,6') return 'Weekends';
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return sorted.map((d) => names[d]).join(', ');
}

export default function Alarms() {
  const { alarms, addAlarm, updateAlarm, toggleAlarm, deleteAlarm } = useAlarms();

  const [now, setNow] = useState(() => new Date());
  const [exactAlarmStatus, setExactAlarmStatus] = useState<string>('granted');

  // Create / Edit modal state
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingAlarm, setEditingAlarm] = useState<StudyAlarm | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formTime, setFormTime] = useState('07:00');
  const [formDays, setFormDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [formTone, setFormTone] = useState<AlarmTone>('chime');
  const [formVolume, setFormVolume] = useState<number>(0.85);
  const [formSnooze, setFormSnooze] = useState<number>(5);
  const [soundEditorOpen, setSoundEditorOpen] = useState(false);

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (isNativeApp()) {
      void checkExactAlarmPermission().then(setExactAlarmStatus);
    }
  }, []);

  const currentClock = useMemo(() => {
    const hh = now.getHours().toString().padStart(2, '0');
    const mm = now.getMinutes().toString().padStart(2, '0');
    const ss = now.getSeconds().toString().padStart(2, '0');
    return `${formatTime(`${hh}:${mm}`)} : ${ss}`;
  }, [now]);

  const activeCount = useMemo(() => alarms.filter((a) => a.enabled).length, [alarms]);

  const openCreateDialog = () => {
    setEditingAlarm(null);
    setFormTitle('');
    setFormTime('07:00');
    setFormDays([1, 2, 3, 4, 5]);
    setFormTone('chime');
    setFormVolume(0.85);
    setFormSnooze(5);
    setDialogOpen(true);
  };

  const openEditDialog = (alarm: StudyAlarm) => {
    setEditingAlarm(alarm);
    setFormTitle(alarm.title);
    setFormTime(alarm.time);
    setFormDays(alarm.days);
    setFormTone(alarm.tone);
    setFormVolume(alarm.volume);
    setFormSnooze(alarm.snoozeMinutes);
    setDialogOpen(true);
  };

  const toggleDay = (dayIndex: number) => {
    setFormDays((prev) =>
      prev.includes(dayIndex) ? prev.filter((d) => d !== dayIndex) : [...prev, dayIndex]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    unlockAudio();
    await ensureAlarmNotificationChannel();

    const cleanTitle = formTitle.trim() || 'Study Alarm';
    if (editingAlarm) {
      updateAlarm(editingAlarm.id, {
        title: cleanTitle,
        time: formTime,
        days: formDays,
        tone: formTone,
        volume: formVolume,
        snoozeMinutes: formSnooze,
      });
    } else {
      addAlarm({
        title: cleanTitle,
        time: formTime,
        days: formDays,
        tone: formTone,
        volume: formVolume,
        snoozeMinutes: formSnooze,
        enabled: true,
      });
    }
    setDialogOpen(false);
  };

  const handleTestTone = (tone: AlarmTone = 'chime', volume: number = 0.85) => {
    unlockAudio();
    playAlarmToneOnce(tone, volume);
    toast({
      title: `Playing "${ALARM_TONES.find((t) => t.id === tone)?.label || tone}" preview`,
      type: 'info',
    });
  };

  const handleAddPreset = async (preset: (typeof QUICK_PRESETS)[number]) => {
    unlockAudio();
    await ensureAlarmNotificationChannel();
    addAlarm({
      title: preset.title,
      time: preset.time,
      days: preset.days,
      tone: preset.tone,
      volume: 0.85,
      snoozeMinutes: 5,
      enabled: true,
    });
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* ─── Header & Live Clock Card ───────────────────────────────── */}
      <div className="p-6 rounded-2xl bg-gradient-to-r from-indigo-900 via-indigo-800 to-violet-900 text-white shadow-xl shadow-indigo-900/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-indigo-200 text-xs font-medium">
            <AlarmClock className="h-3.5 w-3.5 text-amber-300" />
            <span>Study Alarms & Reminders</span>
          </div>
          <h1 className="text-2xl md:text-3xl font-black font-mono tracking-tight">
            {currentClock}
          </h1>
          <p className="text-xs text-indigo-200">
            {activeCount} active {activeCount === 1 ? 'alarm' : 'alarms'} configured
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => handleTestTone()}
            className="gap-1.5 text-xs bg-white/15 hover:bg-white/25 text-white border-0"
          >
            <Volume2 className="h-4 w-4" />
            Test Sound
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setSoundEditorOpen(true)}
            className="gap-1.5 text-xs bg-white/15 hover:bg-white/25 text-white border-0"
          >
            <Sliders className="h-4 w-4" />
            Edit Sound
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={openCreateDialog}
            className="gap-1.5 text-xs bg-white text-indigo-700 hover:bg-indigo-50 font-bold"
          >
            <Plus className="h-4 w-4" />
            New Alarm
          </Button>
        </div>
      </div>

      {/* ─── Android Exact Alarm Notice (when needed) ───────────────── */}
      {isNativeApp() && exactAlarmStatus !== 'granted' && (
        <Card className="p-4 border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
            <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
            <div>
              <p className="font-bold">Allow Exact Alarms on Android</p>
              <p className="text-[11px] opacity-85">
                Enable "Alarms & reminders" permission so your study alarms and Focus Timer ring on time even in background.
              </p>
            </div>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void openExactAlarmSettings()}
            className="text-xs shrink-0 border-amber-400 text-amber-800 dark:text-amber-200"
          >
            Grant Permission
          </Button>
        </Card>
      )}

      {/* ─── Quick Presets ──────────────────────────────────────────── */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-bold flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-indigo-600" />
            Quick Study Alarm Presets
          </CardTitle>
          <CardDescription className="text-xs">
            One-tap alarms for daily study blocks and classes
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {QUICK_PRESETS.map((preset) => (
            <button
              key={preset.title}
              type="button"
              onClick={() => void handleAddPreset(preset)}
              className="flex items-center justify-between p-3 rounded-xl border border-gray-200/80 dark:border-gray-800 hover:border-indigo-400 hover:bg-indigo-50/40 dark:hover:bg-indigo-950/30 transition-all text-left"
            >
              <div>
                <p className="text-xs font-bold text-gray-900 dark:text-white">{preset.title}</p>
                <p className="text-[11px] text-gray-500">
                  {formatTime(preset.time)} &bull; {formatDaysLabel(preset.days)}
                </p>
              </div>
              <Plus className="h-4 w-4 text-indigo-600 shrink-0" />
            </button>
          ))}
        </CardContent>
      </Card>

      {/* ─── Configured Alarms List ─────────────────────────────────── */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-bold flex items-center gap-2">
            <BellRing className="h-4 w-4 text-indigo-600" />
            Your Alarms
          </CardTitle>
        </CardHeader>
        <CardContent>
          {alarms.length === 0 ? (
            <EmptyState
              icon={AlarmClock}
              title="No alarms set"
              description="Add a study alarm or use a quick preset above to stay on schedule."
              actionLabel="Create Alarm"
              onAction={openCreateDialog}
            />
          ) : (
            <div className="divide-y divide-gray-100 dark:divide-gray-800">
              {alarms.map((alarm) => (
                <div
                  key={alarm.id}
                  className={`py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-opacity ${
                    alarm.enabled ? 'opacity-100' : 'opacity-60'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="text-2xl font-black font-mono text-gray-900 dark:text-white">
                        {formatTime(alarm.time)}
                      </span>
                      <Badge variant="secondary" className="text-[11px]">
                        {formatDaysLabel(alarm.days)}
                      </Badge>
                      <Badge variant="outline" className="text-[10px] gap-1">
                        <Volume2 className="h-3 w-3" />
                        {ALARM_TONES.find((t) => t.id === alarm.tone)?.label || alarm.tone}
                      </Badge>
                    </div>
                    <p className="text-xs font-semibold text-gray-600 dark:text-gray-300">
                      {alarm.title} &bull; Snooze {alarm.snoozeMinutes}m
                    </p>
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-center">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => handleTestTone(alarm.tone, alarm.volume)}
                      title="Preview alarm sound"
                      className="h-8 w-8 text-gray-500 hover:text-indigo-600"
                    >
                      <Volume2 className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => openEditDialog(alarm)}
                      title="Edit alarm"
                      className="h-8 w-8 text-gray-500 hover:text-indigo-600"
                    >
                      <FileEdit className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => deleteAlarm(alarm.id)}
                      title="Delete alarm"
                      className="h-8 w-8 text-gray-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                    <Switch
                      checked={alarm.enabled}
                      onCheckedChange={() => toggleAlarm(alarm.id)}
                      aria-label={`Toggle ${alarm.title}`}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* ─── Create / Edit Alarm Dialog ─────────────────────────────── */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlarmClock className="h-5 w-5 text-indigo-600" />
              {editingAlarm ? 'Edit Study Alarm' : 'New Study Alarm'}
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="alarmTime">Alarm Time</Label>
                <Input
                  id="alarmTime"
                  type="time"
                  value={formTime}
                  onChange={(e) => setFormTime(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="alarmSnooze">Snooze Duration</Label>
                <Select
                  value={String(formSnooze)}
                  onValueChange={(v) => setFormSnooze(Number(v))}
                >
                  <SelectTrigger id="alarmSnooze">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="5">5 minutes</SelectItem>
                    <SelectItem value="10">10 minutes</SelectItem>
                    <SelectItem value="15">15 minutes</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="alarmTitle">Label</Label>
              <Input
                id="alarmTitle"
                placeholder="e.g. Morning DSA Revision"
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Repeat Days</Label>
                <div className="flex gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setFormDays([0, 1, 2, 3, 4, 5, 6])}
                    className="text-indigo-600 hover:underline font-medium"
                  >
                    Daily
                  </button>
                  <span className="text-gray-300">|</span>
                  <button
                    type="button"
                    onClick={() => setFormDays([1, 2, 3, 4, 5])}
                    className="text-indigo-600 hover:underline font-medium"
                  >
                    Weekdays
                  </button>
                  <span className="text-gray-300">|</span>
                  <button
                    type="button"
                    onClick={() => setFormDays([])}
                    className="text-indigo-600 hover:underline font-medium"
                  >
                    Once
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {DAY_BUTTONS.map((day) => {
                  const active = formDays.includes(day.index);
                  return (
                    <button
                      key={day.index}
                      type="button"
                      onClick={() => toggleDay(day.index)}
                      className={`h-9 rounded-lg text-xs font-bold border transition-all ${
                        active
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-gray-50 dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700'
                      }`}
                    >
                      {day.short}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Alarm Sound</Label>
              <div className="flex items-center gap-2">
                <Select value={formTone} onValueChange={(v) => setFormTone(v as AlarmTone)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ALARM_TONES.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleTestTone(formTone, formVolume)}
                  className="shrink-0 gap-1"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  Test
                </Button>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="alarmVolume">Volume</Label>
                <span className="text-xs font-mono text-gray-500">
                  {Math.round(formVolume * 100)}%
                </span>
              </div>
              <input
                id="alarmVolume"
                type="range"
                min="0.1"
                max="1"
                step="0.05"
                value={formVolume}
                onChange={(e) => setFormVolume(Number(e.target.value))}
                className="w-full accent-indigo-600"
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" className="bg-indigo-600 hover:bg-indigo-700 text-white">
                {editingAlarm ? 'Save Changes' : 'Create Alarm'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <SoundEditorDialog
        open={soundEditorOpen}
        onOpenChange={setSoundEditorOpen}
        onSaved={(tone, vol) => {
          setFormTone(tone);
          setFormVolume(vol);
        }}
      />
    </div>
  );
}
