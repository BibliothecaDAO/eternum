import { dayMark } from "@/three/ui/ui-kit";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { dayOf } from "@bibliothecadao/eternum";

import { drawPart } from "@/testing/drawn-part";
import { seenText } from "@/testing/frontier/drawn-sheet";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { nonEmpty } from "@/testing/non-empty";
import { hudLook } from "@/three/ui/hud-look";
import type { UiNode } from "@/three/ui/ui-node";
import { dailyQuests, formatAmount, formatGain, RealmLevels } from "@bibliothecadao/types";

import { dayBounds, seasonDay } from "../hud/day-clock";
import { QUEST_DOCK_CASES } from "../day/quest-dock-fixtures";
import { dayQuestFace } from "../day/day-quest-face";
import { type TodayView, todaySheet } from "./today-screen";
import { words } from "@/ui/design-system/kit/words";

const DAY = 16 * 3_600;
const HOUR = 3_600;
const CLOCK = {
  day: 12,
  endsAt: 1_800_000_000,
  secondsLeft: 7 * HOUR + 14 * 60,
  tomorrowSeconds: 12 * HOUR,
  shareLeft: 0.45,
  tone: "calm" as const,
};
const gains = { essence: 4_150, labor: undefined, glory: 1_180 };
const quest = (day: number) => dayQuestFace(dailyQuests[day % dailyQuests.length]!.id);
const WEEK = [1, 2, 3, 4, 5, 6, 7].map((day) => ({
  day,
  quest: quest(day),
  when: day < 5 ? ("past" as const) : day === 5 ? ("today" as const) : ("ahead" as const),
  standing: day < 4 ? ("collected" as const) : day === 5 ? ("completed" as const) : ("running" as const),
}));

const look = hudLook("frontier", true);
beforeAll(giveTestPageAnInterfaceSurface);
let clear: (() => void) | undefined;
afterEach(() => {
  clear?.();
  clear = undefined;
});

const drawToday = (props: Partial<TodayView> = {}, style = look, width = 374): HTMLElement => {
  clear?.();
  const view: TodayView = { day: 12, clock: CLOCK, quest: null, boons: [], gains, close: vi.fn(), ...props };
  const drawn = drawPart(style, todaySheet(view, { look: style, width, height: 700 }));
  clear = drawn.clear;
  return drawn.surface.querySelector<HTMLElement>(`section[aria-label="${words.todayWord}"]`)!;
};

const buttonNamed = (sheet: HTMLElement, name: string) =>
  [...sheet.querySelectorAll("button")].find(
    (button) => (button.getAttribute("aria-label") ?? seenText(button)) === name,
  );

describe("Today", () => {
  it("opens the guide at the current Castle level and can resume a skipped guide", () => {
    const show = vi.fn();
    const press = vi.fn();
    const guide = { level: RealmLevels.City, show, toggle: { label: words.opening.resume, press } };
    const enter = drawToday({ guide: { ...guide, chapter: null } });
    const button = (within: HTMLElement, label: string) =>
      [...within.querySelectorAll("button")].find((el) => el.textContent === label || el.ariaLabel === label)!;
    button(enter, words.opening.overviewLabel).click();
    expect(show).toHaveBeenCalledWith(RealmLevels.City);
    const covered: string[] = [];
    for (const chapter of [RealmLevels.Settlement, RealmLevels.City, RealmLevels.Kingdom] as const) {
      const page = drawToday({ guide: { ...guide, chapter } });
      for (const row of nonEmpty(Object.values(words.opening.path)))
        if (page.textContent?.includes(row.line)) covered.push(row.title);
      if (chapter === RealmLevels.City) {
        expect(page.textContent).toContain(words.opening.path.kingdom.line);
        button(page, words.opening.resume).click();
      }
    }
    expect(press).toHaveBeenCalledOnce();
    expect(covered.sort()).toEqual(
      Object.values(words.opening.path)
        .map((row) => row.title)
        .sort(),
    );
  });

  it("bounds any day of the season back from today, and none before the first or after today", () => {
    const calendar = {
      dayUnitSeconds: DAY / 4,
      seed: 1n,
      startMainAt: 0,
      scheduledEndAt: 21 * 20 * 14_400,
      endAt: 21 * 20 * 14_400,
    };
    const days = [dayOf(calendar, 0)!];
    while (days.length < 12) days.push(dayOf(calendar, days.at(-1)!.end)!);
    const now = days[11].start + 60;
    expect(dayBounds(calendar, now, 12)).toEqual({ start: days[11].start, end: days[11].end });
    expect(dayBounds(calendar, now, 3)).toEqual({ start: days[2].start, end: days[2].end });
    expect(dayBounds(calendar, now, 0)).toBeNull();
    expect(dayBounds(calendar, now, 13)).toBeNull();
  });

  it("counts today against the season's last day, and none outside the season (audit 10-27)", () => {
    const calendar = {
      dayUnitSeconds: DAY / 4,
      seed: 1n,
      startMainAt: 0,
      scheduledEndAt: 21 * 20 * 14_400,
      endAt: 21 * 20 * 14_400,
    };
    const days = [dayOf(calendar, 0)!];
    while (days.length < 14) days.push(dayOf(calendar, days.at(-1)!.end)!);
    const endsAt = days[13].end;
    expect(seasonDay({ ...calendar, endAt: endsAt }, days[9].start + 60)).toEqual({ day: 10, lastDay: 14 });
    expect(seasonDay({ ...calendar, endAt: endsAt }, days[13].end - 1)).toEqual({ day: 14, lastDay: 14 });
    expect(seasonDay({ ...calendar, endAt: endsAt }, endsAt)).toBeUndefined();
    expect(seasonDay({ ...calendar, endAt: endsAt }, -1)).toBeUndefined();
  });

  it("titles the day against the season's last day when it is known", () => {
    expect(drawToday({ lastDay: 14 }).textContent).toContain(words.dayOfSeason("12", "14"));
    expect(drawToday().textContent).toContain(`${words.day} 12`);
  });

  it.each([374, 384])("holds the day's quest and its boons on a %i px rail", (width) => {
    const press = vi.fn();
    const sheet = drawToday(
      {
        quest: {
          ...QUEST_DOCK_CASES["Quest done, Claim waits"],
          rewards: [],
          overflowLine: null,
          confirming: false,
          collect: press,
          cancel: vi.fn(),
          confirm: vi.fn(),
        },
        boons: [
          {
            kind: "Worker",
            name: "Worker",
            mark: "▲",
            iconUrl: dayMark("Worker", "boon"),
            line: "",
            onItsDay: "Farms give 50% more",
            effect: "boon",
          },
          {
            kind: "Hunter",
            name: "Hunter",
            mark: "▾",
            iconUrl: dayMark("Hunter", "bane"),
            line: "",
            onItsDay: "Rifts give 50% less",
            effect: "bane",
          },
        ],
      },
      hudLook("frontier", width === 374),
      width,
    );
    expect(sheet.querySelector("[data-daily-quest-chip]")).toBeNull();
    const card = sheet.querySelector<HTMLElement>("[data-daily-quest]")!;
    const expected = QUEST_DOCK_CASES["Quest done, Claim waits"];
    expect(card.textContent).toContain(expected.quest.name);
    expect(card.querySelector(`[aria-label="${words.dayBanner.questFrom(expected.speaker)}"]`)).not.toBeNull();
    expect(card.querySelectorAll("button")).toHaveLength(1);
    const claim = card.querySelector<HTMLButtonElement>("button")!;
    expect(claim.textContent).toBe(words.dayBanner.claim);
    claim.click();
    expect(press).toHaveBeenCalledOnce();
    expect(seenText(sheet)).toContain("Farms give 50% more");
    expect(seenText(sheet)).toContain("Rifts give 50% less");
    expect(drawToday().querySelector("[data-daily-quest]")).toBeNull();
  });

  it("shows what the day earned, an unknown gain as a dash, and the Glory held", () => {
    const totals = [...drawToday().querySelectorAll("[data-total]")];
    expect(totals.map((total) => [total.getAttribute("data-total"), total.getAttribute("aria-label")])).toEqual([
      ["essence", `${words.essence} ${formatGain(4_150)}`],
      ["labor", `${words.labor} —`],
      ["glory", `${words.aspectPage.glory} ${formatAmount(1_180)}`],
    ]);
  });

  it("keeps all three figures aligned on a day without gains", () => {
    const totals = [...drawToday({ gains: { essence: 0, labor: 0, glory: 0 } }).querySelectorAll("[data-total]")];
    expect(totals.map((total) => total.getAttribute("aria-label"))).toEqual([
      `${words.essence} ${formatGain(0)}`,
      `${words.labor} ${formatGain(0)}`,
      `${words.aspectPage.glory} ${formatAmount(0)}`,
    ]);
  });

  it("says when today ends, the hours left in the day dial's tone, and how long tomorrow lasts", () => {
    const calm = drawToday();
    const clock = calm.querySelector('[role="timer"]')!.textContent!;
    expect(clock).toContain(words.today.ends(CLOCK.endsAt));
    expect(clock).toContain(words.tomorrowLasts(CLOCK.tomorrowSeconds).reading);
    const left = calm.querySelector<HTMLElement>('[data-tone="calm"]')!;
    expect(seenText(left)).toBe(words.dayLeft(CLOCK.secondsLeft).reading);
    expect(left.querySelector('[role="tooltip"]')?.textContent).toBe(
      words.phraseText(words.dayLeft(CLOCK.secondsLeft)),
    );
    const lastHour = drawToday({ clock: { ...CLOCK, secondsLeft: 42 * 60, tone: "ember" } });
    expect(seenText(lastHour.querySelector('[data-tone="ember"]')!)).toBe(words.dayLeft(42 * 60).reading);
  });

  it("names each day of the week by its number and its quest", () => {
    const week = drawToday({ week: WEEK }).querySelector(`section[aria-label="${words.opening.week}"]`)!;
    for (const { day, quest } of nonEmpty(WEEK))
      expect(week.querySelector(`[aria-label="${words.opening.weekDay(day, quest.name)}"]`)?.textContent).toContain(
        String(day),
      );
    expect(drawToday().querySelector(`section[aria-label="${words.opening.week}"]`)).toBeNull();
  });

  it("ticks today off only once its reward is claimed, and keeps its number while the reward waits", () => {
    const wordsOf = (node: UiNode): string[] =>
      node.kind === "text" ? [node.text] : node.kind === "box" ? node.children.flatMap(wordsOf) : [];
    const numbered = (standing: "completed" | "collected") => {
      const week = [{ ...WEEK[4]!, standing }];
      const view = { day: 5, clock: CLOCK, quest: null, boons: [], gains, close: vi.fn(), week };
      return wordsOf(todaySheet(view, { look, width: 374, height: 700 })).includes("5");
    };
    expect([numbered("completed"), numbered("collected")]).toEqual([true, false]);
  });

  it("opens yesterday's recap only when there is one, and closes", () => {
    const openRecap = vi.fn();
    const close = vi.fn();
    const sheet = drawToday({ openRecap, close });
    buttonNamed(sheet, words.today.yesterdaysRecap)!.click();
    expect(openRecap).toHaveBeenCalledOnce();
    buttonNamed(sheet, words.close)!.click();
    expect(close).toHaveBeenCalledOnce();
    expect(buttonNamed(drawToday(), words.today.yesterdaysRecap)).toBeUndefined();
  });

  it("shows daily quest Fragments when the quest pays them, with or without the week, and hides them at zero", () => {
    const said = (props: Partial<TodayView>) => drawToday(props).textContent;
    const drip = { min: 20, max: 40 };
    const nothing = { min: 0, max: 0 };
    expect(said({ week: WEEK, questFragments: drip })).toContain(words.dayBanner.questFragmentDrip(drip));
    expect(said({ questFragments: drip })).toContain(words.dayBanner.questFragmentDrip(drip));
    expect(said({ week: WEEK, questFragments: nothing })).not.toContain(words.dayBanner.questFragmentDrip(nothing));
  });
});
