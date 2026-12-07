import { expeditionDepth, readExpeditionRules } from "@bibliothecadao/eternum";
import { BiomeType, TroopTier, TroopType } from "@bibliothecadao/types";
import { Scene } from "three";
import { expect, it } from "vitest";

import { revealedTile, spireScenario } from "@/testing/frontier/spire-scenario";
import { isShipModel } from "../constants/army-constants";
import { ArmyManager } from "./army-manager";
import { ArmyModel } from "./army-model";

const COL = 5;

it("draws an army on water as a ship on the Surface, and never in a depth below it, where there is no water", () => {
  const { store } = spireScenario();
  const rules = readExpeditionRules(store, 1)!;
  const rowAt = (depth: number) =>
    Array.from({ length: rules.spacing * 8 }, (_, row) => row).find(
      (row) => expeditionDepth(rules, { y: row }) === depth,
    )!;
  const [surface, depthTwo] = [rowAt(0), rowAt(2)];
  store.applyFacts([
    revealedTile("0x1fa0", { col: COL, row: surface }, BiomeType.Ocean),
    revealedTile("0x1fa2", { col: COL, row: depthTwo }, BiomeType.DeepOcean),
  ] as never);
  const manager = Object.assign(Object.create(ArmyManager.prototype), { store }) as {
    groundBiomeOrLand: (col: number, row: number) => BiomeType;
  };
  const model = new ArmyModel(new Scene(), (col, row) => manager.groundBiomeOrLand(col, row));
  const drawnOn = (row: number) =>
    model.getModelTypeForEntity(1, TroopType.Knight, TroopTier.T1, manager.groundBiomeOrLand(COL, row));

  expect(isShipModel(drawnOn(surface))).toBe(true);
  expect(isShipModel(drawnOn(depthTwo))).toBe(false);
});
