import { buildWorldmapTerrainPageRequests } from "@/testing/worldmap-page-requests";
import { BiomeType } from "@bibliothecadao/types";
import { describe, expect, it } from "vitest";

import { TerrainField } from "./terrain-field";
import { TERRAIN_PROP_PAGE_SLOT_CAPACITY, type TerrainPropArchetypeId } from "./terrain-prop-catalog";
import { prepareTerrainPropInstances } from "./terrain-props";
import type { TerrainPageRequest } from "./terrain-types";
import { createTerrainBenchmarkFixture } from "./verification/terrain-benchmark-fixture";

const PAGE_SIZE = 24;
const PAGE_ORIGIN = { col: -12, row: -12 };
const PERSONAL_LAYERS = [1, 2, "deep"] as const;
const CLIMATE_SEED = { elevation_seed: 137, moisture_seed: 991 };

describe("terrain prop page slot capacity", () => {
  it("keeps every prop kind within its slot on a realm-sized page of every biome and layer", () => {
    // The realm view draws its whole board as one page, larger than a world page: nine pages of one biome in one.
    const climate = {
      ...createTerrainBenchmarkFixture().climate,
      ...CLIMATE_SEED,
      layerCentre: { col: 0, row: 0 },
      deepBoard: { centre: { col: 0, row: 0 }, edge: 20, ringSpacing: 5, troopsLostByRing: [500, 400, 300, 200, 100] },
    };
    const capped = new Set<TerrainPropArchetypeId>();
    const blocks = [
      ...Object.values(BiomeType)
        .filter((biome) => biome !== BiomeType.None)
        .map((biome) => ({ name: biome, cells: homogeneousBlockCells(biome) })),
      ...PERSONAL_LAYERS.map((layer) => ({
        name: `layer ${layer}`,
        cells: homogeneousBlockCells(BiomeType.Grassland, layer),
      })),
    ];
    for (const { name, cells } of blocks) {
      for (const request of pageRequests(cells, climate)) {
        const placed = new Map<TerrainPropArchetypeId, number>();
        for (const { archetype } of prepareTerrainPropInstances(request, new TerrainField(request))) {
          placed.set(archetype, (placed.get(archetype) ?? 0) + 1);
        }
        placed.forEach((count, archetype) => {
          expect(count, `${name} ${archetype}`).toBeLessThanOrEqual(TERRAIN_PROP_PAGE_SLOT_CAPACITY[archetype]);
          if (count === TERRAIN_PROP_PAGE_SLOT_CAPACITY[archetype]) capped.add(archetype);
        });
      }
    }
    // The generator's cap, not the measurement, is what bounds these pages.
    expect(capped.size).toBeGreaterThan(0);
  }, 60_000);
});

function pageRequests(
  cells: ReadonlyArray<{
    biomeKey: string;
    col: number;
    occupied: boolean;
    row: number;
    surfacePresentation?: 1 | 2 | "deep";
  }>,
  climate: ReturnType<typeof createTerrainBenchmarkFixture>["climate"],
): TerrainPageRequest[] {
  return buildWorldmapTerrainPageRequests({
    cells,
    climate,
    mapCenter: 0,
    pageHeight: PAGE_SIZE * 3,
    pageOrigin: { col: PAGE_ORIGIN.col - PAGE_SIZE, row: PAGE_ORIGIN.row - PAGE_SIZE },
    pageWidth: PAGE_SIZE * 3,
    subdivisions: 2,
  });
}

/** A 3×3-page block of one biome so the centre page sees the densest possible neighbourhood on every side. */
function homogeneousBlockCells(biome: BiomeType, surfacePresentation?: 1 | 2 | "deep") {
  const span = PAGE_SIZE * 3;
  return Array.from({ length: span * span }, (_, index) => ({
    ...(surfacePresentation ? { surfacePresentation } : {}),
    biomeKey: biome,
    col: PAGE_ORIGIN.col - PAGE_SIZE + (index % span),
    occupied: false,
    row: PAGE_ORIGIN.row - PAGE_SIZE + Math.floor(index / span),
  }));
}
