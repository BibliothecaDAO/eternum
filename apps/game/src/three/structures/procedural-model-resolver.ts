import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { isProceduralShipPath, resolveProceduralShipKit } from "../characters/ships/ship-kit";
import { isCampKitPath, resolveProceduralCampKit } from "./camp-kit";
import { isNatureKitPath, resolveNatureKit } from "./nature-kit";
import { isProceduralOutpostKitPath, resolveProceduralOutpostKit } from "./outpost-kit";
import { isRealmBuildingKitPath, resolveRealmBuildingKit } from "./realm-building-kit";
import { isProceduralRealmKitPath, resolveProceduralRealmKit } from "./realm-kit";
import { isRealmSupportKitPath, resolveProceduralRealmSupportKit } from "./realm-support-kit";
import { isRealmViewKitPath, resolveRealmViewKit } from "./realm-view-kit";
import { isProceduralRewardTilePath, resolveProceduralRewardTileKit } from "./reward-tile-kit";
import { isRuinKitPath, resolveProceduralRuinKit } from "./ruin-kit";
import { createSpireKit, isSpireModelPath, parseSpireModelPath } from "./spire-kit";
import { parseStarknetRealmKitPath } from "./starknet-realm-kit";
import { isWellShrineKitPath, resolveProceduralWellShrineKit } from "./well-shrine-kit";

export function isProceduralModelPath(path: string): boolean {
  return (
    isProceduralRealmKitPath(path) ||
    parseStarknetRealmKitPath(path) !== null ||
    isRealmViewKitPath(path) ||
    isRuinKitPath(path) ||
    isRealmBuildingKitPath(path) ||
    isRealmSupportKitPath(path) ||
    isNatureKitPath(path) ||
    isWellShrineKitPath(path) ||
    isProceduralOutpostKitPath(path) ||
    isCampKitPath(path) ||
    isSpireModelPath(path) ||
    isProceduralRewardTilePath(path) ||
    isProceduralShipPath(path)
  );
}

export function resolveProceduralModel(path: string): GLTF | null {
  const spireLayer = parseSpireModelPath(path);
  return (
    resolveProceduralRuinKit(path) ??
    resolveProceduralRealmKit(path) ??
    resolveRealmViewKit(path) ??
    resolveRealmBuildingKit(path) ??
    resolveProceduralRealmSupportKit(path) ??
    resolveNatureKit(path) ??
    resolveProceduralWellShrineKit(path) ??
    resolveProceduralOutpostKit(path) ??
    resolveProceduralCampKit(path) ??
    (spireLayer ? createSpireKit(spireLayer) : null) ??
    resolveProceduralRewardTileKit(path) ??
    resolveProceduralShipKit(path)
  );
}
