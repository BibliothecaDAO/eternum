// @vitest-environment jsdom
import { configManager, Position } from "@bibliothecadao/eternum";
import { Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resetEntryDestination, settleEntryDestination } from "@/game-entry/entry-destination";

import { fromRenderHex, worldOrigin } from "@/three/world-origin";
import { WORLD_HEX_SPACE } from "@/three/utils/utils";
import { latticeHexAt } from "@/three/utils/hex-lattice";
import { SceneName } from "@/three/types/common";

import { forgetCameraView, publishCameraView, readCameraView } from "./worldmap-camera-view";
import { cameraHexOf } from "./worldmap-camera-target";
import { MAP_CENTER, worldMapCamera } from "./worldmap-camera.test-support";

beforeEach(() => {
  vi.spyOn(configManager, "getMapCenter").mockReturnValue(MAP_CENTER);
  resetEntryDestination();
  window.history.replaceState({}, "", "/g/0xa1/1/map");
});

afterEach(() => {
  forgetCameraView();
  vi.restoreAllMocks();
});

describe("the world map's camera target", () => {
  it("is a map position's normalized hex, from whichever space the position was read in", () => {
    // A Blitz crate beside the centre, and a Frontier site, whose contract hexes are absolute (about 2^31 out).
    expect(cameraHexOf(Position.fromContract({ x: MAP_CENTER + 9, y: MAP_CENTER + 5 }))).toEqual({ col: 9, row: 5 });
    expect(cameraHexOf(Position.fromContract({ x: 2790, y: 8850 }))).toEqual({
      col: 2790 - MAP_CENTER,
      row: 8850 - MAP_CENTER,
    });
    expect(cameraHexOf(Position.fromNormalized({ x: 9, y: 5 }))).toEqual({ col: 9, row: 5 });
  });

  it("opens the map on the entry's Frontier realm, not on its contract hex", async () => {
    const { aimed, scene } = worldMapCamera({ col: 0, row: 0 });
    // What the entry settles for a Frontier realm: its site, as the facts give it.
    settleEntryDestination(Position.fromContract({ x: 2790, y: 8850 }));

    await scene.openOnEntryDestination();

    expect(aimed).toEqual([{ col: 2790 - MAP_CENTER, row: 8850 - MAP_CENTER }]);
  });

  const enteredMap = async (site: { x: number; y: number }) => {
    const { aimed, scene } = worldMapCamera({ col: 0, row: 0 });
    const target = new Vector3();
    let current: SceneName | undefined;
    const map = Object.assign(scene as object, {
      controls: { target },
      sceneManager: { getCurrentScene: () => current },
      inputManager: { activate: () => {} },
      selectAwaitedArmy: () => {},
      isFrontierHud: () => false,
      getCurrentCameraDistance: () => 20,
      chunkWorkQueue: { setHeld: () => {} },
      cameraHolds: 0,
    }) as unknown as { activateInputSurface: () => void; holdCamera: () => () => void };
    const show = (hex: { col: number; row: number }) => target.copy(WORLD_HEX_SPACE.positionForHex(hex));
    publishCameraView(target, 20);
    settleEntryDestination(Position.fromContract(site));
    await scene.openOnEntryDestination();
    show(aimed.at(-1)!);
    current = SceneName.WorldMap;
    map.activateInputSurface();
    return { map, show };
  };

  const hexLookedAt = () => {
    const { origin, target } = readCameraView()!;
    const { col, row } = latticeHexAt(target.x, target.z);
    return { origin, hex: { col: origin.col + col, row: origin.row + row } };
  };

  it("tells the minimap where the entry opened the map, before anyone moves the camera", async () => {
    await enteredMap({ x: 2790, y: 8850 });

    expect(hexLookedAt()).toEqual({
      origin: worldOrigin(),
      hex: { col: 2790 - MAP_CENTER, row: 8850 - MAP_CENTER },
    });
  });

  it("tells the minimap where a flight left the camera", async () => {
    const { map, show } = await enteredMap({ x: 2790, y: 8850 });
    const land = map.holdCamera();
    const landed = fromRenderHex(12, 6);
    show(landed);
    land();

    expect(hexLookedAt().hex).toEqual(landed);
  });
});
