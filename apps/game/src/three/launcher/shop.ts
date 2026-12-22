import { BiomeType } from "@bibliothecadao/types";
import { CylinderGeometry, Group, Mesh, MeshStandardMaterial, PointLight, TorusGeometry, Vector3 } from "three";

import type { Pose } from "./camera-walk";
import { floatMotes, rollMist } from "./dressing";
import { landPlace } from "./land";
import { type LandSet, type Piece, realmCastle, realmSupport, wobble } from "./land-set";
import { buildPier, hangLantern } from "./pier";
import type { PlaceFiles } from "./place";
import { bySize } from "./by-size";

const put = (path: string, x: number, z: number, yaw = 0, scale = 1, lift = 0): Piece => ({
  path,
  hex: [0, 0],
  nudge: [x, z],
  yaw,
  scale,
  lift,
});
const house = (...at: Parameters<typeof put>): Piece => ({ ...put(...at), building: true });
const DECK = 0.46;
const ROPE = new MeshStandardMaterial({ color: "#b89660", roughness: 1 });
const OAK = new MeshStandardMaterial({ color: "#6d4526", roughness: 0.85, flatShading: true });
const IRON = new MeshStandardMaterial({ color: "#3d3a40", roughness: 0.45, metalness: 0.7, flatShading: true });

const coilRope = (size: number) => {
  const coil = new Group();
  for (const [wide, y] of [
    [0.34, 0.06],
    [0.33, 0.17],
    [0.3, 0.28],
  ] as const) {
    const turn = new Mesh(new TorusGeometry(wide, 0.065, 7, 18), ROPE);
    turn.rotation.x = Math.PI / 2;
    turn.position.y = y;
    turn.castShadow = turn.receiveShadow = true;
    coil.add(turn);
  }
  coil.scale.setScalar(size);
  return coil;
};
const rollBarrel = (size: number) => {
  const barrel = new Group();
  for (const [top, foot, y] of [
    [0.36, 0.3, 0.2],
    [0.36, 0.36, 0.45],
    [0.3, 0.36, 0.7],
  ] as const) {
    const part = new Mesh(new CylinderGeometry(top, foot, 0.28, 12), OAK);
    part.position.y = y;
    barrel.add(part);
  }
  for (const y of [0.14, 0.32, 0.58, 0.76]) {
    const hoop = new Mesh(
      new CylinderGeometry(y > 0.2 && y < 0.7 ? 0.375 : 0.335, y > 0.2 && y < 0.7 ? 0.375 : 0.335, 0.05, 12),
      IRON,
    );
    hoop.position.y = y;
    barrel.add(hoop);
  }
  barrel.traverse((part) => (part.castShadow = part.receiveShadow = true));
  barrel.scale.setScalar(size);
  return barrel;
};
const shore = (x: number, z: number) => 19 + Math.sin(x * 0.2) * 3 + wobble(x, z) * 0.6 + z;

const merchantLand = (phone: boolean): LandSet => ({
  key: "launcher-shop",
  mood: "blue",
  heart: [0, -10],
  bounds: { col: [-26, 26], row: [-36, 14] },
  biomeAt(x, z) {
    const land = shore(x, z);
    if (land < 0) return land > -1.6 ? BiomeType.Beach : BiomeType.TemperateDeciduousForest;
    return land < 3 ? BiomeType.Ocean : BiomeType.DeepOcean;
  },
  pieces: [
    put("/models/units/ship.glb", phone ? 0.4 : -1.6, -8, 2.75, 4.6, -0.75),
    put("/models/units/ship.glb", 9, -12, 2.6, 1.8, -0.3),
    put(realmCastle(2), -8, -24, 0.2, 2),
    house(realmSupport("storehouse-2"), -3.4, -23.4, 0.1, 1.6),
    put(realmCastle(1), 10, -25, -0.2, 1.8),
    put("procedural:reward-tile:chest", phone ? 0.1 : -0.9, 1.7, 0.15, 1.15, DECK + 0.02),
  ],
  troops: [],
  towers: [],
  spires: [],
  async dress({ add }) {
    const long = buildPier(9, 2.4);
    long.rotation.y = Math.PI / 2;
    long.scale.set(1.5, 1, 1.5);
    long.position.set(6.6, 0, 1.1);
    add(long);
    const near = buildPier(6, 2.2);
    near.position.set(phone ? 0 : -1, 0, 8.1);
    add(near);
    const goods: [Group, number, number, number][] = [
      [rollBarrel(1.15), -2.75, 0.45, 0.2],
      [rollBarrel(1), -2.55, 0.6, 0.6],
      [rollBarrel(1.1), -2.1, 1.1, 0.4],
      [rollBarrel(1.15), -3.2, 1.2, 0],
      [coilRope(0.95), -2.75, 1.9, 0],
      [rollBarrel(1.1), 1.35, 0.5, 0.4],
      [rollBarrel(1.1), 2.1, 0.55, 0.9],
      [coilRope(0.9), 1.5, 1.5, 0.3],
    ];
    goods.forEach(([piece, x, z, yaw], index) => {
      piece.position.set((phone ? x * 0.72 : x - 1) + 0.1, DECK + (index === 1 ? 0.95 : 0), z);
      piece.rotation.y = yaw;
      add(piece);
    });
    for (const [x, z, yaw] of [
      [-2.4, 2.4, 0],
      [-4.6, 0.2, 0],
      [4.4, 0.2, Math.PI],
    ] as const) {
      const lantern = hangLantern(1.5);
      const at = phone ? x * 0.8 : x - 1;
      lantern.position.set(at, DECK - 0.05, z);
      lantern.rotation.y = yaw;
      add(lantern);
      const light = new PointLight("#ff9c48", 14, 8, 1.7);
      light.position.set(at + (yaw ? -0.5 : 0.5), 2.4, z + 0.4);
      add(light);
    }
    const sails = new PointLight("#ffb070", 46, 13, 1.5);
    sails.position.set(phone ? 0.5 : -1, 4, -2.6);
    add(sails);
    const heart = new PointLight("#ffcf73", 5, 5, 1.6);
    heart.position.set(phone ? 0.1 : -1, 1.6, 2.7);
    add(heart);
    add(
      floatMotes(new Vector3(phone ? 0.1 : -1, 0.9, 2.1), new Vector3(1.5, 2.6, 1), 60, {
        color: "#ffd98c",
        power: 4,
        size: 0.06,
        rise: 0.16,
        flicker: 0.5,
      }),
    );
    add(
      floatMotes(new Vector3(0, 0.3, 0), new Vector3(14, 5, 8), 70, {
        color: "#ffbd6b",
        power: 2.4,
        size: 0.05,
        rise: 0.03,
        flicker: 0.6,
      }),
    );
    add(
      rollMist(
        [
          { at: new Vector3(-6, 0.8, -16), wide: 26, tall: 3.4 },
          { at: new Vector3(8, 0.8, -15), wide: 24, tall: 3 },
        ],
        { color: "#8fa0dc", power: 0.42 },
      ),
    );
  },
});

const SHOP_POSES = {
  desktop: { target: [2.4, 1.5, 0], distance: 10.5, tilt: 80, turn: 6, fov: 44 },
  phone: { target: [0.1, 0.2, 0], distance: 12.5, tilt: 79, turn: 4, fov: 52 },
} as const satisfies Record<string, Pose>;

export const shopPlace: PlaceFiles = bySize(
  landPlace(merchantLand(true), () => SHOP_POSES.phone),
  landPlace(merchantLand(false), () => SHOP_POSES.desktop),
);
