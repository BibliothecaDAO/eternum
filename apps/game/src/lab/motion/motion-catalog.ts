import { BiomeType, TroopType, troopName } from "@bibliothecadao/types";
import { RIGGED_FRONTIER_BEAST_SPECIES, type RiggedBeastSpecies } from "@/three/structures/frontier-beast";
import { riggedBeastCatalogName } from "@/three/structures/rigged-beasts";
import { BIOMES_LAB_BIOMES, DEFAULT_BIOMES_LAB_SETTINGS, type BiomesLabSettings } from "../biomes/biomes-lab-catalog";

export type MotionSubject =
  | { kind: "troop"; id: string; name: string; troop: TroopType }
  | { kind: "beast"; id: string; name: string; species: RiggedBeastSpecies };

export const MOTION_SUBJECTS: readonly MotionSubject[] = [
  ...Object.values(TroopType).map((troop) => ({
    kind: "troop" as const,
    id: troop.toLowerCase(),
    name: troopName(troop, "T1", false),
    troop,
  })),
  ...RIGGED_FRONTIER_BEAST_SPECIES.map((species) => ({
    kind: "beast" as const,
    id: species,
    name: riggedBeastCatalogName(species),
    species,
  })),
];

export const RESTING_MOTION_CLIP = "idle";

export interface MotionSettings {
  subject: MotionSubject;
  clip: string;
  biome: BiomeType;
}

const DEFAULT_BIOME = BiomeType.Grassland;

export function readMotionSettings(search: URLSearchParams): MotionSettings {
  return {
    subject: MOTION_SUBJECTS.find((entry) => entry.id === search.get("subject")) ?? MOTION_SUBJECTS[0],
    clip: search.get("clip") ?? RESTING_MOTION_CLIP,
    biome: BIOMES_LAB_BIOMES.find((entry) => entry === search.get("biome")) ?? DEFAULT_BIOME,
  };
}

export function writeMotionSettings(settings: MotionSettings): URLSearchParams {
  const search = new URLSearchParams({ subject: settings.subject.id });
  if (settings.clip !== RESTING_MOTION_CLIP) search.set("clip", settings.clip);
  if (settings.biome !== DEFAULT_BIOME) search.set("biome", settings.biome);
  return search;
}

export const motionGround = (biome: BiomeType): BiomesLabSettings => ({ ...DEFAULT_BIOMES_LAB_SETTINGS, biome });
