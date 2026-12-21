import { NativeTroopType } from "../../../../contracts/l3/world-native/schema/client.gen";
import type { AspectId, TroopType } from "../types";

interface TroopSkin<Surface extends string = string> {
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
  1: knightSkin("sunforged-brass"),
  2: knightSkin("alabaster-choir"),
  3: knightSkin("vitriol-scorch"),
  4: knightSkin("astral-compass"),
};

export const GIFT_ARCHER_SKIN: ArcherSkin = {
  troop: NativeTroopType.Archer,
  paint: "gilded-bone",
  meshes: ARCHER_MESHES,
  textures: texturesOf("gilded-bone", ARCHER_MESHES),
  dyed: "hood",
};

function knightSkin(paint: string): KnightSkin {
  return {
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
