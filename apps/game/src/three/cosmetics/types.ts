import type { TroopTier, TroopType, StructureType } from "@bibliothecadao/types";
import type { ModelType } from "../types/army";

export type CosmeticCategory = "army-skin" | "structure-skin";

export interface CosmeticRegistryEntry {
  id: string;
  category: CosmeticCategory;
  /** Base entities that can use this cosmetic (e.g. troop types). */
  appliesTo: string[];
  /** Primary GLTF or texture assets that need to be preloaded. */
  assetPaths: string[];
  /** Optional metadata for downstream systems (FX intensity etc.). */
  metadata?: Record<string, unknown>;
}

export interface ArmyCosmeticParams {
  owner: string | bigint | undefined;
  troopType: TroopType;
  tier: TroopTier;
  defaultModelType: ModelType;
}

export interface StructureCosmeticParams {
  owner: string | bigint | undefined;
  structureType: StructureType;
  stage?: number;
  defaultModelKey: string;
}

export interface ResolvedCosmeticSkin {
  cosmeticId: string;
  assetPaths: string[];
  isFallback: boolean;
  modelType?: ModelType;
  modelKey?: string;
  registryEntry?: CosmeticRegistryEntry;
}

export interface CosmeticResolutionResult {
  skin: ResolvedCosmeticSkin;
  metadata?: Record<string, unknown>;
}
