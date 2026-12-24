import type { ExpeditionRules } from "@bibliothecadao/eternum";
import { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { onGameSecond } from "@/testing/chain-clock";
import { InGame } from "@/testing/in-game";

import { dayClock, shownDayClock } from "../hud/day-clock";
import { useDayView } from "./use-day-view";

const DAY_SECONDS = 7_200;
const rules = {
  seed: 0x5eedn,
  startMainAt: 0,
  scheduledEndAt: 50 * DAY_SECONDS,
  endAt: 50 * DAY_SECONDS,
  dayUnitSeconds: DAY_SECONDS,
} as ExpeditionRules;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "setTimeout", "clearTimeout"] });
});
afterEach(() => {
  vi.useRealTimers();
});

it("draws the day again once a minute, when the time it shows changes, and not every second", () => {
  const from = dayClock(rules, 1_000).endsAt! - 3_900;
  onGameSecond(from);
  const drawn: (number | undefined)[] = [];
  const Day = () => {
    drawn.push(useDayView(rules, false, () => undefined).clock.secondsLeft);
    return null;
  };
  const root = createRoot(document.createElement("div"));
  act(() =>
    root.render(
      <InGame store={new NativeFactStore()}>
        <Day />
      </InGame>,
    ),
  );
  for (let second = 1; second <= 120; second += 1) act(() => onGameSecond(from + second));
  act(() => root.unmount());
  expect(drawn).toEqual([3_900, 3_840, 3_780]);
});

it("keeps the last hour's mark at its exact second, and never shows more than the whole day", () => {
  const { endsAt } = dayClock(rules, 1_000);
  expect(shownDayClock(rules, endsAt! - 3_601).tone).toBe("calm");
  expect(shownDayClock(rules, endsAt! - 3_600)).toMatchObject({ tone: "ember", secondsLeft: 3_600 });
  expect(shownDayClock(rules, endsAt! - 61).secondsLeft).toBe(120);
  const unevenDays = { ...rules, dayUnitSeconds: 101 };
  const uneven = dayClock(unevenDays, 1);
  expect(uneven.endsAt! % 60).not.toBe(0);
  expect(shownDayClock(unevenDays, 1)).toMatchObject({ day: uneven.day, shareLeft: 1 });
});
