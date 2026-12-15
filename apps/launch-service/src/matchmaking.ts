import { blitzMap } from "../../../config/source/blitz/map";

export const MATCHMAKING = {
  seats: blitzMap.realms.length,
  ratingGap: { first: 200, step: 100, everyMs: 30_000 },
  anyGapAfterMs: 180_000,
  startDelayMs: 60_000,
  matcherEveryMs: 1_000,
  devWindowUtcHours: { opens: 18, closes: 22 },
} as const;

export interface QueuedPlayer {
  account: string;
  joinedAt: number;
  rating: number;
}

export interface MatchPass {
  matches: string[][];
  noMatch: string[];
  waiting: string[][];
}

export function waitingGroups(queue: readonly QueuedPlayer[], now: number): string[][] {
  const left = [...queue].sort((a, b) => a.joinedAt - b.joinedAt);
  const groups: string[][] = [];
  for (let longest = left.shift(); longest; longest = left.shift()) {
    const people = groupAround(longest, left, allowedGap(now - longest.joinedAt));
    for (const player of people.slice(1)) left.splice(left.indexOf(player), 1);
    groups.push(people.map(({ account }) => account));
  }
  return groups;
}

export function matchPass(queue: readonly QueuedPlayer[], now: number, closing: boolean): MatchPass {
  if (closing) return { matches: [], noMatch: queue.map(({ account }) => account), waiting: [] };
  const groups = waitingGroups(queue, now);
  return {
    matches: groups.filter((group) => group.length === MATCHMAKING.seats),
    noMatch: [],
    waiting: groups.filter((group) => group.length < MATCHMAKING.seats),
  };
}

function allowedGap(waitedMs: number): number {
  if (waitedMs >= MATCHMAKING.anyGapAfterMs) return Infinity;
  const { first, step, everyMs } = MATCHMAKING.ratingGap;
  return first + step * Math.floor(waitedMs / everyMs);
}

function groupAround(longest: QueuedPlayer, others: readonly QueuedPlayer[], gap: number): QueuedPlayer[] {
  const nearest = [...others].sort(
    (a, b) => Math.abs(a.rating - longest.rating) - Math.abs(b.rating - longest.rating) || a.joinedAt - b.joinedAt,
  );
  const people = [longest];
  for (const player of nearest) {
    if (people.length === MATCHMAKING.seats) break;
    if (ratingSpread([...people, player]) <= gap) people.push(player);
  }
  return people;
}

const ratingSpread = (people: readonly QueuedPlayer[]) =>
  Math.max(...people.map(({ rating }) => rating)) - Math.min(...people.map(({ rating }) => rating));

export const matchStartsAt = (madeAt: number) => Math.ceil(madeAt / 1_000) * 1_000 + MATCHMAKING.startDelayMs;

const DAY_MS = 86_400_000;

function devWindowOn(now: number) {
  const day = new Date(now);
  const at = (hour: number) => Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), hour);
  return { opensAt: at(MATCHMAKING.devWindowUtcHours.opens), closesAt: at(MATCHMAKING.devWindowUtcHours.closes) };
}

export function devWindowNow(now: number): { opensAt: number; closesAt: number } | null {
  const today = devWindowOn(now);
  return now >= today.opensAt && now < today.closesAt ? today : null;
}

export function nextDevOpening(now: number): number {
  const { opensAt } = devWindowOn(now);
  return now < opensAt ? opensAt : opensAt + DAY_MS;
}
