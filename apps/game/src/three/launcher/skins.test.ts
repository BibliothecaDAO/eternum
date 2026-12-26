import { Group, Scene } from "three";
import { beforeAll, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { gltfLoader } from "@/three/utils/gltf-loader";
import { standWardrobe } from "./skins";
import { SKINS_FRAMES } from "./skins-stand";

beforeAll(giveTestPageAnInterfaceSurface);

const GROUND = 0.4;

it("asks again for a castle whose model did not load the first time", async () => {
  const lost = new Error("the connection dropped");
  const asked = vi.spyOn(gltfLoader, "loadAsync").mockRejectedValue(lost);
  const land = {
    scene: new Scene(),
    stand: () => ({}) as never,
    advance: () => {},
    shown: () => {},
    dispose: () => {},
  };
  const wardrobe = await standWardrobe(
    land,
    { compile: async () => {}, screen: () => ({ width: 1440, height: 900, phone: false }) },
    {
      castle: new Group(),
      castleStand: { at: [0, 0], size: 1, order: 1 },
      soldiers: new Group(),
      soldierStands: [],
      soldierSize: 1,
      heightAt: () => GROUND,
      frame: SKINS_FRAMES.desktop,
    },
  );
  const castle = { code: 0, aspect: null, rank: 0 } as const;
  await expect(wardrobe.wear(castle)).rejects.toBe(lost);
  await expect(wardrobe.wear(castle)).rejects.toBe(lost);
  expect(asked).toHaveBeenCalledTimes(2);
  asked.mockRestore();
});
