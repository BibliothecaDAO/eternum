import { drawPart } from "@/testing/drawn-part";
import { nonEmpty } from "@/testing/non-empty";
import { hudLook } from "@/three/ui/hud-look";
import { words } from "@/ui/design-system/kit/words";
import {
  type AchievementName,
  type GloryStanding,
  nativeAchievementConstants as rules,
  readGloryStanding,
} from "@bibliothecadao/eternum/game-client";
import { rankName } from "@bibliothecadao/types";
import { afterEach, expect, it } from "vitest";

import { achievementsScenario } from "@/lab/game/achievements-scenario";
import { achievementsPage } from "./achievements-screen";

const NAMES = Object.keys(words.achievements.names) as AchievementName[];

const standingWith = (counts: Partial<Record<AchievementName, number>>): GloryStanding => {
  const { store } = achievementsScenario();
  store.applyFacts(
    Object.entries(counts).map(([name, count]) => {
      const key = { game_id: 1, entity_id: 7n, achievement: rules[name as AchievementName] };
      return {
        model: "Achievement" as const,
        key: store.wireKeyOf("Achievement", key) ?? `0xa8${key.achievement}`,
        value: { ...key, entity_id: "7", count: String(count) },
      };
    }),
  );
  const { known, unknown } = readGloryStanding(store, { game_id: 1, entity_id: 7n });
  if (!known) throw new Error(unknown);
  return known;
};
const stepsOf = (standing: GloryStanding, name: AchievementName) =>
  standing.places.flatMap(({ achievements }) => achievements).find((each) => each.name === name)!.steps;

let clear: (() => void) | undefined;
afterEach(() => clear?.());

const draw = (standing: GloryStanding, width = 390) => {
  const look = hudLook("frontier", width < 600);
  const drawn = drawPart(
    look,
    achievementsPage(standing, () => {}, { look, width, height: 4_000 }),
  );
  clear = drawn.clear;
  return drawn.surface;
};
const rowOf = (surface: HTMLElement, name: AchievementName) =>
  surface.querySelector<HTMLElement>(`[data-achievement="${name}"]`)!;
const leftOf = (element: HTMLElement | null): number =>
  element?.style.position === "absolute" ? parseFloat(element.style.left || "0") + leftOf(element.parentElement) : 0;

it("lists every achievement the game holds, with the Glory and Renown they give", () => {
  const surface = draw(standingWith({}));
  expect(surface.querySelectorAll("[data-achievement]")).toHaveLength(NAMES.length);
  for (const name of nonEmpty(NAMES))
    expect(rowOf(surface, name).textContent).toContain(words.achievements.names[name]);
  expect(surface.textContent).toContain(words.deep.glory(1_250));
  expect(surface.textContent).toContain(words.achievements.renown(107));
});

it("fills a row's steps by what is done and how far the next one is", () => {
  const standing = standingWith({ BUILDER: 15 });
  expect(stepsOf(standing, "BUILDER").slice(0, 3)).toEqual([5, 10, 20]);
  const row = rowOf(draw(standing), "BUILDER");
  expect(row.querySelector("[role=meter]")!.getAttribute("aria-valuenow")).toBe("2.5");
  expect(row.textContent).toContain(words.achievements.progress(15, 20));
});

it("names the rank a Realm reaches next, and says when nothing is left", () => {
  const start = standingWith({ CROWN: 1 });
  const steps = stepsOf(start, "CROWN");
  const climbing = rowOf(draw(start), "CROWN");
  expect(climbing.textContent).toContain(rankName(2));
  clear?.();
  const finished = rowOf(draw(standingWith({ CROWN: steps.at(-1)! })), "CROWN");
  expect(finished.textContent).toContain(words.achievements.done);
  expect(finished.querySelector("[role=meter]")!.getAttribute("aria-valuenow")).toBe(String(steps.length));
});

it("stands in one column on a phone and in three on a computer", () => {
  const phone = draw(standingWith({}));
  expect(leftOf(rowOf(phone, "WARLORD"))).toBe(leftOf(rowOf(phone, "CROWN")));
  clear?.();
  const computer = draw(standingWith({}), 1_088);
  const lefts = (["CROWN", "SLAYER", "WARLORD"] as const).map((name) => leftOf(rowOf(computer, name)));
  expect(new Set(lefts).size).toBe(3);
});
