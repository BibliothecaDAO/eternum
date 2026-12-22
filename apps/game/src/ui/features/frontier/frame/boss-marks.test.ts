import { drawPart } from "@/testing/drawn-part";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { hudLook } from "@/three/ui/hud-look";
import { sizeWithin } from "@/three/ui/ui-layout";
import type { UiNode } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";
import { formatCount, sharedWords, VEIL_BOSSES } from "@bibliothecadao/types";
import { afterEach, beforeAll, expect, it } from "vitest";

import { bossBar, powerBadge, type StandingBoss } from "./boss-marks";

const look = hudLook("frontier", true);
const bossOf = (points: number): StandingBoss => ({
  kind: "Hydra",
  now: { points, troops: points * 1_000, fragments: points, power: points },
});

beforeAll(giveTestPageAnInterfaceSurface);

let clear: (() => void) | undefined;
afterEach(() => clear?.());

const draw = (node: UiNode): HTMLElement => {
  const drawn = drawPart(look, node);
  clear = drawn.clear;
  return drawn.surface;
};

it.each([
  [10, "0"],
  [18, "8"],
  [30, "20"],
])("fills the boss's bar from the points it starts the day with: %i points", (points, filled) => {
  const surface = draw(bossBar(bossOf(points), look, 374));
  const meter = surface.querySelector("[role=meter]")!;
  expect(meter.getAttribute("aria-valuenow")).toBe(filled);
  expect(meter.getAttribute("aria-valuemax")).toBe("20");
  expect(surface.textContent).toContain(VEIL_BOSSES.Hydra.name);
  expect(surface.textContent).toContain(formatCount(points, sharedWords.points));
});

it("keeps the boss's bar within a phone and no wider than a computer needs", () => {
  expect(sizeWithin(bossBar(bossOf(18), look, 374), Infinity).width).toBe(374);
  expect(sizeWithin(bossBar(bossOf(18), look, 1_200), Infinity).width).toBe(420);
});

it("says the power a beaten boss left and the time it still lasts", () => {
  const surface = draw(powerBadge(bossOf(18), { shareLeft: 0.125, secondsLeft: 10_800 }, look));
  expect(surface.textContent).toContain(words.veilBoss.powerOf.Hydra(18));
  expect(surface.textContent).toContain(words.dayLeftCompact(10_800));
});
