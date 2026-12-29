import { Biome } from "@bibliothecadao/eternum/biome";
import { BiomeType } from "@bibliothecadao/types/terrain";
import { Color } from "three/src/math/Color.js";

import { layerBiomeAt, layerOfSurface, type LayerBiome, type PersonalLayer } from "./layer-biomes";
import { SurfaceBasaltTransition } from "./terrain-basalt-transition";
import { isEtherealTerrainCell } from "./terrain-surface-presentation";
import { TERRAIN_GROUND_HEIGHT } from "./terrain-surface";
import { TerrainNoise } from "./terrain-noise";
import { TERRAIN_BIOME_ART_DIRECTIONS, type TerrainBiomeArtDirection } from "./terrain-biome-art-direction";
import {
  applyTerrainGroundRoad,
  applyTerrainGroundSlope,
  blendTerrainGroundWeights,
  normalizeTerrainGroundWeights,
  resolveTerrainGroundEcology,
  resolveTerrainGroundRecipe,
  type TerrainGroundWeights,
} from "./terrain-ground-profile";
import { TERRAIN_BIOME_DESCRIPTORS, terrainBiomePaint, type TerrainBiomeDescriptor } from "./terrain-palette";
import { resolvePlaceableTerrainSettlementInfluence } from "./terrain-settlements";
import {
  findNearestTerrainHex,
  TERRAIN_HEX_HORIZONTAL_SPACING,
  TERRAIN_HEX_VERTICAL_SPACING,
  terrainCellKey,
  terrainHexToWorld,
  terrainNeighborCoordinates,
} from "./terrain-coordinates";
import type { TerrainCellInput, TerrainPageRequest, TerrainSurfaceSample } from "./terrain-types";
import { isTerrainWaterBiome } from "./terrain-water";
import { isExploredCell } from "@/three/terrain/terrain-cell";

type SlopedGround = Omit<TerrainSurfaceSample, "normal">;

interface CellFieldSample {
  biome: BiomeType;
  centerX: number;
  centerZ: number;
  col: number;
  descriptor: TerrainBiomeDescriptor;
  direction: TerrainBiomeArtDirection;
  elevation: number;
  groundWeights: TerrainGroundWeights;
  moisture: number;
  warmth?: number;
  primary: readonly [number, number, number];
  row: number;
  sampledBiome: BiomeType;
  secondary: readonly [number, number, number];
}

export interface TerrainBiomeInfluence {
  biome: BiomeType;
  weight: number;
}

export interface TerrainVegetationField {
  canopyCover: number;
  debrisCover: number;
  disturbanceStrength: number;
  edgeStrength: number;
  gapStrength: number;
  maturity: number;
  roadEdgeStrength: number;
  successionStrength: number;
  understoryCover: number;
  waterEdgeStrength: number;
}

export interface TerrainPropDensityContext extends TerrainVegetationField {
  biomeInfluences: readonly TerrainBiomeInfluence[];
  clearance: number;
  elevation: number;
  moisture: number;
  warmth?: number;
  patchiness: number;
  settlementEdgeStrength: number;
}

export interface TerrainVisualSample extends TerrainSurfaceSample {
  climate: readonly [number, number, number];
  tint: readonly [number, number, number];
  groundWeights: TerrainGroundWeights;
  roughness: number;
}

const NORMAL_SAMPLE_DISTANCE = 0.035;
const TERRAIN_BLEND_RADIUS_SQUARED = 4;
const PROP_CLEARANCE_INNER_RADIUS = 0.68;
const PROP_CLEARANCE_OUTER_RADIUS = 1.22;
const ROAD_INNER_RADIUS = 0.24;
const ROAD_OUTER_RADIUS = 0.62;
const ROAD_PROP_CLEARANCE_INNER_RADIUS = 0.32;
const ROAD_PROP_CLEARANCE_OUTER_RADIUS = 0.72;
const ROAD_VERGE_INNER_RADIUS = 0.54;
const ROAD_VERGE_PEAK_RADIUS = 0.82;
const ROAD_VERGE_OUTER_RADIUS = 1.18;
const TERRAIN_DISTURBED_GROUND_COLOR = new Color("#8b6d43");
const SETTLEMENT_REGROWTH_INNER_RADIUS = 0.82;
const SETTLEMENT_REGROWTH_PEAK_RADIUS = 1.18;
const SETTLEMENT_REGROWTH_OUTER_RADIUS = 1.9;

export class TerrainField {
  private readonly layerBiomes = new Map<TerrainCellInput, { layer: PersonalLayer; layerBiome: LayerBiome }>();
  private readonly ownedCellKeys = new Set<string>();
  private readonly cellByKey = new Map<string, TerrainCellInput>();
  private readonly sampleByKey = new Map<string, CellFieldSample>();
  private readonly candidatesByKey = new Map<string, CellFieldSample[]>();
  readonly noise: TerrainNoise;
  readonly basaltTransition: SurfaceBasaltTransition;
  private biomeMismatchCount: number | null = null;
  private readonly settlements: Array<{
    centerX: number;
    centerZ: number;
    radiusScale: number;
    disturbanceStrength: number;
  }>;
  private lastRoadSample: { x: number; z: number; distance: number } | null = null;

  constructor(private readonly request: TerrainPageRequest) {
    this.basaltTransition = new SurfaceBasaltTransition(request);
    request.halo.forEach(requireConcreteTerrainCellBiomes);
    request.cells.forEach(requireConcreteTerrainCellBiomes);
    request.halo.forEach((cell) => this.cellByKey.set(terrainCellKey(cell.col, cell.row), cell));
    request.cells.forEach((cell) => {
      const key = terrainCellKey(cell.col, cell.row);
      this.cellByKey.set(key, cell);
      this.ownedCellKeys.add(key);
    });
    this.noise = new TerrainNoise(
      resolveSeed(request.climate.elevation_seed),
      resolveSeed(request.climate.moisture_seed),
    );

    this.settlements = request.settlementAnchors.flatMap((anchor) => {
      const influence = resolvePlaceableTerrainSettlementInfluence(anchor);
      if (!influence) return [];
      const center = terrainHexToWorld(anchor.col, anchor.row);
      return [{ centerX: center.x, centerZ: center.z, ...influence }];
    });

    if (request.strictBiomeParity && this.getBiomeMismatchCount() > 0) {
      throw new Error(
        `${request.pageKey} has ${this.getBiomeMismatchCount()} projected biome/environment mismatch(es)`,
      );
    }
  }

  layerLand(cell: TerrainCellInput) {
    const layer = layerOfSurface(cell.surfacePresentation);
    if (!layer) return null;
    const known = this.layerBiomes.get(cell);
    if (known) return known;
    const { mapCenter, climate } = this.request;
    const land = { layer, layerBiome: layerBiomeAt(layer, cell.col + mapCenter, cell.row + mapCenter, climate) };
    this.layerBiomes.set(cell, land);
    return land;
  }

  getBiomeMismatchCount(): number {
    this.biomeMismatchCount ??= this.countBiomeMismatches();
    return this.biomeMismatchCount;
  }

  getCell(col: number, row: number): TerrainCellInput | undefined {
    return this.cellByKey.get(terrainCellKey(col, row));
  }

  sampleVisual(worldX: number, worldZ: number, owner?: Pick<TerrainCellInput, "col" | "row">): TerrainVisualSample {
    const ownerCoordinate = owner ?? findNearestTerrainHex(worldX, worldZ);
    const candidates = this.resolveExploredCandidates(ownerCoordinate.col, ownerCoordinate.row);
    return this.sampleVisualFromCandidates(worldX, worldZ, ownerCoordinate, candidates);
  }

  private sampleVisualFromCandidates(
    worldX: number,
    worldZ: number,
    owner: Pick<TerrainCellInput, "col" | "row">,
    candidates: readonly CellFieldSample[],
  ): TerrainVisualSample {
    const dominant = findDominantTerrainCandidate(worldX, worldZ, candidates);
    if (!dominant) return createUnknownSample();

    let totalWeight = 0;
    let visualWeightSum = 0;
    const nearestDistanceSquared = (dominant.centerX - worldX) ** 2 + (dominant.centerZ - worldZ) ** 2;
    let roughness = 0;
    let red = 0;
    let green = 0;
    let blue = 0;
    let macroTintStrength = 0;
    const groundWeights = Array.from({ length: 8 }, () => 0);
    const strongestBiome = dominant.biome;
    const macroMaterial = this.noise.sample(worldX * 0.42, worldZ * 0.42, "terrain-color-v1");
    const colorMix = 0.18 + macroMaterial * 0.28;

    for (const candidate of candidates) {
      const distanceSquared = (candidate.centerX - worldX) ** 2 + (candidate.centerZ - worldZ) ** 2;
      const weight = terrainBlendWeight(distanceSquared);
      if (weight === 0) continue;
      totalWeight += weight;
      // Equal distance is the actual hex boundary. Restrict material blending to its narrow verge.
      const visualWeight = Math.exp(-(distanceSquared - nearestDistanceSquared) / 0.24);
      visualWeightSum += visualWeight;
      roughness += candidate.descriptor.roughness * weight;
      macroTintStrength += candidate.direction.material.macroTintStrength * weight;
      blendTerrainGroundWeights(groundWeights, candidate.groundWeights, visualWeight);
      red += (candidate.primary[0] + (candidate.secondary[0] - candidate.primary[0]) * colorMix) * visualWeight;
      green += (candidate.primary[1] + (candidate.secondary[1] - candidate.primary[1]) * colorMix) * visualWeight;
      blue += (candidate.primary[2] + (candidate.secondary[2] - candidate.primary[2]) * colorMix) * visualWeight;
    }

    if (totalWeight === 0) return createUnknownSample();

    const inverseWeight = 1 / totalWeight;
    const inverseVisualWeight = 1 / visualWeightSum;
    const height = this.heightAt(worldX, worldZ);
    const weightedEnvironment = this.sampleWeightedEnvironment(worldX, worldZ, candidates);
    // Settlements clear props and flatten footing, but their ground keeps the biome's material.
    const vegetation = this.resolveVegetationField(worldX, worldZ, candidates, {
      ...weightedEnvironment,
      clearance: this.sampleRoadClearance(worldX, worldZ),
      settlementEdgeStrength: 0,
    });
    const shore = this.sampleShoreProximity(worldX, worldZ, candidates);
    const groundEcology = resolveTerrainGroundEcology(normalizeTerrainGroundWeights(groundWeights), {
      allowsVegetation: !isTerrainWaterBiome(strongestBiome),
      moisture: weightedEnvironment.moisture,
      shore,
      vegetation,
    });
    const road = this.sampleRoadProximity(worldX, worldZ);
    const roadGroundWeights = applyTerrainGroundRoad(groundEcology.weights, road);

    const macroStrength = macroTintStrength * inverseWeight;
    const macroFactor = 1 + (macroMaterial * 2 - 1) * macroStrength;
    const albedoFactor = macroFactor * (1 - road * 0.08);
    const disturbedColorBlend = Math.max(road * 0.72, vegetation.disturbanceStrength * 0.5);
    const baseColor = [red * inverseVisualWeight, green * inverseVisualWeight, blue * inverseVisualWeight] as const;

    const climate = this.sampleClimate(worldX, worldZ, owner);
    const disturbed = [
      TERRAIN_DISTURBED_GROUND_COLOR.r,
      TERRAIN_DISTURBED_GROUND_COLOR.g,
      TERRAIN_DISTURBED_GROUND_COLOR.b,
    ];
    const color = baseColor.map(
      (channel, index) =>
        (channel + (disturbed[index] - channel) * disturbedColorBlend) * albedoFactor * groundEcology.tint[index],
    ) as [number, number, number];
    return {
      biome: strongestBiome,
      climate: [climate.elevation, climate.moisture, climate.landform],
      tint: color.map((value, index) => value / Math.max(baseColor[index], 0.02)) as [number, number, number],
      groundWeights: roadGroundWeights,
      height,
      normal: [0, 1, 0],
      roughness: clampUnit(
        roughness * inverseWeight + (macroMaterial - 0.5) * 0.08 + groundEcology.roughnessOffset + road * 0.035,
      ),
    };
  }

  ownsCell(col: number, row: number): boolean {
    return this.ownedCellKeys.has(terrainCellKey(col, row));
  }

  sampleSurface(worldX: number, worldZ: number): TerrainSurfaceSample {
    const ground = this.resolveGround(worldX, worldZ);
    if ("normal" in ground) return ground;
    return {
      biome: ground.biome,
      height: ground.height,
      normal: this.sampleNormal(worldX, worldZ),
    };
  }

  sampleHeight(worldX: number, worldZ: number): number {
    return this.resolveGround(worldX, worldZ).height;
  }

  private resolveGround(worldX: number, worldZ: number): TerrainSurfaceSample | SlopedGround {
    const owner = findNearestTerrainHex(worldX, worldZ);
    const cell = this.getCell(owner.col, owner.row);
    const ethereal = cell !== undefined && isEtherealTerrainCell(this.request, cell);
    if (cell && (!isExploredCell(cell) || ethereal)) {
      return { biome: isExploredCell(cell) ? cell.biome : null, height: TERRAIN_GROUND_HEIGHT, normal: [0, 1, 0] };
    }
    const dominant = findDominantTerrainCandidate(worldX, worldZ, this.resolveExploredCandidates(owner.col, owner.row));
    if (!dominant) {
      return { biome: null, height: TERRAIN_GROUND_HEIGHT, normal: [0, 1, 0] };
    }

    // Model placement needs geometry only; material and vegetation sampling belongs to page generation.
    const height = this.heightAt(worldX, worldZ);
    return { biome: dominant.biome, height };
  }

  samplePropDensityContext(
    worldX: number,
    worldZ: number,
    owner: Pick<TerrainCellInput, "col" | "row">,
  ): TerrainPropDensityContext {
    const candidates = this.resolveExploredCandidates(owner.col, owner.row);
    const weightedEnvironment = this.sampleWeightedEnvironment(worldX, worldZ, candidates);
    const vegetation = this.resolveVegetationField(worldX, worldZ, candidates, weightedEnvironment);
    return {
      ...weightedEnvironment,
      ...vegetation,
      patchiness: 1 - vegetation.gapStrength,
    };
  }

  sampleVegetationField(
    worldX: number,
    worldZ: number,
    owner: Pick<TerrainCellInput, "col" | "row">,
  ): TerrainVegetationField {
    const candidates = this.resolveExploredCandidates(owner.col, owner.row);
    return this.resolveVegetationField(
      worldX,
      worldZ,
      candidates,
      this.sampleWeightedEnvironment(worldX, worldZ, candidates),
    );
  }

  samplePropSurface(
    worldX: number,
    worldZ: number,
    owner: Pick<TerrainCellInput, "col" | "row">,
  ): TerrainSurfaceSample {
    return {
      biome: this.getCell(owner.col, owner.row)?.biome ?? null,
      height: this.heightAt(worldX, worldZ),
      normal: this.sampleNormal(worldX, worldZ),
    };
  }

  sampleVertex(worldX: number, worldZ: number, owner?: Pick<TerrainCellInput, "col" | "row">): TerrainVisualSample {
    const ownerCoordinate = owner ?? findNearestTerrainHex(worldX, worldZ);
    return this.sampleVertexFromCandidates(
      worldX,
      worldZ,
      ownerCoordinate,
      this.resolveExploredCandidates(ownerCoordinate.col, ownerCoordinate.row),
    );
  }

  private sampleVertexFromCandidates(
    worldX: number,
    worldZ: number,
    owner: Pick<TerrainCellInput, "col" | "row">,
    candidates: readonly CellFieldSample[],
  ): TerrainVisualSample {
    const center = this.sampleVisualFromCandidates(worldX, worldZ, owner, candidates);
    if (center.biome === null) return center;
    const normal = this.sampleNormal(worldX, worldZ);
    return { ...center, groundWeights: applyTerrainGroundSlope(center.groundWeights, normal[1]), normal };
  }

  private sampleNormal(worldX: number, worldZ: number): readonly [number, number, number] {
    const left = this.heightAt(worldX - NORMAL_SAMPLE_DISTANCE, worldZ);
    const right = this.heightAt(worldX + NORMAL_SAMPLE_DISTANCE, worldZ);
    const down = this.heightAt(worldX, worldZ - NORMAL_SAMPLE_DISTANCE);
    const up = this.heightAt(worldX, worldZ + NORMAL_SAMPLE_DISTANCE);
    const normalX = left - right;
    const normalY = NORMAL_SAMPLE_DISTANCE * 2;
    const normalZ = down - up;
    const inverseLength = 1 / Math.hypot(normalX, normalY, normalZ);
    return [normalX * inverseLength, normalY * inverseLength, normalZ * inverseLength];
  }

  private heightAt(worldX: number, worldZ: number): number {
    return this.basaltTransition.blendHeight(worldX, worldZ, TERRAIN_GROUND_HEIGHT);
  }

  private sampleWeightedEnvironment(
    worldX: number,
    worldZ: number,
    candidates: readonly CellFieldSample[],
  ): Pick<
    TerrainPropDensityContext,
    | "biomeInfluences"
    | "clearance"
    | "elevation"
    | "moisture"
    | "warmth"
    | "roadEdgeStrength"
    | "settlementEdgeStrength"
    | "waterEdgeStrength"
  > {
    let totalWeight = 0;
    let elevation = 0;
    let moisture = 0;
    let warmth: number | undefined;
    const settlement = this.sampleSettlementInfluence(worldX, worldZ);
    const biomeWeights = new Map<BiomeType, number>();

    for (const candidate of candidates) {
      const distanceSquared = (candidate.centerX - worldX) ** 2 + (candidate.centerZ - worldZ) ** 2;
      const weight = terrainBlendWeight(distanceSquared);
      if (weight === 0) continue;
      totalWeight += weight;
      elevation += candidate.elevation * weight;
      moisture += candidate.moisture * weight;
      if (candidate.warmth !== undefined) warmth = (warmth ?? 0) + candidate.warmth * weight;
      biomeWeights.set(candidate.biome, (biomeWeights.get(candidate.biome) ?? 0) + weight);
    }

    const clearance = Math.min(settlement.clearance, this.sampleRoadClearance(worldX, worldZ));
    const roadEdgeStrength = this.sampleRoadEdgeStrength(worldX, worldZ);
    const waterEdgeStrength = this.sampleShoreProximity(worldX, worldZ, candidates);
    if (totalWeight === 0) {
      return {
        biomeInfluences: [],
        clearance,
        elevation: 0,
        moisture: 0,
        roadEdgeStrength,
        settlementEdgeStrength: settlement.edgeStrength,
        waterEdgeStrength,
      };
    }
    const inverseWeight = 1 / totalWeight;
    return {
      biomeInfluences: Array.from(biomeWeights, ([biome, weight]) => ({
        biome,
        weight: weight * inverseWeight,
      })).toSorted((left, right) => left.biome.localeCompare(right.biome)),
      clearance,
      elevation: elevation * inverseWeight,
      moisture: moisture * inverseWeight,
      warmth: warmth === undefined ? undefined : warmth * inverseWeight,
      roadEdgeStrength,
      settlementEdgeStrength: settlement.edgeStrength,
      waterEdgeStrength,
    };
  }

  private resolveVegetationField(
    worldX: number,
    worldZ: number,
    candidates: readonly CellFieldSample[],
    environment: Pick<
      TerrainPropDensityContext,
      | "biomeInfluences"
      | "clearance"
      | "elevation"
      | "moisture"
      | "roadEdgeStrength"
      | "settlementEdgeStrength"
      | "waterEdgeStrength"
    >,
  ): TerrainVegetationField {
    if (candidates.length === 0 || environment.biomeInfluences.length === 0) {
      return {
        canopyCover: 0,
        debrisCover: 0,
        disturbanceStrength: 0,
        edgeStrength: 0,
        gapStrength: 1,
        maturity: 0,
        roadEdgeStrength: 0,
        successionStrength: 0,
        understoryCover: 0,
        waterEdgeStrength: 0,
      };
    }

    const ecology = environment.biomeInfluences.reduce(
      (summary, influence) => {
        const profile = TERRAIN_BIOME_ART_DIRECTIONS[influence.biome].ecology;
        summary.canopyCover += profile.canopyCover * influence.weight;
        summary.clearingStrength += profile.clearingStrength * influence.weight;
        summary.clusterScale += profile.clusterScale * influence.weight;
        summary.undergrowth += profile.undergrowth * influence.weight;
        return summary;
      },
      { canopyCover: 0, clearingStrength: 0, clusterScale: 0, undergrowth: 0 },
    );
    const clusterScale = ecology.clusterScale || 0.2;
    const canopyPatch = this.noise.sample(worldX * clusterScale, worldZ * clusterScale, "terrain-vegetation-canopy-v1");
    const gapNoise = this.noise.sample(
      worldX * Math.max(0.05, clusterScale * 0.58),
      worldZ * Math.max(0.05, clusterScale * 0.58),
      "terrain-vegetation-gaps-v1",
    );
    const debrisPatch = this.noise.sample(
      worldX * Math.max(0.08, clusterScale * 1.7),
      worldZ * Math.max(0.08, clusterScale * 1.7),
      "terrain-vegetation-debris-v1",
    );
    const gapThreshold = 0.7 - ecology.clearingStrength * 0.22;
    const dominantBiomeInfluence = Math.max(...environment.biomeInfluences.map(({ weight }) => weight));
    const edgeStrength = clampUnit((1 - dominantBiomeInfluence) * 2);
    const disturbance = Math.max(
      1 - environment.clearance,
      environment.settlementEdgeStrength * 0.72,
      environment.roadEdgeStrength * 0.34,
    );
    const naturalGapStrength = clampUnit(
      smoothstep(gapThreshold, gapThreshold + 0.22, gapNoise) * (0.35 + ecology.clearingStrength * 0.65),
    );
    const gapStrength = Math.max(naturalGapStrength, disturbance * 0.92);
    const localMoisture = clampUnit(environment.moisture + environment.waterEdgeStrength * 0.2);
    const moistureSupport = 0.68 + smoothstep(0.16, 0.84, localMoisture) * 0.42;
    const elevationStress = 1 - smoothstep(0.58, 0.92, environment.elevation) * 0.26;
    const canopyCover = clampUnit(
      ecology.canopyCover *
        moistureSupport *
        elevationStress *
        (0.58 + smoothstep(0.16, 0.84, canopyPatch) * 0.55) *
        (1 - gapStrength * 0.78) *
        (1 - disturbance * 0.82),
    );
    const understoryCover = clampUnit(
      ecology.undergrowth *
        (0.58 + localMoisture * 0.42) *
        (0.72 + (1 - canopyCover) * 0.34) *
        (0.7 + smoothstep(0.12, 0.88, canopyPatch) * 0.38) +
        environment.roadEdgeStrength * 0.12 +
        environment.waterEdgeStrength * 0.18,
    );
    const debrisCover = clampUnit(
      canopyCover * (0.16 + smoothstep(0.18, 0.82, debrisPatch) * 0.46) * (1 - disturbance * 0.65) +
        environment.settlementEdgeStrength * 0.28,
    );
    const maturity = clampUnit(
      canopyCover * (0.5 + debrisPatch * 0.5) * (1 - edgeStrength * 0.55) * (1 - gapStrength * 0.6) * (1 - disturbance),
    );
    const disturbanceSuccession = 4 * disturbance * (1 - disturbance);
    const successionStrength = clampUnit(
      (edgeStrength * 0.72 + gapStrength * 0.35) * (0.45 + ecology.undergrowth * 0.55) +
        disturbanceSuccession * 0.65 +
        environment.roadEdgeStrength * 0.42 +
        environment.waterEdgeStrength * 0.28,
    );
    return {
      canopyCover,
      debrisCover,
      disturbanceStrength: disturbance,
      edgeStrength,
      gapStrength,
      maturity,
      roadEdgeStrength: environment.roadEdgeStrength,
      successionStrength,
      understoryCover,
      waterEdgeStrength: environment.waterEdgeStrength,
    };
  }

  private resolveExploredCandidates(col: number, row: number): CellFieldSample[] {
    const ownerKey = terrainCellKey(col, row);
    const cached = this.candidatesByKey.get(ownerKey);
    if (cached) return cached;
    const candidates = resolveTerrainCandidateCoordinates(col, row)
      .map((coordinate) => this.resolveCellSample(coordinate.col, coordinate.row))
      .filter((sample): sample is CellFieldSample => sample !== null)
      .toSorted((left, right) => left.row - right.row || left.col - right.col);
    this.candidatesByKey.set(ownerKey, candidates);
    return candidates;
  }

  private resolveCellSample(col: number, row: number): CellFieldSample | null {
    const key = terrainCellKey(col, row);
    const cached = this.sampleByKey.get(key);
    if (cached) return cached;
    const cell = this.cellByKey.get(key);
    if (!isExploredCell(cell) || !cell.biome) return null;
    return this.createCellSample(col, row, cell.biome);
  }

  private createCellSample(col: number, row: number, biome: BiomeType): CellFieldSample {
    const environment = Biome.sampleEnvironment(
      col + this.request.mapCenter,
      row + this.request.mapCenter,
      this.request.climate,
    );
    const descriptor = TERRAIN_BIOME_DESCRIPTORS[biome];
    const direction = TERRAIN_BIOME_ART_DIRECTIONS[biome];
    const center = terrainHexToWorld(col, row);
    const primary = terrainBiomePaint(biome, "primary");
    const secondary = terrainBiomePaint(biome, "secondary");
    const sample = {
      biome,
      centerX: center.x,
      centerZ: center.z,
      col,
      descriptor,
      direction,
      elevation: environment.elevation,
      groundWeights: resolveTerrainGroundRecipe(biome, environment),
      moisture: environment.moisture,
      warmth: environment.warmth,
      primary: [primary.r, primary.g, primary.b] as const,
      row,
      sampledBiome: environment.biome,
      secondary: [secondary.r, secondary.g, secondary.b] as const,
    };
    this.sampleByKey.set(terrainCellKey(col, row), sample);
    return sample;
  }

  private sampleClimate(worldX: number, worldZ: number, owner: Pick<TerrainCellInput, "col" | "row">) {
    const center = terrainHexToWorld(owner.col, owner.row);
    const rowOffset = (worldZ - center.z) / TERRAIN_HEX_VERTICAL_SPACING;
    const colOffset = (worldX - center.x) / TERRAIN_HEX_HORIZONTAL_SPACING + oddRowShiftFrom(owner.row, rowOffset);
    const mapCenter = this.request.mapCenter;
    return Biome.sampleField(
      owner.col + mapCenter + colOffset,
      owner.row + mapCenter + rowOffset,
      this.request.climate,
    );
  }

  private sampleShoreProximity(worldX: number, worldZ: number, candidates: readonly CellFieldSample[]): number {
    let nearestLand = Number.POSITIVE_INFINITY;
    let nearestWater = Number.POSITIVE_INFINITY;
    for (const candidate of candidates) {
      const distance = Math.hypot(candidate.centerX - worldX, candidate.centerZ - worldZ);
      if (isTerrainWaterBiome(candidate.biome)) nearestWater = Math.min(nearestWater, distance);
      else nearestLand = Math.min(nearestLand, distance);
    }
    if (!Number.isFinite(nearestLand) || !Number.isFinite(nearestWater)) return 0;
    return 1 - smoothstep(0.05, 1.8, Math.abs(nearestWater - nearestLand));
  }

  private sampleRoadProximity(worldX: number, worldZ: number): number {
    if (this.request.roadSegments.length === 0) return 0;
    return 1 - smoothstep(ROAD_INNER_RADIUS, ROAD_OUTER_RADIUS, this.sampleRoadDistance(worldX, worldZ));
  }

  private sampleRoadClearance(worldX: number, worldZ: number): number {
    if (this.request.roadSegments.length === 0) return 1;
    return smoothstep(
      ROAD_PROP_CLEARANCE_INNER_RADIUS,
      ROAD_PROP_CLEARANCE_OUTER_RADIUS,
      this.sampleRoadDistance(worldX, worldZ),
    );
  }

  private sampleRoadEdgeStrength(worldX: number, worldZ: number): number {
    if (this.request.roadSegments.length === 0) return 0;
    const distance = this.sampleRoadDistance(worldX, worldZ);
    const outsideCore = smoothstep(ROAD_VERGE_INNER_RADIUS, ROAD_VERGE_PEAK_RADIUS, distance);
    const insideOuterEdge = 1 - smoothstep(ROAD_VERGE_PEAK_RADIUS, ROAD_VERGE_OUTER_RADIUS, distance);
    return outsideCore * insideOuterEdge;
  }

  private sampleSettlementInfluence(worldX: number, worldZ: number): { clearance: number; edgeStrength: number } {
    let clearance = 1;
    let edgeStrength = 0;
    for (const influence of this.settlements) {
      const distance = Math.hypot(influence.centerX - worldX, influence.centerZ - worldZ);
      const scaledDistance = distance / influence.radiusScale;
      const candidateClearance = smoothstep(PROP_CLEARANCE_INNER_RADIUS, PROP_CLEARANCE_OUTER_RADIUS, scaledDistance);
      clearance = Math.min(clearance, 1 - (1 - candidateClearance) * influence.disturbanceStrength);
      edgeStrength = Math.max(
        edgeStrength,
        resolveSettlementRegrowthWeight((distance - TERRAIN_HEX_HORIZONTAL_SPACING) / influence.radiusScale) *
          influence.disturbanceStrength,
      );
    }
    return { clearance, edgeStrength };
  }

  private sampleRoadDistance(worldX: number, worldZ: number): number {
    if (this.lastRoadSample?.x === worldX && this.lastRoadSample.z === worldZ) return this.lastRoadSample.distance;
    let nearest = Number.POSITIVE_INFINITY;
    for (const segment of this.request.roadSegments) {
      nearest = Math.min(nearest, pointToSegmentDistance(worldX, worldZ, segment.start, segment.end));
    }
    this.lastRoadSample = { x: worldX, z: worldZ, distance: nearest };
    return nearest;
  }

  private countBiomeMismatches(): number {
    return this.request.cells.reduce((count, cell) => {
      if (!cell.biome) return count;
      const sampled = this.resolveCellSample(cell.col, cell.row);
      return count + (sampled?.sampledBiome === cell.biome ? 0 : 1);
    }, 0);
  }
}

function requireConcreteTerrainCellBiomes(cell: TerrainCellInput): void {
  if (cell.previewBiome === BiomeType.None) {
    throw new Error(`Terrain cell ${cell.col},${cell.row} requires a concrete preview biome`);
  }
  if (isExploredCell(cell) && cell.previewBiome !== cell.biome) {
    throw new Error(
      `Terrain cell ${cell.col},${cell.row} preview biome must match its explored biome: preview=${cell.previewBiome} biome=${String(cell.biome)}`,
    );
  }
}

function resolveTerrainCandidateCoordinates(col: number, row: number): Array<{ col: number; row: number }> {
  const oneRing = terrainNeighborCoordinates(col, row);
  const coordinates = [
    { col, row },
    ...oneRing,
    ...oneRing.flatMap((cell) => terrainNeighborCoordinates(cell.col, cell.row)),
  ];
  const seen = new Set<string>();
  return coordinates.filter((coordinate) => {
    const key = terrainCellKey(coordinate.col, coordinate.row);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function oddRowShiftFrom(row: number, rowOffset: number): number {
  const parity = Math.abs(row % 2) === 1 ? -1 : 1;
  return (parity * (1 - Math.cos(Math.PI * rowOffset))) / 4;
}

function resolveSeed(value: number | undefined): number {
  return Number.isFinite(value) && value! > 0 ? Math.trunc(value!) : 0;
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const normalized = clampUnit((value - edge0) / (edge1 - edge0));
  return normalized * normalized * (3 - 2 * normalized);
}

function pointToSegmentDistance(
  pointX: number,
  pointZ: number,
  start: readonly [number, number],
  end: readonly [number, number],
): number {
  const deltaX = end[0] - start[0];
  const deltaZ = end[1] - start[1];
  const lengthSquared = deltaX * deltaX + deltaZ * deltaZ;
  if (lengthSquared <= Number.EPSILON) return Math.hypot(pointX - start[0], pointZ - start[1]);
  const projection = clampUnit(((pointX - start[0]) * deltaX + (pointZ - start[1]) * deltaZ) / lengthSquared);
  return Math.hypot(pointX - (start[0] + deltaX * projection), pointZ - (start[1] + deltaZ * projection));
}

function resolveSettlementRegrowthWeight(distance: number): number {
  const outsideCore = smoothstep(SETTLEMENT_REGROWTH_INNER_RADIUS, SETTLEMENT_REGROWTH_PEAK_RADIUS, distance);
  const insideOuterEdge = 1 - smoothstep(SETTLEMENT_REGROWTH_PEAK_RADIUS, SETTLEMENT_REGROWTH_OUTER_RADIUS, distance);
  return outsideCore * insideOuterEdge;
}

function clampUnit(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/** Blend weight decreases with distance; retain canonical candidate order at an exact hex boundary. */
function findDominantTerrainCandidate(
  worldX: number,
  worldZ: number,
  candidates: readonly CellFieldSample[],
): CellFieldSample | null {
  let nearest: CellFieldSample | null = null;
  let nearestDistanceSquared = TERRAIN_BLEND_RADIUS_SQUARED;
  for (const candidate of candidates) {
    const distanceSquared = (candidate.centerX - worldX) ** 2 + (candidate.centerZ - worldZ) ** 2;
    if (distanceSquared < nearestDistanceSquared) {
      nearest = candidate;
      nearestDistanceSquared = distanceSquared;
    }
  }
  return nearest;
}

function terrainBlendWeight(distanceSquared: number): number {
  if (distanceSquared >= TERRAIN_BLEND_RADIUS_SQUARED) return 0;
  const support = 1 - distanceSquared / TERRAIN_BLEND_RADIUS_SQUARED;
  return (support * support * support * support) / (0.04 + distanceSquared * distanceSquared);
}

function createUnknownSample(): TerrainVisualSample {
  const descriptor = TERRAIN_BIOME_DESCRIPTORS[BiomeType.None];
  return {
    biome: null,
    climate: [0, 0, 0],
    tint: [1, 1, 1],
    groundWeights: [0, 0, 1, 0, 0, 0, 0, 0],
    height: TERRAIN_GROUND_HEIGHT,
    normal: [0, 1, 0],
    roughness: descriptor.roughness,
  };
}
