import { formatClockTime, formatDate } from "@bibliothecadao/types";
import { words } from "@/ui/design-system/kit/words";

function toDate(value: string | Date): Date {
  return value instanceof Date ? value : new Date(value);
}

function dayOf(value: string | Date): number {
  const date = toDate(value);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function dayName(day: number): string {
  const today = new Date();
  if (day === dayOf(today)) return words.todayWord;
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  return day === dayOf(yesterday) ? words.yesterday : formatDate(day / 1000);
}

/** The day line above each day's first message, keyed by its index: the oldest message's day included. */
export function computeDateSeparators(messages: readonly { createdAt: string | Date }[]): Map<number, string> {
  const separators = new Map<number, string>();
  for (let i = 0; i < messages.length; i++) {
    const day = dayOf(messages[i].createdAt);
    if (i === 0 || dayOf(messages[i - 1].createdAt) !== day) separators.set(i, dayName(day));
  }
  return separators;
}

/** When a message was sent, as a list of conversations shows it: its time today, its day before. */
export function whenSent(value: string | Date): string {
  const day = dayOf(value);
  return day === dayOf(new Date()) ? formatClockTime(toDate(value).getTime() / 1000) : dayName(day);
}

/** Within this long of a sender's last message, their next one joins its run, under the same name and time. */
const RUN_MS = 5 * 60_000;

/**
 * Whether a message starts a run (its name, portrait and time drawn over it): a new sender, a gap of five minutes or a
 * day, or a reply, which carries its quote over its own name.
 */
export function startsRun(
  previous: { senderId: string; createdAt: string | Date } | undefined,
  message: { senderId: string; createdAt: string | Date; replies: boolean },
): boolean {
  if (!previous || message.replies || previous.senderId !== message.senderId) return true;
  const gap = toDate(message.createdAt).getTime() - toDate(previous.createdAt).getTime();
  return gap > RUN_MS || dayOf(previous.createdAt) !== dayOf(message.createdAt);
}
