import { nativeBaneConstants } from "@bibliothecadao/eternum/game-client";
import { sharedWords } from "@bibliothecadao/types";
import { expect, it } from "vitest";

import { raceCrowdedScenario } from "@/lab/game/race-crowded-scenario";
import { words } from "@/ui/design-system/kit/words";

import { readAspectEffects } from "./aspect-effects";
import { TRIUMPH_ICONS } from "./aspect-status-model";

it("reads each Aspect's Triumphs of today and its Bane while it holds, and leaves out a Bane already broken", () => {
  const { store, startsAt } = raceCrowdedScenario();
  const ashFall = words.dayBanner.worldBaneTitle(sharedWords.baneNames[nativeBaneConstants.ASH_FALL]);
  const effects = readAspectEffects(store, 1, startsAt);
  const read = (aspect: 1 | 2 | 3 | 4) => effects.get(aspect)?.map(({ kind, name }) => [kind, name]);
  expect(read(1)).toEqual([
    ["triumph", words.aspectPage.triumph[1]],
    ["triumph", words.aspectPage.triumph[2]],
    ["bane", ashFall],
  ]);
  expect(read(2)).toEqual([
    ["triumph", words.aspectPage.triumph[3]],
    ["bane", ashFall],
  ]);
  expect(read(3)).toEqual([]);
  expect(read(4)).toEqual([["bane", ashFall]]);
  expect(effects.get(2)?.[0]?.icon).toBe(TRIUMPH_ICONS[3]);
});
