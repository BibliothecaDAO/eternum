import { BuildingType, StructureType } from "@bibliothecadao/types";
import type { GameModeId } from "@/config/game-modes";
import { frontierPaintedBuildingPath } from "../structures/frontier-painted-buildings";
import { BUILDINGS_GROUPS, buildingModelPaths, getStructureModelPaths } from "./scene-constants";

function resolveBuildingModelPaths(undrawn: readonly BuildingType[]) {
  const paths = buildingModelPaths();
  const buildings: Partial<Record<BuildingType, string>> = { ...paths[BUILDINGS_GROUPS.BUILDINGS] };
  for (const building of undrawn) delete buildings[building];
  return { ...paths, [BUILDINGS_GROUPS.BUILDINGS]: buildings };
}

function frontierBuildingModels() {
  const paths = resolveBuildingModelPaths([BuildingType.ResourceFish, BuildingType.ResourceResearch]);
  for (const key of Object.keys(paths[BUILDINGS_GROUPS.BUILDINGS])) {
    const type = Number(key) as BuildingType;
    const painted = frontierPaintedBuildingPath(type);
    if (painted) paths[BUILDINGS_GROUPS.BUILDINGS][type] = painted;
  }
  return paths;
}

function frontierStructureModels() {
  const paths = getStructureModelPaths();
  paths[StructureType.Camp] = [];
  return paths;
}

interface ModeModelPaths {
  structureModelPaths: ReturnType<typeof getStructureModelPaths>;
  buildingModelPaths: ReturnType<typeof resolveBuildingModelPaths>;
}

export const MODE_MODEL_PATHS: Record<GameModeId, ModeModelPaths> = {
  blitz: {
    structureModelPaths: getStructureModelPaths(),
    buildingModelPaths: resolveBuildingModelPaths([BuildingType.ResourceResearch]),
  },
  frontier: { structureModelPaths: frontierStructureModels(), buildingModelPaths: frontierBuildingModels() },
};
