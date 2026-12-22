import { BiomeType, TroopType } from "@bibliothecadao/types";
import { Vector3 } from "three";

import { SIDE_HEX } from "@/tokens";

import { floatMotes, growMeadow, layCobbles, raiseBanner, standBrazier } from "./dressing";
import type { Pose } from "./camera-walk";
import { modelPath } from "@/three/utils/model-url";

import { landPlace } from "./land";
import type { PlaceScreen } from "./place";
import {
  type LandSet,
  type Piece,
  reach,
  realmBuilding,
  realmCastle,
  realmSupport,
  type Spot,
  type Troop,
  wobble,
} from "./land-set";

const { Knight, Archer, Paladin } = TroopType;

const put = (path: string, x: number, z: number, yaw = 0, scale = 1.15): Piece => ({
  path,
  hex: [0, 0],
  building: true,
  nudge: [x, z],
  yaw,
  scale,
});
const TOWN: readonly Piece[] = [
  put(realmBuilding("barracks", 3), 3.3, -0.2, -0.3, 1.3),
  put(realmBuilding("workshop", 3), -3.2, -0.1, 0.35, 1.3),
  put(realmSupport("archer-range"), 3.4, -3.1, -0.1),
  put(realmSupport("storehouse-2"), -2.4, -2.9, 0.2),
  put(realmBuilding("farm", 4), -5.2, 1.6, 0.5),
  put(realmBuilding("farm", 3), -6.3, -1.2, 0.4),
  put(realmSupport("supply-yard"), 5.2, 1.3, -0.5),
  put(realmBuilding("workshop", 2), 5.4, -2, -0.4),
  put(realmSupport("scouts-lodge"), 1, -4.2, 0),
  put(realmSupport("rations-depot"), -4.6, -3.6, 0.3),
  put(realmBuilding("barracks", 2), 6.6, -4.2, -0.5),
];

const ROAD: readonly Spot[] = [
  [0, 1.6],
  [0.15, 3],
  [0.7, 4.6],
  [0.75, 6.2],
  [0.2, 8],
  [0.3, 12],
];
const nearRoad = (x: number, z: number) =>
  Math.min(
    ...ROAD.slice(1).map(([bx, bz], index) => {
      const [ax, az] = ROAD[index]!;
      const share = Math.max(
        0,
        Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)),
      );
      return Math.hypot(x - ax - (bx - ax) * share, z - az - (bz - az) * share);
    }),
  );

const HOME_POSES = {
  desktop: { target: [0.15, 0.95, 0], distance: 11.8, tilt: 79, turn: 7, fov: 38 },
  phone: { target: [0.05, 0.75, 0], distance: 11.9, tilt: 78, turn: 4, fov: 49 },
} as const satisfies Record<string, Pose>;

const HOME_CASTLE = { path: realmCastle(2), order: 6, scale: 1.9 };
const guard = (id: number, category: TroopType, nudge: Spot): Troop => ({
  id,
  category,
  nudge,
  hex: [0, 0],
  yaw: 0.15,
  color: SIDE_HEX.own,
});
const GUARDS: readonly Troop[] = [
  guard(1, Knight, [-0.12, 3.85]),
  guard(2, Archer, [-0.78, 3.6]),
  guard(3, Paladin, [0.72, 3.7]),
];
const BANNERS = [
  [-1.28, 1.82, 0.1],
  [1.36, 1.82, -0.1],
] as const;

export const homeLand = (
  keep: Pick<Piece, "path" | "order" | "scale"> | null = HOME_CASTLE,
  guarded = true,
): LandSet => ({
  key: "launcher-home",
  mood: "gold",
  bounds: { col: [-26, 26], row: [-26, 22] },
  open: (x) => (x < -26 ? 0.12 : Math.min(1, 0.12 + (x + 26) / 34)),
  biomeAt(x, z) {
    const west = x + z * 0.12 + wobble(x, z) * 0.8;
    if (west < -15) return BiomeType.DeepOcean;
    if (west < -9.9) return BiomeType.Ocean;
    if (west < -8.4) return BiomeType.Beach;
    if (reach(x, z, 0, 1.5) < 9.4) return BiomeType.Grassland;
    return z < -14 ? BiomeType.Taiga : BiomeType.TemperateDeciduousForest;
  },
  clear: (x, z) => Math.hypot(x, z - 1) < 8,
  pieces: [
    ...(keep ? [{ hex: [0, 0] as const, ...keep }] : []),
    ...TOWN,
    ...(guarded ? [{ path: modelPath("units/ship.glb"), hex: [-6, -3] as const, yaw: 0.7, scale: 1.5 }] : []),
  ],
  troops: guarded ? GUARDS : [],
  towers: [{ hex: [6, -14], progress: 100, scale: 1.5 }],
  spires: [],
  async dress({ add, heightAt, toSun, emblemUrl, phone }) {
    const built = [[0, 0, 2], ...TOWN.map(({ nudge }) => [nudge![0], nudge![1], 1.1])] as [number, number, number][];
    const stones: [number, number, number][] = [];
    for (let row = -6; row < 90; row++)
      for (let col = -14; col <= 14; col++) {
        const x = (col + (row % 2) / 2) * 0.2;
        const z = 1.2 + row * 0.174;
        const jag = Math.sin(x * 23.1 + z * 17.3) * 0.16;
        const court = Math.hypot(x * 0.82, z - 2.9) + jag;
        if (nearRoad(x, z) + jag * 0.6 < 0.42 || court < 1.75) stones.push([x, z, 0.19]);
      }
    add(layCobbles(stones, heightAt, ["#b9ab94", "#a3957f", "#c9bda6", "#8f8676"]));
    for (const x of [-1.72, 1.6]) {
      const brazier = standBrazier(0.5);
      brazier.position.set(x, heightAt(x, 2.95), 2.95);
      add(brazier);
    }
    add(
      growMeadow(
        [0, 3],
        13,
        phone ? 9000 : 14000,
        { root: "#5f8a30", tip: "#a5c850", dry: "#dcc766", height: 0.17, shine: 0.7 },
        (x, z) => {
          if (
            nearRoad(x, z) < 0.46 ||
            Math.hypot(x * 0.82, z - 2.9) < 1.85 ||
            built.some(([bx, bz, size]) => Math.hypot(x - bx, z - bz) < size)
          )
            return null;
          const west = x + z * 0.12 + wobble(x, z) * 0.8;
          return west < -7.8 ? null : heightAt(x, z);
        },
        toSun,
      ),
    );
    add(
      floatMotes(new Vector3(0, 0, 3), new Vector3(16, 4, 12), 160, {
        color: "#ffd38a",
        power: 1.6,
        size: 0.05,
        rise: 0.03,
        flicker: 0.35,
      }),
    );
    for (const [x, z, yaw] of guarded ? BANNERS : []) {
      const banner = await raiseBanner(emblemUrl, "#0f6b62", 0.4, toSun);
      banner.position.set(x, heightAt(x, z), z);
      banner.rotation.y = yaw;
      add(banner);
    }
  },
});

const restingPose = ({ phone }: PlaceScreen): Pose => HOME_POSES[phone ? "phone" : "desktop"];

const COVER_POSES: Record<"phone" | "desktop", Pose> = {
  phone: { target: [-0.6, 3.4, -2], distance: 26, tilt: 82, turn: 20, fov: 54 },
  desktop: { target: [-1, 3, -2], distance: 24, tilt: 82, turn: 24, fov: 46 },
};
const RETURN_POSE: Pose = { target: [-2, 3.4, -4], distance: 30, tilt: 82, turn: 26, fov: 48 };

let coverShown = true;
const arrivalPose = ({ phone }: PlaceScreen): Pose => {
  if (!coverShown) return RETURN_POSE;
  coverShown = false;
  return COVER_POSES[phone ? "phone" : "desktop"];
};

export const homePlace = landPlace(homeLand(), restingPose, {
  arriveFrom: (screen) => ({ pose: arrivalPose(screen), seconds: 2 }),
  leaveTo: (screen) => ({
    pose: { ...restingPose(screen), target: [0.1, 0.75, 2.6], distance: 4.6 },
    seconds: 0.9,
  }),
});
