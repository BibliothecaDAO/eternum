import type { AspectId } from "@bibliothecadao/types";
import { aspects, troopSkinFor, TroopTier, TroopType } from "@bibliothecadao/types";
import { Euler, Group, Matrix4, PerspectiveCamera, Scene, Vector3 } from "three";

import { SIDE_HEX } from "@/tokens";
import { ClipTroopArmyLayer } from "@/three/characters/clip-troops/clip-troop-army-layer";
import { ASPECT_HYPERSTRUCTURE_SEEDS, leaderIn, type RaceTowerEntry } from "@/three/race/race-towers";
import { createTowersToCome } from "@/three/race/towers-to-come";
import {
  builtHeight,
  HYPERSTRUCTURE_COURSE_HEIGHT,
  HYPERSTRUCTURE_HEIGHT,
} from "@/three/structures/hyperstructure-design";
import { settledGraphics } from "@/three/render-profile";
import { createHyperstructureKitInPieces } from "@/three/structures/hyperstructure-kit";
import { StandingTower } from "@/three/structures/standing-tower";

import { type Pose, setCameraToPose } from "./camera-pose";
import { lightFromTheFront } from "./front-light";
import { castGlow } from "./glow";
import { RACE_ISLES, TOWER_DESIGN } from "./home-isles";
import type { LandStop, Stage } from "./land-set";
import { type Place, type PlaceScreen, wholeScreenOf } from "./place";
import { type TowerSpan, towersInSight, type TowersRoom } from "./season-stand";

export interface TowerFoot {
  aspectId: AspectId;
  x: number;
  y: number;
  top: number;
}

export interface SeasonPlace extends Place {
  standTowers(entries: readonly RaceTowerEntry[], goal: number, own: AspectId | null): void;
  feet(screen: PlaceScreen, room: TowersRoom): readonly TowerFoot[];
}

type SizeName = keyof typeof RACE_ISLES;

const TOWERS = {
  desktop: { step: 2.8, size: 1.2, foot: 1.2, knight: 1.45, names: 2.1 },
  phone: { step: 2.1, size: 1.15, foot: 0.94, knight: 1.45, names: 1 },
} as const satisfies Record<SizeName, { step: number; size: number; foot: number; knight: number; names: number }>;
const SIGHTS = {
  desktop: { distance: 34, tilt: 66, turn: 0, fov: 22 },
  phone: { distance: 60, tilt: 66, turn: 0, fov: 24 },
} as const satisfies Record<SizeName, Omit<Pose, "target">>;
const SIGHT_HEIGHT = 1.5;
const TOWER_FRONT = { from: [0.8, 3.4, 3.4], tint: "#ffe2b8", power: 46, reach: 10 } as const;
const KNIGHT_AT = [0.62, 0.72] as const;
const LOW_STONES_PROGRESS = 25;
const UNDER_THE_SEA = -1000;
const SETTLED_AFTER_SECONDS = 60;

interface Race {
  whole: readonly TowerSpan[];
  spans(): readonly TowerSpan[];
  stand(entries: readonly RaceTowerEntry[], goal: number, own: AspectId | null): void;
  dispose(): void;
}

const overTheIsle = (name: SizeName): Pose => {
  const [x, z] = RACE_ISLES[name];
  return { ...SIGHTS[name], target: [x, SIGHT_HEIGHT, z] };
};

const towerSpots = (name: SizeName) => {
  const [x, z] = RACE_ISLES[name];
  return aspects.map(({ id }, index) => ({ id, x: x + (index - (aspects.length - 1) / 2) * TOWERS[name].step, z }));
};

async function buildRace(stage: Stage, name: SizeName): Promise<Race> {
  const { size, foot, knight, names } = TOWERS[name];
  const spots = towerSpots(name);
  const [middle, across] = RACE_ISLES[name];
  const ground = stage.heightAt(middle, across) + 0.02;
  const matrixAt = ({ x, z }: { x: number; z: number }) =>
    new Matrix4().makeScale(size, size, size).setPosition(x, ground, z);
  const models: StandingTower[] = [];
  const movesAtRest = settledGraphics()?.device.look.seasonMovesAtRest ?? true;
  const moveTowers = (seconds: number) => models.forEach((model) => model.updateAnimations(seconds));
  const settleTowers = () => {
    if (!movesAtRest) moveTowers(SETTLED_AFTER_SECONDS);
  };
  if (movesAtRest) stage.each(moveTowers);
  const buildTower = async (entityId: number, spot: { x: number; z: number }) => {
    const kit = await createHyperstructureKitInPieces(stage.breathe);
    const model = new StandingTower(kit, { entityId, matrix: matrixAt(spot) });
    const { from, ...light } = TOWER_FRONT;
    lightFromTheFront([model.group], new Vector3(spot.x, ground, spot.z).add(new Vector3(...from)), light);
    models.push(model);
    await stage.breathe();
    return model;
  };
  for (const spot of spots)
    stage.add((await buildTower(ASPECT_HYPERSTRUCTURE_SEEDS[spot.id], spot)).group, `tower-${spot.id}`);
  const loneTower = await buildTower(TOWER_DESIGN, { x: middle, z: across });
  loneTower.setConstructionAt(0, { entityId: TOWER_DESIGN, progress: 100, completed: true });
  loneTower.group.visible = false;
  stage.add(loneTower.group);
  const toCome = createTowersToCome(
    spots.map((spot) => ({ entityId: ASPECT_HYPERSTRUCTURE_SEEDS[spot.id], matrix: matrixAt(spot) })),
  );
  toCome.show([]);
  stage.add(toCome.group);
  const glow = castGlow("#ffc45e", 2.6, 0.6);
  const lamp = new Group();
  lamp.add(glow);
  glow.position.set(middle, ground + 0.14, across + 0.5);
  glow.name = "leader-glow";
  glow.visible = false;
  stage.add(lamp);

  const parade = new Scene();
  parade.scale.setScalar(knight);
  const holder = new Group();
  holder.add(parade);
  stage.add(holder);
  const troops = new ClipTroopArmyLayer(parade);
  troops.setShadowsEnabled(true);
  await troops.prewarmTemplates([TroopType.Knight]);
  let ownSpot: (typeof spots)[number] | null = null;
  stage.each((delta) => {
    troops.sync(
      ownSpot
        ? [
            {
              entityId: 1,
              category: TroopType.Knight,
              tier: TroopTier.T1,
              motion: "idle" as const,
              groundSpeed: 0,
              position: new Vector3(
                ownSpot.x + foot * KNIGHT_AT[0],
                ground + 0.08,
                ownSpot.z + foot * KNIGHT_AT[1],
              ).divideScalar(knight),
              skin: troopSkinFor(TroopType.Knight, 1),
              rotation: new Euler(0, 0.1, 0),
              color: SIDE_HEX.own,
            },
          ]
        : [],
    );
    troops.update(delta);
  });

  const all = spots.map(
    ({ id, x, z }): TowerSpan => ({
      aspectId: id,
      head: [x, ground + HYPERSTRUCTURE_HEIGHT * size, z],
      left: [x - foot * 1.1, ground, z],
      right: [x + foot * 1.1, ground, z],
      foot: [x, ground - 0.2, z + names],
    }),
  );
  const lone: TowerSpan = {
    aspectId: all[0]!.aspectId,
    head: [middle, ground + HYPERSTRUCTURE_HEIGHT * size, across],
    left: all[0]!.left,
    right: all.at(-1)!.right,
    foot: [middle, ground - 0.2, across + names],
  };
  let isRace = true;
  const standAlone = () => {
    for (const model of models) model.group.visible = isRace === (model !== loneTower);
  };

  return {
    whole: all,
    spans: () => (isRace ? all : [lone]),
    dispose() {
      troops.dispose();
      toCome.dispose();
      models.forEach((model) => model.dispose());
    },
    stand(entries, goal, own) {
      isRace = entries.length > 0;
      ownSpot = spots.find(({ id }) => id === own) ?? null;
      const leader = leaderIn(entries);
      const lit = spots.find(({ id }) => id === leader?.aspectId);
      glow.visible = lit !== undefined;
      if (lit) glow.position.x = lit.x;
      standAlone();
      if (!isRace) {
        settleTowers();
        return toCome.show([]);
      }
      const shares = spots.map(({ id }) => {
        const entry = entries.find(({ aspectId }) => aspectId === id);
        const progress = entry && goal > 0 ? Math.max(0, Math.min(100, Math.round((entry.height / goal) * 100))) : 0;
        return { entry, progress };
      });
      shares.forEach(({ entry, progress }, index) =>
        models[index]!.setConstructionAt(0, {
          entityId: ASPECT_HYPERSTRUCTURE_SEEDS[spots[index]!.id],
          progress,
          completed: Boolean(entry && (entry.finished || (goal > 0 && entry.height >= goal))),
        }),
      );
      settleTowers();
      const airOver = (progress: number) =>
        HYPERSTRUCTURE_COURSE_HEIGHT * Math.max(0, 1 - progress / LOW_STONES_PROGRESS);
      const isRunning = shares.some(({ entry }) => entry?.toCome);
      toCome.show(
        isRunning
          ? shares.map(({ entry, progress }) => ({
              side: entry?.toCome ?? "others",
              above: progress === 0 ? UNDER_THE_SEA : ground + (builtHeight(progress) + airOver(progress)) * size,
            }))
          : [],
      );
    },
  };
}

interface SeasonStop {
  stop: Required<LandStop>;
  standIn<Stood extends Place>(place: Stood): Stood & SeasonPlace;
}

export const seasonStop = (name: SizeName): SeasonStop => {
  const unfitted = overTheIsle(name);
  let race: Race | null = null;
  let isGone = false;
  let standings: Parameters<Race["stand"]> | null = null;
  let shareOfScreen: TowersRoom | null = null;
  let fitted: { key: string; pose: Pose } | null = null;
  const poseIn = (at: PlaceScreen): Pose => {
    if (!shareOfScreen || !race) return unfitted;
    const { head, foot, left, right } = shareOfScreen;
    const key = [at.width, at.height, head, foot, left, right].join();
    const onIt = { head: head * at.height, foot: foot * at.height, left: left * at.width, right: right * at.width };
    if (fitted?.key !== key) fitted = { key, pose: towersInSight(race.whole, unfitted, at, onIt) };
    return fitted.pose;
  };
  const camera = new PerspectiveCamera();
  return {
    stop: {
      view: (screen) => ({ rest: poseIn(screen) }),
      async dress(stage) {
        const built = await buildRace(stage, name);
        if (isGone) return built.dispose();
        if (standings) built.stand(...standings);
        race = built;
      },
    },
    standIn(place) {
      return {
        ...place,
        dispose() {
          isGone = true;
          race?.dispose();
          place.dispose();
        },
        standTowers(...asked) {
          standings = asked;
          race?.stand(...asked);
        },
        feet(clear, clearRoom) {
          const at = wholeScreenOf(clear);
          const { headInset = 0 } = clear;
          shareOfScreen = {
            head: (clearRoom.head + headInset) / at.height,
            foot: (clearRoom.foot + headInset) / at.height,
            left: clearRoom.left / at.width,
            right: clearRoom.right / at.width,
          };
          if (!race) return [];
          const pose = poseIn(at);
          camera.aspect = at.width / at.height;
          setCameraToPose(camera, pose);
          camera.updateProjectionMatrix();
          camera.updateMatrixWorld();
          const onScreen = (point: TowerSpan["foot"]) => {
            const seen = new Vector3(...point).project(camera);
            return { x: ((seen.x + 1) / 2) * at.width, y: ((1 - seen.y) / 2) * at.height - headInset };
          };
          return race.spans().map(({ aspectId, foot, head }) => ({
            aspectId,
            ...onScreen(foot),
            top: onScreen(head).y,
          }));
        },
      };
    },
  };
};
