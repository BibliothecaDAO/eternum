// @vitest-environment jsdom
import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { gameLayers } from "@/three/game-ui/game-layers";
import { mapLabelDrawing } from "@/ui/features/world/map-labels/map-label-drawing";
import { MapPlateLayer, type MapPlateScope } from "../map-plates/map-plate-layer";
import type { ArmyPlate, StructurePlate } from "../map-plates/map-plate-model";
import { HoverLabelManager } from "./hover-label-manager";
import type { HoverLabelShowResult } from "./hover-label-show-result";

describe("HoverLabelManager", () => {
  it("sums up each hover reconcile: no entity, a target still missing, a label shown, reattached or unchanged", () => {
    const summary = (
      activeLabelCount: number,
      labelsNeedRender: boolean,
      missingTypes: string[],
      resolvedAnyEntity: boolean,
      shownAnyLabel: boolean,
    ) => ({
      activeLabelCount,
      labelsNeedRender,
      missingTypes,
      resolvedAnyEntity,
      shownAnyLabel,
    });
    for (const [label, entities, statuses, expected] of [
      ["no entity", {}, [], summary(0, false, [], false, false)],
      ["missing", { army: { id: 42, owner: 1n } }, ["missing"], summary(0, false, ["army"], true, false)],
      ["shown", { army: { id: 42, owner: 1n } }, ["shown"], summary(1, true, [], true, true)],
      ["reattached", { army: { id: 42, owner: 1n } }, ["shown", "reattached"], summary(1, true, [], true, true)],
      ["unchanged", { army: { id: 42, owner: 1n } }, ["shown", "unchanged"], summary(1, false, [], true, true)],
    ] as const) {
      const show = vi.fn();
      statuses.forEach((status) => show.mockReturnValueOnce({ status }));
      const manager = new HoverLabelManager({ army: { show, hide: vi.fn() } }, () => entities, vi.fn());

      statuses.slice(1).forEach(() => manager.reconcileHexHover({ col: 10, row: 12 }));

      expect(manager.reconcileHexHover({ col: 10, row: 12 }), label).toEqual(expected);
    }
  });

  it("refreshes the same hovered hex when entity data arrives after loading", () => {
    const markLabelsDirty = vi.fn();
    const army = {
      show: vi.fn(),
      hide: vi.fn(),
    };
    let armyId: number | undefined;
    const manager = new HoverLabelManager(
      { army },
      () => ({
        army: armyId === undefined ? undefined : { id: armyId, owner: 1n },
      }),
      markLabelsDirty,
    );

    manager.onHexHover({ col: 10, row: 12 });
    expect(manager.hasActiveLabels()).toBe(false);
    expect(army.show).not.toHaveBeenCalled();

    armyId = 42;
    manager.refreshCurrentHover();

    expect(army.show).toHaveBeenCalledWith(42);
    expect(manager.hasActiveLabels()).toBe(true);
    expect(markLabelsDirty).toHaveBeenCalledTimes(1);
  });

  it("rechecks the same hovered hex when no label target was active yet", () => {
    const markLabelsDirty = vi.fn();
    const army = {
      show: vi.fn(),
      hide: vi.fn(),
    };
    let armyId: number | undefined;
    const manager = new HoverLabelManager(
      { army },
      () => ({
        army: armyId === undefined ? undefined : { id: armyId, owner: 1n },
      }),
      markLabelsDirty,
    );

    manager.onHexHover({ col: 10, row: 12 });
    armyId = 42;
    manager.onHexHover({ col: 10, row: 12 });

    expect(army.show).toHaveBeenCalledWith(42);
    expect(manager.hasActiveLabels()).toBe(true);
    expect(markLabelsDirty).toHaveBeenCalledTimes(1);
  });

  it("marks labels dirty when moving between army hover targets", () => {
    const markLabelsDirty = vi.fn();
    const army = {
      show: vi.fn(),
      hide: vi.fn(),
    };
    const manager = new HoverLabelManager(
      { army },
      (hexCoords) => ({
        army: { id: hexCoords.col, owner: 1n },
      }),
      markLabelsDirty,
    );

    manager.onHexHover({ col: 1, row: 1 });
    manager.onHexHover({ col: 2, row: 1 });

    expect(army.hide).toHaveBeenCalledWith(1);
    expect(army.show).toHaveBeenNthCalledWith(1, 1);
    expect(army.show).toHaveBeenNthCalledWith(2, 2);
    expect(markLabelsDirty).toHaveBeenCalledTimes(2);
  });

  it("retries showing the current hover label when refreshing the same target", () => {
    const markLabelsDirty = vi.fn();
    const army = {
      show: vi.fn(),
      hide: vi.fn(),
    };
    const manager = new HoverLabelManager(
      { army },
      () => ({
        army: { id: 42, owner: 1n },
      }),
      markLabelsDirty,
    );

    manager.onHexHover({ col: 10, row: 12 });
    manager.refreshCurrentHover();

    expect(army.show).toHaveBeenCalledTimes(2);
    expect(army.show).toHaveBeenNthCalledWith(1, 42);
    expect(army.show).toHaveBeenNthCalledWith(2, 42);
    expect(markLabelsDirty).toHaveBeenCalledTimes(2);
  });

  it("hovers the same hex again: a reattached label marks labels dirty again, one first missing only once it shows", () => {
    for (const [first, second, dirtied] of [
      ["shown", "reattached", 2],
      ["missing", "shown", 1],
    ] as const) {
      const markLabelsDirty = vi.fn();
      const army = {
        show: vi.fn().mockReturnValueOnce({ status: first }).mockReturnValueOnce({ status: second }),
        hide: vi.fn(),
      };
      const manager = new HoverLabelManager({ army }, () => ({ army: { id: 42, owner: 1n } }), markLabelsDirty);

      manager.onHexHover({ col: 10, row: 12 });
      manager.onHexHover({ col: 10, row: 12 });

      expect(army.show, second).toHaveBeenCalledTimes(2);
      expect(manager.hasActiveLabels(), second).toBe(true);
      expect(markLabelsDirty, second).toHaveBeenCalledTimes(dirtied);
    }
  });

  it("reports active labels only when at least one label target is active", () => {
    const manager = new HoverLabelManager(
      {
        army: {
          show: vi.fn(),
          hide: vi.fn(),
        },
      },
      () => ({}),
      vi.fn(),
    );

    manager.onHexHover({ col: 1, row: 1 });

    expect(manager.hasActiveLabels()).toBe(false);
  });

  it("does not mark labels dirty when a target is still missing during reconcile", () => {
    const markLabelsDirty = vi.fn();
    const army = {
      show: vi.fn((): HoverLabelShowResult => ({ status: "missing" })),
      hide: vi.fn(),
    };
    const manager = new HoverLabelManager(
      { army },
      () => ({
        army: { id: 42, owner: 1n },
      }),
      markLabelsDirty,
    );

    manager.onHexHover({ col: 10, row: 12 });
    manager.refreshCurrentHover();

    expect(army.show).toHaveBeenCalledTimes(2);
    expect(manager.hasActiveLabels()).toBe(false);
    expect(markLabelsDirty).not.toHaveBeenCalled();
  });

  it("hides a previously active label when retrying the same target reports it missing", () => {
    const markLabelsDirty = vi.fn();
    const army = {
      show: vi.fn().mockReturnValueOnce({ status: "shown" }).mockReturnValueOnce({ status: "missing" }),
      hide: vi.fn(),
    };
    const manager = new HoverLabelManager(
      { army },
      () => ({
        army: { id: 42, owner: 1n },
      }),
      markLabelsDirty,
    );

    manager.onHexHover({ col: 10, row: 12 });
    const result = manager.refreshCurrentHover();

    expect(army.hide).toHaveBeenCalledWith(42);
    expect(manager.hasActiveLabels()).toBe(false);
    expect(result).toMatchObject({
      activeLabelCount: 0,
      missingTypes: ["army"],
      resolvedAnyEntity: true,
      shownAnyLabel: false,
    });
  });

  it("marks labels dirty again when a current hover target is reattached, not when it is unchanged", () => {
    for (const [status, dirtied] of [
      ["reattached", 2],
      ["unchanged", 1],
    ] as const) {
      const markLabelsDirty = vi.fn();
      const army = {
        show: vi.fn().mockReturnValueOnce({ status: "shown" }).mockReturnValueOnce({ status }),
        hide: vi.fn(),
      };
      const manager = new HoverLabelManager({ army }, () => ({ army: { id: 42, owner: 1n } }), markLabelsDirty);

      manager.onHexHover({ col: 10, row: 12 });
      manager.refreshCurrentHover();

      expect(manager.hasActiveLabels(), status).toBe(true);
      expect(markLabelsDirty, status).toHaveBeenCalledTimes(dirtied);
    }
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
      show: (entityId: number): HoverLabelShowResult => {
        scope.setHover(entityId);
        return { status: "shown" };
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
