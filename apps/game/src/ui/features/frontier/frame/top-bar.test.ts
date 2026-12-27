import { drawPart } from "@/testing/drawn-part";
import { hudLook } from "@/three/ui/hud-look";
import { words } from "@/ui/design-system/kit/words";
import { nativeQuestConstants } from "@bibliothecadao/eternum/game-client";
import { dailyQuests } from "@bibliothecadao/types";
import { afterEach, expect, it, vi } from "vitest";

import { type DayClock, dayClock } from "../hud/day-clock";
import { dayStand } from "./day-stand";
import { dayPlate, type QuestView } from "./top-bar";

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

const drawDay = (clock: DayClock, press = () => {}, giftWaits = false) => {
  const drawn = drawPart(
    look,
    dayStand(look, { day: { clock, giftWaits, open: false, press }, boons: [], quest: null }),
  );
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

it("carries a waiting gift's mark on a computer, and none when none waits", () => {
  const giftOn = (giftWaits: boolean) => {
    clear?.();
    return drawDay(MORNING, undefined, giftWaits).button.querySelector(`[aria-label="${words.gifts.one}"]`);
  };
  expect(giftOn(true)).not.toBeNull();
  expect(giftOn(false)).toBeNull();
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

const GUARD = dailyQuests.find(({ id }) => id === nativeQuestConstants.HUNT)!.unit;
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

it("names the day on a phone, opens Today, and carries the quest: its count while it runs, 1 while its reward waits", () => {
  const press = vi.fn();
  const drawPlate = (quest: QuestView | null, giftWaits = false) => {
    clear?.();
    const drawn = drawPart(look, dayPlate(look, { clock: MORNING, giftWaits, open: false, press }, quest));
    clear = drawn.clear;
    const button = drawn.surface.querySelector<HTMLElement>(`button[aria-label="${words.todayWord}"]`)!;
    const mark = drawn.surface.querySelector('[role="img"]');
    return { button, mark: mark && [mark.getAttribute("aria-label"), mark.textContent] };
  };
  const { button } = drawPlate(null);
  expect(button.textContent).toContain(`${words.day} ${MORNING.day}`);
  button.click();
  expect(press).toHaveBeenCalledOnce();
  const count = { shown: words.dayBanner.fraction(0, 2), spoken: words.dayBanner.count(0, 2, GUARD) };
  expect(drawPlate(QUEST, true).mark).toEqual([words.gifts.one, ""]);
  const running = { ...QUEST, waits: false, running: true, standing: "running", count };
  expect([null, running, QUEST, { ...QUEST, waits: false }].map((quest) => drawPlate(quest).mark)).toEqual([
    null,
    [count.spoken, count.shown],
    [QUEST.label, "1"],
    null,
  ]);
});
