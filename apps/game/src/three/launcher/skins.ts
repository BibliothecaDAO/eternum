import { type AspectId, type TroopSkin, TroopTier, type TroopType } from "@bibliothecadao/types";
import { Box3, Euler, type Group, Matrix4, type Object3D, Scene, Vector3 } from "three";

import { SIDE_HEX } from "@/tokens";
import { ClipTroopArmyLayer } from "@/three/characters/clip-troops/clip-troop-army-layer";
import { resolveTroopHeraldry } from "@/three/characters/clip-troops/troop-heraldry";
import { SettlementModel } from "@/three/structures/settlement-model";
import { markShadowCastersChanged } from "@/three/shadow-refresh-policy";
import { createStructureModel } from "@/three/structures/structure-model-factory";
import { gltfLoader } from "@/three/utils/gltf-loader";

import { eased, type Pose, poseBetween } from "./camera-pose";
import { castleModelPath, type ShownCastle } from "./castle-model";
import type { Spot } from "./grounds";
import type { Place, PlaceBuilding, PlaceScreen } from "./place";
import { poseFraming, type SKINS_FRAMES, type SkinsSight } from "./skins-stand";

export type SoldierSkins = ReadonlyMap<TroopType, TroopSkin>;

export interface RealmColours {
  order: number | undefined;
  aspect: AspectId | null;
}

export interface HomePlace extends Place {
  fly(realm: RealmColours | null): void;
  wear(castle: ShownCastle | null, isTried?: boolean): Promise<void>;
  dress(skins: SoldierSkins): void;
  look(sight: SkinsSight, isStill: boolean): void;
  skinsPose(screen: PlaceScreen): Pose;
  turn(across: number): void;
  faceFront(): void;
  keepClear(height: number): void;
  under(x: number, y: number, screen: PlaceScreen): SkinsSight | null;
  light(sight: SkinsSight | null): void;
  point(sight: SkinsSight | null): void;
}

export interface WardrobeStand {
  castle: Group;
  castleStand: { at: Spot; size: number; orderWithoutRealm: number };
  soldiers: Group;
  soldierStands: readonly { troop: TroopType; at: Spot; yaw: number }[];
  soldierSize: number;
  heightAt: (x: number, z: number) => number;
  frame: (typeof SKINS_FRAMES)[keyof typeof SKINS_FRAMES];
}

const WALK_SECONDS = 1.1;
const TURN_PER_PIXEL = 0.009;
const SHOWS_ITSELF_FROM = -0.7;
const SETTLES_IN_SECONDS = 0.22;

export async function standWardrobe(
  land: Place,
  { compile, screen }: Pick<PlaceBuilding, "compile" | "screen">,
  stand: WardrobeStand,
): Promise<HomePlace> {
  const { castle: castleGround, frame, heightAt } = stand;
  const { at: castleAt, size: castleSize, orderWithoutRealm } = stand.castleStand;
  type Castle = ReturnType<typeof createStructureModel>;
  const framed = { castleHeight: 0, castleZ: castleAt[1], keptClear: 0 };
  const shownFrame = { ...framed };
  const { troops, dress } = await standSoldiers(compile, stand);
  let standing: Castle | null = null;
  let wanted: string | null = null;
  let colours: RealmColours | null | undefined;
  let arriving = Promise.resolve();
  let left = false;
  let turned = 0;
  let turnWanted = 0;
  let isUnseen = true;
  let sight: SkinsSight = "castle";
  let walk: { from: Pose; since: number } | null = null;

  const restOf = (page: PlaceScreen): Pose => poseFraming(frame, sight, shownFrame, page);
  const skinsPose = (page: PlaceScreen): Pose => {
    if (!walk) return restOf(page);
    const share = Math.min(1, (performance.now() - walk.since) / 1000 / WALK_SECONDS);
    return poseBetween(walk.from, restOf(page), eased(share));
  };
  const placeCastle = () => {
    const [x, z] = castleAt;
    standing?.setMatrixAt(
      0,
      new Matrix4()
        .makeRotationY(turned)
        .scale(new Vector3(castleSize, castleSize, castleSize))
        .setPosition(x, heightAt(x, z) + 0.02, z),
    );
    markShadowCastersChanged();
  };
  const raiseFlag = () => {
    if (!(standing instanceof SettlementModel)) return;
    if (colours) standing.setOrderAt(0, colours.order, colours.aspect);
    else standing.setOrderAt(0, orderWithoutRealm);
  };
  const buildCastle = async (path: string) => {
    const model = await gltfLoader.loadAsync(path);
    const { max } = new Box3().setFromObject(model.scene);
    const castle = createStructureModel(model, path, 1, path);
    if (castle instanceof SettlementModel) await castle.prepare();
    castle.setCount(1);
    await compile(castle.group, land.scene);
    return { castle, height: max.y * castleSize };
  };
  const takeDown = () => {
    standing?.group.removeFromParent();
    standing?.dispose();
    standing = null;
  };
  const wear = async (shown: ShownCastle | null, isTried = false) => {
    const path = castleModelPath(shown);
    if (path === wanted) return;
    wanted = path;
    const building = buildCastle(path);
    arriving = building.then(
      () => {},
      () => {},
    );
    const built = await building.catch((error: unknown) => {
      if (wanted === path) wanted = null;
      throw error;
    });
    if (left || wanted !== path) return built.castle.dispose();
    takeDown();
    standing = built.castle;
    raiseFlag();
    framed.castleHeight = built.height;
    if (isUnseen) shownFrame.castleHeight = built.height;
    turned = isTried && !isUnseen ? SHOWS_ITSELF_FROM : 0;
    turnWanted = 0;
    placeCastle();
    castleGround.add(standing.group);
    land.things?.put("castle", [standing.group]);
  };

  return {
    ...land,
    skinsPose,
    dress,
    wear,
    fly(realm) {
      colours = realm;
      raiseFlag();
    },
    whole: () => arriving,
    shown() {
      land.shown();
      isUnseen = true;
    },
    look(next, isStill) {
      if (next === sight) return;
      const from = skinsPose(screen());
      walk = isUnseen || isStill ? null : { from, since: performance.now() };
      sight = next;
    },
    keepClear(height) {
      if (framed.keptClear === 0 || isUnseen) shownFrame.keptClear = height;
      framed.keptClear = height;
    },
    turn(across) {
      turnWanted += across * TURN_PER_PIXEL;
    },
    faceFront() {
      turnWanted = 0;
    },
    under(x, y, page) {
      const pose = land.stand(page);
      const { width, height } = page;
      if (troops.isUnder(x / width, y / height, pose, width / height)) return "army";
      return land.things?.at(x, y, pose, page) === "castle" ? "castle" : null;
    },
    light: (next) => land.things?.light(next),
    point: (next) => land.things?.point(next),
    advance(seconds, pose) {
      land.advance(seconds, pose);
      if (seconds > 0) isUnseen = false;
      const share = 1 - Math.exp(-seconds / SETTLES_IN_SECONDS);
      shownFrame.castleHeight += (framed.castleHeight - shownFrame.castleHeight) * share;
      shownFrame.keptClear += (framed.keptClear - shownFrame.keptClear) * share;
      if (Math.abs(turnWanted - turned) > 0.001) {
        turned += (turnWanted - turned) * share;
        placeCastle();
      }
      if (colours !== undefined && troops.advance(seconds, colours)) land.things?.put("army", troops.standing());
      standing?.updateAnimations(seconds);
    },
    dispose() {
      left = true;
      takeDown();
      troops.dispose();
      land.dispose();
    },
  };
}

async function standSoldiers(
  compile: PlaceBuilding["compile"],
  { soldiers: ground, soldierStands, soldierSize: size, heightAt }: WardrobeStand,
) {
  const parade = new Scene();
  parade.scale.setScalar(size);
  ground.add(parade);
  const layer = new ClipTroopArmyLayer(parade, compile);
  layer.setShadowsEnabled(true);
  await layer.prewarmTemplates(new Set(soldierStands.map(({ troop }) => troop)));
  const feet = soldierStands.map(({ at: [x, z] }) => new Vector3(x, heightAt(x, z) + 0.02, z));
  let skins: SoldierSkins = new Map();
  let drawn: readonly Object3D[] = [];
  return {
    dress: (next: SoldierSkins) => {
      skins = next;
    },
    troops: {
      standing: () => drawn,
      isUnder: (x: number, y: number, pose: Pose, aspect: number): boolean =>
        feet.some((foot) => {
          const [across, down, tall] = seenAt(foot, size, pose, aspect);
          return Math.abs(x - across) < (tall * 0.45) / aspect && y < down && y > down - tall;
        }),
      advance: (seconds: number, colours: RealmColours | null): boolean => {
        const { clothColor, shieldEmblem } = resolveTroopHeraldry({
          realmOrder: colours?.order,
          realmAspect: colours?.aspect,
          fallbackColor: SIDE_HEX.own,
        });
        layer.sync(
          soldierStands.map(({ troop, yaw }, index) => ({
            entityId: index + 1,
            category: troop,
            tier: TroopTier.T1,
            motion: "idle" as const,
            groundSpeed: 0,
            position: feet[index]!.clone().divideScalar(size),
            skin: skins.get(troop),
            rotation: new Euler(0, yaw, 0),
            color: clothColor,
            shieldEmblem,
          })),
        );
        layer.update(seconds);
        const isSame = parade.children.length === drawn.length && drawn.every((one) => one.parent === parade);
        if (!isSame) drawn = [...parade.children];
        return !isSame;
      },
      dispose: () => layer.dispose(),
    },
  };
}

const SOLDIER_HEIGHT = 0.95;

const seenAt = (foot: Vector3, size: number, { target, distance, tilt, fov }: Pose, aspect: number) => {
  const lean = (tilt * Math.PI) / 180;
  const seen = 2 * Math.tan((fov * Math.PI) / 360) * distance;
  const [right, up, near] = [foot.x - target[0], foot.y - target[1], foot.z - target[2]];
  const down = near * Math.cos(lean) - up * Math.sin(lean);
  const tall = (SOLDIER_HEIGHT * size * Math.sin(lean)) / seen;
  return [0.5 + right / (seen * aspect), 0.5 + down / seen, tall] as const;
};
