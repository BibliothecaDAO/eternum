import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { isProceduralShipPath, resolveProceduralShipKit } from "../characters/ships/ship-kit";
import { isCampKitPath, resolveProceduralCampKit } from "./camp-kit";
import { isProceduralOutpostKitPath, resolveProceduralOutpostKit } from "./outpost-kit";
import { isRealmBuildingKitPath, resolveRealmBuildingKit } from "./realm-building-kit";
import { isProceduralRealmKitPath, resolveProceduralRealmKit } from "./realm-kit";
import { isRealmSupportKitPath, resolveProceduralRealmSupportKit } from "./realm-support-kit";
import { isProceduralRewardTilePath, resolveProceduralRewardTileKit } from "./reward-tile-kit";
import { isRuinKitPath, resolveProceduralRuinKit } from "./ruin-kit";
import { createSpireKit, SPIRE_MODEL_PATH } from "./spire-kit";
import { isWellShrineKitPath, resolveProceduralWellShrineKit } from "./well-shrine-kit";

export function isProceduralModelPath(path: string): boolean {
  return (
    isProceduralRealmKitPath(path) ||
    isRuinKitPath(path) ||
    isRealmBuildingKitPath(path) ||
    isRealmSupportKitPath(path) ||
    isWellShrineKitPath(path) ||
    isProceduralOutpostKitPath(path) ||
    isCampKitPath(path) ||
    path === SPIRE_MODEL_PATH ||
    isProceduralRewardTilePath(path) ||
    isProceduralShipPath(path)
  );
}

export function resolveProceduralModel(path: string): GLTF | null {
  return (
    resolveProceduralRuinKit(path) ??
    resolveProceduralRealmKit(path) ??
    resolveRealmBuildingKit(path) ??
    resolveProceduralRealmSupportKit(path) ??
    resolveProceduralWellShrineKit(path) ??
    resolveProceduralOutpostKit(path) ??
    resolveProceduralCampKit(path) ??
    (path === SPIRE_MODEL_PATH ? createSpireKit() : null) ??
    resolveProceduralRewardTileKit(path) ??
    resolveProceduralShipKit(path)
  );
}
