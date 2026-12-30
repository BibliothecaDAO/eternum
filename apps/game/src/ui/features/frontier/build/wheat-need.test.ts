import { campFightScenario } from "@/lab/game/camp-fight-scenario";
import { type LabScenario, wire } from "@/testing/frontier/facts";
import { SPIRE_ARMY } from "@/ui/features/frontier/spire-fixture";
import {
  computeExploreFoodCosts,
  configManager,
  getBuildingCosts,
  setBlockTimestampSource,
} from "@bibliothecadao/eternum";
import { RESOURCE_PRECISION_BIGINT, ResourcesIds } from "@bibliothecadao/types";
import { afterEach, beforeEach, expect, it } from "vitest";

import { FARM, readWheatNeed } from "./wheat-need";

let scenario: LabScenario;

beforeEach(() => {
  scenario = campFightScenario();
  configManager.setActiveGame(1);
  configManager.setStore(scenario.store);
  setBlockTimestampSource(() => scenario.startsAt);
});
afterEach(() => setBlockTimestampSource(null));

const hold = (resource: ResourcesIds, amount: number) => {
  const { store } = scenario;
  const key = { game_id: 1, entity_id: 7n, resource_type: resource };
  const balance = BigInt(Math.round(amount)) * RESOURCE_PRECISION_BIGINT;
  store.applyFacts([
    {
      model: "ResourceBalance",
      key: store.wireKeyOf("ResourceBalance", key) ?? `0xba1${resource.toString(16)}`,
      value: wire({ ...key, balance }),
    },
  ] as never);
};

const need = () => {
  const { store, startsAt } = scenario;
  const realm = store.require("Structure", { game_id: 1, entity_id: 7 });
  return readWheatNeed(store, realm, { now: startsAt, defaultTick: startsAt });
};

const aTile = () =>
  computeExploreFoodCosts(
    scenario.store.require("ExplorerTroops", { game_id: 1, explorer_id: BigInt(SPIRE_ARMY) }).troops,
  ).wheatPayAmount;

const farmLabor = () =>
  getBuildingCosts(7, scenario.store, FARM)!.find(({ resource }) => resource === ResourcesIds.Labor)!;

it("asks for a Farm while the Wheat still pays a few tiles, and once it pays none", () => {
  hold(ResourcesIds.Labor, farmLabor().amount);
  hold(ResourcesIds.Wheat, aTile() * 1_000);
  expect(need()).toBeUndefined();
  hold(ResourcesIds.Wheat, Math.ceil(aTile()));
  expect(need()).toEqual({ level: "low", farm: { kind: "payable" } });
  hold(ResourcesIds.Wheat, 0);
  expect(need()).toEqual({ level: "out", farm: { kind: "payable" } });
});

it("never says the Wheat runs low in the day when no Farm can be built", () => {
  hold(ResourcesIds.Labor, 0);
  hold(ResourcesIds.Wheat, Math.ceil(aTile()));
  expect(need()).toBeUndefined();
  hold(ResourcesIds.Labor, farmLabor().amount);
  expect(need()?.level).toBe("low");
});
