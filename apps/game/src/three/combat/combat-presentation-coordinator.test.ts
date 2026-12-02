import { TroopTier, TroopType } from "@bibliothecadao/types";
import { Scene, Vector3 } from "three";
import { describe, expect, it } from "vitest";

import { CombatPresentationCoordinator } from "./combat-presentation-coordinator";

describe("combat presentation coordinator", () => {
  it("lands a melee blow's impact once per battle event", () => {
    const coordinator = new CombatPresentationCoordinator(new Scene());
    coordinator.replayIndexed(createPresentation(TroopType.Knight, TroopTier.T3));
    expect(coordinator.getStats().spawnedCount).toBe(1);
    coordinator.replayIndexed(createPresentation(TroopType.Paladin, TroopTier.T1));
    expect(coordinator.getStats().spawnedCount).toBe(2);
    coordinator.dispose();
  });

  it("draws nothing between an Archer and its target: no arrow, no impact", () => {
    const scene = new Scene();
    const coordinator = new CombatPresentationCoordinator(scene);
    const drawn = scene.children.length;
    coordinator.replayIndexed(createPresentation(TroopType.Archer, TroopTier.T3));
    expect(coordinator.getStats().spawnedCount).toBe(0);
    expect(scene.children.length).toBe(drawn);
    coordinator.dispose();
  });
});

function createPresentation(troopType: TroopType, tier: TroopTier) {
  return { origin: new Vector3(0, 0, 0), target: new Vector3(0, 0, 4), tier, troopType };
}
