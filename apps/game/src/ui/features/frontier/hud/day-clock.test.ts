import { dayOf, type SeasonCalendar } from "@bibliothecadao/eternum";
import { describe, expect, it } from "vitest";
import { dayHour } from "./day-clock";

const HOUR = 3_600;

const seasonOf = (dayUnitSeconds: number): SeasonCalendar => ({
  seed: 7n,
  startMainAt: 1_000_000,
  endAt: 1_000_000 + 200 * dayUnitSeconds,
  scheduledEndAt: 1_000_000 + 200 * dayUnitSeconds,
  dayUnitSeconds,
});

/** The season's first day of the given length, in its own day units. */
const dayLasting = (calendar: SeasonCalendar, units: number) => {
  let at = calendar.startMainAt;
  for (;;) {
    const day = dayOf(calendar, at);
    if (!day) throw new Error(`The season has no day of ${units} units`);
    if (day.end - day.start === units * calendar.dayUnitSeconds) return day;
    at = day.end;
  }
};

describe("the day's hours", () => {
  it("are its first hour and its last hour, with nothing between", () => {
    const calendar = seasonOf(HOUR);
    const { start, end } = dayLasting(calendar, 4);
    const hours = [start, start + HOUR - 1, start + HOUR, end - HOUR - 1, end - HOUR, end - 1].map((at) =>
      dayHour(calendar, at),
    );
    expect(hours).toEqual(["first", "first", null, null, "last", "last"]);
  });

  it("are the last hour wherever a short day's first and last hours meet", () => {
    const calendar = seasonOf(HOUR / 2);
    const { start } = dayLasting(calendar, 3);
    expect([start, start + HOUR / 2, start + HOUR - 1].map((at) => dayHour(calendar, at))).toEqual([
      "first",
      "last",
      "last",
    ]);
  });

  it("are none outside the season", () => {
    const calendar = seasonOf(HOUR);
    expect(dayHour(calendar, calendar.startMainAt - 1)).toBeNull();
  });
});
