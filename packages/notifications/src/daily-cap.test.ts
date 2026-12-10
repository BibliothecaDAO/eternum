import { expect, it } from "vitest";
import { claimDailyAlert, joinWave, NO_DAILY_ALERTS, type DailyAlerts } from "./daily-cap";
import { DAILY_ALERT_CAP, dailyCapOf, mergeWindowOf } from "./notification-kinds";

const claimMany = (kind: Parameters<typeof claimDailyAlert>[1], count: number, day: DailyAlerts = NO_DAILY_ALERTS) => {
  let current: DailyAlerts | null = day;
  let granted = 0;
  for (let index = 0; index < count && current; index++) {
    const next: DailyAlerts | null = claimDailyAlert(current, kind, `${kind}:${index}`);
    if (next) {
      granted++;
      current = next;
    }
  }
  return { granted, day: current ?? day };
};

it("lets a player hear of their Aspect's sites under attack at most the catalog's daily number of times", () => {
  expect(claimMany("aspect-site-attacked", 10).granted).toBe(dailyCapOf("aspect-site-attacked"));
});

it("stops game alerts at the daily total, while chat still reaches the player", () => {
  const full = claimMany("site-vulnerable", 20);
  expect(full.granted).toBe(DAILY_ALERT_CAP);
  expect(claimDailyAlert(full.day, "day-open", "day-open:late")).toBeNull();
  expect(claimDailyAlert(full.day, "direct-message", "dm:1")).toBe(full.day);
  expect(claimDailyAlert(full.day, "mention", "mention:1")).toBe(full.day);
});

it("counts an alert once however many devices or updates carry it", () => {
  const once = claimDailyAlert(NO_DAILY_ALERTS, "guard-attacked", "guard-attacked:site:1")!;
  expect(claimDailyAlert(once, "guard-attacked", "guard-attacked:site:1")).toBe(once);
  expect(once.slots).toEqual(["guard-attacked:site:1"]);
});

it("merges attacks on one site inside the catalog's window into one alert that counts them", () => {
  const window = mergeWindowOf("guard-attacked")!;
  const first = joinWave(undefined, 1_000, window);
  expect(first).toEqual({ wave: { start: 1_000, attacks: 1, until: 1_000 + window }, fresh: true });
  const second = joinWave(first.wave, 1_000 + window - 1, window);
  expect(second).toEqual({ wave: { start: 1_000, attacks: 2, until: 1_000 + window }, fresh: false });
  const later = joinWave(second.wave, 1_000 + window, window);
  expect(later).toEqual({ wave: { start: 1_000 + window, attacks: 1, until: 1_000 + 2 * window }, fresh: true });
});
