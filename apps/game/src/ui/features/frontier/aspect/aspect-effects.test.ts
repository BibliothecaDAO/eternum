import { readExpeditionRules } from "@bibliothecadao/eternum";
import { nativeBaneConstants } from "@bibliothecadao/eternum/game-client";
import { sharedWords } from "@bibliothecadao/types";
import { expect, it } from "vitest";

import { raceCrowdedScenario } from "@/lab/game/race-crowded-scenario";
import { wire } from "@/testing/frontier/facts";
import { words } from "@/ui/design-system/kit/words";

import { readAspectEffects } from "./aspect-effects";
import { TRIUMPH_ICONS } from "./aspect-status-model";
import { readTriumphLiveState } from "./triumph-state";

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

it("ends an own Triumph at the race's early finish, the second its rule stops", () => {
  const { store, startsAt } = raceCrowdedScenario();
  const finish = startsAt + 600;
  const game = store.require("GameRegistry", { game_id: 1 });
  store.applyFacts([
    {
      model: "GameRegistry",
      key: store.wireKeyOf("GameRegistry", { game_id: 1 })!,
      value: wire({ ...game, end_at: finish }),
    },
  ] as never);
  const rules = readExpeditionRules(store, 1)!;
  const home = [...store.inGame("HomeAspect", 1)].find((row) => row.aspect === 1)!;
  const realm = store.require("Structure", { game_id: 1, entity_id: home.home });
  const activeAt = (at: number) =>
    readTriumphLiveState(store, 1, realm, rules, at).activeOwn.map(({ name, timeLeft }) => [name, timeLeft]);
  expect(activeAt(startsAt)).toEqual([
    [words.aspectPage.triumph[1], words.dayLeftCompact(600)],
    [words.aspectPage.triumph[2], words.dayLeftCompact(600)],
  ]);
  expect([activeAt(finish), readAspectEffects(store, 1, finish).size]).toEqual([[], 0]);
});
