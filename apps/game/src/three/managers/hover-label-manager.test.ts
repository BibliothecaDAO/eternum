// @vitest-environment jsdom
import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { gameLayers } from "@/three/game-ui/game-layers";
import { mapLabelDrawing } from "@/ui/features/world/map-labels/map-label-drawing";
import { MapPlateLayer, type MapPlateScope } from "../map-plates/map-plate-layer";
import type { ArmyPlate, StructurePlate } from "../map-plates/map-plate-model";
import { HoverLabelManager } from "./hover-label-manager";

const armyHovers = (shows: readonly boolean[], armyIds: readonly (number | undefined)[]) => {
  const army = { show: vi.fn(), hide: vi.fn() };
  shows.forEach((shown) => army.show.mockReturnValueOnce(shown));
  let resolved = 0;
  const manager = new HoverLabelManager({ army }, () => {
    const id = armyIds[Math.min(resolved, armyIds.length - 1)];
    resolved += 1;
    return { army: id === undefined ? undefined : { id } };
  });
  return { army, manager };
};
const TILE = { col: 10, row: 12 };

describe("HoverLabelManager", () => {
  it("sums up a hover: no entity, a target still missing, a label shown", () => {
    const hover = (shows: boolean[], armyId: number | undefined) =>
      armyHovers(shows, [armyId]).manager.reconcileHexHover(TILE);
    expect(hover([], undefined)).toEqual({
      activeLabelCount: 0,
      missingTypes: [],
      resolvedAnyEntity: false,
      shownAnyLabel: false,
    });
    expect(hover([false], 42)).toEqual({
      activeLabelCount: 0,
      missingTypes: ["army"],
      resolvedAnyEntity: true,
      shownAnyLabel: false,
    });
    expect(hover([true], 42)).toEqual({
      activeLabelCount: 1,
      missingTypes: [],
      resolvedAnyEntity: true,
      shownAnyLabel: true,
    });
  });

  it("opens the label of an army that arrives on the tile already hovered", () => {
    const { army, manager } = armyHovers([true], [undefined, 42]);
    manager.onHexHover(TILE);
    expect(manager.hasActiveLabels()).toBe(false);
    manager.onHexHover(TILE);
    expect(army.show.mock.calls).toEqual([[42]]);
    expect(manager.hasActiveLabels()).toBe(true);
  });

  it("closes one army's label as the pointer moves to another's, and the last as it leaves the map", () => {
    const { army, manager } = armyHovers([true, true], [1, 2]);
    manager.onHexHover({ col: 1, row: 1 });
    manager.onHexHover({ col: 2, row: 1 });
    expect(army.hide.mock.calls).toEqual([[1]]);
    expect(army.show.mock.calls).toEqual([[1], [2]]);
    manager.onHexLeave();
    expect(army.hide.mock.calls).toEqual([[1], [2]]);
    expect(manager.hasActiveLabels()).toBe(false);
  });

  it("closes an open label once its army is no longer there to show", () => {
    const { army, manager } = armyHovers([true, false], [42]);
    manager.onHexHover(TILE);
    expect(manager.refreshCurrentHover()).toMatchObject({ activeLabelCount: 0, missingTypes: ["army"] });
    expect(army.hide.mock.calls).toEqual([[42]]);
  });

  describe("a tile an army stands on, where a structure resolves too", () => {
    // Prod, 25 October 2026: the owner's army stood on the camp it had cleared, whose marker stays on the tile.
    const army: ArmyPlate = {
      kind: "army",
      relation: "own",
      owner: "Maelis",
      homeName: "Stolsli",
      troops: { type: "knight", tier: 1, count: 4015 },
      stamina: { current: 106, max: 120, perExplore: 20 },
    };
    const clearedCamp: StructurePlate = {
      kind: "structure",
      relation: "neutral",
      owner: "",
      name: "Grimtear Camp",
      named: true,
      guards: null,
      arrivals: [],
      icon: "camp",
    };
    /** A manager's hover controller as ArmyManager and StructureManager give it: its plate scope's hover. */
    const opensIn = (scope: MapPlateScope) => ({
      show: (entityId: number) => {
        scope.setHover(entityId);
        return true;
      },
      hide: () => scope.clearHover(),
    });

    it("opens the army's plate, which nothing else on the tile can close", () => {
      giveTestPageAnInterfaceSurface();
      const page = document.createElement("div");
      document.body.append(page);
      const leave = gameLayers.standIn(page);
      const layer = new MapPlateLayer(mapLabelDrawing("frontier"));
      const armies = layer.createScope("army");
      const structures = layer.createScope("structure");
      armies.setLabel({ entityId: 74, position: new Vector3(0, 0, 0), plate: army });
      structures.setLabel({ entityId: 76, position: new Vector3(0, 0, 0), plate: clearedCamp });
      const manager = new HoverLabelManager({ army: opensIn(armies), structure: opensIn(structures) }, () => ({
        army: { id: 74, owner: 1n },
        structure: { id: 76, owner: 0n },
      }));
      const camera = new PerspectiveCamera(50, 800 / 600, 0.1, 100);
      camera.position.set(0, 10, 10);
      camera.lookAt(0, 0, 0);

      manager.onHexHover({ col: 1, row: 1 });
      layer.update(camera, 800, 600);

      const opened = [...page.querySelectorAll('[data-label-face="open"]')].map(
        (face) => face.closest<HTMLElement>("[data-map-label]")!.dataset.mapLabel,
      );
      expect(opened).toEqual(["army:74"]);
      layer.dispose();
      leave();
      page.remove();
    });
  });
});
