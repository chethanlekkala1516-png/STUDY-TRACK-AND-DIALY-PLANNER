import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlarmClock, BellOff, Volume2, Clock } from 'lucide-react';
import { useAuth, DEFAULT_DEMO_USER_ID } from './AuthContext';
import { Button } from '@/components/ui/button';
import { toast } from '@/lib/notifications';
import { formatTime } from '@/lib/date-utils';
import {
  type AlarmTone,
  startRingingAlarm,
  stopRingingAlarm,
  unlockAudio,
} from '@/lib/sound-engine';
import {
  notifyStudyAlert,
  syncNativeAlarmNotifications,
  triggerHaptic,
} from '@/lib/mobile-native';

export interface StudyAlarm {
  id: string;
  title: string;
  time: string; // HH:mm
  days: number[]; // 0=Sun..6=Sat; empty => one-time
  tone: AlarmTone;
  volume: number; // 0.1..1.0
  snoozeMinutes: number;
  enabled: boolean;
  created_at: string;
}

interface RingingState {
  alarm: StudyAlarm;
  isSnoozed?: boolean;
}

interface AlarmContextType {
  alarms: StudyAlarm[];
  ringing: RingingState | null;
  addAlarm: (data: Omit<StudyAlarm, 'id' | 'created_at'>) => void;
  updateAlarm: (id: string, data: Partial<StudyAlarm>) => void;
  toggleAlarm: (id: string) => void;
  deleteAlarm: (id: string) => void;
  importAlarms: (incoming: StudyAlarm[], mode: 'replace' | 'merge') => number;
  dismissRinging: () => void;
  snoozeRinging: () => void;
}

const AlarmContext = createContext<AlarmContextType>({} as AlarmContextType);

const DEFAULT_SAMPLE_ALARMS: StudyAlarm[] = [
  {
    id: 'alarm-morning-study',
    title: 'Morning Revision Block',
    time: '06:30',
    days: [1, 2, 3, 4, 5],
    tone: 'chime',
    volume: 0.85,
    snoozeMinutes: 5,
    enabled: false,
    created_at: new Date().toISOString(),
  },
  {
    id: 'alarm-evening-practice',
    title: 'Evening Practice & Recall',
    time: '20:00',
    days: [0, 1, 2, 3, 4, 5, 6],
    tone: 'bell',
    volume: 0.85,
    snoozeMinutes: 10,
    enabled: false,
    created_at: new Date().toISOString(),
  },
];

export function AlarmProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id || DEFAULT_DEMO_USER_ID;
  const storageKey = `studyflow_${userId}_alarms`;

  const [alarms, setAlarms] = useState<StudyAlarm[]>([]);
  const [ringing, setRinging] = useState<RingingState | null>(null);
  const [snoozes, setSnoozes] = useState<{ alarm: StudyAlarm; triggerAt: number }[]>([]);

  const lastTriggeredMinuteRef = useRef<Record<string, string>>({});

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setAlarms(parsed);
          return;
        }
      }
    } catch {
      // Fallback to default sample alarms
    }
    localStorage.setItem(storageKey, JSON.stringify(DEFAULT_SAMPLE_ALARMS));
    setAlarms(DEFAULT_SAMPLE_ALARMS);
  }, [storageKey]);

  const persistAlarms = useCallback(
    (next: StudyAlarm[]) => {
      setAlarms(next);
      localStorage.setItem(storageKey, JSON.stringify(next));
      void syncNativeAlarmNotifications(
        next.map((a) => ({
          alarmId: a.id,
          title: a.title,
          time: a.time,
          days: a.days,
          enabled: a.enabled,
        }))
      );
    },
    [storageKey]
  );

  useEffect(() => {
    void syncNativeAlarmNotifications(
      alarms.map((a) => ({
        alarmId: a.id,
        title: a.title,
        time: a.time,
        days: a.days,
        enabled: a.enabled,
      }))
    );
  }, [alarms]);

  const triggerAlarmNow = useCallback(
    (alarm: StudyAlarm, isSnoozed = false) => {
      setRinging({ alarm, isSnoozed });
      startRingingAlarm(alarm.tone, alarm.volume, 45000);
      void triggerHaptic('success');
      void notifyStudyAlert(
        `⏰ ${alarm.title}`,
        `StudyFlow alarm (${formatTime(alarm.time)})`
      );
    },
    []
  );

  // Foreground second-by-second alarm watcher (active across all routes)
  useEffect(() => {
    const timer = setInterval(() => {
      const now = new Date();
      const nowMs = now.getTime();
      const hh = now.getHours().toString().padStart(2, '0');
      const mm = now.getMinutes().toString().padStart(2, '0');
      const currentHHmm = `${hh}:${mm}`;
      const dayOfWeek = now.getDay();
      const minuteStamp = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}-${currentHHmm}`;

      // Check snoozed alarms first
      setSnoozes((prev) => {
        const due = prev.find((s) => nowMs >= s.triggerAt);
        if (!due) return prev;
        triggerAlarmNow(due.alarm, true);
        return prev.filter((s) => s !== due);
      });

      // Check scheduled alarms
      let oneShotToDisable: string[] = [];
      for (const alarm of alarms) {
        if (!alarm.enabled) continue;
        if (alarm.time !== currentHHmm) continue;
        if (alarm.days.length > 0 && !alarm.days.includes(dayOfWeek)) continue;
        if (lastTriggeredMinuteRef.current[alarm.id] === minuteStamp) continue;

        lastTriggeredMinuteRef.current[alarm.id] = minuteStamp;
        triggerAlarmNow(alarm, false);
        if (alarm.days.length === 0) {
          oneShotToDisable.push(alarm.id);
        }
      }

      if (oneShotToDisable.length > 0) {
        const disabledSet = new Set(oneShotToDisable);
        persistAlarms(
          alarms.map((a) => (disabledSet.has(a.id) ? { ...a, enabled: false } : a))
        );
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [alarms, persistAlarms, triggerAlarmNow]);

  const addAlarm = (data: Omit<StudyAlarm, 'id' | 'created_at'>) => {
    unlockAudio();
    const id =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `alarm_${Date.now()}`;
    const newAlarm: StudyAlarm = {
      ...data,
      id,
      created_at: new Date().toISOString(),
    };
    persistAlarms([newAlarm, ...alarms]);
    toast({
      title: 'Alarm saved',
      description: `${newAlarm.title} set for ${formatTime(newAlarm.time)}`,
      type: 'success',
    });
  };

  const updateAlarm = (id: string, data: Partial<StudyAlarm>) => {
    unlockAudio();
    persistAlarms(alarms.map((a) => (a.id === id ? { ...a, ...data } : a)));
    toast({ title: 'Alarm updated', type: 'success' });
  };

  const toggleAlarm = (id: string) => {
    unlockAudio();
    const target = alarms.find((a) => a.id === id);
    const nextEnabled = target ? !target.enabled : true;
    persistAlarms(alarms.map((a) => (a.id === id ? { ...a, enabled: nextEnabled } : a)));
    void triggerHaptic('light');
    if (target) {
      toast({
        title: nextEnabled ? 'Alarm enabled' : 'Alarm turned off',
        description: `${target.title} (${formatTime(target.time)})`,
        type: 'info',
      });
    }
  };

  const deleteAlarm = (id: string) => {
    persistAlarms(alarms.filter((a) => a.id !== id));
    toast({ title: 'Alarm deleted', type: 'info' });
  };

  const importAlarms = useCallback(
    (incoming: StudyAlarm[], mode: 'replace' | 'merge'): number => {
      if (!Array.isArray(incoming)) return 0;
      const validTones = new Set(['chime', 'bell', 'pulse', 'gentle', 'custom']);
      const normalized: StudyAlarm[] = incoming
        .filter((a) => a && typeof a.time === 'string' && /^\d{2}:\d{2}$/.test(a.time))
        .map((a, idx) => ({
          id:
            typeof a.id === 'string' && a.id.trim()
              ? a.id.trim()
              : `alarm_imp_${Date.now()}_${idx}`,
          title: typeof a.title === 'string' && a.title.trim() ? a.title.trim() : 'Study Alarm',
          time: a.time,
          days: Array.isArray(a.days)
            ? a.days.filter((d): d is number => typeof d === 'number' && d >= 0 && d <= 6)
            : [],
          tone: validTones.has(a.tone) ? a.tone : 'chime',
          volume:
            typeof a.volume === 'number' && Number.isFinite(a.volume)
              ? Math.min(1, Math.max(0.1, a.volume))
              : 0.85,
          snoozeMinutes:
            typeof a.snoozeMinutes === 'number' && Number.isFinite(a.snoozeMinutes)
              ? Math.min(60, Math.max(1, Math.round(a.snoozeMinutes)))
              : 5,
          enabled: Boolean(a.enabled),
          created_at:
            typeof a.created_at === 'string' && a.created_at
              ? a.created_at
              : new Date().toISOString(),
        }));

      if (mode === 'replace') {
        persistAlarms(normalized);
        return normalized.length;
      }

      const existingIds = new Set(alarms.map((a) => a.id));
      const deduped = normalized.map((a) =>
        existingIds.has(a.id) ? { ...a, id: `${a.id}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}` } : a
      );
      persistAlarms([...deduped, ...alarms]);
      return deduped.length;
    },
    [alarms, persistAlarms]
  );

  const dismissRinging = () => {
    stopRingingAlarm();
    setRinging(null);
  };

  const snoozeRinging = () => {
    if (!ringing) return;
    stopRingingAlarm();
    const snoozeMins = ringing.alarm.snoozeMinutes || 5;
    const triggerAt = Date.now() + snoozeMins * 60 * 1000;
    setSnoozes((prev) => [...prev, { alarm: ringing.alarm, triggerAt }]);
    toast({
      title: `Snoozed for ${snoozeMins} minutes`,
      description: ringing.alarm.title,
      type: 'info',
    });
    setRinging(null);
  };

  return (
    <AlarmContext.Provider
      value={{
        alarms,
        ringing,
        addAlarm,
        updateAlarm,
        toggleAlarm,
        deleteAlarm,
        importAlarms,
        dismissRinging,
        snoozeRinging,
      }}
    >
      {children}

      {ringing && (
        <div
          role="alertdialog"
          aria-modal="true"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
        >
          <div className="w-full max-w-sm rounded-3xl border border-indigo-400/50 bg-white dark:bg-gray-900 p-6 shadow-2xl text-center space-y-5 animate-in fade-in zoom-in-95">
            <div className="mx-auto h-16 w-16 rounded-2xl bg-gradient-to-tr from-indigo-600 to-violet-600 flex items-center justify-center text-white shadow-lg shadow-indigo-500/30 animate-bounce">
              <AlarmClock className="h-8 w-8" />
            </div>

            <div className="space-y-1">
              <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-widest text-indigo-600 dark:text-indigo-400">
                <Volume2 className="h-3.5 w-3.5" />
                {ringing.isSnoozed ? 'Snoozed Alarm' : 'StudyFlow Alarm'}
              </span>
              <h2 className="text-xl font-black text-gray-900 dark:text-white">
                {ringing.alarm.title}
              </h2>
              <p className="text-2xl font-mono font-bold text-indigo-600 dark:text-indigo-400">
                {formatTime(ringing.alarm.time)}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <Button
                type="button"
                variant="outline"
                onClick={snoozeRinging}
                className="h-11 gap-1.5 rounded-xl font-semibold"
              >
                <Clock className="h-4 w-4" />
                Snooze {ringing.alarm.snoozeMinutes}m
              </Button>
              <Button
                type="button"
                onClick={dismissRinging}
                className="h-11 gap-1.5 rounded-xl font-bold bg-indigo-600 hover:bg-indigo-700 text-white"
              >
                <BellOff className="h-4 w-4" />
                Dismiss
              </Button>
            </div>
          </div>
        </div>
      )}
    </AlarmContext.Provider>
  );
}

export function useAlarms() {
  return useContext(AlarmContext);
}
