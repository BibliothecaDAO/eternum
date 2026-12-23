vi.mock("../utils/utils", () => {
  return {
    loadKtx2Texture: vi.fn(() => Promise.resolve(new Texture())),
    // Strikes land where the test names their hex; the camera's hex comes from the real lattice.
    WORLD_HEX_SPACE: {
      positionForHex: ({ col, row }: { col: number; row: number }) => new Vector3(col, 0, row),
      hexForPosition: (point: { x: number; z: number }) => latticeHexAt(point.x, point.z),
    },
  };
});
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Scene, Texture, Vector3 } from "three";
vi.mock("../constants", () => ({ HEX_SIZE: 1 }));
import { latticeHexAt } from "../utils/hex-lattice";
import { ThunderBoltManager } from "./thunderbolt-manager";
beforeEach(() => {
  vi.spyOn(Math, "random").mockReturnValue(0);
});
afterEach(() => vi.restoreAllMocks());
it("bounds retained strike resources and destroys both idle and overflow materials once", () => {
  const manager = new ThunderBoltManager(new Scene(), { target: new Vector3() });
  for (let index = 0; index < 25; index++) manager.spawnThunderBoltAt({ col: index, row: 0 });
  const disposals = manager["activeThunderBolts"].flatMap((strike) =>
    strike.materials.map((material) => vi.spyOn(material, "dispose")),
  );
  manager.cleanup();
  expect(manager["idleThunderBolts"]).toHaveLength(20);
  expect(disposals.filter((dispose) => dispose.mock.calls.length > 0)).toHaveLength(10);
  manager.destroy();
  manager.destroy();
  for (const dispose of disposals) expect(dispose).toHaveBeenCalledTimes(1);
});
