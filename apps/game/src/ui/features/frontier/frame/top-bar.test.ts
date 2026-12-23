import { drawPart } from "@/testing/drawn-part";
import { hudLook } from "@/three/ui/hud-look";
import { words } from "@/ui/design-system/kit/words";
import { afterEach, expect, it, vi } from "vitest";

import { type DayClock, dayClock } from "../hud/day-clock";
import { dayPill, dayPlate, type QuestView } from "./top-bar";

const look = hudLook("frontier", false);
const HOUR = 3_600;
const SEASON = {
  dayUnitSeconds: 4 * HOUR,
  seed: 1n,
  startMainAt: 0,
  scheduledEndAt: 21 * 20 * 4 * HOUR,
  endAt: 21 * 20 * 4 * HOUR,
};
const MORNING = dayClock(SEASON, HOUR);

let clear: (() => void) | undefined;
afterEach(() => {
  clear?.();
  clear = undefined;
});

const drawDay = (clock: DayClock, press = () => {}) => {
  const drawn = drawPart(look, dayPill(look, { clock, open: false, press }, true));
  clear = drawn.clear;
  const timer = drawn.surface.querySelector<HTMLElement>('[role="timer"]')!;
  return { timer, button: drawn.surface.querySelector<HTMLElement>(`button[aria-label="${words.todayWord}"]`)! };
};

it("says the day and the time left, and opens Today", () => {
  const press = vi.fn();
  const { timer, button } = drawDay(MORNING, press);
  expect(timer.getAttribute("aria-label")).toContain(`${words.day} ${MORNING.day}`);
  expect(timer.dataset.tone).toBe("calm");
  button.click();
  expect(press).toHaveBeenCalledTimes(1);
});

it("tells on hover when the day ends and how long tomorrow lasts, a 24-hour day in hours", () => {
  const day = { ...MORNING, secondsLeft: 24 * HOUR, tomorrowSeconds: 24 * HOUR };
  const { timer, button } = drawDay(day);
  expect(timer.textContent).toContain("24h");
  expect(button.querySelector('[role="tooltip"]')?.textContent).toBe(
    [words.dayEnds(day.endsAt), words.dayLeft(day.secondsLeft), words.tomorrowLasts(day.tomorrowSeconds)]
      .map((phrase) => words.phraseText(phrase!))
      .join(" · "),
  );
});

it.each([81, 84, 85])("counts the last %ih day down in its last hour and names no tomorrow", (hours) => {
  const endAt = hours * HOUR;
  const clock = dayClock(
    { seed: 0x5eedn, startMainAt: 0, scheduledEndAt: endAt, endAt, dayUnitSeconds: 2 * HOUR },
    endAt - 600,
  );
  const { timer, button } = drawDay(clock);
  expect(timer.dataset.tone).toBe("ember");
  expect(timer.textContent).toContain("10m");
  const tip = button.querySelector('[role="tooltip"]')!.textContent!;
  expect(tip).toContain(words.phraseText(words.dayLeft(600)!));
  expect(tip.split(" · ")).toHaveLength(2);
});

const QUEST: QuestView = {
  icon: "hourglass",
  label: "Build 1 / 1",
  open: false,
  standing: "completed",
  color: look.tone.good,
  running: false,
  waits: true,
  ringShare: 1,
  barShare: 1,
  badge: null,
  press: () => {},
};

it("names the day on a phone, opens Today, and counts a quest only while its reward waits", () => {
  const press = vi.fn();
  const drawPlate = (quest: QuestView | null) => {
    clear?.();
    const drawn = drawPart(look, dayPlate(look, { clock: MORNING, open: false, press }, quest));
    clear = drawn.clear;
    const button = drawn.surface.querySelector<HTMLElement>(`button[aria-label="${words.todayWord}"]`)!;
    return { button, waits: drawn.surface.querySelector(`[aria-label="${QUEST.label}"]`) !== null };
  };
  const { button } = drawPlate(null);
  expect(button.textContent).toContain(`${words.day} ${MORNING.day}`);
  button.click();
  expect(press).toHaveBeenCalledOnce();
  expect([null, { ...QUEST, waits: false }, QUEST].map((quest) => drawPlate(quest).waits)).toEqual([
    false,
    false,
    true,
  ]);
});
