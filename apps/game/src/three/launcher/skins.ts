import { REALM_SKIN_FAMILIES } from "@bibliothecadao/eternum";
import type { AspectId, RealmLevels } from "@bibliothecadao/types";
import { Matrix4 } from "three";

import { REALM_PATHS, realmModelIndex } from "@/three/structures/realm-design";
import { SettlementModel } from "@/three/structures/settlement-model";
import { createStructureModel } from "@/three/structures/structure-model-factory";
import { gltfLoader } from "@/three/utils/gltf-loader";

import type { Pose } from "./camera-walk";
import { homeLand } from "./home-land";
import { landPlace } from "./land";
import type { Place, PlaceBuilding, PlaceFiles } from "./place";

export interface ShownCastle {
  code: number;
  aspect: AspectId | null;
  rank: RealmLevels;
}

export interface SkinsPlace extends Place {
  wear(castle: ShownCastle): Promise<void>;
}

const CASTLE_SCALE = 1.9;
const SKINS_POSES = {
  desktop: { target: [0.2, 0.95, 0], distance: 12.6, tilt: 73, turn: 24, fov: 42 },
  phone: { target: [0, 0.35, 0], distance: 12.4, tilt: 75, turn: 22, fov: 50 },
} as const satisfies Record<string, Pose>;

const modelPathOf = ({ code, aspect, rank }: ShownCastle): string =>
  REALM_PATHS[realmModelIndex(rank, code === REALM_SKIN_FAMILIES.WONDER_REALM_SKIN, aspect, code)]!;

export const skinsPlace: PlaceFiles<SkinsPlace> = (() => {
  let groundHeight = 0;
  const land = homeLand(null, false);
  const files = landPlace(
    {
      ...land,
      dress: (stage) => {
        groundHeight = stage.heightAt(0, 0);
        return land.dress(stage);
      },
    },
    ({ phone }) => SKINS_POSES[phone ? "phone" : "desktop"],
  );
  return {
    load: files.load,
    build: async (building) => standWardrobe(await files.build(building), building, () => groundHeight),
  };
})();

function standWardrobe(land: Place, { compile }: PlaceBuilding, groundHeight: () => number): SkinsPlace {
  type Castle = ReturnType<typeof createStructureModel>;
  let standing: Castle | null = null;
  let wanted = "";
  let left = false;

  const buildCastle = async (path: string): Promise<Castle> => {
    const castle = createStructureModel(await gltfLoader.loadAsync(path), path, 1, path);
    if (castle instanceof SettlementModel) await castle.prepare();
    castle.setCount(1);
    castle.setMatrixAt(
      0,
      new Matrix4().makeScale(CASTLE_SCALE, CASTLE_SCALE, CASTLE_SCALE).setPosition(0, groundHeight(), 0),
    );
    await compile(castle.group, land.scene);
    return castle;
  };
  const takeDown = () => {
    standing?.group.removeFromParent();
    standing?.dispose();
    standing = null;
  };

  return {
    ...land,
    async wear(shown) {
      const path = modelPathOf(shown);
      if (path === wanted) return;
      wanted = path;
      const castle = await buildCastle(path);
      if (left || wanted !== path) return castle.dispose();
      takeDown();
      standing = castle;
      land.scene.add(castle.group);
    },
    advance(seconds, pose) {
      land.advance(seconds, pose);
      standing?.updateAnimations(seconds);
    },
    dispose() {
      left = true;
      takeDown();
      land.dispose();
    },
  };
}
