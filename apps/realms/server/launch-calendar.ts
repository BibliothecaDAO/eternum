import type { IdentityEnv } from "./env";

export interface CalendarSeason {
  number: number;
  startsAt: number;
}

export type ReadSeason = () => Promise<CalendarSeason | null>;

export const readSeason = async (launch: IdentityEnv["LAUNCH"]): Promise<CalendarSeason | null> => {
  const response = await launch.fetch("https://launch/api/factory/calendar", {
    signal: AbortSignal.timeout(5_000),
    redirect: "manual",
  });
  if (!response.ok) throw new Error(`Launch calendar answered ${response.status}`);
  const { phases } = (await response.json()) as { phases?: { phase: string; season?: number; startsAt: string }[] };
  if (!Array.isArray(phases)) throw new Error("The launch calendar lists no phases");
  const frontier = phases.find(({ phase }) => phase === "frontier");
  if (!frontier) return null;
  if (!Number.isSafeInteger(frontier.season)) throw new Error("The launch calendar does not number its season");
  return { number: frontier.season!, startsAt: Date.parse(frontier.startsAt) };
};
