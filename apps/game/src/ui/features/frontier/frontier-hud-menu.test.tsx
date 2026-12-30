import {
  type AchievementName,
  achievementTargets,
  nativeAchievementConstants as rules,
} from "@bibliothecadao/eternum/game-client";
import { achievementLine } from "@realms-world/identity";
import { act } from "react";
import { expect, it } from "vitest";

import { wire } from "@/testing/frontier/facts";
import { host, playFrontierHud, renderHud, shownStore, viewport } from "@/testing/frontier/frontier-hud-page";
import { words } from "@/ui/design-system/kit/words";
import { useOpeningStore } from "@/ui/features/frontier/opening/opening-store";

playFrontierHud();

const FIGHTS = 34;
const BUILDINGS = 12;
const stepsAt = (name: AchievementName, count: number) =>
  achievementTargets(name).filter((target) => target <= count).length;
const FIGHTER = achievementLine("FIGHTER", stepsAt("FIGHTER", FIGHTS));
const BUILDER = achievementLine("BUILDER", stepsAt("BUILDER", BUILDINGS));

const seenBefore = (lines: readonly string[]) =>
  useOpeningStore.setState(({ seen }) => ({ status: "ready", seen: new Set([...seen, ...lines]) }));

const achieved = () => {
  const realm = { game_id: 1, entity_id: 7n };
  const counted = (name: AchievementName, count: number) => ({
    model: "Achievement",
    key: `0xa6${String(rules[name]).padStart(2, "0")}`,
    value: wire({ ...realm, achievement: rules[name], count: BigInt(count) }),
  });
  return [
    { model: "RaceMember", key: "0xa540", value: wire({ ...realm, glory: 0n, contribution: 0n }) },
    { model: "Renown", key: "0xa700", value: wire({ ...realm, earned: 0n, quests: 0 }) },
    counted("FIGHTER", FIGHTS),
    counted("BUILDER", BUILDINGS),
  ];
};

const openMatch = async (seen: readonly string[]) => {
  viewport.set(1440);
  window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
  await renderHud();
  await act(async () => {
    shownStore.applyFacts(achieved() as never);
    seenBefore(seen);
  });
};

const seasonPlace = () => host.querySelector<HTMLElement>('[data-place-key="season"]')!;
const tab = (label: string) =>
  [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find((t) => t.textContent?.startsWith(label))!;
const achievements = () => document.querySelector("[data-season-achievements]");
const openAchievements = async () => {
  await press(seasonPlace());
  await press(tab(words.achievements.title));
};
const marked = (label: string) => host.querySelector(`[aria-label="${label}"]`);
const press = (element: Element) =>
  act(async () => {
    for (const type of ["pointerdown", "pointerup"])
      element.dispatchEvent(new PointerEvent(type, { bubbles: true, isPrimary: true, pointerId: 1 }));
    (element as HTMLElement).click();
  });
const markedNew = () =>
  [...document.querySelectorAll("[data-achievement]")]
    .filter((row) => row.querySelector(`[aria-label="${words.achievements.fresh}"]`))
    .map((row) => row.getAttribute("data-achievement"));

it("marks the new steps in Achievements, and counts them as seen once it is closed", async () => {
  await openMatch([BUILDER]);
  expect(marked(words.achievements.newSteps(1))).not.toBeNull();
  await openAchievements();

  expect(markedNew()).toEqual(["FIGHTER"]);
  expect(useOpeningStore.getState().seen.has(FIGHTER)).toBe(false);
  await press(tab(words.standings));
  expect(document.querySelector("[data-season-board]")).not.toBeNull();
  expect(useOpeningStore.getState().seen.has(FIGHTER)).toBe(true);
  expect(marked(words.achievements.newSteps(1))).toBeNull();
});

it("does not call a step new that the player saw in an earlier season, reached then or passed", async () => {
  const further = achievementLine("FIGHTER", stepsAt("FIGHTER", FIGHTS) + 1);
  await openMatch([BUILDER, further]);
  expect(marked(words.achievements.newSteps(1))).toBeNull();
  await openAchievements();

  expect(document.querySelector('[data-achievement="FIGHTER"]')).not.toBeNull();
  expect(markedNew()).toEqual([]);
});

it("closes Achievements by a press outside it, and by the Season button", async () => {
  await openMatch([]);
  await openAchievements();
  expect(achievements()).not.toBeNull();
  await press(seasonPlace());
  expect(achievements()).toBeNull();
  await openAchievements();
  await press(document.body);
  expect(achievements()).toBeNull();
});
