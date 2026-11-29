import { BiomeType } from "@bibliothecadao/types";
import { describe, expect, it } from "vitest";

import { TerrainField } from "./terrain-field";
import {
  TERRAIN_PROP_ARCHETYPE_IDS,
  TERRAIN_PROP_PAGE_SLOT_CAPACITY,
  type TerrainPropArchetypeId,
} from "./terrain-prop-catalog";
import { prepareTerrainPropInstances } from "./terrain-props";
import type { TerrainPageRequest } from "./terrain-types";
import { createTerrainBenchmarkFixture } from "./verification/terrain-benchmark-fixture";
import { buildWorldmapTerrainPageRequests } from "./worldmap-procedural-terrain";

const PAGE_SIZE = 24;
const PAGE_ORIGIN = { col: -12, row: -12 };
const HOMOGENEOUS_CENTER_PAGE_KEY = `${PAGE_ORIGIN.row},${PAGE_ORIGIN.col}`;
const PERSONAL_LAYERS = [1, 2] as const;
const CAPACITY_CLIMATE_SEEDS = [
  [137, 991],
  [1, 1],
  [13, 97],
  [997, 123],
  [4093, 8191],
  [42, 4242],
  [111, 777],
  [6257, 3571],
] as const;

describe("terrain prop page slot capacity", () => {
  it("holds the densest balanced and homogeneous production pages with headroom, without runtime buffer growth", () => {
    const fixture = createTerrainBenchmarkFixture();
    const demand = new Map<TerrainPropArchetypeId, number>();
    const record = (request: TerrainPageRequest) => {
      for (const instance of prepareTerrainPropInstances(request, new TerrainField(request))) {
        demand.set(instance.archetype, (demand.get(instance.archetype) ?? 0) + 1);
      }
    };
    const maximum = new Map<TerrainPropArchetypeId, number>();
    const measure = (requests: readonly TerrainPageRequest[]) => {
      for (const request of requests) {
        demand.clear();
        record(request);
        demand.forEach((count, archetype) => maximum.set(archetype, Math.max(maximum.get(archetype) ?? 0, count)));
      }
    };

    measure(pageRequests(Array.from(fixture.pages.values()).flat(), fixture.climate));
    for (const [elevationSeed, moistureSeed] of CAPACITY_CLIMATE_SEEDS) {
      const climate = { ...fixture.climate, elevation_seed: elevationSeed, moisture_seed: moistureSeed };
      for (const biome of Object.values(BiomeType)) {
        if (biome === BiomeType.None) continue;
        const block = pageRequests(homogeneousBlockCells(biome), climate);
        measure(block.filter((request) => request.pageKey === HOMOGENEOUS_CENTER_PAGE_KEY));
      }
      for (const layer of PERSONAL_LAYERS) {
        const block = pageRequests(homogeneousBlockCells(BiomeType.Grassland, layer), climate);
        measure(block.filter((request) => request.pageKey === HOMOGENEOUS_CENTER_PAGE_KEY));
      }
    }

    const misfits: string[] = [];
    for (const archetype of TERRAIN_PROP_ARCHETYPE_IDS) {
      const capacity = TERRAIN_PROP_PAGE_SLOT_CAPACITY[archetype];
      const densest = maximum.get(archetype) ?? 0;
      if (densest > capacity) misfits.push(`${archetype}: densest page ${densest} over its ${capacity} slots`);
      // Draws are packed, but oversized slots still waste reserved GPU storage; re-measure after placement changes.
      // The table carries 1.5× the maximum over these fixtures and eight climate seed pairs, so this floor
      // trips only after a density retune, not on seed variance.
      if (densest < capacity * 0.4)
        misfits.push(`${archetype}: densest page ${densest} under 40% of its ${capacity} slots`);
    }
    expect(misfits).toEqual([]);
  }, 60_000);

  it("keeps every prop kind within its slot on a page denser than any measured, for every biome and layer", () => {
    // The realm view draws its whole board as one page, larger than a world page: nine pages of one biome in one.
    const [elevationSeed, moistureSeed] = CAPACITY_CLIMATE_SEEDS[0];
    const climate = {
      ...createTerrainBenchmarkFixture().climate,
      elevation_seed: elevationSeed,
      moisture_seed: moistureSeed,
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
      for (const request of pageRequests(cells, climate, PAGE_SIZE * 3)) {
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
  cells: ReadonlyArray<{ biomeKey: string; col: number; occupied: boolean; row: number; surfacePresentation?: 1 | 2 }>,
  climate: ReturnType<typeof createTerrainBenchmarkFixture>["climate"],
  pageSize = PAGE_SIZE,
): TerrainPageRequest[] {
  return buildWorldmapTerrainPageRequests({
    cells,
    climate,
    mapCenter: 0,
    pageHeight: pageSize,
    pageOrigin:
      pageSize === PAGE_SIZE ? PAGE_ORIGIN : { col: PAGE_ORIGIN.col - PAGE_SIZE, row: PAGE_ORIGIN.row - PAGE_SIZE },
    pageWidth: pageSize,
    subdivisions: 2,
  });
}

/** A 3×3-page block of one biome so the centre page sees the densest possible neighbourhood on every side. */
function homogeneousBlockCells(biome: BiomeType, surfacePresentation?: 1 | 2) {
  const span = PAGE_SIZE * 3;
  return Array.from({ length: span * span }, (_, index) => ({
    ...(surfacePresentation ? { surfacePresentation } : {}),
    biomeKey: biome,
    col: PAGE_ORIGIN.col - PAGE_SIZE + (index % span),
    occupied: false,
    row: PAGE_ORIGIN.row - PAGE_SIZE + Math.floor(index / span),
  }));
}
