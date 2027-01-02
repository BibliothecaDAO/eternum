import { drawPart } from "@/testing/drawn-part";
import { nonEmpty } from "@/testing/non-empty";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { hudLook } from "@/three/ui/hud-look";
import { words } from "@/ui/design-system/kit/words";
import {
  type AchievementName,
  type GloryStanding,
  nativeAchievementConstants as rules,
  readGloryStanding,
} from "@bibliothecadao/eternum/game-client";
import { rankName } from "@bibliothecadao/types";
import { afterEach, beforeEach, expect, it } from "vitest";

import { achievementsScenario } from "@/lab/game/achievements-scenario";
import { achievementsPage } from "./achievements-screen";

beforeEach(giveTestPageAnInterfaceSurface);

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

const draw = (standing: GloryStanding, width = 390, openPrizes?: () => void) => {
  const look = hudLook("frontier", width < 600);
  const drawn = drawPart(
    look,
    achievementsPage(standing, { close: () => {}, openPrizes }, { look, width, height: 4_000 }),
  );
  clear = drawn.clear;
  return drawn.surface;
};
const rowOf = (surface: HTMLElement, name: AchievementName) =>
  surface.querySelector<HTMLElement>(`[data-achievement="${name}"]`)!;

it.each([390, 1200])("shows the Glory pool requirement until the first boss win at %i", (width) => {
  expect(draw(standingWith({ SLAYER: 0 }), width).textContent).not.toContain(words.prizes.joins.glory);
  clear?.();
  expect(draw(standingWith({ SLAYER: 0 }), width, () => {}).textContent).toContain(words.prizes.joins.glory);
  clear?.();
  expect(draw(standingWith({ SLAYER: 1 }), width, () => {}).textContent).not.toContain(words.prizes.joins.glory);
});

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
