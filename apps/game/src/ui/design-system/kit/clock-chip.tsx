import { sharedWords, formatClockTime, formatDate, formatDuration, validUnixSeconds } from "@bibliothecadao/types";
import { AppChip } from "./app-elements";
import { Pill } from "./pill";
import { words } from "./words";

type ClockPrefix = "starts" | "opens" | "entryOpens" | "ends" | "expires" | "closes";

const DAY = 86_400;
const BEGINS: readonly ClockPrefix[] = ["starts", "opens", "entryOpens"];

/** Within a day, the clock time and the time left ("Starts 16:30 · in 2h 4m", "Ends 17:30 · 38m left"). */
const isWithinADay = (at: number, now: number) => at >= now && at - now < DAY;

const countdown = (prefix: ClockPrefix, seconds: number) =>
  BEGINS.includes(prefix) ? `${words.clock.in} ${formatDuration(seconds)}` : `${formatDuration(seconds)} ${words.left}`;

/**
 * The app's one time line (the kit's clock and duration underneath). A moment within a day reads as its local clock
 * time and the time left; further out, its date and time ("Opens 14 Oct, 18:00"); a finished game, its date alone
 * ("7 Oct"). Frontier days run 8 to 24 hours, so the line never says "tonight" or "24h". Unknown is a dash.
 */
export const clockLine = (prefix: ClockPrefix | null, at: number | null | undefined, now: number): string => {
  const valid = validUnixSeconds(at);
  if (prefix === null) return formatDate(valid, now);
  const word = words.clock[prefix];
  if (valid !== null && isWithinADay(valid, now))
    return `${word} ${clockAt(valid, now)} · ${countdown(prefix, valid - now)}`;
  return `${word} ${clockAt(valid, now)}`;
};

/** A moment alone, with no time left: its local clock time within a day ("16:30"), else its date too ("14 Oct, 18:00"). */
const clockAt = (at: number | null, now: number): string =>
  at === null || isWithinADay(at, now) ? formatClockTime(at) : `${formatDate(at, now)}, ${formatClockTime(at)}`;

type ClockMoment = { prefix: ClockPrefix | null; at: number | null | undefined; now: number };

/** A moment's icon: the hourglass within a day, the calendar further out or for a finished game's date. */
export const clockIcon = ({ prefix, at, now }: ClockMoment) => {
  const valid = validUnixSeconds(at);
  return prefix !== null && valid !== null && isWithinADay(valid, now) ? "hourglass" : "calendar";
};

/** A moment as the shell kit's chip. */
export const ClockChip = (moment: ClockMoment) => (
  <Pill icon={clockIcon(moment)}>{clockLine(moment.prefix, moment.at, moment.now)}</Pill>
);

export const countdownLine = (prefix: ClockPrefix, at: number, now: number): string => {
  const valid = validUnixSeconds(at);
  return valid === null
    ? `${words.clock[prefix]} ${sharedWords.unknown}`
    : `${words.clock[prefix]} ${countdown(prefix, valid - now)}`;
};

export const AppCountdownChip = ({ prefix, at, now }: { prefix: ClockPrefix; at: number; now: number }) => (
  <AppChip icon="hourglass">{countdownLine(prefix, at, now)}</AppChip>
);

/** A moment as the app sheet's chip. */
export const AppClockChip = (moment: ClockMoment) => (
  <AppChip icon={clockIcon(moment)}>{clockLine(moment.prefix, moment.at, moment.now)}</AppChip>
);
