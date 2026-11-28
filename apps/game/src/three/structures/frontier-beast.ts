import { isGuardedSite, readFrontierBeast, siteKindOf, type SiteKind } from "@bibliothecadao/eternum";
import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import {
  BEASTS,
  DEEP_BEASTS,
  DEEPLESS_FOURTH_LAYER_BEASTS,
  StructureType,
  beastModel,
  type BeastModel,
} from "@bibliothecadao/types";
import type { FrontierSpecies, FrontierBeast } from "@bibliothecadao/eternum";
import { REALM_SUPPORT_PATHS } from "./realm-support-kit";
import { RUIN_KIT_PATHS, RUIN_VARIANTS, ruinKitPath, type RuinVariant } from "./ruin-kit";
import { modelPath } from "../utils/model-url";
export { beastBand, frontierBeast, type FrontierSpecies, type FrontierBeast } from "@bibliothecadao/eternum";

export const FALLEN_REALM_RUIN_PATH = ruinKitPath(0);
export const FRONTIER_CAMP_MODEL_PATH = REALM_SUPPORT_PATHS.camp;
export const SUPPLY_POST_MODEL_PATH = REALM_SUPPORT_PATHS["supply-yard"];
export const SUPPLY_POST_STANDARD = { scale: 1, x: -0.32, y: 0, z: 0.92 } as const;

interface FrontierBeastEntry {
  readonly path: string;
  readonly rigged?: true;
}

export const FRONTIER_BEASTS = {
  troll: { path: modelPath("frontier/beast-troll.glb") },
  wyvern: { path: modelPath("frontier/rigged/beast-dragon.glb"), rigged: true },
  hydra: { path: modelPath("frontier/beast-hydra.glb") },
  wraith: { path: modelPath("frontier/rigged/beast-wraith.glb"), rigged: true },
  cyclops: { path: modelPath("frontier/rigged/beast-brute.glb"), rigged: true },
  ammit: { path: modelPath("frontier/beast-ammit.glb") },
  basilisk: { path: modelPath("frontier/beast-basilisk.glb") },
  "dark-fey": { path: modelPath("frontier/rigged/beast-dark-fey.glb"), rigged: true },
  balrog: { path: modelPath("frontier/beast-balrog.glb") },
  colossus: { path: modelPath("frontier/beast-colossus.glb") },
  warlock: { path: modelPath("frontier/beast-warlock.glb") },
  banshee: { path: modelPath("frontier/beast-banshee.glb") },
  golem: { path: modelPath("frontier/rigged/beast-golem.glb"), rigged: true },
  kappa: { path: modelPath("frontier/beast-kappa.glb") },
  tarrasque: { path: modelPath("frontier/beast-tarrasque.glb") },
  lich: { path: modelPath("frontier/beast-lich.glb") },
  ettin: { path: modelPath("frontier/beast-ettin.glb") },
  kitsune: { path: modelPath("frontier/beast-kitsune.glb") },
  minotaur: { path: modelPath("frontier/beast-minotaur.glb") },
} as const satisfies Record<FrontierSpecies, FrontierBeastEntry>;

export type RiggedBeastSpecies = {
  [K in FrontierSpecies]: (typeof FRONTIER_BEASTS)[K] extends { readonly rigged: true } ? K : never;
}[FrontierSpecies];

export type StaticBeastSpecies = Exclude<FrontierSpecies, RiggedBeastSpecies>;

const BEAST_ORDER = Object.keys(FRONTIER_BEASTS) as FrontierSpecies[];

export const isRiggedBeastSpecies = (species: FrontierSpecies): species is RiggedBeastSpecies =>
  "rigged" in FRONTIER_BEASTS[species] && FRONTIER_BEASTS[species].rigged === true;

export const RIGGED_FRONTIER_BEAST_SPECIES: readonly RiggedBeastSpecies[] = BEAST_ORDER.filter(isRiggedBeastSpecies);

export const STATIC_FRONTIER_BEAST_SPECIES: readonly StaticBeastSpecies[] = BEAST_ORDER.filter(
  (species): species is StaticBeastSpecies => !isRiggedBeastSpecies(species),
);

export const largestBeastScale = (species: BeastModel): number => {
  const rows = [
    ...Object.values(BEASTS),
    ...Object.values(DEEPLESS_FOURTH_LAYER_BEASTS),
    ...Object.values(DEEP_BEASTS),
  ];
  const scales = rows.filter((row) => beastModel(row) === species).map((row) => row.scale);
  if (scales.length === 0) throw new Error(`No beast row stands on the ${species} model`);
  return Math.max(...scales);
};
export const FRONTIER_BEAST_PATHS = BEAST_ORDER.map((beast) => FRONTIER_BEASTS[beast].path);
export const FALLEN_REALM_MODEL_PATHS = [FALLEN_REALM_RUIN_PATH, ...FRONTIER_BEAST_PATHS, ...RUIN_KIT_PATHS.slice(1)];
export const SITE_LANDMARK_MODEL_INDEX = 0;
export const SUPPLY_POST_MODEL_INDEX = 1 + FRONTIER_BEAST_PATHS.length;
export const frontierBeastModelIndex = (beast: FrontierSpecies): number => 1 + BEAST_ORDER.indexOf(beast);
export const ruinVariantModelIndex = (variant: RuinVariant): number =>
  variant === 0 ? SITE_LANDMARK_MODEL_INDEX : 1 + FRONTIER_BEAST_PATHS.length + (variant - 1);
export const FALLEN_REALM_VARIANT_MODEL_INDICES: readonly number[] = RUIN_VARIANTS.map(ruinVariantModelIndex);

/** Standing models disappear after a clear; history can still name the same encounter. */
export function readStandingFrontierBeast(
  store: Pick<NativeFactStore, "get">,
  gameId: number,
  entityId: number,
): FrontierBeast | undefined {
  if (store.get("ExpeditionSite", { game_id: gameId, entity_id: entityId })?.clear) return undefined;
  return readFrontierBeast(store, gameId, entityId);
}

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
} as const satisfies Record<SiteKind, FrontierSiteComposition>;

/** Every landmark and guard shares its tile center. The fey clears the rift crown. */
export function frontierSiteComposition(category: StructureType): FrontierSiteComposition {
  if (!isGuardedSite(category)) return DEFAULT_SITE_COMPOSITION;
  return GUARDED_SITE_COMPOSITIONS[siteKindOf(category)];
}
