import { BiomeType, TroopType, troopName } from "@bibliothecadao/types";
import type { BattleSideCount } from "@/three/combat/fight-choreography";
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

interface FightPreset {
  id: string;
  name: string;
  attacker: BattleSideCount;
  defender: BattleSideCount;
}

export const FIGHT_PRESETS: readonly FightPreset[] = [
  { id: "draw", name: "Draw", attacker: { before: 100, after: 60 }, defender: { before: 100, after: 50 } },
  { id: "clean", name: "Kill, no answer", attacker: { before: 100, after: 100 }, defender: { before: 40, after: 0 } },
  { id: "answered", name: "Kill, answered", attacker: { before: 100, after: 70 }, defender: { before: 60, after: 0 } },
  { id: "repelled", name: "Attacker killed", attacker: { before: 40, after: 0 }, defender: { before: 100, after: 80 } },
  {
    id: "repelled-unanswered",
    name: "Attacker killed, lands nothing",
    attacker: { before: 40, after: 0 },
    defender: { before: 100, after: 100 },
  },
  { id: "both", name: "Both destroyed", attacker: { before: 50, after: 0 }, defender: { before: 50, after: 0 } },
];

export const BEAST_REACH_RULES = ["look", "troop"] as const;
type BeastReachRule = (typeof BEAST_REACH_RULES)[number];

export interface FightSettings {
  attacker: TroopSubject;
  defender: MotionSubject;
  preset: FightPreset;
  beastReach: BeastReachRule;
  guard: TroopType;
}

export interface MotionSettings {
  subject: MotionSubject;
  clip: string;
  biome: BiomeType;
  fight: FightSettings | null;
}

type TroopSubject = Extract<MotionSubject, { kind: "troop" }>;

export const TROOP_SUBJECTS = MOTION_SUBJECTS.filter((entry): entry is TroopSubject => entry.kind === "troop");

const DEFAULT_BIOME = BiomeType.Grassland;

export function readMotionSettings(search: URLSearchParams): MotionSettings {
  return {
    subject: MOTION_SUBJECTS.find((entry) => entry.id === search.get("subject")) ?? MOTION_SUBJECTS[0],
    clip: search.get("clip") ?? RESTING_MOTION_CLIP,
    biome: BIOMES_LAB_BIOMES.find((entry) => entry === search.get("biome")) ?? DEFAULT_BIOME,
    fight: search.has("fight") ? readFightSettings(search) : null,
  };
}

export const defaultFight = (): FightSettings => readFightSettings(new URLSearchParams());

function readFightSettings(search: URLSearchParams): FightSettings {
  return {
    attacker: TROOP_SUBJECTS.find((entry) => entry.id === search.get("attacker")) ?? TROOP_SUBJECTS[0],
    defender: MOTION_SUBJECTS.find((entry) => entry.id === search.get("defender")) ?? TROOP_SUBJECTS[0],
    preset: FIGHT_PRESETS.find((entry) => entry.id === search.get("fight")) ?? FIGHT_PRESETS[0],
    beastReach: BEAST_REACH_RULES.find((entry) => entry === search.get("reach")) ?? BEAST_REACH_RULES[0],
    guard: Object.values(TroopType).find((entry) => entry.toLowerCase() === search.get("guard")) ?? TroopType.Knight,
  };
}

export function writeMotionSettings(settings: MotionSettings): URLSearchParams {
  const search = new URLSearchParams({ subject: settings.subject.id });
  if (settings.clip !== RESTING_MOTION_CLIP) search.set("clip", settings.clip);
  if (settings.biome !== DEFAULT_BIOME) search.set("biome", settings.biome);
  if (settings.fight) {
    search.set("fight", settings.fight.preset.id);
    search.set("attacker", settings.fight.attacker.id);
    search.set("defender", settings.fight.defender.id);
    search.set("reach", settings.fight.beastReach);
    search.set("guard", settings.fight.guard.toLowerCase());
  }
  return search;
}

export const fightKey = (fight: FightSettings): string =>
  [fight.attacker.id, fight.defender.id, fight.preset.id, fight.beastReach, fight.guard].join("/");

export const motionGround = (biome: BiomeType): BiomesLabSettings => ({ ...DEFAULT_BIOMES_LAB_SETTINGS, biome });
