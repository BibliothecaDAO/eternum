import { donkeyBust, GATE_QUEUE } from "./pack-donkeys";
import {
  BoxGeometry,
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
  OctahedronGeometry,
  TorusGeometry,
  Vector3,
} from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import {
  addChimneySmoke,
  addCornerFieldstones,
  addFlutteringPennant,
  addLevelNumeral,
  addMotionPiece,
  addTrainingDummy,
  addWeaponRack,
  addWoodBarrel,
  type AnimatedKitPart,
  type AnimatedKitParts,
  assembleAnimatedSupportBuildingGltf,
  clothMotion,
  wheatMotion,
} from "./building-motion-material";
import { beamBetween, cutStoneBlock, extrudedGable, piece } from "./realm-kit-primitives";

type RealmSupportKitId =
  | "storeroom"
  | "storehouse-2"
  | "storehouse-3"
  | "rations-depot"
  | "archer-range"
  | "supply-yard"
  | "scouts-lodge"
  | "camp"
  | "labor-store"
  | "wheat-store"
  | "troop-store"
  | "donkey-stable"
  | "armory"
  | "tavern";

const REALM_SUPPORT_KIT_PREFIX = "procedural:realm-support:";

export const REALM_SUPPORT_PATHS = {
  storeroom: `${REALM_SUPPORT_KIT_PREFIX}storeroom`,
  "storehouse-2": `${REALM_SUPPORT_KIT_PREFIX}storehouse-2`,
  "storehouse-3": `${REALM_SUPPORT_KIT_PREFIX}storehouse-3`,
  "rations-depot": `${REALM_SUPPORT_KIT_PREFIX}rations-depot`,
  "archer-range": `${REALM_SUPPORT_KIT_PREFIX}archer-range`,
  "supply-yard": `${REALM_SUPPORT_KIT_PREFIX}supply-yard`,
  "scouts-lodge": `${REALM_SUPPORT_KIT_PREFIX}scouts-lodge`,
  "donkey-stable": `${REALM_SUPPORT_KIT_PREFIX}donkey-stable`,
  armory: `${REALM_SUPPORT_KIT_PREFIX}armory`,
  tavern: `${REALM_SUPPORT_KIT_PREFIX}tavern`,
  camp: `${REALM_SUPPORT_KIT_PREFIX}camp`,
  "labor-store": `${REALM_SUPPORT_KIT_PREFIX}labor-store`,
  "wheat-store": `${REALM_SUPPORT_KIT_PREFIX}wheat-store`,
  "troop-store": `${REALM_SUPPORT_KIT_PREFIX}troop-store`,
} as const satisfies Record<RealmSupportKitId, string>;

const PALETTE = {
  stone: "#cfc6b4",
  stoneLight: "#e5decb",
  stoneShade: "#a59b87",
  rubbleDark: "#655f53",
  plaster: "#e6dac2",
  plasterShade: "#d1c1a3",
  timber: "#664329",
  timberDark: "#452c1a",
  timberLight: "#8a5f3b",
  slate: "#40556b",
  slateShade: "#2e4052",
  slateLight: "#587089",
  terracotta: "#bc6236",
  terracottaShade: "#974b26",
  terracottaBright: "#d17647",
  canvas: "#efe5cf",
  canvasShade: "#d7c8a9",
  crimson: "#a63a32",
  crimsonDark: "#7d2822",
  forest: "#356644",
  forestDark: "#244a30",
  gold: "#d4a644",
  goldBright: "#e8be5a",
  silver: "#d8e0e8",
  iron: "#3d3f42",
  copper: "#b96d3b",
  crate: "#9c7246",
  crateDark: "#785330",
  sack: "#d4c39c",
  hearthDark: "#241914",
  straw: "#e0bb62",
  strawShade: "#bf9243",
  strawLight: "#efd283",
  grain: "#f0b93a",
  ember: "#ff9a36",
  amberGlow: "#ffc65c",
  lanternGlow: "#ffe296",
  targetWhite: "#f2ede2",
  targetRed: "#c23b32",
} as const;

const BUILDERS = {
  "donkey-stable": buildDonkeyStable,
  armory: buildArmory,
  tavern: buildTavern,
  storeroom: buildStoreroom,
  "storehouse-2": buildStorehouseTier2,
  "storehouse-3": buildStorehouseTier3,
  "rations-depot": buildRationsDepot,
  "archer-range": buildArcherRange,
  "supply-yard": buildSupplyYard,
  "scouts-lodge": buildScoutsLodge,
  camp: buildConscriptionCamp,
  "labor-store": buildLaborStore,
  "wheat-store": buildWheatStore,
  "troop-store": buildTroopStore,
} as const satisfies Record<RealmSupportKitId, (parts: AnimatedKitParts) => void>;

function parseRealmSupportKitPath(path: string): RealmSupportKitId | null {
  if (!path.startsWith(REALM_SUPPORT_KIT_PREFIX)) return null;
  const id = path.slice(REALM_SUPPORT_KIT_PREFIX.length);
  return id in BUILDERS ? (id as RealmSupportKitId) : null;
}

const FRONT_FACING_IDS = new Set<RealmSupportKitId>([
  "storeroom",
  "storehouse-2",
  "storehouse-3",
  "rations-depot",
  "supply-yard",
  "scouts-lodge",
  "camp",
  "labor-store",
  "wheat-store",
  "troop-store",
  "donkey-stable",
  "armory",
  "tavern",
]);

function createRealmSupportKit(id: RealmSupportKitId): GLTF {
  const parts: AnimatedKitParts = { masonry: [], glow: [] };
  BUILDERS[id](parts);
  return assembleAnimatedSupportBuildingGltf(`realm-support-${id}`, parts, FRONT_FACING_IDS.has(id) ? Math.PI : 0);
}

export function isRealmSupportKitPath(path: string): boolean {
  return parseRealmSupportKitPath(path) !== null;
}

export function resolveProceduralRealmSupportKit(path: string): GLTF | null {
  const id = parseRealmSupportKitPath(path);
  return id ? createRealmSupportKit(id) : null;
}

function buildStoreroom(parts: AnimatedKitParts): void {
  addStoneHall(parts.masonry, {
    x: -0.06,
    y: 0,
    z: -0.1,
    width: 0.72,
    height: 0.36,
    depth: 0.54,
    wallColor: PALETTE.stone,
    quoinColor: PALETTE.stoneLight,
    roofColor: PALETTE.slate,
    roofShade: PALETTE.slateShade,
    roofHeight: 0.28,
    ridgeColor: PALETTE.timberDark,
  });
  addArchedDoor(parts.masonry, -0.06, 0, 0.175, 0.22, 0.24, PALETTE.timberDark, PALETTE.stoneLight);
  addHoistGantry(parts.masonry, -0.06, 0.54, 0.17, 0.24, true);
  addCrateStack(parts.masonry, 0.4, 0, 0.14);
  addGrainSack(parts.masonry, -0.34, 0, 0.28, 0.075);
  addGrainSack(parts.masonry, -0.22, 0, 0.32, 0.068);
  addWoodBarrel(parts.masonry, -0.44, 0.18, 0.062, 0.135);
  addWoodBarrel(parts.masonry, 0.22, 0.3, 0.058, 0.13);
  addLanternSconce(parts, 0.12, 0.26, 0.19);
  addCornerFieldstones(parts.masonry, 0, -0.02, 0.56, 0.48, 6);
}

function buildStorehouseTier2(parts: AnimatedKitParts): void {
  addStoneHall(parts.masonry, {
    x: -0.1,
    y: 0,
    z: -0.12,
    width: 0.78,
    height: 0.42,
    depth: 0.56,
    wallColor: PALETTE.stone,
    quoinColor: PALETTE.stoneLight,
    roofColor: PALETTE.slate,
    roofShade: PALETTE.slateShade,
    roofHeight: 0.31,
    ridgeColor: PALETTE.silver,
  });
  addStoneHall(parts.masonry, {
    x: 0.34,
    y: 0,
    z: 0.06,
    width: 0.36,
    height: 0.32,
    depth: 0.44,
    wallColor: PALETTE.plaster,
    quoinColor: PALETTE.timber,
    roofColor: PALETTE.slateLight,
    roofShade: PALETTE.slate,
    roofHeight: 0.22,
    ridgeColor: PALETTE.silver,
  });
  addArchedDoor(parts.masonry, -0.1, 0, 0.165, 0.24, 0.27, PALETTE.timberDark, PALETTE.silver);
  addHoistGantry(parts.masonry, -0.1, 0.64, 0.16, 0.28, true);
  addCrateStack(parts.masonry, -0.42, 0, 0.26);
  addGrainSack(parts.masonry, 0.06, 0, 0.34, 0.074);
  addWoodBarrel(parts.masonry, 0.18, 0.32, 0.064, 0.14);
  addWoodBarrel(parts.masonry, 0.3, 0.36, 0.06, 0.13);
  addTierBanner(parts.masonry, -0.1, 0.74, -0.12, 2, PALETTE.silver);
  addLanternSconce(parts, 0.09, 0.28, 0.18);
  addWindowGlow(parts, 0.34, 0.2, 0.285, 0.1, 0.1);
  addCornerFieldstones(parts.masonry, 0, -0.02, 0.6, 0.52, 6);
}

function buildStorehouseTier3(parts: AnimatedKitParts): void {
  addStoneHall(parts.masonry, {
    x: 0,
    y: 0,
    z: -0.14,
    width: 0.9,
    height: 0.46,
    depth: 0.56,
    wallColor: PALETTE.stoneLight,
    quoinColor: PALETTE.stoneShade,
    roofColor: PALETTE.slate,
    roofShade: PALETTE.slateShade,
    roofHeight: 0.3,
    ridgeColor: PALETTE.goldBright,
  });
  addStoneHall(parts.masonry, {
    x: -0.02,
    y: 0.46,
    z: -0.14,
    width: 0.48,
    height: 0.26,
    depth: 0.38,
    wallColor: PALETTE.plaster,
    quoinColor: PALETTE.gold,
    roofColor: PALETTE.slateShade,
    roofShade: PALETTE.slate,
    roofHeight: 0.22,
    ridgeColor: PALETTE.goldBright,
  });
  for (const side of [-0.46, 0.46]) {
    parts.masonry.push(piece(cutStoneBlock(0.11, 0.42, 0.14), PALETTE.stoneShade, side, 0.21, 0.14));
    parts.masonry.push(piece(cutStoneBlock(0.11, 0.42, 0.14), PALETTE.stoneShade, side, 0.21, -0.4));
  }
  addArchedDoor(parts.masonry, -0.22, 0, 0.145, 0.22, 0.28, PALETTE.timberDark, PALETTE.gold);
  addArchedDoor(parts.masonry, 0.22, 0, 0.145, 0.22, 0.28, PALETTE.timberDark, PALETTE.gold);
  addHoistGantry(parts.masonry, 0, 0.8, 0.06, 0.28, true);
  addCrateStack(parts.masonry, -0.44, 0, 0.28);
  addCrateStack(parts.masonry, 0.4, 0, 0.26);
  addGrainSack(parts.masonry, -0.1, 0, 0.34, 0.075);
  addWoodBarrel(parts.masonry, 0.04, 0.34, 0.066, 0.145);
  addTierBanner(parts.masonry, -0.02, 0.98, -0.14, 3, PALETTE.goldBright);
  addWindowGlow(parts, -0.14, 0.59, 0.056, 0.08, 0.1);
  addWindowGlow(parts, 0.1, 0.59, 0.056, 0.08, 0.1);
  addLanternSconce(parts, 0, 0.28, 0.16);
}

function buildRationsDepot(parts: AnimatedKitParts): void {
  addStoneHall(parts.masonry, {
    x: -0.04,
    y: 0,
    z: -0.12,
    width: 0.76,
    height: 0.35,
    depth: 0.48,
    wallColor: PALETTE.plaster,
    quoinColor: PALETTE.stoneShade,
    roofColor: PALETTE.terracotta,
    roofShade: PALETTE.terracottaShade,
    roofHeight: 0.28,
    ridgeColor: PALETTE.terracottaBright,
  });
  addArchedDoor(parts.masonry, -0.06, 0, 0.125, 0.2, 0.24, PALETTE.timberDark, PALETTE.stoneLight);
  addStripedAwning(parts.masonry, -0.04, 0.27, 0.24, 0.62, 0.23);
  addBakehouseOven(parts, 0.4, 0, -0.16);
  addWoodBarrel(parts.masonry, -0.34, 0.28, 0.066, 0.145);
  addWoodBarrel(parts.masonry, -0.2, 0.32, 0.062, 0.135);
  addGrainSack(parts.masonry, 0.14, 0, 0.3, 0.082);
  addGrainSack(parts.masonry, 0.27, 0, 0.25, 0.076);
  addGrainSack(parts.masonry, 0.21, 0.08, 0.28, 0.066);
  addAmphora(parts.masonry, -0.44, 0, 0.14);
  addAmphora(parts.masonry, 0.4, 0, 0.2);
  addWoodBarrel(parts.masonry, -0.3, -0.44, 0.058, 0.125);
  addGrainSack(parts.masonry, -0.14, 0, -0.43, 0.072);
  addWindowGlow(parts, -0.26, 0.2, 0.126, 0.09, 0.09);
  addWindowGlow(parts, -0.16, 0.21, -0.366, 0.1, 0.09);
  addCornerFieldstones(parts.masonry, 0, -0.04, 0.58, 0.5, 6);
}

function buildArcherRange(parts: AnimatedKitParts): void {
  for (const px of [-0.38, 0, 0.38]) {
    parts.masonry.push(piece(new BoxGeometry(0.052, 0.44, 0.052), PALETTE.timber, px, 0.22, -0.44));
    parts.masonry.push(piece(new BoxGeometry(0.052, 0.36, 0.052), PALETTE.timber, px, 0.18, -0.19));
  }
  const lowerRoof = new BoxGeometry(0.94, 0.036, 0.42);
  lowerRoof.rotateX(0.28);
  parts.masonry.push(piece(lowerRoof, PALETTE.slateShade, 0, 0.44, -0.32));
  const upperRoof = new BoxGeometry(0.92, 0.026, 0.26);
  upperRoof.rotateX(0.28);
  parts.masonry.push(piece(upperRoof, PALETTE.slate, 0, 0.475, -0.37));
  parts.masonry.push(piece(new BoxGeometry(0.94, 0.04, 0.045), PALETTE.timberLight, 0, 0.51, -0.46));
  parts.masonry.push(piece(new BoxGeometry(0.76, 0.036, 0.11), PALETTE.timberLight, 0, 0.18, -0.2));
  addBowProp(parts.masonry, -0.2, 0.21, -0.2);
  addBowProp(parts.masonry, 0.18, 0.21, -0.2);
  addWoodBarrel(parts.masonry, 0.46, -0.16, 0.052, 0.14);

  for (const side of [-0.48, 0.48]) {
    parts.masonry.push(piece(new BoxGeometry(0.04, 0.16, 0.04), PALETTE.timberDark, side, 0.08, -0.02));
    parts.masonry.push(piece(new BoxGeometry(0.04, 0.16, 0.04), PALETTE.timberDark, side, 0.08, 0.22));
    parts.masonry.push(piece(new BoxGeometry(0.028, 0.028, 0.52), PALETTE.timberLight, side, 0.14, 0.08));
  }

  for (const tx of [-0.28, 0, 0.28]) {
    addArcheryTarget(parts.masonry, tx, 0, 0.36);
  }
  addTrainingDummy(parts.masonry, -0.44, 0.34);
  addTrainingDummy(parts.masonry, 0.44, 0.34);
  addFlutteringPennant(parts.masonry, {
    x: -0.56,
    y: 0,
    z: -0.3,
    poleHeight: 0.72,
    clothColor: PALETTE.crimson,
    level: null,
  });
  addLanternSconce(parts, -0.38, 0.32, -0.16);
  addCornerFieldstones(parts.masonry, 0, 0.02, 0.58, 0.5, 5);
}

function buildSupplyYard(parts: AnimatedKitParts): void {
  addLowYardPosts(parts.masonry, 0.66);
  addSupplyCart(parts.masonry, -0.18, 0, 0.16, 0.24);
  addTimberAndIngotStacks(parts.masonry, 0.32, 0, 0.18);
  addCargoCrane(parts.masonry, 0.3, 0, -0.24);
  addQuartermasterShelter(parts, -0.3, 0, -0.3);
  addCrateStack(parts.masonry, 0.06, 0, -0.34);
  addGrainSack(parts.masonry, -0.44, 0, 0.06, 0.072);
  addWoodBarrel(parts.masonry, -0.34, 0.38, 0.056, 0.13);
  addCornerFieldstones(parts.masonry, 0, 0, 0.6, 0.52, 6);
}

function buildScoutsLodge(parts: AnimatedKitParts): void {
  addStoneHall(parts.masonry, {
    x: -0.16,
    y: 0,
    z: -0.06,
    width: 0.56,
    height: 0.34,
    depth: 0.46,
    wallColor: PALETTE.plaster,
    quoinColor: PALETTE.timberDark,
    roofColor: PALETTE.terracotta,
    roofShade: PALETTE.terracottaShade,
    roofHeight: 0.32,
    ridgeColor: PALETTE.timberDark,
  });
  addArchedDoor(parts.masonry, -0.16, 0, 0.175, 0.17, 0.22, PALETTE.timberDark, PALETTE.timber);
  addLookoutWatchtower(parts, 0.32, 0, -0.14);
  addFlutteringPennant(parts.masonry, {
    x: 0.42,
    y: 0,
    z: 0.24,
    poleHeight: 0.82,
    clothColor: PALETTE.forest,
    level: null,
  });
  addSupplyCart(parts.masonry, -0.12, 0, 0.38, 1.35);
  addCrateStack(parts.masonry, -0.48, 0, 0.2);
  addGrainSack(parts.masonry, 0.14, 0, 0.32, 0.072);
  addWindowGlow(parts, -0.16, 0.44, 0.158, 0.09, 0.09);
  addWindowGlow(parts, -0.34, 0.19, 0.176, 0.08, 0.08);
  addCornerFieldstones(parts.masonry, 0, 0, 0.58, 0.5, 6);
}

function buildConscriptionCamp(parts: AnimatedKitParts): void {
  addPitchedTent(parts.masonry, 0, 0, -0.32, 0.48, 0.38, 0.36, PALETTE.canvas, PALETTE.crimson, 0);
  addPitchedTent(parts.masonry, -0.4, 0, 0.12, 0.34, 0.28, 0.3, PALETTE.canvasShade, PALETTE.timber, 0.52);
  addPitchedTent(parts.masonry, 0.4, 0, 0.12, 0.34, 0.28, 0.3, PALETTE.canvasShade, PALETTE.timber, -0.52);
  addMusterBrazier(parts, 0, 0, 0.12);
  addFlutteringPennant(parts.masonry, {
    x: 0.26,
    y: 0,
    z: -0.24,
    poleHeight: 0.84,
    clothColor: PALETTE.crimson,
    level: null,
  });
  addWeaponRack(parts.masonry, -0.26, 0.4);
  addWoodBarrel(parts.masonry, 0.26, 0.38, 0.056, 0.13);
  addCornerFieldstones(parts.masonry, 0, 0, 0.6, 0.54, 6);
}

function buildLaborStore(parts: AnimatedKitParts): void {
  addVaultedShed(parts.masonry, { x: 0, z: -0.12, width: 0.8, wallHeight: 0.3, depth: 0.6, rise: 0.32 });
  addArchedDoor(parts.masonry, 0, 0, 0.2, 0.34, 0.24, PALETTE.timberDark, PALETTE.stoneLight);
  addHammerSign(parts.masonry, 0, 0.72, 0.2);
  addLogPile(parts.masonry, -0.4, 0.36);
  addCrateStack(parts.masonry, 0.34, 0, 0.32);
  addWoodBarrel(parts.masonry, 0.2, 0.38, 0.058, 0.13);
  addHoistGantry(parts.masonry, 0.42, 0.34, 0.1, 0.24, true);
  addLanternSconce(parts, -0.22, 0.2, 0.22);
  addCornerFieldstones(parts.masonry, 0, -0.04, 0.6, 0.5, 6);
}

function buildWheatStore(parts: AnimatedKitParts): void {
  addGranaryDrum(parts.masonry, 0, -0.1);
  addGrainChute(parts.masonry, 0, 0.28);
  addOpenGrainSack(parts.masonry, -0.24, 0.36, 0.085);
  addOpenGrainSack(parts.masonry, -0.38, 0.24, 0.078);
  addOpenGrainSack(parts.masonry, 0.26, 0.36, 0.08);
  addWheatSheaf(parts.masonry, 0.42, 0.2);
  addWheatSheaf(parts.masonry, 0.5, 0.04);
  addWheatSheaf(parts.masonry, -0.52, 0.06);
  addWindowGlow(parts, 0, 0.45, 0.265, 0.1, 0.1);
  addCornerFieldstones(parts.masonry, 0, -0.04, 0.6, 0.52, 6);
}

function buildTroopStore(parts: AnimatedKitParts): void {
  const peak = addWarPavilion(parts.masonry, 0, -0.1);
  addWarCrest(parts.masonry, 0, 0.46, 0.43);
  addFlutteringPennant(parts.masonry, {
    x: 0,
    y: peak,
    z: -0.1,
    poleHeight: 0.3,
    clothColor: PALETTE.canvas,
    level: null,
  });
  addWeaponRack(parts.masonry, -0.4, 0.42);
  addWeaponRack(parts.masonry, 0.4, 0.42);
  addStandingShield(parts.masonry, -0.2, 0.44, PALETTE.crimson);
  addStandingShield(parts.masonry, 0.2, 0.44, PALETTE.slateLight);
  addLanternSconce(parts, -0.15, 0.24, 0.38);
  addLanternSconce(parts, 0.15, 0.24, 0.38);
  addCornerFieldstones(parts.masonry, 0, -0.04, 0.62, 0.54, 6);
}

function addVaultedShed(
  parts: AnimatedKitPart[],
  shed: { x: number; z: number; width: number; wallHeight: number; depth: number; rise: number },
): void {
  const { x, z, width, wallHeight, depth, rise } = shed;
  const vault = (radius: number, length: number) =>
    new CylinderGeometry(radius, radius, length, 14, 1, false, Math.PI / 2, Math.PI)
      .rotateX(Math.PI / 2)
      .scale(1, rise / (width / 2), 1);
  parts.push(piece(cutStoneBlock(width + 0.04, 0.07, depth + 0.04), PALETTE.rubbleDark, x, 0.035, z));
  parts.push(piece(cutStoneBlock(width, wallHeight, depth), PALETTE.plaster, x, wallHeight / 2, z));
  parts.push(piece(vault(width / 2, depth), PALETTE.plasterShade, x, wallHeight, z));
  parts.push(piece(vault(width / 2 + 0.05, depth - 0.06), PALETTE.forest, x, wallHeight, z));
  for (const bandZ of [-(depth / 2 - 0.02), depth / 2 - 0.02]) {
    parts.push(piece(vault(width / 2 + 0.07, 0.05), PALETTE.timberLight, x, wallHeight, z + bandZ));
  }
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) {
      parts.push(
        piece(
          new BoxGeometry(0.06, wallHeight, 0.06),
          PALETTE.timber,
          x + (side * width) / 2,
          wallHeight / 2,
          z + (end * depth) / 2,
        ),
      );
    }
  }
}

function addHammerSign(parts: AnimatedKitPart[], x: number, y: number, z: number): void {
  const place = (geometry: BufferGeometry, color: string, along: number) =>
    parts.push(piece(geometry.translate(0, along, 0).rotateZ(-0.5).rotateX(-0.45), color, x, y, z));
  place(new BoxGeometry(0.075, 0.5, 0.065), PALETTE.timberLight, 0);
  place(new BoxGeometry(0.38, 0.19, 0.14), PALETTE.silver, 0.25);
  place(new BoxGeometry(0.09, 0.21, 0.16), PALETTE.gold, 0.25);
}

function addLogPile(parts: AnimatedKitPart[], x: number, z: number): void {
  for (let row = 0; row < 3; row++) {
    for (let column = 0; column < 3 - row; column++) {
      const log = new CylinderGeometry(0.045, 0.045, 0.26, 8).rotateX(Math.PI / 2);
      parts.push(piece(log, PALETTE.timberLight, x + (column - (2 - row) / 2) * 0.092, 0.045 + row * 0.078, z));
    }
  }
}

function addGranaryDrum(parts: AnimatedKitPart[], x: number, z: number): void {
  const floor = 0.1;
  const eaves = 0.68;
  for (let leg = 0; leg < 6; leg++) {
    const angle = ((leg + 0.5) * Math.PI) / 3;
    const legX = x + Math.sin(angle) * 0.3;
    const legZ = z + Math.cos(angle) * 0.3;
    parts.push(piece(new CylinderGeometry(0.05, 0.07, floor, 6), PALETTE.stoneShade, legX, floor / 2, legZ));
  }
  parts.push(piece(new CylinderGeometry(0.42, 0.42, 0.04, 16), PALETTE.timberDark, x, floor + 0.02, z));
  parts.push(
    piece(new CylinderGeometry(0.38, 0.35, eaves - floor, 16), PALETTE.timberLight, x, (floor + eaves) / 2, z),
  );
  for (const bandY of [0.24, 0.42, 0.6]) {
    parts.push(piece(new CylinderGeometry(0.392, 0.386, 0.045, 16), PALETTE.iron, x, bandY, z));
  }
  addThatchTier(parts, x, z, { y: eaves - 0.04, height: 0.2, foot: 0.49, top: 0.34, color: PALETTE.strawShade });
  addThatchTier(parts, x, z, { y: eaves + 0.12, height: 0.2, foot: 0.39, top: 0.22, color: PALETTE.straw });
  addThatchTier(parts, x, z, { y: eaves + 0.28, height: 0.25, foot: 0.27, top: 0.03, color: PALETTE.strawLight });
  parts.push(mattePiece(new CylinderGeometry(0.07, 0.035, 0.11, 8), PALETTE.straw, x, eaves + 0.56, z));
  parts.push(piece(new CylinderGeometry(0.042, 0.042, 0.03, 8), PALETTE.timberDark, x, eaves + 0.51, z));
}

function addThatchTier(
  parts: AnimatedKitPart[],
  x: number,
  z: number,
  tier: { y: number; height: number; foot: number; top: number; color: string },
): void {
  const bundles = 18;
  const width = (Math.PI * 2) / bundles;
  for (let bundle = 0; bundle < bundles; bundle++) {
    const lift = bundle % 2 === 0 ? 0 : 0.012;
    const thatch = new CylinderGeometry(
      tier.top + lift,
      tier.foot + lift * 2,
      tier.height,
      1,
      1,
      false,
      bundle * width,
      width,
    );
    parts.push(mattePiece(thatch, tier.color, x, tier.y + tier.height / 2 - lift, z));
  }
}

function addGrainChute(parts: AnimatedKitPart[], x: number, z: number): void {
  const top = new Vector3(x, 0.26, z - 0.02);
  const foot = new Vector3(x, 0.12, z + 0.18);
  parts.push(piece(beamBetween(top, foot, 0.12), PALETTE.timberDark));
  parts.push(mattePiece(beamBetween(top.clone().setY(0.28), foot.clone().setY(0.15), 0.09), PALETTE.grain, 0, 0, 0));
  parts.push(mattePiece(new ConeGeometry(0.15, 0.13, 10), PALETTE.grain, x, 0.065, z + 0.21));
}

function addOpenGrainSack(parts: AnimatedKitPart[], x: number, z: number, radius: number): void {
  parts.push(piece(new CylinderGeometry(radius * 0.86, radius, radius * 1.8, 9), PALETTE.canvas, x, radius * 0.9, z));
  parts.push(mattePiece(new ConeGeometry(radius * 0.8, radius * 0.7, 9), PALETTE.grain, x, radius * 2.1, z));
}

export function addWheatSheaf(parts: AnimatedKitPart[], x: number, z: number): void {
  parts.push(mattePiece(new CylinderGeometry(0.035, 0.07, 0.13, 8), PALETTE.strawShade, x, 0.065, z));
  parts.push(piece(new CylinderGeometry(0.044, 0.044, 0.025, 8), PALETTE.timberDark, x, 0.135, z));
  parts.push({
    ...mattePiece(new CylinderGeometry(0.095, 0.035, 0.16, 8), PALETTE.strawLight, x, 0.22, z),
    motion: wheatMotion(0.02, 0.13),
  });
}

function addWarPavilion(parts: AnimatedKitPart[], x: number, z: number): number {
  const eaves = 0.36;
  const shoulder = eaves + 0.22;
  const peak = shoulder + 0.42;
  const slopes = [
    { foot: 0.52, footY: eaves, top: 0.27, topY: shoulder },
    { foot: 0.27, footY: shoulder, top: 0.025, topY: peak },
  ];
  parts.push(piece(new CylinderGeometry(0.43, 0.46, eaves, 8), PALETTE.canvas, x, eaves / 2, z));
  parts.push(piece(new CylinderGeometry(0.525, 0.515, 0.075, 8), PALETTE.canvas, x, eaves - 0.03, z));
  for (const { foot, footY, top, topY } of slopes) {
    const cloth = new CylinderGeometry(top, foot, topY - footY, 8);
    parts.push(piece(cloth, PALETTE.crimson, x, (footY + topY) / 2, z));
    for (let seam = 0; seam < 8; seam++) {
      const angle = (seam * Math.PI) / 4;
      const at = (radius: number, y: number) =>
        new Vector3(x + Math.sin(angle) * radius, y, z + Math.cos(angle) * radius);
      parts.push(mattePiece(beamBetween(at(foot, footY), at(top, topY), 0.03), PALETTE.strawLight, 0, 0, 0));
    }
  }
  return peak;
}

function addWarCrest(parts: AnimatedKitPart[], x: number, y: number, z: number): void {
  const lean = -0.7;
  const place = (geometry: BufferGeometry, color: string) => parts.push(piece(geometry.rotateX(lean), color, x, y, z));
  for (const side of [-1, 1]) {
    place(new BoxGeometry(0.05, 0.64, 0.02).translate(0, 0.03, 0).rotateZ(side * 0.8), PALETTE.silver);
    place(new BoxGeometry(0.13, 0.03, 0.035).translate(0, -0.2, 0).rotateZ(side * 0.8), PALETTE.gold);
  }
  place(new CylinderGeometry(0.15, 0.15, 0.03, 14).rotateX(Math.PI / 2).translate(0, 0, 0.02), PALETTE.gold);
  place(new CylinderGeometry(0.125, 0.125, 0.045, 14).rotateX(Math.PI / 2).translate(0, 0, 0.022), PALETTE.slate);
  place(new CylinderGeometry(0.045, 0.045, 0.075, 10).rotateX(Math.PI / 2).translate(0, 0, 0.024), PALETTE.goldBright);
}

function addStandingShield(parts: AnimatedKitPart[], x: number, z: number, color: string): void {
  const disc = (radius: number, thickness: number) =>
    new CylinderGeometry(radius, radius, thickness, 12).rotateX(Math.PI / 2 - 0.3);
  parts.push(piece(disc(0.1, 0.02), PALETTE.gold, x, 0.1, z));
  parts.push(piece(disc(0.08, 0.034), color, x, 0.1, z));
  parts.push(piece(disc(0.028, 0.055), PALETTE.goldBright, x, 0.1, z));
}

function mattePiece(geometry: BufferGeometry, color: string, x: number, y: number, z: number): AnimatedKitPart {
  return { ...piece(geometry, color, x, y, z), matte: true };
}

function addStoneHall(
  parts: AnimatedKitPart[],
  opts: {
    x: number;
    y: number;
    z: number;
    width: number;
    height: number;
    depth: number;
    wallColor: string;
    quoinColor: string;
    roofColor: string;
    roofShade: string;
    roofHeight: number;
    ridgeColor: string;
  },
): void {
  const { x, y, z, width, height, depth, wallColor, quoinColor, roofColor, roofShade, roofHeight, ridgeColor } = opts;
  const footingH = Math.min(0.065, height * 0.22);
  parts.push(piece(cutStoneBlock(width + 0.036, footingH, depth + 0.036), PALETTE.rubbleDark, x, y + footingH / 2, z));
  parts.push(piece(cutStoneBlock(width, height, depth), wallColor, x, y + height / 2, z));
  for (const sx of [-width / 2, width / 2]) {
    for (const sz of [-depth / 2, depth / 2]) {
      parts.push(piece(new BoxGeometry(0.052, height + 0.01, 0.052), quoinColor, x + sx, y + height / 2, z + sz));
    }
  }
  parts.push(piece(new BoxGeometry(width + 0.04, 0.036, depth + 0.04), PALETTE.timber, x, y + height, z));
  parts.push(piece(new BoxGeometry(width + 0.028, 0.028, depth + 0.028), PALETTE.timberDark, x, y + height * 0.52, z));
  for (const sz of [-(depth / 2 + 0.008), depth / 2 + 0.008]) {
    parts.push(piece(new BoxGeometry(0.034, height, 0.02), PALETTE.timber, x, y + height / 2, z + sz));
  }
  parts.push(piece(extrudedGable(width + 0.04, roofHeight * 0.94, depth + 0.02), roofShade, x, y + height + 0.008, z));
  const overhangX = width + 0.11;
  const overhangZ = depth + 0.1;
  const halfSpan = overhangX / 2;
  const slopeLen = Math.hypot(halfSpan, roofHeight);
  const slopeAngle = Math.atan2(roofHeight, halfSpan);
  for (const side of [-1, 1]) {
    const plane = new BoxGeometry(slopeLen + 0.02, 0.034, overhangZ).rotateZ(-side * slopeAngle);
    parts.push(
      piece(
        plane,
        side === -1 ? roofColor : roofShade,
        x + side * (halfSpan * 0.49),
        y + height + roofHeight * 0.49,
        z,
      ),
    );
  }
  parts.push(piece(new BoxGeometry(0.046, 0.042, depth + 0.13), ridgeColor, x, y + height + roofHeight + 0.012, z));
  for (const sz of [-(depth / 2 + 0.045), depth / 2 + 0.045]) {
    parts.push(piece(new ConeGeometry(0.03, 0.072, 4), ridgeColor, x, y + height + roofHeight + 0.06, z + sz));
  }
}

function addArchedDoor(
  parts: AnimatedKitPart[],
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  doorColor: string,
  frameColor: string,
): void {
  parts.push(piece(new BoxGeometry(width + 0.048, height + 0.032, 0.034), frameColor, x, y + height / 2 + 0.008, z));
  parts.push(piece(new BoxGeometry(width, height, 0.042), doorColor, x, y + height / 2, z + 0.006));
  const arch = new CylinderGeometry(width / 2, width / 2, 0.044, 10);
  arch.rotateX(Math.PI / 2);
  parts.push(piece(arch, doorColor, x, y + height, z + 0.006));
}

function addHoistGantry(
  parts: AnimatedKitPart[],
  x: number,
  y: number,
  z: number,
  reach: number,
  withCrate: boolean,
): void {
  parts.push(piece(new BoxGeometry(0.052, 0.052, reach), PALETTE.timber, x, y, z + reach / 2));
  parts.push(
    piece(
      beamBetween(new Vector3(x, y - 0.14, z + 0.02), new Vector3(x, y - 0.01, z + reach * 0.72), 0.03),
      PALETTE.timberDark,
    ),
  );
  const pulley = new CylinderGeometry(0.03, 0.03, 0.02, 10);
  pulley.rotateZ(Math.PI / 2);
  parts.push(piece(pulley, PALETTE.iron, x, y - 0.03, z + reach - 0.03));
  if (withCrate) {
    const sway = clothMotion(x, z, 0.045);
    addMotionPiece(
      parts,
      new CylinderGeometry(0.009, 0.009, 0.16, 6),
      PALETTE.sack,
      sway,
      x,
      y - 0.11,
      z + reach - 0.03,
    );
    addMotionPiece(parts, new BoxGeometry(0.11, 0.11, 0.11), PALETTE.crate, sway, x, y - 0.22, z + reach - 0.03);
  }
}

export function addCrateStack(parts: AnimatedKitPart[], x: number, y: number, z: number): void {
  parts.push(piece(new BoxGeometry(0.14, 0.12, 0.14), PALETTE.crate, x, y + 0.06, z, 0.12));
  parts.push(piece(new BoxGeometry(0.13, 0.11, 0.13), PALETTE.crateDark, x + 0.12, y + 0.055, z + 0.05, -0.2));
  parts.push(piece(new BoxGeometry(0.11, 0.1, 0.11), PALETTE.crate, x + 0.05, y + 0.165, z + 0.02, 0.35));
}

function addGrainSack(parts: AnimatedKitPart[], x: number, y: number, z: number, radius: number): void {
  const sack = new IcosahedronGeometry(radius, 1);
  sack.scale(1, 0.78, 0.88);
  parts.push(piece(sack, PALETTE.sack, x, y + radius * 0.65, z));
}

function addAmphora(parts: AnimatedKitPart[], x: number, y: number, z: number): void {
  parts.push(piece(new CylinderGeometry(0.036, 0.028, 0.09, 8), PALETTE.terracottaBright, x, y + 0.045, z));
  parts.push(piece(new CylinderGeometry(0.022, 0.036, 0.05, 8), PALETTE.terracotta, x, y + 0.115, z));
  parts.push(piece(new TorusGeometry(0.024, 0.007, 6, 10), PALETTE.terracottaBright, x, y + 0.14, z));
}

function addStripedAwning(
  parts: AnimatedKitPart[],
  x: number,
  y: number,
  z: number,
  width: number,
  depth: number,
): void {
  const stripes = 5;
  const stripeW = width / stripes;
  for (let index = 0; index < stripes; index++) {
    const sx = x - width / 2 + stripeW * (index + 0.5);
    const panel = new BoxGeometry(stripeW - 0.004, 0.022, depth);
    panel.rotateX(0.32);
    parts.push(piece(panel, index % 2 === 0 ? PALETTE.canvas : PALETTE.terracotta, sx, y, z));
  }
  for (const px of [x - width / 2 + 0.03, x + width / 2 - 0.03]) {
    parts.push(piece(new BoxGeometry(0.03, y - 0.02, 0.03), PALETTE.timber, px, (y - 0.02) / 2, z + depth / 2 - 0.02));
  }
}

function addBakehouseOven(parts: AnimatedKitParts, x: number, y: number, z: number): void {
  parts.masonry.push(piece(new CylinderGeometry(0.18, 0.21, 0.22, 10), PALETTE.stone, x, y + 0.11, z));
  const dome = new IcosahedronGeometry(0.18, 1);
  dome.scale(1, 0.72, 1);
  parts.masonry.push(piece(dome, PALETTE.terracottaShade, x, y + 0.24, z));
  parts.masonry.push(piece(new BoxGeometry(0.11, 0.44, 0.11), PALETTE.stoneShade, x + 0.04, y + 0.42, z - 0.04));
  parts.masonry.push(piece(new BoxGeometry(0.145, 0.038, 0.145), PALETTE.stoneLight, x + 0.04, y + 0.65, z - 0.04));
  parts.glow.push(piece(new BoxGeometry(0.09, 0.09, 0.04), PALETTE.ember, x, y + 0.12, z + 0.175));
  addChimneySmoke(parts.masonry, x + 0.04, y + 0.69, z - 0.04, 0.034);
}

function addBowProp(parts: AnimatedKitPart[], x: number, y: number, z: number): void {
  parts.push(piece(new BoxGeometry(0.024, 0.024, 0.14), PALETTE.timberDark, x, y, z));
  parts.push(piece(new BoxGeometry(0.14, 0.018, 0.02), PALETTE.iron, x, y + 0.008, z + 0.04));
}

function addArcheryTarget(parts: AnimatedKitPart[], x: number, y: number, z: number): void {
  parts.push(
    piece(beamBetween(new Vector3(x - 0.07, y, z - 0.05), new Vector3(x, y + 0.28, z + 0.02), 0.024), PALETTE.timber),
  );
  parts.push(
    piece(beamBetween(new Vector3(x + 0.07, y, z - 0.05), new Vector3(x, y + 0.28, z + 0.02), 0.024), PALETTE.timber),
  );
  parts.push(
    piece(beamBetween(new Vector3(x, y, z + 0.09), new Vector3(x, y + 0.26, z + 0.02), 0.024), PALETTE.timberDark),
  );

  const outer = new CylinderGeometry(0.105, 0.105, 0.032, 14);
  outer.rotateX(Math.PI / 2);
  parts.push(piece(outer, PALETTE.targetWhite, x, y + 0.19, z - 0.015));

  const ring = new CylinderGeometry(0.068, 0.068, 0.036, 12);
  ring.rotateX(Math.PI / 2);
  parts.push(piece(ring, PALETTE.targetRed, x, y + 0.19, z - 0.016));

  const bullseye = new CylinderGeometry(0.03, 0.03, 0.04, 10);
  bullseye.rotateX(Math.PI / 2);
  parts.push(piece(bullseye, PALETTE.goldBright, x, y + 0.19, z - 0.017));
}

function addLowYardPosts(parts: AnimatedKitPart[], radius: number): void {
  for (let side = 1; side < 5; side++) {
    const a0 = (side * Math.PI) / 3;
    const a1 = ((side + 1) * Math.PI) / 3;
    const p0 = new Vector3(Math.sin(a0) * radius, 0.12, Math.cos(a0) * radius);
    const p1 = new Vector3(Math.sin(a1) * radius, 0.12, Math.cos(a1) * radius);
    parts.push(piece(new BoxGeometry(0.056, 0.18, 0.056), PALETTE.stoneLight, p0.x, 0.09, p0.z));
    parts.push(piece(beamBetween(p0, p1, 0.032), PALETTE.timber));
    parts.push(piece(beamBetween(p0.clone().setY(0.06), p1.clone().setY(0.06), 0.03), PALETTE.timberDark));
  }
}

function addSupplyCart(parts: AnimatedKitPart[], x: number, y: number, z: number, yaw: number): void {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const place = (geometry: BufferGeometry, color: string, lx: number, ly: number, lz: number) =>
    parts.push(piece(geometry, color, x + lx * cos + lz * sin, y + ly, z - lx * sin + lz * cos, yaw));

  place(new BoxGeometry(0.24, 0.04, 0.36), PALETTE.timber, 0, 0.11, 0);
  for (const sx of [-0.115, 0.115]) {
    place(new BoxGeometry(0.024, 0.095, 0.36), PALETTE.timberLight, sx, 0.16, 0);
    place(new BoxGeometry(0.02, 0.02, 0.18), PALETTE.timberDark, sx * 0.72, 0.1, 0.24);
  }
  place(new BoxGeometry(0.24, 0.095, 0.024), PALETTE.timberLight, 0, 0.16, -0.17);
  for (const sx of [-0.135, 0.135]) {
    for (const sz of [-0.1, 0.1]) {
      const wheel = new CylinderGeometry(0.08, 0.08, 0.028, 12);
      wheel.rotateZ(Math.PI / 2);
      place(wheel, PALETTE.timberDark, sx, 0.08, sz);
    }
  }
  place(new BoxGeometry(0.14, 0.11, 0.14), PALETTE.crate, 0, 0.18, -0.05);
  place(new BoxGeometry(0.16, 0.09, 0.12), PALETTE.sack, 0, 0.17, 0.08);
}

function addTimberAndIngotStacks(parts: AnimatedKitPart[], x: number, y: number, z: number): void {
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3 - row; col++) {
      const log = new CylinderGeometry(0.034, 0.034, 0.32, 8);
      log.rotateX(Math.PI / 2);
      parts.push(piece(log, PALETTE.timberLight, x + (col - (2 - row) / 2) * 0.072, y + 0.034 + row * 0.06, z));
    }
  }
  for (let index = 0; index < 3; index++) {
    parts.push(
      piece(new BoxGeometry(0.056, 0.034, 0.13), PALETTE.copper, x - 0.06 + index * 0.062, y + 0.017, z + 0.22),
    );
  }
  parts.push(piece(new BoxGeometry(0.056, 0.034, 0.13), PALETTE.gold, x, y + 0.051, z + 0.22));
}

function addCargoCrane(parts: AnimatedKitPart[], x: number, y: number, z: number): void {
  parts.push(piece(new CylinderGeometry(0.095, 0.115, 0.11, 8), PALETTE.stoneShade, x, y + 0.055, z));
  parts.push(piece(new BoxGeometry(0.072, 0.78, 0.072), PALETTE.timber, x, y + 0.44, z));
  parts.push(
    piece(
      beamBetween(new Vector3(x + 0.12, y + 0.56, z), new Vector3(x - 0.34, y + 0.86, z + 0.18), 0.046),
      PALETTE.timberLight,
    ),
  );
  parts.push(
    piece(beamBetween(new Vector3(x, y + 0.52, z), new Vector3(x - 0.2, y + 0.76, z + 0.1), 0.032), PALETTE.timberDark),
  );
  parts.push(piece(new BoxGeometry(0.105, 0.105, 0.105), PALETTE.stoneLight, x + 0.14, y + 0.53, z));
  const sway = clothMotion(x, z, 0.045);
  addMotionPiece(parts, new CylinderGeometry(0.009, 0.009, 0.26, 6), PALETTE.sack, sway, x - 0.32, y + 0.71, z + 0.17);
  addMotionPiece(parts, new BoxGeometry(0.115, 0.11, 0.115), PALETTE.crate, sway, x - 0.32, y + 0.54, z + 0.17);
}

function addQuartermasterShelter(parts: AnimatedKitParts, x: number, y: number, z: number): void {
  for (const sx of [-0.16, 0.16]) {
    for (const sz of [-0.12, 0.12]) {
      parts.masonry.push(piece(new BoxGeometry(0.04, 0.34, 0.04), PALETTE.timber, x + sx, y + 0.17, z + sz));
    }
  }
  const roof = new BoxGeometry(0.42, 0.038, 0.34);
  roof.rotateX(0.18);
  parts.masonry.push(piece(roof, PALETTE.slate, x, y + 0.35, z));
  parts.masonry.push(piece(new BoxGeometry(0.26, 0.13, 0.14), PALETTE.timberDark, x, y + 0.065, z));
  addLanternSconce(parts, x + 0.16, y + 0.26, z + 0.14);
}

function addLookoutWatchtower(parts: AnimatedKitParts, x: number, y: number, z: number): void {
  const half = 0.115;
  const deckY = 0.74;
  for (const sx of [-half, half]) {
    for (const sz of [-half, half]) {
      parts.masonry.push(piece(new BoxGeometry(0.04, deckY, 0.04), PALETTE.timberDark, x + sx, y + deckY / 2, z + sz));
    }
  }
  parts.masonry.push(
    piece(
      beamBetween(new Vector3(x - half, y + 0.08, z + half), new Vector3(x + half, y + 0.42, z + half), 0.022),
      PALETTE.timber,
    ),
    piece(
      beamBetween(new Vector3(x + half, y + 0.08, z + half), new Vector3(x - half, y + 0.42, z + half), 0.022),
      PALETTE.timber,
    ),
    piece(
      beamBetween(new Vector3(x + half, y + 0.1, z - half), new Vector3(x + half, y + 0.46, z + half), 0.022),
      PALETTE.timber,
    ),
    piece(
      beamBetween(new Vector3(x + half, y + 0.1, z + half), new Vector3(x + half, y + 0.46, z - half), 0.022),
      PALETTE.timber,
    ),
  );
  parts.masonry.push(piece(new BoxGeometry(0.34, 0.042, 0.34), PALETTE.timber, x, y + deckY, z));
  for (const side of [-0.155, 0.155]) {
    parts.masonry.push(piece(new BoxGeometry(0.34, 0.09, 0.026), PALETTE.timberLight, x, y + deckY + 0.065, z + side));
    parts.masonry.push(piece(new BoxGeometry(0.026, 0.09, 0.34), PALETTE.timberLight, x + side, y + deckY + 0.065, z));
  }
  for (const sx of [-0.135, 0.135]) {
    for (const sz of [-0.135, 0.135]) {
      parts.masonry.push(
        piece(new BoxGeometry(0.026, 0.22, 0.026), PALETTE.timberDark, x + sx, y + deckY + 0.13, z + sz),
      );
    }
  }
  parts.masonry.push(
    piece(new ConeGeometry(0.28, 0.2, 4), PALETTE.terracottaShade, x, y + deckY + 0.32, z, Math.PI / 4),
    piece(new OctahedronGeometry(0.026, 0), PALETTE.gold, x, y + deckY + 0.44, z),
  );
  for (let rung = 0; rung < 5; rung++) {
    parts.masonry.push(
      piece(new BoxGeometry(0.14, 0.02, 0.02), PALETTE.timberLight, x, y + 0.14 + rung * 0.12, z + half + 0.015),
    );
  }
  parts.glow.push(piece(new OctahedronGeometry(0.044, 0), PALETTE.lanternGlow, x + 0.18, y + deckY + 0.14, z + 0.14));
}

function addPitchedTent(
  parts: AnimatedKitPart[],
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  depth: number,
  canvasColor: string,
  trimColor: string,
  yaw: number,
): void {
  parts.push(piece(extrudedGable(width, height, depth), canvasColor, x, y, z, yaw));
  parts.push(piece(new BoxGeometry(0.042, 0.038, depth + 0.048), trimColor, x, y + height, z, yaw));
  parts.push(
    piece(
      new BoxGeometry(width * 0.36, height * 0.56, 0.034),
      PALETTE.hearthDark,
      x,
      y + height * 0.28,
      z + depth / 2,
      yaw,
    ),
  );
  parts.push(piece(new ConeGeometry(0.024, 0.062, 4), PALETTE.gold, x, y + height + 0.044, z, yaw));
}

function addMusterBrazier(parts: AnimatedKitParts, x: number, y: number, z: number): void {
  parts.masonry.push(piece(new CylinderGeometry(0.14, 0.17, 0.05, 8), PALETTE.rubbleDark, x, y + 0.025, z));
  parts.masonry.push(piece(new CylinderGeometry(0.115, 0.072, 0.11, 8), PALETTE.iron, x, y + 0.105, z));
  parts.glow.push(piece(new OctahedronGeometry(0.076, 0), PALETTE.ember, x, y + 0.2, z));
  parts.glow.push(piece(new OctahedronGeometry(0.046, 0), PALETTE.amberGlow, x, y + 0.26, z));
}

function addTierBanner(
  parts: AnimatedKitPart[],
  x: number,
  y: number,
  z: number,
  tier: 2 | 3,
  clothColor: string,
): void {
  const flutter = clothMotion(x, z, 0.08);
  parts.push(piece(new CylinderGeometry(0.014, 0.018, 0.34, 6), PALETTE.timberDark, x, y + 0.17, z));
  addMotionPiece(parts, new BoxGeometry(0.22, 0.13, 0.014, 4, 1, 1), clothColor, flutter, x + 0.11, y + 0.25, z);
  addLevelNumeral(parts, tier, { x: x + 0.11, y: y + 0.25, z, depth: 0.014, color: clothColor }, 0.08, flutter);
}

function addLanternSconce(parts: AnimatedKitParts, x: number, y: number, z: number): void {
  parts.masonry.push(piece(new BoxGeometry(0.022, 0.022, 0.06), PALETTE.iron, x, y + 0.04, z));
  parts.glow.push(piece(new OctahedronGeometry(0.032, 0), PALETTE.lanternGlow, x, y, z + 0.02));
}

function addWindowGlow(parts: AnimatedKitParts, x: number, y: number, z: number, width: number, height: number): void {
  parts.masonry.push(piece(new BoxGeometry(width + 0.03, height + 0.03, 0.024), PALETTE.timberDark, x, y, z));
  parts.glow.push(piece(new BoxGeometry(width, height, 0.028), PALETTE.amberGlow, x, y, z + 0.004));
}

function innFront(parts: AnimatedKitParts, z: number, chimneyX: number, chimneyTop: number) {
  const wood = parts.masonry;
  addArchedDoor(wood, 0, 0, z, 0.2, 0.2, PALETTE.timberDark, PALETTE.stoneLight);
  wood.push(piece(new BoxGeometry(0.26, 0.04, 0.12), PALETTE.stone, 0, 0.02, z + 0.07));
  for (const x of [-0.05, 0.05]) {
    wood.push(piece(new BoxGeometry(0.09, 0.17, 0.02), PALETTE.timberLight, x, 0.12, z + 0.035));
    wood.push(piece(new OctahedronGeometry(0.015), PALETTE.goldBright, x * 0.4, 0.13, z + 0.05));
  }
  addLanternSconce(parts, 0.16, 0.25, z + 0.04);
  addWindowGlow(parts, 0.28, 0.21, z, 0.1, 0.13);
  addWindowGlow(parts, -0.26, 0.21, z, 0.1, 0.13);
  for (const side of [-1, 1]) {
    addLanternSconce(parts, side * 0.32, 0.3, z + 0.1);
    parts.glow.push(piece(new BoxGeometry(0.055, 0.12, 0.023), PALETTE.amberGlow, side * 0.055, 0.16, z + 0.049));
  }
  const chimneyZ = -0.16;
  wood.push(piece(new BoxGeometry(0.15, chimneyTop, 0.17), PALETTE.stoneShade, chimneyX, chimneyTop / 2, chimneyZ));
  wood.push(piece(new BoxGeometry(0.19, 0.06, 0.21), PALETTE.stoneLight, chimneyX, chimneyTop, chimneyZ));
  wood.push(piece(new BoxGeometry(0.13, 0.02, 0.15), PALETTE.hearthDark, chimneyX, chimneyTop + 0.035, chimneyZ));
  addChimneySmoke(wood, chimneyX, chimneyTop + 0.06, chimneyZ, 0.055);
  addWoodBarrel(wood, 0.42, z + 0.12, 0.12, 0.27);

  const postX = -0.56;
  wood.push(piece(new BoxGeometry(0.05, 0.55, 0.05), PALETTE.timberDark, postX, 0.275, z + 0.16));
  wood.push(piece(new BoxGeometry(0.25, 0.05, 0.045), PALETTE.timber, postX + 0.045, 0.49, z + 0.16));
  wood.push(piece(new BoxGeometry(0.02, 0.08, 0.02), PALETTE.iron, postX + 0.09, 0.44, z + 0.16));
  const mug = postX + 0.08;
  wood.push(piece(new CylinderGeometry(0.068, 0.08, 0.14, 8), PALETTE.gold, mug, 0.35, z + 0.16));
  wood.push(piece(new TorusGeometry(0.045, 0.012, 4, 10), PALETTE.goldBright, mug + 0.07, 0.35, z + 0.16));
  for (const x of [-0.04, 0, 0.04])
    wood.push(piece(new IcosahedronGeometry(0.045), PALETTE.canvas, mug + x, 0.42, z + 0.16));
}

function buildTavern(parts: AnimatedKitParts) {
  const wood = parts.masonry;
  addStoneHall(wood, {
    x: 0,
    y: 0,
    z: -0.05,
    width: 0.8,
    height: 0.52,
    depth: 0.68,
    wallColor: PALETTE.plaster,
    quoinColor: PALETTE.timberDark,
    roofColor: "#ae2439",
    roofShade: "#65182d",
    roofHeight: 0.42,
    ridgeColor: PALETTE.crimsonDark,
  });
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const board = new BoxGeometry(0.17, 0.035, 0.81).rotateZ(-side * 0.75);
      wood.push(piece(board, i % 2 ? "#ae2439" : "#85182f", side * (0.065 + i * 0.115), 0.9 - i * 0.105, -0.05));
    }
    wood.push(piece(new BoxGeometry(0.05, 0.4, 0.045), PALETTE.timber, side * 0.14, 0.51, 0.3));
    wood.push(
      piece(new BoxGeometry(0.047, 0.23, 0.05).rotateZ(side * 0.82), PALETTE.timberDark, side * 0.27, 0.4, 0.3),
    );
  }
  wood.push(piece(new BoxGeometry(0.86, 0.045, 0.055), PALETTE.timberDark, 0, 0.33, 0.3));
  addWindowGlow(parts, 0, 0.59, 0.31, 0.15, 0.19);
  wood.push(piece(new BoxGeometry(0.025, 0.2, 0.025), PALETTE.timber, 0, 0.59, 0.34));
  addStripedAwning(wood, 0, 0.36, 0.42, 0.78, 0.26);
  innFront(parts, 0.3, -0.3, 0.94);
}

function buildDonkeyStable({ masonry }: AnimatedKitParts): void {
  masonry.push(
    piece(new BoxGeometry(1.16, 0.05, 0.7), PALETTE.stone, 0, 0.025, -0.03),
    piece(new BoxGeometry(1.12, 0.42, 0.04), PALETTE.plasterShade, 0, 0.25, -0.34),
    piece(new BoxGeometry(1.18, 0.05, 0.05), PALETTE.timber, 0, 0.46, 0.16),
    piece(extrudedGable(0.65, 0.23, 1.13), PALETTE.plaster, 0, 0.46, -0.1, Math.PI / 2),
    piece(new BoxGeometry(1.26, 0.05, 0.06), PALETTE.terracottaBright, 0, 0.705, -0.1),
  );
  for (const side of [-1, 1]) {
    const x = side * 0.56;
    masonry.push(
      piece(new BoxGeometry(0.04, 0.42, 0.52), PALETTE.plaster, x, 0.25, -0.1),
      piece(new BoxGeometry(0.05, 0.47, 0.05), PALETTE.timber, x, 0.235, -0.35),
      piece(new BoxGeometry(0.05, 0.05, 0.6), PALETTE.timber, x, 0.45, -0.1),
      piece(new BoxGeometry(0.05, 0.55, 0.04).rotateX(0.88), PALETTE.timberLight, x, 0.25, -0.1),
    );
    for (let row = 0; row < 4; row++) {
      const tile = new BoxGeometry(1.24, 0.046, 0.13).rotateX(side * 0.68);
      masonry.push(piece(tile, PALETTE.terracotta, 0, 0.67 - row * 0.061, -0.1 + side * (0.046 + row * 0.09)));
    }
  }
  for (let seam = -5; seam <= 5; seam++) {
    masonry.push(
      piece(new BoxGeometry(0.014, 0.02, 0.45).rotateX(0.6), PALETTE.terracottaBright, seam * 0.11, 0.603, 0.083),
    );
  }
  for (let post = -2; post <= 2; post++) {
    masonry.push(piece(new BoxGeometry(0.045, 0.46, 0.07), PALETTE.timber, post * 0.28, 0.23, 0.18));
  }
  GATE_QUEUE.forEach(({ coat }, index) => {
    const x = (index - 1.5) * 0.28;
    masonry.push(
      piece(new BoxGeometry(0.245, 0.18, 0.035), PALETTE.timberLight, x, 0.125, 0.17),
      piece(new BoxGeometry(0.25, 0.025, 0.065), PALETTE.strawShade, x, 0.22, 0.175),
      piece(new BoxGeometry(0.26, 0.035, 0.14), PALETTE.stoneLight, x, 0.018, 0.37),
    );
    for (const part of donkeyBust(coat)) {
      part.geometry
        .scale(0.46, 0.415, 0.42)
        .rotateY(-Math.PI / 2 + (index % 2 ? 0.14 : -0.14))
        .translate(x, 0.028, 0.041);
      masonry.push(part);
    }
  });
}

function buildArmory(parts: AnimatedKitParts): void {
  const { masonry } = parts;
  addStoneHall(masonry, {
    x: -0.08,
    y: 0,
    z: -0.09,
    width: 0.72,
    height: 0.5,
    depth: 0.64,
    wallColor: PALETTE.stone,
    quoinColor: PALETTE.stoneLight,
    roofColor: PALETTE.slate,
    roofShade: PALETTE.slateShade,
    roofHeight: 0.35,
    ridgeColor: PALETTE.gold,
  });
  addArchedDoor(masonry, -0.08, 0, 0.246, 0.24, 0.27, PALETTE.timberDark, PALETTE.stoneLight);
  masonry.push(
    piece(new BoxGeometry(0.28, 0.69, 0.39), PALETTE.stoneShade, 0.38, 0.345, -0.12),
    piece(new BoxGeometry(0.34, 0.08, 0.45), PALETTE.stoneLight, 0.38, 0.69, -0.12),
    piece(new BoxGeometry(0.06, 0.17, 0.02), PALETTE.hearthDark, 0.39, 0.49, 0.08),
  );
  for (const side of [-1, 1]) {
    for (const z of [-0.29, 0.05]) {
      masonry.push(piece(new BoxGeometry(0.1, 0.1, 0.1), PALETTE.stone, 0.38 + side * 0.115, 0.77, z));
    }
    const angle = side * 0.8;
    masonry.push(
      piece(new BoxGeometry(0.036, 0.44, 0.03).rotateZ(angle), PALETTE.silver, -0.08, 0.61, 0.278),
      piece(new BoxGeometry(0.13, 0.025, 0.04).rotateZ(angle), PALETTE.gold, -0.08 + side * 0.1, 0.51, 0.28),
    );
  }
  for (const [radius, color] of [
    [0.109, PALETTE.gold],
    [0.09, PALETTE.crimson],
    [0.036, PALETTE.goldBright],
  ] as const) {
    masonry.push(
      piece(
        new CylinderGeometry(radius, radius, 0.03, 8).rotateX(Math.PI / 2),
        color,
        -0.08,
        0.6,
        0.355 - radius * 0.35,
      ),
    );
  }
  for (const side of [-1, 1]) {
    const x = -0.08 + side * 0.25;
    masonry.push(
      piece(new BoxGeometry(0.08, 0.16, 0.03), PALETTE.crimson, x, 0.37, 0.25),
      piece(new BoxGeometry(0.11, 0.018, 0.04), PALETTE.gold, x, 0.45, 0.25),
      piece(new BoxGeometry(0.1, 0.22, 0.02), PALETTE.timber, -0.08 + side * 0.055, 0.12, 0.28),
    );
  }
  for (const y of [0.07, 0.19]) {
    masonry.push(piece(new BoxGeometry(0.23, 0.022, 0.02), PALETTE.iron, -0.08, y, 0.295));
  }
  masonry.push(piece(new BoxGeometry(0.35, 0.04, 0.13), PALETTE.stoneLight, -0.08, 0.02, 0.35));
  addWeaponRack(masonry, 0.4, 0.32);
  addStandingShield(masonry, 0.39, 0.4, PALETTE.crimson);
  addStandingShield(masonry, -0.4, 0.36, PALETTE.slate);
  addFlutteringPennant(masonry, {
    x: 0.38,
    y: 0.72,
    z: -0.12,
    poleHeight: 0.38,
    clothColor: PALETTE.crimson,
    level: null,
  });
}
