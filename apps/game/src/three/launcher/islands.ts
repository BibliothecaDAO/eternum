import { BiomeType, TroopType } from "@bibliothecadao/types";
import {
  AdditiveBlending,
  BufferGeometry,
  CatmullRomCurve3,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  Vector3,
} from "three";
import { color, mx_noise_float, smoothstep, time, uv, vec3 } from "three/tsl";
import { MeshBasicNodeMaterial } from "three/webgpu";

import { modelPath } from "@/three/utils/model-url";
import { SIDE_HEX } from "@/tokens";

import { bySize } from "./by-size";
import { floatMotes, rollMist } from "./dressing";
import { type Island, ISLAND_POSES, ISLAND_PORTS, islandSignAt, type Port } from "./island-ports";
import { landPlace } from "./land";
import { type LandSet, type Piece, realmBuilding, realmCastle, realmSupport, type Spot, wobble } from "./land-set";
import { buildPier, hangLantern } from "./pier";
import { type Place, type PlaceFiles, type PlaceScreen, wholeScreenOf } from "./place";

const { Knight, Archer, Paladin } = TroopType;

const outOf = (x: number, z: number, { at, size }: Port) =>
  Math.hypot(x - at[0], z - at[1]) + wobble(x, z) * 0.45 - size;
const put = (path: string, nudge: Spot, yaw = 0, scale = 1): Piece => ({ path, hex: [0, 0], nudge, yaw, scale });
const house = (...at: Parameters<typeof put>): Piece => ({ ...put(...at), building: true });

export const lightWake = (start: Spot, end: Spot) => {
  const way = new CatmullRomCurve3([
    new Vector3(start[0], 0, start[1]),
    new Vector3(start[0] + (end[0] - start[0]) * 0.2 + 0.9, 0, start[1] + (end[1] - start[1]) * 0.45),
    new Vector3(end[0], 0, end[1]),
  ]);
  const points = way.getSpacedPoints(60);
  const spots: number[] = [];
  const shares: number[] = [];
  const index: number[] = [];
  points.forEach((point, step) => {
    const along = way.getTangentAt(step / 60);
    const across = new Vector3(-along.z, 0, along.x).multiplyScalar(0.42 - (step / 60) * 0.2);
    for (const side of [-1, 1]) {
      spots.push(point.x + across.x * side, 0.16, point.z + across.z * side);
      shares.push((side + 1) / 2, step / 60);
    }
    if (step) index.push(step * 2 - 2, step * 2 - 1, step * 2, step * 2 - 1, step * 2 + 1, step * 2);
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(spots, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(shares, 2));
  geometry.setIndex(index);
  const material = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    fog: false,
  });
  const across = uv().x.sub(0.5).abs().mul(2);
  const lines = smoothstep(0.35, 0, across.sub(0.7).abs()).add(smoothstep(0.5, 0, across).mul(0.7));
  const broken = mx_noise_float(vec3(uv().x.mul(3), uv().y.mul(16).sub(time.mul(0.9)), time.mul(0.2)))
    .mul(0.6)
    .add(0.65);
  const ends = smoothstep(0, 0.12, uv().y).mul(smoothstep(1, 0.86, uv().y));
  material.colorNode = color("#ffc865").mul(1.5);
  material.opacityNode = lines.mul(broken.clamp(0, 1)).mul(ends).mul(0.55);
  const wake = new Mesh(geometry, material);
  wake.renderOrder = 8;
  return wake;
};

const islandsLand = (phone: boolean): LandSet => {
  const ports = ISLAND_PORTS[phone ? "phone" : "desktop"];
  const on = (island: Island, x: number, z: number): Spot => [ports[island].at[0] + x, ports[island].at[1] + z];
  const troop = (id: number, category: TroopType, nudge: Spot, yaw: number, color: string) => ({
    id,
    category,
    nudge,
    yaw,
    color,
    hex: [0, 0] as const,
  });
  return {
    key: "launcher-islands",
    mood: "evening",
    heart: [0, -20],
    bounds: { col: [-60, 60], row: [-48, 20] },
    biomeAt(x, z) {
      const frontier = outOf(x, z, ports.frontier);
      const blitz = outOf(x, z, ports.blitz);
      const eternum = outOf(x, z, ports.eternum);
      if (frontier < 0)
        return frontier > -0.9
          ? BiomeType.Beach
          : z < ports.frontier.at[1] - 1.2
            ? BiomeType.Snow
            : x < ports.frontier.at[0] + 0.6
              ? BiomeType.Taiga
              : BiomeType.Grassland;
      if (blitz < 0)
        return blitz > -0.9 ? BiomeType.Beach : blitz < -2.5 ? BiomeType.Scorched : BiomeType.TemperateDesert;
      if (eternum < 0) return eternum > -1 ? BiomeType.Beach : BiomeType.TemperateDeciduousForest;
      return Math.min(frontier, blitz, eternum) < 2.4 ? BiomeType.Ocean : BiomeType.DeepOcean;
    },
    clear: (x, z) => outOf(x, z, ports.blitz) < 0,
    pieces: [
      put(realmCastle(1), on("frontier", 1.7, 2.1), 0.15, 1.15),
      house(realmBuilding("farm", 3), on("frontier", 3.6, 0.9), -0.2),
      house(realmSupport("scouts-lodge"), on("frontier", 0.1, 3.5), 0.2),
      { ...put(realmCastle(2), on("blitz", -2.9, 2.1), 0.3, 0.95), order: 1 },
      { ...put(realmCastle(2), on("blitz", 2.9, 1.9), -0.3, 0.95), order: 9 },
      { ...put(realmCastle(1), on("blitz", -2.6, -2), 0.3, 0.9), order: 12 },
      { ...put(realmCastle(1), on("blitz", 2.6, -2.2), -0.3, 0.9), order: 14 },
      put(realmCastle(3), on("eternum", 0, 0), 0, 2.6),
      put(modelPath("units/ship.glb"), phone ? [5.2, 12.4] : [-8.4, 8], 2.2, phone ? 1.6 : 2),
      put(modelPath("units/ship.glb"), phone ? [-5, -10] : [2.2, -13], 2.5, 1.1),
      put(modelPath("units/ship.glb"), [9, -19], 1.9, 1.1),
    ],
    troops: [
      troop(1, Knight, on("blitz", -1.5, 2.6), 1.2, SIDE_HEX.own),
      troop(2, Archer, on("blitz", -1.9, 3.3), 1.2, SIDE_HEX.own),
      troop(10, Knight, on("blitz", 1.2, 2.7), -1.2, SIDE_HEX.enemy),
      troop(11, Paladin, on("blitz", 1.8, 3.3), -1.2, SIDE_HEX.enemy),
    ],
    beasts: [{ species: "wyvern", hex: [0, 0], nudge: on("frontier", -2.4, 1.2), yaw: 0.5, scale: 1.25 }],
    towers: [{ hex: [0, 0], nudge: on("blitz", 0, -0.4), progress: 100, scale: phone ? 1 : 1.25 }],
    spires: [
      {
        hex: [0, 0],
        nudge: on("frontier", phone ? -2.2 : -0.6, phone ? -1.8 : -2.6),
        layer: "veil",
        scale: phone ? 1.05 : 1.3,
      },
    ],
    async dress({ add }) {
      const pier = buildPier(7, 1.9);
      pier.position.set(phone ? -2.2 : -3.6, 0, phone ? 19 : 13.8);
      add(pier);
      for (const [x, z, yaw] of [
        ...(phone
          ? ([[-1.2, 13.6, Math.PI]] as const)
          : ([
              [-2.6, 8.4, Math.PI],
              [-4.6, 9.4, 0],
            ] as const)),
      ] as const) {
        const lantern = hangLantern(0.9);
        lantern.position.set(x, 0.4, z);
        lantern.rotation.y = yaw;
        add(lantern);
      }
      add(
        rollMist(
          [
            { at: new Vector3(ports.frontier.at[0] - 3, 1, ports.frontier.at[1] - 5), wide: 14, tall: 3.4 },
            { at: new Vector3(ports.frontier.at[0] + 3, 0.7, ports.frontier.at[1] - 5.6), wide: 12, tall: 3 },
            { at: new Vector3(ports.frontier.at[0], 2.4, ports.frontier.at[1] - 7), wide: 13, tall: 5 },
          ],
          { color: "#8d5ad6", power: 0.55 },
        ),
      );
      add(
        lightWake(
          [pier.position.x, pier.position.z - 7],
          [ports.frontier.at[0], ports.frontier.at[1] + ports.frontier.size - 0.4],
        ),
      );
      add(
        rollMist(
          [
            { at: new Vector3(-8, 1, -24), wide: 34, tall: 5 },
            { at: new Vector3(12, 1, -26), wide: 34, tall: 6 },
            { at: new Vector3(0, 0.4, -20), wide: 40, tall: 3 },
          ],
          { color: "#f1c9a8", power: 0.5 },
        ),
      );
      add(
        floatMotes(new Vector3(ports.blitz.at[0], 0.2, ports.blitz.at[1]), new Vector3(7, 6, 6), 90, {
          color: "#ff7a2c",
          power: 3.5,
          size: 0.09,
          rise: 0.16,
          flicker: 0.4,
        }),
      );
      add(
        floatMotes(new Vector3(ports.frontier.at[0], 0.2, ports.frontier.at[1] - 1.5), new Vector3(8, 6, 6), 80, {
          color: "#b98cff",
          power: 3,
          size: 0.08,
          rise: 0.07,
          flicker: 0.4,
        }),
      );
    },
  };
};

const islandsAt = (phone: boolean): PlaceFiles => {
  const rest = ISLAND_POSES[phone ? "phone" : "desktop"];
  const [x, z] = ISLAND_PORTS[phone ? "phone" : "desktop"].frontier.at;
  return landPlace(islandsLand(phone), () => rest, {
    arriveFrom: () => ({ pose: { ...rest, distance: rest.distance * 1.7, tilt: 66 }, seconds: 1.8 }),
    leaveTo: () => ({ pose: { ...rest, target: [x + 0.9, 1, z + 0.4], distance: rest.distance * 0.45 }, seconds: 1 }),
  });
};

export interface IslandsPlace extends Place {
  signAt(island: Island, screen: PlaceScreen): ReturnType<typeof islandSignAt>;
}

export const withSigns = (land: PlaceFiles): PlaceFiles<IslandsPlace> => ({
  load: land.load,
  forget: land.forget,
  build: async (building) => {
    const { phone } = building.screen();
    const built = await land.build(building);
    return Object.assign(built, {
      signAt: (island: Island, screen: PlaceScreen) => {
        const [x, y] = islandSignAt(island, { ...wholeScreenOf(screen), phone });
        return [x, y - (screen.headInset ?? 0)] as const;
      },
    });
  },
});

export const islandsPlace = withSigns(bySize(islandsAt(true), islandsAt(false)));
