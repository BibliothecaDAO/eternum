import { countsTowardDailyCap, DAILY_ALERT_CAP, dailyCapOf, type NotificationKind } from "./notification-kinds";

export interface DailyAlerts {
  slots: string[];
  kinds: Partial<Record<NotificationKind, number>>;
}

export const NO_DAILY_ALERTS: DailyAlerts = { slots: [], kinds: {} };

export function claimDailyAlert(day: DailyAlerts, kind: NotificationKind, slot: string): DailyAlerts | null {
  if (!countsTowardDailyCap(kind) || day.slots.includes(slot)) return day;
  const ofKind = day.kinds[kind] ?? 0;
  const cap = dailyCapOf(kind);
  if (day.slots.length >= DAILY_ALERT_CAP || (cap !== undefined && ofKind >= cap)) return null;
  return { slots: [...day.slots, slot], kinds: { ...day.kinds, [kind]: ofKind + 1 } };
}

export interface DeepWave {
  start: number;
  attacks: number;
  until: number;
}

export function joinWave(wave: DeepWave | undefined, at: number, mergeMs: number): { wave: DeepWave; fresh: boolean } {
  if (wave && at < wave.until) return { wave: { ...wave, attacks: wave.attacks + 1 }, fresh: false };
  return { wave: { start: at, attacks: 1, until: at + mergeMs }, fresh: true };
}
