import { REALM_SKIN_FAMILIES } from "@bibliothecadao/eternum";
import type { AspectId, RealmLevels } from "@bibliothecadao/types";
import { Box3, Matrix4, Vector3 } from "three";

import { REALM_PATHS, realmModelIndex } from "@/three/structures/realm-design";
import { SettlementModel } from "@/three/structures/settlement-model";
import { markShadowCastersChanged } from "@/three/shadow-refresh-policy";
import { createStructureModel } from "@/three/structures/structure-model-factory";
import { gltfLoader } from "@/three/utils/gltf-loader";

import { kingdomLand } from "./kingdom";
import { landPlace } from "./land";
import type { Place, PlaceBuilding, PlaceFiles } from "./place";
import { type CastleSize, poseAbovePanel, SKINS_POSES } from "./skins-stand";

export interface ShownCastle {
  code: number;
  aspect: AspectId | null;
  rank: RealmLevels;
}

export interface SkinsPlace extends Place {
  wear(castle: ShownCastle): Promise<void>;
  keepClear(panelHeight: number): void;
}

const CASTLE_SCALE = 1.9;

const modelPathOf = ({ code, aspect, rank }: ShownCastle): string =>
  REALM_PATHS[realmModelIndex(rank, code === REALM_SKIN_FAMILIES.WONDER_REALM_SKIN, aspect, code)]!;

export const skinsPlace: PlaceFiles<SkinsPlace> = (() => {
  let groundHeight = 0;
  const land = kingdomLand(null, false);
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
    forget: files.forget,
    build: async (building) => standWardrobe(await files.build(building), building, () => groundHeight),
  };
})();

export function standWardrobe(
  land: Place,
  { compile }: Pick<PlaceBuilding, "compile">,
  groundHeight: () => number,
): SkinsPlace {
  type Castle = ReturnType<typeof createStructureModel>;
  let standing: Castle | null = null;
  let wanted: string | null = null;
  let left = false;
  let size: CastleSize | null = null;
  let panel = 0;

  const buildCastle = async (path: string): Promise<{ castle: Castle; size: CastleSize }> => {
    const model = await gltfLoader.loadAsync(path);
    const { x, y, z } = new Box3().setFromObject(model.scene).getSize(new Vector3()).multiplyScalar(CASTLE_SCALE);
    const castle = createStructureModel(model, path, 1, path);
    if (castle instanceof SettlementModel) await castle.prepare();
    castle.setCount(1);
    castle.setMatrixAt(
      0,
      new Matrix4().makeScale(CASTLE_SCALE, CASTLE_SCALE, CASTLE_SCALE).setPosition(0, groundHeight(), 0),
    );
    await compile(castle.group, land.scene);
    return { castle, size: { height: y, width: Math.max(x, z) } };
  };
  const takeDown = () => {
    standing?.group.removeFromParent();
    standing?.dispose();
    standing = null;
  };

  return {
    ...land,
    stand: (screen) => (size ? poseAbovePanel(size, groundHeight(), panel, screen) : land.stand(screen)),
    keepClear(panelHeight) {
      panel = panelHeight;
    },
    async wear(shown) {
      const path = modelPathOf(shown);
      if (path === wanted) return;
      wanted = path;
      const built = await buildCastle(path).catch((error: unknown) => {
        if (wanted === path) wanted = null;
        throw error;
      });
      if (left || wanted !== path) return built.castle.dispose();
      takeDown();
      standing = built.castle;
      size = built.size;
      land.scene.add(standing.group);
      markShadowCastersChanged();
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
