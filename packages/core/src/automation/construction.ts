import { buildableRadius } from "../utils/castle-reach";
import { configManager } from "../managers/config-manager";
import { divideByPrecision } from "../utils/utils";
import { getBalance } from "../utils/resources";
import { getBlockTimestamp } from "../utils/timestamp";
import { nativeResearchConstants as research } from "../../../../contracts/l3/world-native/schema/balance.gen";
import { getBuildingQuantity, getBuildingCosts } from "../utils/buildings";
import {
  message,
  BUILDINGS_CENTER,
  BuildingType,
  getNeighborHexes,
  ResourcesIds,
  StructureType,
} from "@bibliothecadao/types";
import type { NativeFactStore } from "../client/index";

type ConstructionSpot = {
  col: number;
  row: number;
};

type ConstructionRealm = {
  category?: StructureType | number | null;
  level?: number | bigint | null;
  resources?: Array<ResourcesIds | number>;
  population?: number | bigint | null;
  capacity?: number | bigint | null;
  hasCapacity?: boolean | null;
};

type ConstructionTileManager = {
  isHexOccupied?: (spot: ConstructionSpot) => boolean;
  getRealmLevel?: (entityId: number) => number | bigint;
};

type ConstructionMode = { rules: { isBuildingTypeAllowed(type: string): boolean } };

type ConstructionBuildabilityCode =
  | "missing_realm"
  | "invalid_structure"
  | "pasture_limit"
  | "mode_excluded"
  | "center_tile"
  | "out_of_radius"
  | "occupied_tile"
  | "missing_cost"
  | "insufficient_resources"
  | "insufficient_capacity"
  | "insufficient_population"
  | "realm_full";

type ConstructionBuildabilityResult = {
  canSubmit: boolean;
  code?: ConstructionBuildabilityCode;
  reason?: string;
};

export type ConstructionBuildabilityInput = {
  entityId: number;
  buildingType: BuildingType;
  store: NativeFactStore;
  realm?: ConstructionRealm | null;
  mode?: ConstructionMode | null;
  targetSpot?: ConstructionSpot | null;
  tileManager?: ConstructionTileManager | null;
  hasAvailableBuildingTile?: boolean;
};

type ResourceCost = {
  resource: ResourcesIds | number;
  amount: number;
};

type PopulationState = {
  current: number;
  max: number;
  hasCapacity: boolean | null;
};

type BuildingPopulationImpact = {
  cost: number;
  capacityGrant: number;
};

const fail = (code: ConstructionBuildabilityCode, reason: string): ConstructionBuildabilityResult => ({
  canSubmit: false,
  code,
  reason,
});

const pass = (): ConstructionBuildabilityResult => ({ canSubmit: true, reason: undefined });

const toConstructionSpotKey = ({ col, row }: ConstructionSpot): string => `${col},${row}`;

const isProductionStructure = (category: StructureType | number | null | undefined) =>
  category === StructureType.Realm || category === StructureType.Village || category === StructureType.Camp;

const isCenterSpot = (spot: ConstructionSpot) => spot.col === BUILDINGS_CENTER[0] && spot.row === BUILDINGS_CENTER[1];

const toNumber = (value: number | bigint | null | undefined): number => {
  if (typeof value === "bigint") return Number(value);
  if (typeof value === "number") return value;
  return 0;
};

const normalizeResourceCosts = (buildingCosts: unknown): ResourceCost[] => {
  if (!buildingCosts) return [];
  if (typeof buildingCosts !== "object") return [];

  const values = Array.isArray(buildingCosts) ? buildingCosts : Object.values(buildingCosts);
  return values.filter((cost): cost is ResourceCost => Boolean(cost && typeof cost === "object"));
};

const resolveBuildingTypeKey = (buildingType: BuildingType) => BuildingType[buildingType] ?? String(buildingType);

const resolveConstructionRadius = (input: ConstructionBuildabilityInput): number => {
  const tileManagerLevel = input.tileManager?.getRealmLevel?.(input.entityId);
  const level = toNumber(tileManagerLevel ?? input.realm?.level);
  return buildableRadius(level);
};

const resolveDistanceFromCenter = (targetSpot: ConstructionSpot, maxDistance: number): number | null => {
  if (isCenterSpot(targetSpot)) return 0;

  const start: ConstructionSpot = { col: BUILDINGS_CENTER[0], row: BUILDINGS_CENTER[1] };
  let frontier = [start];
  const seen = new Set([toConstructionSpotKey(start)]);

  for (let distance = 1; distance <= maxDistance; distance += 1) {
    const nextFrontier: ConstructionSpot[] = [];

    for (const spot of frontier) {
      for (const neighbor of getNeighborHexes(spot.col, spot.row)) {
        const key = toConstructionSpotKey(neighbor);
        if (seen.has(key)) continue;
        if (neighbor.col === targetSpot.col && neighbor.row === targetSpot.row) {
          return distance;
        }

        seen.add(key);
        nextFrontier.push(neighbor);
      }
    }

    frontier = nextFrontier;
  }

  return null;
};

const validateMode = ({ buildingType, mode }: ConstructionBuildabilityInput) => {
  if (!mode) return pass();

  const buildingTypeKey = resolveBuildingTypeKey(buildingType);
  if (mode.rules.isBuildingTypeAllowed(buildingTypeKey)) return pass();

  return fail("mode_excluded", message("construction.mode_excluded"));
};

const validateTargetSpot = (input: ConstructionBuildabilityInput) => {
  const { targetSpot } = input;
  if (!targetSpot) {
    if (input.hasAvailableBuildingTile === false) {
      return fail("realm_full", message("construction.realm_full"));
    }
    return pass();
  }

  if (isCenterSpot(targetSpot)) {
    return fail("center_tile", message("construction.center_tile"));
  }

  const radius = resolveConstructionRadius(input);
  const distance = resolveDistanceFromCenter(targetSpot, radius);
  if (distance === null || distance > radius) {
    return fail("out_of_radius", message("construction.out_of_radius"));
  }

  const isOccupied = input.tileManager?.isHexOccupied?.(targetSpot) ?? false;
  if (isOccupied) {
    return fail("occupied_tile", message("construction.occupied_tile"));
  }

  return pass();
};

const validateCosts = (input: ConstructionBuildabilityInput): ConstructionBuildabilityResult => {
  const buildingCosts = normalizeResourceCosts(getBuildingCosts(input.entityId, input.store, input.buildingType));
  if (buildingCosts.length === 0) {
    return fail("missing_cost", message("construction.missing_cost"));
  }

  const { currentDefaultTick } = getBlockTimestamp();
  const hasResources = buildingCosts.every((resourceCost) => {
    const { balance } = getBalance(input.entityId, resourceCost.resource, currentDefaultTick, input.store);
    return balance !== undefined && divideByPrecision(balance) >= resourceCost.amount;
  });

  if (!hasResources) {
    return fail("insufficient_resources", message("construction.insufficient_resources"));
  }

  return pass();
};

const resolveBuildingPopulationImpact = (buildingType: BuildingType): BuildingPopulationImpact => {
  const buildingConfig = configManager.getBuildingCategoryConfig(buildingType);
  return {
    cost: toNumber(buildingConfig?.population_cost),
    capacityGrant: toNumber(buildingConfig?.capacity_grant),
  };
};

/** What the population rule reads: the realm and the building. */
type PopulationInput = Pick<ConstructionBuildabilityInput, "entityId" | "buildingType" | "store">;

const resolvePopulationState = (input: PopulationInput, basePopulationCapacity: number): PopulationState => {
  const buildings = input.store.require("StructureBuildings", {
    game_id: configManager.getActiveGameId(),
    entity_id: input.entityId,
  });
  const { current, max } = buildings.population;
  return { current, max, hasCapacity: max + basePopulationCapacity > current };
};

const lacksAvailablePopulationCapacity = (population: PopulationState, impact: BuildingPopulationImpact): boolean =>
  population.hasCapacity === false && impact.cost > 0 && impact.capacityGrant <= 0;

const exceedsProjectedPopulationCapacity = (
  population: PopulationState,
  impact: BuildingPopulationImpact,
  basePopulationCapacity: number,
): boolean => population.current + impact.cost > population.max + impact.capacityGrant + basePopulationCapacity;

const validatePopulation = (input: PopulationInput): ConstructionBuildabilityResult => {
  if (input.buildingType === BuildingType.WorkersHut) return pass();

  const basePopulationCapacity = toNumber(configManager.getBasePopulationCapacity());
  const population = resolvePopulationState(input, basePopulationCapacity);
  const impact = resolveBuildingPopulationImpact(input.buildingType);

  if (lacksAvailablePopulationCapacity(population, impact)) {
    return fail("insufficient_capacity", message("construction.insufficient_capacity"));
  }

  if (exceedsProjectedPopulationCapacity(population, impact, basePopulationCapacity)) {
    return fail("insufficient_population", message("construction.insufficient_population"));
  }

  return pass();
};

export const resolveConstructionBuildability = (
  input: ConstructionBuildabilityInput,
): ConstructionBuildabilityResult => {
  if (!input.realm) {
    return fail("missing_realm", message("construction.missing_realm"));
  }

  if (!isProductionStructure(input.realm.category)) {
    return fail("invalid_structure", message("construction.invalid_structure"));
  }

  const modeResult = validateMode(input);
  if (!modeResult.canSubmit) return modeResult;

  if (
    input.buildingType === BuildingType.Pasture &&
    getBuildingQuantity(input.entityId, input.buildingType, input.store) >= research.MAX_PASTURES
  )
    return fail("pasture_limit", message("construction.pasture_limit", { count: research.MAX_PASTURES }));

  const targetResult = validateTargetSpot(input);
  if (!targetResult.canSubmit) return targetResult;

  const costResult = validateCosts(input);
  if (!costResult.canSubmit) return costResult;

  const populationResult = validatePopulation(input);
  if (!populationResult.canSubmit) return populationResult;

  return pass();
};
