import { REALM_SKIN_FAMILIES } from "@bibliothecadao/eternum";
import type { AspectId, RealmLevels } from "@bibliothecadao/types";
import { Box3, Matrix4, Vector3 } from "three";

import { REALM_PATHS, realmModelIndex } from "@/three/structures/realm-design";
import { SettlementModel } from "@/three/structures/settlement-model";
import { createStructureModel } from "@/three/structures/structure-model-factory";
import { gltfLoader } from "@/three/utils/gltf-loader";

import type { Pose } from "./camera-pose";
import { homeLand } from "./home";
import { landPlace } from "./land";
import type { Place, PlaceBuilding, PlaceFiles, PlaceScreen } from "./place";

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
const SKINS_POSES = {
  desktop: { target: [0.2, 0.95, 0], distance: 12.6, tilt: 73, turn: 24, fov: 42 },
  phone: { target: [0, 0.2, 0], distance: 15.6, tilt: 76, turn: 22, fov: 50 },
} as const satisfies Record<string, Pose>;

const HEAD = 72;
const CLEAR_OF_PANEL = 14;
const SIDE_ROOM = 0.92;
const NEAREST = { desktop: 12.6, phone: 11 };
const FRONT_DROP = 0.34;
const PERSPECTIVE_ROOM = 1.14;
const OPEN_LANE = 7;
const PHONE_TURN = (SKINS_POSES.phone.turn * Math.PI) / 180;

const isBeforeTheCastle = (x: number, z: number): boolean =>
  x * Math.sin(PHONE_TURN) + z * Math.cos(PHONE_TURN) > 0 &&
  Math.abs(x * Math.cos(PHONE_TURN) - z * Math.sin(PHONE_TURN)) < OPEN_LANE;

interface CastleSize {
  height: number;
  width: number;
}

export function poseAbovePanel(
  { height, width }: CastleSize,
  ground: number,
  panelHeight: number,
  screen: PlaceScreen,
): Pose {
  const size = screen.phone ? "phone" : "desktop";
  const pose = SKINS_POSES[size];
  const seen = 2 * Math.tan((pose.fov * Math.PI) / 360);
  const foot = (screen.height - panelHeight - CLEAR_OF_PANEL) / screen.height;
  const front = (width / 2) * FRONT_DROP;
  const forHeight = ((height + front) * PERSPECTIVE_ROOM) / ((foot - HEAD / screen.height) * seen);
  const forWidth = (width * screen.height) / (screen.width * SIDE_ROOM * seen);
  const distance = Math.max(NEAREST[size], forHeight, forWidth + width / 2);
  const below = front + (0.5 - foot) * seen * distance;
  const rise = Math.cos((pose.tilt * Math.PI) / 180) * distance + Math.max(0, below);
  return {
    ...pose,
    distance,
    tilt: (Math.acos(rise / distance) * 180) / Math.PI,
    target: [pose.target[0], ground - below, 0],
  };
}

const modelPathOf = ({ code, aspect, rank }: ShownCastle): string =>
  REALM_PATHS[realmModelIndex(rank, code === REALM_SKIN_FAMILIES.WONDER_REALM_SKIN, aspect, code)]!;

export const skinsPlace: PlaceFiles<SkinsPlace> = (() => {
  let groundHeight = 0;
  const land = homeLand(null, false);
  const files = landPlace(
    {
      ...land,
      clear: (x, z) => isBeforeTheCastle(x, z) || Boolean(land.clear?.(x, z)),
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
