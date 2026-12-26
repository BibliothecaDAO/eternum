import { Biome, NEUTRAL_BIOME_CLIMATE } from "@bibliothecadao/eternum";
import { BiomeType, StructureType } from "@bibliothecadao/types";
import { describe, expect, it, vi } from "vitest";

import { findNearestTerrainHex, terrainHexToWorld } from "./terrain-coordinates";
import { TerrainField } from "./terrain-field";
import { applySettlementIslands } from "./terrain-settlement-ground";
import { groundHeightOfCell } from "./terrain-surface";
import type { TerrainCellInput, TerrainPageRequest } from "./terrain-types";
import { isTerrainWaterBiome, isTerrainWaterCovered, TERRAIN_WATER_LEVEL } from "./terrain-water";
import { isExploredCell } from "@/three/terrain/terrain-cell";

describe("TerrainField", () => {
  it("is deterministic and keeps projected biome authoritative at cell centers", () => {
    const request = createRequest([cell(0, 0, BiomeType.Snow), cell(1, 0, BiomeType.TropicalRainForest)]);
    const field = new TerrainField(request);
    const center = terrainHexToWorld(0, 0);

    expect(field.sampleVisual(center.x, center.z)).toEqual(field.sampleVisual(center.x, center.z));
    expect(field.sampleVisual(center.x, center.z).biome).toBe(BiomeType.Snow);
    expect(field.getBiomeMismatchCount()).toBeGreaterThan(0);
  });

  it("returns the visible water surface for placement and preserves the seabed for terrain generation", () => {
    const field = new TerrainField(createRequest([cell(0, 0, BiomeType.DeepOcean)]));
    expect(field.sampleVertex(0, 0).height).toBeLessThan(-0.055);
    expect(field.sampleSurface(0, 0)).toMatchObject({ height: -0.055, normal: [0, 1, 0] });
    expect(field.sampleHeight(0, 0)).toBe(-0.055);
  });

  it("agrees with the one ground rule at every tile's centre, a reclaimed, ethereal or unknown tile among them", () => {
    const request = applySettlementIslands(
      createRequest([
        cell(0, 0, BiomeType.Grassland),
        cell(1, 0, BiomeType.Snow),
        cell(2, 0, BiomeType.Ocean),
        cell(3, 0, BiomeType.Ocean),
        cell(4, 0, BiomeType.Ocean, true),
        { ...cell(0, 1, BiomeType.Bare), surfacePresentation: "ethereal" },
        unknownCell(1, 1, BiomeType.Ocean),
      ]),
    );
    const field = new TerrainField(request);

    for (const drawn of request.cells) {
      const center = terrainHexToWorld(drawn.col, drawn.row);
      const rule = groundHeightOfCell({
        explored: isExploredCell(drawn),
        biome: drawn.biome,
        ethereal: drawn.surfacePresentation !== undefined,
      });
      expect(field.sampleHeight(center.x, center.z)).toBeCloseTo(rule, 6);
    }
  });

  it("matches generated terrain geometry for placement across biomes and boundaries", () => {
    const biomes = Object.values(BiomeType).filter((biome) => biome !== BiomeType.None);
    const cells = biomes.map((biome, index) =>
      cell((index % 5) - 2, Math.floor(index / 5) - 2, biome, index % 3 === 0),
    );
    const field = new TerrainField(createRequest(cells));
    const offsets = [
      [0, 0],
      [0.5, -0.4],
      [-0.86, 0.5],
      [Math.sqrt(3) / 2, 0],
      [20, 20],
    ];

    for (const owner of cells) {
      const center = terrainHexToWorld(owner.col, owner.row);
      for (const [offsetX, offsetZ] of offsets) {
        const x = center.x + offsetX;
        const z = center.z + offsetZ;
        const vertex = field.sampleVertex(x, z);
        const water = isTerrainWaterCovered(vertex.height) && (isTerrainWaterBiome(vertex.biome) || vertex.shore > 0);
        expect(field.sampleSurface(x, z)).toEqual({
          biome: vertex.biome,
          height: water ? TERRAIN_WATER_LEVEL : vertex.height,
          normal: water ? [0, 1, 0] : vertex.normal,
        });
        expect(field.sampleHeight(x, z)).toBe(field.sampleSurface(x, z).height);
      }
    }
  });

  it("keeps material brightness consistent inside a uniform biome", () => {
    const field = new TerrainField(
      createRequest([cell(0, 0, BiomeType.Beach), cell(1, 0, BiomeType.Beach), cell(0, 1, BiomeType.Beach)]),
    );
    const samples = [0, 0.25, 0.5, 0.75].map((x) => field.sampleVertex(x, 0).color[0]);
    expect(Math.min(...samples)).toBeGreaterThan(Math.max(...samples) * 0.7);
  });

  it("produces identical shared-edge samples from adjacent page ownership", () => {
    const leftCell = cell(0, 0, BiomeType.Grassland);
    const rightCell = cell(1, 0, BiomeType.TemperateDeciduousForest);
    const left = new TerrainField(createRequest([leftCell], [rightCell], "left"));
    const right = new TerrainField(createRequest([rightCell], [leftCell], "right"));
    const leftCenter = terrainHexToWorld(0, 0);
    const rightCenter = terrainHexToWorld(1, 0);
    const sharedX = (leftCenter.x + rightCenter.x) / 2;
    const sharedZ = (leftCenter.z + rightCenter.z) / 2;
    const owner = findNearestTerrainHex(sharedX, sharedZ);

    expect(left.sampleSurface(sharedX, sharedZ)).toEqual(right.sampleSurface(sharedX, sharedZ));
    expect(left.samplePropDensityContext(sharedX, sharedZ, owner)).toEqual(
      right.samplePropDensityContext(sharedX, sharedZ, owner),
    );
    expect(left.sampleVegetationField(sharedX, sharedZ, owner)).toEqual(
      right.sampleVegetationField(sharedX, sharedZ, owner),
    );
  });

  it("blends climate and biome influence continuously across an edge", () => {
    const grassland = cell(0, 0, BiomeType.Grassland);
    const rainforest = cell(1, 0, BiomeType.TropicalRainForest);
    const field = new TerrainField(createRequest([grassland, rainforest]));
    const left = terrainHexToWorld(grassland.col, grassland.row);
    const right = terrainHexToWorld(rainforest.col, rainforest.row);
    const sample = field.samplePropDensityContext((left.x + right.x) / 2, (left.z + right.z) / 2, grassland);

    expect(sample.biomeInfluences).toHaveLength(2);
    expect(sample.biomeInfluences.reduce((total, influence) => total + influence.weight, 0)).toBeCloseTo(1, 12);
    expect(sample.moisture).toBeGreaterThanOrEqual(0);
    expect(sample.moisture).toBeLessThanOrEqual(1);
    expect(sample.patchiness).toBeGreaterThanOrEqual(0);
    expect(sample.patchiness).toBeLessThanOrEqual(1);
    const groundWeights = field.sampleVertex((left.x + right.x) / 2, (left.z + right.z) / 2).groundWeights;
    expect(groundWeights.reduce((total, weight) => total + weight, 0)).toBeCloseTo(1, 10);
  });

  it("derives canopy, understory, debris, and gaps from one deterministic vegetation field", () => {
    const rainforest = cell(0, 0, BiomeType.TropicalRainForest);
    const grassland = cell(3, 0, BiomeType.Grassland);
    const field = new TerrainField(createRequest([rainforest, grassland]));
    const forestCenter = terrainHexToWorld(rainforest.col, rainforest.row);
    const grassCenter = terrainHexToWorld(grassland.col, grassland.row);
    const forest = field.sampleVegetationField(forestCenter.x, forestCenter.z, rainforest);
    const open = field.sampleVegetationField(grassCenter.x, grassCenter.z, grassland);

    expect(field.sampleVegetationField(forestCenter.x, forestCenter.z, rainforest)).toEqual(forest);
    expect(forest.canopyCover).toBeGreaterThan(open.canopyCover);
    expect(forest.debrisCover).toBeGreaterThan(open.debrisCover);
    expect(Object.values(forest).every((value) => value >= 0 && value <= 1)).toBe(true);
  });

  it("distinguishes mature forest interiors from regenerating biome edges", () => {
    const rainforest = cell(0, 0, BiomeType.TropicalRainForest);
    const grassland = cell(1, 0, BiomeType.Grassland);
    const forestField = new TerrainField(createRequest([rainforest]));
    const edgeField = new TerrainField(createRequest([rainforest, grassland]));
    const forestCenter = terrainHexToWorld(rainforest.col, rainforest.row);
    const grassCenter = terrainHexToWorld(grassland.col, grassland.row);
    const edgePoint = {
      x: (forestCenter.x + grassCenter.x) / 2,
      z: (forestCenter.z + grassCenter.z) / 2,
    };
    const interior = forestField.sampleVegetationField(forestCenter.x, forestCenter.z, rainforest);
    const edge = edgeField.sampleVegetationField(edgePoint.x, edgePoint.z, rainforest);

    expect(edge.edgeStrength).toBeGreaterThan(interior.edgeStrength);
    expect(edge.successionStrength).toBeGreaterThan(interior.successionStrength);
    expect(interior.maturity).toBeGreaterThan(0);
    expect(Object.values(edge).every((value) => value >= 0 && value <= 1)).toBe(true);
  });

  it("uses the vegetation field to darken the floor beneath dense forest", () => {
    const rainforest = cell(0, 0, BiomeType.TropicalRainForest);
    const grassland = cell(3, 0, BiomeType.Grassland);
    const forestField = new TerrainField(createRequest([rainforest]));
    const openField = new TerrainField(createRequest([grassland]));
    const forestCenter = terrainHexToWorld(rainforest.col, rainforest.row);
    const grassCenter = terrainHexToWorld(grassland.col, grassland.row);
    const forestGround = forestField.sampleVertex(forestCenter.x, forestCenter.z).groundWeights;
    const openGround = openField.sampleVertex(grassCenter.x, grassCenter.z).groundWeights;

    expect(forestGround[4]).toBeGreaterThan(openGround[4]);
    expect(forestGround[3]).toBeLessThan(openGround[3]);
  });

  it("creates a soft prop-clearance falloff around occupied cells", () => {
    const occupied = cell(0, 0, BiomeType.Bare, true);
    const neighbor = cell(1, 0, BiomeType.Grassland);
    const field = new TerrainField(createRequest([occupied, neighbor]));
    const occupiedCenter = terrainHexToWorld(occupied.col, occupied.row);
    const neighborCenter = terrainHexToWorld(neighbor.col, neighbor.row);
    const nearStructure = field.samplePropDensityContext(occupiedCenter.x + 0.9, occupiedCenter.z, neighbor);
    const openGround = field.samplePropDensityContext(neighborCenter.x, neighborCenter.z, neighbor);

    expect(nearStructure.clearance).toBeGreaterThan(0);
    expect(nearStructure.clearance).toBeLessThan(openGround.clearance);
    expect(openGround.clearance).toBe(1);
  });

  it("turns routed ground into a compact vegetation-free road corridor", () => {
    const cells = Array.from({ length: 5 }, (_, col) => cell(col, 0, BiomeType.Grassland));
    const start = terrainHexToWorld(0, 0);
    const end = terrainHexToWorld(4, 0);
    const request = {
      ...createRequest(cells),
      roadSegments: [{ end: [end.x, end.z] as const, routeId: "west:east", start: [start.x, start.z] as const }],
    };
    const field = new TerrainField(request);
    const center = terrainHexToWorld(2, 0);
    const road = field.sampleVertex(center.x, center.z);
    const open = field.sampleVertex(center.x, center.z + 0.9);
    const roadDensity = field.samplePropDensityContext(center.x, center.z, cells[2]);
    const vergeDensity = field.samplePropDensityContext(center.x, center.z + 0.82, cells[2]);
    const naturalDensity = field.samplePropDensityContext(center.x, center.z + 1.5, cells[2]);

    expect(road.groundWeights[1]).toBeGreaterThan(open.groundWeights[1]);
    expect(road.groundWeights[3]).toBeLessThan(open.groundWeights[3]);
    expect(roadDensity.clearance).toBe(0);
    expect(vergeDensity.roadEdgeStrength).toBeGreaterThan(0.8);
    expect(vergeDensity.successionStrength).toBeGreaterThan(naturalDensity.successionStrength);
    expect(naturalDensity.roadEdgeStrength).toBe(0);
  });

  it("creates a pioneer regrowth ring beyond an occupied settlement core", () => {
    const occupiedCells = Array.from({ length: 5 }, (_, col) =>
      cell(col, 0, BiomeType.TemperateDeciduousForest, col === 0),
    );
    const openCells = occupiedCells.map((candidate) => ({ ...candidate, occupied: false }));
    const occupiedField = new TerrainField(createRequest(occupiedCells));
    const openField = new TerrainField(createRequest(openCells));
    const settlement = terrainHexToWorld(0, 0);
    const ringPoint = { x: settlement.x + 1.45, z: settlement.z };
    const regrowth = occupiedField.samplePropDensityContext(ringPoint.x, ringPoint.z, occupiedCells[1]);
    const undisturbed = openField.samplePropDensityContext(ringPoint.x, ringPoint.z, openCells[1]);
    const regrowthGround = occupiedField.sampleVertex(ringPoint.x, ringPoint.z).groundWeights;
    const openGround = openField.sampleVertex(ringPoint.x, ringPoint.z).groundWeights;
    const regrowthColor = occupiedField.sampleVertex(ringPoint.x, ringPoint.z).color;
    const openColor = openField.sampleVertex(ringPoint.x, ringPoint.z).color;

    expect(regrowth.settlementEdgeStrength).toBeGreaterThan(0.35);
    expect(regrowth.disturbanceStrength).toBeGreaterThan(0.2);
    expect(regrowth.successionStrength).toBeGreaterThan(undisturbed.successionStrength + 0.2);
    expect(regrowth.maturity).toBeLessThan(undisturbed.maturity);
    expect(regrowthGround).toEqual(openGround);
    expect(regrowthColor).toEqual(openColor);
  });

  it("draws the ground around a settlement it cannot place, without that settlement's footprint", () => {
    const report = vi.spyOn(console, "error").mockImplementation(() => {});
    const cells = Array.from({ length: 5 }, (_, col) => cell(col, 0, BiomeType.TemperateDeciduousForest, col === 0));
    const placed = createRequest(cells);
    const unplaceable = {
      ...placed,
      settlementAnchors: placed.settlementAnchors.map((anchor) => ({ ...anchor, structureType: 98 as StructureType })),
    };
    const open = { ...placed, settlementAnchors: [] };
    const beside = terrainHexToWorld(1, 0);
    const sample = (request: TerrainPageRequest) =>
      new TerrainField(request).samplePropDensityContext(beside.x, beside.z, cells[1]);

    expect(sample(unplaceable).settlementEdgeStrength).toBe(sample(open).settlementEdgeStrength);
    expect(sample(placed).settlementEdgeStrength).toBeGreaterThan(sample(open).settlementEdgeStrength);
    expect(report).toHaveBeenCalledOnce();
    report.mockRestore();
  });

  it("expands the settlement ecology footprint for higher-level Realms", () => {
    const cells = Array.from({ length: 5 }, (_, col) => cell(col, 0, BiomeType.TemperateDeciduousForest, col === 0));
    const settlementRequest = createRequest(cells);
    const empireRequest = {
      ...settlementRequest,
      settlementAnchors: settlementRequest.settlementAnchors.map((anchor) => ({ ...anchor, level: 4 })),
    };
    const center = terrainHexToWorld(0, 0);
    const samplePoint = { x: center.x + 2.05, z: center.z };
    const settlement = new TerrainField(settlementRequest).samplePropDensityContext(
      samplePoint.x,
      samplePoint.z,
      cells[1],
    );
    const empire = new TerrainField(empireRequest).samplePropDensityContext(samplePoint.x, samplePoint.z, cells[1]);

    expect(empire.settlementEdgeStrength).toBeGreaterThan(settlement.settlementEdgeStrength);
    expect(empire.disturbanceStrength).toBeGreaterThan(settlement.disturbanceStrength);
  });

  it("creates a moist succession fringe on land beside water", () => {
    const water = cell(0, 0, BiomeType.Ocean);
    const shore = cell(1, 0, BiomeType.TemperateRainForest);
    const inland = [2, 3, 4].map((col) => cell(col, 0, BiomeType.TemperateRainForest));
    const field = new TerrainField(createRequest([water, shore, ...inland]));
    const waterCenter = terrainHexToWorld(0, 0);
    const shoreCenter = terrainHexToWorld(1, 0);
    const edge = field.samplePropDensityContext(
      (waterCenter.x + shoreCenter.x) / 2,
      (waterCenter.z + shoreCenter.z) / 2,
      shore,
    );
    const inlandCenter = terrainHexToWorld(3, 0);
    const dryInterior = field.samplePropDensityContext(inlandCenter.x, inlandCenter.z, inland[1]);

    expect(edge.waterEdgeStrength).toBeGreaterThan(0.6);
    expect(edge.waterEdgeStrength).toBeGreaterThan(dryInterior.waterEdgeStrength);
    expect(edge.successionStrength).toBeGreaterThan(dryInterior.successionStrength);
  });

  it("exposes a continuous shoreline signal only where land meets water", () => {
    const cells = [
      cell(0, 0, BiomeType.Ocean),
      cell(1, 0, BiomeType.Beach),
      cell(2, 0, BiomeType.Grassland),
      cell(3, 0, BiomeType.Grassland),
      cell(4, 0, BiomeType.Grassland),
    ];
    const field = new TerrainField(createRequest(cells));
    const ocean = terrainHexToWorld(0, 0);
    const beach = terrainHexToWorld(1, 0);
    const coast = { x: (ocean.x + beach.x) / 2, z: (ocean.z + beach.z) / 2 };
    const inland = terrainHexToWorld(4, 0);

    expect(field.sampleVertex(coast.x, coast.z).shore).toBeGreaterThan(0.4);
    expect(field.sampleVertex(inland.x, inland.z).shore).toBe(0);
  });

  it("slopes into the sea all round an islet, with no cliff where three tiles meet", () => {
    const tiles = [-3, -2, -1, 0, 1, 2, 3].flatMap((col) => [-3, -2, -1, 0, 1, 2, 3].map((row) => ({ col, row })));
    const islet = ({ col, row }: { col: number; row: number }) => row === 0 && (col === 0 || col === 1);
    const field = new TerrainField(
      createRequest(tiles.map((at) => cell(at.col, at.row, islet(at) ? BiomeType.Beach : BiomeType.Ocean))),
    );
    const heightAt = (x: number, z: number) => field.sampleVertex(x, z).height;
    const step = 0.02;
    let steepest = 0;
    for (let x = -1.6; x < 3.4; x += step)
      for (let z = -1.6; z < 1.6; z += step)
        steepest = Math.max(steepest, Math.abs(heightAt(x + step, z) - heightAt(x, z)) / step);

    expect(steepest).toBeGreaterThan(0.2);
    expect(steepest).toBeLessThan(2.5);
  });

  it("flattens an occupied center and keeps unknown space neutral", () => {
    const occupied = cell(0, 0, BiomeType.Bare, true);
    const field = new TerrainField(createRequest([occupied]));
    const center = terrainHexToWorld(0, 0);
    const centerHeight = field.sampleSurface(center.x, center.z).height;

    expect(field.sampleSurface(center.x + 0.3, center.z).height).toBeCloseTo(centerHeight, 10);
    expect(field.sampleSurface(20, 20).biome).toBeNull();
  });

  it("anchors every unknown hex to the same fog plane regardless of hidden biome or frontier", () => {
    const cells = [
      cell(0, 0, BiomeType.Grassland),
      unknownCell(1, 0, BiomeType.Snow),
      unknownCell(2, 0, BiomeType.Scorched),
      unknownCell(3, 0, BiomeType.Ocean),
    ];
    const field = new TerrainField(createRequest(cells));
    for (const covered of cells.filter((cell) => !isExploredCell(cell))) {
      const center = terrainHexToWorld(covered.col, covered.row);
      for (let corner = 0; corner < 6; corner += 1) {
        const angle = (corner * Math.PI) / 3 + Math.PI / 6;
        const x = center.x + Math.cos(angle) * 0.95;
        const z = center.z + Math.sin(angle) * 0.95;
        expect(field.sampleSurface(x, z)).toEqual({ biome: null, height: 0, normal: [0, 1, 0] });
      }
    }
  });

  it("can make projected/environment mismatches fatal at the explicit production seam", () => {
    expect(() => new TerrainField({ ...createRequest([cell(0, 0, BiomeType.Snow)]), strictBiomeParity: true })).toThrow(
      "fixture has 1 projected biome/environment mismatch(es)",
    );
  });

  it("defers full-page biome parity sampling until diagnostics request it", () => {
    const sampleEnvironment = vi.spyOn(Biome, "sampleEnvironment");
    const field = new TerrainField(createRequest([cell(0, 0, BiomeType.Grassland)]));

    expect(sampleEnvironment).not.toHaveBeenCalled();
    field.getBiomeMismatchCount();
    expect(sampleEnvironment).toHaveBeenCalledOnce();
    sampleEnvironment.mockRestore();
  });
});

function cell(col: number, row: number, biome: BiomeType, occupied = false): TerrainCellInput {
  return { biome, col, occupied, previewBiome: biome, row };
}

function unknownCell(col: number, row: number, previewBiome: BiomeType): TerrainCellInput {
  return { biome: null, col, occupied: false, previewBiome, row };
}

function createRequest(
  cells: TerrainCellInput[],
  halo: TerrainCellInput[] = [],
  pageKey = "fixture",
): TerrainPageRequest {
  return {
    cells,
    climate: NEUTRAL_BIOME_CLIMATE,
    halo,
    mapCenter: 0,
    pageKey,
    roadSegments: [],
    settlementAnchors: cells
      .filter(({ occupied }) => occupied)
      .map(({ col, row }) => ({
        col,
        level: 1,
        row,
        structureId: `fixture:${col}:${row}`,
        structureType: StructureType.Realm,
      })),
    subdivisions: 3,
  };
}
