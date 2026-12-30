import { dayOf, readExpeditionRules } from "@bibliothecadao/eternum";
import { RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { type LabScenario, wire } from "@/testing/frontier/facts";
import { paintedBuildingsScenario } from "./painted-buildings-scenario";

const WHEAT_WAITING = 1_200n;
const LABOR_WAITING = 300n;

export const cartScenario = (): LabScenario => {
  const game = paintedBuildingsScenario();
  game.store.applyFacts([
    {
      model: "RealmCart",
      key: "0x1ab98",
      value: wire({
        game_id: 1,
        structure_id: 7n,
        day: BigInt(dayOf(readExpeditionRules(game.store, 1)!, game.startsAt)!.index),
        wheat: WHEAT_WAITING * RESOURCE_PRECISION_BIGINT,
        labor: LABOR_WAITING * RESOURCE_PRECISION_BIGINT,
      }),
    },
  ] as never);
  return game;
};
