import { type AspectId, TroopType } from "@bibliothecadao/types";
import { Group, Scene } from "three";
import { beforeAll, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { ClipTroopArmyLayer } from "@/three/characters/clip-troops/clip-troop-army-layer";
import { gltfLoader } from "@/three/utils/gltf-loader";
import { ASPECT_HEX, SIDE_HEX } from "@/tokens";
import { standWardrobe, type WardrobeStand } from "./skins";
import { SKINS_FRAMES } from "./skins-stand";

beforeAll(giveTestPageAnInterfaceSurface);

const GROUND = 0.4;
const HAVOC: AspectId = 3;

const standOnBareLand = (soldierStands: WardrobeStand["soldierStands"]) =>
  standWardrobe(
    { scene: new Scene(), stand: () => ({}) as never, advance: () => {}, shown: () => {}, dispose: () => {} },
    { compile: async () => {}, screen: () => ({ width: 1440, height: 900, phone: false }) },
    {
      castle: new Group(),
      castleStand: { at: [0, 0], size: 1, orderWithoutRealm: 1 },
      soldiers: new Group(),
      soldierStands,
      soldierSize: 1,
      heightAt: () => GROUND,
      frame: SKINS_FRAMES.desktop,
    },
  );

it("asks again for a castle whose model did not load the first time", async () => {
  const lost = new Error("the connection dropped");
  const asked = vi.spyOn(gltfLoader, "loadAsync").mockRejectedValue(lost);
  const wardrobe = await standOnBareLand([]);
  const castle = { code: 0, aspect: null, rank: 0 } as const;
  await expect(wardrobe.wear(castle)).rejects.toBe(lost);
  await expect(wardrobe.wear(castle)).rejects.toBe(lost);
  expect(asked).toHaveBeenCalledTimes(2);
  asked.mockRestore();
});

it("stands the soldiers once their colours are known, never green first", async () => {
  vi.spyOn(ClipTroopArmyLayer.prototype, "prewarmTemplates").mockResolvedValue();
  const drawn = vi.spyOn(ClipTroopArmyLayer.prototype, "sync").mockImplementation(() => {});
  const wardrobe = await standOnBareLand([{ troop: TroopType.Knight, at: [0, 0], yaw: 0 }]);
  const draw = () => wardrobe.advance(0.1, {} as never);
  const wornColours = () => drawn.mock.calls.map(([[soldier]]) => soldier!.color);

  draw();
  expect(wornColours()).toEqual([]);

  wardrobe.fly({ order: undefined, aspect: HAVOC });
  draw();
  wardrobe.fly(null);
  draw();
  expect(wornColours()).toEqual([ASPECT_HEX[HAVOC], SIDE_HEX.own]);
  vi.restoreAllMocks();
});

it("turns just the selected soldier and faces front again on changing cards or leaving", async () => {
  vi.spyOn(ClipTroopArmyLayer.prototype, "prewarmTemplates").mockResolvedValue();
  const drawn = vi.spyOn(ClipTroopArmyLayer.prototype, "sync").mockImplementation(() => {});
  const wardrobe = await standOnBareLand([
    { troop: TroopType.Knight, at: [0, 0], yaw: 0.1 },
    { troop: TroopType.Archer, at: [1, 0], yaw: -0.3 },
  ]);
  const angles = () => {
    wardrobe.advance(0.1, {} as never);
    return drawn.mock.calls.at(-1)![0].map(({ rotation }) => rotation?.y);
  };
  wardrobe.fly(null);
  wardrobe.look("army", true);
  wardrobe.dress(new Map(), TroopType.Knight);
  wardrobe.turn(100);
  const turned = angles();
  expect(turned[0]).toBeGreaterThan(0.1);
  expect(turned[1]).toBe(-0.3);
  wardrobe.dress(new Map(), TroopType.Knight);
  expect(angles()).toEqual(turned);
  wardrobe.dress(new Map(), TroopType.Archer);
  expect(angles()).toEqual([0.1, -0.3]);
  wardrobe.turn(-100);
  const archer = angles();
  expect(archer[0]).toBe(0.1);
  expect(archer[1]).toBeLessThan(-0.3);
  wardrobe.faceFront();
  expect(angles()).toEqual([0.1, -0.3]);
  wardrobe.look("castle", true);
  wardrobe.turn(100);
  expect(angles()).toEqual([0.1, -0.3]);
  wardrobe.dispose();
  vi.restoreAllMocks();
});
