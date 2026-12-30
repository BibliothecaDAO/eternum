import { joinWords } from "./count";
import { DATE_LOCALE, onLanguageChange } from "./language";
import { sharedWords } from "./table";
function formatters() {
  const unit = sharedWords.time;
  const CLOCK = new Intl.DateTimeFormat(DATE_LOCALE, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const DAY_MONTH = new Intl.DateTimeFormat(DATE_LOCALE, { day: "numeric", month: "short" });
  const DAY_MONTH_YEAR = new Intl.DateTimeFormat(DATE_LOCALE, { day: "numeric", month: "short", year: "numeric" });
  const LONG_DAY_MONTH = new Intl.DateTimeFormat(DATE_LOCALE, { day: "numeric", month: "long" });
  const LONG_DAY_MONTH_YEAR = new Intl.DateTimeFormat(DATE_LOCALE, { day: "numeric", month: "long", year: "numeric" });
  return { unit, CLOCK, DAY_MONTH, DAY_MONTH_YEAR, LONG_DAY_MONTH, LONG_DAY_MONTH_YEAR };
}
let formats = formatters();
onLanguageChange(() => {
  formats = formatters();
});

/**
 * A duration as "3d 4h", "7h 14m", "12h" or "42m", counted up to the next whole minute so time still left never reads
 * 0m. Frontier passes `{ days: false }`: its days run 8 to 24 hours, so a count of 24-hour days would misread there, and
 * its durations stay in hours ("30h").
 */
export const formatDuration = (seconds: number | undefined, { days = true } = {}): string => {
  if (seconds === undefined) return sharedWords.unknown;
  const minutes = Math.max(0, Math.ceil(seconds / 60));
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (days && hours >= 24) {
    // Past a day the minutes go, rounded into the hour, as they are rounded into the minute below.
    const wholeHours = Math.ceil(minutes / 60);
    const left = wholeHours % 24;
    return left === 0
      ? formats.unit.days(wholeHours / 24)
      : joinWords([formats.unit.days(Math.floor(wholeHours / 24)), formats.unit.hours(left)]);
  }
  if (hours === 0) return formats.unit.minutes(rest);
  return rest === 0 ? formats.unit.hours(hours) : joinWords([formats.unit.hours(hours), formats.unit.minutes(rest)]);
};

/**
 * A duration in three characters at most, where a glance is all that fits (a resource ring's rim): `formatDuration`'s
 * first formats.unit, "42m", "7h", "12d", then weeks past 99 days ("14w") and years past 99 weeks ("2y"). Past 99 years it
 * reads "99y+": more than that, never a smaller number. The full duration is written where there is room.
 */
export const formatShortDuration = (seconds: number): string => {
  const minutes = Math.max(0, Math.ceil(seconds / 60));
  if (minutes < 60) return formats.unit.minutes(minutes);
  if (minutes < 24 * 60) return formats.unit.hours(Math.floor(minutes / 60));
  // Past a day the minutes go, rounded into the hour, as formatDuration rounds them.
  const days = Math.floor(Math.ceil(minutes / 60) / 24);
  if (days < 100) return formats.unit.days(days);
  if (days < 700) return formats.unit.weeks(Math.floor(days / 7));
  const years = Math.floor(days / 365);
  return years < 100 ? formats.unit.years(years) : formats.unit.pastYears;
};

/**
 * A short wait read to the second while it is under ten minutes, "24s" or "2m 10s"; longer, as a duration. Stamina comes
 * back by the second, so the second it is ready is the one a player waits for.
 */
export const formatWait = (seconds: number): string => {
  const left = Math.max(0, Math.ceil(seconds));
  if (left >= 600) return formatDuration(left);
  const minutes = Math.floor(left / 60);
  const rest = left % 60;
  if (minutes === 0) return formats.unit.seconds(rest);
  return rest === 0
    ? formats.unit.minutes(minutes)
    : joinWords([formats.unit.minutes(minutes), formats.unit.seconds(rest)]);
};

export const validUnixSeconds = (unixSeconds: number | null | undefined): number | null =>
  typeof unixSeconds === "number" && Number.isFinite(unixSeconds) && unixSeconds > 0 ? unixSeconds : null;

/** A moment (unix seconds) as the device's local clock time, "21:40". */
export const formatClockTime = (unixSeconds: number | null | undefined): string => {
  const valid = validUnixSeconds(unixSeconds);
  return valid === null ? sharedWords.unknown : formats.CLOCK.format(new Date(valid * 1000));
};

/** A day (unix seconds) as the device's local "7 Oct", with the year only when it is not this year's. */
export const formatDate = (unixSeconds: number | null | undefined, nowSeconds = Date.now() / 1000): string =>
  formatDay(formats.DAY_MONTH, formats.DAY_MONTH_YEAR, unixSeconds, nowSeconds);

export const formatLongDate = (unixSeconds: number | null | undefined, nowSeconds = Date.now() / 1000): string =>
  formatDay(formats.LONG_DAY_MONTH, formats.LONG_DAY_MONTH_YEAR, unixSeconds, nowSeconds);

const formatDay = (
  thisYear: Intl.DateTimeFormat,
  otherYear: Intl.DateTimeFormat,
  unixSeconds: number | null | undefined,
  nowSeconds: number,
): string => {
  const valid = validUnixSeconds(unixSeconds);
  if (valid === null) return sharedWords.unknown;
  const date = new Date(valid * 1000);
  const sameYear = date.getFullYear() === new Date(nowSeconds * 1000).getFullYear();
  return (sameYear ? thisYear : otherYear).format(date);
};

/**
 * A moment a day or more away (unix seconds) as its local day and clock time, "11 Oct 14:32": a clock time alone
 * would read as already past once that time has gone by today.
 */
export const formatMoment = (unixSeconds: number | null | undefined, nowSeconds = Date.now() / 1000): string => {
  const valid = validUnixSeconds(unixSeconds);
  return valid === null ? sharedWords.unknown : joinWords([formatDate(valid, nowSeconds), formatClockTime(valid)]);
};

/** A post or guide's day, written "2025-01-13" in the bundled content, as the device's local day ("13 Jan 2025"). */
export const formatContentDay = (day: string): string => {
  const [year, month, date] = day.split("-").map(Number);
  return formatDate(new Date(year, month - 1, date).getTime() / 1000);
};

/**
 * The top bar's game clock, read to the second: "1h 12m 08s", "1m 08s", "1d 01h 0m 00s"; compact on a phone, without the
 * seconds past an hour ("1h 12m", "1d 1h"). Never below zero.
 */
export const formatGameClock = (seconds: number, { compact = false } = {}): string => {
  const total = Math.max(0, Math.floor(seconds));
  const days = Math.floor(total / 86_400);
  const hours = Math.floor((total % 86_400) / 3_600);
  const minutes = Math.floor((total % 3_600) / 60);
  const minuteSecond = [formats.unit.minutes(minutes), formats.unit.seconds(String(total % 60).padStart(2, "0"))];
  if (compact && days > 0) return joinWords([formats.unit.days(days), formats.unit.hours(hours)]);
  if (compact && hours > 0) return joinWords([formats.unit.hours(hours), formats.unit.minutes(minutes)]);
  if (days > 0)
    return joinWords([formats.unit.days(days), formats.unit.hours(String(hours).padStart(2, "0")), ...minuteSecond]);
  return joinWords(hours > 0 ? [formats.unit.hours(hours), ...minuteSecond] : minuteSecond);
};

/** A countdown read to the second, hours, minutes and seconds: "2:04:12"; never below zero. */
export const formatCountdown = (seconds: number): string => {
  const left = Math.max(0, Math.floor(seconds));
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${Math.floor(left / 3600)}:${pad(Math.floor(left / 60) % 60)}:${pad(left % 60)}`;
};

/**
 * How long ago a moment was (unix seconds): "just now" under ten seconds, then "24s ago", "5m ago", "3h ago", and from
 * a day back its date ("7 Oct"), which says more than a count of days.
 */
export const formatAgo = (unixSeconds: number | null | undefined, nowSeconds = Date.now() / 1000): string => {
  const valid = validUnixSeconds(unixSeconds);
  if (valid === null) return sharedWords.unknown;
  const elapsed = Math.max(0, Math.floor(nowSeconds - valid));
  if (elapsed < 10) return formats.unit.justNow;
  if (elapsed < 60) return formats.unit.ago(formats.unit.seconds(elapsed));
  if (elapsed < 3600) return formats.unit.ago(formats.unit.minutes(Math.floor(elapsed / 60)));
  if (elapsed < 86_400) return formats.unit.ago(formats.unit.hours(Math.floor(elapsed / 3600)));
  return formatDate(valid, nowSeconds);
};
