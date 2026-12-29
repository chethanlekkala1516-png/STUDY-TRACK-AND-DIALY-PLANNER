import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SplashScreen } from '@capacitor/splash-screen';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { LocalNotifications, Weekday } from '@capacitor/local-notifications';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

export const ALARM_CHANNEL_ID = 'studyflow_alarms';
export const FOCUS_TIMER_NOTIFICATION_ID = 910001;

let channelReady = false;

export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export async function hideSplashScreen(): Promise<void> {
  if (!isNativeApp()) return;
  try {
    await SplashScreen.hide();
  } catch {
    // Ignore if splash screen already hidden
  }
}

export async function syncNativeStatusBar(resolvedTheme: 'light' | 'dark'): Promise<void> {
  if (!isNativeApp()) return;
  try {
    await StatusBar.setStyle({
      style: resolvedTheme === 'dark' ? Style.Dark : Style.Light,
    });
    if (Capacitor.getPlatform() === 'android') {
      await StatusBar.setBackgroundColor({
        color: resolvedTheme === 'dark' ? '#09090b' : '#ffffff',
      });
    }
  } catch {
    // Ignore on platforms where StatusBar API is unavailable
  }
}

export async function triggerHaptic(kind: 'light' | 'medium' | 'success' = 'light'): Promise<void> {
  if (!isNativeApp()) return;
  try {
    if (kind === 'success') {
      await Haptics.notification({ type: NotificationType.Success });
    } else {
      await Haptics.impact({
        style: kind === 'medium' ? ImpactStyle.Medium : ImpactStyle.Light,
      });
    }
  } catch {
    // Haptics not supported on all devices
  }
}

export async function ensureAlarmNotificationChannel(): Promise<boolean> {
  if (!isNativeApp()) {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'granted') return true;
      if (Notification.permission !== 'denied') {
        const res = await Notification.requestPermission();
        return res === 'granted';
      }
    }
    return false;
  }

  try {
    const perms = await LocalNotifications.checkPermissions();
    let display = perms.display;
    if (display !== 'granted') {
      const req = await LocalNotifications.requestPermissions();
      display = req.display;
    }
    if (display !== 'granted') return false;

    if (!channelReady && Capacitor.getPlatform() === 'android') {
      await LocalNotifications.createChannel({
        id: ALARM_CHANNEL_ID,
        name: 'STUDYFLOW Alarms & Focus Timer',
        description: 'Alarm chimes and focus session completion alerts',
        importance: 5,
        visibility: 1,
        sound: 'study_alarm.wav',
        vibration: true,
        lights: true,
        lightColor: '#4f46e5',
      });
      channelReady = true;
    }
    return true;
  } catch {
    return false;
  }
}

export async function checkExactAlarmPermission(): Promise<'granted' | 'denied' | 'prompt' | 'unknown'> {
  if (!isNativeApp() || Capacitor.getPlatform() !== 'android') return 'granted';
  try {
    const status = await LocalNotifications.checkExactNotificationSetting();
    return status.exact_alarm as 'granted' | 'denied' | 'prompt';
  } catch {
    return 'unknown';
  }
}

export async function openExactAlarmSettings(): Promise<void> {
  if (!isNativeApp() || Capacitor.getPlatform() !== 'android') return;
  try {
    await LocalNotifications.changeExactNotificationSetting();
  } catch {
    // Ignore if unavailable
  }
}

export async function notifyStudyAlert(title: string, body: string): Promise<void> {
  if (isNativeApp()) {
    try {
      const granted = await ensureAlarmNotificationChannel();
      if (granted) {
        await LocalNotifications.schedule({
          notifications: [
            {
              id: Math.floor(Date.now() % 2147483647),
              title,
              body,
              channelId: ALARM_CHANNEL_ID,
              sound: 'study_alarm.wav',
              foreground: true,
              schedule: { at: new Date(Date.now() + 250), allowWhileIdle: true },
            },
          ],
        });
      }
    } catch {
      // Ignore notification errors
    }
    return;
  }

  if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
    try {
      new Notification(title, { body });
    } catch {
      // Ignore Web Notification errors
    }
  }
}

export async function scheduleFocusEndNotification(secondsFromNow: number, modeLabel: string): Promise<void> {
  if (!isNativeApp() || secondsFromNow <= 0) return;
  try {
    const granted = await ensureAlarmNotificationChannel();
    if (!granted) return;
    await LocalNotifications.cancel({ notifications: [{ id: FOCUS_TIMER_NOTIFICATION_ID }] });
    await LocalNotifications.schedule({
      notifications: [
        {
          id: FOCUS_TIMER_NOTIFICATION_ID,
          title: `STUDYFLOW — ${modeLabel} Complete`,
          body: 'Time is up! Tap to review your focus session.',
          channelId: ALARM_CHANNEL_ID,
          sound: 'study_alarm.wav',
          foreground: true,
          schedule: {
            at: new Date(Date.now() + secondsFromNow * 1000),
            allowWhileIdle: true,
          },
        },
      ],
    });
  } catch {
    // Ignore background scheduling errors
  }
}

export async function cancelFocusEndNotification(): Promise<void> {
  if (!isNativeApp()) return;
  try {
    await LocalNotifications.cancel({ notifications: [{ id: FOCUS_TIMER_NOTIFICATION_ID }] });
  } catch {
    // Ignore
  }
}

export interface NativeAlarmScheduleInput {
  alarmId: string;
  title: string;
  time: string; // HH:mm
  days: number[]; // 0=Sun..6=Sat; empty => next occurrence (one-shot)
  enabled: boolean;
}

function hashToNotificationId(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    h = ((h << 5) - h + seed.charCodeAt(i)) | 0;
  }
  return Math.abs(h % 2000000000) + 1000;
}

function toCapacitorWeekday(jsDay: number): Weekday {
  const map: Weekday[] = [
    Weekday.Sunday,
    Weekday.Monday,
    Weekday.Tuesday,
    Weekday.Wednesday,
    Weekday.Thursday,
    Weekday.Friday,
    Weekday.Saturday,
  ];
  return map[jsDay] ?? Weekday.Monday;
}

export async function syncNativeAlarmNotifications(alarms: NativeAlarmScheduleInput[]): Promise<void> {
  if (!isNativeApp()) return;
  try {
    const pending = await LocalNotifications.getPending();
    const alarmNotifs = pending.notifications
      .filter((n) => n.extra && n.extra.__studyflowAlarm)
      .map((n) => ({ id: n.id }));
    if (alarmNotifs.length > 0) {
      await LocalNotifications.cancel({ notifications: alarmNotifs });
    }

    const enabledAlarms = alarms.filter((a) => a.enabled);
    if (enabledAlarms.length === 0) return;

    const granted = await ensureAlarmNotificationChannel();
    if (!granted) return;

    const toSchedule = [];
    const now = new Date();

    for (const alarm of enabledAlarms) {
      const [h, m] = alarm.time.split(':').map(Number);
      if (Number.isNaN(h) || Number.isNaN(m)) continue;

      if (alarm.days.length === 0) {
        const target = new Date(now);
        target.setHours(h, m, 0, 0);
        if (target <= now) {
          target.setDate(target.getDate() + 1);
        }
        toSchedule.push({
          id: hashToNotificationId(`${alarm.alarmId}-once`),
          title: `⏰ ${alarm.title}`,
          body: `Scheduled study alarm for ${alarm.time}`,
          channelId: ALARM_CHANNEL_ID,
          sound: 'study_alarm.wav',
          foreground: true,
          extra: { __studyflowAlarm: true, alarmId: alarm.alarmId },
          schedule: {
            at: target,
            allowWhileIdle: true,
          },
        });
      } else {
        for (const day of alarm.days) {
          toSchedule.push({
            id: hashToNotificationId(`${alarm.alarmId}-day-${day}`),
            title: `⏰ ${alarm.title}`,
            body: `Study alarm (${alarm.time})`,
            channelId: ALARM_CHANNEL_ID,
            sound: 'study_alarm.wav',
            foreground: true,
            extra: { __studyflowAlarm: true, alarmId: alarm.alarmId },
            schedule: {
              on: {
                weekday: toCapacitorWeekday(day),
                hour: h,
                minute: m,
                second: 0,
              },
              repeats: true,
              allowWhileIdle: true,
            },
          });
        }
      }
    }

    if (toSchedule.length > 0) {
      await LocalNotifications.schedule({ notifications: toSchedule });
    }
  } catch (err) {
    console.warn('Could not sync native alarms:', err);
  }
}

export async function exportTextFile(
  filename: string,
  content: string,
  mimeType: string = 'application/json'
): Promise<boolean> {
  if (isNativeApp()) {
    try {
      const result = await Filesystem.writeFile({
        path: filename,
        data: content,
        directory: Directory.Cache,
        encoding: Encoding.UTF8,
      });
      await Share.share({
        title: filename,
        url: result.uri,
        dialogTitle: `Share ${filename}`,
      });
      return true;
    } catch (err) {
      console.warn('Native file share failed, falling back to browser download:', err);
    }
  }

  const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
  return true;
}
