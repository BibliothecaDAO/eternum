import type { AspectId } from "@bibliothecadao/types";
import { Fog, PerspectiveCamera } from "three";

import {
  advanceRaceWorld,
  createRaceWorld,
  disposeRaceWorld,
  type RaceWorld,
  settleRaceWorld,
  standTowers,
} from "@/three/race/aspect-race-scene";
import {
  projectRacePlateAnchors,
  type RaceLook,
  raceStand,
  type RaceTowerEntry,
  SEASON_RACE_LOOKS,
} from "@/three/race/aspect-race-world";
import { SEASON_DEEP } from "@/shell/season";
import { settledGraphics, settledRenderProfile } from "@/three/render-profile";

import { setCameraToPose } from "./camera-pose";
import { type Place, type PlaceBuilding, type PlaceFiles, type PlaceScreen, wholeScreenOf } from "./place";

export interface TowerFoot {
  aspectId: AspectId;
  x: number;
  y: number;
}

export interface SeasonPlace extends Place {
  standTowers(entries: readonly RaceTowerEntry[], goal: number): void;
  feet(screen: PlaceScreen): readonly TowerFoot[];
}

const FOOT_RANGE = [3, 97] as const;

const lookOf = ({ phone }: PlaceScreen): RaceLook => SEASON_RACE_LOOKS[phone ? "phone" : "desktop"];
const aspectOf = ({ width, height }: PlaceScreen): number => width / height;

export const seasonPlace: PlaceFiles<SeasonPlace> = {
  load: async () => {},
  forget: () => {},
  async build({ compile, screen }: PlaceBuilding) {
    const eye = new PerspectiveCamera();
    const world = await createRaceWorld({
      camera: eye,
      compile,
      display: settledRenderProfile().visuals,
      look: lookOf(screen()),
      deep: SEASON_DEEP,
      standings: [],
      finishHeight: 0,
    });
    return standSeason(world, screen);
  },
};

function standSeason(world: RaceWorld, screen: () => PlaceScreen): SeasonPlace {
  const movesAtRest = settledGraphics()?.device.look.seasonMovesAtRest ?? true;
  if (!movesAtRest) settleRaceWorld(world);
  return {
    scene: world.scene,
    arrivesFrom: { distance: 1.04, turn: -0.5, tilt: -0.25 },
    shown: () => world.terrain.tintWhatStandsOnIt(),
    stand: (at) => raceStand(lookOf(at), aspectOf(at)),
    standTowers(entries, goal) {
      standTowers(world, entries, goal);
      if (!movesAtRest) settleRaceWorld(world);
    },
    feet(clear) {
      const at = wholeScreenOf(clear);
      const { camera, towers, entries, towerHeights } = world;
      camera.clearViewOffset();
      camera.aspect = aspectOf(at);
      setCameraToPose(camera, raceStand(lookOf(at), aspectOf(at)));
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      return projectRacePlateAnchors(camera, towers, entries, towerHeights, FOOT_RANGE).map(
        ({ aspectId, leftPercent, topPercent }) => ({
          aspectId,
          x: (leftPercent / 100) * at.width,
          y: (topPercent / 100) * at.height - (clear.headInset ?? 0),
        }),
      );
    },
    advance(seconds) {
      const at = screen();
      const { near, far } = lookOf(at).fog;
      if (world.scene.fog instanceof Fog) Object.assign(world.scene.fog, { near, far });
      if (movesAtRest) advanceRaceWorld(world, seconds);
    },
    dispose: () => disposeRaceWorld(world),
  };
}
