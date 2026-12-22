import { dayOf, readExpeditionRules } from "@bibliothecadao/eternum";
import { sharedWords } from "@bibliothecadao/types";
import { expect, it } from "vitest";

import { boonDayFacts } from "@/lab/game/boon-scenario";
import { raceCrowdedScenario } from "@/lab/game/race-crowded-scenario";
import { wire } from "@/testing/frontier/facts";

import { readAspectEffects } from "./aspect-effects";

const { boons } = sharedWords;

it("reads each Aspect's Boon and Banes of the day, and none for an Aspect without any", () => {
  const { store, startsAt } = raceCrowdedScenario();
  const effects = readAspectEffects(store, 1, startsAt);
  const read = (aspect: 1 | 2 | 3 | 4) => effects.get(aspect)?.map(({ effect, kind, name }) => [effect, kind, name]);
  expect(read(1)).toEqual([
    ["boon", "Worker", boons.Worker.boon],
    ["bane", "Warrior", boons.Warrior.bane],
  ]);
  expect(read(2)).toEqual([["boon", "Warrior", boons.Warrior.boon]]);
  expect(read(3)).toEqual([]);
  expect(read(4)).toEqual([]);
});

it("shows nothing when a Boon and a Bane of one kind cancel, and the day's effects only until its nightfall", () => {
  const { store, startsAt } = raceCrowdedScenario();
  const today = dayOf(readExpeditionRules(store, 1)!, startsAt)!;
  store.applyFacts(
    boonDayFacts(store, 1, today.index, { boon: "Worker", banes: [{ kind: "Worker", sender: 2 }] }) as never,
  );
  expect(readAspectEffects(store, 1, startsAt).get(1)).toEqual([]);
  expect(readAspectEffects(store, 1, today.end - 1).get(2)).toHaveLength(1);
  expect(readAspectEffects(store, 1, today.end).get(2)).toEqual([]);
});

it("ends every effect at the race's early finish", () => {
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
  expect(readAspectEffects(store, 1, finish - 1).get(1)).toHaveLength(2);
  expect(readAspectEffects(store, 1, finish).size).toBe(0);
});
