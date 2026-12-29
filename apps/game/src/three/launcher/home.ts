import { CylinderGeometry, Group, type Object3D, Vector3 } from "three";

import { holdTroopModel } from "@/three/characters/clip-troops/clip-troop-actor";
import { CLIP_TROOP_MODELS } from "@/three/characters/clip-troops/clip-troop-models";
import { finishedMesh } from "@/three/structures/procgen-finish";
import { createProcgenMasonryMaterial } from "@/three/structures/procgen-masonry-material";
import { combineParts } from "@/three/structures/realm-kit-primitives";

import { bySize } from "./by-size";
import type { StopView } from "./camera-flight";
import { type Pose, wideEnough } from "./camera-pose";
import { lightFromTheFront } from "./front-light";
import { floatMotes, standBrazier } from "./dressing";
import { castGlow } from "./glow";
import type { Spot } from "./grounds";
import { type GreatHall, greatHall, type HallGate } from "./hall";
import { beside, HOME_ISLES, SPIRE_STOP, spotOf, TOWER_DESIGN } from "./home-isles";
import { landPlace } from "./land";
import type { LandSet, Stage } from "./land-set";
import { fragmentSack, marketBarrel, marketCrate, marketStall } from "./market-stall";
import { openChest } from "./open-chest";
import type { PlaceFiles, PlaceScreen } from "./place";
import { beforeTheStall } from "./shop";
import { type HomePlace, standWardrobe } from "./skins";
import { type SeasonPlace, seasonStop } from "./season";
import type { ThingName } from "./things";
import { wardrobeStand } from "./wardrobe-stand";
import { wornCourt } from "./worn-court";

const MIDDLE = [0, 0] as const;
const BRAZIERS_CLEAR_OF_THE_FLAG = 0.9;
const FACES_THE_CAMERA = 0;
const SHOP_LAMP = { tint: "#ff9f45", power: 2.6, reach: 3 };
const SPIRE_FRONT = { from: [0.8, 3.4, 3.4], tint: "#ffe6d8", power: 26, reach: 9 } as const;
const TOWER_FRONT = { from: [0.8, 3.4, 3.4], tint: "#ffe2b8", power: 20, reach: 9 } as const;

const SIZES = {
  desktop: {
    pose: { target: [0, 0.9, -0.7], distance: 60, tilt: 56, turn: FACES_THE_CAMERA, fov: 16.6 },
    seenWhole: 1.6,
    spire: 1.85,
    tower: 1.2,
    court: 3.2,
  },
  phone: {
    pose: { target: [0.1, 0.4, -0.5], distance: 70, tilt: 53, turn: FACES_THE_CAMERA, fov: 24 },
    seenWhole: 0.44,
    spire: 1.95,
    tower: 1.15,
    court: 2.75,
  },
} as const satisfies Record<
  "desktop" | "phone",
  {
    pose: Pose;
    seenWhole: number;
    spire: number;
    tower: number;
    court: number;
  }
>;
type SizeName = keyof typeof SIZES;

const CASTLE_GATE: Record<SizeName, HallGate> = {
  desktop: {
    before: { target: [0.3, 0.9, 0.6], distance: 9, tilt: 76, turn: FACES_THE_CAMERA, fov: 30 },
    threshold: { target: [0.3, 0.3, 0.6], distance: 0.9, tilt: 88, turn: FACES_THE_CAMERA, fov: 34 },
  },
  phone: {
    before: { target: [0, 0.8, 1.2], distance: 9, tilt: 74, turn: FACES_THE_CAMERA, fov: 40 },
    threshold: { target: [0, 0.3, 1.2], distance: 0.9, tilt: 88, turn: FACES_THE_CAMERA, fov: 40 },
  },
};

const INTO_THE_SPIRE: Record<SizeName, StopView> = {
  desktop: {
    arriving: [
      { pose: { target: [0.2, 2.3, 1], distance: 9.5, tilt: 87, turn: -14, fov: 40 }, seconds: 0.8 },
      { pose: { target: [-7.4, 1.15, -5.6], distance: 5.4, tilt: 80, turn: 24, fov: 40 }, seconds: 0.5 },
    ],
    rest: { target: [-7.4, 1.15, -5.6], distance: 0.7, tilt: 80, turn: 24, fov: 40 },
  },
  phone: {
    arriving: [
      { pose: { target: [0.1, 2.5, 2], distance: 9, tilt: 86, turn: -10, fov: 56 }, seconds: 0.8 },
      { pose: { target: [-3.5, 1.35, -7.9], distance: 6.4, tilt: 80, turn: 11, fov: 54 }, seconds: 0.5 },
    ],
    rest: { target: [-3.5, 1.35, -7.9], distance: 0.8, tilt: 80, turn: 11, fov: 54 },
  },
};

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
  const barrel = marketBarrel();
  const wares = [
    put(marketStall(2.9), at(0, -0.1), { yaw: 0.25, scale: 0.52, thing: "shop" }),
    put(barrel.clone(), at(-0.95, 0.4), { scale: 0.55, thing: "shop" }),
    put(barrel, at(-1.05, 0.75), { scale: 0.48, thing: "shop" }),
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

const castleIsle = (stage: Stage, castle: Spot, name: SizeName): void => {
  const { size } = wardrobeStand(name).castleStand;
  const { court: reach } = SIZES[name];
  const put = placedOn(stage);
  stage.add(
    wornCourt({ at: beside(castle, [0, 2.7]), reach, heightAt: stage.heightAt, distanceToSea: stage.distanceToSea }),
  );
  const fire = standBrazier(0.75);
  const offset = size * BRAZIERS_CLEAR_OF_THE_FLAG;
  put(fire.clone(), beside(castle, [-offset, -0.2]));
  put(fire, beside(castle, [offset, -0.2]));
};

interface HomeStands {
  castle: Group;
  soldiers: Group;
  heightAt: (x: number, z: number) => number;
  skins: (screen: PlaceScreen) => Pose;
}

const emptyStands = (name: SizeName): HomeStands => ({
  castle: new Group(),
  soldiers: new Group(),
  heightAt: () => 0,
  skins: homeStand(name),
});

const homeLand = (
  name: SizeName,
  hall: GreatHall,
  stands: () => HomeStands,
  seasonsStop: () => ReturnType<typeof seasonStop>["stop"],
): LandSet => {
  const { spire: spireSize, tower } = SIZES[name];
  const isles = HOME_ISLES[name];
  const castle = spotOf(isles.castle);
  const [spire, shop, season] = [isles.spire, isles.shop, isles.season].map(spotOf) as [Spot, Spot, Spot];
  return {
    ground: `home-${name}`,
    mood: name === "phone" ? "harbour-phone" : "harbour",
    stops: {
      shop: { view: (screen) => ({ rest: beforeTheStall(screen) }) },
      skins: { view: (screen) => ({ rest: stands().skins(screen) }) },
      hall: hall.stop,
      [SPIRE_STOP]: { view: () => INTO_THE_SPIRE[name] },
      season: { view: (screen) => seasonsStop().view(screen), dress: (stage) => seasonsStop().dress(stage) },
    },
    light: hall.light,
    open: () => 0.8,
    pieces: [],
    troops: [],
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
      stands().heightAt = stage.heightAt;
      stage.add(stands().castle, "castle");
      stage.add(stands().soldiers);
      castleIsle(stage, castle, name);
      await stage.breathe();
      shopIsle(stage, shop);
      spireIsle(stage, spire);
      towerIsle(stage, season);
    },
  };
};

const homeStand =
  (name: SizeName) =>
  (screen: PlaceScreen): Pose =>
    wideEnough(SIZES[name].pose, SIZES[name].seenWhole, screen);

export interface HomeWithHall extends HomePlace {
  hall: GreatHall;
}

const homeOf = (name: SizeName): PlaceFiles<HomeWithHall & SeasonPlace> => {
  let stands = emptyStands(name);
  let season = seasonStop(name);
  const hall = greatHall(name === "phone", CASTLE_GATE[name]);
  const files = landPlace(
    homeLand(
      name,
      hall,
      () => stands,
      () => season.stop,
    ),
    homeStand(name),
  );
  const wardrobe = wardrobeStand(name);
  let models: ReturnType<typeof holdTroopModel>[] = [];
  const release = () => {
    for (const model of models) model.release();
    models = [];
  };
  return {
    load: async () => {
      if (!models.length) models = wardrobe.soldierStands.map(({ troop }) => holdTroopModel(CLIP_TROOP_MODELS[troop]));
      try {
        await Promise.all([files.load(), ...models.map((model) => model.asset)]);
      } catch (error) {
        release();
        throw error;
      }
    },
    forget: () => {
      release();
      files.forget();
    },
    build: async (building) => {
      stands = emptyStands(name);
      season = seasonStop(name);
      const [standsHere, seasonHere] = [stands, season];
      try {
        const place = await files.build(building);
        const home = await standWardrobe(place, building, { ...wardrobe, ...standsHere });
        standsHere.skins = home.skinsPose;
        await home.wear(null);
        return { ...seasonHere.standIn(home), hall };
      } finally {
        release();
      }
    },
  };
};

export const homePlace = {
  ...bySize(homeOf("phone"), homeOf("desktop")),
  staysOnAPhone: "always",
} as PlaceFiles<HomeWithHall & SeasonPlace>;
