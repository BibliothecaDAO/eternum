import { BiomeType, TroopType } from "@bibliothecadao/types";
import { CylinderGeometry, Vector3 } from "three";

import { finishedMesh } from "@/three/structures/procgen-finish";
import { createProcgenMasonryMaterial } from "@/three/structures/procgen-masonry-material";
import { beamBetween, combineParts, cutStoneBlock, type KitPart, piece } from "@/three/structures/realm-kit-primitives";
import { modelPath } from "@/three/utils/model-url";
import { SIDE_HEX } from "@/tokens";

import type { Pose } from "./camera-pose";
import { castShafts, floatMotes, growMeadow, layCobbles, raiseBanner, standBrazier } from "./dressing";
import { landPlace } from "./land";
import { type LandSet, type Piece, reach, realmSupport, type Spot, wobble } from "./land-set";

const { Knight, Archer, Paladin } = TroopType;
const STONES = ["#a9a4a0", "#98938f", "#b8b2aa", "#8c8784"] as const;
const OAK = "#8a5c33";
const SIDE = 2.15;

const house = (path: string, x: number, z: number, yaw: number): Piece => ({
  path,
  hex: [0, 0],
  building: true,
  nudge: [x, z],
  yaw,
  scale: 1.1,
});

const corner = (index: number) => {
  const turn = (index / 6) * Math.PI * 2 + Math.PI / 6;
  return [Math.cos(turn) * SIDE, Math.sin(turn) * SIDE] as const;
};

const coursesAt = (side: number, step: number) =>
  side === 3 ? 4 - Math.abs(step - 2) * 0.5 : side === 2 || side === 4 ? 2 : 1;

const firstWalls = (heightAt: (x: number, z: number) => number): KitPart[] =>
  Array.from({ length: 6 }, (_, side) => {
    const [ax, az] = corner(side);
    const [bx, bz] = corner(side + 1);
    const yaw = -Math.atan2(bz - az, bx - ax);
    return Array.from({ length: 5 }, (_unused, step) => {
      const share = (step + 0.5) / 5;
      const [x, z] = [ax + (bx - ax) * share, az + (bz - az) * share];
      if (side === 1 && step > 0 && step < 4) return [];
      return Array.from({ length: Math.floor(coursesAt(side, step)) }, (_course, course) =>
        piece(
          cutStoneBlock(0.41, 0.25, 0.36),
          STONES[(side * 5 + step + course * 3) % STONES.length]!,
          x,
          heightAt(x, z) + 0.12 + course * 0.25,
          z,
          yaw + Math.sin(side * 7 + step * 3 + course) * 0.05,
        ),
      );
    }).flat();
  }).flat();

const scaffold = (heightAt: (x: number, z: number) => number): KitPart[] => {
  const beam = (from: [number, number, number], to: [number, number, number], width = 0.07) =>
    piece(beamBetween(new Vector3(...from), new Vector3(...to), width), OAK);
  const back = -SIDE - 0.1;
  const y = heightAt(0, back);
  const posts = [-1.5, -0.5, 0.5, 1.5];
  return [
    ...posts.flatMap((x) => [
      beam([x, y, back], [x, y + 2.3, back]),
      beam([x, y, back - 0.7], [x, y + 2.3, back - 0.7]),
      beam([x, y + 1.25, back], [x, y + 1.25, back - 0.7]),
    ]),
    ...[1.25, 2.1].flatMap((up) => [
      beam([-1.65, y + up, back], [1.65, y + up, back], 0.06),
      beam([-1.65, y + up, back - 0.7], [1.65, y + up, back - 0.7], 0.06),
    ]),
    beam([-1.5, y, back], [-0.5, y + 1.25, back], 0.05),
    beam([1.5, y, back], [0.5, y + 1.25, back], 0.05),
    ...[-0.18, 0, 0.18].map((off) =>
      beam([-1.7, y + 1.32, back - 0.35 + off], [1.7, y + 1.32, back - 0.35 + off], 0.13),
    ),
    beam([1.5, y + 2.3, back], [1.5, y + 3.1, back]),
    beam([1.5, y + 3.05, back], [0.3, y + 3.05, back + 0.5]),
    beam([1.5, y + 2.5, back], [0.95, y + 3.05, back + 0.24], 0.05),
  ];
};

const yard = (heightAt: (x: number, z: number) => number): KitPart[] => {
  const pile = (x: number, z: number, yaw: number) =>
    [
      [-0.24, 0, 0],
      [0.24, 0, 0.03],
      [0, 0.25, 0],
    ].map(([along, up, out], index) =>
      piece(
        cutStoneBlock(0.41, 0.25, 0.36),
        STONES[index]!,
        x + along! * Math.cos(yaw),
        heightAt(x, z) + 0.13 + up!,
        z - along! * Math.sin(yaw) + out!,
        yaw,
      ),
    );
  const logs = (x: number, z: number) =>
    [
      [0, 0],
      [0.19, 0],
      [0.38, 0],
      [0.095, 0.165],
      [0.285, 0.165],
      [0.19, 0.33],
    ].map(([along, up]) =>
      piece(
        new CylinderGeometry(0.09, 0.09, 1.6, 8).rotateX(Math.PI / 2),
        up! > 0.1 ? "#7a4f2b" : "#6a4324",
        x + along!,
        heightAt(x, z) + 0.1 + up!,
        z,
      ),
    );
  return [...pile(-2.7, 1.9, 0.4), ...pile(-3.3, 1.1, -0.3), ...pile(2.9, 0.2, 0.7), ...logs(2.5, 1.9)];
};

const lane = (z: number) => Math.sin(z * 0.45) * 0.35;

const guard = (id: number, category: TroopType, nudge: Spot) => ({
  id,
  category,
  nudge,
  hex: [0, 0] as const,
  yaw: 0.1,
  color: SIDE_HEX.own,
});

const FOUNDING_LAND: LandSet = {
  key: "launcher-first-stones",
  mood: "gold",
  bounds: { col: [-26, 26], row: [-26, 22] },
  open: (x) => (x < -26 ? 0.12 : Math.min(1, 0.12 + (x + 26) / 34)),
  biomeAt(x, z) {
    const west = x + z * 0.12 + wobble(x, z) * 0.8;
    if (west < -15) return BiomeType.DeepOcean;
    if (west < -9.9) return BiomeType.Ocean;
    if (west < -8.4) return BiomeType.Beach;
    if (reach(x, z, 0, 1.5) < 8.6) return BiomeType.Grassland;
    return z < -14 ? BiomeType.Taiga : BiomeType.TemperateDeciduousForest;
  },
  clear: (x, z) => Math.hypot(x, z - 1) < 7,
  pieces: [
    house(realmSupport("supply-yard"), 4.4, -1.7, -0.5),
    house(realmSupport("scouts-lodge"), -4.4, -1.9, 0.5),
    { path: modelPath("units/ship.glb"), hex: [-6, -3], yaw: 0.7, scale: 1.5 },
  ],
  troops: [guard(1, Knight, [0.05, 3.7]), guard(2, Archer, [-1, 3.45]), guard(3, Paladin, [1.1, 3.4])],
  towers: [],
  spires: [],
  light: { at: [0, 1.4, 0.8], tint: "#ffc46b", power: 2.5, reach: 7 },
  async dress({ add, heightAt, toSun, emblemUrl, phone, breathe }) {
    add(
      finishedMesh(
        combineParts([...firstWalls(heightAt), ...scaffold(heightAt), ...yard(heightAt)]),
        createProcgenMasonryMaterial(),
        "First walls",
      ),
    );
    await breathe();
    const paving: [number, number, number][] = [];
    for (let row = -14; row < 80; row++)
      for (let col = -16; col <= 16; col++) {
        const x = (col + (row % 2) / 2) * 0.2;
        const z = row * 0.174;
        const jag = Math.sin(x * 23.1 + z * 17.3) * 0.16;
        if (Math.hypot(x, z) + jag < 1.65 || (z > 1 && Math.abs(x - lane(z)) + jag * 0.6 < 0.5))
          paving.push([x, z, 0.19]);
      }
    add(layCobbles(paving, heightAt, ["#b9ab94", "#a3957f", "#c9bda6", "#8f8676"]));
    await breathe();
    const banner = await raiseBanner(emblemUrl, "#0f6b62", 0.62, toSun);
    banner.position.set(0, heightAt(0, 0), 0);
    add(banner);
    for (const x of [-2.1, 2.1]) {
      const brazier = standBrazier(0.5);
      brazier.position.set(x, heightAt(x, 2.9), 2.9);
      add(brazier);
    }
    add(
      castShafts(
        [-0.5, 0.5].map((x) => ({ from: new Vector3(x * 0.6, 5, -0.4), to: new Vector3(x, 0, 0.2), wide: 1.1 })),
        { color: "#ffd88a", power: 0.16 },
      ),
    );
    add(
      growMeadow(
        [0, 3],
        13,
        phone ? 9000 : 14000,
        { root: "#5f8a30", tip: "#a5c850", dry: "#dcc766", height: 0.17, shine: 0.7 },
        (x, z) => {
          const west = x + z * 0.12 + wobble(x, z) * 0.8;
          const built =
            Math.hypot(x, z) < 2.6 ||
            (z > 1 && Math.abs(x - lane(z)) < 0.62) ||
            Math.hypot(x - 4.4, z + 1.7) < 1.2 ||
            Math.hypot(x + 4.4, z + 1.9) < 1.2 ||
            (Math.abs(x) < 1.8 && z < 0 && z > -3.2);
          return built || west < -7.8 ? null : heightAt(x, z);
        },
        toSun,
      ),
    );
    add(
      floatMotes(new Vector3(0, 0, 1), new Vector3(9, 4, 8), 160, {
        color: "#ffd38a",
        power: 2,
        size: 0.05,
        rise: 0.05,
        flicker: 0.35,
      }),
    );
  },
};

const POSES = {
  desktop: { target: [0, -0.35, 0.4], distance: 11.4, tilt: 72, turn: 14, fov: 42 },
  phone: { target: [0, 0.1, 0], distance: 12.6, tilt: 72, turn: 10, fov: 48 },
} as const satisfies Record<string, Pose>;

export const foundingPlace = landPlace(FOUNDING_LAND, ({ phone }) => POSES[phone ? "phone" : "desktop"]);
