import type { ArmySpatialProjectionChange } from "@bibliothecadao/eternum/game-sync";
import { describe, expect, it, vi } from "vitest";
import { followArmyCrossing } from "./worldmap-layer-follow";

function setup() {
  let alt = false;
  let selectedId = 7;
  let target: { col: number; row: number } | null = { col: 101, row: 100 };
  const input = {
    changes: [
      {
        entityId: 7,
        previous: { hexCoords: { alt: false, col: 100, row: 100 } },
        current: { entityId: 7, hexCoords: { alt: true, col: 100, row: 100 } },
      },
    ] as unknown as ArmySpatialProjectionChange[],
    getSelectedId: () => selectedId,
    getTargetTile: () => target,
    getLayer: () => alt,
    isSceneActive: () => true,
    // A crossing as isArmyCrossing reads it: another layer, or another 10-row region on the same one.
    isCrossing: (from: { alt: boolean; row: number }, to: { alt: boolean; row: number }) =>
      from.alt !== to.alt || Math.floor(from.row / 10) !== Math.floor(to.row / 10),
    setLayer: vi.fn((value: boolean) => {
      alt = value;
    }),
    lookThrough: vi.fn().mockResolvedValue(true),
    finishMovement: vi.fn(),
    select: vi.fn(),
  };
  return {
    input,
    selectOther: () => {
      selectedId = 8;
    },
    aimAt: (tile: typeof target) => {
      target = tile;
    },
  };
}

describe("following an army through a spire", () => {
  it("switches on the projection crossing and selects only once the view has passed into the new layer", async () => {
    const { input } = setup();
    let finish!: (landed: boolean) => void;
    input.lookThrough.mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          finish = resolve;
        }),
    );
    const pending = followArmyCrossing(input);
    expect(input.setLayer).toHaveBeenCalledWith(true);
    expect(input.finishMovement).toHaveBeenCalledWith(7);
    expect(input.select).not.toHaveBeenCalled();
    finish(true);
    await pending;
    expect(input.select).toHaveBeenCalledWith(7);
    input.changes = input.changes.map((change) => ({
      ...change,
      previous: change.current,
      current: { ...change.current!, hexCoords: { ...change.current!.hexCoords, alt: false } },
    }));
    input.lookThrough.mockResolvedValue(true);
    await followArmyCrossing(input);
    expect(input.setLayer).toHaveBeenLastCalledWith(false);
  });

  it("passes the view through the spire from the army's old tile to its arrival a region down", async () => {
    const { input } = setup();
    // enter_depth: the same layer, a region down the map.
    input.changes = [
      {
        entityId: 7,
        previous: { hexCoords: { alt: false, col: 100, row: 101 } },
        current: { entityId: 7, hexCoords: { alt: false, col: 100, row: 111 } },
      },
    ] as unknown as ArmySpatialProjectionChange[];
    await followArmyCrossing(input);
    expect(input.finishMovement).toHaveBeenCalledWith(7);
    expect(input.setLayer).toHaveBeenCalledWith(false);
    expect(input.lookThrough).toHaveBeenCalledWith(
      { alt: false, col: 100, row: 101 },
      { alt: false, col: 100, row: 111 },
    );
    expect(input.select).toHaveBeenCalledWith(7);
  });

  it("leaves the view alone for a walk inside a region", async () => {
    const { input } = setup();
    input.changes = [
      {
        entityId: 7,
        previous: { hexCoords: { alt: false, col: 100, row: 101 } },
        current: { entityId: 7, hexCoords: { alt: false, col: 101, row: 102 } },
      },
    ] as unknown as ArmySpatialProjectionChange[];
    await followArmyCrossing(input);
    expect(input.finishMovement).not.toHaveBeenCalled();
    expect(input.setLayer).not.toHaveBeenCalled();
    expect(input.lookThrough).not.toHaveBeenCalled();
    input.changes = setup().input.changes;
    await followArmyCrossing(input);
    expect(input.setLayer).toHaveBeenCalledWith(true);
  });

  it("does not follow an unselected army", async () => {
    const followed = setup();
    await followArmyCrossing(followed.input);
    expect(followed.input.setLayer).toHaveBeenCalledWith(true);
    const { input, selectOther } = setup();
    selectOther();
    await followArmyCrossing(input);
    expect(input.setLayer).not.toHaveBeenCalled();
  });

  it("preserves a manual selection made while the view passes into the new layer", async () => {
    const { input, selectOther } = setup();
    input.lookThrough.mockImplementation(async () => {
      selectOther();
      return true;
    });
    await followArmyCrossing(input);
    expect(input.lookThrough).toHaveBeenCalledOnce();
    expect(input.select).not.toHaveBeenCalled();
  });

  it("keeps the card the player opened for the army while the view passes, and selects over the one it left", async () => {
    const opened = setup();
    opened.input.lookThrough.mockImplementation(async () => {
      opened.aimAt(null);
      opened.aimAt({ col: 101, row: 111 });
      return true;
    });
    await followArmyCrossing(opened.input);
    expect(opened.input.select).not.toHaveBeenCalled();

    const answered = setup();
    answered.input.lookThrough.mockImplementation(async () => {
      answered.aimAt(null);
      return true;
    });
    await followArmyCrossing(answered.input);
    expect(answered.input.select).toHaveBeenCalledWith(7);

    const untouched = setup();
    await followArmyCrossing(untouched.input);
    expect(untouched.input.select).toHaveBeenCalledWith(7);
  });

  it("leaves the newer view alone when it cut the pass short", async () => {
    const { input } = setup();
    input.lookThrough.mockResolvedValue(false);
    await followArmyCrossing(input);
    expect(input.setLayer).toHaveBeenCalledWith(true);
    expect(input.select).not.toHaveBeenCalled();
  });
});
