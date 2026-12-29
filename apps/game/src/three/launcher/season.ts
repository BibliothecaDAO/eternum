import type { AspectId } from "@bibliothecadao/types";
import { aspects } from "@bibliothecadao/types";
import { Group, Matrix4, PerspectiveCamera, Vector3 } from "three";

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
  standTowers(entries: readonly RaceTowerEntry[], goal: number): void;
  standPlayers(shares: readonly number[]): void;
  feet(screen: PlaceScreen, room: TowersRoom): readonly TowerFoot[];
}

type SizeName = keyof typeof RACE_ISLES;

const TOWERS = {
  desktop: { step: 2.8, size: 1.2, foot: 1.2, names: 2.1 },
  phone: { step: 2.1, size: 1.15, foot: 0.94, names: 1 },
} as const satisfies Record<SizeName, { step: number; size: number; foot: number; names: number }>;
const SIGHTS = {
  desktop: { distance: 34, tilt: 66, turn: 0, fov: 22 },
  phone: { distance: 60, tilt: 66, turn: 0, fov: 24 },
} as const satisfies Record<SizeName, Omit<Pose, "target">>;
const SIGHT_HEIGHT = 1.5;
const TOWER_FRONT = { from: [0.8, 3.4, 3.4], tint: "#ffe2b8", power: 46, reach: 10 } as const;
const LOW_STONES_PROGRESS = 25;
const UNDER_THE_SEA = -1000;
const SETTLED_AFTER_SECONDS = 60;

interface Race {
  whole: readonly TowerSpan[];
  spans(): readonly TowerSpan[];
  stand(entries: readonly RaceTowerEntry[], goal: number): void;
  standPlayers(shares: readonly number[]): void;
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
  const { size, foot, names } = TOWERS[name];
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
    const kit = await createHyperstructureKitInPieces(entityId, stage.breathe);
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
  const podium = [0, -1, 1].map((side) => ({ x: middle + side * TOWERS[name].step, z: across }));
  const podiumSpan = (index: number): TowerSpan => {
    const { x, z } = podium[index]!;
    return {
      aspectId: aspects[index]!.id,
      head: [x, ground + HYPERSTRUCTURE_HEIGHT * size, z],
      left: [x - foot * 1.6, ground, z],
      right: [x + foot * 1.6, ground, z],
      foot: [x, ground - 0.2, z + names],
    };
  };
  let players: readonly number[] = [];
  let isRace = true;
  let isGone = false;
  let areRaised = false;
  let runners: readonly StandingTower[] = [];
  const standAlone = () => {
    for (const [index, model] of models.entries()) model.group.visible = isRace === index < spots.length;
    runners.forEach((runner, index) => {
      const share = players[index + 1];
      runner.group.visible = share !== undefined;
      if (share === undefined) return;
      runner.setConstructionAt(0, { entityId: TOWER_DESIGN, progress: Math.round(share * 100), completed: false });
    });
  };
  const raiseRunners = async () => {
    if (areRaised) return;
    areRaised = true;
    const [, ...beside] = podium;
    runners = await Promise.all(beside.map((spot) => buildTower(TOWER_DESIGN, spot)));
    if (isGone) return runners.forEach((runner) => runner.dispose());
    runners.forEach(({ group }) => stage.add(group));
    standAlone();
    settleTowers();
  };

  return {
    whole: all,
    spans: () =>
      players.length > 0 ? [1, 0, 2].filter((index) => index < players.length).map(podiumSpan) : isRace ? all : [lone],
    dispose() {
      isGone = true;
      toCome.dispose();
      models.forEach((model) => model.dispose());
    },
    standPlayers(shares) {
      players = shares.slice(0, podium.length);
      isRace = false;
      toCome.show([]);
      glow.visible = true;
      glow.position.x = middle;
      standAlone();
      settleTowers();
      void raiseRunners();
    },
    stand(entries, goal) {
      players = [];
      isRace = entries.length > 0;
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
  stop: Required<Pick<LandStop, "view" | "dress">>;
  standIn<Stood extends Place>(place: Stood): Stood & SeasonPlace;
}

export const seasonStop = (name: SizeName): SeasonStop => {
  const unfitted = overTheIsle(name);
  let race: Race | null = null;
  let isGone = false;
  let standings: ((race: Race) => void) | null = null;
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
        standings?.(built);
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
          standings = (built) => built.stand(...asked);
          if (race) standings(race);
        },
        standPlayers(shares) {
          standings = (built) => built.standPlayers(shares);
          if (race) standings(race);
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
