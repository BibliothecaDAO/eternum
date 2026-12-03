import type { BiomeType } from "@bibliothecadao/types";
import type { TerrainPageRequest } from "@/three/terrain/terrain-types";
import { resolveSettlementLandCell } from "@/three/terrain/terrain-settlement-ground";
import { isExploredCell } from "@/three/terrain/terrain-cell";

interface TerrainLabPreview {
  biome: BiomeType | "fixture" | "ethereal";
  fog: "fixture" | "clear" | "frontier" | "covered";
}

export const DEFAULT_TERRAIN_LAB_PREVIEW: TerrainLabPreview = {
  biome: "fixture",
  fog: "fixture",
};

export function buildTerrainLabRequest(
  request: TerrainPageRequest,
  preview: TerrainLabPreview,
  selected: { col: number; row: number },
  localMode = false,
): TerrainPageRequest {
  const cells = request.cells.map((cell) => {
    const explored =
      preview.fog === "fixture"
        ? isExploredCell(cell)
        : preview.fog === "clear" || (preview.fog === "frontier" && cell.col <= selected.col);
    // Ethereal changes presentation; retain fixture biomes for gameplay and exploration diagnostics.
    const biome =
      preview.biome === "fixture" || preview.biome === "ethereal" ? (cell.biome ?? cell.previewBiome) : preview.biome;
    if (explored && biome === null) throw new Error(`Lab tile ${cell.col},${cell.row} has no biome to reveal`);
    return { ...cell, biome: explored ? biome : null, previewBiome: biome };
  });
  return {
    ...request,
    surfacePresentation: preview.biome === "ethereal" ? "ethereal" : "world",
    cells:
      localMode && preview.biome !== "ethereal"
        ? cells.map((cell) => (cell.surfacePresentation === "ethereal" ? cell : resolveSettlementLandCell(cell)))
        : cells,
  };
}
