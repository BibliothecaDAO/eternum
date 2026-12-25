import { isGuardedSite, siteKindOf, type SiteKind } from "@bibliothecadao/eternum";
import { StructureType } from "@bibliothecadao/types";
import type { FrontierSpecies } from "@bibliothecadao/eternum";
import { CAMP_KIT_PATHS } from "./camp-kit";
import { RUIN_KIT_PATHS, ruinKitPath, type RuinVariant } from "./ruin-kit";
import { modelPath } from "../utils/model-url";
export { frontierBeast, type FrontierSpecies, type FrontierBeast } from "@bibliothecadao/eternum";

export const FALLEN_REALM_RUIN_PATH = ruinKitPath(0);
export const FRONTIER_CAMP_MODEL_PATHS: readonly string[] = [
  CAMP_KIT_PATHS.poor,
  CAMP_KIT_PATHS.armed,
  CAMP_KIT_PATHS.fortified,
  CAMP_KIT_PATHS.dreaded,
];
export const campModelIndex = (might: number): number => {
  if (!FRONTIER_CAMP_MODEL_PATHS[might - 1]) throw new Error(`No camp is built for might ${might}`);
  return might - 1;
};
export const SUPPLY_POST_MODEL_PATH = CAMP_KIT_PATHS.freed;

const stragglerPath = (model: FrontierSpecies) => modelPath(`frontier/stragglers/${model}.glb`);
const riggedBeastPath = (species: FrontierSpecies) => modelPath(`frontier/rigged/beast-${species}.glb`);

export const FRONTIER_BEASTS = {
  troll: { path: riggedBeastPath("troll") },
  wyvern: { path: riggedBeastPath("wyvern") },
  hydra: { path: riggedBeastPath("hydra") },
  wraith: { path: riggedBeastPath("wraith") },
  cyclops: { path: riggedBeastPath("cyclops") },
  ammit: { path: riggedBeastPath("ammit") },
  basilisk: { path: riggedBeastPath("basilisk") },
  "dark-fey": { path: riggedBeastPath("dark-fey") },
  balrog: { path: riggedBeastPath("balrog") },
  colossus: { path: riggedBeastPath("colossus") },
  warlock: { path: riggedBeastPath("warlock") },
  banshee: { path: riggedBeastPath("banshee") },
  golem: { path: riggedBeastPath("golem") },
  kappa: { path: riggedBeastPath("kappa") },
  tarrasque: { path: riggedBeastPath("tarrasque") },
  lich: { path: riggedBeastPath("lich") },
  ettin: { path: riggedBeastPath("ettin") },
  kitsune: { path: riggedBeastPath("kitsune") },
  minotaur: { path: riggedBeastPath("minotaur") },
  scout: { path: stragglerPath("scout") },
  knight: { path: stragglerPath("knight") },
  archer: { path: stragglerPath("archer") },
} as const satisfies Record<FrontierSpecies, { readonly path: string }>;

export const FRONTIER_BEAST_SPECIES = Object.keys(FRONTIER_BEASTS) as FrontierSpecies[];

export const FALLEN_REALM_MODEL_PATHS = RUIN_KIT_PATHS;
export const SITE_LANDMARK_MODEL_INDEX = 0;
export const ruinVariantModelIndex = (variant: RuinVariant): number => variant;

export interface FrontierSiteComposition {
  readonly baseScale: number;
  readonly baseZ: number;
  readonly beastZ: number;
  readonly beastY: number;
}

const DEFAULT_SITE_COMPOSITION: FrontierSiteComposition = {
  baseScale: 0,
  baseZ: 0,
  beastZ: 0,
  beastY: 0,
};

const GUARDED_SITE_COMPOSITIONS = {
  Camp: {
    baseScale: 1,
    baseZ: 0,
    beastZ: 0.22,
    beastY: 0,
  },
  Ruin: {
    baseScale: 1,
    baseZ: 0,
    beastZ: 0,
    beastY: 0,
  },
  Rift: {
    baseScale: 1,
    baseZ: 0,
    beastZ: 0,
    beastY: 0.2,
  },
  Beasts: DEFAULT_SITE_COMPOSITION,
  VeilBoss: DEFAULT_SITE_COMPOSITION,
  DeepShadow: DEFAULT_SITE_COMPOSITION,
} as const satisfies Record<SiteKind, FrontierSiteComposition>;

/** Every landmark and guard shares its tile center. The fey clears the rift crown. */
export function frontierSiteComposition(category: StructureType): FrontierSiteComposition {
  if (!isGuardedSite(category)) return DEFAULT_SITE_COMPOSITION;
  return GUARDED_SITE_COMPOSITIONS[siteKindOf(category)];
}
