import type { TerrainPageRequest } from "@/three/terrain/terrain-types";
import {
  buildWorldmapTerrainPageRequest,
  buildWorldmapTerrainRoadSegments,
  partitionWorldmapTerrainPages,
} from "@/three/terrain/worldmap-page-requests";
import type { WorldmapProceduralPresentationInput } from "@/three/terrain/worldmap-procedural-terrain";

export const buildWorldmapTerrainPageRequests = (input: WorldmapProceduralPresentationInput): TerrainPageRequest[] => {
  const partition = partitionWorldmapTerrainPages(input);
  const roadSegments = buildWorldmapTerrainRoadSegments(input, partition);
  return partition.pages.map((page) => buildWorldmapTerrainPageRequest(input, partition, page, roadSegments));
};
