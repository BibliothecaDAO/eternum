import { NativeTroopType, nativeIdentifiers } from "../../../../contracts/l3/world-native/schema/client.gen";
import type { AspectId, TroopType } from "../types";
import { aspects } from "./aspects";

const {
  PROWESS_KNIGHT_SKIN,
  LUMINARY_KNIGHT_SKIN,
  HAVOC_KNIGHT_SKIN,
  INSIGHT_KNIGHT_SKIN,
  GIFT_ARCHER_SKIN: GIFT_ARCHER_SKIN_NUMBER,
} = nativeIdentifiers.armySkin;

type ArmySkinNumber = (typeof nativeIdentifiers.armySkin)[keyof typeof nativeIdentifiers.armySkin];

export interface TroopSkin<Surface extends string = string> {
  readonly skin: ArmySkinNumber;
  readonly troop: TroopType;
  readonly paint: string;
  readonly meshes: Readonly<Record<Surface, string>>;
  readonly textures: Readonly<Record<Surface, string>>;
  readonly dyed: NoInfer<Surface>;
}

const KNIGHT_MESHES = { body: "knight_body", hood: "hood", shield: "shield", sword: "sword" } as const;
const ARCHER_MESHES = { body: "Body", hood: "Hood", bow: "Bow", quiver: "Quiver" } as const;

type KnightSkin = TroopSkin<keyof typeof KNIGHT_MESHES>;
type ArcherSkin = TroopSkin<keyof typeof ARCHER_MESHES>;

export const ASPECT_KNIGHT_SKINS: Readonly<Record<AspectId, KnightSkin>> = {
  1: knightSkin(PROWESS_KNIGHT_SKIN, "sunforged-brass"),
  2: knightSkin(LUMINARY_KNIGHT_SKIN, "alabaster-choir"),
  3: knightSkin(HAVOC_KNIGHT_SKIN, "vitriol-scorch"),
  4: knightSkin(INSIGHT_KNIGHT_SKIN, "astral-compass"),
};

export const GIFT_ARCHER_SKIN: ArcherSkin = {
  skin: GIFT_ARCHER_SKIN_NUMBER,
  troop: NativeTroopType.Archer,
  paint: "gilded-bone",
  meshes: ARCHER_MESHES,
  textures: texturesOf("gilded-bone", ARCHER_MESHES),
  dyed: "hood",
};

export const TROOP_SKINS: readonly TroopSkin[] = [...Object.values(ASPECT_KNIGHT_SKINS), GIFT_ARCHER_SKIN];

export const knightSkinAspect = (skin: TroopSkin): AspectId | undefined =>
  aspects.find(({ id }) => ASPECT_KNIGHT_SKINS[id] === skin)?.id;

export const troopSkinFor = (troop: TroopType, aspect: AspectId | null): TroopSkin | undefined => {
  if (troop === GIFT_ARCHER_SKIN.troop) return GIFT_ARCHER_SKIN;
  return aspect === null ? undefined : [ASPECT_KNIGHT_SKINS[aspect]].find((skin) => skin.troop === troop);
};

function knightSkin(skin: ArmySkinNumber, paint: string): KnightSkin {
  return {
    skin,
    troop: NativeTroopType.Knight,
    paint,
    meshes: KNIGHT_MESHES,
    textures: texturesOf(paint, KNIGHT_MESHES),
    dyed: "hood",
  };
}

function texturesOf<Surface extends string>(paint: string, meshes: Record<Surface, string>): Record<Surface, string> {
  const surfaces = Object.keys(meshes) as Surface[];
  return Object.fromEntries(surfaces.map((surface) => [surface, `troops/skins/${paint}/${surface}.ktx2`])) as Record<
    Surface,
    string
  >;
}
