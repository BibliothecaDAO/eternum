import type { GameModeName } from "@bibliothecadao/types";
import { PerspectiveCamera, Vector3 } from "three";

import { bySize } from "./by-size";
import { poseBetween, setCameraToPose } from "./camera-pose";
import { floatMotes } from "./dressing";
import { GameGates, gateSignAt, type GatesSize, poseAtTheGates, poseThroughTheGate } from "./game-gates";
import { SPIRE_STOP } from "./home-isles";
import { landPlace } from "./land";
import type { LandSet } from "./land-set";
import type { Lens } from "@/three/map-finish";
import { type Place, type PlaceFiles, type PlaceGate, type PlaceScreen, wholeScreenOf } from "./place";

export interface GamesPlace extends Place {
  gate: PlaceGate;
  signAt(game: GameModeName, screen: PlaceScreen): readonly [x: number, y: number];
  tell(open: Readonly<Record<GameModeName, boolean>>): void;
  turnTo(behind: string | null): void;
}

const MOTES = { phone: 70, desktop: 140 } as const satisfies Record<GatesSize, number>;
const GRADE_LEAVES = { from: 0.45, over: 0.5 } as const;

const gatesInTheSea = (size: GatesSize): { set: LandSet; gates: () => GameGates } => {
  let gates: GameGates;
  const set: LandSet = {
    ground: "open-sea",
    mood: "evening",
    pieces: [],
    troops: [],
    towers: [],
    spires: [],
    async dress({ add }) {
      gates = new GameGates(size);
      add(gates.group);
      add(
        floatMotes(new Vector3(0, 6, 7), new Vector3(28, 12, 5), MOTES[size], {
          color: "#c99bff",
          power: 2,
          size: 0.06,
          rise: 0.1,
          flicker: 0.5,
        }),
      );
    },
  };
  return { set, gates: () => gates };
};

const between = (from: number, to: number, share: number): number => from + (to - from) * share;

const letGoOfTheGrade = ({ grade, ...lens }: Lens, shownWhole: number): Lens => {
  const share = Math.min(1, Math.max(0, (shownWhole - GRADE_LEAVES.from) / GRADE_LEAVES.over));
  if (!grade || share === 0) return { ...lens, grade };
  const towardsWhite = (tone: readonly [number, number, number]) =>
    tone.map((level) => between(level, 1, share)) as [number, number, number];
  return {
    ...lens,
    grade: {
      ...grade,
      bloom: between(grade.bloom, 0, share),
      contrast: between(grade.contrast, 1, share),
      saturation: between(grade.saturation, 1, share),
      vignette: between(grade.vignette, 0, share),
      shadows: towardsWhite(grade.shadows),
      lights: towardsWhite(grade.lights),
    },
  };
};

const gamesAt = (size: GatesSize): PlaceFiles<GamesPlace> => {
  const { set, gates: standing } = gatesInTheSea(size);
  const land = landPlace(set, (screen) => poseAtTheGates(size, screen));
  return {
    load: land.load,
    forget: land.forget,
    build: async (building) => {
      const place = await land.build(building);
      const gates = standing();
      const eye = new PerspectiveCamera();
      const lookFrom = (pose: Parameters<Place["advance"]>[1]) => {
        const { width, height } = building.screen();
        eye.aspect = width / height;
        setCameraToPose(eye, pose);
        eye.updateProjectionMatrix();
        eye.updateMatrixWorld();
      };
      return {
        ...place,
        gate: {
          show: (behind) => gates.show(behind),
          enter: () => gates.enter(),
          get isPictured() {
            return gates.isPictured;
          },
          get isThrough() {
            return gates.isThrough;
          },
          get isTurning() {
            return gates.isTurning;
          },
        },
        tell: (open) => gates.tell(open),
        turnTo: (behind) => gates.turnTo(behind),
        signAt: (game, screen) => {
          const [x, y] = gateSignAt(size, game, wholeScreenOf(screen));
          return [x, y - (screen.headInset ?? 0)];
        },
        stand: (screen) => {
          const whole = wholeScreenOf(screen);
          const rest = poseAtTheGates(size, whole);
          return gates.wayIn === 0 ? rest : poseBetween(rest, poseThroughTheGate(size, whole), gates.wayIn);
        },
        shown() {
          gates.stand();
          place.shown();
        },
        lens: (pose) => letGoOfTheGrade(place.lens!(pose), gates.shownWhole),
        advance(seconds, pose) {
          place.advance(seconds, pose);
          lookFrom(pose);
          gates.advance(seconds, eye);
        },
      };
    },
  };
};

export const gamesPlace: PlaceFiles<GamesPlace> = {
  ...bySize(gamesAt("phone"), gamesAt("desktop")),
  staysOnAPhone: "within the budget",
  door: { stop: SPIRE_STOP, comesOut: { offset: { distance: 0.3, turn: 0, tilt: 0 }, seconds: 0.8 } },
};
