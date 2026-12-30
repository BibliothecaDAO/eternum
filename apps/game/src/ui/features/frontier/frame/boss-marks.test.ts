import { VEIL_BOSSES } from "@bibliothecadao/types";
import { drawPart } from "@/testing/drawn-part";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { hudLook } from "@/three/ui/hud-look";
import type { UiNode } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";
import { afterEach, beforeAll, expect, it } from "vitest";

import { powerBadge, type StandingBoss } from "./boss-marks";

const look = hudLook("frontier", true);
const bossOf = (points: number): StandingBoss => ({
  kind: "Hydra",
  tickSeconds: 15,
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

it("says the power a beaten boss left and the time it still lasts", () => {
  const badge = powerBadge(bossOf(18), 10_800, look);
  expect(badge.element?.tip).toBe(
    [
      VEIL_BOSSES.Hydra.name,
      words.veilBoss.powerOf.Hydra(18),
      words.veilBoss.active("Hydra", 18, 15),
      words.dayLeftCompact(10_800),
    ].join(" · "),
  );
  expect(badge.element?.tip).not.toContain(words.veilBoss.wins.Hydra(18, 15));
  const surface = draw(badge);
  expect(surface.textContent).toContain(words.veilBoss.powerOf.Hydra(18));
  expect(surface.textContent).toContain(words.dayLeftCompact(10_800));
});
