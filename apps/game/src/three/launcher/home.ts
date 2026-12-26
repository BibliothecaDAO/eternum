import { troopSkinFor, TroopType } from "@bibliothecadao/types";
import { CylinderGeometry, type Object3D, Vector3 } from "three";

import { SIDE_HEX } from "@/tokens";
import { finishedMesh } from "@/three/structures/procgen-finish";
import { createProcgenMasonryMaterial } from "@/three/structures/procgen-masonry-material";
import { combineParts } from "@/three/structures/realm-kit-primitives";

import { bySize } from "./by-size";
import type { Pose } from "./camera-pose";
import { lightFromTheFront } from "./front-light";
import { floatMotes, standBrazier } from "./dressing";
import { castGlow } from "./glow";
import type { Spot } from "./grounds";
import { HOME_ISLES } from "./home-isles";
import { landPlace } from "./land";
import { type LandSet, realmCastle, type Stage, type Troop } from "./land-set";
import { fragmentSack, marketBarrel, marketCrate, marketStall } from "./market-stall";
import { openChest } from "./open-chest";
import type { PlaceFiles, PlaceScreen } from "./place";
import type { ThingName } from "./things";
import { wornCourt } from "./worn-court";

const { Knight, Archer, Paladin } = TroopType;
const MIDDLE = [0, 0] as const;
const CASTLE_ORDER = 10;
const TOWER_DESIGN = 124;
const FACES_THE_CAMERA = 0;
const SHOP_LAMP = { tint: "#ff9f45", power: 2.6, reach: 3 };
const SPIRE_FRONT = { from: [0.8, 3.4, 3.4], tint: "#ffe6d8", power: 26, reach: 9 } as const;
const TOWER_FRONT = { from: [0.8, 3.4, 3.4], tint: "#ffe2b8", power: 20, reach: 9 } as const;

const SIZES = {
  desktop: {
    pose: { target: [0, 0.9, -0.7], distance: 60, tilt: 56, turn: FACES_THE_CAMERA, fov: 16.6 },
    seenWhole: 1.6,
    castle: 2.3,
    spire: 1.85,
    tower: 1.2,
    troops: 2,
    court: 3.2,
    stands: { knight: [-1.25, 3.5], paladin: [-2.75, 1.9], archer: [1.75, 2.9] },
  },
  phone: {
    pose: { target: [0.1, 0.4, -0.5], distance: 70, tilt: 53, turn: FACES_THE_CAMERA, fov: 24 },
    seenWhole: 0.44,
    castle: 1.85,
    spire: 1.95,
    tower: 1.15,
    troops: 2.1,
    court: 2.75,
    stands: { knight: [-1, 3.5], paladin: [-2.2, 1.9], archer: [1.4, 2.9] },
  },
} as const satisfies Record<
  "desktop" | "phone",
  {
    pose: Pose;
    seenWhole: number;
    castle: number;
    spire: number;
    tower: number;
    troops: number;
    court: number;
    stands: Record<"knight" | "paladin" | "archer", Spot>;
  }
>;
type SizeName = keyof typeof SIZES;

const beside = ([x, z]: readonly [number, number, ...number[]], [right, near]: Spot): Spot => [x + right, z + near];

const soldier = (id: number, category: TroopType, at: Spot, yaw: number): Troop => ({
  id,
  category,
  hex: MIDDLE,
  nudge: at,
  yaw,
  color: SIDE_HEX.own,
  skin: troopSkinFor(category, 1),
});

const placedOn =
  (stage: Stage) =>
  (
    object: Object3D,
    [x, z]: Spot,
    { yaw = 0, scale, lift = 0, thing }: { yaw?: number; scale?: number; lift?: number; thing?: ThingName } = {},
  ) => {
    object.position.set(x, stage.heightAt(x, z) + lift, z);
    if (yaw !== 0) object.rotation.y = yaw;
    if (scale !== undefined) object.scale.setScalar(scale);
    stage.add(object, thing);
    return object;
  };

const shopIsle = (stage: Stage, shop: Spot): void => {
  const put = placedOn(stage);
  const at = (right: number, near: number) => beside(shop, [right, near]);
  const wares = [
    put(marketStall(2.9), at(0, -0.1), { yaw: 0.25, scale: 0.52, thing: "shop" }),
    put(marketBarrel(), at(-0.95, 0.4), { scale: 0.55, thing: "shop" }),
    put(marketBarrel(), at(-1.05, 0.75), { scale: 0.48, thing: "shop" }),
    put(marketCrate(), at(0.95, 0.35), { scale: 0.52, thing: "shop" }),
    put(fragmentSack(), at(0.6, 0.75), { scale: 0.45, thing: "shop" }),
    put(openChest(), at(0.15, 0.95), { yaw: 0.2, lift: 0.02, thing: "shop" }),
  ];
  const [lampX, lampZ] = at(0.05, 0.5);
  lightFromTheFront(wares, new Vector3(lampX, stage.heightAt(lampX, lampZ) + 0.85, lampZ), SHOP_LAMP);
  put(castGlow("#ff9d3a", 1.7, 0.22), at(0.1, 0.8), { lift: 0.12 });
  const [x, z] = at(0.15, 0.95);
  const gold = { color: "#ffd98a", power: 3.2, size: 0.06, rise: 0.3, flicker: 0.7 };
  stage.add(floatMotes(new Vector3(x, 1.1, z), new Vector3(1, 1.3, 0.7), 26, gold));
};

const spireIsle = (stage: Stage, spire: Spot): void => {
  const put = placedOn(stage);
  put(castGlow("#a45cff", 3.4, 0.3), beside(spire, [0, 0.5]), { lift: 0.1 });
  const violet = { color: "#b98bff", power: 2, size: 0.07, rise: 0.12, flicker: 0.4 };
  stage.add(floatMotes(new Vector3(spire[0], 2, spire[1]), new Vector3(4, 5, 4), 60, violet));
};

const towerIsle = (stage: Stage, tower: Spot): void => {
  const put = placedOn(stage);
  const geometry = new CylinderGeometry(1.5, 1.5, 0.3, 6).rotateY(Math.PI / 6).toNonIndexed();
  const foot = combineParts([{ geometry, color: "#d9d4dd" }]);
  put(finishedMesh(foot, createProcgenMasonryMaterial(), "tower foot"), tower, { lift: -0.05, thing: "season" });
};

const castleIsle = (stage: Stage, castle: Spot, reach: number): void => {
  const put = placedOn(stage);
  stage.add(wornCourt({ at: beside(castle, [0, 2.7]), reach, heightAt: stage.heightAt }));
  for (const side of [-1.35, 1.35]) put(standBrazier(0.75), beside(castle, [side, 0.3]));
};

const spotOf = ([x, z]: readonly [number, number, number]): Spot => [x, z];

export const homeLand = (name: SizeName): LandSet => {
  const { castle: size, spire: spireSize, tower, troops, court, stands } = SIZES[name];
  const isles = HOME_ISLES[name];
  const castle = spotOf(isles.castle);
  const [spire, shop, season] = [isles.spire, isles.shop, isles.season].map(spotOf) as [Spot, Spot, Spot];
  return {
    ground: `home-${name}`,
    mood: name === "phone" ? "harbour-phone" : "harbour",
    open: () => 0.8,
    pieces: [
      {
        path: realmCastle("home"),
        hex: MIDDLE,
        nudge: beside(castle, [0, -2.1]),
        scale: size,
        order: CASTLE_ORDER,
        thing: "castle",
      },
    ],
    troops: [
      soldier(1, Knight, beside(castle, stands.knight), 0.12),
      soldier(2, Paladin, beside(castle, stands.paladin), 0.3),
      soldier(3, Archer, beside(castle, stands.archer), -0.3),
    ],
    troopScale: troops,
    towers: [
      {
        hex: MIDDLE,
        nudge: season,
        progress: 100,
        scale: tower,
        design: TOWER_DESIGN,
        thing: "season",
        front: TOWER_FRONT,
      },
    ],
    spires: [
      {
        hex: MIDDLE,
        nudge: spire,
        layer: "surface",
        scale: spireSize,
        bareGround: true,
        thing: "spire",
        front: SPIRE_FRONT,
      },
    ],
    async dress(stage) {
      castleIsle(stage, castle, court);
      await stage.breathe();
      shopIsle(stage, shop);
      spireIsle(stage, spire);
      towerIsle(stage, season);
    },
  };
};

const wideEnough = ({ fov, ...pose }: Pose, seenWhole: number, { width, height }: PlaceScreen): Pose => {
  const widen = Math.max(1, (seenWhole * height) / width);
  return { ...pose, fov: (Math.atan(Math.tan((fov * Math.PI) / 360) * widen) * 360) / Math.PI };
};

const OPENING_SECONDS = 1.6;

const homeOf = (name: SizeName): PlaceFiles => {
  const { pose, seenWhole } = SIZES[name];
  const stand = (screen: PlaceScreen) => wideEnough(pose, seenWhole, screen);
  return landPlace(homeLand(name), stand, {
    opening: (screen) => ({ pose: stand(screen), seconds: OPENING_SECONDS }),
  });
};

export const homePlace: PlaceFiles = { ...bySize(homeOf("phone"), homeOf("desktop")), staysOnAPhone: "always" };
